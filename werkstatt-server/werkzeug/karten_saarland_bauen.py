"""Schneidet für jede Gemeinde im Saarland den Ausschnitt aus der „Karte des Deutschen Reiches 1:100.000“ zu.

    python3 karten_saarland_bauen.py <Ordner mit den Scans>

Die fünf Scans (<Nr>.tif, je rund 75 MB) liegen bei der Polnischen Akademie der Wissenschaften: https://rcin.org.pl/Content/<Nr>/
mit den Nummern aus karten-reich.json (Quelle "S"), gemeinfrei. Ergebnis: ortsbuch/werkstatt/reich/<Ort>-<Jahr>.jpg.
Die Rechnung entspricht reichAusschnitt() in recherche.js, Breite 9 km.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image

WERKSTATT = Path(__file__).resolve().parents[2] / "ortsbuch/werkstatt"
Image.MAX_IMAGE_PIXELS = None
BREITE_M, LUFT = 9000, .004


def ausschnitt(lat, lon, blatt):
    w, s, dl, db, *_, e = blatt
    u, v = (lon - w) / dl, (s + db - lat) / db
    if not (0 <= u <= 1 and 0 <= v <= 1):
        return None
    bu = BREITE_M / (dl * 111320 * math.cos(math.radians(s + db / 2)))
    bv = BREITE_M / (db * 111240)
    mu, mv = (min(1 - LUFT - b / 2, max(LUFT + b / 2, x)) for x, b in ((u, bu), (v, bv)))
    rand = .5 - max(abs(mu - u) / bu, abs(mv - v) / bv)
    x, y = ((1 - mu) * (1 - mv) * e[i] + mu * (1 - mv) * e[2 + i] + mu * mv * e[4 + i] + (1 - mu) * mv * e[6 + i] for i in (0, 1))
    b, h = bu * (e[2] - e[0] + e[4] - e[6]) / 2, bv * (e[7] - e[1] + e[5] - e[3]) / 2
    return rand, (x - b / 2, y - h / 2, x + b / 2, y + h / 2)


if __name__ == "__main__":
    ziel = WERKSTATT / "reich"
    ziel.mkdir(exist_ok=True)
    blaetter = [b for b in json.loads((WERKSTATT / "karten-reich.json").read_text()) if b[5] == "S"]
    orte = [o for o in json.loads((WERKSTATT / "orte-de.json").read_text()) if o[7] == "sl"]
    for blatt in blaetter:
        bild = Image.open(Path(sys.argv[1]) / f"{blatt[6]}.tif").convert("RGB")
        for slug, _, lat, lon, *_ in orte:
            a = ausschnitt(lat, lon, blatt)
            if a and a[0] > .03:
                kasten = [round(p / 100 * bild.size[i % 2]) for i, p in enumerate(a[1])]
                bild.crop(kasten).save(ziel / f"{slug}-{blatt[4]}.jpg", quality=82, optimize=True)
