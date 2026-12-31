import { LngLat, Map as MapLibre, Marker, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource, type LngLatBoundsLike } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection } from 'geojson';
import { ladeKreis, type KreisDetail, type KreisInfo } from '../daten/laden';
import { AKZENT_STANDARD } from '../akzent';
import { css, GLAS, NACHT, scheibe } from '../farben';
import { kreisVon } from '../regeln/entdecken';
import type { Fortschritt, Punkt } from '../regeln/typen';
import type { Kartenstil } from '../ui/einstellungen';
import { holeKachel, SAT_KACHELN, SAT_MAXZOOM, SAT_PIXEL, Satellitenbild } from './satellit';
import { ladeStil, TRENNER } from './stil';

setWorkerUrl(workerUrl);

/** Ab hier werden die Gemeinden gezeigt, darunter nur die Kreise und Bezirke. */
const DETAIL_ZOOM = 7.8;
/** Deutschland, Österreich und die Schweiz */
const ALLES: [number, number, number, number] = [5.8, 45.8, 17.2, 55.1];
const leer = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });
const zustand = (n: string): ExpressionSpecification => ['boolean', ['feature-state', n], false];
const wenn = (n: string, ja: number, nein: number): ExpressionSpecification => ['case', zustand(n), ja, nein];
const jeZoom = (weit: ExpressionSpecification | number, nah: ExpressionSpecification | number): ExpressionSpecification => ['step', ['zoom'], weit, DETAIL_ZOOM, nah];

export class Karte {
  readonly map: MapLibre;
  readonly satellit = new Satellitenbild();
  private info: Map<string, KreisInfo>;
  private details = new Map<string, KreisDetail>();
  private inKarte = new Set<string>();
  private stand: Fortschritt = { kreise: [], gemeinden: [] };
  private verdeckt: string | null = null;
  private gesperrt = false;
  private offen = false;
  private ich?: Marker;

  private constructor(map: MapLibre, private kreise: KreisInfo[]) {
    this.map = map;
    this.info = new Map(kreise.map((k) => [k.ags, k]));
  }

