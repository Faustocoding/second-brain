import { pushConfigured, sendToUser } from "@/lib/push-server";
import { clientForRequest, jsonError } from "@/lib/supabase-server";

/** Manda un aviso de prueba a los dispositivos de quien lo pide. */
export async function POST(req: Request) {
  const ctx = await clientForRequest(req);
  if (!ctx) return jsonError("No autorizado", 401);
  if (!pushConfigured()) return jsonError("Faltan las claves de avisos en el servidor (VAPID).", 500);

  const res = await sendToUser(ctx.supabase, ctx.user.id, {
    title: "🧠 ¡Avisos funcionando!",
    body: "Así te voy a avisar de tus recordatorios y vencimientos.",
    url: "/",
    tag: "prueba",
  });
  if (!res.devices) return jsonError("No encontré este iPhone registrado. Desactivá y volvé a activar los avisos.", 404);
  if (!res.sent) return jsonError("No pude mandar el aviso. Probá desactivar y volver a activar.", 502);
  return Response.json(res);
}
