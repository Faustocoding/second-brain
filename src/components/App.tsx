"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AiProvider } from "@/lib/ai-context";
import { supabaseBrowser } from "@/lib/supabase-browser";
import Shell from "./Shell";
import Login from "./Login";
import { Mark } from "./icons";

const CONFIGURED = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export default function App({ ai }: { ai: boolean }) {
  return <AiProvider value={ai}>{CONFIGURED ? <Authed /> : <NotConfigured />}</AiProvider>;
}

function NotConfigured() {
  return (
    <main className="mx-auto flex max-w-sm flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <Mark size={56} />
      <h1 className="text-lg font-semibold">Falta configurar Supabase</h1>
      <p className="text-sm text-muted">
        Completá NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY (en .env.local o en Vercel) y volvé a cargar.
      </p>
    </main>
  );
}

function Authed() {
  // "offline": hay una sesión guardada pero no se pudo renovar porque no hay internet
  const [session, setSession] = useState<Session | "offline" | null | undefined>(undefined);

  useEffect(() => {
    const supabase = supabaseBrowser();
    supabase.auth.getSession().then(({ data, error }) => {
      if (!data.session && error && hasStoredSession()) setSession("offline");
      else setSession(data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      // Sin conexión no cerramos la sesión: se renueva sola cuando vuelve internet
      if (!s && event !== "SIGNED_OUT" && !navigator.onLine && hasStoredSession()) return setSession("offline");
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center motion-safe:animate-pulse" aria-label="Cargando">
        <Mark size={56} />
      </div>
    );
  }
  return session ? <Shell /> : <Login />;
}

/** ¿Quedó guardada una sesión en el iPhone? (supabase-js la guarda como sb-<proyecto>-auth-token) */
function hasStoredSession() {
  try {
    return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
  } catch {
    return false;
  }
}
