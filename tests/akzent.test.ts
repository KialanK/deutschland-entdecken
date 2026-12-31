import { expect, it } from 'vitest';
import { hexZuHsv, hsvZuHex, lesbar, leuchtdichte, schriftAuf, VORSCHLAEGE } from '../src/akzent';
import { rgb } from '../src/farben';

const kontrast = (a: string, b: string) => {
  const [x, y] = [leuchtdichte(rgb(a)), leuchtdichte(rgb(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const farben = [...VORSCHLAEGE, '#000000', '#0000ff', '#7a1020', '#808080', '#00ff00', '#1fb3c9'];

it('Farben überstehen die Umrechnung in beide Richtungen', () => {
  for (const f of farben) expect(hsvZuHex(hexZuHsv(f))).toBe(f);
});
it('Knopfschrift und heller Akzent bleiben bei jeder Wahl lesbar', () => {
  for (const f of farben) {
    expect(kontrast(f, schriftAuf(f))).toBeGreaterThan(4);
    expect(kontrast(lesbar(f), '#10131b')).toBeGreaterThan(4.5);
  }
});
