"use client";

import { useState } from "react";
import { HABIT_COLORS, freqLabel, habitColor, type Habit, type HabitKind, type TargetType } from "@/lib/habits";
import type { HabitInput } from "@/lib/habits-client";
import { IconBell, IconCheck } from "./icons";
import { Segmented, Stepper } from "./HabitParts";
import { Sheet } from "./motion";

type FreqMode = "diario" | "semana" | "mes" | "cada";

const KINDS = [
  ["si_no", "Sí / No"],
  ["cantidad", "Cantidad"],
  ["evitar", "Evitar"],
] as const;
const KIND_HINT: Record<HabitKind, string> = {
  si_no: "Lo marcás cuando lo hacés. Ej: meditar, ir al gym.",
  cantidad: "Anotás cuánto. Ej: vasos de agua, minutos de lectura.",
  evitar: "Solo lo marcás si caés. Los días sin marcar cuentan como logrados.",
};
const WEEK = [
  [1, "L"],
  [2, "M"],
  [3, "M"],
  [4, "J"],
  [5, "V"],
  [6, "S"],
  [0, "D"],
] as const;
const WEEK_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Sugerencias para arrancar (estado vacío). */
export const SUGGESTIONS: { label: string; draft: Partial<HabitInput> }[] = [
  { label: "💧 Tomar agua", draft: { name: "Tomar agua", question: "¿Cuántos vasos tomaste?", kind: "cantidad", unit: "vasos", target: 8, color: "azul" } },
  { label: "🧘 Meditar", draft: { name: "Meditar", question: "¿Meditaste hoy?", kind: "si_no", color: "violeta" } },
  { label: "🏋️ Gym 3 por semana", draft: { name: "Gym", question: "¿Fuiste al gym?", kind: "si_no", freq_num: 3, freq_den: 7, color: "naranja" } },
  { label: "🚭 No fumar", draft: { name: "No fumar", question: "¿Fumaste hoy?", kind: "evitar", color: "turquesa" } },
  { label: "📖 Leer", draft: { name: "Leer", question: "¿Cuántas páginas leíste?", kind: "cantidad", unit: "páginas", target: 20, color: "amarillo" } },
];

export const EMPTY_HABIT: HabitInput = {
  name: "",
  question: "",
  kind: "si_no",
  unit: "",
  target: 1,
  target_type: "al_menos",
  freq_num: 1,
  freq_den: 1,
  color: "naranja",
  reminder_time: null,
  reminder_days: [0, 1, 2, 3, 4, 5, 6],
  notes: "",
};

function modeOf(num: number, den: number): FreqMode {
  if (num === 1 && den === 1) return "diario";
  if (den === 7) return "semana";
  if (den === 30) return "mes";
  return "cada";
}

