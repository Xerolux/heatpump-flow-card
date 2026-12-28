# Design: a cooling buffer next to the heating storage (#74)

**Status:** working design, awaiting the maintainer's review.
**Issue:** [#74 — Support a separate cooling buffer alongside a heating / DHW storage tank](https://github.com/Xerolux/heatpump-flow-card/issues/74)

## Problem

The card draws one tank. While the heat pump cools, the pipes turn cold
because they follow their temperatures, and a cooling circuit's waves fall —
but the water still appears to flow through the *hot* tank. A plant with a
dedicated chilled-water buffer (an iDM Hygienik combined storage plus a TERMO
cooling buffer, say) has two routing decisions that are independent of each
other:

- **Charging** — the heat pump charges the heating/DHW storage *or* the cooling
  buffer.
- **Distribution** — a circuit draws from the heating storage *or* from the
  cooling buffer, even while the compressor stands still.

The case that matters: hot water is being made while the floor circuit draws
stored cold. The drawing must show the heat pump charging the hot tank and the
circuit drawing from the cold tank, with no flow between the tanks. Switching
the whole diagram on the heat pump's mode cannot show this.

## Goals

1. An optional second tank — the **cooling buffer** — in the wide and the
   narrow scene, with its temperature readings.
2. Two independent routing decisions, each driven by generic Home Assistant
   entities: *the heat pump charges the cooling buffer* and *the circuit draws
   from it*.
3. A cooling **request** alone never animates flow. A missing signal leaves its
   path inactive rather than implying a valve position.
4. Nothing changes for a card that does not configure a cooling buffer.

## Non-goals

- No new layout preset: the cooling buffer is a section a card adds, the way
  `wood_stove` is.
- No per-circuit changeover valve symbol; the pipes' colours tell which tank a
  circuit draws from.
- No `charge` percentage on the cooling buffer (a chilled buffer reports none).
- No iDM preset rules in this change: the integration's entity suffixes for the
  cold storage and the heating/cooling valve have to be confirmed first.
- The timeline keeps its five states.

## Configuration

A new optional top-level section. It takes effect only with a `buffer`
section, the way `combined` does: without a heating storage there is nothing
to stand beside.

```yaml
cooling_buffer:
  name: Cooling buffer
  entity: sensor.cooling_buffer          # tap target, as on every section
  top: sensor.cold_storage_top           # layers: one pill each, gradient between them
  bottom: sensor.cold_storage_bottom
  temp: sensor.b40_cold_storage          # one reading where no layer is named
  charging: binary_sensor.hp_valve_cooling   # optional, explicit: heat pump → cooling buffer
  pump: binary_sensor.cooling_pump            # optional, explicit: cooling buffer → circuits
circuits:
  - type: underfloor
    pump: binary_sensor.circuit_pump
    cooling_pump: binary_sensor.circuit_cooling   # optional, explicit: this circuit draws cold
```

| Field | Meaning |
| --- | --- |
| `name`, `entity`, `tap_action`, `hold_action` | as on every section |
| `top`, `middle`, `bottom` | layer temperatures: a pill each and the tank's gradient; none named draws three empty pills, as the heating buffer does |
| `temp` | a single reading, shown as one pill where no layer is named |
| `charging` | binary: the heat pump is charging the cooling buffer *now* |
| `pump` | binary: the circuits draw from the cooling buffer *now* |
| circuit `cooling_pump` | binary: this circuit draws from the cooling buffer *now* |

Aliases (`temp_top`, `temperature`, …) apply through `FIELD_ALIASES`.

## Routing

Four predicates, each `(hass) => boolean`, resolved per update.

**The heat pump charges the cooling buffer** (`chargesCold`) when all hold:

- the heat pump runs (`heatPumpRunning`: `state_entity`, `power`, `compressor`,
  `entity`, `mode` — unchanged);
- the changeover valve is not on hot water (`heatingPaused` is false);
- `charging` is configured and on — or, without one, the plant cools
  (`heatPumpCooling`: the explicit `cooling` signal, else a status/mode wording).

A heat pump without any signal of its own leaves an explicit `charging` to
speak alone, the way `routedValveOnHotWater` treats the hot-water valve.

**The heat pump charges the heating storage** (`feedsHeating`): the former
`feedsBuffer` and not `chargesCold`. Every pipe and shimmer that followed
`feedsBuffer` follows this instead — the hot tank no longer shimmers while
the heat pump cools into the cold one.

**A circuit draws from the cooling buffer** (`drawsCold`) when it runs
(`circuitRunning`, unchanged) and

1. its `cooling_pump` is configured and on, else
2. the cooling buffer's `pump` is configured and on, else
3. `circuitCooling` says so: `hvac_action: cooling`, the mode's cool wording,
   a calling room that says it cools, else the plant.

The third step is the card's existing reading of a cooling circuit; a circuit
whose waves already fall should not appear to drink from the hot tank. The
first two let a controller's own valve or pump settle it. Hot water never
draws cold.

Consequences, as the issue asks for them:

- a cooling *request* with the heat pump or the circuit's pump standing still
  moves nothing — running comes first in both chains;
- without any cooling signal the cold path stays inactive for good;
- a cooling plant without a `cooling_buffer` section behaves as today.

## Drawing

### Placement

The two tanks share the buffer's column: **the heating storage on top, the
cooling buffer below it**, a gap between. Alternatives considered: beside each
other (a wider card, the heating trunk crossing the cooling tank, no room in
the narrow scene) and under the heat pump (the wood stove's slot, a long detour
to the rails). Stacking works the same way in both scenes.

Column height is split by rule: the heating storage keeps its minimum (250;
200 dense; 330 or 400 combined) and its maximum of 330; the cooling buffer
takes the rest, never below 180 nor above 330, and the column grows to hold
both minima. The stack is centred in the column; with the hot water charged by
the heat pump itself its lanes still run above the stack.

**The heat pump is centred on the span of both tanks** (today: on the column),
then lowered if need be so that its return port sits below the heating
storage's return port. Its flow port then lies between the two tanks' flow
ports and its return port between their return ports, whatever readouts make
the panel taller. The cooling buffer grows if the panel would outgrow the
stack.

### The heat pump's pipes

Three pipes per direction, on today's channels (`mid`, `mid + 26`):

- a **stub** from the heat pump's port to the channel, moving while either
  tank is charged;
- the **hot branch** to the heating storage, moving while `feedsHeating`;
- the **cold branch** to the cooling buffer, moving while `chargesCold`.

The branches leave the stub at the heat pump's port: the hot one up, the cold
one down. Nothing crosses. Colours: the heat pump's flow (or intermediate
flow) at the stub and the branch's start, the tank's top at its end; the
returns the other way round.

