# Cooling Buffer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An optional second tank — the cooling buffer — beside the heating storage, charged by the heat pump while it cools and drawn from by a circuit while it cools, with the two routing decisions independent (#74).

**Architecture:** A new `cooling_buffer` section. Both scenes stack the two tanks in the buffer's column and centre the heat pump on their span; the heat pump's pipes split at its ports into a hot and a cold branch; each tank connects to the rails at its own port level, and the rails become a manifold whose stretches move only for a running consumer whose way from its tank crosses them. Routing rests on three predicates: `chargesCold`, `feedsHeating`, `drawsCold`.

**Tech Stack:** The card is one ES module (`dist/heatpump-flow-card.js`), tested in Chromium through Playwright (`node --test test/*.test.mjs`), rendered for the demo by `tools/preview.html` + `tools/preview-config.js` + `tools/demo-hass.js`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-28-cooling-buffer-design.md`.
- A card without `cooling_buffer` renders exactly as before: every existing test stays green (`npm test`).
- `cooling_buffer` takes effect only with a `buffer` section (`coolingBuffer(config)`).
- Running comes first: a cooling request with the heat pump or a circuit's pump standing still moves nothing.
- Comments in the source follow the file's voice: full sentences that say *why*, issue numbers in parentheses.
- No version bump: the changelog entry goes under `## [Unreleased]`; `npm run check:docs` must stay green.
- English files (README.md, docs/wiki/*.md, examples/, tools/) contain none of the German markers listed in `tools/check-docs.mjs`.
- Commit after every task on branch `Xe/cooling-buffer-1.31.0`.

---

### Task 1: Configuration, routing predicates, and the wide scene's tanks and heat-pump pipes

**Files:**
- Modify: `dist/heatpump-flow-card.js` — `SECTION_FIELDS` (~6335), `normalizeConfig` (~6597), scene helpers (~7219), `buildScene` (~7852–8238), `TEXTS` (7 language blocks, ~1855–2540)
- Test: `test/card.test.mjs` (append)

**Interfaces:**
- Produces: `coolingBuffer(config) → boolean`; `COOLING_MIN = 180`; `coldTopOf(cfg) → field|null`; `coldBottomOf(cfg) → field|null`; `coolingCharge(scene, cfg) → (hass) => boolean`; `circuitDrawsCold(scene, cfg, running, cooling, tank) → (hass) => boolean`; pipe `data-part` values `flow-hp`, `return-hp`, `flow-hp-hot`, `return-hp-hot`, `flow-hp-cold`, `return-hp-cold`; tank group `data-part="cooling-buffer"`; text key `cooling_buffer`, `temp`.

- [ ] **Step 1: Write the failing test**

Append to `test/card.test.mjs`:

```js
const MOUNT_COOLING_CARD = (config, states) => {
  const card = document.createElement("heatpump-flow-card");
  card.setConfig(config);
  document.body.appendChild(card);
  const hass = window.makeHass("en");
  hass.states = { ...hass.states, ...(states || {}) };
  card.hass = hass;
  const root = card.shadowRoot;
  const box = (node) => {
    const b = node.getBBox();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  };
  const group = (part) => root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
  const pipe = (part) => {
    const path = group(part) && group(part).querySelector(".hpfc-pipe");
    if (!path) return null;
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    return { start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } };
  };
  const flowing = (part) => (group(part) ? !group(part).classList.contains("hpfc-stopped") : null);
  const cold = root.querySelector('.hpfc-nodes > .hpfc-tank[data-part="cooling-buffer"]');
  const hot = root.querySelector('.hpfc-nodes > .hpfc-tank:not([data-part="cooling-buffer"])');
  const out = { cooling: Boolean(cold) };
  if (cold) {
    Object.assign(out, {
      hot: box(hot.querySelector(".hpfc-tank-outline")),
      cold: box(cold.querySelector(".hpfc-tank-outline")),
      hp: box(root.querySelector(".hpfc-heatpump .hpfc-panel")),
      title: cold.querySelector(".hpfc-title").textContent,
      pills: [...cold.querySelectorAll(".hpfc-tank-pill text")].map((node) => node.textContent),
      hpFlow: pipe("flow-hp"),
      hpReturn: pipe("return-hp"),
      hotFlow: pipe("flow-hp-hot"),
      hotReturn: pipe("return-hp-hot"),
      coldFlow: pipe("flow-hp-cold"),
      coldReturn: pipe("return-hp-cold"),
      flows: ["flow-hp", "return-hp", "flow-hp-hot", "return-hp-hot", "flow-hp-cold", "return-hp-cold"].map(flowing),
    });
  }
  return { out, dispose: () => card.remove() };
};
const MOUNT_COOLING_CARD_SOURCE = `(${MOUNT_COOLING_CARD})`;

// A plant with a cooling buffer beside its storage (#74): the heat pump's
// pipes, the hot water, one reversible circuit, and the cold tank.
const COOLING_PLANT = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  heatpump: {
    entity: "switch.heat_pump",
    state_entity: "binary_sensor.compressor",
    cooling: "binary_sensor.hp_cooling",
    flow_temp: "sensor.hp_flow_temperature",
    return_temp: "sensor.hp_return_temperature",
  },
  buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
  dhw: { temp: "sensor.dhw_temperature" },
  cooling_buffer: { top: "sensor.cold_buffer_top", bottom: "sensor.cold_buffer_bottom" },
  circuits: [
    {
      name: "Underfloor",
      type: "underfloor",
      pump: "binary_sensor.cooling_circuit_pump",
      mode: "select.cooling_circuit_mode",
      flow_temp: "sensor.cooling_circuit_flow",
      return_temp: "sensor.cooling_circuit_return",
    },
  ],
};
const COOLING_STATES = {
  "binary_sensor.hp_cooling": { state: "on", attributes: {} },
  "binary_sensor.cooling_circuit_pump": { state: "on", attributes: {} },
  "select.cooling_circuit_mode": { state: "cool", attributes: {} },
  "sensor.cold_buffer_top": { state: "16.5", attributes: { unit_of_measurement: "°C" } },
  "sensor.cold_buffer_bottom": { state: "18.2", attributes: { unit_of_measurement: "°C" } },
  "sensor.cooling_circuit_flow": { state: "16.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.cooling_circuit_return": { state: "19.4", attributes: { unit_of_measurement: "°C" } },
};

test("a cooling buffer stacks under the heating storage and the heat pump feeds either (#74)", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(
    ({ mount, plant, states }) => {
      const mountCard = (0, eval)(mount);
      const read = (patch, extra) => {
        const view = mountCard({ ...plant, ...patch }, { ...states, ...(extra || {}) });
        const out = view.out;
        view.dispose();
        return out;
      };
      return {
        cooling: read({}),
        heating: read({}, { "binary_sensor.hp_cooling": { state: "off", attributes: {} } }),
        standing: read({}, { "binary_sensor.compressor": { state: "off", attributes: {} } }),
        oneReading: read({ cooling_buffer: { temp: "sensor.cold_buffer_top" } }),
        noSensors: read({ cooling_buffer: {} }),
        named: read({ cooling_buffer: { ...plant.cooling_buffer, name: "Kältespeicher" } }),
        tall: read({ heatpump: { ...plant.heatpump, outside_temp: "sensor.outside_temperature", cop: "sensor.hp_cop", power: "sensor.hp_power", eer: "sensor.hp_eer" } }),
        withoutBuffer: read({ buffer: false }),
      };
    },
    { mount: MOUNT_COOLING_CARD_SOURCE, plant: COOLING_PLANT, states: COOLING_STATES }
  );

  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const { cooling } = result;
  // Two tanks in one column, the heating storage above the cooling buffer.
  assert.equal(cooling.title, "Cooling buffer");
  near(cooling.cold.x, cooling.hot.x, "the same column");
  near(cooling.cold.w, cooling.hot.w, "the same width");
  assert.ok(cooling.hot.y + cooling.hot.h < cooling.cold.y, "the heating storage is above");
  assert.ok(cooling.cold.h >= 180 - 0.6, "the cooling buffer keeps its minimum height");
  assert.deepEqual(cooling.pills, ["16.5", "18.2"], "a pill per layer");
  // The heat pump sits on the span of both: its flow port between the tanks'
  // flow ports, its return port between their return ports - so its pipes
  // split at its ports without crossing.
  const hotFlowY = cooling.hot.y + 56 - 26;
  const hotReturnY = cooling.hot.y + cooling.hot.h - 56 - 26;
  const coldFlowY = cooling.cold.y + 56 - 26;
  const coldReturnY = cooling.cold.y + cooling.cold.h - 56 - 26;
  assert.ok(hotFlowY < cooling.hpFlow.start.y - 66 + 66, "the storage's flow port is above the heat pump's");
  assert.ok(cooling.hp.y + 66 < coldFlowY, "the heat pump's flow port is above the cooling buffer's");
  assert.ok(hotReturnY < cooling.hp.y + 130, "the storage's return port is above the heat pump's");
  assert.ok(cooling.hp.y + 130 < coldReturnY, "the heat pump's return port is above the cooling buffer's");
  assert.ok(cooling.hp.y >= cooling.hot.y - 0.6 && cooling.hp.y + cooling.hp.h <= cooling.cold.y + cooling.cold.h + 0.6, "the panel fits the stack");
  // The stubs end at the heat pump's ports; the branches leave them there.
  near(cooling.hpFlow.start.x, cooling.hp.x + cooling.hp.w, "the flow stub leaves the heat pump");
  near(cooling.hotFlow.start.y, cooling.hpFlow.end.y, "the hot branch leaves the stub at the port");
  near(cooling.coldFlow.start.y, cooling.hpFlow.end.y, "and so does the cold one");
  near(cooling.coldFlow.end.x, cooling.cold.x, "the cold branch arrives at the cooling buffer's edge");
  near(cooling.coldFlow.end.y, cooling.cold.y + 56, "at its flow port");
  near(cooling.coldReturn.start.y, cooling.cold.y + cooling.cold.h - 56, "its return leaves the bottom port");
  near(cooling.hotReturn.end.y, cooling.hpReturn.start.y, "the hot return reaches the heat pump's port");

  // Routing of the heat pump's pipes: [stub flow, stub return, hot flow, hot return, cold flow, cold return]
  const F = (list) => list.map((on) => (on ? 1 : 0)).join("");
  assert.equal(F(cooling.flows), "111100", "cooling: the heat pump charges the cooling buffer, not the storage");
  assert.equal(F(result.heating.flows), "110011", "heating: the storage, not the cooling buffer");
  assert.equal(F(result.standing.flows), "000000", "a cooling request with the heat pump standing still moves nothing");

  // One reading is one pill; no sensor keeps the three empty ones; a name of its own wins.
  assert.deepEqual(result.oneReading.pills, ["16.5"]);
  assert.deepEqual(result.noSensors.pills, ["–", "–", "–"]);
  assert.equal(result.named.title, "Kältespeicher");

  // A taller panel: the heat pump is lowered to keep its return port below the
  // storage's, and the cooling buffer grows to hold it.
  const tall = result.tall;
  assert.ok(tall.hot.y + tall.hot.h - 56 - 26 < tall.hp.y + 130, "the storage's return port is above the heat pump's");
  assert.ok(tall.hp.y + tall.hp.h <= tall.cold.y + tall.cold.h + 0.6, "the taller panel still fits the stack");

  // Without a heating storage there is nothing to stand beside.
  assert.equal(result.withoutBuffer.cooling, false);
  assert.deepEqual(pageErrors, []);
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node --test --test-name-pattern="cooling buffer stacks" test/card.test.mjs`
Expected: FAIL — `cooling` is `false` (`Cannot read properties of undefined (reading 'y')` on `cooling.hot`).

- [ ] **Step 3: Add the configuration**

In `dist/heatpump-flow-card.js`, `SECTION_FIELDS`: add `cooling_pump` to `circuit` after `"pump"`, and a new section after `dhw`:

```js
  // A second tank for chilled water beside the heating storage (#74): its
  // layers or its one reading, and the two signals that route it.
  cooling_buffer: ["top", "middle", "bottom", "temp", "charging", "pump"],
```

In `normalizeConfig`: add `cooling_buffer: null,` after `wood_stove: null,` in the skeleton, and extend the section loop:

```js
  for (const key of ["pv", "solar", "buffer", "dhw", "wood_stove", "cooling_buffer"]) {
```

(`sectionEnabled` already answers `false` for a section no preset lists.)

- [ ] **Step 4: Add the labels**

In each of the seven `TEXTS` language blocks, after `separator:`, add `cooling_buffer` and `temp`:

| lang | `cooling_buffer` | `temp` |
| --- | --- | --- |
| en | `"Cooling buffer"` | `"Temp"` |
| de | `"Kühlpuffer"` | `"Temp."` |
| fr | `"Ballon de froid"` | `"Temp."` |
| it | `"Puffer di raffreddamento"` | `"Temp."` |
| nl | `"Koelbuffervat"` | `"Temp."` |
| pl | `"Bufor chłodniczy"` | `"Temp."` |
| cs | `"Chladicí buffer"` | `"Temp."` |

- [ ] **Step 5: Add the helpers and the predicates**

After `combinedTankHeight` (before `zoneLayers`) in the Scene/layout section:

```js
/**
 * A cooling buffer beside the heating storage (#74): a second tank for
 * chilled water that the heat pump charges while it cools and a circuit draws
 * from while it cools too. It takes the heating storage - there is nothing to
 * stand beside without one.
 */
function coolingBuffer(config) {
  return Boolean(config.buffer) && Boolean(config.cooling_buffer);
}

/** How tall a cooling buffer is drawn, at least: a pill or three, no element, no charge. */
const COOLING_MIN = 180;

/** The cooling buffer's layers as a pipe's colours: its top, else its middle, else its one reading. */
function coldTopOf(cfg) {
  return cfg.top || cfg.middle || cfg.temp || null;
}

function coldBottomOf(cfg) {
  return cfg.bottom || cfg.middle || cfg.temp || null;
}

/**
 * Whether the heat pump charges the cooling buffer right now (#74). It takes
 * the heat pump running with its water not routed to the hot water, and the
 * plant cooling - or an explicit `charging` signal, which a heat pump without
 * any signal of its own leaves to speak alone, the way the hot water's valve
 * is left to. A cooling request with the heat pump standing still moves
 * nothing; without any cooling signal the path stays inactive for good.
 */
function coolingCharge(scene, cfg) {
  const heatpump = scene.config.heatpump || {};
  const signalled = ["state_entity", "power", "compressor", "entity", "mode"].some(
    (key) => heatpump[key] && heatpump[key].entity
  );
  const running = (hass) => Boolean(scene.flags.heatpumpRunning && scene.flags.heatpumpRunning(hass));
  return (hass) => {
    if (scene.flags.heatingPaused && scene.flags.heatingPaused(hass)) return false;
    if (cfg.charging && cfg.charging.entity) {
      return isActive(hass, cfg.charging) && (!signalled || running(hass));
    }
    return running(hass) && Boolean(scene.flags.heatpumpCooling && scene.flags.heatpumpCooling(hass));
  };
}

/**
 * Whether a running circuit draws from the cooling buffer (#74). Its own
 * `cooling_pump` settles it, then the cooling buffer's `pump`, then what the
 * card already reads of a cooling circuit - a circuit whose waves fall should
 * not appear to drink from the hot tank. Running comes first.
 */
function circuitDrawsCold(scene, cfg, running, cooling, tank) {
  return (hass) => {
    if (!running(hass)) return false;
    if (cfg.cooling_pump && cfg.cooling_pump.entity) return isActive(hass, cfg.cooling_pump);
    if (tank && tank.pump && tank.pump.entity) return isActive(hass, tank.pump);
    return Boolean(cooling && cooling(hass));
  };
}
```

- [ ] **Step 6: Draw the stack in `buildScene`**

In `buildScene`, replace the block from `const combinedMin = combinedTankHeight(config);` through the `if (directDhw) { … }` block that ends with `bufH = Math.min(bufH, G.pad + contentH - bufY); }` with:

```js
  const combinedMin = combinedTankHeight(config);
  const bufferMin = combined ? combinedMin : config.dense ? 200 : G.buffer.min;
  const bufMax = combined ? Math.max(G.buffer.max, combinedMin) : G.buffer.max;
  // Two tanks share the column (#74): the heating storage keeps its minimum
  // and its maximum, the cooling buffer takes the rest - never below its own
  // minimum, nor below what the heat pump's panel needs to fit the stack -
  // and the column holds both.
  const cooling = coolingBuffer(config);
  const coldMin = cooling
    ? Math.max(COOLING_MIN, hpHeight + (config.wood_stove ? wsHeight + G.gapY : 0) - 178)
    : 0;
  const stackMin = bufferMin + G.gapY + coldMin;
  const directDhw = dhwFromHeatpump(config);
  const laneRoom = directDhw ? dhwHeight - 30 + DHW_LANE_GAP : 0;
