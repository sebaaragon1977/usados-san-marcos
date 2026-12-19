// Usados San Marcos: recibe los avisos de Mercado Pago. No confía en el aviso:
// consulta el pago a Mercado Pago con la credencial del vendedor y, si está aprobado
// y cubre el precio, marca el pedido como pagado y el artículo como vendido.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = Deno.env.get("USM_SITE") ?? "https://sebaaragon1977.github.io/usados-san-marcos/";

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

const money = (n: number) => "$ " + Math.round(n).toLocaleString("es-AR");
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const ok = () => new Response("ok", { status: 200 });

async function mail(subject: string, html: string, text: string) {
  const key = Deno.env.get("RESEND_API_KEY"), to = Deno.env.get("AVISO_EMAIL");
  if (!key || !to) return;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("AVISO_FROM") ?? "Usados San Marcos <onboarding@resend.dev>",
        to: [to], subject, html, text,
      }),
    });
    if (!r.ok) console.error("resend", r.status, await r.text());
  } catch (e) { console.error("resend", e); }
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  let body: Record<string, any> = {};
  if (req.method === "POST") { try { body = await req.json(); } catch { body = {}; } }

  const type = String(u.searchParams.get("type") ?? u.searchParams.get("topic") ?? body.type ?? body.topic ?? "");
  const id = String(u.searchParams.get("data.id") ?? body?.data?.id ?? (type === "payment" ? u.searchParams.get("id") ?? "" : ""));
  if (!type.includes("payment") || !/^\d{1,20}$/.test(id)) return ok();

  const tok = Deno.env.get("MP_ACCESS_TOKEN");
  if (!tok) return ok();

  const r = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, { headers: { Authorization: `Bearer ${tok}` } });
  if (r.status === 404) return ok();
  if (!r.ok) { console.error("mp payment", r.status, await r.text()); return new Response("retry", { status: 500 }); }
  const p = await r.json();
  const ref = String(p.external_reference ?? "");
  if (p.status !== "approved" || !/^[0-9a-f-]{36}$/i.test(ref)) return ok();

  const { data: o } = await sb.from("usm_orders").select("*").eq("id", ref).maybeSingle();
  if (!o || o.mp_payment_id === id) return ok();
  const amount = Number(p.transaction_amount ?? 0);

  if (o.status === "pendiente" && amount + 0.5 >= o.price) {
    const { data: upd } = await sb.from("usm_orders")
      .update({ status: "pagado", mp_payment_id: id, paid_at: new Date().toISOString() })
      .eq("id", o.id).eq("status", "pendiente").select("id").maybeSingle();
    if (upd && o.item_id) {
      await sb.from("usm_items").update({ status: "vendido" }).eq("id", o.item_id).eq("status", "reservado");
    }
    if (upd) {
      await mail(
        `Pagó: ${o.item_title} — ${money(amount)}`,
        `<div style="font-family:Arial,sans-serif;max-width:560px;color:#12172b"><h2 style="color:#0d7a43">¡Pagaron ${esc(o.item_title)}!</h2>
<p><b>${esc(o.buyer_name)}</b> pagó ${money(amount)} por Mercado Pago (operación ${esc(id)}). Ya quedó marcado como vendido.</p>
<p>Coordiná la entrega por WhatsApp: <b>${esc(o.buyer_phone)}</b></p><p><a href="${SITE}admin.html">Abrir el panel</a></p></div>`,
        `¡Pagaron ${o.item_title}!\n${o.buyer_name} pagó ${money(amount)} por Mercado Pago (operación ${id}). Quedó marcado como vendido.\nWhatsApp: ${o.buyer_phone}\nPanel: ${SITE}admin.html`,
      );
    }
    return ok();
  }

  // Pago que no cierra solo: se anota y se avisa para revisarlo a mano.
  await sb.from("usm_orders").update({ mp_payment_id: id }).eq("id", o.id);
  const why = o.status !== "pendiente"
    ? `el pedido estaba "${o.status}" (quizás lo liberaste antes de que pagara)`
    : `el monto pagado (${money(amount)}) es menor al precio (${money(o.price)})`;
  await mail(
    `Revisar pago: ${o.item_title}`,
    `<div style="font-family:Arial,sans-serif;max-width:560px;color:#12172b"><h2>Llegó un pago para revisar</h2>
<p>${esc(o.buyer_name)} pagó ${money(amount)} por <b>${esc(o.item_title)}</b>, pero ${esc(why)}. No lo marqué como vendido.</p>
<p>WhatsApp: <b>${esc(o.buyer_phone)}</b> · Operación de Mercado Pago ${esc(id)}</p><p><a href="${SITE}admin.html">Abrir el panel</a></p></div>`,
    `Llegó un pago para revisar: ${o.buyer_name} pagó ${money(amount)} por ${o.item_title}, pero ${why}. WhatsApp: ${o.buyer_phone}. Operación ${id}.`,
  );
  return ok();
});