### The rails

Each tank connects to the rails at its own port level, as the heating storage
does today: a **hot trunk** and a **cold trunk** per direction. A trunk moves
while any rail consumer draws from its tank.

The rail itself becomes a **manifold with two entry points**. `drawSpine`
grows an optional `entries` list; a stretch between two consecutive points
(entry or branch) moves only while a *running* consumer's path from the entry
that serves it crosses that stretch. Its colour is the source side's — the
tank a flow comes from, the consumer a return comes from — of the crosser
whose branch lies nearest to the stretch; its dots run the way the water does.
Wherever no cooling buffer is configured, `drawSpine` is called without
`entries`, exactly as before, and behaves as before.

A circuit's branch pipes take their colour from the tank it draws from, decided
per update.

### The cooling buffer itself

`drawTank`, unchanged, with the section's layers (or three empty pills, or the
one `temp` reading), its name, and `charging: chargesCold` for the shimmer. A
new `hpfc-cooling` class on the tank group while it charges makes the bubbles
sink instead of rise — cold settles. The fill follows the temperature colours
and is blue on its own.

## Editor

- A **Show cooling buffer** switch, offered only while the buffer tank is
  shown; the section expands below it with `name`, `entity` and the fields
  above in a grid.
- A circuit's **`cooling_pump`** row, offered only while the cooling buffer is
  shown.
- Labels in the seven editor languages.

## Documentation and examples

- `README.md` and `README.de.md`: a `cooling_buffer` section, the circuit
  field, a gallery picture.
- `docs/wiki/Configuration.md` and `-de.md`: the same, in the wiki's shape.
- `examples/23-cooling-buffer.yaml`: the issue's plant — a combined storage, a
  fresh-water station, one reversible underfloor circuit, a cooling buffer.
- `CHANGELOG.md`, under Unreleased, in the repository's style.
- The preview gains a `cooling-buffer` layout (the heat pump making hot water
  while the circuit draws cold), the overlap check renders it, and the
  screenshot tool produces its picture.

## Tests

Rendered in Chromium like the rest of `test/card.test.mjs`:

- **Geometry** — two tanks in one column, the heating storage above; the heat
  pump centred on their span; its flow port between the tanks' flow ports and
  its return port between their return ports, also with two extra readouts and
  with a wood stove; the stubs end at the heat pump's ports; the narrow scene
  the same in one column.
- **Routing** — heat pump heating; heat pump cooling; an explicit `charging`
  overriding the mode; the changeover valve on hot water while cooling; a
  circuit's pump off with its mode on cool; a circuit drawing cold from its
  mode, from its `cooling_pump`, from the tank's `pump`; no cooling signal at
  all; the issue's case — hot water being made while the circuit draws stored
  cold, with no flow between the tanks; a stretch moving only for the
  consumers whose path crosses it.
- **Editor** — the switch, the section and the circuit field round-trip.
- **Unchanged** — the existing suite stays green; a card without a cooling
  buffer renders as before.