```

Then the content height, the stack and the heat pump — this replaces the old `const contentH = …`, `const hpY = …`, `const wsY = …`, `let bufH = …`, `let bufY = …` and the `if (directDhw) { … }` block:

```js
  const contentH = Math.max(
    rightH,
    leftHeight + 30,
    sourcesH,
    config.buffer ? (cooling ? stackMin : bufferMin) : 0,
    directDhw ? laneRoom + (cooling ? stackMin : bufferMin) : 0
  );
  const tankRoom = cooling ? contentH - laneRoom : contentH;
  let bufH = cooling
    ? clamp(tankRoom - G.gapY - coldMin, bufferMin, bufMax)
    : Math.min(contentH, bufMax);
  let coldH = cooling ? Math.min(tankRoom - G.gapY - bufH, G.buffer.max) : 0;
  const stackH = bufH + (cooling ? G.gapY + coldH : 0);
  let bufY = cooling
    ? G.pad + Math.max(laneRoom, (contentH - stackH) / 2)
    : G.pad + (contentH - bufH) / 2;
  let coldY = cooling ? bufY + bufH + G.gapY : null;
  let cursorY = directDhw || combined ? G.pad : G.pad + (contentH - rightH) / 2;
  for (const item of consumers) {
    item.y = cursorY;
    cursorY += item.h + G.gapY;
  }
  if (directDhw) {
    const belowLanes = consumers[0].y + consumers[0].h - 30 + DHW_LANE_GAP;
    if (bufY < belowLanes && !cooling) {
      bufY = belowLanes;
      bufH = Math.min(bufH, G.pad + contentH - bufY);
    }
  }
  // With two tanks the heat pump sits on their span, lowered if need be so
  // that its return port is below the storage's return port: the hot return
  // then reaches the port from above and the cold one from below (#74).
  let hpY = G.pad + (contentH - leftHeight) / 2;
  if (cooling) {
    hpY = Math.max(bufY + (stackH - hpHeight) / 2, bufY + bufH - 56 + 12 - 130);
  }
  const wsY = hpY + hpHeight + G.gapY;
