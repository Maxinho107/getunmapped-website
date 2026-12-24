import { test } from "node:test";
import assert from "node:assert/strict";
import { pruefung } from "../src/pruefung.js";

test("Prüfung liest die Antworten der Dienste und startet den Browser nur einmal je Stunde", async () => {
  const kv = new Map(); let n = 0;
  const env = {
    ABLAGE: { getByName: () => ({ lesen: async (k) => kv.get(k) ?? null, merken: async (k, v) => { kv.set(k, v); } }) },
    BROWSER: { quickAction: async (art, o) => { n++; assert.equal(art, "content"); assert.match(o.html, /wms\.nrw\.de/); return new Response('<ul>[Nordrhein-Westfalen|fehlt|12][Hamburg|ok|1]</ul><script>f("[" + name + "|" + s</script>'); } },
  };
  const d = await pruefung(env);
  assert.deepEqual(d.dienste, { "Nordrhein-Westfalen": "fehlt (12 s)", Hamburg: "ok (1 s)" });
  assert.deepEqual(await pruefung(env), d);
  assert.equal(n, 1);
});
