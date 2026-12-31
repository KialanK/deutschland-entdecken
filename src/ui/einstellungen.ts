export type Kartenstil = 'satellit' | 'buntglas';
const SCHLUESSEL = 'deutschland-entdecken/kartenstil';

export function ladeKartenstil(): Kartenstil {
  try {
    return localStorage.getItem(SCHLUESSEL) === 'buntglas' ? 'buntglas' : 'satellit';
  } catch {
    return 'satellit';
  }
}

export function einstellungen(knopf: HTMLButtonElement, dialog: HTMLDialogElement, waehle: (s: Kartenstil) => void) {
  const jetzt = ladeKartenstil();
  for (const r of dialog.querySelectorAll<HTMLInputElement>('input[name=stil]')) {
    r.checked = r.value === jetzt;
    r.onchange = () => {
      try { localStorage.setItem(SCHLUESSEL, r.value); } catch { /* gilt dann nur bis zum Neuladen */ }
      waehle(r.value as Kartenstil);
    };
  }
  knopf.onclick = () => dialog.showModal();
  // Tippen neben das Blatt schließt es
  dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
}
