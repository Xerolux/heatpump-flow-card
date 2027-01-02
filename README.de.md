![Heat Pump Flow Card](docs/brand/logo-plate.png)

[![HACS](https://img.shields.io/badge/HACS-custom-41BDF5.svg)](https://hacs.xyz/)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![release](https://img.shields.io/github/v/release/Xerolux/heatpump-flow-card?display_name=tag&color=0369a1)](https://github.com/Xerolux/heatpump-flow-card/releases/latest)
[![demo](https://img.shields.io/badge/live-demo-0ea5e9)](https://xerolux.github.io/heatpump-flow-card/)

<p align="center">
  <strong>Bei dir fließt das Heizwasser, bei mir der Kaffee. Danke für jeden Stern und jede Tasse! ☕</strong><br>
  <a href="https://github.com/Xerolux/heatpump-flow-card"><img src="https://img.shields.io/github/stars/Xerolux/heatpump-flow-card?style=for-the-badge&logo=github&logoColor=white&label=Stern%20geben&color=f7b52c" alt="Stern auf GitHub geben"></a>
  <a href="https://github.com/sponsors/xerolux"><img src="https://img.shields.io/badge/Sponsor%20on%20GitHub-ea4aaa?logo=githubsponsors&logoColor=white&style=for-the-badge" alt="Sponsor on GitHub"></a>
  <a href="https://www.patreon.com/c/Xerolux"><img src="https://img.shields.io/badge/Join%20on-Patreon-141518?logo=patreon&logoColor=white&style=for-the-badge" alt="Join on Patreon"></a>
  <a href="https://ko-fi.com/xerolux"><img src="https://img.shields.io/badge/Tip%20on-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white&style=for-the-badge" alt="Tip on Ko-fi"></a>
  <a href="https://www.buymeacoffee.com/xerolux"><img src="https://img.shields.io/badge/Buy%20Me%20A%20Coffee-xerolux-ffdd00?logo=buy-me-a-coffee&logoColor=black&style=for-the-badge" alt="Buy Me A Coffee"></a>
  <a href="https://paypal.me/xerolux"><img src="https://img.shields.io/badge/PayPal-xerolux-0070ba?logo=paypal&logoColor=white&style=for-the-badge" alt="PayPal"></a>
  <a href="https://ts.la/sebastian564489"><img src="https://img.shields.io/badge/Tesla-Referral-cc0000?logo=tesla&logoColor=white&style=for-the-badge" alt="Tesla referral"></a>
</p>

Ein animiertes Hydraulikschema für Home Assistant. Die Karte zeichnet deine
Heizungsanlage so, wie sie verrohrt ist – Wärmepumpe, Pufferspeicher,
Warmwasser, Photovoltaik, Solarthermie und bis zu sieben Heizkreise – und stellt
die Live-Werte genau dort dar, wo sie hingehören.

*[English version](README.md)* · **[Live-Demo](https://xerolux.github.io/heatpump-flow-card/)** · **[Wiki](https://github.com/Xerolux/heatpump-flow-card/wiki)**

![Layout „full“](docs/images/full.png)

## Was die Karte kann

* **Rohre transportieren Temperaturen.** Jedes Rohr wird nach der Temperatur
  eingefärbt, die es führt. Sind beide Enden bekannt, verläuft die Farbe
  *entlang des Rohres* – man sieht also, wie das Wasser auf dem Rückweg von den
  Heizkörpern abkühlt.
* **Was läuft, bewegt sich.** Der Ventilator der Wärmepumpe dreht sich (schneller
  bei höherer Verdichterlast), Umwälzpumpen laufen, und durch jedes
  durchströmte Rohr wandern Punkte. Inaktive Stränge werden abgedunkelt und
  stehen still.
* **Alles ist bedienbar.** Klick auf die Wärmepumpe schaltet sie ein oder aus,
  Klick auf einen Betriebsart-Chip wählt Heizen, Kühlen oder Warmwasser, Klick
  auf einen Sollwert öffnet ein Plus/Minus-Stellfeld. Langes Drücken öffnet
  immer den Info-Dialog.
* **Jeder Heizkreis antwortet für sich.** Dass Kreis A läuft, sagt nichts über
  Kreis D: jedes Panel, jede Pumpe und jedes Rohr zeigt den eigenen Zustand –
  und ein Schienenabschnitt endet dort, wo das Wasser endet: am letzten Kreis,
  der zieht.
* **Heizkurve.** Weise dem Heizkreis im Editor oder per [YAML](examples/22-heating-curve.yaml) die Steigung (`heat_curve_slope`), die Parallelverschiebung (`heat_curve_offset`) oder beides zu. Tippe auf das Kurvensymbol neben dem Statuspunkt. Beim Loslassen übernimmt die Entität den Wert.
* **Jeder Raum am Kreis hat seine Zeile.** Teilen sich mehrere Thermostate einen
  Heizkreis, listet der Kreis sie auf: wer von ihnen Wärme anfordert, und wie
  warm jeder Raum ist.
* **Die letzten 24 Stunden auf der Karte.** `timeline: true` hält Minute für
  Minute fest, was die Anlage tat – Heizen, Warmwasser, Abtauen, Kühlen,
  Bereitschaft –, im Browser, solange das Dashboard offen ist, und zeichnet
  es als Streifen mit den Stunden und der Zeit je Zustand.
* **Jeder Wärmeerzeuger.** `heatpump.kind` zeichnet, was die Wärme erzeugt, wo
  es keine Wärmepumpe ist – die Flamme eines Kessels, einen Pelletkessel mit
  seiner Schale, einen Fernwärmetauscher –, in jedem Layout, der Rest der Anlage
  unverändert.
* **Ein Kühlpuffer neben dem Heizspeicher.** `cooling_buffer` zeichnet einen
  zweiten Tank für Kaltwasser: Die Wärmepumpe lädt ihn, während sie kühlt, ein
  Heizkreis entnimmt ihm Wasser, während er kühlt – zwei Entscheidungen, die
  die Karte unabhängig voneinander trifft, sodass Warmwasser bereitet werden
  kann, während ein Kreis gespeicherte Kälte abruft.
* **Eine Vorbelegung für die IDM-Wärmepumpe.** `preset: idm` verdrahtet eine
  Karte mit dem, was die Integration veröffentlicht – wie das Gerät auch
  heißt; im visuellen Editor füllt sie das Formular, sobald sie gewählt ist.
* **Ein Diagnosebericht für ein Issue**, einen Klick im visuellen Editor
  entfernt: jede Entität mit ihrem Wert, und was fehlt. Die Auswahlfelder des
  Editors bieten nur, was ihr Feld lesen kann.
* **Neunzehn fertige Layouts** – von der kompakten Karte mit einem Kreis bis zur
  kompletten Anlage, mit oder ohne Warmwasser, PV, Solarthermie oder Puffer.
* **Grafischer Editor** – YAML ist möglich, aber nicht nötig.
* **Nichts ist Pflicht.** Fehlt ein Sensor, bleibt die Stelle einfach leer,
  statt dass die Karte kaputtgeht.
* Deutsche und englische Beschriftung – zusätzlich Französisch,
  Italienisch, Niederländisch, Polnisch und Tschechisch, mit Englisch als Rückfall für alles,
  was eine Übersetzung noch nicht erreicht hat –, helles und dunkles Theme, und
  `prefers-reduced-motion` wird respektiert.

## Layouts

Im Editor eine fertige Anlage auswählen oder `layout:` im YAML setzen. Das
Layout legt nur fest, was **standardmäßig** gezeichnet wird – jeder Abschnitt
lässt sich mit einem eigenen Block ergänzen oder mit `false` entfernen.

| `layout` | Speicher | Warmwasser | PV | Solarthermie | Heizkreise |
| --- | :-: | :-: | :-: | :-: | :-: |
| `compact` | ● | | | | 1 |
| `compact-dual` | ● | | | | 2 |
| `single` | ● | | | | 1 |
| `dual` | ● | | | | 2 |
| `triple` | ● | | | | 3 |
| `quad` | ● | | | | 4 |
| `dhw` | ● | ● | | | 1 |
| `dhw-dual` | ● | ● | | | 2 |
| `dhw-quad` | ● | ● | | | 4 |
| `pv-single` | ● | | ● | | 1 |
| `pv-dual` | ● | | ● | | 2 |
| `pv-dhw-dual` | ● | ● | ● | | 2 |
| `solar-dual` | ● | ● | | ● | 2 |
| `full` | ● | ● | ● | ● | 2 |
| `full-quad` | ● | ● | ● | ● | 4 |
| `direct` | | | | | 1 |
| `direct-dual` | | | | | 2 |
| `direct-dhw` | | ● | | | 2 |
| `narrow` | ● | ○ | | | 2 |

`narrow` stapelt die Anlage in eine Spalte – Wärmepumpe und Speicher oben,
Warmwasser und Heizkreise darunter – für Dashboard-Spalten halber Handybreite.
○ heißt: da, sobald konfiguriert; eine schmale Karte mit Photovoltaik,
Solarthermie oder Holzofen fällt auf die breite Szene zurück, denn die brauchen
die Breite.

Bis zu **sieben** Heizkreise (A–G) sind möglich – `circuits:` sticht immer das,
was das Layout mitbringt.

## Galerie

**`compact` – Wärmepumpe, Speicher, ein Kreis, passt in eine schmale Spalte**

![compact](docs/images/compact.png)

**`single` – ein Heizkreis mit allen Details**

![single](docs/images/single.png)

**`dual` – Heizkörper und Fußbodenheizung**

![dual](docs/images/dual.png)

**Mit hydraulischer Trennung (#44) – der Zwischenkreis der Wärmepumpe und der
Heizkreis dahinter, jeder mit seinem eigenen Temperaturpaar**

![Zwischenkreis](docs/images/intermediate.png)

**`dhw-dual` – Warmwasser und zwei Kreise, ohne PV, ohne Solarthermie**

![dhw-dual](docs/images/dhw-dual.png)

**Warmwasser von der Wärmepumpe (#64) – eine Hydraulikstation lädt den Tank
vor dem Pufferspeicher; sein Rohrpaar zweigt von den Rohren der Wärmepumpe ab
und kreuzt über dem Speicher, der Verteiler bleibt den Heizkreisen allein**

![Warmwasser von der Wärmepumpe](docs/images/dhw-from-heatpump.png)

**Kombispeicher (#64) – ein Tank, dessen obere Zone das Warmwasser hält und
deren untere Zone der Heizpuffer ist; das Warmwasser-Panel zeigt, was die Zone
verlässt**

![Kombispeicher](docs/images/combined-storage.png)

**Hydraulikweiche (#64) – kein Speicher, ein schlankes Gefäß zwischen dem
Kreis der Wärmepumpe und den Heizkreisen; das Umschaltventil auf der
Warmwasserbahn**

![Hydraulikweiche](docs/images/hydraulic-separator.png)

**Die letzten 24 Stunden – Heizen, Warmwasser, Abtauen, Kühlen und
Bereitschaft, Minute für Minute, mit den Uhrzeiten und der Zeit je Zustand**

![Die letzten 24 Stunden](docs/images/timeline.png)

**Ein Pelletkessel – eine Flamme über einer Schale Pellets statt des
Außengeräts, brennend, während der Kessel läuft**

![Ein Pelletkessel](docs/images/boiler.png)

**Fernwärme – der Wärmetauscher im Ring des Ventilators; die Leitung des Netzes
gibt ihre Wärme an die des Hauses ab**

![Fernwärme](docs/images/district-heating.png)

**`pv-dual` – mit Photovoltaik, ohne Solarthermie**

![pv-dual](docs/images/pv-dual.png)

**`full` – die komplette Anlage**

![full](docs/images/full.png)

**Kühlen – dieselbe Anlage an einem Sommertag: kalte Farben, fallende blaue
Wellen – hier passiv, der Ventilator steht still und eine EER ersetzt die
Arbeitszahl**

![kühlen](docs/images/cooling.png)

**Ein Kühlpuffer (#74) – ein zweiter Tank für Kaltwasser unter dem
Kombispeicher: Die Wärmepumpe bereitet Warmwasser, während der
Fußbodenheizkreis gespeicherte Kälte abruft, und zwischen den Speichern fließt
nichts**

![Kühlpuffer](docs/images/cooling-buffer.png)

**`narrow` – dieselbe Anlage in einer Spalte, für Dashboard-Spalten halber
Handybreite**

![schmal](docs/images/narrow.png)

**`direct-dhw` – ohne Pufferspeicher: die Wärmepumpe speist den Verteiler
direkt, hier mit vier Kreisen inklusive Gebläsekonvektor und Pool**

![ohne Pufferspeicher](docs/images/advanced.png)

**Jeder Heizkreis zeigt seinen eigenen Zustand.** A wird versorgt, C auch; B ist
über sein Zeitprogramm geparkt und D ist aus. Panels, Pumpen und Rohre folgen
jedem Kreis einzeln – nur der Verteiler führt Wasser, solange *irgendein* Kreis
zieht.

![vier Heizkreise mit unterschiedlichem Zustand](docs/images/circuits.png)

**Die elektrische Seite.** Die Wärmepumpe steht in Bereitschaft, das Dach speist
sie also nicht: Der Strom geht in die Batterie und ins Netz, und jeder Knoten
zeigt, in welche Richtung sein Strom fließt.

![Batterie, Netz und Wallbox](docs/images/electrics.png)

**Dunkles Theme** – die Karte übernimmt das Theme des Dashboards:

![dunkles Theme](docs/images/dual-dark.png)

## Installation

### HACS (empfohlen)

1. HACS → Drei-Punkte-Menü → **Benutzerdefinierte Repositories**
2. Repository: `https://github.com/Xerolux/heatpump-flow-card`, Kategorie
   **Dashboard** (in älteren HACS-Versionen *Lovelace*/*Plugin*)
3. **Heat Pump Flow Card** installieren, danach den Browser neu laden.

### Manuell

1. `dist/heatpump-flow-card.js` nach `config/www/heatpump-flow-card.js` kopieren.
2. Einstellungen → Dashboards → Drei-Punkte-Menü → **Ressourcen** →
   **Ressource hinzufügen**
   * URL: `/local/heatpump-flow-card.js`
   * Typ: **JavaScript-Modul**

**Eine andere Karte mit demselben Namen?** Element-Namen gelten dashboardweit,
und eine andere hydraulische Karte nutzt denselben Tag. Lädt jene Karte
zuerst, registriert sich diese als `heatpump-flow-card-xerolux` — die
Browser-Konsole sagt es — und das Dashboard spricht sie mit
`type: custom:heatpump-flow-card-xerolux` an. Beide Karten funktionieren.

## Schnellstart

Karte hinzufügen, nach **Heat Pump Flow Card** suchen und im Editor die
Entitäten auswählen. Das gleiche als YAML für eine kleine Anlage:

```yaml
type: custom:heatpump-flow-card
layout: single
heatpump:
  entity: switch.waermepumpe
  flow_temp: sensor.wp_vorlauf
  return_temp: sensor.wp_ruecklauf
buffer:
  top: sensor.puffer_oben
  bottom: sensor.puffer_unten
circuits:
  - type: radiator
    pump: binary_sensor.hk1_pumpe
```

Weitere Beispiele – auch eine Anlage ohne Puffer und eine mit vier Kreisen –
liegen in [`examples/`](examples). Beispiele, Entitäts-IDs und Screenshots sind
englisch gehalten; die Karte selbst spricht Deutsch, sobald Home Assistant es
tut – die Beschriftungen in der Zeichnung kommen aus der Sprache deiner
Home-Assistant-Instanz, jeder `name:` überschreibt sie.

## Vorbelegungen

Eine Integration benennt ihre Entitäten auf jeder Anlage gleich, bis auf den
Gerätenamen davor. Eine Vorbelegung kennt diese Namen und füllt eine Karte mit
dem, was die Instanz davon hat – im visuellen Editor füllt sie das Formular,
sobald sie gewählt ist, und die Karte wird mit normalen Entitäten gespeichert:

```yaml
preset: idm          # die IDM-Wärmepumpe: Navigator, AERO, iPump
```

Die Wärmepumpe mit Betriebsart und Werten, der Pufferspeicher, das Warmwasser
mit Sollwert, Zirkulation und Umschaltventil, jeder Heizkreis, den der Regler
anspricht – mit Pumpe, Mischer und Heizkurve, am Gerät der Wärmepumpe oder an
einem eigenen Gerät – und, wo die Anlage einen Kältespeicher hat, der
Kühlpuffer mit Temperatur und Verteilerpumpe; in jeder Benennung, die die
Integration durchlaufen hat, englisch wie deutsch. Die Vorbelegung nutzt weder
M61 (Heizkreis-Umschaltventil) noch rohe M62-Werte (Speicher-Umschaltventil,
unbestätigte Polarität) als Ladesignal, sondern den Lauf- und Kühlstatus.
Ein verifiziertes `cooling_buffer.charging` im YAML hat weiterhin Vorrang;
ein abgeschalteter Abschnitt bleibt aus.

## Die letzten 24 Stunden

```yaml
timeline: true
```

Ein Dashboard sieht seine Entitäten bei jeder Änderung einer beliebigen, also
kann die Karte Minute für Minute festhalten, was die Anlage tat, während er
offen ist – und im Browser speichern, sodass es einen Neuladen übersteht und
sich zu einem Tag summiert. Eine Lücke ohne Eintrag (das Dashboard war
geschlossen) nimmt den Zustand der Minute davor: nichts kam, also änderte sich
aus Sicht der Karte nichts. Der Streifen endet rechts mit jetzt; die Legende
summiert die Zeit je Zustand.

## Bedienen direkt in der Karte

Ein Klick tut das Naheliegende für die Entität hinter dem Element, langes
Drücken öffnet immer den Info-Dialog:

| Entität hinter dem Element | Ein Klick |
| --- | --- |
| `switch`, `light`, `fan`, `input_boolean`, `valve`, `humidifier` | schaltet um |
| `button`, `input_button`, `script`, `scene` | löst aus |
| `select`, `input_select` | öffnet die Auswahlliste |
| `number`, `input_number` | öffnet ein Plus/Minus-Stellfeld mit min/max/step |
| `climate` | öffnet HVAC-Modi und Solltemperatur |
| `water_heater` | öffnet Betriebsarten und Solltemperatur |
| `sensor`, `binary_sensor`, alles andere | öffnet more-info |

![Bedienfeld](docs/images/controls.png)

Bedienbare Werte bekommen eine gepunktete Unterstreichung, Betriebsart-Chips
einen kleinen Pfeil. Dafür gibt es zwei zusätzliche Felder:

```yaml
heatpump:
  mode: select.system_mode          # Chip an der Wärmepumpe, Klick wechselt die Betriebsart
circuits:
  - mode: climate.circuit_a         # Chip am Heizkreis
    target_temp: climate.circuit_a  # Sollwert dieses Thermostats
dhw:
  mode: water_heater.dhw            # Chip am Warmwasser
  boost: switch.onetime_dhw         # zusätzlicher Chip, ein Klick
```

Eine `climate`- oder `water_heater`-Entität als `target_temp`, `temp` oder
`room_temp` liest automatisch das passende Attribut – `target_temp:
climate.circuit_a` zeigt also den Sollwert und nicht das Wort „heat“.

Mit `controls: false` gibt es wieder nur die Info-Dialoge; einzelne Elemente
lassen sich weiterhin per `tap_action` überschreiben.

### Was sich zwischendurch zuschaltet

![Abtauen, mit laufendem Heizstab im Speicher](docs/images/extras.png)

Vier Dinge, die eine Wärmepumpe tut, die man leicht übersieht und hinterher
schlecht erklären kann:

* **Der zweite Wärmeerzeuger.** `aux_heat` und `aux_heat_power` ergänzen im
  Wärmepumpen-Panel eine Zeile, die aufleuchtet, solange die bivalente Stufe
  Last übernimmt – man sieht das Zuschalten, statt es später auf der
  Stromrechnung zu finden.
* **Abtauen.** Meldet die Wärmepumpe einen Abtauvorgang, steigt Dampf vom
  Außengerät auf und der Ventilatorring wird eisblau. Erkannt aus `status`
  (oder `mode`), oder aus einem eigenen `defrost`-Binärsensor.
* **Der Kältekreis.** `ref_discharge_temp`, `ref_condenser_temp`,
  `ref_liquid_temp` und `ref_suction_temp` zeichnen den Kältekreis ins
  Wärmepumpen-Panel – Verdichter, Verflüssiger, Expansionsventil und Verdampfer
  – mit den vier Messpunkten nummeriert im Kreis und darunter aufgelistet. Der
  Verdichter dreht und der Kreis fließt, solange der Verdichter läuft – nach
  `compressor`, wenn gesetzt, sonst nach dem Zustand der Wärmepumpe. Ein Sensor
  genügt, um ihn anzuzeigen; fehlende bleiben leer, und mit `ref_circuit: false`
  ist er wieder aus. Dazu kommen die beiden Seiten des Kreises: `ref_condenser_pressure`
  und `ref_suction_pressure` (Hoch- und Niederdruck) sowie die vom Regler
  **berechneten** `ref_condensation_temp` und `ref_evaporation_temp` –
  Kondensations- und Verdampfungstemperatur, die kein Sensor misst. Wer
  `ref_superheat: { calculate: true }` und `ref_subcooling: { calculate: true }`
  setzt, bekommt zusätzlich die beiden Differenzen, an denen ein Kältetechniker
  zuerst liest: Sauggas minus Verdampfung und Kondensation minus
  Flüssigkeitsleitung, in Kelvin. Die Hochdruckseite steht links, die
  Niederdruckseite rechts; alles, was kein Sensor misst, trägt eine
  gestrichelte Markierung (#52).
* **Ein Heizstab im Speicher.** Ein Heizstab bei `buffer` oder `dhw` – ein my-PV
  AC-Thor, ein Booster, eine Notheizung – wird gezeichnet, sobald *eines* der
  Felder `heater`, `heater_power`, `heater_temp`, `heater_mode` gesetzt ist:
  Eine Anlage, deren einzige Rückmeldung das Leistungsmesser des Stabs ist,
  setzt nur `heater_power`. Er glüht, solange er Leistung zieht (ab
  `heater_power.threshold` Watt), beschriftet mit Namen, Leistung und – über
  `heater_temp` – seiner eigenen Temperatur. Mit `heater_mode` bietet ein Klick
  Aus / Automatik / Boost an.

```yaml
heatpump:
  mode: select.system_mode        # was sie tun soll, und worüber du es änderst
  status: sensor.operating_state  # was sie gerade tatsächlich tut
  aux_heat: binary_sensor.second_heat_generator
  aux_heat_power: sensor.heating_element_power
  ref_discharge_temp: sensor.hp_ref_discharge_gas
  ref_condenser_temp: sensor.hp_ref_condenser
  ref_liquid_temp: sensor.hp_ref_liquid_line
  ref_suction_temp: sensor.hp_ref_suction_gas
buffer:
  heater: switch.ac_thor
  heater_power: sensor.ac_thor_power
```

### Ein Wert aus mehreren Entitäten

Vier Wechselrichter, zwei Batterien, drei Raumfühler – jeder Wert nimmt auch
eine Liste und macht daraus eine Zahl:

```yaml
pv:
  power:                       # wird summiert
    - sensor.inverter_1_ac_power
    - sensor.inverter_2_ac_power
    - sensor.inverter_3_ac_power
    - sensor.inverter_4_ac_power
  battery:                     # wird gemittelt, weil es ein Prozentwert ist
    - sensor.battery_1_soc
    - sensor.battery_2_soc
```

Leistungen, Energien und Durchflüsse werden **summiert**, Prozentwerte und
Temperaturen **gemittelt** – in der Einheit der ersten Entität, ein kW-Zähler
unter W-Zählern wird also erst umgerechnet, und formatiert, wie Home Assistant
einen einzelnen Sensor formatiert. Über die Langform lässt sich das
überschreiben – zusammen mit den üblichen Zusätzen:

```yaml
power:
  entities: [sensor.inverter_1_ac_power, sensor.inverter_2_ac_power]
  combine: max               # sum (Standard), avg, min, max, first
  name: Dach
  decimals: 1
```

Fehlende oder nicht verfügbare Entitäten werden übersprungen, statt die Summe
zu verfälschen; ein Klick öffnet die erste Entität der Liste.

## Größe

Die Karte füllt die Spalte, die sie bekommt, und skaliert die Zeichnung auf
diese Breite – es ist ein einziges SVG, also bleibt sie in jeder Größe scharf.
In einem Sections-Dashboard fordert sie die volle Spaltenbreite und eine Höhe,
die mit der Zahl der Verbraucher wächst – und mit den Räumen, die ein Heizkreis
aufführt; die **Grid-Optionen** von Home
Assistant an der Karte (drei Punkte → *Bearbeiten* → Layout) überschreiben
beides, wenn du es schmaler oder höher willst.

Eine Dashboard-Spalte ist trotzdem oft schmaler, als das Schema gezeichnet ist –
auf dem Handy im Hochformat wird die ganze Anlage briefmarkengroß. Dafür ist die
**Lupe unten rechts** da: Sie hebt die laufende Karte in eine bildschirmfüllende
Ebene, dieselbe Szene mit denselben Animationen, skaliert auf den Bildschirm, den
du gerade in der Hand hast. Drehst du das Handy, passt sie sich neu an; am
Monitor wird sie einfach groß. Escape, ein Klick neben die Karte oder die
Schaltfläche selbst bringen sie zurück.

Kleiner als drei Viertel der Größe, für die sie gezeichnet wurde, wird die
Zeichnung nie – darunter sind die Beschriftungen nicht mehr lesbar. Auf einem
schmalen Bildschirm bekommst du also ein lesbares Schema, das seitlich scrollt,
statt einer kleineren Briefmarke. Nach oben gibt es ebenfalls eine Grenze: Ein
4K-Schirm wird bequem darunter gefüllt, und jenseits des Dreifachen der
Designgröße würde die Zeichnung nur größer, nicht lesbarer – auf einem 4K- oder
8K-Panel hört sie deshalb dort auf und wird stattdessen zentriert.

`zoom: false` entfernt die Schaltfläche.

## Optionen

### Karte

| Option | Typ | Standard | Beschreibung |
| --- | --- | --- | --- |
| `type` | string | — | `custom:heatpump-flow-card` |
| `layout` | string | `dual` | `compact`, `single`, `dual` oder `full` |
| `style` | string | `classic` | `technical` oder `soft` – siehe [Grafikstile](#grafikstile) |
| `title` | string | — | Überschrift der Karte |
| `animation` | boolean | `true` | Punkte durch die Rohre bewegen |
| `flow_speed` | number | `1` | Geschwindigkeit, `0.1` – `5` |
| `temperature_colors` | boolean | `true` | `false` = Vorlauf rot, Rücklauf blau |
| `controls` | boolean | `true` | `false` = jeder Klick öffnet nur more-info |
| `zoom` | boolean | `true` | Die Lupe, die die Karte bildschirmfüllend öffnet |
| `timeline` | boolean | `false` | Die letzten 24 Stunden unter der Anlage: was sie tat, Minute für Minute |
| `preset` | string | — | `idm` verdrahtet die Karte mit dem, was die Integration veröffentlicht; das YAML gewinnt Feld für Feld |
| `electrics_style` | string | `tiles` | `tiles`, `flow` (runde Knoten auf einer Linie) oder `hub` (Verbindungen zwischen Quellen und Geräten) |
| `heatpump` | object | `{}` | siehe unten |
| `buffer` | object \| `false` | sichtbar | Pufferspeicher |
| `dhw` | object \| `false` | nur `full` | Warmwasser |
| `pv` | object \| `false` | nur `full` | Photovoltaik |
| `solar` | object \| `false` | nur `full` | Solarthermie |
| `wood_stove` | object \| `false` | aus | Zweiter, von Hand beschickter Wärmeerzeuger — siehe unten |
| `cooling_buffer` | object \| `false` | aus | Ein zweiter Tank für Kaltwasser neben dem `buffer` – siehe unten |
| `circuits` | Liste \| number | 1–2 Kreise | Heizkreise, bis zu 7 (A–G); eine nackte Zahl erzeugt so viele Platzhalter-Kreise |

### `heatpump`

| Option | Beschreibung |
| --- | --- |
| `name` | Beschriftung, Standard „Wärmepumpe“ |
| `entity` | Klick auf die Wärmepumpe schaltet diese Entität |
| `state_entity` | Entscheidet, ob die Wärmepumpe als laufend gilt |
| `mode` | Betriebsart; `Heizen`/`Kühlen`/`Warmwasser`/`Abtauen`/`Bereitschaft` werden aus dem Statustext erkannt, bei `climate`-Entitäten wird `hvac_action` automatisch verwendet |
| `power`, `cop`, `outside_temp`, `compressor` | Werte neben dem Außengerät – jeder konfigurierte wird angezeigt, die Verdichterlast bestimmt zusätzlich die Drehzahl des Ventilators |
| `thermal_power` | Thermische Leistung, eigenes Readout – ein Wärmemengenzähler oder `{ calculate: true, power: sensor.wp_leistung, cop: sensor.cop }` rechnet sie aus Aufnahme mal COP (#41) |
| `alarm`, `message` | Eine Störung rahmt das Panel rot; der Meldungstext des Reglers landet in der Statusleiste unter der Anlage |
| `reason`, `smart_grid`, `cycles_today`, `defrosts_today` | Statusleiste unter der Anlage: warum sie läuft, der SG-Ready-Status, die Verdichter- und Abtaustarts des Tages |
| `defrost_in` | Minuten bis zum nächsten Abtauen, als Status-Chip: „Abtauen in: 38 Min.“. Eine nackte Zahl bekommt ihre Einheit; meldet der Regler keine, verschwindet der Chip |
| `cop` (Langform) | `{ calculate: true, thermal_power: sensor.heizleistung, power: sensor.wp_leistung }` rechnet die Arbeitszahl direkt in der Karte aus zwei Zählern; `decimals` optional (Standard 2). Ein einfacher COP-Sensor bleibt unterstützt |
| `sparkline` (Langform) | `sparkline: true` (oder `{ hours: n }`, 1–168) zeichnet hinter jeden Zahlenwert seine jüngste Historie als leise Kurve — die Stundenscheiben des Recorders, solange die fehlen eine Minute-für-Minute-Aufzeichnung der Karte. Eine berechnete Arbeitszahl teilt ihre beiden Serien Scheibe für Scheibe, eine berechnete Heizleistung multipliziert ihre beiden |
| `eer` | Das Kühl-Pendant zur Arbeitszahl — ein einfacher Sensor, oder `{ calculate: true, power: …, thermal_power: … }` aus zwei Zählern |
| `passive_cooling` | Binärsensor (oder ein Statustext „natürliche/passive Kühlung“) — der Ventilator steht still und die Wellen fallen sanft, weil kein Verdichter läuft |
| `energy_thermal`, `energy_electric` | Die Tagesbilanz als Status-Chips: ein einfacher Heute-Zähler (kWh), oder `{ entity: <Lebenszähler>, today: true }` summiert die Rekorder-Scheiben seit Mitternacht |
| `spf` (oder `jaz`) | Die Jahresarbeitszahl als Status-Chip: `{ thermal: <kWh-Zähler>, electric: <kWh-Zähler>, period: day\|week\|month\|year }` — die eine Energiesumme durch die andere |
| `fan` | `false` für Sole/Wasser- oder Wasser/Wasser-Geräte: kein Außengerät-Ventilator — stattdessen zwei Sole-Anschlüsse — und kein Abtau-Dampf |
| `cooling` | Binärsensor, der die Kühl-Darstellung erzwingt; ohne ihn genügt ein Status-/Modustext „Kühlen“ — die Rohre tragen ihre kalten Farben, die Wellen der Emitter fallen kühlblau, der Ventilatorring wird blau |
| `flow_temp`, `return_temp` | Färben und beschriften die Rohre zum Speicher |
| `intermediate_flow_temp`, `intermediate_return_temp` | Für eine Anlage mit hydraulischer Trennung (#44): der eigene Kreis der Wärmepumpe, zwischen Wärmepumpe und Wärmetauscher. Das Paar sitzt auf den Rohren von der Wärmepumpe zum Speicher und färbt sie; `flow_temp` / `return_temp` rücken dafür an den Speicherausgang und zeigen, was der Heizkreis bekommt. Braucht einen Pufferspeicher |
| `power_threshold` | Watt, ab denen die Wärmepumpe als laufend gilt (Standard `20`) |

Ohne `state_entity` wird der Reihe nach `power` > Schwelle, `compressor` > 0 und
zuletzt der Zustand von `entity` ausgewertet.

### `buffer`

`name`, `entity`, `combined`, `separator`, `top`, `middle`, `bottom`, `charge`,
`heater`, `heater_power`, `heater_temp`, `heater_mode`

`separator: true` ist eine Hydraulikweiche statt eines Speichers: ein schlankes
Gefäß, das nur den Kreis der Wärmepumpe von den Heizkreisen entkoppelt (#64).
Keine Schichten, kein Ladezustand – seine Farbe ist der Vorlauf der Wärmepumpe
oben, ihr Rücklauf unten –, und alles, was zum Tank führt, führt zu seinen
Kanten. Mit `dhw.source: heatpump` wird das Umschaltventil auf der
Warmwasserbahn gezeichnet, seine Nadel folgt `changeover_valve`.

Der Speicher wird mit einem Verlauf zwischen den Schichttemperaturen gefüllt.
`charge` erscheint unter dem Namen. Mit `buffer: false` speist die Wärmepumpe
die Heizkreise direkt.

`combined: true` ist ein Kombispeicher: ein Tank, dessen obere Zone das
Warmwasser hält und dessen untere Zone der Heizpuffer ist (#64). Der Tank wird
mit zwei Zonen und einer gestrichelten Linie dazwischen gezeichnet – die
Schichtsensoren des `dhw`-Abschnitts sind die Pillen der oberen Zone, die des
Puffers die der unteren. Mit `dhw.changeover_valve` verzweigt der Vorlauf in
die obere Warmwasserzone oder die untere Heizzone (#81). Nur der bestätigte
Ladepfad bewegt sich. Ohne konfiguriertes Ventil bleibt das ursprüngliche Schema
mit einem Einlass. Die Heizkreise ziehen unter der Linie; Hahn oder
Frischwasserstation sind separat mit der oberen Zone verbunden. Ein Heizstab in einer der Zonen nimmt ein Band am
Grund der Zone.

### `dhw`

`name`, `entity`, `source`, `type`, `temp`, `top`, `middle`, `bottom`,
`target_temp`, `charge`, `pump`, `circulation`, `flow_rate`, `mode`, `status`,
`changeover_valve`, `boost`, `heater`, `heater_power`

`flow_rate` sind die Liter pro Minute der Warmwasserstation – eine Badge unter
dem Tanks-Einlass, die pulsiert, während Wasser gezapft wird; über 0,5 l/min
(oder `threshold`) zählt der Tank als laufend.

`changeover_valve` nennt das Ventil, das die Wärmepumpe entweder auf die
Heizkreise oder auf den Tank schaltet – in der iDM-Integration das *Ventil
Heizung/Warmwasser (Web)*. Auch der genaue iDM-Ventilwert `Vorrang` bedeutet
Warmwasser. Solange die Wärmepumpe läuft und das Ventil
Warmwasser meldet, lädt der Tank, und jeder Heizkreis ohne eigene Pumpe steht
still; ein Kreis mit benannter Pumpe zeigt weiter, was sie meldet. Ein Ventil,
das auf Warmwasser steht, während die Wärmepumpe stillsteht, ändert nichts.

Neben dem Tank zeigt das Panel Ist-Temperatur, Sollwert, Ladezustand und Pumpe:
drei Werte, ein vierter, wo das Panel breit genug ist.

Werden `top`, `middle` oder `bottom` benannt – wie beim Pufferspeicher –,
verbreitert sich der Tank und wird mit einem Verlauf zwischen den
Schichttemperaturen gefüllt, eine Pille pro konfigurierter Schicht.
`circulation` zeichnet die Warmwasser-Zirkulationspumpe als drehende Pumpe
unter dem Tank, solange sie läuft.

`source: heatpump` ist für eine Anlage mit Hydraulikstation (#64): Ihr
Umschaltventil lädt das Warmwasser mit dem Wasser der Wärmepumpe selbst, noch
vor dem Pufferspeicher, und nur die Heizkreise werden vom Puffer gespeist. Der
Tank hängt dann an den Rohren der Wärmepumpe – sein Rohrpaar zweigt vor dem
Speicher ab und kreuzt über ihm auf zwei eigenen Bahnen – und der Verteiler
gehört den Heizkreisen allein.

`type: station` ist Warmwasser ohne eigenen Speicher: Trinkwasser, das eine
Frischwasserstation oder ein in der Wärmepumpe oder im Pufferspeicher
integriertes Modul nach Bedarf erwärmt. Das Panel zeichnet dann an Stelle des
Speichers einen Plattenwärmetauscher, gefärbt nach seiner Austrittstemperatur
und leuchtend, solange die Station arbeitet; `temp` ist der Wert, ein
benannter Schichtsensor wird zum eigenen Wert. `source` entscheidet weiter,
woher die Station ihre Wärme nimmt. Bei einem Kombispeicher umreißt
`type: tank_in_tank` den Innentank, der das Trinkwasser in der Warmwasserzone
hält.

### `cooling_buffer`

`name`, `entity`, `top`, `middle`, `bottom`, `temp`, `charging`, `pump`

Ein zweiter Tank für Kaltwasser neben dem Heizspeicher (#74), im breiten wie
im schmalen Layout unter diesem gezeichnet. Die Wärmepumpe lädt ihn, während
sie kühlt, ein Heizkreis entnimmt ihm Wasser, während er kühlt – zwei
Entscheidungen, die die Karte unabhängig voneinander trifft, sodass Warmwasser
bereitet werden kann, während ein Kreis gespeicherte Kälte abruft, ohne dass
zwischen den Speichern etwas fließt. Er braucht einen `buffer`: Ohne
Heizspeicher gibt es nichts, woran er stehen könnte.

Die Schichten füllen den Tank wie beim Heizspeicher, eine Pille je Sensor;
`temp` ist ein einzelner Wert, wo keine Schicht genannt ist. Zwei Signale
lenken ihn, beide optional:

* `charging` – ein Binärsensor, der sagt, dass die Wärmepumpe den Kühlpuffer
  *gerade* lädt, etwa eine verifizierte Rückmeldung der primären Speicherumschaltung.
  iDM M61 oder rohe M62-Werte dafür nicht verwenden. Ohne ihn liest die
  Karte die Anlage: Die Wärmepumpe läuft und kühlt, ihr Wasser ist nicht auf
  Warmwasser gerichtet. Eine Kälteanforderung bei stehender Wärmepumpe bewegt
  nichts, und ohne jedes Kühlsignal bleibt der kalte Pfad für sich inaktiv.
* `pump` – ein Binärsensor, der sagt, dass die Heizkreise *gerade* aus dem
  Kühlpuffer ziehen. Der `cooling_pump` des Kreises kommt zuerst; ohne beides
  zieht ein laufender Kreis, den die Karte ohnehin als kühlend liest, kalt –
  ein Kreis, dessen Wellen fallen, sollte nicht am heißen Speicher trinken.

Warmwasser zieht nie kalt. Auf den Verteilern bewegt sich ein Abschnitt nur
für einen laufenden Verbraucher, dessen Weg von seinem Speicher ihn kreuzt,
und die Rohre färben nach dem Speicher, aus dem der Kreis zieht. Während der
Puffer geladen wird, sinken seine Blasen – Kälte setzt sich ab. Siehe das
[Beispiel](examples/23-cooling-buffer.yaml).

### `pv` / `solar`

| Abschnitt | Optionen |
| --- | --- |
| `pv` | `name`, `entity`, `power`, `battery`, `grid`, `battery_power`, `grid_power`, `wallbox`, `house`, `threshold` (Watt, Standard `5`) |
| `solar` | `name`, `entity`, `collector_temp`, `flow_temp`, `return_temp`, `pump`, `yield` |

Der Solarkreis wird in den Boden des Pufferspeichers gezeichnet und braucht
deshalb einen Puffer.

### Die elektrische Seite

Sobald `battery_power`, `grid_power`, `wallbox` oder `house` gesetzt ist,
zeichnet die Karte unter der Anlage eine Stromschiene. Photovoltaik, Batterie,
Netz, Wallbox, Haus, Wärmepumpe und ein Heizstab im Speicher hängen daran, und
**jeder Knoten entscheidet selbst, in welche Richtung sein Strom fließt** –
steht die Wärmepumpe in Bereitschaft, wandert die Sonne also sichtbar in die
Batterie und ins Netz statt in eine Maschine, die nicht läuft.

```yaml
pv:
  power: [sensor.wechselrichter_1, sensor.wechselrichter_2]
  battery: sensor.batterie_ladestand    # Prozent, steht neben dem Namen
  battery_power: sensor.batterie_leistung # + laden, - entladen
  grid_power: sensor.netz_leistung        # + Bezug, - Einspeisung; ggf. unten umdrehen
  wallbox: sensor.wallbox_leistung        # openWB oder jede andere
  house:
    calculate: true                       # Netto-PV + Netz - Wallbox
```

Zähler sind sich nicht einig, welche Richtung positiv zählt. Zeigt ein Pfeil
falsch herum, dreht man genau diese Entität um:

```yaml
  grid_power:
    entity: sensor.netz_leistung
    invert: true
```

Die Wärmepumpe hängt über ihr eigenes `power` an der Schiene, ein Heizstab im
Speicher über `heater_power` – beides muss man nicht doppelt eintragen.
`electrics: false` auf oberster Ebene schaltet die Schiene wieder ab.

`house` kann weiterhin eine normale Home-Assistant-Entität sein. Mit
`calculate: true` berechnet die Karte den restlichen Hausverbrauch aus der
Netto-Wechselrichterleistung plus dem normalisierten Netzwert, abzüglich der
separat gezeigten Wallbox. Dabei rechnet sie auch gemischte W- und kW-Sensoren
korrekt in Watt um.

**Enthält der Hauszähler einige der großen Verbraucher selbst**, zählt der Bus
sie doppelt. Man nennt, was er schon enthält, und die Karte lässt sie aus der
Hausanzeige heraus:

```yaml
  house:
    entity: sensor.hausverbrauch
    subtract: [heatpump, wallbox, consumers]   # beliebig aus diesen drei
```

**Eigene große Verbraucher** — Klimaanlage, Trockner, Serverschrank — bekommen
eigene Knoten, statt sich im `house`-Wert zu verstecken:

```yaml
  consumers:
    - entity: sensor.klima_leistung
      name: Klima
    - entity: sensor.trockner_leistung
```

Bis zu vier Verbraucher; jeder animiert nur, während er Leistung zieht.

**Der Look der Schiene** folgt `electrics_style` auf der Karte. `tiles`
(Standard) zeichnet rechteckige Kacheln unter einer kräftigen Energielinie;
`flow` zeichnet runde Knoten auf einer dünnen, durchgehenden Linie. `hub` ordnet
PV oben, Netz links, Batterie unten sowie Haus und einzelne Geräte rechts an.
Gebogene Verbindungen tragen die Farbe ihrer Quelle. Beide Stile zeigen ganze
Namen und skalieren Leistungswerte in W/kW.

`pv.flow_threshold` stellt die Totzone in Watt ein (Standard 25). Flow-Segmente
benötigen übereinstimmende Messwerte auf beiden Seiten; Messrauschen versorgt
dadurch kein inaktives Endgerät. Die Hub-Verteilung ist als **Schätzung aus den
Netto-Messwerten** gekennzeichnet. PV, entladende Batterie und Netzbezug decken
in dieser Reihenfolge den gemessenen Bedarf, begrenzt auf die Messwerte beider
Enden. Siehe [Hub-Beispiel](examples/12-energy-hub.yaml) und
[Konfigurationsdetails](docs/wiki/Configuration-de.md#stromfluss-als-linie-oder-hub).

![Optionaler Energie-Hub mit Demowerten](docs/images/energy-hub.png)

### `wood_stove`

Ein zweiter, von Hand beschickter Wärmeerzeuger — Holzofen, Pelletofen,
alles, was man selbst füllt und entzündet statt einen Kompressor laufen zu
lassen — hängt neben der Wärmepumpe an eigenen Rohren am Pufferspeicher.
Bewusst schlicht: keine Leistung, keine Arbeitszahl, kein Betriebsart-Chip,
weil es das für etwas, das man mit Scheiten lädt, nicht gibt.

```yaml
wood_stove:
  entity: binary_sensor.holzofen         # Klick schaltet; sein Zustand sagt auch „brennt“
  state_entity: binary_sensor.holzofen_brennt
  status: sensor.holzofen_status         # gemeldeter Zustand, falls vorhanden
  flow_temp: sensor.holzofen_vorlauf
  return_temp: sensor.holzofen_ruecklauf
```

Er ist aus, solange er nicht genannt wird — jede bestehende Konfiguration
behält ihr Aussehen. Er speist nur den Pufferspeicher, so wie der
Solarthermie-Kreis, nicht aber direkt die Heizkreise.

### `circuits[]`

| Option | Beschreibung |
| --- | --- |
| `name` | Beschriftung |
| `type` | `radiator`, `underfloor`, `fancoil`, `pool` oder `generic` |
| `entity` | Klick auf den Heizkreis schaltet diese Entität |
| `flow_temp`, `return_temp` | Temperaturen und Rohrfarben |
| `heat_curve_slope`, `heat_curve_offset` | Optionale Steigung und Parallelverschiebung. Verwende pro Wert eine beschreibbare Entität vom Typ `number` oder `input_number`. Mit `controls: false` öffnet sich die Detailansicht der ersten Entität. |
| `room_temp`, `target_temp`, `humidity` | Weitere Werte (vier werden angezeigt) |
| `mode` | Chip mit der Betriebsart (`select`, `climate` oder einfacher Sensor) |
| `pump` | Umwälzpumpe, bestimmt auch, ob der Kreis durchströmt wird |
| `cooling_pump` | Binärsensor: Dieser Heizkreis zieht gerade aus dem `cooling_buffer` (#74) |
| `valve` | Mischer, wird als Prozentwert unter dem Symbol angezeigt |
| `rooms` | Jeder Raum am Kreis, unter den Werten aufgeführt: ein Statuspunkt für seine Anforderung, sein Name und seine Temperatur (#60) |

Ein Heizkreis gilt als aktiv, wenn seine `pump` an ist. Ohne Pumpe parkt ihn
eine `mode` mit *aus*, *off*, *standby*, *idle* oder *geschlossen*, sonst zählt
die Mischerstellung, dann `entity` – dann, wo der Kreis seine `rooms` aufführt,
ob einer von ihnen Wärme anfordert – und erst wenn nichts davon konfiguriert
ist, der Zustand der Wärmepumpe.

Wo jedes Thermostat einer Etage Wärme anfordern kann, listet `rooms` sie alle –
bis zu acht, zwei pro Zeile unter den Werten des Heizkreises, jeder mit einem
Punkt, der grün ist, solange der Raum Wärme anfordert, und der Raumtemperatur
neben seinem Namen. Ein Tipp bedient den Raum, und der grafische Editor nimmt
die Räume eines Kreises in einem Auswahlfeld auf, mit einem Namen pro Raum. Siehe
[die Heizkreis-Optionen](docs/wiki/Configuration-de.md#circuits).

### Langform für jeden Wert

Jeder Wert akzeptiert eine Entitäts-ID oder ein Objekt:

```yaml
heatpump:
  power:
    entity: sensor.wp_leistung
    name: Aufnahme
    decimals: 0
    unit: W
    attribute: null        # statt des Zustands ein Attribut lesen
    sparkline: true        # die letzten 24 h hinter den Wert zeichnen
    tap_action:
      action: more-info
```

`sparkline` (oder `sparkline: { hours: 12 }`) holt die Stundenscheiben der
Langzeit-Statistik aus dem Recorder und zeichnet sie hinter Bezeichnung und
Wert; solange es keine Statistik gibt, führt die Karte selbst Minute für
Minute Buch. Ein Hover über die Kurve nennt Fenster, Mittel und Spanne. Ein
Wert, der aus einer ganzen Reihe von Entitäten gespeist wird, zeichnet keine
Kurve – es gäbe keine eine Serie.

`attribute` liest statt des Zustands ein Attribut, und die Karte beobachtet es
wie einen Zustand: Der Wert folgt dem Attribut.

`tap_action` und `hold_action` folgen der üblichen Home-Assistant-Syntax
(`more-info`, `toggle`, `navigate`, `url`, `perform-action`, `none`) und lassen
sich an jedem Element setzen – Wärmepumpe, Speicher, Heizkreis oder einzelner
Wert. Ohne Angabe werden schaltbare Entitäten umgeschaltet, alles andere öffnet
den Info-Dialog.

## Farben

Rohre und Werte folgen einer Temperaturskala: tiefblau unter 0 °C, hellblau um
15 °C, neutrales Grau bei Raumtemperatur, Bernstein ab 30 °C, Orange ab 40 °C
und Rot ab 50 °C. Werte nahe der Raumtemperatur behalten die normale Textfarbe,
damit sie lesbar bleiben. Mit `temperature_colors: false` gibt es das klassische
Schema Vorlauf rot / Rücklauf blau. Eine Anlage, die °F oder K meldet, wird nach
ihrem Celsius-Pendant gefärbt.

## Grafikstile

```yaml
style: technical   # oder soft; classic ist der Standard und wird nie geschrieben
```

Drei Looks für dieselbe Zeichnung. Ein Stil ändert Linienstärken, Ecken,
Füllungen und zwei Symbole – das Gehäuse der Wärmepumpe und den Speicher – und
verschiebt nichts: Jedes Layout liest sich in jedem Stil gleich. Er setzt
keine Farbe, die das Theme liefert. **`technical`** ist ein Schaltbild:
haarfeine Panels ohne Füllung, eckige Rohre, ein Innenrahmen im Gehäuse und
Füllstriche am Tank. **`soft`** ist ein Modell: großzügige Ecken, vollere
Füllungen, ein Lichtstreifen am Gehäuse und ein Lichtband am Tank. Probier
sie in der [Live-Demo](https://xerolux.github.io/heatpump-flow-card/) oder im
visuellen Editor unter dem Layout.

| `technical` | `soft` |
| --- | --- |
| ![Stil technical](docs/images/dual-technical.png) | ![Stil soft](docs/images/dual-soft.png) |

## Mehr

* **[Live-Demo](https://xerolux.github.io/heatpump-flow-card/)** – die echte
  Karte im Browser, ganz ohne Home Assistant
* **[Wiki](https://github.com/Xerolux/heatpump-flow-card/wiki)** – Installation,
  alle Optionen, Bedienung, Problemlösung, Entwicklung
* **[Beispiele](examples)** – dreiundzwanzig fertige Konfigurationen, darunter ein
  komplettes Dashboard

## Entwicklung

```bash
npm install
npm run check        # Syntaxprüfung
npm test             # rendert die Karte in Chromium und prüft das Verhalten
npm run screenshots  # docs/images neu erzeugen
```

`tools/preview.html` öffnet die Karte im normalen Browser mit einem
Home-Assistant-Mock – praktisch beim Feinschliff der Zeichnung.

## Kompatibilität

Die Karte ist herstellerneutral. Sie weiß nichts über konkrete Hardware – sie
liest und schreibt ganz normale Home-Assistant-Entitäten und funktioniert
deshalb mit **jeder** Wärmepumpe, Solarthermie, Photovoltaik, jedem
Pufferspeicher und jeder Heizungssteuerung, solange die Werte in Home Assistant
ankommen. Ob sie aus einer Hersteller-Integration, per Modbus, MQTT, ESPHome,
von einem Shelly oder aus ein paar DS18B20-Fühlern kommen, spielt keine Rolle:
das passende Feld auf die richtige Entität zeigen lassen, und die Zeichnung
folgt.

Für die Bedienung gilt dasselbe – alles Schreibbare funktioniert, egal ob
`switch`, `number`, `select`, `climate` oder `water_heater`.

Eine der Beispieldateien ist zufällig auf die IDM-Integration verdrahtet, weil
die genau diese Entitätstypen bereitstellt. Das ist ein Beispiel, keine
Voraussetzung.

## Changelog

Jedes Release ist in [CHANGELOG.md](CHANGELOG.md) beschrieben.

## Unterstützen

Die Karte ist kostenlos und bleibt es. Wenn sie dir das Leben mit deiner Anlage
leichter macht und du die Arbeit unterstützen möchtest, freut mich jedes davon
riesig – erwartet wird nichts:

<p align="center">
  <a href="https://github.com/Xerolux/heatpump-flow-card"><img src="https://img.shields.io/github/stars/Xerolux/heatpump-flow-card?style=for-the-badge&logo=github&logoColor=white&label=Stern%20geben&color=f7b52c" alt="Stern auf GitHub geben"></a>
  <a href="https://github.com/sponsors/xerolux"><img src="https://img.shields.io/badge/Sponsor%20on%20GitHub-ea4aaa?logo=githubsponsors&logoColor=white&style=for-the-badge" alt="Sponsor on GitHub"></a>
  <a href="https://www.patreon.com/c/Xerolux"><img src="https://img.shields.io/badge/Join%20on-Patreon-141518?logo=patreon&logoColor=white&style=for-the-badge" alt="Join on Patreon"></a>
  <a href="https://ko-fi.com/xerolux"><img src="https://img.shields.io/badge/Tip%20on-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white&style=for-the-badge" alt="Tip on Ko-fi"></a>
  <a href="https://www.buymeacoffee.com/xerolux"><img src="https://img.shields.io/badge/Buy%20Me%20A%20Coffee-xerolux-ffdd00?logo=buy-me-a-coffee&logoColor=black&style=for-the-badge" alt="Buy Me A Coffee"></a>
  <a href="https://paypal.me/xerolux"><img src="https://img.shields.io/badge/PayPal-xerolux-0070ba?logo=paypal&logoColor=white&style=for-the-badge" alt="PayPal"></a>
  <a href="https://ts.la/sebastian564489"><img src="https://img.shields.io/badge/Tesla-Referral-cc0000?logo=tesla&logoColor=white&style=for-the-badge" alt="Tesla referral"></a>
</p>
