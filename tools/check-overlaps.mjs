/*
 * Renders every demo layout - in every language and both themes - plus a few
 * stress configurations, and reports anything that sits on top of anything
 * else. Overlaps are the one drawing bug a screenshot review keeps missing.
 *
 * Atoms: texts, plates (badge, tank pill, chip, status chip, aux plate, hub
 * device), icons (pump, valve, status dot) and heat waves with their travel.
 *
 * Rules:
 *  R1 text on text                          (different owners)
 *  R2 text on a plate, icon or wave         (different owners)
 *  R3 badge on a badge, icon or plate
 *  R4 a chip's text leaves its chip
 *  R5 a text leaves its panel
 *  R6 a node leaves the canvas
 *  R7 a pipe runs through a status chip
 *  R8 a hub route runs through a caption
 *
 * Options, for a quick look while drawing: --layouts=dual,full --langs=de
 * --themes=dark --styles=classic --stress=none
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const preview = `file://${resolve(here, "preview.html")}`;
const candidate = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const arg = (name, fallback) => {
  const hit = process.argv.find((item) => item.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const layouts = [
  "wood-stove", "extras", "dhw-dual", "pv-dual", "circuits", "advanced", "compact", "single",
  "cooling", "dual", "full", "electrics", "energy-flow", "energy-hub", "narrow", "intermediate",
  "dhw-from-heatpump", "dhw-station", "combined-storage", "hydraulic-separator", "cooling-buffer", "timeline", "boiler", "district-heating",
];
// Every language the card speaks: its words are not the same length.
const languages = ["en", "de", "fr", "it", "nl", "pl", "cs"];
const themes = ["light", "dark"];
// The graphic styles: they must not move anything, and this proves it.
const styles = ["classic", "technical", "soft"];
// The stress configurations, each in the languages with the longest words.
const stressLanguages = ["en", "de", "fr", "pl"];

const chosenLayouts = arg("layouts", layouts.join(",")).split(",").filter(Boolean);
const chosenLanguages = arg("langs", languages.join(",")).split(",").filter(Boolean);
const chosenThemes = arg("themes", themes.join(",")).split(",").filter(Boolean);
const chosenStyles = arg("styles", styles.join(",")).split(",").filter(Boolean);
const stressOff = arg("stress", "all") === "none";

/* ---- in the page -------------------------------------------------------- */

