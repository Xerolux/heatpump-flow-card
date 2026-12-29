# Colours and themes

## The temperature ramp

Pipes, tank layers, radiators and value texts all use one scale:

| Temperature | Colour |
| --- | --- |
| −10 °C and below | deep blue |
| 5 °C | blue |
| 15 °C | light blue |
| 22 °C | neutral grey — “lukewarm” |
| 30 °C | amber |
| 40 °C | orange |
| 50 °C and above | red |

Values in between are interpolated. The neutral point around room temperature
is deliberate: it keeps a 25 °C underfloor flow from looking as dramatic as a
55 °C radiator flow.

Where both ends of a pipe are known, the colour runs as a gradient from one end
to the other — the return pipe of a circuit visibly cools down along its way
back to the tank.

**Value texts** only take a colour when it is saturated enough to stay readable
on a light and a dark card. Room temperatures near 22 °C therefore keep the
normal text colour instead of turning pale grey.

**Cooling reads from the same ramp:** cold water is blue on its own, and while
a circuit cools its heat waves turn `#38bdf8` and fall instead of rising —
the heat pump's fan ring goes blue with them.

```yaml
temperature_colors: false
```

turns the ramp off: flow pipes are red, return pipes blue, solar orange and the
PV line yellow.

## Theme variables

The card takes its surfaces and text from the dashboard theme, so it follows a
custom theme without any configuration:

| Variable | Used for |
| --- | --- |
| `--card-background-color` | Card and tank outlines, pump housings |
| `--primary-text-color` | Titles and values |
| `--secondary-text-color` | Labels, idle pumps, chevrons |
| `--divider-color` | Panel borders, grilles, rails |
| `--primary-color` | Focus ring, active option buttons |
| `--info-color` | Running pumps and the compressor fan |
| `--success-color` | Status dots and active chips |
| `--warning-color` | Unknown status |
| `--error-color` | Error message when a configuration is invalid |

One extra variable belongs to the card itself:

| Variable | Default | Meaning |
| --- | --- | --- |
| `--hpfc-panel-color` | `rgba(127,127,127,0.10)` | Fill of the component panels |

On Home Assistant 2026 the card also reads the platform's own tokens —
`--ha-font-family-body` for typography, the `--ha-color-surface-*` range as a
surface fallback, the `--ha-box-shadow-*` shadows for the popover and the
enlarged view. The classic variables above win when your theme sets them, so
existing themes keep working unchanged.

Set it per card with `card_mod`, or globally in your theme:

```yaml
# themes.yaml
my_theme:
  hpfc-panel-color: "rgba(56,189,248,0.08)"
```

## Graphic styles

```yaml
style: technical   # or soft; classic is the default
```

A style changes how the card looks and never moves anything: every layout
draws the same geometry in every style, in every language and theme. A style
never sets a colour your theme provides, so light and dark keep their
contrast; it changes line weights, corners, fills and two symbols — the heat
pump's housing and the storage tank.

| Style | Panels | Pipes | Housing | Storage tank |
| --- | --- | --- | --- | --- |
| `classic` | 1 px stroke, faint fill | 8 px, round | rounded cabinet, grille | as always |
| `technical` | hairline outline, no fill, sharp corners | 6 px, square caps, small dots | inner frame, dashed grille | flat-capped, level ticks |
| `soft` | 1.25 px stroke, fuller fill, generous corners | 9 px, brighter dots | strip of light | band of light |

Text keeps its width in every style — same font, same size, same spacing —
so nothing that reads well in one style collides in another. Choose the style
in the visual editor under the layout; `classic` is never written to the YAML.

![Technical style](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dual-technical.png)

![Soft style](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dual-soft.png)

## Dark mode

![Dark theme](https://raw.githubusercontent.com/Xerolux/heatpump-flow-card/main/docs/images/dual-dark.png)

Nothing to configure — the card renders in whatever theme the dashboard uses.

## Motion

```yaml
animation: true    # dots travelling through the pipes
flow_speed: 1.4    # 0.2 (slow) to 3 (fast)
```

The card also honours the operating system's **reduce motion** setting: fans,
pumps and dots stop, colours and values stay.
