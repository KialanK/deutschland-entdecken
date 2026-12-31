import type { MultiPolygon, Punkt, Ring } from './typen.ts';

const M_PRO_GRAD = 111_195;

function imRing(p: Punkt, ring: Ring): boolean {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}

/** Liegt der Punkt in der Fläche? Löcher (Enklaven) werden berücksichtigt. */
export function enthaelt(flaeche: MultiPolygon, p: Punkt): boolean {
  return flaeche.some(([aussen, ...loecher]) => imRing(p, aussen) && !loecher.some((l) => imRing(p, l)));
}

/** Abstand zur nächsten Grenzlinie in Metern. Für kurze Strecken reicht eine ebene Näherung. */
export function abstandZurGrenze(flaeche: MultiPolygon, p: Punkt): number {
  const kx = M_PRO_GRAD * Math.cos((p[1] * Math.PI) / 180);
  let min = Infinity;
  for (const polygon of flaeche) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const ax = (ring[i - 1][0] - p[0]) * kx;
        const ay = (ring[i - 1][1] - p[1]) * M_PRO_GRAD;
        const dx = (ring[i][0] - p[0]) * kx - ax;
        const dy = (ring[i][1] - p[1]) * M_PRO_GRAD - ay;
        const laenge2 = dx * dx + dy * dy;
        const t = laenge2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / laenge2)) : 0;
        min = Math.min(min, (ax + t * dx) ** 2 + (ay + t * dy) ** 2);
      }
    }
  }
  return Math.sqrt(min);
}
