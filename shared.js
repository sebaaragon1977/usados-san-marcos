// Datos y utilidades compartidas por la tienda y el panel
export const SB_URL = "https://zktoqxwokmuekmywatad.supabase.co";
export const SB_KEY = "sb_publishable_mSc2o9YGheThdwXYMYbQrg_cG4Uum_y";
export const FN = SB_URL + "/functions/v1";

export const GRADES = [["i3", "Sala de 3"], ["i4", "Sala de 4"], ["i5", "Sala de 5"]];
for (let n = 1; n <= 7; n++) GRADES.push(["p" + n, n + "° primaria"]);
for (let n = 1; n <= 6; n++) GRADES.push(["s" + n, n + "° secundaria"]);
GRADES.push(["x", "Varios cursos"]);
export const GL = Object.fromEntries(GRADES);
export const GO = Object.fromEntries(GRADES.map((g, i) => [g[0], i]));

export const CATS = { libro: "Libro", uniforme: "Uniforme", ropa: "Ropa", varios: "Varios" };
export const SUBS = { varios: ["Fútbol", "Nieve"] };
export const KINDS = ["Libro de texto", "Manual", "Literatura", "Inglés", "Diccionario", "Atlas", "Cuadernillo", "Otro"];
export const CONDS = ["Nuevo", "Muy bueno", "Bueno", "Con uso"];
export const SUBJECTS = ["Matemática", "Prácticas del Lenguaje", "Lengua y Literatura", "Ciencias Naturales", "Ciencias Sociales", "Inglés", "Historia", "Geografía", "Biología", "Física", "Química", "Catequesis", "Construcción de Ciudadanía"];
export const SIZES = ["4", "6", "8", "10", "12", "14", "16", "XS", "S", "M", "L", "XL", "XXL"];

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const money = (n) => (n > 0 ? "$ " + Math.round(n).toLocaleString("es-AR") : "Consultar");
export const safeUrl = (u) => (typeof u === "string" && /^https:\/\/[^\s<>"']+$/i.test(u.trim()) ? u.trim() : "");
const PATH = /^fotos\/[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/;
export const photoUrl = (it) =>
  PATH.test(it.photo_path || "") ? it.photo_path
  : it.has_photo ? `${FN}/usm-foto?id=${encodeURIComponent(it.id)}&v=${it.photo_v | 0}` : "";
// Fotos extra: "fotos/archivo.jpg" (en el sitio) o "x:<id>" (subida desde el panel)
export const extraUrl = (p) => {
  const s = String(p || "");
  if (PATH.test(s)) return s;
  const m = /^x:([0-9a-f-]{36})$/i.exec(s);
  return m ? `${FN}/usm-foto?x=${m[1]}` : "";
};
export const photosOf = (it) => [photoUrl(it), ...(Array.isArray(it.photos) ? it.photos : []).map(extraUrl)].filter(Boolean);
export const isPack = (it) => Array.isArray(it.pack_items) && it.pack_items.length > 0;
export const waLink = (phone, text = "") => {
  let d = String(phone || "").replace(/\D/g, "");
  if (!d) return "";
  if (!d.startsWith("54")) d = "549" + d.replace(/^0/, "");
  else if (!d.startsWith("549")) d = "549" + d.slice(2);
  return "https://wa.me/" + d + (text ? "?text=" + encodeURIComponent(text) : "");
};

export const ICON = {
  libro: '<svg class="ic" viewBox="0 0 64 64" aria-hidden="true"><path d="M14 10h28a8 8 0 0 1 8 8v36H22a8 8 0 0 1-8-8z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M14 46a8 8 0 0 1 8-8h28M24 20h16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',
  ropa: '<svg class="ic" viewBox="0 0 64 64" aria-hidden="true"><path d="M24 8 10 16 4 30l10 4v22h36V34l10-4-6-14-14-8c-2 5-5 8-8 8s-6-3-8-8z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/></svg>',
};
ICON.uniforme = ICON.ropa;
ICON.varios = '<svg class="ic" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="3"/><path d="m32 20 10 7-4 12H26l-4-12z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M32 10v10M42 27l11-4M38 39l7 10M26 39l-7 10M22 27l-11-4" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
export const tagOf = (it) => (isPack(it) ? "Pack" : it.cat === "varios" && it.sub ? it.sub : CATS[it.cat] || "Libro");

export function meta(it) {
  const a = [];
  if (GL[it.grade]) a.push(GL[it.grade]);
  if (it.cat === "libro") { if (it.subject) a.push(it.subject); }
  else {
    if (it.cat === "varios" && it.sub) a.push(it.sub);
    if (it.size) a.push("Talle " + it.size);
  }
  return a.join(" · ");
}

export function sizeRank(s) {
  const u = String(s).toUpperCase();
  const i = ["XS", "S", "M", "L", "XL", "XXL"].indexOf(u);
  if (/^\d+$/.test(u)) return +u;
  return i >= 0 ? 100 + i : 200;
}

export async function rest(path) {
  const r = await fetch(SB_URL + "/rest/v1/" + path, { headers: { apikey: SB_KEY } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
