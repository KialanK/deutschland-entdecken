// Bereitet die amtlichen Grenzen von Deutschland, Österreich und der Schweiz für den Browser auf. Aufruf: npm run daten
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { feature, neighbors } from 'topojson-client';
import { DATEN } from './pfade.mjs';
import { AT, besorge, BKG, CH, LAENDER, mapshaper } from './quellen.mjs';

const TOLERANZ_M = 20;
const FARBEN = 6;
const lies = (...n) => JSON.parse(readFileSync(join(...n), 'utf8'));
const ORTE = lies(import.meta.dirname, 'hauptorte.json');

function bboxVon(geometrie) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const flach = geometrie.type === 'Polygon' ? [geometrie.coordinates] : geometrie.coordinates;
  for (const poly of flach)
    for (const [x, y] of poly[0]) {
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    }
  return b.map((x) => +x.toFixed(4));
}

/** Schneidet einen Kreis aus der gemeinsamen Topologie. Die Koordinaten bleiben identisch, also ohne Lücken. */
function teil(topo, geometrien) {
  const neu = new Map();
  const arcs = [];
  const um = (a) => {
    if (Array.isArray(a)) return a.map(um);
    const i = a < 0 ? ~a : a;
    if (!neu.has(i)) neu.set(i, arcs.push(topo.arcs[i]) - 1);
    return a < 0 ? ~neu.get(i) : neu.get(i);
  };
  const g = geometrien.map((x) => ({
    type: x.type,
    arcs: um(x.arcs),
    properties: { ags: x.properties.AGS, name: x.properties.GEN, ...(x.properties.FREI && { frei: 1 }) },
  }));
  return { type: 'Topology', transform: topo.transform, arcs, objects: { g: { type: 'GeometryCollection', geometries: g } } };
}

/** Nachbarkreise bekommen verschiedene Farben (DSATUR), gleichmäßig über die Palette verteilt. */
function faerbe(geometrien, zusatz) {
  const nb = neighbors(geometrien);
  for (const [i, j] of zusatz) { nb[i].push(j); nb[j].push(i); }
  const farbe = Array(geometrien.length).fill(-1);
  const anzahl = Array(FARBEN).fill(0);
  for (let n = 0; n < farbe.length; n++) {
    let wahl = -1, best = [-1, -1];
    farbe.forEach((f, i) => {
      if (f >= 0) return;
      const s = new Set(nb[i].map((j) => farbe[j]).filter((x) => x >= 0)).size;
      if (s > best[0] || (s === best[0] && nb[i].length > best[1])) { best = [s, nb[i].length]; wahl = i; }
    });
    const belegt = new Set(nb[wahl].map((j) => farbe[j]));
    const frei = anzahl.map((c, f) => [c, f]).filter(([, f]) => !belegt.has(f)).sort((a, b) => a[0] - b[0]);
    if (!frei.length) throw new Error('Zu wenige Farben');
    farbe[wahl] = frei[0][1];
    anzahl[farbe[wahl]]++;
  }
  return farbe;
}

/** Seen ohne Bezirk kommen zu dem Bezirk im selben Kanton, mit dem sie die längste Grenze teilen. */
function verteileSeen(topo) {
  const geos = topo.objects.gem.geometries;
  const bogen = (g) => new Set(g.arcs.flat(Infinity).map((a) => (a < 0 ? ~a : a)));
  const land = geos.filter((g) => !g.properties.SEE).map((g) => ({ g, b: bogen(g) }));
  for (const see of geos.filter((g) => g.properties.SEE)) {
    const b = bogen(see);
    const summe = new Map();
    for (const { g, b: andere } of land) {
      if (+g.properties.KRS.slice(1, 3) !== +see.properties.SEE) continue;
      for (const a of b) if (andere.has(a)) summe.set(g.properties.KRS, (summe.get(g.properties.KRS) ?? 0) + topo.arcs[a].slice(1).reduce((s, [x, y]) => s + Math.hypot(x, y), 0));
    }
    const krs = [...summe].sort((x, y) => y[1] - x[1])[0]?.[0];
    if (!krs) throw new Error(`Kein Bezirk am See ${see.properties.GEN}`);
    see.properties.AGS = krs + see.properties.AGS.slice(5);
    see.properties.KRS = krs;
  }
}

