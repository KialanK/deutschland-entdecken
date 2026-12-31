// Vergleicht die aufbereiteten Daten mit den amtlichen Originalen. Aufruf: npm run daten:pruefen
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { feature } from 'topojson-client';
import { DATEN } from './pfade.mjs';
import { LAENDER, mapshaper } from './quellen.mjs';
import { enthaelt } from '../src/regeln/geometrie.ts';
import { DATEN_PUFFER, entdecke, landVon, leererFortschritt } from '../src/regeln/entdecken.ts';

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const fehler = [];
const pruefe = (ok, text) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${text}`); if (!ok) fehler.push(text); };
const SOLL = { de: ['Deutschland', 400, 10751, 32], at: ['Österreich', 94, 2092, 12], ch: ['Schweiz', 144, 2098, 6] };

const { kreise } = json(join(DATEN, 'kreise.json'));
const suche = json(join(DATEN, 'suche.json'));
const multi = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const kasten = (flaeche) => {
  const a = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of flaeche) for (const [x, y] of p[0]) { a[0] = Math.min(a[0], x); a[1] = Math.min(a[1], y); a[2] = Math.max(a[2], x); a[3] = Math.max(a[3], y); }
  return a;
};
const gemeinden = [];
for (const f of readdirSync(join(DATEN, 'gemeinden'))) {
  const t = json(join(DATEN, 'gemeinden', f));
  for (const x of feature(t, t.objects.g).features) gemeinden.push({ ...x.properties, krs: f.slice(0, 5), gemeindefrei: !!x.properties.frei, flaeche: multi(x.geometry) });
}
const nachAgs = new Map(gemeinden.map((g) => [g.ags, g]));
const nachKreis = Map.groupBy(gemeinden, (g) => g.krs);

for (const [land, [name, nKreise, nGemeinden, nErsatz]] of Object.entries(SOLL)) {
  const k = kreise.filter((x) => landVon(x.ags) === land);
  const g = gemeinden.filter((x) => landVon(x.ags) === land);
  const echt = g.filter((x) => !x.frei).length;
  pruefe(k.length === nKreise, `${name}: ${k.length} Kreise und Bezirke, davon ${k.filter((x) => x.kreisfrei).length} aus nur einer Gemeinde`);
  pruefe(echt === nGemeinden && k.reduce((s, x) => s + x.anzahl, 0) === nGemeinden, `${name}: ${echt} Gemeinden, dazu ${g.length - echt} Gebiete ohne Gemeinde`);
  pruefe(k.filter((x) => x.ersatz).length === nErsatz, `${name}: ${k.filter((x) => x.ersatz).length} ohne eigenen Hauptort, dort löst die größte Gemeinde aus`);
}
pruefe(suche.length === gemeinden.filter((g) => !g.frei).length, 'Alle Gemeinden sind in der Suche');
pruefe(nachAgs.size === gemeinden.length, 'Jeder Gemeindeschlüssel kommt genau einmal vor');
pruefe(gemeinden.every((g) => g.ags.slice(0, 5) === g.krs), 'Jeder Gemeindeschlüssel beginnt mit dem Schlüssel seines Kreises');
pruefe(kreise.every((k) => { const g = nachAgs.get(k.ausloeser); return g && !g.frei && g.krs === k.ags; }), 'Jeder Kreis hat genau eine auslösende Gemeinde, und sie liegt im Kreis');
pruefe(kreise.every((k) => !k.kreisfrei || k.anzahl === 1), 'Kreisfreie Städte bestehen aus genau einer Gemeinde');
pruefe(suche.every(([ags, , lon, lat]) => enthaelt(nachAgs.get(ags).flaeche, [lon, lat])), 'Alle Sprungpunkte liegen in ihrer Gemeinde');

// Originale in WGS84, unvereinfacht
await Promise.all(Object.values(LAENDER).map(async ({ ort, shp, felder, wgs84 }) => {
  if (!existsSync(join(ort, 'original-v2.json'))) await mapshaper(ort, shp, 'encoding=utf8', ...felder, ...wgs84, '-o', 'original-v2.json', 'format=geojson', 'precision=0.000001');
}));
const Z = 0.05;
const gitter = new Map();
const anzahl = {};
for (const [land, { ort }] of Object.entries(LAENDER)) {
  const f = json(join(ort, 'original-v2.json')).features;
  anzahl[land] = f.length;
  for (const { properties, geometry } of f) {
    const flaeche = multi(geometry), b = kasten(flaeche);
    // Bei Seen vergibt erst die Aufbereitung den Bezirk, deshalb zählt dort nur die amtliche Nummer.
    const o = { ags: properties.AGS, see: !!properties.SEE, flaeche, b };
    for (let x = Math.floor(b[0] / Z); x <= Math.floor(b[2] / Z); x++)
      for (let y = Math.floor(b[1] / Z); y <= Math.floor(b[3] / Z); y++) {
        const k = `${x},${y}`;
        gitter.has(k) ? gitter.get(k).push(o) : gitter.set(k, [o]);
      }
  }
}
pruefe(Object.values(anzahl).reduce((a, b) => a + b) === gemeinden.length, `Aus ${gemeinden.length} Originalflächen ist keine verloren gegangen`);
const originale = (p) => (gitter.get(`${Math.floor(p[0] / Z)},${Math.floor(p[1] / Z)}`) ?? []).filter((o) => p[0] >= o.b[0] && p[0] <= o.b[2] && p[1] >= o.b[1] && p[1] <= o.b[3] && enthaelt(o.flaeche, p));
const passt = (g, p) => originale(p).some((o) => o.ags === g.ags || (o.see && o.ags.slice(5) === g.ags.slice(5)));

// Harte Probe mit der echten Spielregel: Punkte knapp neben den vereinfachten Grenzen, wo Fehler am ehesten auftreten.
let zufall = 42;
const rnd = () => (zufall = (zufall * 1103515245 + 12345) % 2147483648) / 2147483648;
const lade = async (k) => nachKreis.get(k);
const grenzkreise = new Set(kreise.filter((k) => kreise.some((x) => landVon(x.ags) !== landVon(k.ags) && x.bbox[0] < k.bbox[2] && x.bbox[2] > k.bbox[0] && x.bbox[1] < k.bbox[3] && x.bbox[3] > k.bbox[1])).map((k) => k.ags));
async function probe(name, auswahl, sekunden, soll) {
  let geprueft = 0, falsch = 0, ohnePuffer = 0, alle = 0;
  const beispiele = [];
  const ende = Date.now() + sekunden * 1000;
  while (Date.now() < ende && geprueft < soll) {
    const g = auswahl[Math.floor(rnd() * auswahl.length)];
    const ring = g.flaeche[Math.floor(rnd() * g.flaeche.length)][0];
    const [x, y] = ring[Math.floor(rnd() * ring.length)];
    const w = rnd() * 2 * Math.PI, r = rnd() * 80;
    const p = [x + (Math.cos(w) * r) / 74000, y + (Math.sin(w) * r) / 111195];
    alle++;
    if (enthaelt(g.flaeche, p) && !passt(g, p)) ohnePuffer++;
    const e = await entdecke({ lon: p[0], lat: p[1], genauigkeit: 0 }, leererFortschritt(), kreise, lade);
    if (!('gemeinde' in e)) continue;
    geprueft++;
    if (!passt(e.gemeinde, p)) { falsch++; beispiele.push(`${e.gemeinde.name} ${p.map((c) => c.toFixed(5))}`); }
  }
  console.log(`       ${name}: ${alle} Punkte, ohne Puffer wären ${ohnePuffer} falsch ${beispiele.slice(0, 4).join(' | ')}`);
  pruefe(falsch === 0 && geprueft > soll / 10, `${name}: mit ${DATEN_PUFFER} m Puffer ${falsch} von ${geprueft} grenznahen Punkten falsch erkannt`);
}
for (const [land, [name]] of Object.entries(SOLL)) await probe(name, gemeinden.filter((g) => landVon(g.ags) === land), 11, 20_000);
await probe('Kreise an der Staatsgrenze', gemeinden.filter((g) => grenzkreise.has(g.krs)), 11, 20_000);
process.exit(fehler.length ? 1 : 0);
