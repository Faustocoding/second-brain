"use client";

import { useEffect, useState } from "react";
import { useAi } from "@/lib/ai-context";
import { findExtras } from "@/lib/files";
import { disablePush, enablePush, getPushState, pushKeyConfigured, type PushState } from "@/lib/push";
import { sendTestPush } from "@/lib/reminders-client";
import { supabaseBrowser } from "@/lib/supabase-browser";
import type { Item } from "@/lib/types";
import { IconBell, IconCalendar, IconCopy, IconShare, Spinner } from "./icons";
import { Sheet } from "./motion";

type TokenRow = { id: string; created_at: string; last_used_at: string | null };

export default function Settings({
  onClosed,
  toast,
  items,
  onItem,
  onPushChange,
}: {
  onClosed: () => void;
  toast: (m: string) => void;
  items: Item[];
  onItem: (item: Item) => void;
  onPushChange: (on: boolean) => void;
}) {
  const ai = useAi();
  const [current, setCurrent] = useState<TokenRow | null | undefined>(undefined);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState<PushState>("cargando");
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    getPushState()
      .then(setPush)
      .catch(() => setPush("sin-soporte"));
  }, []);

  async function togglePush(on: boolean) {
    setPushBusy(true);
    try {
      if (on) {
        const st = await enablePush();
        setPush(st);
        onPushChange(st === "activo");
        if (st === "activo") toast("Avisos activados ✓");
      } else {
        await disablePush();
        setPush("apagado");
        onPushChange(false);
      }
    } catch (e) {
      toast("No pude activar los avisos: " + (e as Error).message);
    } finally {
      setPushBusy(false);
    }
  }

  async function testPush() {
    setPushBusy(true);
    try {
      await sendTestPush();
      toast("Te mandé un aviso de prueba ✓");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setPushBusy(false);
    }
  }
  const [scan, setScan] = useState<{ done: number; total: number; found: number } | null>(null);

  // Revisa con Claude lo que ya estaba guardado y no tiene fecha de vencimiento
  async function scanExpiry() {
    const pending = items.filter((it) => (!it.expires_on || !it.fields?.length) && it.status === "listo" && it.kind !== "link");
    if (!pending.length) return toast("No hay nada para revisar.");
    if (!confirm(`Voy a revisar ${pending.length} ${pending.length === 1 ? "cosa" : "cosas"} buscando vencimientos y datos para copiar. Puede tardar un par de minutos. ¿Sigo?`)) return;
    let found = 0;
    setScan({ done: 0, total: pending.length, found });
    for (let i = 0; i < pending.length; i++) {
      try {
        const it = await findExtras(pending[i].id);
        if ((it.expires_on && !pending[i].expires_on) || (it.fields?.length && !pending[i].fields?.length)) {
          found++;
          onItem(it);
        }
      } catch {
        /* sigue con el próximo */
      }
      setScan({ done: i + 1, total: pending.length, found });
    }
    toast(found ? `Completé ${found} ${found === 1 ? "ficha" : "fichas"} ✓` : "No encontré nada nuevo");
  }
  const endpoint = typeof window === "undefined" ? "" : `${window.location.origin}/api/atajo`;

  useEffect(() => {
    supabaseBrowser()
      .from("api_tokens")
      .select("id,created_at,last_used_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data, error }) => {
        if (error) toast("No pude leer la clave: ¿corriste 02-atajo.sql en Supabase?");
        setCurrent((data?.[0] as TokenRow) ?? null);
      });
  }, [toast]);

  async function generate() {
    if (current && !confirm("La clave anterior va a dejar de funcionar y vas a tener que pegar la nueva en el Atajo. ¿Seguimos?")) return;
    setBusy(true);
    try {
      const supabase = supabaseBrowser();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Tu sesión expiró");

      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const token = "sc_" + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

      await supabase.from("api_tokens").delete().eq("user_id", auth.user.id); // una sola clave activa
      const { data, error } = await supabase
        .from("api_tokens")
        .insert({ user_id: auth.user.id, token_hash: hash })
        .select("id,created_at,last_used_at")
        .single<TokenRow>();
      if (error || !data) throw new Error(error?.message ?? "No pude guardar la clave");
      setCurrent(data);
      setNewToken(token);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} copiada ✓`);
    } catch {
      toast("No pude copiar: mantené apretado el texto para copiarlo.");
    }
  }

  return (
    <Sheet onClosed={onClosed} label="Ajustes">
      {(close) => (
        <>
          <h2 className="title-2 px-1">Ajustes</h2>

          <p className="mb-2 mt-5 px-1 text-[13px] font-medium uppercase tracking-wide text-muted">Avisos</p>
          <section className="card p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                <IconBell />
              </span>
              <p className="text-sm leading-snug text-muted">
                Recordatorios a la hora que elijas y, a las 9:00, lo que vence hoy, en 7 y en 30 días. Llegan aunque la app esté cerrada.
              </p>
            </div>
            <div className="mt-4">
              {!pushKeyConfigured() ? (
                <p className="text-sm text-muted">Falta configurar las claves de avisos en Vercel.</p>
              ) : push === "cargando" ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Spinner /> Revisando…
                </p>
              ) : push === "instalar" ? (
                <p className="text-sm">Abrí Segundo Cerebro desde el ícono de tu pantalla de inicio (no desde Safari) para activar los avisos.</p>
              ) : push === "sin-soporte" ? (
                <p className="text-sm">Este dispositivo no admite avisos. En iPhone hace falta iOS 16.4 o más nuevo.</p>
              ) : push === "bloqueado" ? (
                <p className="text-sm">
                  Los avisos están bloqueados. Activalos en <b>Ajustes del iPhone → Notificaciones → Cerebro</b>.
                </p>
              ) : push === "activo" ? (
                <div className="flex flex-col gap-3">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="h-2 w-2 rounded-full bg-accent" /> Activados en este dispositivo
                  </p>
                  <div className="flex gap-3">
                    <button disabled={pushBusy} onClick={testPush} className="btn btn-secondary flex-1 text-[15px]">
                      {pushBusy ? <Spinner /> : "Mandar prueba"}
                    </button>
                    <button disabled={pushBusy} onClick={() => togglePush(false)} className="btn btn-secondary flex-1 text-[15px] text-danger">
                      Desactivar
                    </button>
                  </div>
                </div>
              ) : (
                <button disabled={pushBusy} onClick={() => togglePush(true)} className="btn btn-primary w-full">
                  {pushBusy ? <Spinner /> : "Activar avisos"}
                </button>
              )}
            </div>
          </section>

          <p className="mb-2 mt-6 px-1 text-[13px] font-medium uppercase tracking-wide text-muted">Atajo de iPhone</p>
          <section className="card p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                <IconShare />
              </span>
              <p className="text-sm leading-snug text-muted">
                Guardá fotos y PDFs desde el menú <b className="font-semibold text-foreground">Compartir</b> de cualquier app, sin abrir Segundo Cerebro.
              </p>
            </div>

            {current === undefined ? (
              <p className="mt-4 flex items-center gap-2 text-sm text-muted">
                <Spinner /> Cargando…
              </p>
            ) : newToken ? (
              <div className="fade-step mt-4 flex flex-col gap-3">
                <p className="text-sm">
                  Esta es tu clave. <b>Copiala ahora</b>: por seguridad no se vuelve a mostrar.
                </p>
                <code className="select-all break-all rounded-xl bg-surface-strong p-3 font-mono text-xs">{newToken}</code>
                <button onClick={() => copy(newToken, "Clave")} className="btn btn-primary">
                  <IconCopy size={18} /> Copiar clave
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-3">
                {current ? (
                  <p className="text-sm text-muted">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-accent align-middle" />
                    Clave activa desde el {fecha(current.created_at)}.
                    {current.last_used_at ? ` Último uso: ${fecha(current.last_used_at)}.` : " Todavía no se usó."}
                  </p>
                ) : (
                  <p className="text-sm text-muted">Todavía no generaste ninguna clave.</p>
                )}
                <button disabled={busy} onClick={generate} className={`btn ${current ? "btn-secondary" : "btn-primary"}`}>
                  {busy ? <Spinner /> : current ? "Generar una clave nueva" : "Generar clave para el Atajo"}
                </button>
              </div>
            )}

            <div className="mt-4 border-t border-line pt-3">
              <p className="text-xs text-muted">Dirección para el Atajo (tocá para copiar):</p>
              <button onClick={() => copy(endpoint, "Dirección")} className="mt-1 w-full break-all text-left font-mono text-xs text-accent-ink">
                {endpoint}
              </button>
            </div>
          </section>

          <p className="mb-2 mt-6 px-1 text-[13px] font-medium uppercase tracking-wide text-muted">Completar lo guardado</p>
          {ai && (
          <section className="card p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                <IconCalendar />
              </span>
              <p className="text-sm leading-snug text-muted">
                Lo nuevo se revisa solo. Para lo que guardaste antes, puedo buscar fechas de vencimiento y datos para copiar (N° de póliza, patente, CUIT…).
              </p>
            </div>
            {scan && scan.done < scan.total ? (
              <div className="mt-4">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-strong">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
                    style={{ width: `${(scan.done / scan.total) * 100}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-muted">
                  Revisando {scan.done} de {scan.total}… {scan.found > 0 && `· ${scan.found} encontrados`}
                </p>
              </div>
            ) : (
              <button onClick={scanExpiry} className="btn btn-secondary mt-4 w-full">
                {scan ? `Listo: ${scan.found} completadas · Revisar de nuevo` : "Buscar vencimientos y datos"}
              </button>
            )}
          </section>
          )}

          <div className="mt-6 flex flex-col gap-3">
            <button onClick={() => close(() => supabaseBrowser().auth.signOut())} className="btn btn-secondary text-danger">
              Cerrar sesión
            </button>
            <button onClick={() => close()} className="btn btn-secondary">
              Listo
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function fecha(d: string) {
  return new Date(d).toLocaleDateString("es-AR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}
