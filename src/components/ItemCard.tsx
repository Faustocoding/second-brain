"use client";

import { categoryInfo } from "@/lib/categories";
import { expiryLabel, expiryOf, type ExpiryState } from "@/lib/expiry";
import { domainOf } from "@/lib/links";
import type { Item } from "@/lib/types";
import { IconChevronRight, IconDoc, IconLink, IconPages, IconPhoto, IconWarning, Spinner } from "./icons";

export default function ItemCard({
  item,
  thumb,
  onOpen,
  introDelay,
}: {
  item: Item;
  thumb?: string;
  onOpen: () => void;
  /** ms de retraso para la entrada escalonada; undefined = sin animación */
  introDelay?: number;
}) {
  const cat = categoryInfo(item.category);
  const ext = (item.file_name?.split(".").pop() ?? "pdf").slice(0, 4).toUpperCase();
  const exp = expiryOf(item);
  const extraPages = item.pages?.length ?? 0;
  const image = (item.kind === "foto" || item.kind === "link") && thumb;

  return (
    <button
      onClick={onOpen}
      style={introDelay !== undefined ? { animationDelay: `${introDelay}ms` } : undefined}
      className={`card pressable flex flex-col overflow-hidden text-left ${introDelay !== undefined ? "rise-in" : ""}`}
    >
      <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-surface-strong text-muted">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : item.kind === "foto" ? (
          <IconPhoto size={30} className="opacity-50" />
        ) : item.kind === "link" ? (
          <div className="flex max-w-full flex-col items-center gap-1.5 px-3">
            <IconLink size={32} strokeWidth={1.6} />
            <span className="max-w-full truncate text-xs font-medium">{domainOf(item.url)}</span>
          </div>
        ) : item.kind === "pdf" ? (
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <IconDoc size={40} strokeWidth={1.4} />
              <span className="absolute -bottom-1 -right-3 rounded-md bg-accent px-1 py-px text-[9px] font-bold tracking-wide text-white">
                {ext}
              </span>
            </div>
          </div>
        ) : (
          <p className="line-clamp-5 h-full w-full whitespace-pre-line bg-surface p-3 text-[13px] leading-snug text-foreground/80">
            {item.note}
          </p>
        )}

        {cat && (
          <span
            className={`absolute left-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-[13px] ${
              image ? "material-dark" : "bg-background/90"
            }`}
            title={cat.label}
          >
            {cat.emoji}
          </span>
        )}

        {item.kind === "link" && image && item.status !== "procesando" && (
          <span className="material-dark absolute bottom-2 left-2 flex h-6 max-w-[calc(100%-1rem)] items-center gap-1 rounded-full px-2 text-[11px] font-semibold">
            <IconLink size={12} strokeWidth={2.2} className="shrink-0" />
            <span className="truncate">{domainOf(item.url)}</span>
          </span>
        )}

        {exp && exp.state !== "vigente" && <ExpiryPill exp={exp} className="absolute right-2 top-2" />}

        {extraPages > 0 && item.status !== "procesando" && item.status !== "error" && (
          <span className="material-dark absolute bottom-2 right-2 flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-semibold">
            <IconPages size={12} strokeWidth={2.2} /> {extraPages + 1}
          </span>
        )}

        {item.status === "procesando" && (
          <span className="material-dark absolute inset-x-2 bottom-2 flex items-center justify-center gap-1.5 overflow-hidden rounded-full px-2 py-1 text-[11px] font-medium">
            <span className="shimmer absolute inset-0" />
            <Spinner size={11} /> Clasificando
          </span>
        )}
        {item.status === "error" && (
          <span className="material-dark absolute inset-x-2 bottom-2 flex items-center justify-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium">
            <IconWarning size={12} /> Sin clasificar
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-0.5 px-3 pb-3 pt-2.5">
        <p className="line-clamp-2 text-[15px] font-semibold leading-[1.25] tracking-[-0.01em]">{item.title || "Sin título"}</p>
        <p className="line-clamp-1 text-xs text-muted">
          {[cat?.label, fechaCorta(item.doc_date ?? item.created_at)].filter(Boolean).join(" · ")}
        </p>
      </div>
    </button>
  );
}

/** Fila para la vista de lista: miniatura chica, título, categoría y fecha. */
export function ItemRow({ item, thumb, onOpen }: { item: Item; thumb?: string; onOpen: () => void }) {
  const cat = categoryInfo(item.category);
  const exp = expiryOf(item);
  const extraPages = item.pages?.length ?? 0;
  const ext = (item.file_name?.split(".").pop() ?? "pdf").slice(0, 4).toUpperCase();

  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors duration-100 active:bg-surface-strong">
      <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface-strong text-muted">
        {(item.kind === "foto" || item.kind === "link") && thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : item.kind === "foto" ? (
          <IconPhoto size={22} className="opacity-50" />
        ) : item.kind === "link" ? (
          <IconLink size={24} strokeWidth={1.7} />
        ) : item.kind === "pdf" ? (
          <>
            <IconDoc size={26} strokeWidth={1.5} />
            <span className="absolute bottom-1 rounded bg-accent px-1 text-[8px] font-bold leading-[13px] text-white">{ext}</span>
          </>
        ) : (
          <span className="line-clamp-3 px-1.5 text-[8px] leading-[1.25] text-foreground/70">{item.note}</span>
        )}
        {extraPages > 0 && (
          <span className="material-dark absolute bottom-1 right-1 rounded-full px-1 text-[9px] font-bold leading-[14px]">{extraPages + 1}</span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="line-clamp-1 min-w-0 flex-1 text-[15px] font-semibold tracking-[-0.01em]">{item.title || "Sin título"}</span>
          {exp && exp.state !== "vigente" && <ExpiryPill exp={exp} />}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">
          {item.status === "procesando" ? (
            <>
              <Spinner size={11} /> Clasificando…
            </>
          ) : item.status === "error" ? (
            <>
              <IconWarning size={12} /> Sin clasificar
            </>
          ) : (
            <span className="truncate">
              {[cat ? `${cat.emoji} ${cat.label}` : null, item.kind === "link" ? domainOf(item.url) : fechaCorta(item.doc_date ?? item.created_at)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </span>
        {item.tags.length > 0 && (
          <span className="mt-0.5 line-clamp-1 text-xs text-muted/80">{item.tags.slice(0, 4).map((t) => `#${t}`).join(" ")}</span>
        )}
      </span>

      <IconChevronRight size={17} className="shrink-0 text-muted/50" />
    </button>
  );
}

/** Etiqueta roja (vencido / vence hoy) o naranja (vence pronto). */
export function ExpiryPill({ exp, className = "" }: { exp: ExpiryState; className?: string }) {
  const red = exp.state === "vencido" || exp.state === "hoy";
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center rounded-full px-2 text-[11px] font-bold tracking-wide ${
        red ? "bg-danger text-white" : "bg-accent text-white"
      } shadow-[0_2px_8px_rgb(0_0_0/0.18)] ${className}`}
    >
      {exp.state === "pronto" ? `${exp.days} ${exp.days === 1 ? "día" : "días"}` : expiryLabel(exp)}
    </span>
  );
}

function fechaCorta(d: string) {
  const date = d.length === 10 ? new Date(d + "T12:00:00") : new Date(d);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("es-AR", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "2-digit" }) });
}
