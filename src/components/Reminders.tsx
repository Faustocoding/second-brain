"use client";

import { useState } from "react";
import { useAi } from "@/lib/ai-context";
import { REPEAT_LABEL, isOverdue, whenLabel, type Reminder, type Repeat } from "@/lib/reminders";
import {
  createReminder,
  fromLocalInputs,
  inDaysAt,
  inHours,
  interpretReminder,
  toLocalInputs,
  tomorrowAt,
} from "@/lib/reminders-client";
import type { Item } from "@/lib/types";
import { IconBell, IconCalendar, IconCheck, IconChevronRight, IconClock, IconMore, IconRepeat, IconSparkle, Spinner } from "./icons";
import { Sheet } from "./motion";

/* ------------------------------------------------------------------ */
/* Fila (estilo app Recordatorios de iOS)                              */
/* ------------------------------------------------------------------ */

export function ReminderRow({
  r,
  itemTitle,
  onDone,
  onMore,
  onOpenItem,
}: {
  r: Reminder;
  itemTitle?: string | null;
  onDone: () => void;
  onMore: () => void;
  onOpenItem?: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const overdue = isOverdue(r);

  return (
    <div className={`flex items-center gap-3 px-3 py-2.5 transition-opacity duration-300 ${checking ? "opacity-40" : ""}`}>
      <button
        onClick={() => {
          if (checking) return;
          setChecking(true);
          // Un instante para ver el tilde antes de que desaparezca
          setTimeout(onDone, 380);
        }}
        aria-label={`Marcar "${r.title}" como hecho`}
        className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-2 transition-[background-color,border-color,transform] duration-200 ease-[var(--ease-out)] active:scale-90 ${
          checking ? "border-accent bg-accent text-white" : overdue ? "border-danger" : "border-muted/50"
        }`}
      >
        {checking && <IconCheck size={15} strokeWidth={3} />}
      </button>

      <button onClick={onOpenItem ?? onMore} className="min-w-0 flex-1 text-left">
        <span className={`line-clamp-2 text-[15px] leading-snug ${checking ? "line-through" : ""}`}>{r.title}</span>
        <span className={`mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] ${overdue ? "font-medium text-danger" : "text-muted"}`}>
          {whenLabel(r.remind_at)}
          {r.repeat !== "nunca" && (
            <span className="inline-flex items-center gap-0.5 text-muted">
              <IconRepeat size={12} /> {REPEAT_LABEL[r.repeat]}
            </span>
          )}
          {itemTitle && onOpenItem && <span className="truncate text-muted">· {itemTitle}</span>}
        </span>
      </button>

      <button onClick={onMore} aria-label="Más opciones" className="icon-btn h-8 w-8 shrink-0 bg-transparent text-muted">
        <IconMore size={18} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Crear un recordatorio                                               */
/* ------------------------------------------------------------------ */

const REPEATS: [Repeat, string][] = [
  ["nunca", "Una vez"],
  ["semanal", "Semana"],
  ["mensual", "Mes"],
  ["anual", "Año"],
];

export function ReminderEditor({
  item,
  pushOn,
  onClosed,
  onSaved,
  toast,
}: {
  item?: Item | null;
  pushOn: boolean;
  onClosed: () => void;
  onSaved: (r: Reminder) => void;
  toast: (m: string) => void;
}) {
  const start = toLocalInputs(tomorrowAt(9));
  const [text, setText] = useState("");
  const [title, setTitle] = useState(item ? item.title : "");
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  const [repeat, setRepeat] = useState<Repeat>("nunca");
  const [understanding, setUnderstanding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const ai = useAi();

  const when = fromLocalInputs(date, time);
  const inPast = when.getTime() < openedAt - 60_000;

  function quick(d: Date) {
    const v = toLocalInputs(d);
    setDate(v.date);
    setTime(v.time);
  }

  async function understand() {
    if (!text.trim()) return;
    setUnderstanding(true);
    try {
      const r = await interpretReminder(text);
      setTitle(r.titulo);
      setDate(r.fecha);
      setTime(r.hora);
      setRepeat(r.repetir);
      setUnderstood(true);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setUnderstanding(false);
    }
  }

  return (
    <Sheet onClosed={onClosed} label="Nuevo recordatorio">
      {(close) => (
        <div className="flex flex-col gap-4">
          <h2 className="title-2 px-1">{item ? "Recordarme" : "Nuevo recordatorio"}</h2>

          {!item && ai && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                understand();
              }}
              className="flex gap-2"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                enterKeyHint="done"
                placeholder="“pagar la patente el 10 a las 9”"
                aria-label="Qué te recuerdo y cuándo"
                className="field h-12 flex-1 py-0"
              />
              <button
                disabled={!text.trim() || understanding}
                aria-label="Entender"
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-200 active:scale-[0.94] ${
                  text.trim() ? "bg-accent text-white" : "bg-surface-strong text-muted"
                }`}
              >
                {understanding ? <Spinner size={18} /> : <IconSparkle size={21} />}
              </button>
            </form>
          )}
          {!item && ai && !understood && (
            <p className="-mt-2 px-1 text-xs text-muted">Escribilo como te salga y tocá ✨, o completalo abajo.</p>
          )}

          <div key={understood ? "ok" : "base"} className={`card divide-y divide-line overflow-hidden ${understood ? "fade-step" : ""}`}>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Qué hay que hacer"
              aria-label="Título"
              className="w-full bg-transparent px-4 py-3.5 text-[16px] font-medium outline-none placeholder:text-muted/70"
            />
            <label className="flex min-h-12 items-center gap-3 px-4 py-2">
              <IconCalendar size={19} className="shrink-0 text-muted" />
              <span className="flex-1 text-[15px]">Día</span>
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className={`bg-transparent text-right text-[15px] font-medium outline-none ${inPast ? "text-danger" : "text-accent-ink"}`}
              />
            </label>
            <label className="flex min-h-12 items-center gap-3 px-4 py-2">
              <IconClock size={19} className="shrink-0 text-muted" />
              <span className="flex-1 text-[15px]">Hora</span>
              <input
                type="time"
                value={time}
                onChange={(e) => e.target.value && setTime(e.target.value)}
                className={`bg-transparent text-right text-[15px] font-medium outline-none ${inPast ? "text-danger" : "text-accent-ink"}`}
              />
            </label>
            <div className="flex items-center gap-3 px-4 py-2.5">
              <IconRepeat size={19} className="shrink-0 text-muted" />
              <div className="relative grid flex-1 grid-cols-4 rounded-xl bg-surface-strong/80 p-0.5" role="radiogroup" aria-label="Repetir">
                <span
                  aria-hidden
                  className="absolute bottom-0.5 left-0.5 top-0.5 w-[calc(25%-1px)] rounded-[10px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.15)] transition-transform duration-300 ease-[var(--ease-out)]"
                  style={{ transform: `translateX(${REPEATS.findIndex(([v]) => v === repeat) * 100}%)` }}
                />
                {REPEATS.map(([v, label]) => (
                  <button
                    key={v}
                    role="radio"
                    aria-checked={repeat === v}
                    onClick={() => setRepeat(v)}
                    className={`relative z-10 h-8 rounded-[10px] text-[12px] font-semibold transition-colors ${
                      repeat === v ? "text-foreground" : "text-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
            {(
              [
                ["En 1 hora", () => inHours(1)],
                ["Esta noche", () => (new Date().getHours() < 20 ? todayAt(21) : tomorrowAt(21))],
                ["Mañana 9:00", () => tomorrowAt(9)],
                ["En una semana", () => inDaysAt(7)],
                ["En un mes", () => inDaysAt(30)],
              ] as const
            ).map(([label, fn]) => (
              <button
                key={label}
                onClick={() => quick(fn())}
                className="pressable shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium"
              >
                {label}
              </button>
            ))}
          </div>

          {inPast && <p className="-mt-1 px-1 text-xs text-danger">Esa fecha ya pasó: elegí una más adelante.</p>}
          {!pushOn && (
            <p className="flex items-start gap-2 rounded-2xl bg-accent-soft px-3 py-2.5 text-[13px] text-accent-ink">
              <IconBell size={16} className="mt-0.5 shrink-0" />
              Para que te llegue el aviso al iPhone, activá los avisos en ⚙️ Ajustes.
            </p>
          )}

          <div className="flex gap-3">
            <button onClick={() => close()} className="btn btn-secondary flex-1">
              Cancelar
            </button>
            <button
              disabled={!title.trim() || inPast || saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const r = await createReminder({ title, remindAt: when, repeat, itemId: item?.id });
                  close(() => onSaved(r));
                } catch (e) {
                  toast((e as Error).message);
                  setSaving(false);
                }
              }}
              className="btn btn-primary flex-1"
            >
              {saving ? <Spinner /> : "Guardar"}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function todayAt(hour: number) {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d;
}

/* ------------------------------------------------------------------ */
/* Acciones de un recordatorio (hoja de acciones estilo iOS)           */
/* ------------------------------------------------------------------ */

export function ReminderActions({
  r,
  hasItem,
  onClosed,
  onSnooze,
  onOpenItem,
  onDelete,
}: {
  r: Reminder;
  hasItem: boolean;
  onClosed: () => void;
  onSnooze: (until: Date) => void;
  onOpenItem: () => void;
  onDelete: () => void;
}) {
  return (
    <Sheet onClosed={onClosed} label="Opciones del recordatorio">
      {(close) => (
        <div className="flex flex-col gap-3">
          <div className="px-1">
            <p className="text-[17px] font-semibold leading-snug">{r.title}</p>
            <p className={`mt-0.5 text-[13px] ${isOverdue(r) ? "text-danger" : "text-muted"}`}>
              {whenLabel(r.remind_at)}
              {r.repeat !== "nunca" && ` · ${REPEAT_LABEL[r.repeat]}`}
            </p>
          </div>
          <div className="card divide-y divide-line overflow-hidden">
            <ActionRow icon={<IconClock size={19} />} label="Posponer 1 hora" onClick={() => close(() => onSnooze(inHours(1)))} />
            <ActionRow icon={<IconCalendar size={19} />} label="Mañana a las 9:00" onClick={() => close(() => onSnooze(tomorrowAt(9)))} />
            {hasItem && <ActionRow icon={<IconChevronRight size={19} />} label="Ver la ficha" onClick={() => close(onOpenItem)} />}
          </div>
          <div className="card overflow-hidden">
            <ActionRow
              label="Borrar recordatorio"
              danger
              onClick={() => {
                if (confirm("¿Borrar este recordatorio?")) close(onDelete);
              }}
            />
          </div>
          <button onClick={() => close()} className="btn btn-secondary">
            Cancelar
          </button>
        </div>
      )}
    </Sheet>
  );
}

function ActionRow({ icon, label, onClick, danger }: { icon?: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-[16px] transition-colors active:bg-surface-strong ${
        danger ? "justify-center font-semibold text-danger" : ""
      }`}
    >
      {icon && <span className="text-muted">{icon}</span>}
      {label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Lista completa                                                       */
/* ------------------------------------------------------------------ */

export function RemindersSheet({
  reminders,
  itemTitle,
  onClosed,
  onNew,
  onDone,
  onMore,
  onOpenItem,
}: {
  reminders: Reminder[];
  itemTitle: (id: string | null) => string | null;
  onClosed: () => void;
  onNew: () => void;
  onDone: (r: Reminder) => void;
  onMore: (r: Reminder) => void;
  onOpenItem: (id: string) => void;
}) {
  const overdue = reminders.filter((r) => isOverdue(r));
  const upcoming = reminders.filter((r) => !isOverdue(r));

  return (
    <Sheet onClosed={onClosed} label="Recordatorios">
      {(close) => (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="title-2">Recordatorios</h2>
            <button
              onClick={() => close(onNew)}
              className="pressable inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-ink"
            >
              + Nuevo
            </button>
          </div>

          {!reminders.length && (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-muted">
              <IconBell size={32} className="opacity-50" />
              <p className="text-sm">No tenés recordatorios pendientes.</p>
            </div>
          )}

          {[
            ["Atrasados", overdue],
            ["Próximos", upcoming],
          ].map(([label, list]) =>
            (list as Reminder[]).length ? (
              <div key={label as string}>
                <p className={`mb-2 px-1 text-[13px] font-medium uppercase tracking-wide ${label === "Atrasados" ? "text-danger" : "text-muted"}`}>
                  {label as string}
                </p>
                <div className="card divide-y divide-line overflow-hidden">
                  {(list as Reminder[]).map((r) => (
                    <ReminderRow
                      key={r.id}
                      r={r}
                      itemTitle={itemTitle(r.item_id)}
                      onDone={() => onDone(r)}
                      onMore={() => onMore(r)}
                      onOpenItem={r.item_id ? () => close(() => onOpenItem(r.item_id!)) : undefined}
                    />
                  ))}
                </div>
              </div>
            ) : null,
          )}
        </div>
      )}
    </Sheet>
  );
}
