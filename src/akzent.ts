import { rgb, type Rgb } from './farben.ts';

/** Farbe für Knopf, Landkreis-Umrisse und das Licht der Animation. In den Einstellungen frei wählbar. */
export const AKZENT_STANDARD = '#ff6b4a';
export const VORSCHLAEGE = [AKZENT_STANDARD, '#ff4f8b', '#ffd21f', '#35d6ff', '#8f7bff', '#ffffff'];
const SCHLUESSEL = 'deutschland-entdecken/akzent';
export type Hsv = { h: number; s: number; v: number };

const istHex = (x: string | null): x is string => /^#[0-9a-f]{6}$/i.test(x ?? '');

export function ladeAkzent(): string {
  try {
    const x = localStorage.getItem(SCHLUESSEL);
    return istHex(x) ? x : AKZENT_STANDARD;
  } catch {
    return AKZENT_STANDARD;
  }
}
export function speichereAkzent(hex: string) {
  try { localStorage.setItem(SCHLUESSEL, hex); } catch { /* gilt dann nur bis zum Neuladen */ }
}

const alsHex = (c: Rgb) => `#${c.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;

export function hsvZuHex({ h, s, v }: Hsv): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return alsHex([f(5), f(3), f(1)]);
}
export function hexZuHsv(hex: string): Hsv {
  const [r, g, b] = rgb(hex);
  const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const h = d === 0 ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: v ? d / v : 0, v };
}

/** Helligkeit nach WCAG */
export function leuchtdichte(c: Rgb): number {
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Schrift auf dem Knopf: dunkel oder weiß, je nachdem, was besser lesbar ist. */
export const schriftAuf = (hex: string) => (leuchtdichte(rgb(hex)) > 0.18 ? '#10131b' : '#ffffff');
/** Aufgehellte Fassung für Schrift und Rahmen auf dunklem Grund. */
export function lesbar(hex: string): string {
  let c = rgb(hex);
  while (leuchtdichte(c) < 0.28) c = c.map((x) => x + (1 - x) * 0.08) as Rgb;
  return alsHex(c);
}

export function setzeAkzentCss(hex: string) {
  const s = document.documentElement.style;
  s.setProperty('--akzent', hex);
  s.setProperty('--akzent-schrift', schriftAuf(hex));
  s.setProperty('--licht', lesbar(hex));
}
