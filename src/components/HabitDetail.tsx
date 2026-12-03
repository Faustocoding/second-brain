"use client";

import { useMemo, useState } from "react";
import { formatValue, freqLabel, habitColor, weekdayOf, weeklyTotals, type Habit, type HabitAnalysis, type HabitEntry } from "@/lib/habits";
import { IconArchive, IconBell, IconChevronLeft, IconFlame, IconInfo, IconTrash } from "./icons";
import StrengthInfo from "./StrengthInfo";
import { BarChart, Calendar, ScoreChart, Streaks } from "./HabitCharts";
import { ScoreRing, fechaCorta, fechaDia, stateLabel } from "./HabitParts";
import { useDragToDismiss, useLockBodyScroll, usePresence } from "./motion";

const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WD_SHORT = ["D", "L", "M", "M", "J", "V", "S"];
const WD_LONG = ["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"];

export default function HabitDetail({
  habit,
  analysis: a,
  entries,
  today,
  onClosed,
  onTapDay,
  onEdit,
  onArchive,
  onDelete,
}: {
  habit: Habit;
  analysis: HabitAnalysis;
  entries: HabitEntry[];
  today: string;
  onClosed: () => void;
  onTapDay: (iso: string) => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { open, close } = usePresence(onClosed);
  const { panel, handlers: edgeSwipe } = useDragToDismiss({ axis: "x", onDismiss: () => close(), edgeOnly: true });
  useLockBodyScroll();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [info, setInfo] = useState(false);
  const hc = habitColor(habit.color);

  const unit = habit.kind === "cantidad" ? habit.unit || "en total" : habit.kind === "evitar" ? "días limpios" : "veces";
  const weekly = useMemo(
    () =>
      weeklyTotals(habit, entries, 12, today).map((w) => ({
        label: fechaCorta(w.week).split(" ")[0],
        full: `Semana del ${fechaCorta(w.week)}`,
        value: w.value,
      })),
    [habit, entries, today],
  );
  const byWeekday = useMemo(() => {
    const c = [0, 0, 0, 0, 0, 0, 0];
    for (const e of entries) {
      if (e.skipped) continue;
      if (habit.kind === "cantidad") c[weekdayOf(e.day)] += Number(e.value);
      else if (Number(e.value) > 0) c[weekdayOf(e.day)] += 1;
    }
    return WD_ORDER.map((d) => ({ label: WD_SHORT[d], full: WD_LONG[d], value: c[d] }));
  }, [entries, habit.kind]);

  const delta = (d: number) => `${d >= 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))}%`;
  const describe = (iso: string, info: Parameters<typeof stateLabel>[1]) => {
    const s = stateLabel(habit, info);
    return `${fechaDia(iso)}${s ? `: ${s}` : ""}`;
  };

  return (
    <div
      ref={panel}
      data-state={open ? "open" : "closed"}
      className="push-page fixed inset-0 z-50 flex touch-pan-y flex-col bg-background"
      role="dialog"
      aria-modal
      aria-label={habit.name}
      {...edgeSwipe}
    >
      <div className="flex-1 overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
        <div className="material sticky top-0 z-20 flex items-center justify-between gap-2 px-2 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
          <button onClick={() => close()} className="pressable flex items-center gap-0.5 rounded-full py-2 pl-1 pr-3 text-[17px] text-accent-ink">
            <IconChevronLeft size={24} strokeWidth={2.2} /> Hábitos
          </button>
          <button onClick={onEdit} className="pressable rounded-full px-3 py-2 text-[17px] text-accent-ink">
            Editar
          </button>
        </div>

        <div className="space-y-3 px-4">
          {/* Encabezado */}
          <div className="flex items-center gap-3 pb-1 pt-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: hc }} aria-hidden />
            <div className="min-w-0">
              <h1 className="title-2 break-words">{habit.name}</h1>
              <p className="mt-0.5 text-sm text-muted">
                {habit.kind === "evitar" ? "Evitar · todos los días" : freqLabel(habit)}
                {habit.reminder_time && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    <IconBell size={13} /> {habit.reminder_time.slice(0, 5)}
                  </span>
                )}
              </p>
            </div>
          </div>
          {habit.question && <p className="-mt-1 text-[15px] text-muted">{habit.question}</p>}

          {/* Resumen */}
          <section className="card flex items-center gap-4 p-4" aria-label="Resumen">
            <div className="relative flex items-center justify-center">
              <ScoreRing score={a.score} color={habit.color} size={76} stroke={8} />
              <span className="absolute text-[19px] font-bold tabular-nums tracking-[-0.02em]">{Math.round(a.score * 100)}%</span>
            </div>
            <dl className="grid flex-1 grid-cols-2 gap-x-3 gap-y-2.5">
              <Stat label="Este mes" value={delta(a.monthDelta)} />
              <Stat label="Este año" value={delta(a.yearDelta)} />
              <Stat label={habit.kind === "cantidad" ? `Total (${habit.unit || "cantidad"})` : habit.kind === "evitar" ? "Días limpios" : "Veces en total"} value={formatValue(a.total)} />
              <Stat
                label="Racha actual"
                value={
                  <span className="inline-flex items-center gap-1">
                    {a.current && a.current.length > 1 && <IconFlame size={15} className="text-accent" />}
                    {a.current ? `${a.current.length} ${a.current.length === 1 ? "día" : "días"}` : "—"}
                  </span>
                }
              />
            </dl>
          </section>
          <button onClick={() => setInfo(true)} className="pressable flex items-center gap-1.5 px-1 text-[13px] font-medium text-accent-ink">
            <IconInfo size={15} strokeWidth={2.2} /> ¿Qué es la fuerza?
          </button>

          <ScoreChart scores={a.scores} start={a.start} color={habit.color} />
          <Calendar today={today} color={habit.color} day={a.day} onTap={onTapDay} describe={describe} />
          <BarChart title="Por semana" bars={weekly} color={habit.color} unit={unit} />
          <Streaks best={a.best} color={habit.color} />
          <BarChart
            title={habit.kind === "evitar" ? "Caídas por día" : "Por día de la semana"}
            bars={byWeekday}
            color={habit.color}
            unit={habit.kind === "cantidad" ? habit.unit || "" : habit.kind === "evitar" ? "caídas" : "veces"}
          />

          {habit.notes && (
            <section className="card p-4">
              <h3 className="mb-1 text-[15px] font-semibold">Notas</h3>
              <p className="whitespace-pre-wrap text-[15px] text-muted">{habit.notes}</p>
            </section>
          )}

          <div className="card divide-y divide-line overflow-hidden">
            <button onClick={() => close(onArchive)} className="pressable flex w-full items-center gap-3 px-4 py-3.5 text-left text-[16px]">
              <IconArchive size={20} className="text-muted" />
              {habit.archived_at ? "Volver a la lista" : "Archivar"}
              <span className="ml-auto text-[13px] text-muted">{habit.archived_at ? "" : "se guarda el historial"}</span>
            </button>
            {confirmDelete ? (
              <div className="fade-step flex items-center gap-2 px-4 py-2.5">
                <span className="flex-1 text-[15px]">¿Borrar todo el historial?</span>
                <button onClick={() => setConfirmDelete(false)} className="btn btn-secondary h-9 px-3 text-[14px]">
                  No
                </button>
                <button onClick={() => close(onDelete)} className="btn h-9 bg-danger px-3 text-[14px] text-white">
                  Borrar
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} className="pressable flex w-full items-center gap-3 px-4 py-3.5 text-left text-[16px] text-danger">
                <IconTrash size={20} /> Borrar hábito
              </button>
            )}
          </div>
          <p className="pb-2 text-center text-[12px] text-muted">Desde el {fechaCorta(a.start)}</p>
        </div>
      </div>
      {info && <StrengthInfo onClosed={() => setInfo(false)} />}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[12px] text-muted">{label}</dt>
      <dd className="text-[17px] font-semibold tabular-nums tracking-[-0.01em]">{value}</dd>
    </div>
  );
}
