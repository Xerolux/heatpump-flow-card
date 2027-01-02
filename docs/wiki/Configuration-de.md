# Konfiguration

Alles hier funktioniert in YAML und – bis auf die Langform-Felder – auch im
grafischen Editor. Nichts ist Pflicht: ein weggelassener Abschnitt wird leer
gezeichnet, ein Abschnitt auf `false` gar nicht.

## Karten-Optionen

| Option | Typ | Standard | Beschreibung |
| --- | --- | --- | --- |
| `type` | string | — | `custom:heatpump-flow-card` |
| `layout` | string | `dual` | `compact`, `single`, `dual`, `full` |
| `style` | string | `classic` | `technical` oder `soft` – siehe [Farben und Themes](Colours-and-Themes) |
| `title` | string | — | Überschrift über der Zeichnung |
| `animation` | boolean | `true` | Punkte durch die Rohre bewegen |
| `flow_speed` | number | `1` | Geschwindigkeit, `0.1`–`5` |
| `temperature_colors` | boolean | `true` | `false` = Vorlauf rot, Rücklauf blau; eine Anlage, die °F oder K meldet, wird nach ihrem Celsius-Pendant gefärbt |
| `controls` | boolean | `true` | `false` = jeder Klick öffnet nur more-info |
| `zoom` | boolean | `true` | Die Lupe, die die Karte bildschirmfüllend öffnet |
| `timeline` | boolean | `false` | Die letzten 24 Stunden unter der Anlage – siehe unten |
| `preset` | string | — | `idm` verdrahtet die Karte mit dem, was die Integration veröffentlicht; das YAML gewinnt Feld für Feld – siehe unten |
| `heatpump` | object | `{}` | Das Wärmepumpen-Panel |
| `buffer` | object \| `false` | sichtbar | Pufferspeicher |
| `dhw` | object \| `false` | nur `full` | Warmwasser |
| `pv` | object \| `false` | nur `full` | Photovoltaik |
| `solar` | object \| `false` | nur `full` | Solarthermie |
| `electrics_style` | string | `tiles` | `flow` zeichnet den Strombus als runde Knoten auf einer dünnen Linie |
| `wood_stove` | object \| `false` | aus | Zweiter, von Hand beschickter Wärmeerzeuger — siehe unten |
| `cooling_buffer` | object \| `false` | aus | Ein zweiter Tank für Kaltwasser neben dem `buffer` – siehe unten |
| `circuits` | Liste \| number | 1–2 | Heizkreise, bis zu **sieben** (A–G); eine nackte Zahl erzeugt so viele Platzhalter-Kreise |

## Vorbelegungen

Eine Integration benennt ihre Entitäten auf jeder Anlage gleich, bis auf den
Gerätenamen davor: `sensor.<gerät>_outdoor_temperature` oder, deutsch,
`sensor.<gerät>_aussentemperatur`. Eine Vorbelegung ist eine Tabelle, wie die
Felder der Karte dort heißen – abgeglichen am Ende der Entitäts-ID –, und
`preset: idm` füllt eine Karte mit dem, was die Instanz davon hat:

```yaml
preset: idm
```

Die IDM-Wärmepumpen-Integration (Xerolux/idm-heatpump-hass), in jeder
Benennung, die sie durchlaufen hat – dem englischen Schema ihrer ersten Tage,
den deutschen Worten des Reglers und den englischen Namen, die sie heute
veröffentlicht. Verdrahtet werden: die Wärmepumpe mit Betriebsart, Status und
Werten (elektrische und thermische Leistung, COP, Vorlauf, Rücklauf, außen,
Verdichter, der Zwischenkreis, wo es ihn gibt, der zweite Wärmeerzeuger und der
Heizstab, Störungen und Meldungen, die Anforderungsursache, der
Smart-Grid-Zustand, die Zähler des Tages, der Durchfluss, der Kältekreis), der
Pufferspeicher mit seinen Fühlern, das Warmwasser mit Speicher, Sollwert,
Zirkulation, dem Durchfluss der Station, der einmaligen Anforderung und dem
Umschaltventil zwischen Heizen und Warmwasser, der PV-Überschuss und je ein
Heizkreis für jeden Buchstaben, den der Regler mit etwas Eigenem anspricht –
mit Pumpe, Mischer und Heizkurve, ob er am Gerät der Wärmepumpe liegt oder an
einem Gerät seiner eigenen (`sensor.heizkreis_d_hc_d_flow_temp`).

