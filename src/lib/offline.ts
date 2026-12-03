"use client";

import { supabaseBrowser } from "./supabase-browser";
import { BUCKET, allPages, type Item } from "./types";

/**
 * "Siempre a mano": los archivos de lo fijado se guardan en el iPhone (Cache Storage),
 * así se pueden ver y compartir sin conexión. Las apps de la pantalla de inicio conservan este espacio.
 */
const CACHE = "cerebro-a-mano";
const ITEMS_KEY = "cerebro:items";

const key = (path: string) => `/__a-mano/${encodeURIComponent(path)}`;
const supported = () => typeof window !== "undefined" && "caches" in window;
const pathsOf = (item: Item) => allPages(item).flatMap((p) => [p.path, p.preview_path]).filter(Boolean) as string[];

/** Descarga y guarda los archivos de una ficha (lo que ya estaba guardado no se vuelve a bajar). */
export async function saveOffline(item: Item) {
  if (!supported()) return false;
  const cache = await caches.open(CACHE);
  for (const path of pathsOf(item)) {
    if (await cache.match(key(path))) continue;
    const { data, error } = await supabaseBrowser().storage.from(BUCKET).download(path);
    if (error || !data) throw new Error("No pude bajar el archivo para tenerlo sin conexión");
    await cache.put(key(path), new Response(data, { headers: { "Content-Type": data.type || "application/octet-stream" } }));
  }
  return true;
}

export async function removeOffline(item: Item) {
  if (!supported()) return;
  const cache = await caches.open(CACHE);
  await Promise.all(pathsOf(item).map((p) => cache.delete(key(p))));
  for (const p of pathsOf(item)) {
    const u = urlCache.get(p);
    if (u) URL.revokeObjectURL(u);
    urlCache.delete(p);
  }
}

/** Guarda lo que esté fijado y borra lo que ya no. */
export async function syncOffline(items: Item[]) {
  if (!supported()) return;
  const keep = new Set(items.filter((it) => it.pinned).flatMap(pathsOf).map(key));
  const cache = await caches.open(CACHE);
  for (const req of await cache.keys()) {
    if (!keep.has(new URL(req.url).pathname)) await cache.delete(req);
  }
  for (const it of items) if (it.pinned) await saveOffline(it).catch(() => {});
}

export async function offlineBlob(path: string): Promise<Blob | null> {
  if (!supported()) return null;
  const hit = await (await caches.open(CACHE)).match(key(path));
  return hit ? hit.blob() : null;
}

const urlCache = new Map<string, string>();

/** URLs locales (blob:) de lo que esté guardado en el iPhone. */
export async function offlineUrls(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of paths) {
    let u = urlCache.get(p);
    if (!u) {
      const blob = await offlineBlob(p);
      if (!blob) continue;
      u = URL.createObjectURL(blob);
      urlCache.set(p, u);
    }
    out[p] = u;
  }
  return out;
}

/* Copia de la lista de fichas, para abrir la app sin conexión */
export function saveItemsCopy(items: Item[]) {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    /* sin espacio: no pasa nada */
  }
}

export function readItemsCopy(): Item[] | null {
  try {
    const raw = localStorage.getItem(ITEMS_KEY);
    return raw ? (JSON.parse(raw) as Item[]) : null;
  } catch {
    return null;
  }
}
