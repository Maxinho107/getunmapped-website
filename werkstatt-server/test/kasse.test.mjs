import test from "node:test";
import assert from "node:assert/strict";
import { kasseStarten, stripeSignaturOk, webhook, abholen, kasseBereit } from "../src/kasse.js";
import { codePruefen } from "../src/zugang.js";

const kv = () => { const m = new Map(); return { m, get: async k => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); } }; };
const hmac = async (secret, text) => {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, "0")).join("");
};
const env = () => ({ BESTELLUNGEN: kv(), STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", ZUGANG_SECRET: "z".repeat(40), BREVO_API_KEY: "b" });

test("ohne Einrichtung bleibt die Kasse zu", async () => {
  assert.equal(kasseBereit({}), false);
  assert.equal((await kasseStarten({ kasse: {} }, {}, "https://getunmapped.de")).status, 503);
});

test("Bestellung, Webhook, Abholen, Code", async () => {
  const e = env(); const gesendet = [];
  globalThis.fetch = async (url, opt) => {
    gesendet.push([String(url), opt]);
    if (String(url).includes("stripe.com")) return new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/x" }), { status: 200 });
    return new Response("{}", { status: 201 });
  };
  const r = await kasseStarten({ kasse: { slug: "elsdorf", ortName: "Elsdorf", poster: true, stand: { buch: ["a"], evil: 1, untertitel: "U" } } }, e, "https://getunmapped.de");
  assert.equal(r.status, 200);
  const form = new URLSearchParams(gesendet[0][1].body);
  assert.equal(form.get("line_items[0][price_data][unit_amount]"), "990");
  assert.equal(form.get("line_items[1][price_data][unit_amount]"), "490");
  const id = form.get("client_reference_id");
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.equal(JSON.parse(e.BESTELLUNGEN.m.get("b:" + id)).stand.evil, undefined);
  assert.equal((await abholen(id, e)).daten.status, "offen");

  const ereignis = JSON.stringify({ type: "checkout.session.completed", data: { object: { client_reference_id: id, payment_status: "paid", customer_details: { email: "k@example.org" } } } });
  const t = Math.floor(Date.now() / 1000);
  const mk = async (secret) => new Request("https://x/stripe-webhook", { method: "POST", body: ereignis, headers: { "Stripe-Signature": `t=${t},v1=${await hmac(secret, t + "." + ereignis)}` } });
  assert.equal((await webhook(await mk("falsch"), e)).status, 400);
  assert.equal((await webhook(await mk("whsec_x"), e)).status, 200);
  assert.equal((await webhook(await mk("whsec_x"), e)).status, 200);   // zweimal: unschädlich
  const mails = gesendet.filter(g => g[0].includes("brevo"));
  assert.equal(mails.length, 1);
  const a = (await abholen(id, e)).daten;
  assert.equal(a.status, "bezahlt");
  assert.equal((await codePruefen(a.code, e.ZUGANG_SECRET)).ok, true);
  assert.ok(JSON.parse(mails[0][1].body).textContent.includes(a.code));
});

test("alte Signatur wird abgelehnt", async () => {
  const t = Math.floor(Date.now() / 1000) - 1000;
  assert.equal(await stripeSignaturOk("{}", `t=${t},v1=${await hmac("s", t + ".{}")}`, "s"), false);
});
