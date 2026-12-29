<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/brand/logo-dark.png">
  <img src="https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/brand/logo.png" alt="Heat Pump Flow Card" width="520">
</picture>


Ein animiertes Hydraulikschema für Home Assistant: Wärmepumpe,
Pufferspeicher, Warmwasser, Photovoltaik, Solarthermie und bis zu sieben
Heizkreise – mit den Live-Werten dort, wo sie in der Zeichnung hingehören, und
alles per Klick bedienbar.

**[Live-Demo](https://xerolux.github.io/heatpump-flow-card/)** ·
[Repository](https://github.com/Xerolux/heatpump-flow-card) ·
[English](Home)

![Die komplette Anlage](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/full.png)

## Einstieg

| Seite | Inhalt |
| --- | --- |
| [Installation](Installation-de) | HACS, manuell, Updates |
| [Konfiguration](Configuration-de) | Alle Optionen, Abschnitt für Abschnitt |
| [Bedienung](Controls-de) | Was ein Klick macht, Betriebsarten, Sollwerte |
| [Problemlösung](Troubleshooting-de) | Karte nicht gefunden, leere Werte, nichts bewegt sich |
| [Layouts](Layouts) | Die vier Varianten (englisch) |
| [Beispiele](Examples) | Fertige Konfigurationen, auch für IDM (englisch) |

## In einer Minute

```yaml
type: custom:heatpump-flow-card
layout: dual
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
  - type: underfloor
    pump: binary_sensor.hk2_pumpe
```

Nichts ist Pflicht. Fehlt ein Sensor, bleibt die Stelle leer, statt dass die
Karte kaputtgeht.

Die Beschriftungen in der Zeichnung folgen der Sprache deiner
Home-Assistant-Instanz – auf Deutsch also „Vorlauf“, „Rücklauf“, „Warmwasser“.
Die Karte und der Editor unterstützen Deutsch, Englisch, Französisch, Italienisch, Niederländisch, Polnisch und Tschechisch.

In der [Live-Demo](https://xerolux.github.io/heatpump-flow-card/) kannst du die [Heizkurve](Controls-de) mit simulierten Werten ausprobieren. Wähle „dual“ und klicke im Heizkreis „Radiators“ auf das Kurvensymbol neben dem Statuspunkt.

Beispiele, Entitäts-IDs und Screenshots in dieser Dokumentation sind englisch,
weil Englisch die Standardsprache des Projekts ist; jeder `name:` überschreibt
die Beschriftung ohnehin.

## Was sie besonders macht

* **Rohre führen Temperaturen.** Jedes Rohr wird nach der geführten Temperatur
  eingefärbt; sind beide Enden bekannt, verläuft die Farbe entlang des Rohres –
  man sieht das Wasser auf dem Rückweg abkühlen.
* **Drei Looks, eine Zeichnung.** `classic`, `technical` und `soft`: Linienstärken,
  Ecken, Füllungen und zwei Symbole ändern sich – verschoben wird nichts. Eine
  Zeile YAML oder die Auswahl unter dem Layout im Editor. Siehe [Farben und Themes](Colours-and-Themes).
* **Heizen und Kühlen in einer Zeichnung.** Kühlt die Anlage, tragen die Rohre
  ihre kalten Farben und die Wellen der Emitter fallen kühlblau, statt rot
  aufzusteigen – ohne Zusatzverkabelung, der Statustext oder das
  `hvac_action` des Kreises sagt es.
* **Störungen übersieht man nicht.** Ein Alarm rahmt die Wärmepumpe rot, und
  eine Statusleiste unter der Anlage trägt den Meldungstext des Reglers, den
  Anforderungsgrund, den SG-Ready-Status und die Diagnose des Tages.
* **Bewegung heißt Betrieb.** Der Ventilator dreht schneller bei höherer
  Verdichterlast, Pumpen laufen, Punkte wandern durch durchströmte Rohre,
  inaktive Stränge werden abgedunkelt und stehen still.
* **Jeder Heizkreis für sich.** Dass Kreis A läuft, sagt nichts über Kreis D –
  jedes Panel, jede Pumpe und jedes Rohr zeigt den eigenen Zustand.
* **Bedienoberfläche statt Bild:** Betriebsarten, Sollwerte, Pumpen und Boost
  sind einen Klick entfernt.
