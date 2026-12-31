/** Kleine Hilfeseite fürs Handy. Sie läuft ohne HTTPS, weil das Handy dem Zertifikat hier noch nicht vertraut. */
export const einrichtungsseite = (app) => `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Handy einrichten</title>
<style>
body{margin:0;padding:24px 18px 48px;background:#10131b;color:#f4f1ea;font:17px/1.5 system-ui,sans-serif;max-width:34rem;margin:auto}
h1{font-size:1.7rem;line-height:1.15;margin:0 0 8px}h2{font-size:1.15rem;margin:0}p{margin:8px 0}
a.k{display:block;text-align:center;padding:16px;margin:18px 0;border-radius:16px;background:#ffe9b8;color:#10131b;font-weight:700;text-decoration:none}
details{border:1px solid #394257;border-radius:14px;padding:14px 16px;margin:12px 0}summary{cursor:pointer;font-weight:700}li{margin:9px 0}ol{padding-left:22px}small{color:#a9b2c5}
</style>
<h1>Handy einrichten</h1>
<p>Dein Handy gibt den Standort nur an sichere Seiten weiter. Dafür muss es dem PC einmal vertrauen.</p>
<a class="k" href="/zertifikat.crt">1. Zertifikat laden</a>
<details id="a"><summary>2. Android: Zertifikat installieren</summary><ol>
<li>Öffne die <b>Einstellungen</b> und such oben nach <b>„CA-Zertifikat“</b>.</li>
<li>Tippe auf <b>CA-Zertifikat</b> und dann auf <b>Trotzdem installieren</b>.</li>
<li>Bestätige mit Deiner PIN oder Deinem Fingerabdruck.</li>
<li>Wähle unter Downloads die Datei <b>deutschland-entdecken.crt</b>.</li></ol>
<small>Ohne Suche findest Du es meist unter Sicherheit, Weitere Sicherheitseinstellungen, Verschlüsselung und Anmeldedaten, Zertifikat installieren.</small></details>
<details id="i"><summary>2. iPhone: Zertifikat installieren</summary><ol>
<li>Lade das Zertifikat oben mit <b>Safari</b> und tippe auf <b>Zulassen</b>.</li>
<li>Öffne <b>Einstellungen</b>, dann <b>Allgemein</b>, dann <b>VPN und Geräteverwaltung</b>.</li>
<li>Tippe auf <b>Deutschland entdecken</b> und auf <b>Installieren</b>.</li>
<li>Geh zurück zu <b>Allgemein</b>, dann <b>Info</b>, ganz unten <b>Zertifikatsvertrauenseinstellungen</b>.</li>
<li>Schalte <b>Deutschland entdecken</b> ein.</li></ol></details>
<a class="k" href="${app}">3. App öffnen</a>
<p><small>Das Zertifikat gilt nur für Adressen im Heimnetz. Wenn Du den Prototypen nicht mehr brauchst, lösch es an derselben Stelle wieder.</small></p>
<script>document.getElementById(/iPhone|iPad|Mac/.test(navigator.userAgent)?'i':'a').open=true</script></html>`;
