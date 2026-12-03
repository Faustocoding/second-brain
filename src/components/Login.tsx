"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { Mark, Spinner } from "./icons";

export default function Login() {
  const [mode, setMode] = useState<"entrar" | "crear">("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = supabaseBrowser();
    const { data, error } =
      mode === "entrar"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (error) setMsg(traducir(error.message));
    else if (mode === "crear" && !data.session) setMsg("Te mandamos un mail para confirmar la cuenta. Abrilo y después entrá.");
  }

  return (
    <main className="fade-step mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-10 px-6 pb-[calc(env(safe-area-inset-bottom,0px)+3rem)] pt-[calc(env(safe-area-inset-top,0px)+3rem)]">
      <div className="flex flex-col items-center text-center">
        <Mark size={72} />
        <h1 className="large-title mt-5">Segundo Cerebro</h1>
        <p className="mt-2 text-[15px] text-muted">Tus fotos, PDFs y notas, siempre a mano.</p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        <input
          type="email"
          required
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="field"
        />
        <input
          type="password"
          required
          minLength={6}
          autoComplete={mode === "entrar" ? "current-password" : "new-password"}
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="field"
        />
        <button disabled={busy} className="btn btn-primary mt-2">
          {busy ? <Spinner /> : mode === "entrar" ? "Entrar" : "Crear cuenta"}
        </button>
        {msg && <p className="fade-step text-center text-sm text-muted">{msg}</p>}
      </form>

      <button
        type="button"
        onClick={() => setMode(mode === "entrar" ? "crear" : "entrar")}
        className="text-center text-sm font-medium text-accent-ink"
      >
        {mode === "entrar" ? "Es la primera vez: crear mi cuenta" : "Ya tengo cuenta: entrar"}
      </button>
    </main>
  );
}

function traducir(m: string) {
  if (/invalid login/i.test(m)) return "Email o contraseña incorrectos.";
  if (/already registered/i.test(m)) return "Ese email ya tiene cuenta. Entrá con tu contraseña.";
  if (/signups not allowed/i.test(m)) return "No se pueden crear cuentas nuevas.";
  if (/email not confirmed/i.test(m)) return "Primero confirmá tu email con el mail que te llegó.";
  return m;
}
