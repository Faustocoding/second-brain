"use client";

import { useMemo, useState } from "react";
import { addDays, dayIndex, isoFromIndex, weekdayOf, type Habit, type HabitAnalysis } from "@/lib/habits";
import { IconChevronRight, IconFlame } from "./icons";
import { fechaDia } from "./HabitParts";
import StrengthInfo, { InfoButton } from "./StrengthInfo";

const OPEN_KEY = "cerebro:resumen-abierto";
const WEEKS = 17;
const LETTERS = ["L", "M", "M", "J", "V", "S", "D"];
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

type DayStat = { n: number; done: number };

/** Cuántos hábitos tocaban ese día y cuántos cumpliste (los salteados cuentan como cumplidos). */
function statOf(habits: Habit[], analyses: Map<string, HabitAnalysis>, iso: string): DayStat {
  let n = 0;
  let done = 0;
  for (const h of habits) {
    const info = analyses.get(h.id)?.day(iso);
    if (!info || info.state === "antes" || info.state === "futuro") continue;
    n++;
    if (info.met) done++;
  }
  return { n, done };
}

function Ring({ value, size, stroke }: { value: number; size: number; stroke: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-strong)" strokeWidth={stroke} />
      {value > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${value * c} ${c}`}
          className="transition-[stroke-dasharray] duration-500 ease-[var(--ease-out)]"
        />
      )}
    </svg>
  );
}

/** Escala de un solo tono (naranja) para el mapa: más fuerte = más hábitos cumplidos. */
const heat = (s: DayStat) => {
  if (!s.n) return { background: "var(--surface-strong)", opacity: 0.45 };
  const p = s.done / s.n;
  if (p === 0) return { background: "var(--surface-strong)" };
  const mix = p < 0.34 ? 30 : p < 0.67 ? 55 : p < 1 ? 78 : 100;
  return { background: `color-mix(in srgb, var(--accent) ${mix}%, var(--surface-strong))` };
};

export default function HabitOverview({ habits, analyses, today }: { habits: Habit[]; analyses: Map<string, HabitAnalysis>; today: string }) {
  const [open, setOpen] = useState(() => typeof window !== "undefined" && localStorage.getItem(OPEN_KEY) === "1");
  const [picked, setPicked] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const toggle = () => {
    setOpen((o) => {
      localStorage.setItem(OPEN_KEY, o ? "0" : "1");
      return !o;
    });
  };

  const t = dayIndex(today);
  const monday = t - ((weekdayOf(today) + 6) % 7);

  const { todayStat, strength, monthDelta, streak, week, grid } = useMemo(() => {
    const stat = (iso: string) => statOf(habits, analyses, iso);
    const todayStat = stat(today);
    const scores = habits.map((h) => analyses.get(h.id)!);
    const strength = scores.length ? scores.reduce((s, a) => s + a.score, 0) / scores.length : 0;
    const monthDelta = scores.length ? scores.reduce((s, a) => s + a.monthDelta, 0) / scores.length : 0;

    // Días perfectos seguidos (hoy suma si ya está completo; si no, no corta la racha)
    let streak = 0;
    for (let i = todayStat.n && todayStat.done === todayStat.n ? 0 : 1; i < 730; i++) {
      const s = stat(addDays(today, -i));
      if (!s.n || s.done < s.n) break;
      streak++;
    }

    const week = Array.from({ length: 7 }, (_, d) => {
      const iso = isoFromIndex(monday + d);
      return { iso, future: monday + d > t, ...stat(iso) };
    });
    const grid = Array.from({ length: WEEKS }, (_, w) => {
      const start = monday - (WEEKS - 1 - w) * 7;
      return Array.from({ length: 7 }, (_, d) => {
        const iso = isoFromIndex(start + d);
        return { iso, future: start + d > t, ...stat(iso) };
      });
    });
    return { todayStat, strength, monthDelta, streak, week, grid };
  }, [habits, analyses, today, monday, t]);

  const todayPct = todayStat.n ? todayStat.done / todayStat.n : 0;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const pickedStat = picked ? statOf(habits, analyses, picked) : null;

  return (
    <section className="card mb-3 overflow-hidden" aria-label="Resumen de hábitos">
      <div className="px-4 pt-4">
        <div className="flex items-center gap-4">
          <div className="relative flex shrink-0 items-center justify-center">
            <Ring value={todayPct} size={74} stroke={8} />
            <span className="absolute flex flex-col items-center leading-none">
              <span className="text-[19px] font-bold tabular-nums tracking-[-0.02em]">{pct(todayPct)}</span>
              <span className="mt-0.5 text-[10px] font-medium text-muted">hoy</span>
            </span>
          </div>
          <dl className="grid flex-1 gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-[13px] text-muted">Hoy</dt>
              <dd className="text-[15px] font-semibold tabular-nums">
                {todayStat.done} de {todayStat.n}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="flex items-center gap-1 text-[13px] text-muted">
                Fuerza promedio <InfoButton onClick={() => setInfo(true)} label="Qué es la fuerza" />
              </dt>
              <dd className="text-[15px] font-semibold tabular-nums">
                {pct(strength)}
                <span className="ml-1.5 text-[12px] font-medium text-muted">
                  {monthDelta >= 0 ? "+" : "−"}
                  {Math.abs(Math.round(monthDelta * 100))}% mes
                </span>
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-[13px] text-muted">Días perfectos</dt>
              <dd className="flex items-center gap-1 text-[15px] font-semibold tabular-nums">
                {streak > 0 && <IconFlame size={14} className="text-accent" />}
                {streak} {streak === 1 ? "día" : "días"}
              </dd>
            </div>
          </dl>
        </div>

      </div>
      <button onClick={toggle} aria-expanded={open} aria-label={open ? "Ocultar calendario" : "Ver calendario"} className="block w-full px-4 pb-4 pt-4 text-left">
        {/* La semana */}
        <div className="grid grid-cols-7">
          {week.map((d) => {
            const isToday = d.iso === today;
            return (
              <div key={d.iso} className="flex flex-col items-center gap-1">
                <span className={`text-[11px] font-semibold ${isToday ? "text-accent-ink" : "text-muted"}`}>{LETTERS[(weekdayOf(d.iso) + 6) % 7]}</span>
                {d.future || !d.n ? (
                  <span className="flex h-7 w-7 items-center justify-center">
                    <span className="h-1 w-1 rounded-full bg-muted/40" />
                  </span>
                ) : (
                  <span className="relative flex items-center justify-center">
                    <Ring value={d.done / d.n} size={28} stroke={4} />
                    {d.done === d.n && <span className="absolute h-1.5 w-1.5 rounded-full bg-accent" />}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <span className="mt-2 flex items-center justify-center gap-1 text-[12px] font-medium text-muted">
          {open ? "Ocultar" : "Ver calendario"}
          <IconChevronRight size={13} strokeWidth={2.4} className={`transition-transform duration-300 ease-[var(--ease-out)] ${open ? "-rotate-90" : "rotate-90"}`} />
        </span>
      </button>

      {/* Mapa de los últimos meses (se despliega) */}
      <div className="grid transition-[grid-template-rows] duration-300 ease-[var(--ease-out)]" style={{ gridTemplateRows: open ? "1fr" : "0fr" }}>
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-line px-4 pb-4 pt-3" inert={!open}>
            <div className="flex gap-1.5">
              <div className="mt-[17px] grid shrink-0 grid-rows-7 gap-[3px] text-[10px] text-muted" aria-hidden>
                {LETTERS.map((l, i) => (
                  <span key={i} className="flex h-[15px] w-3 items-center justify-center">
                    {i % 2 === 0 ? l : ""}
                  </span>
                ))}
              </div>
              <div className="grid flex-1 gap-[3px]" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}>
                {grid.map((col, w) => {
                  const first = col[0].iso;
                  const label = w === 0 || Number(first.slice(8)) <= 7 ? MES[Number(first.slice(5, 7)) - 1] : "";
                  return (
                    <div key={first} className="flex min-w-0 flex-col gap-[3px]">
                      <span className="h-[14px] overflow-visible whitespace-nowrap text-[10px] text-muted" aria-hidden>
                        {label}
                      </span>
                      {col.map((d) =>
                        d.future ? (
                          <span key={d.iso} className="aspect-square w-full max-w-[15px]" />
                        ) : (
                          <button
                            key={d.iso}
                            onClick={() => setPicked(d.iso)}
                            aria-label={`${fechaDia(d.iso)}: ${d.n ? `${d.done} de ${d.n}` : "sin hábitos"}`}
                            className={`aspect-square w-full max-w-[15px] rounded-[4px] ${d.iso === today ? "ring-[1.5px] ring-foreground/70" : ""} ${picked === d.iso ? "ring-2 ring-foreground" : ""}`}
                            style={heat(d)}
                          />
                        ),
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <p className="min-h-[18px] text-[13px] text-muted" aria-live="polite">
                {picked && pickedStat ? (
                  <>
                    <span className="capitalize">{fechaDia(picked)}</span>: {pickedStat.n ? `${pickedStat.done} de ${pickedStat.n}` : "sin hábitos"}
                  </>
                ) : (
                  "Tocá un día para ver cuánto cumpliste"
                )}
              </p>
              <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted" aria-hidden>
                Menos
                {[{ n: 1, done: 0 }, { n: 3, done: 1 }, { n: 2, done: 1 }, { n: 4, done: 3 }, { n: 1, done: 1 }].map((s, i) => (
                  <span key={i} className="h-2.5 w-2.5 rounded-[3px]" style={heat(s)} />
                ))}
                Más
              </span>
            </div>
          </div>
        </div>
      </div>
      {info && <StrengthInfo onClosed={() => setInfo(false)} />}
    </section>
  );
}
