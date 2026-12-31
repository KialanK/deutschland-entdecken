// Woher die Grenzen kommen und wie aus drei Datensätzen dieselben Felder werden.
// Schlüssel: Die ersten fünf Zeichen sind immer der Kreis oder Bezirk.
//   Deutschland  08212000   (amtlicher Gemeindeschlüssel)
//   Österreich   AT70101    (AT und Gemeindekennziffer)
//   Schweiz      C02460351  (C, vierstellige Bezirksnummer, vierstellige BFS-Nummer)
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PRIVAT } from './pfade.mjs';

export const BKG = join(PRIVAT, 'bkg');
export const AT = join(PRIVAT, 'at');
export const CH = join(PRIVAT, 'ch');
const wfs = (typ, rest) => `https://www.statistik.at/gs-open/GEODATA/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=GEODATA:STATISTIK_AUSTRIA_${typ}_20260101&${rest}`;
const VG250 = 'https://daten.gdz.bkg.bund.de/produkte/vg/vg250-ew_ebenen_1231/aktuell/vg250-ew_12-31.utm32s.shape.ebenen.zip';

const DATEIEN = [
  { url: VG250, md5: `${VG250}.md5`, ziel: join(BKG, 'vg250-ew_12-31.utm32s.shape.ebenen.zip'), entpackt: join(BKG, 'vg250-ew_ebenen_1231', 'VG250_GEM.shp'), mb: 65 },
  { url: wfs('GEM', 'outputFormat=SHAPE-ZIP&format_options=CHARSET:UTF-8'), ziel: join(AT, 'gemeinden_20260101.zip'), entpackt: join(AT, 'STATISTIK_AUSTRIA_GEM_20260101.shp'), mb: 27 },
  { url: wfs('POLBEZ', 'outputFormat=csv&propertyName=g_id,g_name'), ziel: join(AT, 'bezirke.csv'), mb: 25 },
  { url: 'https://data.statistik.gv.at/data/OGD_bevstandjbab2002_BevStand_2026.csv', ziel: join(AT, 'bevoelkerung_2026.csv'), mb: 18 },
  {
    url: 'https://data.geo.admin.ch/ch.swisstopo.swissboundaries3d/swissboundaries3d_2027-01/swissboundaries3d_2027-01_2056_5728.shp.zip',
    ziel: join(CH, 'swissboundaries3d_2027-01_2056_5728.shp.zip'), entpackt: join(CH, 'swissBOUNDARIES3D_TLM_HOHEITSGEBIET.shp'), mb: 37,
  },
];

const LV95 = '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs';

/** Befehle für mapshaper: Danach haben alle Länder die Felder AGS, GEN, KRS, EWZ und FREI. */
export const LAENDER = {
  de: {
    ort: BKG, shp: DATEIEN[0].entpackt, wgs84: ['-proj', 'wgs84'],
    felder: ['-filter', 'GF==4', '-each', 'KRS=ARS.slice(0,5);FREI=BEZ=="Gemeindefreies Gebiet"?1:0', '-filter-fields', 'AGS,GEN,KRS,EWZ,FREI,ARS'],
  },
  at: {
    // Wien ist im Datensatz nach Gemeindebezirken geteilt, zählt aber als eine Gemeinde.
    ort: AT, shp: DATEIEN[1].entpackt, wgs84: ['-proj', 'wgs84'],
    felder: ['-each', 'W=g_id[0]=="9";AGS="AT"+(W?"90001":g_id);KRS=AGS.slice(0,5);GEN=W?"Wien":g_name', '-dissolve', 'AGS', 'copy-fields=GEN,KRS', '-each', 'EWZ=0;FREI=0'],
  },
  ch: {
    ort: CH, shp: DATEIEN[4].entpackt, wgs84: ['-proj', 'wgs84', `from=${LV95}`],
    // Kantone ohne Bezirke bekommen die Nummer x00. Seen und Kommunanzen gehören zu keiner Gemeinde.
    felder: ['-filter', 'ICC=="CH"', '-each', 'KRS="C"+String(BEZIRKSNUM||KANTONSNUM*100).padStart(4,"0");AGS=KRS+String(BFS_NUMMER).padStart(4,"0");GEN=NAME;EWZ=EINWOHNERZ||0;FREI=OBJEKTART=="Gemeindegebiet"?0:1;SEE=FREI&&!BEZIRKSNUM?KANTONSNUM:0', '-filter-fields', 'AGS,GEN,KRS,EWZ,FREI,SEE'],
  },
};

export function mapshaper(ort, ...args) {
  const npx = join(process.execPath, '..', 'node_modules', 'npm', 'bin', 'npx-cli.js');
  return new Promise((ok, fehler) => {
    const p = spawn(process.execPath, [npx, '--yes', '-p', 'mapshaper@0.8.40', 'mapshaper-xl', '4gb', ...args], { stdio: 'inherit', cwd: ort });
    p.on('error', fehler);
    p.on('exit', (code) => (code === 0 ? ok() : fehler(new Error(`mapshaper endete mit Code ${code}`))));
  });
}

async function hole({ url, md5, ziel, entpackt, mb }) {
  mkdirSync(dirname(ziel), { recursive: true });
  if (!existsSync(ziel)) {
    console.log(`Lade ${url} (rund ${mb} MB) …`);
    try {
      const [a, b] = await Promise.all([fetch(url), md5 && fetch(md5)]);
      if (!a.ok || (b && !b.ok)) throw new Error(`HTTP ${a.status}${b ? `/${b.status}` : ''}`);
      const inhalt = Buffer.from(await a.arrayBuffer());
      if (ziel.endsWith('.zip') && inhalt.toString('latin1', 0, 2) !== 'PK') throw new Error('Das ist keine ZIP-Datei');
      if (b && (await b.text()).trim().split(/\s/)[0] !== createHash('md5').update(inhalt).digest('hex')) throw new Error('Prüfsumme stimmt nicht');
      writeFileSync(ziel, inhalt);
    } catch (e) {
      console.error(
        `\nDer Download hat nicht geklappt (${e.message}).\n` +
          `Bitte lade diese Datei selbst herunter:\n  ${url}\nund lege sie genau hierhin:\n  ${ziel}\n` +
          `Danach startest Du noch einmal: npm run daten`,
      );
      process.exit(1);
    }
  }
  if (entpackt && !existsSync(entpackt)) {
    // Das tar von Windows kann ZIP-Dateien entpacken.
    const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'bsdtar';
    execFileSync(tar, ['-xf', ziel, '-C', dirname(ziel)]);
  }
}
export const besorge = () => Promise.all(DATEIEN.map(hole));
