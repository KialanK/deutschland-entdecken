import earcut, { flatten } from 'earcut';
import type { Rgb } from '../farben';
import type { MultiPolygon, Punkt } from '../regeln/typen';

export interface Scheibe {
  flaeche: MultiPolygon;
  farbe: Rgb;
  /** Hier beginnt die Farbe, alle anderen folgen */
  ursprung: boolean;
}
export interface Formen {
  mitte: [number, number];
  masstab: number;
  flaechen: Float32Array;
  dreiecke: Uint32Array;
  /** Bleilinien zwischen den Scheiben */
  blei: Float32Array;
  bleiIndex: Uint32Array;
  /** Außengrenze, die am Ende aufleuchtet */
  rand: Float32Array;
  randIndex: Uint32Array;
}
type P = [number, number];

export const merkator = ([lon, lat]: Punkt): P => [
  (lon + 180) / 360,
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2,
];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Lässt Punkte weg, die für ein weiches Leuchtband zu dicht liegen. */
function duenne(ring: P[], min: number): P[] {
  const r: P[] = [ring[0]];
  for (const p of ring) if (dist(p, r[r.length - 1]) >= min) r.push(p);
  if (r.length > 3 && dist(r[0], r[r.length - 1]) < min) r.pop();
  return r.length >= 3 ? r : ring.slice(0, -1);
}

/** Geschlossenes Band entlang einer Linie. Die Breite in Pixeln kommt erst im Shader dazu. */
function band(ringe: { punkte: P[]; werte: (i: number) => [number, number] }[]) {
  const v: number[] = [];
  const idx: number[] = [];
  for (const { punkte, werte } of ringe) {
    const n = punkte.length;
    const start = v.length / 7;
    for (let i = 0; i <= n; i++) {
      const a = punkte[(i + n - 1) % n], b = punkte[i % n], c = punkte[(i + 1) % n];
      const u = dist(a, b) || 1, w = dist(b, c) || 1;
      let nx = -(b[1] - a[1]) / u - (c[1] - b[1]) / w;
      let ny = (b[0] - a[0]) / u + (c[0] - b[0]) / w;
      const l = Math.hypot(nx, ny);
      if (l < 0.3) { nx = -(c[1] - b[1]) / w; ny = (c[0] - b[0]) / w; } else { nx /= l; ny /= l; }
      const [e, f] = werte(i % n);
      v.push(b[0], b[1], nx, ny, 1, e, f, b[0], b[1], nx, ny, -1, e, f);
      if (i < n) { const k = start + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  }
  return { v: new Float32Array(v), idx: new Uint32Array(idx) };
}

/**
 * Rechnet alles vor dem Start aus. Danach ändern sich pro Bild nur noch ein paar Zahlen im Shader.
 * Jede Scheibe bekommt den Punkt, an dem die Farbe sie erreicht, und ihren eigenen Startzeitpunkt.
 */
export function berechne(scheiben: Scheibe[], umriss: MultiPolygon, standort: Punkt): Formen {
  const mitte = merkator(standort);
  const roh = scheiben.map((s) => ({ ...s, polygone: s.flaeche.map((poly) => poly.map((r) => r.map(merkator))) }));
  let masstab = 0;
  for (const s of roh) for (const poly of s.polygone) for (const p of poly[0]) masstab = Math.max(masstab, dist(p, mitte));
  const lokal = (p: P): P => [(p[0] - mitte[0]) / masstab, (p[1] - mitte[1]) / masstab];

  const teile = roh.flatMap((s) =>
    s.polygone.map((poly) => {
      const ringe = poly.map((r) => r.map(lokal));
      let eintritt: P = [0, 0];
      let start = 0;
      if (!s.ursprung) {
        eintritt = ringe[0].reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));
        start = Math.hypot(...eintritt);
      }
      const weite = ringe[0].reduce((m, p) => Math.max(m, dist(p, eintritt)), 0) || 1e-6;
      return { ringe, eintritt, weite, farbe: s.farbe, start, dauer: Math.max(0.2, weite) };
    }),
  );
  // Der eigene Ort füllt sich zuerst ein gutes Stück, dann springt das Licht zu den Nachbarn über.
  const ende = Math.max(...teile.map((t) => t.start + t.dauer));
  for (const t of teile) { t.start /= ende; t.dauer /= ende; }

  const flaechen: number[] = [];
  const dreiecke: number[] = [];
  for (const t of teile) {
    const { vertices, holes } = flatten(t.ringe);
    const basis = flaechen.length / 10;
    for (let i = 0; i < vertices.length; i += 2)
      flaechen.push(vertices[i], vertices[i + 1], t.eintritt[0], t.eintritt[1], t.weite, t.start, t.dauer, ...t.farbe);
    for (const i of earcut(vertices, holes, 2)) dreiecke.push(basis + i);
  }

  const blei = band(teile.length > 1 ? teile.flatMap((t) => t.ringe.map((r) => ({ punkte: duenne(r, 0.002), werte: () => [t.start, t.dauer] as [number, number] }))) : []);

  // Das Licht läuft von der nächsten Stelle aus in beide Richtungen um die Grenze und trifft sich gegenüber.
  const aussen = umriss.flatMap((poly) => poly.map((r) => duenne(r.map((p) => lokal(merkator(p))), 0.006)));
  const rand = band(aussen.map((punkte) => {
    let nah = 0;
    punkte.forEach((p, i) => { if (Math.hypot(...p) < Math.hypot(...punkte[nah])) nah = i; });
    const weg = [0];
    for (let i = 1; i <= punkte.length; i++) weg.push(weg[i - 1] + dist(punkte[i - 1], punkte[i % punkte.length]));
    const ganz = weg[punkte.length];
    return { punkte, werte: (i: number) => { const d = Math.abs(weg[i] - weg[nah]); return [(2 * Math.min(d, ganz - d)) / ganz, 0]; } };
  }));

  return { mitte, masstab, flaechen: new Float32Array(flaechen), dreiecke: new Uint32Array(dreiecke), blei: blei.v, bleiIndex: blei.idx, rand: rand.v, randIndex: rand.idx };
}
