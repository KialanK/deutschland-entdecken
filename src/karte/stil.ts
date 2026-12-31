import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import latin from '@fontsource/m-plus-rounded-1c/files/m-plus-rounded-1c-latin-500-normal.woff2?url';
import latinExt from '@fontsource/m-plus-rounded-1c/files/m-plus-rounded-1c-latin-ext-500-normal.woff2?url';
import { NACHT } from '../farben';

const URL_STIL = 'https://tiles.openfreemap.org/styles/positron';
const UNTEN = ['landcover_wood'];
const OBEN = /^(water|waterway|highway_major_inner|highway_major_subtle|highway_motorway_inner|highway_motorway_subtle|highway_minor|highway_motorway_bridge_inner)$/;
const TEXTE = /^(label_other|label_village|label_town|label_city|label_city_capital|water_name_point_label|water_name_line_label)$/;

export const TRENNER = 'trenner';
const SCHRIFT = 'Rund';
const voll = (u: string) => new URL(u, document.baseURI).href;

function faerbe(l: LayerSpecification): LayerSpecification {
  const n = structuredClone(l) as LayerSpecification & { paint?: Record<string, unknown>; layout?: Record<string, unknown> };
  if (n.id === 'landcover_wood') n.paint = { 'fill-color': NACHT.wald, 'fill-opacity': 0.6 };
  else if (n.id === 'water') n.paint = { 'fill-color': NACHT.wasser, 'fill-antialias': true };
  else if (n.id === 'waterway') n.paint = { ...n.paint, 'line-color': NACHT.wasser, 'line-opacity': 0.55 };
  else if (n.type === 'line') {
    n.paint = { ...n.paint, 'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.05, 9, n.id.includes('motorway') ? 0.2 : 0.1] };
  } else if (n.type === 'symbol') {
    n.layout = { ...n.layout, 'text-font': [SCHRIFT], 'text-field': ['coalesce', ['get', 'name:de'], ['get', 'name']] };
    delete n.layout['icon-image'];
    n.paint = {
      'text-color': n.id.startsWith('water') ? '#8b9ab8' : '#eef1f7',
      'text-halo-color': 'rgba(16,19,27,0.75)',
      'text-halo-width': 1.3,
      'text-opacity': n.id === 'label_other' || n.id === 'label_village' ? 0.72 : 0.92,
    };
  }
  return n;
}

const leer = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    { id: 'grund', type: 'background', paint: { 'background-color': NACHT.aussen } },
    { id: TRENNER, type: 'background', paint: { 'background-opacity': 0 } },
  ],
});

/** OpenFreeMap „Positron“, auf das Nötige gekürzt und in Nachtfarben. Ohne Netz bleibt ein leerer Grund. */
export async function ladeStil(): Promise<{ stil: StyleSpecification; hintergrund: boolean }> {
  try {
    const r = await fetch(URL_STIL, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    const o = (await r.json()) as StyleSpecification;
    const ohneAmerika = (l: LayerSpecification) => l.type !== 'symbol' || TEXTE.test(l.id);
    const grund = leer();
    return {
      hintergrund: true,
      stil: {
        ...o,
        'font-faces': { [SCHRIFT]: [{ url: voll(latin), 'unicode-range': ['U+0000-00FF', 'U+2000-206F'] }, { url: voll(latinExt), 'unicode-range': ['U+0100-02FF', 'U+1E00-1EFF'] }] },
        sources: { openmaptiles: o.sources.openmaptiles },
        layers: [
          grund.layers[0],
          ...o.layers.filter((l) => UNTEN.includes(l.id)).map(faerbe),
          grund.layers[1],
          ...o.layers.filter((l) => (OBEN.test(l.id) || TEXTE.test(l.id)) && ohneAmerika(l)).map(faerbe),
        ],
      },
    };
  } catch (e) {
    console.warn('Hintergrundkarte nicht erreichbar', e);
    return { stil: leer(), hintergrund: false };
  }
}
