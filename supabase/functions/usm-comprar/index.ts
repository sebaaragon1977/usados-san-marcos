// Usados San Marcos: reserva un artículo, guarda el pedido y avisa por mail al vendedor.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = Deno.env.get("USM_SITE") ?? "https://sebaaragon1977.github.io/usados-san-marcos/";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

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

const GRADE: Record<string, string> = { i3: "Sala de 3", i4: "Sala de 4", i5: "Sala de 5", x: "Varios cursos" };
for (let n = 1; n <= 7; n++) GRADE["p" + n] = n + "° primaria";
for (let n = 1; n <= 6; n++) GRADE["s" + n] = n + "° secundaria";

const money = (n: number) => "$ " + Math.round(n).toLocaleString("es-AR");
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function waNumber(phone: string): string {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("549")) return d;
  if (d.startsWith("54")) return "549" + d.slice(2);
  d = d.replace(/^0/, "");
  return "549" + d;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Pedido inválido" }, 400); }

  const item = String(b.item_id ?? "");
  const name = String(b.name ?? "").trim().slice(0, 120);
  const phone = String(b.phone ?? "").trim().slice(0, 40);
  const email = String(b.email ?? "").trim().slice(0, 160);
  const note = String(b.note ?? "").trim().slice(0, 500);

  if (!/^[0-9a-f-]{36}$/i.test(item)) return json({ error: "Artículo inválido" }, 400);
  if (name.length < 2) return json({ error: "Falta tu nombre." }, 400);
  if (phone.replace(/\D/g, "").length < 8) return json({ error: "Revisá el número de WhatsApp." }, 400);
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return json({ error: "Revisá el mail." }, 400);

  // Freno simple contra abusos: como mucho 5 reservas pendientes por número en una hora.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await sb.from("usm_orders").select("id", { count: "exact", head: true })
    .eq("buyer_phone", phone).eq("status", "pendiente").gte("created_at", since);
  if ((count ?? 0) >= 5) return json({ error: "Ya tenés varias reservas pendientes. Escribinos para seguir." }, 429);

  const { data, error } = await sb.rpc("usm_reservar", {
    p_item: item, p_name: name, p_phone: phone, p_email: email, p_note: note,
  });
  if (error) {
    if (String(error.message).includes("no_disponible")) return json({ error: "no_disponible" }, 409);
    console.error("reservar", error);
    return json({ error: "No se pudo reservar. Probá de nuevo." }, 500);
  }
  const o = (Array.isArray(data) ? data[0] : data) as {
    order_id: string; item_title: string; item_price: number; item_cat: string; item_grade: string; item_size: string;
  };

  const { data: st } = await sb.from("usm_settings").select("mp_link,delivery").eq("id", 1).maybeSingle();

  // Aviso por mail al vendedor
  const key = Deno.env.get("RESEND_API_KEY");
  const to = Deno.env.get("AVISO_EMAIL");
  let mailed = false;
  if (key && to) {
    const det = [GRADE[o.item_grade] ?? "", o.item_cat !== "libro" && o.item_size ? "talle " + o.item_size : ""]
      .filter(Boolean).join(" · ");
    const wa = `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(
      `Hola ${name}! Te escribo por "${o.item_title}" que reservaste en Usados San Marcos.`,
    )}`;
    const when = new Date().toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" });
    const row = (k: string, v: string) =>
      v ? `<tr><td style="padding:6px 12px 6px 0;color:#5a6278">${k}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>` : "";
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#12172b">
<div style="background:#1f45d6;color:#fff;padding:18px 20px;border-radius:12px 12px 0 0">
<div style="font-size:14px;opacity:.85">Usados San Marcos</div>
<div style="font-size:22px;font-weight:700;margin-top:4px">Nueva compra: ${esc(o.item_title)}</div>
<div style="font-size:20px;margin-top:6px">${money(o.item_price)}</div></div>
<div style="border:1px solid #e1e5ef;border-top:0;padding:18px 20px;border-radius:0 0 12px 12px">
<table style="border-collapse:collapse;font-size:15px">
${row("Artículo", esc(o.item_title) + (det ? ` (${esc(det)})` : ""))}
${row("Comprador", esc(name))}
${row("WhatsApp", esc(phone))}
${row("Mail", email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : "")}
${row("Comentario", esc(note))}
${row("Fecha", esc(when))}
</table>
<p style="margin:18px 0 8px"><a href="${wa}" style="display:inline-block;background:#ff6a2b;color:#1a0b00;font-weight:700;padding:12px 18px;border-radius:10px;text-decoration:none">Escribirle por WhatsApp</a></p>
<p style="font-size:14px;color:#5a6278">El artículo ya no aparece en la tienda. Cuando veas el pago en Mercado Pago, marcalo como pagado; si no paga, liberalo y vuelve a publicarse:<br>
<a href="${SITE}admin.html">${SITE}admin.html</a></p></div></div>`;
    const text = `Nueva compra en Usados San Marcos\n\n${o.item_title}${det ? " (" + det + ")" : ""} — ${money(o.item_price)}\n` +
      `Comprador: ${name}\nWhatsApp: ${phone}\n${email ? "Mail: " + email + "\n" : ""}${note ? "Comentario: " + note + "\n" : ""}` +
      `\nEscribile: ${wa}\nPanel: ${SITE}admin.html`;
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: Deno.env.get("AVISO_FROM") ?? "Usados San Marcos <onboarding@resend.dev>",
          to: [to],
          ...(email ? { reply_to: email } : {}),
          subject: `Nueva compra: ${o.item_title} — ${money(o.item_price)}`,
          html,
          text,
        }),
      });
      mailed = r.ok;
      if (!r.ok) console.error("resend", r.status, await r.text());
    } catch (e) {
      console.error("resend", e);
    }
    if (mailed) await sb.from("usm_orders").update({ email_sent: true }).eq("id", o.order_id);
  } else {
    console.warn("Falta RESEND_API_KEY o AVISO_EMAIL: el pedido quedó guardado sin mail");
  }

  return json({
    ok: true,
    order_id: o.order_id,
    title: o.item_title,
    price: o.item_price,
    mp_link: st?.mp_link ?? "",
    delivery: st?.delivery ?? "",
  });
});