/* Everything the check measures on one card with the id "audit-card". */
const detect = () => {
  const card = document.getElementById("audit-card");
  const root = card.shadowRoot;
  const svg = root.querySelector("svg.hpfc-svg");
  if (!svg) return { hits: [`no drawing: ${root.textContent.slice(0, 120)}`] };
  const shown = (node) => {
    let element = node;
    while (element && element !== root) {
      if (element.style && element.style.display === "none") return false;
      element = element.parentNode;
    }
    return true;
  };
  // An owner is the component an atom belongs to: atoms of one owner may touch.
  const owners = new Map();
  const ownerId = (node) => {
    const owner = node.closest(
      ".hpfc-readout, .hpfc-badge, .hpfc-pump, .hpfc-valve, .hpfc-chip, .hpfc-tank-pill, .hpfc-aux, .hpfc-emitter, .hpfc-enode, .hpfc-status-chip"
    );
    if (!owner) return "";
    if (!owners.has(owner)) owners.set(owner, owners.size);
    return owners.get(owner);
  };
  const nodeOf = (atom) => atom.closest(".hpfc-node");
  const panelOf = (atom) => {
    const node = nodeOf(atom);
    return node && node.querySelector(".hpfc-panel") ? node.querySelector(".hpfc-panel") : null;
  };
  const titleOf = (node) => (node && node.querySelector(".hpfc-title") ? node.querySelector(".hpfc-title").textContent : "");
  const describe = (node, kind, rect) => {
    const panel = panelOf(node);
    return {
      kind,
      text: (node.textContent || "").trim().slice(0, 36),
      owner: ownerId(node),
      title: titleOf(panel || nodeOf(node)),
      panel: panel ? panel.getBoundingClientRect() : null,
      rect: rect || node.getBoundingClientRect(),
    };
  };

  const list = [];
  for (const node of root.querySelectorAll("svg text")) {
    if (!(node.textContent || "").trim() || !shown(node)) continue;
    list.push(describe(node, "text"));
  }
  for (const [selector, kind] of [
    [".hpfc-badge rect:not(.hpfc-badge-under)", "badge"],
    [".hpfc-tank-pill rect", "pill"],
    [".hpfc-chip rect", "chip"],
    [".hpfc-status-chip rect", "status chip"],
    [".hpfc-aux-plate", "aux plate"],
    [".hpfc-device-surface", "device plate"],
    [".hpfc-pump-body", "pump"],
    [".hpfc-valve-body", "valve"],
    [".hpfc-diverter-body", "diverter"],
    ["circle.hpfc-status", "status dot"],
  ]) {
    for (const node of root.querySelectorAll(selector)) {
      if (shown(node)) list.push(describe(node, kind));
    }
  }
  // A wave only matters while its emitter runs. It travels: measure its resting
  // place (getBBox ignores the animation) and add the way of hpfc-rise.
  for (const wave of root.querySelectorAll(".hpfc-heatwave")) {
    const emitter = wave.closest(".hpfc-emitter");
    if (!shown(wave) || !emitter || !emitter.classList.contains("hpfc-running")) continue;
    const box = wave.getBBox();
    const matrix = wave.parentNode.getScreenCTM();
    const top = new DOMPoint(box.x - 1, box.y - 9).matrixTransform(matrix);
    const bottom = new DOMPoint(box.x + box.width + 1, box.y + box.height + 7).matrixTransform(matrix);
    list.push(describe(wave, "heat wave", { left: top.x, right: bottom.x, top: top.y, bottom: bottom.y }));
  }

  const overlap = (a, b) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5;
  const say = (atom) => `${atom.kind} "${atom.text || atom.title || atom.owner}"${atom.title ? ` (${atom.title.slice(0, 24)})` : ""}`;
  const hits = [];
  const plate = new Set(["badge", "pill", "chip", "status chip", "aux plate", "device plate"]);
  const icon = new Set(["pump", "valve", "diverter", "status dot", "heat wave"]);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.owner !== "" && a.owner === b.owner) continue;
      if (!overlap(a.rect, b.rect)) continue;
      const text = a.kind === "text" ? a : b.kind === "text" ? b : null;
      const other = text === a ? b : a;
      if (text) {
        if (other.kind === "text") hits.push(`R1 ${say(a)} on ${say(b)}`);
        else if (plate.has(other.kind) || icon.has(other.kind)) hits.push(`R2 ${say(text)} on the ${say(other)}`);
      } else if ((a.kind === "badge" || b.kind === "badge") && a.kind !== "text" && b.kind !== "text") {
        hits.push(`R3 the ${say(a)} on the ${say(b)}`);
      }
    }
  }
  // R4: a chip's text stays inside its chip, clear of its chevron
  for (const chip of root.querySelectorAll(".hpfc-chip")) {
    if (!shown(chip)) continue;
    const rect = chip.querySelector("rect").getBoundingClientRect();
    const text = chip.querySelector("text").getBoundingClientRect();
    const chevron = chip.querySelector(".hpfc-chevron");
    const room = chevron && chevron.style.display !== "none" ? 16 : 0;
    if (text.left < rect.left + 4 || text.right > rect.right - 4 - room || text.top < rect.top || text.bottom > rect.bottom) {
      hits.push(`R4 the text "${chip.querySelector("text").textContent}" leaves its chip`);
    }
  }
  // R5: a text stays inside the panel it is drawn in
  for (const atom of list) {
    if (atom.kind !== "text" || !atom.panel) continue;
    if (atom.rect.left < atom.panel.left + 1.5 || atom.rect.right > atom.panel.right - 1.5) {
      hits.push(`R5 the text "${atom.text}" leaves the panel "${atom.title}"`);
    }
  }
  // R6: every node stays inside the canvas
  const canvas = svg.getBoundingClientRect();
  for (const node of root.querySelectorAll(".hpfc-node, .hpfc-status, .hpfc-badge")) {
    if (!shown(node)) continue;
    const rect = node.getBoundingClientRect();
    if (rect.left < canvas.left - 1 || rect.right > canvas.right + 1 || rect.top < canvas.top - 1 || rect.bottom > canvas.bottom + 1) {
      hits.push(`R6 the node ${node.getAttribute("class")} leaves the canvas (${titleOf(node)})`);
    }
  }
  // R7: no pipe may run through a status chip: the solar circuit drops to its
  // lanes from the far left, right where a row of chips would sit.
  const chips = [...root.querySelectorAll(".hpfc-status-chip")]
    .filter((chip) => shown(chip))
    .map((chip) => chip.querySelector("rect").getBBox());
  for (const pipe of root.querySelectorAll(".hpfc-pipe")) {
    const length = pipe.getTotalLength();
    for (let at = 0; at <= length; at += 2) {
      const point = pipe.getPointAtLength(at);
      if (chips.some((box) => point.x > box.x - 5 && point.x < box.x + box.width + 5 && point.y > box.y - 5 && point.y < box.y + box.height + 5)) {
        hits.push(`R7 a pipe runs through a status chip at ${Math.round(point.x)},${Math.round(point.y)}`);
        break;
      }
    }
  }
  // R8: source routes must not cross the readable captions under the hub nodes.
  for (const route of root.querySelectorAll(".hpfc-hub-route:not(.hpfc-stopped) .hpfc-pipe")) {
    const length = route.getTotalLength();
    const matrix = route.getScreenCTM();
    for (const caption of [...root.querySelectorAll(".hpfc-hub-node .hpfc-label")]) {
      if (!shown(caption)) continue;
      const box = caption.getBoundingClientRect();
      for (let at = 0; at <= length; at += 2) {
        const point = route.getPointAtLength(at).matrixTransform(matrix);
        if (point.x >= box.left - 1 && point.x <= box.right + 1 && point.y >= box.top - 1 && point.y <= box.bottom + 1) {
          hits.push(`R8 a hub route runs through the caption "${caption.textContent}"`);
          break;
        }
      }
    }
  }
  return { hits: [...new Set(hits)] };
};

