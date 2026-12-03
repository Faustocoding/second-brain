/**
 * Hábitos, al estilo Loop Habit Tracker (github.com/iSoron/uhabits).
 * La "fuerza" de un hábito usa la misma fórmula que Loop (Score.kt / ScoreList.kt), reescrita en TypeScript:
 * cada repetición lo fortalece un poco y cada día fallado lo debilita un poco; un mal día no borra todo.
 */

export type HabitKind = "si_no" | "cantidad" | "evitar";
export type TargetType = "al_menos" | "como_maximo";

export type Habit = {
  id: string;
  user_id: string;
  name: string;
  question: string;
  kind: HabitKind;
  unit: string;
  target: number;
  target_type: TargetType;
  freq_num: number;
  freq_den: number;
  color: string;
  reminder_time: string | null; // "HH:MM:SS"
  reminder_days: number[]; // 0 = domingo
  last_reminded_on: string | null;
  notes: string;
  position: number;
  archived_at: string | null;
  created_at: string;
};

export type HabitEntry = {
  habit_id: string;
  day: string; // AAAA-MM-DD
  value: number;
  skipped: boolean;
  note: string;
};

export const HABIT_COLUMNS =
  "id,user_id,name,question,kind,unit,target,target_type,freq_num,freq_den,color,reminder_time,reminder_days,last_reminded_on,notes,position,archived_at,created_at";
export const ENTRY_COLUMNS = "habit_id,day,value,skipped,note";

/** Paleta validada para daltonismo en claro y oscuro (los valores viven en globals.css como --hc-<clave>). */
export const HABIT_COLORS = [
  { key: "naranja", label: "Naranja" },
  { key: "azul", label: "Azul" },
  { key: "turquesa", label: "Turquesa" },
  { key: "amarillo", label: "Amarillo" },
  { key: "rosa", label: "Rosa" },
  { key: "verde", label: "Verde" },
  { key: "violeta", label: "Violeta" },
  { key: "rojo", label: "Rojo" },
] as const;

export const habitColor = (key: string) => `var(--hc-${HABIT_COLORS.some((c) => c.key === key) ? key : "naranja"})`;

/* ------------------------------------------------------------------ */
/* Fechas como números de día (sin problemas de zona horaria)          */
/* ------------------------------------------------------------------ */

const DAY = 86_400_000;
export const dayIndex = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
export const isoFromIndex = (i: number) => new Date(i * DAY).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoFromIndex(dayIndex(iso) + n);
export const weekdayOf = (iso: string) => new Date(dayIndex(iso) * DAY).getUTCDay(); // 0 = domingo
export const todayLocal = () => new Date().toLocaleDateString("sv-SE");
const localDayOf = (ts: string) => new Date(ts).toLocaleDateString("sv-SE");

/* ------------------------------------------------------------------ */
/* Textos                                                               */
/* ------------------------------------------------------------------ */

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("es-AR", { maximumFractionDigits: 2 }));
export const formatValue = (n: number) => fmt(n);

export function periodLabel(den: number) {
  return den === 1 ? "por día" : den === 7 ? "por semana" : den === 30 ? "por mes" : `cada ${den} días`;
}

export function freqLabel(h: Pick<Habit, "kind" | "freq_num" | "freq_den" | "target" | "target_type" | "unit">) {
  if (h.kind === "cantidad") {
    const meta = `${h.target_type === "como_maximo" ? "Como máximo" : "Al menos"} ${fmt(h.target)}${h.unit ? ` ${h.unit}` : ""}`;
    return `${meta} ${periodLabel(h.freq_den)}`;
  }
  const { freq_num: n, freq_den: d } = h;
  if (n === 1 && d === 1) return "Todos los días";
  if (d === 7) return `${n} ${n === 1 ? "vez" : "veces"} por semana`;
  if (d === 30) return `${n} ${n === 1 ? "vez" : "veces"} por mes`;
  if (n === 1) return `Cada ${d} días`;
  return `${n} veces cada ${d} días`;
}

/* ------------------------------------------------------------------ */
/* Análisis: fuerza, estado de cada día, rachas, estadísticas           */
/* ------------------------------------------------------------------ */

