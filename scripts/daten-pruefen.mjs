// Vergleicht die aufbereiteten Daten mit dem Original des BKG. Aufruf: npm run daten:pruefen
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { feature } from 'topojson-client';
import { DATEN, ROH } from './pfade.mjs';
import { abstandZurGrenze, enthaelt } from '../src/regeln/geometrie.ts';
import { DATEN_PUFFER } from '../src/regeln/entdecken.ts';

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const fehler = [];
const pruefe = (ok, text) => { console.log(`${ok ? 'ok    ' : 'FEHLER'} ${text}`); if (!ok) fehler.push(text); };

const { kreise } = json(join(DATEN, 'kreise.json'));
const suche = json(join(DATEN, 'suche.json'));
const multi = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const gemeinden = [];
for (const f of readdirSync(join(DATEN, 'gemeinden'))) {
  const t = json(join(DATEN, 'gemeinden', f));
  for (const x of feature(t, t.objects.g).features) gemeinden.push({ ...x.properties, krs: f.slice(0, 5), flaeche: multi(x.geometry) });
}
const nachAgs = new Map(gemeinden.map((g) => [g.ags, g]));
const zaehlend = gemeinden.filter((g) => !g.frei);
const krsfrei = kreise.filter((k) => k.kreisfrei);

pruefe(kreise.length === 400, `${kreise.length} Kreise: ${kreise.length - krsfrei.length} Landkreise, ${krsfrei.length} kreisfreie Städte`);
pruefe(zaehlend.length === 10751 && suche.length === 10751, `${zaehlend.length} Gemeinden, dazu ${gemeinden.length - zaehlend.length} gemeindefreie Gebiete`);
pruefe(nachAgs.size === gemeinden.length, 'Jeder Gemeindeschlüssel kommt genau einmal vor');
pruefe(kreise.every((k) => { const g = nachAgs.get(k.ausloeser); return g && !g.frei && g.krs === k.ags; }), 'Jeder Kreis hat genau eine auslösende Gemeinde, und sie liegt im Kreis');
pruefe(krsfrei.every((k) => k.anzahl === 1), 'Kreisfreie Städte bestehen aus genau einer Gemeinde');
const aussen = kreise.filter((k) => k.sitzAusserhalb);
pruefe(aussen.length === 32, `${aussen.length} Landkreise haben ihren Sitz außerhalb, dort löst die größte Gemeinde aus`);
pruefe(suche.every(([ags, , lon, lat]) => enthaelt(nachAgs.get(ags).flaeche, [lon, lat])), 'Alle Sprungpunkte liegen in ihrer Gemeinde');

// Original in WGS84, unvereinfacht
const orig = join(ROH, 'original.json');
if (!existsSync(orig)) {
  const npx = join(process.execPath, '..', 'node_modules', 'npm', 'bin', 'npx-cli.js');
  execFileSync(process.execPath, [npx, '--yes', '-p', 'mapshaper@0.8.40', 'mapshaper-xl', '4gb', join(ROH, 'vg250-ew_ebenen_1231', 'VG250_GEM.shp'), 'encoding=utf8', '-filter', 'GF==4', '-filter-fields', 'AGS', '-proj', 'wgs84', '-o', orig, 'format=geojson', 'precision=0.000001'], { stdio: 'inherit' });
}
const gitter = new Map();
const Z = 0.05;
const zelle = (x, y) => `${Math.floor(x / Z)},${Math.floor(y / Z)}`;
for (const f of json(orig).features) {
  const flaeche = multi(f.geometry);
  let a = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of flaeche) for (const [x, y] of p[0]) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)];
  const o = { ags: f.properties.AGS, flaeche, b: a };
  for (let x = Math.floor(a[0] / Z); x <= Math.floor(a[2] / Z); x++)
    for (let y = Math.floor(a[1] / Z); y <= Math.floor(a[3] / Z); y++) {
      const k = `${x},${y}`;
      gitter.has(k) ? gitter.get(k).push(o) : gitter.set(k, [o]);
    }
}
const original = (p) => (gitter.get(zelle(...p)) ?? []).find((o) => p[0] >= o.b[0] && p[0] <= o.b[2] && p[1] >= o.b[1] && p[1] <= o.b[3] && enthaelt(o.flaeche, p))?.ags;

// Harte Probe: Punkte knapp neben den vereinfachten Grenzen, wo Fehler am ehesten auftreten.
let zufall = 42;
const rnd = () => (zufall = (zufall * 1103515245 + 12345) % 2147483648) / 2147483648;
let getestet = 0, falsch = 0, ohnePuffer = 0, alle = 0;
const ende = Date.now() + 40_000;
while (Date.now() < ende && getestet < 60_000) {
  const g = gemeinden[Math.floor(rnd() * gemeinden.length)];
  const ring = g.flaeche[Math.floor(rnd() * g.flaeche.length)][0];
  const [x, y] = ring[Math.floor(rnd() * ring.length)];
  const w = rnd() * 2 * Math.PI, r = rnd() * 80;
  const p = [x + (Math.cos(w) * r) / 70000, y + (Math.sin(w) * r) / 111195];
  if (!enthaelt(g.flaeche, p)) continue;
  alle++;
  const gleich = original(p) === g.ags;
  if (!gleich) ohnePuffer++;
  if (abstandZurGrenze(g.flaeche, p) < DATEN_PUFFER) continue;
  getestet++;
  if (!gleich) falsch++;
}
console.log(`       Probe direkt an den Grenzen: ${alle} Punkte, ohne Puffer wären ${ohnePuffer} falsch`);
pruefe(falsch === 0 && getestet > 5000, `Mit ${DATEN_PUFFER} m Puffer: ${falsch} von ${getestet} grenznahen Punkten falsch erkannt`);
process.exit(fehler.length ? 1 : 0);