/* The stress configurations, built from the demo's own. */
const stressConfig = (name) => {
  const c = window.previewConfigs;
  const copy = (value) => JSON.parse(JSON.stringify(value));
  if (name === "long-names") {
    const config = copy(c.full);
    config.heatpump.name = "Kaskadenanlage mit integrierter Hydraulikweiche";
    config.buffer.name = "Speicher Heizungswasser Süd";
    config.dhw.name = "Frischwasserstation im Keller";
    config.pv.name = "Photovoltaikanlage Norddach und Westdach";
    config.pv.battery = { entities: ["sensor.battery_1_soc", "sensor.battery_2_soc"], name: "Batteriespeicher Keller Nordseite" };
    config.solar.name = "Sonneneinfang Dach Süd und West";
    config.circuits = config.circuits.map((circuit, index) => ({
      ...circuit,
      name: index ? "Flächenheizung Erdgeschoss Wohnzimmer Küche" : "Radiatoren Erdgeschoss Wohnzimmer Gäste",
    }));
    return config;
  }
  if (name === "every-readout") {
    const config = copy(c.full);
    Object.assign(config.heatpump, {
      thermal_power: { calculate: true, power: "sensor.hp_power", cop: "sensor.hp_cop" },
      compressor: "sensor.compressor_load",
      aux_heat: "binary_sensor.aux_heat",
      aux_heat_power: "sensor.aux_heat_power",
      ref_discharge_temp: "sensor.hp_ref_discharge_temperature",
      ref_condenser_temp: "sensor.hp_ref_condenser_temperature",
      ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature",
      ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
      ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
      ref_suction_pressure: "sensor.hp_ref_suction_pressure",
      ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
      ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
      ref_superheat: { calculate: true },
      ref_subcooling: { calculate: true },
      status: "sensor.hp_status",
      alarm: "binary_sensor.hp_alarm",
      message: "sensor.hp_message",
      intermediate_flow_temp: "sensor.intermediate_flow_temperature",
      intermediate_return_temp: "sensor.intermediate_return_temperature",
    });
    return config;
  }
  if (name === "seven-circuits") {
    const config = copy(c.compact);
    config.layout = "compact-dual";
    config.dhw = { ...copy(c.full.dhw), mode: "water_heater.dhw", charge: "sensor.dhw_charge" };
    const first = c.circuits.circuits[0];
    config.circuits = "ABCDEFG".split("").map((letter) => ({
      ...copy(first),
      name: `Heating circuit ${letter}`,
      target_temp: letter > "C" ? "climate.circuit_a" : first.target_temp,
      humidity: letter > "D" ? "sensor.bathroom_humidity" : undefined,
    }));
    return config;
  }
  if (name === "bare-circuits") {
    return {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { entity: "switch.heat_pump" },
      buffer: false,
      circuits: [{ type: "underfloor" }, { type: "fancoil" }, { type: "pool" }, { type: "generic" }],
    };
  }
  // hot water from the heat pump itself (#64), in the one-column scene: the
  // panel above the plant with every field set, long names all round
  if (name === "dhw-direct") {
    const config = copy(c["dhw-from-heatpump"]);
    config.layout = "narrow";
    config.heatpump = { ...config.heatpump, name: "Kaskadenanlage mit integrierter Hydraulikweiche" };
    config.buffer.name = "Speicher Heizungswasser Süd";
    config.dhw = {
      ...config.dhw,
      name: "Frischwasserstation im Keller",
      mode: "water_heater.dhw",
      charge: "sensor.dhw_charge",
    };
    return config;
  }
  // a combined storage (#64) with an inner tank, three hot-water layers, an
  // element in each zone and a circulation loop, on the one-column scene,
  // long names all round
  if (name === "combined-narrow") {
    const config = copy(c["combined-storage"]);
    config.layout = "narrow";
    config.heatpump = { ...config.heatpump, name: "Kaskadenanlage mit integrierter Hydraulikweiche" };
    config.buffer.name = "Speicher Heizungswasser Süd";
    config.dhw = {
      ...config.dhw,
      name: "Frischwasserstation im Keller",
      type: "tank_in_tank",
      middle: "sensor.dhw_temperature",
      circulation: "binary_sensor.dhw_circulation_pump",
      heater: { entity: "switch.tank_heater", name: "Booster" },
      heater_power: "sensor.tank_heater_power",
    };
    return config;
  }
  // #81: both primary charging paths and the separate station, with flow
  // and return badges, on the wide and narrow layouts.
  if (name === "combined-valve-wide" || name === "combined-valve-narrow" || name === "combined-valve-cooling") {
    const config = copy(c[name === "combined-valve-cooling" ? "cooling-buffer" : "combined-storage"]);
    config.layout = name === "combined-valve-narrow" ? "narrow" : "full";
    config.pv = false;
    config.solar = false;
    config.dhw.type = "station";
    config.dhw.changeover_valve = "sensor.combined_valve";
    config.dhw.flow_rate = "sensor.dhw_flow_rate";
    config.heatpump.flow_rate = "sensor.hp_flow_rate";
    return config;
  }
  // a cooling buffer under a combined storage (#74) on the one-column scene,
  // with the heat pump cooling into it and long names all round
  if (name === "cooling-buffer-narrow") {
    const config = copy(c["cooling-buffer"]);
    config.layout = "narrow";
    config.heatpump = {
      ...config.heatpump,
      name: "Kaskadenanlage mit integrierter Hydraulikweiche",
      status: "sensor.hp_status_cool",
    };
    config.buffer.name = "Kombispeicher Heizungswasser Süd";
    config.cooling_buffer = { ...config.cooling_buffer, name: "Kältespeicher Nord" };
    return config;
  }
  // #74: full refrigeration panel, auxiliary heater and status chips with a
  // cooling tank lower the heat pump beyond the nominal plant height.
  if (name === "cooling-buffer-full-status") {
    const config = copy(c["cooling-buffer"]);
    config.layout = "full";
    config.pv = false;
    config.solar = false;
    Object.assign(config.heatpump, {
      power: "sensor.hp_power",
      thermal_power: "sensor.hp_thermal_power",
      compressor: "sensor.compressor_load",
      outside_temp: "sensor.outside_temperature",
      aux_heat: "binary_sensor.aux_heat",
      ref_discharge_temp: "sensor.hp_ref_discharge_temperature",
      ref_condenser_temp: "sensor.hp_ref_condenser_temperature",
      ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature",
      ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
      ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
      ref_suction_pressure: "sensor.hp_ref_suction_pressure",
      ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
      ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
      ref_superheat: { calculate: true },
      ref_subcooling: { calculate: true },
      reason: "sensor.hp_status_long",
      cycles_today: "sensor.hp_cycles_today",
    });
    return config;
  }
  // hot water without a tank (#64): a fresh-water station with every field the
  // panel has, on the one-column plant with a buffer, long names all round
  if (name === "dhw-station-everything") {
    const config = copy(c["dhw-station"]);
    config.layout = "narrow";
    config.heatpump = { ...config.heatpump, name: "Kaskadenanlage mit integrierter Hydraulikweiche" };
    config.buffer.name = "Speicher Heizungswasser Süd";
    config.dhw = {
      ...config.dhw,
      name: "Frischwasserstation im Keller",
      mode: "water_heater.dhw",
      charge: "sensor.dhw_charge",
      top: "sensor.dhw_top_temperature",
      bottom: "sensor.dhw_bottom_temperature",
      circulation: "binary_sensor.dhw_circulation_pump",
      heater_power: "sensor.tank_heater_power",
    };
    return config;
  }
  if (name === "dhw-everything") {
    return {
      type: "custom:heatpump-flow-card",
      layout: "narrow",
      heatpump: { power: "sensor.hp_power" },
      buffer: {},
      dhw: { ...copy(c.full.dhw), mode: "water_heater.dhw", charge: "sensor.dhw_charge", temp: "water_heater.dhw" },
      circuits: [copy(c.circuits.circuits[0])],
    };
  }
  if (name === "dhw-layers" || name === "dhw-layers-narrow") {
    // three stratification pills, an element beside them and the circulation
    // pump: in a wide panel, and in the one-column scene, which a buffer
    // widens past the width that draws pills at all
    const narrow = name === "dhw-layers-narrow";
    return {
      type: "custom:heatpump-flow-card",
      layout: narrow ? "narrow" : "single",
      heatpump: { power: "sensor.hp_power" },
      buffer: narrow ? {} : false,
      dhw: {
        ...copy(c.full.dhw),
        top: "sensor.dhw_top_temperature",
        middle: "sensor.dhw_middle_temperature",
        bottom: "sensor.dhw_bottom_temperature",
        circulation: "binary_sensor.dhw_circulation_pump",
        heater: "switch.tank_heater",
        heater_power: "sensor.aux_heat_power",
      },
      circuits: [copy(c.circuits.circuits[0])],
    };
  }
  if (name === "many-rooms" || name === "rooms-narrow") {
    // every thermostat of a storey on one circuit (#60): five rooms under four
    // readouts, the mode chip and the deviation bar on a dense panel - and the
    // eleven rooms on one circuit (#75), one to a line in the one-column scene
    const rooms = "abcdefghijk".split("").map((letter) => `climate.room_${letter}`);
    if (name === "rooms-narrow") {
      return {
        type: "custom:heatpump-flow-card",
        layout: "narrow",
        heatpump: { power: "sensor.hp_power" },
        buffer: false,
        circuits: [
          {
            type: "underfloor",
            pump: "binary_sensor.circuit_a_pump",
            room_temp: "sensor.bathroom_temperature",
            target_temp: "number.room_setpoint",
            target_bar: true,
            rooms,
          },
        ],
      };
    }
    const config = copy(c.compact);
    const first = config.circuits[0];
    first.target_bar = true;
    // A plain sensor has no dot: the last room makes a line's widths differ.
    first.rooms = [...rooms.slice(0, 10), "sensor.room_temperature"];
    return config;
  }
  // the fullest bus there can be: six of its own nodes and four custom consumers
  const config = copy(c.electrics);
  config.pv = {
    ...config.pv,
    battery_power: "sensor.battery_power",
    grid_power: "sensor.grid_power",
    house: "sensor.house_power",
    wallbox: "sensor.wallbox_power",
    flow_threshold: 25,
    consumers: "ABCD".split("").map((letter) => `sensor.node_${letter}`),
  };
  return config;
};
const STRESS = [
  "long-names",
  "every-readout",
  "seven-circuits",
  "bare-circuits",
  "dhw-everything",
  "dhw-layers",
  "dhw-layers-narrow",
  "dhw-direct",
  "combined-narrow",
  "combined-valve-wide",
  "combined-valve-narrow",
  "combined-valve-cooling",
  "cooling-buffer-narrow",
  "cooling-buffer-full-status",
  "dhw-station-everything",
  "full-bus",
  "many-rooms",
  "rooms-narrow",
];

