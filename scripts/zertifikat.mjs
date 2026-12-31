// Eigene kleine Zertifizierungsstelle nur für das Heimnetz. Die Schlüssel bleiben in PRIVAT auf diesem PC.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { generateKeyPairSync } from 'node:crypto';
import forge from 'node-forge';
import { PRIVAT } from './pfade.mjs';

const { pki, asn1 } = forge;
const ORDNER = join(PRIVAT, 'zertifikat');
const pfad = (n) => join(ORDNER, n);
const TAG = 86_400_000;

function schluessel() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privat = pki.privateKeyFromPem(privateKey.export({ type: 'pkcs1', format: 'pem' }));
  return { privat, oeffentlich: pki.setRsaPublicKey(privat.n, privat.e) };
}

function grund(tage) {
  const c = pki.createCertificate();
  c.serialNumber = `00${randomBytes(15).toString('hex')}`;
  c.validity.notBefore = new Date(Date.now() - TAG);
  c.validity.notAfter = new Date(Date.now() + tage * TAG);
  return c;
}

/**
 * Beschränkt das Zertifikat auf private Heimnetz-Adressen. Selbst wenn der Schlüssel einmal in falsche Hände
 * käme, ließe sich damit keine echte Webseite wie eine Bank vortäuschen.
 */
function nurHeimnetz() {
  const T = asn1.Type, K = asn1.Class;
  const baum = (typ, inhalt) => asn1.create(typ, 7, false, inhalt);
  const ip = (hex) => baum(K.CONTEXT_SPECIFIC, forge.util.hexToBytes(hex));
  const netze = ['c0a80000ffff0000', '0a000000ff000000', 'ac100000fff00000', '7f000000ff000000'].map(ip);
  const name = asn1.create(K.CONTEXT_SPECIFIC, 2, false, 'localhost');
  const erlaubt = [...netze, name].map((x) => asn1.create(K.UNIVERSAL, T.SEQUENCE, true, [x]));
  const wert = asn1.create(K.UNIVERSAL, T.SEQUENCE, true, [asn1.create(K.CONTEXT_SPECIFIC, 0, true, erlaubt)]);
  return { id: '2.5.29.30', critical: true, value: asn1.toDer(wert).getBytes() };
}

function stelle() {
  if (existsSync(pfad('ca.key')) && existsSync(pfad('ca.crt'))) {
    const crt = pki.certificateFromPem(readFileSync(pfad('ca.crt'), 'utf8'));
    if (crt.validity.notAfter > new Date(Date.now() + 30 * TAG)) return { crt, key: pki.privateKeyFromPem(readFileSync(pfad('ca.key'), 'utf8')) };
  }
  const { privat, oeffentlich } = schluessel();
  const crt = grund(1095);
  crt.publicKey = oeffentlich;
  const name = [{ name: 'commonName', value: 'Deutschland entdecken (nur Heimnetz)' }];
  crt.setSubject(name);
  crt.setIssuer(name);
  crt.setExtensions([
    { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    { name: 'subjectKeyIdentifier' },
    nurHeimnetz(),
  ]);
  crt.sign(privat, forge.md.sha256.create());
  writeFileSync(pfad('ca.key'), pki.privateKeyToPem(privat), { mode: 0o600 });
  writeFileSync(pfad('ca.crt'), pki.certificateToPem(crt));
  return { crt, key: privat, neu: true };
}

/** Liefert Schlüssel und Zertifikat für die aktuelle Adresse des PCs. Nur die Stelle muss aufs Handy. */
export function zertifikat(ip) {
  mkdirSync(ORDNER, { recursive: true });
  const ca = stelle();
  const { privat, oeffentlich } = schluessel();
  const crt = grund(397);
  crt.publicKey = oeffentlich;
  crt.setSubject([{ name: 'commonName', value: ip }]);
  crt.setIssuer(ca.crt.subject.attributes);
  crt.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: [{ type: 7, ip }, { type: 7, ip: '127.0.0.1' }, { type: 2, value: 'localhost' }] },
    { name: 'authorityKeyIdentifier', keyIdentifier: ca.crt.generateSubjectKeyIdentifier().getBytes() },
  ]);
  crt.sign(ca.key, forge.md.sha256.create());
  return {
    key: pki.privateKeyToPem(privat),
    cert: pki.certificateToPem(crt),
    caDer: Buffer.from(asn1.toDer(pki.certificateToAsn1(ca.crt)).getBytes(), 'binary'),
    caPem: pki.certificateToPem(ca.crt),
    neu: !!ca.neu,
  };
}
