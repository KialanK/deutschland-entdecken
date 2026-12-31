/** Dramaturgie der beiden Animationen. Alle Zeiten in Sekunden, reine Rechnung ohne Karte. */
export type Art = 'gemeinde' | 'kreis';

export interface Bild {
  /** 0…1: wie weit die Farbe gelaufen ist */
  lauf: number;
  /** 0…1: wie weit das Licht die Grenze umrundet hat */
  rand: number;
  /** Aufleuchten am Höhepunkt */
  blitz: number;
  /** Abdunkeln der Umgebung */
  dunkel: number;
}

export const PLAN = {
  gemeinde: { dauer: 1.5, lauf: [0.08, 0.98], rand: [0.72, 1.04], hoehepunkt: 1.02, abklingen: 0.16, dunkel: 0.18, dunkelEnde: [1.05, 1.45], kamera: null },
  kreis: { dauer: 3.9, lauf: [0.4, 2.62], rand: [2.05, 2.78], hoehepunkt: 2.76, abklingen: 0.3, dunkel: 0.5, dunkelEnde: [2.8, 3.7], kamera: [0.5, 2.55] },
} as const;

const klemme = (x: number) => Math.max(0, Math.min(1, x));
export const weich = (a: number, b: number, t: number) => {
  const x = klemme((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};

export function bild(art: Art, t: number): Bild {
  const p = PLAN[art];
  const roh = klemme((t - p.lauf[0]) / (p.lauf[1] - p.lauf[0]));
  // Sanftes Anlaufen, dann zieht es an und bremst erst kurz vor der Grenze.
  const lauf = art === 'kreis' ? 0.55 * roh ** 1.7 + 0.45 * weich(0, 1, roh) : 1 - (1 - roh) ** 1.8;
  const seit = t - p.hoehepunkt;
  const blitz = seit < -0.09 ? 0 : seit < 0 ? 1 + seit / 0.09 : Math.exp(-seit / p.abklingen) * (1 - weich(p.dauer - 0.25, p.dauer, t));
  const dunkel = p.dunkel * weich(0, art === 'kreis' ? 0.45 : 0.2, t) * (1 - weich(p.dunkelEnde[0], p.dunkelEnde[1], t));
  return { lauf, rand: weich(p.rand[0], p.rand[1], t), blitz, dunkel };
}

/** Für „Bewegung reduzieren“: Die Farbe erscheint gleichmäßig, nichts bewegt sich, nichts blitzt. */
export const RUHIG_DAUER = 1.4;
export function ruhigesBild(t: number): Bild {
  const x = weich(0, 1, t);
  return { lauf: x, rand: x, blitz: 0.22 * x * (1 - weich(1, RUHIG_DAUER, t)), dunkel: 0 };
}