  static async baue(ziel: HTMLElement, kreise: KreisInfo[], flaechen: FeatureCollection, stand: Fortschritt, art: Kartenstil) {
    const { stil, hintergrund } = await ladeStil();
    const map = new MapLibre({
      container: ziel,
      style: stil,
      bounds: ALLES as LngLatBoundsLike,
      fitBoundsOptions: { padding: { top: 70, bottom: 130, left: 8, right: 8 } },
      maxBounds: [[-3, 41.5], [26, 59]],
      minZoom: 4,
      maxZoom: 15,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 150,
      // Mehr als doppelte Auflösung sieht man kaum, kostet aber viel Bildrate.
      pixelRatio: Math.min(devicePixelRatio, 2),
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    const karte = new Karte(map, kreise);
    await new Promise<void>((ok) => map.once('style.load', () => ok()));
    karte.ebenen(flaechen);
    karte.waehleStil(art);
    karte.zeige(stand);
    map.on('moveend', () => void karte.ladeSichtbare());
    return { karte, hintergrund };
  }

  private ebenen(flaechen: FeatureCollection) {
    const m = this.map;
    m.addSource('kreise', { type: 'geojson', data: flaechen, promoteId: 'ags', tolerance: 0.2 });
    m.addSource('gemeinden', { type: 'geojson', data: leer(), promoteId: 'ags', tolerance: 0.2 });
    m.addSource('umrisse', { type: 'geojson', data: leer(), promoteId: 'ags', tolerance: 0.2 });
    m.addSource('besucht', { type: 'geojson', data: leer(), tolerance: 0.1 });
    const glas: ExpressionSpecification = ['match', ['get', 'farbe'], ...GLAS.flatMap((c, i) => [i, c]), '#888'] as never;

    m.addLayer({ id: 'land', type: 'fill', source: 'kreise', paint: { 'fill-color': NACHT.land } }, m.getLayer('landcover_wood') ? 'landcover_wood' : TRENNER);
    m.addLayer({ id: 'kreis-glas', type: 'fill', source: 'kreise', paint: { 'fill-color': glas, 'fill-opacity': jeZoom(wenn('offen', 0.92, 0), ['case', zustand('detail'), 0, zustand('offen'), 0.92, 0]) } }, TRENNER);
    m.addLayer({ id: 'gemeinde-glas', type: 'fill', source: 'gemeinden', minzoom: DETAIL_ZOOM, paint: { 'fill-color': ['get', 'f'], 'fill-opacity': ['case', zustand('offen'), 0.92, zustand('einzeln'), 0.66, 0] } }, TRENNER);
    m.addLayer({ id: 'besucht-glas', type: 'fill', source: 'besucht', maxzoom: DETAIL_ZOOM, paint: { 'fill-color': ['get', 'f'], 'fill-opacity': 0.72 } }, TRENNER);
    if (m.getSource('openmaptiles')) m.addLayer({ id: 'sat-wasser', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': '#0000ff', 'fill-opacity': 0.5 } }, TRENNER);
    // Bis hierher ist es im Satelliten-Stil nur die Maske, darüber kommt das Bild.
    m.addSource('satellit', { type: 'raster', tiles: [SAT_KACHELN], tileSize: SAT_PIXEL, minzoom: 4, maxzoom: SAT_MAXZOOM, bounds: ALLES });
    m.addLayer(this.satellit.merke, TRENNER);
    m.addLayer({ id: 'sat-grund', type: 'background', paint: { 'background-color': '#3a3f3c', 'background-opacity': 0.999 } }, TRENNER);
    m.addLayer({ id: 'sat-bild', type: 'raster', source: 'satellit', paint: { 'raster-fade-duration': 0 } }, TRENNER);
    m.addLayer(this.satellit.mische, TRENNER);
    m.addLayer({ id: 'gemeinde-linie', type: 'line', source: 'gemeinden', minzoom: DETAIL_ZOOM, paint: {
      'line-color': ['case', zustand('offen'), NACHT.blei, NACHT.linie],
      'line-opacity': ['interpolate', ['linear'], ['zoom'], DETAIL_ZOOM, ['case', zustand('offen'), 0.4, 0.3], 10, ['case', zustand('offen'), 0.75, 0.8]],
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 12, 1.4],
    } }, TRENNER);
    m.addLayer({ id: 'kreis-linie', type: 'line', source: 'kreise', paint: {
      'line-color': '#59647d', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 8, 1.1], 'line-opacity': jeZoom(0.6, wenn('detail', 0, 0.7)),
    } }, TRENNER);
    m.addLayer({ id: 'umriss-linie', type: 'line', source: 'umrisse', minzoom: DETAIL_ZOOM, paint: { 'line-color': '#66728e', 'line-width': 1.6, 'line-opacity': 0.8 } }, TRENNER);
    // Einzeln besuchte Gemeinden: heller Rahmen in Glasfarbe
    for (const [id, source, grenze] of [['einzeln-rand', 'gemeinden', { minzoom: DETAIL_ZOOM }], ['besucht-rand', 'besucht', { maxzoom: DETAIL_ZOOM }]] as const) {
      m.addLayer({ id, type: 'line', source, ...grenze, layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'f'], 'line-width': id === 'besucht-rand' ? 1 : 2, 'line-opacity': id === 'besucht-rand' ? 1 : wenn('einzeln', 1, 0) } }, TRENNER);
    }
    // Ganze Kreise: Rand in der Akzentfarbe
    m.addLayer({ id: 'kreis-rand', type: 'line', source: 'kreise', layout: { 'line-join': 'round' }, paint: { 'line-color': AKZENT_STANDARD, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 8, 1.8], 'line-opacity': jeZoom(wenn('offen', 0.85, 0), ['case', zustand('detail'), 0, zustand('offen'), 0.9, 0]) } }, TRENNER);
    m.addLayer({ id: 'umriss-rand', type: 'line', source: 'umrisse', minzoom: DETAIL_ZOOM, layout: { 'line-join': 'round' }, paint: { 'line-color': AKZENT_STANDARD, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.8, 12, 3], 'line-opacity': wenn('offen', 0.92, 0) } }, TRENNER);
  }

  setzeAkzent(hex: string) {
    for (const id of ['kreis-rand', 'umriss-rand']) this.map.setPaintProperty(id, 'line-color', hex);
  }

  /** Schaltet zwischen Satellitenbild und Buntglas um. Quellen und Zustände bleiben dieselben. */
  waehleStil(art: Kartenstil) {
    const sat = art === 'satellit';
    const m = this.map;
    this.satellit.an = sat;
    const sichtbar = (id: string, an: boolean) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', an ? 'visible' : 'none');
    for (const id of ['sat-wasser', 'sat-grund', 'sat-bild']) sichtbar(id, sat);
    for (const l of m.getStyle().layers) {
      if ('source' in l && l.source === 'openmaptiles' && l.type !== 'symbol' && l.id !== 'sat-wasser') sichtbar(l.id, !sat);
    }
    // Maske: Rot heißt entdeckt, Grün heißt: gehört zu einem der drei Länder, halbes Blau heißt Wasser
    const glas: ExpressionSpecification = ['match', ['get', 'farbe'], ...GLAS.flatMap((c, i) => [i, c]), '#888'] as never;
    const deckt = sat ? 1 : 0.92;
    m.setPaintProperty('grund', 'background-color', sat ? '#000000' : NACHT.aussen);
    m.setPaintProperty('land', 'fill-color', sat ? '#00ff00' : NACHT.land);
    m.setPaintProperty('kreis-glas', 'fill-color', sat ? '#ffff00' : glas);
    m.setPaintProperty('kreis-glas', 'fill-opacity', jeZoom(wenn('offen', deckt, 0), ['case', zustand('detail'), 0, zustand('offen'), deckt, 0]));
    for (const id of ['gemeinde-glas', 'besucht-glas']) m.setPaintProperty(id, 'fill-color', sat ? '#ffff00' : ['get', 'f']);
    m.setPaintProperty('gemeinde-glas', 'fill-opacity', ['case', zustand('offen'), deckt, zustand('einzeln'), sat ? 1 : 0.66, 0]);
    m.setPaintProperty('besucht-glas', 'fill-opacity', sat ? 1 : 0.72);
    m.setPaintProperty('gemeinde-linie', 'line-color', sat ? '#ffffff' : ['case', zustand('offen'), NACHT.blei, NACHT.linie]);
    m.setPaintProperty('gemeinde-linie', 'line-opacity', sat
      ? ['interpolate', ['linear'], ['zoom'], DETAIL_ZOOM, wenn('offen', 0.26, 0.14), 11, wenn('offen', 0.45, 0.32)]
      : ['interpolate', ['linear'], ['zoom'], DETAIL_ZOOM, wenn('offen', 0.4, 0.3), 10, wenn('offen', 0.75, 0.8)]);
    m.setPaintProperty('kreis-linie', 'line-color', sat ? '#ffffff' : '#59647d');
    m.setPaintProperty('kreis-linie', 'line-opacity', sat ? jeZoom(0.24, wenn('detail', 0, 0.4)) : jeZoom(0.6, wenn('detail', 0, 0.7)));
    m.setPaintProperty('umriss-linie', 'line-color', sat ? '#ffffff' : '#66728e');
    m.setPaintProperty('umriss-linie', 'line-opacity', sat ? 0.45 : 0.8);
    m.setPaintProperty('umriss-linie', 'line-width', sat ? 1.2 : 1.6);
    for (const id of ['einzeln-rand', 'besucht-rand']) m.setPaintProperty(id, 'line-color', sat ? '#ffffff' : ['get', 'f']);
  }

  /** Zeigt einen Spielstand. Die Kartenflächen bleiben, es wechseln nur ihre Zustände. */
  zeige(stand: Fortschritt) {
    this.stand = stand;
    const ganz = new Set(stand.kreise);
    const einzeln = new Set(stand.gemeinden);
    for (const k of this.kreise) {
      const offen = ganz.has(k.ags) && this.verdeckt !== k.ags;
      this.map.setFeatureState({ source: 'kreise', id: k.ags }, { offen, detail: this.inKarte.has(k.ags) });
      if (!this.inKarte.has(k.ags)) continue;
      this.map.setFeatureState({ source: 'umrisse', id: k.ags }, { offen });
      for (const g of this.details.get(k.ags)!.gemeinden) {
        this.map.setFeatureState({ source: 'gemeinden', id: g.ags }, { offen: offen && this.verdeckt !== g.ags, einzeln: !ganz.has(k.ags) && einzeln.has(g.ags) && this.verdeckt !== g.ags });
      }
    }
    void this.zeigeBesuchte();
  }

  /** Blendet ein schon entdecktes Gebiet aus, solange seine Animation (noch einmal) läuft. */
  verdecke(ags: string | null) {
    this.verdeckt = ags;
    this.zeige(this.stand);
  }

  private async zeigeBesuchte() {
    const ganz = new Set(this.stand.kreise);
    const { stand, verdeckt } = this;
    const ags = stand.gemeinden.filter((a) => !ganz.has(kreisVon(a)) && a !== verdeckt);
    const listen = await Promise.all([...new Set(ags.map(kreisVon))].map((k) => this.detail(k).catch(() => null)));
    if (stand !== this.stand || verdeckt !== this.verdeckt) return;
    const gesucht = new Set(ags);
    const features = listen.flatMap((d) => d?.gemeinden ?? []).filter((g) => gesucht.has(g.ags)).map((g) => this.alsFeature(g.ags, g.flaeche));
    this.quelle('besucht').setData({ type: 'FeatureCollection', features });
  }

  private alsFeature(ags: string, flaeche: Punkt[][][]) {
    const f = css(scheibe(this.info.get(kreisVon(ags))!.farbe, ags));
    return { type: 'Feature' as const, properties: { ags, f }, geometry: { type: 'MultiPolygon' as const, coordinates: flaeche } };
  }

  private quelle = (id: string) => this.map.getSource(id) as GeoJSONSource;

  private async detail(ags: string) {
    const d = await ladeKreis(ags);
    this.details.set(ags, d);
    return d;
  }

  /** Während einer Animation werden keine Kartendaten nachgeladen oder ausgetauscht. */
  sperre(an: boolean) {
    this.gesperrt = an;
    if (!an && this.offen) void this.ladeSichtbare();
  }

  async ladeSichtbare() {
    if (this.gesperrt) return void (this.offen = true);
    this.offen = false;
    if (this.map.getZoom() < DETAIL_ZOOM - 0.3) return;
    const b = this.map.getBounds();
    const sichtbar = this.kreise.filter(({ bbox: k }) => k[0] < b.getEast() && k[2] > b.getWest() && k[1] < b.getNorth() && k[3] > b.getSouth()).map((k) => k.ags);
    if (sichtbar.every((a) => this.inKarte.has(a))) return;
    await Promise.all(sichtbar.map((a) => this.detail(a).catch((e) => console.warn(e))));
    if (this.gesperrt) return void (this.offen = true);
    // Schon Gezeigtes bleibt, bis es zu viel wird.
    const da = sichtbar.filter((a) => this.details.has(a));
    this.inKarte = new Set(this.inKarte.size + da.length > 90 ? da : [...this.inKarte, ...da]);
    const alle = [...this.inKarte];
    this.quelle('gemeinden').setData({ type: 'FeatureCollection', features: alle.flatMap((a) => this.details.get(a)!.gemeinden.map((g) => this.alsFeature(g.ags, g.flaeche))) });
    this.quelle('umrisse').setData({ type: 'FeatureCollection', features: alle.map((a) => this.alsFeature(a, this.details.get(a)!.umriss)) });
    this.zeige(this.stand);
  }

  zeigeStandort(p: Punkt | null, simuliert = false) {
    this.ich?.remove();
    this.ich = undefined;
    if (!p) return;
    const el = document.createElement('div');
    el.className = simuliert ? 'ich simuliert' : 'ich';
    this.ich = new Marker({ element: el }).setLngLat(p).addTo(this.map);
  }

  /** Kamera, die ein Gebiet in den freien Bereich zwischen Zähler und Knopf setzt. */
  blick(b: [number, number, number, number], maxZoom = 12.5) {
    const h = this.map.getContainer().clientHeight;
    const k = this.map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: h * 0.25, bottom: h * 0.24, left: 26, right: 26 }, maxZoom });
    return { center: LngLat.convert(k!.center!), zoom: k!.zoom! };
  }

  /** Holt die Hintergrundkacheln des Zielausschnitts vorab, damit während der Kamerafahrt nichts fehlt. */
  async waermeVor(ziel: { center: LngLat; zoom: number }, frist = 900) {
    const url = this.satellit.an ? null : (this.map.getSource('openmaptiles') as { tiles?: string[] } | undefined)?.tiles?.[0];
    if (url === undefined) return;
    // Kleinere Kacheln heißt: Die Karte holt sie aus einer entsprechend tieferen Stufe.
    const versatz = this.satellit.an ? Math.log2(512 / SAT_PIXEL) : 0;
    const tiefste = this.satellit.an ? SAT_MAXZOOM : 14;
    const erste = Math.min(tiefste, this.satellit.an ? Math.round(ziel.zoom + versatz) : Math.floor(ziel.zoom));
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const fetches: Promise<unknown>[] = [];
    for (let z = erste; z === erste || z <= Math.min(tiefste, Math.floor(this.map.getZoom() + versatz) - 1, ziel.zoom + versatz + 1); z++) {
      const n = 2 ** z;
      const s = 2 ** (z - ziel.zoom) / 512;
      const cx = ((ziel.center.lng + 180) / 360) * n;
      const cy = ((1 - Math.asinh(Math.tan((ziel.center.lat * Math.PI) / 180)) / Math.PI) / 2) * n;
      for (let x = Math.floor(cx - (w / 2) * s); x <= cx + (w / 2) * s; x++)
        for (let y = Math.floor(cy - (h / 2) * s); y <= cy + (h / 2) * s; y++)
          fetches.push((url ? fetch(url.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)).then((r) => r.arrayBuffer()) : holeKachel(z, x, y)).catch(() => 0));
    }
    await Promise.race([Promise.all(fetches), new Promise((ok) => setTimeout(ok, frist))]);
  }

  bewegungFertig() {
    return this.map.isMoving() ? new Promise<void>((ok) => this.map.once('moveend', () => ok())) : Promise.resolve();
  }
}
