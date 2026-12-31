// Baut die Webseite und lädt sie auf GitHub Pages hoch (Zweig gh-pages). Aufruf: npm run veroeffentlichen
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { PROJEKT } from './pfade.mjs';

const lies = (...a) => execFileSync('git', a, { cwd: PROJEKT, encoding: 'utf8' }).trim();
const ziel = lies('remote', 'get-url', 'origin');
const [name, mail] = [lies('config', 'user.name'), lies('config', 'user.email')];
if (!mail.endsWith('@users.noreply.github.com')) throw new Error('Bitte zuerst die anonyme GitHub-Adresse als user.email einstellen.');

const ordner = mkdtempSync(join(tmpdir(), 'deutschland-entdecken-'));
try {
  await build({ root: PROJEKT, logLevel: 'error', build: { outDir: ordner, emptyOutDir: true } });
  writeFileSync(join(ordner, '.nojekyll'), '');
  const git = (...a) => execFileSync('git', a, { cwd: ordner, stdio: 'inherit' });
  git('init', '-q', '-b', 'gh-pages');
  git('add', '-A');
  git('-c', `user.name=${name}`, '-c', `user.email=${mail}`, '-c', 'core.autocrlf=false', 'commit', '-q', '-m', 'Webseite veröffentlichen');
  // Der Zweig enthält nur die fertige Webseite und wird jedes Mal ersetzt.
  git('-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'push', '-q', '--force', ziel, 'gh-pages');
  console.log('Hochgeladen. Nach etwa einer Minute ist die neue Fassung online.');
} finally {
  rmSync(ordner, { recursive: true, force: true });
}
