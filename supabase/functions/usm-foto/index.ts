// Usados San Marcos: sirve la foto principal (?id=) o una foto extra (?x=) de un artículo.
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

const UUID = /^[0-9a-f-]{36}$/i;
const notFound = () =>
  new Response("no encontrada", {
    status: 404,
    headers: { "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" },
  });

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "", x = q.get("x") ?? "";
  let row: { mime: string; b64: string } | null = null;
  if (UUID.test(x)) {
    const { data } = await sb.from("usm_extra_photos").select("mime,b64").eq("id", x).maybeSingle();
    row = data;
  } else if (UUID.test(id)) {
    const { data } = await sb.from("usm_photos").select("mime,b64").eq("item_id", id).maybeSingle();
    row = data;
  }
  if (!row) return notFound();
  const bin = Uint8Array.from(atob(row.b64), (c) => c.charCodeAt(0));
  return new Response(bin, {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
    },
  });
});
