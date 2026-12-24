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

### Alte Karten Bayerns

`GET /karte/by/<0|1|2>?lat=&lon=&m=&px=` liefert einen Ausschnitt der Topographischen Karte 1:25.000 aus drei Zeiten
(älteste Ausgabe, um 1970, um 1992). Das Amt bietet die Blätter nur als PDF an. `src/karte.js` holt daraus das Bild,
schneidet es mit Cloudflare Images zu (Binding `IMAGES`) und setzt es über Blattgrenzen zusammen. Kein eigener Speicher nötig.

- Kostenloser Tarif: 5.000 Umwandlungen im Monat. Vorschauen liegen im Zwischenspeicher, jeder Ort zählt also nur einmal.
  Ist die Grenze erreicht, fehlen neue Bayern-Karten bis zum Monatsende, es entstehen keine Kosten.
- Blattliste neu bauen: `python3 werkzeug/karten_by_bauen.py /tmp/by.jsonl`, Ortsansichten von Wening: `python3 werkzeug/wening_bauen.py`.
- Einwohnerzahlen neu bauen (GPOP, CC BY 4.0): `python3 werkzeug/einwohner_bauen.py muni.csv schluessel.json`, Aufbau der Dateien steht im Skript.

Zwischenspeicher: Jeder Ort wird nur einmal gesammelt und jeder Text nur einmal neu formuliert. Er liegt in
Durable Objects (`src/speicher.js`, `src/ablage.js`), Cloudflare legt ihn beim Deploy selbst an, einzurichten ist nichts.
- Kostenlos sind 100.000 Speicherungen am Tag, ein neuer Ort braucht 50 bis 110.
- In den KV-Speicher `ortsbuch-funde` wird nicht mehr geschrieben, nur noch gelesen, bis seine Einträge abgelaufen sind.
  KV erlaubt kostenlos nur 1.000 Speicherungen am Tag für das ganze Konto, und die braucht die Kasse für Bestellungen.
- Ist der Zwischenspeicher voll oder gestört, sammelt die Werkstatt neu, sie fällt nicht aus.

## Sonderseiten per KI

Für live recherchierte Orte erzeugt `{sonderseiten: {ort, funde}}` (`src/sonderseiten.js`) Zeittafel, Straßennamen und Kuriositäten.
Claude ordnet nur die nummerierten Funde der Recherche und nennt je Eintrag die Belege. Danach prüft der Code ohne KI:
Belegnummern müssen existieren, und jede Zahl (Jahr, Maß) muss in einem belegten Fund stehen, sonst wird der Eintrag verworfen.
Die Seite (`ortsbuch/werkstatt/sonderseiten.js`) macht daraus Funde mit Quelle und Link der Belege. Es werden nur öffentliche Funde gesendet, nichts über den Nutzer.

## Kasse (Shop)

Zahlung über Stripe Checkout, danach Zugangscode und Download-Link. Code: `src/kasse.js`, Tests: `npm test`.

Ablauf: „Zur Kasse“ → Worker legt die Bestellung im KV `BESTELLUNGEN` an (Buchstand, bei live gesammelten Orten auch die Funde) und erzeugt die Stripe-Sitzung. Preise stehen nur im Server (`PREIS_BUCH_CENT`, `PREIS_POSTER_CENT`, Standard 990/490), die Seite kann sie nicht ändern.
Stripe meldet die Zahlung per Webhook (`POST /stripe-webhook`, Signatur geprüft) → Bestellung gilt als bezahlt, ein Zugangscode (3 Monate) wird erzeugt und eine Mail mit Link und Code über Brevo gesendet.
Der Link `…/ortsbuch/werkstatt/?ort=<ort>&bestellung=<id>` (12 Monate gültig, 128-Bit-Zufallsnummer) lädt Buch und Code auf jedem Gerät. Das PDF erstellt der Server auf Knopfdruck (`src/pdf.js`, Cloudflare Browser Run): Er öffnet die Bestellseite im Druckmodus (`&druck=buch` oder `poster`) und liefert die Datei aus, gespeichert wird sie nicht. Karten von Landesservern, die Rechenzentren abweisen (NRW, HH, HB, ST, SH, Messung unter `/pruefung`), lädt vorher der Browser des Käufers und gibt sie dem Server mit (`src/mitgebracht.js`). Kostenlos sind 10 Minuten Browserzeit am Tag. Reicht das nicht, bleibt am Rechner der Druckdialog.

Einrichten (alles Max, siehe `/mnt/project-files/ortsbuch/todo-max.md`):
1. KV `ortsbuch-bestellungen` anlegen, id in `wrangler.toml` bei `BESTELLUNGEN` eintragen.
2. Stripe-Konto: Secrets `STRIPE_SECRET_KEY` (erst Testmodus `sk_test_…`) und `STRIPE_WEBHOOK_SECRET` im Worker anlegen. Webhook im Stripe-Dashboard: `https://ortsbuch-werkstatt.max-heiartz.workers.dev/stripe-webhook`, Ereignisse `checkout.session.completed` und `checkout.session.async_payment_succeeded`.
3. Secret `BREVO_API_KEY` (Brevo API-Schlüssel, Absender hello@getunmapped.de ist eingerichtet). Ohne ihn zeigt die Danke-Seite Link und Code, die Mail fehlt.
4. In Stripe die Links zu AGB/Widerruf eintragen (Pflicht-Häkchen „Nutzungsbedingungen“).
Ohne diese vier Dinge bleibt die Kasse zu („noch nicht freigeschaltet“).
