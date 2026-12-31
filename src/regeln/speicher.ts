import { leererFortschritt } from './entdecken';
import type { Fortschritt } from './typen.ts';

export type Spielstand = 'echt' | 'debug';
type Ablage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const schluessel = (s: Spielstand) => `deutschland-entdecken/${s}/v1`;
const istListe = (x: unknown): x is string[] => Array.isArray(x) && x.every((e) => typeof e === 'string');

/** Gespeichert werden nur Gebietsschlüssel, niemals Koordinaten. */
export function lade(ablage: Ablage, s: Spielstand): Fortschritt {
  try {
    const roh = JSON.parse(ablage.getItem(schluessel(s)) ?? 'null');
    if (istListe(roh?.kreise) && istListe(roh?.gemeinden)) return { kreise: roh.kreise, gemeinden: roh.gemeinden };
  } catch {
    /* unlesbarer Stand: neu beginnen */
  }
  return leererFortschritt();
}

export function speichere(ablage: Ablage, s: Spielstand, f: Fortschritt): boolean {
  try {
    ablage.setItem(schluessel(s), JSON.stringify(f));
    return true;
  } catch {
    return false;
  }
}

export const loesche = (ablage: Ablage, s: Spielstand) => ablage.removeItem(schluessel(s));
