"""Baut ortsbuch/werkstatt/karten-reich.json: Wo liegt auf den Scans der „Karte des Deutschen Reiches 1:100.000“ der Kartenrahmen?

    python3 karten_reich_bauen.py <Ordner>

Der Ordner enthält je Blatt ein verkleinertes Bild und eine Angabendatei:
    einzel/<Nr>.jpg + .json   Einzelblätter, 30' breit und 15' hoch
    gross/<Nr>.jpg + .json    Großblätter (Einheitsblätter), meist 1° breit und 30' hoch
Angaben: {"basis": IIIF-Adresse, "jahr": Ausgabe, "q": "B" | "R", "pct": Verkleinerung in %, "lage": [West, Süd, Breite, Höhe]}

Quellen (Nutzungsregeln geprüft am 23.12.2026, Blätter bis 1945, amtliches Werk, gemeinfrei):
    B  UC Berkeley, Earth Sciences & Map Library: digicoll.lib.berkeley.edu, Datensätze 112508 (Einzelblätter) und 105640 (Großblätter).
       Höchstens 40 Anfragen je Minute, beim Herunterladen mindestens 5 Sekunden Pause lassen.
    R  Polnische Akademie der Wissenschaften (RCIN), „Public Domain“. Der Bilddienst des
       Internet Archive weist unseren Server ab, deshalb sind davon nur fünf Blätter fürs Saarland in Gebrauch, in karten-reich.json
       als "S" mit der RCIN-Nummer; die Ausschnitte macht karten_saarland_bauen.py.
Nicht verwenden: die Fassung der David Rumsey Collection (CC BY-NC-SA, nicht kommerziell).

Blattschnitt: Die Einzelblätter zählen nach dem Meridian von Ferro (17°40' westlich von Greenwich), die Ränder liegen
deshalb bei xx°20' und xx°50' östlich von Greenwich und auf jeder Viertelgrad-Breite. An der Küste überspringt die Nummerierung
reine Meeresblätter. Jedes Blatt wurde am 23.12.2026 an einem Ort darauf von Hand geprüft. Nicht aufgenommen: Ausgaben nach 1945,
Blätter ohne lesbares Jahr, mit aufgedrucktem Heeresgitter oder mit Anstreichungen.
"""
import glob
import json
import math
import os
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ZIEL = Path(__file__).resolve().parents[2] / "ortsbuch/werkstatt/karten-reich.json"
Image.MAX_IMAGE_PIXELS = None
STREIFEN = 80


def meter_je_grad(lat):
    m = math.radians(lat)
    return 111132.95 - 559.85 * math.cos(2 * m) + 1.175 * math.cos(4 * m), 111412.88 * math.cos(m) - 93.5 * math.cos(3 * m)


def sollmasse(lage, faktor):
    """Breite und Höhe des Kartenrahmens in Pixeln bei 300 ppi, dazu die Schräge der Seitenränder (oben schmaler als unten)."""
    _, sued, breite, hoehe = lage
    k = 300 * faktor / 1e5 / .0254
    unten, oben = (breite * meter_je_grad(lat)[1] * k for lat in (sued, sued + hoehe))
    h = hoehe * meter_je_grad(sued + hoehe / 2)[0] * k
    return (unten + oben) / 2, h, (unten - oben) / 2 / h


def stimmen(kandidaten, neigung, breite):
    v = np.zeros(breite + 80, np.float32)
    for y, spalten in kandidaten:
        treffer = np.zeros_like(v)
        x = np.round(spalten - neigung * y).astype(int)
        for d in (-1, 0, 1):
            treffer[np.clip(x + d + 40, 0, breite + 79)] = 1
        v += treffer
    return v