export default function HabitEditor({
  habit,
  draft,
  onClosed,
  onSave,
}: {
  habit?: Habit;
  draft?: Partial<HabitInput>;
  onClosed: () => void;
  onSave: (input: HabitInput) => Promise<void>;
}) {
  const start: HabitInput = { ...EMPTY_HABIT, ...draft, ...(habit ?? {}) };
  const [f, setF] = useState<HabitInput>(start);
  const [mode, setMode] = useState<FreqMode>(modeOf(start.freq_num, start.freq_den));
  const [targetText, setTargetText] = useState(String(start.target));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<HabitInput>) => setF((x) => ({ ...x, ...p }));

  const changeMode = (m: FreqMode) => {
    setMode(m);
    if (m === "diario") set({ freq_num: 1, freq_den: 1 });
    if (m === "semana") set({ freq_num: Math.min(Math.max(f.freq_num, 3), 6), freq_den: 7 });
    if (m === "mes") set({ freq_num: Math.min(Math.max(f.freq_num, 10), 29), freq_den: 30 });
    if (m === "cada") set({ freq_num: 1, freq_den: Math.max(2, f.freq_den === 7 || f.freq_den === 30 ? 2 : f.freq_den) });
  };

  const changeKind = (k: HabitKind) => {
    if (k === "evitar") {
      setMode("diario");
      set({ kind: k, freq_num: 1, freq_den: 1 });
    } else if (k === "cantidad") {
      const den = f.freq_den === 7 || f.freq_den === 30 ? f.freq_den : 1;
      setMode(modeOf(1, den));
      set({ kind: k, freq_num: 1, freq_den: den });
    } else set({ kind: k });
  };

  const target = Math.max(0, Number(targetText.replace(",", ".")) || 0);
  const final: HabitInput = {
    name: f.name.trim(),
    question: f.question.trim(),
    kind: f.kind,
    unit: f.kind === "cantidad" ? f.unit.trim() : "",
    target: f.kind === "cantidad" ? target : 1,
    target_type: f.kind === "cantidad" ? f.target_type : "al_menos",
    freq_num: f.freq_num,
    freq_den: f.freq_den,
    color: f.color,
    reminder_time: f.reminder_time,
    reminder_days: f.reminder_days,
    notes: f.notes.trim(),
  };
  const remindOn = !!f.reminder_time;

  return (
    <Sheet onClosed={onClosed} label={habit ? "Editar hábito" : "Nuevo hábito"}>
      {(close) => (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!final.name) return setError("Ponele un nombre.");
            if (final.kind === "cantidad" && !(final.target > 0) && final.target_type === "al_menos") return setError("Poné una meta mayor a 0.");
            if (remindOn && !final.reminder_days.length) return setError("Elegí al menos un día para el aviso.");
            setSaving(true);
            setError(null);
            try {
              await onSave(final);
              close();
            } catch (err) {
              setError((err as Error).message);
              setSaving(false);
            }
          }}
        >
          <div className="mb-4 flex items-center justify-between">
            <button type="button" onClick={() => close()} className="pressable -ml-1 px-1 py-1 text-[17px] text-accent-ink">
              Cancelar
            </button>
            <h2 className="text-[17px] font-semibold">{habit ? "Editar hábito" : "Nuevo hábito"}</h2>
            <button disabled={saving || !final.name} className="pressable -mr-1 px-1 py-1 text-[17px] font-semibold text-accent-ink disabled:opacity-40">
              {saving ? "…" : "Guardar"}
            </button>
          </div>

          <div className="card divide-y divide-line overflow-hidden">
            <input
              value={f.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Nombre (ej: Meditar)"
              aria-label="Nombre"
              maxLength={60}
              autoFocus={!habit && !draft}
              className="w-full bg-transparent px-4 py-3.5 text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-muted/70"
            />
            <input
              value={f.question}
              onChange={(e) => set({ question: e.target.value })}
              placeholder="Pregunta (ej: ¿Meditaste hoy?)"
              aria-label="Pregunta del aviso"
              maxLength={90}
              className="w-full bg-transparent px-4 py-3 text-[15px] outline-none placeholder:text-muted/70"
            />
          </div>

          <p className="mb-1.5 ml-1 mt-5 text-[13px] font-medium uppercase tracking-wide text-muted">Tipo</p>
          {habit ? (
            <p className="card px-4 py-3 text-[15px]">
              {KINDS.find(([k]) => k === f.kind)?.[1]}
              <span className="mt-0.5 block text-[13px] text-muted">El tipo no se cambia después de crearlo, así el historial no pierde sentido.</span>
            </p>
          ) : (
            <>
              <Segmented value={f.kind} options={KINDS} onChange={changeKind} label="Tipo de hábito" />
              <p key={f.kind} className="fade-step ml-1 mt-2 text-[13px] text-muted">
                {KIND_HINT[f.kind]}
              </p>
            </>
          )}

          {f.kind === "cantidad" && (
            <div className="fade-step card mt-3 divide-y divide-line overflow-hidden">
              <div className="px-4 py-3">
                <Segmented
                  value={f.target_type}
                  options={[
                    ["al_menos", "Al menos"],
                    ["como_maximo", "Como máximo"],
                  ] as const}
                  onChange={(v: TargetType) => set({ target_type: v })}
                  label="Tipo de meta"
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex-1 text-[15px]">Meta</span>
                <input
                  value={targetText}
                  onChange={(e) => setTargetText(e.target.value.replace(/[^\d.,]/g, ""))}
                  inputMode="decimal"
                  aria-label="Meta"
                  className="w-20 rounded-lg bg-surface-strong px-2 py-1.5 text-right font-semibold tabular-nums outline-none"
                />
                <input
                  value={f.unit}
                  onChange={(e) => set({ unit: e.target.value })}
                  placeholder="unidad"
                  aria-label="Unidad"
                  maxLength={20}
                  className="w-28 rounded-lg bg-surface-strong px-2 py-1.5 outline-none placeholder:text-muted/70"
                />
              </div>
              <div className="flex items-center gap-3 px-4 py-2.5">
                <span className="text-[15px]">Por</span>
                <div className="flex-1">
                  <Segmented
                    value={String(f.freq_den) as "1" | "7" | "30"}
                    options={[
                      ["1", "Día"],
                      ["7", "Semana"],
                      ["30", "Mes"],
                    ] as const}
                    onChange={(v) => set({ freq_num: 1, freq_den: Number(v) })}
                    label="Período de la meta"
                  />
                </div>
              </div>
            </div>
          )}

          {f.kind === "si_no" && (
            <>
              <p className="mb-1.5 ml-1 mt-5 text-[13px] font-medium uppercase tracking-wide text-muted">Frecuencia</p>
              <Segmented
                value={mode}
                options={[
                  ["diario", "Diario"],
                  ["semana", "Semana"],
                  ["mes", "Mes"],
                  ["cada", "Cada X días"],
                ] as const}
                onChange={changeMode}
                label="Frecuencia"
              />
              {mode !== "diario" && (
                <div className="fade-step card mt-3 flex items-center justify-between px-4 py-2.5">
                  <span className="text-[15px]">
                    {mode === "cada" ? "Cada cuántos días" : mode === "semana" ? "Veces por semana" : "Veces por mes"}
                  </span>
                  {mode === "cada" ? (
                    <Stepper value={f.freq_den} min={2} max={30} onChange={(n) => set({ freq_den: n })} label="Días" />
                  ) : (
                    <Stepper value={f.freq_num} min={1} max={mode === "semana" ? 6 : 29} onChange={(n) => set({ freq_num: n })} label="Veces" />
                  )}
                </div>
              )}
              <p className="ml-1 mt-2 text-[13px] text-muted">{freqLabel(final)}</p>
            </>
          )}

          <p className="mb-2 ml-1 mt-5 text-[13px] font-medium uppercase tracking-wide text-muted">Color</p>
          <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Color">
            {HABIT_COLORS.map((c) => (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={f.color === c.key}
                aria-label={c.label}
                onClick={() => set({ color: c.key })}
                className="pressable flex h-9 w-9 items-center justify-center rounded-full"
                style={{
                  background: habitColor(c.key),
                  boxShadow: f.color === c.key ? `0 0 0 2px var(--background), 0 0 0 4px ${habitColor(c.key)}` : undefined,
                }}
              >
                {f.color === c.key && <IconCheck size={18} strokeWidth={3} className="check-in text-white" />}
              </button>
            ))}
          </div>

          <p className="mb-1.5 ml-1 mt-5 text-[13px] font-medium uppercase tracking-wide text-muted">Aviso</p>
          <div className="card divide-y divide-line overflow-hidden">
            <label className="flex min-h-12 items-center gap-3 px-4 py-2">
              <IconBell size={19} className="shrink-0 text-muted" />
              <span className="flex-1 text-[15px]">Recordarme</span>
              <input
                type="checkbox"
                checked={remindOn}
                onChange={(e) => set({ reminder_time: e.target.checked ? (habit?.reminder_time ?? "20:00:00") : null })}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className={`relative h-[31px] w-[51px] rounded-full transition-colors duration-200 ${remindOn ? "bg-accent" : "bg-surface-strong"}`}
              >
                <span
                  className="absolute left-0.5 top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_4px_rgb(0_0_0/0.2)] transition-transform duration-300 ease-[var(--ease-out)]"
                  style={{ transform: remindOn ? "translateX(20px)" : "none" }}
                />
              </span>
            </label>
            {remindOn && (
              <div className="fade-step">
                <label className="flex min-h-12 items-center gap-3 px-4 py-2">
                  <span className="flex-1 text-[15px]">Hora</span>
                  <input
                    type="time"
                    value={(f.reminder_time ?? "20:00").slice(0, 5)}
                    onChange={(e) => e.target.value && set({ reminder_time: e.target.value + ":00" })}
                    className="bg-transparent text-right text-[15px] font-medium text-accent-ink outline-none"
                  />
                </label>
                <div className="flex justify-between gap-1 px-4 pb-3 pt-1" role="group" aria-label="Días del aviso">
                  {WEEK.map(([d, l]) => {
                    const on = f.reminder_days.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={WEEK_NAMES[d]}
                        onClick={() => set({ reminder_days: on ? f.reminder_days.filter((x) => x !== d) : [...f.reminder_days, d].sort() })}
                        className={`pressable h-9 w-9 rounded-full text-[14px] font-semibold transition-colors ${
                          on ? "bg-accent text-white" : "bg-surface-strong text-muted"
                        }`}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
                <p className="px-4 pb-3 text-[13px] text-muted">Si ya lo marcaste ese día, no te avisa.</p>
              </div>
            )}
          </div>

          <p className="mb-1.5 ml-1 mt-5 text-[13px] font-medium uppercase tracking-wide text-muted">Notas</p>
          <textarea
            value={f.notes}
            onChange={(e) => set({ notes: e.target.value })}
            rows={2}
            placeholder="Por qué lo hacés, cómo, lo que quieras"
            aria-label="Notas"
            className="field resize-none"
          />

          {error && <p className="mt-3 text-sm font-medium text-danger">{error}</p>}
          <button disabled={saving} className="btn btn-primary mt-5 w-full">
            {saving ? "Guardando…" : habit ? "Guardar cambios" : "Crear hábito"}
          </button>
        </form>
      )}
    </Sheet>
  );
}
