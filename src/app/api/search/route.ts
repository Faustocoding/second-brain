import { aiEnabled } from "@/lib/ai";
import { parseSearch } from "@/lib/claude";
import { clientForRequest, jsonError } from "@/lib/supabase-server";
import type { Item, SearchInterpretation } from "@/lib/types";

export const maxDuration = 30;

export async function POST(req: Request) {
  const ctx = await clientForRequest(req);
  if (!ctx) return jsonError("No autorizado", 401);
  const { supabase } = ctx;

  const { q, today } = (await req.json().catch(() => ({}))) as { q?: string; today?: string };
  const query = (q ?? "").trim().slice(0, 300);
  if (!query) return jsonError("Escribí algo para buscar", 400);
  const hoy = today && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);

  // 1. La IA traduce la frase a palabras clave + filtros. Sin IA (o si falla), buscamos con las palabras tal cual.
  let parsed = null;
  if (aiEnabled()) {
    try {
      parsed = await parseSearch(query, hoy);
    } catch (e) {
      console.error("parseSearch error", e);
    }
  }
  const palabras = parsed?.palabras?.length ? [...parsed.palabras, ...query.split(/\s+/)] : query.split(/\s+/);
  const tsq = toTsQuery(palabras);
  const filtros = {
    cat: parsed?.categoria ?? null,
    tipo: parsed?.tipo ?? null,
    desde: validDate(parsed?.desde),
    hasta: validDate(parsed?.hasta),
  };

  // 2. Búsqueda estricta (palabras + filtros).
  let { data, error } = await supabase.rpc("buscar_items", { tsq, ...filtros });
  if (error) {
    console.error("buscar_items error", error);
    return jsonError("Falló la búsqueda", 500);
  }

  // 3. Si no hay nada, aflojamos: primero sin categoría ni tipo, después solo palabras.
  let relajada = false;
  const tieneFiltros = Object.values(filtros).some((v) => v !== null);
  if ((!data || data.length === 0) && tieneFiltros) {
    relajada = true;
    ({ data, error } = await supabase.rpc("buscar_items", {
      tsq,
      cat: null,
      tipo: null,
      desde: filtros.desde,
      hasta: filtros.hasta,
    }));
    if (!error && (!data || data.length === 0) && (filtros.desde || filtros.hasta)) {
      ({ data, error } = await supabase.rpc("buscar_items", { tsq, cat: null, tipo: null, desde: null, hasta: null }));
    }
    if (error) return jsonError("Falló la búsqueda", 500);
  }

  const items = ((data ?? []) as (Item & { search?: unknown })[]).map((row) => {
    delete row.search; // el índice interno no le sirve a la app
    return row as Item;
  });
  const interpretation: SearchInterpretation = {
    palabras: parsed?.palabras ?? [],
    categoria: filtros.cat,
    tipo: filtros.tipo,
    desde: filtros.desde,
    hasta: filtros.hasta,
    relajada,
  };
  return Response.json({ items, interpretation });
}

/** Palabras → consulta de Postgres "factura:* | luz:* | ...". Solo letras y números, sin tildes. */
function toTsQuery(words: string[]): string {
  const clean = new Set<string>();
  for (const w of words) {
    for (const part of w
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9ñ]+/g, " ")
      .split(" ")) {
      if (part.length >= 3) clean.add(part);
    }
  }
  return Array.from(clean)
    .slice(0, 20)
    .map((w) => `${w}:*`)
    .join(" | ");
}

function validDate(d: string | null | undefined): string | null {
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null;
}