/** Nachbarn über die Staatsgrenze: Die Datensätze haben keine gemeinsamen Linien, also zählt der Abstand (rund 1,5 km). */
function staatsgrenzen(geos) {
  const Z = 0.02, zellen = new Map(), paare = new Set();
  geos.forEach((g, i) => {
    for (const [x, y] of g.punkte) {
      const k = `${Math.floor(x / Z)},${Math.floor(y / Z)}`;
      (zellen.get(k) ?? zellen.set(k, new Set()).get(k)).add(i);
    }
  });
  for (const [k, s] of zellen) {
    const [x, y] = k.split(',').map(Number);
    for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const j of zellen.get(`${x + u},${y + v}`) ?? [])
      for (const i of s) if (i < j && geos[i].land !== geos[j].land) paare.add(`${i},${j}`);
  }
  return [...paare].map((p) => p.split(',').map(Number));
}

// ---------- 1. Alle Länder auf dieselbe Form bringen ----------
await besorge();
await Promise.all([
  mapshaper(BKG, join(BKG, 'vg250-ew_ebenen_1231', 'VG250_KRS.dbf'), 'encoding=utf8', '-filter', 'GF==4', '-o', 'krs.json', 'format=json', 'force'),
  mapshaper(CH, join(CH, 'swissBOUNDARIES3D_TLM_BEZIRKSGEBIET.dbf'), 'encoding=utf8', '-o', 'bezirke.json', 'format=json', 'force'),
  ...Object.values(LAENDER).flatMap(({ ort, shp, felder, wgs84 }) => [
    mapshaper(ort, shp, 'encoding=utf8', ...felder,
      '-rename-layers', 'gem',
      '-points', 'inner', '+', 'name=punkte', ...wgs84, // gilt für beide Ebenen
      '-o', 'punkte.json', 'format=geojson', 'precision=0.00001', 'force', 'target=punkte',
      '-drop', 'target=punkte',
      '-simplify', 'dp', `interval=${TOLERANZ_M}`, 'keep-shapes', 'target=gem',
      '-o', 'gem.topo.json', 'format=topojson', 'quantization=1000000', 'force', 'target=gem'),
    mapshaper(ort, shp, 'encoding=utf8', ...felder, '-dissolve', 'KRS',
      '-simplify', 'dp', 'interval=250', 'keep-shapes', '-filter-islands', 'min-area=400000m2', 'keep-shapes', ...wgs84,
      '-o', 'kreise.json', 'format=geojson', 'precision=0.00001', 'force'),
  ]),
]);

// ---------- 2. Kreise und Bezirke beschreiben ----------
const einwohnerAt = new Map();
for (const z of readFileSync(join(AT, 'bevoelkerung_2026.csv'), 'utf8').split('\n')) {
  const [, , gkz, , zahl] = z.split(';');
  if (!gkz?.startsWith('GRGEMAKT-')) continue;
  const ags = gkz[9] === '9' ? 'AT90001' : `AT${gkz.slice(9)}`;
  einwohnerAt.set(ags, (einwohnerAt.get(ags) ?? 0) + +zahl);
}
const namenAt = new Map(readFileSync(join(AT, 'bezirke.csv'), 'utf8').trim().split('\n').slice(1).map((z) => { const m = z.match(/^[^,]*,(\d+),"?([^",]*)/); return [m[1], m[2]]; }));
const namenCh = new Map(lies(CH, 'bezirke.json').map((b) => [+b.BEZIRKSNUM, b.NAME]));
const krsDe = new Map(lies(BKG, 'krs.json').map((k) => [String(k.ARS).padStart(5, '0'), k]));
const ART_CH = { 2: 'Verwaltungskreis', 3: 'Wahlkreis', 17: 'Wahlkreis', 18: 'Region' };
const KANTONE = { 4: 'Uri', 6: 'Obwalden', 7: 'Nidwalden', 8: 'Glarus', 9: 'Zug', 12: 'Basel-Stadt', 16: 'Appenzell Innerrhoden', 24: 'Neuenburg', 25: 'Genf' };