```

and delete the earlier `const hpY = …` and `const wsY = …` lines that stood before `let bufH`.

- [ ] **Step 7: Draw the cooling buffer**

After the `if (config.buffer) { … drawTank(…) }` block in `buildScene`:

```js
  // The heat pump's water: the storage while it heats, the cooling buffer
  // while it cools (#74). The stubs to the heat pump follow either.
  const chargesCold = cooling ? coolingCharge(scene, config.cooling_buffer) : null;
  const feedsHeating = (hass) => feedsBuffer(hass) && !(chargesCold && chargesCold(hass));
  if (cooling) {
    const coldCfg = config.cooling_buffer;
    const keys = ["top", "middle", "bottom"];
    const named = keys.filter((key) => coldCfg[key]);
    const coldLayers = named.length
      ? named.map((key) => ({ label: texts[keys], field: coldCfg[key] }))
      : coldCfg.temp
        ? [{ label: texts.temp, field: coldCfg.temp }]
        : keys.map((key) => ({ label: texts[key], field: undefined }));
    const drawn = drawTank(scene, { x: bufX, y: coldY, w: G.buffer.w, h: coldH }, coldCfg, {
      title: coldCfg.name || texts.cooling_buffer,
      titleWidth: G.buffer.w + 24,
      layers: coldLayers,
      charging: chargesCold,
      entity: coldCfg.entity,
      tap_action: coldCfg.tap_action,
    });
    drawn.group.setAttribute("data-part", "cooling-buffer");
  }
