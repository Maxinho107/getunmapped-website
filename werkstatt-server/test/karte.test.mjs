import test from "node:test";
import assert from "node:assert/strict";
import { plan, karte } from "../src/karte.js";

// Zwei Blätter nebeneinander, je 1000 x 1000 Pixel mit 100 Pixel Rand
const ecken = [100, 100, 900, 100, 900, 900, 100, 900];
const BLAETTER = [
  [11, 48, 11.1, 48.1, [["a.pdf", 5, 10, 1000, 1000, ecken], null, null]],
  [11.1, 48, 11.2, 48.1, [["b.pdf", 7, 20, 1000, 1000, ecken], null, null]],
];

test("Ausschnitt über zwei Blätter: Teile stoßen lückenlos aneinander", () => {
  const t = plan(BLAETTER, 0, 48.05, 11.1, 4000, 640);
  assert.deepEqual(t.map((x) => x.datei), ["a.pdf", "b.pdf"]);
  assert.equal(t[0].nach.width + t[1].nach.width, 640);
  assert.equal(t[1].nach.left, t[0].nach.width);
  assert.equal(t[0].nach.height, 640);
  assert.equal(t[0].aus.left + t[0].aus.width, 900); // rechter Rahmen von Blatt a
  assert.equal(t[1].aus.left, 100);
});

test("Schiefer Scan: der Ausschnitt folgt den Rahmenecken", () => {
  const schief = [[11, 48, 11.1, 48.1, [["a.pdf", 5, 10, 1000, 1000, [120, 100, 920, 120, 900, 920, 100, 900]], null, null]]];
  const [t] = plan(schief, 0, 48.05, 11.05, 1000, 640);
  assert.ok(Math.abs(t.aus.left + t.aus.width / 2 - 510) <= 1);
  assert.ok(Math.abs(t.aus.top + t.aus.height / 2 - 510) <= 1);
});

test("Epoche ohne Blatt liefert nichts", () => assert.deepEqual(plan(BLAETTER, 1, 48.05, 11.1, 4000, 640), []));

test("Karte: holt nur das JPEG, setzt zusammen und merkt sich die Vorschau", async () => {
  const geholt = [], gemalt = [], kv = new Map();
  globalThis.fetch = async (url, opt) => { geholt.push([url, opt.headers.Range]); return new Response("jpg", { status: 206 }); };
  const griff = () => ({ transform() { return this; }, draw(_, o) { gemalt.push(o); return this; }, output: async () => ({ response: () => new Response("bild") }) });
  const env = { IMAGES: { input: griff }, ABLAGE: { getByName: () => ({ lesen: async (k) => kv.get(k) ?? null, merken: async (k, v) => { kv.set(k, v); } }) } };
  const url = new URL("https://x.de/karte/by/0?lat=48.1374&lon=11.5755&m=7000&px=640");
  const r = await karte(url, env);
  assert.equal(r.status, 200);
  assert.equal(new TextDecoder().decode(r.bild), "bild");
  assert.match(geholt[0][0], /^https:\/\/geodaten\.bayern\.de\/.*\.pdf$/);
  assert.match(geholt[0][1], /^bytes=\d+-\d+$/);
  assert.equal(gemalt.length, geholt.length);
  const vorher = geholt.length;
  assert.equal((await karte(url, env)).status, 200);
  assert.equal(geholt.length, vorher); // zweites Mal aus dem Speicher
});

test("Ungültige Ausschnitte werden abgelehnt", async () => {
  for (const q of ["0?lat=52&lon=11&m=4000&px=640", "0?lat=48&lon=11&m=90000&px=640", "0?lat=48&lon=11&m=4000&px=5000", "7?lat=48&lon=11&m=4000&px=640", "0"])
    assert.equal((await karte(new URL("https://x.de/karte/by/" + q), { IMAGES: {} })).status, 400);
});

test("Karte: ganze Datei statt Teilstück und kurze Störung führen trotzdem zum Bild", async () => {
  const antworten = [() => new Response("weg", { status: 503 }), () => new Response(new Uint8Array(200), { status: 200 })];
  let n = 0;
  globalThis.fetch = async () => (antworten[n++] || antworten[1])();
  const griff = () => ({ transform() { return this; }, draw() { return this; }, output: async () => ({ response: () => new Response("bild") }) });
  const r = await karte(new URL("https://x.de/karte/by/0?lat=48.1374&lon=11.5755&m=4400&px=2400"), { IMAGES: { input: griff } });
  assert.equal(r.status, 200);
  assert.ok(n >= 2);
});
