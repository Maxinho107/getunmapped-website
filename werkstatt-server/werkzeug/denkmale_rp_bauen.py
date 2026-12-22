"""Baut denkmale-rp/<Buchstabe>.json aus der Denkmalliste Rheinland-Pfalz (GDKE RLP, dl-de/by-2-0).

Der Dienst liefert gefilterte Abfragen (gemeinde=, bbox=) derzeit leer zurück, die ungefilterte Liste aber
vollständig. Deshalb liegt ein Auszug fest im Repo. Aufruf: python3 denkmale_rp_bauen.py <Ordner mit JSON-Seiten>,
Seiten vorher holen mit .../spatial-objects/665/collections/gdke:<ebene>/items?f=json&limit=4000&offset=<n>.
"""
import glob, json, os, re, sys, collections

HIER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "ortsbuch", "werkstatt")
WICHTIG = re.compile(r"kirche|kapelle|schlo(ss|ß)|burg|rathaus|kloster|turm|mühle|bahnhof|synagoge|schule|fabrik|brücke|tor\b", re.I)
WOHNBAU = re.compile(r"^(ehem\.? )?(wohn|fachwerk|miet|doppel|geschäfts|villa)", re.I)

def wert(text):
    return min(400, len(text)) + (250 if WICHTIG.search(text[:80]) else 0) - (200 if WOHNBAU.search(text) else 0)

je_ort = collections.defaultdict(dict)
for datei in sorted(glob.glob(os.path.join(sys.argv[1], "*.json"))):
    for f in json.load(open(datei, encoding="utf-8"))["features"]:
        p = f["properties"]
        text = re.sub(r"\s+", " ", p.get("kurzbeschreibung") or "").strip()
        if len(text) >= 45:
            je_ort[p["gemeinde"]].setdefault(text, re.sub(r"\s+", " ", p.get("denkmalbezeichnung") or "").strip())
# "Eisenberg (Pfalz)" auch unter "Eisenberg" ablegen, wenn der Name auf beiden Seiten eindeutig ist
orte_rp = collections.Counter(o[1] for o in json.load(open(os.path.join(HIER, "orte-de.json"), encoding="utf-8")) if o[7] == "rp")
kurz = collections.Counter(o.split(" (")[0].strip() for o in je_ort)
for ort in list(je_ort):
    k = ort.split(" (")[0].strip()
    if k != ort and kurz[k] == 1 and orte_rp[k] == 1:
        je_ort[k] = je_ort.pop(ort)
# und umgekehrt: "Lemberg" in der Liste heißt in der Ortssuche "Lemberg (Pfalz)"
namen_rp = {o[1] for o in json.load(open(os.path.join(HIER, "orte-de.json"), encoding="utf-8")) if o[7] == "rp"}
lang = collections.defaultdict(list)
for n in namen_rp:
    lang[n.split(" (")[0]].append(n)
for ort in list(je_ort):
    if ort not in namen_rp and len(lang[ort]) == 1:
        je_ort[lang[ort][0]] = je_ort.pop(ort)
eimer = collections.defaultdict(dict)
for ort, eintraege in je_ort.items():
    beste = sorted(eintraege.items(), key=lambda e: -wert(e[0]))[:30]
    anfang = ort[0].lower().translate(str.maketrans("äöü", "aou"))
    eimer[anfang][ort] = [[t[:700], wo] for t, wo in beste]
for buchstabe, orte in eimer.items():
    with open(os.path.join(HIER, "denkmale-rp", buchstabe + ".json"), "w", encoding="utf-8") as aus:
        json.dump(orte, aus, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
print(len(je_ort), "Gemeinden,", sum(min(30, len(e)) for e in je_ort.values()), "Einträge")