```

Also change the hot tank's `charging:` resolver in the same block from `feedsBuffer` to `feedsHeating` inside the `[feedsBuffer, woodStove && woodStove.running, …]` list — so `feedsHeating` and `chargesCold` must be declared **before** the `if (config.buffer) { drawTank … }` block. Place the `chargesCold`/`feedsHeating` declarations right after `feedsBuffer` is defined (after `scene.flags.heatingPaused`), and keep the cold tank's drawing after the hot one.

- [ ] **Step 8: Split the heat pump's pipes**

In `buildScene`'s pipes section, replace `if (config.buffer) { drawPipe(… flow …); drawPipe(… return …); } else if (consumers.length) {` with:

```js
  const coldFlowY = cooling ? coldY + 56 : null;
  const coldReturnY = cooling ? coldY + coldH - 56 : null;
  const hpFlowField = split.flow ? config.heatpump.intermediate_flow_temp : config.heatpump.flow_temp;
  const hpReturnField = split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp;
  if (config.buffer && cooling) {
    // The stubs from the heat pump into its channel move while either tank is charged.
    drawPipe(scene, {
      points: [[hpRight, hpFlowY], [mid, hpFlowY]],
      role: "flow",
      part: "flow-hp",
      from: hpFlowField,
      to: hpFlowField,
      active: feedsBuffer,
    });
    drawPipe(scene, {
      points: [[mid + 26, hpReturnY], [hpRight, hpReturnY]],
      role: "return",
      part: "return-hp",
      from: hpReturnField,
      to: hpReturnField,
      active: feedsBuffer,
    });
    // The hot branch leaves the stub at the heat pump's port and rises to the storage.
    drawPipe(scene, {
      points: [[mid, hpFlowY], [mid, bufferFlowY], [tankX, bufferFlowY]],
      role: "flow",
      part: "flow-hp-hot",
      from: hpFlowField,
      to: config.buffer.top,
      active: feedsHeating,
    });
    drawPipe(scene, {
      points: [[tankX, bufferReturnY], [mid + 26, bufferReturnY], [mid + 26, hpReturnY]],
      role: "return",
      part: "return-hp-hot",
      from: config.buffer.bottom,
      to: hpReturnField,
      active: feedsHeating,
    });
    // The cold branch leaves the same stub and drops to the cooling buffer.
    drawPipe(scene, {
      points: [[mid, hpFlowY], [mid, coldFlowY], [bufX, coldFlowY]],
      role: "flow",
      part: "flow-hp-cold",
      from: hpFlowField,
      to: coldTopOf(config.cooling_buffer),
      active: chargesCold,
    });
    drawPipe(scene, {
      points: [[bufX, coldReturnY], [mid + 26, coldReturnY], [mid + 26, hpReturnY]],
      role: "return",
      part: "return-hp-cold",
      from: coldBottomOf(config.cooling_buffer),
      to: hpReturnField,
      active: chargesCold,
    });
  } else if (config.buffer) {
```

(leave the existing two `drawPipe` calls of that branch as they are, then the `else if (consumers.length)` branch).

- [ ] **Step 9: Run the test**

Run: `node --test --test-name-pattern="cooling buffer stacks" test/card.test.mjs`
Expected: PASS.

- [ ] **Step 10: Run the whole suite**

Run: `npm test`
Expected: all pass — a card without a cooling buffer is unchanged.

- [ ] **Step 11: Commit**

```bash
git add dist/heatpump-flow-card.js test/card.test.mjs
git commit -m "feat: a cooling buffer under the heating storage, fed by the heat pump (#74)"
```

---

### Task 2: The rails — two trunks, a manifold, and the circuits' colours

**Files:**
- Modify: `dist/heatpump-flow-card.js` — `drawPipe` (~1825), `drawSpine` (~7305), `buildScene` consumers/pipes (~8151–8511), styles (~8935)
- Test: `test/card.test.mjs` (append)

**Interfaces:**
- Consumes: `chargesCold`, `feedsHeating`, `coldTopOf`, `coldBottomOf`, `circuitDrawsCold`, `coldFlowY`, `coldReturnY`, `coldH`, `coldY` from Task 1.
- Produces: `drawPipe` accepts `from`/`to` as `(hass) => field|null`; `drawSpine` accepts `entries: [{ y, serves(item, hass) }]` with `from(item, hass)`/`to(item, hass)`; each rail consumer gets `drawsCold(hass)`, `flowSource(hass)`, `returnSink(hass)`; pipe parts `flow-trunk-cold`, `return-trunk-cold`; tank class `hpfc-cooling` while charged.

- [ ] **Step 1: Write the failing test**

```js
test("the rails carry each consumer's water from the tank it draws from (#74)", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(
    ({ mount, plant, states }) => {
      const mountCard = (0, eval)(mount);
      const read = (patch, extra) => {
        const view = mountCard({ ...plant, ...patch }, { ...states, ...(extra || {}) });
        const root = view.card.shadowRoot;
        const group = (part) => root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
        const colour = (part) => {
          const stops = group(part) && group(part).querySelectorAll("stop");
          return stops ? [stops[0].getAttribute("stop-color"), stops[stops.length - 1].getAttribute("stop-color")] : null;
        };
        const flowing = (part) => (group(part) ? !group(part).classList.contains("hpfc-stopped") : null);
        const cold = root.querySelector('.hpfc-nodes > .hpfc-tank[data-part="cooling-buffer"]');
        const out = {
          ...view.out,
          rails: ["flow-trunk", "return-trunk", "flow-trunk-cold", "return-trunk-cold", "flow-circuit-1", "return-circuit-1", "flow-dhw", "return-dhw", "flow-spine", "return-spine"].map(flowing),
          circuitColour: colour("flow-circuit-1"),
          hotTrunkColour: colour("flow-trunk"),
          coldTrunkColour: colour("flow-trunk-cold"),
          tankCooling: cold.classList.contains("hpfc-cooling"),
        };
        view.dispose();
        return out;
      };
      const off = (entity) => ({ [entity]: { state: "off", attributes: {} } });
      return {
        // the issue's case: hot water is being made while the circuit draws stored cold
        storedCold: read(
          { heatpump: { ...plant.heatpump, cooling: undefined, status: "sensor.hp_active_mode" }, dhw: { ...plant.dhw, changeover_valve: "binary_sensor.dhw_valve" } },
          { "binary_sensor.dhw_valve": { state: "on", attributes: {} } }
        ),
        coolingIntoCold: read({}),
        circuitOff: read({}, off("binary_sensor.cooling_circuit_pump")),
        circuitHeating: read({}, { "select.cooling_circuit_mode": { state: "heat", attributes: {} } }),
        ownPump: read({ circuits: [{ ...plant.circuits[0], mode: undefined, cooling_pump: "binary_sensor.circuit_draws_cold" }] }, { ...off("binary_sensor.circuit_draws_cold"), "select.cooling_circuit_mode": { state: "cool", attributes: {} } }),
        tankPump: read({ circuits: [{ ...plant.circuits[0], mode: undefined }], cooling_buffer: { ...plant.cooling_buffer, pump: "binary_sensor.cooling_pump" } }, off("binary_sensor.cooling_pump")),
        noCoolingSignal: read({ heatpump: { ...plant.heatpump, cooling: undefined }, circuits: [{ ...plant.circuits[0], mode: undefined }] }, off("binary_sensor.hp_cooling")),
        explicitCharging: read({ cooling_buffer: { ...plant.cooling_buffer, charging: "binary_sensor.hp_valve_cooling" } }, { ...off("binary_sensor.hp_cooling"), "binary_sensor.hp_valve_cooling": { state: "on", attributes: {} } }),
      };
    },
    { mount: MOUNT_COOLING_CARD_SOURCE, plant: COOLING_PLANT, states: COOLING_STATES }
  );
  const F = (list) => list.map((on) => (on ? 1 : 0)).join("");

  // The issue's case: the heat pump makes hot water, the circuit draws the
  // cold it stored - no flow between the tanks, the hot trunk still.
  assert.equal(F(result.storedCold.rails), "00111111", "hot trunk still, cold trunk and both branches moving");
  assert.deepEqual(result.storedCold.circuitColour, result.storedCold.coldTrunkColour, "the circuit's branch is the cooling buffer's colour");
  assert.equal(result.storedCold.tankCooling, false, "nothing charges the cooling buffer now");

  // The heat pump cools into the buffer and the circuit draws it.
  assert.equal(F(result.coolingIntoCold.rails), "00111111");
  assert.equal(result.coolingIntoCold.tankCooling, true, "the cooling buffer charges - its bubbles sink");
  assert.deepEqual(result.coolingIntoCold.circuitColour, result.coolingIntoCold.coldTrunkColour);

  // A cooling request with the circuit's pump standing still moves nothing of the circuit's.
  assert.equal(F(result.circuitOff.rails), "00110000", "the circuit's branch and the cold trunk stand still");
  // The same circuit heating draws from the storage instead.
  assert.equal(F(result.circuitHeating.rails), "11001100", "the hot trunk moves, the cold one stands still");
  assert.deepEqual(result.circuitHeating.circuitColour, result.circuitHeating.hotTrunkColour, "the branch is the storage's colour");
  // A circuit's own signal beats its mode; so does the tank's pump; without any cooling signal nothing draws cold.
  assert.deepEqual(result.ownPump.circuitColour, result.ownPump.hotTrunkColour, "cooling_pump off: heating, whatever the mode says");
  assert.deepEqual(result.tankPump.circuitColour, result.tankPump.hotTrunkColour, "the tank's pump off");
  assert.deepEqual(result.noCoolingSignal.circuitColour, result.noCoolingSignal.hotTrunkColour, "no cooling signal: the storage");
  assert.equal(F(result.noCoolingSignal.rails), "11001100");
  // An explicit charging signal charges the buffer while the plant does not say it cools.
  assert.equal(result.explicitCharging.flows[4], true, "the cold branch moves on the valve's word");
  assert.deepEqual(pageErrors, []);
});
```

For this the mount helper returns `card`: change `return { out, dispose: () => card.remove() };` to `return { out, card, dispose: () => card.remove() };` and let `flowing` for `flow-spine`/`return-spine` read the **first** matching group (they are several stretches): `const group = (part) => root.querySelector(…)` already returns the first; make `flowing` answer `null` when there is none.

- [ ] **Step 2: Run it to make sure it fails**

Run: `node --test --test-name-pattern="rails carry" test/card.test.mjs`
Expected: FAIL — `flow-trunk-cold` does not exist (`rails` has `null`s), `tankCooling` is `false`.

- [ ] **Step 3: Let a pipe's colours follow the state**

In `drawPipe`'s updater:

```js
    const cFrom = colored ? tempColor(tempCelsius(hass, typeof options.from === "function" ? options.from(hass) : options.from)) : null;
    const cTo = colored ? tempColor(tempCelsius(hass, typeof options.to === "function" ? options.to(hass) : options.to)) : null;
```

- [ ] **Step 4: Give each rail consumer its source**

In `buildScene`, in the `consumers.forEach((item) => { … })` that draws the panels, after `item.running = drawn.running;`:

```js
    item.cooling = drawn.cooling || null;
    item.drawsCold = cooling && item.kind === "circuit"
      ? circuitDrawsCold(scene, item.cfg, drawn.running, drawn.cooling, config.cooling_buffer)
      : () => false;
    // The tank a consumer draws from, decided per update: the cooling buffer
    // while it draws cold, the heating storage otherwise.
    item.flowSource = (hass) => (item.drawsCold(hass) ? coldTopOf(config.cooling_buffer) : config.buffer ? config.buffer.top : config.heatpump.flow_temp);
    item.returnSink = (hass) => (item.drawsCold(hass) ? coldBottomOf(config.cooling_buffer) : config.buffer ? config.buffer.bottom : config.heatpump.return_temp);
```

and in `drawCircuit`'s return keep `{ group, running, cooling }` (already there); in `drawDhw`'s return add `cooling: null`.

- [ ] **Step 5: Trunks, manifold, branches**

Replace the `if (config.buffer && railConsumers.length) { … }` trunk block with:

```js
  if (config.buffer && railConsumers.length) {
    // A trunk moves while any rail consumer draws from its tank (#74).
    const firstOf = (cold) => (hass) => railConsumers.find((item) => Boolean(item.drawsCold(hass)) === cold);
    const supplies = (cold) => (hass) => railConsumers.some((item) => item.running(hass) && Boolean(item.drawsCold(hass)) === cold);
    drawPipe(scene, {
      points: [[tankRight, railFlowY], [flowRailX, railFlowY]],
      role: "flow",
      part: "flow-trunk",
      from: config.buffer.top,
      active: supplies(false),
    });
    drawPipe(scene, {
      points: [[returnRailX, bufferReturnY], [tankRight, bufferReturnY]],
      role: "return",
      part: "return-trunk",
      from: (hass) => { const item = firstOf(false)(hass); return item ? returnOf(item) : config.buffer.bottom; },
      to: config.buffer.bottom,
      active: supplies(false),
    });
    if (cooling) {
      const coldRight = bufX + G.buffer.w;
      drawPipe(scene, {
        points: [[coldRight, coldFlowY], [flowRailX, coldFlowY]],
        role: "flow",
        part: "flow-trunk-cold",
        from: coldTopOf(config.cooling_buffer),
        active: supplies(true),
      });
      drawPipe(scene, {
        points: [[returnRailX, coldReturnY], [coldRight, coldReturnY]],
        role: "return",
        part: "return-trunk-cold",
        from: (hass) => { const item = firstOf(true)(hass); return item ? returnOf(item) : coldBottomOf(config.cooling_buffer); },
        to: coldBottomOf(config.cooling_buffer),
        active: supplies(true),
      });
    }
  }
```

Then replace the four `drawSpine` calls of the wide scene with:

```js
  if (cooling) {
    // Two tanks feed the rails (#74): a stretch moves only for a running
    // consumer whose way from its tank's port crosses it.
    drawSpine(scene, {
      x: flowRailX,
      role: "flow",
      part: "flow-spine",
      items: railConsumers,
      at: (item) => item.inletY,
      entries: [
        { y: railFlowY, serves: (item, hass) => !item.drawsCold(hass) },
        { y: coldFlowY, serves: (item, hass) => item.drawsCold(hass) },
      ],
      from: (item, hass) => item.flowSource(hass),
    });
    drawSpine(scene, {
      x: returnRailX,
      role: "return",
      part: "return-spine",
      items: railConsumers,
      at: (item) => item.outletY,
      entries: [
        { y: bufferReturnY, serves: (item, hass) => !item.drawsCold(hass) },
        { y: coldReturnY, serves: (item, hass) => item.drawsCold(hass) },
      ],
      from: (item) => returnOf(item),
      to: (item, hass) => item.returnSink(hass),
    });
  } else {
    …the four existing drawSpine calls, unchanged…
  }
```

And in the consumers' branch pipes (the final `else` branch of `consumers.forEach`), use the consumer's source:

```js
        from: cooling ? (hass) => item.flowSource(hass) : config.buffer ? config.buffer.top : config.heatpump.flow_temp,
        …
        to: cooling ? (hass) => item.returnSink(hass) : config.buffer ? config.buffer.bottom : config.heatpump.return_temp,
```

- [ ] **Step 6: Teach `drawSpine` several entries**

At the top of `drawSpine`:

```js
  if (options.entries) return drawManifold(scene, options);
```

and add after `drawSpine`:

```js
/**
 * A rail with more than one entry (#74): the heating storage and the cooling
 * buffer both feed it, each at its own port. The rail is a manifold - a
 * stretch between two consecutive points, an entry or a branch, carries water
 * only for a consumer whose way from the entry that serves it crosses that
 * stretch, and only while that consumer runs. Its colour is the source side's
 * of the crosser whose branch lies nearest to the stretch, and its dots run
 * the way the water does. `entries` are `{ y, serves(item, hass) }`;
 * `from(item, hass)` and `to(item, hass)` name the two ends' colours, the
 * source first - the tank for a flow, the consumer for a return.
 */
function drawManifold(scene, options) {
  const { x, role, part, segment, items, at, entries, from, to } = options;
  // One consumer's way: from the entry that serves it to its branch.
  const way = (item, hass) => {
    const entry = entries.find((candidate) => candidate.serves(item, hass));
    const end = at(item);
    return entry ? { lo: Math.min(entry.y, end), hi: Math.max(entry.y, end), entryY: entry.y, end } : null;
  };
  const through = (lo, hi) => (hass) =>
    items.map((item) => ({ item, way: way(item, hass) })).filter(({ way }) => way && way.lo <= lo + 0.5 && way.hi >= hi - 0.5);
  const levels = [...new Set([...entries.map((entry) => entry.y), ...items.map(at)])].sort((a, b) => a - b);
  for (let index = 0; index < levels.length - 1; index++) {
    const lo = levels[index];
    const hi = levels[index + 1];
    if (hi - lo < 1) continue;
    const crossing = through(lo, hi);
    const nearest = (hass) =>
      crossing(hass).sort((a, b) => Math.abs(at(a.item) - lo) - Math.abs(at(b.item) - lo))[0];
    const firstRunning = (hass) => crossing(hass).find(({ item }) => item.running(hass));
    drawPipe(scene, {
      points: [[x, lo], [x, hi]],
      role,
      part,
      segment,
      from: (hass) => { const one = nearest(hass); return one ? from(one.item, hass) : null; },
      to: to ? (hass) => { const one = nearest(hass); return one ? to(one.item, hass) : undefined; } : undefined,
      active: (hass) => crossing(hass).some(({ item }) => item.running(hass)),
      // Water runs from the source to the sink: an entry for a flow, the consumer for a return.
      reverse: (hass) => {
        const one = firstRunning(hass);
        return one ? (role === "return" ? one.way.end > one.way.entryY : one.way.entryY > one.way.end) : false;
      },
    });
  }
}
```

- [ ] **Step 7: Let the cooling buffer's bubbles sink**

In the cold tank's drawing (Task 1, Step 7), after `drawn.group.setAttribute("data-part", "cooling-buffer");`:

```js
    scene.add(() => drawn.group.classList.toggle("hpfc-cooling", chargesCold(scene.hass())));
```

In the styles, after `.hpfc-bubbles.hpfc-on circle { animation: hpfc-rise 2.6s ease-out infinite; }`:

```css
/* A cooling buffer charges with cold, which settles: its bubbles sink (#74). */
.hpfc-tank.hpfc-cooling .hpfc-bubbles circle { animation-direction: reverse; }
```

- [ ] **Step 8: Run both tests, then the suite**

Run: `node --test --test-name-pattern="#74" test/card.test.mjs && npm test`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add dist/heatpump-flow-card.js test/card.test.mjs
git commit -m "feat: the rails carry each circuit's water from the tank it draws from (#74)"
```

---

### Task 3: The narrow scene

**Files:**
- Modify: `dist/heatpump-flow-card.js` — `buildNarrowScene` (~7353–7850)
- Test: `test/card.test.mjs` (append)

**Interfaces:**
- Consumes: everything from Tasks 1–2.
- Produces: the same pipe parts and consumer resolvers in the narrow scene.

- [ ] **Step 1: Write the failing test**

```js
test("the narrow scene stacks the cooling buffer under the storage too (#74)", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(
    ({ mount, plant, states }) => {
      const mountCard = (0, eval)(mount);
      const narrow = { ...plant, layout: "narrow" };
      const read = (extra) => {
        const view = mountCard(narrow, { ...states, ...(extra || {}) });
        const out = view.out;
        view.dispose();
        return out;
      };
      return {
        cooling: read({}),
        heating: read({ "binary_sensor.hp_cooling": { state: "off", attributes: {} } }),
        wide: (() => { const view = mountCard(plant, states); const out = view.out; view.dispose(); return out; })(),
      };
    },
    { mount: MOUNT_COOLING_CARD_SOURCE, plant: COOLING_PLANT, states: COOLING_STATES }
  );
  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const F = (list) => list.map((on) => (on ? 1 : 0)).join("");
  const { cooling } = result;
  // One column, the same stack: the heat pump beside both tanks, the storage above the cooling buffer.
  near(cooling.cold.x, cooling.hot.x, "the same column");
  assert.ok(cooling.hot.y + cooling.hot.h < cooling.cold.y, "the storage above");
  assert.ok(cooling.hp.x + cooling.hp.w < cooling.cold.x, "the heat pump to the left");
  assert.ok(cooling.hot.y + cooling.hot.h - 56 - 26 < cooling.hp.y + 130, "the storage's return port above the heat pump's");
  assert.ok(cooling.hp.y + 130 < cooling.cold.y + cooling.cold.h - 56 - 26, "the heat pump's return port above the cooling buffer's");
  assert.ok(cooling.hp.y + cooling.hp.h <= cooling.cold.y + cooling.cold.h + 0.6, "the panel fits the stack");
  near(cooling.coldFlow.end.x, cooling.cold.x, "the cold branch arrives at the buffer");
  assert.ok(result.wide.cold.h > cooling.cold.h, "the column gives the tanks less room than the wide scene");
  assert.equal(F(cooling.flows), "111100", "cooling");
  assert.equal(F(result.heating.flows), "110011", "heating");
  assert.deepEqual(pageErrors, []);
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node --test --test-name-pattern="narrow scene stacks" test/card.test.mjs`
Expected: FAIL — `cooling.cold` is undefined (the narrow scene draws no cooling buffer yet).

- [ ] **Step 3: Stack the tanks in `buildNarrowScene`**

Replace `const bufH = config.buffer ? … : 0;` through `const bufY = combined ? … : hpY + 2;` with:

```js
  const cooling = coolingBuffer(config);
  const coldMin = Math.max(COOLING_MIN, hpHeight - 178);
  let bufH = config.buffer
    ? combined
      ? Math.min(Math.max(hpHeight - 4, combinedMin), Math.max(400, hpHeight - 4))
      : Math.min(hpHeight - 4, G.buffer.max)
    : 0;
  // Two tanks in the column (#74): the cooling buffer as tall as the storage,
  // and at least tall enough for the heat pump's panel to fit the stack.
  let coldH = cooling ? Math.max(bufH, coldMin) : 0;
  const stackH = bufH + (cooling ? G.gapY + coldH : 0);
  const topH = Math.max(hpHeight, stackH);
  const hpX = G.pad;
  const bufY = rowTop + Math.max(0, (topH - stackH) / 2) + (combined ? 2 : 0);
  // The heat pump on the span of both tanks, lowered if need so that its
  // return port sits below the storage's (#74).
  const hpY = cooling
    ? Math.max(rowTop + Math.max(0, (topH - hpHeight) / 2), bufY + bufH - 56 + 12 - 130)
    : rowTop + Math.max(0, (topH - hpHeight) / 2);
  const coldY = cooling ? bufY + bufH + G.gapY : null;
```

(the old `const hpX = G.pad;` and `const hpY = …` lines are replaced by these).

- [ ] **Step 4: Pipes, trunks, manifold and branches in the narrow scene**

Mirror Task 1 Step 7/8 and Task 2 Steps 4–6 in `buildNarrowScene`:

- `chargesCold`/`feedsHeating` after `feedsBuffer`; the hot tank's `charging: feedsHeating`; the cold tank drawn after it with `coldY`, `coldH`, `x: bufX`, `w: G.buffer.w`, and the `hpfc-cooling` updater.
- `stack.forEach` (the consumers): the four `item.*` resolvers from Task 2 Step 4.
- The heat pump's pipes: `mid = hpRight + 30`; the same six pipes with `bufX` for the cold branch's end.
- Trunks: the hot ones as they are but with `active: supplies(false)` and the dynamic `from`; the cold ones from `bufX + G.buffer.w` at `coldFlowY`/`coldReturnY` to `flowRailX`/`returnRailX`.
- The two `drawSpine` calls: when cooling, the two manifold calls from Task 2 Step 5 with `items: stack`; otherwise unchanged.
- The consumers' branch pipes: `from`/`to` as in Task 2 Step 5.

- [ ] **Step 5: Run the tests**

Run: `node --test --test-name-pattern="#74" test/card.test.mjs && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add dist/heatpump-flow-card.js test/card.test.mjs
git commit -m "feat: the narrow scene stacks the cooling buffer too (#74)"
```

---

### Task 4: Editor, diagnostics and change detection

**Files:**
- Modify: `dist/heatpump-flow-card.js` — `EDITOR_TEXTS` (7 blocks, ~9809), `EDITOR_SECTIONS` (~10936), `SECTION_ICONS` (~11009), `_schema` (~11315), `_schemaStamp` (~11143), `_toData` (~11443), `_toConfig` (~11522, ~11597), `collectWatched` (~7084), `buildDiagnosticReport` (~6921, ~6962), `mergePreset` (~6896)
- Test: `test/card.test.mjs` (append)

- [ ] **Step 1: Write the failing test**

```js
test("the editor offers the cooling buffer and keeps it (#74)", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate((plant) => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig(plant);
    editor.hass = window.makeHass("de");
    const data = editor._toData(plant);
    const schema = editor._schema(data, editor._texts);
    const section = schema.find((row) => row.name === "cooling_buffer");
    const toggle = schema.find((row) => row.name === "show_cooling_buffer");
    const circuitRow = schema.find((row) => row.name === "circuit_1").schema.find((row) => row.name === "cooling_pump");
    const roundTrip = editor._toConfig(data);
    const plain = editor._toData({ ...plant, cooling_buffer: undefined });
    const noBuffer = editor._toData({ ...plant, buffer: false });
    const noBufferSchema = editor._schema(noBuffer, editor._texts);
    const noBufferConfig = editor._toConfig(noBuffer);
    return {
      shown: data.show_cooling_buffer,
      sectionTitle: section && section.title,
      fields: section && section.schema.find((row) => row.type === "grid").schema.map((row) => row.name),
      toggle: toggle && { label: editor._texts[toggle.name], description: toggle.description },
      circuitLabel: circuitRow && editor._texts[circuitRow.name],
      roundTrip: roundTrip.cooling_buffer,
      circuit: roundTrip.circuits[0].cooling_pump,
      plain: plain.show_cooling_buffer,
      plainConfig: "cooling_buffer" in editor._toConfig(plain),
      noBuffer: { shown: noBuffer.show_cooling_buffer, section: Boolean(noBufferSchema.find((row) => row.name === "cooling_buffer")), written: "cooling_buffer" in noBufferConfig },
    };
  }, { ...COOLING_PLANT, circuits: [{ ...COOLING_PLANT.circuits[0], cooling_pump: "binary_sensor.circuit_draws_cold" }] });
  assert.equal(result.shown, true);
  assert.equal(result.sectionTitle, "Kühlpuffer");
  assert.deepEqual(result.fields, ["top", "middle", "bottom", "temp", "charging", "pump"]);
  assert.deepEqual(result.toggle, { label: "Kühlpuffer anzeigen", description: "Ein zweiter Tank für Kaltwasser neben dem Heizspeicher: Die Wärmepumpe lädt ihn, während sie kühlt, und ein Heizkreis entnimmt ihm Wasser, während er kühlt." });
  assert.equal(result.circuitLabel, "Entnimmt dem Kühlpuffer");
  assert.deepEqual(result.roundTrip, COOLING_PLANT.cooling_buffer);
  assert.equal(result.circuit, "binary_sensor.circuit_draws_cold");
  assert.equal(result.plain, false);
  assert.equal(result.plainConfig, false, "a card without one does not gain one");
  assert.deepEqual(result.noBuffer, { shown: false, section: false, written: false }, "nothing to stand beside without a storage");
});
```

Add `cooling_pump: "binary_sensor.circuit_draws_cold"` to `COOLING_PLANT.circuits[0]` **after** Task 3's commit (Task 3's routing cases set `mode: undefined` etc. explicitly, so they stay valid), or keep it out of `COOLING_PLANT` and pass it as done above. Keep it out of `COOLING_PLANT`; the test above passes it in.

