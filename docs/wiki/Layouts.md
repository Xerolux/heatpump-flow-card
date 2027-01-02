# Layouts

`layout` picks the arrangement and the default set of sections. It never locks
anything in: every section you configure is drawn, every section you set to
`false` disappears — regardless of the layout.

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

The two `compact` layouts also draw a shorter tank so the card fits into a
narrow column. `circuits:` always wins over the number a layout brings, up to
seven circuits (A–G).

`narrow` stacks the plant in one column — the heat pump and its tank at the
top, hot water and the circuits below at full width — for dashboard columns
half a phone wide. A narrow card that configures photovoltaics, solar thermal
or a wood stove falls back to the wide scene: those need the width.

## compact

![compact](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/compact.png)

## single

![single](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/single.png)

## dual

![dual](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dual.png)

## dhw-dual

Hot water and two circuits — no PV, no solar thermal.

![dhw-dual](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dhw-dual.png)

## pv-dual

![pv-dual](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/pv-dual.png)

## full

![full](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/full.png)

## direct

No buffer tank at all — the heat pump feeds the distributor directly.

![without a buffer tank](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/advanced.png)

## Hot water from the heat pump

Not a layout of its own but one line in any layout that has both a buffer tank
and hot water: `dhw: { source: heatpump }` draws the tank as charged by the
heat pump itself, ahead of the buffer — the way a hydraulic station with a
diverting valve builds it. Its pair branches off the heat pump's pipes before
the tank and crosses above the buffer on two lanes of its own; the distributor
is left to the heating circuits. In `narrow` the hot-water panel sits above
the plant instead, on two pipes rising from the heat pump.

```yaml
layout: dhw-dual
dhw:
  source: heatpump
  temp: sensor.dhw_temperature
```

![hot water charged by the heat pump ahead of the buffer](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dhw-from-heatpump.png)

**Without a tank.** Hot water made on demand — a fresh-water station, or a
module integrated in the heat pump or the buffer — has no tank to draw:
`dhw: { type: station }` puts a plate heat exchanger in its place, in any
layout and with either source.

```yaml
dhw:
  type: station
  temp: sensor.dhw_outlet_temperature
```

![hot water on demand, without a tank](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dhw-station.png)

## A combined storage

Not a layout of its own either, but one switch in any layout that has both a
buffer tank and hot water: `buffer: { combined: true }` draws one tank whose
top zone holds the hot water and whose lower zone is the heating buffer — the
circuits draw from below the line, and the hot-water panel shows a tap on a
pipe out of the zone. With the actual changeover valve configured in
`dhw.changeover_valve`, charging follows its upper or lower route (#81).

```yaml
layout: dhw-dual
buffer:
  combined: true
  top: sensor.buffer_heating_top
  bottom: sensor.buffer_bottom
dhw:
  temp: sensor.dhw_temperature
  top: sensor.dhw_top
  changeover_valve: sensor.heating_hot_water_valve
```

![a combined storage](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/combined-storage.png)

## A hydraulic separator

Where a plant has no buffer but a hydraulic separator between the heat pump's
loop and the circuits, `buffer: { separator: true }` draws a slim vessel in the
buffer's place — no layers, no charge, only the heat pump's flow in at the top
and its return out at the bottom. With `dhw.source: heatpump` the changeover
valve is drawn on the hot water's lane.

```yaml
layout: dhw-dual
buffer:
  separator: true
dhw:
  source: heatpump
  changeover_valve: sensor.changeover_valve
```

![a hydraulic separator](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/hydraulic-separator.png)

## The last 24 hours

`timeline: true` fits every layout: a strip under the plant — after the status
strip, before the electrical side; in `narrow` after the consumers — that keeps
a minute-by-minute record of what the plant did while the dashboard was open.
The right edge is now, the left edge a day back; the hours stand under it and
the legend sums the time each state took.

```yaml
layout: dhw-dual
timeline: true
```

![the last 24 hours](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/timeline.png)

## A boiler or a district heating station

Where a plant has no heat pump, `heatpump.kind` draws what makes the heat in its
place, on every layout: `boiler` a cabinet with a flame — gas, oil or wood —,
`pellet` a pellet boiler with its tray, `district` a heat exchanger in the
outdoor unit's ring. Everything else about the panel — readouts, the mode chip,
the pipes it feeds — stays as it is.

```yaml
layout: dhw-dual
heatpump:
  kind: pellet
  state_entity: binary_sensor.burner_running
  power: sensor.boiler_power
```

![a pellet boiler](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/boiler.png)

## Mixing and matching

```yaml
# two circuits plus PV, without hot water
layout: dual
pv:
  power: sensor.pv_power
```

```yaml
# the full plant, but no solar thermal
layout: full
solar: false
```

```yaml
# no buffer tank: the heat pump feeds the circuits directly
buffer: false
```

## How the drawing is laid out

The card computes its own canvas from what you configured:

* **Left column** — PV above, solar thermal below (only when configured).
* **Centre** — the heat pump.
* **Then** — the buffer tank, if there is one.
* **Right column** — hot water first, then the heating circuits, stacked. With
  `dhw.source: heatpump` the hot-water panel leads at the very top and the
  buffer sits right below the lanes that cross over it.

Two vertical rails between the tank and the right column act as flow and return
distributors; every consumer branches off them — except hot water charged by
the heat pump itself, which has its own pair of lanes (#64). A stretch of rail
between two branches carries water only while a consumer beyond it draws —
with the radiators running and the hot water off, the rail stops at the
radiators' branch.
The card scales to the width of
its dashboard column, so a wide layout in a narrow column simply gets smaller —
if the text becomes too small, pick a smaller layout or give the card more
columns in a sections view.