Ein Kältespeicher ist der **Kühlpuffer** ([#74](https://github.com/Xerolux/heatpump-flow-card/issues/74)):
seine Temperatur und Verteilerpumpe werden gefunden; der zweite Speicher wird
nur gezeichnet, wo seine Temperatur veröffentlicht wird. Seit 1.31.3 bindet
die iDM-Vorbelegung weder M61 (Register 1110, Heizkreis-Umschaltventil) noch
M62 (1111, Speicher-Umschaltventil mit unbestätigter Rohwert-Polarität) zum
Laden ein. Stattdessen nutzt sie den Lauf- und Kühlstatus. Ein verifiziertes
Signal der primären Speicherumschaltung kann als `cooling_buffer.charging`
konfiguriert werden. Bei einer älteren als YAML gespeicherten Vorbelegung mit
M61 oder rohem M62 diese Zuordnung entfernen oder durch ein bestätigtes Signal
ersetzen.

Der Gerätename spielt keine Rolle; tragen mehrere Geräte dieselbe Integration,
wird das mit den meisten kennzeichnenden Entitäten genommen.

Was das YAML sagt, gewinnt weiterhin Feld für Feld, und ein abgeschalteter
Abschnitt bleibt aus (`dhw: false`). Im visuellen Editor füllt die Vorbelegung
das Formular, sobald sie gewählt ist, und die Karte wird mit normalen Entitäten
gespeichert – dort ist sie ein einmaliger Füller und bleibt nur dort im YAML
stehen, wo sie geschrieben wurde.

## Die letzten 24 Stunden

```yaml
timeline: true
```

Ein Streifen unter der Anlage – nach dem Statusstreifen, vor der elektrischen
Seite –, der Minute für Minute festhält, was die Anlage tat, während das
Dashboard offen ist: Heizen, Warmwasser, Abtauen, Kühlen oder Bereitschaft,
beurteilt so, wie die Karte es für ihre Bewegung beurteilt (den Wortlaut von
`status` oder `mode`, das Abtausignal, das Umschaltventil, den Laufzustand der
Wärmepumpe). Die Aufzeichnung liegt im Browser-Speicher unter dem, was die
Karte von ihrer Wärmepumpe liest, übersteht also ein Neuladen und summiert sich
zu einem Tag; eine Strecke ohne Eintrag – das Dashboard war geschlossen – nimmt
den Zustand der Minute davor, denn nichts kam, also änderte sich aus Sicht der
Karte nichts.

Der Streifen endet rechts mit *jetzt* und beginnt einen Tag zurück; die
Uhrzeiten stehen darunter, und eine Legende summiert die Zeit, die jeder
Zustand über den Tag brauchte (nur die Namen, wo die Karte schmal ist). Die
Aufzeichnung rückt einmal pro Minute weiter, ob etwas kommt oder nicht.

## Diagnosebericht

Der visuelle Editor trägt eine Schaltfläche unter seinem Formular,
*Diagnosebericht kopieren*: Version und Layout der Karte, jedes Feld mit der
Entität, die es liest, und dem, was diese Entität gerade sagt, und was fehlt
oder nicht verfügbar ist – nur Entitäts-IDs, keine Namen, keine Historie – als
Text für ein Issue. Verweigert der Browser seine Zwischenablage, geht der
Bericht stattdessen in die Browser-Konsole.

## heatpump

| Option | Beschreibung |
| --- | --- |
| `kind` | Was die Wärme erzeugt: `boiler` (Gas, Öl oder Holz), `pellet` oder `district` – die Einheit wird gezeichnet, was sie ist, und das Panel danach benannt; siehe unten |
| `name` | Beschriftung, Standard „Wärmepumpe“ – oder der Name der Art |
| `entity` | Klick auf das Panel bedient diese Entität |
| `state_entity` | Entscheidet, ob die Wärmepumpe als laufend gilt |
| `mode` | Betriebsart-Chip; `select` oder `climate` macht daraus eine Auswahl |
| `status` | Was die Wärmepumpe gerade meldet. Sticht `mode` für Chip und Animation – der Chip kann also „Abtauen“ zeigen, während die Anlage auf „Automatik“ steht |
| `aux_heat` | Zweiter Wärmeerzeuger – eigene Zeile im Panel, leuchtet unter Last |
| `aux_heat_power` | Dessen Leistung, in derselben Zeile |
| `ref_discharge_temp` | Heißgastemperatur des Kältemittels, gemessen, Messpunkt 1 des Kältekreises |
| `ref_condenser_temp` | Temperatur am Verflüssiger, gemessen, Punkt 2 |
| `ref_liquid_temp` | Temperatur der Flüssigkeitsleitung, gemessen, Punkt 3 |
| `ref_suction_temp` | Sauggas- bzw. Verdampferaustrittstemperatur, gemessen, Punkt 4 |
| `ref_condenser_pressure` | Hochdruck am Verflüssiger, gelistet als „Hochdruck“ (#52) |
| `ref_condensation_temp` | Kondensationstemperatur – **berechnet**, vom Regler aus dem Hochdruck; kein Sensor misst sie. Steht neben dem Hochdruck mit gestrichelter Markierung 2. In der iDM-Integration: `…_condenser_temperature` (B86v) (#52) |
| `ref_suction_pressure` | Niederdruck am Verdampfer, gelistet als „Niederdruck“ (#52) |
| `ref_evaporation_temp` | Verdampfungstemperatur – **berechnet** aus dem Niederdruck. Steht neben dem Niederdruck mit gestrichelter Markierung 4. In der iDM-Integration: `…_evaporation_temperature` (B78v) (#52) |
| `ref_superheat` | Überhitzung in Kelvin, Sauggas minus Verdampfung – hält das Kältemittel für den Verdichter sicher gasförmig. `{ calculate: true }` nimmt `ref_suction_temp` und `ref_evaporation_temp` des Kreises; `{ calculate: true, suction: …, evaporation: …, decimals: 1 }` nennt eigene Sensoren. Wird nicht gekappt: ein negativer Wert ist eine Störung, die man sehen soll (#52) |
| `ref_subcooling` | Unterkühlung in Kelvin, Kondensation minus Flüssigkeitsleitung – hält das Kältemittel für das Expansionsventil sicher flüssig. `{ calculate: true }` nimmt `ref_condensation_temp` und `ref_liquid_temp`; `{ calculate: true, condensation: …, liquid: … }` nennt eigene Sensoren (#52) |
| `ref_circuit` | `false` blendet den Kältekreis aus. Standardmäßig wird er gezeichnet, sobald einer der Kältekreis-Sensoren gesetzt ist |
| `defrost` | Binärsensor, der die Abtau-Darstellung erzwingt, wenn der Statustext sie nicht hergibt |
| `defrost_in` | Minuten bis zum nächsten Abtauen, als Status-Chip: „Abtauen in: 38 Min.“. Eine nackte Zahl bekommt ihre Einheit; meldet der Regler keine, verschwindet der Chip |
| `cooling` | Binärsensor, der die Kühl-Darstellung erzwingt – ohne ihn genügt ein Status- oder Modustext „Kühlen“/“cooling“ (siehe unten) |
| `passive_cooling` | Binärsensor (oder ein Statustext „natürliche/passive Kühlung“) – der Ventilator steht still und die Wellen fallen sanft: Es läuft kein Verdichter, nur das Kalte wird getragen |
| `flow_rate` | Durchfluss durch die Wärmepumpe, als Pille unter der Vorlauftemperatur |
| `power` | Leistung, neben dem Außengerät |
| `thermal_power` | Thermische Leistung, eigenes Readout – ein plain Sensor oder `{ calculate: true, power: sensor.wp_leistung, cop: sensor.cop }` rechnet sie aus Aufnahme mal COP |
| `cop` | Arbeitszahl / COP |
| `eer` | Das Kühl-Pendant zur Arbeitszahl – ein einfacher Sensor oder dieselbe Langform `{ calculate: true, power: …, thermal_power: … }`. Trägt eine Verlaufskurve wie jedes Zahlenfeld |
| `outside_temp` | Außentemperatur. In der Langform fügt `day_min_max: true` die Tagesspanne als Status-Chip hinzu |
| `compressor` | Verdichterlast in Prozent – bestimmt auch die Drehzahl des Ventilators |
| `flow_temp` | Vorlauf: Pille und Rohrfarbe Richtung Speicher |
| `return_temp` | Rücklauf: Pille und Rohrfarbe zurück |
| `intermediate_flow_temp`, `intermediate_return_temp` | Für eine Anlage mit hydraulischer Trennung (#44): der eigene Kreis der Wärmepumpe, zwischen Wärmepumpe und Wärmetauscher. Das Paar sitzt auf den Rohren von der Wärmepumpe zum Speicher und färbt sie; `flow_temp` / `return_temp` rücken an den Speicherausgang und zeigen dort, was der Heizkreis bekommt. Braucht einen Pufferspeicher – er ist es, der die beiden Kreise auf der Zeichnung trennt |
| `fan` | `false` für Sole/Wasser- oder Wasser/Wasser-Geräte: kein Außengerät-Ventilator — stattdessen zwei Sole-Anschlüsse — und kein Abtau-Dampf |
| `alarm`, `message` | Eine Störung (`alarm`, Binary Sensor) rahmt das Panel rot; `message` schreibt den Meldungstext des Reglers in die Statusleiste unter die Anlage |
| `reason` | Warum sie gerade läuft – der Anforderungsgrund, als Chip in der Statusleiste |
| `smart_grid` | SG-Ready-/Smart-Grid-Status als Chip in der Statusleiste |
| `cycles_today`, `defrosts_today` | Die Starts des Verdichters und die Abtaustarts des Tages, als kleine Diagnose-Pillen in der Statusleiste |
| `energy_thermal`, `energy_electric` | Die Tagesbilanz als Status-Chips: ein einfacher Heute-Zähler in kWh zeigt seinen Wert, oder `{ entity: <Lebenszähler>, today: true }` summiert die Rekorder-Scheiben seit Mitternacht |
| `spf` | Die Jahresarbeitszahl als Status-Chip: `{ thermal: <kWh-Zähler>, electric: <kWh-Zähler>, period: day\|week\|month\|year }` (Alias `jaz`). Die eine Energiesumme durch die andere, aus dem Recorder |
| `power_threshold` | Watt, ab denen die Wärmepumpe als laufend gilt (Standard `20`) |

Die Statusleiste ist die schmale Zeile unter der Anlage. Sie existiert nur, wenn
mindestens eines von `alarm`, `message`, `reason`, `smart_grid`,
`cycles_today`, `defrosts_today`, `energy_thermal`, `energy_electric`, `spf`
oder eine Außentemperatur mit `day_min_max` gesetzt ist; der Störungs-Chip
erscheint nur, solange wirklich eine Störung gemeldet wird – eine Meldung „keine
Meldung“ zählt als still. Jeder Chip öffnet das More-Info seiner Entität, und
die Statistik-Chips bleiben stumm, solange der Recorder keine Antwort hat.
Passt nicht alles auf eine Zeile, geht es in der nächsten weiter; die Anlage
macht für jede benötigte Zeile Platz. Die Störung steht vorne und fällt darum
nie weg.

`cop` kennt auch die Langform: `{ calculate: true, thermal_power: sensor.heizleistung, power: sensor.wp_leistung }`
teilt die Heizleistung durch die elektrische Aufnahme, beide vorher einheitlich
in Watt umgerechnet, sodass kW gegen W aufgeht. Läuft die Wärmepumpe nicht,
bleibt der Wert leer. `decimals` wird beachtet (Standard 2); ein einfacher
COP-Sensor bleibt unterstützt.

Jeder konfigurierte Wert von `power`, `thermal_power`, `cop`, `eer`,
`outside_temp` und `compressor` wird gezeichnet, in dieser Reihenfolge; pro
Zeile über die dritte hinaus wächst das Panel um 38 px.

**Hydraulische Trennung (#44).** Trennt ein Wärmetauscher den Kreis der
Wärmepumpe vom Heizkreis, hat jeder sein eigenes Temperaturpaar:

```yaml
heatpump:
  flow_temp: sensor.heizkreis_vorlauf            # Seite des Heizkreises
  return_temp: sensor.heizkreis_ruecklauf
  intermediate_flow_temp: sensor.wp_kreis_vorlauf     # Seite der Wärmepumpe
  intermediate_return_temp: sensor.wp_kreis_ruecklauf
```

Das Zwischenkreis-Paar steht auf den Rohren von der Wärmepumpe zum Speicher
und gibt ihnen die Farbe; `flow_temp` und `return_temp` rücken an den
Speicherausgang. Der Unterschied zwischen beiden Kreisen – was der
Wärmetauscher verliert – ist so auf einen Blick lesbar. Einer der beiden Werte
genügt, um diese Seite zu verschieben. Ohne Pufferspeicher hat die Zeichnung
nur einen Kreis, und die Zwischenkreis-Werte werden nicht gezeichnet.

**Die Tagesenergie aus einem Lebenszähler.** `{ entity: <Lebenszähler>,
today: true }` zählt zusammen, was der Zähler laut Recorder seit Mitternacht in
jeder Stundenscheibe dazu gewonnen hat – dieselbe Rechnung wie im
Energie-Dashboard. Das geht auch mit einem Leistungsmesser: Der Recorder
summiert einen Leistungssensor in Wattstunden, aus zwei `W`-Sensoren wird so
eine brauchbare `spf`.

**Läuft sie?** Die Karte fragt der Reihe nach: `state_entity` → `power` über
`power_threshold` → `compressor` über 0 → Zustand von `entity` → Text von
`mode`. Davon hängt ab, ob der Ventilator dreht und die Rohre zum Speicher
fließen.

### Andere Wärmeerzeuger

```yaml
heatpump:
  kind: boiler    # oder pellet, oder district
```

Wo die Wärme nicht aus einer Wärmepumpe kommt, wird die Einheit gezeichnet, was
sie ist, in jedem Layout: `boiler` ist ein Gas-, Öl- oder Holzkessel – der
Schrank mit einer Flamme statt des Ventilators, brennend, während er läuft, mit
seinem Gitter –, `pellet` ein Pelletkessel, dessen Flamme aus einer Schale
Pellets brennt, wo sonst das Gitter ist, `district` eine Fernwärmeübergabestation,
deren Wärmetauscher im Ring des Ventilators sitzt, seine Platten leuchtend,
solange sie entnimmt. Keiner von ihnen hat eine Luftseite, also wird nie
Dampf gezeichnet; der Ventilator-Schalter (`fan`) gehört allein zum Außengerät
und wird neben einer anderen Art nicht aufgeschrieben. Der Standardname des
Panels folgt der Art, der Strombus zeigt dasselbe Symbol, und die Werte, die
Rohre, der Pufferspeicher, das Warmwasser und die Heizkreise bleiben, wie sie
sind – ein umbenanntes `compressor`-Feld ist ein guter Platz für den Primärvorlauf.

## buffer

| Option | Beschreibung |
| --- | --- |
| `name` | Überschrift über dem Speicher |
| `entity` | Klick auf den Speicher bedient diese Entität |
| `top`, `middle`, `bottom` | Schichttemperaturen – füllen den Speicher mit Verlauf und erscheinen als Pillen |
| `charge` | Ladezustand, unter dem Namen |

Wird der Speicher geladen, steigt ein dezentes Schimmern in ihm auf – der
Speicher erzählt dasselbe wie die Rohre, die ihn speisen.
| `heater` | Heizstab im Speicher – glüht, solange er Leistung zieht, Klick bedient ihn. Darf auch der Leistungssensor selbst sein, mit `threshold` in Watt |
| `heater_power` | Dessen Leistung, unter dem Heizstab – und allein schon genug, um ihn zu zeichnen |
| `heater_temp` | Seine eigene Temperatur, neben der Leistung |
| `heater_mode` | Aus / Automatik / Boost – übernimmt den Klick auf den Heizstab |

Die Beschriftung des Heizstabs trägt seinen `heater_mode` neben dem Namen. Ein
reiner `switch` ist die Ausnahme: Eingeschaltet sagt er nur, dass der Heizstab
laufen *darf* – ob er läuft, beantworten Glühen und Wattzahl bereits –, deshalb
wird nur sein *Aus* ausgeschrieben. Eine `select`- oder `climate`-Betriebsart
steht immer da, weil benannte Optionen etwas tragen, das die Zeichnung nicht
zeigen kann.

Jedes der vier Felder zeichnet den Heizstab bereits – eine Anlage, deren einzige
Rückmeldung das Leistungsmesser des AC-Thor ist, setzt nur `heater_power` und
sieht den Stab trotzdem, glühend ab `heater_power.threshold` Watt (standardmäßig
jeder positive Wert).


Nur `top` und `bottom` konfiguriert → zwei Pillen. Gar nichts → drei leere.
`buffer: false` verrohrt die Wärmepumpe direkt auf die Heizkreise.

**Kombispeicher (#64).** Ein Schichtspeicher ist ein Tank für beides: Das
Trinkwasser liegt in seiner oberen Zone – im Innentank oder in einer
Schlange –, das Heizwasser darunter. `combined: true` zeichnet ihn so: zwei
Zonen in einer Kontur, getrennt durch eine gestrichelte Linie, jede mit ihrem
Namen und ihren Pillen.

```yaml
buffer:
  combined: true
  top: sensor.buffer_heating_top       # die Heizzone
  bottom: sensor.buffer_bottom
dhw:
  temp: sensor.dhw_temperature          # die Warmwasserzone
  top: sensor.dhw_top
```

Ist das tatsächliche Ventil Heizung/Warmwasser als `dhw.changeover_valve`
konfiguriert, teilt sich der gemeinsame Vorlauf in zwei Ladepfade (#81):
Heizen unterhalb der Trennplatte, Warmwasser darüber. Im Standby oder bei
unbekannter Ventilstellung läuft keiner der beiden Ladepfade. Ohne diese
Angabe bleibt das ursprüngliche Schema mit einem Einlass. Die Heizkreise
ziehen unter der Linie; der Verteiler verlässt den Tank dort. Das Warmwasser-Panel hat hier keinen
eigenen Tank – es zeigt einen Hahn an dem einen Rohr, das das Warmwasser aus
der Zone führt, bewegung, solange Wasser gezapft oder die Zirkulation läuft.
Eine Frischwasserstation am Speicher (`type: station`) behält ihren
Wärmetauscher im Panel und bekommt ihre Rückführung in die Zone, ebenso eine
Warmwasser-`circulation`. Der Stationskreislauf folgt unabhängig der
Pumpen-, Durchfluss- oder Zirkulationsrückmeldung; eine Warmwasserladung
ist keine Zapfung. Der Tank wächst für seine Zonen: nie unter 330
Einheiten, 400, wo die Warmwasserzone drei Schichten trägt. Ein Heizstab in
einer der Zonen nimmt ein Band am Grund der Zone, die Pillen den Raum darüber;
wo sie dort nicht passen, entfällt der Heizstab. `dhw.source` hat nichts zu
entscheiden – das Warmwasser liegt im Tank. Im `narrow` liegt das Panel über
der Anlage, an dem einen Rohr, das aus der Zone aufsteigt. Liegt das Trinkwasser
in einem Innentank in der Zone statt in einer Schlange, umreißt
`dhw: { type: tank_in_tank }` diesen Tank in der Zone.

**Hydraulikweiche (#64).** Hat eine Anlage keinen Puffer, sondern eine Weiche
zwischen dem Kreis der Wärmepumpe und den Heizkreisen, zeichnet `separator:
true` ein schlankes Gefäß an des Puffers Stelle. Es speichert nichts, hat also
keine Schichten, keinen Ladezustand und keinen Heizstab: Der Vorlauf der
Wärmepumpe kommt oben hinein, ihr Rücklauf verlässt es unten, die Heizkreise
ziehen rechts – und genau dort zeigen die Temperaturen der beiden Kreise, wenn
ein Zwischenkreis benannt ist (#44). Mit `dhw.source: heatpump` wird das
Umschaltventil auf der Warmwasserbahn gezeichnet, ein Dreiwege-Symbol, dessen
Nadel `changeover_valve` folgt: auf Warmwasser der Bahn zum Tank, auf Heizen
zurück zum Puffer.

## dhw

`name`, `entity`, `source` (`heatpump` zeichnet den Tank als von der
Wärmepumpe selbst geladen, noch vor dem Puffer – so baut es eine
Hydraulikstation mit Umschaltventil: Der Tank hängt dann an den Rohren der
Wärmepumpe statt am Verteiler des Pufferspeichers, der den Heizkreisen allein
bleibt. Standard `buffer`; sinnvoll nur mit Pufferspeicher (#64)), `type`
(`station` ist Warmwasser ohne eigenen Speicher: Trinkwasser, das eine
Frischwasserstation oder ein integriertes Modul nach Bedarf erwärmt. Das Panel
zeichnet dann an Stelle des Speichers einen Plattenwärmetauscher, gefärbt nach
seiner Austrittstemperatur und leuchtend, solange die Station arbeitet; `temp`
ist der Wert, ein benannter Schichtsensor wird zum eigenen Wert. Standard
`tank`, #64), `temp`,
`top`, `middle`, `bottom` (Schichttemperaturen wie
beim Pufferspeicher – der Tank verbreitert sich und wird mit einem Verlauf
zwischen ihnen gefüllt, eine Pille pro Schicht), `target_temp` (Klick öffnet
das Stellfeld), `mode` (Betriebsart-Chip), `status` (was die Anlage gerade
tatsächlich tut – beim iPump der einzige Hinweis, ein Aktivmodus-Sensor, der
`hotwater` meldet, solange der Tank lädt; ein Wert mit „Wasser“/“ww“/“dhw“
zählt als Laden, Heizen/Kühlen/Abtauen/Bereitschaft als nicht (#51)),
`changeover_valve` (das Umschaltventil, das die Wärmepumpe entweder auf die
Heizkreise oder auf den Tank schaltet, #58: ein Wert mit „Wasser“/“ww“/“dhw“,
der genaue iDM-Web-Ventilwert `Vorrang` oder ein binäres `on` heißt Warmwasser – solange die Wärmepumpe läuft, lädt
der Tank, und jeder Heizkreis **ohne eigene Pumpe** steht still; ein Kreis mit
benannter Pumpe zeigt weiter, was sie meldet; ein Heiz- oder Kühlwort oder ein
binäres `off` heißt, dass der Tank nicht geladen wird; eine Zahl über null
zählt als Warmwasser, bis null als Heizen; ausgelesen wird das Ventil nur,
solange die Wärmepumpe läuft – das entscheidet ihr eigenes Signal, und beim
Abtauen lädt kein Tank; eine nicht verfügbare Entität, `auto` oder unbekannte
Wortwahl sagt nichts;
`{ entity: …, invert: true }` dreht einen Binärsensor um, dessen `on` Heizen
heißt; in der iDM-Integration `web_valve_heating_hotwater` (die Wortwahl des
Reglers) oder der Binärsensor `valve_heat_dhw`),
`boost` (Chip für die Einmalladung),
`pump`, `circulation` (Warmwasser-Zirkulationspumpe, unter dem Tank als
drehende Pumpe, solange sie läuft), `flow_rate` (Liter pro Minute durch die
Warmwasserstation, als Badge unter dem Tanks-Einlass, die pulsiert, während
Wasser gezapft wird – drei Tropfen fallen im Takt darunter; über 0,5 l/min –
oder `threshold` – zählt der Tank als laufend, während Wasser gezapft wird),
`charge`, `heater`, `heater_power`.

Die Kopfzeile des Panels trägt den Titel, danach den Modus-Chip und den
Boost-Chip; sind beide Chips konfiguriert, wird die Verbraucherspalte um 24
Pixel breiter, damit der Titel des Panels neben ihnen ganz bleibt
(„Warmwasser“, „Warm water“). Ein eigener Name, der dann immer noch nicht
passt, wird mit Auslassungspunkten gekürzt – frei bis an die Chips heran.

Neben dem Tank zeigt das Panel `temp`, `target_temp`, `charge` und `pump` als
Werte: drei, oder vier, wo das Panel breit genug ist.

## cooling_buffer

`name`, `entity`, `top`, `middle`, `bottom`, `temp`, `charging`, `pump`

Ein zweiter Tank für Kaltwasser neben dem Heizspeicher (#74), im breiten wie
im schmalen Layout unter diesem gezeichnet. Er braucht einen `buffer`: Ohne
Heizspeicher gibt es nichts, woran er stehen könnte.

Im breiten Layout beginnt ein hohes Wärmepumpen-Panel neben dem Kombispeicher
auf dessen Oberkante. Die beiden Rücklaufzweige treffen sich in einer eigenen
gemeinsamen Leitung, sodass die Zeichnung kompakt bleibt, ohne die
Flusslogik zu ändern oder Messwerte wegzulassen.

```yaml
cooling_buffer:
  name: Kühlpuffer
  top: sensor.cold_storage_top
  bottom: sensor.cold_storage_bottom
  charging: binary_sensor.storage_routed_to_cooling_buffer
circuits:
  - type: underfloor
    pump: binary_sensor.circuit_pump
    cooling_pump: binary_sensor.circuit_draws_cold
```

Die Wärmepumpe lädt ihn, während sie kühlt, ein Heizkreis entnimmt ihm Wasser,
während er kühlt – zwei Entscheidungen, die die Karte unabhängig voneinander
trifft, sodass Warmwasser bereitet werden kann, während ein Kreis gespeicherte
Kälte abruft, ohne dass zwischen den Speichern etwas fließt.

| Feld | Bedeutung |
| --- | --- |
| `top`, `middle`, `bottom` | Schichttemperaturen: eine Pille je Sensor, dazwischen der Farbverlauf des Tanks. Kein Sensor genannt, bleiben drei leere Pillen, wie beim Heizspeicher |
| `temp` | Ein einzelner Wert, als eine Pille, wo keine Schicht genannt ist |
| `charging` | Binär: Die Wärmepumpe lädt den Kühlpuffer *gerade* – etwa die verifizierte Rückmeldung der primären Speicherumschaltung (nicht iDM M61 oder rohe M62-Werte). Ohne ihn liest die Karte die Anlage: Die Wärmepumpe läuft und kühlt, ihr Wasser ist nicht auf Warmwasser gerichtet |
| `pump` | Binär: Die Heizkreise ziehen *gerade* aus dem Kühlpuffer |

Der `cooling_pump` eines Kreises sagt, dass *dieser* Kreis kalt zieht; er kommt
vor dem `pump` des Puffers, und beide kommen vor dem, was die Karte ohnehin
von einem kühlenden Kreis liest – das `hvac_action: cooling` einer `climate`-Entität,
das Kühlsignal in der Betriebsart, ein anfordernder Raum, der kühlt, sonst die
Anlage. Ein Kreis, dessen Wellen bereits fallen, sollte nicht am heißen Speicher
trinken.

Zwei Regeln gelten durchgehend:

- **Laufen kommt zuerst.** Eine Kälteanforderung bei stehender Wärmepumpe oder
  stehender Kreispumpe bewegt nichts.
- **Ein fehlendes Signal sagt nichts.** Ohne jedes Kühlsignal bleibt der kalte
  Pfad für sich inaktiv; die Karte unterstellt nie eine Ventilstellung.

Warmwasser zieht nie kalt. Auf den Verteilern bewegt sich ein Abschnitt nur
für einen laufenden Verbraucher, dessen Weg von seinem Speicheranschluss ihn
kreuzt, und die Rohre eines Kreises färben nach dem Speicher, aus dem er zieht.
Während der Puffer geladen wird, sinken seine Blasen – Kälte setzt sich ab. Die
Anlage aus dem Issue steht in
[examples/23-cooling-buffer.yaml](../../examples/23-cooling-buffer.yaml).

## pv und solar

| Abschnitt | Optionen |
| --- | --- |
| `pv` | `name`, `entity`, `power`, `battery`, `grid`, `battery_power`, `grid_power`, `wallbox`, `house`, `threshold` (Watt, Standard `5`) |
| `solar` | `name`, `entity`, `collector_temp`, `flow_temp`, `return_temp`, `pump`, `yield` |

Die PV-Fläche zeichnet eine gestrichelte Energielinie zur Wärmepumpe, solange
sie produziert. Der Solarkreis wird unten in den Pufferspeicher geführt und
braucht deshalb einen Puffer; beide Temperaturen erscheinen als Pillen an
seinen Rohren: `flow_temp` (oder der Kollektor) auf dem Weg nach unten,
`return_temp` auf dem Rückweg.

**Läuft Solar?** `pump` → `yield` über 0 → Kollektor über 35 °C.

## circuits

```yaml
circuits:
  - name: Heizkreis A
    type: underfloor
    entity: climate.hk_a
    mode: select.hk_a_modus
    flow_temp: sensor.hk_a_vorlauf
    return_temp: sensor.hk_a_ruecklauf
    room_temp: sensor.wohnzimmer
    target_temp: number.hk_a_raumsoll
    heat_curve_slope: number.hk_a_steigung       # optional
    heat_curve_offset: number.hk_a_verschiebung  # optional
    pump: binary_sensor.hk_a_pumpe
    valve: sensor.hk_a_mischer
    rooms:                       # jeder Raum an diesem Kreis, unter den Werten
      - climate.wohnzimmer
      - entity: climate.badezimmer
        name: Bad
```

| Option | Beschreibung |
| --- | --- |
| `name` | Beschriftung |
| `type` | `radiator`, `underfloor`, `fancoil`, `pool`, `generic` |
| `entity` | Klick auf das Panel bedient diese Entität |
| `mode` | Betriebsart-Chip |
| `flow_temp`, `return_temp` | Temperaturen und Rohrfarben |
| `room_temp`, `target_temp`, `humidity` | Weitere Werte – vier Spalten werden gezeichnet |
| `heat_curve_slope`, `heat_curve_offset` | Steigung und Parallelverschiebung der Heizkurve. Wähle je Wert eine `number`- oder `input_number`-Entität. Ein Feld reicht für das Kurvensymbol. Die Regler übernehmen Grenzen, Schrittweite und Einheit der Entität. |
| `target_bar` | `true` zeichnet einen senkrechten Abweichungsbalken zwischen `room_temp` und `target_temp`: Der Sollwert ist die Mitte, der Istwert füllt nach unten (blau) oder oben (rot), und ±2 °C füllen die ganze Höhe. `{ range: 3 }` vergrößert die Spanne (#53) |
| `pump` | Umwälzpumpe, bestimmt auch, ob der Kreis durchströmt wird |
| `cooling_pump` | Binärsensor: Dieser Heizkreis zieht gerade aus dem `cooling_buffer` – siehe [cooling_buffer](#cooling_buffer) (#74) |
| `valve` | Mischer: Prozentwert oder Ansteuerung `Öffnet` / `Schließt` / `Hält` |
| `rooms` | Jeder Raum am Kreis, unter den Werten aufgeführt: ein Statuspunkt für seine Anforderung, sein Name und seine Temperatur, zwei Räume pro Zeile. Ein Kreis ohne eigene Pumpe läuft, solange einer von ihnen anfordert (#60) |

**Mehrere Räume an einem Heizkreis (#60).** Wo jedes Thermostat einer Etage
Wärme anfordern kann, listet `rooms` sie alle – jeder als
Entity-ID oder in Langform mit eigenem `name`. Der Punkt eines Raums ist grün,
solange er Wärme anfordert: nach dem, was das Thermostat sagt, was es gerade
tut (`hvac_action`), und nur wo es das nicht sagt, nach dem, was ihm
aufgetragen wurde. Ein einfacher Temperatursensor hat keine Anforderung, also
keinen Punkt; ein Raum, der sich nicht lesen lässt, zeigt `–`. Ein Tipp bedient
den Raum wie jeden anderen Wert. Die Liste liegt zwischen den Werten – unter
dem Abweichungsbalken, wo einer gezeichnet wird – und der Pumpe; das Panel
wächst um eine Zeile pro zwei Räume, ein schmales einspaltiges Panel stapelt sie
einzeln untereinander. Ein Name weicht der Temperatur neben ihm. `room_temp`
bleibt, was es war: der Wert in seiner Spalte und – ohne `flow_temp` – die
Farbe des Emitters.

Die Räume sind eine eigene Signalquelle des Kreises: Ohne `pump`, `valve` oder
`entity` läuft ein Kreis, solange einer seiner Räume Wärme anfordert, und steht
still, solange keiner es tut – was die Wärmepumpe auch fürs Warmwasser tut.
Räume, die nur messen, haben da nichts zu sagen; ein solcher Kreis folgt der
Anlage wie zuvor. Der grafische Editor nimmt die Räume in einem Auswahlfeld auf, das mehrere Entitäten fasst – ein Thermostat oder ein einfacher Temperatursensor – und fragt den Namen jedes Raums ab; eine Obergrenze gibt es nicht. Jede YAML-Raumliste wird so angezeigt, wie sie ist, und beim Speichern im Editor beibehalten (#60, #75).

Pumpe und Mischer sind getrennt beschriftet. Pumpen mit Ein/Aus-Signal zeigen
einheitlich `Ein` / `Aus`; Drehzahl- und Prozentwerte bleiben erhalten.
Beim iDM-Mischerausgang bedeutet `Auf` → `Öffnet`, `Zu` → `Schließt` und
`Aus` → `Hält`: Der Antrieb verstellt den Mischer gerade nicht. Das ist keine
Ventilpositionsrückmeldung und bedeutet nicht, dass der Heizkreis ausgeschaltet
oder das Ventil geschlossen ist. Eine laufende Pumpe bei `Hält` ist möglich.
Fehlende Rückmeldungen erscheinen als `–`.

**Läuft der Kreis?** `pump` → `mode` auf „Aus“ parkt ihn → `valve` über 0 →
`entity` → ein Raum seiner `rooms`, der Wärme anfordert → sonst folgt er der
Wärmepumpe. Jeder Kreis beantwortet das für sich: dass A läuft, sagt nichts
über D.

**Und Kühlen?** Keine Zusatzverkabelung. Ein Kreis, der mit
`hvac_action: cooling` antwortet, meldet sich selbst; sonst entscheidet der
Wortlaut seines Modus, dann, was seine anfordernden Räume sagen, was sie gerade
tun, und ein Kreis ohne eigenes Signal folgt der Anlage –
kühlt er, fallen seine Wellen kühlblau, statt rot aufzusteigen. An der
Wärmepumpe genügt ein Status- oder Modustext „Kühlen“, ein expliziter
`cooling`-Binärsensor erzwingt die Darstellung.

Sieben Kreise werden unterstützt (A–G). Ein achter Eintrag wird ignoriert,
statt aus der Zeichnung zu laufen.

## Stromfluss als Linie oder Hub

`electrics_style: tiles` behält die Kacheln. `flow` zeigt runde Knoten auf einer
Linie; `hub` ordnet PV oben, Netz links, Batterie unten sowie Haus und einzelne
Verbraucher rechts an. Bei `flow` und `hub` wechseln Leistungswerte ab 1 kW zu
kW mit einer Nachkommastelle. Vollständige Namen stehen in bis zu zwei Zeilen.
PV bleibt gelb-orange, Netz indigo und Batterie grün.

```yaml
electrics_style: hub
pv:
  flow_threshold: 25
```

Die Totzone gilt in Watt und beträgt standardmäßig 25. Werte bis einschließlich
dieser Grenze bewegen keine Punkte; `0` deaktiviert die Totzone. Das eigene
`threshold` eines Knotens ersetzt dessen Totzone. Bei `flow` müssen beide Seiten
eines Segments mit bekannten Messwerten dieselbe Richtung bestätigen. Es gilt
der kleinere Betrag; Restleistungen fließen dadurch nicht in inaktive Endgeräte.

Die Hub-Verbindungen sind **geschätzte Verteilungen**, keine gemessene Zuordnung
von Quellen zu Verbrauchern. PV versorgt zuerst gemessene Verbraucher, dann die
Batterieladung und zuletzt die Netzeinspeisung. Entladende Batterie und Netzbezug
decken in dieser Reihenfolge verbleibenden Bedarf. Jede Verbindung bleibt auf
die Messwerte von Quelle und Ziel begrenzt. Unbekannte Werte, ungedeckter Bedarf
und übriger Überschuss erzeugen keine erfundenen Verbindungen. `house.subtract`
darf nur Verbraucher abziehen, die der Hauszähler bereits enthält.
Siehe [vollständiges Beispiel](../../examples/12-energy-hub.yaml).

## Langform für jeden Wert

```yaml
power:
  entity: sensor.wp_leistung
  name: Aufnahme       # überschreibt die Beschriftung
  decimals: 0          # Nachkommastellen
  unit: W              # überschreibt die Einheit – für Label und Sparkline
  attribute: null      # statt des Zustands ein Attribut lesen
  sparkline: true      # die letzten 24 h als Kurve hinter dem Wert
  tap_action: ...      # siehe Bedienung
  hold_action: ...
```

Eine `climate`- oder `water_heater`-Entität als `target_temp`, `temp` oder
`room_temp` liest automatisch das passende Attribut – `target_temp:
climate.hk_a` zeigt also den Sollwert und nicht das Wort „heat“.

Ein `attribute` wird beobachtet wie ein Zustand: Ein Wert, der daraus gespeist
wird, folgt ihm.

## Verlaufskurven

`sparkline: true` – oder `sparkline: { hours: 12 }` für ein eigenes Fenster
von 1 bis 168 Stunden – zeichnet die jüngste Historie eines Werts als leises
Band hinter Bezeichnung und Wert. Keine zusätzliche Zeile, kein breiteres
Panel: Die Kurve lebt in dem Platz, den der Wert ohnehin hat.

* **Die Kurve kommt aus dem Recorder**: die stündlichen Langzeit-Statistiken
  über das Fenster, alle zehn Minuten aufgefrischt. Leistungen werden auf
  Watt normiert, sodass kW gegen W aufgeht, und die letzte, noch laufende
  Scheibe sagt, was der Sensor jetzt sagt.
* **Ohne Statistik führt die Karte selbst Buch**: ein Ringpuffer aus
  Live-Werten, eine Punkt pro Minute. Er wächst auch auf Anlagen, deren
  Sensoren noch keine Langzeit-Statistik haben, und weicht der echten Kurve,
  sobald der Recorder antwortet.
* **Eine berechnete Arbeitszahl bekommt ihre Kurve ebenfalls**: `cop:
  { calculate: true, thermal_power: …, power: …, sparkline: true }` teilt die
  Wärmeserie durch die elektrische, Scheibe für Scheibe – die Kurve ist der
  Wirkungsgrad des Tages, nicht eine Schätzung aus zwei Live-Werten. Eine
  berechnete Heizleistung macht dasselbe mit einem Produkt: `thermal_power:
  { calculate: true, power: …, cop: …, sparkline: true }` ist die elektrische
  Serie mal der COP der jeweiligen Stunde.
* Ein Hover (oder ein Screenreader) bekommt den Wortlaut: Fenster, Mittel,
  Minimum, Maximum.
* Ein Wert, der aus einer ganzen Liste von Entitäten gespeist wird, zeichnet
  keine Kurve – es gäbe keine eine Serie.
* Eine Liste rechnet in der Einheit ihrer ersten Entität: ein kW-Zähler unter
  W-Zählern wird erst umgerechnet, bevor er zählt. Der Summenwert ist formatiert,
  wie Home Assistant einen einzelnen Sensor formatiert – außer, das Feld setzt
  `decimals` oder `unit`.

## Was sich zwischendurch zuschaltet

![Abtauen, mit laufendem Heizstab im Speicher](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/extras.png)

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
  heater: switch.ac_thor          # Heizstab im Speicher
  heater_power: sensor.ac_thor_power
```

* **Zweiter Wärmeerzeuger** – die Zeile leuchtet und die Wendel glüht, solange
  die bivalente Stufe Last übernimmt. Als laufend gilt sie, wenn `aux_heat` an
  ist oder – ohne diese Entität – `aux_heat_power` über null liegt.
* **Kältekreis** – ein Kreis aus Verdichter, Verflüssiger, Expansionsventil und
  Verdampfer im Wärmepumpen-Panel. Die vier Sensoren sitzen als nummerierte
  Punkte im Kreis und stehen in gleicher Reihenfolge darunter. Ein nicht
  gesetzter Sensor lässt Punkt und Platz abgedunkelt. Die Werte bleiben neutral
  statt in Temperaturfarben, weil das Heißgas weit über die Farbskala
  hinausgeht. Der Verdichter dreht und der Kreis fließt, solange der Verdichter
  läuft – nach `compressor`, wenn gesetzt (null heißt Stillstand), sonst nach
  dem Zustand der Wärmepumpe.
* **Abtauen** – vom Außengerät steigt Dampf auf und der Ventilatorring wird
  eisblau, sobald die Betriebsart auf Abtauen hinausläuft. Erkannt werden
  *defrost*, *abtau* und *enteis* im Zustandstext von `status` oder `mode`;
  `defrost` erzwingt es.
* **Heizstab im Speicher** – auf etwa zwei Dritteln Höhe in den Speicher
  gezeichnet, glüht im Betrieb, darunter die Leistung. Funktioniert bei
  `buffer` und bei `dhw` – ein AC-Thor im Puffer und ein Booster im
  Warmwasserspeicher lassen sich also beide zeigen.

## Die elektrische Seite

Sobald `battery_power`, `grid_power`, `wallbox` oder `house` gesetzt ist,
zeichnet die Karte unter der Anlage eine Stromschiene. Photovoltaik, Batterie,
Netz, Wallbox, Haus, Wärmepumpe und ein Heizstab im Speicher hängen daran, und
jeder Knoten entscheidet selbst, in welche Richtung sein Strom fließt.

```yaml
pv:
  power: [sensor.wechselrichter_1, sensor.wechselrichter_2]
  battery: sensor.batterie_ladestand      # Prozent, steht neben dem Namen
  battery_power: sensor.batterie_leistung # + laden, - entladen
  grid_power: sensor.netz_leistung        # + Bezug, - Einspeisung; ggf. unten umdrehen
  wallbox: sensor.wallbox_leistung        # openWB oder jede andere
  house:
    calculate: true                       # Netto-PV + Netz - Wallbox
```

| Knoten | Kommt aus | Richtung |
| --- | --- | --- |
| Photovoltaik | `pv.power` | bei Erzeugung immer in die Schiene |
| Batterie | `pv.battery_power` | beim Laden aus der Schiene, beim Entladen hinein |
| Netz | `pv.grid_power` (oder `pv.grid`) | beim Bezug in die Schiene, bei Einspeisung heraus |
| Wallbox | `pv.wallbox` | beim Laden aus der Schiene |
| Haus | `pv.house`-Entität oder `calculate: true` | aus der Schiene |
| Wärmepumpe | `heatpump.power` | aus der Schiene, solange sie zieht |
| Heizstab | `buffer.heater_power` oder `dhw.heater_power` | aus der Schiene, solange er zieht |

Zähler sind sich nicht einig, welche Richtung positiv zählt. Zeigt ein Pfeil
falsch herum, dreht man genau diese Entität um:

```yaml
  grid_power:
    entity: sensor.netz_leistung
    invert: true
```

Ein Knoten bleibt still, solange seine Leistung innerhalb von `threshold` Watt
um null liegt (Standard 5). W- und kW-Entitäten werden davor einheitlich in
Watt umgerechnet. `electrics: false` auf oberster Ebene schaltet die Schiene
wieder ab.

Mit `house: { calculate: true }` berechnet die Karte den restlichen
Hausverbrauch als Netto-Wechselrichterleistung plus normalisierten Netzwert,
abzüglich der separat gezeigten Wallbox. Eine normale Entität funktioniert
weiterhin, wenn die Anlage anders aufgebaut ist oder der Wert auch außerhalb
der Karte gebraucht wird – siehe [Vorlagen-Sensoren](Template-Sensors-de).

**Enthält der Hauszähler einige der großen Verbraucher selbst**, zählt der Bus
sie doppelt. Man nennt, was er schon enthält, und die Karte lässt sie aus der
Hausanzeige heraus:

```yaml
  house:
    entity: sensor.hausverbrauch
    subtract: [heatpump, wallbox, consumers]   # beliebig aus diesen drei
```

Ein Verbrauch ohne eigenen Zähler wird übersprungen, statt den Hauswert ganz
leer zu machen.

**Eigene große Verbraucher** — Klimaanlage, Trockner, Serverschrank — bekommen
eigene Knoten, statt sich im `house`-Wert zu verstecken:

```yaml
  consumers:
    - entity: sensor.klima_leistung
      name: Klima
    - entity: sensor.trockner_leistung
```

Bis zu vier Verbraucher; jeder animiert nur, während er Leistung zieht, und
entscheidet seine Richtung wie jeder andere Knoten selbst.

**Der Look der Schiene** folgt `electrics_style` auf der Karte. `tiles`
(Standard) zeichnet rechteckige Kacheln unter einer kräftigen Energielinie;
`flow` zeichnet runde Knoten auf einer dünnen, durchgehenden Linie — wie die
Tesla-App oder power-flow-card-plus: einspeisende Knoten in ihrer eigenen
Farbe, Punkte, deren Tempo der Leistung folgt, und Leitungsstücke, die nur
Strom führen, wenn die Bilanz der Anlage wirklich durch sie fließt.

## wood_stove

Ein zweiter, von Hand beschickter Wärmeerzeuger — Holzofen, Pelletofen, alles,
was man selbst füllt und entzündet statt einen Kompressor laufen zu lassen —
hängt neben der Wärmepumpe an eigenen Rohren am Pufferspeicher. Bewusst
schlicht: keine Leistung, keine Arbeitszahl, kein Betriebsart-Chip, weil es
das für etwas, das man mit Scheiten lädt, nicht gibt. Er ist aus, solange er
nicht genannt wird — jede bestehende Konfiguration behält ihr Aussehen. Er
speist nur den Pufferspeicher, so wie der Solarthermie-Kreis.

```yaml
wood_stove:
  entity: binary_sensor.holzofen         # Klick schaltet; sein Zustand sagt auch „brennt“
  state_entity: binary_sensor.holzofen_brennt
  status: sensor.holzofen_status         # gemeldeter Zustand, falls vorhanden
  flow_temp: sensor.holzofen_vorlauf
  return_temp: sensor.holzofen_ruecklauf
```
