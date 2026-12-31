import { abstandZurGrenze, enthaelt } from './geometrie.ts';
import type { Fortschritt, Gemeinde, Kreis, Ortung, Punkt } from './typen.ts';

export const MAX_UNGENAUIGKEIT = 100;
/**
 * Die Grenzen sind für den Browser leicht vereinfacht (höchstens rund 20 m Abweichung).
 * Dieser Puffer kommt auf die Ungenauigkeit drauf, damit dadurch nie die falsche Gemeinde erkannt wird.
 */
export const DATEN_PUFFER = 25;
/** So weit (in Grad) wird um einen Kreis herum gesucht, damit Punkte knapp außerhalb auffallen. */
const RAND = 0.01;

export type Ergebnis =
  | { art: 'ungenau'; genauigkeit: number }
  | { art: 'grenznah' }
  | { art: 'ausserhalb' }
  | { art: 'gemeindefrei'; gemeinde: Gemeinde; kreis: Kreis }
  | { art: 'schon-entdeckt'; gemeinde: Gemeinde; kreis: Kreis; ganzerKreis: boolean }
  | { art: 'gemeinde'; gemeinde: Gemeinde; kreis: Kreis; fortschritt: Fortschritt }
  | { art: 'kreis'; gemeinde: Gemeinde; kreis: Kreis; fortschritt: Fortschritt };

export type LadeGemeinden = (kreisAgs: string) => Promise<Gemeinde[]>;
export interface Fund {
  gemeinde: Gemeinde;
  kreis: Kreis;
}

export const leererFortschritt = (): Fortschritt => ({ kreise: [], gemeinden: [] });

async function kandidaten(p: Punkt, kreise: Kreis[], lade: LadeGemeinden) {
  const nah = kreise.filter(
    ({ bbox: b }) => p[0] >= b[0] - RAND && p[0] <= b[2] + RAND && p[1] >= b[1] - RAND && p[1] <= b[3] + RAND,
  );
  const listen = await Promise.all(nah.map((k) => lade(k.ags)));
  return nah.flatMap((kreis, i) => listen[i].map((gemeinde) => ({ gemeinde, kreis })));
}

/** Findet die Gemeinde an einem Ort, ohne Rücksicht auf die Genauigkeit. */
export async function findeGemeinde(p: Punkt, kreise: Kreis[], lade: LadeGemeinden): Promise<Fund | null> {
  return (await kandidaten(p, kreise, lade)).find((f) => enthaelt(f.gemeinde.flaeche, p)) ?? null;
}

/** Die eine Funktion hinter „Gebiet entdecken“, für echte und simulierte Ortung gleich. */
export async function entdecke(
  ortung: Ortung,
  stand: Fortschritt,
  kreise: Kreis[],
  lade: LadeGemeinden,
): Promise<Ergebnis> {
  if (!(ortung.genauigkeit <= MAX_UNGENAUIGKEIT)) return { art: 'ungenau', genauigkeit: ortung.genauigkeit };

  const p: Punkt = [ortung.lon, ortung.lat];
  const sicher = ortung.genauigkeit + DATEN_PUFFER;
  const alle = await kandidaten(p, kreise, lade);
  const fund = alle.find((f) => enthaelt(f.gemeinde.flaeche, p));

  if (!fund) {
    const knapp = alle.some((f) => abstandZurGrenze(f.gemeinde.flaeche, p) < sicher);
    return { art: knapp ? 'grenznah' : 'ausserhalb' };
  }
  if (abstandZurGrenze(fund.gemeinde.flaeche, p) < sicher) return { art: 'grenznah' };

  const { gemeinde, kreis } = fund;
  if (stand.kreise.includes(kreis.ags)) return { art: 'schon-entdeckt', gemeinde, kreis, ganzerKreis: true };
  if (gemeinde.gemeindefrei) return { art: 'gemeindefrei', gemeinde, kreis };
  if (gemeinde.ags === kreis.ausloeser) {
    return { art: 'kreis', gemeinde, kreis, fortschritt: { ...stand, kreise: [...stand.kreise, kreis.ags] } };
  }
  if (stand.gemeinden.includes(gemeinde.ags)) {
    return { art: 'schon-entdeckt', gemeinde, kreis, ganzerKreis: false };
  }
  return { art: 'gemeinde', gemeinde, kreis, fortschritt: { ...stand, gemeinden: [...stand.gemeinden, gemeinde.ags] } };
}

/** Ein aufgedeckter Kreis zählt mit allen seinen Gemeinden. Nichts wird doppelt gezählt. */
export function zaehle(stand: Fortschritt, kreise: Kreis[]) {
  const offen = new Set(stand.kreise);
  const ausKreisen = kreise.reduce((s, k) => s + (offen.has(k.ags) ? k.anzahl : 0), 0);
  const einzeln = stand.gemeinden.filter((ags) => !offen.has(ags.slice(0, 5))).length;
  return { kreise: offen.size, gemeinden: ausKreisen + einzeln };
}
