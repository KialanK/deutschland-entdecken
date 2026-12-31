import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ausDatei } from '../src/daten/umwandeln';
import { entdecke, leererFortschritt, zaehle } from '../src/regeln/entdecken';
import { lade as ladeStand, loesche, speichere } from '../src/regeln/speicher';
import type { Fortschritt, Kreis, Ortung } from '../src/regeln/typen';

// Die Tests laufen mit den echten, aufbereiteten BKG-Daten.
const lies = (p: string) => JSON.parse(readFileSync(new URL(`../public/daten/${p}`, import.meta.url), 'utf8'));
const kreise: Kreis[] = lies('kreise.json').kreise;
const suche: [string, string, number, number][] = lies('suche.json');
const lade = async (ags: string) => ausDatei(lies(`gemeinden/${ags}.json`));
const kreis = (ags: string) => kreise.find((k) => k.ags === ags)!;
const in_ = (ags: string, genauigkeit = 15): Ortung => {
  const [, , lon, lat] = suche.find((s) => s[0] === ags)!;
  return { lon, lat, genauigkeit };
};
const los = (o: Ortung, stand: Fortschritt = leererFortschritt()) => entdecke(o, stand, kreise, lade);

describe('Gebiet entdecken', () => {
  it('normale Gemeinde: nur sie wird aufgedeckt', async () => {
    const e = await los(in_('09180117')); // Garmisch-Partenkirchen ist Kreisstadt, siehe unten
    expect(e.art).toBe('kreis');
    const n = await los(in_('09180123')); // Mittenwald
    expect(n).toMatchObject({ art: 'gemeinde', gemeinde: { name: 'Mittenwald' }, fortschritt: { kreise: [], gemeinden: ['09180123'] } });
  });

  it('Kreisstadt: der ganze Landkreis wird aufgedeckt', async () => {
    const e = await los(in_('09180117'));
    expect(e).toMatchObject({ art: 'kreis', kreis: { name: 'Garmisch-Partenkirchen' }, fortschritt: { kreise: ['09180'], gemeinden: [] } });
  });

  it('Sitz außerhalb: Unterschleißheim löst den Landkreis München aus, die Stadt München nicht', async () => {
    expect(await los(in_(kreis('09184').ausloeser))).toMatchObject({ art: 'kreis', gemeinde: { name: 'Unterschleißheim' }, fortschritt: { kreise: ['09184'] } });
    expect(await los(in_('09162000'))).toMatchObject({ art: 'kreis', fortschritt: { kreise: ['09162'] } });
  });

  it('kreisfreie Stadt: ein Besuch deckt sie komplett auf', async () => {
    const e = await los(in_('11000000'));
    expect(e).toMatchObject({ art: 'kreis', kreis: { name: 'Berlin', kreisfrei: true } });
    if (e.art === 'kreis') expect(zaehle(e.fortschritt, kreise)).toEqual({ kreise: 1, gemeinden: 1 });
  });

  it('ungenaue Ortung schaltet nichts frei', async () => {
    expect((await los(in_('09180123', 101))).art).toBe('ungenau');
    expect((await los(in_('09180123', NaN))).art).toBe('ungenau');
    expect((await los(in_('09180123', 100))).art).toBe('gemeinde');
  });

  it('Grenznähe: dieselbe Stelle klappt nur mit ausreichend genauer Ortung', async () => {
    const mw = (await lade('09180')).find((g) => g.ags === '09180123')!;
    const [a, b] = mw.flaeche[0][0];
    const aufDerGrenze = { lon: (a[0] + b[0]) / 2, lat: (a[1] + b[1]) / 2, genauigkeit: 5 };
    expect((await los(aufDerGrenze)).art).toBe('grenznah');
  });

  it('außerhalb Deutschlands', async () => {
    expect((await los({ lon: 2.35, lat: 48.86, genauigkeit: 10 })).art).toBe('ausserhalb');
    expect((await los({ lon: 11.4, lat: 47.27, genauigkeit: 10 })).art).toBe('ausserhalb');
  });

  it('schon entdeckt: einzeln und über den Landkreis', async () => {
    expect(await los(in_('09180123'), { kreise: [], gemeinden: ['09180123'] })).toMatchObject({ art: 'schon-entdeckt', ganzerKreis: false });
    expect(await los(in_('09180123'), { kreise: ['09180'], gemeinden: [] })).toMatchObject({ art: 'schon-entdeckt', ganzerKreis: true });
  });

  it('Kreisstadt nach einer einzelnen Gemeinde deckt trotzdem den Kreis auf und zählt nicht doppelt', async () => {
    const e = await los(in_('09180117'), { kreise: [], gemeinden: ['09180123'] });
    expect(e.art).toBe('kreis');
    if (e.art === 'kreis') expect(zaehle(e.fortschritt, kreise)).toEqual({ kreise: 1, gemeinden: kreis('09180').anzahl });
  });
});

describe('Datensatz', () => {
  it('jeder Kreis hat genau eine auslösende Gemeinde, die ihn auch wirklich auslöst', async () => {
    expect(kreise).toHaveLength(400);
    const arten = await Promise.all(kreise.map(async (k) => [k.ags, await los(in_(k.ausloeser, 5))] as const));
    expect(arten.filter(([ags, e]) => e.art !== 'kreis' || e.kreis.ags !== ags)).toEqual([]);
  }, 60_000);

  it('gemeindefreie Gebiete schalten nichts frei', async () => {
    const g = (await lade('03351')).find((x) => x.gemeindefrei)!; // Lohheide
    const r = g.flaeche[0][0];
    const lon = (Math.min(...r.map((p) => p[0])) + Math.max(...r.map((p) => p[0]))) / 2;
    const lat = (Math.min(...r.map((p) => p[1])) + Math.max(...r.map((p) => p[1]))) / 2;
    expect((await los({ lon, lat, genauigkeit: 10 })).art).toBe('gemeindefrei');
  });
});

describe('Speicher', () => {
  it('Debug und echter Fortschritt sind getrennt, kaputte Daten schaden nicht', () => {
    const m = new Map<string, string>();
    const ablage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    speichere(ablage, 'debug', { kreise: ['09180'], gemeinden: [] });
    expect(ladeStand(ablage, 'echt')).toEqual(leererFortschritt());
    expect(ladeStand(ablage, 'debug').kreise).toEqual(['09180']);
    loesche(ablage, 'debug');
    expect(ladeStand(ablage, 'debug')).toEqual(leererFortschritt());
    m.set('deutschland-entdecken/echt/v1', '{kaputt');
    expect(ladeStand(ablage, 'echt')).toEqual(leererFortschritt());
  });
});
