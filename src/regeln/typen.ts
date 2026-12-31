/** Alles, was die Spielregeln kennen müssen. Hier gibt es keine Karte und keine Oberfläche. */
export type Punkt = [lon: number, lat: number];
export type Ring = Punkt[];
export type Polygon = Ring[];
export type MultiPolygon = Polygon[];

export interface Gemeinde {
  ags: string;
  name: string;
  /** Gemeindefreie Gebiete zählen nicht mit und schalten nichts frei. */
  gemeindefrei: boolean;
  flaeche: MultiPolygon;
}

export interface Kreis {
  ags: string;
  name: string;
  bez: string;
  /** AGS der Gemeinde, deren Besuch den ganzen Kreis aufdeckt. */
  ausloeser: string;
  kreisfrei: boolean;
  /** Zahl der zählenden Gemeinden (ohne gemeindefreie Gebiete). */
  anzahl: number;
  bbox: [number, number, number, number];
}

export interface Ortung {
  lon: number;
  lat: number;
  /** Radius der Ungenauigkeit in Metern */
  genauigkeit: number;
}

export interface Fortschritt {
  kreise: string[];
  gemeinden: string[];
}
