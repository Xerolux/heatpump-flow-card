# Configuration

Everything on this page works in YAML and, apart from the long form fields,
in the visual editor. Nothing is mandatory: a section you leave out is drawn
empty, a section you set to `false` is not drawn at all.

## Card options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | string | — | `custom:heatpump-flow-card` |
| `layout` | string | `dual` | `compact`, `single`, `dual`, `full` — see [Layouts](Layouts) |
| `style` | string | `classic` | `technical` or `soft` — see [Colours and themes](Colours-and-Themes) |
| `title` | string | — | Heading above the drawing |
| `animation` | boolean | `true` | Move the dots through the pipes |
| `flow_speed` | number | `1` | Speed multiplier, `0.2`–`3` |
| `temperature_colors` | boolean | `true` | `false` keeps flow red and return blue; a plant reporting °F or K is coloured by its Celsius equivalent |
| `controls` | boolean | `true` | `false` makes every tap open more-info |
| `zoom` | boolean | `true` | The magnifier that opens the card full screen |
| `timeline` | boolean | `false` | The last 24 hours under the plant — see below |
| `preset` | string | — | `idm` wires the card up from what the integration publishes; the YAML wins field by field — see below |
| `heatpump` | object | `{}` | The heat pump panel |
| `buffer` | object \| `false` | shown | Buffer tank |
| `dhw` | object \| `false` | `full` only | Domestic hot water |
| `pv` | object \| `false` | `full` only | Photovoltaics |
| `solar` | object \| `false` | `full` only | Solar thermal |
| `cooling_buffer` | object \| `false` | off | A second tank for chilled water beside the `buffer` — see below |
| `circuits` | list | 1–2 | Heating circuits, up to **seven** (A–G) |

## Presets

An integration names its entities the same way on every installation, except
for the device name in front: `sensor.<device>_outdoor_temperature`, or in
German `sensor.<gerät>_aussentemperatur`. A preset is a table of what the
card's fields are called there, matched by the end of the entity id, and
`preset: idm` fills a card from whatever of it the instance has:

```yaml
preset: idm
```

The IDM heat pump integration (Xerolux/idm-heatpump-hass), in every naming it
went through — the English scheme of its first days, the controller's own
German words, and the English names it publishes today. Wired up: the heat
pump with its mode, its status and its readings (electrical and thermal power,
COP, flow, return, outside, the compressor, the intermediate circuit where
there is one, the second heat generator and the heating rod, faults and
messages, the demand reason, the smart-grid state, the day's counts, the flow
rate, the refrigerant circuit), the buffer with its probes, the hot water with
its tank, its setpoint, its circulation, its station's flow rate, its one-time
boost and the changeover valve between heating and hot water, the PV surplus,
and a heating circuit for every letter the controller addresses with something
of its own — its pump, its mixer and its heating curve included, whether it
lives on the heat pump's device or on a device of its own
(`sensor.heizkreis_d_hc_d_flow_temp`).

