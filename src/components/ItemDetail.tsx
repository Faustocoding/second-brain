"use client";

import { useEffect, useRef, useState } from "react";
import { CATEGORIES, categoryInfo } from "@/lib/categories";
import { expiryOf, type ExpiryState } from "@/lib/expiry";
import { useAi } from "@/lib/ai-context";
import { addPages, classify, deleteItem, findExtras, formatSize, removePage, signedUrls, updateItem } from "@/lib/files";
import { offlineBlob, offlineUrls, removeOffline, saveOffline } from "@/lib/offline";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { asUrl, domainOf } from "@/lib/links";
import { ITEM_COLUMNS, allPages, storagePaths, type Field, type Item, type Page } from "@/lib/types";
import type { Reminder } from "@/lib/reminders";
import DateRow from "./DateRow";
import { ReminderRow } from "./Reminders";
import {
  IconBell,
  IconChevronRight,
  IconCheck,
  IconChevronLeft,
  IconCopy,
  IconDoc,
  IconExternal,
  IconEye,
  IconEyeOff,
  IconLink,
  IconPhoto,
  IconPlus,
  IconShare,
  IconSparkle,
  IconStar,
  IconTrash,
  IconWarning,
  IconX,
  Spinner,
} from "./icons";
import { useDragToDismiss, useLockBodyScroll, usePresence } from "./motion";

const MAX_SHARE_BYTES = 40 * 1024 * 1024;

type Props = {
  item: Item;
  onClosed: () => void;
  onChange: (item: Item) => void;
  onDelete: (id: string) => void;
  onTag: (tag: string) => void;
  toast: (msg: string | null, ms?: number) => void;
  reminders: Reminder[];
  onRemind: () => void;
  onReminderDone: (r: Reminder) => void;
  onReminderMore: (r: Reminder) => void;
};

