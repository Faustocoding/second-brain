import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";

export type PushPayload = {
  title: string;
  body?: string;
  /** Adónde lleva al tocar la notificación */
  url?: string;
  /** Notificaciones con el mismo tag se reemplazan en vez de apilarse */
  tag?: string;
  /** Número rojo en el ícono de la app */
  badge?: number;
};

let configured: boolean | null = null;

/** Configura las claves VAPID una sola vez. Devuelve false si faltan en el servidor. */
export function pushConfigured() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (configured = false);
  // Apple pide un "subject" https real (no localhost) o un mailto.
  // VAPID_SUBJECT es opcional: en Vercel usamos la dirección de producción del proyecto.
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const subject = process.env.VAPID_SUBJECT || (vercelUrl ? `https://${vercelUrl}` : "mailto:avisos@example.com");
  setVapidDetails(subject, pub, priv);
  return (configured = true);
}

/** Manda un aviso a todos los dispositivos de la persona. Borra los que ya no existen. */
export async function sendToUser(supabase: SupabaseClient, userId: string, payload: PushPayload) {
  const { data: subs } = await supabase.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", userId);
  let ok = 0;
  for (const s of subs ?? []) {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        TTL: 60 * 60 * 12,
        urgency: "high",
      });
      ok++;
      await supabase.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).eq("id", s.id);
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // 404 / 410: la suscripción ya no existe (ej. se borró la app de la pantalla de inicio)
      if (status === 404 || status === 410) await supabase.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("push error", status, (e as Error).message);
    }
  }
  return { sent: ok, devices: subs?.length ?? 0 };
}
