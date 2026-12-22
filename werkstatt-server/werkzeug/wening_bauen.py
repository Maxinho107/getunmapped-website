#!/usr/bin/env python3
"""Baut ortsbuch/werkstatt/wening.json: Ortsansichten von Michael Wening je Gemeinde.

Quelle: Bayerische Vermessungsverwaltung, „Historische Karten und Ansichten“, CC BY 4.0.
Jede Ansicht hat in der KML-Datei des Amts einen Punkt. Sie kommt zu der bayerischen Gemeinde, deren Mitte
gemessen an der Gemeindegröße am nächsten liegt. Ansichten im heutigen Österreich bleiben weg.
"""
import html, json, math, pathlib, re, urllib.request

KML = "https://geodaten.bayern.de/odd/m/3/daten/historischekarten/wening/kml/hist_wening.kml"
ZIEL = pathlib.Path(__file__).resolve().parents[2] / "ortsbuch/werkstatt"

orte = [o for o in json.loads((ZIEL / "orte-de.json").read_text("utf-8")) if o[7] == "by"]
kml = urllib.request.urlopen(KML, timeout=60).read().decode("utf-8")
ergebnis, weg = {}, []
for p in re.findall(r"<Placemark.*?</Placemark>", kml, re.S):
    titel = html.unescape(re.search(r"<b>(.*?)</b>", p, re.S)[1]).strip()
    blatt = re.search(r'daten/Wening_([MBLS]\d+\w*)\.jpg', p)
    lage = re.search(r"<coordinates>\s*(\d+\.\d+),\s*(\d+\.\d+)", p)
    if not blatt or not lage:
        weg.append(titel); continue
    lon, lat = map(float, lage.groups())
    def naehe(o):
        d = math.hypot((o[2] - lat) * 111.2, (o[3] - lon) * 111.2 * math.cos(math.radians(lat)))
        return d / math.sqrt((o[4] or 30) / math.pi)
    o = min(orte, key=naehe)
    if naehe(o) > 1.6:
        weg.append(titel); continue
    liste = ergebnis.setdefault(o[0], [])
    schon = next((a for a in liste if a[1] == blatt[1]), None)  # zwei Ansichten auf einem Blatt: ein Fund, beide Titel
    if not schon:
        liste.append([titel, blatt[1]])
    elif titel not in schon[0]:
        schon[0] += "; " + titel
(ZIEL / "wening.json").write_text(json.dumps(dict(sorted(ergebnis.items())), ensure_ascii=False, separators=(",", ":")), "utf-8")
print(sum(map(len, ergebnis.values())), "Ansichten in", len(ergebnis), "Gemeinden; ohne Gemeinde:", len(weg), weg[:40])
