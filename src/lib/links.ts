/** Links: reconocerlos en un texto y mostrarlos lindo. Sirve en la app y en el servidor. */

// "foto.jpg" o "factura.pdf" son nombres de archivo, no sitios
const FILE_EXT = /\.(jpe?g|png|gif|webp|heic|pdf|txt|docx?|xlsx?|pptx?|zip|mp[34]|mov)$/i;

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+\.[^\s<>"']+/i;

/**
 * Si el texto es solo un link, lo devuelve como URL completa; si no, null.
 * Acepta "https://…" y "www.…". Con `bare`, también "mercadolibre.com.ar" (para el cuadro de link,
 * no para notas: ahí "foto.jpg" o "ok.listo" no son links).
 */
export function asUrl(text: string, { bare = false } = {}): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const withScheme = /^https?:\/\//i.test(t)
    ? t
    : /^www\./i.test(t) || (bare && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(t) && !FILE_EXT.test(t))
      ? `https://${t}`
      : null;
  if (!withScheme) return null;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** El primer link que aparezca dentro de un texto (ej. lo que comparte una app: "Mirá esto https://…"). */
export function findUrl(text: string): string | null {
  const m = text.match(URL_IN_TEXT);
  if (!m) return null;
  let u = m[0].replace(/[.,;:!?]+$/, "");
  // Un ")" al final es parte del link solo si abre uno antes (ej. Wikipedia: "Mate_(infusión)")
  while (u.endsWith(")") && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0)) u = u.slice(0, -1).replace(/[.,;:!?]+$/, "");
  return asUrl(u);
}

/** "https://www.youtube.com/watch?v=…" → "youtube.com" */
export function domainOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
