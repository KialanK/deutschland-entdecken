import type { KreisDetail, KreisInfo } from '../daten/laden';
import { rgb, scheibe } from '../farben';
import type { Karte } from '../karte/karte';
import { TRENNER } from '../karte/stil';
import type { Gemeinde, MultiPolygon, Punkt } from '../regeln/typen';
import { berechne } from './formen';
import { Lichtebene } from './lichtebene';
import { bild, PLAN, RUHIG_DAUER, ruhigesBild, type Art } from './zeitplan';

export interface Auftritt {
  art: Art;
  gemeinde: Gemeinde;
  kreis: KreisInfo;
  detail: KreisDetail;
  standort: Punkt;
  /** Wird auf dem Höhepunkt gerufen, bei „Überspringen“ sofort. */
  hoehepunkt: () => void;
  /** Hier wechselt die Karte unter dem Licht auf den neuen Stand. */
  uebergabe: () => void;
  /** So lange bleibt das fertige Bild stehen, bevor es ausgeblendet wird (nur beim Wiederholen). */
  halten?: number;
}
export interface Messung { fps: number; laengstes: number; bilder: number }

const AUSBLENDEN = 0.28;
const warte = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function grenzen(f: MultiPolygon): [number, number, number, number] {
  const p = f.flatMap((x) => x[0]);
  return p.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]) as [number, number, number, number];
}

export class Buehne {
  private licht: Lichtebene;
  private sprung: (() => void) | null = null;
  letzte: Messung | null = null;

  constructor(private karte: Karte) {
    this.licht = new Lichtebene(karte.satellit);
    karte.map.addLayer(this.licht, TRENNER);
  }

  setzeAkzent(hex: string) { this.licht.akzent = rgb(hex); }
  get laeuft() { return this.sprung !== null; }
  ueberspringe() { this.sprung?.(); }

  async spiele(a: Auftritt) {
    const { map } = this.karte;
    const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let uebersprungen = false;
    let wecker = () => {};
    const geweckt = new Promise<void>((ok) => (wecker = ok));
    this.sprung = () => { uebersprungen = true; wecker(); };
    this.karte.sperre(true);
    map.getContainer().classList.add('auftritt');

    try {
      const ganz = a.art === 'kreis';
      const umriss = ganz ? a.detail.umriss : a.gemeinde.flaeche;
      const formen = berechne(
        (ganz ? a.detail.gemeinden : [a.gemeinde]).map((g) => ({ flaeche: g.flaeche, farbe: scheibe(a.kreis.farbe, g.ags), ursprung: g.ags === a.gemeinde.ags })),
        umriss,
        a.standort,
      );
      const nah = this.karte.blick(grenzen(a.gemeinde.flaeche));
      const weit = this.karte.blick(grenzen(umriss));

      // Anflug: erst zum eigenen Ort, dann beginnt es.
      const start = ganz ? { center: nah.center, zoom: Math.max(weit.zoom + 0.35, Math.min(nah.zoom, weit.zoom + 1.6)) } : nah;
      if (ruhig) map.jumpTo(weit);
      else {
        const p = map.project(start.center);
        const b = map.getContainer();
        const fern = Math.hypot(p.x - b.clientWidth / 2, p.y - b.clientHeight / 2) > 40 || Math.abs(map.getZoom() - start.zoom) > 0.25;
        if (fern) map.easeTo({ ...start, duration: 750, easing: (t) => 1 - (1 - t) ** 3 });
      }
      await Promise.race([Promise.all([this.karte.bewegungFertig(), ganz && !ruhig ? this.karte.waermeVor(weit) : 0]), geweckt]);
      if (!uebersprungen) await Promise.race([new Promise((ok) => (map.areTilesLoaded() ? ok(0) : map.once('idle', ok))), warte(500), geweckt]);

      const plan = PLAN[a.art];
      const dauer = ruhig ? RUHIG_DAUER : plan.dauer;
      const spitze = ruhig ? 0.8 : plan.hoehepunkt;
      const kamera = ruhig ? null : plan.kamera;
      let gipfel = false, kameraLos = false, uebergeben = 0;
      const deltas: number[] = [];
      const beginn = performance.now();
      this.licht.ruhig = ruhig;
      if (uebersprungen) map.jumpTo(weit);

      await new Promise<void>((fertig) => {
        let vorher = beginn;
        let t = 0;
        const stand = () => {
          const sicht = uebergeben ? 1 - Math.min(1, (t - uebergeben) / AUSBLENDEN) : 1;
          return { bild: ruhig ? ruhigesBild(Math.min(t, dauer)) : bild(a.art, Math.min(t, dauer)), sicht };
        };
        this.licht.starte(formen, stand);
        const takt = (jetzt: number) => {
          if (!uebersprungen && jetzt > vorher && vorher !== beginn) deltas.push(jetzt - vorher);
          vorher = jetzt;
          t = Math.max(0, (jetzt - beginn) / 1000);
          if (uebersprungen && !uebergeben) {
            t = Math.max(t, dauer + (a.halten ?? 0));
            map.stop();
            map.jumpTo(weit);
          }
          if (kamera && !kameraLos && t >= kamera[0] && !uebersprungen) {
            kameraLos = true;
            map.easeTo({ ...weit, duration: (kamera[1] - kamera[0]) * 1000, easing: (x) => x * x * x * (x * (x * 6 - 15) + 10) });
          }
          if (!gipfel && t >= spitze) { gipfel = true; a.hoehepunkt(); }
          if (!uebergeben && t >= dauer + (uebersprungen ? 0 : (a.halten ?? 0))) { uebergeben = t; a.uebergabe(); }
          // Beim Überspringen soll es sofort fertig sein.
          if (uebergeben && (uebersprungen || t >= uebergeben + AUSBLENDEN)) return fertig();
          map.triggerRepaint();
          requestAnimationFrame(takt);
        };
        requestAnimationFrame(takt);
      });
      if (deltas.length > 10) {
        const summe = deltas.reduce((x, y) => x + y, 0);
        this.letzte = { fps: (1000 * deltas.length) / summe, laengstes: Math.max(...deltas), bilder: deltas.length };
      }
    } finally {
      this.licht.stoppe();
      this.sprung = null;
      map.getContainer().classList.remove('auftritt');
      this.karte.sperre(false);
    }
  }
}
