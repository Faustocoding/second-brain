import { createHash } from "node:crypto";
import { categoryInfo } from "@/lib/categories";
import { classifyAndSave } from "@/lib/classify-item";
import { makeJpegPreview } from "@/lib/images-server";
import { asUrl, domainOf, findUrl } from "@/lib/links";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { BUCKET, ITEM_COLUMNS, type Item, type ItemKind } from "@/lib/types";

/**
 * Recibe lo que se comparte desde el Atajo de iPhone.
 * Formulario con "archivo" (foto o PDF), "url" (un link) y/o "nota" (texto), y el header
 * "Authorization: Bearer <clave del atajo>". Responde texto corto para mostrar en una notificación.
 */
export const maxDuration = 60;

const text = (msg: string, status = 200) =>
  new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function POST(req: Request) {
  const admin = supabaseAdmin();
  if (!admin) return text("⚠️ Falta configurar SUPABASE_SECRET_KEY en el servidor.", 500);

  // 1. ¿De quién es la clave?
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return text("⚠️ Falta la clave del Atajo (header Authorization).", 401);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: tok } = await admin.from("api_tokens").select("id,user_id").eq("token_hash", tokenHash).maybeSingle();
  if (!tok) return text("⚠️ Clave del Atajo inválida. Generá una nueva en la app (⚙️ → Atajo de iPhone).", 401);
  const userId: string = tok.user_id;
  await admin.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tok.id);

  // 2. Leer lo que llegó
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return text("⚠️ No entendí lo que llegó. En el Atajo, el cuerpo tiene que ser \"Formulario\".", 400);
  }
  const raw = form.get("archivo");
  let file = raw instanceof File && raw.size > 0 ? raw : null;
  let note = String(form.get("nota") ?? "").trim().slice(0, 5000);
  const urlField = String(form.get("url") ?? "").trim();

  // Un mismo atajo puede mandar lo compartido en "archivo" y en "url" a la vez:
  // si es una foto o un PDF usamos el archivo; si no (ej. un link de Safari), buscamos el link.
  let bytes: Buffer | null = null;
  let sniffed: ReturnType<typeof sniff> = null;
  if (file) {
    bytes = Buffer.from(await file.arrayBuffer());
    sniffed = sniff(bytes);
    if (!sniffed) {
      // Lo que no es foto ni PDF puede ser el link mismo (texto o .webloc con la dirección adentro)
      const inside = bytes.length <= 100_000 ? findUrl(bytes.toString("utf8")) : null;
      if (!asUrl(urlField, { bare: true }) && !findUrl(urlField) && !inside) return text("⚠️ Solo puedo guardar fotos, PDFs y links.", 415);
      file = null;
      bytes = null;
      if (inside && !findUrl(urlField)) form.set("url", inside);
    }
  }
  const urlText = String(form.get("url") ?? "").trim();

  // Un link puede venir en "url" (solo o dentro de un texto) o como nota que es solo una dirección
  let url = file ? null : (asUrl(urlText, { bare: true }) ?? findUrl(urlText));
  if (!file && !url && asUrl(note)) {
    url = asUrl(note);
    note = "";
  }
  if (!file && !note && !url) return text("⚠️ No llegó ningún archivo, link ni texto.", 400);

  const id = crypto.randomUUID();
  let kind: ItemKind = url ? "link" : "nota";
  let file_path: string | null = null;
  let preview_path: string | null = null;
  let mime: string | null = null;
  let fileName: string | null = null;

  if (file && bytes && sniffed) {
    kind = sniffed.kind;
    mime = sniffed.mime;
    fileName = cleanName(file.name, sniffed.ext);

    file_path = `${userId}/${id}/original.${sniffed.ext}`;
    const up = await admin.storage.from(BUCKET).upload(file_path, bytes, { contentType: mime });
    if (up.error) return text("⚠️ No pude guardar el archivo: " + up.error.message, 500);

    if (kind === "foto") {
      const preview = await makeJpegPreview(bytes, mime, fileName);
      if (preview) {
        preview_path = `${userId}/${id}/preview.jpg`;
        const pv = await admin.storage.from(BUCKET).upload(preview_path, preview, { contentType: "image/jpeg" });
        if (pv.error) preview_path = null;
      }
    }
  }

  // 3. Crear el item y clasificarlo
  const { data: item, error } = await admin
    .from("items")
    .insert({
      id,
      user_id: userId,
      kind,
      title: fileName ?? (url ? domainOf(url) : note.split("\n")[0]?.slice(0, 60) || "Nota"),
      note,
      url,
      file_name: fileName,
      file_path,
      preview_path,
      mime,
      size: file?.size ?? null,
      status: "procesando",
    })
    .select(ITEM_COLUMNS)
    .single<Item>();
  if (error || !item) return text("⚠️ No pude guardarlo: " + (error?.message ?? ""), 500);

  const done = await classifyAndSave(admin, item);
  if (done.status === "error") return text("✓ Guardado (sin clasificar: lo podés reintentar desde la app)");
  const cat = categoryInfo(done.category);
  return text(`✓ ${done.title}${cat ? ` · ${cat.emoji} ${cat.label}` : ""}`);
}

/** Reconoce el tipo por los primeros bytes: el Atajo no siempre manda bien el nombre o el tipo. */
function sniff(b: Buffer): { kind: ItemKind; mime: string; ext: string } | null {
  if (b.subarray(0, 4).toString("latin1") === "%PDF") return { kind: "pdf", mime: "application/pdf", ext: "pdf" };
  if (b[0] === 0xff && b[1] === 0xd8) return { kind: "foto", mime: "image/jpeg", ext: "jpg" };
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { kind: "foto", mime: "image/png", ext: "png" };
  if (b.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = b.subarray(8, 12).toString("latin1");
    if (/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(brand)) return { kind: "foto", mime: "image/heic", ext: "heic" };
  }
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP")
    return { kind: "foto", mime: "image/webp", ext: "webp" };
  return null;
}

function cleanName(name: string | undefined, ext: string) {
  const base = (name ?? "").trim();
  if (!base || base === "blob" || base === "file") return `archivo.${ext}`;
  return base.includes(".") ? base : `${base}.${ext}`;
}
