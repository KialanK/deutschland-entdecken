// Bereitet den BKG-Datensatz VG250-EW für den Browser auf. Aufruf: npm run daten
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { feature, neighbors } from 'topojson-client';
import { DATEN, ROH } from './pfade.mjs';

const BASIS = 'https://daten.gdz.bkg.bund.de/produkte/vg/vg250-ew_ebenen_1231/aktuell/';
const DATEI = 'vg250-ew_12-31.utm32s.shape.ebenen.zip';
const TOLERANZ_M = 20;
const FARBEN = 6;
const zip = join(ROH, DATEI);
const ebene = (n) => join(ROH, 'vg250-ew_ebenen_1231', n);

async function besorge() {
  mkdirSync(ROH, { recursive: true });
  if (!existsSync(zip)) {
    console.log(`Lade ${BASIS}${DATEI} (rund 65 MB) …`);
    try {
      const [a, b] = await Promise.all([fetch(BASIS + DATEI), fetch(`${BASIS}${DATEI}.md5`)]);
      if (!a.ok || !b.ok) throw new Error(`HTTP ${a.status}/${b.status}`);
      const inhalt = Buffer.from(await a.arrayBuffer());
      const soll = (await b.text()).trim().split(/\s/)[0];
      const ist = createHash('md5').update(inhalt).digest('hex');
      if (soll !== ist) throw new Error('Prüfsumme stimmt nicht');
      writeFileSync(zip, inhalt);
    } catch (e) {
      console.error(
        `\nDer Download hat nicht geklappt (${e.message}).\n` +
          `Bitte lade diese Datei selbst herunter:\n  ${BASIS}${DATEI}\nund lege sie genau hierhin:\n  ${zip}\n` +
          `Danach startest Du noch einmal: npm run daten`,
      );
      process.exit(1);
    }
  }
  if (!existsSync(ebene('VG250_GEM.shp'))) {
    // Das tar von Windows kann ZIP-Dateien entpacken.
    const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'bsdtar';
    execFileSync(tar, ['-xf', zip, '-C', ROH]);
  }
}

function mapshaper(...args) {
  const npx = join(process.execPath, '..', 'node_modules', 'npm', 'bin', 'npx-cli.js');
  return new Promise((ok, fehler) => {
    const p = spawn(process.execPath, [npx, '--yes', '-p', 'mapshaper@0.8.40', 'mapshaper-xl', '4gb', ...args], { stdio: 'inherit', cwd: ROH });
    p.on('error', fehler);
    p.on('exit', (code) => (code === 0 ? ok() : fehler(new Error(`mapshaper endete mit Code ${code}`))));
  });
}

const lies = (n) => JSON.parse(readFileSync(join(ROH, n), 'utf8'));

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
    properties: { ags: x.properties.AGS, name: x.properties.GEN, ...(istFrei(x) && { frei: 1 }) },
  }));
  return { type: 'Topology', transform: topo.transform, arcs, objects: { g: { type: 'GeometryCollection', geometries: g } } };
}

const istFrei = (x) => x.properties.BEZ === 'Gemeindefreies Gebiet';

/** Nachbarkreise bekommen verschiedene Farben (DSATUR), gleichmäßig über die Palette verteilt. */
function faerbe(geometrien) {
  const nb = neighbors(geometrien);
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

await besorge();
const felder = 'AGS,ARS,GEN,BEZ,EWZ,SDV_ARS,KRS';
await mapshaper(ebene('VG250_KRS.dbf'), 'encoding=utf8', '-filter', 'GF==4', '-o', 'krs.json', 'format=json', 'force');
await Promise.all([mapshaper(
  ebene('VG250_GEM.shp'), 'encoding=utf8', '-filter', 'GF==4', '-each', 'KRS=ARS.slice(0,5)', '-filter-fields', felder,
  '-rename-layers', 'gem',
  '-points', 'inner', '+', 'name=punkte', '-proj', 'wgs84', 'target=punkte',
  '-o', 'punkte.json', 'format=geojson', 'precision=0.00001', 'force', 'target=punkte',
  '-drop', 'target=punkte',
  '-simplify', 'dp', `interval=${TOLERANZ_M}`, 'keep-shapes', 'target=gem',
  '-proj', 'wgs84', 'target=gem',
  '-o', 'gem.topo.json', 'format=topojson', 'quantization=1000000', 'force', 'target=gem',
), mapshaper(
  ebene('VG250_GEM.shp'), 'encoding=utf8', '-filter', 'GF==4', '-each', 'KRS=ARS.slice(0,5)', '-dissolve', 'KRS',
  '-simplify', 'dp', 'interval=250', 'keep-shapes', '-filter-islands', 'min-area=400000m2', 'keep-shapes', '-proj', 'wgs84', '-rename-layers', 'k',
  '-o', 'kreise.topo.json', 'format=topojson', 'quantization=20000', 'force',
)]);

const gem = lies('gem.topo.json');
const uebersicht = lies('kreise.topo.json');
const krs = new Map(lies('krs.json').map((k) => [String(k.ARS).padStart(5, '0'), k]));
const punkt = new Map(lies('punkte.json').features.map((f) => [f.properties.AGS, f.geometry.coordinates]));

const nachKreis = Map.groupBy(gem.objects.gem.geometries, (g) => g.properties.KRS);
const geos = uebersicht.objects.k.geometries.sort((a, b) => a.properties.KRS.localeCompare(b.properties.KRS));
const farben = faerbe(geos);
rmSync(DATEN, { recursive: true, force: true });
mkdirSync(join(DATEN, 'gemeinden'), { recursive: true });

const kreise = [];
const suche = [];
for (const [i, geo] of geos.entries()) {
  const ars = geo.properties.KRS;
  const k = krs.get(ars);
  const teile = nachKreis.get(ars);
  const echte = teile.filter((g) => !istFrei(g));
  const sitz = echte.find((g) => g.properties.ARS === String(k.SDV_ARS).padStart(12, '0'));
  const ausloeser = sitz ?? echte.reduce((a, b) => (b.properties.EWZ > a.properties.EWZ ? b : a));
  const topo = teil(gem, teile);
  writeFileSync(join(DATEN, 'gemeinden', `${ars}.json`), JSON.stringify(topo));
  const b = feature(topo, topo.objects.g).features.map((f) => bboxVon(f.geometry));
  kreise.push({
    ags: ars, name: k.GEN, bez: k.BEZ, ausloeser: ausloeser.properties.AGS, sitzAusserhalb: !sitz,
    kreisfrei: /Kreisfreie Stadt|Stadtkreis/.test(k.BEZ), anzahl: echte.length, farbe: farben[i],
    bbox: [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))],
  });
  for (const g of echte) suche.push([g.properties.AGS, g.properties.GEN, ...punkt.get(g.properties.AGS)]);
  geo.properties = { ags: ars, farbe: farben[i] };
}
const stand = readFileSync(join(ROH, 'dokumentation', 'aktualitaet.txt'), 'utf8').trim();
writeFileSync(join(DATEN, 'kreise.json'), JSON.stringify({ stand, kreise, topologie: uebersicht }));
writeFileSync(join(DATEN, 'suche.json'), JSON.stringify(suche));
console.log(`Fertig: ${kreise.length} Kreise, ${suche.length} Gemeinden, Stand ${stand}.`);
