import '@fontsource/m-plus-rounded-1c/latin-500.css';
import '@fontsource/m-plus-rounded-1c/latin-700.css';
import '@fontsource/m-plus-rounded-1c/latin-800.css';
import './stil.css';
import { ladeAkzent, setzeAkzentCss } from './akzent';
import { Buehne } from './animation/buehne';
import type { Art } from './animation/zeitplan';
import { ladeGemeinden, ladeKreis, ladeSuche, ladeUebersicht, type KreisInfo } from './daten/laden';
import { css, rgb, GLAS } from './farben';
import { Karte } from './karte/karte';
import { halteAktuell } from './fassung';
import { entdecke, findeGemeinde, leererFortschritt, zaehleLaender, type Ergebnis, type Fund } from './regeln/entdecken';
import { lade, loesche, speichere, type Spielstand } from './regeln/speicher';
import type { Ortung, Punkt } from './regeln/typen';
import { DebugFeld } from './ui/debug';
import { einstellungen, ladeKartenstil, type Kartenstil } from './ui/einstellungen';
import { farbwahl } from './ui/farbwahl';
import { orte, type OrtungsFehler } from './ui/standort';
import { artImTitel, derGanze, kurz, mitDem, nenne, zeigeZaehler } from './ui/worte';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const knopf = $<HTMLButtonElement>('entdecken');

let uhr = 0;
function melde(text: string, dauer = 5000) {
  const m = $('meldung');
  clearTimeout(uhr);
  m.textContent = text;
  m.classList.toggle('da', !!text);
  if (text) uhr = window.setTimeout(() => m.classList.remove('da'), dauer);
}

function zeigeTitel(oben: string, name: string, farbe: string) {
  const t = $('titel');
  const wort = document.createElement('strong');
  // Buchstaben einzeln, damit sie wie Lampen nacheinander angehen. Vorgelesen wird der ganze Name.
  wort.setAttribute('aria-label', name);
  let i = 0;
  for (const teil of name.split(/(?<=[ -])/)) {
    const w = wort.appendChild(document.createElement('span'));
    w.className = 'wort';
    for (const b of teil) {
      const s = w.appendChild(document.createElement('i'));
      s.textContent = b;
      s.ariaHidden = 'true';
      s.style.setProperty('--i', String(i++));
    }
  }
  const laengstes = Math.max(...name.split(/[ -]/).map((w) => w.length));
  t.style.setProperty('--groesse', `${Math.min(3.4, 27 / Math.max(7, laengstes))}rem`);
  t.style.setProperty('--glas', farbe);
  t.replaceChildren(Object.assign(document.createElement('small'), { textContent: oben }), wort);
  t.classList.remove('da');
  void t.offsetWidth;
  t.classList.add('da');
}

const FEHLER: Record<OrtungsFehler, string> = {
  abgelehnt: 'Dein Standort ist gesperrt. Erlaube ihn in den Einstellungen Deines Browsers und versuch es nochmal.',
  zeit: 'Dein Standort wurde nicht rechtzeitig gefunden. Geh am besten ins Freie und versuch es nochmal.',
  'nicht-verfuegbar': 'Dieser Browser kann keinen Standort bestimmen.',
  unsicher: 'Der Standort geht nur über die https-Adresse.',
};

function text(e: Ergebnis): string {
  switch (e.art) {
    case 'ungenau': return `Dein Standort ist zu ungenau${Number.isFinite(e.genauigkeit) ? ` (${Math.round(e.genauigkeit)} m)` : ''}. Bitte nochmal versuchen.`;
    case 'grenznah': return 'Du bist zu nah an einer Gemeindegrenze. Bitte nochmal versuchen.';
    case 'ausserhalb': return 'Entdecken geht nur in Deutschland, Österreich und der Schweiz.';
    case 'gemeindefrei': return `${e.gemeinde.name} gehört zu keiner Gemeinde. Das Gebiet wird zusammen ${mitDem(e.kreis)} aufgedeckt.`;
    case 'schon-entdeckt': return e.ganzerKreis && !e.kreis.kreisfrei ? `${e.gemeinde.name} kennst Du schon, ${derGanze(e.kreis)} ist aufgedeckt.` : `${e.gemeinde.name} hast Du schon entdeckt.`;
    default: return '';
  }
}

