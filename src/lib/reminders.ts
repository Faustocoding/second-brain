export type Repeat = "nunca" | "semanal" | "mensual" | "anual";

export type Reminder = {
  id: string;
  user_id: string;
  item_id: string | null;
  title: string;
  remind_at: string;
  repeat: Repeat;
  sent_at: string | null;
  done_at: string | null;
  created_at: string;
};

export const REMINDER_COLUMNS = "id,user_id,item_id,title,remind_at,repeat,sent_at,done_at,created_at";

export const REPEAT_LABEL: Record<Repeat, string> = {
  nunca: "Una vez",
  semanal: "Cada semana",
  mensual: "Cada mes",
  anual: "Cada año",
};

/** Zona horaria de la persona (Argentina no cambia de horario, así que sumar en UTC respeta la hora local). */
export const TZ = "America/Argentina/Buenos_Aires";

/** Próxima fecha de un recordatorio que se repite, siempre posterior a `after`. */
export function nextOccurrence(fromISO: string, repeat: Repeat, after = new Date()): Date {
  const start = new Date(fromISO);
  if (repeat === "nunca") return start;
  const day = start.getUTCDate();
  const d = new Date(start);
  let n = 0;
  while (d <= after && n++ < 1000) {
    if (repeat === "semanal") d.setUTCDate(d.getUTCDate() + 7);
    else {
      // Sumar meses sin desbordar: un 31 pasa al último día de los meses más cortos
      const months = repeat === "mensual" ? 1 : 12;
      const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes()));
      const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
      target.setUTCDate(Math.min(day, lastDay));
      d.setTime(target.getTime());
    }
  }
  return d;
}

/** Atrasado = ya pasó la hora y no lo marcaste como hecho (solo los de una vez). */
export function isOverdue(r: Reminder, now = new Date()) {
  return !r.done_at && r.repeat === "nunca" && new Date(r.remind_at) <= now;
}

/** "Hoy 18:00", "Mañana 9:00", "Jue 12 dic 9:00", "12 dic 2027 9:00". */
export function whenLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("es-AR", { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: TZ });
  const key = (x: Date) => x.toLocaleDateString("sv-SE", { timeZone: TZ });
  const dayMs = 86_400_000;
  if (key(d) === key(now)) return `Hoy ${time}`;
  if (key(d) === key(new Date(now.getTime() + dayMs))) return `Mañana ${time}`;
  if (key(d) === key(new Date(now.getTime() - dayMs))) return `Ayer ${time}`;
  const sameYear = key(d).slice(0, 4) === key(now).slice(0, 4);
  const date = d.toLocaleDateString("es-AR", {
    weekday: Math.abs(d.getTime() - now.getTime()) < 6 * dayMs ? "short" : undefined,
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
    timeZone: TZ,
  });
  return `${date.charAt(0).toUpperCase()}${date.slice(1)} ${time}`;
}
