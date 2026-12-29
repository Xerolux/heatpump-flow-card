<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/brand/logo-dark.png">
  <img src="https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/brand/logo.png" alt="Heat Pump Flow Card" width="520">
</picture>


An animated hydraulic scheme for Home Assistant: heat pump, buffer tank, hot
water, photovoltaics, solar thermal and up to seven heating circuits — with the
live values where they belong on the drawing, and everything operable by tapping
it.

**[Live demo](https://xerolux.github.io/heatpump-flow-card/)** ·
[Repository](https://github.com/Xerolux/heatpump-flow-card) ·
[Deutsch](Home-de)

![The complete plant](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/full.png)

## Start here

| Page | What it covers |
| --- | --- |
| [Installation](Installation) | HACS, manual install, updating |
| [Layouts](Layouts) | The four card variants and when to use which |
| [Configuration](Configuration) | Every option, section by section |
| [Controls](Controls) | What a tap does, mode chips, setpoints |
| [Examples](Examples) | Ready-made configurations, including IDM |
| [Colours and Themes](Colours-and-Themes) | The temperature ramp, theme variables, graphic styles |
| [Troubleshooting](Troubleshooting) | Card not found, empty values, nothing moves |
| [Development](Development) | Preview, tests, screenshots, releases |
| [Publishing to HACS](Publishing-to-HACS) | The store checklist and how to submit |

## In one minute

```yaml
type: custom:heatpump-flow-card
layout: dual
heatpump:
  entity: switch.heat_pump
  flow_temp: sensor.hp_flow_temperature
  return_temp: sensor.hp_return_temperature
buffer:
  top: sensor.buffer_top
  bottom: sensor.buffer_bottom
circuits:
  - type: radiator
    pump: binary_sensor.circuit_1_pump
  - type: underfloor
    pump: binary_sensor.circuit_2_pump
```

Nothing is mandatory. Leave a sensor out and that spot stays empty instead of
breaking the card.

Labels follow the language of your Home Assistant — English by default, German,
French, Italian, Dutch, Polish or Czech when Home Assistant speaks one of them, with
English as the fallback for anything a translation has not reached yet. Any
`name:` you set wins over all of them.

Try the [heating curve controls](Controls) in the [live demo](https://xerolux.github.io/heatpump-flow-card/). In the dual layout, click the curve icon next to the Radiators status dot. The demo uses simulated values.

## What makes it different

* **Pipes carry temperatures.** Each pipe is coloured by what it transports, and
  where both ends are known the colour fades along the pipe — you can watch the
  water cool on its way back.
* **Three looks, one drawing.** `classic`, `technical` and `soft`: line weights,
  corners, fills and two symbols change — nothing moves. One line of YAML, or the
  select under the layout in the editor. See [Colours and Themes](Colours-and-Themes).
* **Heating and cooling, one drawing.** When the plant cools, the pipes carry
  their cold colours and the emitters' waves fall in cool blue instead of
  rising red — no extra wiring, the status text or the circuit's
  `hvac_action` says it.
* **Faults are impossible to miss.** An alarm turns the heat pump's frame red,
  and a status strip below the plant carries the controller's wording, the
  demand reason, the SG-Ready state and the day's diagnostics.
* **Motion means running.** The fan turns faster at higher compressor load,
  pumps spin, dots travel through flowing pipes, idle branches dim and stop.
* **It is a control surface,** not just a picture: modes, setpoints, pumps and
  boosts are one tap away.
