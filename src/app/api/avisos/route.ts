import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pushConfigured, sendToUser } from "@/lib/push-server";
import { HABIT_COLUMNS, needsReminder, type Habit, type HabitEntry } from "@/lib/habits";
import { REMINDER_COLUMNS, REPEAT_LABEL, TZ, nextOccurrence, type Reminder } from "@/lib/reminders";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Lo llama el reloj de Supabase (pg_cron) cada minuto.
 * 1) Manda los recordatorios cuya hora ya llegó.
 * 2) A partir de las 9:00 (hora argentina), una vez por día: resumen de lo que vence hoy, en 7 y en 30 días.
 * 3) Hábitos con aviso: a su hora (hasta 30 min tarde), si ese día todavía no los marcaste.
 */
export const maxDuration = 30;

const DIGEST_HOUR = 9;
const DIGEST_DAYS = [0, 7, 30];

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const admin = supabaseAdmin();
  if (!secret || !admin || !pushConfigured()) {
    return Response.json({ error: "Faltan variables: CRON_SECRET, VAPID o SUPABASE_SECRET_KEY" }, { status: 500 });
  }
  const got = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const now = new Date();
  const today = now.toLocaleDateString("sv-SE", { timeZone: TZ });
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(now));

  const reminders = await sendDueReminders(admin, now, today);
  const digests = hour >= DIGEST_HOUR ? await sendExpiryDigests(admin, now, today) : 0;
  const habits = await sendHabitReminders(admin, now, today).catch(() => 0); // si falta la tabla, lo demás sigue
  return Response.json({ reminders, digests, habits });
}

type DueRow = Reminder & { item: { title: string } | null };

async function sendDueReminders(admin: SupabaseClient, now: Date, today: string) {
  const { data } = await admin
    .from("reminders")
    .select(`${REMINDER_COLUMNS},item:items(title)`)
    .is("done_at", null)
    .is("sent_at", null)
    .lte("remind_at", now.toISOString())
    .order("remind_at")
    .limit(100)
    .returns<DueRow[]>();

  let sent = 0;
  for (const r of data ?? []) {
    // Primero lo marcamos (así nunca sale dos veces); los que se repiten pasan a la próxima fecha
    const next =
      r.repeat === "nunca"
        ? { sent_at: now.toISOString() }
        : { remind_at: nextOccurrence(r.remind_at, r.repeat, now).toISOString(), sent_at: null };
    const { data: claimed } = await admin
      .from("reminders")
      .update(next)
      .eq("id", r.id)
      .eq("remind_at", r.remind_at)
      .is("sent_at", null)
      .select("id");
    if (!claimed?.length) continue;

    const body = r.item?.title && r.item.title !== r.title ? r.item.title : r.repeat !== "nunca" ? REPEAT_LABEL[r.repeat] : "Tocá para verlo";
    await sendToUser(admin, r.user_id, {
      title: `⏰ ${r.title}`,
      body,
      url: r.item_id ? `/?item=${r.item_id}` : "/?ver=recordatorios",
      tag: `rec-${r.id}`,
      badge: await badgeCount(admin, r.user_id, now, today),
    });
    sent++;
  }
  return sent;
}

async function sendExpiryDigests(admin: SupabaseClient, now: Date, today: string) {
  const { data: subs } = await admin.from("push_subscriptions").select("user_id");
  const users = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  const days = DIGEST_DAYS.map((n) => addDays(today, n));

  let sent = 0;
  for (const userId of users) {
    // Una sola vez por día: si ya existe el registro de hoy, no hace nada
    const { data: first } = await admin
      .from("push_digest_log")
      .upsert({ user_id: userId, day: today }, { onConflict: "user_id,day", ignoreDuplicates: true })
      .select("day");
    if (!first?.length) continue;

    const { data: items } = await admin
      .from("items")
      .select("id,title,expires_on")
      .eq("user_id", userId)
      .eq("expiry_hidden", false)
      .in("expires_on", days)
      .order("expires_on");
    if (!items?.length) continue;

    const when = (d: string) => {
      const n = DIGEST_DAYS[days.indexOf(d)];
      return n === 0 ? "hoy" : `en ${n} días`;
    };
    const badge = await badgeCount(admin, userId, now, today);
    if (items.length === 1) {
      const it = items[0];
      await sendToUser(admin, userId, {
        title: `⏳ ${it.title || "Algo"} vence ${when(it.expires_on)}`,
        body: "Tocá para verlo",
        url: `/?item=${it.id}`,
        tag: `vence-${today}`,
        badge,
      });
    } else {
      await sendToUser(admin, userId, {
        title: `⏳ ${items.length} vencimientos`,
        body: items.map((it) => `${it.title || "Sin título"}: ${when(it.expires_on)}`).join("\n"),
        url: "/?ver=vencimientos",
        tag: `vence-${today}`,
        badge,
      });
    }
    sent++;
  }
  return sent;
}

const HABIT_WINDOW_MIN = 30;

async function sendHabitReminders(admin: SupabaseClient, now: Date, today: string) {
  const parts = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23", timeZone: TZ }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const nowMin = Number(get("hour")) * 60 + Number(get("minute"));
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));

  const { data: habits } = await admin
    .from("habits")
    .select(HABIT_COLUMNS)
    .not("reminder_time", "is", null)
    .is("archived_at", null)
    .contains("reminder_days", [weekday])
    .or(`last_reminded_on.is.null,last_reminded_on.lt.${today}`)
    .returns<Habit[]>();

  let sent = 0;
  for (const h of habits ?? []) {
    const [hh, mm] = (h.reminder_time ?? "").split(":").map(Number);
    const at = hh * 60 + mm;
    if (!(nowMin >= at && nowMin < at + HABIT_WINDOW_MIN)) continue;

    // Primero lo marcamos como avisado hoy (así nunca sale dos veces)
    const { data: claimed } = await admin
      .from("habits")
      .update({ last_reminded_on: today })
      .eq("id", h.id)
      .or(`last_reminded_on.is.null,last_reminded_on.lt.${today}`)
      .select("id");
    if (!claimed?.length) continue;

    const { data: entry } = await admin
      .from("habit_entries")
      .select("habit_id,day,value,skipped,note")
      .eq("habit_id", h.id)
      .eq("day", today)
      .maybeSingle<HabitEntry>();
    if (!needsReminder({ ...h, target: Number(h.target) }, entry ? { ...entry, value: Number(entry.value) } : undefined)) continue;

    await sendToUser(admin, h.user_id, {
      title: `✅ ${h.name}`,
      body: h.question || (h.kind === "evitar" ? "Hoy también podés" : "¿Lo hiciste hoy?"),
      url: "/?tab=habitos",
      tag: `habit-${h.id}`,
    });
    sent++;
  }
  return sent;
}

/** Número rojo del ícono: cosas vencidas (no ocultas) + recordatorios atrasados. */
async function badgeCount(admin: SupabaseClient, userId: string, now: Date, today: string) {
  const [vencidos, atrasados] = await Promise.all([
    admin
      .from("items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("expiry_hidden", false)
      .lt("expires_on", today),
    admin
      .from("reminders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("repeat", "nunca")
      .is("done_at", null)
      .lte("remind_at", now.toISOString()),
  ]);
  return (vencidos.count ?? 0) + (atrasados.count ?? 0);
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