const beschreibe = {
  de(krs, echte) {
    const k = krsDe.get(krs);
    const sitz = echte.find((g) => g.ARS === String(k.SDV_ARS).padStart(12, '0'));
    return { name: k.GEN, bez: k.BEZ, sitz, ersatz: sitz ? undefined : 'aussen', kreisfrei: /Kreisfreie Stadt|Stadtkreis/.test(k.BEZ) };
  },
  at(krs, echte) {
    const nr = krs.slice(2);
    if (echte.length === 1) return { name: echte[0].GEN, bez: nr === '900' ? 'Bundeshauptstadt' : 'Statutarstadt', sitz: echte[0], kreisfrei: true };
    const name = namenAt.get(nr).replace(/\(Land\)$| Land$/, '-Land');
    const aussen = ORTE.atAussen.includes(nr);
    const sitz = echte.find((g) => g.GEN === ORTE.at[nr]);
    if (!sitz && !aussen) throw new Error(`Hauptort von ${name} (${nr}) nicht gefunden: ${ORTE.at[nr]}`);
    return { name, bez: 'Bezirk', sitz, ersatz: aussen ? 'aussen' : undefined, kreisfrei: false };
  },
  ch(krs, echte) {
    const nr = +krs.slice(1), kanton = Math.floor(nr / 100), ganz = nr % 100 === 0;
    const ziel = ORTE.ch[nr];
    const sitz = echte.find((g) => +g.AGS.slice(5) === ziel);
    if (ziel && !sitz) throw new Error(`Hauptort von Bezirk ${nr} nicht gefunden: ${ziel}`);
    return { name: ganz ? KANTONE[kanton] : namenCh.get(nr), bez: ganz ? 'Kanton' : (ART_CH[kanton] ?? 'Bezirk'), sitz, ersatz: ziel ? undefined : 'ohne', kreisfrei: echte.length === 1 };
  },
};

rmSync(DATEN, { recursive: true, force: true });
mkdirSync(join(DATEN, 'gemeinden'), { recursive: true });
const kreise = [], suche = [], umrisse = [];
for (const [land, { ort }] of Object.entries(LAENDER)) {
  const gem = lies(ort, 'gem.topo.json');
  if (land === 'ch') verteileSeen(gem);
  const punkt = new Map(lies(ort, 'punkte.json').features.map((f) => [f.properties.AGS, f.geometry.coordinates]));
  if (land === 'at') for (const g of gem.objects.gem.geometries) g.properties.EWZ = einwohnerAt.get(g.properties.AGS) ?? (() => { throw new Error(`Keine Einwohnerzahl: ${g.properties.GEN}`); })();
  const nachKreis = Map.groupBy(gem.objects.gem.geometries, (g) => g.properties.KRS);
  const flaeche = new Map(lies(ort, 'kreise.json').features.map((f) => [f.properties.KRS, f.geometry]));
  for (const krs of [...nachKreis.keys()].sort()) {
    const teile = nachKreis.get(krs);
    const echte = teile.map((g) => g.properties).filter((g) => !g.FREI);
    const { sitz, ersatz, ...k } = beschreibe[land](krs, echte);
    const ausloeser = sitz ?? echte.reduce((a, b) => (+b.EWZ > +a.EWZ ? b : a));
    const topo = teil(gem, teile);
    writeFileSync(join(DATEN, 'gemeinden', `${krs}.json`), JSON.stringify(topo));
    const b = feature(topo, topo.objects.g).features.map((f) => bboxVon(f.geometry));
    kreise.push({
      ags: krs, name: k.name, bez: k.bez, ausloeser: ausloeser.AGS, ersatz,
      kreisfrei: k.kreisfrei, anzahl: echte.length, farbe: 0,
      bbox: [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))],
    });
    for (const g of echte) suche.push([g.AGS, g.GEN, ...punkt.get(g.AGS)]);
    umrisse.push({ type: 'Feature', properties: { ags: krs }, geometry: flaeche.get(krs) });
  }
}

// ---------- 3. Übersicht aller Kreise in einer Datei ----------
writeFileSync(join(BKG, 'umrisse.json'), JSON.stringify({ type: 'FeatureCollection', features: umrisse }));
await mapshaper(BKG, 'umrisse.json', '-rename-layers', 'k', '-o', 'uebersicht.topo.json', 'format=topojson', 'quantization=40000', 'force');
const uebersicht = lies(BKG, 'uebersicht.topo.json');
const geos = uebersicht.objects.k.geometries;
const punkte = feature(uebersicht, uebersicht.objects.k).features.map((f) => ({ land: f.properties.ags.replace(/^\d.*/, 'DE').slice(0, 1), punkte: f.geometry.coordinates.flat(f.geometry.type === 'Polygon' ? 1 : 2) }));
const farben = faerbe(geos, staatsgrenzen(punkte));
geos.forEach((g, i) => { kreise.find((k) => k.ags === g.properties.ags).farbe = g.properties.farbe = farben[i]; });

const stand = `${readFileSync(join(BKG, 'dokumentation', 'aktualitaet.txt'), 'utf8').trim()}, Österreich 2026-01-01, Schweiz 2027-01-01`;
writeFileSync(join(DATEN, 'kreise.json'), JSON.stringify({ stand, kreise, topologie: uebersicht }));
writeFileSync(join(DATEN, 'suche.json'), JSON.stringify(suche));
console.log(`Fertig: ${kreise.length} Kreise und Bezirke, ${suche.length} Gemeinden, Stand ${stand}.`);
