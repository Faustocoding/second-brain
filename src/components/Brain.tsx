"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAi } from "@/lib/ai-context";
import { CATEGORIES, categoryInfo } from "@/lib/categories";
import { expiryOf, todayISO } from "@/lib/expiry";
import { classify, createItem, signedUrls } from "@/lib/files";
import { apiPost, supabaseBrowser } from "@/lib/supabase-browser";
import { offlineUrls, readItemsCopy, saveItemsCopy, syncOffline } from "@/lib/offline";
import { getPushState, registerServiceWorker, setBadge } from "@/lib/push";
import { isOverdue, whenLabel, type Reminder } from "@/lib/reminders";
import { completeReminder, deleteReminder, listReminders, snoozeReminder } from "@/lib/reminders-client";
import { ITEM_COLUMNS, type Item, type SearchInterpretation } from "@/lib/types";
import Capture, { type CapturePayload } from "./Capture";
import ItemCard, { ItemRow } from "./ItemCard";
import ItemDetail from "./ItemDetail";
import { IconBell, IconCheck, IconLink, IconPhoto, IconDoc, IconStar, IconWifiOff, IconChevronRight, IconGrid, IconList, IconPlus, IconWarning, IconSearch, IconSliders, IconSparkle, IconX, Mark, Spinner } from "./icons";
import { ReminderActions, ReminderEditor, ReminderRow, RemindersSheet } from "./Reminders";
import Settings from "./Settings";

const PAGE = 300;
/** Filtro especial (no es una categoría): todo lo que tiene fecha de vencimiento. */
const VENCE = "__vencimientos";

