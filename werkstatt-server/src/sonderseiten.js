// Sonderseiten per KI: Zeittafel, Straßennamen und Kuriositäten für live recherchierte Orte.
// Claude bekommt nur die nummerierten Funde der Recherche und ordnet sie zu Einträgen.
// Jede Aussage muss Fundnummern als Beleg nennen. Danach prüft dieser Code ohne KI:
// Beleg-Nummern gibt es wirklich, und jede Zahl im Text (Jahre, Maße) steht in einem belegten Fund.
// Was nicht besteht, wird verworfen. So entstehen keine erfundenen Fakten.

const AUFTRAG = `Du stellst für ein Heimatbuch Sonderseiten zusammen. Du bekommst nummerierte Funde (n, titel, jahr, text, typ) zu einem Ort.
Erstelle daraus drei Listen, ausschließlich aus Aussagen, die in den Funden stehen:
- zeittafel: Ereignisse mit Jahr (jahr als Jahreszahl wie "1869" oder "um 1200", genau wie im Fund). Nur Ereignisse, die in einem Fund mit Jahr stehen.
- strassen: Straßen, Wege oder Plätze und was die Funde über Namen, Herkunft oder Geschichte sagen. Nur wenn die Funde das hergeben.
- kurioses: Besonderes, Überraschendes oder Kurioses, das in den Funden steht (z. B. ungewöhnliche Schicksale von Bauwerken, bekannte Menschen aus dem Ort).
Regeln:
- Erfinde nichts: keine Jahreszahlen, Namen, Zahlen oder Zusammenhänge, die nicht in den belegten Funden stehen. Lieber weniger Einträge als unsichere. Gibt es zu einer Liste nichts, gib eine leere Liste zurück.
- Jeder Eintrag nennt in "belege" die n der Funde, auf die er sich stützt (mindestens eine).
- Text: 1 bis 3 Sätze, schlicht und warm, in eigenen Worten, ohne Superlative. Zahlen nur übernehmen, wenn sie im belegten Fund stehen.
- Höchstens 25 Einträge in zeittafel, 8 in strassen, 8 in kurioses.
Antworte nur mit JSON: {"zeittafel":[{"jahr":"","text":"","belege":[1]}],"strassen":[{"titel":"","text":"","belege":[1]}],"kurioses":[{"titel":"","text":"","belege":[1]}]}`;

const MAX_FUNDE = 120;
const zahlen = (s) => (String(s).match(/\d+/g) || []);

export async function sonderseiten(eingabe, env, client, modell) {
  if (!eingabe || typeof eingabe.ort !== "string" || !Array.isArray(eingabe.funde)) return { status: 400, daten: { fehler: "Ungültige Anfrage" } };
  const funde = eingabe.funde.slice(0, MAX_FUNDE).map((f, i) => ({
    n: i + 1, typ: String(f.typ || "").slice(0, 20), titel: String(f.titel || "").slice(0, 160),
    jahr: String(f.jahr || "").slice(0, 40), text: String(f.text || "").slice(0, 500),
  })).filter((f) => f.titel);
  if (funde.length < 3) return { status: 200, daten: { zeittafel: [], strassen: [], kurioses: [] } };

  const antwort = await client.messages.create({
    model: modell, max_tokens: 8000, output_config: { effort: "low" },
    system: AUFTRAG,
    messages: [{ role: "user", content: JSON.stringify({ ort: eingabe.ort.slice(0, 80), funde }) }],
  });
  const roh = antwort.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let neu = {};
  try { neu = JSON.parse(roh.slice(roh.indexOf("{"), roh.lastIndexOf("}") + 1)); } catch { /* leer */ }

  const pruefen = (e, mitJahr) => {
    if (!e || typeof e.text !== "string" || !Array.isArray(e.belege)) return null;
    const belege = [...new Set(e.belege.map(Number))].filter((n) => funde[n - 1] || funde.find((f) => f.n === n));
    if (!belege.length) return null;
    const quellen = belege.map((n) => funde.find((f) => f.n === n));
    const erlaubt = new Set(quellen.flatMap((f) => zahlen(`${f.titel} ${f.jahr} ${f.text}`)));
    const text = e.text.trim().slice(0, 700);
    const titel = String((mitJahr ? e.jahr : e.titel) ?? "").trim().slice(0, 80);
    if (text.length < 15 || !titel) return null;
    // Jede Zahl im Text und in der Jahresangabe muss in einem belegten Fund stehen
    if (!zahlen(`${titel} ${text}`).every((z) => erlaubt.has(z))) return null;
    if (mitJahr && !zahlen(titel).length && !/Jh|Mittelalter|Antike|Zeit/i.test(titel)) return null;
    return { titel, text, belege };
  };
  const liste = (name, mitJahr, max) => (Array.isArray(neu[name]) ? neu[name] : []).map((e) => pruefen(e, mitJahr)).filter(Boolean).slice(0, max);
  return { status: 200, daten: { zeittafel: liste("zeittafel", true, 25), strassen: liste("strassen", false, 8), kurioses: liste("kurioses", false, 8) } };
}
