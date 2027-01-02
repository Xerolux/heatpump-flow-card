# Changelog

> **This card draws your heating plant and keeps it operable at a glance — and it is completely free.**
> If it helps you and you would like to support the work, a small token of appreciation is hugely motivating. No obligation at all. 😊☕

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-Buy%20me%20a%20coffee!-yellow?logo=buy-me-a-coffee&style=for-the-badge)](https://www.buymeacoffee.com/xerolux)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20the%20work-ff5e5b?logo=ko-fi&style=for-the-badge)](https://ko-fi.com/xerolux)
[![PayPal](https://img.shields.io/badge/PayPal-Thanks%20for%20your%20support!-blue?logo=paypal&style=for-the-badge)](https://paypal.me/xerolux)
[![GitHub Sponsors](https://img.shields.io/badge/GitHub-Sponsors-ea4aaa?logo=githubsponsors&logoColor=white&style=for-the-badge)](https://github.com/sponsors/Xerolux)

[Tesla Referral](https://ts.la/sebastian564489)

---

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Versions whose heading is not a link were never tagged on their own; their
changes shipped with the next tagged release.

## [1.33.3] - 2027-01-02

Recognize the iDM Web changeover valve's DHW priority feedback from the field retest of #81.

### ⚠️ Upgrade notes

- **No configuration changes.** Existing `dhw.changeover_valve` bindings keep their meaning. No change to device settings or control.

### 🐛 Bugfixes

- **Warm-water route with iDM `Vorrang` (#81).** Treat this exact valve state as DHW (case-insensitive, ignoring surrounding whitespace). The upper combined-storage charging branch now follows it. Heating, standby, defrost, unknown readings, binary polarity and independent station draw retain their behavior.

### ❤️ Thanks

- **@dipumann** for testing heating and standby on the real Hygienik and reporting the exact DHW valve state.

## [1.33.2] - 2027-01-02

Combined storage with a heating/hot-water changeover valve now shows its two charging routes.

### ⚠️ Upgrade notes

- **No new configuration field.** Existing `dhw.changeover_valve` feedback selects the two branches. Without that field the previous single-inlet schematic remains. For a fresh-water station in a combined storage, use pump, flow-rate or circulation feedback to show draw independently.

### 🐛 Bugfixes

- **Correct combined-storage charging (#81).** A common primary supply branches at the valve: heating below the dividing plate, DHW above it. Standby and unknown valve feedback do not animate either branch. The separate station loop no longer animates just because the heat pump charges the tank.
- **Wide and narrow layouts.** The new supply branches also preserve separate cold-buffer charging and heating-circuit distribution; existing return routing, data and controls are unchanged.

### ❤️ Thanks

- **@dipumann** for the detailed report and the reference hydraulic diagram.

## [1.33.1] - 2026-12-29

The tall heat-pump panel now starts beside the top of a combined heating storage with a separate cooling buffer, leaving more room for the rest of the dashboard.

### ⚠️ Upgrade notes

- **No configuration changes.** Only this wide drawing changes; the same fields, readings, controls and flow decisions are retained. Rolling back is safe.

### 🐛 Bugfixes

- **Less empty space above the heat pump (#74).** A separate common return lane lets the hot and cold branches meet from opposite directions below the hot return port. The panel and status strip fit within a shorter drawing, with all three graphic styles and the independent charging and distribution animations retained.

### ❤️ Thanks

- **@dschense** for the real-world confirmation of the earlier fixes and the suggestion to compact the layout.

## [1.33.0] - 2026-12-29

Two more looks for the same drawing: `technical`, a schematic with hairlines and square-capped pipes, and `soft`, a model with generous corners and light on the vessels. One line of YAML, or the new select in the editor.

### ⚠️ Upgrade notes

- **Existing cards are unchanged.** Without `style` the card draws as it always has; the classic look is the default and is never written. Rolling back is safe.

### ✨ New

- **Two graphic styles.** `style: technical` draws hairline panels without fill, 6 px pipes with square caps, an inner frame in the heat pump's housing and level ticks on the tank. `style: soft` draws fuller fills, generous corners, a strip of light on the cabinet and a band of light on the tank.
- **Nothing moves.** Every layout draws the same geometry in every style, in every language and theme — the overlap check runs all three — and a style never sets a colour your theme provides.
- **Choose it where you choose the layout.** The visual editor offers the three styles under the layout, and the live demo has a button for each.

## [1.32.0] - 2026-12-29

The visual editor does more of the work itself: its pickers offer what a field
can read, the preset says what it found, and a circuit's rooms are picked
together instead of counted.

### ⚠️ Upgrade notes

- **Existing cards are unchanged.** Everything in this release is in the editor; the card's YAML, its drawing and every saved configuration stay as they are. Rolling back is safe.

### ✨ New

- **Entity pickers filtered by field.** A flow temperature offers sensors and thermostats, a pump offers binary sensors and switches, a mode offers selects and climates — no more lights in a temperature field. A field that already names an entity of another domain keeps offering that one, so nothing set is made invalid.
- **The preset reports what it found.** Choosing a preset fills the form as before and now says how many entities it found, in which sections — circuits by their letters — and what stayed empty. With nothing found, one row says so.
- **Rooms are picked, not counted.** A circuit's rooms are one picker that takes several thermostats or temperature sensors, with a name field per room. A name belongs to its room, so it stays when the order changes.

## [1.31.3] - 2026-12-29

### ⚠️ Upgrade notes

- **IDM preset:** Automatic presets need no edits. If an older preset was saved as plain YAML, remove `cooling_buffer.charging` mapped to M61 or raw M62, or replace it with verified storage routing feedback. Explicit, correctly configured signals still work.

### 🐛 Bugfixes

- **Cooling buffer routing (#74).** The iDM heating-circuit valve M61 does not route primary storage, and M62's raw polarity is not verified. The preset now uses the heat pump's running/cooling feedback rather than incorrectly showing stored cold charging during heating. Independent circuit distribution is unchanged.

## [1.31.2] - 2026-12-29

### ⚠️ Upgrade notes

- **No configuration changes needed.** Longer room lists will now render in full.

### 🐛 Bugfixes

- **Cooling buffer display (#74).** The wide status strip and subsequent panels clear the placed heat pump even with auxiliary heat and a full refrigerant circuit. A cooling buffer with no valid temperature and its idle cold branches use a neutral colour, not a hot-water gradient. Charging and distribution remain independent.
- **Rooms on one circuit (#75).** The editor offers 24 rooms and preserves longer YAML lists; the card no longer silently drops rooms after the eighth. Both layouts grow for the room list.

## [1.31.1] - 2026-12-28

A small follow-up to 1.31.0: the hot water panel's title keeps its word beside its mode and boost chips.

### ⚠️ Upgrade notes

- **Existing configurations keep working.** Only a hot water panel with both a mode and a boost chip gets a column 24 pixels wider; nothing else moves.

### 🐛 Bugfixes

- **The hot water's title beside mode and boost.** With both chips in the header, German's "Warmwasser" and Dutch's "Warm water" were cut short ("Warmw…"). The consumers' column now takes the room for both, and the title is fitted to the chips' exact edge; a name of your own is still shortened, short of the chips.

## [1.31.0] - 2026-12-28

Draw a cold storage beside the heating storage, and let the IDM preset find every installation it is named in. Thanks to @dschense for the cooling buffer (#74).

### ⚠️ Upgrade notes

- **Existing configurations keep working.** The cooling buffer is drawn only when a card configures it, and existing heat curve controls continue to work as before.
- **One new optional section.** `cooling_buffer` takes a `buffer` beside it; its `charging` and `pump`, and a circuit's `cooling_pump`, are optional signals that say where the water goes.
- **Hot water in a combined storage is no longer a rail consumer.** It draws from the storage's top zone, so the wide scene now leaves its distributor to the heating circuits, as the narrow scene already did.
- **`preset: idm` finds more than before.** A card with the preset in its YAML may now show a cold storage as a second tank, follow the heating/hot water valve, or offer a circuit's heating curve; a card saved from the editor keeps its plain entities.

### ✨ New

- **A cooling buffer beside the heating storage (#74).** A second tank for chilled water, drawn under the storage in both scenes: the heat pump charges it while it cools, a circuit draws from it while it cools too. Decided independently: hot water can be made while a circuit draws stored cold, nothing flowing between the tanks.
- **Two signals route it, both optional.** `charging` says the heat pump is charging the buffer now; `pump`, or a circuit's `cooling_pump`, says a circuit draws from it now. A cooling request alone moves nothing, and without any cooling signal the cold path stays inactive.
- **Try it in the [live demo](https://xerolux.github.io/heatpump-flow-card/).** Choose the *cooling buffer* layout: the heat pump makes hot water while the underfloor circuit draws the cold it stored. `examples/23-cooling-buffer.yaml` shows the plant from the issue.
- **The IDM preset finds the cold storage too.** `preset: idm` wires a plant's cold storage as the cooling buffer — its temperature, the heating/cooling valve and its pump — wherever that temperature is published, and learns the hot water's changeover valve and each circuit's heating curve.

### 🐛 Bugfixes

- Heating-curve sliders cancel a pending write and refresh if the entity disappears, becomes unavailable, or changes its limits, step or unit during a drag.
- **The IDM preset on installations named in today's words.** It only knew the integration's first English names and a few German ones: a circuit got no pump or mixer, a circuit on a device of its own was missed, and the cold storage's temperature was taken for the heating storage's bottom. Every naming the integration went through is found now.

### ❤️ Thanks

- Thanks to @dschense for the report and the plant with a cold storage beside the heating storage that asked for the second tank (#74).

## [1.30.0] - 2026-12-26

Adjust the heating curve from each circuit and use the card in Czech. Thanks to @H0u0uinKy0um4 for both contributions (#72 and #73).

### ⚠️ Upgrade notes

- **Existing configurations keep working.** The curve button appears only when you assign at least one of the new fields. Czech follows your Home Assistant language automatically.
- **Check the entity before adjusting a curve.** The slider writes to the selected `number` or `input_number` on release. With `controls: false`, the button opens the entity details instead.

### ✨ New

- **Heating curves.** Set `heat_curve_slope`, `heat_curve_offset` or both in the visual editor or YAML. The sliders use the limits, step and unit from each entity. Missing or unavailable values show a dash and cannot be changed.
- **Czech translation.** The card, HVAC modes and visual editor now support Czech, including the new heating curve controls.
- **Try it in the [live demo](https://xerolux.github.io/heatpump-flow-card/).** Choose a language and click the curve icon on the Radiators circuit in the dual layout. The demo uses simulated values.

## [1.29.1] - 2026-12-26

The tools around the card move with their dependencies; the card itself is unchanged.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.29.0 keeps every configuration working.
- **Nothing new to set.** The card's drawing and behaviour are those of 1.29.0.

### 💼 Maintenance

- **Development dependencies.** js-yaml 5.6.0 → 5.6.1 and playwright 1.66.0 → 1.66.1: the parser behind the docs check and the browser behind the tests and screenshots. Nothing in `dist/` depends on either.

## [1.29.0] - 2026-12-26

A plant without a heat pump is drawn the way it is built: a boiler, a pellet boiler or a district heating station takes the outdoor unit's place, and the panel is named after what it is.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.28.0 keeps every configuration working.
- **One new optional setting.** `heatpump.kind` — nothing is required, so an existing card is unchanged until you set it.

### ✨ New

- **A boiler where there is no heat pump.** `heatpump: { kind: boiler }` draws a gas, oil or wood boiler in the outdoor unit's place — a cabinet with a flame, lit while the burner runs. `pellet` burns from a tray of pellets; `district` a heat exchanger in the fan's ring, lit while it draws.
- **Named after what it is.** The panel's default name follows the kind — boiler, pellet boiler, district heating — the energy bus shows the same symbol, and a name of your own still wins. The readouts, the pipes, the buffer, the hot water and the circuits stay as they are; no steam, for none has an air side.
- **The choice in the visual editor.** *Heat source* at the top of the heat pump's section, which is named after the choice; the fan switch belongs to the outdoor unit alone.
- **Two demo layouts and an example.** The live demo shows a pellet boiler and a district heating station; `21-district-heating.yaml` is the latter, and the oil boiler of `13-viessmann-oil.yaml` is now drawn as a boiler.

## [1.28.0] - 2026-12-26

The card can look back and set itself up: a minute-by-minute record of the last 24 hours under the plant, a preset that wires a card from what the IDM integration publishes, and a diagnostic report for an issue.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.27.0 keeps every configuration working.
- **Three new optional settings.** `timeline`, `preset` and the editor's diagnostic button — nothing is required, so an existing card is unchanged until you use them.
- **The record starts empty.** `timeline: true` keeps what the plant did while the dashboard is open; the strip fills over its first day.

### ✨ New

- **The last 24 hours.** `timeline: true` draws a strip under the plant with a minute-by-minute record of heating, hot water, defrost, cooling and standby while the dashboard is open, kept in the browser's storage so it survives a reload and adds up to a day. The hours stand under it, the legend sums each state's time.
- **A preset for the IDM heat pump.** `preset: idm` fills a card from what the integration publishes — the heat pump, the buffer, the hot water, every heating circuit the controller addresses — whatever the device is called, in English names or the controller's German words. What the YAML says wins, field by field.
- **The editor fills itself.** A preset chosen in the visual editor fills the form the moment it is chosen, and the card is saved with plain entities.
- **A diagnostic report for an issue.** A button under the editor's form copies the card's version and layout, every field with its entity and its current value, and what is missing or unavailable — entity ids only, ready to paste.
- **A demo layout and an example.** The live demo shows the last 24 hours; `20-preset-idm.yaml` shows the preset.

## [1.27.0] - 2026-12-26

Plants without a buffer but with a hydraulic separator are drawn that way, the changeover valve becomes visible where the hot water branches off, and the next defrost counts down on the card.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.26.0 keeps every configuration working.
- **Two new optional settings.** `buffer.separator` and `heatpump.defrost_in` — nothing is required, so an existing card is unchanged until you set them.

### ✨ New

- **A hydraulic separator (#64).** `buffer: { separator: true }` draws a slim vessel in the buffer's place: no layers, no charge, no element — the heat pump's flow in at the top, its return out at the bottom, the circuits from its right. The two loops keep their own temperatures where an intermediate circuit is named.
- **The changeover valve is drawn (#58).** Where the hot water is charged by the heat pump itself, a three-way symbol sits on its lane, its needle following `changeover_valve`: along the lane to the tank on hot water, back towards the buffer on heating. Without a valve that answers, the needle rests out of sight.
- **The next defrost counts down.** `heatpump.defrost_in` is a status chip, “Defrost in: 38 min”; a bare count gets its unit, a controller that gives no number hides the chip.
- **A nightly layout check.** The validate workflow repeats the overlap check every night, so a browser whose text metrics moved is seen before a release.

## [1.26.0] - 2026-12-26

A combined storage is drawn as one tank: the hot water in its top zone, the heating water below — instead of a buffer with a hot-water tank beside it that the plant does not have.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.25.0 keeps every configuration working.
- **One new optional setting.** `buffer.combined` — nothing is required, so an existing card is unchanged until you set it.

### ✨ New

- **A combined storage (#64).** `buffer: { combined: true }` is a layered storage: one outline around two named zones, divided by a dashed line. The `dhw` section describes the top zone, its layer sensors its pills; the buffer's the heating zone below. The heat pump charges the top, the circuits draw from below the line.
- **The hot-water panel shows what leaves the zone.** Instead of a tank it draws a tap on the one pipe out of the zone, moving while someone draws or the circulation runs. A fresh-water station on the storage keeps its exchanger and gets its loop back into the zone, as does a hot-water circulation.
- **Room for both zones.** The tank grows for them — never below 330 units, 400 with three hot-water layers — and an element of either zone takes a band at the zone's bottom. In `narrow` the panel sits above the plant, as it does for hot water from the heat pump.
- **A tank in the tank.** `dhw: { type: tank_in_tank }` outlines, inside the hot-water zone, the inner tank that holds the drinking water where the storage has one.
- **The switches in the visual editor.** *Combined storage* under buffer tank, and the third choice under *Hot water made by*, in the six languages.

## [1.25.0] - 2026-12-25

Hot water without a tank of its own is drawn the way it is made: a fresh-water station — or a module integrated in the heat pump or the buffer — shows a heat exchanger instead of a storage tank.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.24.0 keeps every configuration working.
- **One new optional setting.** `dhw.type` — nothing is required, so an existing card is unchanged until you set it.

### ✨ New

- **Hot water without a tank (#64).** `dhw: { type: station }` is drinking water heated on demand, by a fresh-water station or a module integrated in the heat pump or the buffer: the panel draws a plate heat exchanger in the tank's place, coloured by its outlet temperature, its plates lit while the station works.
- **One reading instead of strata.** A station has no layers: `temp` is the reading, and any `top`, `middle` or `bottom` sensor named becomes a readout of its own. `source` decides where the station takes its heat from, as for a tank.
- **The type in the visual editor.** *Hot water made by* under domestic hot water — a storage tank, or a fresh-water station without one.

## [1.24.0] - 2026-12-25

Hot water that the heat pump charges itself no longer has to look as if it came through the buffer: a plant with a hydraulic station is drawn the way it is plumbed.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.23.0 keeps every configuration working.
- **One new optional setting.** `dhw.source` — nothing is required, so an existing card is unchanged until you set it.

### ✨ New

- **Hot water from the heat pump, ahead of the buffer (#64).** `dhw: { source: heatpump }` draws the tank on the heat pump's own pipes — the way a hydraulic station with a diverting valve charges it — and leaves the buffer to the heating circuits.
- **Its own lanes, the distributor left to the circuits.** The pair branches off the heat pump's pipes before the tank and crosses above the buffer on two lanes; in `narrow` the panel sits above the plant on two pipes. The rails only move while a heating circuit draws.
- **The buffer's feed follows the changeover valve.** With a `changeover_valve` named, the pipes into the buffer stand still while it routes the heat pump to hot water — the water takes the tank's lanes instead, and the buffer stops shimmering.
- **The source in the visual editor.** *Hot water fed from* under domestic hot water, offered while a buffer tank is shown: the buffer tank, or the heat pump directly ahead of it.

### ❤️ Thanks

- Thanks to @slauxtermann-de for the report and the sketch of a hydraulic station that charges the hot water ahead of the buffer.

## [1.23.0] - 2026-12-24

A heating circuit can list every room on it, and answers to them. Where each
thermostat of a floor can call for heat, the circuit shows them all — each with
its demand and its temperature — instead of a single room reading, and a circuit
without a pump of its own runs while one of them calls.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.22.0 keeps every configuration working.
- **One new optional field.** `rooms` on a heating circuit — nothing is required, so an existing card is unchanged until you list rooms.

### ✨ New

- **Several rooms on one heating circuit (#60).** `rooms` lists up to eight thermostats of a circuit, two to a line under its values: a dot that is green while the room calls for heat, its name and its temperature. A tap operates the room. The panel grows for the list; `room_temp` stays as it was.
- **A circuit answers to its rooms (#60).** A circuit without a pump, a mixer or an entity of its own runs while one of its rooms calls for heat, and stands still while none does, instead of following the heat pump into its hot-water cycles. A room that reports cooling cools the circuit.
- **Rooms in the visual editor (#60).** Each heating circuit in the editor asks how many rooms it has, and for each room its entity and name. What a long form says beyond those two stays, as long as the room keeps its entity.

### ❤️ Thanks

- Thanks to @Wartopia for the report from a floor whose five thermostats each call for heat, and for the second dashboard row that stood in until now.

## [1.22.0] - 2026-12-20

Plants whose changeover valve routes the heat pump either to the heating
circuits or to the tank are drawn that way: one optional field names the valve,
and hot water stops looking like heating.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.21.0 keeps every configuration working.
- **One new optional field.** `dhw.changeover_valve` — nothing is required, so an existing card is unchanged until you name the valve.

### ✨ New

- **The changeover valve between heating and hot water (#58).** `dhw.changeover_valve` takes the controller's wording or a binary sensor. While the heat pump runs, hot water there loads the tank and stops every heating circuit without a pump of its own; one with a named pump follows it. With the heat pump standing still the valve changes nothing.

### 🐛 Bugfixes

- **The deviation bar speaks one unit.** A Fahrenheit room sensor against a Celsius setpoint drew a full bar for no deviation at all, and a plant reporting in °F read its bar almost twice too sensitive. Room and target are converted to Celsius before they are compared.
- **The editor keeps a long-form deviation bar.** `target_bar: { source: flow, range: 4 }` showed as switched off, and switching it on saved a bare `true` in place of the long form. The switch now shows it as on, and the long form stays.
- **Three stratification pills no longer sit on each other.** In the hot-water tank the layer pills overlapped by a few pixels, and an electric element crossed the middle one. The tank grows for three layers, and the element takes the gap the pills leave open.

### 💼 Maintenance

- **The overlap check sees three layers.** Two more stress configurations draw three pills, an element and the circulation pump: in a wide panel, and in the one-column scene with a buffer, which is wide enough for pills too.

### ❤️ Thanks

- Thanks to @steffenj87 for the report from a plant whose changeover valve does the switching between heating and hot water.

## [1.21.0] - 2026-12-15

Fan speed readout for the heat pump, flow-based deviation bars on heating circuits, and an independent hot-water circulation pump.

### ⚠️ Upgrade notes

- **No configuration changes.** Every existing option works as before, and rolling back to 1.20.1 keeps every configuration working.

### ✨ New

- **Fan speed readout (#54).** `heatpump.fan_speed` displays the outdoor fan speed in the heat pump panel and the visual editor.
- **Target bar on heating circuits (#56).** `target_bar` now compares `flow_temp` against `target_temp` when `room_temp` is absent, or with `source: flow`.

### 🐛 Bugfixes

- **Hot-water circulation pump (#57).** The circulation pump stays paused while hot water loads whenever its own sensor is off.

## [1.20.1] - 2026-12-15

Stability, security and performance fixes across the card and its visual editor.

### ⚠️ Upgrade notes

- **No configuration changes.** Every option works as before, and rolling back to 1.20.0 keeps every configuration working.

### 🐛 Bugfixes

- **Safe external URL actions.** `url` tap actions now block unsafe schemes like `javascript:` and open new tabs with `noopener,noreferrer`.
- **Cleaner control and frame teardown.** Re-rendering or disconnecting the card now closes open control popovers and cancels pending animation frames.
- **Safer state and attribute handling.** Missing `hass.states` objects and non-numeric stepper attributes no longer throw or send `NaN` service calls.
- **Editor round-trip fidelity.** Top-level `dim_inactive: false` and `electrics: false` flags survive visual editor round-trips.
- **Faster text fitting.** `shrinkToFit` now uses binary search instead of shrinking one character at a time.

## [1.20.0] - 2026-12-07

The refrigerant circuit learns what no sensor measures: the condensing and the
evaporating temperature the controller computes from its pressures, and the two
differences a refrigeration technician reads first - superheat and subcooling.

### ⚠️ Upgrade notes

- **No configuration changes.** Every option works as before, and rolling back
  to 1.19.0 keeps every configuration working.
- **Four new optional fields.** `ref_condensation_temp`, `ref_evaporation_temp`,
  `ref_superheat` and `ref_subcooling` — nothing is required, so an existing
  card is unchanged until you add them.

### ✨ New

- **The computed saturation temperatures.** `ref_condensation_temp` and
  `ref_evaporation_temp` list the temperatures the heat pump calculates from
  the high-side and the low-side pressure, with a dashed marker 2 and 4. The
  high side lines up on the left, the low side on the right (#52).
- **Superheat and subcooling, computed by the card.** `ref_superheat: {
  calculate: true }` subtracts the evaporating from the suction gas
  temperature, `ref_subcooling: { calculate: true }` the liquid line from the
  condensing temperature — in kelvin, never clamped, so a fault shows as one.
  Both take the loop's own sensors, or name their own (#52).

### ❤️ Thanks

- Thanks to @AndyNew2 for explaining the difference between the measured and
  the computed refrigerant temperatures — and what a technician reads off them.

## [1.19.0] - 2026-12-07

Three iDM/iPump requests land together: the hot-water panel learns to read the
heat pump's active mode, the refrigerant circuit gains its two pressures, and a
heating circuit can draw its room temperature against its target as a bar.

### ⚠️ Upgrade notes

- **No configuration changes.** Every option works as before, and rolling back
  to 1.18.0 keeps every configuration working.
- **Three new optional fields.** `dhw.status`, the refrigerant pressures and a
  circuit's `target_bar` — nothing is required, so an existing card is
  unchanged until you add them.

### ✨ New

- **The hot-water panel reads the iPump's active mode.** `dhw.status` accepts a
  plain sensor whose value reads `hotwater` (or `ww`, `Warmwasser`, `dhw`)
  while the tank loads; heating, cooling, defrosting or standby count as not
  loading (#51).
- **The refrigerant circuit gains its pressures.** `ref_condenser_pressure` and
  `ref_suction_pressure` add a third row to the loop's readings — “High
  pressure” under point 2 and “Low pressure” under point 4 (#52).
- **A deviation bar for the room against its target.** `target_bar: true` draws
  a vertical gauge between `room_temp` and `target_temp`: the target is the
  middle, the reading fills downward in blue or upward in red, ±2 °C spans the
  height, and `{ range: 3 }` widens it (#53).

### ❤️ Thanks

- Thanks to @AndyNew2 for the three iDM reports and the sketches behind the
  deviation bar.

## [1.18.0] - 2026-12-06

Return pipes no longer drop to cold blue wherever a temperature is known, and
the hot-water tank can now stratify like the buffer — with a circulation pump
of its own.

### ⚠️ Upgrade notes

- **No configuration changes.** Every option works as before, and rolling back
  to 1.17.0 keeps every configuration working.
- **Hot water gains optional fields.** `top`, `middle` and `bottom` layer
  temperatures and a `circulation` pump — nothing is required, so an existing
  card is unchanged until you add them.

### ✨ New

- **The hot-water tank stratifies like the buffer.** Naming `top`, `middle` or
  `bottom` on `dhw` widens the tank and fills it with a gradient between the
  layers, one pill per configured sensor (#49).
- **A hot-water circulation pump.** `circulation` draws the pump as a spinning
  impeller below the tank while it runs, with its own On/Off state (#49).

### 🐛 Bugfixes

- **Return pipes keep their water's colour.** A return without a sensor of its
  own — most notably the hot-water tank — used to fall back to cold blue; the
  pipes now take the temperature the water actually carries (#48).
- **The stub to the heat pump reads the return sensor.** Without a buffer the
  return stub opened in blue and warmed toward the heat pump; it now carries
  the return temperature along its whole length (#48).

### ❤️ Thanks

- Thanks to @AndyNew2 for the precise reports on the return colours and the
  iDM hot-water sensors.

## [1.17.0] - 2026-12-05

A full audit of the card — every layout in six languages and both themes, the
values it shows, and what a single Home Assistant push costs — found places
where the drawing sat on itself, readings that were shown wrong or not at all,
and an update pass that did far more than it needed to. This release fixes all
of it and gives the repository a check that holds it.

### ⚠️ Upgrade notes

- **No configuration changes.** Every option works as before, and rolling back
  to 1.16.1 keeps every configuration working.
- **Some panels are taller.** A heat pump with more than three readouts, an
  aux heat plate and a bus with more than six nodes take more room.
- **Compact layouts with circuits grow downwards.** Circuit panels are 134 px
  tall in every layout now, so the pump never sits on a value.

### 🐛 Bugfixes

- **A tap does one thing.** Tapping a reading inside the heat pump panel opened
  its own more-info dialog and, half a second later, the panel's too.
- **Nothing sits on anything.** Pump icons on flow values, heat waves running
  into readings, the hot-water flow badge on the pump readout, a status
  sentence leaving its chip, the refrigerant list in French and Italian, cut
  titles — all fixed, in every language.
- **Every heat pump readout gets its row.** The panel drew the first three and
  dropped the rest, although seven of the shipped examples configure four or
  five.
- **The aux heat plate shows its whole label.** "Zusatzheizung" and its
  translations were cut to "ZUSATZHE…"; the plate is two lines now.
- **Electric tiles read in full.** A tile's name takes two lines instead of
  ending in "…", more than six tiles wrap onto another row, and the tiles honour
  `pv.flow_threshold` like the round nodes do.
- **Lists add up in one unit.** 1000 W and 2 kW read "1,002 W": a kW meter
  among W meters is converted first, and the sum is formatted like a single
  sensor.
- **A `unit:` override reaches the sparkline.** Until now the live tip and the
  history were three orders of magnitude apart.
- **Fahrenheit plants are coloured right.** Pipes, badges, values, the tank and
  the emitters work on the Celsius equivalent, as the solar collector's rule
  does.
- **The visual editor keeps what it does not show.** Saving dropped
  `electrics`, `dim_inactive`, `circuits: false` and Home Assistant's own
  `view_layout` and `grid_options`.
- **An unknown status follows the running state** instead of colouring the chip
  as heating while the compressor is off.
- **Smaller things.** A wood stove or solar charge shimmers the tank, a plain
  badge hides the pipe behind it, and a value that rounds to zero prints
  without a sign.

### ✨ New

- **One check holds the drawing.** `npm run check:overlaps` renders all sixteen
  layouts in six languages and both themes, plus six stress configurations, and
  fails on anything that sits on anything.

### 💼 Maintenance

- **The update pass does no redundant work.** A label is measured once and a
  write that would repeat the previous one is skipped: on the fullest layout a
  push costs 1.0 ms instead of 3.4 ms, with 17 text measurements and 136
  attribute writes gone.
- **A card out of view stands still.** Animations pause while the card is
  scrolled past, and a recorder answer for a removed card no longer runs an
  update pass.
- **The editor keeps its schema object** between keystrokes, so Home
  Assistant's form is not rebuilt for every character.

## [1.16.1] - 2026-11-24

The release notes get a fixed shape, the one the iDM heat-pump integration
already uses: an intro that says why a release matters, the upgrade notes
first, and short readable bullets. A test pins the style, so it survives the
releases to come without anyone having to remember it.

### ⚠️ Upgrade notes

- **Nothing changes on the card.** Documentation and tests only. Rolling back
  to 1.16.0 keeps every drawing, setting and entity exactly as it was.

### 💼 Maintenance

- **Release notes follow a closed style from here on.** Every section opens
  with one or two sentences on why the release matters, then `⚠️ Upgrade
  notes` first, and groups the rest under `✨ New`, `🐛 Bugfixes`, `💼
  Maintenance` and `❤️ Thanks`. Each bullet leads with a bold phrase and
  stays around 60 words; issues are linked, not retold.
- **A test pins the contract.** `test/changelog-style.test.mjs` fails the
  build when a new section opens without the upgrade block, uses a header
  outside the set or carries a bullet past the word budget — and leaves
  released history untouched.
- **The style is documented where the releases are.** `docs/wiki/Development.md`
  states the rules beside the release steps, and the test derives the allowed
  headers from that page, so documentation and test cannot drift apart.

## [1.16.0] - 2026-11-24

### Fixed

- **A rail stretch stops where the water stops (#42).** 1.13.0 kept the stubs
  between the heat pump and the distributor still until a consumer drew — but
  the distributor itself was still drawn as one path per side. With the
  radiators running and the hot water off, the rail kept moving past the
  radiators' branch all the way up to the tank, as if water were flowing
  there. Every stretch between two branches now belongs to the consumers
  beyond it: it carries water only while one of them actually draws, in the
  wide scene and in the narrow one.
- **The day's energy and the seasonal performance factor are right on a real
  recorder.** `{ today: true }` behind a lifetime counter and the `spf` chip
  added up the recorder's running `sum` of every hourly bucket — the lifetime
  total, counted once per hour. The recorder hands every row a running sum
  and the `change` that led to it; the card now takes the change, understands
  a counter that was reset inside the window, and reads a power meter's
  statistics as energy too (the recorder sums them in watt-hours), so two
  `W` sensors make a working seasonal performance factor.
- **A readout fed by an attribute follows that attribute.** The card redraws
  when something it reads changes, and it did not count `attribute:` among
  the things it reads: `cop: { entity: sensor.hp, attribute: cop }` kept its
  first value until an unrelated entity changed. The same went for the COP
  sensor behind a calculated thermal output.
- **No pipe runs through the status chips.** In the `full` layout the solar
  circuit's pipes dropped from the collector straight through the first
  chips; in the narrow one the distribution rails crossed the last chip and
  everything after it was hidden. The strip now sits below the solar lanes,
  and wraps inside the consumers' width.
- **A calculated thermal output draws its sparkline.**
  `thermal_power: { calculate: true, power: …, cop: …, sparkline: true }` was
  accepted and silently ignored. Its curve is now the electrical series
  times the COP of each hour, in kilowatts like the value it sits behind.
- A mode of “Automatic” no longer reads as “Standby” on the mode chip.

### Added

- **Two circuits, four temperatures (#44).** A plant with a hydraulic
  separation — a heat exchanger between the heat pump and the heating
  circuit, the way iDM and others build it — has two circuits where the
  drawing had one pair of pipes. `heatpump.intermediate_flow_temp` and
  `intermediate_return_temp` name the heat pump's own circuit: they sit on
  the pipes from the heat pump to the tank, which take their colour from
  them, while `flow_temp` and `return_temp` move to the tank's outlet and
  show what the heating circuit receives. The difference between the two
  circuits is readable at a glance. The readings need a buffer tank, it is
  what separates the circuits on the drawing; one of the two is enough to
  move that side. In the visual editor, and in both scenes.
- **The status strip wraps.** More chips than fit on one line continue on the
  next instead of being cut short or left out; the plant makes room for
  every line they need. The fault stays first, so it is never the chip that
  gives way.
- The editor names the narrow layout and the energy hub in every language,
  and the compressor readout, the hub's captions, the automatic mode and the
  heating modes of the control popover are no longer German or English for
  everyone.

### Maintenance

- The demo's statistics are served the way the recorder serves them — a
  running `sum` with the `change` beside it — so a test that passes against
  the demo passes against Home Assistant. The overlap check also reports a
  pipe through a status chip, `intermediate` joins the checked layouts, and
  the reduced-motion setting now stills the defrost vapour and every glow.

## [1.15.0] - 2026-11-10

### Added

- **A readout can carry its own history.** Any numeric field in long form
  accepts `sparkline: true` (or `{ hours: n }` for a window of your own, 1 to
  168), and the value draws the field's recent curve as a quiet band behind
  its label and value — the day's shape of the thermal output, the electrical
  draw, a COP, an outside temperature, without a single extra row of layout.
  - **The curve comes from the recorder** — hourly long-term statistics over
    the window, refreshed every ten minutes, normalized to watts where the
    field is a power so a kW meter and a W meter come out right. While the
    last bucket is still running, its point says what the sensor says now.
  - **Without statistics, the card keeps its own record** — a ring buffer of
    live readings, one point per minute, so the curve grows even on a plant
    whose sensors have no long-term statistics yet.
  - **A calculated COP gets its curve too**: `cop: { calculate: true, …,
    sparkline: true }` divides the thermal series by the electrical one,
    bucket by bucket, so the curve is the day's efficiency, not a guess from
    two live numbers.
  - A hover (or screen reader) gets the wording: window, average, minimum,
    maximum. A field fed by a string of entities draws no curve — there is
    no single series to plot. In the visual editor, a switch per readout
    turns the curve on without touching YAML.

- **The day's balance is on the status strip.** Three new chips, all optional:
  - `energy_thermal` / `energy_electric` — the day's heat and draw in kWh. A
    plain today-counter shows its own value; `{ today: true }` behind a
    lifetime total sums the recorder's buckets since midnight.
  - `spf` (or `jaz`) — the seasonal performance factor: one energy sum over
    another, over a `period` of day, week, month or year. The number every
    heat pump owner actually wants to know.
  - `outside_temp: { day_min_max: true }` — the day's outside range as
    “−4.1 … 7.9 °C”, straight from the statistics' minima and maxima.

- **Cooling is now a first-class citizen.**
  - `eer` — the cooling twin of the COP, its own readout: a plain sensor, or
    `{ calculate: true, power: …, thermal_power: … }` divides the two meters.
    It carries a sparkline like any numeric field.
  - **Natural (passive) cooling reads as what it is**: no compressor running,
    only the cold being carried. A status text of “natural/passive cooling”
  (“natürliche/passive Kühlung”) suffices, or a `passive_cooling` binary
  sensor — the fan stands still and the emitters' waves fall gently.

- **Five more languages.** The card now speaks English, German, French,
  Italian, Dutch and Polish — the drawing's labels and the visual editor
  both, with English as the fallback for anything a translation has not
  reached yet. Contributions welcome.

- **A narrow layout.** `layout: narrow` stacks the plant in one column — the
  heat pump and its tank side by side at the top, hot water and the circuits
  below at full width — for dashboard columns half a phone wide. A narrow
  card that configures photovoltaics, solar thermal or a wood stove falls
  back to the wide scene, because those need the width.

### Maintenance

- The preview's `full` layout draws sparklines behind both power readouts and
  the new status chips, `cooling` shows a passively cooling plant with an
  EER, and `narrow` joins the overlap check. The demo stand-in serves
  statistics the way the recorder does — W rows without a unit against kW
  rows with one, epoch seconds against ISO timestamps, sums and minima and
  maxima — so every normalization path stays covered by the tests.

## [1.14.0] - 2026-11-09

### Added

- **The card can draw cooling.** Until now a cooling heat pump kept its
  heating costume: the pipes happened to turn cold (they follow the
  temperatures they carry), but the emitters kept rising red heat waves and
  nothing said what the plant was doing. Now:
  - **Detection needs no new wiring.** A status or mode text of
    “cooling”/“Kühlen” is enough — the way defrost is recognized — and a
    `climate` circuit that answers `hvac_action: cooling` reports itself. An
    explicit `heatpump.cooling` binary sensor forces the look when a
    controller has no wording for it.
  - **While a circuit cools, its waves fall and turn cool blue** instead of
    rising red; the heat pump's fan ring turns blue with it. A circuit
    without a signal of its own follows the plant, exactly as it does for
    heating — and a stopped pump still means nothing flows.
  - The demo gains a cooling view (`preview.html?layout=cooling`) and a
    screenshot in both READMEs, and the overlap check renders it.

### Maintenance

- The circuits' documentation now says how cooling is recognized: precedence
  mirrors `running` — `hvac_action` beats the mode's wording, and a mode
  alone says what the circuit was told, not what it does.

## [1.13.0] - 2026-11-09

### Fixed

- **Without a buffer, water no longer flows into nothing (#42).** A plant
  wired straight to its circuits animated the stub pipes between the heat
  pump and the distributor as soon as the generator ran — a Viessmann oil
  boiler running against stopped pumps looked like it was distributing heat.
  The stubs now need a consumer that actually draws, the same agreement the
  rest of the rails already required. The reporter's configuration ships as
  `examples/13-viessmann-oil.yaml`, the card's first boiler example.

### Added

- **The thermal output is on the panel (#41).** `heatpump.thermal_power` gets
  its own readout next to the electrical one — a plain heat meter, or
  `{ calculate: true, power: …, cop: … }` computes it from the draw times the
  COP, normalized to watts first, so a kW meter against a W meter comes out
  right and the readout stays empty while the plant is off. The panel fits a
  fourth row when no second heat generator and no refrigerant circuit claim
  the space. With #41's fresh-water station wishes this closes the loop: the
  tapping litres arrived as `dhw.flow_rate` in 1.11.0, and a percentage
  sensor as `dhw.pump` has always kept its value.
- **A fault is impossible to miss.** `heatpump.alarm` (a binary sensor, the
  way a sum alarm works) turns the heat pump panel's frame red;
  `heatpump.message` puts the controller's own wording into a new status
  strip below the plant. Without an alarm entity, a message that says there
  is nothing to report counts as quiet.
- **The status strip below the plant.** A slim row of chips, only drawn when
  at least one of its fields is configured: the fault chip, `reason` (why the
  plant runs right now — a demand-reason sensor), `smart_grid` (the SG-Ready
  state — vendor neutral, the standard spans brands), and the day's
  diagnostics as `cycles_today` and `defrosts_today` pills. Every chip opens
  the more-info dialog of its entity, and all of it is in the visual editor.
- **Tanks tell the same story as their pipes.** While a tank charges, a
  subtle shimmer rises through it (`hpfc-bubbles`), and while water is drawn
  from the hot water station three drops fall under the tank — in step with
  the pulsing flow badge, and still respecting `animation: false` and
  reduced-motion preferences.

### Maintenance

- The IDM examples wire the new fields against the entities of the reference
  plant: thermal power from the flow sensor's meter, sum alarm and internal
  message, the day's compressor cycles and defrost starts, and — for the
  integration-native example — the calculated thermal output and the demand
  reason.

## [1.12.0] - 2026-11-09

Current with Home Assistant 2026.11, tested against it.

### Changed

- **The card wears Home Assistant 2026's own design tokens.** Typography
  follows `--ha-font-family-body` (the paper variable and a font list remain
  as fallbacks for older instances), surfaces fall back to the 2026
  `--ha-color-surface-*` tokens, and the popover and enlarged view use the
  `--ha-box-shadow-*` shadows — so custom themes that set the new tokens style
  the card natively, while everything that only sets the classic variables
  keeps working unchanged.
- **Half the work per push on a busy instance.** Every `hass` push had the
  card walk its watched entities twice — once to decide whether anything
  changed and once again inside the update. The signature is now handed over
  instead of recomputed; on an instance where any entity change pushes a fresh
  object to every card, the walk happens once.

## [1.11.1] - 2026-11-09

### Fixed

- **The tank element keeps clear of a lone temperature pill.** A tank with a
  single configured layer draws its pill in the middle — exactly where the
  element's rod used to run, crossing the boiler temperature. With one layer
  the element now sits lower in the tank (still above a solar coil when one is
  drawn), verified by an overlap test and covered by the overlap check's
  one-layer demo layout.

## [1.11.0] - 2026-11-09

Everything from the 1.11.0-beta.1 prerelease plus the domestic hot water flow
rate and a reliably drawn tank element.

### Added

- **`dhw.flow_rate`: the litres are on the drawing.** A fresh-water station
  that reports its flow — `sensor.alm6_15_warmwasserstation_durchfluss_web`
  on an IDM Navigator — gets a badge under the tank's inlet, next to the flow
  temperature's own badge on the heat pump. It pulses while someone draws
  water, and above 0.5 l/min (or the field's `threshold`) the tank counts as
  running: drawing water is exactly when the station loads, so its pipes
  animate even while the circulation pump rests. Also in the visual editor.
- `electrics_style: hub`: PV above, grid left, battery below, and home plus
  individual devices to the right. Curved, source-coloured connections show
  estimated source-to-destination routes with independent dot speeds. Net meters
  do not measure source attribution: the drawing explicitly labels this estimate.
  Existing `flow` and `tiles` styles remain selectable.
- The hub groups device readings in a compact panel rather than scattering
  idle circles across the drawing. Complete two-line names remain readable.
- The IDM examples wire the DHW flow meter: the live-verified
  `07-idm-solaredge-paradigma.yaml` and `09-dashboard-idm.yaml` with the real
  `warmwasserstation_durchfluss_web` sensor, `06-idm-heatpump.yaml` with the
  integration's `hotwater_station_flow_web` slug — and the IDM example now
  carries the AC-Thor block as well, so the element is on the drawing for
  plants that follow it.

### Fixed

- **The electric element draws even without an on/off entity.** The rod inside
  the tank appeared only when `heater` was set; a plant whose only feedback is
  the AC-Thor's power meter set `heater_power` and got nothing. Any of
  `heater`, `heater_power`, `heater_temp`, `heater_mode` now draws it, the
  glow follows the watts (normalized, so a kW meter counts), and
  `heater_power.threshold` sets the deadband in watts. Tapping the element
  without a mode or switch opens the power meter's more-info dialog.
- Electrical flow dots keep their playback position when meter readings change.
  Speed changes use a few power bands and the Web Animations playback-rate API;
  their CSS duration remains fixed, including when crossing a power band.
- Flow segments require agreeing supply/demand on both sides and use the smaller
  magnitude. Idle end devices no longer receive balancing residuals, and missing
  meters cannot manufacture a flow. `pv.flow_threshold` sets the deadband in watts
  (default 25 W, also available in the editor).
- Flow-style source rings and values retain amber PV, indigo grid and green
  battery colours. Power values scale to W/kW and labels use two complete lines.

- Underfloor emitters now show rising heat waves while their circuit runs,
  matching the radiator animation and stopping with the circuit pump signal.
- Label circuit pumps and mixers separately. iDM mixer outputs `Auf`, `Zu`
  and `Aus` now read `Opening`, `Closing` and `Holding` (localized), describing
  drive commands rather than claiming a valve position or a stopped circuit.
  Both opening and closing commands highlight the mixer. Pump on/off feedback
  uses the same short labels in heating circuits and hot water; missing signals
  remain unknown and speed/percentage readings retain their values.
- Localize capitalized technical status tokens such as `Heating` as well as
  lowercase tokens, so a German dashboard consistently reads `Heizen`.

### Maintenance

- Resolve stale merge-conflict markers in the npm lockfile and keep lockfile,
  package and card versions aligned. Prerelease tags publish as prereleases
  without replacing the latest stable release.

## [1.11.0-beta.1] - 2026-10-29

This is a prerelease for testing the electrical-flow fixes and the optional hub
style. Existing dashboards retain their selected style; `hub` is opt-in.

### Fixed

- Electrical flow dots keep their playback position when meter readings change.
  Speed changes use a few power bands and the Web Animations playback-rate API;
  their CSS duration remains fixed, including when crossing a power band.
- Flow segments require agreeing supply/demand on both sides and use the smaller
  magnitude. Idle end devices no longer receive balancing residuals, and missing
  meters cannot manufacture a flow. `pv.flow_threshold` sets the deadband in watts
  (default 25 W, also available in the editor).
- Flow-style source rings and values retain amber PV, indigo grid and green
  battery colours. Power values scale to W/kW and labels use two complete lines.

- Underfloor emitters now show rising heat waves while their circuit runs,
  matching the radiator animation and stopping with the circuit pump signal.
- Label circuit pumps and mixers separately. iDM mixer outputs `Auf`, `Zu`
  and `Aus` now read `Opening`, `Closing` and `Holding` (localized), describing
  drive commands rather than claiming a valve position or a stopped circuit.
  Both opening and closing commands highlight the mixer. Pump on/off feedback
  uses the same short labels in heating circuits and hot water; missing signals
  remain unknown and speed/percentage readings retain their values.
- Localize capitalized technical status tokens such as `Heating` as well as
  lowercase tokens, so a German dashboard consistently reads `Heizen`.

### Added

- `electrics_style: hub`: PV above, grid left, battery below, and home plus
  individual devices to the right. Curved, source-coloured connections show
  estimated source-to-destination routes with independent dot speeds. Net meters
  do not measure source attribution: the drawing explicitly labels this estimate.
  Existing `flow` and `tiles` styles remain selectable.
- The hub groups device readings in a compact panel rather than scattering
  idle circles across the drawing. Complete two-line names remain readable.

### Maintenance

- Resolve stale merge-conflict markers in the npm lockfile and keep lockfile,
  package and card versions aligned. Prerelease tags publish as prereleases
  without replacing the latest stable release.

## [1.10.0] - 2026-10-29

### Added

- **The card can calculate the COP itself.** Give it the thermal output meter
  and the electrical meter and it divides one by the other, live:
  `cop: { calculate: true, thermal_power: sensor.heat_output, power: sensor.hp_power }`.
  Both sides are normalized to watts first, so a kW meter against a W meter
  comes out right, and the readout stays empty while the heat pump is off
  instead of showing a division by zero. `decimals` is honoured (default 2).
  A plain COP sensor remains supported as before.
- **The refrigerant circuit can be drawn inside the heat pump panel.** Set any
  of `ref_discharge_temp`, `ref_condenser_temp`, `ref_liquid_temp` and
  `ref_suction_temp` and the panel shows the loop — compressor, condenser,
  expansion valve, evaporator — with the four measuring points numbered on it
  and listed underneath. The compressor turns and the loop flows while the
  compressor runs — by `compressor` when it is set, otherwise by the state of
  the heat pump. Readings stay neutral rather than temperature-coloured, since
  discharge gas runs well past the colour scale. `ref_circuit: false` hides it
  again, and the editor offers that switch once a sensor is set.
- **`circuits` accepts a count.** `circuits: 3` now builds three placeholder
  circuits (alternating radiator and underfloor) for a quick start, exactly
  what the layout presets do. It previously rendered a single circuit and
  dropped the rest silently.
- **A real `generic` emitter.** `type: generic` used to be a radiator wearing
  a false name; it now draws its own shape — a box tinted by the flow
  temperature with heat rising off it while the circuit runs.
- **Producing and consuming can be told apart at a glance.** An electrical
  node that is feeding the bus — the photovoltaics, a discharging battery, an
  exporting meter — now shows its value in the success colour.
- **A `wood_stove` section.** A second, hand-fed heat source (wood stove,
  pellet boiler, anything without a compressor) that plumbs into the buffer
  tank alongside the heat pump, on its own pair of pipes. Deliberately minimal
  — `name`, `entity`, `state_entity`, `status`, `flow_temp`, `return_temp` —
  no power/COP/mode chip, since none of that exists for something you load
  with logs. Opt-in via `wood_stove: {...}` in YAML, or the "Show wood stove"
  toggle in the visual editor; absent by default, so every existing
  configuration and layout preset is unaffected.
- **The energy bus can wear the light look.** `electrics_style: flow` draws
  round nodes on one thin solid line — in the manner of the Tesla app or
  power-flow-card-plus — instead of rectangular tiles under a thick dashed
  line. Producing nodes read in their own colour, the dots' speed follows the
  watts, and a segment only carries current when the plant's balance actually
  flows through it. The heat pump sits on the line as one of the round nodes.
- **Custom consumers on the energy bus.** `pv.consumers` gives big loads of
  their own — air conditioning, a dryer, a server rack — their own nodes,
  instead of hiding them inside the house reading. Up to four, each animating
  only while it draws power.
- **The house reading can leave out what it already contains.**
  `pv.house.subtract: [heatpump, wallbox, consumers]` stops the bus from
  counting a load twice. A load without its own meter is skipped rather than
  blanking the house value.
- **Brine and water heat pumps can drop the fan.** `heatpump.fan: false`
  removes the outdoor fan and draws two brine ports instead — and defrost
  vapour, an air-side symptom, stays hidden. For a Vitocal 333G and its
  siblings.

### Fixed

- **Another card with the same element name no longer breaks this one.** A
  hydraulic scheme card from another author registers the same
  `<heatpump-flow-card>` tag; whichever script loaded first won and the other
  card silently vanished. When the name is taken, this card now registers as
  `heatpump-flow-card-xerolux` and says so in the console — a dashboard then
  addresses it as `type: custom:heatpump-flow-card-xerolux`, and both cards
  keep working.
- **Circuits and pumps follow what Home Assistant reports, not what was
  asked.** A climate entity set to `heat` that answers with
  `hvac_action: idle` was drawn as running. The card now believes
  `hvac_action` when an entity reports one, so a circuit without a pump
  sensor no longer animates while nothing is being served.
- **Idle pushes no longer redraw the card.** A busy dashboard hands every card
  a fresh `hass` object whenever *any* entity on the instance changes, and the
  card re-ran its whole update pass each time. It now compares a signature
  over the entities it actually reads — states plus the attributes that shape
  drawing and controls — and skips the pass when nothing it shows has changed.
- The scheme no longer hides its operable parts from assistive technology:
  `role="img"` is only set when controls are disabled, and the enlarged view
  is announced as a dialog.
- The editor's flow-speed slider offered 0.2–3 while the card accepts 0.1–5;
  the two now agree.
- The live IDM examples now wire circuit D to its real flow and room
  temperatures, circulation pump and mixing valve. The previous full-plant
  example incorrectly used the active-mode enum as `room_temp`, while the
  other IDM examples omitted these fields entirely.

## [1.8.3] - 2026-08-25

### Fixed

- **House consumption can now be calculated inside the card.** Set
  `pv.house.calculate: true` and it balances net inverter output with the
  normalized grid meter, subtracting the separately shown wallbox. Mixed W and
  kW sources are converted before the calculation; a normal Home Assistant
  entity remains supported for other topologies.
- **Electrical flow thresholds are watts even when an entity reports kW.** A
  heat pump drawing 0.8 kW no longer looks idle against the 5 W bus threshold,
  and negative one-way sources or consumers no longer animate in the wrong
  direction.
- **Hydraulic distributor arrows now agree on both sides of the buffer.** The
  upper and lower flow and return rails are separate segments, each animating
  only for the consumers it actually serves: flow away from the buffer, return
  towards it.
- The live-verified IDM/SolarEdge examples invert the plant's export-positive
  meter, use the `sensor.hausverbrauch` template helper and keep the
  operating-mode sensor out of circuit D's temperature field.

### Changed

- **Release notes say what changed.** The release page carried nothing but the
  list of merged pull requests, which names the branches rather than the work.
  The release now leads with this file's section for that version and keeps
  GitHub's generated list below it — prose first, commit log second. A version
  without a changelog section stops the release instead of publishing an empty
  one.
- The section is sliced out by `tools/release-notes.mjs` rather than by an awk
  pattern inside the workflow. The first attempt did it in the shell, where the
  pattern had to survive YAML, bash and a regex dialect in turn — it did not,
  matched every line, and published the funding badges and eighty blank lines
  as the release body. Three tests now hold it: the section for the current
  version, a `v` prefix as a tag writes it, and the two ways it must fail
  rather than fall back to the whole file.

## [1.8.2] - 2026-08-25

### Fixed

- **"Zusatzheizung" ran into its own value.** The second heat generator's label
  sat at a fixed position, which was fine for "Aux heat" and half a word too
  long in German. It now gives way to the value beside it, and `check:overlaps`
  renders **every layout in both languages** — the collision only ever existed
  in the translation, which is exactly why the check never saw it.
- **An element that is merely switched on no longer reads as heating.** With a
  plain `switch` as `heater_mode`, the caption said "AC-Thor · on" beside
  0 W: the switch means the element is *allowed* to run, not that it is
  running. Only its off state is written out now — the glow and the wattage
  already answer the rest. A `select` or `climate` mode is still always shown.
- The two IDM plant examples carry the entity ids that were actually verified
  against that installation: the openWB wallbox is on charge point 6
  (`sensor.openwb_chargepoint_6_ladeleistung`, not the placeholder), the
  SolarEdge battery power is confirmed positive while charging, and the
  AC-Thor block names the three switches that read `unavailable` on that
  firmware so nobody points the card at them.
- The immersion-heater example had the same two emitters the wrong way round —
  circuit A is radiators, circuit D is underfloor heating — and was missing the
  compressor as the heat pump's state source. It shows the energy bus now too,
  which is where the element in the tank gets its power from.

### Added

- A **Template sensors** wiki page, in English and German: how to build the two
  values a plant rarely reports on its own — house consumption, and the
  photovoltaic production of a plant whose battery hangs on the DC side of one
  inverter — either through the Helpers interface or in YAML, including the
  reload step people trip over. It also carries the test for which direction a
  meter counts as positive, which needs no measurement: a house consumption
  cannot be negative, so a mirrored figure names the answer.
- The configuration pages and the two examples that offer `house` link to it.

## [1.8.1] - 2026-08-25

### Changed

- **The enlarged view has a ceiling as well as a floor.** A 4K screen is filled
  comfortably within it, but past three times the size the drawing was designed
  at it would only get bigger, not more readable — on an 8K panel that means
  finger-thick pipes. Beyond the cap the card is centred instead. Confirmed by
  a test at 3840×2160 and 7680×4320.

### Added

- `10-energy-bus.yaml`: the electrical side on its own — several inverters and
  batteries folded into one value each, `battery_power`, `grid_power` with
  `invert`, an openWB wallbox, house consumption, the element in the tank, and
  a table of which way each node's energy travels.
- The complete-plant example carries the battery, the meter, a wallbox and the
  house now, and the advanced one shows `zoom: false`.
- The magnifier is covered for all eighteen layout presets, not only the ones
  the demo happens to render.

## [1.8.0] - 2026-08-25

### Added

- **A magnifier in the bottom-right corner.** A dashboard column is often
  narrower than the scheme was drawn for — on a phone in portrait the whole
  plant ends up thumbnail sized. The button lifts the *live* card out into a
  full screen layer: the same scene with the same animations, scaled to the
  screen it is on. It re-fits when the phone is turned, and Escape, a click
  beside the card or the button again brings it back.
  - It never scales the drawing below three quarters of the size it was
    designed at, because below that the labels stop being readable. On a narrow
    screen you get a readable scheme that scrolls sideways instead of a smaller
    thumbnail.
  - `zoom: false` removes the button; it is also a switch in the visual editor.
- Both READMEs gained a **Size** section: how the card fills its column, where
  Home Assistant's own grid options come in, and what the magnifier does.

## [1.7.0] - 2026-08-25

### Fixed

- **Photovoltaic power no longer flows into a heat pump that is not drawing
  any.** The line ran as soon as the roof produced, whatever the heat pump was
  doing, which read as if a machine in standby were eating the yield. It now
  needs the heat pump to actually draw — and with a battery or a meter
  configured the current visibly goes where it really goes (see below).
- **A mode on its own no longer means a circuit is running.** A circuit whose
  only state source was `mode` reported itself as running for every value that
  was not literally "off" — so a circuit sitting on "Normal" showed a green dot
  and a flowing pipe while the plant was in standby. A mode says what the
  circuit was told to do; such a circuit now follows the plant, exactly as the
  documentation always claimed.
- **A hot water thermostat that is switched on is not a tank that is charging.**
  `entity: water_heater.x` was read as on/off, but the state of a `climate` or
  `water_heater` entity is its selected mode: "heat_pump" is not "off", so the
  tank claimed to be charging at 61.5 °C against a 48 °C target. Those two
  domains now only rule the tank *out*; the temperatures decide the rest. A
  `mode` that says off parks the tank outright, and `charge` is read when it is
  there.
- More states count as off: "out of service", "no demand", "keine Anforderung",
  "abgeschaltet", "deaktiviert", "disabled", "gesperrt", "blocked".
- The IDM examples had the emitters the wrong way round — circuit A is
  radiators, circuit D is underfloor heating.

### Added

- **The electrical side.** Name `battery_power`, `grid_power`, `wallbox` or
  `house` and the card draws an energy bus under the plant. Photovoltaics, the
  battery, the grid, a wallbox, the house, the heat pump and an element in a
  tank hang off it, and **every node decides for itself which way its own
  energy is travelling**: the battery takes from the bus while it charges and
  feeds it while it discharges, the grid the same in reverse. So with the heat
  pump in standby the sun visibly goes into the battery and out to the grid.
  - The heat pump joins through its own `power` and an element through
    `heater_power`, so neither has to be configured twice.
  - `invert: true` on a single entity flips a meter that counts the other
    direction as positive; `threshold` (5 W by default) keeps a node quiet
    around zero; `electrics: false` turns the bus off again.
- A new demo view and screenshot for it, and the openWB wallbox, the SolarEdge
  battery and meter and the AC-Thor in the buffer tank wired up in the two IDM
  examples.

## [1.6.4] - 2026-08-24

### Fixed

- `controls: false` now consistently opens more-info instead of still toggling
  switches or pressing buttons.
- Selecting zero heating circuits in the visual editor is respected instead of
  silently restoring the layout preset's circuits.
- The visual editor exposes the hot-water tank element fields and circuit
  humidity, preserves their advanced YAML field options, and uses the intended
  descriptive labels again.
- Repeated setpoint clicks accumulate immediately, and number steps are aligned
  to the entity's minimum instead of to zero.
- Loading the card resource more than once is idempotent: custom elements and
  card-picker metadata are registered only once.

### Changed

- The browser regression suite now covers 31 interactions and rendering cases,
  including disabled controls, empty circuit lists, editor preservation,
  non-zero step origins, rapid setpoint changes and duplicate resource loads.

## [1.6.3] - 2026-08-20

### Changed

- **The changelog is a proper changelog.** Keep a Changelog structure with
  `Added` / `Changed` / `Fixed` / `Removed` per version, a date on every
  section, comparison links between the tags, and the support and feedback
  block at the end — the same shape the IDM heat pump integration uses.
- `check:docs` and the release workflow accept both heading styles, so
  `## [1.6.3] - 2026-08-20` counts as the section for the version the card
  carries.

### Added

- A **Support** section in both READMEs, and the funding links at the top of the
  changelog: Buy Me a Coffee, Ko-fi, PayPal, GitHub Sponsors and the Tesla
  referral. `.github/FUNDING.yml` had them all along, but nothing in the
  documents ever said so.

## [1.6.2] - 2026-08-20

### Fixed

- **The README header renders in the HACS store again.** HACS drops `<picture>`
  and `<source>` and does not resolve relative `src` on raw `<img>`, so the
  header arrived as literal markup with a broken image beside it. Both READMEs
  use plain markdown for the logo and for the badge row now.

### Added

- `docs/brand/logo-plate.png` — the wordmark on its own dark plate. Renderers
  that drop `<picture>` cannot switch per theme, so the READMEs need one logo
  that stays readable on a light and on a dark page alike.

## [1.6.1] - 2026-08-20

### Fixed

- The wiki job now says what actually has to happen when it cannot push: GitHub
  creates the wiki repository only once a first page has been saved by hand, so
  enabling wikis in the settings is not enough on a fresh repository.

## [1.6.0] - 2026-08-20

### Fixed

- **Nothing overlaps any more.** A new `check:overlaps` step renders every demo
  layout in a browser and fails the build when two labels, or a label and a
  pill, cover each other. It found three: a long circuit name running under its
  mode chip, the outside temperature under the second heat generator, and the
  element caption under the bottom layer of the tank. All three are fixed, and
  long panel titles are trimmed with an ellipsis instead of colliding.

### Added

- **The element in the tank is captioned**: its name, its power and, with
  `heater_temp`, its own temperature. `heater_mode` takes over the tap, so one
  tap offers off / automatic / boost.
- **The solar circuit shows both ends**: what the collector sends down and what
  comes back up, as badges on its pipes. New `solar.flow_temp` for plants that
  measure it separately from the collector.
- **New `heatpump.flow_rate`**, as a badge under the flow temperature.
- Two new views in the live demo: four circuits each with their own state, and a
  defrost cycle with the second heat generator and the element in the tank
  running.
- A whole dashboard as an example, not just a card: `09-dashboard-idm.yaml` is a
  complete view with the flow card, a COP gauge, cycle counters, a 24 hour
  graph, hot water, both circuits, photovoltaics and solar thermal.
- A wiki page that lists what the HACS default store requires and how to submit
  the card to it.

### Changed

- Values are only coloured by the temperature ramp when they actually carry a
  temperature — a flow rate in l/min stays neutral.

## 1.5.0 - 2026-08-20

### Added

- **Any value can read several entities at once.** Four inverters become one PV
  power, several batteries become one state of charge: powers and energies are
  added up, percentages and temperatures averaged, and `combine` (`sum`, `avg`,
  `min`, `max`, `first`) overrides the choice. Entities that are missing or
  unavailable are skipped instead of dragging the result down.

## 1.4.0 - 2026-08-20

### Added

- **The second heat generator is visible.** `aux_heat` and `aux_heat_power` add
  a row to the heat pump panel that lights up while the bivalent stage carries
  load.
- **Defrost cycles look like defrost cycles.** Vapour rises off the unit and the
  fan ring turns icy whenever the heat pump reports one. New `defrost` option
  for plants that signal it separately.
- **An electric element in the tank.** `heater` and `heater_power` on `buffer`
  or `dhw` draw a heating element inside the tank — a my-PV AC-Thor, a booster,
  a backup heater — glowing while it draws power and operable by tapping it.
- **New `status` option**: what the heat pump reports it is doing, as opposed to
  `mode`, which is what it was told to do and what a tap changes. The chip and
  the animation follow `status` when it is set.
- Two new examples: a complete plant with an IDM heat pump, SolarEdge
  photovoltaics and a Paradigma solar thermal system, and one with an AC-Thor
  element in the buffer tank.

### Fixed

- The documentation check no longer trips over German entity ids — those are
  data, and an example has to quote them exactly.

## [1.3.1] - 2026-08-20

### Fixed

- The demo page stamps the card version onto every asset it loads, so a browser
  that still holds yesterday's bundle no longer shows yesterday's card. If a
  demo ever looks out of date again, it is enough to reload it.
- Four heating circuits in the English wiki pages were still named in German.

### Added

- `check:docs` fails when German wording turns up in an English-facing file —
  README, the English wiki pages, the examples, the demo page or the tooling.
  German belongs in `README.de.md`, the `-de` wiki pages and the card's own
  translation table.

## [1.3.0] - 2026-08-20

### Changed

- **English is the project's default language and German is a translation of
  it**, the way the integrations are built. The demo, the example
  configurations, the entity ids in the documentation and every screenshot are
  English now.
- The live demo starts in English and has a button that switches the card to
  German, which is also how it behaves in Home Assistant: the labels follow the
  language of your instance, and any `name:` you set wins over both.
- The demo entities were renamed along with it, from `sensor.wp_vorlauf` to
  `sensor.hp_flow_temperature` and so on, so a copied example reads the same in
  any language.

### Added

- The release workflow can be started by hand from the Actions tab; it creates
  the tag from the version in the card, and refuses to publish unless
  `CARD_VERSION`, `package.json`, the tag and the changelog agree.

## 1.2.1 - 2026-08-20

### Added

- **A logo**: the card's own visual language as an icon — the temperature ramp
  as a ring, its flow dots, and the heat pump fan in the middle. Rendered from
  one SVG into app icons, a favicon, a light and a dark wordmark and a social
  preview; the demo page and both READMEs use it.

### Fixed

- The documentation workflow no longer needs the repository to be prepared by
  hand: Pages is enabled on the first run, and a wiki that has never been
  written to is created instead of failing the job. If wikis are switched off
  entirely, the job warns instead of turning the branch red.

## 1.2.0 - 2026-08-20

### Added

- **Eighteen layout presets** instead of four: with or without hot water, PV,
  solar thermal or a buffer tank, and one to four circuits — pick one in the
  editor instead of assembling it by hand.
- **Up to seven heating circuits** (A–G) instead of four.
- A live demo published to GitHub Pages, a wiki under `docs/wiki/`, and a
  screenshot gallery in both READMEs.
- New workflows: documentation (Pages + wiki sync), security (CodeQL, dependency
  review), Dependabot, issue and pull request templates, and a `check:docs` step
  that keeps versions, screenshots, examples and wiki links honest.

### Changed

- **Every circuit answers for itself.** A `mode` set to off, aus, standby, idle
  or closed parks a circuit even while the heat pump runs; only a circuit
  without any state source of its own follows the heat pump. Panels, pumps and
  pipes are marked with `data-part`, so a circuit can also be styled or asserted
  individually.

### Fixed

- `dim_inactive: false` now really keeps idle branches at full opacity (the dots
  still stop).

### Removed

- A wrong claim about where the card came from — it is vendor neutral and always
  was.

## 1.1.0 - 2026-08-20

### Added

- **Operate the plant straight from the card**: a tap toggles switches, presses
  buttons, opens the options of a `select`, or a plus/minus stepper and the hvac
  modes of `number`, `climate` and `water_heater` entities. Holding an element
  still opens more-info.
- New `mode` field for the heat pump, the heating circuits and hot water, shown
  as a chip on the panel, plus a `boost` chip for hot water.
- New option `controls` (default `true`) to switch all of this off.
- A new example for the IDM heat pump integration.

### Changed

- `climate` and `water_heater` entities used as `target_temp`, `temp` or
  `room_temp` read the matching attribute automatically.
- Values that can be operated are marked, and mode chips show a chevron.

## 1.0.0 - 2026-08-20

First release.

### Added

- Animated hydraulic scheme with heat pump, buffer tank, hot water,
  photovoltaics, solar thermal and up to four heating circuits.
- Four layouts: `compact`, `single`, `dual`, `full`.
- Pipes coloured by the temperature they carry, with a gradient along the pipe
  when both ends are known.
- Rotating fan and pumps, travelling flow dots, dimmed idle branches.
- Tap and hold actions on every element; switchable entities toggle by default.
- A visual editor with sections for every part of the plant.
- German and English labels, light and dark theme, reduced-motion support.

---

### Support

- [Buy Me a Coffee](https://buymeacoffee.com/xerolux)
- [Ko-fi](https://ko-fi.com/xerolux)
- [PayPal](https://paypal.me/xerolux)
- [GitHub Sponsors](https://github.com/sponsors/Xerolux)
- [Tesla Referral](https://ts.la/sebastian564489)
- Star this repository

Every contribution is a huge motivation. Thank you!

---

### Feedback & Contributions

- [Report a bug](https://github.com/Xerolux/heatpump-flow-card/issues/new)
- [Request a feature](https://github.com/Xerolux/heatpump-flow-card/issues/new)
- [Wiki](https://github.com/Xerolux/heatpump-flow-card/wiki)
- [Live demo](https://xerolux.github.io/heatpump-flow-card/)

---

**Developed by:** [Xerolux](https://github.com/Xerolux)
**Card for:** any heat pump, solar thermal system, photovoltaics or heating
controller that reports to Home Assistant
**License:** MIT

[Unreleased]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.16.0...HEAD
[1.16.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.15.0...v1.16.0
[1.15.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.14.0...v1.15.0
[1.14.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.13.0...v1.14.0
[1.13.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.12.0...v1.13.0
[1.12.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.11.1...v1.12.0
[1.11.1]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.11.0...v1.11.1
[1.11.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.10.0...v1.11.0
[1.11.0-beta.1]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.10.0...v1.11.0-beta.1
[1.10.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.8.3...v1.10.0
[1.8.3]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.8.2...v1.8.3
[1.8.2]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.6.4...v1.7.0
[1.6.4]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.6.3...v1.6.4
[1.6.3]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.6.2...v1.6.3
[1.6.2]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.6.1...v1.6.2
[1.6.1]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.3.1...v1.6.0
[1.3.1]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/Xerolux/heatpump-flow-card/releases/tag/v1.3.0

[1.33.2]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.33.1...v1.33.2

[1.33.3]: https://github.com/Xerolux/heatpump-flow-card/compare/v1.33.2...v1.33.3