/* Readings the stress configurations name that the demo does not have. */
const STRESS_STATES = {
  "sensor.combined_valve": { state: "Heizen", attributes: {} },
  "sensor.dhw_flow_rate": { state: "8.5", attributes: { unit_of_measurement: "l/min" } },
  "sensor.hp_flow_rate": { state: "18.5", attributes: { unit_of_measurement: "l/min" } },
  "sensor.dhw_charge": { state: "64", attributes: { unit_of_measurement: "%" } },
  "sensor.dhw_middle_temperature": { state: "46", attributes: { unit_of_measurement: "°C" } },
  "switch.tank_heater": { state: "on", attributes: {} },
  "sensor.bathroom_humidity": { state: "47", attributes: { unit_of_measurement: "%" } },
  "sensor.hp_status_long": { state: "Heizen mit Übergabe über den Speicher", attributes: {} },
  "sensor.room_temperature": { state: "21.37", attributes: { unit_of_measurement: "°C" } },
  ...Object.fromEntries(
    "ABCD".split("").map((letter) => [
      `sensor.node_${letter}`,
      { state: "400", attributes: { unit_of_measurement: "W", device_class: "power" } },
    ])
  ),
  // the rooms of a storey: long names, alternating demand, the last one unreadable
  ...Object.fromEntries(
    [
      "Woonkamer",
      "Badkamer",
      "Kinderkamer boven",
      "Slaapkamer",
      "Logeerkamer",
      "Werkkamer",
      "Berdkamer",
      "Gastenkamer",
      "Room 9",
      "Room 10",
      "Room 11",
    ].map((friendly_name, index) => [
      `climate.room_${"abcdefghijk"[index]}`,
      {
        state: index === 10 ? "unavailable" : index % 2 ? "heat" : "off",
        attributes: {
          friendly_name,
          hvac_modes: ["off", "heat"],
          hvac_action: index % 2 ? "heating" : "idle",
          current_temperature: 18.4 + index,
          temperature: 20,
        },
      },
    ])
  ),
};

