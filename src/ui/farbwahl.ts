import { AKZENT_STANDARD, hexZuHsv, hsvZuHex, ladeAkzent, speichereAkzent, VORSCHLAEGE, type Hsv } from '../akzent';

const klemme = (x: number) => Math.max(0, Math.min(1, x));

/** Farbfeld (Sättigung und Helligkeit), Regler für den Farbton und ein paar Vorschläge. */
export function farbwahl(ziel: HTMLElement, waehle: (hex: string) => void) {
  ziel.innerHTML = `
    <div class="feld" role="slider" tabindex="0" aria-label="Sättigung und Helligkeit"><i></i></div>
    <input type="range" class="ton" min="0" max="359" step="1" aria-label="Farbton" />
    <div class="vorschlaege" role="group" aria-label="Vorschläge"></div>`;
  const feld = ziel.querySelector<HTMLElement>('.feld')!;
  const griff = feld.querySelector('i')!;
  const ton = ziel.querySelector<HTMLInputElement>('.ton')!;
  const liste = ziel.querySelector<HTMLElement>('.vorschlaege')!;
  let f: Hsv = hexZuHsv(ladeAkzent());

  const zeichne = () => {
    const hex = hsvZuHex(f);
    ziel.style.setProperty('--ton', hsvZuHex({ h: f.h, s: 1, v: 1 }));
    ziel.style.setProperty('--wahl', hex);
    griff.style.left = `${f.s * 100}%`;
    griff.style.top = `${(1 - f.v) * 100}%`;
    ton.value = String(Math.round(f.h));
    feld.setAttribute('aria-valuenow', String(Math.round(f.s * 100)));
    feld.setAttribute('aria-valuetext', `Sättigung ${Math.round(f.s * 100)} %, Helligkeit ${Math.round(f.v * 100)} %`);
    for (const b of liste.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.farbe === hex));
    return hex;
  };
  // Höchstens einmal pro Bild, damit das Ziehen flüssig bleibt
  let geplant = 0;
  const aendere = (neu: Partial<Hsv>) => {
    f = { ...f, ...neu };
    const hex = zeichne();
    cancelAnimationFrame(geplant);
    geplant = requestAnimationFrame(() => { speichereAkzent(hex); waehle(hex); });
  };

  const ziehe = (e: PointerEvent) => {
    const r = feld.getBoundingClientRect();
    aendere({ s: klemme((e.clientX - r.left) / r.width), v: 1 - klemme((e.clientY - r.top) / r.height) });
  };
  feld.onpointerdown = (e) => { feld.setPointerCapture(e.pointerId); ziehe(e); };
  feld.onpointermove = (e) => { if (feld.hasPointerCapture(e.pointerId)) ziehe(e); };
  feld.onkeydown = (e) => {
    const w = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, 0.03], ArrowDown: [0, -0.03] }[e.key];
    if (!w) return;
    e.preventDefault();
    aendere({ s: klemme(f.s + w[0]), v: klemme(f.v + w[1]) });
  };
  ton.oninput = () => aendere({ h: +ton.value });
  for (const farbe of VORSCHLAEGE) {
    const b = liste.appendChild(document.createElement('button'));
    b.type = 'button';
    b.dataset.farbe = farbe;
    b.style.background = farbe;
    b.ariaLabel = farbe === AKZENT_STANDARD ? 'Standardfarbe' : `Farbe ${farbe}`;
    b.onclick = () => aendere(hexZuHsv(farbe));
  }
  zeichne();
}
