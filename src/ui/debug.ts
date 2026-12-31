import { ladeSuche, type KreisInfo, type Suchziel } from '../daten/laden';
import { kreisVon } from '../regeln/entdecken';
import { nenne } from './worte';
import type { Messung } from '../animation/buehne';

export interface DebugAktionen {
  gemeindeGewaehlt(z: Suchziel): void;
  kreisGewaehlt(k: KreisInfo): void;
  zurKreisstadt(): void;
  wiederhole(art: 'gemeinde' | 'kreis'): void;
  zuruecksetzen(): void;
}

const norm = (s: string) => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
const $ = <T extends HTMLElement>(w: ParentNode, s: string) => w.querySelector<T>(s)!;

export class DebugFeld {
  genauigkeit = 15;
  private anzeige: HTMLElement;
  private zaehlt = false;

  constructor(private feld: HTMLElement, private kreise: KreisInfo[], aktionen: DebugAktionen) {
    feld.innerHTML = `
      <button type="button" class="griff" aria-expanded="true"><b>Debug-Modus</b><span id="d-ort">Tippe auf die Karte</span></button>
      <button type="button" id="d-nochmal" hidden>Nochmal</button>
      <div class="inhalt">
        <div class="suche"><input id="d-suche" type="search" placeholder="Gemeinde, Kreis oder Bezirk suchen" autocomplete="off" enterkeyhint="search" aria-label="Gemeinde, Kreis oder Bezirk suchen" /><ul id="d-treffer" hidden></ul></div>
        <button type="button" id="d-stadt">Zum Hauptort springen</button>
        <label>Genauigkeit <output id="d-genau">15 m</output><input id="d-regler" type="range" min="5" max="200" step="5" value="15" /></label>
        <div class="paar"><button type="button" id="d-g">Gemeinde zeigen</button><button type="button" id="d-k">Kreis zeigen</button></div>
        <div class="paar"><button type="button" id="d-fps" aria-pressed="false">Bildrate</button><button type="button" id="d-weg" class="gefahr">Zurücksetzen</button></div>
      </div>`;
    this.anzeige = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'bildrate', hidden: true }));
    const griff = $(feld, '.griff');
    griff.onclick = () => griff.setAttribute('aria-expanded', String(!feld.classList.toggle('zu') ));
    $(feld, '#d-stadt').onclick = () => aktionen.zurKreisstadt();
    $(feld, '#d-g').onclick = () => aktionen.wiederhole('gemeinde');
    $(feld, '#d-k').onclick = () => aktionen.wiederhole('kreis');
    $(feld, '#d-nochmal').onclick = () => aktionen.wiederhole(this.art);
    $(feld, '#d-weg').onclick = () => aktionen.zuruecksetzen();
    $(feld, '#d-fps').onclick = (e) => {
      this.zaehlt = !this.zaehlt;
      (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(this.zaehlt));
      this.anzeige.hidden = !this.zaehlt;
      if (this.zaehlt) this.miss();
    };
    const regler = $<HTMLInputElement>(feld, '#d-regler');
    regler.oninput = () => {
      this.genauigkeit = +regler.value;
      $(feld, '#d-genau').textContent = `${regler.value} m`;
    };

    const eingabe = $<HTMLInputElement>(feld, '#d-suche');
    const liste = $<HTMLUListElement>(feld, '#d-treffer');
    eingabe.oninput = async () => {
      const q = norm(eingabe.value.trim());
      if (q.length < 2) return void (liste.hidden = true);
      const ziele = await ladeSuche().catch(() => []);
      if (q !== norm(eingabe.value.trim())) return;
      const rang = (n: string) => (n === q ? 0 : n.startsWith(q) ? 1 : 2);
      const treffer = [
        ...this.kreise.filter((k) => !k.kreisfrei && norm(k.name).includes(q)).map((k) => ({ r: rang(norm(k.name)), text: k.name, art: k.bez, los: () => aktionen.kreisGewaehlt(k) })),
        ...ziele.filter((z) => norm(z[1]).includes(q)).map((z) => ({ r: rang(norm(z[1])), text: z[1], art: nenne(this.kreise.find((k) => k.ags === kreisVon(z[0]))!), los: () => aktionen.gemeindeGewaehlt(z) })),
      ].sort((a, b) => a.r - b.r || a.text.length - b.text.length).slice(0, 12);
      liste.replaceChildren(...treffer.map((t) => {
        const li = document.createElement('li');
        const b = li.appendChild(document.createElement('button'));
        b.type = 'button';
        b.append(t.text, Object.assign(document.createElement('small'), { textContent: t.art }));
        b.onclick = () => { liste.hidden = true; eingabe.value = t.text; eingabe.blur(); t.los(); };
        return li;
      }));
      if (!treffer.length) liste.append(Object.assign(document.createElement('li'), { textContent: 'Nichts gefunden', className: 'nichts' }));
      liste.hidden = false;
    };
  }

  zeige(an: boolean) {
    this.feld.hidden = !an;
    this.anzeige.hidden = !an || !this.zaehlt;
  }
  private art: 'gemeinde' | 'kreis' = 'gemeinde';
  /** Macht die Karte frei. „Nochmal“ bleibt auch im zugeklappten Feld erreichbar. */
  klappeZu(art: 'gemeinde' | 'kreis') {
    this.art = art;
    $(this.feld, '#d-nochmal').hidden = false;
    this.feld.classList.add('zu');
    $(this.feld, '.griff').setAttribute('aria-expanded', 'false');
  }
  ort(text: string) { $(this.feld, '#d-ort').textContent = text; }
  sperre(an: boolean) { this.feld.toggleAttribute('inert', an); }

  private letzte = '';
  messung(m: Messung | null) {
    if (m) this.letzte = ` · Animation ${m.fps.toFixed(0)}/s, längstes Bild ${m.laengstes.toFixed(0)} ms`;
  }
  private miss() {
    let bilder = 0, seit = performance.now();
    const takt = (t: number) => {
      if (!this.zaehlt) return;
      bilder++;
      if (t - seit >= 500) {
        this.anzeige.textContent = `${Math.round((bilder * 1000) / (t - seit))} Bilder/s${this.letzte}`;
        bilder = 0;
        seit = t;
      }
      requestAnimationFrame(takt);
    };
    requestAnimationFrame(takt);
  }
}
