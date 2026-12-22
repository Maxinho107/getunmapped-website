#!/usr/bin/env python3
"""Baut die Blattlisten für die alten Karten Bayerns (werkstatt-server/src/karte.js).

Quelle: Historische Topographische Karte 1:25.000, Bayerische Vermessungsverwaltung, CC BY 4.0.
Je Blatt werden bis zu drei Ausgaben gewählt: die älteste, eine um 1970 und eine um 1992. Das Skript lädt die PDF-Datei,
merkt sich, wo darin das JPEG liegt, und sucht im Bild den inneren Kartenrahmen. Dessen vier Ecken gehören zu den
Blattecken, die die KML-Datei des Amts nennt. Passt der gefundene Rahmen nicht zur erwarteten Größe oder sind seine
Seiten nicht rechtwinklig, nimmt das Skript die nächste Ausgabe.

Aufruf: python3 karten_by_bauen.py <Zwischenspeicher.jsonl>   (rund 1.600 Dateien zu je 9 MB, etwa 15 Minuten; setzt fort)
Braucht numpy und Pillow.
"""

import io, json, math, pathlib, re, subprocess, sys
from multiprocessing import Pool

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
BASIS = "https://geodaten.bayern.de/odd/m/3/daten/historischekarten/tk25/"
WURZEL = pathlib.Path(__file__).resolve().parents[2]
VERSUCHE = 4


def laden(url):
    return subprocess.run(["curl", "-sSf", "--retry", "3", "-m", "120", url], capture_output=True, check=True).stdout


def jpeg_lage(b):
    best = None
    for m in re.finditer(rb"/Subtype\s*/Image", b):
        a = b.rfind(b"obj", 0, m.start())
        s = b.find(b"stream", m.start())
        d = b[a:s]
        if b"DCTDecode" not in d:
            continue
        s += 6
        s += 2 if b[s : s + 2] == b"\r\n" else 1
        L = re.search(rb"/Length\s+(\d+)(?!\s+\d+\s+R)", d)
        n = int(L[1]) if L else b.find(b"endstream", s) - s
        if b[s : s + 2] != b"\xff\xd8":
            continue
        if not best or n > best[1]:
            best = (s, n)
    return best


def linien(M, soll):
    # M: dunkel (bool), Linien laufen entlang Achse 0; liefert (a_links,a_rechts,steigung,guete)
    h, w = M.shape
    S = 200
    streifen = [(y, M[y : y + S]) for y in range(int(h * 0.16), int(h * 0.84) - S, S)]
    K = []
    for y, m in streifen:
        f = m.mean(0)
        f = np.maximum(np.maximum(f, np.roll(f, 1)), np.roll(f, -1))
        K.append((y + S / 2 - h / 2, np.flatnonzero(f > 0.72)))
    best = None
    for b in np.arange(-0.02, 0.0201, 0.001):
        v = np.zeros(w + 80, np.float32)
        for y, c in K:
            t = np.zeros_like(v)
            x = np.round(c - b * y).astype(int)
            for d in (-1, 0, 1):
                t[np.clip(x + d + 40, 0, w + 79)] = 1
            v += t
        c = np.flatnonzero(v >= len(K) * 0.45)
        if len(c) < 2:
            continue
        for l in c[c < w * 0.45]:
            r = c[(c - l > soll * 0.985) & (c - l < soll * 1.012)]
            for q in r:
                g = (v[l] + v[q]) / len(K) / 2 - abs((q - l) / soll - 0.9985) * 12
                if not best or g > best[3] + 1e-6:
                    best = (l, q, b, g, c[v[c] >= len(K) * 0.6])
    if not best:
        return None
    # Neben dem Kartenrand laufen oft ein bis drei Hilfslinien (anderes Bezugssystem): die innerste begrenzt das Kartenbild
    l, q, b, g, c = best
    l = max(c[(c >= l - 2) & (c <= l + 24)], default=l)
    q = min(c[(c >= q - 24) & (c <= q + 2)], default=q)
    return l - 40.0, q - 40.0, b, g


def ecken(img, W, H):
    G = np.asarray(img.convert("L"))
    p = np.percentile(G[::16, ::16], [2, 60])
    M = G < (p[0] * 0.45 + p[1] * 0.55)
    V = linien(M, W)
    Z = linien(M.T, H)
    if not V or not Z:
        return None, (V, Z)
    h, w = G.shape
    xl, xr, bv, g1 = V
    yo, yu, bz, g2 = Z

    def schnitt(x, y):
        X, Y = x, y
        for _ in range(4):
            X, Y = x + bv * (Y - h / 2), y + bz * (X - w / 2)
        return [round(float(X)), round(float(Y))]

    return [schnitt(xl, yo), schnitt(xr, yo), schnitt(xr, yu), schnitt(xl, yu)], (
        round(float(g1), 2),
        round(float(g2), 2),
        round(float(bv), 3),
        round(float(bz), 3),
        round((xr - xl) / W, 4),
        round((yu - yo) / H, 4),
    )


