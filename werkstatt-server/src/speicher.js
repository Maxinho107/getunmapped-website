// Zwischenspeicher für Archivantworten, neu geschriebene Texte und Kartenvorschauen.
// Eine Ortssuche speichert 50 bis 110 Einträge. Cloudflare KV erlaubt kostenlos nur 1.000 am Tag für das ganze Konto,
// und die braucht die Kasse (kasse.js). Deshalb liegt der Zwischenspeicher in Durable Objects (src/ablage.js) mit
// kostenlos 100.000 am Tag. Der alte KV-Speicher FUNDE wird nur noch gelesen, bis seine Einträge abgelaufen sind.
// Der Speicher darf nie eine Anfrage scheitern lassen: Ist er voll oder gestört, wird neu geholt.

const MAX_GROESSE = 1_900_000; // eine Zeile fasst höchstens 2 MB
const FAECHER = 16;

// Einträge auf mehrere Ablagen verteilen, damit viele Abfragen gleichzeitig nicht aneinander warten
export function fach(k) {
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
  return "fach-" + (h % FAECHER);
}

export function speicher(env) {
  const ablage = (k) => env.ABLAGE.getByName(fach(k));
  return {
    async lesen(k, alsBild = false) {
      const neu = env.ABLAGE ? await ablage(k).lesen(k).catch(() => null) : null;
      if (neu !== null) return neu;
      return env.FUNDE ? env.FUNDE.get(k, alsBild ? "arrayBuffer" : "text").catch(() => null) : null;
    },
    async merken(k, wert, sekunden) {
      const groesse = typeof wert === "string" ? new TextEncoder().encode(wert).length : wert.byteLength;
      if (!env.ABLAGE || groesse > MAX_GROESSE) return;
      await ablage(k).merken(k, wert, sekunden).catch((e) => console.warn("Zwischenspeicher", e.message));
    },
  };
}