export default function Brain() {
  const ai = useAi();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Item[] | null>(null);
  const [interp, setInterp] = useState<SearchInterpretation | null>(null);
  const [searching, setSearching] = useState(false);

  const [cat, setCat] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [editorFor, setEditorFor] = useState<{ item: Item | null } | null>(null);
  const [actionsFor, setActionsFor] = useState<Reminder | null>(null);
  const [pushOn, setPushOn] = useState(false);
  const [offline, setOffline] = useState(false);

  const [intro, setIntro] = useState(true); // entrada escalonada solo en la primera carga
  const [scrolled, setScrolled] = useState(false);
  // Vista cuadrícula o lista; se recuerda en este iPhone
  const [view, setView] = useState<"grid" | "list">(() =>
    typeof window !== "undefined" && localStorage.getItem("cerebro:vista") === "list" ? "list" : "grid",
  );
  const changeView = (v: "grid" | "list") => {
    setView(v);
    localStorage.setItem("cerebro:vista", v);
  };

  const showToast = useCallback((t: string | null, ms = 3500) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (t) setToast(t); // el texto queda mientras se va, así la salida se anima
    setToastVisible(!!t);
    if (t && ms) toastTimer.current = setTimeout(() => setToastVisible(false), ms);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /* Carga inicial, y recarga al volver a la app (por si guardaste algo con el Atajo) */
  useEffect(() => {
    const load = () =>
      supabaseBrowser()
        .from("items")
        .select(ITEM_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(PAGE)
        .returns<Item[]>()
        .then(({ data, error }) => {
          if (error) {
            // Sin conexión: mostramos la última copia guardada en el iPhone
            const copy = readItemsCopy();
            if (copy) {
              setItems((cur) => (cur.length ? cur : copy));
              setOffline(true);
            } else showToast("No pude cargar tus cosas: " + error.message, 0);
          } else {
            setItems(data ?? []);
            setOffline(false);
            saveItemsCopy(data ?? []);
            syncOffline(data ?? []).catch(() => {});
          }
          setLoading(false);
          setTimeout(() => setIntro(false), 900);
        });
    const loadReminders = () =>
      listReminders()
        .then(setReminders)
        .catch(() => {}); // si todavía no existe la tabla, la app sigue andando
    load();
    loadReminders();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      load();
      loadReminders();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [showToast]);

  /* Conexión: el cartelito "Sin conexión" y recargar al volver */
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  /* Avisos: registrar el service worker y ver si están activos en este iPhone */
  useEffect(() => {
    registerServiceWorker();
    getPushState()
      .then((st) => setPushOn(st === "activo"))
      .catch(() => {});
  }, []);

  /* Al tocar una notificación: abrir la ficha, los vencimientos o los recordatorios */
  const followLink = useCallback((href: string) => {
    const u = new URL(href, window.location.origin);
    const item = u.searchParams.get("item");
    const ver = u.searchParams.get("ver");
    if (item) setOpenId(item);
    else if (ver === "vencimientos") {
      setCat(VENCE);
      setTag(null);
    } else if (ver === "recordatorios") setRemindersOpen(true);
  }, []);

  useEffect(() => {
    if (window.location.search) {
      const href = window.location.href;
      window.history.replaceState(null, "", "/");
      setTimeout(() => followLink(href), 0);
    }
    const onMessage = (e: MessageEvent) => e.data?.type === "abrir" && followLink(e.data.url);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, [followLink]);

  /* Recordatorios: hecho / posponer / borrar (la lista se actualiza al toque) */
  const byDate = (a: Reminder, b: Reminder) => a.remind_at.localeCompare(b.remind_at);
  const putReminder = (r: Reminder) => setReminders((l) => [...l.filter((x) => x.id !== r.id), r].sort(byDate));

  async function reminderDone(r: Reminder) {
    if (r.repeat === "nunca") setReminders((l) => l.filter((x) => x.id !== r.id));
    try {
      const u = await completeReminder(r);
      if (u.repeat !== "nunca") {
        putReminder(u);
        showToast(`Hecho ✓ · el próximo: ${whenLabel(u.remind_at)}`);
      } else showToast("Hecho ✓");
    } catch (e) {
      putReminder(r);
      showToast((e as Error).message);
    }
  }

  async function reminderSnooze(r: Reminder, until: Date) {
    try {
      putReminder(await snoozeReminder(r, until));
      showToast(`Pospuesto: ${whenLabel(until.toISOString())} ✓`);
    } catch (e) {
      showToast((e as Error).message);
    }
  }

  async function reminderDelete(r: Reminder) {
    setReminders((l) => l.filter((x) => x.id !== r.id));
    try {
      await deleteReminder(r.id);
      showToast("Recordatorio borrado");
    } catch (e) {
      putReminder(r);
      showToast((e as Error).message);
    }
  }

  const itemTitle = (id: string | null) => (id ? (items.find((x) => x.id === id)?.title ?? null) : null);

  /* Reemplaza un item en todas las listas */
  const upsert = useCallback((item: Item) => {
    const merge = (list: Item[]) => {
      const i = list.findIndex((x) => x.id === item.id);
      if (i === -1) return [item, ...list];
      const copy = list.slice();
      copy[i] = item;
      return copy;
    };
    setItems(merge);
    setResults((r) => (r ? r.map((x) => (x.id === item.id ? item : x)) : r));
  }, []);

  const remove = useCallback((id: string) => {
    setItems((l) => l.filter((x) => x.id !== id));
    setResults((r) => (r ? r.filter((x) => x.id !== id) : r));
    setOpenId(null);
  }, []);

  /* Guardar lo capturado */
  async function handleCapture(p: CapturePayload) {
    const jobs: { files: File[]; note: string; url: string | null; expiresOn: string | null }[] =
      p.files.length === 0 || p.together
        ? [{ files: p.files, note: p.note, url: p.url, expiresOn: p.expiresOn }]
        : p.files.map((file) => ({ files: [file], note: p.note, url: null, expiresOn: p.expiresOn }));

    for (let i = 0; i < jobs.length; i++) {
      showToast(jobs.length > 1 ? `Guardando ${i + 1} de ${jobs.length}…` : "Guardando…", 0);
      try {
        const created = await createItem(jobs[i]);
        upsert(created);
        classify(created.id)
          .then(upsert)
          .catch(() => upsert({ ...created, status: "error" }));
      } catch (e) {
        showToast((e as Error).message, 6000);
        return;
      }
    }
    showToast(jobs.length > 1 ? `Listo: ${jobs.length} guardados ✓` : "Guardado ✓");
  }

  /* Búsqueda inteligente (al apretar Buscar / Enter) */
  async function smartSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return clearSearch();
    setSearching(true);
    setCat(null);
    setTag(null);
    try {
      const today = new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD local
      const res = await apiPost<{ items: Item[]; interpretation: SearchInterpretation }>("/api/search", { q, today });
      setResults(res.items);
      setInterp(res.interpretation);
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setQuery("");
    setResults(null);
    setInterp(null);
  }

  /* Lo que se muestra: resultados de la IA, o todo filtrado al instante mientras escribís */
  const visible = useMemo(() => {
    let list = results ?? items;
    if (!results && query.trim()) {
      const words = normalize(query).split(/\s+/).filter(Boolean);
      list = list.filter((it) => {
        const hay = normalize(
          [
            it.title,
            it.note,
            it.description,
            it.tags.join(" "),
            categoryInfo(it.category)?.label ?? "",
            it.file_name ?? "",
            it.url ?? "",
            ...(it.fields ?? []).map((f) => `${f.label} ${f.value}`),
          ].join(" "),
        );
        return words.every((w) => hay.includes(w));
      });
    }
    if (cat === VENCE)
      list = list.filter((it) => it.expires_on).sort((a, b) => a.expires_on!.localeCompare(b.expires_on!));
    else if (cat) list = list.filter((it) => it.category === cat);
    if (tag) list = list.filter((it) => it.tags.includes(tag));
    return list;
  }, [items, results, query, cat, tag]);

  /* Conteos por categoría y tags más usados (de la categoría elegida) */
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const it of items) if (it.category) c[it.category] = (c[it.category] ?? 0) + 1;
    return c;
  }, [items]);

  /* Vencimientos: lo vencido va al aviso rojo de arriba (salvo que lo hayas ocultado) */
  const expiry = useMemo(() => {
    const today = todayISO();
    const withDate = items.filter((it) => it.expires_on);
    const alert = withDate.filter((it) => !it.expiry_hidden);
    const vencidos = alert.filter((it) => expiryOf(it, today)!.state === "vencido");
    const pronto = alert
      .filter((it) => ["hoy", "pronto"].includes(expiryOf(it, today)!.state))
      .sort((a, b) => a.expires_on!.localeCompare(b.expires_on!));
    return { total: withDate.length, vencidos, pronto };
  }, [items]);

  const overdueCount = reminders.filter((r) => isOverdue(r)).length;
  useEffect(() => {
    if (!loading) setBadge(expiry.vencidos.length + overdueCount);
  }, [loading, expiry.vencidos.length, overdueCount]);

  const pinned = useMemo(() => items.filter((it) => it.pinned), [items]);

  /* Miniaturas de lo fijado: salen del iPhone (al instante y sin conexión) */
  useEffect(() => {
    const paths = pinned.map((it) => it.preview_path ?? (it.kind === "foto" ? it.file_path : null)).filter((p): p is string => !!p);
    if (!paths.length) return;
    offlineUrls(paths).then((u) => Object.keys(u).length && setThumbs((t) => ({ ...u, ...t })));
  }, [pinned]);

  const topTags = useMemo(() => {
    const c = new Map<string, number>();
    for (const it of items) if (!cat || cat === VENCE || it.category === cat) for (const t of it.tags) c.set(t, (c.get(t) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t]) => t);
  }, [items, cat]);

  /* Miniaturas: pedimos URLs firmadas solo para lo que se ve */
  useEffect(() => {
    const missing = visible
      .map((it) => it.preview_path ?? (it.kind === "foto" ? it.file_path : null))
      .filter((p): p is string => !!p && !thumbs[p])
      .slice(0, 80);
    if (!missing.length) return;
    signedUrls(missing).then((urls) => setThumbs((t) => ({ ...t, ...urls })));
  }, [visible, thumbs]);

  const open = openId ? (items.find((x) => x.id === openId) ?? results?.find((x) => x.id === openId) ?? null) : null;

  const toastBusy = !!toast?.endsWith("…");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">
      {/* Encabezado translúcido: la grilla pasa por abajo */}
      <header
        className={`material sticky top-0 z-20 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)] transition-[box-shadow] duration-200 ${
          scrolled ? "shadow-[0_1px_0_var(--line)]" : ""
        }`}
      >
        <div className="mb-3 mt-1 flex items-end justify-between">
          <div className="flex items-center gap-2.5">
            <Mark size={34} />
            <div>
              <h1 className="text-[26px] font-bold leading-none tracking-[-0.025em]">Cerebro</h1>
              {offline ? (
                <p className="fade-step mt-1 flex items-center gap-1 text-xs font-medium text-accent-ink">
                  <IconWifiOff size={13} strokeWidth={2.2} /> Sin conexión · lo fijado se ve igual
                </p>
              ) : !loading && items.length > 0 && (
                <p className="mt-1 text-xs text-muted">
                  {items.length} {items.length === 1 ? "cosa guardada" : "cosas guardadas"}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ViewToggle value={view} onChange={changeView} />
            <button onClick={() => setSettingsOpen(true)} aria-label="Ajustes" className="icon-btn">
              <IconSliders size={19} />
            </button>
          </div>
        </div>

        <form onSubmit={smartSearch} className="flex gap-2">
          <div className="relative flex-1">
            <IconSearch size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (results) {
                  setResults(null);
                  setInterp(null);
                }
              }}
              placeholder="“factura de luz de marzo”"
              aria-label="Buscar"
              className="field h-12 py-0 pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Borrar búsqueda"
                className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-muted/25 text-foreground/70"
              >
                <IconX size={13} strokeWidth={2.6} />
              </button>
            )}
          </div>
          <button
            disabled={!query.trim() || searching}
            aria-label={ai ? "Búsqueda inteligente" : "Buscar en todo"}
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-200 active:scale-[0.94] ${
              query.trim() ? "bg-accent text-white" : "bg-surface-strong text-muted"
            }`}
          >
            {searching ? <Spinner size={18} /> : ai ? <IconSparkle size={21} /> : <IconSearch size={20} />}
          </button>
        </form>

        {/* Categorías */}
        <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          <Chip active={!cat} onClick={() => { setCat(null); setTag(null); }}>
            Todo
          </Chip>
          {expiry.total > 0 && (
            <Chip active={cat === VENCE} onClick={() => { setCat(cat === VENCE ? null : VENCE); setTag(null); }}>
              <span className="mr-1">⏳</span>
              Vencimientos
              <span className={`ml-1.5 tabular-nums ${cat === VENCE ? "text-background/60" : "text-muted"}`}>{expiry.total}</span>
            </Chip>
          )}
          {CATEGORIES.filter((c) => counts[c.key]).map((c) => (
            <Chip key={c.key} active={cat === c.key} onClick={() => { setCat(cat === c.key ? null : c.key); setTag(null); }}>
              <span className="mr-1">{c.emoji}</span>
              {c.label}
              <span className={`ml-1.5 tabular-nums ${cat === c.key ? "text-background/60" : "text-muted"}`}>{counts[c.key]}</span>
            </Chip>
          ))}
        </div>

        {/* Tags */}
        {topTags.length > 0 && !results && (
          <div className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4">
            {topTags.map((t) => (
              <button
                key={t}
                onClick={() => setTag(tag === t ? null : t)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  tag === t ? "bg-accent text-white" : "bg-surface-strong/70 text-muted"
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Aviso de vencimientos */}
      {!loading && !results && !query.trim() && cat !== VENCE && (expiry.vencidos.length > 0 || expiry.pronto.length > 0) && (
        <ExpiryBanner
          vencidos={expiry.vencidos}
          pronto={expiry.pronto}
          onOpen={() => {
            setCat(VENCE);
            setTag(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      {/* Siempre a mano: lo fijado con la estrella, disponible sin conexión */}
      {!loading && !results && !query.trim() && !cat && !tag && pinned.length > 0 && (
        <section className="fade-step mb-3 mt-1">
          <h2 className="mb-1.5 flex items-center gap-1.5 px-5 text-[13px] font-semibold uppercase tracking-wide text-muted">
            <IconStar size={14} strokeWidth={2.2} filled className="text-accent" /> Siempre a mano
          </h2>
          <div className="no-scrollbar flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
            {pinned.map((it) => {
              const thumb = thumbs[it.preview_path ?? (it.kind === "foto" ? (it.file_path ?? "") : "")];
              return (
                <button key={it.id} onClick={() => setOpenId(it.id)} className="pressable w-[104px] shrink-0 snap-start text-left">
                  <span className="card flex aspect-square w-full items-center justify-center overflow-hidden text-muted">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" className="h-full w-full object-cover" />
                    ) : it.kind === "pdf" ? (
                      <IconDoc size={30} strokeWidth={1.5} />
                    ) : it.kind === "foto" ? (
                      <IconPhoto size={26} className="opacity-50" />
                    ) : it.kind === "link" ? (
                      <IconLink size={28} strokeWidth={1.6} />
                    ) : (
                      <span className="line-clamp-4 px-2 text-[10px] leading-snug text-foreground/70">{it.note}</span>
                    )}
                  </span>
                  <span className="mt-1.5 line-clamp-2 px-0.5 text-[12px] font-medium leading-tight">{it.title || "Sin título"}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Recordatorios: lo atrasado primero, después lo que viene */}
      {!loading && !results && !query.trim() && !cat && !tag && reminders.length > 0 && (
        <section className="fade-step mx-4 mb-3 mt-1">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-muted">
              <IconBell size={14} strokeWidth={2.2} /> Recordatorios
            </h2>
            <button onClick={() => setRemindersOpen(true)} className="text-[13px] font-semibold text-accent-ink">
              {reminders.length > 3 ? `Ver todos (${reminders.length})` : "Ver todos"}
            </button>
          </div>
          <div className="card divide-y divide-line overflow-hidden">
            {[...reminders.filter((r) => isOverdue(r)), ...reminders.filter((r) => !isOverdue(r))].slice(0, 3).map((r) => (
              <ReminderRow
                key={r.id}
                r={r}
                itemTitle={itemTitle(r.item_id)}
                onDone={() => reminderDone(r)}
                onMore={() => setActionsFor(r)}
                onOpenItem={r.item_id ? () => setOpenId(r.item_id) : undefined}
              />
            ))}
          </div>
        </section>
      )}

      {/* Qué entendió la búsqueda */}
      {interp && (
        <div className="fade-step card mx-4 mb-3 mt-1 flex gap-3 px-4 py-3 text-sm">
          {ai ? <IconSparkle size={18} className="mt-0.5 shrink-0 text-accent-ink" /> : <IconSearch size={18} className="mt-0.5 shrink-0 text-accent-ink" />}
          <div className="min-w-0 flex-1">
            <p>
              <span className="font-semibold">
                {visible.length ? `${visible.length} resultado${visible.length === 1 ? "" : "s"}` : "No encontré nada"}
              </span>
              <span className="text-muted">
                {interp.relajada && visible.length > 0 && " (amplié la búsqueda)"}
                {interp.categoria && !interp.relajada && ` en ${categoryInfo(interp.categoria)?.emoji} ${categoryInfo(interp.categoria)?.label}`}
                {(interp.desde || interp.hasta) && ` · ${rango(interp.desde, interp.hasta)}`}
              </span>
            </p>
            {interp.palabras.length > 0 && <p className="mt-0.5 truncate text-xs text-muted">Busqué: {interp.palabras.join(", ")}</p>}
          </div>
          <button onClick={clearSearch} className="shrink-0 self-start font-semibold text-accent-ink">
            Ver todo
          </button>
        </div>
      )}

      {/* Grilla */}
      <main className="flex-1 px-4 pb-[calc(var(--tabbar-h)+7rem)] pt-1">
        {loading ? (
          <SkeletonGrid />
        ) : items.length === 0 ? (
          <Empty onAdd={() => setCaptureOpen(true)} />
        ) : visible.length === 0 ? (
          <div className="fade-step flex flex-col items-center py-16 text-center">
            <p className="font-semibold">Nada por acá</p>
            <p className="mt-1 text-sm text-muted">Probá con otras palabras o sacá los filtros.</p>
            {!results && query.trim() && (
              <button onClick={() => smartSearch()} className="btn btn-primary mt-5 px-5">
                <IconSparkle size={18} /> Búsqueda inteligente
              </button>
            )}
          </div>
        ) : view === "list" ? (
          <div key="list" className="fade-step card divide-y divide-line overflow-hidden">
            {visible.map((it) => (
              <ItemRow
                key={it.id}
                item={it}
                thumb={thumbs[it.preview_path ?? (it.kind === "foto" ? (it.file_path ?? "") : "")]}
                onOpen={() => setOpenId(it.id)}
              />
            ))}
          </div>
        ) : (
          <div key="grid" className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${intro ? "" : "fade-step"}`}>
            {visible.map((it, i) => (
              <ItemCard
                key={it.id}
                item={it}
                thumb={thumbs[it.preview_path ?? (it.kind === "foto" ? (it.file_path ?? "") : "")]}
                onOpen={() => setOpenId(it.id)}
                introDelay={intro && i < 12 ? Math.round(i * 45 - i * i * 1.2) : undefined}
              />
            ))}
          </div>
        )}
      </main>

      {/* Fundido inferior para que el botón flote sobre el contenido */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-40 bg-gradient-to-t from-background via-background/70 to-transparent" />

      {/* Botón agregar */}
      <button
        onClick={() => setCaptureOpen(true)}
        aria-label="Agregar"
        className="fixed bottom-[calc(var(--tabbar-h)+1rem)] left-1/2 z-30 flex h-[60px] w-[60px] -translate-x-1/2 items-center justify-center rounded-full bg-accent text-white shadow-[0_10px_28px_-8px_rgb(240_96_10/0.7),0_2px_6px_rgb(0_0_0/0.12)] transition-transform duration-150 ease-out active:scale-[0.92]"
      >
        <IconPlus size={28} strokeWidth={2.4} />
      </button>

      {/* Aviso */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+5.5rem)] z-40 flex justify-center px-6"
        role="status"
        aria-live="polite"
      >
        <div
          data-visible={toastVisible}
          className="toast flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-sm font-medium text-background shadow-[0_8px_24px_rgb(0_0_0/0.2)]"
        >
          {toast && (toastBusy ? <Spinner size={15} /> : toast.includes("✓") ? <IconCheck size={16} strokeWidth={2.6} className="text-accent" /> : null)}
          {toast?.replace(" ✓", "")}
        </div>
      </div>

      {captureOpen && (
        <Capture onClosed={() => setCaptureOpen(false)} onSave={handleCapture} onReminder={() => setEditorFor({ item: null })} />
      )}
      {settingsOpen && (
        <Settings
          onClosed={() => setSettingsOpen(false)}
          toast={showToast}
          items={items}
          onItem={upsert}
          onPushChange={setPushOn}
        />
      )}
      {open && (
        <ItemDetail
          key={open.id}
          item={open}
          onClosed={() => setOpenId(null)}
          onChange={upsert}
          onDelete={remove}
          onTag={(t) => {
            clearSearch();
            setCat(null);
            setTag(t);
          }}
          toast={showToast}
          reminders={reminders.filter((r) => r.item_id === open.id)}
          onRemind={() => setEditorFor({ item: open })}
          onReminderDone={reminderDone}
          onReminderMore={setActionsFor}
        />
      )}

      {remindersOpen && (
        <RemindersSheet
          reminders={reminders}
          itemTitle={itemTitle}
          onClosed={() => setRemindersOpen(false)}
          onNew={() => setEditorFor({ item: null })}
          onDone={reminderDone}
          onMore={setActionsFor}
          onOpenItem={setOpenId}
        />
      )}
      {editorFor && (
        <ReminderEditor
          item={editorFor.item}
          pushOn={pushOn}
          onClosed={() => setEditorFor(null)}
          onSaved={(r) => {
            putReminder(r);
            showToast(`Te aviso ${whenLabel(r.remind_at).toLowerCase()} ✓`);
          }}
          toast={showToast}
        />
      )}
      {actionsFor && (
        <ReminderActions
          r={actionsFor}
          hasItem={!!actionsFor.item_id && items.some((x) => x.id === actionsFor.item_id)}
          onClosed={() => setActionsFor(null)}
          onSnooze={(until) => reminderSnooze(actionsFor, until)}
          onOpenItem={() => setOpenId(actionsFor.item_id)}
          onDelete={() => reminderDelete(actionsFor)}
        />
      )}
    </div>
  );
}

