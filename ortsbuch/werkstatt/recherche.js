// Live-Recherche der Ortsbuch-Werkstatt: sammelt für einen Ort in Deutschland alles, was offene
// Quellen kennen, und baut daraus dieselben Daten wie eine vorbereitete data.json.
//
// Datenabfragen laufen über den Werkstatt-Server (Zwischenspeicher, keine IP des Nutzers
// bei den Archiven). Bilder lädt der Browser direkt bei den Archiven (Geobasis NRW,
// Wikimedia Commons, Landesarchiv NRW). Fakten kommen nur aus den Quellen.
// Vorlage: ortsbuch/werkzeug/fundkiste.py und werkstatt_daten.py im Workspace-Repo.
"use strict";

const Recherche = (() => {
  const WMS = "https://www.wms.nrw.de/geobasis/";
  // Kartendienste: laender = Bundesländer, die der Dienst abdeckt ("alle" = ganz Deutschland).
  // Neue Länderdienste hier eintragen; die Abdeckung wird je Ort zusätzlich am Bild geprüft.
  const KARTEN = {
    tranchot: {basis: WMS + "wms_nw_tranchot", ebene: "nw_tranchot", format: "image/png", zeit: "1801–1828", titel: "Tranchot-Karte", laender: ["nw"], credit: "Geobasis NRW", lizenz: "dl-de/zero-2-0"},
    uraufnahme: {basis: WMS + "wms_nw_uraufnahme", ebene: "nw_uraufnahme_rw", format: "image/png", zeit: "1836–1850", titel: "Preußische Uraufnahme", laender: ["nw"], credit: "Geobasis NRW", lizenz: "dl-de/zero-2-0"},
    neuaufnahme: {basis: WMS + "wms_nw_neuaufnahme", ebene: "nw_neuaufnahme", format: "image/png", zeit: "1891–1912", titel: "Preußische Neuaufnahme", laender: ["nw"], credit: "Geobasis NRW", lizenz: "dl-de/zero-2-0"},
    messtisch: {basis: "https://geodienste.sachsen.de/wms_geosn_hist/guest", ebene: "messtischblatt_vor_1945", format: "image/png", zeit: "1922–1945", titel: "Messtischblatt", laender: ["sn"], credit: "GeoSN", lizenz: "dl-de/by-2-0"},
    tk25ddr: {basis: "https://geodienste.sachsen.de/wms_geosn_hist/guest", ebene: "tk25_ddr_ausgabe_staat", format: "image/png", zeit: "1950–1990", titel: "Topographische Karte 1:25.000 (DDR)", laender: ["sn"], credit: "GeoSN", lizenz: "dl-de/by-2-0"},
    tk25_90: {basis: "https://geodienste.sachsen.de/wms_geosn_hist/guest", ebene: "tk25_ab_1990", format: "image/png", zeit: "ab 1990", titel: "Topographische Karte 1:25.000 (ab 1990)", laender: ["sn"], credit: "GeoSN", lizenz: "dl-de/by-2-0"},
    dop: {basis: WMS + "wms_nw_dop", ebene: "nw_dop_rgb", format: "image/jpeg", zeit: "aktuell", titel: "Luftbild heute", laender: ["nw"], credit: "Geobasis NRW", lizenz: "dl-de/zero-2-0"},
    heute: {basis: "https://sgx.geodatenzentrum.de/wms_topplus_open", ebene: "web", format: "image/jpeg", zeit: "aktuell", titel: "Karte heute", laender: "alle", credit: `© BKG ${new Date().getFullYear()}, Datenquellen: sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_topplusopen.html`, lizenz: "dl-de/by-2-0"},
  };
  // Dienste, die in einem Land an die Stelle des Standarddienstes treten (gleicher Schlüssel, andere Quelle),
  // und Dienste, die es nur in einzelnen Ländern gibt. Alle Adressen am 20.12.2026 per GetMap geprüft, CORS offen.
  const LVERMGEO = (jahr = new Date().getFullYear()) => `©GeoBasis-DE / LVermGeoRP ${jahr}, dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]`;
  const RP = "https://geo4.service24.rlp.de/wms/";
  const KARTEN_LAND = {
    rp: {
      tranchot: {basis: RP + "hktm.fcgi", ebene: "rp_hktm", format: "image/png", zeit: "1803–1820", titel: "Tranchot-Karte", laender: ["rp", "sl"], credit: LVERMGEO() + ", Originale im Besitz der Kartenabteilung der Staatsbibliothek zu Berlin", lizenz: "dl-de/by-2-0"},
      uraufnahme: {basis: RP + "hkpk.fcgi", ebene: "rp_hkpk", format: "image/png", zeit: "1843–1878", titel: "Preußische Uraufnahme", laender: ["rp", "sl"], credit: LVERMGEO(), lizenz: "dl-de/by-2-0"},
      bayerisch: {basis: RP + "hkpb.fcgi", ebene: "rp_hkpb", format: "image/png", zeit: "1836–1841", titel: "Bayerische Uraufnahme der Pfalz", laender: ["rp", "sl"], credit: LVERMGEO() + ", Historische Karten: Bayerische Vermessungsverwaltung", lizenz: "dl-de/by-2-0"},
      tk25_1913: {basis: RP + "hktk25.fcgi", ebene: "rp_hktk25", extra: {TIME: "1913"}, format: "image/png", zeit: "1913", titel: "Topographische Karte 1:25.000 (1913)", laender: ["rp", "sl"], credit: LVERMGEO(), lizenz: "dl-de/by-2-0"},
      tk25_1953: {basis: RP + "hktk25.fcgi", ebene: "rp_hktk25", extra: {TIME: "1953"}, format: "image/png", zeit: "1953", titel: "Topographische Karte 1:25.000 (1953)", laender: ["rp", "sl"], credit: LVERMGEO(), lizenz: "dl-de/by-2-0"},
      dop: {basis: RP + "rp_dop20.fcgi", ebene: "rp_dop20", format: "image/jpeg", zeit: "aktuell", titel: "Luftbild heute", laender: ["rp"], credit: LVERMGEO(), lizenz: "dl-de/by-2-0"},
    },
    he: {
      dop: {basis: "https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows", ebene: "he_dop_rgb", format: "image/jpeg", zeit: "aktuell", titel: "Luftbild heute", laender: ["he"], credit: "Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG)", lizenz: "frei nutzbar (§ 24 HVGG)"},
    },
    bb: {schmettau: null}, be: {schmettau: null}, bw: {}, by: {}, ni: {}, mv: {}, sl: {}, sn: {}, th: {}, sh: {}, st: {}, hb: {}, hh: {hamburg1925: null, hamburg1960: null},
  };
  // Länderspezifische Zusatzkarten (eigener Schlüssel)
  const SCHMETTAU = {basis: "https://isk.geobasis-bb.de/mapproxy/schmettau/service/wms", ebene: "schmettau", format: "image/png", zeit: "1767–1787", titel: "Schmettausches Kartenwerk", laender: ["bb", "be"], credit: "© Staatsbibliothek zu Berlin – Preußischer Kulturbesitz (Digitales Schmettausches Kartenwerk, LGB Brandenburg)", lizenz: "dl-de/by-2-0"};
  const HAMBURG = (jahrgang, zeit) => ({basis: "https://geodienste.hamburg.de/HH_WMS_Historische_Karte_1_5000", ebene: "jahrgang_" + jahrgang, format: "image/png", zeit, titel: "Historische Karte 1:5.000", laender: ["hh"], mind: 0.6, credit: "Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV)", lizenz: "dl-de/by-2-0"});
  KARTEN_LAND.bb.schmettau = KARTEN_LAND.be.schmettau = SCHMETTAU;
  KARTEN_LAND.hh.hamburg1925 = HAMBURG("1925-1930", "1925–1930");
  KARTEN_LAND.hh.hamburg1960 = HAMBURG("1960-1970", "1960–1970");
  KARTEN.schmettau = SCHMETTAU; KARTEN.hamburg1925 = KARTEN_LAND.hh.hamburg1925; KARTEN.hamburg1960 = KARTEN_LAND.hh.hamburg1960;
  // Blätter aus Rheinland-Pfalz reichen ins Saarland; ob ein Ort draufliegt, entscheidet die Abdeckungsprüfung
  for (const k of ["tranchot", "uraufnahme", "bayerisch", "tk25_1913", "tk25_1953"]) KARTEN_LAND.sl[k] = KARTEN_LAND.rp[k];
  KARTEN.bayerisch = KARTEN_LAND.rp.bayerisch; KARTEN.tk25_1913 = KARTEN_LAND.rp.tk25_1913; KARTEN.tk25_1953 = KARTEN_LAND.rp.tk25_1953;
  // Weitere Länderdienste, am 22.12.2026 geprüft (Lizenz aus dem Dienst selbst, GetMap, CORS offen)
  const LGB = "© GeoBasis-DE/LGB, dl-de/by-2-0", LGL = `LGL-BW (${new Date().getFullYear()}) Datenlizenz Deutschland – Namensnennung – Version 2.0, www.lgl-bw.de`;
  const LGB_WMS = "https://isk.geobasis-bb.de/mapproxy/", LGL_WMS = "https://owsproxy.lgl-bw.de/owsproxy/ows/", BE_WMS = "https://gdi.berlin.de/services/wms/";
  const jahrJetzt = new Date().getFullYear(), BY = "dl-de/by-2-0", ZERO = "dl-de/zero-2-0";
  const luftbildHeute = (basis, ebene, credit, lizenz) => ({basis, ebene, format: "image/jpeg", zeit: "aktuell", titel: "Luftbild heute", credit, lizenz});
  const BVV = "Datenquelle: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de";
  // Schleswig-Holstein liefert erst ab etwa 9 m je Pixel ein Bild (sonst weiß): größere Vorschau, höchstens 8 km Breite.
  // Die Karten sind schwarz-weiß mit viel Papierweiß, deshalb die niedrige Schwelle bei der Abdeckung.
  const LVERM_SH = "© GeoBasis-DE/LVermGeo SH/CC BY 4.0";
  const SH_KARTE = (ebene, zeit, epoche, titel, text) => ({basis: "https://dienste.gdi-sh.de/WMS_SH_FD_Chronologen", ebene: String(ebene), format: "image/jpeg", zeit, epoche, titel, text,
    px: 1600, maxM: 8000, mind: 0.2, credit: LVERM_SH, lizenz: "CC BY 4.0"});
  const NEU = {
    bb: {
      messtisch: {basis: LGB_WMS + "dr25/service/wms", ebene: "dr25", format: "image/png", zeit: "1901–1945", titel: "Messtischblatt", credit: "© Staatsbibliothek zu Berlin – Preußischer Kulturbesitz, dl-de/by-2-0", lizenz: BY},
      tk10_1990: {basis: LGB_WMS + "dtk10_1986_2000_farbe/service/wms", ebene: "bb_dtk10_1986-2000_farbe", format: "image/png", zeit: "1986–2000", titel: "Topographische Karte 1:10.000", credit: LGB, lizenz: BY},
      dop: luftbildHeute(LGB_WMS + "dop20c/service/wms", "bebb_dop20c", LGB, BY),
    },
    be: {
      luftbild1928: {basis: BE_WMS + "luftbild_1928_04", ebene: "c_luftbilder_1928_04_raster", format: "image/jpeg", zeit: "1928", titel: "Luftbild 1928", credit: "Geoportal Berlin", lizenz: ZERO},
      luftbild1953: {basis: BE_WMS + "luftbild_1953_22", ebene: "c_luftbilder_1953_22_raster", format: "image/jpeg", zeit: "1953", titel: "Luftbild 1953", credit: "Geoportal Berlin", lizenz: ZERO},
      dop: luftbildHeute(BE_WMS + "truedop_2024", "truedop_2024", "Geoportal Berlin", ZERO),
    },
    he: {luftbild1960: {basis: "https://gds-srv.hessen.de/cgi-bin/hdop/he-hdop.ows", ebene: "he_hdop", format: "image/jpeg", zeit: "1952–1967", titel: "Luftbild der Nachkriegszeit",
      credit: "Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), Ausschnitt", lizenz: "frei nutzbar (§ 18 HVGG)"}},
    bw: {
      // Die Flurkarte ist eine feine Schwarz-Weiß-Zeichnung: kleiner Ausschnitt, größere Vorschau
      flurkarte: {basis: LGL_WMS + "WMS_LGL-BW_HIST_FKWue_25_K", ebene: "RDS.LY_HISTFK25_SWKOMBI", format: "image/png", zeit: "1818–1840", titel: "Württembergische Flurkarte 1:2.500", breiteM: 900, px: 1600, mind: 0.3, credit: LGL, lizenz: BY},
      gemarkung: {basis: LGL_WMS + "WMS_LGL-BW_HIST_GMKUeBad_10_K", ebene: "RDS.LY_HISTGEM_COL", format: "image/png", zeit: "um 1900", titel: "Badischer Gemarkungsplan 1:10.000", breiteM: 3000, mind: 0.7, credit: LGL, lizenz: BY},
      dop: luftbildHeute(LGL_WMS + "WMS_LGL-BW_ATKIS_DOP_20_C", "IMAGES_DOP_20_RGB", LGL, BY),
    },
    by: {dop: luftbildHeute("https://geoservices.bayern.de/od/wms/dop/v1/dop20", "by_dop20c", BVV, "CC BY 4.0")},
    ni: {dop: luftbildHeute("https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms", "ni_dop20", `LGLN (${jahrJetzt})`, "CC BY 4.0")},
    mv: {dop: luftbildHeute("https://www.geodaten-mv.de/dienste/adv_dop", "mv_dop", `© GeoBasis-DE/M-V ${jahrJetzt}`, "CC BY 4.0")},
    sl: {dop: luftbildHeute("https://geoportal.saarland.de/freewms/dop2023", "sl_dop20_rgb", `© GeoBasis DE/LVGL-SL (${jahrJetzt}), dl-de/by-2-0, www.lvgl.saarland.de`, BY)},
    // Diese drei Server weisen Rechenzentren ab, deshalb vom PC aus geprüft (22.12.2026).
    // Bremen: Bremerhaven hat eine eigene Ebene, beide zusammen brauchen über 20 s.
    // Eingebaut ist nur das heutige Luftbild: Für die historischen Luftbilder nennt der Datensatz trotz CC BY im Dienst Gebühren.
    hb: {dop: luftbildHeute("https://geodienste.bremen.de/wms_dop_lb", ort => ort.lat > 53.4 ? "dop10_2025_BHV" : "dop10_2025_HB", "Landesamt GeoInformation Bremen", "CC BY 4.0")},
    st: {dop: luftbildHeute("https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_DOP_WMS_OpenData/guest", "lsa_lvermgeo_dop20_2", `© GeoBasis-DE / LVermGeo ST ${jahrJetzt}, dl-de/by-2-0`, BY)},
    sh: {
      sh_1878: SH_KARTE(3, "1878–1880", "Um 1880", "Preußische Landesaufnahme", "Die Preußische Landesaufnahme entstand hier zwischen 1878 und 1880 im Maßstab 1:25.000. Sie zeigt Dörfer, Knicks, Wege und Gewässer aus der frühen Kaiserzeit."),
      sh_1902: SH_KARTE(2, "1902–1930", "Um 1915", "Messtischblatt", "Das Messtischblatt im Maßstab 1:25.000 aus den Jahren 1902 bis 1930 zeigt Wege, Häuser, Wald und Gewässer so, wie sie damals verzeichnet waren."),
      sh_1932: SH_KARTE(1, "1932–1950", "Um 1940", "Messtischblatt", "Diese Ausgabe des Messtischblatts im Maßstab 1:25.000 stammt aus den Jahren 1932 bis 1950."),
      sh_1953: SH_KARTE(0, "1953–1956", "Um 1955", "Topographische Karte 1:25.000", "Die Topographische Karte 1:25.000 aus den Jahren 1953 bis 1956 zeigt den Ort in der Zeit des Wiederaufbaus."),
      dop: luftbildHeute("https://dienste.gdi-sh.de/WMS_SH_DOP20col_OpenGBD", "sh_dop20_rgb", LVERM_SH, "CC BY 4.0"),
    },
    th: {dop: luftbildHeute("https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP", "th_dop", "© GDI-Th", "CC BY 4.0")},
    sn: {dop: luftbildHeute("https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest", "sn_dop_020", "GeoSN", BY)},
  };
  NEU.be.messtisch = NEU.bb.messtisch; NEU.be.tk10_1990 = NEU.bb.tk10_1990;
  NEU.mv.messtisch = NEU.bb.messtisch;   // Randblätter aus Brandenburg
  for (const [land, dienste] of Object.entries(NEU)) for (const [k, e] of Object.entries(dienste)) {
    e.laender = [...(e.laender || []), land]; KARTEN_LAND[land][k] = e; KARTEN[k] ||= e;
  }
  // Der passende Dienst für einen Schlüssel in einem Land (oder null)
  const dienst = (k, land) => {
    const e = KARTEN_LAND[land]?.[k] || KARTEN[k];
    return e && (e.laender === "alle" || e.laender.includes(land)) ? e : null;
  };
  const DOP_JAHRE = [[1970, 1972, 1975, 1968, 1965], [1998, 1997, 1999, 1996, 2000], [2010, 2009, 2011, 2008, 2012]];
  const VORSCHAU_PX = 640, DRUCK_PX = 2400;

  const THEMEN = [
    ["Gräber und Erinnerung", ["friedhof", "grab", "gedenk", "mahnmal"]],
    ["Kirchen und Kapellen", ["kirche", "kapelle", "kloster", "pfarr", "kreuz", "bildstock"]],
    ["Bahn und Straßen", ["bahn", "haltepunkt", "kleinbahn", "straße", "autobahn", "brücke", "trasse"]],
    ["Tagebau und Landschaft", ["tagebau", "bagger", "absetzer", "bandanlage", "rekultivierung", "forst", "wald", "streuobst", "landschaft", "terra nova", "sophienhöhe", "bandschleife"]],
    ["Burgen, Höfe und Häuser", ["burg", "schloss", "herrenhaus", "hof", "rittergut", "villa", "haus", "fachwerk"]],
    ["Wirtschaft und Arbeit", ["zucker", "fabrik", "mühle", "brauerei", "ziegelei", "industrie", "wasserwerk"]],
    ["Ortsteile und Ortsbild", ["ortsteil", "ortschaft", "dorf", "stadt", "siedlung", "gemeinde", "ortskern", "kulturlandschaftsbereich"]],
  ];
  const thema = (...texte) => {
    for (const t of texte) { const s = (t || "").toLowerCase(); for (const [n, w] of THEMEN) if (w.some(x => s.includes(x))) return n; }
    return "Weitere Funde";
  };
  const zahl = x => Math.round(+x).toLocaleString("de-DE");
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wortIn = (wort, text) => new RegExp(`(^|[^\\p{L}])${reEsc(wort)}($|[^\\p{L}])`, "u").test(text);

  function abstandKm(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180, dp = (lat2 - lat1) * r, dl = (lon2 - lon1) * r;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dl / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(a));
  }

  // --- Commons: Vorschau über Standardbreiten (andere Breiten liefert Wikimedia nicht aus) ---
  function md5(s) { // kleine MD5 für die Commons-Pfade (a/ab/Datei)
    const k = [], r = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
    const b = new TextEncoder().encode(s), n = ((b.length + 8 >> 6) + 1) * 16, w = new Uint32Array(n);
    for (let i = 0; i < b.length; i++) w[i >> 2] |= b[i] << (i % 4 * 8);
    w[b.length >> 2] |= 0x80 << (b.length % 4 * 8); w[n - 2] = b.length * 8;
    let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    for (let j = 0; j < n; j += 16) {
      let [A, B, C, D] = [a0, b0, c0, d0];
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = 7 * i % 16; }
        F = (F + A + k[i] + w[j + g]) >>> 0; A = D; D = C; C = B;
        const s2 = r[(i >> 4) * 4 + i % 4]; B = (B + ((F << s2) | (F >>> (32 - s2)))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return [a0, b0, c0, d0].map(x => [0, 8, 16, 24].map(s2 => ((x >>> s2) & 255).toString(16).padStart(2, "0")).join("")).join("");
  }
  function commonsThumb(datei, breite = 500) {
    const name = datei.replace(/ /g, "_"), h = md5(name), q = encodeURIComponent(name);
    const endung = /\.(svg|tiff?)$/i.test(name) ? ".png" : "";
    return `https://thumb.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${q}/${breite}px-${q}${endung}`;
  }

  // --- Karten: WMS-Ausschnitt um den Ort ---
  function bbox(lon, lat, breiteM) {
    const dLon = breiteM / (111320 * Math.cos(lat * Math.PI / 180)) / 2, dLat = breiteM / 110540 / 2;
    return [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map(x => x.toFixed(6)).join(",");
  }
  // Breite des Ausschnitts: fester Wert des Dienstes, sonst die des Ortes, begrenzt auf das, was der Dienst noch zeichnet
  const breiteVon = (e, ort) => e.breiteM || Math.min(ort.breiteM, e.maxM || Infinity);
  function wmsUrl(k, ort, px, format) {
    const e = k.startsWith("hist_dop:") ? {basis: WMS + "wms_nw_hist_dop", ebene: "nw_hist_dop_" + k.split(":")[1], format: "image/jpeg"} : dienst(k, ort.land);
    const p = new URLSearchParams({SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: typeof e.ebene === "function" ? e.ebene(ort) : e.ebene, STYLES: "", SRS: "EPSG:4326",
      BBOX: bbox(ort.lon, ort.lat, breiteVon(e, ort)), WIDTH: px, HEIGHT: px, FORMAT: format || e.format, ...(e.extra || {})});
    return e.basis + "?" + p;
  }
  // Fällt ein Kartendienst ganz aus, läuft jede Abfrage ins Leere. Nach drei Fehlern ohne ein einziges Bild lassen wir ihn für diesen Ort aus.
  const stoerung = new Map(), AUSFALL = 3, WARTEN = 40000;
  const ausgefallen = host => stoerung.get(host) >= AUSFALL;
  // Anteil der Pixel mit Inhalt (außerhalb eines Kartenblatts liefert der Dienst Weiß oder nichts)
  function abdeckung(url, zweiter) {
    const host = new URL(url, location.href).host;
    if (ausgefallen(host)) return Promise.resolve(0);
    return new Promise(antwort => {
      const fertig = x => { clearTimeout(uhr); antwort(x); };
      const fehler = () => {
        clearTimeout(uhr); img.onload = img.onerror = null;
        if (stoerung.get(host) !== -1) stoerung.set(host, (stoerung.get(host) || 0) + 1);
        zweiter || ausgefallen(host) ? antwort(0) : setTimeout(() => abdeckung(url, true).then(antwort), 2500); // kurze Störung: einmal nachfragen
      };
      const uhr = setTimeout(() => { fehler(); img.src = ""; }, WARTEN);
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => {
        stoerung.set(host, -1); // antwortet
        try {
          const c = document.createElement("canvas"); c.width = 48; c.height = 48;
          const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 48, 48); x.drawImage(img, 0, 0, 48, 48);
          const d = x.getImageData(0, 0, 48, 48).data; let n = 0;
          for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) < 250) n++;
          fertig(n / (48 * 48));
        } catch { fertig(0); }
      };
      img.onerror = fehler;
      img.src = url;
    });
  }

  // --- Datenabfragen über den Werkstatt-Server ---
  let SERVER = "";
  async function holen(url, art = "json", versuche = 3) {
    for (let versuch = 0; versuch < versuche; versuch++) {
      const r = await fetch(SERVER, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({holen: url})}).catch(() => null);
      if (r?.ok) return art === "json" ? r.json() : r.text();
      if (r && r.status !== 429 && r.status < 500) throw new Error("Abfrage abgelehnt: " + r.status);
      if (versuch < versuche - 1) await new Promise(w => setTimeout(w, 1500 * (versuch + 1)));
    }
    throw new Error("Quelle nicht erreichbar");
  }
  const sparql = q => holen("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q)).then(d => d.results.bindings);
  const wert = (b, k) => b[k]?.value || "";

  // --- Quellen ---
  // Volkszählungen seit 1871, fester Auszug je Land (werkzeug/einwohner_bauen.py)
  async function volkszaehlungen(ort) {
    const d = await fetch(`einwohner/${ort.land}.json`).then(r => r.ok ? r.json() : null).catch(() => null);
    const reihe = (d?.orte[ort.q] || []).map((n, i) => [String(d.jahre[i]), n]).filter(x => x[1]);
    if (reihe.length < 4) return [];
    const [von, bis] = [reihe[0], reihe.at(-1)], mal = bis[1] / von[1];
    const vergleich = mal >= 1.9 && mal < 2.1 ? "Das sind rund doppelt so viele." : mal >= 1.9 ? `Das ist rund das ${mal.toFixed(1).replace(".", ",").replace(",0", "")}-Fache.`
      : mal > 1.05 ? `Das sind ${Math.round((mal - 1) * 100)} Prozent mehr.` : mal < 0.95 ? `Das sind ${Math.round((1 - mal) * 100)} Prozent weniger.` : "Die Zahl ist fast gleich geblieben.";
    return [{typ: "zahlen", thema: "Steckbrief", etikett: "Verlauf", titel: `Einwohner ${von[0]} bis ${bis[0]}`, reihe,
      text: `${von[0]} lebten hier ${zahl(von[1])} Menschen, ${bis[0]} waren es ${zahl(bis[1])}. ${vergleich} Alle Zahlen gelten für das Gemeindegebiet von 2019, auch die alten.`,
      quelle: "Roesel (2022): German Local Population Database (GPOP), doi.org/10.1515/jbnst-2022-0046", lizenz: "CC BY 4.0, Auswahl und Darstellung: Unmapped", link: "https://doi.org/10.1515/jbnst-2022-0046"}];
  }

  async function steckbrief(ort) {
    const zaehlungen = volkszaehlungen(ort), w = {};
    for (const b of await sparql(`SELECT ?prop ?wert ?zeit ?wertL ?einheit WHERE {
  VALUES ?prop { wdt:P1082 wdt:P2046 wdt:P2044 wdt:P281 wdt:P439 wdt:P131 wdt:P625 wdt:P94 }
  BIND(IRI(REPLACE(STR(?prop),"prop/direct","prop")) AS ?pp) BIND(IRI(REPLACE(STR(?prop),"prop/direct","prop/statement")) AS ?ps)
  wd:${ort.q} ?pp ?s. ?s ?ps ?wert; wikibase:rank ?rang.
  FILTER(?rang != wikibase:DeprecatedRank) FILTER NOT EXISTS { ?s pq:P582 ?ende }
  OPTIONAL { ?s pq:P585 ?zeit } OPTIONAL { ?wert rdfs:label ?wertL FILTER(LANG(?wertL)="de") }
  OPTIONAL { ?s psv:P2046/wikibase:quantityUnit ?einheit } }`))
      (w[wert(b, "prop").split("/").pop()] ||= []).push([wert(b, "wert"), wert(b, "zeit"), wert(b, "wertL"), wert(b, "einheit").split("/").pop()]);
    const zeilen = [], link = "https://www.wikidata.org/wiki/" + ort.q, funde = [];
    const reihe = [...new Map((w.P1082 || []).filter(x => x[1]).map(x => [x[1].slice(0, 4), Math.round(+x[0])])).entries()].sort();
    if (reihe.length) zeilen.push(["Einwohner", `${zahl(reihe.at(-1)[1])} (Stand ${reihe.at(-1)[0]})`]);
    // Manche Flächen stehen in Wikidata in Hektar oder Quadratmetern
    const jeKm2 = {Q712226: 1, Q35852: 100, Q25343: 1e6};
    const fl = (w.P2046 || []).filter(x => jeKm2[x[3]]).map(x => x[0] / jeKm2[x[3]]).sort((a, b) => a - b).at(-1);
    if (fl) { zeilen.push(["Fläche", fl.toFixed(2).replace(".", ",") + " km²"]); if (reihe.length) zeilen.push(["Einwohner je km²", zahl(reihe.at(-1)[1] / fl)]); }
    if (w.P2044) zeilen.push(["Höhe", zahl(w.P2044[0][0]) + " m über NHN"]);
    zeilen.push(["Lage", `${ort.lat.toFixed(4)}° N, ${ort.lon.toFixed(4)}° O`.replace(/\./g, ",")]);
    const kreise = [...new Set((w.P131 || []).map(x => x[2]).filter(Boolean))];
    if (kreise.length === 1) zeilen.push(["Gehört zu", kreise[0]]);
    if (w.P281) zeilen.push(["Postleitzahl", w.P281[0][0]]);
    if (w.P439) zeilen.push(["Gemeindeschlüssel", w.P439[0][0]]);
    funde.push({typ: "zahlen", thema: "Steckbrief", etikett: "Tabelle", titel: `${ort.name} in Zahlen`, tabelle: zeilen, quelle: "Wikidata", lizenz: "CC0 (Daten)", link});
    funde.push(...await zaehlungen);
    if (reihe.length > 5) {
      const hoch = reihe.reduce((a, b) => b[1] > a[1] ? b : a);
      funde.push({typ: "zahlen", thema: "Steckbrief", etikett: "Verlauf", titel: `Einwohner ${reihe[0][0]} bis ${reihe.at(-1)[0]}`, reihe,
        text: `Höchststand ${zahl(hoch[1])} im Jahr ${hoch[0]}.`, quelle: "Wikidata (amtliche Fortschreibung)", lizenz: "CC0 (Daten)", link});
    }
    if (w.P94) {
      const datei = decodeURIComponent(w.P94[0][0].split("/").pop());
      funde.push({typ: "foto", thema: "Steckbrief", etikett: "Wappen", titel: `Wappen von ${ort.name}`, vorschau: commonsThumb(datei, 250), commons: datei, quelle: "Wikimedia Commons", link});
    }
    return funde;
  }

  async function wikidata(ort) {
    const um = `SERVICE wikibase:around { ?%v wdt:P625 ?k. bd:serviceParam wikibase:center "Point(${ort.lon} ${ort.lat})"^^geo:wktLiteral; wikibase:radius "${ort.radius}". }`;
    const [orte, personen] = await Promise.all([
      sparql(`SELECT ?i ?l ?d ?bild ?k (SAMPLE(?tl) AS ?typ) WHERE { ${um.replace("%v", "i")}
  ?i wdt:P18 ?bild. ?i rdfs:label ?l FILTER(LANG(?l)="de") OPTIONAL { ?i schema:description ?d FILTER(LANG(?d)="de") }
  OPTIONAL { ?i wdt:P31 ?t. ?t rdfs:label ?tl FILTER(LANG(?tl)="de") } } GROUP BY ?i ?l ?d ?bild ?k LIMIT 200`),
      sparql(`SELECT ?p ?l ?d ?geb ?ort ?bild WHERE { ${um.replace("%v", "o")}
  ?p wdt:P19 ?o. ?p rdfs:label ?l FILTER(LANG(?l)="de") ?o rdfs:label ?ort FILTER(LANG(?ort)="de")
  OPTIONAL { ?p wdt:P569 ?geb } OPTIONAL { ?p schema:description ?d FILTER(LANG(?d)="de") } OPTIONAL { ?p wdt:P18 ?bild } } LIMIT 400`),
    ]);
    const funde = [], gesehen = new Set();
    for (const b of orte) {
      const [lon, lat] = wert(b, "k").match(/[-\d.]+/g).map(Number);
      if (abstandKm(ort.lat, ort.lon, lat, lon) > ort.fotoRadius || gesehen.has(b.i.value)) continue;
      gesehen.add(b.i.value);
      const datei = decodeURIComponent(wert(b, "bild").split("/").pop()), typ = wert(b, "typ");
      funde.push({typ: "foto", thema: thema(typ, wert(b, "l"), wert(b, "d")), etikett: typ || "Foto", titel: wert(b, "l"), text: wert(b, "d"),
        vorschau: commonsThumb(datei), commons: datei, quelle: "Wikidata / Wikimedia Commons", link: b.i.value});
    }
    const namen = [ort.name, ...ort.teile];
    for (const b of personen) {
      // Nur Menschen aus dem Ort selbst, nicht aus Nachbarorten im Umkreis
      if (gesehen.has(b.p.value) || !namen.some(n => wortIn(n, wert(b, "ort")))) continue;
      gesehen.add(b.p.value);
      const jahr = wert(b, "geb").slice(0, 4), f = {typ: "kopf", thema: "Menschen aus dem Ort", etikett: jahr ? "geboren " + jahr : "Mensch",
        titel: wert(b, "l"), jahr, text: `${wert(b, "d")} (geboren in ${wert(b, "ort")})`.trim(), quelle: "Wikidata", lizenz: "CC0 (Daten)", link: b.p.value};
      if (b.bild) { const datei = decodeURIComponent(b.bild.value.split("/").pop()); f.vorschau = commonsThumb(datei); f.commons = datei; }
      funde.push(f);
    }
    return funde;
  }

  // fehlt: Ist KuLaDig abgeschaltet (zum Beispiel vom LVR über die Feiertage), merkt sich der Ort das und holt die Geschichten später nach
  async function kuladig(ort) {
    const funde = new Map(); let fehler = 0;
    await Promise.all([ort.name, ...ort.teile.slice(0, 15)].map(async name => {
      const d = await holen("https://www.kuladig.de/api/public/Objekt?Suchtext=" + encodeURIComponent(name), "json", 2).catch(() => { fehler++; return {}; });
      for (const e of d.Ergebnis || []) {
        const k = e.Punktkoordinate?.coordinates;
        if (!k || abstandKm(ort.lat, ort.lon, k[1], k[0]) > ort.fotoRadius || funde.has(e.Id)) continue;
        funde.set(e.Id, {typ: "geschichte", thema: thema(e.Name, e.Beschreibung), etikett: "Kulturlandschaft", titel: e.Name,
          text: (e.Beschreibung || "").slice(0, 600), quelle: "KuLaDig (LVR)", lizenz: "Text: Unmapped, Fakten nach KuLaDig (LVR)",
          link: "https://www.kuladig.de/Objektansicht/" + e.Id, kuladig: e.Id});
      }
    }));
    return Object.assign([...funde.values()], {fehlt: fehler > 0});
  }

  const DDB = "https://api.deutsche-digitale-bibliothek.de";
  async function luftbilder(ort, melden) {
    if (ort.land !== "nw") return []; // Hansa-Luftbilder liegen im Landesarchiv NRW; sonst träfen gleichnamige NRW-Orte
    const namen = [ort.name, ...ort.teile];
    const q = `(${namen.map(n => `"${n}"`).join(" OR ")}) AND (Luftbild OR Schrägluftbild OR Hansa)`;
    const docs = (await holen(`${DDB}/2/search/index/search/select?` + new URLSearchParams({q, rows: 150, fl: "id,title,provider_fct"}))).response.docs;
    const passend = docs.filter(x => {
      const titel = (x.title || [""])[0], anbieter = (x.provider_fct || []).join(" ");
      return namen.some(n => new RegExp(`^${reEsc(n)}(\\b|[^\\p{L}])`, "u").test(titel)) && /Landesarchiv|Archive in NRW/.test(anbieter);
    }).slice(0, 60);
    const funde = [];
    let n = 0;
    for (let i = 0; i < passend.length; i += 6) {
      await Promise.all(passend.slice(i, i + 6).map(async x => {
        try {
          const v = (await holen(`${DDB}/2/items/${x.id}/view`)).item;
          const viewer = v.viewers?.viewer?.[0]?.url;
          if (!viewer) return;
          const mets = decodeURIComponent(viewer.split("tx_dlf%5Bid%5D=").pop());
          const xml = await holen(mets, "text");
          const iiif = [...xml.matchAll(/xlink:href="([^"]+\.jp2)"/g)].map(m => m[1]).find(h => h.includes("/iiif/"));
          if (!iiif) return;
          const sub = v.subtitle || "", schraeg = sub.includes("RW 0229"), signatur = (sub.match(/RW \d+, \d+/) || [""])[0];
          const lizenz = (v.license?.resource || "").match(/licenses\/([a-z-]+)\/([\d.]+)/);
          funde.push({typ: "luftbild", thema: "Von oben: Luftbilder", etikett: schraeg ? "Schrägaufnahme" : "Senkrechtaufnahme",
            titel: ((x.title || [""])[0]).replace(/,\s*Gauß-Krüger.*/, ""), jahr: (sub.match(/(1[89]\d\d|20\d\d)/) || [""])[0],
            text: schraeg ? "Schräg aus dem Flugzeug fotografiert, zeigt Gebäude und Landschaft wie ein Besucher von oben."
              : "Senkrecht von oben, Teil eines Luftbildplans: Felder, Wege und Häuser wie auf einer Karte.",
            vorschau: iiif + "/full/480,/0/default.jpg", druck: iiif + `/full/${DRUCK_PX},/0/default.jpg`,
            quelle: `Hansa Luftbild, Landesarchiv NRW, ${signatur}`.replace(/, $/, ""),
            lizenz: lizenz ? `CC ${lizenz[1].toUpperCase()} ${lizenz[2]}` : "gemeinfrei", link: v.origin || ""});
        } catch { /* einzelne Ausfälle überspringen */ }
      }));
      n += 6; melden?.(`Luftbilder im Landesarchiv: ${funde.length} gefunden`);
    }
    return funde;
  }


  // --- Deutsche Fotothek (über die Deutsche Digitale Bibliothek): historische Fotos, nur mit freier Lizenz ---
  // Bilder liegen auf fotothek.slub-dresden.de nach festem Muster aus der Kennung (geprüft 20.12.2026).
  // Nur Sachsen, damit gleichnamige Orte anderswo nicht vermischt werden.
  const FREI = /creativecommons\.org\/(licenses\/by(-sa)?\/|publicdomain\/(zero|mark)\/)/;
  const lizenzName = u => { const m = u.match(/licenses\/([a-z-]+)\/([\d.]+)/); return m ? `CC ${m[1].toUpperCase()} ${m[2]}` : /zero/.test(u) ? "CC0" : "gemeinfrei"; };
  async function fotothek(ort) {
    if (ort.land !== "sn") return [];
    const namen = [ort.name, ...ort.teile.slice(0, 10)];
    const q = `(${namen.map(n => `"${n}"`).join(" OR ")}) AND (Fotografie OR Ansicht OR Luftbild)`;
    const d = (await holen(`${DDB}/2/search/index/search/select?` + new URLSearchParams({q, rows: 120, fl: "id,title,place_fct,license,affiliate_fct,provider_fct",
      fq: "license:(*creativecommons* OR *publicdomain*)"}))).response.docs;
    const passend = d.filter(x => (x.provider_fct || []).includes("Deutsche Fotothek") && FREI.test((x.license || [""])[0])
      && (x.place_fct || []).some(p => namen.includes(p))).slice(0, 40);
    const funde = [];
    for (let i = 0; i < passend.length; i += 8) {
      await Promise.all(passend.slice(i, i + 8).map(async x => {
        try {
          const v = (await holen(`${DDB}/2/items/${x.id}/view`)).item;
          const m = (v.identifier || "").match(/(df_[a-z]+_(\d+))$/); if (!m) return;
          const katalog = m[1].replace(/^df_/, "").replace(/_\d+$/, ""), nr = m[2];
          const bild = `https://fotothek.slub-dresden.de/mids/df/${katalog}/${nr.slice(0, -3)}000/${m[1]}.jpg`;
          const urheber = (x.affiliate_fct || []).filter(a => /^[^,]+, [^,]+$/.test(a))[0];
          funde.push({typ: "foto", thema: "Alte Fotografien", etikett: "Archivfoto", titel: (v.title || x.title[0]).replace(/\s*:\s*/, ": ").slice(0, 120), jahr: "",
            bild, druck: bild, bildlink: v.origin || "", link: v.origin || "",
            quelle: "Deutsche Fotothek, SLUB Dresden" + (urheber ? `, Foto: ${urheber}` : ""), lizenz: lizenzName(x.license[0])});
        } catch { /* einzelne Ausfälle überspringen */ }
      }));
    }
    return funde;
  }

  // --- Straßennamen: Herkunft aus Wikidata (benannt nach) und OpenStreetMap (name:etymology:wikidata) ---
  async function strassenOsm(ort, r) {
    const q = `[out:json][timeout:20];way(around:${r},${ort.lat},${ort.lon})["highway"]["name"]["name:etymology:wikidata"];out tags 400;`;
    // Die öffentlichen Overpass-Server fallen gelegentlich aus: jeder bekommt einen Versuch
    for (const host of ["https://overpass.private.coffee", "https://overpass-api.de"]) {
      const o = await holen(`${host}/api/interpreter?data=` + encodeURIComponent(q), "json", 1).catch(() => null);
      if (o?.elements) return o.elements.map(e => [e.tags.name, (e.tags["name:etymology:wikidata"] || "").split(";").map(x => x.trim()).filter(x => /^Q\d+$/.test(x))]);
    }
    return [];
  }
  async function strassenWikidata(ort, r) {
    const b = await sparql(`SELECT DISTINCT ?s ?sl ?i WHERE {
  SERVICE wikibase:around { ?s wdt:P625 ?c. bd:serviceParam wikibase:center "Point(${ort.lon} ${ort.lat})"^^geo:wktLiteral; wikibase:radius "${r / 1000}". }
  ?s wdt:P138 ?i; wdt:P31 ?art; rdfs:label ?sl. FILTER(LANG(?sl)="de")
  VALUES ?art { wd:Q79007 wd:Q174782 wd:Q34442 wd:Q83620 wd:Q54114 wd:Q1251403 wd:Q3352369 } } LIMIT 600`);
    const je = new Map();
    for (const x of b) { const n = wert(x, "sl").replace(/ \([^)]*\)$/, "").replace(new RegExp(`, ${reEsc(ort.name)}$`), ""); je.set(n, (je.get(n) || new Set()).add(wert(x, "i").split("/").pop())); }
    return [...je].map(([n, ids]) => [n, [...ids]]);
  }
  const strassenArtikel = s => /(stra(ß|ss)e|gasse|allee|brücke|chaussee|promenade|zeile)$/i.test(s) ? `Die ${s}` : /(platz|weg|ring|markt|damm|steig|stieg|pfad|graben|park|wall|hof|berg)$/i.test(s) ? `Der ${s}` : /ufer$/i.test(s) ? `Das ${s}` : `„${s}“`;
  async function strassennamen(ort) {
    const r = Math.min(4, Math.max(1.5, +ort.radius / 2)) * 1000;
    const [osm, wd] = await Promise.all([strassenOsm(ort, r), strassenWikidata(ort, r).catch(() => null)]);
    if (!osm.length && !wd) throw new Error("Keine Quelle für Straßennamen erreichbar");
    const nach = new Map(), ausOsm = new Set();
    for (const [n, ids] of wd || []) if (ids.length === 1) nach.set(n, ids[0]);
    for (const [n, ids] of osm) if (ids.length === 1 && !nach.has(n)) { nach.set(n, ids[0]); ausOsm.add(n); }
    if (!nach.size) return [];
    const ids = [...new Set(nach.values())].slice(0, 200);
    const info = {};
    for (const b of await sparql(`SELECT ?i ?l ?d ?mensch ?geb ?tod WHERE { VALUES ?i { ${ids.map(i => "wd:" + i).join(" ")} }
  ?i rdfs:label ?l FILTER(LANG(?l)="de") OPTIONAL { ?i schema:description ?d FILTER(LANG(?d)="de") }
  OPTIONAL { ?i wdt:P31 ?mensch FILTER(?mensch = wd:Q5) } OPTIONAL { ?i wdt:P569 ?geb } OPTIONAL { ?i wdt:P570 ?tod } }`))
      info[wert(b, "i").split("/").pop()] = {l: wert(b, "l"), d: wert(b, "d"), mensch: !!b.mensch, geb: wert(b, "geb").slice(0, 4), tod: wert(b, "tod").slice(0, 4)};
    const funde = [];
    // Menschen zuerst: Sie geben der Straße die besten Geschichten
    const liste = [...nach.entries()].filter(([, q2]) => info[q2] && !/^(Norden|Süden|Osten|Westen)$/.test(info[q2].l)).sort((a, b) => (info[b[1]].mensch - info[a[1]].mensch) || a[0].localeCompare(b[0], "de"));
    for (const [strasse, q2] of liste.slice(0, 60)) {
      const i = info[q2], jahre = i.geb ? ` (${i.geb}${i.tod ? "–" + i.tod : ""})` : "";
      // Nur Fakten aus den Quellen, kurze feste Satzmuster
      const text = i.mensch ? `${strassenArtikel(strasse)} ist nach ${i.l}${jahre} benannt${i.d ? ": " + i.d.replace(/\s*\(\d{3,4}\s*[-–]\s*\d{3,4}\)\s*$/, "").replace(/^./, c => c.toUpperCase()) + "." : "."}`
        : `Der Name ${strasse} geht zurück auf „${i.l}“${i.d ? " (" + i.d + ")" : ""}.`;
      funde.push({typ: "geschichte", thema: "Straßennamen und ihre Herkunft", etikett: i.mensch ? "Namensgeber" : "Namensherkunft", titel: strasse, text,
        ...(ausOsm.has(strasse) ? {quelle: "OpenStreetMap-Mitwirkende (name:etymology), Wikidata", lizenz: "ODbL (Zuordnung), CC0 (Daten)"} : {quelle: "Wikidata", lizenz: "CC0"}), link: "https://www.wikidata.org/wiki/" + q2});
    }
    return funde;
  }

  // --- Wikipedia: Abschnitte zum Ort; Text wird vom Server neu formuliert (CC BY-SA, keine wörtliche Übernahme) ---
  const WIKI_ABSCHNITTE = [["Geschichte", "Geschichte"], ["Name", "Der Ortsname"], ["Namensherkunft", "Der Ortsname"], ["Etymologie", "Der Ortsname"],
    ["Geographie", "Lage und Landschaft"], ["Geografie", "Lage und Landschaft"], ["Wirtschaft", "Wirtschaft und Arbeit"], ["Religion", "Glaube und Kirchen"], ["Sehenswürdigkeiten", "Was es zu sehen gibt"], ["Kultur und Sehenswürdigkeiten", "Was es zu sehen gibt"]];
  const WIKI_KAPITEL = 8; // höchstens so viele Unterkapitel der Ortsgeschichte
  async function wikipedia(ort) {
    const t = (await sparql(`SELECT ?a WHERE { ?a schema:about wd:${ort.q}; schema:isPartOf <https://de.wikipedia.org/> }`))[0];
    if (!t) return [];
    const titel = decodeURIComponent(wert(t, "a").split("/wiki/").pop()), seite = "https://de.wikipedia.org/wiki/" + wert(t, "a").split("/wiki/").pop();
    const d = await holen("https://de.wikipedia.org/w/api.php?" + new URLSearchParams({action: "query", format: "json", prop: "extracts", explaintext: 1, exsectionformat: "wiki", redirects: 1, titles: titel.replace(/_/g, " ")}));
    const text = Object.values(d.query?.pages || {})[0]?.extract || "";
    // Nur an Hauptüberschriften teilen: Viele Abschnitte beginnen direkt mit einer Unterüberschrift und wären sonst leer
    const teile = text.split(/\n(?=== [^=\n]+ ==\n)/), funde = [], schon = new Set();
    const glatt = s => s.replace(/\n=+ [^\n]+ =+(?=\n)/g, "\n").replace(/\s+/g, " ").trim();
    const kurz = s => s.length <= 1200 ? s : s.slice(0, s.lastIndexOf(". ", 1200) + 1) || s.slice(0, 1200);
    const dazu = (thema, titel, inhalt, id) => funde.push({typ: "geschichte", thema, etikett: "Wikipedia", titel, text: kurz(inhalt),
      wiki: `w2:${ort.q}:${id}`, quelle: "Wikipedia", lizenz: "Text: Unmapped, Fakten nach Wikipedia (CC BY-SA 4.0)", link: seite});
    for (const tl of teile) {
      const m = tl.match(/^== ([^=\n]+) ==\n([\s\S]*)$/); if (!m) continue;
      const hit = WIKI_ABSCHNITTE.find(([k]) => m[1].trim().startsWith(k)); if (!hit || schon.has(hit[1])) continue;
      schon.add(hit[1]);
      const kennung = hit[0].replace(/[^\w]/g, "");
      if (hit[1] !== "Geschichte") { const inhalt = glatt("\n" + m[2]); if (inhalt.length >= 80) dazu("Der Ort im Überblick", `${hit[1]}: ${ort.name}`, inhalt, kennung); continue; }
      // Die Ortsgeschichte kapitelweise, damit auch die neuere Zeit vorkommt
      const kapitel = ("\n" + m[2]).split(/\n(?==== [^=\n]+ ===\n)/).map((k, i) => {
        const u = k.match(/^=== ([^=\n]+) ===\n([\s\S]*)$/); return {i, titel: u ? u[1].trim() : ort.name, inhalt: glatt("\n" + (u ? u[2] : k))};
      }).filter(k => k.inhalt.length >= 120 && !/^(eingemeindung|einwohner|bevölkerung|literatur|wappen|konfessionsstatistik)/i.test(k.titel));
      const auswahl = kapitel.length > WIKI_KAPITEL ? Array.from({length: WIKI_KAPITEL}, (_, i) => kapitel[Math.round(i * (kapitel.length - 1) / (WIKI_KAPITEL - 1))]) : kapitel;
      for (const k of auswahl) dazu("Geschichte des Ortes", `Geschichte: ${k.titel}`, k.inhalt, kennung + k.i);
    }
    return funde;
  }

  // Bildlizenzen über die Commons-API. Ohne geklärte Lizenz kommt ein Foto nicht in die Kiste.
  async function lizenzen(dateien) {
    const out = {}, liste = [...new Set(dateien)];
    const pakete = Array.from({length: Math.ceil(liste.length / 40)}, (_, i) => liste.slice(i * 40, i * 40 + 40));
    const naechstes = async () => { for (let paket; (paket = pakete.shift());) {
      const titel = paket.map(d => "File:" + d).join("|");
      const d = await holen("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({action: "query", format: "json", prop: "imageinfo",
        iiprop: "extmetadata", iiextmetadatafilter: "Artist|LicenseShortName", titles: titel})).catch(() => null);
      const norm = Object.fromEntries((d?.query?.normalized || []).map(n => [n.to, n.from]));
      for (const s of Object.values(d?.query?.pages || {})) {
        const m = s.imageinfo?.[0]?.extmetadata; if (!m?.LicenseShortName) continue;
        const urheber = (m.Artist?.value || "unbekannt").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "unbekannt";
        const name = (norm[s.title] || s.title).replace(/^File:/, "");
        out[name] = out[name.replace(/_/g, " ")] = {urheber, lizenz: m.LicenseShortName.value};
      }
    }};
    await Promise.all([naechstes(), naechstes(), naechstes()]);
    return out;
  }

  async function karten(ort) {
    const ergebnis = {};
    await Promise.all(Object.keys(KARTEN).filter(k => dienst(k, ort.land)).map(async k => {
      const e = dienst(k, ort.land);
      if (await abdeckung(wmsUrl(k, ort, e.maxM ? e.px : VORSCHAU_PX)) >= (e.mind || 0.9)) ergebnis[k] = 1;
    }));
    if (ort.land === "nw") for (const jahre of DOP_JAHRE) for (const j of jahre) {
      if (await abdeckung(wmsUrl("hist_dop:" + j, ort, VORSCHAU_PX)) >= 0.95) { ergebnis["hist_dop:" + j] = 1; break; }
    }
    const out = {};
    for (const k of Object.keys(ergebnis)) {
      const jahr = k.split(":")[1], e = dienst(k, ort.land) || {};
      out[k] = {bild: wmsUrl(k, ort, e.px || VORSCHAU_PX), druck: wmsUrl(k, ort, DRUCK_PX, "image/jpeg"), zeit: jahr || e.zeit, titel: jahr ? "Luftbilder" : e.titel, ...((e.breiteM || breiteVon(e, ort) !== ort.breiteM) && {breiteM: breiteVon(e, ort)}), ...(e.text && {epoche: e.epoche, text: e.text}),
        credit: jahr ? (+jahr < 1970 ? "Geobasis NRW, Hansa Luftbild AG, Landesarchiv NRW, RW 0230" : "Geobasis NRW") : e.credit,
        lizenz: jahr ? (+jahr < 1970 ? "dl-de/by-2-0" : "dl-de/zero-2-0") : e.lizenz};
    }
    if (ort.land === "by") Object.assign(out, await blaetterBayern(ort).catch(e => { console.warn("Kartenblätter Bayern", e); return {}; }));
    if (ort.land === "ni") Object.assign(out, await luftbildNiedersachsen(ort));
    Object.assign(out, await reichskarte(ort).catch(e => { console.warn("Reichskarte", e); return {}; }));
    Object.assign(out, await kartenforum(ort).catch(e => { console.warn("Kartenforum", e); return {}; }));
    return nachAlter(out);
  }

  // Die Karte von heute gibt es für jeden Ort. Fehlt sie, oder ist ein Kartendienst ausgefallen, ist der Ort noch nicht vollständig
  const kartenFehlen = K => !K.heute || [...stoerung.values()].some(n => n >= AUSFALL);

  // Von alt nach neu; was keine Jahreszahl hat ("aktuell"), kommt zuletzt, die Karte von heute ganz am Ende
  function nachAlter(out) {
    const alter = k => k === "heute" ? 9999 : +(out[k].zeit.match(/\d{4}/) || [9998])[0];
    return Object.fromEntries(Object.keys(out).sort((x, y) => alter(x) - alter(y)).map(k => [k, out[k]]));
  }

  // --- Niedersachsen: ältestes freies Luftbild. Beflogen wurde je Jahr nur ein Teil des Landes, bis 2011 war jeder Ort dran. ---
  // Die alten Karten des Landes sind kostenpflichtig und fehlen deshalb.
  async function luftbildNiedersachsen(ort) {
    const bild = (j, px) => "https://opendata.lgln.niedersachsen.de/doorman/noauth/doph_wms?" + new URLSearchParams({SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap",
      LAYERS: `ni_dop${j === 2005 ? 40 : 20}h_rgb_${j}`, STYLES: "", SRS: "EPSG:4326", BBOX: bbox(ort.lon, ort.lat, ort.breiteM), WIDTH: px, HEIGHT: px, FORMAT: "image/jpeg"});
    const jahre = [2005, 2008, 2009, 2010, 2011, 2012], deckt = await Promise.all(jahre.map(j => abdeckung(bild(j, VORSCHAU_PX))));
    const jahr = jahre.find((j, i) => deckt[i] >= 0.97);
    return jahr ? {luftbild_frueher: {bild: bild(jahr, VORSCHAU_PX), druck: bild(jahr, DRUCK_PX), zeit: String(jahr), titel: "Luftbild", epoche: String(jahr),
      text: `Senkrecht von oben aufgenommen im Jahr ${jahr}.`, credit: `LGLN (${new Date().getFullYear()})`, lizenz: "CC BY 4.0"}} : {};
  }

  // --- Bayern: Ausgaben der Topographischen Karte 1:25.000 aus drei Zeiten ---
  // Das Amt bietet die Blätter nur als PDF an. Unser Server schneidet den Ausschnitt heraus (werkstatt-server/src/karte.js),
  // karten-by.json sagt, welches Blatt wo liegt und aus welchem Jahr es stammt: [West, Süd, Ost, Nord, Jahr, Jahr, Jahr]
  async function blaetterBayern(ort) {
    const blaetter = await fetch("karten-by.json").then(r => r.json()), wunschM = Math.min(7000, ort.breiteM), out = {};
    const mLon = 111320 * Math.cos(ort.lat * Math.PI / 180), mLat = 110540;
    // Welche Blätter einer Epoche liegen im Ausschnitt, und wie viel davon bedecken sie?
    const blick = (i, lat, lon, breiteM) => {
      const [w, s, o, n] = bbox(lon, lat, breiteM).split(",").map(Number);
      const teile = blaetter.map(b => ({jahr: b[4 + i], anteil: Math.max(0, Math.min(o, b[2]) - Math.max(w, b[0])) * Math.max(0, Math.min(n, b[3]) - Math.max(s, b[1])) / ((o - w) * (n - s))})).filter(t => t.jahr && t.anteil > 0.002);
      return {lat, lon, breiteM, teile, deckt: teile.reduce((summe, t) => summe + t.anteil, 0)};
    };
    // An der Landesgrenze endet das Kartenwerk: dann rückt der Ausschnitt ein Stück ins Land oder wird kleiner
    const wege = [0, 0.1, 0.2, 0.3, 0.38], schritte = wege.flatMap(x => wege.flatMap(y => [[x, y], [-x, y], [x, -y], [-x, -y]])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    const suchen = i => {
      for (const klein of [1, 0.8, 0.6]) for (const [x, y] of schritte) {
        const b = blick(i, ort.lat + y * wunschM * klein / mLat, ort.lon + x * wunschM * klein / mLon, Math.round(wunschM * klein));
        if (b.deckt >= 0.985) return b;
      }
    };
    await Promise.all([0, 1, 2].map(async i => {
      const b = suchen(i); if (!b) return;
      const {teile, breiteM} = b, verschoben = b.lat !== ort.lat || b.lon !== ort.lon;
      const jahre = teile.map(t => t.jahr), von = Math.min(...jahre), bis = Math.max(...jahre), zeit = von === bis ? String(von) : `${von}–${bis}`;
      const url = px => new URL(`/karte/by/${i}?` + new URLSearchParams({lat: b.lat.toFixed(4), lon: b.lon.toFixed(4), m: breiteM, px}), SERVER).href;
      if (await abdeckung(url(VORSCHAU_PX)) < 0.5) return;
      out["by_tk25_" + i] = {bild: url(VORSCHAU_PX), druck: url(DRUCK_PX), zeit, titel: "Topographische Karte 1:25.000", epoche: zeit, ...((verschoben || breiteM !== ort.breiteM) && {breiteM}),
        text: `Die Topographische Karte 1:25.000 in ${von === bis ? `der Ausgabe von ${von}` : `Ausgaben von ${von} bis ${bis}, zusammengesetzt aus ${teile.length} Blättern`}. Sie zeigt Straßen, Häuser, Wald und Gewässer so, wie sie damals verzeichnet waren.`,
        link: "https://geodaten.bayern.de/opengeodata/", credit: BVV, lizenz: "CC BY 4.0"};
    }));
    // Luftbild kurz nach 2000: Beflogen wird jedes Jahr nur ein Teil des Landes. Am besten ist ein Jahrgang, der den Ort
    // ganz zeigt, sonst liegen alle vier übereinander (der älteste oben). Zusammen decken sie ganz Bayern ab.
    const ebene = j => `by_dop_${j}_h`, jahre = [2003, 2004, 2005, 2006];
    const bild = (ebenen, px) => "https://geoservices.bayern.de/od/wms/histdop/v1/histdop?" + new URLSearchParams({SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: ebenen, STYLES: "", SRS: "EPSG:4326",
      BBOX: bbox(ort.lon, ort.lat, ort.breiteM), WIDTH: px, HEIGHT: px, FORMAT: "image/jpeg"});
    const deckt = await Promise.all(jahre.map(j => abdeckung(bild(ebene(j), VORSCHAU_PX)))), ganz = jahre.find((j, i) => deckt[i] >= 0.97);
    const ebenen = ganz ? ebene(ganz) : [...jahre].reverse().map(ebene).join(",");
    if (ganz || await abdeckung(bild(ebenen, VORSCHAU_PX)) >= 0.9) {
      const zeit = ganz ? String(ganz) : "2003–2006";
      out.luftbild2003 = {bild: bild(ebenen, VORSCHAU_PX), druck: bild(ebenen, DRUCK_PX), zeit, titel: "Luftbild", epoche: zeit,
        text: ganz ? `Senkrecht von oben aufgenommen im Jahr ${ganz}.` : "Senkrecht von oben aufgenommen bei Bildflügen zwischen 2003 und 2006.", credit: BVV, lizenz: "CC BY 4.0"};
    }
    return out;
  }

  // --- Karte des Deutschen Reiches 1:100.000: amtliche Karte für ganz Deutschland, gemeinfrei ---
  // Zwei Bibliotheken stellen die gescannten Blätter frei bereit. karten-reich.json (werkzeug/karten_reich_bauen.py) sagt,
  // wo auf dem Scan der Kartenrahmen liegt: [West, Süd, Breite°, Höhe°, Jahr, Bibliothek, Bild, 8 Ecken in Prozent].
  // B: Unser Server holt nur den Ausschnitt um den Ort und merkt ihn sich (werkstatt-server/src/reichskarte.js).
  // S: Saarland. Dort liegen die Ausschnitte fertig in reich/<Ort>-<Jahr>.jpg (werkzeug/karten_saarland_bauen.py).
  const REICH_CREDIT = {
    B: "Earth Sciences & Map Library, University of California, Berkeley",
    S: "Central Library of Geography and Environmental Protection, Institute of Geography and Spatial Organization PAS",
  };
  const REICH_LINK = {B: "https://digicoll.lib.berkeley.edu/record/112508", S: "https://rcin.org.pl"};
  // Ausschnitt auf einem Blatt: Liegt der Ort nahe am Blattrand, rückt der Ausschnitt nach innen. rand = wie nah der Ort dann am Bildrand steht (0,5 = Mitte)
  function reichAusschnitt(ort, [w, s, dl, db, , , , ecken], wunschM) {
    const breite = dl * 111320 * Math.cos((s + db / 2) * Math.PI / 180), hoehe = db * 111240;
    const u = (ort.lon - w) / dl, v = (s + db - ort.lat) / db; if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const bu = wunschM / breite, bv = wunschM / hoehe, luft = 0.004, klemm = (x, b) => Math.min(1 - luft - b / 2, Math.max(luft + b / 2, x));
    const mu = klemm(u, bu), mv = klemm(v, bv), rand = 0.5 - Math.max(Math.abs(mu - u) / bu, Math.abs(mv - v) / bv);
    const punkt = (a, b) => [0, 1].map(i => (1 - a) * (1 - b) * ecken[i] + a * (1 - b) * ecken[2 + i] + a * b * ecken[4 + i] + (1 - a) * b * ecken[6 + i]);
    const [x, y] = punkt(mu, mv), pb = bu * (ecken[2] - ecken[0] + ecken[4] - ecken[6]) / 2, ph = bv * (ecken[7] - ecken[1] + ecken[5] - ecken[3]) / 2;
    return {rand, region: [x - pb / 2, y - ph / 2, pb, ph].map(z => z.toFixed(2)).join(",")};
  }
  async function reichskarte(ort) {
    const breiteM = 9000, alle = await fetch("karten-reich.json").then(r => r.json());
    const da = alle.filter(b => b[5] !== "S" || ort.land === "sl").map(b => ({jahr: b[4], quelle: b[5], bild: b[6], ...reichAusschnitt(ort, b, breiteM)})).filter(b => b.rand > 0.03).sort((x, y) => x.jahr - y.jahr);
    const gut = da.filter(b => b.rand >= 0.12), liste = gut.length ? gut : da.slice(0, 1), wahl = [];
    for (const b of [liste[0], liste.at(-1)]) {
      if (!b || wahl.some(w => Math.abs(w.jahr - b.jahr) < 8)) continue;
      b.url = px => b.quelle === "S" ? new URL(`reich/${ort.slug}-${b.jahr}.jpg`, location.origin + location.pathname).href : new URL(`/karte/reich/${b.quelle}/${b.bild}/${b.region}/${px}`, SERVER).href;
      if (await abdeckung(b.url(VORSCHAU_PX)) >= 0.5) wahl.push(b);
    }
    return Object.fromEntries(wahl.map(b => ["reich" + b.jahr, {bild: b.url(VORSCHAU_PX), druck: b.url(DRUCK_PX), zeit: String(b.jahr), titel: "Karte des Deutschen Reiches 1:100.000", epoche: String(b.jahr), breiteM,
      text: `Die amtliche Karte des Deutschen Reiches im Maßstab 1:100.000, mit dem Stand von ${b.jahr}. Sie zeigt den Ort mit seiner Umgebung: Nachbarorte, Straßen, Bahnlinien, Wald und Gewässer.`,
      link: REICH_LINK[b.quelle], credit: REICH_CREDIT[b.quelle], lizenz: "gemeinfrei"}]));
  }

  // --- Virtuelles Kartenforum der SLUB Dresden: einzelne georeferenzierte Blätter aus ganz Deutschland ---
  // Frei (CC BY-SA 4.0) sind laut Dienst nur Karten von vor 1900, jüngere sind gesperrt.
  const SLUB_ART = {mtb: "Messtischblatt", mb: "Sächsisches Meilenblatt", ae: "Äquidistantenkarte von Sachsen", tk: "Topographische Karte"};
  function imVieleck(x, y, r) {
    let drin = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) drin = !drin;
    return drin;
  }
  // Größter Ausschnitt, der ganz auf dem Blatt liegt und den Ort noch in der Mitte des Bildes hat
  function ausschnitt(ort, ring, wunschM) {
    const mitte = [0, 1].map(i => (Math.min(...ring.map(p => p[i])) + Math.max(...ring.map(p => p[i]))) / 2);
    const mLon = 111320 * Math.cos(ort.lat * Math.PI / 180), mLat = 110540;
    const weg = [(mitte[0] - ort.lon) * mLon, (mitte[1] - ort.lat) * mLat], lang = Math.hypot(...weg) || 1;
    const passt = (lon, lat, b) => [-0.5, 0, 0.5].every(i => [-0.5, 0, 0.5].every(j => imVieleck(lon + i * b / mLon, lat + j * b / mLat, ring)));
    const schraeg = [0, 0.1, 0.2, 0.3, 0.4].map(v => b => { const s = Math.min(v * b, lang) / lang; return [weg[0] * s, weg[1] * s]; });
    // Liegt der Ort am Blattrand oder in der Blattecke, nur so weit wie nötig in jede Richtung aufs Blatt rücken
    const kante = [0, 0.1, 0.2, 0.3, 0.4, 0.5], einzeln = kante.flatMap(x => kante.map(y => [x, y])).sort((p, q) => Math.max(...p) - Math.max(...q) || p[0] + p[1] - q[0] - q[1])
      .map(([x, y]) => b => [Math.sign(weg[0]) * x * b, Math.sign(weg[1]) * y * b]);
    // Erst möglichst mittig, auch wenn der Ausschnitt dafür kleiner wird. Sonst darf der Ort an den Rand rücken: Ein großer
    // Ausschnitt mit dem Ort am Rand zeigt mehr als ein winziger. Erst danach (kleine Stadtpläne) wird es enger.
    for (const [klein, wege] of [[wunschM * 0.45, schraeg.slice(0, 3)], [wunschM * 0.6, einzeln], [600, schraeg]])
      for (let b = wunschM; b >= Math.max(600, klein); b *= 0.88) for (const w of wege) {
        const [x, y] = w(b), lon = ort.lon + x / mLon, lat = ort.lat + y / mLat;
        if (passt(lon, lat, b)) return {lon, lat, breiteM: Math.round(b)};
      }
    return null;
  }
  function slubAngaben(s) {
    const lang = s.title_long || s.title, zahlen = lang.match(/(vor|um|nach|ca\.)?\s*(1[4-8]\d\d)(?:\s*[-–]\s*1[4-8]\d\d)?\s*$/i);
    const jahr = zahlen?.[2] || s.time_published.slice(0, 4), vor = (zahlen?.[1] || "").replace("ca.", "um").toLowerCase();
    const m = lang.match(/1:\s?([\d .]+\d)/), massstab = m ? +m[1].replace(/\D/g, "") : s.map_scale;
    const name = s.map_type === "tkx" ? (massstab === 20000 ? "Elbstromkarte " : "Topographische Karte ") + s.title : SLUB_ART[s.map_type] ? `${SLUB_ART[s.map_type]} ${s.map_type === "mb" ? "" : (s.title || "").replace(/^(Section|Sektion|Karte von)\s+/, "")}`.trim()
      : lang.replace(/^\s*[\d,./]+\s*:\s*/, "").replace(/,?\s*(ca\. )?1:\s?[\d .]+.*$/, "").split(/,| : | \/ |\[/)[0].trim();
    return {jahr, wann: vor ? `${vor} ${jahr}` : jahr, massstab, name: (name.length < 10 ? lang : name).slice(0, 80), hand: /handzeichnung/i.test(lang)};
  }
  async function kartenforum(ort) {
    const frage = {size: 60, _source: ["map_type", "map_scale", "title", "title_long", "time_published", "geometry", "type"], query: {bool: {filter: [
      {range: {time_period_end: {lt: "1900-01-01"}}}, {term: {has_georeference: true}},
      {geo_shape: {geometry: {relation: "intersects", shape: {type: "point", coordinates: [ort.lon, ort.lat]}}}}]}}};
    const d = await holen("https://search.kartenforum.slub-dresden.de/vk20/_search?source_content_type=application/json&source=" + encodeURIComponent(JSON.stringify(frage)));
    const blaetter = [];
    for (const h of d.hits?.hits || []) {
      const s = h._source, nr = (h._id.match(/id-(\d+)$/) || [])[1], g = s.geometry;
      if (!nr || nr === "10010562" || s.type !== "single_sheet" || !g || /ansicht|fiktiv|entwurf/i.test(s.title_long || "")) continue; // 10010562: schräger Scan mit Messkeil
      const a = slubAngaben(s); if (a.massstab > 100000 || +a.jahr >= 1900) continue;
      const ring = (g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(p => p[0])).find(r => imVieleck(ort.lon, ort.lat, r)); if (!ring) continue;
      const breiteKm = (Math.max(...ring.map(p => p[0])) - Math.min(...ring.map(p => p[0]))) * 70;
      if (!a.massstab && breiteKm > 40) continue; // Länderkarten ohne Maßstab zeigen den Ort nur als Punkt
      const bild = ausschnitt(ort, ring, a.massstab === 100000 ? Math.max(10000, ort.breiteM) : ort.breiteM); if (!bild) continue;
      blaetter.push({nr, ...a, bild, fein: a.massstab || breiteKm * 1000});
    }
    // Genaue Karten zuerst; aus derselben Zeit nur ein Stadtplan und ein Umgebungsblatt
    blaetter.sort((x, y) => x.fein - y.fein);
    const wahl = [];
    for (const b of blaetter) {
      if (wahl.length >= 7) break;
      const plan = b.fein <= 10000;
      if (wahl.some(w => Math.abs(w.jahr - b.jahr) < 12 && (w.fein <= 10000) === plan)) continue;
      const url = (px, format) => `https://wms.kartenforum.slub-dresden.de/map/${b.nr}?` + new URLSearchParams({SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetMap", LAYERS: "MS", STYLES: "",
        SRS: "EPSG:4326", BBOX: bbox(b.bild.lon, b.bild.lat, b.bild.breiteM), WIDTH: px, HEIGHT: px, FORMAT: format});
      b.url = url(VORSCHAU_PX, "image/jpeg"); b.druck = url(DRUCK_PX, "image/jpeg");
      if (await abdeckung(b.url) < 0.6) continue;
      wahl.push(b);
    }
    return Object.fromEntries(wahl.map(b => ["slub" + b.nr, {bild: b.url, druck: b.druck, zeit: b.wann, titel: b.name, breiteM: b.bild.breiteM,
      epoche: b.wann.replace(/^./, c => c.toUpperCase()), link: `https://wms.kartenforum.slub-dresden.de/map/${b.nr}`,
      text: `${b.name}${b.hand ? ", von Hand gezeichnet" : ""}. Das Blatt ${b.wann === b.jahr ? "ist auf das Jahr " + b.jahr + " datiert" : "entstand " + b.wann}${b.massstab ? ` und hat den Maßstab 1:${zahl(b.massstab)}` : ""}.`,
      credit: "SLUB Dresden / Deutsche Fotothek, Virtuelles Kartenforum", lizenz: "CC BY-SA 4.0"}]));
  }

  // --- Ortsansichten von Michael Wening (Ober- und Niederbayern), feste Liste je Ort (werkzeug/wening_bauen.py) ---
  const WENING_BAND = {M: ["München", 1701], B: ["Burghausen", 1721], L: ["Landshut", 1723], S: ["Straubing", 1726]};
  async function wening(ort) {
    if (ort.land !== "by") return [];
    const alle = await fetch("wening.json").then(r => r.json()), basis = "https://geodaten.bayern.de/odd/m/3/daten/historischekarten/wening/daten/";
    return (alle[ort.slug] || []).map(([titel, blatt]) => {
      const [amt, jahr] = WENING_BAND[blatt[0]];
      return {typ: "foto", thema: "Alte Ansichten", etikett: "Kupferstich", titel, jahr: String(jahr),
        text: `Kupferstich von Michael Wening, dem Hofkupferstecher des bayerischen Kurfürsten Max Emanuel. Wening bereiste ab 1696 Ober- und Niederbayern und zeichnete Orte, Schlösser und Klöster. Das Blatt gehört zum Band über das Rentamt ${amt}, erschienen ${jahr}.`,
        bild: `${basis}vorschau/Wening_${blatt}.jpg`, druck: `${basis}Wening_${blatt}.jpg`, link: `${basis}Wening_${blatt}.jpg`, bildlink: `${basis}Wening_${blatt}.jpg`,
        quelle: BVV, lizenz: "CC BY 4.0"};
    });
  }

  // --- Farbansichten um 1895 (Photochrom-Drucke der Library of Congress), feste Liste je Ort ---
  const FARBWORT = [[/general view/i, "Gesamtansicht"], [/market ?place/i, "Marktplatz"], [/town ?hall|rathaus/i, "Rathaus"], [/cathedral/i, "Dom"], [/church/i, "Kirche"], [/castle|schloss/i, "Schloss"],
    [/harbou?r/i, "Hafen"], [/beach|strand/i, "Strand"], [/theat(re|er)/i, "Theater"], [/bridge/i, "Brücke"], [/station/i, "Bahnhof"], [/monument|memorial/i, "Denkmal"], [/museum/i, "Museum"]];
  async function farbansichten(ort) {
    const alle = await fetch("farbansichten.json").then(r => r.json());
    return (alle[ort.slug] || []).map(([titel, nr, pfad]) => {
      const wort = FARBWORT.find(([r]) => r.test(titel))?.[1], bild = `https://tile.loc.gov/storage-services/service/pnp/${pfad}v.jpg`;
      return {typ: "foto", thema: "Alte Fotografien", etikett: "Farbansicht", titel: `${wort || "Ansicht"} in Farbe`, jahr: "1890–1900",
        text: `Farbiger Photochromdruck aus den Jahren zwischen 1890 und 1900. Originaltitel: „${titel}“.`, bild, druck: bild, link: `https://www.loc.gov/item/${nr}/`, bildlink: `https://www.loc.gov/item/${nr}/`,
        quelle: "Library of Congress, Photochrom Print Collection", lizenz: "keine bekannten Rechte (gemeinfrei)"};
    });
  }

  // --- Denkmallisten der Länder: Kurztexte der Landesämter, Lizenz dl-de/by-2-0 bzw. ohne Bedingungen ---
  const satz = s => s.replace(/\[§[^\]]*\]|\s*\(a\)/g, "").replace(/\s+/g, " ").trim();
  function kuerzen(s, n = 520) {
    if (s.length <= n) return s;
    const t = s.slice(0, n), i = Math.max(t.lastIndexOf(". "), t.lastIndexOf("; "));
    return i > 200 ? t.slice(0, i).replace(/[;,.]$/, "") + "." : t.replace(/[\s,;]+\S*$/, "") + " …";
  }
  async function denkmaeler(ort) {
    const roh = [];
    if (ort.land === "bw") {
      const m = Math.min(5000, ort.breiteM), p = new URLSearchParams({SERVICE: "WMS", VERSION: "1.1.1", REQUEST: "GetFeatureInfo", LAYERS: "v_bau_kunstdenkmalpflege_kulturdenkmale", QUERY_LAYERS: "v_bau_kunstdenkmalpflege_kulturdenkmale",
        STYLES: "", SRS: "EPSG:4326", BBOX: bbox(ort.lon, ort.lat, m), WIDTH: 101, HEIGHT: 101, X: 50, Y: 50, FORMAT: "image/png", INFO_FORMAT: "application/json", FEATURE_COUNT: 300, buffer: 50, propertyName: "objektid,info"});
      const d = await holen(LGL_WMS + "WMS_LAD_Kulturdenkmale_Bau_Kunstdenkmalpflege?" + p);
      for (const f of d.features || []) roh.push({text: satz(f.properties.info || ""), quelle: "Landesamt für Denkmalpflege im Regierungspräsidium Stuttgart", lizenz: "dl-de/by-2-0, Text gekürzt", link: "https://www.denkmalpflege-bw.de"});
    } else if (ort.land === "rp") {
      // Der Dienst liefert gefilterte Abfragen derzeit leer, deshalb ein fester Auszug (werkzeug/denkmale_rp_bauen.py)
      const anfang = ort.name[0].toLowerCase().replace("ä", "a").replace("ö", "o").replace("ü", "u");
      const alle = await fetch(`denkmale-rp/${anfang}.json`).then(r => r.ok ? r.json() : {});
      for (const [text, wo] of alle[ort.name] || []) roh.push({text: satz(text), wo, quelle: "GDKE RLP, Denkmalliste", lizenz: "dl-de/by-2-0, Text gekürzt", link: "https://www.geoportal.rlp.de/spatial-objects/665"});
    } else if (ort.land === "bb") {
      const m = Math.min(4000, ort.fotoRadius * 1000), dLat = m / 110540, dLon = m / (111320 * Math.cos(ort.lat * Math.PI / 180));
      const box = [ort.lat - dLat, ort.lon - dLon, ort.lat + dLat, ort.lon + dLon].map(x => x.toFixed(5)).join(",");
      for (const art of ["Denkmal-mit-Flaechencharakter", "Baudenkmal-Punkt", "Baudenkmal-Polygon"]) {
        const d = await holen("https://gis-bldam-brandenburg.de/ows/baudenkmale?" + new URLSearchParams({SERVICE: "WFS", VERSION: "2.0.0", REQUEST: "GetFeature", TYPENAMES: art, COUNT: 200, SRSNAME: "EPSG:4326", BBOX: box + ",urn:ogc:def:crs:EPSG::4326", OUTPUTFORMAT: "application/json; subtype=geojson; charset=utf-8"})).catch(() => ({}));
        for (const f of d.features || []) { const e = f.properties; roh.push({text: satz(e.listentext || ""), wo: [e.ort, e.adresse].filter(Boolean).join(", "), zeit: (e.datierungen || "").replace(/^Datierung\s*/, ""), quelle: "© Denkmaldaten/BLDAM " + jahrJetzt, lizenz: "ohne Bedingungen nutzbar", link: "https://gis-bldam-brandenburg.de"}); }
      }
    }
    const gut = new Map();
    for (const r of roh) if (r.text.length >= 45 && !gut.has(r.text)) gut.set(r.text, r);
    // Die ausführlichsten Einträge und besondere Bauten zuerst, reine Wohnhäuser zuletzt
    const wertung = r => Math.min(600, r.text.length) - (/^(ehem\.? )?(wohn|miets?|doppel|geschäfts)/i.test(r.text) ? 350 : 0) + (/kirche|schloss|burg|rathaus|kloster|turm|mühle|bahnhof|synagoge|schule|fabrik|brücke/i.test(r.text.slice(0, 80)) ? 250 : 0);
    return [...gut.values()].sort((a, b) => wertung(b) - wertung(a)).slice(0, 40).map(r => {
      const gross = r.text.replace(/^./, c => c.toUpperCase()), name = r.wo && !/\d|stra(ß|ss)e|gasse|weg|platz|allee|^(am|an|auf|im|in|bei|zu|nördlich|südlich|östlich|westlich) /i.test(r.wo) ? r.wo : gross,
        titel = name.split(/[,;:(]| bestehend aus/)[0].slice(0, 70).trim();
      return {typ: "geschichte", thema: thema(titel, gross), etikett: "Denkmal", titel, jahr: (gross.match(/\b(1[0-9]\d\d)\b/) || [""])[0],
        text: kuerzen(gross) + (r.wo && !gross.includes(r.wo) ? ` (${r.wo}${r.zeit ? ", " + r.zeit : ""})` : ""), quelle: r.quelle, lizenz: r.lizenz, link: r.link};
    });
  }

  // Feste Kennung je Fund, damit eine gespeicherte Auswahl nach neuem Sammeln passt
  const fundId = f => md5(["typ", "thema", "titel", "jahr", "link", "vorschau"].map(k => f[k] || "").join("|")).slice(0, 10);

  // KuLaDig-Texte dürfen nicht wörtlich ins Buch: der Server lässt sie neu formulieren
  async function umschreiben(funde, melden) {
    // Kleine Pakete: Ist eine Antwort der KI unlesbar, fehlen nur wenige Texte, und die kommen in einer zweiten Runde einzeln dran
    const alle = funde.filter(f => f.kuladig || f.wiki);
    for (const paket of [4, 1]) {
      const offen = alle.filter(f => !f.eigenerText), teile = [];
      for (let i = 0; i < offen.length; i += paket) teile.push(offen.slice(i, i + paket));
      const naechstes = async () => {
        for (let teil; (teil = teile.shift());) {
          const r = await fetch(SERVER, {method: "POST", headers: {"Content-Type": "application/json"},
            body: JSON.stringify({umschreiben: teil.map(f => ({id: String(f.kuladig || f.wiki), titel: f.titel, text: f.text, quelle: f.wiki ? "wikipedia" : "kuladig"}))})}).catch(() => null);
          const d = r?.ok ? await r.json().catch(() => ({})) : {};
          for (const f of teil) { const id = String(f.kuladig || f.wiki); if (d.texte?.[id]) { f.text = d.texte[id]; f.eigenerText = true; } }
          melden?.(`Texte in eigenen Worten: ${alle.filter(f => f.eigenerText).length} von ${alle.length}`);
        }
      };
      await Promise.all([naechstes(), naechstes(), naechstes()]);
    }
  }

  const KULADIG = "Geschichten aus KuLaDig", KARTENDIENST = "Karten und Luftbilder"; // Texte für den Hinweis in der Werkstatt
  function ortAus([slug, name, lat, lon, km2, teile, q, land]) {
    const r = Math.sqrt((km2 || 30) / Math.PI);
    return {slug, name, lat, lon, q, land, teile: teile || [], radius: Math.min(12, Math.max(3, r)).toFixed(1),
      fotoRadius: Math.min(10, Math.max(2.5, r * 0.8)), breiteM: Math.round(Math.min(12000, Math.max(4400, r * 1000)))};
  }

  // Aus den Karten eines Ortes werden Funde für die Fundkiste
  function kartenFunde(K, ort) {
    const funde = [], name = ort.name;
    for (const k of Object.keys(K)) {
      if (k.startsWith("hist_dop") && funde.some(f => f.ebene === "hist_dop")) continue;
      const e = k.startsWith("hist_dop") ? "hist_dop" : k;
      funde.push({typ: "karte", thema: "Karten durch die Zeit", etikett: e === "hist_dop" ? "Luftbild-Reihe" : /^(dop$|luftbild)/.test(e) ? "Luftbild" : "Karte",
        titel: K[k].titel, jahr: e === "hist_dop" ? "1951–2024, Jahre je Ort lückenhaft" : K[k].zeit,
        text: K[k].text || `${K[k].titel} für ${name}, frei wählbarer Ausschnitt.`, quelle: /^(slub|reich)/.test(k) ? K[k].credit : K[k].credit.split(",")[0], lizenz: K[k].lizenz,
        link: K[k].link || K[k].bild.split("?")[0], ebene: e, bild: K[k].bild});
    }
    if (K.uraufnahme && ort.land === "nw") funde.push({typ: "karte", thema: "Karten durch die Zeit", etikett: "Karte", titel: "Straßen und Gebäude heute (ALKIS)", jahr: "aktuell",
      text: `Straßen und Gebäude heute (ALKIS) für ${name}, frei wählbarer Ausschnitt.`, quelle: "Geobasis NRW", lizenz: "dl-de/zero-2-0", link: "https://www.wms.nrw.de/", ebene: "alkis", bild: K.uraufnahme.bild});
    return funde;
  }

  // Was beim Sammeln fehlte (daten.fehlt), noch einmal holen. Ergänzt nur, vorhandene Funde und Karten bleiben. true = es kam etwas dazu oder ist erledigt
  async function nachholen(eintrag, daten, server) {
    SERVER = server; stoerung.clear();
    const ort = ortAus(eintrag), neu = [], rest = [];
    for (const was of daten.fehlt || []) {
      if (was === KULADIG) {
        const g = await kuladig(ort);
        if (g.fehlt) { rest.push(was); continue; }
        await umschreiben(g, () => {});
        neu.push(...g.filter(f => f.eigenerText).map(f => { delete f.kuladig; return f; }));
      } else {
        const K = await karten(ort), dazu = Object.fromEntries(Object.entries(K).filter(([k]) => !daten.karten[k]));
        if (kartenFehlen(K)) rest.push(was);
        neu.push(...kartenFunde(dazu, ort));
        daten.karten = nachAlter({...dazu, ...daten.karten});
        daten.titelkarte ||= Object.keys(daten.karten)[0] || null;
      }
    }
    const da = new Set(daten.funde.map(f => f.id)), dazu = neu.map(f => ({...f, id: fundId(f)})).filter(f => !da.has(f.id));
    daten.funde.push(...dazu);
    const erledigt = rest.length < daten.fehlt.length;
    if (rest.length) daten.fehlt = rest; else delete daten.fehlt;
    return erledigt || dazu.length > 0;
  }

  async function sammeln(eintrag, server, melden = () => {}) {
    SERVER = server; stoerung.clear();
    const ort = ortAus(eintrag), {slug, name} = ort;
    const funde = [];
    // Die Schritte laufen in mehreren Reihen gleichzeitig, das spart beim ersten Sammeln viel Wartezeit. Alles, was Wikidata
    // fragt, bleibt in einer Reihe: Der Dienst lässt nur wenige Abfragen auf einmal zu. Die Reihenfolge der Quellen bleibt fest.
    const schritt = async (text, f) => { melden(text); try { return await f(); } catch (e) { console.warn(text, e); return []; } finally { melden(text, true); } };
    const reihe = async schritte => { const out = []; for (const [text, f] of schritte) out.push(await schritt(text, f)); return out; };
    const nachWikidata = reihe([
      ["Zahlen und Wappen aus Wikidata", () => steckbrief(ort)],
      ["Bauwerke, Fotos und Menschen aus dem Ort", () => wikidata(ort)],
      ["Straßennamen und ihre Herkunft", () => strassennamen(ort)],
    ]);
    const nachKuladig = schritt("Geschichten aus KuLaDig", () => kuladig(ort));
    const nachArchiven = reihe([
      ["Luftbilder im Landesarchiv", () => luftbilder(ort, melden)],
      ["Alte Fotografien (Deutsche Fotothek)", () => fotothek(ort)],
    ]);
    const nachListen = reihe([
      ["Geschichte aus der Wikipedia", () => wikipedia(ort)],
      ["Farbansichten um 1895 (Library of Congress)", () => farbansichten(ort)],
      ["Ortsansichten von Michael Wening", () => wening(ort)],
      ["Denkmallisten der Länder", () => denkmaeler(ort)],
    ]);
    // Nur Funde aus Wikidata haben Bilder von Wikimedia Commons, nur KuLaDig und Wikipedia brauchen neue Texte
    const nachRechten = nachWikidata.then(r => schritt("Bildrechte prüfen", () => lizenzen(r.flat().filter(f => f.commons).map(f => f.commons))));
    const nachTexten = Promise.all([nachKuladig, nachListen]).then(([k, [w]]) => schritt("Texte in eigenen Worten", () => umschreiben([...k, ...w], melden)));
    melden("Alte Karten und Luftbilder prüfen");
    const K = await karten(ort);
    melden("Alte Karten und Luftbilder prüfen", true);
    funde.push(...kartenFunde(K, ort));
    const [zahlen, bauwerke, strassen] = await nachWikidata, kulturlandschaft = await nachKuladig;
    const [archivbilder, fotografien] = await nachArchiven, [wikitexte, farbig, stiche, denkmale] = await nachListen;
    funde.push(...zahlen, ...bauwerke, ...kulturlandschaft, ...archivbilder, ...fotografien, ...farbig, ...stiche, ...denkmale, ...strassen, ...wikitexte);
    const L = await nachRechten;
    await nachTexten;
    const fertig = [];
    for (const f of funde) {
      if (f.commons) {
        const l = L[f.commons] || L[f.commons.replace(/_/g, " ")];
        f.bildlink = "https://commons.wikimedia.org/wiki/File:" + f.commons.replace(/ /g, "_");
        if (l) { f.lizenz = `Foto: ${l.urheber}, ${l.lizenz}`; f.druck = f.vorschau.replace(/\/\d+px-/, "/1920px-"); }
        else if (f.typ === "kopf") { delete f.vorschau; delete f.bildlink; } // Mensch bleibt, nur ohne Bild
        else continue; // Foto ohne geklärte Lizenz: nicht anbieten
        delete f.commons;
      }
      if (f.vorschau) { f.bild = f.vorschau; delete f.vorschau; }
      f.id = fundId(f);
      fertig.push(f);
    }
    const geschichten = fertig.filter(f => !(f.kuladig || f.wiki) || f.eigenerText);
    geschichten.forEach(f => { delete f.kuladig; delete f.wiki; });
    const fehlt = [...(kulturlandschaft.fehlt ? [KULADIG] : []), ...(kartenFehlen(K) ? [KARTENDIENST] : [])];
    return {ort: name, slug, live: true, breiteM: ort.breiteM, zeitraum: ((k = Object.values(K).map(k => k.zeit).filter(z => /\d{4}/.test(z)).sort((a, b) => a.match(/\d{4}/)[0] - b.match(/\d{4}/)[0])[0]) => k ? `${(k.match(/^(vor|um) /) || [""])[0]}${k.match(/\d{4}/)[0]} – heute` : "Damals und heute")(),
      titelkarte: Object.keys(K).find(k => !/^(slub|reich|luftbild|hist_dop|dop$|heute$)/.test(k)) || Object.keys(K).find(k => k.startsWith("reich")) || Object.keys(K)[0] || null, karten: K, funde: geschichten, druck: [], ...(fehlt.length && {fehlt}), erstellt: new Date().toISOString().slice(0, 10)};
  }

  return {sammeln, nachholen, md5, abstandKm, karten, server: s => { SERVER = s; }, quellen: {fotothek, kartenforum, reichskarte, farbansichten, wening, denkmaeler, strassennamen, wikipedia}};
})();
