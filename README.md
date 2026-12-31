# Deutschland entdecken

Web-Prototyp: Du drückst „Gebiet entdecken“, und die Gemeinde, in der Du stehst, leuchtet auf der Karte auf. In der Kreisstadt wird der ganze Landkreis aufgedeckt. Das geht in Deutschland, Österreich und der Schweiz.

## Im Internet

**https://kialank.github.io/deutschland-entdecken/**

Läuft ohne den PC, ohne Zertifikat und auf jedem Handy. Der Fortschritt bleibt auf dem jeweiligen Gerät. Eine neue Fassung lädst Du mit `npm run veroeffentlichen` hoch. Geöffnete oder zwischengespeicherte Seiten merken das beim nächsten Öffnen selbst und laden sich einmal neu.

## Kartenstil

Über den Reglerknopf oben rechts: **Satellit** (Standard, schwarz-weiß, Entdecktes wird farbig) oder **Buntglas**. Dort wählst Du auch die **Akzentfarbe** für den Knopf und die Landkreis-Umrisse.

## Am PC starten (zum Weiterbauen)

Doppelklick auf **`Starten.cmd`**. Oder im Terminal in diesem Ordner: `npm start`

Das Fenster zeigt zwei Adressen mit QR-Code und muss offen bleiben. Das Handy muss im WLAN desselben Routers sein, an dem der PC hängt (Kabel am PC ist in Ordnung).

Nur am PC ausprobieren: `npm start -- --nur-hier`, dann https://localhost:5443 öffnen. Der Browser warnt dort vor dem Zertifikat, weil nur Dein Handy es kennt.

## Handy mit dem PC verbinden (nur zum Weiterbauen, einmal pro Handy)

1. **Netzwerk auf Privat stellen:** Windows-Einstellungen, Netzwerk und Internet, dann Ethernet oder die Eigenschaften Deines WLANs. Wähl dort **Privates Netzwerk**. Mach das nur in Deinem eigenen Heimnetz.
2. **Windows-Firewall:** Beim ersten Start fragt Windows nach Node.js. Setz den Haken nur bei **Private Netzwerke** und klick auf **Zugriff zulassen**.
3. **Ersten QR-Code** mit dem Handy scannen. Die Seite führt Dich durch das Zertifikat, für Android und iPhone. Am iPhone muss sie in Safari geöffnet sein.
4. **Zweiten QR-Code** scannen. Das ist die App. Beim ersten „Gebiet entdecken“ den Standort erlauben.

Das Handy erreicht die Seite nicht? Meist ist es im Gast-WLAN, der PC hat ein VPN an, oder die Firewall-Frage wurde weggeklickt. Dann in der Windows-Suche „App durch Windows-Firewall kommunizieren lassen“ öffnen und **Node.js** für **Privat** ankreuzen.

Ändert sich die Adresse des PCs, brauchst Du nur den neuen zweiten QR-Code, kein neues Zertifikat. Der Fortschritt gehört aber zur Adresse: Unter einer neuen Adresse beginnt er bei null. Fest bleibt sie, wenn Du dem PC im Router immer dieselbe Adresse gibst.

## Debug-Modus

Käfer-Symbol oben rechts. Auf die Karte tippen setzt den simulierten Standort, danach normal auf „Gebiet entdecken“ drücken. ★ heißt: Diese Gemeinde deckt den ganzen Kreis oder Bezirk auf. „Nochmal“ wiederholt die Animation, ohne etwas zu speichern. Der Debug-Fortschritt ist vom echten getrennt.

## Regeln

| Land | Gebiet | Was deckt es ganz auf? |
| --- | --- | --- |
| Deutschland | 294 Landkreise, 106 kreisfreie Städte | Kreisstadt. Liegt der Sitz außerhalb (32 Landkreise), die größte Gemeinde |
| Österreich | 79 Bezirke, 14 Statutarstädte, Wien | Sitz der Bezirkshauptmannschaft. Liegt er außerhalb (12 Bezirke), die größte Gemeinde |
| Schweiz | 135 Bezirke, Verwaltungskreise, Wahlkreise und Regionen | Offizieller Bezirkshauptort. Gibt es keinen (6 Bezirke), die größte Gemeinde |
| Schweiz | 9 Kantone ohne Bezirke (UR, OW, NW, GL, ZG, BS, AI, NE, GE) | Der Kantonshauptort deckt den ganzen Kanton auf |

- Wien zählt als eine Gemeinde. Im Bezirk Eferding zählt Eferding, obwohl die Behörde in Grieskirchen sitzt, und in Bern-Mittelland Bern statt Ostermundigen. Alle Hauptorte stehen in `scripts/hauptorte.json`.
- Große Schweizer Seen gehören zu keiner Gemeinde. Sie werden mit dem Bezirk aufgedeckt, an den sie am längsten grenzen.
- Freigeschaltet wird nur, wenn die Ortung auf 100 m genau ist und die nächste Grenze weiter weg ist als Ungenauigkeit plus 25 m. Die 25 m gleichen die vereinfachten Grenzen aus.
- Ein aufgedeckter Kreis zählt mit allen seinen Gemeinden. Kreisfreie Städte zählen als Kreis und als Gemeinde. Antippen des Zählers zeigt die Länder einzeln.

## Daten

| Land | Quelle | Stand | Gemeinden |
| --- | --- | --- | --- |
| Deutschland | BKG, VG250-EW, dl-de/by-2-0 | 31.12.2025 | 10.751, dazu 198 gemeindefreie Gebiete |
| Österreich | Statistik Austria, CC BY 4.0 | 1.1.2026 | 2.092 |
| Schweiz | swisstopo, swissBOUNDARIES3D, Quellenangabe Pflicht | 1.1.2027 | 2.098, dazu 13 Seen und Gemeinschaftsgebiete |

- `npm run daten` bereitet alles neu auf und lädt fehlende Dateien (rund 170 MB)
- `npm run daten:pruefen` vergleicht das Ergebnis mit den Originalen
- `npm test` prüft die Spielregeln

Alle Grenzen sind vereinfacht. Satellitenbild: EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0, **nur für nicht kommerzielle Nutzung**. Hintergrundkarte: OpenFreeMap © OpenMapTiles, Daten von OpenStreetMap.

## Wo liegt was

- `src/regeln` Spielregeln, ohne Karte und Oberfläche
- `src/karte` Karte, `src/animation` Animation, `src/ui` Standort und Debug-Feld
- `C:\Users\<Name>\.deutschland-entdecken` Rohdaten und private Schlüssel, bewusst außerhalb von OneDrive. Die Dateien mit `.key` nie weitergeben.