- [ ] **Step 2: Run it to make sure it fails**

Run: `node --test --test-name-pattern="editor offers the cooling buffer" test/card.test.mjs`
Expected: FAIL — `section` is undefined.

- [ ] **Step 3: Labels, icons, sections**

In each `EDITOR_TEXTS` block, after `buffer_separator_on:`, add:

| lang | `show_cooling_buffer` | `cooling_buffer` | `cooling_buffer_on` | `charging` | `cooling_pump` |
| --- | --- | --- | --- | --- | --- |
| en | Show cooling buffer | Cooling buffer | A second tank for chilled water beside the heating storage: the heat pump charges it while it cools, and a circuit draws from it while it cools too. | Charging (heat pump → cooling buffer) | Draws from the cooling buffer |
| de | Kühlpuffer anzeigen | Kühlpuffer | Ein zweiter Tank für Kaltwasser neben dem Heizspeicher: Die Wärmepumpe lädt ihn, während sie kühlt, und ein Heizkreis entnimmt ihm Wasser, während er kühlt. | Laden (Wärmepumpe → Kühlpuffer) | Entnimmt dem Kühlpuffer |
| fr | Afficher le ballon de froid | Ballon de froid | Un second ballon d'eau glacée à côté du ballon de chauffage : la pompe à chaleur le charge pendant qu'elle refroidit, et un circuit y puise pendant qu'il refroidit aussi. | Charge (pompe à chaleur → ballon de froid) | Puise dans le ballon de froid |
| it | Mostra il puffer di raffreddamento | Puffer di raffreddamento | Un secondo serbatoio di acqua fredda accanto al puffer di riscaldamento: la pompa di calore lo carica mentre raffredda, e un circuito attinge da esso mentre raffredda a sua volta. | Carica (pompa di calore → puffer di raffreddamento) | Attinge dal puffer di raffreddamento |
| nl | Koelbuffervat tonen | Koelbuffervat | Een tweede tank voor koud water naast de verwarmingsbuffer: de warmtepomp laadt hem terwijl ze koelt, en een circuit put uit hem terwijl het ook koelt. | Laden (warmtepomp → koelbuffervat) | Put uit het koelbuffervat |
| pl | Pokaż bufor chłodniczy | Bufor chłodniczy | Drugi zbiornik na schłodzoną wodę obok zasobnika grzewczego: pompa ciepła ładuje go, gdy chłodzi, a obieg pobiera z niego wodę, gdy również chłodzi. | Ładowanie (pompa ciepła → bufor chłodniczy) | Pobiera z bufora chłodniczego |
| cs | Zobrazit chladicí buffer | Chladicí buffer | Druhá nádrž na chlazenou vodu vedle topinné nádrže: tepelné čerpadlo ji nabíjí, když chladí, a okruh z ní čerpá, když také chladí. | Nabíjení (tepelné čerpadlo → chladicí buffer) | Čerpá z chladicího bufferu |

