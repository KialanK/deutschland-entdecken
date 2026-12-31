/** Leitbild: Deutschland als dunkles Kirchenfenster. Jedes entdeckte Gebiet wird von hinten beleuchtet. */
export const GLAS = ['#3d7bf7', '#17b07a', '#f3a01f', '#e5475c', '#9a68ee', '#1fb3c9'] as const;
export const NACHT = { aussen: '#10131b', land: '#272d3b', wald: '#222838', linie: '#424b60', wasser: '#161b27', blei: '#10131b', licht: '#ffe9b8' };

export type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;

/** Jede Gemeinde ist eine eigene Scheibe: gleiche Farbe wie der Kreis, leicht anderer Ton. */
export function scheibe(farbe: number, ags: string): Rgb {
  let h = 7;
  for (const c of ags) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const ton = ((h % 7) - 3) * 0.045;
  return rgb(GLAS[farbe]).map((c) => (ton > 0 ? c + (1 - c) * ton : c * (1 + ton * 1.4))) as Rgb;
}
export const css = (c: Rgb) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`;
