import { aiEnabled } from "@/lib/ai";
import { parseReminder } from "@/lib/claude";
import { clientForRequest, jsonError } from "@/lib/supabase-server";

/** Convierte "pagar la patente el 10 a las 9" en título + fecha + hora + repetición. */
export async function POST(req: Request) {
  const ctx = await clientForRequest(req);
  if (!ctx) return jsonError("No autorizado", 401);
  if (!aiEnabled()) return jsonError("La IA no está configurada: completá la fecha a mano.", 503);
  const { texto, ahora } = (await req.json().catch(() => ({}))) as { texto?: string; ahora?: string };
  const t = (texto ?? "").trim().slice(0, 500);
  if (!t) return jsonError("Escribí qué te recuerdo y cuándo.", 400);
  try {
    const r = await parseReminder(t, ahora ?? new Date().toISOString());
    if (!r) return jsonError("No entendí la fecha. Probá de otra forma o elegila a mano.", 422);
    return Response.json(r);
  } catch (e) {
    console.error("reminder parse", e);
    return jsonError("No pude entenderlo ahora. Elegí la fecha a mano.", 502);
  }
}