function ExpiryBanner({ vencidos, pronto, onOpen }: { vencidos: Item[]; pronto: Item[]; onOpen: () => void }) {
  const red = vencidos.length > 0;
  const list = red ? vencidos : pronto;
  const names = list.slice(0, 3).map((it) => it.title || "Sin título").join(", ") + (list.length > 3 ? ` y ${list.length - 3} más` : "");
  const title = red
    ? `${vencidos.length} ${vencidos.length === 1 ? "vencido" : "vencidos"}`
    : `${pronto.length} ${pronto.length === 1 ? "vence" : "vencen"} pronto`;

  return (
    <button
      onClick={onOpen}
      className={`fade-step pressable mx-4 mb-3 mt-1 flex items-center gap-3 rounded-[20px] px-4 py-3 text-left ${
        red ? "bg-danger text-white shadow-[0_8px_24px_-10px_var(--danger)]" : "bg-accent-soft text-accent-ink"
      }`}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${red ? "bg-white/20" : "bg-accent/15"}`}>
        <IconWarning size={19} strokeWidth={2.2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">
          {title}
          {red && pronto.length > 0 && <span className="font-medium opacity-80"> · {pronto.length} por vencer</span>}
        </span>
        <span className={`block truncate text-[13px] ${red ? "text-white/85" : "text-accent-ink/80"}`}>{names}</span>
      </span>
      <IconChevronRight size={18} className="shrink-0 opacity-70" />
    </button>
  );
}

function ViewToggle({ value, onChange }: { value: "grid" | "list"; onChange: (v: "grid" | "list") => void }) {
  return (
    <div className="relative flex h-9 rounded-full bg-surface-strong/80 p-0.5" role="radiogroup" aria-label="Vista">
      {/* Pastilla que se desliza bajo la opción elegida */}
      <span
        aria-hidden
        className="absolute bottom-0.5 left-0.5 top-0.5 w-8 rounded-full bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.15)] transition-transform duration-300 ease-[var(--ease-out)]"
        style={{ transform: value === "list" ? "translateX(32px)" : "translateX(0)" }}
      />
      {(
        [
          ["grid", "Cuadrícula", <IconGrid key="g" size={17} />],
          ["list", "Lista", <IconList key="l" size={17} />],
        ] as const
      ).map(([v, label, icon]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          aria-label={label}
          onClick={() => onChange(v)}
          className={`relative z-10 flex w-8 items-center justify-center rounded-full transition-colors duration-200 ${
            value === v ? "text-accent-ink" : "text-muted"
          }`}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
        active ? "border-foreground bg-foreground text-background" : "border-line bg-surface text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function Empty({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="fade-step flex flex-col items-center gap-5 py-20 text-center">
      <Mark size={64} />
      <div>
        <p className="title-2">Tu cerebro está vacío</p>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted">
          Sacale una foto a una factura, subí un PDF o escribí una nota. Yo lo ordeno.
        </p>
      </div>
      <button onClick={onAdd} className="btn btn-primary px-6">
        <IconPlus size={20} /> Guardar lo primero
      </button>
    </div>
  );
}

/** Esqueleto mientras carga: mantiene la forma de la grilla, sin saltos. */
function SkeletonGrid() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Cargando">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="card overflow-hidden">
          <div className="aspect-[4/3] bg-surface-strong motion-safe:animate-pulse" />
          <div className="space-y-2 p-3">
            <div className="h-3 w-4/5 rounded-full bg-surface-strong" />
            <div className="h-2.5 w-1/2 rounded-full bg-surface-strong" />
          </div>
        </div>
      ))}
    </div>
  );
}

function normalize(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function rango(desde: string | null, hasta: string | null) {
  const f = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });
  if (desde && hasta) return `${f(desde)} – ${f(hasta)}`;
  if (desde) return `desde ${f(desde)}`;
  return `hasta ${f(hasta!)}`;
}
