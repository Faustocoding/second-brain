"use client";

import { apiPost, supabaseBrowser } from "./supabase-browser";
import { domainOf } from "./links";
import { BUCKET, ITEM_COLUMNS, allPages, storagePaths, type Item, type ItemKind, type Page } from "./types";

/** Achica una imagen a JPEG (sirve también para fotos HEIC del iPhone, que Safari sabe abrir). */
export async function toJpeg(file: Blob, maxSide = 1600, quality = 0.82): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No pude abrir la imagen"));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No pude convertir la imagen"))), "image/jpeg", quality),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function extensionOf(file: File): string {
  const fromName = file.name.split(".").pop();
  if (fromName && fromName.length <= 5 && fromName !== file.name) return fromName.toLowerCase();
  if (file.type === "application/pdf") return "pdf";
  if (file.type.startsWith("image/")) return file.type.slice(6);
  return "bin";
}

export function kindOf(file: File): ItemKind | null {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return "pdf";
  if (file.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(file.name)) return "foto";
  return null;
}

/** Sube un archivo y, si es foto, su versión liviana. `prefix` distingue las páginas ("" la primera, "p2-", "p3-"…). */
async function uploadPage(userId: string, itemId: string, file: File, prefix: string): Promise<Page> {
  const supabase = supabaseBrowser();
  const path = `${userId}/${itemId}/${prefix}original.${extensionOf(file)}`;
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (up.error) throw new Error(`No pude subir "${file.name}": ${up.error.message}`);

  let preview_path: string | null = null;
  if (kindOf(file) === "foto") {
    try {
      const preview = await toJpeg(file);
      preview_path = `${userId}/${itemId}/${prefix}preview.jpg`;
      const pv = await supabase.storage.from(BUCKET).upload(preview_path, preview, { contentType: "image/jpeg" });
      if (pv.error) preview_path = null;
    } catch {
      preview_path = null;
    }
  }
  return { path, preview_path, mime: file.type || null, size: file.size, name: file.name };
}

async function currentUserId() {
  const { data: auth } = await supabaseBrowser().auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error("Tu sesión expiró. Volvé a entrar.");
  return userId;
}

/**
 * Crea una ficha. Sin archivos es una nota (o un link, si viene `url`); con varias fotos quedan
 * todas en la misma ficha (ej. DNI frente y dorso). Devuelve el item recién creado, todavía "procesando".
 */
export async function createItem(opts: { files?: File[]; note: string; url?: string | null; expiresOn?: string | null }): Promise<Item> {
  const supabase = supabaseBrowser();
  const userId = await currentUserId();
  const files = opts.files ?? [];
  const id = crypto.randomUUID();

  for (const f of files) if (!kindOf(f)) throw new Error(`No puedo guardar "${f.name}": solo fotos y PDFs.`);
  if (files.length > 1 && files.some((f) => kindOf(f) !== "foto")) throw new Error("Solo se pueden juntar fotos en una misma ficha.");

  const uploaded: Page[] = [];
  for (let i = 0; i < files.length; i++) uploaded.push(await uploadPage(userId, id, files[i], i === 0 ? "" : `p${i + 1}-`));
  const [main, ...extra] = uploaded;

  const firstLine = opts.note.trim().split(/\r?\n/)[0]?.slice(0, 60) ?? "";
  const { data, error } = await supabase
    .from("items")
    .insert({
      id,
      user_id: userId,
      kind: files[0] ? kindOf(files[0]) : opts.url ? "link" : "nota",
      title: main?.name ?? (opts.url ? domainOf(opts.url) : firstLine || "Nota"),
      url: files[0] ? null : (opts.url ?? null),
      note: opts.note.trim(),
      file_name: main?.name ?? null,
      file_path: main?.path ?? null,
      preview_path: main?.preview_path ?? null,
      mime: main?.mime ?? null,
      size: main?.size ?? null,
      pages: extra,
      expires_on: opts.expiresOn || null,
      status: "procesando",
    })
    .select(ITEM_COLUMNS)
    .single<Item>();
  if (error || !data) throw new Error("No pude guardar el item: " + (error?.message ?? ""));
  return data;
}

/** Agrega fotos a una ficha que ya existe (ej. el dorso del DNI). */
export async function addPages(item: Item, files: File[]): Promise<Item> {
  const userId = await currentUserId();
  if (files.some((f) => kindOf(f) !== "foto")) throw new Error("Solo se pueden agregar fotos.");
  const used = new Set(allPages(item).map((p) => p.path));
  const added: Page[] = [];
  let n = allPages(item).length + 1;
  for (const f of files) {
    while ([...used].some((p) => p.includes(`/p${n}-original.`))) n++;
    const page = await uploadPage(userId, item.id, f, `p${n}-`);
    used.add(page.path);
    added.push(page);
    n++;
  }
  return updateItem(item.id, { pages: [...(item.pages ?? []), ...added] });
}

/** Saca una foto de la ficha (si era la principal, la siguiente pasa a serlo). */
export async function removePage(item: Item, index: number): Promise<Item> {
  const pages = allPages(item);
  if (pages.length < 2) throw new Error("La ficha tiene que tener al menos una foto.");
  const [gone] = pages.splice(index, 1);
  const [main, ...rest] = pages;
  const updated = await updateItem(item.id, {
    file_path: main.path,
    preview_path: main.preview_path,
    mime: main.mime,
    size: main.size,
    file_name: main.name,
    pages: rest,
  });
  await supabaseBrowser()
    .storage.from(BUCKET)
    .remove([gone.path, gone.preview_path].filter(Boolean) as string[]);
  return updated;
}

export async function updateItem(id: string, fields: Partial<Item>): Promise<Item> {
  const { data, error } = await supabaseBrowser().from("items").update(fields).eq("id", id).select(ITEM_COLUMNS).single<Item>();
  if (error || !data) throw new Error("No pude guardar: " + (error?.message ?? ""));
  return data;
}

export async function classify(id: string): Promise<Item> {
  const { item } = await apiPost<{ item: Item }>("/api/classify", { id });
  return item;
}

/** Le pide a Claude solo lo que falte: vencimiento y datos clave (no toca título, tags ni categoría). */
export async function findExtras(id: string): Promise<Item> {
  const { item } = await apiPost<{ item: Item }>("/api/classify", { id, soloExtras: true });
  return item;
}

export async function deleteItem(item: Item) {
  const supabase = supabaseBrowser();
  const paths = storagePaths(item);
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
  const { error } = await supabase.from("items").delete().eq("id", item.id);
  if (error) throw new Error("No pude borrarlo: " + error.message);
}

/** URLs temporales (1 hora) para ver archivos privados. */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabaseBrowser().storage.from(BUCKET).createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

export function formatSize(bytes: number | null) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
