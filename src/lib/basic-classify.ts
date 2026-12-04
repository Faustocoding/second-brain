import type { CategoryKey } from "./categories";
import type { Item } from "./types";

/**
 * Clasificación sin IA: un título legible y una categoría adivinada por palabras clave
 * del nombre del archivo y la nota. Después se puede corregir a mano con «Editar».
 */
const KEYWORDS: Record<CategoryKey, string[]> = {
  documentos: ["dni", "pasaporte", "licencia", "carnet", "registro", "partida", "titulo", "certificado", "cuil", "identidad"],
  finanzas: ["factura", "recibo", "impuesto", "comprobante", "transferencia", "resumen", "tarjeta", "banco", "pago", "afip", "arca", "monotributo"],
  hogar: ["luz", "gas", "agua", "internet", "alquiler", "expensa", "manual", "edenor", "edesur", "metrogas", "aysa", "wifi"],
  salud: ["receta", "estudio", "analisis", "medico", "medica", "orden", "prepaga", "obra social", "vacuna", "turno", "osde", "swiss"],
  compras: ["ticket", "garantia", "compra", "pedido", "mercadolibre", "amazon"],
  vehiculo: ["auto", "seguro", "vtv", "patente", "cedula", "service", "multa", "poliza", "moto"],
  trabajo: ["contrato", "sueldo", "presentacion", "trabajo", "laboral", "cv", "curriculum"],
  viajes: ["pasaje", "vuelo", "reserva", "hotel", "itinerario", "check-in", "checkin", "boarding", "airbnb"],
  ideas: ["idea", "lista", "pendiente", "nota", "tutorial"],
  referencias: [],
};

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

function guessCategory(text: string, kind: Item["kind"]): CategoryKey {
  const t = ` ${normalize(text).replace(/[^a-z0-9ñ-]+/g, " ")} `;
  let best: CategoryKey | null = null;
  let bestScore = 0;
  for (const [cat, words] of Object.entries(KEYWORDS) as [CategoryKey, string[]][]) {
    const score = words.filter((w) => t.includes(` ${w}`)).length;
    if (score > bestScore) {
      best = cat;
      bestScore = score;
    }
  }
  return best ?? (kind === "nota" ? "ideas" : "referencias");
}

/** "IMG_1234.HEIC" o "archivo.pdf" no dicen nada: en ese caso usamos la nota o el tipo y la fecha. */
function readableTitle(item: Pick<Item, "kind" | "note" | "file_name" | "created_at">): string {
  const firstLine = item.note.trim().split(/\r?\n/)[0]?.trim() ?? "";
  if (firstLine) return firstLine.slice(0, 60);
  const raw = (item.file_name ?? "").replace(/\.[a-z0-9]+$/i, "").trim();
  const base = raw.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const generic = !base || /^(img|image|dsc|photo|foto|archivo|scan|pxl)?\s*\d*$/i.test(base) || /^[0-9a-f-]{20,}$/i.test(raw);
  if (!generic) return (base[0].toUpperCase() + base.slice(1)).slice(0, 60);
  const fecha = new Date(item.created_at || Date.now()).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });
  return `${{ foto: "Foto", pdf: "PDF", nota: "Nota", link: "Link" }[item.kind]} del ${fecha}`;
}

/** `extra`: más texto para adivinar la categoría (ej. el título y la descripción de la página de un link). */
export function basicClassification(item: Pick<Item, "kind" | "note" | "file_name" | "created_at" | "url">, extra = "") {
  return {
    title: readableTitle(item),
    category: guessCategory(`${item.file_name ?? ""} ${item.note} ${item.url ?? ""} ${extra}`, item.kind),
  };
}