def linienpaar(dunkel, abstand, schraege=0):
    """Sucht zwei lange Linien im erwarteten Abstand. Ergebnis: (erste, zweite, Neigung, Güte)."""
    h, w = dunkel.shape
    kandidaten = []
    for y in range(int(h * .15), int(h * .8) - STREIFEN, STREIFEN):
        f = dunkel[y:y + STREIFEN].mean(0)
        f = np.maximum(np.maximum(f, np.roll(f, 1)), np.roll(f, -1))
        kandidaten.append((y + STREIFEN / 2 - h / 2, np.flatnonzero(f > .62)))
    bestes, n = None, len(kandidaten)
    for neigung in np.arange(-.02, .0201, .001):
        links = stimmen(kandidaten, neigung - schraege, w)
        rechts = stimmen(kandidaten, neigung + schraege, w) if schraege else links
        a, c = np.flatnonzero(links >= n * .4), np.flatnonzero(rechts >= n * .4)
        for l in a[a < w * .45]:
            for r in c[(c - l > abstand * .98) & (c - l < abstand * 1.013)]:
                # Papier schrumpft: Die innere Rahmenlinie liegt im Schnitt bei 99,4 % des Sollmaßes
                guete = (links[l] + rechts[r]) / n / 2 - abs((r - l) / abstand - .994) * 6
                if not bestes or guete > bestes[3] + 1e-6:
                    bestes = (l - 40., r - 40., neigung, guete)
    return bestes


def messen(datei):
    d = json.load(open(datei))
    try:
        im = Image.open(datei[:-4] + "jpg").convert("L")
        w, h = im.size
        grau = np.asarray(im).astype(np.int16)
        umgebung = np.asarray(im.filter(ImageFilter.BoxBlur(12))).astype(np.int16)
        dunkel = (grau < umgebung - 8) & (umgebung > 70)  # dunkler als die Umgebung, aber nicht der schwarze Scanrand
        breite, hoehe, schraege = sollmasse(d["lage"], w / d["w"] if "w" in d else d["pct"] / 100)
        s, z = linienpaar(dunkel, breite, schraege), linienpaar(dunkel.T, hoehe)
        if not s or not z:
            return datei, None, "kein Rahmen gefunden"
        masse = ((s[1] - s[0]) / breite, (z[1] - z[0]) / hoehe)
        if min(s[3], z[3]) < .75 or abs(s[2] + z[2]) > .0135 or min(masse) < .985 or max(masse) > 1.0125:
            return datei, None, [round(float(v), 4) for v in (s[3], z[3], s[2], z[2], *masse)]

        def ecke(x0, y0, seite):
            x, y = x0, y0
            for _ in range(4):
                x, y = x0 + (s[2] + seite * schraege) * (y - h / 2), y0 + z[2] * (x - w / 2)
            return [round(float(100 * x / w), 2), round(float(100 * y / h), 2)]
        return datei, ecke(s[0], z[0], -1) + ecke(s[1], z[0], 1) + ecke(s[1], z[1], 1) + ecke(s[0], z[1], -1), None
    except OSError as fehler:
        return datei, None, repr(fehler)


def main():
    dateien = sorted(glob.glob(os.path.join(sys.argv[1], "einzel/*.json")) + glob.glob(os.path.join(sys.argv[1], "gross/*.json")))
    blaetter, offen = [], []
    with Pool() as pool:
        for datei, ecken, grund in pool.imap(messen, dateien):
            d = json.load(open(datei))
            if not ecken:
                offen.append((os.path.relpath(datei, sys.argv[1]), grund))
                continue
            bild = d["basis"].split("/image/v2/" if d["q"] == "B" else "/iiif/2/")[1]
            blaetter.append([*d["lage"], d["jahr"], d["q"], bild, ecken])
    blaetter.sort(key=lambda b: (-b[1], b[0], b[4]))
    ZIEL.write_text("[\n" + ",\n".join(json.dumps(b, separators=(",", ":")) for b in blaetter) + "\n]\n")
    print(len(blaetter), "Blätter eingemessen, ohne Ergebnis:", len(offen), *offen, sep="\n")


if __name__ == "__main__":
    main()
