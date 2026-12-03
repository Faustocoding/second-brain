"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Brain from "./Brain";
import Habits from "./Habits";
import { IconHabits, IconMemory } from "./icons";

type Tab = "memoria" | "habitos";
const TAB_KEY = "cerebro:tab";

/** Pestaña inicial: la del link de una notificación, o la última que usaste en este iPhone. */
function initialTab(): Tab {
  if (typeof window === "undefined") return "memoria";
  const q = new URLSearchParams(window.location.search);
  if (q.get("tab") === "habitos") return "habitos";
  if (q.has("item") || q.has("ver")) return "memoria";
  try {
    return localStorage.getItem(TAB_KEY) === "habitos" ? "habitos" : "memoria";
  } catch {
    return "memoria";
  }
}

/**
 * Las dos partes de la app con una barra de pestañas estilo iOS.
 * Las dos quedan montadas (cambiar es instantáneo) y cada una recuerda hasta dónde bajaste.
 */
export default function Shell() {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [visited, setVisited] = useState<Record<Tab, boolean>>(() => ({ memoria: tab === "memoria", habitos: tab === "habitos" }));
  const scrolls = useRef<Record<Tab, number>>({ memoria: 0, habitos: 0 });
  const current = useRef(tab);

  const go = (t: Tab) => {
    if (t === current.current) {
      // Tocar la pestaña en la que estás te lleva arriba, como en iOS
      window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return;
    }
    scrolls.current[current.current] = window.scrollY;
    current.current = t;
    setTab(t);
    setVisited((v) => ({ ...v, [t]: true }));
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      /* nada */
    }
  };

  useLayoutEffect(() => {
    window.scrollTo(0, scrolls.current[tab]);
  }, [tab]);

  /* Al tocar una notificación con la app abierta: ir a la pestaña que corresponde */
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("tab")) window.history.replaceState(null, "", "/");
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== "abrir") return;
      const u = new URL(e.data.url, window.location.origin);
      const t: Tab = u.searchParams.get("tab") === "habitos" ? "habitos" : "memoria";
      if (t !== current.current) {
        scrolls.current[current.current] = window.scrollY;
        current.current = t;
        setTab(t);
        setVisited((v) => ({ ...v, [t]: true }));
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  return (
    <>
      <div className={tab === "memoria" ? "flex flex-1 flex-col" : "hidden"}>{visited.memoria && <Brain />}</div>
      <div className={tab === "habitos" ? "flex flex-1 flex-col" : "hidden"}>{visited.habitos && <Habits />}</div>

      <nav className="material fixed inset-x-0 bottom-0 z-40 shadow-[0_-1px_0_var(--line)]" aria-label="Secciones">
        <div className="mx-auto grid h-[3.25rem] max-w-md grid-cols-2 pb-0">
          {(
            [
              ["memoria", "Memoria", IconMemory],
              ["habitos", "Hábitos", IconHabits],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                onClick={() => go(key)}
                aria-current={active ? "page" : undefined}
                className={`pressable flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition-colors duration-200 ${
                  active ? "text-accent-ink" : "text-muted"
                }`}
              >
                <Icon size={25} strokeWidth={active ? 2.2 : 1.8} />
                {label}
              </button>
            );
          })}
        </div>
        <div className="h-[env(safe-area-inset-bottom,0px)]" />
      </nav>
    </>
  );
}
