import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { makeJpegPreview } from "./images-server";

export type LinkPreview = {
  /** Dirección final, después de las redirecciones */
  url: string;
  title: string;
  description: string;
  siteName: string;
  /** Un poco del texto de la página, para que la IA entienda de qué se trata */
  text: string;
  /** Imagen de portada (og:image) ya achicada a JPEG */
  image: Buffer | null;
};

const TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 1_500_000;
const MAX_IMAGE_BYTES = 8_000_000;
const MAX_REDIRECTS = 5;
// Muchas páginas les muestran otra cosa (o nada) a los programas: nos presentamos como Safari del iPhone.
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

/**
 * Abre la página y saca título, descripción, nombre del sitio, algo de texto y la imagen de portada.
 * Nunca falla: si la página no se puede leer, devuelve lo que haya (como mínimo, la dirección).
 */
export async function fetchLinkPreview(url: string): Promise<LinkPreview> {
  const empty: LinkPreview = { url, title: "", description: "", siteName: "", text: "", image: null };
  try {
    const res = await safeFetch(url, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5");
    if (!res) return empty;
    const type = res.response.headers.get("content-type") ?? "";

    // El link apunta directo a una imagen
    if (type.startsWith("image/")) {
      const bytes = await readLimited(res.response, MAX_IMAGE_BYTES);
      return { ...empty, url: res.url, image: bytes ? await makeJpegPreview(bytes, type, "") : null };
    }
    if (!/html|xml/i.test(type)) return { ...empty, url: res.url };

    const bytes = await readLimited(res.response, MAX_HTML_BYTES, true);
    if (!bytes) return { ...empty, url: res.url };
    const html = decode(bytes, type);

    const meta = metaTags(html);
    const pick = (...keys: string[]) => keys.map((k) => meta.get(k)).find((v) => v && v.trim())?.trim() ?? "";
    const title = pick("og:title", "twitter:title") || clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    const description = pick("og:description", "twitter:description", "description");
    const siteName = pick("og:site_name", "application-name");
    const imageUrl = pick("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src");

    let image: Buffer | null = null;
    if (imageUrl) {
      try {
        const img = await safeFetch(new URL(imageUrl, res.url).toString(), "image/*");
        const imgType = img?.response.headers.get("content-type") ?? "";
        if (img && imgType.startsWith("image/")) {
          const imgBytes = await readLimited(img.response, MAX_IMAGE_BYTES);
          if (imgBytes) image = await makeJpegPreview(imgBytes, imgType, "");
        }
      } catch {
        /* sin imagen */
      }
    }

    return {
      url: res.url,
      title: title.slice(0, 300),
      description: description.slice(0, 1000),
      siteName: siteName.slice(0, 100),
      text: pageText(html).slice(0, 3000),
      image,
    };
  } catch (e) {
    console.error("link preview", url, e);
    return empty;
  }
}

/* ------------------------------------------------------------------ */
/* Pedidos seguros: solo internet pública, con tiempo y tamaño máximos  */
/* ------------------------------------------------------------------ */

async function safeFetch(start: string, accept: string): Promise<{ url: string; response: Response } | null> {
  let url = start;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    if (u.port && !["80", "443"].includes(u.port)) return null;
    if (!(await isPublicHost(u.hostname))) return null;

    const response = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "es-AR,es;q=0.9,en;q=0.6" },
    });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      await response.body?.cancel();
      if (!next) return null;
      url = new URL(next, u).toString();
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    return { url: u.toString(), response };
  }
  return null;
}

/** No dejamos que se pidan direcciones de la red interna (localhost, 10.x, 192.168.x, metadatos de la nube…). */
async function isPublicHost(hostname: string): Promise<boolean> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (/^localhost$|\.local$|\.internal$/i.test(host)) return false;
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  return addresses.length > 0 && addresses.every((a) => !isPrivateIp(a));
}

function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local y metadatos de la nube
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::" || v6 === "::1") return true;
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v6);
}

/** Lee la respuesta hasta `max` bytes. Con `truncate`, corta ahí (para HTML); si no, descarta lo que se pase. */
async function readLimited(res: Response, max: number, truncate = false): Promise<Buffer | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      if (!truncate) return null;
      chunks.push(value.subarray(0, value.byteLength - (total - max)));
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/* ------------------------------------------------------------------ */
/* Leer el HTML                                                        */
/* ------------------------------------------------------------------ */

function decode(bytes: Buffer, contentType: string): string {
  const head = bytes.subarray(0, 4096).toString("latin1");
  const charset =
    contentType.match(/charset=["']?([\w-]+)/i)?.[1] ??
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset.toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** Todas las etiquetas <meta> con property/name → content (en minúscula la clave). */
function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
    const key = attr("property") ?? attr("name") ?? attr("itemprop");
    const content = attr("content");
    if (!key || !content) continue;
    const k = (key[2] ?? key[3] ?? key[4] ?? "").toLowerCase();
    if (k && !out.has(k)) out.set(k, clean(content[2] ?? content[3] ?? content[4] ?? ""));
  }
  return out;
}

function pageText(html: string): string {
  const body = html.match(/<body[\s\S]*$/i)?.[0] ?? html;
  return clean(
    body
      .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", laquo: "«", raquo: "»" };

function clean(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

function safeChar(code: number) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}