async function los() {
  const { kreise, flaechen } = await ladeUebersicht();
  const info = new Map(kreise.map((k) => [k.ags, k]));
  let modus: Spielstand = 'echt';
  let stand = lade(localStorage, modus);
  let simuliert: Punkt | null = null;
  let gewaehlt: KreisInfo | null = null;
  let beschaeftigt = false;

  const { karte, hintergrund } = await Karte.baue($('karte'), kreise, flaechen, stand, ladeKartenstil());
  const zeigeQuellen = (s: Kartenstil) => { $('quelle-satellit').hidden = s !== 'satellit'; };
  zeigeQuellen(ladeKartenstil());
  einstellungen($<HTMLButtonElement>('einstellungen-knopf'), $<HTMLDialogElement>('einstellungen'), (s) => { karte.waehleStil(s); zeigeQuellen(s); });
  const buehne = new Buehne(karte);
  const zeigeAkzent = (hex: string) => { setzeAkzentCss(hex); karte.setzeAkzent(hex); buehne.setzeAkzent(hex); };
  zeigeAkzent(ladeAkzent());
  farbwahl($('farbwahl'), zeigeAkzent);
  if (!hintergrund) melde('Die Hintergrundkarte ist gerade nicht erreichbar. Entdecken geht trotzdem.');

  const zeigeZahlen = () => {
    zeigeZaehler($('zaehler'), zaehleLaender(stand, kreise));
  };
  zeigeZahlen();

  const belege = (an: boolean) => {
    beschaeftigt = an;
    knopf.disabled = an;
    debug.sperre(an);
    $<HTMLButtonElement>('debug-knopf').disabled = an;
    $<HTMLButtonElement>('einstellungen-knopf').disabled = an;
  };

  async function spiele(art: Art, fund: Fund, standort: Punkt, beiUebergabe: () => void, halten = 0) {
    debug.klappeZu(art);
    const kreis = info.get(fund.kreis.ags)!;
    $('titel').classList.remove('da');
    melde('');
    await buehne.spiele({
      art, gemeinde: fund.gemeinde, kreis, detail: await ladeKreis(kreis.ags), standort,
      hoehepunkt: () => {
        navigator.vibrate?.(art === 'kreis' ? [30, 50, 110] : 28);
        if (art === 'kreis') zeigeTitel(`${artImTitel(kreis)} entdeckt`, kurz(kreis.name), css(rgb(GLAS[kreis.farbe])));
        else melde(`${fund.gemeinde.name} entdeckt`, 3500);
      },
      uebergabe: beiUebergabe, halten,
    });
    debug.messung(buehne.letzte);
  }

  async function ortung(): Promise<Ortung | null> {
    if (modus === 'debug') {
      if (simuliert) return { lon: simuliert[0], lat: simuliert[1], genauigkeit: debug.genauigkeit };
      melde('Tippe zuerst auf die Karte, um Deinen Standort zu simulieren.');
      return null;
    }
    const a = await orte();
    if (a.ok) return a.ortung;
    melde(FEHLER[a.grund], 7000);
    return null;
  }

  knopf.onclick = async () => {
    if (beschaeftigt) return;
    belege(true);
    knopf.classList.add('sucht');
    melde('');
    try {
      const o = await ortung();
      if (!o) return;
      const p: Punkt = [o.lon, o.lat];
      const e = await entdecke(o, stand, kreise, ladeGemeinden);
      if (modus === 'echt') karte.zeigeStandort(p);
      if (e.art !== 'gemeinde' && e.art !== 'kreis') return melde(text(e), 6000);
      knopf.classList.remove('sucht');
      // Erst sichern, dann feiern: Auch wer die Seite mittendrin schließt, behält seine Entdeckung.
      stand = e.fortschritt;
      const gesichert = speichere(localStorage, modus, stand);
      await spiele(e.art, e, p, () => { karte.zeige(stand); zeigeZahlen(); });
      if (!gesichert) melde('Dein Fortschritt konnte nicht gespeichert werden. Ist der private Modus an?', 8000);
    } catch (fehler) {
      console.error(fehler);
      melde('Die Gebietsdaten konnten nicht geladen werden. Prüf Deine Internetverbindung und versuch es nochmal.');
    } finally {
      knopf.classList.remove('sucht');
      karte.zeige(stand);
      zeigeZahlen();
      belege(false);
    }
  };

  // ---------- Debug-Modus ----------
  async function setzeOrt(p: Punkt) {
    simuliert = p;
    karte.zeigeStandort(p, true);
    const f = await findeGemeinde(p, kreise, ladeGemeinden).catch(() => null);
    if (simuliert !== p) return;
    gewaehlt = f ? info.get(f.kreis.ags)! : null;
    debug.ort(f ? `${f.gemeinde.ags === f.kreis.ausloeser ? '★ ' : ''}${f.gemeinde.name}${f.kreis.kreisfrei ? '' : ` · ${nenne(f.kreis)}`}` : 'außerhalb der drei Länder');
  }
  const ausloeser = async (k: KreisInfo): Promise<Punkt> => {
    const [, , lon, lat] = (await ladeSuche()).find((z) => z[0] === k.ausloeser)!;
    return [lon, lat];
  };

  // Das offene Debug-Feld verdeckt die untere Hälfte, also landet der Ort darüber.
  const ueberFeld = (): [number, number] => [0, -innerHeight * 0.2];

  const debug = new DebugFeld($('debug'), kreise, {
    gemeindeGewaehlt: (z) => {
      void setzeOrt([z[2], z[3]]);
      karte.map.easeTo({ center: [z[2], z[3]], zoom: 10, offset: ueberFeld(), duration: 700 });
    },
    kreisGewaehlt: (k) => {
      gewaehlt = k;
      simuliert = null;
      karte.zeigeStandort(null);
      debug.ort(`${k.bez} ${k.name}`);
      karte.map.easeTo({ ...karte.blick(k.bbox), duration: 700 });
    },
    zurKreisstadt: async () => {
      if (!gewaehlt) return melde('Such zuerst einen Kreis oder Bezirk oder tippe auf die Karte.');
      const k = gewaehlt;
      const p = await ausloeser(k);
      await setzeOrt(p);
      karte.map.easeTo({ center: p, zoom: 9.5, offset: ueberFeld(), duration: 700 });
      if (k.ersatz) melde(`${k.ersatz === 'aussen' ? 'Der Verwaltungssitz liegt außerhalb.' : 'Hier gibt es keinen offiziellen Hauptort.'} Deshalb löst die größte Gemeinde aus.`);
    },
    wiederhole: async (art) => {
      if (beschaeftigt) return;
      belege(true);
      try {
        let p = simuliert;
        let f = p && (await findeGemeinde(p, kreise, ladeGemeinden));
        // Der Landkreis läuft immer von der auslösenden Gemeinde aus.
        if (gewaehlt && (!f || (art === 'kreis' && f.gemeinde.ags !== f.kreis.ausloeser))) {
          p = await ausloeser(gewaehlt);
          f = await findeGemeinde(p, kreise, ladeGemeinden);
        }
        if (!p || !f) return melde('Tippe zuerst auf die Karte oder such ein Gebiet.');
        karte.verdecke(art === 'kreis' ? f.kreis.ags : f.gemeinde.ags);
        await spiele(art, f, p, () => karte.verdecke(null), 1.6);
      } catch (e) {
        console.error(e);
        melde('Die Animation konnte nicht geladen werden.');
      } finally {
        karte.verdecke(null);
        belege(false);
      }
    },
    zuruecksetzen: () => {
      if (!confirm('Debug-Fortschritt wirklich löschen? Dein echter Fortschritt bleibt erhalten.')) return;
      loesche(localStorage, 'debug');
      stand = leererFortschritt();
      karte.zeige(stand);
      zeigeZahlen();
      melde('Debug-Fortschritt gelöscht.');
    },
  });

  $('debug-knopf').onclick = () => {
    modus = modus === 'echt' ? 'debug' : 'echt';
    const an = modus === 'debug';
    document.body.classList.toggle('debug-an', an);
    $('debug-knopf').ariaPressed = String(an);
    debug.zeige(an);
    stand = lade(localStorage, modus);
    simuliert = null;
    karte.zeigeStandort(null);
    karte.zeige(stand);
    zeigeZahlen();
    melde('');
  };
  karte.map.on('click', (e) => {
    if (modus === 'debug' && !beschaeftigt) void setzeOrt([e.lngLat.lng, e.lngLat.lat]);
  });
  addEventListener('pointerdown', () => buehne.ueberspringe(), { capture: true });
  laeuftGerade = () => beschaeftigt || document.body.classList.contains('debug-an') || $<HTMLDialogElement>('einstellungen').open;
  belege(false);
  document.body.classList.add('bereit');
  // Für automatische Tests im Browser
  if (import.meta.env.DEV) Object.assign(window, { probe: { karte, buehne } });
}

let laeuftGerade = () => false;
halteAktuell(() => !laeuftGerade());
setzeAkzentCss(ladeAkzent());
knopf.disabled = true;
los().catch((e) => {
  console.error(e);
  melde('Die Karte konnte nicht geladen werden. Prüf Deine Internetverbindung und lade die Seite neu.', 60_000);
});