export type DayState =
  | "hecho" // sí/no: lo hiciste
  | "auto" // sí/no no diario: la frecuencia ya está cumplida (tilde suave, como Loop)
  | "no" // sí/no: no lo hiciste
  | "limpio" // evitar: no caíste
  | "fallo" // evitar: caíste
  | "cantidad" // cantidad: ver value / met
  | "salteado"
  | "antes" // antes de empezar el hábito
  | "futuro";

export type DayInfo = { state: DayState; value: number; met: boolean; note: string };

export type Streak = { start: string; end: string; length: number };

export type HabitAnalysis = {
  start: string;
  /** fuerza 0..1 de cada día desde `start` hasta hoy */
  scores: number[];
  score: number;
  monthDelta: number;
  yearDelta: number;
  total: number;
  current: Streak | null;
  best: Streak[];
  day: (iso: string) => DayInfo;
  /** ¿hoy ya está cumplido? (para "3 de 5 hoy") */
  doneToday: boolean;
};

const MULT = (freq: number) => Math.pow(0.5, Math.sqrt(freq) / 13);

export function analyze(h: Habit, entries: HabitEntry[], today = todayLocal()): HabitAnalysis {
  const byDay = new Map(entries.map((e) => [e.day, e]));
  const t = dayIndex(today);
  const firstEntry = entries.reduce((m, e) => Math.min(m, dayIndex(e.day)), Infinity);
  const s = Math.min(dayIndex(localDayOf(h.created_at)), firstEntry, t);
  const n = t - s + 1;

  const isNum = h.kind !== "si_no"; // "evitar" se calcula como cantidad "como máximo 0"
  const atMost = h.kind === "evitar" || (h.kind === "cantidad" && h.target_type === "como_maximo");
  const target = h.kind === "evitar" ? 0 : Math.max(0, Number(h.target) || 0);
  const freq = h.freq_num / h.freq_den;

  const raw: number[] = new Array(n);
  const skip: boolean[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const e = byDay.get(isoFromIndex(s + i));
    skip[i] = !!e?.skipped;
    const v = Number(e?.value ?? 0);
    raw[i] = h.kind === "cantidad" ? Math.max(0, v) : v > 0 ? 1 : 0;
  }

  // Fuerza (Loop ScoreList.recompute)
  let num = h.freq_num;
  let den = h.freq_den;
  if (!isNum && freq < 1) {
    // Loop duplica la ventana en hábitos sí/no no diarios para suavizar horarios irregulares
    num *= 2;
    den *= 2;
  }
  const scores: number[] = new Array(n);
  const windowVals: number[] = [];
  let rolling = 0;
  let prev = atMost ? 1 : 0;
  const mult = MULT(freq);
  // Suma en ventana sin salteados, también la guardamos para rachas de "cantidad"
  const windowSum: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (skip[i]) {
      scores[i] = prev;
      windowSum[i] = rolling;
      continue;
    }
    windowVals.push(raw[i]);
    rolling += raw[i];
    if (windowVals.length > den) rolling -= windowVals.shift()!;
    let pct: number;
    if (!isNum) pct = Math.min(1, rolling / num);
    else if (!atMost) pct = target > 0 ? Math.min(1, rolling / target) : 1;
    else pct = target > 0 ? Math.min(1, Math.max(0, 1 - (rolling - target) / target)) : rolling > 0 ? 0 : 1;
    prev = prev * mult + pct * (1 - mult);
    scores[i] = prev;
    windowSum[i] = rolling;
  }

  // Estado de cada día
  const realWindow = (i: number, len: number) => {
    let c = 0;
    for (let k = Math.max(0, i - len + 1); k <= i; k++) if (!skip[k]) c += raw[k];
    return c;
  };
  const info = (i: number): DayInfo => {
    if (i < 0) return { state: "antes", value: 0, met: false, note: "" };
    if (i >= n) return { state: "futuro", value: 0, met: false, note: "" };
    const e = byDay.get(isoFromIndex(s + i));
    const note = e?.note ?? "";
    if (skip[i]) return { state: "salteado", value: 0, met: true, note };
    if (h.kind === "si_no") {
      if (raw[i] > 0) return { state: "hecho", value: 1, met: true, note };
      if (h.freq_den > 1 && realWindow(i, h.freq_den) >= h.freq_num) return { state: "auto", value: 0, met: true, note };
      return { state: "no", value: 0, met: false, note };
    }
    if (h.kind === "evitar") return raw[i] > 0 ? { state: "fallo", value: 1, met: false, note } : { state: "limpio", value: 0, met: true, note };
    const v = raw[i];
    const met =
      h.freq_den === 1
        ? atMost
          ? v <= target
          : v >= target && v > 0
        : atMost
          ? realWindow(i, h.freq_den) <= target
          : realWindow(i, h.freq_den) >= target;
    return { state: "cantidad", value: v, met, note };
  };

  // Rachas: días seguidos cumplidos (los salteados no cortan)
  const runs: Streak[] = [];
  let runStart = -1;
  for (let i = 0; i <= n; i++) {
    const ok = i < n && info(i).met;
    if (ok && runStart < 0) runStart = i;
    if (!ok && runStart >= 0) {
      runs.push({ start: isoFromIndex(s + runStart), end: isoFromIndex(s + i - 1), length: i - runStart });
      runStart = -1;
    }
  }
  const todayOk = info(n - 1).met;
  const lastRun = runs[runs.length - 1];
  const current =
    lastRun && (lastRun.end === today || (!todayOk && lastRun.end === addDays(today, -1))) ? lastRun : null;
  const best = [...runs].sort((a, b) => b.length - a.length || b.end.localeCompare(a.end)).slice(0, 5);

  const scoreAt = (back: number) => (n - 1 - back >= 0 ? scores[n - 1 - back] : atMost ? 1 : 0);
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (h.kind === "si_no") total += raw[i] > 0 && !skip[i] ? 1 : 0;
    else if (h.kind === "evitar") total += raw[i] === 0 && !skip[i] ? 1 : 0;
    else total += skip[i] ? 0 : raw[i];
  }

  return {
    start: isoFromIndex(s),
    scores,
    score: scores[n - 1] ?? 0,
    monthDelta: (scores[n - 1] ?? 0) - scoreAt(30),
    yearDelta: (scores[n - 1] ?? 0) - scoreAt(365),
    total,
    current,
    best,
    day: (iso: string) => info(dayIndex(iso) - s),
    doneToday: h.kind === "evitar" ? info(n - 1).state !== "fallo" : todayOk,
  };
}

