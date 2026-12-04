"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatSize, kindOf } from "@/lib/files";
import { asUrl, domainOf, findUrl } from "@/lib/links";
import { IconBell, IconCamera, IconChevronRight, IconDoc, IconLink, IconPencil, IconPlus, IconX } from "./icons";
import DateRow from "./DateRow";
import { Sheet } from "./motion";

export type CapturePayload = { files: File[]; note: string; url: string | null; together: boolean; expiresOn: string | null };

export default function Capture({
  onClosed,
  onSave,
  onReminder,
}: {
  onClosed: () => void;
  onSave: (p: CapturePayload) => void;
  onReminder: () => void;
}) {
  const [step, setStep] = useState<"elegir" | "archivos" | "nota" | "link">("elegir");
  const [linkText, setLinkText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [expiresOn, setExpiresOn] = useState<string | null>(null);
  // null = todavía no eligió: hasta 4 fotos se juntan (ej. DNI frente y dorso), más se separan
  const [togetherChoice, setTogetherChoice] = useState<boolean | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);

  const previews = useMemo(() => files.map((f) => (kindOf(f) === "foto" ? URL.createObjectURL(f) : "")), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  useEffect(() => {
    if (step === "nota") noteRef.current?.focus();
    if (step === "link") linkRef.current?.focus();
  }, [step]);

  // Acepta el link solo o dentro de un texto ("Mirá esto https://…", como lo comparten muchas apps)
  const url = step === "link" ? (asUrl(linkText, { bare: true }) ?? findUrl(linkText)) : null;

  async function paste() {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) setLinkText(t.trim());
      else setError("No hay nada copiado.");
    } catch {
      setError("No pude leer lo copiado: pegalo a mano en el cuadro.");
    }
  }

  function picked(list: FileList | null) {
    const all = Array.from(list ?? []);
    const ok = all.filter((f) => kindOf(f));
    if (ok.length < all.length) setError("Algunos archivos no son fotos ni PDFs y los dejé afuera.");
    else setError(null);
    if (ok.length) {
      setFiles((prev) => [...prev, ...ok]);
      setStep("archivos");
    }
  }

  const canSave = step === "nota" ? note.trim().length > 0 : step === "link" ? !!url : files.length > 0;
  const canJoin = files.length > 1 && files.every((f) => kindOf(f) === "foto");
  const together = canJoin && (togetherChoice ?? files.length <= 4);

  return (
    <Sheet onClosed={onClosed} label="Agregar">
      {(close) => (
        <>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              picked(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,image/*"
            multiple
            hidden
            onChange={(e) => {
              picked(e.target.files);
              e.target.value = "";
            }}
          />

          <div key={step} className="fade-step">
            {step === "elegir" && (
              <div className="flex flex-col gap-4">
                <h2 className="title-2 px-1">Guardar algo nuevo</h2>
                <div className="card divide-y divide-line overflow-hidden">
                  <Option icon={<IconCamera />} title="Foto" desc="Sacá una o elegila de tu galería" onClick={() => photoInput.current?.click()} />
                  <Option icon={<IconDoc />} title="PDF o archivo" desc="Desde Archivos, iCloud o descargas" onClick={() => fileInput.current?.click()} />
                  <Option icon={<IconPencil />} title="Nota" desc="Una idea, un dato, una lista" onClick={() => setStep("nota")} />
                  <Option icon={<IconLink />} title="Link" desc="Una página, un video, un artículo" onClick={() => setStep("link")} />
                  <Option icon={<IconBell />} title="Recordatorio" desc="Te aviso en el iPhone el día y la hora que digas" onClick={() => close(onReminder)} />
                </div>
              </div>
            )}

            {step === "archivos" && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between px-1">
                  <h2 className="title-2">
                    {files.length} archivo{files.length === 1 ? "" : "s"}
                  </h2>
                  <button
                    onClick={() => photoInput.current?.click()}
                    className="pressable inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-ink"
                  >
                    <IconPlus size={16} /> Agregar
                  </button>
                </div>
                <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pt-2">
                  {files.map((f, i) => (
                    <div key={`${f.name}-${i}`} className="relative w-24 shrink-0">
                      <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border border-line bg-surface text-muted">
                        {previews[i] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={previews[i]} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <IconDoc size={34} />
                        )}
                      </div>
                      <p className="mt-1.5 truncate text-xs font-medium">{f.name}</p>
                      <p className="text-[11px] text-muted">{formatSize(f.size)}</p>
                      <button
                        onClick={() => setFiles(files.filter((_, j) => j !== i))}
                        aria-label={`Quitar ${f.name}`}
                        className="pressable absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-foreground text-background"
                      >
                        <IconX size={13} strokeWidth={2.6} />
                      </button>
                    </div>
                  ))}
                </div>
                {canJoin && (
                  <div className="fade-step">
                    <div className="relative grid grid-cols-2 rounded-xl bg-surface-strong/80 p-0.5" role="radiogroup" aria-label="Cómo guardarlas">
                      <span
                        aria-hidden
                        className="absolute bottom-0.5 left-0.5 top-0.5 w-[calc(50%-2px)] rounded-[10px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.15)] transition-transform duration-300 ease-[var(--ease-out)]"
                        style={{ transform: together ? "translateX(0)" : "translateX(100%)" }}
                      />
                      {[
                        [true, "Una sola ficha"],
                        [false, `${files.length} fichas separadas`],
                      ].map(([v, label]) => (
                        <button
                          key={String(v)}
                          role="radio"
                          aria-checked={together === v}
                          onClick={() => setTogetherChoice(v as boolean)}
                          className={`relative z-10 h-9 rounded-[10px] text-[13px] font-semibold transition-colors ${
                            together === v ? "text-foreground" : "text-muted"
                          }`}
                        >
                          {label as string}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 px-1 text-xs text-muted">
                      {together ? "Ideal para frente y dorso de un documento." : "Cada foto se guarda y clasifica por separado."}
                    </p>
                  </div>
                )}
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="Comentario opcional (ej. “garantía de la heladera, vence en 2027”)"
                  className="field resize-none"
                />
              </div>
            )}

            {step === "link" && (
              <div className="flex flex-col gap-4">
                <h2 className="title-2 px-1">Nuevo link</h2>
                <div className="flex gap-2">
                  <input
                    ref={linkRef}
                    type="url"
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={linkText}
                    onChange={(e) => {
                      setLinkText(e.target.value);
                      setError(null);
                    }}
                    placeholder="https://…"
                    aria-label="Dirección"
                    className="field h-12 min-w-0 flex-1 py-0"
                  />
                  <button type="button" onClick={paste} className="btn btn-secondary h-12 shrink-0 px-4 text-[15px]">
                    Pegar
                  </button>
                </div>
                {linkText.trim() && (
                  <p className={`-mt-2 px-1 text-xs ${url ? "text-muted" : "text-danger"}`}>
                    {url ? `Se guarda ${domainOf(url)}. Después le busco título e imagen.` : "Eso no parece un link."}
                  </p>
                )}
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="Comentario opcional (ej. “para ver el finde”)"
                  className="field resize-none"
                />
              </div>
            )}

            {step === "nota" && (
              <div className="flex flex-col gap-4">
                <h2 className="title-2 px-1">Nueva nota</h2>
                <textarea
                  ref={noteRef}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={7}
                  placeholder="Escribí lo que quieras recordar…"
                  className="field resize-none leading-relaxed"
                />
              </div>
            )}
          </div>

          {step !== "elegir" && (
            <div className="card mt-3 overflow-hidden">
              <DateRow label="Vence el (opcional)" value={expiresOn} onChange={setExpiresOn} />
            </div>
          )}

          {error && <p className="mt-3 px-1 text-sm text-danger">{error}</p>}

          <div className="mt-5 flex gap-3">
            <button onClick={() => close()} className="btn btn-secondary flex-1">
              Cancelar
            </button>
            {step !== "elegir" && (
              <button
                disabled={!canSave}
                onClick={() => {
                  const payload = {
                    files: step === "archivos" ? files : [],
                    note,
                    // Una nota que es solo un link se guarda como link
                    url: step === "link" ? url : step === "nota" ? asUrl(note) : null,
                    together,
                    expiresOn,
                  };
                  if (step === "nota" && payload.url) payload.note = "";
                  close();
                  onSave(payload);
                }}
                className="btn btn-primary flex-1"
              >
                Guardar
              </button>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

function Option({ icon, title, desc, onClick }: { icon: React.ReactNode; title: string; desc: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors active:bg-surface-strong">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{desc}</span>
      </span>
      <IconChevronRight size={18} className="text-muted/60" />
    </button>
  );
}
