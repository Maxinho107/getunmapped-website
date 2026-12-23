import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adresse, reichskarte } from "../src/reichskarte.js";

const BLAETTER = JSON.parse(readFileSync(new URL("../../ortsbuch/werkstatt/karten-reich.json", import.meta.url)));

test("Jedes Blatt aus karten-reich.json ergibt eine gültige Adresse und liegt sinnvoll", () => {
  for (const [w, s, breite, hoehe, jahr, q, bild, ecken] of BLAETTER) {
    if (q !== "S") assert.ok(adresse(new URL(`https://x.de/karte/reich/${q}/${bild}/10.00,20.00,25.00,30.00/640`).pathname), bild);
    assert.ok(w > 5 && w + breite < 16 && s > 47 && s + hoehe < 55.5, `Lage ${bild}`);
    assert.ok(jahr >= 1870 && jahr <= 1945, `${bild}: ${jahr}`);
    assert.ok(ecken.length === 8 && ecken.every((e) => e > 0 && e < 100) && ecken[2] - ecken[0] > 40 && ecken[7] - ecken[1] > 40, `Ecken ${bild}`);
  }
});

test("Fremde Adressen, Bilder und Ausschnitte werden abgelehnt", () => {
  const gut = "/karte/reich/B/recid:105640-b108913028_C057559936.jpg/59.99,22.00,10.70,12.12/640";
  assert.equal(adresse(gut), "https://digicoll.lib.berkeley.edu/nanna/api/multimedia/image/v2/recid:105640-b108913028_C057559936.jpg/pct:59.99,22.00,10.70,12.12/640,/0/default.jpg");
  for (const p of [gut.replace("105640", "1"), gut.replace("/B/", "/X/"), gut.replace("10.70", "90"), gut.replace("640", "105640").replace("/640", "/9"), gut.replace(/640$/, "5000"), gut + "/mehr", gut.replace("59.99", "-1"), "/karte/reich/R/https:%2F%2Fboese.de%2Fa.jp2/1,1,9,9/640", "/karte/reich/"])
    assert.equal(adresse(p), null, p);
});

test("Ausschnitt wird einmal geholt und dann aus dem Speicher geliefert; Störung führt zum zweiten Versuch", async () => {
  const kv = new Map(), env = { ABLAGE: { getByName: () => ({ lesen: async (k) => kv.get(k) ?? null, merken: async (k, v) => { kv.set(k, v); } }) } };
  let n = 0;
  globalThis.fetch = async () => (n++ ? new Response("bild", { headers: { "Content-Type": "image/jpeg" } }) : new Response("voll", { status: 429 }));
  const url = new URL("https://x.de/karte/reich/B/recid:105640-b108913028_C057559936.jpg/59.99,22.00,10.70,12.12/2400");
  assert.equal(new TextDecoder().decode((await reichskarte(url, env)).bild), "bild");
  assert.equal((await reichskarte(url, env)).status, 200);
  assert.equal(n, 2);
});