`EDITOR_SECTIONS`: add `cooling_buffer: ["top", "middle", "bottom", "temp", "charging", "pump"],` after `wood_stove`. `SECTION_ICONS`: add `cooling_buffer: "mdi:snowflake",` after `buffer`.

- [ ] **Step 4: Schema, data, config**

`_schema`: in `for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"])`, skip the cooling buffer without a storage and describe its switch:

```js
    for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
      // The cooling buffer stands beside the storage (#74): nothing to show
      // while the storage is switched off.
      if (key === "cooling_buffer" && !data.show_buffer) continue;
      schema.push(
        key === "cooling_buffer"
          ? { name: `show_${key}`, selector: { boolean: {} }, description: texts.cooling_buffer_on }
          : { name: `show_${key}`, selector: { boolean: {} } }
      );
      if (data[`show_${key}`]) { …unchanged… }
    }
```

The circuit's row, inside the circuit schema after the `target_bar` row:

```js
          // Which tank a circuit draws from (#74) - a question only with a cooling buffer.
          ...(data.show_buffer && data.show_cooling_buffer
            ? [{ name: "cooling_pump", selector: entitySelector }]
            : []),
```

`_schemaStamp`: `shows: ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"].map(…)`.

`_toData`: extend the section loop with `"cooling_buffer"`; the switch reads `raw !== undefined && raw !== null && raw !== false` for it (no preset lists it) — i.e. before the loop's assignment add:

```js
    for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
      const raw = config[key];
      data[`show_${key}`] =
        raw === false || raw === null ? false : raw !== undefined ? true : preset.sections.includes(key);
      data[key] = simplify(typeof raw === "object" ? raw : {}, key);
    }
    data.show_cooling_buffer = data.show_cooling_buffer && data.show_buffer;
```

`_toConfig`: add `"cooling_buffer"` to `owned`, and in the section loop:

```js
    for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
      if (!data[`show_${key}`]) {
        // No preset draws a cooling buffer, so its absence needs no word.
        if (key !== "cooling_buffer" && preset.sections.includes(key)) config[key] = false;
        continue;
      }
      config[key] = clean(data[key], key);
    }
```

- [ ] **Step 5: Diagnostics and change detection**

`collectWatched`: add `config.cooling_buffer,` after `config.wood_stove,`. `buildDiagnosticReport`: both lists become `["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]` (the `Sections:` line and the `list(...)` loop), and after the separator line: `if (config.cooling_buffer) lines.push("Cooling buffer: a second tank beside the storage");`. `mergePreset`: add `"cooling_buffer"` to its key list.

- [ ] **Step 6: Run the tests**

Run: `node --test --test-name-pattern="#74" test/card.test.mjs && npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add dist/heatpump-flow-card.js test/card.test.mjs
git commit -m "feat(editor): offer the cooling buffer and a circuit's cold source (#74)"
```

---

### Task 5: Demo layout, overlap check, screenshot

**Files:**
- Modify: `tools/preview-config.js` (append), `tools/demo-hass.js` (append), `tools/check-overlaps.mjs` (~35, ~277), `tools/screenshot.mjs` (~13)

- [ ] **Step 1: Demo states**

Append to `tools/demo-hass.js`:

```js
// A cooling buffer beside a combined storage (#74): the heat pump making hot
// water while the underfloor circuit draws the cold it stored.
for (const [entity, state, attributes] of [
  ["sensor.cold_buffer_top", "16.5", { friendly_name: "Cooling buffer, top", unit_of_measurement: "°C", device_class: "temperature" }],
  ["sensor.cold_buffer_bottom", "18.2", { friendly_name: "Cooling buffer, bottom", unit_of_measurement: "°C", device_class: "temperature" }],
  ["sensor.cooling_circuit_flow", "16.8", { friendly_name: "Flow (cooling circuit)", unit_of_measurement: "°C", device_class: "temperature" }],
  ["sensor.cooling_circuit_return", "19.4", { friendly_name: "Return (cooling circuit)", unit_of_measurement: "°C", device_class: "temperature" }],
]) {
  window.demoStates[entity] = { entity_id: entity, state, attributes };
}
window.demoStates["binary_sensor.cooling_circuit_pump"] = { entity_id: "binary_sensor.cooling_circuit_pump", state: "on", attributes: {} };
```

- [ ] **Step 2: Demo layout**

Append to `tools/preview-config.js`:

```js
// A cooling buffer beside a combined storage (#74): the heat pump makes hot
// water (its active mode says so) while the underfloor circuit draws the cold
// it stored - two routing decisions, taken independently.
window.previewConfigs["cooling-buffer"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "A cooling buffer beside the combined storage",
  heatpump: { ...heatpump, status: "sensor.hp_active_mode" },
  buffer: { ...window.previewConfigs["combined-storage"].buffer, heater: undefined, heater_power: undefined },
  dhw: { ...window.previewConfigs["combined-storage"].dhw, flow_rate: undefined },
  cooling_buffer: { top: "sensor.cold_buffer_top", bottom: "sensor.cold_buffer_bottom" },
  circuits: [
    {
      name: "Underfloor heating",
      type: "underfloor",
      entity: "climate.circuit_cool",
      pump: "binary_sensor.cooling_circuit_pump",
      flow_temp: "sensor.cooling_circuit_flow",
      return_temp: "sensor.cooling_circuit_return",
      room_temp: "sensor.bathroom_temperature",
    },
  ],
};
```

- [ ] **Step 3: Overlap check and screenshot**

`tools/check-overlaps.mjs`: add `"cooling-buffer"` to the `layouts` array, and a narrow variant next to `combined-narrow`:

```js
  // the cooling buffer on the one-column scene, long names all round (#74)
  if (name === "cooling-buffer-narrow") {
    const config = copy(c["cooling-buffer"]);
    config.layout = "narrow";
    config.heatpump = { ...config.heatpump, name: "Kaskadenanlage mit integrierter Hydraulikweiche" };
    config.buffer.name = "Kombispeicher Heizungswasser Süd";
    config.cooling_buffer = { ...config.cooling_buffer, name: "Kältepufferspeicher Nord" };
    return config;
  }
```

