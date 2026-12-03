import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

/**
 * Crea un cliente de Supabase que actúa como el usuario que hizo la petición,
 * así las reglas de seguridad (RLS) se aplican también en el servidor.
 */
export async function clientForRequest(
  req: Request,
): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return { supabase, user: data.user };
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
