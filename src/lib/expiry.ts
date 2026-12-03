import type { Item } from "./types";

/** Cuántos días antes empieza a avisar (naranja). */
export const SOON_DAYS = 30;

export type ExpiryState = { state: "vencido" | "hoy" | "pronto" | "vigente"; days: number; date: string };

/** Hoy en la zona horaria del teléfono, como AAAA-MM-DD. */
export function todayISO() {
  return new Date().toLocaleDateString("sv-SE");
}

function daysBetween(fromISO: string, toISO: string) {
  const a = Date.UTC(+fromISO.slice(0, 4), +fromISO.slice(5, 7) - 1, +fromISO.slice(8, 10));
  const b = Date.UTC(+toISO.slice(0, 4), +toISO.slice(5, 7) - 1, +toISO.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function expiryOf(item: Pick<Item, "expires_on">, today = todayISO()): ExpiryState | null {
  if (!item.expires_on) return null;
  const days = daysBetween(today, item.expires_on);
  const state = days < 0 ? "vencido" : days === 0 ? "hoy" : days <= SOON_DAYS ? "pronto" : "vigente";
  return { state, days, date: item.expires_on };
}

/** Texto corto para etiquetas: "Vencido", "Vence hoy", "Vence en 5 días". */
export function expiryLabel(e: ExpiryState) {
  if (e.state === "vencido") return "Vencido";
  if (e.state === "hoy") return "Vence hoy";
  if (e.days === 1) return "Vence mañana";
  return `Vence en ${e.days} días`;
}

export function fechaLarga(iso: string) {
  return new Date(iso + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}
