/** Kennung dieser Fassung, beim Bauen eingesetzt. */
declare const __FASSUNG__: string;
export const FASSUNG = __FASSUNG__;
const VERSUCHT = 'deutschland-entdecken/neu-geladen';

/**
 * Handys zeigen gern noch eine Weile die alte Seite aus ihrem Zwischenspeicher. Deshalb fragt die App beim Start
 * und beim Zurückkommen am Speicher vorbei nach der aktuellen Fassung und lädt sich höchstens einmal je Fassung neu.
 */
export function halteAktuell(darfNeuLaden: () => boolean) {
  if (import.meta.env.DEV) return;
  let zuletzt = 0;
  const pruefe = async () => {
    if (document.visibilityState !== 'visible' || Date.now() - zuletzt < 20_000) return;
    zuletzt = Date.now();
    try {
      const r = await fetch(`fassung.json?t=${Date.now()}`, { cache: 'no-store' });
      const { fassung } = (await r.json()) as { fassung?: string };
      if (!r.ok || !fassung || fassung === FASSUNG || !/^[\w-]+$/.test(fassung) || !darfNeuLaden()) return;
      if (sessionStorage.getItem(VERSUCHT) === fassung) return;
      sessionStorage.setItem(VERSUCHT, fassung);
      const ziel = new URL(location.href);
      ziel.searchParams.set('v', fassung);
      location.replace(ziel);
    } catch { /* ohne Netz läuft einfach die vorhandene Fassung weiter */ }
  };
  document.addEventListener('visibilitychange', () => void pruefe());
  addEventListener('pageshow', () => void pruefe());
  void pruefe();
}
