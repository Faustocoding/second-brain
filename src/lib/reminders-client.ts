"use client";

import { apiPost, supabaseBrowser } from "./supabase-browser";
import { REMINDER_COLUMNS, nextOccurrence, type Reminder, type Repeat } from "./reminders";

export async function listReminders(): Promise<Reminder[]> {
  const { data, error } = await supabaseBrowser()
    .from("reminders")
    .select(REMINDER_COLUMNS)
    .is("done_at", null)
    .order("remind_at")
    .limit(200)
    .returns<Reminder[]>();
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function createReminder(r: { title: string; remindAt: Date; repeat: Repeat; itemId?: string | null }) {
  const { data: auth } = await supabaseBrowser().auth.getUser();
  if (!auth.user) throw new Error("Tu sesión expiró. Volvé a entrar.");
  const { data, error } = await supabaseBrowser()
    .from("reminders")
    .insert({
      user_id: auth.user.id,
      title: r.title.trim(),
      remind_at: r.remindAt.toISOString(),
      repeat: r.repeat,
      item_id: r.itemId ?? null,
    })
    .select(REMINDER_COLUMNS)
    .single<Reminder>();
  if (error || !data) throw new Error("No pude guardar el recordatorio: " + (error?.message ?? ""));
  return data;
}

async function patch(id: string, fields: Partial<Reminder>) {
  const { data, error } = await supabaseBrowser().from("reminders").update(fields).eq("id", id).select(REMINDER_COLUMNS).single<Reminder>();
  if (error || !data) throw new Error("No pude actualizarlo: " + (error?.message ?? ""));
  return data;
}

/** Hecho: los de una vez se cierran; los que se repiten pasan a la próxima fecha. */
export function completeReminder(r: Reminder) {
  if (r.repeat === "nunca") return patch(r.id, { done_at: new Date().toISOString() });
  return patch(r.id, { remind_at: nextOccurrence(r.remind_at, r.repeat).toISOString(), sent_at: null });
}

export function snoozeReminder(r: Reminder, until: Date) {
  return patch(r.id, { remind_at: until.toISOString(), sent_at: null });
}

export async function deleteReminder(id: string) {
  const { error } = await supabaseBrowser().from("reminders").delete().eq("id", id);
  if (error) throw new Error("No pude borrarlo: " + error.message);
}

export async function sendTestPush() {
  return apiPost<{ sent: number }>("/api/avisos/prueba", {});
}

export async function interpretReminder(texto: string) {
  const now = new Date();
  const ahora = `${now.toLocaleDateString("es-AR", { weekday: "long" })} ${now.toLocaleDateString("sv-SE")} ${now.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  return apiPost<{ titulo: string; fecha: string; hora: string; repetir: Repeat }>("/api/recordatorio", { texto, ahora });
}

/** Opciones rápidas: "en 1 hora", "mañana 9:00", etc. */
export function inHours(h: number) {
  const d = new Date();
  d.setMinutes(d.getMinutes() + h * 60, 0, 0);
  return d;
}
export function tomorrowAt(hour = 9) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d;
}
export function inDaysAt(days: number, hour = 9) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/** Para los inputs date/time del iPhone */
export function toLocalInputs(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
export function fromLocalInputs(date: string, time: string) {
  return new Date(`${date}T${time || "09:00"}:00`);
}