def soll(c):
    lon = [p[0] for p in c]
    lat = [p[1] for p in c]
    m = math.radians(sum(lat) / 4)
    lo, la = (max(lon) - min(lon)), (max(lat) - min(lat))
    mLat = 111132.95 - 559.85 * math.cos(2 * m) + 1.175 * math.cos(4 * m)
    mLon = 111412.88 * math.cos(m) - 93.5 * math.cos(3 * m)
    return lo * mLon / 25000 / 0.0254 * 300, la * mLat / 25000 / 0.0254 * 300


def rahmen(auftrag):
    datei, umriss = auftrag
    try:
        pdf = laden(BASIS + "daten/" + datei)
        lage = jpeg_lage(pdf)
        if not lage:
            return {"f": datei, "fehler": "kein JPEG"}
        bild = Image.open(io.BytesIO(pdf[lage[0] : sum(lage)]))
        punkte, guete = ecken(bild, *soll(umriss))
        return {"f": datei, "ab": lage[0], "n": lage[1], "px": bild.size, "ecken": punkte, "guete": guete if punkte else None}
    except Exception as e:
        return {"f": datei, "fehler": repr(e)[:200]}


def gut(r):
    # Beide Linienpaare sicher erkannt und der Rahmen rechtwinklig (Drehung senkrecht = -Drehung waagerecht)
    return bool(r.get("ecken")) and min(r["guete"][:2]) >= 0.5 and abs(r["guete"][2] + r["guete"][3]) <= 0.004


def kandidaten(dateien):
    jahre = [(int(m[1]), f) for f in dateien if (m := re.search(r"_(\d{4})\.pdf$", f))]
    alle = sorted(x for x in jahre if "_N_" in x[1]) or sorted(jahre)  # N = Normalausgabe
    if not alle:
        return [[], [], []]
    start = alle[0][0]
    wahl = lambda von, bis, ziel: sorted((x for x in alle if von <= x[0] <= bis and x[0] - start >= 10), key=lambda x: abs(x[0] - ziel))
    return [[x for x in alle if x[0] <= 1963 or x[0] == start][:VERSUCHE], wahl(1964, 1979, 1970)[:VERSUCHE], wahl(1984, 2002, 1992)[:VERSUCHE]]


def main():
    speicher = pathlib.Path(sys.argv[1])
    fertig = {r["f"]: r for r in map(json.loads, speicher.read_text("utf-8").splitlines()) if "fehler" not in r} if speicher.exists() else {}
    kml = laden(BASIS + "kml/hist_tk25.kml").decode("utf-8")
    blaetter = {}
    for p in re.findall(r"<Placemark>.*?</Placemark>", kml, re.S):
        umriss = [tuple(map(float, x.split(",")[:2])) for x in re.search(r"<coordinates>(.*?)</coordinates>", p, re.S)[1].split()[:4]]
        blaetter[re.search(r"<name>(.*?)</name>", p)[1]] = (umriss, kandidaten(sorted(set(re.findall(r'tk25/daten/([^"<>]+?\.pdf)', p)))))
    # Runde für Runde: erst die beste Ausgabe, dann für alles Unbrauchbare die nächste
    for runde in range(VERSUCHE):
        offen = {}
        for umriss, epochen in blaetter.values():
            for e in epochen:
                if len(e) > runde and e[runde][1] not in fertig and not any(f in fertig and gut(fertig[f]) for _, f in e[:runde]):
                    offen[e[runde][1]] = umriss
        print("Runde", runde + 1, len(offen), "Dateien", flush=True)
        with Pool(8) as pool, speicher.open("a", encoding="utf-8") as aus:
            for r in pool.imap_unordered(rahmen, offen.items()):
                aus.write(json.dumps(r, ensure_ascii=False) + "\n")
                aus.flush()
                fertig[r["f"]] = r
    server, seite, fehlt = [], [], []
    for name, (umriss, epochen) in sorted(blaetter.items()):
        wahl = [next(((j, fertig[f]) for j, f in e if f in fertig and gut(fertig[f])), None) for e in epochen]
        if not any(wahl):
            fehlt.append(name)
            continue
        (x1, y1), (x2, y2), (x3, y3), (x4, y4) = umriss
        lage = [round((a + b) / 2, 5) for a, b in ((x1, x4), (y3, y4), (x2, x3), (y1, y2))]
        server.append(lage + [[w and [w[1]["f"], w[1]["ab"], w[1]["n"], *w[1]["px"], sum(w[1]["ecken"], [])] for w in wahl]])
        seite.append(lage + [w[0] if w else 0 for w in wahl])
    for ziel, daten in ((WURZEL / "werkstatt-server/src/karten-by.json", server), (WURZEL / "ortsbuch/werkstatt/karten-by.json", seite)):
        ziel.write_text(json.dumps(daten, separators=(",", ":")), "utf-8")
    print(len(seite), "Blätter, je Epoche", [sum(1 for s in seite if s[4 + i]) for i in range(3)], "ohne Karte:", fehlt)


if __name__ == "__main__":
    main()
