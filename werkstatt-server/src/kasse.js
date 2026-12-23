// Kasse für das Ortsbuch (Max 20.12.2026): Zahlung über Stripe Checkout, danach Zugangscode
// und Download-Link. Der Server speichert je Bestellung nur Buchstand (+ bei live gesammelten
// Orten die Funde) und, nach der Zahlung, die E-Mail-Adresse für den Versand des Links.
// Speicher: KV-Namespace BESTELLUNGEN (Binding). Ohne ihn und ohne Stripe-Schlüssel bleibt die Kasse zu.
//
// Ablauf:
//  1. Seite schickt {kasse: {slug, stand, poster, daten?}} -> Bestellung "offen" im KV, Stripe-Sitzung, Antwort {url}
//  2. Stripe ruft POST /stripe-webhook auf (checkout.session.completed) -> Bestellung "bezahlt", Code erzeugen, Mail senden
//  3. Danke-Seite (Werkstatt mit ?bestellung=<id>) fragt {abholen: id} und lädt Buchstand + Code wieder ein.
//     Das PDF entsteht aus diesem Stand auf unserem Server (pdf.js), am Rechner ersatzweise über den Druckdialog.

import { codeErzeugen } from "./zugang.js";

export const ID_FORM = /^[a-f0-9]{32}$/;
const SLUG_FORM = /^[a-z0-9-]{1,80}$/;
const STAND_FELDER = ["buch", "spaeter", "reihe", "texte", "fundtexte", "untertitel", "widmung", "format", "bindung", "einband", "poster"];
const OFFEN_SEKUNDEN = 2 * 86_400;            // unbezahlte Bestellungen verfallen nach 2 Tagen
const BEZAHLT_SEKUNDEN = 365 * 86_400;        // Download-Link gilt 12 Monate
const CODE_TAGE = 92;                         // Zugangscode: 3 Monate (Max 20.12.2026)
const MAX_DATEN_BYTES = 3_000_000;

export const preise = env => ({
  buch: Number(env.PREIS_BUCH_CENT) || 990,    // 9,90 € zum Start, später 14,90 € (Variable PREIS_BUCH_CENT=1490)
  poster: Number(env.PREIS_POSTER_CENT) || 490,
});

const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
const neueId = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const heute = (tage = 0) => new Date(Date.now() + tage * 86_400_000).toISOString().slice(0, 10);

export function kasseBereit(env) {
  return !!(env.BESTELLUNGEN && env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.ZUGANG_SECRET);
}

function stripeFormular(felder) {
  const f = new URLSearchParams();
  for (const [k, v] of Object.entries(felder)) f.append(k, String(v));
  return f;
}

// Nur bekannte Felder und Typen des Buchstands übernehmen
export function standPruefen(stand) {
  if (!stand || typeof stand !== "object" || !Array.isArray(stand.buch) || stand.buch.length === 0) return null;
  const aus = {};
  for (const k of STAND_FELDER) if (stand[k] !== undefined) aus[k] = stand[k];
  return aus;
}

export async function kasseStarten(daten, env, seite) {
  if (!kasseBereit(env)) return { status: 503, daten: { fehler: "Die Kasse ist noch nicht freigeschaltet.", grund: "nicht_eingerichtet" } };
  const k = daten.kasse || {};
  const stand = standPruefen(k.stand);
  if (!SLUG_FORM.test(String(k.slug || "")) || !stand) return { status: 400, daten: { fehler: "Das Buch ist noch leer oder der Ort fehlt." } };
  const ortsfunde = k.daten === undefined ? null : JSON.stringify(k.daten);
  if (ortsfunde && ortsfunde.length > MAX_DATEN_BYTES) return { status: 413, daten: { fehler: "Das Buch ist zu groß für die Bestellung." } };
  const poster = k.poster === true;
  const p = preise(env);
  const ortName = String(k.ortName || k.slug).slice(0, 80);

  const id = neueId();
  await env.BESTELLUNGEN.put("b:" + id, JSON.stringify({ status: "offen", slug: k.slug, ortName, stand, ortsfunde, poster, erstellt: heute() }), { expirationTtl: OFFEN_SEKUNDEN });

  const felder = {
    mode: "payment",
    locale: "de",
    client_reference_id: id,
    "metadata[bestellung]": id,
    success_url: `${seite}/ortsbuch/werkstatt/?ort=${encodeURIComponent(k.slug)}&bestellung=${id}`,
    cancel_url: `${seite}/ortsbuch/werkstatt/?ort=${encodeURIComponent(k.slug)}`,
    "line_items[0][quantity]": 1,
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": p.buch,
    "line_items[0][price_data][product_data][name]": `Ortsbuch ${ortName} als druckfertiges PDF`,
    "line_items[0][price_data][product_data][description]": "Druckfertiges PDF mit Quellenliste, Zugangscode für die KI-Werkstatt (3 Monate)",
    // Pflicht-Häkchen für digitale Inhalte; Wortlaut muss Max rechtlich prüfen lassen (todo-max.md)
    "consent_collection[terms_of_service]": "required",
    "custom_text[terms_of_service_acceptance][message]": "Ich stimme zu, dass Unmapped sofort mit der Bereitstellung der digitalen Datei beginnt, und weiß, dass ich damit mein Widerrufsrecht verliere.",
  };
  if (poster) {
    felder["line_items[1][quantity]"] = 1;
    felder["line_items[1][price_data][currency]"] = "eur";
    felder["line_items[1][price_data][unit_amount]"] = p.poster;
    felder["line_items[1][price_data][product_data][name]"] = `Poster-PDF der Karte ${ortName}`;
  }
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY, "Content-Type": "application/x-www-form-urlencoded" },
    body: stripeFormular(felder),
  });
  const s = await r.json().catch(() => ({}));
  if (!r.ok || !s.url) return { status: 502, daten: { fehler: "Die Zahlung konnte gerade nicht gestartet werden." } };
  return { status: 200, daten: { url: s.url } };
}