A cold storage is the **cooling buffer** ([#74](https://github.com/Xerolux/heatpump-flow-card/issues/74)):
its temperature and distribution pump are found, and the second tank is drawn
only where the cold storage's temperature is published. Since 1.31.3 the IDM
preset does not bind M61 (register 1110, heating-circuit changeover valve) or
M62 (1111, storage changeover with unconfirmed raw polarity) as primary charging.
It uses running/cooling feedback; an explicitly verified storage-routing
signal may be configured as `cooling_buffer.charging`. If an older preset was
saved as plain YAML with M61 or raw M62, remove that binding or replace it
with a confirmed routing signal.

The device name does not matter; where several devices carry the same
integration, the one with the most telling entities is taken.

Whatever the YAML says still wins, field by field, and a section switched off
stays off (`dhw: false`). In the visual editor the preset fills the form the
moment it is chosen, and the card is saved with plain entities — the preset
is a one-time filler there, and stays in the YAML only where it was written.

## The last 24 hours

```yaml
timeline: true
```

A strip under the plant — after the status strip, before the electrical side —
that keeps a minute-by-minute record of what the plant did while the
dashboard is open: heating, hot water, defrost, cooling or standby, judged the
way the card judges them for its motion (the wording of `status` or `mode`,
the defrost signal, the changeover valve, the heat pump's running state). The
record lives in the browser's storage under what the card reads of its heat
pump, so it survives a reload and adds up to a day; a stretch without a record
— the dashboard was closed — takes the state of the minute before it, because
nothing pushed and so nothing changed as far as the card knows.

The strip ends at *now* on its right edge and begins a day back; the
wall-clock hours stand under it, and a legend sums the time each state took
over the day (the names alone where the card is narrow). The record moves on
once a minute whether or not anything pushes.

## Diagnostic report

The visual editor carries a button under its form, *Copy diagnostic report*:
the card's version and layout, every field with the entity it reads and what
that entity says right now, and what is missing or unavailable — entity ids
only, no names and no history — as text for an issue. Where the browser withholds
its clipboard, the report goes to the browser's console instead.

## heatpump

| Option | Description |
| --- | --- |
| `kind` | What makes the heat: `boiler` (gas, oil or wood), `pellet` or `district` — the unit is drawn as what it is and the panel named after it; see below |
| `name` | Label, defaults to “Heat pump” — or to the kind's own name |
| `entity` | Tapping the panel operates this entity |
| `state_entity` | Decides whether the heat pump counts as running |
| `mode` | Operating mode chip; a `select` or `climate` entity makes it a mode picker |
| `status` | What the heat pump reports it is doing. Beats `mode` for the chip and for the animation, so the chip can read “Defrosting” while the plant stays set to “Automatic” |
| `aux_heat` | Second heat generator — an extra row on the panel, lit while it carries load |
| `aux_heat_power` | Its power, printed in that row |
| `ref_discharge_temp` | Refrigerant discharge gas temperature, measured, point 1 of the refrigerant circuit |
| `ref_condenser_temp` | Refrigerant temperature at the condenser, measured, point 2 |
| `ref_liquid_temp` | Refrigerant liquid line temperature, measured, point 3 |
| `ref_suction_temp` | Refrigerant suction gas / evaporator outlet temperature, measured, point 4 |
| `ref_condenser_pressure` | High-side pressure at the condenser, listed under point 2 as “High pressure” (#52) |
| `ref_condensation_temp` | Condensing temperature — **computed** by the controller from the high-side pressure; no sensor measures it. Listed next to the high pressure with a dashed marker 2. With the iDM integration: `…_condenser_temperature` (B86v) (#52) |
| `ref_suction_pressure` | Low-side pressure at the evaporator, listed under point 4 as “Low pressure” (#52) |
| `ref_evaporation_temp` | Evaporating temperature — **computed** from the low-side pressure. Listed next to the low pressure with a dashed marker 4. With the iDM integration: `…_evaporation_temperature` (B78v) (#52) |
| `ref_superheat` | Superheat in kelvin, suction gas minus evaporating — what keeps the refrigerant safely gaseous for the compressor. `{ calculate: true }` takes the loop's own `ref_suction_temp` and `ref_evaporation_temp`; `{ calculate: true, suction: …, evaporation: …, decimals: 1 }` names other sensors. Never clamped: a negative value is a fault worth seeing (#52) |
| `ref_subcooling` | Subcooling in kelvin, condensing minus liquid line — what keeps the refrigerant safely liquid for the expansion valve. `{ calculate: true }` takes `ref_condensation_temp` and `ref_liquid_temp`; `{ calculate: true, condensation: …, liquid: … }` names other sensors (#52) |
| `ref_circuit` | `false` hides the refrigerant circuit. It is drawn by default as soon as one of the refrigerant sensors above is set |
| `defrost` | Binary sensor that forces the defrost look, if the status text does not say it |
| `defrost_in` | Minutes until the next defrost, as a status chip: “Defrost in: 38 min”. A bare count gets its unit; a controller that gives no number hides the chip |
| `cooling` | Binary sensor that forces the cooling look — without it, a status or mode text of “cooling”/“Kühlen” is enough (see below) |
| `passive_cooling` | Binary sensor (or a status text of “natural/passive cooling” / „natürliche oder passive Kühlung“) — the fan stands still and the waves fall gently: no compressor is running, only the cold is carried |
| `flow_rate` | Flow rate through the heat pump, as a badge under the flow temperature |
| `power` | Electrical or thermal power, shown next to the unit |
| `thermal_power` | Thermal output, its own readout — a plain meter, or `{ calculate: true, power: sensor.hp_power, cop: sensor.hp_cop }` computes it from the draw times the COP |
| `cop` | Efficiency / COP |
| `eer` | The cooling twin of the COP — a plain sensor, or the same `{ calculate: true, power: …, thermal_power: … }` long form. Carries a sparkline like any numeric field |
| `outside_temp` | Outdoor temperature. In long form, `day_min_max: true` adds the day's range as a status chip |
| `compressor` | Compressor load in percent — also sets the fan speed |
| `flow_temp` | Flow temperature: badge and pipe colour towards the tank |
| `return_temp` | Return temperature: badge and pipe colour back from the tank |
| `intermediate_flow_temp`, `intermediate_return_temp` | For a plant with a hydraulic separation (#44): the heat pump's own circuit, between the heat pump and the heat exchanger. The pair sits on the pipes from the heat pump to the tank and colours them, and `flow_temp` / `return_temp` move to the tank's outlet, where they show what the heating circuit receives. Needs a buffer tank — it is what separates the two circuits on the drawing |
| `fan` | `false` for a brine-to-water or water-to-water unit: no outdoor fan is drawn — two brine ports instead — and defrost vapour stays hidden |
| `alarm`, `message` | A fault (`alarm`, binary sensor) turns the panel's frame red; `message` puts the controller's wording in the status strip below the plant |
| `reason` | Why the plant runs right now — the demand reason, as a chip in the status strip |
| `smart_grid` | SG-Ready / smart-grid state as a chip in the status strip |
| `cycles_today`, `defrosts_today` | The day's compressor starts and defrost starts, as small diagnostic pills in the status strip |
| `energy_thermal`, `energy_electric` | The day's balance as status chips: a plain today-counter in kWh shows its value, or `{ entity: <lifetime counter>, today: true }` sums the recorder's buckets since midnight |
| `spf` | The seasonal performance factor as a status chip: `{ thermal: <kWh counter>, electric: <kWh counter>, period: day\|week\|month\|year }` (alias `jaz`). One energy sum over another, from the recorder |
| `power_threshold` | Watts above which the heat pump counts as running (default `20`) |

The status strip is the slim row below the plant. It only exists when at least
one of `alarm`, `message`, `reason`, `smart_grid`, `cycles_today`,
`defrosts_today`, `energy_thermal`, `energy_electric`, `spf` or an outside
temperature with `day_min_max` is configured, and the fault chip appears only
while a fault is actually reported — a message that says there is nothing to
report counts as quiet. Every chip opens the more-info dialog of its entity,
and the statistics chips say nothing at all while the recorder has no answer.
More chips than fit on one line continue on the next; the plant makes room for
every line they need. The fault comes first, so it is never the one left out.

`cop` takes the long form too: `{ calculate: true, thermal_power: sensor.heat_output, power: sensor.hp_power }`
divides the thermal output by the electrical draw, both normalized to watts, so
a kW meter against a W meter comes out right. The readout stays empty while the
heat pump is off. `decimals` is honoured (default 2); a plain COP sensor still
works.

Every configured readout is drawn, in this order: `power`, `thermal_power`,
`cop`, `eer`, `outside_temp`, `compressor`. The panel grows 38 px for each row
past the third.

**A hydraulic separation (#44).** Where a heat exchanger divides the heat
pump's circuit from the heating circuit, each has its own pair of probes:

```yaml
heatpump:
  flow_temp: sensor.heating_flow                 # the heating circuit's side
  return_temp: sensor.heating_return
  intermediate_flow_temp: sensor.hp_circuit_flow     # the heat pump's side
  intermediate_return_temp: sensor.hp_circuit_return
```

The intermediate pair is shown on the pipes from the heat pump to the tank and
gives them their colour; `flow_temp` and `return_temp` move to the tank's
outlet. The difference between the two circuits — what the exchanger loses —
is readable at a glance. One of the two readings is enough to move that side.
Without a buffer tank the drawing has a single circuit, and the intermediate
readings are not drawn.

**The day's energy from a lifetime counter.** `{ entity: <lifetime counter>,
today: true }` adds up what the recorder says the counter added in each hourly
bucket since midnight — the same arithmetic the Energy dashboard uses. It
works for a power meter as well: the recorder sums a power sensor in
watt-hours, so two `W` sensors make a working `spf`.

**Is it running?** The card asks, in this order: `state_entity` → `power` above
`power_threshold` → `compressor` above 0 → the state of `entity` → the text of
`mode`. The answer decides whether the fan turns and whether the pipes to the
tank flow.

### Other heat sources

```yaml
heatpump:
  kind: boiler    # or pellet, or district
```

Where the heat comes from something other than a heat pump, the unit is drawn
as what it is, on every layout: `boiler` is a gas, oil or wood boiler — the
cabinet with a flame in the fan's place, lit while the unit runs, the grille
kept —, `pellet` a pellet boiler whose flame burns from a tray of pellets where
the grille was, `district` a district heating station whose heat exchanger sits
in the fan's ring, its plates lit while the station draws. There is no air side
on any of them, so no steam is ever drawn; the fan switch (`fan`) belongs to the
outdoor unit alone and is not written down beside another kind. The panel's
default name follows the kind, the energy bus shows the same symbol, and the
readouts, the pipes, the buffer, the hot water and the circuits stay as they
are — a `compressor` field relabelled is a good place for a primary flow.

## buffer

| Option | Description |
| --- | --- |
| `name` | Heading above the tank |
| `entity` | Tapping the tank operates this entity |
| `top`, `middle`, `bottom` | Layer temperatures — they fill the tank with a gradient and print as pills |
| `charge` | Charge level, printed under the name |
| `combined` | `true` is a combined (layered) storage: one tank whose top zone holds the hot water and whose lower zone is the heating buffer. The `dhw` section describes the top zone — its layer sensors are its pills, its name its label — and the hot-water panel shows a tap on a pipe out of the zone instead of a tank (#64) |
| `separator` | `true` is a hydraulic separator instead of a storage tank: a slim vessel that only decouples the heat pump's loop from the heating circuits (#64). No layers, no charge, no element; its colour is the heat pump's flow at the top and its return at the bottom, and everything that connects to the tank connects to its edges. A combined storage wins where both are set |

While the tank charges, a subtle shimmer rises through it — the tank tells
the same story as the pipes that feed it.
| `heater` | Electric element inside the tank — glows while it draws power, tap to operate. Can be the power sensor itself, with a `threshold` in watts |
| `heater_power` | Its power, printed under the element — and on its own already enough to draw it |
| `heater_temp` | Its own temperature, printed next to the power |
| `heater_mode` | Off / automatic / boost — takes over the tap on the element |

The element's caption carries its `heater_mode` next to the name. A plain
`switch` is the exception: switched on it says only that the element is allowed
to run, which the glow and the wattage already answer, so only its *off* state
is written out. A `select` or `climate` mode is always shown, because named
options carry something the drawing cannot.

Any one of the four fields draws the element — a plant whose only feedback is
the AC-Thor's power meter sets `heater_power` alone and still sees the rod,
glowing above `heater_power.threshold` watts (any positive value by default).


Configure only `top` and `bottom` and the tank shows two pills; configure none
and it shows three empty ones. `buffer: false` wires the heat pump straight to
the circuits.

**A combined storage (#64).** A layered storage is one tank for both: the
drinking water lives in its top zone — in an inner tank or a coil — and the
heating water below it. `combined: true` draws it that way: two zones in one
outline, divided by a dashed line, each with its label and its pills.

```yaml
buffer:
  combined: true
  top: sensor.buffer_heating_top       # the heating zone
  bottom: sensor.buffer_bottom
dhw:
  temp: sensor.dhw_temperature          # the hot-water zone
  top: sensor.dhw_top
```

With the actual heating/hot-water valve configured as `dhw.changeover_valve`,
the heat pump's common supply divides into two charging routes (#81): heating
below the plate, hot water above it. At standby or with unknown valve feedback
neither route animates. Without that field the original single-inlet schematic
remains; the card does not invent a second port. The heating circuits draw from
below the line, so the distributor leaves the tank there. The hot-water panel has no
tank of its own here — it shows a tap on the one pipe that carries the hot
water out of the zone, moving while someone draws or the circulation runs. A
fresh-water station on the storage (`type: station`) keeps its exchanger in the
panel and gets its loop back into the zone, as does a hot-water `circulation`.
The station loop follows its pump, flow rate or circulation feedback independently
of the heat pump's charging valve; a hot-water charge is not a tap draw.
The tank grows for its zones: never below 330 units, 400 where the hot-water
zone carries three layers. An element of either zone takes a band at the
zone's bottom and the pills keep the room above it; where they would not fit
there, the element is left out. `dhw.source` has nothing to decide — the hot
water is in the tank. In `narrow` the panel sits above the plant, on the one
pipe that rises from the zone. Where the drinking water sits in an inner tank
inside the zone rather than in a coil, `dhw: { type: tank_in_tank }` outlines
that tank in the zone.

**A hydraulic separator (#64).** Where a plant has no buffer but a separator
between the heat pump's loop and the circuits, `separator: true` draws a slim
vessel in the buffer's place. It stores nothing, so it has no layers, no
charge and no element: the heat pump's flow comes in at its top, its return
leaves at the bottom, and the circuits draw from its right — which is where
the two loops' own temperatures show when an intermediate circuit is named
(#44). With `dhw.source: heatpump` the changeover valve is drawn on the hot
water's lane, a three-way symbol whose needle follows `changeover_valve`:
along the lane to the tank on hot water, back towards the buffer on heating.

## dhw

| Option | Description |
| --- | --- |
| `name` | Label, defaults to “Hot water” |
| `entity` | Tapping the panel operates this entity |
| `source` | `heatpump` draws the tank as charged by the heat pump itself, ahead of the buffer — the way a hydraulic station with a diverting valve builds it. The tank then hangs off the heat pump's pipes instead of the buffer's distributor, which is left to the heating circuits. Default `buffer`; only meaningful while a buffer tank is shown (#64) |
| `type` | How the hot water is made. `station` is hot water without a tank of its own: drinking water heated on demand by a fresh-water station, or by a module integrated in the heat pump or the buffer — the panel draws a plate heat exchanger in the tank's place, coloured by its outlet temperature and lit while the station works; `temp` is the reading, and a stratification sensor named becomes a readout of its own. `tank_in_tank`, with a combined storage, outlines the inner tank that holds the drinking water inside the hot-water zone. Default `tank` (#64) |
| `temp` | Current water temperature |
| `top`, `middle`, `bottom` | Layer temperatures, like on the buffer tank — the tank widens and fills with a gradient between them, one pill per configured layer |
| `target_temp` | Setpoint — tap it for a stepper |
| `mode` | Operating mode chip (`select` or `water_heater`) |
| `status` | What the plant is actually doing — the iPump's only tell, an active-mode sensor that reads `hotwater` while the tank loads. A value with a “water” word (“hotwater”, “ww”, “dhw”…) counts as loading, one that reports heating, cooling, defrosting or standby counts as not (#51) |
| `changeover_valve` | The valve that routes the heat pump either to the heating circuits or to the tank (#58). A wording with a “water” word (`hotwater`, `dhw`, `ww` …), the exact iDM Web valve state `Vorrang`, or a binary `on` means hot water: while the heat pump runs, the tank counts as loading and every heating circuit **without a pump of its own** is drawn standing still — a circuit that names its pump keeps showing what the pump reports. A heating or cooling word or a binary `off` means the tank is not being charged. A number counts as hot water above zero and as heating up to zero. The valve is read only while the heat pump runs — its own signal decides that, and defrosting loads no tank. An unavailable entity, `auto` or an unknown wording says nothing. `{ entity: …, invert: true }` flips a binary sensor whose `on` means heating. With the iDM integration: `web_valve_heating_hotwater` (the controller's wording) or the binary sensor `valve_heat_dhw` |
| `boost` | Extra chip for a one-time charge (`button` or `switch`) |
| `pump` | Charging pump |
| `circulation` | Hot-water circulation pump, drawn spinning below the tank while it runs |
| `flow_rate` | Litres per minute through the fresh-water station, as a badge under the tank's inlet that pulses while water is drawn — three drops fall under the tank in step with it. Above 0.5 l/min (or `threshold`) the tank counts as running |
| `charge` | Charge level |

The panel shows `temp`, `target_temp`, `charge` and `pump` as readouts beside
the tank: three, or four where the panel is wide enough. Its header carries
the title, then the mode chip and the boost chip; where both chips are
configured, the consumers' column takes 24 pixels more, so the panel's title
keeps its word beside them - the German and the Dutch one are the longest of
the card's own words. A name of your own that still does not fit is shortened
with an ellipsis, short of the chips.

**Hot water from the heat pump (#64).** Usually the buffer sits between the
heat pump and everything it serves, and the hot-water tank hangs off the
buffer's distributor like a heating circuit. A hydraulic station builds it
differently: its diverting valve sends the heat pump's water either into the
hot-water tank or into the buffer, so only the heating circuits are fed from
the buffer. `source: heatpump` draws exactly that:

```yaml
dhw:
  source: heatpump
  temp: sensor.dhw_temperature
```

In the wide layouts the tank's pair branches off the heat pump's pipes before
the buffer — the flow where the pipe turns into the tank, the return where the
tank's return turns back — and crosses above the buffer on two lanes of its
own, so the buffer sits below the lanes and beside the circuits. In `narrow`
the hot-water panel sits above the plant, on two pipes that rise from the
heat pump's channel. The distributor belongs to the heating circuits alone
and only moves while one of them draws. Without a buffer tank the heat pump
feeds everything anyway, so `source` changes nothing there.

**Without a tank (#64).** Not every plant stores its hot water. A fresh-water
station heats the drinking water on demand through a plate heat exchanger, and
some heat pumps and buffers carry the hot-water module inside them. `type:
station` says so, and the panel drops the tank for the exchanger:

```yaml
dhw:
  type: station
  temp: sensor.dhw_outlet_temperature
```

The exchanger takes the tank's place and its temperature colour; its plates
light up while the station works. `temp` is the outlet temperature. There are
no layers to stratify, so `top`, `middle` and `bottom` become readouts of their
own when named, and an electric element keeps its place inside the block — a
booster after the station. `source` decides where the station takes its heat
from exactly as for a tank: usually the buffer, straight from the heat pump
where the plant has it plumbed that way.

## cooling_buffer

`name`, `entity`, `top`, `middle`, `bottom`, `temp`, `charging`, `pump`

A second tank for chilled water beside the heating storage (#74), drawn under
it in the wide and the narrow scene. It takes a `buffer`: without a heating
storage there is nothing to stand beside.

In the wide drawing, a tall heat-pump panel beside a combined heating storage
starts at the top of that storage. The branches of the two returns meet in a
separate common lane, so the drawing stays compact without changing routing
logic or omitting any readings.

```yaml
cooling_buffer:
  name: Cooling buffer
  top: sensor.cold_storage_top
  bottom: sensor.cold_storage_bottom
  charging: binary_sensor.storage_routed_to_cooling_buffer
circuits:
  - type: underfloor
    pump: binary_sensor.circuit_pump
    cooling_pump: binary_sensor.circuit_draws_cold
```

The heat pump charges it while it cools, a circuit draws from it while it
cools too — two decisions the card takes independently, so hot water can be
made while a circuit draws stored cold, with nothing flowing between the
tanks.

| Field | Meaning |
| --- | --- |
| `top`, `middle`, `bottom` | Layer temperatures: a pill each, and the tank's gradient between them. None named draws three empty pills, as the heating storage does |
| `temp` | One reading, shown as a single pill where no layer is named |
| `charging` | Binary: the heat pump is charging the cooling buffer *now* — verified primary storage routing feedback, for instance (not an iDM M61 or raw M62 signal). Without it the card reads the plant: the heat pump running and cooling, its water not routed to the hot water |
| `pump` | Binary: the circuits draw from the cooling buffer *now* |

A circuit's `cooling_pump` says that *this* circuit draws cold; it comes
before the buffer's `pump`, and both come before what the card already reads
of a cooling circuit — a `climate` entity's `hvac_action: cooling`, the mode's
cool wording, a calling room that says it cools, else the plant. A circuit
whose waves already fall should not appear to drink from the hot tank.

Two rules hold throughout:

- **Running comes first.** A cooling request with the heat pump or the
  circuit's pump standing still moves nothing.
- **A missing signal says nothing.** Without any cooling signal the cold path
  stays inactive for good; the card never implies a valve position.

Hot water never draws cold. On the rails, a stretch moves only for a running
consumer whose way from its tank's port crosses it, and a circuit's pipes take
their colour from the tank it draws from. While the buffer charges, its
bubbles sink — cold settles. The plant from the issue is
[examples/23-cooling-buffer.yaml](../../examples/23-cooling-buffer.yaml).

## pv and solar

| Section | Options |
| --- | --- |
| `pv` | `name`, `entity`, `power`, `battery`, `grid`, `battery_power`, `grid_power`, `wallbox`, `house`, `threshold` (watts, default `5`) |
| `solar` | `name`, `entity`, `collector_temp`, `flow_temp`, `return_temp`, `pump`, `yield` |

The PV panel draws a dashed energy line to the heat pump while the heat pump is
drawing power. Name `battery_power`, `grid_power`, `wallbox` or `house` and it
becomes an energy bus under the plant instead — see [the electrical side](#the-electrical-side)
below. The
solar circuit is plumbed into the bottom of the buffer tank, so it needs a
buffer to connect to, and both of its temperatures appear as badges on its
pipes: `flow_temp` (or the collector) on the way down, `return_temp` on the way
back up.

**Is solar running?** `pump` → `yield` above 0 → collector above 35 °C.

## the electrical side

With a battery, a meter, a wallbox or the house named, the card draws an energy
bus below the plant. Photovoltaics, the battery, the grid, a wallbox, the house,
the heat pump and an element in a tank hang off it, and every node decides for
itself which way its own energy is travelling.

```yaml
pv:
  power: [sensor.inverter_1, sensor.inverter_2]
  battery: sensor.battery_soc          # a percentage, shown next to the name
  battery_power: sensor.battery_power  # + charging, - discharging
  grid_power: sensor.grid_power        # + import, - export; invert below if needed
  wallbox: sensor.wallbox_power        # an openWB or any other charger
  house:
    calculate: true                    # net PV + normalized grid - wallbox
```

| Node | Comes from | Direction |
| --- | --- | --- |
| Photovoltaics | `pv.power` | always into the bus while producing |
| Battery | `pv.battery_power` | out of the bus while charging, into it while discharging |
| Grid | `pv.grid_power` (or `pv.grid`) | into the bus while importing, out of it while exporting |
| Wallbox | `pv.wallbox` | out of the bus while charging |
| House | `pv.house` entity or `calculate: true` | out of the bus |
| Heat pump | `heatpump.power` | out of the bus while it draws |
| Element | `buffer.heater_power` or `dhw.heater_power` | out of the bus while it draws |

Meters disagree about which direction counts as positive. If an arrow points the
wrong way round, flip that one entity:

```yaml
  grid_power:
    entity: sensor.grid_power
    invert: true
```

A node stays idle while its power is within `threshold` watts of zero (5 by
default). W and kW entities are normalized before that comparison.
`electrics: false` at the top level turns the bus off again.

With `house: { calculate: true }`, the card calculates residual building
consumption as net inverter power plus the normalized grid value, minus the
separately shown wallbox. A normal entity still works when you need another
topology or want the value elsewhere in Home Assistant — see
[Template sensors](Template-Sensors), which also carries the check for which
direction your meter counts as positive.

**A house meter that already contains some of the loads** counts them twice on
the bus. Name what it includes and the card leaves them out of the house
reading:

```yaml
  house:
    entity: sensor.house_power
    subtract: [heatpump, wallbox, consumers]   # any of the three
```

A load without its own meter is skipped rather than blanking the house value.

**Big loads of your own** — air conditioning, a dryer, a server rack — get
their own nodes instead of hiding inside `house`:

```yaml
  consumers:
    - entity: sensor.airco_power
      name: Airco
    - entity: sensor.dryer_power
```

Up to four consumers; each animates only while it draws power, and each
decides its own direction like every other node.

**The look of the bus** follows `electrics_style` on the card. `tiles` (the
default) draws rectangular tiles under a thick energy line; `flow` draws round
nodes on one thin solid line, in the manner of the Tesla app or
power-flow-card-plus — producing nodes in their own colour, dots whose speed
follows the watts, and segments that only carry current when the balance of
the plant actually flows through them.

## wood_stove

A second, hand-fed heat source — a wood stove, a pellet boiler, anything fed
and lit by hand rather than run from a compressor — plumbed into the buffer
tank alongside the heat pump, on its own pair of pipes. Deliberately minimal:
no power, COP or mode chip, because none of that exists for something you load
with logs. Off unless named, so every existing configuration keeps its look;
it feeds only the buffer, like the solar thermal circuit.

```yaml
wood_stove:
  entity: binary_sensor.wood_stove      # taps toggle this; its state also says "burning"
  state_entity: binary_sensor.wood_stove_burning
  status: sensor.wood_stove_status      # reported state, if there is one
  flow_temp: sensor.wood_stove_flow
  return_temp: sensor.wood_stove_return
```

## circuits

```yaml
circuits:
  - name: Heating circuit A
    type: underfloor
    entity: climate.circuit_a
    mode: select.circuit_a_mode
    flow_temp: sensor.circuit_a_flow
    return_temp: sensor.circuit_a_return
    room_temp: sensor.living_room
    target_temp: number.circuit_a_setpoint
    pump: binary_sensor.circuit_a_pump
    valve: sensor.circuit_a_mixer
    heat_curve_slope: number.circuit_a_heat_curve_slope   # optional
    heat_curve_offset: number.circuit_a_heat_curve_shift  # optional
    rooms:                        # every room on this circuit, listed under the values
      - climate.living_room
      - entity: climate.bathroom
        name: Bathroom
```

| Option | Description |
| --- | --- |
| `name` | Label |
| `type` | `radiator`, `underfloor`, `fancoil`, `pool`, `generic` |
| `entity` | Tapping the panel operates this entity |
| `mode` | Operating mode chip |
| `flow_temp`, `return_temp` | Temperatures and pipe colours |
| `room_temp`, `target_temp`, `humidity` | Extra values — four columns are drawn |
| `target_bar` | `true` draws a vertical deviation bar between `room_temp` and `target_temp`: the target is the middle, the reading fills downward (blue) or upward (red), and ±2 °C spans the whole height. `{ range: 3 }` widens the span (#53) |
| `pump` | Circulation pump; also decides whether the circuit flows |
| `cooling_pump` | Binary sensor: this circuit draws from the `cooling_buffer` right now — see [cooling_buffer](#cooling_buffer) (#74) |
| `valve` | Mixing valve, printed as a percentage under the symbol |
| `heat_curve_slope`, `heat_curve_offset` | Optional `number` / `input_number` entities for the circuit's heating curve slope and parallel shift. When at least one is set, a button appears on the circuit and opens a popover with a slider for each configured value. Min, max, step and unit come from the entity's attributes; the value is written on slider release only. `controls: false` opens more-info for the first configured entity, and `unavailable` / `unknown` states show `–` and cannot be written |
| `rooms` | Every room on the circuit, listed under the values: a status dot for its demand, its name and its temperature, two rooms to a line. A circuit without a pump of its own runs while one of them calls for heat (#60) |

**Several rooms on one circuit (#60).** Where every thermostat of a floor can
call for heat, `rooms` lists them all — each an entity id or a
long form with a `name` of its own. A room's dot is green while it calls for
heat: what the thermostat says it is doing (`hvac_action`), and only where it
says nothing, what it was told. A plain temperature sensor has no demand, so it
has no dot; a room that cannot be read shows `–`. A tap operates the room, the
way it operates any value. The list sits between the values — below the
deviation bar, where there is one — and the pump; the panel grows a line for
every two rooms, and a narrow one-column panel stacks them one to a line. A
name gives way to the temperature beside it. `room_temp` stays what it was: the
reading in its column, and — without `flow_temp` — the emitter's colour.

The rooms are a state source of the circuit's own: without a `pump`, a `valve`
or an `entity`, a circuit runs while one of its rooms calls for heat and stands
still while none does, whatever the heat pump does for the hot water. Rooms
that only measure have no say, and such a circuit follows the plant as before.
The visual editor takes the rooms in one picker that holds several entities — a thermostat or a plain temperature sensor — and asks for each room's name; there is no cap. Every YAML room list is shown as it is and preserved when saved in the editor (#60, #75).

**Is the circuit running?** `pump` → `valve` above 0 → `entity` → a room of
its `rooms` calling for heat → the heat pump

**And cooling?** No extra wiring. A circuit that answers
`hvac_action: cooling` reports itself; otherwise the mode's own wording
decides, then what its calling rooms say they are doing, and a circuit without
any signal of its own follows the plant —
while it cools, its waves fall in cool blue instead of rising red. On the
heat pump, a status or mode text of “cooling” is enough, and an explicit
`cooling` binary sensor forces the look.
state.

Pumps and mixers have separate captions. On/off pump feedback uses consistent
`On` / `Off` labels in circuits and hot water; speed and percentage values are
preserved. iDM mixer drive outputs `Auf`, `Zu` and `Aus` display `Opening`,
`Closing` and `Holding`, localized to the dashboard language. These are drive
commands, not valve positions: `Holding` does not mean closed or circuit off.
A circuit pump can run while its mixer holds. Missing feedback displays `–`.

Seven circuits are supported, which covers controllers that address their
circuits A to G. An eighth entry is ignored rather than drawn off canvas.

## Electrical flow styles

`electrics_style: tiles` keeps the classic strip. `flow` uses round nodes on a
line; `hub` places PV above, grid left, battery below, and home with individual
devices to the right. Both `flow` and `hub` auto-scale power to W below 1 kW and
kW with one decimal above, retain complete two-line labels, and use fixed amber
PV, indigo grid and green battery colours.

```yaml
electrics_style: hub
pv:
  flow_threshold: 25
```

The deadband is in watts and defaults to 25. Values at or below it do not animate;
`0` disables the deadband. A node's own `threshold` overrides its node deadband.
Flow segments require known, agreeing net measurements on both sides and carry
the smaller magnitude, so a balance residual cannot flow into an idle end node.

Hub routes are **estimates**, not measured source attribution. PV is allocated
to measured loads first, then battery charging, then grid export; discharging
battery and grid import cover remaining demand in that order. Each allocation
is bounded by the available source and destination readings. Unmatched surplus,
unmet demand and unknown readings do not invent routes. Use `house.subtract` only
for loads already included in your house meter, as with the other styles.
See [the complete hub example](../../examples/12-energy-hub.yaml).

## Long form for any value

Every value takes an entity id or an object:

```yaml
power:
  entity: sensor.hp_power
  name: Input          # overrides the label
  decimals: 0          # digits after the decimal point
  unit: W              # overrides the unit, for the label and the sparkline alike
  attribute: null      # read an attribute instead of the state
  sparkline: true      # the last 24 h as a curve behind the value
  tap_action: ...      # see Controls
  hold_action: ...
```

A `climate` or `water_heater` entity used as `target_temp`, `temp` or
`room_temp` reads the matching attribute by itself, so
`target_temp: climate.circuit_a` shows the setpoint rather than the word
“heat”.

An `attribute` is watched like a state: a value fed by one follows it.

## Sparklines

`sparkline: true` — or `sparkline: { hours: 12 }` for a window of your own,
from 1 to 168 hours — draws a field's recent history as a quiet band behind
its label and value. No extra row, no wider panel: the curve lives in the
space the readout already has.

* **The curve comes from the recorder**: the hourly long-term statistics over
  the window, refreshed every ten minutes. Powers are normalized to watts, so
  a kW meter and a W meter come out right, and the last bucket — still
  running — says what the sensor says now.
* **Without statistics the card keeps its own record**: a ring buffer of live
  readings, one point per minute. It grows even on a plant whose sensors have
  no long-term statistics yet, and is replaced by the real curve as soon as
  the recorder answers.
* **A calculated COP gets its curve too**: `cop: { calculate: true,
  thermal_power: …, power: …, sparkline: true }` divides the thermal series
  by the electrical one, bucket by bucket — the curve is the day's
  efficiency, not a guess from two live numbers. A calculated thermal output
  does the same with a product: `thermal_power: { calculate: true, power: …,
  cop: …, sparkline: true }` is the electrical series times the COP of each
  hour.
* A hover (or a screen reader) gets the wording: window, average, minimum,
  maximum.
* A field fed by a whole list of entities draws no curve — there is no
  single series to plot.

## One value out of several entities

Any value also takes a list, and folds it into one number:

```yaml
pv:
  power:                       # added up
    - sensor.inverter_1_ac_power
    - sensor.inverter_2_ac_power
  battery:                     # averaged - it is a percentage
    - sensor.battery_1_soc
    - sensor.battery_2_soc
```

| Unit | Default |
| --- | --- |
| `%`, `°C`, `°F`, `K` | average |
| everything else (W, kWh, l/min …) | sum |

A list adds up in the unit of its first reading: a kW meter among W meters is
converted before it is counted. The folded value is formatted the way Home
Assistant formats a single sensor, unless the field sets `decimals` or `unit`.

```yaml
power:
  entities: [sensor.inverter_1_ac_power, sensor.inverter_2_ac_power]
  combine: max               # sum, avg, min, max, first
```

Missing or unavailable entities are skipped rather than dragging the result
down; if none of them has a value the card shows a dash. A tap opens the first
entity in the list.

## What switches in and out

![Defrosting, with the element in the tank running](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/extras.png)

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
  heater: switch.ac_thor          # element in the tank
  heater_power: sensor.ac_thor_power
```

* **Second heat generator** — the row lights up and the coil glows while the
  bivalent stage carries load. Counted as running when `aux_heat` is on, or,
  without it, when `aux_heat_power` is above zero.
* **Defrost** — vapour rises off the unit and the fan ring turns icy whenever
  the mode resolves to defrosting. The card recognises *defrost*, *abtau* and
  *enteis* in the state text of `status` or `mode`; `defrost` forces it.
* **Refrigerant circuit** — a loop of compressor, condenser, expansion valve and
  evaporator inside the heat pump panel. The four sensors sit on the loop as
  numbered points and are listed underneath in the same order. A sensor you do
  not set leaves its point and its slot dimmed. The values stay neutral instead
  of using the temperature colours, because discharge gas runs well past the
  colour scale. The compressor turns and the loop flows while the compressor
  runs — judged by `compressor` when it is set (zero means standing still),
  otherwise by the heat pump's own state.
* **Element in the tank** — drawn inside the tank at about two thirds height,
  glowing while it runs, with its power underneath. Works on `buffer` and on
  `dhw`, so a my-PV AC-Thor on the buffer and a booster in the hot water tank
  can both be shown.
