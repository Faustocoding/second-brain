"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addDays, analyze, freqLabel, todayLocal, type Habit, type HabitAnalysis, type HabitEntry } from "@/lib/habits";
import { createHabit, deleteHabit, loadHabits, readHabitsCopy, setEntry, updateHabit, type HabitInput, type HabitsData } from "@/lib/habits-client";
import { getPushState } from "@/lib/push";
import HabitDetail from "./HabitDetail";
import HabitEditor, { SUGGESTIONS } from "./HabitEditor";
import HabitOverview from "./HabitOverview";
import { AmountSheet, DayCell, ScoreRing, nextEntry, shortDay, stateLabel, fechaDia, type EntryChange } from "./HabitParts";
import { IconCheck, IconChevronRight, IconFlame, IconHabits, IconPlus, IconWifiOff, Spinner } from "./icons";

const COLS = 5;

export default function Habits() {
  const [data, setData] = useState<HabitsData>({ habits: [], entries: [] });
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [missingTables, setMissingTables] = useState(false);
  const [today, setToday] = useState(todayLocal);
  const [scrolled, setScrolled] = useState(false);

  const [editor, setEditor] = useState<{ habit?: Habit; draft?: Partial<HabitInput> } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [amountFor, setAmountFor] = useState<{ habitId: string; day: string } | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [stickyDays, setStickyDays] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);

  const [toast, setToast] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((t: string, ms = 3000) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(t);
    setToastVisible(true);
    toastTimer.current = setTimeout(() => setToastVisible(false), ms);
  }, []);

  /* Carga, y recarga al volver a la app (y cambia "hoy" si pasó la medianoche) */
  useEffect(() => {
    const load = () =>
      loadHabits()
        .then((d) => {
          setData(d);
          setOffline(false);
          setMissingTables(false);
        })
        .catch((e: Error) => {
          if (/habit/i.test(e.message) && /(does not exist|schema cache|not find)/i.test(e.message)) return setMissingTables(true);
          const copy = readHabitsCopy();
          if (copy) {
            setData((cur) => (cur.habits.length ? cur : copy));
            setOffline(true);
          } else showToast("No pude cargar los hábitos: " + e.message, 5000);
        })
        .finally(() => setLoading(false));
    load();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setToday(todayLocal());
      load();
    };
    const onScroll = () => setScrolled(window.scrollY > 4);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("scroll", onScroll);
    };
  }, [showToast]);

  const byHabit = useMemo(() => {
    const m = new Map<string, HabitEntry[]>();
    for (const e of data.entries) {
      const l = m.get(e.habit_id);
      if (l) l.push(e);
      else m.set(e.habit_id, [e]);
    }
    return m;
  }, [data.entries]);

  const analyses = useMemo(() => {
    const m = new Map<string, HabitAnalysis>();
    for (const h of data.habits) m.set(h.id, analyze(h, byHabit.get(h.id) ?? [], today));
    return m;
  }, [data.habits, byHabit, today]);

  const active = data.habits.filter((h) => !h.archived_at);
  const archived = data.habits.filter((h) => h.archived_at);
  const doneToday = active.filter((h) => analyses.get(h.id)?.doneToday).length;
  const days = Array.from({ length: COLS }, (_, i) => addDays(today, -i));

  /* Marcar un día: se ve al instante y se guarda atrás (en orden, por si tocás rápido) */
  const queue = useRef(new Map<string, Promise<void>>());
  const mark = useCallback(
    (h: Habit, day: string, change: EntryChange) => {
      const before = data.entries.find((e) => e.habit_id === h.id && e.day === day);
      setData((d) => {
        const rest = d.entries.filter((e) => !(e.habit_id === h.id && e.day === day));
        return { ...d, entries: change ? [...rest, { habit_id: h.id, day, value: change.value, skipped: change.skipped, note: before?.note ?? "" }] : rest };
      });
      const key = `${h.id}:${day}`;
      const run = (queue.current.get(key) ?? Promise.resolve()).then(() =>
        setEntry(h.id, day, change).catch((e: Error) => {
          setData((d) => ({
            ...d,
            entries: [...d.entries.filter((x) => !(x.habit_id === h.id && x.day === day)), ...(before ? [before] : [])],
          }));
          showToast(offline ? "Sin conexión: no se guardó" : e.message);
        }),
      );
      queue.current.set(key, run);
    },
    [data.entries, offline, showToast],
  );

  const tap = (h: Habit, day: string) => {
    const a = analyses.get(h.id);
    if (!a) return;
    if (h.kind === "cantidad") return setAmountFor({ habitId: h.id, day });
    const change = nextEntry(h, a.day(day));
    mark(h, day, change);
  };

  async function saveHabit(input: HabitInput, habit?: Habit) {
    if (habit) {
      const u = await updateHabit(habit.id, input);
      setData((d) => ({ ...d, habits: d.habits.map((x) => (x.id === u.id ? u : x)) }));
      showToast("Guardado ✓");
    } else {
      const pos = Math.max(0, ...data.habits.map((x) => x.position)) + 1;
      const c = await createHabit(input, pos);
      setData((d) => ({ ...d, habits: [...d.habits, c] }));
      showToast("Hábito creado ✓");
    }
    if (input.reminder_time) {
      const st = await getPushState().catch(() => null);
      if (st !== "activo") setTimeout(() => showToast("Para el aviso, activá las notificaciones en Memoria → Ajustes", 5000), 1200);
    }
  }

  async function toggleArchive(h: Habit) {
    try {
      const u = await updateHabit(h.id, { archived_at: h.archived_at ? null : new Date().toISOString() });
      setData((d) => ({ ...d, habits: d.habits.map((x) => (x.id === u.id ? u : x)) }));
      showToast(u.archived_at ? "Archivado ✓" : "De vuelta en la lista ✓");
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  async function removeHabit(h: Habit) {
    try {
      await deleteHabit(h.id);
      setData((d) => ({ habits: d.habits.filter((x) => x.id !== h.id), entries: d.entries.filter((e) => e.habit_id !== h.id) }));
      showToast("Hábito borrado");
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  const detail = detailId ? data.habits.find((h) => h.id === detailId) : null;
  const amountHabit = amountFor ? data.habits.find((h) => h.id === amountFor.habitId) : null;

  const row = (h: Habit, i: number) => {
    const a = analyses.get(h.id)!;
    const streak = a.current && a.current.length > 1 ? a.current.length : 0;
    return (
      <div key={h.id} className={`grid grid-cols-[minmax(0,1fr)_repeat(5,2.5rem)] items-center py-1 pl-3 pr-1 ${loading ? "" : "rise-in"}`} style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
        <button onClick={() => setDetailId(h.id)} className="pressable flex min-w-0 items-center gap-2.5 py-1.5 pr-2 text-left">
          <ScoreRing score={a.score} color={h.color} />
          <span className="min-w-0">
            <span className="line-clamp-2 text-[15px] font-semibold leading-tight">{h.name}</span>
            <span className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-muted">
              {streak ? (
                <>
                  <IconFlame size={12} className="shrink-0 text-accent" /> {streak} días
                </>
              ) : h.kind === "evitar" ? (
                "Evitar"
              ) : (
                freqLabel(h)
              )}
            </span>
          </span>
        </button>
        {days.map((d) => {
          const info = a.day(d);
          const s = stateLabel(h, info);
          return (
            <div key={d} className="flex justify-center">
              <DayCell habit={h} info={info} onTap={() => tap(h, d)} label={`${h.name}, ${fechaDia(d)}${s ? `: ${s}` : ""}. Tocá para cambiar`} />
            </div>
          );
        })}
      </div>
    );
  };

  const hasList = !loading && !missingTables && active.length > 0;

  /* La fila de los días va arriba de la lista; cuando bajás y se esconde, aparece pegada al título */
  useEffect(() => {
    const el = labelsRef.current;
    if (!hasList || !el) return;
    const top = headerRef.current?.offsetHeight ?? 0;
    const io = new IntersectionObserver(([e]) => setStickyDays(!e.isIntersecting && e.boundingClientRect.top < top), {
      rootMargin: `-${top}px 0px 0px 0px`,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasList]);

  const dayLabels = (
    <div className="grid grid-cols-[minmax(0,1fr)_repeat(5,2.5rem)] pl-3 pr-1" aria-hidden>
      <span />
      {days.map((d, i) => {
        const { wd, n } = shortDay(d);
        return (
          <span key={d} className={`flex flex-col items-center leading-tight ${i === 0 ? "text-accent-ink" : "text-muted"}`}>
            <span className="text-[10px] font-semibold uppercase tracking-wide">{wd}</span>
            <span className={`text-[14px] ${i === 0 ? "font-bold" : "font-medium"}`}>{n}</span>
          </span>
        );
      })}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
      <header
        ref={headerRef}
        className={`material sticky top-0 z-20 px-4 pb-2 pt-[max(env(safe-area-inset-top),0.75rem)] transition-[box-shadow] duration-200 ${
          scrolled ? "shadow-[0_1px_0_var(--line)]" : ""
        }`}
      >
        <div className="mb-2 mt-1 flex items-end justify-between">
          <div>
            <h1 className="text-[26px] font-bold leading-none tracking-[-0.025em]">Hábitos</h1>
            {offline ? (
              <p className="fade-step mt-1 flex items-center gap-1 text-xs font-medium text-accent-ink">
                <IconWifiOff size={13} strokeWidth={2.2} /> Sin conexión
              </p>
            ) : (
              active.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  {doneToday === active.length ? "¡Todo listo hoy! " : ""}
                  {doneToday} de {active.length} hoy
                </p>
              )
            )}
          </div>
        </div>
        {hasList && (
          <div
            className={`material absolute inset-x-0 top-full px-4 pb-1.5 pt-0.5 shadow-[0_1px_0_var(--line)] transition-opacity duration-200 ${
              stickyDays ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <div className="px-px">{dayLabels}</div>
          </div>
        )}
      </header>

      <main className="flex-1 px-4 pb-[calc(var(--tabbar-h)+7rem)] pt-1">
        {missingTables ? (
          <div className="card fade-step p-5 text-center">
            <p className="font-semibold">Falta un paso</p>
            <p className="mt-1 text-sm text-muted">Corré el archivo 06-habitos.sql en Supabase para activar los hábitos.</p>
          </div>
        ) : loading ? (
          <div className="card divide-y divide-line overflow-hidden" aria-label="Cargando">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-4">
                <span className="h-[30px] w-[30px] rounded-full bg-surface-strong motion-safe:animate-pulse" />
                <span className="h-3.5 w-32 rounded-full bg-surface-strong motion-safe:animate-pulse" />
              </div>
            ))}
          </div>
        ) : active.length === 0 && archived.length === 0 ? (
          <Empty onNew={(draft) => setEditor({ draft })} />
        ) : (
          <>
            {active.length > 0 ? (
              <>
                <HabitOverview habits={active} analyses={analyses} today={today} />
                <div className="card overflow-hidden">
                  <div ref={labelsRef} className="border-b border-line pb-1.5 pt-2">
                    {dayLabels}
                  </div>
                  <div className="divide-y divide-line">{active.map(row)}</div>
                </div>
              </>
            ) : (
              <p className="py-10 text-center text-sm text-muted">No tenés hábitos activos.</p>
            )}

            {archived.length > 0 && (
              <div className="mt-5">
                <button
                  onClick={() => setShowArchived((v) => !v)}
                  aria-expanded={showArchived}
                  className="pressable flex items-center gap-1 px-1 py-1 text-[13px] font-medium uppercase tracking-wide text-muted"
                >
                  Archivados ({archived.length})
                  <IconChevronRight size={15} className={`transition-transform duration-200 ${showArchived ? "rotate-90" : ""}`} />
                </button>
                {showArchived && (
                  <div className="fade-step card mt-1.5 divide-y divide-line overflow-hidden opacity-80">
                    {archived.map((h) => (
                      <button key={h.id} onClick={() => setDetailId(h.id)} className="pressable flex w-full items-center gap-3 px-3 py-3 text-left">
                        <ScoreRing score={analyses.get(h.id)?.score ?? 0} color={h.color} />
                        <span className="flex-1 truncate text-[15px] font-medium">{h.name}</span>
                        <IconChevronRight size={17} className="text-muted" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-40 bg-gradient-to-t from-background via-background/70 to-transparent" />

      {!missingTables && (
        <button
          onClick={() => setEditor({})}
          aria-label="Nuevo hábito"
          className="fixed bottom-[calc(var(--tabbar-h)+1rem)] left-1/2 z-30 flex h-[60px] w-[60px] -translate-x-1/2 items-center justify-center rounded-full bg-accent text-white shadow-[0_10px_28px_-8px_rgb(240_96_10/0.7),0_2px_6px_rgb(0_0_0/0.12)] transition-transform duration-150 ease-out active:scale-[0.92]"
        >
          <IconPlus size={28} strokeWidth={2.4} />
        </button>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+5.5rem)] z-40 flex justify-center px-6" role="status" aria-live="polite">
        <div
          data-visible={toastVisible}
          className="toast flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-sm font-medium text-background shadow-[0_8px_24px_rgb(0_0_0/0.2)]"
        >
          {toast?.endsWith("…") ? <Spinner size={15} /> : toast?.includes("✓") ? <IconCheck size={16} strokeWidth={2.6} className="text-accent" /> : null}
          {toast?.replace(" ✓", "")}
        </div>
      </div>

      {detail && (
        <HabitDetail
          key={detail.id}
          habit={detail}
          analysis={analyses.get(detail.id)!}
          entries={byHabit.get(detail.id) ?? []}
          today={today}
          onClosed={() => setDetailId(null)}
          onTapDay={(d) => tap(detail, d)}
          onEdit={() => setEditor({ habit: detail })}
          onArchive={() => toggleArchive(detail)}
          onDelete={() => removeHabit(detail)}
        />
      )}
      {editor && (
        <HabitEditor
          habit={editor.habit}
          draft={editor.draft}
          onClosed={() => setEditor(null)}
          onSave={(input) => saveHabit(input, editor.habit)}
        />
      )}
      {amountFor && amountHabit && (
        <AmountSheet
          key={amountFor.habitId + amountFor.day}
          habit={amountHabit}
          day={amountFor.day}
          info={analyses.get(amountHabit.id)!.day(amountFor.day)}
          onClosed={() => setAmountFor(null)}
          onSave={(change) => mark(amountHabit, amountFor.day, change)}
        />
      )}
    </div>
  );
}

function Empty({ onNew }: { onNew: (draft?: Partial<HabitInput>) => void }) {
  return (
    <div className="fade-step flex flex-col items-center px-4 pt-10 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-accent-soft text-accent-ink">
        <IconHabits size={34} strokeWidth={2} />
      </span>
      <h2 className="title-2 mt-4">Armá tus hábitos</h2>
      <p className="mt-1.5 max-w-xs text-[15px] text-muted">
        Marcá cada día lo que hacés. La fuerza de cada hábito crece con la constancia, y un mal día no te borra todo.
      </p>
      <p className="mb-2 mt-7 text-[13px] font-medium uppercase tracking-wide text-muted">Ideas para arrancar</p>
      <div className="flex flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s.label} onClick={() => onNew(s.draft)} className="pressable rounded-full border border-line bg-surface px-3.5 py-2 text-[14px] font-medium">
            {s.label}
          </button>
        ))}
      </div>
      <button onClick={() => onNew()} className="btn btn-primary mt-6 px-6">
        <IconPlus size={20} strokeWidth={2.4} /> Crear uno propio
      </button>
    </div>
  );
}
