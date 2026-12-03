"use client";

import { useState } from "react";
import { formatValue, habitColor, type DayInfo, type Habit } from "@/lib/habits";
import { IconCheck, IconMinus, IconPlus, IconX } from "./icons";
import { Sheet } from "./motion";

export type EntryChange = { value: number; skipped: boolean } | null;

/** Qué pasa al tocar un día (como Loop): sí/no → hecho → salteado → vacío. */
export function nextEntry(h: Habit, info: DayInfo): EntryChange {
  if (h.kind === "si_no") {
    if (info.state === "hecho") return { value: 0, skipped: true };
    if (info.state === "salteado") return null;
    return { value: 1, skipped: false };
  }
  // evitar: limpio → caí → salteado → limpio
  if (info.state === "fallo") return { value: 0, skipped: true };
  if (info.state === "salteado") return null;
  return { value: 1, skipped: false };
}

export function stateLabel(h: Habit, info: DayInfo) {
  switch (info.state) {
    case "hecho":
      return "Hecho";
    case "auto":
      return "Cumplido por la frecuencia";
    case "no":
      return "Sin hacer";
    case "limpio":
      return "Sin caer";
    case "fallo":
      return "Caíste";
    case "salteado":
      return "Salteado";
    case "cantidad":
      return `${formatValue(info.value)}${h.unit ? ` ${h.unit}` : ""}${info.met ? ", meta cumplida" : ""}`;
    default:
      return "";
  }
}

