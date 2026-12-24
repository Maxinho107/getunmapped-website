import { test } from "node:test";
import assert from "node:assert/strict";
import { holen } from "../src/recherche.js";

const neueUmgebung = () => { const kv = new Map(); return { kv, ABLAGE: { getByName: () => ({ lesen: async (k) => kv.get(k) ?? null, merken: async (k, v) => { kv.set(k, v); } }) } }; };
const kuladig = (n) => "https://www.kuladig.de/api/public/Objekt?Suchtext=" + n;

for (const [name, antwort] of [["Zeitüberschreitung (522)", () => new Response("", { status: 522 })], ["Hinweisseite statt Daten", () => new Response("<!doctype html><h1>Sicherheitsmaßnahme</h1>")], ["keine Verbindung", () => { throw new Error("weg"); }]])
  test(`KuLaDig abgeschaltet, ${name}: nichts speichern, danach Pause nur für KuLaDig`, async () => {
    const env = neueUmgebung(); let n = 0;
    globalThis.fetch = async () => { n++; return antwort(); };
    assert.equal((await holen(kuladig("A"), env)).status, 502);
    assert.equal((await holen(kuladig("B"), env)).status, 503);
    assert.equal(n, 1);
    assert.deepEqual([...env.kv.keys()], ["pause:kuladig"]);
    globalThis.fetch = async () => new Response('{"results":{}}');
    assert.equal((await holen("https://query.wikidata.org/sparql?query=x", env)).status, 200);
  });

test("Gespeicherte KuLaDig-Antworten gelten auch während der Pause", async () => {
  const env = neueUmgebung();
  globalThis.fetch = async () => new Response('{"Ergebnis":[]}');
  assert.equal((await holen(kuladig("A"), env)).status, 200);
  env.kv.set("pause:kuladig", "1");
  assert.equal((await holen(kuladig("A"), env)).status, 200);
});
