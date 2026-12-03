import { classifyAndSave } from "@/lib/classify-item";
import { clientForRequest, jsonError } from "@/lib/supabase-server";
import { ITEM_COLUMNS, type Item } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  const ctx = await clientForRequest(req);
  if (!ctx) return jsonError("No autorizado", 401);
  const { supabase } = ctx;

  const { id, soloVencimiento, soloExtras } = (await req.json().catch(() => ({}))) as {
    id?: string;
    soloVencimiento?: boolean;
    soloExtras?: boolean;
  };
  if (!id) return jsonError("Falta el id", 400);

  const { data: item, error } = await supabase.from("items").select(ITEM_COLUMNS).eq("id", id).single<Item>();
  if (error || !item) return jsonError("No encontré ese item", 404);

  if (soloExtras || soloVencimiento) return Response.json({ item: await classifyAndSave(supabase, item, true) });

  const updated = await classifyAndSave(supabase, item);
  if (updated.status === "error") return jsonError("No pude clasificarlo. Probá de nuevo más tarde.", 502);
  return Response.json({ item: updated });
}
