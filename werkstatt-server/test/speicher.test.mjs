import { test } from "node:test";
import assert from "node:assert/strict";
import { speicher, fach } from "../src/speicher.js";

const ablage = (kv) => ({ getByName: () => ({ lesen: async (k) => kv.get(k) ?? null, merken: async (k, v) => { kv.set(k, v); } }) });

test("schreibt nie in den KV-Speicher, liest aber alte Einträge weiter", async () => {
  const neu = new Map(), FUNDE = { get: async (k) => (k === "alt" ? "aus KV" : null), put: () => assert.fail("KV gehört der Kasse") };
  const s = speicher({ ABLAGE: ablage(neu), FUNDE });
  assert.equal(await s.lesen("alt"), "aus KV");
  assert.equal(await s.lesen("fehlt"), null);
  await s.merken("a", "wert", 60);
  assert.equal(await s.lesen("a"), "wert");
});

test("volle oder gestörte Speicher lassen keine Anfrage scheitern", async () => {
  const kaputt = async () => { throw new Error("Limit"); };
  const s = speicher({ ABLAGE: { getByName: () => ({ lesen: kaputt, merken: kaputt }) }, FUNDE: { get: kaputt } });
  assert.equal(await s.lesen("a"), null);
  await s.merken("a", "wert", 60);
  assert.equal(await speicher({}).lesen("a"), null);
});

test("zu große Einträge werden nicht gespeichert, die Fächer sind gleichmäßig belegt", async () => {
  const neu = new Map();
  await speicher({ ABLAGE: ablage(neu) }).merken("gross", "ä".repeat(1_000_000), 60);
  assert.equal(neu.size, 0);
  assert.equal(new Set(Array.from({ length: 500 }, (_, i) => fach("q:" + i))).size, 16);
});