const WD = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
export const shortDay = (iso: string) => {
  const d = new Date(iso + "T12:00:00Z");
  return { wd: WD[d.getUTCDay()], n: d.getUTCDate() };
};
export const fechaCorta = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
export const fechaDia = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Anillo de fuerza del hábito (0..1), en el color del hábito. */
export function ScoreRing({ score, color, size = 30, stroke = 3.5 }: { score: number; color: string; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-strong)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={habitColor(color)}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${Math.max(0.001, score) * c} ${c}`}
        className="transition-[stroke-dasharray] duration-500 ease-[var(--ease-out)]"
      />
    </svg>
  );
}

/** Celda de un día en la lista: tilde, cruz, guion o número. */
export function DayCell({ habit, info, onTap, label }: { habit: Habit; info: DayInfo; onTap: () => void; label: string }) {
  const hc = habitColor(habit.color);
  const empty = info.state === "futuro";
  let mark: React.ReactNode = null;
  switch (info.state) {
    case "hecho":
    case "limpio":
      mark = <IconCheck key="ok" size={22} strokeWidth={2.8} style={{ color: hc }} className={info.state === "hecho" ? "check-in" : ""} />;
      break;
    case "auto":
      mark = <IconCheck size={22} strokeWidth={2.8} style={{ color: hc, opacity: 0.35 }} />;
      break;
    case "fallo":
      mark = <IconX key="fail" size={19} strokeWidth={2.8} className="check-in text-foreground" />;
      break;
    case "no":
      mark = <IconX size={15} strokeWidth={2.4} className="text-muted/45" />;
      break;
    case "salteado":
      mark = <IconMinus size={18} strokeWidth={2.8} className="text-muted" />;
      break;
    case "antes":
      mark = <span className="h-1 w-1 rounded-full bg-muted/40" />;
      break;
    case "cantidad":
      mark = (
        <span className="flex flex-col items-center leading-none">
          <span className={`text-[14px] tabular-nums ${info.value > 0 ? "font-semibold text-foreground" : "text-muted/60"}`}>
            {info.value > 0 ? formatValue(info.value) : "0"}
          </span>
          <span
            className="mt-1 h-[3px] w-4 rounded-full transition-opacity duration-200"
            style={{ background: hc, opacity: info.met ? 1 : info.value > 0 ? 0.3 : 0 }}
          />
        </span>
      );
      break;
  }
  return (
    <button
      onClick={onTap}
      disabled={empty}
      aria-label={label}
      className="pressable flex h-11 w-10 items-center justify-center rounded-xl disabled:opacity-0"
    >
      {mark}
    </button>
  );
}

/** Hoja para anotar una cantidad (vasos, minutos, páginas…). */
export function AmountSheet({
  habit,
  day,
  info,
  onClosed,
  onSave,
}: {
  habit: Habit;
  day: string;
  info: DayInfo;
  onClosed: () => void;
  onSave: (e: EntryChange) => void;
}) {
  const [text, setText] = useState(info.state === "cantidad" && info.value > 0 ? String(info.value) : "");
  const value = Math.max(0, Number(text.replace(",", ".")) || 0);
  const step = (d: number) => setText(String(Math.max(0, Math.round((value + d) * 100) / 100)));
  const hc = habitColor(habit.color);
  const goal = `${habit.target_type === "como_maximo" ? "Máximo" : "Meta"}: ${formatValue(habit.target)}${habit.unit ? ` ${habit.unit}` : ""}`;

  return (
    <Sheet onClosed={onClosed} label={`Anotar ${habit.name}`}>
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close(() => onSave(value > 0 ? { value, skipped: false } : null));
          }}
        >
          <p className="text-center text-sm capitalize text-muted">{fechaDia(day)}</p>
          <h2 className="title-2 mt-0.5 text-center">{habit.name}</h2>

          <div className="mt-6 flex items-center justify-center gap-5">
            <button type="button" onClick={() => step(-1)} aria-label="Uno menos" className="pressable flex h-14 w-14 items-center justify-center rounded-full bg-surface-strong">
              <IconMinus size={24} strokeWidth={2.4} />
            </button>
            <label className="flex flex-col items-center">
              <input
                value={text}
                onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ""))}
                inputMode="decimal"
                enterKeyHint="done"
                placeholder="0"
                aria-label={`Cantidad${habit.unit ? ` en ${habit.unit}` : ""}`}
                className="w-32 bg-transparent text-center text-[52px] font-bold tabular-nums tracking-[-0.03em] outline-none placeholder:text-muted/40"
              />
              <span className="text-sm text-muted">{habit.unit || "cantidad"}</span>
            </label>
            <button type="button" onClick={() => step(1)} aria-label="Uno más" className="pressable flex h-14 w-14 items-center justify-center rounded-full bg-surface-strong">
              <IconPlus size={24} strokeWidth={2.4} />
            </button>
          </div>

          <div className="mx-auto mt-5 h-1.5 max-w-60 overflow-hidden rounded-full bg-surface-strong">
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-[var(--ease-out)]"
              style={{ width: `${Math.min(100, habit.target > 0 ? (value / habit.target) * 100 : 0)}%`, background: hc }}
            />
          </div>
          <p className="mt-2 text-center text-xs text-muted">{goal}</p>

          <button className="btn btn-primary mt-6 w-full">Guardar</button>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => close(() => onSave({ value: 0, skipped: true }))} className="btn btn-secondary">
              Saltear día
            </button>
            <button type="button" onClick={() => close(() => onSave(null))} className="btn btn-secondary text-danger">
              Borrar
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

/** Control segmentado estilo iOS (la píldora blanca se desliza). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
}) {
  const idx = Math.max(0, options.findIndex(([v]) => v === value));
  const n = options.length;
  return (
    <div className="relative grid rounded-xl bg-surface-strong/80 p-0.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} role="radiogroup" aria-label={label}>
      <span
        aria-hidden
        className="absolute bottom-0.5 left-0.5 top-0.5 rounded-[10px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.15)] transition-transform duration-300 ease-[var(--ease-out)]"
        style={{ width: `calc(${100 / n}% - ${4 / n}px)`, transform: `translateX(${idx * 100}%)` }}
      />
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`relative z-10 h-8 truncate rounded-[10px] px-1 text-[12.5px] font-semibold transition-colors ${value === v ? "text-foreground" : "text-muted"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** − 3 + para números chicos (veces por semana, cada X días). */
export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Menos" className="pressable flex h-8 w-8 items-center justify-center rounded-full bg-surface-strong disabled:opacity-35">
        <IconMinus size={16} strokeWidth={2.6} />
      </button>
      <span className="w-8 text-center text-[17px] font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Más" className="pressable flex h-8 w-8 items-center justify-center rounded-full bg-surface-strong disabled:opacity-35">
        <IconPlus size={16} strokeWidth={2.6} />
      </button>
    </div>
  );
}
