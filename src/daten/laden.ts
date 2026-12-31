import { feature, merge } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Gemeinde, Kreis, MultiPolygon } from '../regeln/typen';
import { FASSUNG } from '../fassung';
import { ausDatei, type GemeindeDatei } from './umwandeln';

export interface KreisInfo extends Kreis {
  farbe: number;
  /** Warum die größte Gemeinde auslöst: Sitz liegt außerhalb, oder es gibt keinen offiziellen Hauptort. */
  ersatz?: 'aussen' | 'ohne';
}
export interface KreisDetail {
  gemeinden: Gemeinde[];
  umriss: MultiPolygon;
}
type KreisTopo = Topology<{ k: GeometryCollection<{ ags: string; farbe: number }> }>;
export type Suchziel = [ags: string, name: string, lon: number, lat: number];

async function json<T>(pfad: string): Promise<T> {
  const r = await fetch(`daten/${pfad}?v=${FASSUNG}`);
  if (!r.ok) throw new Error(`${pfad}: HTTP ${r.status}`);
  return r.json();
}

export async function ladeUebersicht() {
  const { kreise, topologie } = await json<{ kreise: KreisInfo[]; topologie: KreisTopo }>('kreise.json');
  return { kreise, flaechen: feature(topologie, topologie.objects.k) };
}

const speicher = new Map<string, Promise<KreisDetail>>();

/** Lädt die Gemeinden eines Kreises. Einmal geladen bleiben sie im Arbeitsspeicher. */
export function ladeKreis(ags: string): Promise<KreisDetail> {
  let p = speicher.get(ags);
  if (!p) {
    p = json<GemeindeDatei>(`gemeinden/${ags}.json`).then((t) => ({
      gemeinden: ausDatei(t),
      umriss: merge(t, t.objects.g.geometries as Parameters<typeof merge>[1]).coordinates as MultiPolygon,
    }));
    p.catch(() => speicher.delete(ags));
    speicher.set(ags, p);
  }
  return p;
}
export const ladeGemeinden = async (ags: string) => (await ladeKreis(ags)).gemeinden;

let ziele: Promise<Suchziel[]> | undefined;
export const ladeSuche = () => (ziele ??= json<Suchziel[]>('suche.json').catch((e) => { ziele = undefined; throw e; }));