// Stripe-Signatur prüfen: Header "t=...,v1=...", HMAC-SHA256 über "t.body" mit dem Webhook-Secret
export async function stripeSignaturOk(roh, kopf, secret, jetzt = Date.now()) {
  const teile = Object.fromEntries((kopf || "").split(",").map(x => x.split("=")).filter(x => x.length === 2));
  const t = Number(teile.t);
  if (!t || !teile.v1 || Math.abs(jetzt / 1000 - t) > 300) return false;
  const schluessel = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const soll = hex(new Uint8Array(await crypto.subtle.sign("HMAC", schluessel, new TextEncoder().encode(`${t}.${roh}`))));
  if (soll.length !== teile.v1.length) return false;
  let diff = 0;
  for (let i = 0; i < soll.length; i++) diff |= soll.charCodeAt(i) ^ teile.v1.charCodeAt(i);
  return diff === 0;
}

export async function webhook(request, env) {
  if (!kasseBereit(env)) return new Response("nicht eingerichtet", { status: 503 });
  const roh = await request.text();
  if (!(await stripeSignaturOk(roh, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET))) return new Response("Signatur falsch", { status: 400 });
  let ereignis;
  try { ereignis = JSON.parse(roh); } catch { return new Response("ungültig", { status: 400 }); }
  const art = ereignis.type;
  if (art === "checkout.session.completed" || art === "checkout.session.async_payment_succeeded") {
    const s = ereignis.data?.object || {};
    const id = s.client_reference_id || s.metadata?.bestellung;
    if (s.payment_status === "paid" && ID_FORM.test(id || "")) {
      const ok = await freigeben(id, s.customer_details?.email || s.customer_email || "", env);
      if (!ok) return new Response("Bestellung unbekannt", { status: 404 });   // Stripe wiederholt später
    }
  }
  return new Response("ok");
}

// Bestellung als bezahlt markieren, Zugangscode erzeugen, Mail senden. Mehrfacher Aufruf ist unschädlich.
export async function freigeben(id, email, env) {
  const roh = await env.BESTELLUNGEN.get("b:" + id);
  if (!roh) return false;
  const b = JSON.parse(roh);
  if (b.status === "bezahlt") return true;
  b.status = "bezahlt";
  b.bezahlt = heute();
  b.bis = heute(CODE_TAGE);
  b.code = await codeErzeugen(env.ZUGANG_SECRET, b.bis);
  b.email = email;
  await env.BESTELLUNGEN.put("b:" + id, JSON.stringify(b), { expirationTtl: BEZAHLT_SEKUNDEN });
  try { await mailSenden(b, id, env); b.mail = "gesendet"; } catch (e) { b.mail = "fehlgeschlagen"; }
  await env.BESTELLUNGEN.put("b:" + id, JSON.stringify(b), { expirationTtl: BEZAHLT_SEKUNDEN });
  return true;
}

const datumDe = iso => iso.split("-").reverse().join(".");

async function mailSenden(b, id, env) {
  if (!env.BREVO_API_KEY || !b.email) throw new Error("keine Mail");
  const seite = (env.SEITE || "https://getunmapped.de");
  const link = `${seite}/ortsbuch/werkstatt/?ort=${encodeURIComponent(b.slug)}&bestellung=${id}`;
  const text = `Danke für dein Ortsbuch ${b.ortName}!

Hier lädst du es herunter (der Link gilt 12 Monate und funktioniert auf jedem Gerät):
${link}

Dort wählst du „PDF erstellen“ und speicherst danach die fertige Datei. Deine Quellenliste ist im PDF enthalten.

Dein Zugangscode für die volle KI-Werkstatt (gültig bis ${datumDe(b.bis)}):
${b.code}

Bewahre diese Mail gut auf, der Link ist dein Zugang zur Datei.
Fragen? Antworte einfach auf diese Mail.

Unmapped · getunmapped.de`;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: "Unmapped", email: "hello@getunmapped.de" },
      to: [{ email: b.email }],
      subject: `Dein Ortsbuch ${b.ortName}: Download und Zugangscode`,
      textContent: text,
    }),
  });
  if (!r.ok) throw new Error("Brevo " + r.status);
}

export async function abholen(id, env) {
  if (!env.BESTELLUNGEN) return { status: 503, daten: { fehler: "Die Kasse ist noch nicht freigeschaltet." } };
  if (!ID_FORM.test(String(id || ""))) return { status: 400, daten: { fehler: "Bestellnummer ungültig." } };
  const roh = await env.BESTELLUNGEN.get("b:" + id);
  if (!roh) return { status: 404, daten: { status: "unbekannt" } };
  const b = JSON.parse(roh);
  if (b.status !== "bezahlt") return { status: 200, daten: { status: "offen" } };
  return { status: 200, daten: { status: "bezahlt", slug: b.slug, ortName: b.ortName, stand: b.stand, ortsfunde: b.ortsfunde ? JSON.parse(b.ortsfunde) : null, poster: b.poster, code: b.code, bis: b.bis } };
}