export default function ItemDetail({
  item,
  onClosed,
  onChange,
  onDelete,
  onTag,
  toast,
  reminders,
  onRemind,
  onReminderDone,
  onReminderMore,
}: Props) {
  const ai = useAi();
  const { open, close } = usePresence(onClosed);
  const { panel, handlers: edgeSwipe } = useDragToDismiss({ axis: "x", onDismiss: () => close(), edgeOnly: true });
  useLockBodyScroll();
  const [urls, setUrls] = useState<Record<string, string>>({}); // firmadas (necesitan internet)
  const [local, setLocal] = useState<Record<string, string>>({}); // guardadas en el iPhone
  const [shareFiles, setShareFiles] = useState<File[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const addInput = useRef<HTMLInputElement>(null);

  const cat = categoryInfo(item.category);
  const pages = allPages(item);
  const pagesKey = pages.map((p) => p.path).join("|");
  const exp = expiryOf(item);
  const current = pages[Math.min(pageIndex, Math.max(0, pages.length - 1))];
  const currentUrl = current ? urls[current.path] : undefined;
  const view = { ...local, ...urls }; // para mostrar imágenes sirve cualquiera de las dos

  // Preparamos los archivos apenas se abre, así "Compartir" responde al toque (iOS lo exige).
  useEffect(() => {
    let cancelled = false;
    const list = allPages(item);
    const paths = storagePaths(item);
    const total = list.reduce((n, p) => n + (p.size ?? 0), 0);

    // Lo fijado está guardado en el iPhone: se ve y se comparte al instante, aun sin conexión
    if (item.pinned) {
      offlineUrls(paths).then((u) => !cancelled && setLocal(u));
      if (list.length && total <= MAX_SHARE_BYTES) {
        Promise.all(list.map((p) => offlineBlob(p.path))).then((blobs) => {
          if (cancelled || blobs.some((b) => !b)) return;
          setShareFiles(blobs.map((b, i) => new File([b!], shareName(item, list[i], i, list.length), { type: list[i].mime || b!.type })));
        });
      }
    }

    signedUrls(paths).then(async (u) => {
      if (cancelled) return;
      setUrls(u);
      if (!list.length || total > MAX_SHARE_BYTES || item.pinned) return;
      try {
        const files = await Promise.all(
          list.map(async (p, i) => {
            const blob = await (await fetch(u[p.path])).blob();
            return new File([blob], shareName(item, p, i, list.length), { type: p.mime || blob.type });
          }),
        );
        if (!cancelled) setShareFiles(files);
      } catch {
        /* sin archivos para compartir; queda "Abrir" */
      }
    });
    return () => {
      cancelled = true;
    };
    // Solo cuando cambian las fotos: editar el título o los tags no cambia los archivos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, pagesKey, item.pinned, item.preview_path]);

  async function copyLink() {
    if (!item.url) return;
    try {
      await navigator.clipboard.writeText(item.url);
      toast("Link copiado ✓");
    } catch {
      toast("No pude copiarlo");
    }
  }

  async function share() {
    try {
      if (item.kind === "link" && item.url) {
        if (navigator.share) await navigator.share({ title: item.title, url: item.url });
        else await copyLink();
      } else if (shareFiles.length && navigator.canShare?.({ files: shareFiles })) {
        await navigator.share({ files: shareFiles, title: item.title });
      } else if (item.kind === "nota") {
        if (navigator.share) await navigator.share({ title: item.title, text: item.note });
        else {
          await navigator.clipboard.writeText(item.note);
          toast("Nota copiada ✓");
        }
      } else if (currentUrl) {
        window.open(currentUrl, "_blank");
      } else {
        toast("Todavía lo estoy preparando, probá en un segundo.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("No se pudo compartir.");
    }
  }

  async function reclassify() {
    setBusy(true);
    onChange({ ...item, status: "procesando" });
    try {
      onChange(await classify(item.id));
      toast("Reclasificado ✓");
    } catch (e) {
      onChange({ ...item, status: "error" });
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("¿Borrar esto para siempre?")) return;
    setBusy(true);
    try {
      await deleteItem(item);
      close(() => onDelete(item.id));
      toast("Borrado");
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  }

  async function addPhotos(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setAdding(true);
    try {
      const updated = await addPages(item, files);
      onChange(updated);
      setPageIndex(allPages(updated).length - 1);
      toast(files.length === 1 ? "Foto agregada ✓" : `${files.length} fotos agregadas ✓`);
      // Por si la foto nueva trae el vencimiento (ej. el dorso de un documento)
      if (ai && (!updated.expires_on || !updated.fields?.length))
        findExtras(updated.id)
          .then((it) => it !== updated && onChange(it))
          .catch(() => {});
      if (updated.pinned) saveOffline(updated).catch(() => {});
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function togglePin() {
    const pinned = !item.pinned;
    try {
      const updated = await updateItem(item.id, { pinned });
      onChange(updated);
      if (pinned) {
        toast("Guardando en el iPhone…", 0);
        await saveOffline(updated);
        toast("⭐ En Siempre a mano: lo podés ver sin conexión ✓");
      } else {
        await removeOffline(updated);
        toast("Quitado de Siempre a mano");
      }
    } catch (e) {
      toast((e as Error).message);
    }
  }

  async function saveExpiry(fields: Partial<Item>) {
    const before = item;
    onChange({ ...item, ...fields });
    try {
      onChange(await updateItem(item.id, fields));
    } catch (e) {
      onChange(before);
      toast((e as Error).message);
    }
  }

  return (
    <div
      ref={panel}
      data-state={open ? "open" : "closed"}
      className="push-page fixed inset-0 z-50 flex touch-pan-y flex-col bg-background"
      role="dialog"
      aria-modal
      aria-label={item.title || "Detalle"}
      {...edgeSwipe}
    >
      <input
        ref={addInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addPhotos(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="flex-1 overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)]">
        {/* Barra superior translúcida: el contenido pasa por abajo */}
        <div className="material sticky top-0 z-10 flex items-center justify-between gap-2 px-2 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
          <button onClick={() => close()} className="pressable flex items-center gap-0.5 rounded-full py-2 pl-1 pr-3 text-[17px] text-accent-ink">
            <IconChevronLeft size={24} strokeWidth={2.2} /> Volver
          </button>
          {editing ? (
            <span className="pr-3 text-[17px] font-semibold">Editar</span>
          ) : (
            <div className="flex items-center">
              <button
                onClick={togglePin}
                aria-label={item.pinned ? "Quitar de Siempre a mano" : "Fijar en Siempre a mano"}
                aria-pressed={item.pinned}
                className="pressable flex h-10 w-10 items-center justify-center rounded-full text-accent-ink"
              >
                <IconStar key={String(item.pinned)} size={23} filled={item.pinned} className={item.pinned ? "star-pop" : ""} />
              </button>
              <button onClick={() => setEditing(true)} className="pressable rounded-full px-3 py-2 text-[17px] text-accent-ink">
                Editar
              </button>
            </div>
          )}
        </div>

        {editing ? (
          <div key="edit" className="fade-step">
            <EditForm
              item={item}
              urls={view}
              onPagesChange={onChange}
              onCancel={() => setEditing(false)}
              onSaved={(it) => {
                onChange(it);
                setEditing(false);
                toast("Guardado ✓");
              }}
              toast={toast}
            />
          </div>
        ) : (
          <div key="view" className="fade-step">
            {/* Fotos: se deslizan de costado si hay más de una */}
            {item.kind === "foto" && (
              <>
                <Gallery pages={pages} urls={view} index={pageIndex} onIndex={setPageIndex} title={item.title} />
                <div className="mt-2 flex justify-center">
                  <button
                    disabled={adding}
                    onClick={() => addInput.current?.click()}
                    className="pressable inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3.5 py-1.5 text-[13px] font-semibold text-accent-ink disabled:opacity-60"
                  >
                    {adding ? <Spinner size={14} /> : <IconPlus size={15} strokeWidth={2.4} />}
                    {adding ? "Subiendo…" : "Agregar foto"}
                  </button>
                </div>
              </>
            )}
            {item.kind === "pdf" && (
              <a href={currentUrl} target="_blank" rel="noreferrer" className="card pressable mx-4 mt-2 flex items-center gap-4 p-4">
                <span className="flex h-14 w-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                  <IconDoc size={28} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{item.file_name}</span>
                  <span className="block text-sm text-muted">
                    {formatSize(item.size)} ·{" "}
                    {currentUrl ? "Tocá para abrir" : local[item.file_path ?? ""] ? "Sin conexión: usá Compartir para verlo" : "Preparando…"}
                  </span>
                </span>
                <IconExternal size={18} className="shrink-0 text-muted" />
              </a>
            )}
            {item.kind === "link" && item.url && (
              <a href={item.url} target="_blank" rel="noreferrer" className="card pressable mx-4 mt-2 block overflow-hidden">
                {item.preview_path && (
                  <span className="block aspect-[1.91/1] w-full bg-surface-strong">
                    {view[item.preview_path] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={view[item.preview_path]} alt="" className="h-full w-full object-cover" />
                    )}
                  </span>
                )}
                <span className="flex items-center gap-3.5 p-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                    <IconLink size={22} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{domainOf(item.url)}</span>
                    <span className="block truncate text-sm text-muted">{item.url.replace(/^https?:\/\/(www\.)?/, "")}</span>
                  </span>
                  <IconExternal size={18} className="shrink-0 text-muted" />
                </span>
              </a>
            )}

            <div className="flex flex-col gap-5 px-4 pt-5">
              <div className="px-1">
                <h1 className="title-2">{item.title || "Sin título"}</h1>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
                  {cat ? (
                    <span className="font-medium text-foreground/80">
                      {cat.emoji} {cat.label}
                    </span>
                  ) : item.status === "procesando" ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Spinner size={12} /> Clasificando…
                    </span>
                  ) : (
                    "Sin categoría"
                  )}
                  <span aria-hidden>·</span>
                  <span>{item.doc_date ? `del ${fecha(item.doc_date)}` : `guardado el ${fecha(item.created_at)}`}</span>
                </p>
              </div>

              {item.fields?.length > 0 && <FieldsCard fields={item.fields} toast={toast} />}

              {/* Vencimiento */}
              <div className="card overflow-hidden">
                {exp && exp.state !== "vigente" && <ExpiryStrip exp={exp} />}
                <DateRow
                  label="Vence el"
                  value={item.expires_on}
                  tone={exp?.state === "vencido" || exp?.state === "hoy" ? "danger" : exp?.state === "pronto" ? "warning" : "default"}
                  onChange={(v) => saveExpiry({ expires_on: v, expiry_hidden: false })}
                />
                {exp && exp.state !== "vigente" && (
                  <button
                    onClick={() => saveExpiry({ expiry_hidden: !item.expiry_hidden })}
                    className="flex min-h-12 w-full items-center gap-3 border-t border-line px-4 py-2 text-left text-[15px] transition-colors active:bg-surface-strong"
                  >
                    {item.expiry_hidden ? (
                      <IconEye size={19} className="shrink-0 text-muted" />
                    ) : (
                      <IconEyeOff size={19} className="shrink-0 text-muted" />
                    )}
                    <span className="flex-1">{item.expiry_hidden ? "Volver a mostrar en el aviso" : "Ocultar del aviso de arriba"}</span>
                  </button>
                )}
              </div>

              {/* Recordatorios de esta ficha */}
              <div className="card divide-y divide-line overflow-hidden">
                {reminders.map((r) => (
                  <ReminderRow key={r.id} r={r} onDone={() => onReminderDone(r)} onMore={() => onReminderMore(r)} />
                ))}
                <button
                  onClick={onRemind}
                  className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-[15px] transition-colors active:bg-surface-strong"
                >
                  <IconBell size={19} className="shrink-0 text-muted" />
                  <span className="flex-1">{reminders.length ? "Otro recordatorio" : "Recordarme"}</span>
                  <IconPlus size={17} className="text-accent-ink" />
                </button>
              </div>

              {item.kind === "nota" && <p className="card whitespace-pre-wrap p-4 leading-relaxed">{item.note}</p>}
              {item.kind !== "nota" && item.note && (
                <div className="card p-4">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Tu comentario</p>
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{item.note}</p>
                </div>
              )}

              {/* Acciones */}
              <div className="flex gap-3">
                <button onClick={share} className="btn btn-primary flex-1">
                  <IconShare size={19} /> Compartir{pages.length > 1 ? ` (${pages.length})` : ""}
                </button>
                {item.kind === "link" && item.url ? (
                  <button onClick={copyLink} className="btn btn-secondary flex-1">
                    <IconCopy size={18} /> Copiar link
                  </button>
                ) : (
                  currentUrl && (
                    <a href={currentUrl} target="_blank" rel="noreferrer" className="btn btn-secondary flex-1">
                      <IconExternal size={18} /> Abrir
                    </a>
                  )
                )}
              </div>

              {item.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {item.tags.map((t) => (
                    <button
                      key={t}
                      onClick={() => close(() => onTag(t))}
                      className="pressable rounded-full border border-line bg-surface px-3 py-1.5 text-sm"
                    >
                      <span className="text-accent-ink">#</span>
                      {t}
                    </button>
                  ))}
                </div>
              )}

              {item.description && (
                <p className="flex gap-2 px-1 text-[13px] leading-relaxed text-muted">
                  <IconSparkle size={16} className="mt-0.5 shrink-0 text-accent-ink" />
                  <span>{item.description}</span>
                </p>
              )}

              {ai && item.status === "error" && (
                <p className="card flex gap-3 p-4 text-sm">
                  <IconWarning size={18} className="mt-0.5 shrink-0 text-accent-ink" />
                  No pude clasificarlo automáticamente. Podés reintentar o ponerle categoría y tags a mano con «Editar».
                </p>
              )}

              <div className="mt-2 flex gap-3 border-t border-line pt-5">
                {ai && (
                  <button disabled={busy} onClick={reclassify} className="btn btn-secondary flex-1 text-[15px]">
                    {busy ? <Spinner /> : <IconSparkle size={18} className="text-accent-ink" />} Reclasificar
                  </button>
                )}
                <button disabled={busy} onClick={remove} className="btn btn-secondary flex-1 text-[15px] text-danger">
                  <IconTrash size={18} /> Borrar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Datos clave (se abren con un toque): tocás uno y queda copiado. */
function FieldsCard({ fields, toast }: { fields: Field[]; toast: (m: string) => void }) {
  const [copied, setCopied] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function copy(i: number) {
    try {
      await navigator.clipboard.writeText(fields[i].value);
      setCopied(i);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 1400);
      toast(`${fields[i].label} copiado ✓`);
    } catch {
      toast("No pude copiar: mantené apretado el texto.");
    }
  }

  const names = fields.map((f) => f.label).join(", ");

  return (
    <div className="card overflow-hidden">
      {/* Cerrado por defecto: la fila dice cuántos datos hay y cuáles */}
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-surface-strong"
      >
        <IconCopy size={19} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px]">
            Datos <span className="text-muted">· {fields.length}</span>
          </span>
          <span
            className={`block truncate text-[12px] text-muted transition-opacity duration-200 ${open ? "opacity-0" : "opacity-100"}`}
          >
            {names}
          </span>
        </span>
        <IconChevronRight
          size={18}
          className={`shrink-0 text-muted transition-transform duration-300 ease-[var(--ease-out)] ${open ? "rotate-90" : ""}`}
        />
      </button>

      {/* Se despliega animando la altura real (grid 0fr → 1fr), sin saltos */}
      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-[var(--ease-out)] motion-reduce:transition-none ${
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className="divide-y divide-line border-t border-line">
            {fields.map((f, i) => (
              <button
                key={`${f.label}-${i}`}
                onClick={() => copy(i)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-100 active:bg-surface-strong"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] text-muted">{f.label}</span>
                  <span className="block break-all text-[16px] font-semibold tabular-nums tracking-[0.01em]">{f.value}</span>
                </span>
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ${
                    copied === i ? "bg-accent text-white" : "text-muted"
                  }`}
                >
                  {copied === i ? <IconCheck key="ok" size={16} strokeWidth={2.8} className="star-pop" /> : <IconCopy size={17} />}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Franja de color arriba del vencimiento: roja si venció o vence hoy, naranja si falta poco. */
function ExpiryStrip({ exp }: { exp: ExpiryState }) {
  const red = exp.state === "vencido" || exp.state === "hoy";
  const text =
    exp.state === "vencido"
      ? `Vencido hace ${-exp.days} ${exp.days === -1 ? "día" : "días"}`
      : exp.state === "hoy"
        ? "Vence hoy"
        : `Vence en ${exp.days} ${exp.days === 1 ? "día" : "días"}`;
  return (
    <div className={`flex items-center gap-2 px-4 py-2.5 text-[14px] font-bold ${red ? "bg-danger text-white" : "bg-accent text-white"}`}>
      <IconWarning size={17} strokeWidth={2.3} />
      {text}
    </div>
  );
}

/** Carrusel con scroll nativo (la física del iPhone) y puntitos de posición. */
function Gallery({
  pages,
  urls,
  index,
  onIndex,
  title,
}: {
  pages: Page[];
  urls: Record<string, string>;
  index: number;
  onIndex: (i: number) => void;
  title: string;
}) {
  const track = useRef<HTMLDivElement>(null);

  // Si cambia la página desde afuera (ej. al agregar una foto), la mostramos
  useEffect(() => {
    const el = track.current;
    if (el && Math.round(el.scrollLeft / el.clientWidth) !== index) el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
  }, [index, pages.length]);

  if (!pages.length) {
    return (
      <div className="mx-4 mt-2 flex h-64 items-center justify-center rounded-[22px] bg-surface-strong text-muted">
        <IconPhoto size={36} className="opacity-50" />
      </div>
    );
  }

  return (
    <div className="relative mt-2">
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / el.clientWidth);
          if (i !== index) onIndex(i);
        }}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
      >
        {pages.map((p, i) => {
          const src = urls[p.preview_path ?? p.path] ?? urls[p.path];
          return (
            <a
              key={p.path}
              href={urls[p.path]}
              target="_blank"
              rel="noreferrer"
              className="w-full shrink-0 snap-center px-4"
              aria-label={`Foto ${i + 1} de ${pages.length}`}
            >
              <div className="flex min-h-56 items-center justify-center overflow-hidden rounded-[22px] bg-surface-strong">
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt={`${title} (${i + 1})`} className="mx-auto max-h-[56vh] w-auto object-contain" />
                ) : (
                  <Spinner size={22} className="text-muted" />
                )}
              </div>
            </a>
          );
        })}
      </div>

      {pages.length > 1 && (
        <>
          <span className="material-dark pointer-events-none absolute right-7 top-3 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums">
            {index + 1}/{pages.length}
          </span>
          <div className="mt-2.5 flex justify-center gap-1.5" aria-hidden>
            {pages.map((p, i) => (
              <span
                key={p.path}
                className={`h-1.5 rounded-full transition-all duration-300 ease-[var(--ease-out)] ${
                  i === index ? "w-4 bg-accent" : "w-1.5 bg-muted/35"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function EditForm({
  item,
  urls,
  onPagesChange,
  onCancel,
  onSaved,
  toast,
}: {
  item: Item;
  urls: Record<string, string>;
  onPagesChange: (item: Item) => void;
  onCancel: () => void;
  onSaved: (item: Item) => void;
  toast: (m: string) => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [category, setCategory] = useState(item.category ?? "referencias");
  const [tags, setTags] = useState(item.tags.join(", "));
  const [note, setNote] = useState(item.note);
  const [link, setLink] = useState(item.url ?? "");
  const [fields, setFields] = useState<Field[]>(item.fields ?? []);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const pages = allPages(item);

  async function save() {
    const url = item.kind === "link" ? asUrl(link, { bare: true }) : null;
    if (item.kind === "link" && !url) return toast("Eso no parece un link");
    setSaving(true);
    const cleanTags = Array.from(
      new Set(tags.split(",").map((t) => t.trim().toLowerCase().replace(/^#/, "")).filter(Boolean)),
    );
    const { data, error } = await supabaseBrowser()
      .from("items")
      .update({
        title: title.trim(),
        category,
        tags: cleanTags,
        note: note.trim(),
        fields: fields.map((f) => ({ label: f.label.trim(), value: f.value.trim() })).filter((f) => f.label && f.value),
        ...(url ? { url } : {}),
        status: "listo",
      })
      .eq("id", item.id)
      .select(ITEM_COLUMNS)
      .single<Item>();
    setSaving(false);
    if (error || !data) return toast("No pude guardar: " + (error?.message ?? ""));
    onSaved(data);
  }

  async function dropPage(i: number) {
    if (!confirm("¿Sacar esta foto de la ficha? Se borra para siempre.")) return;
    setRemoving(pages[i].path);
    try {
      onPagesChange(await removePage(item, i));
      toast("Foto quitada");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-3">
      {item.kind === "foto" && pages.length > 1 && (
        <div className="flex flex-col gap-1.5 px-1">
          <span className="text-[13px] font-medium text-muted">Fotos de esta ficha</span>
          <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pt-2">
            {pages.map((p, i) => {
              const src = urls[p.preview_path ?? p.path];
              return (
                <div key={p.path} className="relative shrink-0">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface-strong">
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
                    ) : (
                      <IconPhoto size={22} className="text-muted" />
                    )}
                    {removing === p.path && (
                      <span className="material-dark absolute inset-0 flex items-center justify-center rounded-2xl">
                        <Spinner />
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => dropPage(i)}
                    disabled={!!removing}
                    aria-label={`Quitar foto ${i + 1}`}
                    className="pressable absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-foreground text-background"
                  >
                    <IconX size={13} strokeWidth={2.6} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <label className="flex flex-col gap-1.5 px-1 text-[13px] font-medium text-muted">
        Título
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="field text-foreground" />
      </label>
      <label className="flex flex-col gap-1.5 px-1 text-[13px] font-medium text-muted">
        Categoría
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="field text-foreground">
          {CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.emoji} {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 px-1 text-[13px] font-medium text-muted">
        Tags (separados por coma)
        <input value={tags} onChange={(e) => setTags(e.target.value)} className="field text-foreground" />
      </label>
      {item.kind === "link" && (
        <label className="flex flex-col gap-1.5 px-1 text-[13px] font-medium text-muted">
          Link
          <input
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="field text-foreground"
          />
        </label>
      )}
      <label className="flex flex-col gap-1.5 px-1 text-[13px] font-medium text-muted">
        {item.kind === "nota" ? "Nota" : "Comentario"}
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={5} className="field resize-none text-foreground" />
      </label>
      <div className="flex flex-col gap-1.5 px-1">
        <span className="text-[13px] font-medium text-muted">Datos para copiar</span>
        <div className="card divide-y divide-line overflow-hidden">
          {fields.map((f, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <input
                  value={f.label}
                  onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  placeholder="Nombre (ej. Patente)"
                  aria-label="Nombre del dato"
                  className="w-full bg-transparent text-[13px] text-muted outline-none placeholder:text-muted/60"
                />
                <input
                  value={f.value}
                  onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                  placeholder="Valor"
                  aria-label="Valor del dato"
                  className="w-full bg-transparent font-semibold outline-none placeholder:text-muted/60"
                />
              </div>
              <button
                onClick={() => setFields(fields.filter((_, j) => j !== i))}
                aria-label="Quitar dato"
                className="pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted/20 text-muted"
              >
                <IconX size={12} strokeWidth={2.8} />
              </button>
            </div>
          ))}
          <button
            onClick={() => setFields([...fields, { label: "", value: "" }])}
            className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-[15px] font-medium text-accent-ink active:bg-surface-strong"
          >
            <IconPlus size={17} /> Agregar dato
          </button>
        </div>
      </div>
      <div className="mt-2 flex gap-3">
        <button onClick={onCancel} className="btn btn-secondary flex-1">
          Cancelar
        </button>
        <button disabled={saving} onClick={save} className="btn btn-primary flex-1">
          {saving ? <Spinner /> : "Guardar"}
        </button>
      </div>
    </div>
  );
}

/** Nombre de archivo para compartir: con número de página si hay varias. */
function shareName(item: Item, page: Page, i: number, total: number) {
  const ext = page.name?.split(".").pop() ?? (item.kind === "pdf" ? "pdf" : (page.mime?.split("/")[1] ?? "jpg"));
  if (total === 1 && page.name) return page.name;
  const base = (item.title || "archivo").replace(/[\\/:*?"<>|]/g, "-").slice(0, 60);
  return total > 1 ? `${base} (${i + 1}).${ext}` : `${base}.${ext}`;
}

function fecha(d: string) {
  const date = d.length === 10 ? new Date(d + "T12:00:00") : new Date(d);
  return date.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}
