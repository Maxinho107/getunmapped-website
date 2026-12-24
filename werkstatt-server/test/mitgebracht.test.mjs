import test from "node:test";
import assert from "node:assert/strict";
import { mitbringen, mitgebracht } from "../src/mitgebracht.js";
import { pdfErzeugen } from "../src/pdf.js";

const ID = "a".repeat(32), H = "b".repeat(32), PFAD = `/mitgebracht/${ID}/${H}`;
const umgebung = (status = "bezahlt") => {
  const kv = new Map();
  return { kv, BESTELLUNGEN: { get: async (k) => k === "b:" + ID ? JSON.stringify({ status, slug: "juelich" }) : null },
    ABLAGE: { getByName: () => ({ lesen: async (k) => kv.get(k) ?? null, merken: async (k, v) => { kv.set(k, v); } }) } };
};
const bild = (n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 997) b[i] = i % 251; b.set([0xff, 0xd8]); return b; };
const post = (b) => new Request("https://x" + PFAD, { method: "POST", body: b });

test("ein großes Bild kommt unverändert zurück", async () => {
  const env = umgebung(), b = bild(4_000_001);
  assert.equal((await mitbringen(PFAD, post(b), env)).status, 200);
  assert.equal(env.kv.size, 4);
  const r = await mitgebracht(PFAD, env);
  assert.equal(r.typ, "image/jpeg");
  assert.ok(Buffer.from(await r.bild.arrayBuffer()).equals(Buffer.from(b)));
  env.kv.delete(`mit:${ID}:${H}:1`);
  assert.equal((await mitgebracht(PFAD, env)).status, 404);
});

test("nur Bilder, nur bezahlte Bestellungen, nur gültige Adressen", async () => {
  assert.equal((await mitbringen(PFAD, post(bild(100)), umgebung("offen"))).status, 403);
  assert.equal((await mitbringen(PFAD, post("<svg onload=alert(1)>"), umgebung())).status, 400);
  assert.equal((await mitbringen(PFAD, post(bild(12_000_001)), umgebung())).status, 413);
  assert.equal((await mitbringen(PFAD + "/x", post(bild(100)), umgebung())).status, 400);
  assert.equal((await mitbringen(`/mitgebracht/${"c".repeat(32)}/${H}`, post(bild(100)), umgebung())).status, 403);
  assert.equal((await mitgebracht("/mitgebracht/../x", umgebung())).status, 404);
});

test("die Druckseite erfährt nur gültige Bildkennungen", async () => {
  const env = umgebung(); let url;
  env.BROWSER = { quickAction: async (a, o) => { url = o.url; return new Response("%PDF", { headers: { "Content-Type": "application/pdf" } }); } };
  await pdfErzeugen({ id: ID, stand: { buch: ["a"] }, bilder: [H, "x&y", 3, "c".repeat(32)] }, env);
  assert.match(url, new RegExp(`#stand=[\\w-]+&bilder=${H}\\.${"c".repeat(32)}$`));
});
