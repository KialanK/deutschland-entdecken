import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Gemeinde, MultiPolygon } from '../regeln/typen';

type Eigenschaften = { ags: string; name: string; frei?: 1 };
export type GemeindeDatei = Topology<{ g: GeometryCollection<Eigenschaften> }>;

export function ausDatei(topo: GemeindeDatei): Gemeinde[] {
  return feature(topo, topo.objects.g).features.flatMap((f) => {
    const g = f.geometry;
    if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') return [];
    const flaeche = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as MultiPolygon;
    return [{ ags: f.properties.ags, name: f.properties.name, gemeindefrei: !!f.properties.frei, flaeche }];
  });
}