/** Totales por semana (lunes a domingo) para el gráfico de historial. */
export function weeklyTotals(h: Habit, entries: HabitEntry[], weeks: number, today = todayLocal()) {
  const t = dayIndex(today);
  const monday = t - ((weekdayOf(today) + 6) % 7);
  const byDay = new Map(entries.map((e) => [e.day, e]));
  const out: { week: string; value: number }[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = monday - w * 7;
    let v = 0;
    for (let d = start; d < start + 7 && d <= t; d++) {
      const e = byDay.get(isoFromIndex(d));
      if (e?.skipped) continue;
      if (h.kind === "cantidad") v += Number(e?.value ?? 0);
      else if (h.kind === "si_no") v += Number(e?.value ?? 0) > 0 ? 1 : 0;
      else v += Number(e?.value ?? 0) > 0 ? 0 : 1; // evitar: días limpios
    }
    out.push({ week: isoFromIndex(start), value: v });
  }
  return out;
}

/** ¿Hace falta el aviso de hoy? (no, si ya lo hiciste o lo salteaste) */
export function needsReminder(h: Habit, todayEntry: HabitEntry | undefined) {
  if (!todayEntry) return true;
  if (todayEntry.skipped) return false;
  const v = Number(todayEntry.value);
  if (h.kind === "si_no") return !(v > 0);
  if (h.kind === "cantidad") return h.target_type === "al_menos" && v < Number(h.target);
  return true; // evitar: el aviso es un recordatorio, sirve igual
}
