import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import { aiEnabled } from "./ai";
import { basicClassification } from "./basic-classify";
import { classifyItem } from "./claude";
import { BUCKET, ITEM_COLUMNS, allPages, type Item } from "./types";

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const PDF_PAGES_FOR_AI = 3;
const MAX_ENCRYPTED_PAGES = 30;
const PHOTOS_FOR_AI = 3;

/**
 * Clasifica un item con Claude y guarda el resultado.
 * Si Claude no puede, el item queda en estado "error" (se puede reintentar desde la app).
 * Con onlyExtras solo completa lo que falte (vencimiento y datos clave), sin tocar título, tags ni categoría.
 * Sin ANTHROPIC_API_KEY se guarda con una clasificación básica (título y categoría por palabras clave).
 */
export async function classifyAndSave(supabase: SupabaseClient, item: Item, onlyExtras = false): Promise<Item> {
  if (!aiEnabled()) return onlyExtras ? item : saveBasic(supabase, item);
  try {
    const imagesJpegBase64: string[] = [];
    let pdfBase64: string | null = null;

    if (item.kind === "foto") {
      // Solo mandamos versiones livianas en JPEG; si no hay, clasificamos con la nota.
      for (const page of allPages(item).slice(0, PHOTOS_FOR_AI)) {
        const path = page.preview_path ?? (page.mime === "image/jpeg" ? page.path : null);
        if (!path) continue;
        const { data: blob } = await supabase.storage.from(BUCKET).download(path);
        if (blob) imagesJpegBase64.push(Buffer.from(await blob.arrayBuffer()).toString("base64"));
      }
    }

    if (item.kind === "pdf" && item.file_path && (item.size ?? 0) <= MAX_PDF_BYTES) {
      const { data: blob } = await supabase.storage.from(BUCKET).download(item.file_path);
      if (blob) pdfBase64 = await firstPagesBase64(new Uint8Array(await blob.arrayBuffer()));
    }

    const result = await classifyItem({
      kind: item.kind,
      note: item.note,
      fileName: item.file_name,
      imagesJpegBase64,
      pdfBase64,
    });

    if (onlyExtras) {
      const extras: Partial<Item> = {};
      if (!item.expires_on && result?.fecha_vencimiento) extras.expires_on = result.fecha_vencimiento;
      if (!item.fields?.length && result?.datos.length) extras.fields = toFields(result.datos);
      if (!Object.keys(extras).length) return item;
      const { data } = await supabase
        .from("items")
        .update(extras)
        .eq("id", item.id)
        .select(ITEM_COLUMNS)
        .single<Item>();
      return data ?? item;
    }

    const update = result
      ? {
          title: result.titulo,
          category: result.categoria,
          tags: result.tags,
          description: result.descripcion,
          doc_date: result.fecha_documento,
          // Si ya tenía una fecha de vencimiento (puesta a mano o detectada antes), no la pisamos
          expires_on: item.expires_on ?? result.fecha_vencimiento,
          fields: toFields(result.datos),
          status: "listo" as const,
        }
      : { status: "error" as const };

    const { data, error } = await supabase
      .from("items")
      .update(update)
      .eq("id", item.id)
      .select(ITEM_COLUMNS)
      .single<Item>();
    if (error || !data) throw new Error("No pude guardar la clasificación");
    return data;
  } catch (e) {
    console.error("classify error", e);
    if (onlyExtras) return item;
    await supabase.from("items").update({ status: "error" }).eq("id", item.id);
    return { ...item, status: "error" };
  }
}

async function saveBasic(supabase: SupabaseClient, item: Item): Promise<Item> {
  const { title, category } = basicClassification(item);
  const { data } = await supabase
    .from("items")
    .update({ title, category, status: "listo" })
    .eq("id", item.id)
    .select(ITEM_COLUMNS)
    .single<Item>();
  return data ?? { ...item, title, category, status: "listo" };
}

function toFields(datos: { nombre: string; valor: string }[]) {
  return datos.map((d) => ({ label: d.nombre, value: d.valor }));
}

/** Devuelve un PDF con solo las primeras páginas, para gastar poco en la clasificación. */
async function firstPagesBase64(bytes: Uint8Array): Promise<string | null> {
  try {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const count = src.getPageCount();
    if (count <= PDF_PAGES_FOR_AI) return Buffer.from(bytes).toString("base64");
    // PDF protegido (muy común en pólizas de seguro): si lo recortamos, las páginas copiadas quedan
    // ilegibles. Mandamos el original entero, siempre que no sea enorme.
    if (src.isEncrypted) return count <= MAX_ENCRYPTED_PAGES ? Buffer.from(bytes).toString("base64") : null;
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, Array.from({ length: PDF_PAGES_FOR_AI }, (_, i) => i));
    pages.forEach((p) => out.addPage(p));
    return Buffer.from(await out.save()).toString("base64");
  } catch {
    return null; // PDF protegido o dañado: se clasifica con el nombre y la nota.
  }
}
