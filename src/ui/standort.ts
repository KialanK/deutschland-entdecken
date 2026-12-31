import type { Ortung } from '../regeln/typen';

export type OrtungsFehler = 'abgelehnt' | 'zeit' | 'nicht-verfuegbar' | 'unsicher';
export type OrtungsAntwort = { ok: true; ortung: Ortung } | { ok: false; grund: OrtungsFehler };

const GUT_GENUG = 25;
const GEDULD = 8000;
const FRIST = 15000;

/**
 * Fragt den Standort nur auf Knopfdruck ab. Handys melden zuerst oft eine grobe Position,
 * deshalb wird kurz auf eine genauere gewartet und danach sofort wieder abgeschaltet.
 */
export function orte(): Promise<OrtungsAntwort> {
  if (!isSecureContext) return Promise.resolve({ ok: false, grund: 'unsicher' });
  if (!('geolocation' in navigator)) return Promise.resolve({ ok: false, grund: 'nicht-verfuegbar' });
  return new Promise((fertig) => {
    let beste: Ortung | null = null;
    const ende = (a: OrtungsAntwort) => {
      navigator.geolocation.clearWatch(id);
      clearTimeout(geduld);
      clearTimeout(frist);
      fertig(a);
    };
    const geduld = setTimeout(() => beste && ende({ ok: true, ortung: beste }), GEDULD);
    const frist = setTimeout(() => ende({ ok: false, grund: 'zeit' }), FRIST);
    const start = Date.now();
    const id = navigator.geolocation.watchPosition(
      ({ coords: c }) => {
        const o = { lon: c.longitude, lat: c.latitude, genauigkeit: c.accuracy };
        if (!beste || o.genauigkeit < beste.genauigkeit) beste = o;
        if (beste.genauigkeit <= GUT_GENUG || Date.now() - start > GEDULD) ende({ ok: true, ortung: beste });
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) ende({ ok: false, grund: 'abgelehnt' });
        else if (beste) ende({ ok: true, ortung: beste });
        else if (e.code === e.TIMEOUT) ende({ ok: false, grund: 'zeit' });
        // „Position nicht verfügbar“ ist oft nur vorübergehend, dann entscheidet die Frist.
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: FRIST },
    );
  });
}
