import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJEKT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Bewusst außerhalb von OneDrive: private Schlüssel und große Rohdaten sollen nur auf diesem PC liegen. */
export const PRIVAT = join(homedir(), '.deutschland-entdecken');
export const ROH = join(PRIVAT, 'bkg');
export const DATEN = join(PROJEKT, 'public', 'daten');
