import { landVon, type LandZahlen } from '../regeln/entdecken';
import type { Kreis, Land } from '../regeln/typen';

export const LAND: Record<Land, string> = { de: 'Deutschland', at: 'Österreich', ch: 'Schweiz' };

const art = (k: Kreis) => (landVon(k.ags) === 'de' ? 'Kreis' : k.bez);
const weiblich = (k: Kreis) => k.bez === 'Region';
/** Anhängsel wie „(SZ)“ oder „, Landeshauptstadt“ stören in der großen Schrift. */
export const kurz = (name: string) => name.replace(/, .*$| \([^)]*\)$/, '');

export const nenne = (k: Kreis) => `${art(k)} ${k.name}`;
export const derGanze = (k: Kreis) => `${weiblich(k) ? 'die' : 'der'} ganze ${nenne(k)}`;
export const mitDem = (k: Kreis) => `mit ${weiblich(k) ? 'der' : 'dem'} ${nenne(k)}`;
/** Überschrift auf dem Höhepunkt der Animation */
export const artImTitel = (k: Kreis) => (landVon(k.ags) === 'de' && k.kreisfrei ? 'Kreisfreie Stadt' : k.bez);

const zahl = new Intl.NumberFormat('de-DE');

/** Der Zähler oben links. Antippen zeigt die drei Länder einzeln. */
export function zeigeZaehler(knopf: HTMLElement, laender: LandZahlen[]) {
  const summe = (f: (l: LandZahlen) => number) => laender.reduce((s, l) => s + f(l), 0);
  const el = (tag: string, text: string, ...kinder: (Node | string)[]) => {
    const e = document.createElement(tag);
    e.append(text, ...kinder);
    return e;
  };
  const gross = (da: number, von: string) => Object.assign(el('span', '', el('b', zahl.format(da)), ` ${von}`), { className: 'gross' });
  const tafel = Object.assign(el('span', ''), { className: 'laender' });
  tafel.append(el('i', ''), el('i', 'Kreise'), el('i', 'Gemeinden'));
  for (const { land, stand, gesamt } of laender) {
    tafel.append(
      el('span', LAND[land]),
      el('span', '', el('b', zahl.format(stand.kreise)), ` / ${zahl.format(gesamt.kreise)}`),
      el('span', '', el('b', zahl.format(stand.gemeinden)), ` / ${zahl.format(gesamt.gemeinden)}`),
    );
  }
  knopf.replaceChildren(
    gross(summe((l) => l.stand.kreise), `von ${zahl.format(summe((l) => l.gesamt.kreise))} Kreisen und Bezirken`),
    gross(summe((l) => l.stand.gemeinden), `von ${zahl.format(summe((l) => l.gesamt.gemeinden))} Gemeinden`),
    tafel,
  );
  knopf.onclick = () => knopf.setAttribute('aria-expanded', String(knopf.getAttribute('aria-expanded') !== 'true'));
}
