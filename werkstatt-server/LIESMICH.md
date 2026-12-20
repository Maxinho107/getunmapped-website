# KI-Server der Ortsbuch-Werkstatt

Kleiner Cloudflare Worker, der die Chat-Anfragen der Seite `ortsbuch/werkstatt/` an Claude (Anthropic API) weiterleitet.
Modell, Auftrag (System-Prompt), Werkzeuge und `max_tokens` stehen fest im Server, die Seite schickt nur den Gesprächsverlauf.
Die Werkzeuge selbst laufen im Browser. Der Server speichert nichts.

Schutz: nur Anfragen von getunmapped.de (`ERLAUBTE_SEITEN`), 15 Anfragen pro Minute und IP, höchstens 80 Nachrichten bzw. 400 KB pro Anfrage.

## Einrichten (einmalig)

1. Anthropic Console: API-Schlüssel anlegen und ein monatliches Ausgabenlimit setzen.
2. Cloudflare Dashboard → Workers & Pages → Create → Import a repository → dieses Repo, Root directory `werkstatt-server`, Deploy command `npx wrangler deploy`.
3. Im Worker unter Settings → Variables and Secrets ein Secret `ANTHROPIC_API_KEY` anlegen (Schlüssel aus Schritt 1).
4. Die Worker-Adresse (z. B. `https://ortsbuch-werkstatt.<konto>.workers.dev`) in `ortsbuch/werkstatt/index.html` bei `<meta name="werkstatt-server">` eintragen (aktuell https://ortsbuch-werkstatt.max-heiartz.workers.dev).

## Entwickeln

- `npm install`, dann `npm run dev` (lokal) oder `npm run deploy`.
- `npm run browser` baut `ortsbuch/werkstatt/claude-stream.js` (Stream-Leser aus dem Anthropic-SDK) neu, wenn die SDK-Version steigt.

## Zugangscodes für die volle KI

Ohne Code hat jeder Besucher 10 eigene Fragen am Tag (die Schnellknöpfe zählen nicht). Käufer bekommen einen Zugangscode, damit ist die KI ohne Tageslimit frei.

1. Im Worker unter Settings → Variables and Secrets ein Secret `ZUGANG_SECRET` anlegen: eine lange, zufällige Zeichenfolge (mindestens 32 Zeichen, z. B. aus einem Passwort-Manager). Nirgends sonst speichern als im Passwort-Manager.
2. Codes erzeugen: `https://getunmapped.de/ortsbuch/werkstatt/codes.html` öffnen, das Secret eintragen, Ablaufdatum (Standard: 3 Monate, Max 20.12.2026) und Anzahl wählen. Die Rechnung läuft nur im Browser, das Secret wird nicht gesendet oder gespeichert.
3. Der Shop erzeugt Codes später auf dieselbe Weise (`src/zugang.js`, Funktion `codeErzeugen`).

Ein Code trägt sein Ablaufdatum und eine Signatur, der Worker braucht dafür keine Datenbank. Wird das Secret geändert, werden alle alten Codes ungültig.

## Live-Recherche (Ortssuche)

Die Werkstatt startet mit einer Ortssuche. Für Orte ohne vorbereitete Daten sammelt der Browser die Funde
über diesen Server: `{holen: url}` fragt nur feste Quellen ab (Wikidata, Commons-API, KuLaDig, DDB,
mets.xml des Landesarchivs), `{umschreiben: [...]}` lässt KuLaDig-Texte von Claude neu formulieren.
Begrenzung: 150 Abfragen pro Minute und IP (`RECHERCHE`).

Optional, aber empfohlen: ein KV-Speicher als Zwischenspeicher, damit jeder Ort nur einmal gesammelt
und jeder Text nur einmal neu formuliert wird.
1. Cloudflare-Dashboard → Storage & Databases → KV → Create, Name `ortsbuch-funde`.
2. Die angezeigte id in `wrangler.toml` beim auskommentierten Block `[[kv_namespaces]]` eintragen
   (Binding `FUNDE`) und die Zeilen einkommentieren. Ohne KV läuft alles, nur ohne Zwischenspeicher.

## Sonderseiten per KI

Für live recherchierte Orte erzeugt `{sonderseiten: {ort, funde}}` (`src/sonderseiten.js`) Zeittafel, Straßennamen und Kuriositäten.
Claude ordnet nur die nummerierten Funde der Recherche und nennt je Eintrag die Belege. Danach prüft der Code ohne KI:
Belegnummern müssen existieren, und jede Zahl (Jahr, Maß) muss in einem belegten Fund stehen, sonst wird der Eintrag verworfen.
Die Seite (`ortsbuch/werkstatt/sonderseiten.js`) macht daraus Funde mit Quelle und Link der Belege. Es werden nur öffentliche Funde gesendet, nichts über den Nutzer.
