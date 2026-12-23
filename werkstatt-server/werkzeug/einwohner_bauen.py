"""Baut einwohner/<Land>.json aus der German Local Population Database (GPOP), Felix Roesel, CC BY 4.0.

Quelle: https://doi.org/10.24355/dbbs.084-202207181844-0 (Zip von Hand laden, data/muni.csv entpacken).
Zu zitieren ist: Roesel (2022), Jahrbücher für Nationalökonomie und Statistik, doi.org/10.1515/jbnst-2022-0046.
Alle Zahlen gelten für die Gemeindegrenzen vom 31.12.2019. Eine 0 bei einer bewohnten Gemeinde heißt nur, dass
für das Jahr nichts zugeordnet ist, deshalb fällt sie weg.
Aufruf: python3 einwohner_bauen.py <muni.csv> <schluessel.json>
schluessel.json: {"Q-Nummer": ["Gemeindeschlüssel", ...]} aus Wikidata (SELECT ?i ?a WHERE { ?i wdt:P439 ?a }).
Ergebnis je Land: {"jahre": [1871, ...], "orte": {"Q-Nummer": [Zahl oder null je Jahr]}}.
"""
import collections, csv, json, os, sys

HIER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "ortsbuch", "werkstatt")

with open(sys.argv[1], encoding="utf-8-sig", newline="") as f:
    zeilen = list(csv.DictReader(f))
spalten = [s for s in zeilen[0] if s.startswith("pop_")]
gemeinden = {z["id"].zfill(8): z for z in zeilen if z["unincorporated"] != "1"}
with open(sys.argv[2], encoding="utf-8") as f:
    schluessel = json.load(f)
with open(os.path.join(HIER, "orte-de.json"), encoding="utf-8") as f:
    orte = json.load(f)

je_land, ohne = collections.defaultdict(dict), []
for ort in orte:
    q, land = ort[6], ort[7]
    z = next((gemeinden[a] for a in schluessel.get(q, []) if a in gemeinden), None)
    # Lage gegenprüfen: ein falscher Schlüssel in Wikidata soll keine fremden Zahlen ins Buch bringen
    if not z or abs(float(z["lat"]) - ort[2]) > 0.15 or abs(float(z["lon"]) - ort[3]) > 0.25:
        ohne.append(ort[1])
        continue
    je_land[land][q] = [int(z[s]) or None if z[s] else None for s in spalten]

ordner = os.path.join(HIER, "einwohner")
os.makedirs(ordner, exist_ok=True)
for land, werte in je_land.items():
    besetzt = [i for i in range(len(spalten)) if any(w[i] for w in werte.values())]
    inhalt = {"jahre": [int(spalten[i][4:]) for i in besetzt], "orte": {q: [w[i] for i in besetzt] for q, w in sorted(werte.items())}}
    with open(os.path.join(ordner, land + ".json"), "w", encoding="utf-8") as f:
        json.dump(inhalt, f, separators=(",", ":"))
print(sum(map(len, je_land.values())), "Orte mit Zahlen,", len(ohne), "ohne:", ", ".join(ohne[:20]))