/* ---- the run ------------------------------------------------------------ */

const browser = await chromium.launch(existsSync(candidate) ? { executablePath: candidate } : {});
const problems = [];
let renders = 0;

const check = async (page, where) => {
  const { hits } = await page.evaluate(detect);
  for (const hit of hits) problems.push(`${where}: ${hit}`);
  renders += 1;
};
const mount = async (page, config) => {
  await page.evaluate(
    ({ config, states }) => {
      const old = document.getElementById("audit-card");
      if (old) old.remove();
      const card = document.createElement("heatpump-flow-card");
      card.id = "audit-card";
      card.setConfig(config);
      const hass = window.makeHass();
      hass.states = { ...hass.states };
      for (const [entity, state] of Object.entries(states)) {
        hass.states[entity] = { entity_id: entity, ...state };
      }
      document.body.appendChild(card);
      card.hass = hass;
    },
    { config, states: STRESS_STATES }
  );
  await page.waitForTimeout(250);
};

for (const theme of chosenThemes) {
  for (const lang of chosenLanguages) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const layout of chosenLayouts) {
      for (const style of chosenStyles) {
        errors.length = 0;
        await page.goto(`${preview}?layout=${layout}&theme=${theme}&lang=${lang}${style === "classic" ? "" : `&style=${style}`}`);
        await page.waitForTimeout(250);
        await page.evaluate((name) => document.getElementById(`card-${name}`).setAttribute("id", "audit-card"), layout);
        await check(page, `${layout} (${lang}, ${theme}${style === "classic" ? "" : `, ${style}`})`);
        for (const error of errors) problems.push(`${layout} (${lang}, ${theme}, ${style}): page error: ${error}`);
      }
    }
    if (theme === "light" && !stressOff && stressLanguages.includes(lang)) {
      await page.goto(`${preview}?layout=full&theme=${theme}&lang=${lang}`);
      await page.waitForTimeout(250);
      for (const name of STRESS) {
        errors.length = 0;
        const config = await page.evaluate(stressConfig, name);
        await mount(page, config);
        await check(page, `stress "${name}" (${lang})`);
        for (const error of errors) problems.push(`stress "${name}" (${lang}): page error: ${error}`);
      }
    }
    await page.close();
  }
}

await browser.close();

if (problems.length) {
  console.error(`${problems.length} problem(s) in ${renders} renders:`);
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
const stressNote = stressOff
  ? ""
  : `, plus ${STRESS.length} stress configurations \u00d7 ${stressLanguages.length} languages`;
console.log(
  `no overlapping labels in ${chosenLayouts.length} layouts \u00d7 ${chosenLanguages.length} languages \u00d7 ${chosenThemes.length} themes${stressNote} (${renders} renders)`
);
