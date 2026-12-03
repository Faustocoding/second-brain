"use client";

import { fechaLarga } from "@/lib/expiry";
import { IconCalendar, IconX } from "./icons";

/**
 * Fila tipo Ajustes de iOS con una fecha: al tocarla abre la ruedita nativa del iPhone.
 * El input real queda invisible encima, así se ve como texto pero funciona como selector.
 */
export default function DateRow({
  label,
  value,
  onChange,
  tone = "default",
  disabled = false,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  tone?: "default" | "danger" | "warning";
  disabled?: boolean;
}) {
  const color = tone === "danger" ? "text-danger" : tone === "warning" ? "text-accent-ink" : value ? "text-foreground" : "text-accent-ink";
  return (
    <div className="flex min-h-12 items-center gap-3 px-4 py-2">
      <IconCalendar size={19} className="shrink-0 text-muted" />
      <span className="flex-1 text-[15px]">{label}</span>
      <label className={`relative flex items-center text-[15px] font-medium ${color}`}>
        {value ? fechaLarga(value) : "Agregar"}
        <input
          type="date"
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
          aria-label={label}
          className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0"
        />
      </label>
      {value && !disabled && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`Quitar ${label.toLowerCase()}`}
          className="pressable -mr-1 flex h-7 w-7 items-center justify-center rounded-full bg-muted/20 text-muted"
        >
          <IconX size={12} strokeWidth={2.8} />
        </button>
      )}
    </div>
  );
}
