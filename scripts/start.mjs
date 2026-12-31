// Ein Befehl für alles: baut die Webseite und liefert sie per HTTPS im Heimnetz aus.
import { createServer } from 'node:http';
import { createSocket } from 'node:dgram';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { build, preview } from 'vite';
import { zertifikat } from './zertifikat.mjs';
import { einrichtungsseite } from './einrichtung.mjs';
import { DATEN, PROJEKT } from './pfade.mjs';

const APP = 5443;
const HILFE = 5480;
// Zum Ausprobieren ohne Handy: npm start -- --nur-hier
const nurHier = process.argv.includes('--nur-hier');

/** Die Adresse, über die der PC im Netz hängt. Es wird dabei nichts gesendet. */
const eigeneIp = () => new Promise((ok) => {
  const s = createSocket('udp4');
  s.on('error', () => ok(null));
  s.connect(53, '192.0.2.1', () => { const { address } = s.address(); s.close(); ok(address); });
});

const ip = nurHier ? '127.0.0.1' : await eigeneIp();
if (!ip || !/^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(ip)) {
  console.error(`\nIch finde keine Adresse im Heimnetz${ip ? ` (gefunden: ${ip})` : ''}.\nIst der PC im WLAN? Läuft vielleicht ein VPN? Schalte es kurz aus und starte neu.\n`);
  process.exit(1);
}
if (!existsSync(join(DATEN, 'kreise.json'))) {
  console.error('\nDie Kartendaten fehlen. Führe zuerst aus: npm run daten\n');
  process.exit(1);
}

const cert = zertifikat(ip);
await build({ root: PROJEKT, logLevel: 'error' });
const host = nurHier ? '127.0.0.1' : '0.0.0.0';
const app = `https://${ip}:${APP}`;
const hilfe = `http://${ip}:${HILFE}`;

try {
  await preview({ root: PROJEKT, logLevel: 'error', preview: { host, port: APP, strictPort: true, https: { key: cert.key, cert: cert.cert } } });
  await new Promise((ok, fehler) => {
    // Diese Seite gibt nur das öffentliche Zertifikat heraus, nie einen Schlüssel.
    createServer((req, res) => {
      if (req.url === '/zertifikat.crt') {
        res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="deutschland-entdecken.crt"' });
        return res.end(cert.caDer);
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(einrichtungsseite(app));
    }).on('error', fehler).listen(HILFE, host, ok);
  });
} catch (e) {
  console.error(e.code === 'EADDRINUSE' || /in use/.test(e.message) ? '\nDas Programm läuft schon in einem anderen Fenster. Schließ es dort zuerst.\n' : e);
  process.exit(1);
}

const qr = (t) => QRCode.toString(t, { type: 'terminal', small: true });
console.log(`
DEUTSCHLAND ENTDECKEN läuft. Handy und PC müssen im selben WLAN sein.

1. Nur beim ersten Mal auf jedem Handy: Zertifikat einrichten
   ${hilfe}
${await qr(hilfe)}
2. Danach immer: die App
   ${app}
${await qr(app)}
Zum Beenden dieses Fenster schließen oder Strg+C drücken.
`);
