import test from "node:test";
import assert from "node:assert/strict";
import { pdfErzeugen } from "../src/pdf.js";

const ID = "a".repeat(32), STAND = { buch: ["a"], untertitel: "Größe – 1" };
const env = (b, antwort) => {
  const rufe = [];
  return { rufe, BESTELLUNGEN: { get: async k => k === "b:" + ID && b ? JSON.stringify(b) : null },
    BROWSER: { quickAction: async (art, o) => { rufe.push([art, o]); return antwort?.() || new Response("%PDF", { headers: { "Content-Type": "application/pdf" } }); } } };
};
const bezahlt = { status: "bezahlt", slug: "elsdorf", ortName: "Elsdorf", poster: false };

test("nur bezahlte Bestellungen, Poster nur wenn gekauft", async () => {
  assert.equal((await pdfErzeugen({ id: "x", stand: STAND }, env(bezahlt))).status, 400);
  assert.equal((await pdfErzeugen({ id: ID, stand: STAND }, env(null))).status, 403);
  const offen = env({ ...bezahlt, status: "offen" });
  assert.equal((await pdfErzeugen({ id: ID, stand: STAND }, offen)).status, 403);
  assert.equal(offen.rufe.length, 0);
  assert.equal((await pdfErzeugen({ id: ID, art: "poster", stand: STAND }, env(bezahlt))).status, 403);
  assert.equal((await pdfErzeugen({ id: ID, stand: STAND }, {})).status, 503);
});

test("öffnet nur die eigene Seite und gibt den aktuellen Stand mit", async () => {
  const e = env(bezahlt), r = await pdfErzeugen({ id: ID, stand: STAND }, e);
  assert.equal(r.status, 200); assert.equal(r.name, "Ortsbuch Elsdorf.pdf");
  const u = new URL(e.rufe[0][1].url);
  assert.equal(u.origin, "https://getunmapped.de"); assert.equal(u.searchParams.get("druck"), "buch");
  assert.deepEqual(JSON.parse(Buffer.from(u.hash.slice(7), "base64url").toString()), STAND);
});

test("Tageslimit und Ausfall werden verständlich gemeldet", async () => {
  assert.equal((await pdfErzeugen({ id: ID, stand: STAND }, env(bezahlt, () => new Response("{}", { status: 429 })))).status, 429);
  assert.equal((await pdfErzeugen({ id: ID, stand: STAND }, env(bezahlt, () => new Response("{}", { status: 422 })))).status, 503);
});
