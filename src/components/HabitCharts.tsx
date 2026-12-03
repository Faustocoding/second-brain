"use client";

import { useEffect, useRef, useState } from "react";
import { addDays, dayIndex, formatValue, habitColor, isoFromIndex, weekdayOf, type DayInfo, type Streak } from "@/lib/habits";
import { fechaCorta } from "./HabitParts";

/* Reglas: una serie por gráfico (sin leyenda), línea de 2px, relleno 10%, grilla finita,
   el texto siempre en colores de texto (nunca en el color del hábito), tocar muestra el valor. */

const pct = (x: number) => `${Math.round(x * 100)}%`;

/* ------------------------------------------------------------------ */
/* Fuerza en el tiempo                                                  */
/* ------------------------------------------------------------------ */

const RANGES = [
  ["1M", 30],
  ["3M", 90],
  ["1A", 365],
  ["Todo", Infinity],
] as const;

export function ScoreChart({ scores, start, color }: { scores: number[]; start: string; color: string }) {
  const [range, setRange] = useState<(typeof RANGES)[number][0]>("3M");
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const days = RANGES.find(([k]) => k === range)![1];
  const from = Math.max(0, scores.length - (Number.isFinite(days) ? days : scores.length));
  // Hasta ~120 puntos: si hay más, tomamos uno cada k días (siempre incluyendo hoy)
  const k = Math.max(1, Math.ceil((scores.length - from) / 120));
  const idx: number[] = [];
  for (let i = scores.length - 1; i >= from; i -= k) idx.unshift(i);
  if (idx.length === 1) idx.unshift(Math.max(0, idx[0] - 1));
  const pts = idx.map((i) => ({ i, v: scores[i] ?? 0, day: addDays(start, i) }));
  const n = pts.length;
  const W = 300;
  const H = 120;
  const x = (j: number) => (n <= 1 ? 0 : (j / (n - 1)) * W);
  const y = (v: number) => H - v * H;
  const line = pts.map((p, j) => `${j ? "L" : "M"}${x(j).toFixed(2)},${y(p.v).toFixed(2)}`).join("");
  const area = `${line}L${W},${H}L0,${H}Z`;

  const pick = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || n < 2) return;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1)))));
  };
  const sel = hover !== null && hover < n ? pts[hover] : null;
  const last = pts[n - 1];
  const first = pts[0];

  return (
    <section className="card p-4" aria-labelledby="fuerza-t">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 id="fuerza-t" className="text-[15px] font-semibold">
          Fuerza
        </h3>
        <div className="flex rounded-lg bg-surface-strong/80 p-0.5" role="radiogroup" aria-label="Período">
          {RANGES.map(([key]) => (
            <button
              key={key}
              role="radio"
              aria-checked={range === key}
              onClick={() => {
                setRange(key);
                setHover(null);
              }}
              className={`h-7 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${range === key ? "bg-surface text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.12)]" : "text-muted"}`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        {/* Eje Y: 100 / 50 / 0 */}
        <div className="flex h-[140px] flex-col justify-between py-0 text-right text-[11px] tabular-nums leading-none text-muted" aria-hidden>
          <span>100%</span>
          <span>50%</span>
          <span>0%</span>
        </div>
        <div
          ref={box}
          className="relative h-[140px] flex-1 touch-pan-y select-none"
          onPointerDown={(e) => pick(e.clientX)}
          onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          aria-hidden
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-x-0 top-[5px] h-[130px] w-full overflow-visible">
            {[0, 0.5, 1].map((g) => (
              <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={area} fill={habitColor(color)} opacity={0.1} />
            <path d={line} fill="none" stroke={habitColor(color)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            {sel && <line x1={x(hover!)} x2={x(hover!)} y1={0} y2={H} stroke="var(--muted)" strokeOpacity={0.4} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          </svg>
          {/* Punto marcado (HTML para que sea redondo aunque el SVG se estire) */}
          {(sel ?? last) && (
            <span
              className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: `${(x(sel ? hover! : n - 1) / W) * 100}%`,
                top: 5 + (y((sel ?? last).v) / H) * 130,
                background: habitColor(color),
                boxShadow: "0 0 0 2px var(--surface)",
              }}
            />
          )}
          {sel && (
            <span
              className="fade-step pointer-events-none absolute -top-1 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-[12px] font-semibold text-background shadow-md"
              style={{ left: `clamp(2.5rem, ${(x(hover!) / W) * 100}%, calc(100% - 2.5rem))` }}
            >
              {pct(sel.v)} · {fechaCorta(sel.day)}
            </span>
          )}
        </div>
      </div>
      <div className="ml-10 mt-1.5 flex justify-between text-[11px] text-muted" aria-hidden>
        <span>{fechaCorta(first.day)}</span>
        <span>Hoy</span>
      </div>
      <p className="sr-only">
        Fuerza hoy {pct(last.v)}; el {fechaCorta(first.day)} era {pct(first.v)}.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Barras (historial por semana, por día de la semana)                  */
/* ------------------------------------------------------------------ */

export function BarChart({
  title,
  bars,
  color,
  unit,
}: {
  title: string;
  bars: { label: string; full: string; value: number }[];
  color: string;
  unit: string;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const shown = sel !== null ? bars[sel] : null;
  const id = `bars-${title.replace(/\W/g, "")}`;

  return (
    <section className="card p-4" aria-labelledby={id}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 id={id} className="text-[15px] font-semibold">
          {title}
        </h3>
        <span className="text-[13px] tabular-nums text-muted" aria-live="polite">
          {shown ? `${shown.full}: ${formatValue(shown.value)} ${unit}` : `Máx. ${formatValue(max)} ${unit}`}
        </span>
      </div>
      <div className="relative flex h-[110px] items-end gap-0.5 border-b border-line">
        {bars.map((b, i) => (
          <button
            key={i}
            onClick={() => setSel(sel === i ? null : i)}
            aria-label={`${b.full}: ${formatValue(b.value)} ${unit}`}
            className="flex h-full flex-1 items-end justify-center"
          >
            <span
              className="block w-full max-w-6 rounded-t-[4px] transition-[height,opacity] duration-300 ease-[var(--ease-out)]"
              style={{
                height: b.value > 0 ? `max(3px, ${(b.value / max) * 100}%)` : 0,
                background: habitColor(color),
                opacity: sel === null || sel === i ? 1 : 0.35,
              }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-0.5 text-[11px] text-muted" aria-hidden>
        {bars.map((b, i) => (
          <span key={i} className="flex-1 truncate text-center">
            {b.label}
          </span>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Calendario (se puede tocar cada día para cambiarlo)                  */
/* ------------------------------------------------------------------ */

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const ROWS = ["L", "M", "M", "J", "V", "S", "D"];

export function Calendar({
  today,
  weeks = 40,
  color,
  day,
  onTap,
  describe,
}: {
  today: string;
  weeks?: number;
  color: string;
  day: (iso: string) => DayInfo;
  onTap: (iso: string) => void;
  describe: (iso: string, info: DayInfo) => string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth; // arrancar mostrando hoy
  }, []);

  const t = dayIndex(today);
  const monday = t - ((weekdayOf(today) + 6) % 7);
  const cols = Array.from({ length: weeks }, (_, w) => monday - (weeks - 1 - w) * 7);
  const hc = habitColor(color);

  const fill = (info: DayInfo): React.CSSProperties => {
    switch (info.state) {
      case "hecho":
      case "limpio":
        return { background: hc };
      case "auto":
        return { background: `color-mix(in srgb, ${hc} 35%, transparent)` };
      case "cantidad":
        return info.met ? { background: hc } : info.value > 0 ? { background: `color-mix(in srgb, ${hc} 35%, transparent)` } : { background: "var(--surface-strong)" };
      case "antes":
        return { background: "var(--surface-strong)", opacity: 0.4 };
      case "futuro":
        return { background: "transparent", boxShadow: "inset 0 0 0 1px var(--line)" };
      default:
        return { background: "var(--surface-strong)" };
    }
  };

  return (
    <section className="card p-4" aria-labelledby="cal-t">
      <div className="mb-3 flex items-baseline justify-between">
        <h3 id="cal-t" className="text-[15px] font-semibold">
          Calendario
        </h3>
        <span className="text-[12px] text-muted">Tocá un día para cambiarlo</span>
      </div>
      <div className="flex gap-1.5">
        <div className="mt-5 grid shrink-0 grid-rows-7 gap-[3px] text-[10px] leading-[26px] text-muted" aria-hidden>
          {ROWS.map((r, i) => (
            <span key={i} className="h-[26px] w-3 text-center">
              {i % 2 === 0 ? r : ""}
            </span>
          ))}
        </div>
        <div ref={scroller} className="no-scrollbar -mr-4 overflow-x-auto pr-4">
          <div className="flex gap-[3px]">
            {cols.map((start) => {
              const first = isoFromIndex(start);
              const monthStart = cols[0] === start || Number(first.slice(8)) <= 7;
              return (
                <div key={start} className="flex flex-col gap-[3px]">
                  <span className="h-[17px] whitespace-nowrap text-[10px] text-muted" aria-hidden>
                    {monthStart ? MES[Number(first.slice(5, 7)) - 1] : ""}
                  </span>
                  {Array.from({ length: 7 }, (_, d) => {
                    const iso = isoFromIndex(start + d);
                    const info = day(iso);
                    return (
                      <button
                        key={d}
                        disabled={info.state === "futuro"}
                        onClick={() => {
                          onTap(iso);
                          setLast(iso);
                        }}
                        aria-label={describe(iso, info)}
                        className={`relative flex h-[26px] w-[26px] items-center justify-center rounded-[7px] transition-[background-color,transform] duration-200 active:scale-90 ${
                          iso === today ? "ring-2 ring-foreground/70 ring-offset-1 ring-offset-surface" : ""
                        }`}
                        style={fill(info)}
                      >
                        {info.state === "fallo" && <span className="text-[13px] font-bold leading-none text-foreground">×</span>}
                        {info.state === "salteado" && <span className="h-[2px] w-2.5 rounded-full bg-muted" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="mt-2 min-h-[18px] text-[13px] text-muted" aria-live="polite">
        {last ? describe(last, day(last)) : ""}
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Mejores rachas                                                       */
/* ------------------------------------------------------------------ */

export function Streaks({ best, color }: { best: Streak[]; color: string }) {
  if (!best.length) return null;
  const max = best[0].length;
  return (
    <section className="card p-4" aria-labelledby="rachas-t">
      <h3 id="rachas-t" className="mb-3 text-[15px] font-semibold">
        Mejores rachas
      </h3>
      <ol className="space-y-2.5">
        {best.map((s) => (
          <li key={s.start} className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-[13px] font-semibold tabular-nums">
              {s.length} {s.length === 1 ? "día" : "días"}
            </span>
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-strong">
              <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(s.length / max) * 100}%`, background: habitColor(color) }} />
            </span>
            <span className="w-[6.5rem] shrink-0 text-right text-[12px] text-muted">
              {fechaCorta(s.start)}
              {s.start !== s.end ? ` – ${fechaCorta(s.end)}` : ""}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
