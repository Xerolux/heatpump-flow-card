![Heat Pump Flow Card](docs/brand/logo-plate.png)

[![HACS](https://img.shields.io/badge/HACS-custom-41BDF5.svg)](https://hacs.xyz/)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![release](https://img.shields.io/github/v/release/Xerolux/heatpump-flow-card?display_name=tag&color=0369a1)](https://github.com/Xerolux/heatpump-flow-card/releases/latest)
[![demo](https://img.shields.io/badge/live-demo-0ea5e9)](https://xerolux.github.io/heatpump-flow-card/)

<p align="center">
  <strong>Your pipes carry hot water. Mine carry coffee. Thanks for every star and every cup! ☕</strong><br>
  <a href="https://github.com/Xerolux/heatpump-flow-card"><img src="https://img.shields.io/github/stars/Xerolux/heatpump-flow-card?style=for-the-badge&logo=github&logoColor=white&label=Leave%20a%20star&color=f7b52c" alt="Leave a star"></a>
  <a href="https://github.com/sponsors/xerolux"><img src="https://img.shields.io/badge/Sponsor%20on%20GitHub-ea4aaa?logo=githubsponsors&logoColor=white&style=for-the-badge" alt="Sponsor on GitHub"></a>
  <a href="https://www.patreon.com/c/Xerolux"><img src="https://img.shields.io/badge/Join%20on-Patreon-141518?logo=patreon&logoColor=white&style=for-the-badge" alt="Join on Patreon"></a>
  <a href="https://ko-fi.com/xerolux"><img src="https://img.shields.io/badge/Tip%20on-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white&style=for-the-badge" alt="Tip on Ko-fi"></a>
  <a href="https://www.buymeacoffee.com/xerolux"><img src="https://img.shields.io/badge/Buy%20Me%20A%20Coffee-xerolux-ffdd00?logo=buy-me-a-coffee&logoColor=black&style=for-the-badge" alt="Buy Me A Coffee"></a>
  <a href="https://paypal.me/xerolux"><img src="https://img.shields.io/badge/PayPal-xerolux-0070ba?logo=paypal&logoColor=white&style=for-the-badge" alt="PayPal"></a>
  <a href="https://ts.la/sebastian564489"><img src="https://img.shields.io/badge/Tesla-Referral-cc0000?logo=tesla&logoColor=white&style=for-the-badge" alt="Tesla referral"></a>
</p>

An animated hydraulic scheme for Home Assistant. The card draws your heating
plant the way it is actually plumbed — heat pump, buffer tank, hot water,
photovoltaics, solar thermal and up to seven heating circuits — and puts the
live values right where they belong on the drawing.

*[Deutsche Version](README.de.md)* · **[Live demo](https://xerolux.github.io/heatpump-flow-card/)** · **[Wiki](https://github.com/Xerolux/heatpump-flow-card/wiki)**

![Full layout](docs/images/full.png)

## What it does

* **Pipes carry temperatures.** Every pipe is coloured by the temperature it
  transports, and where both ends are known the colour *fades along the pipe* —
  so you can see the water cooling down on its way back from the radiators.
* **Things move when they run.** The heat pump fan turns (faster at higher
  compressor load), circulation pumps spin, and dots travel through every pipe
  that is currently flowing. Idle branches dim and stop.
* **Everything is operable.** Tap the heat pump to switch it on or off, tap a
  mode chip to pick heating, cooling or hot water, tap a setpoint for a
  plus/minus stepper. Long press always opens the more-info dialog.
* **Every circuit answers for itself.** Circuit A running says nothing about
  circuit D: each panel, pump and pipe shows its own state — and a rail
  stretch stops where the water stops, at the last circuit that draws.
* **Heating curve.** Assign `heat_curve_slope` or `heat_curve_offset` to a circuit in the editor or [YAML](examples/22-heating-curve.yaml). Tap the curve icon beside the status dot. Each slider writes its value when you release it.
* **Every room on a circuit has its line.** Where several thermostats share
  one circuit, the circuit lists them: which of them calls for heat, and how
  warm each room is.
* **Nineteen ready-made layouts**, from a compact card with one circuit to the
  complete plant — with or without hot water, PV, solar thermal or a buffer tank.
* **The last 24 hours on the card.** `timeline: true` keeps a minute-by-minute
  record of what the plant did — heating, hot water, defrost, cooling,
  standby — in the browser while the dashboard is open, and draws it as a
  strip with the hours and the time each state took.
* **Any heat source.** `heatpump.kind` draws what makes the heat where it is
  not a heat pump — a boiler's flame, a pellet boiler with its tray, a district
  heating exchanger — on every layout, the rest of the plant unchanged.
* **A cooling buffer beside the heating storage.** `cooling_buffer` draws a
  second tank for chilled water: the heat pump charges it while it cools, a
  circuit draws from it while it cools too — two decisions taken
  independently, so hot water can be made while a circuit draws stored cold.
* **A preset for the IDM heat pump.** `preset: idm` wires a card up from what
  the integration publishes, whatever the device is called — in the visual
  editor it fills the form the moment it is chosen.
* **A visual editor** — no YAML required, though every option is available in
  YAML too — whose pickers offer what each field can read, with a diagnostic
  report for an issue, one button away.
* **Nothing is mandatory.** Leave a sensor out and the card simply draws that
  spot empty instead of breaking.
* German and English labels — plus French, Italian, Dutch, Polish and Czech,
  with English as the fallback for anything a translation has not
  reached yet — light and dark theme, and it respects
  `prefers-reduced-motion`.

## Layouts

Pick a ready-made plant in the editor, or set `layout:` in YAML. A layout only
decides what is drawn **by default** — every section can still be added with its
own block or removed with `false`.

| `layout` | Tank | Hot water | PV | Solar thermal | Circuits |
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

`narrow` stacks the plant in one column — heat pump and tank at the top, hot
water and the circuits below — for dashboard columns half a phone wide. ○ means
it is there as soon as you configure it; a narrow card with photovoltaics,
solar thermal or a wood stove falls back to the wide scene, because those need
the width.

Up to **seven** circuits are supported (A–G) — `circuits:` wins over whatever
the layout brings.

## Gallery

**`compact` — heat pump, tank, one circuit, narrow enough for a sidebar column**

![compact](docs/images/compact.png)

**`single` — one circuit with all the detail**

![single](docs/images/single.png)

**`dual` — radiators and underfloor heating**

![dual](docs/images/dual.png)

**A hydraulic separation (#44) — the heat pump's intermediate circuit and the
heating circuit it feeds through a heat exchanger, each with its own pair of
temperatures**

![intermediate circuit](docs/images/intermediate.png)

**`dhw-dual` — hot water and two circuits, no PV, no solar thermal**

![dhw-dual](docs/images/dhw-dual.png)

**Hot water from the heat pump (#64) — a hydraulic station charges the tank
ahead of the buffer; its pair branches off the heat pump's pipes and crosses
above the tank, and the distributor is left to the heating circuits**

![hot water from the heat pump](docs/images/dhw-from-heatpump.png)

**A combined storage (#64) — one tank whose top zone holds the hot water and
whose lower zone is the heating buffer; the hot-water panel shows what leaves
the zone**

![combined storage](docs/images/combined-storage.png)

**A hydraulic separator (#64) — no storage, a slim vessel between the heat
pump's loop and the circuits; the changeover valve on the hot water's lane**

![hydraulic separator](docs/images/hydraulic-separator.png)

**The last 24 hours — heating, hot water, defrost, cooling and standby,
minute by minute, with the wall-clock hours and the time each state took**

![the last 24 hours](docs/images/timeline.png)

**A pellet boiler — a flame over a tray of pellets in the outdoor unit's place,
lit while the burner runs**

![a pellet boiler](docs/images/boiler.png)

**District heating — the exchanger in the fan's ring, the network's loop handing
its heat to the house's**

![district heating](docs/images/district-heating.png)

**`pv-dual` — with photovoltaics, without solar thermal**

![pv-dual](docs/images/pv-dual.png)

**`full` — the complete plant**

![full](docs/images/full.png)

**Cooling — the same plant on a summer day: cold colours, falling blue waves —
here passively, so the fan stands still and an EER replaces the COP**

![cooling](docs/images/cooling.png)

**A cooling buffer (#74) — a second tank for chilled water under the combined
storage: the heat pump makes hot water while the underfloor circuit draws the
cold it stored, and nothing flows between the tanks**

![a cooling buffer](docs/images/cooling-buffer.png)

**`narrow` — the same plant in one column, for dashboard columns half a phone
wide**

![narrow](docs/images/narrow.png)

**`direct-dhw` — no buffer tank: the heat pump feeds the distributor directly,
here with four circuits including a fan coil and a pool**

![without a buffer tank](docs/images/advanced.png)

**Every circuit keeps its own state.** A is being served and so is C; B is parked
by its time program and D is switched off. Panels, pumps and pipes follow each
circuit separately — only the distributor carries water as long as *any* circuit
draws.

![four circuits in different states](docs/images/circuits.png)

**The electrical side.** The heat pump is in standby, so the roof is not feeding
it: the current goes into the battery and out to the grid, and every node shows
which way its own energy is travelling.

![battery, grid and wallbox](docs/images/electrics.png)

**Dark theme** — the card follows the dashboard theme:

![dark theme](docs/images/dual-dark.png)

## Installation

### HACS (recommended)

1. HACS → three dots menu → **Custom repositories**
2. Repository: `https://github.com/Xerolux/heatpump-flow-card`, category
   **Dashboard** (older HACS versions call it *Lovelace*/*Plugin*)
3. Install **Heat Pump Flow Card**, then reload your browser.

### Manual

1. Copy `dist/heatpump-flow-card.js` to `config/www/heatpump-flow-card.js`.
2. Settings → Dashboards → three dots → **Resources** → **Add resource**
   * URL: `/local/heatpump-flow-card.js`
   * Type: **JavaScript module**

**Another card with the same name?** Element names are global to the
dashboard, and one other hydraulic scheme card uses the same tag. If that card
loaded first, this one registers as `heatpump-flow-card-xerolux` — the browser
console says so — and your dashboard addresses it with
`type: custom:heatpump-flow-card-xerolux`. Both cards keep working.

## Quick start

Add a card, search for **Heat Pump Flow Card**, and pick your entities in the
editor. The equivalent YAML for a small system:

```yaml
type: custom:heatpump-flow-card
layout: single
heatpump:
  entity: switch.heat_pump
  flow_temp: sensor.hp_flow_temperature
  return_temp: sensor.hp_return_temperature
buffer:
  top: sensor.buffer_top
  bottom: sensor.buffer_bottom
circuits:
  - type: radiator
    pump: binary_sensor.circuit_pump
```

More examples — including a plant without a buffer tank and one with four
circuits — are in [`examples/`](examples).

## Presets

An integration names its entities the same way on every installation, except
for the device name in front. A preset knows those names and fills a card
from whatever of it the instance has — in the visual editor it fills the form
the moment it is chosen, and the card is saved with plain entities:

```yaml
preset: idm          # the IDM heat pump: Navigator, AERO, iPump
```

The heat pump with its mode and its readings, the buffer, the hot water with
its setpoint, its circulation and its changeover valve, every heating circuit
the controller addresses — pump, mixer and heating curve included, on the heat
pump's device or on a device of its own — and, where the plant has a cold
storage, the cooling buffer with its temperature and distribution pump; in every
naming the integration went through, English or German. The IDM preset does
not use M61 (heating-circuit changeover) or raw M62 (storage changeover,
unconfirmed polarity) as the primary charging signal. It uses running/cooling
feedback instead; a verified `cooling_buffer.charging` in YAML still wins,
field by field, and a section switched off stays off.

## The last 24 hours

```yaml
timeline: true
```

A dashboard sees its entities every time any of them changes, so the card can
keep a minute-by-minute record of what the plant was doing while it is open —
and keep it in the browser's storage, so that it survives a reload and adds up
to a day. A stretch without a record (the dashboard was closed) takes the
state of the minute before it: nothing pushed, so nothing changed as far as
the card knows. The strip ends at now on the right; the legend sums the time
each state took.

## Operating the plant from the card

A tap does the obvious thing for the entity behind an element, a long press
always opens the more-info dialog:

| Entity behind the element | A tap does |
| --- | --- |
| `switch`, `light`, `fan`, `input_boolean`, `valve`, `humidifier` | Toggles it |
| `button`, `input_button`, `script`, `scene` | Presses it |
| `select`, `input_select` | Opens the list of options |
| `number`, `input_number` | Opens a plus/minus stepper within min/max/step |
| `climate` | Opens the hvac modes and the target temperature |
| `water_heater` | Opens the operation modes and the target temperature |
| `sensor`, `binary_sensor`, anything else | Opens more-info |

![Control panel](docs/images/controls.png)

Values that can be operated are marked with a dotted underline, mode chips with
a chevron. Two extra fields exist for this:

```yaml
heatpump:
  mode: select.system_mode          # chip on the heat pump, tap to switch mode
circuits:
  - mode: climate.circuit_a         # chip on the circuit
    target_temp: climate.circuit_a  # the setpoint of that thermostat
dhw:
  mode: water_heater.dhw            # chip on the hot water panel
  boost: switch.onetime_dhw         # extra chip, one tap
```

A `climate` or `water_heater` entity used as `target_temp`, `temp` or
`room_temp` automatically reads the matching attribute, so
`target_temp: climate.circuit_a` shows the setpoint rather than the word
"heat".

Set `controls: false` to go back to plain more-info dialogs, or override a
single element with its own `tap_action`.

### The bits that switch in and out

![Defrosting, with the element in the tank running](docs/images/extras.png)

Four things a heat pump does that are easy to miss, and hard to explain
afterwards:

* **The second heat generator.** `aux_heat` and `aux_heat_power` add a row to
  the heat pump panel that lights up while the bivalent stage carries load, so
  you can see it engage instead of finding it in the electricity bill.
* **Defrosting.** When the heat pump reports a defrost cycle, vapour rises off
  the unit and the fan ring turns icy. Detected from `status` (or `mode`), or
  from an explicit `defrost` binary sensor.
* **The refrigerant circuit.** `ref_discharge_temp`, `ref_condenser_temp`,
  `ref_liquid_temp` and `ref_suction_temp` draw the refrigerant loop inside the
  heat pump panel — compressor, condenser, expansion valve and evaporator — with
  the four measuring points numbered on the loop and listed underneath. The
  compressor turns and the loop flows while the compressor runs — by
  `compressor` when it is set, otherwise by the state of the heat pump. Set any
  one of them to show it, leave out the ones you do not have, or switch it off
  again with `ref_circuit: false`. The two sides of the loop join in below the
  temperatures, one row each: `ref_condenser_pressure` and `ref_suction_pressure`
  (high and low pressure), the **computed** `ref_condensation_temp` and
  `ref_evaporation_temp` — the condensing and evaporating temperature no sensor
  measures — and, with `ref_superheat: { calculate: true }` and
  `ref_subcooling: { calculate: true }`, the two differences a refrigeration
  technician reads first: suction gas minus evaporating, condensing minus
  liquid line, in kelvin. The high side lines up on the left, the low side on
  the right; everything no sensor measures gets a dashed marker (#52).
* **An electric element in the tank.** An electric element on `buffer` or
  `dhw` — a my-PV AC-Thor, a booster, a backup heater — is drawn when *any* of
  `heater`, `heater_power`, `heater_temp`, `heater_mode` is set: a plant whose
  only feedback is the element's power meter sets `heater_power` alone. It
  glows while it draws power (above `heater_power.threshold` watts) and is
  captioned with its name, its power and, with `heater_temp`, its own
  temperature. Give it a `heater_mode` and one tap offers off / automatic /
  boost.

```yaml
heatpump:
  mode: select.system_mode        # what it was told to do, and how you change it
  status: sensor.operating_state  # what it is doing right now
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

### One value out of several entities

Four inverters, two batteries, three room sensors — any value takes a list and
folds it into one number:

```yaml
pv:
  power:                       # added up
    - sensor.inverter_1_ac_power
    - sensor.inverter_2_ac_power
    - sensor.inverter_3_ac_power
    - sensor.inverter_4_ac_power
  battery:                     # averaged, because it is a percentage
    - sensor.battery_1_soc
    - sensor.battery_2_soc
```

Powers, energies and flow rates are **added up**; percentages and temperatures
are **averaged** — in the unit of the first reading, so a kW meter among W
meters is converted first, and formatted the way Home Assistant formats a
single sensor. Override it, and set the usual extras, with the long form:

```yaml
power:
  entities: [sensor.inverter_1_ac_power, sensor.inverter_2_ac_power]
  combine: max               # sum (default), avg, min, max, first
  name: Roof
  decimals: 1
```

Entities that are missing or unavailable are skipped rather than dragging the
total down, and a tap opens the first one in the list.

## Size

The card fills whatever column it is given and scales the drawing to that width
— it is one SVG, so it stays sharp at any size. In a sections dashboard it asks
for the full column width and a height that grows with the number of consumers
— and with the rooms a circuit lists;
Home Assistant's own **grid options** on the card (three dots → *Edit* → the
layout tab) override both if you want it narrower or taller.

A dashboard column is still often narrower than the scheme was drawn for — on a
phone in portrait the whole plant ends up thumbnail sized. That is what the
**magnifier in the bottom-right corner** is for: it lifts the live card out into
a full screen layer, the same scene with the same animations, scaled to the
screen you are holding. Turn the phone and it re-fits itself; on a monitor it
simply gets big. Escape, a click beside the card, or the button again brings it
back.

It never scales the drawing below three quarters of the size it was designed at
— below that the labels stop being readable — so on a narrow screen you get a
readable scheme that scrolls sideways rather than a smaller thumbnail. There is
a ceiling at the other end too: a 4K screen is filled comfortably within it, and
past three times the design size the drawing would only get bigger, not more
readable, so on a 4K or 8K panel it stops there and centres instead.

`zoom: false` removes the button.

## Options

### Card

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | string | — | `custom:heatpump-flow-card` |
| `layout` | string | `dual` | `compact`, `single`, `dual` or `full` |
| `style` | string | `classic` | `technical` or `soft` — see [Graphic styles](#graphic-styles) |
| `title` | string | — | Card heading |
| `animation` | boolean | `true` | Move the dots through the pipes |
| `flow_speed` | number | `1` | Speed multiplier, `0.1` – `5` |
| `temperature_colors` | boolean | `true` | `false` keeps flow red / return blue |
| `controls` | boolean | `true` | `false` makes every tap open more-info |
| `zoom` | boolean | `true` | The magnifier that opens the card full screen |
| `timeline` | boolean | `false` | The last 24 hours under the plant: what it did, minute by minute |
| `preset` | string | — | `idm` wires the card up from what the integration publishes; the YAML wins field by field |
| `electrics_style` | string | `tiles` | `tiles`, `flow` (round nodes on a line), or `hub` (source-to-device routes) |
| `heatpump` | object | `{}` | see below |
| `buffer` | object \| `false` | shown | Buffer tank |
| `dhw` | object \| `false` | `full` only | Domestic hot water |
| `pv` | object \| `false` | `full` only | Photovoltaics |
| `solar` | object \| `false` | `full` only | Solar thermal |
| `wood_stove` | object \| `false` | off | A second, hand-fed heat source — see below |
| `cooling_buffer` | object \| `false` | off | A second tank for chilled water beside the `buffer` — see below |
| `circuits` | list \| number | 1–2 circuits | Heating circuits, up to 7 (A–G); a plain count builds that many placeholder circuits |

### `heatpump`

| Option | Description |
| --- | --- |
| `name` | Label, defaults to “Heat pump” |
| `entity` | Tapping the heat pump switches this entity |
| `state_entity` | Decides whether the heat pump counts as running |
| `mode` | Operating mode; `heat`/`cool`/`water`/`defrost`/`idle` are detected from the state text, and `hvac_action` of a `climate` entity is used automatically |
| `power`, `cop`, `outside_temp`, `compressor` | Readouts beside the unit — every configured one is displayed, and the compressor also sets the fan speed |
| `thermal_power` | Thermal output, its own readout — a plain heat meter, or `{ calculate: true, power: sensor.hp_power, cop: sensor.hp_cop }` computes it from the draw times the COP (#41) |
| `alarm`, `message` | A fault turns the panel's frame red; the controller's wording lands in the status strip below the plant |
| `reason`, `smart_grid`, `cycles_today`, `defrosts_today` | Status strip below the plant: why it runs, the SG-Ready state, the day's compressor and defrost starts |
| `defrost_in` | Minutes until the next defrost, as a status chip: “Defrost in: 38 min”. A bare count gets its unit; a controller that gives no number hides the chip |
| `cop` (long form) | `{ calculate: true, thermal_power: sensor.heat_output, power: sensor.hp_power }` computes the COP in the card from two meters; `decimals` optional (default 2). A plain COP sensor still works |
| `eer` | The cooling twin of the COP — a plain sensor, or `{ calculate: true, power: …, thermal_power: … }` from two meters |
| `passive_cooling` | Binary sensor (or a status text of “natural/passive cooling”) — the fan stands still and the waves fall gently, because no compressor is running |
| `energy_thermal`, `energy_electric` | The day's balance as status chips: a plain today-counter (kWh), or `{ entity: <lifetime total>, today: true }` sums the recorder's buckets since midnight |
| `spf` (or `jaz`) | The seasonal performance factor as a status chip: `{ thermal: <kWh counter>, electric: <kWh counter>, period: day\|week\|month\|year }` — one energy sum over another |
| `sparkline` (long form) | `sparkline: true` (or `{ hours: n }`, 1–168) on any numeric value draws its recent history as a quiet curve behind the readout — the recorder's hourly statistics, or a ring buffer of live readings while there are none. A calculated COP divides its two series bucket by bucket, a calculated thermal output multiplies its two |
| `fan` | `false` for a brine-to-water or water-to-water unit: no outdoor fan is drawn — two brine ports instead — and defrost vapour stays hidden |
| `cooling` | Binary sensor forcing the cooling look; without it a status/mode text of “cooling” suffices — the pipes carry their cold colours, the emitters' waves fall in cool blue and the fan ring turns blue |
| `flow_temp`, `return_temp` | Colour and label the pipes to the tank |
| `intermediate_flow_temp`, `intermediate_return_temp` | For a plant with a hydraulic separation (#44): the heat pump's own circuit, between the heat pump and the heat exchanger. The pair sits on the pipes from the heat pump to the tank and colours them; `flow_temp` / `return_temp` then move to the tank's outlet and show what the heating circuit receives. Needs a buffer tank |
| `power_threshold` | Watts above which the heat pump counts as running (default `20`) |

Without `state_entity` the card falls back to `power` > threshold, then
`compressor` > 0, then the state of `entity`.

### `buffer`

`name`, `entity`, `combined`, `separator`, `top`, `middle`, `bottom`, `charge`,
`heater`, `heater_power`, `heater_temp`, `heater_mode`

The tank is filled with a gradient between the layer temperatures. `charge` is
printed under the name. `buffer: false` connects the heat pump straight to the
circuits.

`separator: true` is a hydraulic separator instead of a storage tank: a slim
vessel that only decouples the heat pump's loop from the heating circuits
(#64). It has no layers and no charge — its colour is the heat pump's flow at
the top and its return at the bottom — and whatever connects to the tank
connects to its edges. With `dhw.source: heatpump` the changeover valve is
drawn on the hot water's lane, its needle following `changeover_valve`.

`combined: true` is a combined (layered) storage: one tank whose top zone holds
the hot water and whose lower zone is the heating buffer (#64). The tank is
drawn with two zones and a dashed line between them — the `dhw` section's layer
sensors are the top zone's pills, the buffer's the lower zone's. With
`dhw.changeover_valve` the primary supply branches to the upper hot-water zone
or the lower heating zone (#81); only the confirmed charging route moves.
Without valve feedback configured, the original single-inlet schematic remains.
The heating circuits draw from below the line, and the hot-water panel shows
a tap or station on a separate pipe out of the upper zone. An element in either zone takes a band at the zone's bottom.

### `dhw`

`name`, `entity`, `source`, `type`, `temp`, `top`, `middle`, `bottom`,
`target_temp`, `charge`, `pump`, `circulation`, `flow_rate`, `mode`, `status`,
`changeover_valve`, `boost`, `heater`, `heater_power`

`flow_rate` is the fresh-water station's litres per minute — a badge under the
tank's inlet that pulses while someone draws water, and above 0.5 l/min (or
`threshold`) the tank counts as running.

`changeover_valve` names the valve that routes the heat pump either to the
heating circuits or to the tank — with the iDM integration its *Heating/hot
water valve (Web)*. The exact iDM valve state `Vorrang` also means hot water.
While the heat pump runs and the valve reports hot water,
the tank counts as loading and every heating circuit without a pump of its own
stands still; a circuit that names its pump keeps showing what the pump
reports. A valve that rests on hot water while the heat pump stands still
changes nothing.

The panel shows the current temperature, the setpoint, the charge level and the
pump beside the tank: three readouts, a fourth where the panel is wide enough.

Naming `top`, `middle` or `bottom` — like on the buffer tank — widens the tank
and fills it with a gradient between the layer temperatures, one pill per
configured layer. `circulation` draws the hot-water circulation pump as a
spinning pump below the tank while it runs.

`source: heatpump` is for a plant with a hydraulic station (#64): its diverting
valve charges the hot water from the heat pump's own water, ahead of the
buffer, and only the heating circuits are fed from the buffer. The tank is then
drawn on the heat pump's pipes — its pair branches off before the buffer and
crosses above it on two lanes of its own — and the distributor belongs to the
circuits alone.

`type: station` is hot water without a tank of its own: drinking water heated on
demand by a fresh-water station, or by a module integrated in the heat pump or
the buffer. The panel then draws a plate heat exchanger in the tank's place,
coloured by its outlet temperature and lit while the station works; `temp` is
the reading, and a stratification sensor named becomes a readout of its own.
`source` still decides where the station takes its heat from. With a combined
storage, `type: tank_in_tank` outlines the inner tank that holds the drinking
water inside the hot-water zone.

### `cooling_buffer`

`name`, `entity`, `top`, `middle`, `bottom`, `temp`, `charging`, `pump`

A second tank for chilled water beside the heating storage (#74), drawn under
it in the wide and the narrow scene. The heat pump charges it while it cools,
a circuit draws from it while it cools too — two decisions the card takes
independently, so hot water can be made while a circuit draws stored cold,
with nothing flowing between the tanks. It takes a `buffer`: without a heating
storage there is nothing to stand beside.

The layers fill the tank the way the heating storage's do, a pill each;
`temp` is one reading where no layer is named. Two signals route it, each
optional:

* `charging` — a binary sensor that says the heat pump is charging the cooling
  buffer *now*, such as verified primary storage routing feedback. Do not use
  the iDM M61 heating-circuit valve or undecoded M62 numbers. Without it the
  card reads the plant: the heat pump running and cooling, its water not
  routed to the hot water. A cooling request with the heat pump standing
  still moves nothing, and without any cooling signal the cold path stays
  inactive for good.
* `pump` — a binary sensor that says the circuits draw from the cooling buffer
  *now*. A circuit's own `cooling_pump` comes first; without either, a
  running circuit that the card already reads as cooling draws cold — a
  circuit whose waves fall should not appear to drink from the hot tank.

Hot water never draws cold. On the rails, a stretch moves only for a running
consumer whose way from its tank crosses it, and the pipes take their colour
from the tank a circuit draws from. While the buffer charges, its bubbles sink
— cold settles. See [the example](examples/23-cooling-buffer.yaml).

### `pv` / `solar`

| Section | Options |
| --- | --- |
| `pv` | `name`, `entity`, `power`, `battery`, `grid`, `battery_power`, `grid_power`, `wallbox`, `house`, `threshold` (watts, default `5`) |
| `solar` | `name`, `entity`, `collector_temp`, `flow_temp`, `return_temp`, `pump`, `yield` |

The solar circuit is drawn into the bottom of the buffer tank, so it needs a
buffer to connect to.

### The electrical side

Name `battery_power`, `grid_power`, `wallbox` or `house` and the card draws an
energy bus under the plant. Photovoltaics, the battery, the grid, a wallbox,
the house, the heat pump and an element in a tank hang off it, and **each node
decides for itself which way its own energy is travelling** — so when the heat
pump is in standby the sun visibly goes into the battery and out to the grid
instead of into a machine that is not running.

```yaml
pv:
  power: [sensor.inverter_1, sensor.inverter_2]
  battery: sensor.battery_soc         # a percentage, shown next to the name
  battery_power: sensor.battery_power # + charging, - discharging
  grid_power: sensor.grid_power       # + import, - export; use invert below if needed
  wallbox: sensor.wallbox_power       # an openWB or any other charger
  house:
    calculate: true                   # net PV + normalized grid - wallbox
```

Meters disagree about which direction counts as positive. If an arrow points
the wrong way round, flip that one entity:

```yaml
  grid_power:
    entity: sensor.grid_power
    invert: true
```

The heat pump joins the bus through its own `power`, and an element in a tank
through `heater_power` — neither needs configuring twice. `electrics: false`
at the top level turns the bus off again and restores the single line from the
photovoltaics to the heat pump.

`house` also accepts a normal Home Assistant entity. With `calculate: true`,
the card calculates the residual building consumption from the net inverter
power plus the normalized grid value, minus the separately shown wallbox. The
calculation uses watts even when one of the source entities reports kW.

**A house meter that already contains some of the loads** counts them twice on
the bus. Name what it includes and the card leaves them out of the house
reading:

```yaml
  house:
    entity: sensor.house_power
    subtract: [heatpump, wallbox, consumers]   # any of the three
```

**Big loads of your own** — air conditioning, a dryer, a server rack — get
their own nodes instead of hiding inside `house`:

```yaml
  consumers:
    - entity: sensor.airco_power
      name: Airco
    - entity: sensor.dryer_power
```

Up to four consumers; each animates only while it draws power.

**The look of the bus** follows `electrics_style` on the card. `tiles` (the
default) draws rectangular tiles under a thick energy line; `flow` draws round
nodes on one thin solid line. `hub` places PV above, grid left, battery below,
and home with individual devices to the right, linked by curved source-coloured
routes. Both round-node styles keep complete labels and scale values to W/kW.

`pv.flow_threshold` sets the deadband in watts (default 25). Flow segments need
agreeing measurements on both sides, so meter noise cannot feed an idle end
device. Hub routing is an **estimate from net meters**, labelled as such; it
allocates PV, discharging battery, then grid import to measured demand, never
exceeding either meter. See [the hub example](examples/12-energy-hub.yaml) and
[configuration details](docs/wiki/Configuration.md#electrical-flow-styles).

![Optional energy hub, using demo readings](docs/images/energy-hub.png)

### `wood_stove`

A second, hand-fed heat source — a wood stove, a pellet boiler, anything fed
and lit by hand rather than run from a compressor — plumbed into the buffer
tank alongside the heat pump, on its own pair of pipes. Deliberately minimal:
no power, COP or mode chip, because none of that exists for something you load
with logs.

```yaml
wood_stove:
  entity: binary_sensor.wood_stove      # taps toggle this; its state also says "burning"
  state_entity: binary_sensor.wood_stove_burning
  status: sensor.wood_stove_status      # reported state, if there is one
  flow_temp: sensor.wood_stove_flow
  return_temp: sensor.wood_stove_return
```

It is off unless named, so every existing configuration keeps its look. It
only feeds the buffer — like the solar thermal circuit, it does not wire
itself to circuits directly.

### `circuits[]`

| Option | Description |
| --- | --- |
| `name` | Label |
| `type` | `radiator`, `underfloor`, `fancoil`, `pool` or `generic` |
| `entity` | Tapping the circuit switches this entity |
| `flow_temp`, `return_temp` | Temperatures and pipe colours |
| `heat_curve_slope`, `heat_curve_offset` | Optional slope and parallel shift. Use a writable `number` or `input_number` for each. With `controls: false`, the button opens the first entity’s details. |
| `room_temp`, `target_temp`, `humidity` | Extra values (four are shown) |
| `mode` | Operating mode chip (`select`, `climate`, or a plain sensor) |
| `pump` | Circulation pump; also decides whether the circuit is flowing |
| `cooling_pump` | Binary sensor: this circuit draws from the `cooling_buffer` right now (#74) |
| `valve` | Mixing valve, shown as a percentage under the valve symbol |
| `rooms` | Every room on the circuit, listed under the values: a status dot for its demand, its name and its temperature (#60) |

A circuit counts as running when its `pump` is on. Without a pump, a `mode`
containing *off*, *aus*, *standby*, *idle* or *closed* parks it, otherwise the
`valve` position, then `entity`, then — where the circuit lists its `rooms` —
whether one of them calls for heat, and only if nothing else is configured, the
heat pump state decides.

Where every thermostat of a floor can call for heat, `rooms` lists them all —
up to eight, two to a line under the circuit's values, each with a dot that is
green while it calls for heat and the room's temperature beside its name. A tap
operates the room, and the visual editor takes a circuit's rooms in one
picker, with a name per room.
See [the circuit options](docs/wiki/Configuration.md#circuits).

### Long form for any value

Every value accepts an entity id or an object:

```yaml
heatpump:
  power:
    entity: sensor.hp_power
    name: Input
    decimals: 0
    unit: W
    attribute: null        # read an attribute instead of the state
    sparkline: true        # draw the last 24 h behind the value
    tap_action:
      action: more-info
```

`sparkline` (or `sparkline: { hours: 12 }`) pulls the field's hourly
long-term statistics from the recorder and draws them behind label and value;
while the statistics are missing the card keeps its own minute-by-minute
record. A hover on the curve names the window, the average and the range. A
field fed by a whole string of entities draws no curve — there is no single
series to plot.

`attribute` reads an attribute instead of the state, and the card watches it
the way it watches a state: the value follows the attribute.

`tap_action` and `hold_action` follow the usual Home Assistant action syntax
(`more-info`, `toggle`, `navigate`, `url`, `perform-action`, `none`) and can be
set on any element — the heat pump, a tank, a circuit or a single value.
Without them, switchable entities toggle and everything else opens more-info.

## Colours

Pipes and values follow one temperature ramp: deep blue below 0 °C, light blue
around 15 °C, neutral grey at room temperature, amber from 30 °C, orange from
40 °C and red from 50 °C. Values close to room temperature keep the normal text
colour so they stay readable. Set `temperature_colors: false` for the classic
red-flow / blue-return scheme. A plant that reports °F or K is coloured by its
Celsius equivalent.

## Graphic styles

```yaml
style: technical   # or soft; classic is the default and never written
```

Three looks for the same drawing. A style changes line weights, corners, fills
and two symbols — the heat pump's housing and the storage tank — and never
moves anything, so every layout reads the same in every style. It never sets
a colour your theme provides. **`technical`** is a schematic: hairline panels
without fill, square-capped pipes, an inner frame in the housing and level
ticks on the tank. **`soft`** is a model: generous corners, fuller fills, a
strip of light on the cabinet and a band of light on the tank. Try them in
the [live demo](https://xerolux.github.io/heatpump-flow-card/), or under the
layout in the visual editor.

| `technical` | `soft` |
| --- | --- |
| ![Technical style](docs/images/dual-technical.png) | ![Soft style](docs/images/dual-soft.png) |

## More

* **[Live demo](https://xerolux.github.io/heatpump-flow-card/)** — the real card
  in your browser, no Home Assistant needed
* **[Wiki](https://github.com/Xerolux/heatpump-flow-card/wiki)** — installation,
  every option, controls, troubleshooting, development
* **[Examples](examples)** — twenty-three ready-made configurations, including a
  whole dashboard view

## Development

```bash
npm install
npm run check        # syntax check
npm test             # renders the card in Chromium and checks behaviour
npm run screenshots  # regenerate docs/images
```

`tools/preview.html` opens the card in a plain browser with a mock Home
Assistant — handy while tweaking the drawing.

## Compatibility

The card is vendor neutral. It knows nothing about any particular hardware — it
reads and writes plain Home Assistant entities, so it works with **any** heat
pump, solar thermal system, photovoltaics, buffer tank or heating controller as
long as the values arrive in Home Assistant. Whether they come from a vendor
integration, Modbus, MQTT, ESPHome, a Shelly or a handful of DS18B20 probes
makes no difference: point each field at the right entity and the drawing
follows.

The same goes for controlling it — anything writable works, whether that is a
`switch`, a `number`, a `select`, a `climate` or a `water_heater` entity.

One of the example files happens to be wired up for the IDM integration because
it exposes all of those entity types; that is an example, not a requirement.

## Changelog

Every release is written up in [CHANGELOG.md](CHANGELOG.md).

## Support

The card is free and stays free. If it makes your plant easier to live with and
you would like to support the work, any of these is hugely motivating — and none
of them is expected:

<p align="center">
  <a href="https://github.com/Xerolux/heatpump-flow-card"><img src="https://img.shields.io/github/stars/Xerolux/heatpump-flow-card?style=for-the-badge&logo=github&logoColor=white&label=Leave%20a%20star&color=f7b52c" alt="Leave a star"></a>
  <a href="https://github.com/sponsors/xerolux"><img src="https://img.shields.io/badge/Sponsor%20on%20GitHub-ea4aaa?logo=githubsponsors&logoColor=white&style=for-the-badge" alt="Sponsor on GitHub"></a>
  <a href="https://www.patreon.com/c/Xerolux"><img src="https://img.shields.io/badge/Join%20on-Patreon-141518?logo=patreon&logoColor=white&style=for-the-badge" alt="Join on Patreon"></a>
  <a href="https://ko-fi.com/xerolux"><img src="https://img.shields.io/badge/Tip%20on-Ko--fi-ff5e5b?logo=ko-fi&logoColor=white&style=for-the-badge" alt="Tip on Ko-fi"></a>
  <a href="https://www.buymeacoffee.com/xerolux"><img src="https://img.shields.io/badge/Buy%20Me%20A%20Coffee-xerolux-ffdd00?logo=buy-me-a-coffee&logoColor=black&style=for-the-badge" alt="Buy Me A Coffee"></a>
  <a href="https://paypal.me/xerolux"><img src="https://img.shields.io/badge/PayPal-xerolux-0070ba?logo=paypal&logoColor=white&style=for-the-badge" alt="PayPal"></a>
  <a href="https://ts.la/sebastian564489"><img src="https://img.shields.io/badge/Tesla-Referral-cc0000?logo=tesla&logoColor=white&style=for-the-badge" alt="Tesla referral"></a>
</p>
