export const CATEGORIES = [
  { key: "documentos", label: "Documentos personales", emoji: "🪪", hint: "DNI, pasaporte, carnet de conducir, partidas, títulos, certificados" },
  { key: "finanzas", label: "Finanzas", emoji: "💰", hint: "facturas, recibos, impuestos, comprobantes de pago o transferencia, resúmenes de tarjeta o banco" },
  { key: "hogar", label: "Hogar y servicios", emoji: "🏠", hint: "luz, gas, agua, internet, alquiler, expensas, manuales de electrodomésticos, mantenimiento" },
  { key: "salud", label: "Salud", emoji: "🩺", hint: "recetas, estudios, análisis, órdenes médicas, obra social o prepaga, vacunas" },
  { key: "compras", label: "Compras y garantías", emoji: "🛒", hint: "tickets de compra, garantías, facturas de productos, pedidos online" },
  { key: "vehiculo", label: "Vehículo", emoji: "🚗", hint: "seguro, VTV, patente, cédula, service, multas" },
  { key: "trabajo", label: "Trabajo", emoji: "💼", hint: "contratos, recibos de sueldo, presentaciones, documentos laborales" },
  { key: "viajes", label: "Viajes", emoji: "✈️", hint: "pasajes, reservas, itinerarios, seguros de viaje, check-in" },
  { key: "ideas", label: "Ideas y notas", emoji: "💡", hint: "notas sueltas, ideas, listas, pensamientos, pendientes" },
  { key: "referencias", label: "Referencias", emoji: "📌", hint: "capturas de pantalla, links, artículos y videos para ver después, inspiración, cualquier otra cosa" },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [CategoryKey, ...CategoryKey[]];

export function categoryInfo(key: string | null | undefined) {
  return CATEGORIES.find((c) => c.key === key) ?? null;
}