add `"cooling-buffer-narrow"` wherever `combined-narrow` is listed, and `tools/screenshot.mjs`: add `"cooling-buffer"` to `layouts`.

- [ ] **Step 4: Run the overlap check**

Run: `npm run check:overlaps`
Expected: no overlaps reported for `cooling-buffer` or `cooling-buffer-narrow`. Fix geometry constants (`COOLING_MIN`, port offsets) if it reports any, then re-run.

- [ ] **Step 5: Screenshot**

Run: `node tools/screenshot.mjs`
Expected: `docs/images/cooling-buffer.png` exists; no console errors.

- [ ] **Step 6: Commit**

```bash
git add tools/preview-config.js tools/demo-hass.js tools/check-overlaps.mjs tools/screenshot.mjs docs/images/cooling-buffer.png
git commit -m "demo: a cooling buffer beside the combined storage (#74)"
```

---

### Task 6: Documentation, example, changelog

**Files:**
- Modify: `README.md`, `README.de.md`, `docs/wiki/Configuration.md`, `docs/wiki/Configuration-de.md`, `CHANGELOG.md`
- Create: `examples/23-cooling-buffer.yaml`

- [ ] **Step 1: Example**

```yaml
# A cooling buffer beside a combined storage (#74): an iDM heat pump with a
# Hygienik combined tank, a fresh-water station, a separate cooling buffer and
# one reversible underfloor circuit. The heat pump charges either tank; the
# circuit draws from either - two decisions the card takes independently.
type: custom:heatpump-flow-card
layout: dhw-dual
heatpump:
  entity: select.system_mode
  status: sensor.active_mode
  state_entity: binary_sensor.kompressor
  flow_temp: sensor.hp_flow_temperature
  return_temp: sensor.hp_return_temperature
buffer:
  name: Combined storage
  combined: true
  top: sensor.storage_tank_temperature
  bottom: sensor.speichersensor_s4_unten
dhw:
  name: Hot water
  type: station
  temp: sensor.dhw_temp_top
  top: sensor.dhw_temp_top
  bottom: sensor.dhw_temp_bottom
cooling_buffer:
  name: Cooling buffer
  top: sensor.cold_storage_temperature
  # the heating/cooling valve's position says where the heat pump's water goes
  charging: binary_sensor.heating_cooling_valve_on_cooling
circuits:
  - name: Underfloor
    type: underfloor
    entity: climate.heating_circuit_a
    pump: binary_sensor.heizkreis_a_pumpe
    # the circuit's own word that it draws from the cooling buffer
    cooling_pump: binary_sensor.heating_circuit_a_cooling
    flow_temp: sensor.heating_circuit_a_flow
    return_temp: sensor.heating_circuit_a_return
```

- [ ] **Step 2: README.md**

In the gallery, after the cooling entry:

```markdown
**A cooling buffer (#74) — a second tank for chilled water beside the combined
storage: the heat pump makes hot water while the underfloor circuit draws the
cold it stored, and nothing flows between the tanks**

![a cooling buffer](docs/images/cooling-buffer.png)
```

In the `Options` table add a row after `wood_stove`:

```markdown
| `cooling_buffer` | object \| `false` | off | A second tank for chilled water beside the `buffer` — see below |
```

After the `dhw` section, a new section:

```markdown
### `cooling_buffer`

`name`, `entity`, `top`, `middle`, `bottom`, `temp`, `charging`, `pump`

A second tank for chilled water beside the heating storage (#74), drawn under
it in both the wide and the narrow scene. The heat pump charges it while it
cools, a circuit draws from it while it cools too — two decisions the card
takes independently, so hot water can be made while a circuit draws stored
cold, with nothing flowing between the tanks. It takes a `buffer`; without one
there is nothing to stand beside.

The layers fill the tank the way the heating storage's do; `temp` is one
reading where no layer is named. Two signals route it, each optional:

* `charging` — a binary sensor that says the heat pump is charging the cooling
  buffer *now*, such as a heating/cooling valve's position. Without it the
  card reads the plant: the heat pump running and cooling. A cooling request
  with the heat pump standing still moves nothing, and without any cooling
  signal the cold path stays inactive for good.
* `pump` — a binary sensor that says the circuits draw from the cooling buffer
  *now*. A circuit's own `cooling_pump` comes first; without either, a running
  circuit that the card already reads as cooling draws cold — a circuit whose
  waves fall should not appear to drink from the hot tank.

Hot water never draws cold. On the rails, a stretch moves only for a running
consumer whose way from its tank crosses it; the pipes take their colour from
the tank a circuit draws from. While the buffer charges, its bubbles sink —
cold settles. See [the example](examples/23-cooling-buffer.yaml).
```

In `circuits[]`'s table add after `pump`:

```markdown
| `cooling_pump` | Binary sensor: this circuit draws from the `cooling_buffer` right now |
```

- [ ] **Step 3: README.de.md**

The same in German: a gallery entry (**Ein Kühlpuffer (#74) — ein zweiter Tank für Kaltwasser neben dem Kombispeicher: …**) with the same image, the options row (`| `cooling_buffer` | object \| `false` | aus | Ein zweiter Tank für Kaltwasser neben dem `buffer` — siehe unten |`), the `### `cooling_buffer`` section and the `cooling_pump` row (`| `cooling_pump` | Binärsensor: Dieser Heizkreis entnimmt gerade dem `cooling_buffer` Wasser |`), translated faithfully from the English.

- [ ] **Step 4: Wiki**

`docs/wiki/Configuration.md` and `Configuration-de.md`: the `cooling_buffer` section and the `cooling_pump` row in the same shape as the buffer and circuit sections there.

- [ ] **Step 5: Changelog**

Under `## [Unreleased]`:

```markdown
### ⚠️ Upgrade notes

- **Existing configurations keep working.** The cooling buffer is drawn only when a card configures it, and nothing else changes on a card that does not.
- **One new optional section.** `cooling_buffer` takes a `buffer` beside it; a circuit's `cooling_pump` and the buffer's `charging` and `pump` are optional signals that say where the water goes.

### ✨ New

- **A cooling buffer beside the heating storage (#74).** A second tank for chilled water, drawn under the storage in the wide and the narrow scene: the heat pump charges it while it cools, a circuit draws from it while it cools too — two decisions taken independently, so hot water can be made while a circuit draws stored cold, with nothing flowing between the tanks. A cooling request alone moves nothing; without any cooling signal the cold path stays inactive.
- **Try it in the [live demo](https://xerolux.github.io/heatpump-flow-card/).** Choose the *cooling buffer* layout: the heat pump makes hot water while the underfloor circuit draws the cold it stored. `examples/23-cooling-buffer.yaml` shows the plant from the issue.
```

- [ ] **Step 6: Verify**

Run: `npm run check:docs && npm run check && npm test`
Expected: `docs ok — v1.30.0, 19 layouts, …`, syntax ok, all tests pass (including the changelog style contract).

- [ ] **Step 7: Commit**

```bash
git add README.md README.de.md docs/wiki/Configuration.md docs/wiki/Configuration-de.md CHANGELOG.md examples/23-cooling-buffer.yaml
git commit -m "docs: the cooling buffer (#74)"
```

---

## Self-Review

**Spec coverage:** Configuration (Task 1 Step 3) ✓ · Routing predicates (Task 1 Step 5, Task 2 Steps 4–6) ✓ · Placement & heat pump centring (Task 1 Step 6, Task 3 Step 3) ✓ · Heat pump's pipes (Task 1 Step 8, Task 3 Step 4) ✓ · Rails as manifold (Task 2 Steps 5–6) ✓ · Cooling buffer drawing & sinking bubbles (Task 1 Step 7, Task 2 Step 7) ✓ · Editor (Task 4) ✓ · Docs & example & changelog & demo (Tasks 5–6) ✓ · Tests: geometry, routing, narrow, editor, unchanged suite ✓.

**Placeholder scan:** none.

**Type consistency:** `coolingBuffer(config)`, `coolingCharge(scene, cfg)`, `circuitDrawsCold(scene, cfg, running, cooling, tank)`, `coldTopOf`/`coldBottomOf`, `COOLING_MIN`, `drawManifold(scene, options)`, pipe parts and `item.drawsCold`/`flowSource`/`returnSink` are named the same in every task.
