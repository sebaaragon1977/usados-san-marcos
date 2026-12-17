// Usados San Marcos: sirve la foto de un artículo.
import { createClient } from "npm:@supabase/supabase-js@2";

function secretKey(): string {
  try {
    const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (k.default) return k.default;
  } catch (_) { /* usar la clave anterior */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const sb = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const notFound = () =>
  new Response("no encontrada", {
    status: 404,
    headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" },
  });

Deno.serve(async (req) => {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const { data, error } = await sb.from("usm_photos").select("mime,b64").eq("item_id", id).maybeSingle();
  if (error || !data) return notFound();
  const bin = Uint8Array.from(atob(data.b64), (c) => c.charCodeAt(0));
  return new Response(bin, {
    headers: {
      "Content-Type": data.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
    },
  });
});
