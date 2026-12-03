"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const EXIT_MS = 260;

/**
 * Entrada y salida animadas para algo que el padre monta y desmonta.
 * `close(then?)` anima la salida y recién después avisa al padre (onClosed) y corre `then`.
 */
export function usePresence(onClosed: () => void) {
  const [open, setOpen] = useState(false);
  const closing = useRef(false);

  useEffect(() => {
    // Dos frames: el primero pinta el estado cerrado, el segundo dispara la transición.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setOpen(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, []);

  const close = useCallback(
    (then?: () => void) => {
      if (closing.current) return;
      closing.current = true;
      setOpen(false);
      setTimeout(() => {
        onClosed();
        then?.();
      }, EXIT_MS);
    },
    [onClosed],
  );

  return { open, close };
}

/** Bloquea el scroll de la página de atrás mientras hay algo encima. */
export function useLockBodyScroll() {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
}

/** Resistencia progresiva al pasarse del borde (rubber-band de iOS). */
export function rubberband(overshoot: number, dimension: number, c = 0.55) {
  return (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));
}

/**
 * Arrastre 1:1 en un eje, con decisión por velocidad al soltar.
 * - axis "y": arrastrar hacia abajo cierra (hojas inferiores).
 * - axis "x": arrastrar hacia la derecha cierra (pantalla de detalle, desde el borde izquierdo).
 */
export function useDragToDismiss<P extends HTMLElement = HTMLDivElement>({
  axis,
  onDismiss,
  edgeOnly = false,
}: {
  axis: "x" | "y";
  onDismiss: () => void;
  edgeOnly?: boolean;
}) {
  const panel = useRef<P>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const s = useRef<{
    id: number;
    start: number;
    cross: number;
    active: boolean;
    samples: { v: number; t: number }[];
  } | null>(null);

  const apply = (d: number) => {
    const el = panel.current;
    if (!el) return;
    el.style.transform = axis === "y" ? `translateY(${d}px)` : `translateX(${d}px)`;
    const size = axis === "y" ? el.offsetHeight : el.offsetWidth;
    if (backdrop.current) backdrop.current.style.opacity = String(Math.max(0, 1 - d / size));
  };

  const reset = () => {
    const el = panel.current;
    if (el) {
      el.dataset.dragging = "false";
      el.style.transform = "";
    }
    if (backdrop.current) backdrop.current.style.opacity = "";
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (s.current || e.button !== 0) return; // ignorar un segundo dedo
    if (edgeOnly && e.clientX > 28) return;
    const pos = axis === "y" ? e.clientY : e.clientX;
    s.current = {
      id: e.pointerId,
      start: pos,
      cross: axis === "y" ? e.clientX : e.clientY,
      active: false,
      samples: [{ v: pos, t: e.timeStamp }],
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const st = s.current;
    if (!st || e.pointerId !== st.id) return;
    const pos = axis === "y" ? e.clientY : e.clientX;
    const cross = axis === "y" ? e.clientX : e.clientY;
    const d = pos - st.start;

    if (!st.active) {
      // ~8px de histéresis y que el gesto vaya en el eje correcto
      if (Math.abs(d) < 8) return;
      if (Math.abs(cross - st.cross) > Math.abs(d) || d < 0) {
        s.current = null;
        return;
      }
      st.active = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      if (panel.current) panel.current.dataset.dragging = "true";
    }

    st.samples.push({ v: pos, t: e.timeStamp });
    if (st.samples.length > 5) st.samples.shift();
    const el = panel.current;
    const size = el ? (axis === "y" ? el.offsetHeight : el.offsetWidth) : 600;
    apply(d >= 0 ? d : rubberband(d, size));
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    const st = s.current;
    if (!st || e.pointerId !== st.id) return;
    s.current = null;
    if (!st.active) return;

    const el = panel.current;
    const pos = axis === "y" ? e.clientY : e.clientX;
    const d = pos - st.start;
    const first = st.samples[0];
    const velocity = (pos - first.v) / Math.max(1, e.timeStamp - first.t); // px/ms
    const size = el ? (axis === "y" ? el.offsetHeight : el.offsetWidth) : 600;

    if (el) el.dataset.dragging = "false";
    // Un tirón rápido alcanza, aunque no se haya arrastrado lejos
    if (e.type !== "pointercancel" && (d > size * 0.35 || velocity > 0.5)) {
      // Sale desde donde está (la transición CSS parte del valor actual)
      if (el) el.style.transform = "";
      if (backdrop.current) backdrop.current.style.opacity = "";
      onDismiss();
    } else {
      reset();
    }
  };

  return {
    panel,
    backdrop,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
  };
}

/** Hoja inferior con fondo oscurecido, entrada con curva de cajón y arrastre para cerrar. */
export function Sheet({
  onClosed,
  children,
  label,
}: {
  onClosed: () => void;
  children: (close: (then?: () => void) => void) => React.ReactNode;
  label: string;
}) {
  const { open, close } = usePresence(onClosed);
  const { panel, backdrop, handlers } = useDragToDismiss({ axis: "y", onDismiss: () => close() });
  useLockBodyScroll();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const state = open ? "open" : "closed";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal aria-label={label}>
      <div
        ref={backdrop}
        data-state={state}
        className="sheet-backdrop absolute inset-0 bg-black/45"
        onClick={() => close()}
      />
      <div
        ref={panel}
        data-state={state}
        className="sheet-panel relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-background shadow-[0_-10px_40px_rgb(0_0_0/0.18)]"
      >
        {/* Zona para agarrar y arrastrar hacia abajo */}
        <div className="flex shrink-0 touch-none justify-center pb-2 pt-2.5" {...handlers}>
          <div className="h-[5px] w-9 rounded-full bg-muted/35" />
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]">
          {children(close)}
        </div>
      </div>
    </div>
  );
}
