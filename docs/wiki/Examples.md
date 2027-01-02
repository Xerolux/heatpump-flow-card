# Examples

All files below live in
[`examples/`](https://github.com/Xerolux/heatpump-flow-card/tree/main/examples)
and can be pasted into a manual card editor as they are.

| File | What it shows |
| --- | --- |
| `01-minimal.yaml` | The smallest useful card: heat pump, tank, one circuit |
| `02-compact.yaml` | Compact layout for a narrow column |
| `03-two-circuits.yaml` | Radiators plus underfloor heating |
| `04-full.yaml` | PV, solar thermal, hot water, two circuits, modes and boost |
| `05-advanced.yaml` | No buffer tank, four circuits, long form fields, own actions |
| `06-idm-heatpump.yaml` | Wired up for the IDM heat pump integration |
| `07-idm-solaredge-paradigma.yaml` | A whole plant: IDM heat pump, SolarEdge PV, Paradigma solar thermal |
| `08-immersion-heater.yaml` | An AC-Thor element in the buffer tank, plus the bivalent stage |
| `09-dashboard-idm.yaml` | A whole dashboard view around that plant — the card plus built-in cards |
| `10-energy-bus.yaml` | The electrical side: battery, grid, wallbox, house and the element on one bus |
| `11-energy-bus-flow-wood-stove.yaml` | The energy bus in the light flow style, with a wood stove beside the heat pump |
| `12-energy-hub.yaml` | The hub style: PV, grid, battery and the devices joined by curved connections |
| `13-viessmann-oil.yaml` | A Viessmann oil boiler instead of a heat pump, drawn as a boiler, without a buffer tank — vendor neutral |
| `14-history.yaml` | Sparklines behind the readouts, the day's energy chips and the seasonal performance factor |
| `15-intermediate-circuit.yaml` | A hydraulic separation: the heat pump's intermediate circuit and the heating circuit behind it, four temperatures around the tank |
| `16-several-rooms.yaml` | Every room on one heating circuit: five thermostats listed with their demand and their temperature |
=======
| `17-hot-water-from-the-heat-pump.yaml` | A hydraulic station: hot water charged by the heat pump itself, ahead of the buffer, the buffer left to the heating circuits — and, commented, hot water without a tank |
| `18-combined-storage.yaml` | A combined storage: one tank whose top zone holds the hot water, its lower zone the heating water, an element in the heating zone |
| `19-hydraulic-separator.yaml` | A hydraulic separator instead of a buffer: the two loops with temperatures of their own, the hot water charged ahead of it, the defrost countdown |
| `20-preset-idm.yaml` | Wired up by a preset: `preset: idm` reads what the IDM integration publishes, whatever the device is called — and what the YAML says still wins |
| `21-district-heating.yaml` | A district heating station instead of a heat pump: the exchanger in the outdoor unit's ring, the network's flow among the readouts |
| [`22-heating-curve.yaml`](https://github.com/Xerolux/heatpump-flow-card/blob/main/examples/22-heating-curve.yaml) | Set the slope and parallel shift of a radiator circuit. Replace the example IDs with the writable entities for your own circuit. |
| [`23-cooling-buffer.yaml`](https://github.com/Xerolux/heatpump-flow-card/blob/main/examples/23-cooling-buffer.yaml) | A cooling buffer beside a combined storage: the heat pump charges either tank, one reversible underfloor circuit draws from either — hot water while the circuit draws stored cold (#74) |

## A cooling buffer

![A cooling buffer](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/cooling-buffer.png)

A second tank for chilled water under the heating storage, in the wide and the
narrow scene. The heat pump charges it while it cools, a circuit draws from it
while it cools too — two decisions the card takes independently, so hot water
can be made while a circuit draws stored cold, with nothing flowing between
the tanks. See [Configuration](Configuration#cooling_buffer).

## A combined storage

![A combined storage](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/combined-storage.png)

`18-combined-storage.yaml` is a layered storage: the drinking water in the
tank's top zone, the heating water below it. One switch, and the `dhw` section
describes the zone:

```yaml
buffer:
  combined: true
  top: sensor.buffer_heating_top      # the heating zone
  bottom: sensor.buffer_bottom
  heater: switch.backup_heater        # an element in the heating zone
dhw:
  temp: sensor.dhw_temperature        # the hot-water zone
  top: sensor.dhw_top
  bottom: sensor.dhw_bottom
  changeover_valve: sensor.changeover_valve
```

The rest of the file is an ordinary `dhw-dual` card. The actual changeover
valve selects the charging branch for the heating or hot-water zone (#81).

## A hydraulic separator

![A hydraulic separator](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/hydraulic-separator.png)

`19-hydraulic-separator.yaml` is a plant without a buffer: a slim vessel
decouples the heat pump's loop from the circuits, and each loop has its own
pair of probes (#44). The hot water is charged by the heat pump itself, ahead
of the separator, and its changeover valve is drawn on the hot water's lane:

```yaml
buffer:
  separator: true
dhw:
  source: heatpump
  changeover_valve: sensor.changeover_valve
heatpump:
  defrost_in: sensor.next_defrost_in     # minutes until the next defrost
```

## The last 24 hours

`timeline: true` fits every layout: a strip under the plant that keeps a
minute-by-minute record of what it did while the dashboard was open — heating,
hot water, defrost, cooling and standby, kept in the browser and summed in a
legend.

![The last 24 hours](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/timeline.png)

```yaml
type: custom:heatpump-flow-card
layout: single
timeline: true
heatpump:
  state_entity: binary_sensor.compressor
  status: sensor.hp_status
```

## A boiler or a district heating station

`heatpump.kind` says what makes the heat where it is not a heat pump, and the
unit is drawn as what it is: `boiler` a gas, oil or wood boiler — a cabinet with
a flame, lit while the burner runs —, `pellet` a pellet boiler with its tray of
pellets, `district` a district heating station whose heat exchanger sits in the
outdoor unit's ring. The panel is named after its kind, the readouts, the pipes,
the buffer, the hot water and the circuits stay as they are, and the energy bus
shows the same symbol. `13-viessmann-oil.yaml` is an oil boiler drawn that way;
`21-district-heating.yaml` a district heating station:

```yaml
heatpump:
  kind: district
  state_entity: binary_sensor.district_heating_station_pump
  power: sensor.district_heating_power
  flow_temp: sensor.district_heating_flow_temperature
  return_temp: sensor.district_heating_return_temperature
  compressor:                 # the network's own flow, where the compressor would be
    entity: sensor.district_heating_primary_flow
    name: Primary flow
```

![A pellet boiler](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/boiler.png)

![District heating](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/district-heating.png)

## Every circuit keeps its own state

![Four circuits in different states](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/circuits.png)

Circuit A is being served and circuit C is too; B is parked by its time program
and D is switched off. Each panel, each pump and each pipe answers for its own
circuit — and so does every stretch of the distributor between the tank and the
circuits: it carries water only as far as the last circuit that draws.

```yaml
circuits:
  - name: Heating circuit A
    type: radiator
    mode: select.hk_a_mode
    pump: binary_sensor.hk_a_pump
    flow_temp: sensor.hk_a_flow
    return_temp: sensor.hk_a_return
    room_temp: sensor.living_room
  - name: Heating circuit B
    type: underfloor
    mode: select.hk_b_mode
    pump: binary_sensor.hk_b_pump
  - name: Heating circuit C
    type: underfloor
    mode: select.hk_c_mode
    pump: binary_sensor.hk_c_pump
  - name: Heating circuit D
    type: fancoil
    mode: select.hk_d_mode
    pump: binary_sensor.hk_d_pump
```

## Several rooms on one circuit

Where every thermostat of a floor can call for heat, `rooms` lists them on
their heating circuit — a dot that is green while the room calls for heat, the
room's name, and its temperature, two rooms to a line under the circuit's
values. A tap operates the room.

```yaml
circuits:
  - name: Underfloor heating
    type: underfloor
    pump: binary_sensor.circuit_a_pump
    room_temp: climate.living_room      # the reading in its column, and the deviation bar's
    target_temp: number.room_setpoint
    target_bar: true
    rooms:
      - climate.living_room
      - climate.bathroom
      - entity: climate.kitchen         # a name of your own, where the entity's is too long
        name: Kitchen
      - climate.study
      - sensor.bedroom_temperature      # a plain temperature sensor: no demand, no dot
```

The visual editor takes the rooms in one picker that holds several thermostats or
temperature sensors, with a name field per room and no cap. The panel grows a line for every two, and a narrow
one-column panel stacks them one to a line. `room_temp` stays what it was.

## IDM heat pump

The [IDM integration](https://github.com/Xerolux/idm-heatpump-hass) exposes
exactly the entity types this card can operate: `select` for the system and
circuit modes, `climate` per heating circuit, `water_heater` for hot water and
`number` for the setpoints.

```yaml
type: custom:heatpump-flow-card
layout: full
heatpump:
  entity: select.idm_heatpump_system_mode
  mode: select.idm_heatpump_system_mode
  power: sensor.idm_heatpump_current_heating_power
  cop: sensor.idm_heatpump_calculated_cop
  flow_temp: sensor.idm_heatpump_hp_flow_temperature
  return_temp: sensor.idm_heatpump_hp_return_temperature
  outside_temp: sensor.idm_heatpump_outdoor_temperature
dhw:
  entity: water_heater.idm_heatpump
  mode: water_heater.idm_heatpump
  temp: sensor.idm_heatpump_dhw_temp_top
  target_temp: number.idm_heatpump_dhw_setpoint
  boost: switch.idm_heatpump_demand_onetime_dhw
circuits:
  - name: Heating circuit A
    type: underfloor
    mode: select.idm_heatpump_circuit_a_mode
    flow_temp: sensor.idm_heatpump_circuit_a_flow_temp
    room_temp: sensor.idm_heatpump_circuit_a_room_temp
    target_temp: number.idm_heatpump_circuit_a_room_setpoint_heat_normal
  # ... circuits B, C and D exactly the same way
```

The entity id prefix follows the device name you gave the integration, so
`idm_heatpump` may read differently on your system — check
**Settings → Devices & Services → IDM Heatpump → Entities**. The full file is
`examples/06-idm-heatpump.yaml`.

## Wired up by a preset

`20-preset-idm.yaml` is the card above without its entity lists. An
integration names its entities the same way on every installation, except for
the device name in front, so `preset: idm` finds them by what they are called —
in every naming the integration went through, English or German:

```yaml
type: custom:heatpump-flow-card
preset: idm
title: IDM heat pump

# whatever you add still wins, field by field
pv:
  battery: sensor.battery_soc
```

The heat pump with its mode and its readings, the buffer, the hot water with its
setpoint and its circulation and every heating circuit the controller addresses
are filled in from whatever the instance has; a section switched off stays off.
In the visual editor the preset fills the form the moment it is chosen, and the
card is saved with plain entities.

## IDM, SolarEdge and Paradigma together

`07-idm-solaredge-paradigma.yaml` wires all three into one card: the IDM heat
pump with its system mode, both heating circuits and the second heat generator,
SolarEdge for photovoltaics and battery, and a SystaSolar Aqua controller for
the Paradigma collectors.

Two details worth copying:

```yaml
heatpump:
  mode: select.alm6_15_systembetriebsart          # settable
  status: sensor.alm6_15_warmepumpen_betriebsart  # what it is really doing
  aux_heat: binary_sensor.alm6_15_zweiter_warmeerzeuger_web
  aux_heat_power: sensor.alm6_15_e_heizstab_leistung
```

`status` is what makes the card show a defrost cycle while the plant stays set
to automatic, and `aux_heat` is what makes the bivalent stage visible when it
engages.

The second IDM device in this installation exposes circuit D under a separate
device prefix. Wire its measured temperatures and operating components to the
circuit instead of using the active-mode enum as a temperature:

```yaml
- name: Heating circuit D
  type: underfloor
  mode: select.alm6_15_hc_d_mode
  flow_temp: sensor.heizkreis_d_hc_d_flow_temp
  room_temp: sensor.heizkreis_d_hc_d_room_temp
  target_temp: number.alm6_15_hc_d_room_setpoint_heat_normal
  pump: binary_sensor.heizkreis_d_pumpe_heizkreis_d_web
  valve: sensor.heizkreis_d_mischer_heizkreis_d_web
```

For photovoltaics with several inverters, sum them in a template sensor and
point `pv.power` at that — the card draws one PV source.

## A whole dashboard, not just a card

`09-dashboard-idm.yaml` is a complete view: the flow card across the top, then
the heat pump with its COP gauge, cycle counters and a 24 hour graph, hot water
with its thermostat and boost buttons, both heating circuits, photovoltaics,
solar thermal and the second heat generator.

Paste it under `views:` in **dashboard → pencil → three dots → Raw
configuration editor**. Everything except the first card is a built-in Home
Assistant card, so nothing else has to be installed.

## An electric element in the tank

`08-immersion-heater.yaml` adds a my-PV AC-Thor to the buffer tank:

```yaml
buffer:
  heater: switch.ac_thor_betriebsmodus
  heater_power: sensor.ac_thor_power
```

The element is drawn inside the tank and glows while it draws power. The same
two options exist on `dhw` for an element in the hot water tank.

## A plant without a buffer tank

![Without a buffer tank](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/advanced.png)

```yaml
buffer: false
```

The heat pump then feeds the distributor directly and the tank disappears from
the drawing.

## Hot water from the heat pump

![Hot water charged by the heat pump ahead of the buffer](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dhw-from-heatpump.png)

`17-hot-water-from-the-heat-pump.yaml` is a plant with a hydraulic station: the
diverting valve sends the heat pump's water either into the hot-water tank or
into the buffer, so the hot water never comes through the buffer.

```yaml
dhw:
  source: heatpump
```

The tank is drawn on the heat pump's own pipes, its pair branching off before
the buffer and crossing above it on two lanes of its own; the distributor is
left to the heating circuits and only moves while one of them draws. The rest
of the file is an ordinary `dhw-dual` card: hot water with its stratification,
circulation pump and flow rate, a buffer with three layers, radiators and
underfloor heating.

Where the hot water is made on demand instead — a fresh-water station, or a
module integrated in the heat pump or the buffer — there is no tank to draw:
`type: station` puts a plate heat exchanger in its place, and `source` still
says where the station takes its heat from.

```yaml
dhw:
  type: station
  temp: sensor.dhw_outlet_temperature
```

## Several cards side by side

Nothing stops you from using more than one card: a `compact` card per floor in a
sections view, or one `full` card as an overview plus one `single` card per
circuit on its own dashboard page.

## The electrical side

`10-energy-bus.yaml` is the electrical half on its own. Naming any of
`battery_power`, `grid_power`, `wallbox` or `house` under `pv` draws a bus
below the plant, and every node on it decides for itself which way its own
energy travels:

| Node | Comes from | Direction |
| --- | --- | --- |
| Photovoltaics | `pv.power` | always into the bus while producing |
| Battery | `pv.battery_power` | out of the bus while charging, into it while discharging |
| Grid | `pv.grid_power` | into the bus while importing, out of it while exporting |
| Wallbox | `pv.wallbox` | out of the bus while charging |
| House | `pv.house` | out of the bus |
| Heat pump | `heatpump.power` | out of the bus while it draws |
| Element | `buffer.heater_power` or `dhw.heater_power` | out of the bus while it draws |

The heat pump and the element join through the entities they already have, so
neither is configured twice. Meters disagree about which direction counts as
positive — if an arrow points the wrong way round, add `invert: true` to that
one entity rather than to the card.
