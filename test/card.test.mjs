import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { existsSync } from "node:fs";

/** Uses the pre-installed Chromium when there is one, otherwise Playwright's own. */
function launchOptions() {
  const candidate = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
  return candidate && existsSync(candidate) ? { executablePath: candidate } : {};
}


const here = dirname(fileURLToPath(import.meta.url));
const previewUrl = `file://${resolve(here, "..", "tools", "preview.html")}`;

let browser;
let page;
const pageErrors = [];

before(async () => {
  browser = await chromium.launch(launchOptions());
  page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });
  await page.goto(`${previewUrl}?layout=full`);
  await page.waitForSelector("heatpump-flow-card");
});

after(async () => {
  await browser.close();
});

test("pump feedback stays independent of mixer drive commands with consistent localized labels", async () => {
  for (const lang of ["de", "en"]) {
    for (const mixer of ["Aus", "Auf", "Zu", "unavailable", "unknown", "64"]) {
      const result = await page.evaluate(({ lang, mixer }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card", layout: "dual",
          heatpump: { state_entity: "binary_sensor.compressor", status: "sensor.hp_status" },
          dhw: { temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump" },
          circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", valve: "sensor.circuit_a_mixer" }],
        });
        document.body.appendChild(card);
        const hass = window.makeHass(lang);
        hass.states = { ...hass.states,
          "sensor.hp_status": { state: "Heating", attributes: {} },
          "binary_sensor.circuit_a_pump": { state: "on", attributes: {} },
          "binary_sensor.dhw_pump": { state: "off", attributes: { device_class: "running" } },
          "sensor.circuit_a_mixer": { state: mixer, attributes: mixer === "64" ? { unit_of_measurement: "%" } : {} },
        };
        // HA may localize running-class binary sensors as "Außer Betrieb".
        const format = hass.formatEntityState;
        hass.formatEntityState = (st) => st.state === "off" ? "Außer Betrieb" : format(st);
        card.hass = hass;
        const root = card.shadowRoot;
        const read = () => ({
          status: root.querySelector(".hpfc-heatpump .hpfc-chip text").textContent,
          pump: root.querySelector(".hpfc-circuit .hpfc-component-state").textContent,
          mixer: root.querySelector(".hpfc-valve .hpfc-component-state").textContent,
          moving: root.querySelector(".hpfc-valve").classList.contains("hpfc-running"),
          running: root.querySelector(".hpfc-circuit").classList.contains("hpfc-running"),
          waves: root.querySelectorAll(".hpfc-emitter-underfloor .hpfc-heatwave").length,
          waveAnimation: getComputedStyle(root.querySelector(".hpfc-emitter-underfloor .hpfc-heatwave")).animationName,
          dhw: [...root.querySelectorAll(".hpfc-dhw .hpfc-readout .hpfc-value")].at(-1).textContent,
        });
        const initial = read();
        for (const state of ["off", "unavailable", "unknown"]) {
          hass.states = { ...hass.states, "binary_sensor.circuit_a_pump": { state, attributes: {} } };
          card.hass = { ...hass };
          initial[state] = read();
        }
        card.remove();
        return initial;
      }, { lang, mixer });
      const labels = lang === "de" ? ["Hält", "Öffnet", "Schließt"] : ["Holding", "Opening", "Closing"];
      assert.equal(result.pump, lang === "de" ? "Ein" : "On");
      assert.equal(result.status, lang === "de" ? "Heizen" : "Heating");
      assert.equal(result.dhw, lang === "de" ? "Aus" : "Off");
      assert.equal(result.mixer.replace(/\s/g, ""), mixer === "64" ? "64%" : labels[["Aus", "Auf", "Zu"].indexOf(mixer)] || "–");
      assert.equal(result.moving, ["Auf", "Zu", "64"].includes(mixer));
      assert.equal(result.running, true);
      assert.equal(result.waves, 3);
      assert.equal(result.waveAnimation, "hpfc-rise");
      assert.equal(result.off.pump, lang === "de" ? "Aus" : "Off");
      assert.equal(result.off.running, false);
      assert.equal(result.off.waveAnimation, "none");
      for (const state of ["unavailable", "unknown"]) {
        assert.equal(result[state].pump, "–");
        assert.equal(result[state].running, false);
        assert.equal(result[state].waveAnimation, "none");
      }
    }
  }
});

test("renders every layout without errors", async () => {
  for (const layout of ["compact", "single", "dual", "full"]) {
    await page.goto(`${previewUrl}?layout=${layout}`);
    const boxes = await page.evaluate((name) => {
      const card = document.getElementById(`card-${name}`);
      const svg = card.shadowRoot.querySelector("svg");
      return {
        viewBox: svg.getAttribute("viewBox"),
        panels: svg.querySelectorAll(".hpfc-panel").length,
        pipes: svg.querySelectorAll(".hpfc-pipe").length,
      };
    }, layout);
    assert.ok(boxes.panels > 0, `${layout} draws panels`);
    assert.ok(boxes.pipes > 3, `${layout} draws pipes`);
    assert.match(boxes.viewBox, /^0 0 \d+ \d+$/);
  }
  assert.deepEqual(pageErrors, []);
});

test("loading the card resource twice is safe and idempotent", async () => {
  const result = await page.evaluate(async () => {
    const countCards = () =>
      window.customCards.filter((card) => card.type === "heatpump-flow-card").length;
    const before = countCards();
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL(`../dist/heatpump-flow-card.js?reload=${Date.now()}`, location.href).href;
      script.onload = resolve;
      script.onerror = () => reject(new Error("second card resource load failed"));
      document.head.appendChild(script);
    });
    return {
      before,
      after: countCards(),
      cardDefined: Boolean(customElements.get("heatpump-flow-card")),
      editorDefined: Boolean(customElements.get("heatpump-flow-card-editor")),
    };
  });
  assert.deepEqual(result, {
    before: 1,
    after: 1,
    cardDefined: true,
    editorDefined: true,
  });
  assert.deepEqual(pageErrors, []);
});

test("tapping the heat pump toggles its entity", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  await page.evaluate(() => {
    window.serviceCalls = [];
    document.getElementById("card-dual").shadowRoot.querySelector(".hpfc-heatpump").dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
  });
  const calls = await page.evaluate(() => window.serviceCalls);
  assert.deepEqual(calls, [
    { domain: "homeassistant", service: "toggle", data: { entity_id: "switch.heat_pump" } },
  ]);
});

test("tapping a value opens more-info for that entity", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const entities = await page.evaluate(() => {
    window.moreInfo = [];
    const svg = document.getElementById("card-dual").shadowRoot;
    svg.querySelectorAll(".hpfc-readout")[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    svg.querySelector(".hpfc-badge").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return window.moreInfo;
  });
  assert.deepEqual(entities, ["sensor.hp_power", "sensor.hp_flow_temperature"]);
});

test("idle circuits are dimmed and start flowing when the pump turns on", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const before = await page.evaluate(() => {
    const root = document.getElementById("card-dual").shadowRoot;
    return root.querySelectorAll(".hpfc-circuit")[1].classList.contains("hpfc-running");
  });
  assert.equal(before, false);

  const after = await page.evaluate(() => {
    const card = document.getElementById("card-dual");
    window.demoStates["binary_sensor.circuit_b_pump"] = {
      entity_id: "binary_sensor.circuit_b_pump",
      state: "on",
      attributes: {},
    };
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    return {
      running: root.querySelectorAll(".hpfc-circuit")[1].classList.contains("hpfc-running"),
      idlePipes: root.querySelectorAll(".hpfc-pipe-group.hpfc-idle").length,
    };
  });
  assert.equal(after.running, true);
  assert.equal(after.idlePipes, 0);
});

test("pipes are coloured from the temperatures they carry", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const colours = await page.evaluate(() => {
    const root = document.getElementById("card-dual").shadowRoot;
    const gradient = root.querySelectorAll("linearGradient")[0];
    return [
      gradient.children[0].getAttribute("stop-color"),
      gradient.children[1].getAttribute("stop-color"),
    ];
  });
  assert.notEqual(colours[0], colours[1], "flow and return end of the pipe differ");
  assert.match(colours[0], /^rgb\(/);
});

test("works without a buffer tank and without circuits", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      buffer: false,
      heatpump: { entity: "switch.heat_pump", flow_temp: "sensor.hp_flow_temperature" },
      circuits: [{ type: "fancoil", pump: "binary_sensor.circuit_a_pump" }],
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const svg = card.shadowRoot.querySelector("svg");
    return { tanks: svg.querySelectorAll(".hpfc-tank").length, pipes: svg.querySelectorAll(".hpfc-pipe").length };
  });
  assert.equal(result.tanks, 0);
  assert.ok(result.pipes >= 4);
});

test("an explicit empty circuit list stays empty in the card and editor", async () => {
  const result = await page.evaluate(() => {
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      circuits: [],
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig(config);
    card.hass = window.makeHass("en");
    document.body.appendChild(card);

    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig(config);
    const data = editor._toData(config);
    const roundTrip = editor._toConfig(data);
    return {
      rendered: card.shadowRoot.querySelectorAll(".hpfc-circuit").length,
      count: data.circuit_count,
      roundTrip: roundTrip.circuits,
    };
  });
  assert.equal(result.rendered, 0);
  assert.equal(result.count, 0);
  assert.deepEqual(result.roundTrip, []);
});

test("the editor round-trips a configuration", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      heatpump: {
        entity: "switch.heat_pump",
        power: { entity: "sensor.hp_power", decimals: 2 },
        thermal_power: "sensor.hp_thermal_power",
        alarm: "binary_sensor.hp_alarm",
        message: "sensor.hp_message",
        reason: "sensor.hp_reason",
        smart_grid: "sensor.hp_smart_grid",
        cycles_today: "sensor.hp_cycles_today",
        defrosts_today: "sensor.hp_defrosts_today",
      },
      pv: { power: "sensor.pv_power", house: { calculate: true, name: "Residual house" } },
      circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump" }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const hpFields = schema
      .find((row) => row.name === "heatpump")
      .schema.flatMap((row) => (row.type === "grid" ? row.schema.map((f) => f.name) : [row.name]));
    return { data, roundTrip: editor._toConfig(data), hpFields };
  });
  assert.equal(result.data.layout, "full");
  assert.equal(result.data.show_pv, true);
  assert.equal(result.data.circuit_count, 1);
  // object style options are preserved even though the form only shows entity ids
  assert.deepEqual(result.roundTrip.heatpump.power, { entity: "sensor.hp_power", decimals: 2 });
  const roundTripFields = {
    thermal_power: "sensor.hp_thermal_power",
    alarm: "binary_sensor.hp_alarm",
    message: "sensor.hp_message",
    reason: "sensor.hp_reason",
    smart_grid: "sensor.hp_smart_grid",
    cycles_today: "sensor.hp_cycles_today",
    defrosts_today: "sensor.hp_defrosts_today",
  };
  for (const [field, value] of Object.entries(roundTripFields)) {
    assert.ok(result.hpFields.includes(field), `heat pump editor is missing ${field}`);
    assert.equal(result.roundTrip.heatpump[field], value);
  }
  assert.equal(result.roundTrip.circuits[0].type, "underfloor");
  assert.equal(result.roundTrip.pv.power, "sensor.pv_power");
  assert.deepEqual(result.roundTrip.pv.house, { calculate: true, name: "Residual house" });
});

test("the editor keeps tank element and circuit humidity fields", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      dhw: {
        flow_rate: "sensor.dhw_flow_rate",
        heater: "switch.dhw_element",
        heater_power: { entity: "sensor.dhw_element_power", decimals: 0 },
        heater_temp: "sensor.dhw_element_temperature",
        heater_mode: "select.dhw_element_mode",
      },
      circuits: [{ type: "underfloor", humidity: "sensor.living_room_humidity" }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const names = (section) =>
      section.schema.flatMap((row) =>
        row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]
      );
    return {
      dhwFields: names(schema.find((row) => row.name === "dhw")),
      circuitFields: names(schema.find((row) => row.name === "circuit_1")),
      roundTrip: editor._toConfig(data),
    };
  });
  for (const field of ["heater", "heater_power", "heater_temp", "heater_mode"]) {
    assert.ok(result.dhwFields.includes(field), `domestic hot water editor is missing ${field}`);
  }
  assert.ok(result.dhwFields.includes("flow_rate"), "domestic hot water editor is missing flow_rate");
  assert.ok(result.circuitFields.includes("humidity"));
  assert.equal(result.roundTrip.dhw.heater, "switch.dhw_element");
  assert.deepEqual(result.roundTrip.dhw.heater_power, {
    entity: "sensor.dhw_element_power",
    decimals: 0,
  });
  assert.equal(result.roundTrip.circuits[0].humidity, "sensor.living_room_humidity");
});

test("a section switched off in the editor stays off", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig({ type: "custom:heatpump-flow-card", layout: "dual" });
    const data = editor._toData({ type: "custom:heatpump-flow-card", layout: "dual" });
    data.show_buffer = false;
    return editor._toConfig(data);
  });
  assert.equal(result.buffer, false);
});

test("tapping the operating mode offers the modes of a select entity", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const popup = await page.evaluate(() => {
    const root = document.getElementById("card-full").shadowRoot;
    root.querySelector(".hpfc-heatpump .hpfc-chip").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const pop = root.querySelector(".hpfc-pop");
    return {
      title: pop.querySelector(".hpfc-pop-title").textContent,
      options: [...pop.querySelectorAll(".hpfc-pop-options button")].map((b) => b.textContent),
      active: pop.querySelector(".hpfc-pop-options button.hpfc-on").textContent,
      hasStepper: Boolean(pop.querySelector(".hpfc-pop-step")),
    };
  });
  assert.equal(popup.title, "System mode");
  assert.deepEqual(popup.options, [
    "Standby",
    "Automatic",
    "Away",
    "Hot water only",
    "Heating/cooling only",
  ]);
  assert.equal(popup.active, "Automatic");
  assert.equal(popup.hasStepper, false);

  const calls = await page.evaluate(() => {
    window.serviceCalls = [];
    const root = document.getElementById("card-full").shadowRoot;
    [...root.querySelectorAll(".hpfc-pop-options button")]
      .find((b) => b.textContent === "Hot water only")
      .click();
    return window.serviceCalls;
  });
  assert.deepEqual(calls, [
    {
      domain: "select",
      service: "select_option",
      data: { entity_id: "select.system_mode", option: "Hot water only" },
    },
  ]);
});

test("a setpoint can be nudged straight from the card", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    const root = document.getElementById("card-full").shadowRoot;
    const readouts = [...root.querySelectorAll(".hpfc-dhw .hpfc-readout")];
    const target = readouts[1]; // Ist | Soll | Pumpe
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const pop = root.querySelector(".hpfc-pop");
    const initialValue = pop.querySelector(".hpfc-pop-value").textContent;
    const buttons = pop.querySelectorAll(".hpfc-pop-step button");
    buttons[1].click(); // +
    buttons[1].click(); // + again, before Home Assistant reports the new state
    buttons[0].click(); // − from the optimistic value
    const currentValue = pop.querySelector(".hpfc-pop-value").textContent;
    return { initialValue, currentValue, calls: window.serviceCalls };
  });
  assert.equal(result.initialValue, "55.0 °C");
  assert.equal(result.currentValue, "55.5 °C");
  assert.deepEqual(result.calls, [
    { domain: "number", service: "set_value", data: { entity_id: "number.dhw_setpoint", value: 55.5 } },
    { domain: "number", service: "set_value", data: { entity_id: "number.dhw_setpoint", value: 56 } },
    { domain: "number", service: "set_value", data: { entity_id: "number.dhw_setpoint", value: 55.5 } },
  ]);
});

test("a setpoint step is aligned to its non-zero minimum", async () => {
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    window.demoStates["number.offset_setpoint"] = {
      entity_id: "number.offset_setpoint",
      state: "5",
      attributes: {
        friendly_name: "Offset setpoint",
        unit_of_measurement: "°C",
        min: 5,
        max: 8,
        step: 0.3,
      },
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dhw",
      dhw: { target_temp: "number.offset_setpoint" },
      circuits: [],
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const root = card.shadowRoot;
    root.querySelectorAll(".hpfc-dhw .hpfc-readout")[1].dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    const pop = root.querySelector(".hpfc-pop");
    pop.querySelectorAll(".hpfc-pop-step button")[1].click();
    return {
      value: pop.querySelector(".hpfc-pop-value").textContent,
      calls: window.serviceCalls,
    };
  });
  assert.equal(result.value, "5.3 °C");
  assert.deepEqual(result.calls, [
    { domain: "number", service: "set_value", data: { entity_id: "number.offset_setpoint", value: 5.3 } },
  ]);
});

test("a button entity is pressed directly, without a popover", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    const root = document.getElementById("card-full").shadowRoot;
    const chips = [...root.querySelectorAll(".hpfc-dhw .hpfc-chip")];
    chips[chips.length - 1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return { calls: window.serviceCalls, pop: Boolean(root.querySelector(".hpfc-pop")) };
  });
  assert.equal(result.pop, false);
  assert.deepEqual(result.calls, [
    { domain: "button", service: "press", data: { entity_id: "button.dhw_boost" } },
  ]);
});

test("a climate circuit offers its hvac modes and its setpoint, translated", async () => {
  await page.goto(`${previewUrl}?layout=full&lang=de`);
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    const root = document.getElementById("card-full").shadowRoot;
    root.querySelector(".hpfc-circuit .hpfc-chip").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const pop = root.querySelector(".hpfc-pop");
    const options = [...pop.querySelectorAll(".hpfc-pop-options button")];
    const value = pop.querySelector(".hpfc-pop-value").textContent;
    options.find((b) => b.textContent === "Kühlen").click();
    return { labels: options.map((b) => b.textContent), value, calls: window.serviceCalls };
  });
  assert.deepEqual(result.labels, ["Aus", "Automatik", "Heizen", "Kühlen"]);
  assert.equal(result.value, "21,5 °C");
  assert.deepEqual(result.calls, [
    { domain: "climate", service: "set_hvac_mode", data: { entity_id: "climate.circuit_a", hvac_mode: "cool" } },
  ]);
});

test("values that can be operated are marked", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const marked = await page.evaluate(() => {
    const root = document.getElementById("card-full").shadowRoot;
    return [...root.querySelectorAll(".hpfc-affordance")].filter(
      (line) => line.style.display !== "none" && Number(line.getAttribute("x2")) > Number(line.getAttribute("x1"))
    ).length;
  });
  assert.ok(marked >= 2, `expected marked values, got ${marked}`);
});

test("controls can be switched off", async () => {
  const result = await page.evaluate(() => {
    window.moreInfo = [];
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      controls: false,
      dhw: { temp: "sensor.dhw_temperature", target_temp: "number.dhw_setpoint" },
      circuits: [{ type: "radiator" }],
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const readouts = [...card.shadowRoot.querySelectorAll(".hpfc-dhw .hpfc-readout")];
    readouts[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return {
      pop: Boolean(card.shadowRoot.querySelector(".hpfc-pop")),
      moreInfo: window.moreInfo,
      affordances: [...card.shadowRoot.querySelectorAll(".hpfc-affordance")].filter(
        (line) => line.style.display !== "none"
      ).length,
    };
  });
  assert.equal(result.pop, false);
  assert.deepEqual(result.moreInfo, ["number.dhw_setpoint"]);
  assert.equal(result.affordances, 0);
});

test("disabled controls never toggle or press entities", async () => {
  const result = await page.evaluate(() => {
    window.moreInfo = [];
    window.serviceCalls = [];
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "full",
      controls: false,
      heatpump: { entity: "switch.heat_pump" },
      dhw: { boost: "button.dhw_boost" },
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const root = card.shadowRoot;
    root.querySelector(".hpfc-heatpump").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    root.querySelector(".hpfc-dhw .hpfc-chip").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return { moreInfo: window.moreInfo, calls: window.serviceCalls };
  });
  assert.deepEqual(result.moreInfo, ["switch.heat_pump", "button.dhw_boost"]);
  assert.deepEqual(result.calls, []);
});

test("draws up to seven heating circuits, A to G", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(() => {
    const types = ["radiator", "underfloor", "radiator", "underfloor", "fancoil", "radiator", "pool"];
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "full",
      pv: false,
      solar: false,
      heatpump: { entity: "switch.heat_pump", flow_temp: "sensor.hp_flow_temperature" },
      buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
      dhw: { temp: "sensor.dhw_temperature" },
      circuits: types.map((type, index) => ({
        name: `Heating circuit ${String.fromCharCode(65 + index)}`,
        type,
        flow_temp: "sensor.circuit_a_flow",
        pump: "binary_sensor.circuit_a_pump",
      })),
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    const names = [...root.querySelectorAll(".hpfc-circuit .hpfc-title")].map((t) => t.textContent);
    return {
      circuits: root.querySelectorAll(".hpfc-circuit").length,
      names,
      // one flow and one return branch per consumer, circuits plus hot water
      branches: root.querySelectorAll(".hpfc-pipe").length,
    };
  });
  assert.equal(result.circuits, 7);
  assert.equal(result.names[3], "Heating circuit D");
  assert.equal(result.names[6], "Heating circuit G");
  assert.ok(result.branches >= 16, `expected a branch per consumer, got ${result.branches}`);
});

test("an eighth circuit is dropped rather than drawn off canvas", async () => {
  const count = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      circuits: Array.from({ length: 9 }, (_, index) => ({ name: `HK ${index}`, type: "radiator" })),
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    return card.shadowRoot.querySelectorAll(".hpfc-circuit").length;
  });
  assert.equal(count, 7);
});

test("every circuit shows its own state - A running does not mean D is", async () => {
  await page.goto(`${previewUrl}?layout=circuits`);
  const state = await page.evaluate(() => {
    const root = document.getElementById("card-circuits").shadowRoot;
    const pipe = (part) => {
      const node = root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
      return node ? !node.classList.contains("hpfc-stopped") : null;
    };
    const panel = (part) => {
      const node = root.querySelector(`.hpfc-circuit[data-part="${part}"]`);
      return node ? node.classList.contains("hpfc-running") : null;
    };
    return {
      flow: [1, 2, 3, 4].map((index) => pipe(`flow-circuit-${index}`)),
      ret: [1, 2, 3, 4].map((index) => pipe(`return-circuit-${index}`)),
      panels: [1, 2, 3, 4].map((index) => panel(`circuit-${index}`)),
      trunk: pipe("flow-trunk"),
      spine: pipe("flow-spine"),
    };
  });
  // A and C are served, B (pump off) and D (mode "Aus") are not
  assert.deepEqual(state.panels, [true, false, true, false]);
  assert.deepEqual(state.flow, [true, false, true, false]);
  assert.deepEqual(state.ret, [true, false, true, false]);
  // the distributor carries water as long as any circuit draws
  assert.equal(state.trunk, true);
  assert.equal(state.spine, true);
});

test("distributor segments flow away from the buffer and return to it independently", async () => {
  const result = await page.evaluate(() => {
    const read = (dhwOn, circuitOn) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dhw-dual",
        heatpump: { state_entity: "binary_sensor.compressor" },
        buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
        dhw: { pump: "binary_sensor.dhw_pump" },
        circuits: [
          { name: "middle", pump: "binary_sensor.middle_pump" },
          { name: "lower", pump: "binary_sensor.lower_pump" },
        ],
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      for (const [entity, on] of [
        ["binary_sensor.compressor", true],
        ["binary_sensor.dhw_pump", dhwOn],
        ["binary_sensor.middle_pump", false],
        ["binary_sensor.lower_pump", circuitOn],
      ]) {
        hass.states[entity] = { entity_id: entity, state: on ? "on" : "off", attributes: {} };
      }
      card.hass = hass;
      const root = card.shadowRoot;
      const segment = (part, name) => {
        const group = root.querySelector(
          `.hpfc-pipe-group[data-part="${part}"][data-segment="${name}"]`
        );
        const path = group.querySelector(".hpfc-dots");
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        return {
          active: !group.classList.contains("hpfc-stopped"),
          startY: Math.round(start.y),
          endY: Math.round(end.y),
          reversed: path.classList.contains("hpfc-dots-reverse"),
        };
      };
      const state = {
        flowUpper: segment("flow-spine", "upper"),
        flowLower: segment("flow-spine", "lower"),
        returnUpper: segment("return-spine", "upper"),
        returnLower: segment("return-spine", "lower"),
      };
      card.remove();
      return state;
    };
    return { upperOnly: read(true, false), lowerOnly: read(false, true) };
  });

  assert.equal(result.upperOnly.flowUpper.active, true);
  assert.equal(result.upperOnly.returnUpper.active, true);
  assert.equal(result.upperOnly.flowLower.active, false);
  assert.equal(result.upperOnly.returnLower.active, false);
  assert.equal(result.lowerOnly.flowUpper.active, false);
  assert.equal(result.lowerOnly.returnUpper.active, false);
  assert.equal(result.lowerOnly.flowLower.active, true);
  assert.equal(result.lowerOnly.returnLower.active, true);

  // Flow leaves the buffer in both directions; return water approaches it.
  assert.ok(result.upperOnly.flowUpper.startY > result.upperOnly.flowUpper.endY);
  assert.ok(result.lowerOnly.flowLower.startY < result.lowerOnly.flowLower.endY);
  assert.ok(result.upperOnly.returnUpper.startY < result.upperOnly.returnUpper.endY);
  assert.ok(result.lowerOnly.returnLower.startY > result.lowerOnly.returnLower.endY);
  for (const segment of Object.values(result.upperOnly)) assert.equal(segment.reversed, false);
});

test("a circuit parked in its off mode stays off while the heat pump runs", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { entity: "switch.heat_pump", state_entity: "binary_sensor.compressor" },
      circuits: [
        { name: "no state source", type: "radiator" },
        { name: "parked", type: "radiator", mode: "select.circuit_d_mode" },
      ],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    return [1, 2].map((index) =>
      root.querySelector(`.hpfc-circuit[data-part="circuit-${index}"]`).classList.contains("hpfc-running")
    );
  });
  // no state source of its own -> follows the heat pump; parked mode -> off
  assert.deepEqual(result, [true, false]);
});

test("every layout preset renders", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const layouts = [
    "compact",
    "compact-dual",
    "single",
    "dual",
    "triple",
    "quad",
    "dhw",
    "dhw-dual",
    "dhw-quad",
    "pv-single",
    "pv-dual",
    "pv-dhw-dual",
    "solar-dual",
    "full",
    "full-quad",
    "direct",
    "direct-dual",
    "direct-dhw",
  ];
  const result = await page.evaluate((names) => {
    const report = {};
    for (const layout of names) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout,
        heatpump: { entity: "switch.heat_pump", flow_temp: "sensor.hp_flow_temperature" },
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const root = card.shadowRoot;
      report[layout] = {
        circuits: root.querySelectorAll(".hpfc-circuit").length,
        tank: root.querySelectorAll(".hpfc-tank").length,
        dhw: root.querySelectorAll(".hpfc-dhw").length,
        pv: root.querySelectorAll(".hpfc-pv").length,
        solar: root.querySelectorAll(".hpfc-solar").length,
        error: Boolean(root.querySelector(".hpfc-error")),
      };
      card.remove();
    }
    return report;
  }, layouts);

  for (const layout of layouts) {
    assert.equal(result[layout].error, false, `${layout} renders`);
    assert.ok(result[layout].circuits >= 1, `${layout} has circuits`);
  }
  assert.equal(result.quad.circuits, 4);
  assert.equal(result["dhw-quad"].circuits, 4);
  assert.equal(result["dhw-dual"].dhw, 1);
  assert.equal(result["dhw-dual"].pv, 0);
  assert.equal(result["dhw-dual"].solar, 0);
  assert.equal(result["pv-dual"].pv, 1);
  assert.equal(result["pv-dual"].solar, 0);
  assert.equal(result["pv-dual"].dhw, 0);
  assert.equal(result["solar-dual"].solar, 1);
  assert.equal(result["solar-dual"].pv, 0);
  // the direct layouts draw no buffer tank at all
  assert.equal(result.direct.tank, 0);
  assert.equal(result["direct-dual"].tank, 0);
  assert.equal(result["direct-dhw"].tank, 1); // the hot water tank, not a buffer
  assert.equal(result.dual.tank, 1);
});

test("the second heat generator shows up when it engages", async () => {
  await page.goto(`${previewUrl}?layout=extras`);
  const state = await page.evaluate(() => {
    const root = document.getElementById("card-extras").shadowRoot;
    const aux = root.querySelector(".hpfc-aux");
    return {
      present: Boolean(aux),
      running: aux.classList.contains("hpfc-on"),
      value: aux.querySelector(".hpfc-value").textContent,
    };
  });
  assert.equal(state.present, true);
  assert.equal(state.running, true);
  assert.equal(state.value, "3,000 W");

  // switch it off and the row goes quiet, without touching anything else
  const after = await page.evaluate(() => {
    const card = document.getElementById("card-extras");
    window.demoStates["binary_sensor.aux_heat"] = {
      entity_id: "binary_sensor.aux_heat",
      state: "off",
      attributes: {},
    };
    card.hass = window.makeHass("en");
    return card.shadowRoot.querySelector(".hpfc-aux").classList.contains("hpfc-on");
  });
  assert.equal(after, false);
});

const REF_CIRCUIT_SENSORS = {
  ref_discharge_temp: ["sensor.hp_ref_discharge", "69.2"],
  ref_condenser_temp: ["sensor.hp_ref_condenser", "52.8"],
  ref_liquid_temp: ["sensor.hp_ref_liquid", "43.2"],
  ref_suction_temp: ["sensor.hp_ref_suction", "30.7"],
};

/** Renders a single card with the given heatpump options and reports its refrigerant circuit. */
function renderRefCircuit(heatpump, sensors = REF_CIRCUIT_SENSORS) {
  return page.evaluate(
    ({ heatpump, sensors }) => {
      for (const [entity, state] of Object.values(sensors)) {
        window.demoStates[entity] = {
          entity_id: entity,
          state,
          attributes: { unit_of_measurement: "°C", device_class: "temperature" },
        };
      }
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "single", heatpump });
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      const hp = card.shadowRoot.querySelector(".hpfc-heatpump");
      const circuit = hp.querySelector(".hpfc-ref-circuit");
      const result = {
        panelHeight: Number(hp.querySelector(".hpfc-panel").getAttribute("height")),
        present: Boolean(circuit),
        readouts: circuit
          ? [...circuit.querySelectorAll(".hpfc-readout")].map((readout) => ({
              label: readout.querySelector(".hpfc-label").textContent,
              value: readout.querySelector(".hpfc-value").textContent,
              unset: readout.classList.contains("hpfc-unset"),
              colored: readout.querySelector(".hpfc-value").style.fill !== "",
            }))
          : [],
        dots: circuit ? circuit.querySelectorAll(".hpfc-ref-dot:not(.hpfc-ref-marker)").length : 0,
        spinners: circuit ? circuit.querySelectorAll(".hpfc-spin").length : 0,
      };
      card.remove();
      return result;
    },
    { heatpump, sensors }
  );
}

const refCircuitFields = Object.fromEntries(
  Object.entries(REF_CIRCUIT_SENSORS).map(([key, [entity]]) => [key, entity])
);

test("the refrigerant circuit lists the four loop temperatures in loop order", async () => {
  const result = await renderRefCircuit({ ...refCircuitFields });
  assert.equal(result.present, true);
  assert.equal(result.readouts.length, 4);
  assert.deepEqual(
    result.readouts.map((readout) => readout.value.replace(",", ".")),
    ["69.2 °C", "52.8 °C", "43.2 °C", "30.7 °C"]
  );
  assert.equal(result.dots, 4, "four numbered dots on the loop");
  assert.equal(result.spinners, 1);
  // refrigerant temperatures run past the card's colour scale, so they stay neutral
  assert.ok(result.readouts.every((readout) => !readout.colored));
});

test("suction gas stays suction coloured up to the compressor", async () => {
  const top = await page.evaluate((heatpump) => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({ type: "custom:heatpump-flow-card", layout: "single", heatpump });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const segments = [...card.shadowRoot.querySelectorAll(".hpfc-ref-loop .hpfc-pipe")].map((path) => {
      const [x0, y0, x1, y1] = path.getAttribute("d").match(/-?[\d.]+/g).map(Number);
      return { x0, y0, x1, y1, stroke: path.getAttribute("stroke") };
    });
    card.remove();
    const leftLeg = segments.filter((s) => s.x0 === s.x1).sort((a, b) => a.x0 - b.x0)[0];
    const topEdge = segments
      .filter((s) => s.y0 === s.y1 && s.y0 === leftLeg.y1)
      .sort((a, b) => a.x0 - b.x0);
    return { leg: leftLeg.stroke, edge: topEdge.map((s) => s.stroke) };
  }, refCircuitFields);
  assert.equal(top.edge[0], top.leg, "the pipe from the corner to the compressor carries suction gas");
  assert.notEqual(top.edge[top.edge.length - 1], top.leg, "after the compressor the gas is hot");
});

test("the refrigerant circuit stands still while the compressor reports zero", async () => {
  const report = (load) =>
    page.evaluate(
      ({ heatpump, load }) => {
        window.demoStates["sensor.compressor_load"].state = load;
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "single",
          heatpump: { ...heatpump, state_entity: "binary_sensor.compressor", compressor: "sensor.compressor_load" },
        });
        card.hass = window.makeHass("en");
        document.body.appendChild(card);
        const root = card.shadowRoot;
        const result = {
          loopStopped: root.querySelector(".hpfc-ref-loop").classList.contains("hpfc-stopped"),
          gear: getComputedStyle(root.querySelector(".hpfc-ref-spin")).animationPlayState,
          fan: getComputedStyle(root.querySelector(".hpfc-fan")).animationPlayState,
        };
        card.remove();
        return result;
      },
      { heatpump: refCircuitFields, load }
    );
  const idle = await report("0");
  assert.equal(idle.loopStopped, true);
  assert.equal(idle.gear, "paused");
  const busy = await report("72");
  assert.equal(busy.loopStopped, false);
  assert.equal(busy.gear, "running");
  // the rest of the card keeps going by the heat pump's own state entity
  assert.equal(idle.fan, "running");
});

test("the refrigerant circuit grows the heat pump panel", async () => {
  const plain = await renderRefCircuit({});
  const withLoop = await renderRefCircuit({ ...refCircuitFields });
  assert.ok(withLoop.panelHeight > plain.panelHeight);
});

test("the refrigerant circuit is absent unless a sensor is configured", async () => {
  const result = await renderRefCircuit({});
  assert.equal(result.present, false);
});

test("the refrigerant circuit can be switched off", async () => {
  const result = await renderRefCircuit({ ...refCircuitFields, ref_circuit: false });
  assert.equal(result.present, false);
  const plain = await renderRefCircuit({});
  assert.equal(result.panelHeight, plain.panelHeight);
});

test("a refrigerant sensor left out leaves its slot empty", async () => {
  const { ref_liquid_temp, ...partial } = refCircuitFields;
  const result = await renderRefCircuit(partial);
  assert.equal(result.present, true);
  assert.equal(result.readouts.length, 4);
  assert.deepEqual(
    result.readouts.map((readout) => readout.unset),
    [false, false, true, false]
  );
});

test("the editor offers the refrigerant circuit switch only once a sensor is set", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const names = (config) => {
      editor.setConfig(config);
      const data = editor._toData(config);
      const section = editor._schema(data, editor._texts).find((row) => row.name === "heatpump");
      return {
        names: section.schema.flatMap((row) =>
          row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]
        ),
        roundTrip: editor._toConfig(data).heatpump,
      };
    };
    return {
      bare: names({ type: "custom:heatpump-flow-card", layout: "dual" }),
      configured: names({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        heatpump: { ref_discharge_temp: "sensor.hp_ref_discharge", ref_circuit: false },
      }),
    };
  });
  for (const field of ["ref_discharge_temp", "ref_condenser_temp", "ref_liquid_temp", "ref_suction_temp"]) {
    assert.ok(result.bare.names.includes(field), `heat pump editor is missing ${field}`);
  }
  assert.equal(result.bare.names.includes("ref_circuit"), false);
  assert.ok(result.configured.names.includes("ref_circuit"));
  assert.deepEqual(result.configured.roundTrip, {
    ref_discharge_temp: "sensor.hp_ref_discharge",
    ref_circuit: false,
  });
});

test("a wood stove plumbs into the buffer alongside the heat pump", async () => {
  await page.goto(`${previewUrl}?layout=wood-stove`);
  const state = await page.evaluate(() => {
    const root = document.getElementById("card-wood-stove").shadowRoot;
    const stove = root.querySelector(".hpfc-woodstove");
    const pipes = root.querySelectorAll(".hpfc-pipe-group");
    return {
      present: Boolean(stove),
      running: stove.classList.contains("hpfc-on"),
      title: stove.querySelector(".hpfc-title").textContent,
      badgeText: Array.from(root.querySelectorAll(".hpfc-badge text")).map((node) => node.textContent),
      pipeCount: pipes.length,
    };
  });
  assert.equal(state.present, true);
  assert.equal(state.running, true);
  assert.equal(state.title, "Wood stove");
  // its own flow/return badges, distinct from the heat pump's
  assert.ok(state.badgeText.some((text) => text.includes("68.4")));
  assert.ok(state.badgeText.some((text) => text.includes("52.1")));
  // heat pump flow+return, wood stove flow+return, buffer->circuit distributor
  // pipes: enough pipe groups to confirm a second, independent pipe pair was
  // actually drawn rather than the wood stove silently sharing the heat
  // pump's.
  assert.ok(state.pipeCount >= 4);

  // switch it off: the panel and its pipes go quiet, the heat pump is untouched
  const after = await page.evaluate(() => {
    const card = document.getElementById("card-wood-stove");
    window.demoStates["binary_sensor.wood_stove"] = {
      entity_id: "binary_sensor.wood_stove",
      state: "off",
      attributes: {},
    };
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    return {
      stoveOn: root.querySelector(".hpfc-woodstove").classList.contains("hpfc-on"),
      heatpumpOn: root.querySelector(".hpfc-heatpump").classList.contains("hpfc-running"),
    };
  });
  assert.equal(after.stoveOn, false);
  assert.equal(after.heatpumpOn, true);
});

test("a defrost cycle is visible on the heat pump", async () => {
  await page.goto(`${previewUrl}?layout=extras`);
  const state = await page.evaluate(() => {
    const root = document.getElementById("card-extras").shadowRoot;
    const hp = root.querySelector(".hpfc-heatpump");
    return {
      defrosting: hp.classList.contains("hpfc-defrost"),
      steam: hp.querySelectorAll(".hpfc-steam path").length,
      chip: hp.querySelector(".hpfc-chip text").textContent,
      chipClass: hp.querySelector(".hpfc-chip").getAttribute("class"),
    };
  });
  assert.equal(state.defrosting, true);
  assert.equal(state.steam, 3);
  assert.equal(state.chip, "Defrost");
  assert.match(state.chipClass, /hpfc-mode-defrost/);

  // back to heating: no vapour, and the chip follows the reported state
  const after = await page.evaluate(() => {
    const card = document.getElementById("card-extras");
    window.demoStates["sensor.hp_status"] = {
      entity_id: "sensor.hp_status",
      state: "heating",
      attributes: {},
    };
    card.hass = window.makeHass("en");
    const hp = card.shadowRoot.querySelector(".hpfc-heatpump");
    return { defrosting: hp.classList.contains("hpfc-defrost"), chip: hp.querySelector(".hpfc-chip text").textContent };
  });
  assert.equal(after.defrosting, false);
  assert.equal(after.chip, "Heating");
});

test("an electric element in the tank is drawn, named and operable", async () => {
  await page.goto(`${previewUrl}?layout=extras`);
  const state = await page.evaluate(() => {
    window.serviceCalls = [];
    const root = document.getElementById("card-extras").shadowRoot;
    const heater = root.querySelector(".hpfc-heater");
    const shown = {
      running: heater.classList.contains("hpfc-on"),
      name: heater.querySelector(".hpfc-heater-name").textContent,
      value: heater.querySelector(".hpfc-heater-value").textContent,
    };
    // it carries a mode, so a tap offers the modes rather than toggling
    heater.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const options = [...root.querySelectorAll(".hpfc-pop-options button")].map((b) => b.textContent);
    root.querySelectorAll(".hpfc-pop-options button")[2].click();
    return { ...shown, options, calls: window.serviceCalls };
  });
  assert.equal(state.running, true);
  assert.equal(state.name, "AC-Thor · Automatic");
  assert.equal(state.value, "2,450 W · 48.6 °C");
  assert.deepEqual(state.options, ["Off", "Automatic", "Boost"]);
  assert.deepEqual(state.calls, [
    {
      domain: "select",
      service: "select_option",
      data: { entity_id: "select.tank_heater_mode", option: "Boost" },
    },
  ]);
});

test("an element without a mode is switched by tapping it", async () => {
  const calls = await page.evaluate(() => {
    window.serviceCalls = [];
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {},
      buffer: {
        top: "sensor.buffer_top",
        bottom: "sensor.buffer_bottom",
        heater: "switch.tank_heater",
        heater_power: "sensor.tank_heater_power",
      },
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    card.shadowRoot.querySelector(".hpfc-heater").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return window.serviceCalls;
  });
  assert.deepEqual(calls, [
    { domain: "homeassistant", service: "toggle", data: { entity_id: "switch.tank_heater" } },
  ]);
});

test("an element with only a power meter is drawn and glows above its threshold", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {},
      buffer: {
        top: "sensor.buffer_top",
        bottom: "sensor.buffer_bottom",
        // no switch, no mode - the AC-Thor's meter is the only feedback
        heater_power: { entity: "sensor.ac_thor_power", threshold: 100 },
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    const read = (watts, unit) => {
      card.hass = {
        ...hass,
        states: {
          ...hass.states,
          "sensor.ac_thor_power": {
            state: String(watts),
            attributes: { unit_of_measurement: unit },
          },
        },
      };
      const heater = card.shadowRoot.querySelector(".hpfc-heater");
      return {
        drawn: Boolean(heater),
        running: heater && heater.classList.contains("hpfc-on"),
        value: heater && heater.querySelector(".hpfc-heater-value").textContent,
      };
    };
    const at1800W = read(1800, "W");
    const at50W = read(50, "W"); // below the threshold: drawn, but not glowing
    const at09kW = read(0.9, "kW"); // a kW meter counts as 900 W
    card.remove();
    return { at1800W, at50W, at09kW };
  });
  assert.deepEqual(result.at1800W, { drawn: true, running: true, value: "1,800 W" });
  assert.deepEqual(result.at50W, { drawn: true, running: false, value: "50 W" });
  assert.deepEqual(result.at09kW, { drawn: true, running: true, value: "0.9 kW" });
});

test("an element in a one-layer tank keeps clear of the lone temperature pill", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {},
      buffer: {
        top: "sensor.buffer_top", // a single layer: its pill sits mid-tank
        heater_power: "sensor.ac_thor_power",
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    card.hass = {
      ...hass,
      states: {
        ...hass.states,
        "sensor.ac_thor_power": { state: "1800", attributes: { unit_of_measurement: "W" } },
      },
    };
    const root = card.shadowRoot;
    const rects = (sel) =>
      [...root.querySelectorAll(sel)].map((el) => el.getBoundingClientRect());
    const overlap = (a, b) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const pills = rects(".hpfc-tank-pill rect");
    const parts = [...rects(".hpfc-heater-rod"), ...rects(".hpfc-heater-name"), ...rects(".hpfc-heater-value")];
    const tank = root.querySelector(".hpfc-tank-outline").getBoundingClientRect();
    const inside = parts.every((r) => r.bottom <= tank.bottom + 1 && r.top >= tank.top - 1);
    card.remove();
    return {
      pills: pills.length,
      elementParts: parts.length,
      collisions: parts.reduce(
        (n, part) => n + pills.filter((pill) => overlap(part, pill)).length,
        0
      ),
      insideTank: inside,
      running: root.querySelector(".hpfc-heater")?.classList.contains("hpfc-on"),
    };
  });
  assert.equal(result.pills, 1, "a single configured layer draws one pill");
  assert.ok(result.elementParts >= 2, "the element is drawn");
  assert.equal(result.collisions, 0, "the element crosses the temperature pill");
  assert.equal(result.insideTank, true, "the element stays inside the tank");
});

test("the hot water litres appear as a badge and run the tank while water is drawn", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dhw",
      heatpump: {},
      buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
      dhw: {
        temp: "sensor.dhw_temperature",
        flow_rate: "sensor.dhw_flow_rate",
      },
      circuits: [{ type: "radiator" }],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    const read = (litres) => {
      card.hass = {
        ...hass,
        states: {
          ...hass.states,
          "sensor.dhw_flow_rate": {
            state: String(litres),
            attributes: { unit_of_measurement: "l/min" },
          },
          // the circulation pump rests while water is drawn from the tap
          "binary_sensor.dhw_pump": { state: "off", attributes: {} },
        },
      };
      const root = card.shadowRoot;
      const badge = root.querySelector('[data-part="dhw-flow"]');
      return {
        badge: Boolean(badge),
        value: badge && badge.querySelector("text").textContent,
        flowing: badge && badge.classList.contains("hpfc-flowing"),
        tankRunning: root.querySelector(".hpfc-dhw").classList.contains("hpfc-running"),
      };
    };
    const drawing = read(7.4);
    const closed = read(0.2); // below the deadband: quiet tank, plain badge
    card.remove();
    return { drawing, closed };
  });
  assert.deepEqual(result.drawing, { badge: true, value: "7.4 l/min", flowing: true, tankRunning: true });
  assert.deepEqual(result.closed, { badge: true, value: "0.2 l/min", flowing: false, tankRunning: false });
});

test("return pipes keep the colour of the water they carry (#48)", async () => {
  const result = await page.evaluate(() => {
    const stopsOf = (root, group) => {
      const id = group
        .querySelector(".hpfc-pipe")
        .getAttribute("stroke")
        .replace(/^url\(#(.+)\)$/, "$1");
      return [...root.querySelectorAll(`#${id} stop`)].map((stop) => stop.getAttribute("stop-color"));
    };
    const draw = (config) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(config);
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const root = card.shadowRoot;
      const trunk = root.querySelector('.hpfc-pipe-group[data-part="return-trunk"]');
      const branch = root.querySelector('.hpfc-pipe-group[data-part="return-dhw"]');
      const out = {
        trunk: trunk ? stopsOf(root, trunk) : null,
        branch: branch ? stopsOf(root, branch) : null,
        stubs: [...root.querySelectorAll(".hpfc-pipe-group:not([data-part])")].map((group) =>
          stopsOf(root, group)
        ),
      };
      card.remove();
      return out;
    };
    const withTank = draw({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { state_entity: "binary_sensor.compressor", return_temp: "sensor.hp_return_temperature" },
      buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
      dhw: { temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump" },
      circuits: [
        { type: "radiator", pump: "binary_sensor.circuit_a_pump", return_temp: "sensor.circuit_a_return" },
      ],
    });
    const direct = draw({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      buffer: false,
      heatpump: { state_entity: "binary_sensor.compressor", return_temp: "sensor.hp_return_temperature" },
      dhw: { temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump" },
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    return { withTank, direct };
  });
  const BLUE = "rgb(59, 130, 246)"; // the cold fallback, never right here
  const warm = (color) => {
    const [r, , b] = color.match(/\d+/g).map(Number);
    return r > b;
  };
  // The hot water tank has no return sensor of its own: its return pipe used
  // to fall back to cold blue, now it carries the tank's 52.4 °C.
  assert.ok(result.withTank.branch, "the hot water return branch is drawn");
  assert.notEqual(result.withTank.branch[0], BLUE);
  assert.ok(warm(result.withTank.branch[0]), `branch starts warm, was ${result.withTank.branch[0]}`);
  // The trunk from the rail back to the tank used to open in cold blue for
  // the same reason: the first consumer coloured it, and hot water had none.
  assert.notEqual(result.withTank.trunk[0], BLUE);
  assert.ok(warm(result.withTank.trunk[0]), `trunk starts warm, was ${result.withTank.trunk[0]}`);
  // Without a buffer the stub to the heat pump reads the return sensor at
  // both ends now - it cannot start colder than the water arriving there.
  assert.equal(result.direct.stubs.length, 2);
  assert.notEqual(result.direct.stubs[1][0], BLUE);
  assert.equal(result.direct.stubs[1][0], result.direct.stubs[1][1], "one water, one colour");
  assert.ok(warm(result.direct.stubs[1][0]), `stub is the return's colour, was ${result.direct.stubs[1][0]}`);
  assert.deepEqual(pageErrors, []);
});

test("hot water shows stratification sensors and its circulation pump (#49)", async () => {
  const result = await page.evaluate(() => {
    const draw = (dhw) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        buffer: false,
        heatpump: { state_entity: "binary_sensor.compressor" },
        dhw,
        circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const root = card.shadowRoot;
      const panel = root.querySelector(".hpfc-dhw");
      // The tank hangs next to the panel, not inside it - without a buffer
      // the hot-water tank is the only one drawn.
      const tank = root.querySelector(".hpfc-tank");
      const viewBox = root.querySelector("svg").getAttribute("viewBox").split(" ").map(Number);
      const pump = panel.querySelector(".hpfc-pump");
      const out = {
        height: viewBox[3],
        pills: [...tank.querySelectorAll(".hpfc-tank-pill text")].map((node) => node.textContent),
        tankWidth: Number(tank.querySelector(".hpfc-tank-fill").getAttribute("width")),
        pumpRunning: pump ? pump.classList.contains("hpfc-running") : null,
        pumpLabels: [...panel.querySelectorAll(".hpfc-component-label")].map((node) => node.textContent),
        pumpStates: [...panel.querySelectorAll(".hpfc-component-state")].map((node) => node.textContent),
      };
      card.remove();
      return out;
    };
    const plain = draw({ temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump" });
    const stratified = draw({
      temp: "sensor.dhw_temperature",
      top: "sensor.dhw_top_temperature",
      bottom: "sensor.dhw_bottom_temperature",
      circulation: "binary_sensor.dhw_circulation_pump",
    });
    return { plain, stratified };
  });
  // Without the new fields the panel keeps its single-temperature look.
  assert.equal(result.plain.pills.length, 0);
  assert.equal(result.plain.tankWidth, 46);
  assert.equal(result.plain.pumpRunning, null);
  // With them the tank widens, stratifies and shows a pill per layer (#49).
  assert.deepEqual(result.stratified.pills, ["54.8 °C", "47.9 °C"]);
  assert.equal(result.stratified.tankWidth, 92);
  // The circulation pump spins while it runs, and the panel grew a row.
  assert.equal(result.stratified.pumpRunning, true);
  assert.deepEqual(result.stratified.pumpLabels, ["Circulation"]);
  assert.deepEqual(result.stratified.pumpStates, ["On"]);
  assert.ok(result.stratified.height > result.plain.height);
  assert.deepEqual(pageErrors, []);
});

test("without a buffer the stub pipes stay still until a consumer draws (#42)", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      buffer: false,
      heatpump: { state_entity: "binary_sensor.compressor" },
      dhw: { temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump" },
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    const read = (pumpA) => {
      card.hass = { ...hass, states: { ...hass.states,
        "binary_sensor.compressor": { state: "on", attributes: {} },
        "binary_sensor.dhw_pump": { state: "off", attributes: {} },
        "binary_sensor.circuit_a_pump": { state: pumpA, attributes: {} },
      }};
      const stubs = [...card.shadowRoot.querySelectorAll(".hpfc-pipe-group:not([data-part])")];
      return {
        stubs: stubs.length,
        stoppedWhileRunning: stubs.every((s) => s.classList.contains("hpfc-stopped")),
      };
    };
    // the burner runs, but every pump in the plant reports off
    const standby = read("off");
    const distributing = read("on");
    card.remove();
    return { standby, distributing };
  });
  assert.equal(result.standby.stubs, 2, "the stubs between heat pump and rails");
  assert.equal(result.standby.stoppedWhileRunning, true, "a generator alone must not move the water");
  assert.equal(result.distributing.stoppedWhileRunning, false, "a drawing consumer makes the stubs flow");
});

test("the thermal output is shown, measured or computed from power times COP", async () => {
  const result = await page.evaluate(() => {
    const read = (thermal) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        heatpump: { power: "sensor.hp_power", cop: "sensor.hp_cop", thermal_power: thermal },
        buffer: { top: "sensor.buffer_top" },
        circuits: [{ type: "radiator" }],
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      card.hass = { ...hass, states: { ...hass.states,
        "sensor.hp_power": { state: "2000", attributes: { unit_of_measurement: "W" } },
        "sensor.hp_cop": { state: "4.3", attributes: {} },
        "sensor.hp_thermal_power": { state: "6.2", attributes: { unit_of_measurement: "kW" } },
      }};
      const labels = [...card.shadowRoot.querySelectorAll(".hpfc-heatpump .hpfc-readout .hpfc-label")].map((t) => t.textContent);
      const values = [...card.shadowRoot.querySelectorAll(".hpfc-heatpump .hpfc-readout .hpfc-value")].map((t) => t.textContent);
      card.remove();
      return { labels, values };
    };
    return {
      metered: read("sensor.hp_thermal_power"),
      computed: read({ calculate: true, power: "sensor.hp_power", cop: "sensor.hp_cop" }),
    };
  });
  assert.deepEqual(result.metered.labels, ["Power", "Heat output", "COP"]);
  assert.deepEqual(result.metered.values, ["2,000 W", "6.2 kW", "4.3"]);
  assert.deepEqual(result.computed.values, ["2,000 W", "8.6 kW", "4.3"]);
});

test("a fault turns the panel red and speaks in the status strip", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        state_entity: "binary_sensor.compressor",
        alarm: "binary_sensor.hp_alarm",
        message: "sensor.hp_message",
        reason: "sensor.hp_reason",
        smart_grid: "sensor.hp_smart_grid",
        cycles_today: "sensor.hp_cycles_today",
        defrosts_today: "sensor.hp_defrosts_today",
      },
      buffer: { top: "sensor.buffer_top" },
      circuits: [{ type: "radiator" }],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    const read = (alarm, message) => {
      card.hass = { ...hass, states: { ...hass.states,
        "binary_sensor.hp_alarm": { state: alarm, attributes: {} },
        "sensor.hp_message": { state: message, attributes: {} },
        "sensor.hp_reason": { state: "Hot water", attributes: {} },
        "sensor.hp_smart_grid": { state: "Yellow", attributes: {} },
        "sensor.hp_cycles_today": { state: "12", attributes: {} },
        "sensor.hp_defrosts_today": { state: "1", attributes: {} },
      }};
      const root = card.shadowRoot;
      const chips = [...root.querySelectorAll(".hpfc-status-chip")].filter((c) => c.style.display !== "none");
      return {
        chips: chips.map((c) => c.querySelector("text").textContent),
        redPanel: root.querySelector(".hpfc-heatpump").classList.contains("hpfc-alarm"),
        redChip: chips[0] ? chips[0].classList.contains("hpfc-alarm-on") : false,
      };
    };
    const quiet = read("off", "000 - No message");
    const fault = read("on", "Error 123 · high pressure");
    card.remove();
    return { quiet, fault };
  });
  assert.deepEqual(result.quiet.chips, ["Reason: Hot water", "SG: Yellow", "Starts today: 12", "Defrosts today: 1"]);
  assert.equal(result.quiet.redPanel, false);
  assert.equal(result.quiet.redChip, false);
  assert.deepEqual(result.fault.chips, [
    "Error 123 · high pressure",
    "Reason: Hot water",
    "SG: Yellow",
    "Starts today: 12",
    "Defrosts today: 1",
  ]);
  assert.equal(result.fault.redPanel, true, "the heat pump panel wears the fault");
  assert.equal(result.fault.redChip, true);
});

test("a cooling plant shows blue falling waves and a cool fan ring", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        state_entity: "binary_sensor.compressor",
        status: "sensor.hp_status_cool",
        flow_temp: "sensor.hp_flow_cool",
        return_temp: "sensor.hp_return_cool",
      },
      buffer: false,
      circuits: [
        // reports what it does: hvac_action "cooling"
        { name: "Underfloor", type: "underfloor", entity: "climate.circuit_cool", flow_temp: "sensor.hp_flow_cool" },
        // follows the plant, runs by its pump
        { name: "Radiators", type: "radiator", pump: "binary_sensor.circuit_a_pump", flow_temp: "sensor.hp_flow_cool" },
      ],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("de");
    const read = (hvacAction, pump) => {
      card.hass = { ...hass, states: { ...hass.states,
        "binary_sensor.compressor": { state: "on", attributes: {} },
        "sensor.hp_status_cool": { state: "cool", attributes: {} },
        "climate.circuit_cool": { state: "cool", attributes: { hvac_action: hvacAction } },
        "binary_sensor.circuit_a_pump": { state: pump, attributes: {} },
      }};
      const root = card.shadowRoot;
      const circuits = [...root.querySelectorAll(".hpfc-circuit")];
      const wave = circuits[0].querySelector(".hpfc-heatwave, .hpfc-wave");
      return {
        hpCooling: root.querySelector(".hpfc-heatpump").classList.contains("hpfc-cooling"),
        hpChip: root.querySelector(".hpfc-heatpump .hpfc-chip text").textContent,
        first: {
          running: circuits[0].classList.contains("hpfc-running"),
          cooling: circuits[0].classList.contains("hpfc-cooling"),
          direction: wave ? getComputedStyle(wave).animationDirection : null,
          color: wave ? getComputedStyle(wave).stroke : null,
        },
        second: {
          running: circuits[1].classList.contains("hpfc-running"),
          cooling: circuits[1].classList.contains("hpfc-cooling"),
        },
        pipeBlue: (() => {
          const stop = root.querySelector("defs linearGradient stop");
          return stop ? getComputedStyle(stop).stopColor : null;
        })(),
      };
    };
    const cooling = read("cooling", "on");
    const idle = read("idle", "on"); // the fancoil parks; the follower still cools
    const off = read("cooling", "off"); // the follower's pump stops: no cooling
    card.remove();
    return { cooling, idle, off };
  });
  assert.equal(result.cooling.hpCooling, true, "the plant reports cooling");
  assert.equal(result.cooling.hpChip, "Kühlen");
  assert.equal(result.cooling.first.running, true);
  assert.equal(result.cooling.first.cooling, true);
  assert.equal(result.cooling.first.direction, "reverse", "the waves fall while cooling");
  assert.ok(result.cooling.first.color.includes("56, 189, 248") || /#38bdf8|rgb/.test(result.cooling.first.color), "the waves turn cool blue");
  assert.equal(result.cooling.second.cooling, true, "a circuit without its own signal follows the plant");
  assert.equal(result.idle.first.cooling, false, "hvac_action idle parks the circuit");
  assert.equal(result.idle.second.cooling, true);
  assert.equal(result.off.second.cooling, false, "a stopped pump means no cooling");
  assert.ok(result.cooling.pipeBlue, "cold water colours the pipes");
});

test("an explicit cooling signal beats the status text", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        state_entity: "binary_sensor.compressor",
        status: "sensor.hp_status",
        cooling: "binary_sensor.hp_cooling",
      },
      buffer: { top: "sensor.buffer_top" },
      circuits: [{ type: "radiator" }],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    const read = (coolingOn) => {
      card.hass = { ...hass, states: { ...hass.states,
        "binary_sensor.compressor": { state: "on", attributes: {} },
        "sensor.hp_status": { state: "Heating", attributes: {} },
        "binary_sensor.hp_cooling": { state: coolingOn ? "on" : "off", attributes: {} },
      }};
      return {
        cooling: card.shadowRoot.querySelector(".hpfc-heatpump").classList.contains("hpfc-cooling"),
        chip: card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-chip text").textContent,
      };
    };
    const out = { on: read(true), off: read(false) };
    card.remove();
    return out;
  });
  assert.deepEqual(result.on, { cooling: true, chip: "Heating" });
  assert.deepEqual(result.off, { cooling: false, chip: "Heating" });
});

test("the solar circuit shows what it sends and what comes back", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const badges = await page.evaluate(() => {
    const root = document.getElementById("card-full").shadowRoot;
    return [...root.querySelectorAll(".hpfc-badge text")].map((t) => t.textContent);
  });
  // heat pump flow and return, its flow rate, then the solar flow and return
  assert.ok(badges.includes("58.2 °C"), `solar flow missing: ${badges.join(", ")}`);
  assert.ok(badges.includes("31 °C"), `solar return missing: ${badges.join(", ")}`);
  assert.ok(badges.includes("18.4 l/min"), `flow rate missing: ${badges.join(", ")}`);
});

test("several entities in one value: powers add up, shares average", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const shown = await page.evaluate(() => {
    const root = document.getElementById("card-full").shadowRoot;
    const readouts = [...root.querySelectorAll(".hpfc-pv .hpfc-readout")];
    return readouts.map((r) => [...r.querySelectorAll("text")].map((t) => t.textContent));
  });
  // 1180 + 980 + 760 + 560 W, and (84 + 78) / 2 % - formatted the way Home
  // Assistant formats a single share
  assert.deepEqual(shown[0], ["Power", "3,480 W"]);
  assert.deepEqual(shown[1], ["Battery", "81 %"]);
});

test("a list of entities can be combined explicitly", async () => {
  const values = await page.evaluate(() => {
    const build = (power) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "pv-single",
        pv: { power },
        heatpump: {},
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const value = card.shadowRoot.querySelector(".hpfc-pv .hpfc-readout .hpfc-value").textContent;
      card.remove();
      return value;
    };
    return {
      sum: build(["sensor.pv_inverter_1", "sensor.pv_inverter_2"]),
      max: build({
        entities: ["sensor.pv_inverter_1", "sensor.pv_inverter_2"],
        combine: "max",
      }),
      named: build({
        entities: ["sensor.pv_inverter_1", "sensor.pv_inverter_2"],
        name: "Roof",
        decimals: 2,
      }),
      missing: build(["sensor.does_not_exist", "sensor.pv_inverter_2"]),
    };
  });
  assert.equal(values.sum, "2,160 W");
  assert.equal(values.max, "1,180 W");
  assert.equal(values.named, "2,160.00 W");
  // an entity that is not there is skipped rather than poisoning the total
  assert.equal(values.missing, "980 W");
});

test("a mode on its own is a setting, not a running circuit", async () => {
  const result = await page.evaluate(() => {
    const read = (heatPumpOn) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { entity: "switch.heat_pump", state_entity: "binary_sensor.compressor" },
        circuits: [{ name: "mode only", type: "underfloor", mode: "select.circuit_a_mode" }],
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states["binary_sensor.compressor"] = {
        entity_id: "binary_sensor.compressor",
        state: heatPumpOn ? "on" : "off",
        attributes: {},
      };
      card.hass = hass;
      const running = card.shadowRoot
        .querySelector('.hpfc-circuit[data-part="circuit-1"]')
        .classList.contains("hpfc-running");
      card.remove();
      return running;
    };
    return { withPump: read(true), withoutPump: read(false) };
  });
  // "Normal" says what it was told to do; the plant says whether it is doing it
  assert.deepEqual(result, { withPump: true, withoutPump: false });
});

test("a tank above its target is not charging", async () => {
  const running = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dhw",
      heatpump: { entity: "switch.heat_pump" },
      dhw: { name: "Hot water", entity: "water_heater.dhw", mode: "water_heater.dhw" },
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const state = card.shadowRoot.querySelector(".hpfc-dhw").classList.contains("hpfc-running");
    card.remove();
    return state;
  });
  // enabled on "heat_pump", but 61.5 °C against a 48 °C target: nothing to do
  assert.equal(running, false);
});

test("photovoltaic power does not flow into a heat pump that is not drawing", async () => {
  const flowing = await page.evaluate(() => {
    const read = (watts) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "pv-single",
        heatpump: { power: "sensor.hp_power" },
        pv: { power: "sensor.pv_power" },
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states["sensor.hp_power"] = {
        entity_id: "sensor.hp_power",
        state: String(watts),
        attributes: { unit_of_measurement: "W" },
      };
      card.hass = hass;
      const node = card.shadowRoot.querySelector(".hpfc-energy");
      const active = !node.classList.contains("hpfc-stopped");
      card.remove();
      return active;
    };
    return { drawing: read(2140), standby: read(0) };
  });
  assert.deepEqual(flowing, { drawing: true, standby: false });
});

test("the surplus goes to the battery and the grid, each the right way round", async () => {
  await page.goto(`${previewUrl}?layout=electrics`);
  const bus = await page.evaluate(() => {
    const root = document.getElementById("card-electrics").shadowRoot;
    const read = (part) => {
      const group = root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
      if (!group) return null;
      return {
        active: !group.classList.contains("hpfc-stopped"),
        towardsBus: group.querySelector(".hpfc-dots").classList.contains("hpfc-dots-reverse"),
      };
    };
    return {
      pv: read("power-pv"),
      battery: read("power-battery"),
      grid: read("power-grid"),
      house: read("power-house"),
      wallbox: read("power-wallbox"),
      heatpump: read("power-heatpump"),
      trunk: read("power-bus"),
    };
  });
  // the roof feeds the bus, the battery and the grid take it off the bus
  assert.deepEqual(bus.pv, { active: true, towardsBus: true });
  assert.deepEqual(bus.battery, { active: true, towardsBus: false });
  assert.deepEqual(bus.grid, { active: true, towardsBus: false });
  assert.deepEqual(bus.house, { active: true, towardsBus: false });
  // nothing is charging and the heat pump is in standby
  assert.equal(bus.wallbox.active, false);
  assert.equal(bus.heatpump.active, false);
  assert.equal(bus.trunk.active, true);
});

test("electrical thresholds use watts and negative one-way nodes stay quiet", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      heatpump: { power: "sensor.hp_kw" },
      pv: {
        power: "sensor.pv_kw",
        grid_power: "sensor.grid_kw",
        wallbox: "sensor.wallbox_kw",
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    for (const [entity, state] of [
      ["sensor.hp_kw", 0.8],
      ["sensor.pv_kw", -0.1],
      ["sensor.grid_kw", -0.6],
      ["sensor.wallbox_kw", -0.5],
    ]) {
      hass.states[entity] = {
        entity_id: entity,
        state: String(state),
        attributes: { unit_of_measurement: "kW", device_class: "power" },
      };
    }
    card.hass = hass;
    const root = card.shadowRoot;
    const branch = (part) => {
      const group = root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
      return {
        active: !group.classList.contains("hpfc-stopped"),
        towardsBus: group.querySelector(".hpfc-dots").classList.contains("hpfc-dots-reverse"),
      };
    };
    const state = {
      heatpumpRunning: root.querySelector(".hpfc-heatpump").classList.contains("hpfc-running"),
      heatpump: branch("power-heatpump"),
      pv: branch("power-pv"),
      grid: branch("power-grid"),
      wallbox: branch("power-wallbox"),
    };
    card.remove();
    return state;
  });

  // 0.8 kW is 800 W, comfortably above both watt-based defaults.
  assert.equal(result.heatpumpRunning, true);
  assert.deepEqual(result.heatpump, { active: true, towardsBus: false });
  // A negative PV or consumer reading is not production or consumption.
  assert.deepEqual(result.pv, { active: false, towardsBus: false });
  assert.deepEqual(result.wallbox, { active: false, towardsBus: false });
  // A negative meter reading is export and therefore runs away from the bus.
  assert.deepEqual(result.grid, { active: true, towardsBus: false });
});

test("house consumption can be calculated from mixed-unit inverter and grid power", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      heatpump: { power: "sensor.hp_power" },
      pv: {
        power: ["sensor.inverter_w", "sensor.inverter_kw"],
        grid_power: { entity: "sensor.meter_w", invert: true },
        wallbox: "sensor.wallbox_kw",
        house: { calculate: true, name: "Residual house", decimals: 0 },
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    for (const [entity, state, unit] of [
      ["sensor.inverter_w", 4000, "W"],
      ["sensor.inverter_kw", 7.3, "kW"],
      ["sensor.meter_w", 9850, "W"],
      ["sensor.wallbox_kw", 0, "kW"],
      ["sensor.hp_power", 0, "W"],
    ]) {
      hass.states[entity] = {
        entity_id: entity,
        state: String(state),
        attributes: { unit_of_measurement: unit, device_class: "power" },
      };
    }
    card.hass = hass;
    const root = card.shadowRoot;
    const house = root.querySelector(".hpfc-enode-house");
    const branch = root.querySelector('.hpfc-pipe-group[data-part="power-house"]');
    const state = {
    // a long name takes two lines on its tile: read it the way it is said
    label: [...house.querySelector(".hpfc-label").querySelectorAll("tspan")]
      .map((span) => span.textContent)
      .join(" "),
    value: house.querySelector(".hpfc-value").textContent,
    active: !branch.classList.contains("hpfc-stopped"),
    towardsBus: branch.querySelector(".hpfc-dots").classList.contains("hpfc-dots-reverse"),
    };
    card.remove();
    return state;
  });

  // 4,000 W + 7.3 kW - 9,850 W export = 1,450 W residual consumption.
  assert.deepEqual(result, {
    label: "Residual house",
    value: "1,450 W",
    active: true,
    towardsBus: false,
  });
});

test("the card can be enlarged to the screen, and comes back", async () => {
  const result = await page.evaluate(async () => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { entity: "switch.heat_pump" },
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");

    const button = card.shadowRoot.querySelector(".hpfc-zoom");
    const stage = card.shadowRoot.querySelector(".hpfc-stage");
    const svg = stage.querySelector("svg");
    const designWidth = svg.viewBox.baseVal.width;

    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const host = document.querySelector(".heatpump-flow-card-zoom");
    const opened = {
      hasLayer: Boolean(host),
      stageMoved: Boolean(host && host.shadowRoot.contains(stage)),
      // never smaller than the size the scheme was drawn at times the floor
      wideEnough: parseFloat(svg.style.width) >= designWidth * 0.75 - 1,
      // and no wider than the screen unless it had to scroll
      sane: parseFloat(svg.style.width) > 0,
    };

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    const closed = {
      layerGone: !document.querySelector(".heatpump-flow-card-zoom"),
      stageBack: card.shadowRoot.querySelector("ha-card").contains(stage),
      widthCleared: svg.style.width === "",
    };
    card.remove();
    return { opened, closed };
  });
  assert.deepEqual(result.opened, {
    hasLayer: true,
    stageMoved: true,
    wideEnough: true,
    sane: true,
  });
  assert.deepEqual(result.closed, { layerGone: true, stageBack: true, widthCleared: true });
});

test("the magnifier can be switched off", async () => {
  const buttons = await page.evaluate(() => {
    const read = (zoom) => {
      const card = document.createElement("heatpump-flow-card");
      const config = {
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { entity: "switch.heat_pump" },
      };
      if (zoom === false) config.zoom = false;
      card.setConfig(config);
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const present = Boolean(card.shadowRoot.querySelector(".hpfc-zoom"));
      card.remove();
      return present;
    };
    return { byDefault: read(undefined), switchedOff: read(false) };
  });
  assert.deepEqual(buttons, { byDefault: true, switchedOff: false });
});

const ALL_LAYOUTS = [
  "compact",
  "compact-dual",
  "single",
  "dual",
  "triple",
  "quad",
  "dhw",
  "dhw-dual",
  "dhw-quad",
  "pv-single",
  "pv-dual",
  "pv-dhw-dual",
  "solar-dual",
  "full",
  "full-quad",
  "direct",
  "direct-dual",
  "direct-dhw",
];

test("every layout gets the magnifier", async () => {
  const missing = await page.evaluate((layouts) => {
    const gone = [];
    for (const layout of layouts) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout,
        heatpump: { entity: "switch.heat_pump" },
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      if (!card.shadowRoot.querySelector(".hpfc-zoom")) gone.push(layout);
      card.remove();
    }
    return gone;
  }, ALL_LAYOUTS);
  assert.deepEqual(missing, []);
});

test("a 4K screen is filled, an 8K one is not blown up further", async () => {
  const measure = async (width, height) => {
    await page.setViewportSize({ width, height });
    return page.evaluate(() => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        heatpump: { entity: "switch.heat_pump" },
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const svg = card.shadowRoot.querySelector("svg");
      const design = svg.viewBox.baseVal.width;
      card.shadowRoot.querySelector(".hpfc-zoom").dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const scale = parseFloat(svg.style.width) / design;
      card.closeZoom();
      card.remove();
      return scale;
    });
  };
  const uhd = await measure(3840, 2160);
  const uhd8k = await measure(7680, 4320);
  await page.setViewportSize({ width: 1200, height: 900 });
  // 4K is filled by scaling up, and the cap keeps 8K from going further
  assert.ok(uhd > 2, `expected a 4K screen to scale past 2x, got ${uhd}`);
  assert.ok(uhd <= 3.001, `expected the cap to hold at 3x, got ${uhd}`);
  assert.ok(Math.abs(uhd8k - 3) < 0.001, `expected 8K to stop at exactly 3x, got ${uhd8k}`);
});

test("an element that is merely enabled does not read as heating", async () => {
  const captions = await page.evaluate(() => {
    const read = (switchState) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { entity: "switch.heat_pump" },
        buffer: {
          top: "sensor.buffer_top",
          heater: { entity: "sensor.tank_heater_power", name: "AC-Thor", threshold: 20 },
          heater_power: "sensor.tank_heater_power",
          heater_mode: "switch.tank_heater_enable",
        },
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states["sensor.tank_heater_power"] = {
        entity_id: "sensor.tank_heater_power",
        state: "0",
        attributes: { unit_of_measurement: "W", device_class: "power" },
      };
      hass.states["switch.tank_heater_enable"] = {
        entity_id: "switch.tank_heater_enable",
        state: switchState,
        attributes: {},
      };
      card.hass = hass;
      const caption = card.shadowRoot.querySelector(".hpfc-heater-name").textContent;
      card.remove();
      return caption;
    };
    return { enabled: read("on"), disabled: read("off") };
  });
  // enabled but drawing nothing: the glow and the watts already say it is idle
  assert.equal(captions.enabled, "AC-Thor");
  // switched off is worth saying, nothing else in the drawing shows it
  assert.match(captions.disabled, /AC-Thor · /);
});

// The aux plate puts its label above its value since 1.17.0; the test for
// that lives with the other tests of the audit release at the end of the file.

test("a circuit follows hvac_action, not the mode it was set to", async () => {
  const setState = (action) =>
    page.evaluate((value) => {
      window.demoStates["climate.idle_circuit"] = {
        entity_id: "climate.idle_circuit",
        state: "heat",
        attributes: {
          friendly_name: "Idle circuit",
          hvac_modes: ["off", "heat"],
          hvac_action: value,
        },
      };
    }, action);
  await setState("idle");
  const running = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { entity: "switch.heat_pump", power: "sensor.hp_power" },
      circuits: [{ entity: "climate.idle_circuit" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const state = card.shadowRoot.querySelector(".hpfc-circuit").classList.contains("hpfc-running");
    card.remove();
    return state;
  });
  assert.equal(running, false, "a climate reporting idle must not draw as running");

  await setState("heating");
  const heating = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { entity: "switch.heat_pump", power: "sensor.hp_power" },
      circuits: [{ entity: "climate.idle_circuit" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const state = card.shadowRoot
      .querySelector(".hpfc-circuit")
      .classList.contains("hpfc-running");
    card.remove();
    return state;
  });
  assert.equal(heating, true, "hvac_action heating draws as running");
});

test("the card calculates a COP from heat output over electrical power", async () => {
  const result = await page.evaluate(() => {
    // dedicated entities: this page is shared, so nothing else may interfere
    window.demoStates["sensor.cop_probe_thermal"] = {
      entity_id: "sensor.cop_probe_thermal",
      state: "8560",
      attributes: { unit_of_measurement: "W", device_class: "power" },
    };
    window.demoStates["sensor.cop_probe_power"] = {
      entity_id: "sensor.cop_probe_power",
      state: "2140",
      attributes: { unit_of_measurement: "W", device_class: "power" },
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        entity: "switch.heat_pump",
        power: "sensor.cop_probe_power",
        cop: {
          calculate: true,
          thermal_power: "sensor.cop_probe_thermal",
          power: "sensor.cop_probe_power",
        },
      },
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const readouts = [...card.shadowRoot.querySelectorAll(".hpfc-heatpump .hpfc-readout")];
    const value = readouts[1].querySelector(".hpfc-value").textContent;
    // 8.56 kW of heat over a W meter must come out the same
    window.demoStates["sensor.cop_probe_thermal"] = {
      entity_id: "sensor.cop_probe_thermal",
      state: "8.56",
      attributes: { unit_of_measurement: "kW", device_class: "power" },
    };
    card.hass = window.makeHass("en");
    const mixed = readouts[1].querySelector(".hpfc-value").textContent;
    card.remove();
    return { value, mixed };
  });
  assert.equal(result.value, "4.00", "8560 W heat over 2140 W electrical is COP 4.00");
  assert.equal(result.mixed, "4.00", "a kW meter against a W meter is normalized");
});

test("a push that changes nothing the card reads skips the redraw", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { entity: "switch.heat_pump", power: "sensor.hp_power" },
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const value = () =>
      card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-readout .hpfc-value").textContent;
    const before = value();
    // an unrelated entity changes - the most common push on a busy instance
    window.demoStates["sensor.bathroom_temperature"] = {
      entity_id: "sensor.bathroom_temperature",
      state: "19.5",
      attributes: { unit_of_measurement: "°C" },
    };
    card.hass = window.makeHass("en");
    const afterIdle = value();
    // a watched entity changes - this one must get through
    window.demoStates["sensor.hp_power"] = {
      entity_id: "sensor.hp_power",
      state: "3120",
      attributes: { unit_of_measurement: "W", device_class: "power" },
    };
    card.hass = window.makeHass("en");
    const afterChange = value();
    card.remove();
    return { before, afterIdle, afterChange };
  });
  assert.equal(result.afterIdle, result.before);
  assert.equal(result.afterChange, "3,120 W");
});

test("circuits accepts a count", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      circuits: 3,
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = { type: "custom:heatpump-flow-card", layout: "single", circuits: 3 };
    editor.setConfig(config);
    const data = editor._toData(config);
    const roundTrip = editor._toConfig(data);
    const rendered = card.shadowRoot.querySelectorAll(".hpfc-circuit").length;
    card.remove();
    return { rendered, count: data.circuit_count, roundTrip: roundTrip.circuits.length };
  });
  assert.equal(result.rendered, 3);
  assert.equal(result.count, 3);
  assert.equal(result.roundTrip, 3);
});

test("a generic emitter draws as its own shape", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      circuits: [
        { type: "generic", name: "Air collector", flow_temp: "sensor.circuit_a_flow", pump: "binary_sensor.circuit_a_pump" },
      ],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const emitter = card.shadowRoot.querySelector(".hpfc-emitter");
    const state = {
      generic: Boolean(emitter.classList.contains("hpfc-emitter-generic")),
      fins: emitter.querySelectorAll(".hpfc-fin").length,
      waves: emitter.querySelectorAll(".hpfc-heatwave").length,
      box: emitter.querySelectorAll(".hpfc-emitter-box").length,
    };
    card.remove();
    return state;
  });
  assert.equal(result.generic, true);
  assert.equal(result.fins, 0, "generic must not fall back to the radiator fins");
  assert.equal(result.box, 1);
  assert.ok(result.waves >= 3);
});

test("an electrical node that feeds the bus reads in the success colour", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      pv: { power: "sensor.pv_power", grid_power: "sensor.grid_power" },
      circuits: [],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const read = (key) => {
      const node = card.shadowRoot.querySelector(`.hpfc-enode-${key}`);
      return {
        feeding: node.classList.contains("hpfc-feeding"),
        colour: getComputedStyle(node.querySelector(".hpfc-value")).fill,
      };
    };
    const state = { pv: read("pv"), grid: read("grid") };
    card.remove();
    return state;
  });
  // the demo produces 3480 W and exports 740 W: the PV feeds the bus, the
  // exporting meter draws from it
  assert.equal(result.pv.feeding, true);
  assert.match(result.pv.colour, /rgb\(67, 160, 71\)/, "the value reads in the success colour");
  assert.equal(result.grid.feeding, false);
});

test("the enlarged view is announced as a dialog", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(() => {
    const card = document.getElementById("card-dual");
    card.openZoom();
    const host = document.querySelector(".heatpump-flow-card-zoom");
    const state = {
      role: host.getAttribute("role"),
      modal: host.getAttribute("aria-modal"),
      label: host.getAttribute("aria-label"),
    };
    card.closeZoom();
    return state;
  });
  assert.equal(result.role, "dialog");
  assert.equal(result.modal, "true");
  assert.ok(result.label, "the dialog carries a label");
});

test("the drawing is an image only when nothing on it can be operated", async () => {
  const result = await page.evaluate(() => {
    const roles = {};
    for (const [name, controls] of [["operable", undefined], ["static", false]]) {
      const card = document.createElement("heatpump-flow-card");
      const config = {
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { entity: "switch.heat_pump" },
        circuits: [{ type: "radiator" }],
      };
      if (controls === false) config.controls = false;
      card.setConfig(config);
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      roles[name] = card.shadowRoot.querySelector("svg").getAttribute("role");
      card.remove();
    }
    return roles;
  });
  assert.equal(result.operable, "group");
  assert.equal(result.static, "img");
});

test("a heat pump without an outdoor fan draws brine ports instead", async () => {
  const result = await page.evaluate(() => {
    const draw = (fan) => {
      const card = document.createElement("heatpump-flow-card");
      const heatpump = { entity: "switch.heat_pump", power: "sensor.hp_power" };
      if (fan !== undefined) heatpump.fan = fan;
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "single", heatpump });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const hp = card.shadowRoot.querySelector(".hpfc-heatpump");
      const state = {
        fanRing: hp.querySelectorAll(".hpfc-fan-ring").length,
        blades: hp.querySelectorAll(".hpfc-blade").length,
        ports: hp.querySelectorAll(".hpfc-brine-port").length,
        steam: hp.querySelectorAll(".hpfc-steam").length,
      };
      card.remove();
      return state;
    };
    return { air: draw(), brine: draw(false), explicit: draw(true) };
  });
  assert.equal(result.air.blades, 3, "the default is the air-source unit");
  assert.equal(result.brine.fanRing, 0, "fan: false draws no fan ring");
  assert.equal(result.brine.blades, 0);
  assert.equal(result.brine.ports, 4, "two ports with two stubs");
  assert.equal(result.brine.steam, 0, "no defrost vapour without an air side");
  assert.equal(result.explicit.fanRing, 1, "fan: true is the same as the default");
});

test("the energy bus can draw as round nodes on a line", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      electrics_style: "flow",
      pv: { power: "sensor.pv_power", battery_power: "sensor.battery_power", grid_power: "sensor.grid_power" },
      circuits: [],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    const nodes = root.querySelectorAll(".hpfc-flow-node");
    const segments = root.querySelectorAll(".hpfc-flow-seg");
    const speed = segments.length
      ? segments[0].style.getPropertyValue("--hpfc-dash")
      : "";
    const state = {
      round: nodes.length,
      tiles: root.querySelectorAll(".hpfc-enode:not(.hpfc-flow-node)").length,
      segments: segments.length,
      solid: segments.length
        ? getComputedStyle(segments[0].querySelector(".hpfc-pipe")).strokeDasharray
        : "",
      speed,
    };
    card.remove();
    return state;
  });
  assert.equal(result.round, 3, "pv, battery and grid as round nodes");
  assert.equal(result.tiles, 0);
  assert.equal(result.segments, 2, "a segment between each pair of neighbours");
  assert.equal(result.solid, "none", "segments are solid, not dashed");
  assert.ok(/^\d+(\.\d+)?s$/.test(result.speed), "the dot speed is set per segment");
});

test("custom consumers get their own nodes on the bus", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      pv: {
        power: "sensor.pv_power",
        house: "sensor.house_power",
        consumers: [
          { entity: "sensor.airco_power", name: "Airco" },
          "sensor.dryer_power",
        ],
      },
      circuits: [],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    const labels = [...root.querySelectorAll(".hpfc-enode .hpfc-label")].map((n) => n.textContent);
    const plugs = root.querySelectorAll(".hpfc-plug").length;
    const state = { labels, plugs, count: root.querySelectorAll(".hpfc-enode").length };
    card.remove();
    return state;
  });
  assert.ok(result.labels.includes("Airco"), "a named consumer shows its name");
  assert.ok(result.labels.includes("Dryer"), "a plain string gets the entity's own name");
  assert.ok(result.plugs >= 2, "consumers draw the plug glyph");
  assert.equal(result.count, 4, "pv, house and two consumers");
});

test("the house reading can subtract loads it already contains", async () => {
  const result = await page.evaluate(() => {
    // the house meter reads 410 W and includes the heat pump; the card has to
    // know the pump's meter to leave it out again
    window.demoStates["sensor.hp_power"] = {
      entity_id: "sensor.hp_power",
      state: "2140",
      attributes: { unit_of_measurement: "W", device_class: "power" },
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      heatpump: { power: "sensor.hp_power" },
      pv: {
        power: "sensor.pv_power",
        house: { entity: "sensor.house_power", subtract: ["heatpump"] },
      },
      circuits: [],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const house = card.shadowRoot.querySelector(".hpfc-enode-house .hpfc-value").textContent;
    card.remove();
    return house;
  });
  assert.equal(result, "-1,730 W", "410 W house less 2,140 W heat pump");
});

test("flow segments require agreeing measurements on both sides, including idle end nodes", async () => {
  await page.goto(`${previewUrl}?layout=energy-hub`);
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({ ...window.previewConfigs["energy-hub"], electrics_style: "flow" });
    document.body.appendChild(card);
    let hass = window.makeHass("en");
    const push = (updates) => {
      const states = { ...hass.states };
      for (const [key, state] of Object.entries(updates)) states[`sensor.hub_${key}`] = { state: String(state), attributes: { unit_of_measurement: "W" } };
      hass = { ...hass, states }; card.hass = hass;
      return [...card.shadowRoot.querySelectorAll(".hpfc-flow-seg")].map((n) => ({
        stopped: n.classList.contains("hpfc-stopped"), reverse: n.querySelector(".hpfc-dots").classList.contains("hpfc-dots-reverse"),
      }));
    };
    const noise = [11403, 11360, 11440].map((grid) => push({ grid }).at(-1));
    const active = push({ grid: 11403, airco: 200 });
    const missing = push({ airco: "unavailable" });
    const sourceOnly = push({ pv: 100, grid: 100, battery: -100, house: 0, hp: 0, airco: 0, wallbox: 0 });
    card.remove(); return { noise, active, missing, sourceOnly };
  });
  assert.ok(result.noise.every((segment) => segment.stopped && !segment.reverse));
  assert.equal(result.active.at(-1).stopped, false);
  assert.ok(result.missing.every((segment) => segment.stopped));
  assert.ok(result.sourceOnly.every((segment) => segment.stopped));
});

test("power flow deadband is in watts, configurable, and respects disabled motion", async () => {
  const results = await page.evaluate(() => {
    return [undefined, 0, 100, -5, "invalid"].map((threshold) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "direct", electrics_style: "flow", animation: false, circuits: [], pv: { power: "sensor.pv", house: "sensor.load", flow_threshold: threshold } });
      document.body.appendChild(card);
      const readings = [1, 25, 26, 100, 101].map((watts) => {
        card.hass = { ...window.makeHass("en"), states: {
          "sensor.pv": { state: String(watts / 1000), attributes: { unit_of_measurement: "kW" } },
          "sensor.load": { state: String(watts), attributes: { unit_of_measurement: "W" } },
        } };
        const group = card.shadowRoot.querySelector(".hpfc-flow-seg");
        return { active: !group.classList.contains("hpfc-stopped"), dots: group.querySelector(".hpfc-dots").style.display };
      });
      card.remove(); return readings;
    });
  });
  assert.deepEqual(results.map((row) => row.map((r) => r.active)), [
    [false, false, true, true, true], [true, true, true, true, true],
    [false, false, false, false, true], [false, false, true, true, true], [false, false, true, true, true],
  ]);
  assert.ok(results.flat().every((r) => r.dots === "none"));
});

test("changing flow speed keeps the animation object and playback position", async () => {
  await page.goto(`${previewUrl}?layout=energy-hub`);
  const result = await page.evaluate(async () => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({ type: "custom:heatpump-flow-card", layout: "direct", electrics_style: "flow", pv: { power: "sensor.hub_pv", house: "sensor.hub_house" }, circuits: [] });
    document.body.appendChild(card);
    let hass = window.makeHass("en");
    const push = (watts) => {
      const states = { ...hass.states };
      for (const key of ["pv", "house"]) states[`sensor.hub_${key}`] = { state: String(watts), attributes: { unit_of_measurement: "W" } };
      hass = { ...hass, states }; card.hass = hass;
    };
    push(500);
    const group = card.shadowRoot.querySelector(".hpfc-flow-seg");
    const dots = group.querySelector(".hpfc-dots");
    const animation = dots.getAnimations()[0];
    await animation.ready; animation.pause(); await animation.ready; animation.currentTime = 2100;
    const firstRate = animation.playbackRate;
    push(501); await animation.ready;
    const sameStep = { same: animation === dots.getAnimations()[0], time: animation.currentTime, rate: animation.playbackRate };
    push(4000); await animation.ready;
    const nextStep = { same: animation === dots.getAnimations()[0], time: animation.currentTime, rate: animation.playbackRate };
    const cssDuration = group.style.getPropertyValue("--hpfc-dash");
    const dashPeriod = getComputedStyle(dots).strokeDasharray.split(/[ ,]+/).reduce((sum, value) => sum + parseFloat(value), 0);
    const cycleOffset = Math.abs(parseFloat(animation.effect.getKeyframes().at(-1).strokeDashoffset));
    card.remove(); return { firstRate, sameStep, nextStep, cssDuration, dashPeriod, cycleOffset };
  });
  assert.equal(result.sameStep.same, true);
  assert.equal(result.nextStep.same, true);
  assert.equal(result.sameStep.time, 2100);
  assert.equal(result.nextStep.time, 2100);
  assert.equal(result.sameStep.rate, result.firstRate);
  assert.ok(result.nextStep.rate > result.firstRate);
  assert.equal(result.cssDuration, "4s");
  assert.equal(result.cycleOffset % result.dashPeriod, 0, "the dash pattern also loops without jumping");
});

test("hub routes stay bounded by meters, keep source colours, scale watts and preserve full names", async () => {
  await page.goto(`${previewUrl}?layout=energy-hub`);
  const result = await page.evaluate(() => {
    const card = document.getElementById("card-energy-hub");
    const root = card.shadowRoot;
    const read = () => [...root.querySelectorAll(".hpfc-hub-route")].filter((n) => !n.classList.contains("hpfc-stopped")).map((n) => ({ part: n.dataset.part, watts: Number(n.dataset.watts) }));
    const initial = read();
    const colour = (key) => getComputedStyle(root.querySelector(`.hpfc-enode-${key} .hpfc-value`)).fill;
    const colours = [colour("pv"), colour("grid"), colour("battery")];
    const names = [...root.querySelectorAll(".hpfc-hub-node .hpfc-label")].map((n) => [...n.querySelectorAll("tspan")].map((s) => s.textContent).join(" "));
    const values = [...root.querySelectorAll(".hpfc-hub-node .hpfc-value")].map((n) => n.textContent);
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig(window.previewConfigs["energy-hub"]);
    const roundtrip = editor._toConfig(editor._toData(window.previewConfigs["energy-hub"]));
    card.hass = { ...card.hass, states: { ...card.hass.states, "sensor.hub_grid": { state: "-4000", attributes: { unit_of_measurement: "W" } }, "sensor.hub_pv": { state: "6000", attributes: { unit_of_measurement: "W" } }, "sensor.hub_battery": { state: "-1000", attributes: { unit_of_measurement: "W" } }, "sensor.hub_wallbox": { state: "0", attributes: { unit_of_measurement: "W" } } } };
    const exported = read();
    return { initial, exported, colours, names, values, style: roundtrip.electrics_style, threshold: roundtrip.pv.flow_threshold, subtract: roundtrip.pv.house.subtract };
  });
  assert.ok(result.initial.length > 0);
  assert.ok(result.initial.every((route) => !route.part.endsWith("consumer-0") && !route.part.endsWith("heatpump")));
  assert.ok(result.initial.filter((r) => r.part.startsWith("power-route-grid-")).reduce((sum, r) => sum + r.watts, 0) <= 11403);
  assert.ok(result.initial.filter((r) => r.part.endsWith("-wallbox")).reduce((sum, r) => sum + r.watts, 0) <= 10893);
  assert.ok(result.exported.some((r) => r.part === "power-route-pv-grid"));
  assert.ok(result.exported.every((r) => !r.part.startsWith("power-route-grid-")));
  assert.deepEqual(result.colours, ["rgb(245, 158, 11)", "rgb(129, 140, 248)", "rgb(34, 197, 94)"]);
  assert.ok(result.names.includes("Xtend Warmtepomp"));
  assert.ok(result.values.includes("11.4 kW"));
  assert.ok(result.values.includes("10 W"));
  assert.equal(result.style, "hub");
  assert.equal(result.threshold, 25);
  assert.deepEqual(result.subtract, ["heatpump", "consumers"]);
});

test("a taken element name gets a fallback instead of a broken card", async () => {
  const conflicts = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await conflicts.goto(previewUrl);
  // another card claims the name before this card's script loads
  await conflicts.addScriptTag({
    content:
      'customElements.define("heatpump-flow-card", class OtherCard extends HTMLElement {});',
  });
  await conflicts.addScriptTag({ path: resolve(here, "..", "dist", "heatpump-flow-card.js") });
  const result = await conflicts.evaluate(() => {
    const entries = window.customCards.filter((card) => card.type.includes("heatpump-flow-card"));
    const ours = customElements.get("heatpump-flow-card-xerolux");
    const card = document.createElement("heatpump-flow-card-xerolux");
    card.setConfig({ type: "custom:heatpump-flow-card-xerolux", layout: "compact", heatpump: { entity: "switch.heat_pump" }, buffer: {}, circuits: [{ type: "radiator" }] });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const drawn = Boolean(card.shadowRoot.querySelector("svg"));
    card.remove();
    return { entries: entries.map((e) => e.type), registered: Boolean(ours), drawn };
  });
  await conflicts.close();
  assert.deepEqual(result.entries, ["heatpump-flow-card", "heatpump-flow-card-xerolux"]);
  assert.equal(result.registered, true);
  assert.equal(result.drawn, true, "the aliased card renders");
});

test("a sparkline draws the recorder's statistics behind its readout", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-spark";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        power: { entity: "sensor.hp_power", sparkline: true },
        thermal_power: { entity: "sensor.hp_thermal_power", sparkline: { hours: 6 } },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
  });
  // The curves arrive when the recorder's answer does.
  await page.waitForFunction(() => {
    const card = document.getElementById("card-spark");
    const sparks = card.shadowRoot.querySelectorAll(".hpfc-readout .hpfc-spark");
    return sparks.length === 2 && [...sparks].every((s) => !s.classList.contains("hpfc-spark-empty"));
  });
  const result = await page.evaluate(() => {
    const card = document.getElementById("card-spark");
    const sparks = [...card.shadowRoot.querySelectorAll(".hpfc-readout .hpfc-spark")];
    return sparks.map((group) => ({
      line: group.querySelector(".hpfc-spark-line").getAttribute("d") || "",
      area: group.querySelector(".hpfc-spark-area").getAttribute("d") || "",
      tipCx: group.querySelector(".hpfc-spark-tip").getAttribute("cx"),
      tipDisplay: group.querySelector(".hpfc-spark-tip").style.display,
      title: group.querySelector("title").textContent,
    }));
  });
  await page.evaluate(() => document.getElementById("card-spark").remove());
  // 24 hourly buckets, drawn as 24 points on one line
  assert.equal(result[0].line.split(" L ").length, 24);
  // the kW rows of the thermal meter are normalized onto the same watts scale
  assert.equal(result[1].line.split(" L ").length, 6);
  for (const curve of result) {
    assert.match(curve.area, / Z$/, "the area closes on the band's baseline");
    assert.match(curve.title, /Last \d+ h · ⌀ /);
    assert.match(curve.title, /kW/);
    assert.notEqual(curve.tipCx, null);
    assert.notEqual(curve.tipDisplay, "none", "the live tip is drawn");
  }
  assert.match(result[0].title, /Last 24 h/);
  assert.match(result[1].title, /Last 6 h/);
  assert.deepEqual(pageErrors, []);
});

test("a calculated COP sparkline divides its two series bucket by bucket", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-spark-cop";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        cop: {
          calculate: true,
          power: "sensor.hp_power",
          thermal_power: "sensor.hp_thermal_power",
          sparkline: true,
        },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
  });
  await page.waitForFunction(() => {
    const card = document.getElementById("card-spark-cop");
    const sparks = card.shadowRoot.querySelectorAll(".hpfc-readout .hpfc-spark");
    return sparks.length === 1 && !sparks[0].classList.contains("hpfc-spark-empty");
  });
  const result = await page.evaluate(() => {
    const card = document.getElementById("card-spark-cop");
    const group = card.shadowRoot.querySelector(".hpfc-readout .hpfc-spark");
    return {
      points: (group.querySelector(".hpfc-spark-line").getAttribute("d") || "").split(" L ").length,
      title: group.querySelector("title").textContent,
      value: card.shadowRoot.querySelector(".hpfc-readout .hpfc-value").textContent,
    };
  });
  await page.evaluate(() => document.getElementById("card-spark-cop").remove());
  assert.equal(result.points, 24);
  // a COP has no unit - the wording must not invent one
  assert.doesNotMatch(result.title, /kW|W /);
  assert.match(result.title, /Last 24 h · ⌀ \d+\.\d+ ·/);
  assert.equal(result.value, "2.90");
  assert.deepEqual(pageErrors, []);
});

test("without statistics the sparkline keeps a ring buffer of live readings", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(() => {
    const hass = window.makeHass("en");
    // the recorder has nothing to say here
    delete hass.callWS;
    let now = Date.now();
    window.__hpfcSparkNow = () => now;
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-spark-buffer";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { entity: "switch.heat_pump", power: { entity: "sensor.hp_power", sparkline: true } },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    const spark = () => card.shadowRoot.querySelector(".hpfc-readout .hpfc-spark");
    card.hass = hass;
    const before = spark().classList.contains("hpfc-spark-empty");
    // three minutes pass; the pump draws differently each minute
    for (const watts of [1800, 400, 2200]) {
      now += 61000;
      card.hass = {
        ...hass,
        states: {
          ...hass.states,
          "sensor.hp_power": {
            entity_id: "sensor.hp_power",
            state: String(watts),
            attributes: { unit_of_measurement: "W", device_class: "power" },
          },
        },
      };
    }
    const group = spark();
    const out = {
      before,
      drawn: !group.classList.contains("hpfc-spark-empty"),
      points: (group.querySelector(".hpfc-spark-line").getAttribute("d") || "").split(" L ").length,
      title: group.querySelector("title").textContent,
      tipDrawn: group.querySelector(".hpfc-spark-tip").style.display !== "none",
    };
    card.remove();
    delete window.__hpfcSparkNow;
    return out;
  });
  assert.equal(result.before, true, "one reading is not a curve yet");
  assert.equal(result.drawn, true, "the buffer grows into a curve");
  assert.equal(result.points, 4, "the initial reading plus one per minute");
  assert.match(result.title, /Last 24 h · ⌀ [\d.,]+ ?kW ·/);
  assert.equal(result.tipDrawn, true, "the live tip follows the last reading");
  assert.deepEqual(pageErrors, []);
});

test("the editor keeps a field's sparkline option", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        power: { entity: "sensor.hp_power", sparkline: { hours: 12 } },
        cop: {
          calculate: true,
          power: "sensor.hp_power",
          thermal_power: "sensor.hp_thermal_power",
          sparkline: true,
        },
      },
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    return { roundTrip: editor._toConfig(data) };
  });
  assert.deepEqual(result.roundTrip.heatpump.power, {
    entity: "sensor.hp_power",
    sparkline: { hours: 12 },
  });
  assert.deepEqual(result.roundTrip.heatpump.cop, {
    calculate: true,
    power: "sensor.hp_power",
    thermal_power: "sensor.hp_thermal_power",
    sparkline: true,
  });
});

test("the status strip shows the day's energies, the SPF and the outside range", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-stats";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        outside_temp: { entity: "sensor.outside_temperature", day_min_max: true },
        energy_thermal: "sensor.hp_energy_thermal_today",
        energy_electric: { entity: "sensor.hp_electric_energy_total", today: true },
        spf: { thermal: "sensor.hp_thermal_energy_total", electric: "sensor.hp_electric_energy_total" },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
  });
  // The recorder's answers arrive asynchronously.
  await page.waitForFunction(() => {
    const card = document.getElementById("card-stats");
    const chips = [...card.shadowRoot.querySelectorAll(".hpfc-status-chip")];
    return chips.length === 4 && chips.every((chip) => chip.style.display !== "none");
  });
  const labels = await page.evaluate(() =>
    [...document.getElementById("card-stats").shadowRoot.querySelectorAll(".hpfc-status-chip")].map(
      (chip) => chip.querySelector("text").textContent
    )
  );
  await page.evaluate(() => document.getElementById("card-stats").remove());
  // plain sensors show their own value
  assert.equal(labels[0], "Heat: 12.4 kWh");
  // { today: true } sums the recorder's buckets since midnight
  assert.match(labels[1], /^Electricity: \d+\.\d kWh$/);
  // the SPF is one energy sum over another, over the period
  assert.match(labels[2], /^SPF: \d+\.\d\d$/);
  assert.deepEqual(pageErrors, []);
});

test("an outside temperature without statistics hides its range chip", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(() => {
    const hass = window.makeHass("en");
    delete hass.callWS;
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        outside_temp: { entity: "sensor.outside_temperature", day_min_max: true },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = hass;
    const chip = card.shadowRoot.querySelector(".hpfc-status-outside");
    const out = { hidden: !chip || chip.style.display === "none", drawn: Boolean(card.shadowRoot.querySelector("svg")) };
    card.remove();
    return out;
  });
  assert.equal(result.drawn, true);
  assert.equal(result.hidden, true, "no statistics, no range to show");
  assert.deepEqual(pageErrors, []);
});

test("cooling reads an EER and pauses the fan while it cools passively", async () => {
  await page.goto(`${previewUrl}?layout=cooling`);
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-passive";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        status: "sensor.hp_status_passive",
        passive_cooling: "binary_sensor.hp_passive_cooling",
        power: "sensor.hp_power",
        eer: {
          calculate: true,
          power: "sensor.hp_power",
          thermal_power: "sensor.hp_thermal_power",
        },
        outside_temp: "sensor.outside_temperature",
      },
      buffer: {},
      circuits: [{ type: "fancoil", entity: "climate.circuit_cool", flow_temp: "sensor.hp_flow_cool" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const hp = card.shadowRoot.querySelector(".hpfc-heatpump");
    const fan = hp.querySelector(".hpfc-fan");
    const readouts = [...hp.querySelectorAll(".hpfc-readout")].map(
      (r) => r.querySelector(".hpfc-label").textContent + "=" + r.querySelector(".hpfc-value").textContent
    );
    const out = {
      cooling: hp.classList.contains("hpfc-cooling"),
      passive: hp.classList.contains("hpfc-passive-cooling"),
      svgPassive: card.shadowRoot.querySelector("svg").classList.contains("hpfc-passive"),
      fanState: getComputedStyle(fan).animationPlayState,
      readouts,
    };
    card.remove();
    return out;
  });
  assert.equal(result.cooling, true);
  assert.equal(result.passive, true, "the status text says natural cooling");
  assert.equal(result.svgPassive, true);
  assert.equal(result.fanState, "paused", "no compressor running, the fan stands still");
  assert.deepEqual(result.readouts, ["Power=2,140 W", "EER=2.90", "Outside=-2.5 °C"]);
  assert.deepEqual(pageErrors, []);
});

test("passive cooling also reads from the status text alone", async () => {
  await page.goto(`${previewUrl}?layout=cooling`);
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { entity: "switch.heat_pump", status: "sensor.hp_status_passive" },
      buffer: {},
      circuits: [{ type: "fancoil", pump: "binary_sensor.circuit_a_pump", flow_temp: "sensor.hp_flow_cool" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const hp = card.shadowRoot.querySelector(".hpfc-heatpump");
    const out = {
      passive: hp.classList.contains("hpfc-passive-cooling"),
      fanState: getComputedStyle(hp.querySelector(".hpfc-fan")).animationPlayState,
    };
    card.remove();
    return out;
  });
  assert.equal(result.passive, true, "natural cooling is wording the controller uses");
  assert.equal(result.fanState, "paused");
  assert.deepEqual(pageErrors, []);
});

test("every built-in language draws its own words", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const expected = {
    de: "Leistung",
    fr: "Puissance",
    it: "Potenza",
    nl: "Vermogen",
    pl: "Moc",
    cs: "Výkon",
    es: "Power",
  };
  const results = await page.evaluate(async (expected) => {
    const out = {};
    for (const lang of Object.keys(expected)) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        heatpump: { entity: "switch.heat_pump", power: "sensor.hp_power" },
        buffer: {},
        circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
      });
      document.body.appendChild(card);
      card.hass = window.makeHass(lang);
      out[lang] = card.shadowRoot.querySelector(".hpfc-readout .hpfc-label").textContent;
      card.remove();
    }
    return out;
  }, expected);
  for (const [lang, label] of Object.entries(expected)) {
    assert.equal(results[lang], label, `${lang} shows its own translation`);
  }
  assert.deepEqual(pageErrors, []);
});

test("the editor offers sparkline switches and keeps the new fields", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        power: "sensor.hp_power",
        thermal_power: "sensor.hp_thermal_power",
        eer: "sensor.hp_eer",
        passive_cooling: "binary_sensor.hp_passive_cooling",
        energy_thermal: "sensor.hp_energy_thermal_today",
        spf: { thermal: "sensor.hp_thermal_energy_total", electric: "sensor.hp_electric_energy_total", period: "month" },
      },
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const hpRow = schema.find((row) => row.name === "heatpump");
    const hpFields = hpRow.schema.flatMap((row) => (row.type === "grid" ? row.schema.map((f) => f.name) : [row.name]));
    // flip the switches as the form would
    const toggled = { ...data, heatpump: { ...data.heatpump, power_sparkline: true, thermal_power_sparkline: true } };
    return { data, hpFields, roundTrip: editor._toConfig(toggled) };
  });
  assert.equal(result.data.heatpump.power_sparkline, false, "off until the form says otherwise");
  for (const field of ["power_sparkline", "thermal_power_sparkline", "eer", "passive_cooling", "energy_thermal"]) {
    assert.ok(result.hpFields.includes(field), `editor is missing ${field}`);
  }
  assert.deepEqual(result.roundTrip.heatpump.power, { entity: "sensor.hp_power", sparkline: true });
  assert.deepEqual(result.roundTrip.heatpump.thermal_power, {
    entity: "sensor.hp_thermal_power",
    sparkline: true,
  });
  assert.equal(result.roundTrip.heatpump.eer, "sensor.hp_eer");
  assert.equal(result.roundTrip.heatpump.passive_cooling, "binary_sensor.hp_passive_cooling");
  assert.equal(result.roundTrip.heatpump.energy_thermal, "sensor.hp_energy_thermal_today");
  assert.deepEqual(result.roundTrip.heatpump.spf, {
    thermal: "sensor.hp_thermal_energy_total",
    electric: "sensor.hp_electric_energy_total",
    period: "month",
  });
  assert.equal(result.roundTrip.heatpump.power_sparkline, undefined, "the switch is not card vocabulary");
});

test("the narrow layout stacks the plant in one column", async () => {
  await page.goto(`${previewUrl}?layout=narrow`);
  const result = await page.evaluate(() => {
    const card = document.getElementById("card-narrow");
    const svg = card.shadowRoot.querySelector("svg");
    const [x, y, w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
    const hp = card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-panel").getBBox();
    return {
      viewBox: svg.getAttribute("viewBox"),
      taller: h > w,
      panels: svg.querySelectorAll(".hpfc-panel").length,
      pipes: svg.querySelectorAll(".hpfc-pipe").length,
      topRow: hp.y < 20,
    };
  });
  assert.equal(result.taller, true, "a narrow card grows downwards, not sideways");
  assert.ok(result.panels >= 4, "heat pump, tank, hot water and circuits all draw");
  assert.ok(result.pipes >= 8);
  assert.equal(result.topRow, true, "the heat pump leads the column");
  assert.deepEqual(pageErrors, []);
});

test("a narrow card with sources falls back to the wide scene", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "narrow",
      heatpump: { entity: "switch.heat_pump", power: "sensor.hp_power" },
      buffer: {},
      pv: { power: "sensor.pv_power" },
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const svg = card.shadowRoot.querySelector("svg");
    const [x, y, w, h] = svg.getAttribute("viewBox").split(" ").map(Number);
    const out = { wider: w > h, panels: svg.querySelectorAll(".hpfc-panel").length };
    card.remove();
    return out;
  });
  assert.equal(result.wider, true, "photovoltaics need the width, so the wide scene draws");
  assert.ok(result.panels >= 3);
  assert.deepEqual(pageErrors, []);
});

test("a rail stretch only moves while a consumer beyond it draws (#42)", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(() => {
    const read = (states) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        buffer: false,
        heatpump: { state_entity: "binary_sensor.compressor" },
        dhw: { pump: "binary_sensor.dhw_pump" },
        circuits: [
          { type: "radiator", pump: "binary_sensor.circuit_a_pump" },
          { type: "underfloor", pump: "binary_sensor.circuit_b_pump" },
        ],
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      card.hass = { ...hass, states: { ...hass.states, ...states } };
      // Nearest to the heat pump first, the order the stretches are drawn in.
      const stretches = (part, segment) =>
        [
          ...card.shadowRoot.querySelectorAll(
            `.hpfc-pipe-group[data-part="${part}"][data-segment="${segment}"]`
          ),
        ].map((group) => !group.classList.contains("hpfc-stopped"));
      const out = {
        flowUpper: stretches("flow-spine", "upper"),
        flowLower: stretches("flow-spine", "lower"),
        returnUpper: stretches("return-spine", "upper"),
        returnLower: stretches("return-spine", "lower"),
      };
      card.remove();
      return out;
    };
    const state = (pumps) => ({
      "binary_sensor.compressor": { state: "on", attributes: {} },
      ...Object.fromEntries(
        Object.entries(pumps).map(([entity, on]) => [entity, { state: on ? "on" : "off", attributes: {} }])
      ),
    });
    const dhw = "binary_sensor.dhw_pump";
    const radiators = "binary_sensor.circuit_a_pump";
    const underfloor = "binary_sensor.circuit_b_pump";
    return {
      radiators: read(state({ [dhw]: false, [radiators]: true, [underfloor]: false })),
      hotWater: read(state({ [dhw]: true, [radiators]: false, [underfloor]: false })),
      underfloor: read(state({ [dhw]: false, [radiators]: false, [underfloor]: true })),
    };
  });

  // Two consumers hang above the heat pump's flow and one below: two
  // stretches lead up, one leads down.
  for (const scene of Object.values(result)) {
    assert.equal(scene.flowUpper.length, 2, "a stretch to the radiators, one on to the hot water");
    assert.equal(scene.returnUpper.length, 2);
    assert.equal(scene.flowLower.length, 1);
    assert.equal(scene.returnLower.length, 1);
  }
  // The radiators draw, the hot water above them does not: the last stretch
  // up to the tank stays still, the way the reporter of #42 expected.
  assert.deepEqual(result.radiators.flowUpper, [true, false]);
  assert.deepEqual(result.radiators.returnUpper, [true, false]);
  assert.deepEqual(result.radiators.flowLower, [false]);
  assert.deepEqual(result.radiators.returnLower, [false]);
  // Only the topmost consumer draws: everything up to it moves, nothing below.
  assert.deepEqual(result.hotWater.flowUpper, [true, true]);
  assert.deepEqual(result.hotWater.returnUpper, [true, true]);
  assert.deepEqual(result.hotWater.flowLower, [false]);
  assert.deepEqual(result.hotWater.returnLower, [false]);
  // Only the one below draws.
  assert.deepEqual(result.underfloor.flowUpper, [false, false]);
  assert.deepEqual(result.underfloor.returnUpper, [false, false]);
  assert.deepEqual(result.underfloor.flowLower, [true]);
  assert.deepEqual(result.underfloor.returnLower, [true]);
  assert.deepEqual(pageErrors, []);
});

test("the one-column layout keeps its rail still past a consumer that is off", async () => {
  await page.goto(`${previewUrl}?layout=narrow`);
  const result = await page.evaluate(() => {
    const root = document.getElementById("card-narrow").shadowRoot;
    const active = (part, segment) =>
      [
        ...root.querySelectorAll(`.hpfc-pipe-group[data-part="${part}"][data-segment="${segment}"]`),
      ].map((group) => !group.classList.contains("hpfc-stopped"));
    // The demo plant: hot water on, radiators on, underfloor heating off.
    return { flow: active("flow-spine", "lower"), return: active("return-spine", "lower") };
  });
  // Three consumers down the rail: the stretch on to the underfloor heating
  // is the only one that carries nothing.
  assert.deepEqual(result.flow, [true, true, false]);
  assert.deepEqual(result.return, [true, true, false]);
});

test("a readout fed by an attribute follows that attribute", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(async () => {
    // The card updates on the frames after a push; let each one settle.
    const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const values = (card) =>
      [...card.shadowRoot.querySelectorAll(".hpfc-heatpump .hpfc-readout .hpfc-value")].map(
        (node) => node.textContent
      );
    const base = window.makeHass("en");

    // One device entity carrying its readings as attributes.
    const box = document.createElement("heatpump-flow-card");
    box.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        state_entity: "binary_sensor.compressor",
        cop: { entity: "sensor.hp_box", attribute: "cop" },
        thermal_power: {
          calculate: true,
          power: { entity: "sensor.hp_box", attribute: "p_el" },
          cop: { entity: "sensor.hp_box", attribute: "cop" },
        },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(box);
    const pushBox = async (attributes) => {
      box.hass = { ...base, states: { ...base.states, "sensor.hp_box": { state: "heat", attributes } } };
      await settle();
      return values(box);
    };
    const boxBefore = await pushBox({ cop: 3.1, p_el: 400 });
    const boxAfter = await pushBox({ cop: 4.8, p_el: 1900 });
    box.remove();

    // A COP sensor of its own behind a calculated thermal output.
    const metered = document.createElement("heatpump-flow-card");
    metered.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        state_entity: "binary_sensor.compressor",
        thermal_power: { calculate: true, power: "sensor.hp_power", cop: "sensor.hp_cop" },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(metered);
    const push = async (overrides) => {
      metered.hass = { ...base, states: { ...base.states, ...overrides } };
      await settle();
      return values(metered);
    };
    const copOnly = await push({ "sensor.hp_cop": { state: "5.0", attributes: {} } });
    const powerOnly = await push({
      "sensor.hp_cop": { state: "5.0", attributes: {} },
      "sensor.hp_power": { state: "1000", attributes: { unit_of_measurement: "W" } },
    });
    metered.remove();
    return { boxBefore, boxAfter, copOnly, powerOnly };
  });
  // Before the fix the values stayed at the first reading until an
  // unrelated entity changed.
  assert.deepEqual(result.boxBefore, ["1.2 kW", "3.1"]);
  assert.deepEqual(result.boxAfter, ["9.1 kW", "4.8"]);
  assert.deepEqual(result.copOnly, ["10.7 kW"]);
  assert.deepEqual(result.powerOnly, ["5.0 kW"]);
  assert.deepEqual(pageErrors, []);
});

test("the day's energy and the SPF are what the buckets added, not their running sums", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-recorder";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        energy_thermal: { entity: "sensor.energy_heat", today: true },
        energy_electric: { entity: "sensor.energy_total", today: true },
        spf: { thermal: "sensor.energy_heat", electric: "sensor.energy_draw", period: "day" },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    const at = (hoursAgo) => new Date(Date.now() - hoursAgo * 3600000).toISOString();
    // Rows the way the recorder serves them: a running `sum` and the
    // `change` that led to it - never a bucket's energy in the sum alone.
    const series = {
      // a lifetime counter that has seen 2,200 kWh before the window
      "sensor.energy_total": [
        { start: at(3), change: 0.5, sum: 2200.0, last_reset: null },
        { start: at(2), change: 0.4, sum: 2200.4, last_reset: null },
        { start: at(1), change: 0.6, sum: 2201.0, last_reset: null },
      ],
      // a power meter in watts: the recorder sums it in watt-hours
      "sensor.energy_heat": [
        { start: at(3), mean: 5000, change: 5000, sum: 5000 },
        { start: at(2), mean: 6000, change: 6000, sum: 11000 },
      ],
      // a counter that was reset inside the window
      "sensor.energy_draw": [
        { start: at(3), change: 3.0, sum: 3.0, last_reset: at(5) },
        { start: at(2), change: -2.0, sum: 1.0, last_reset: at(2) },
        { start: at(1), change: 0.5, sum: 1.5, last_reset: at(2) },
      ],
    };
    hass.states = {
      ...hass.states,
      "sensor.energy_total": { state: "2201.0", attributes: { unit_of_measurement: "kWh" } },
      "sensor.energy_heat": { state: "6000", attributes: { unit_of_measurement: "W", device_class: "power" } },
      "sensor.energy_draw": { state: "1.5", attributes: { unit_of_measurement: "kWh" } },
    };
    hass.callWS = (msg) =>
      Promise.resolve(Object.fromEntries(msg.statistic_ids.map((id) => [id, series[id] || []])));
    card.hass = hass;
  });
  await page.waitForFunction(() => {
    const chips = [
      ...document.getElementById("card-recorder").shadowRoot.querySelectorAll(".hpfc-status-chip"),
    ];
    return chips.length === 3 && chips.every((chip) => chip.style.display !== "none");
  });
  const labels = await page.evaluate(() =>
    [...document.getElementById("card-recorder").shadowRoot.querySelectorAll(".hpfc-status-chip")].map(
      (chip) => chip.querySelector("text").textContent
    )
  );
  assert.deepEqual(labels, ["Heat: 11.0 kWh", "Electricity: 1.5 kWh", "SPF: 2.44"]);
  assert.deepEqual(pageErrors, []);
  await page.evaluate(() => document.getElementById("card-recorder").remove());
});

test("rows without a change are read as the steps of their running sum", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-recorder-plain";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        entity: "switch.heat_pump",
        energy_electric: { entity: "sensor.energy_total", today: true },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    hass.states = {
      ...hass.states,
      "sensor.energy_total": { state: "12.5", attributes: { unit_of_measurement: "kWh" } },
    };
    hass.callWS = () =>
      Promise.resolve({
        // The step of the sum is the bucket's energy; the first row has no
        // earlier one and says nothing.
        "sensor.energy_total": [{ start: "2026-11-24T05:00:00+00:00", sum: 10.0 }, { start: "2026-11-24T06:00:00+00:00", sum: 12.5 }],
      });
    card.hass = hass;
  });
  await page.waitForFunction(() => {
    const chip = document
      .getElementById("card-recorder-plain")
      .shadowRoot.querySelector(".hpfc-status-energy_electric");
    return chip && chip.style.display !== "none";
  });
  const label = await page.evaluate(
    () =>
      document
        .getElementById("card-recorder-plain")
        .shadowRoot.querySelector(".hpfc-status-energy_electric text").textContent
  );
  assert.equal(label, "Electricity: 2.5 kWh");
  assert.deepEqual(pageErrors, []);
  await page.evaluate(() => document.getElementById("card-recorder-plain").remove());
});

test("a thermal output calculated from the draw and a COP carries a curve too", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-thermal-curve";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        state_entity: "binary_sensor.compressor",
        thermal_power: { calculate: true, power: "sensor.hp_power", cop: "sensor.hp_cop", sparkline: true },
      },
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
  });
  await page.waitForFunction(() => {
    const spark = document
      .getElementById("card-thermal-curve")
      .shadowRoot.querySelector(".hpfc-heatpump .hpfc-spark");
    return spark && !spark.classList.contains("hpfc-spark-empty");
  });
  const result = await page.evaluate(() => {
    const readout = document
      .getElementById("card-thermal-curve")
      .shadowRoot.querySelector(".hpfc-heatpump .hpfc-readout");
    return {
      value: readout.querySelector(".hpfc-value").textContent,
      title: readout.querySelector(".hpfc-spark title").textContent,
      tip: readout.querySelector(".hpfc-spark-tip").style.display,
    };
  });
  assert.equal(result.value, "9.2 kW");
  // The curve is electrical watts times the COP of each hour - in kilowatts
  // like the value it sits behind.
  assert.match(result.title, /^Last 24 h · ⌀ \d+\.\d kW · ↓ \d+\.\d kW · ↑ \d+\.\d kW$/);
  assert.equal(result.tip, "", "the live tip is drawn");
  assert.deepEqual(pageErrors, []);
  await page.evaluate(() => document.getElementById("card-thermal-curve").remove());
});

test("no language is left with another one's wording", async () => {
  await page.goto(`${previewUrl}?layout=energy-hub`);
  // The mode names of a climate entity, as the popover offers them.
  const modes = {
    en: ["Off", "Auto", "Heat", "Cool"],
    de: ["Aus", "Automatik", "Heizen", "Kühlen"],
    fr: ["Arrêt", "Automatique", "Chauffage", "Climatisation"],
    it: ["Spento", "Automatico", "Riscaldamento", "Raffreddamento"],
    nl: ["Uit", "Automatisch", "Verwarmen", "Koelen"],
    pl: ["Wył.", "Automatyczny", "Grzanie", "Chłodzenie"],
    cs: ["Vypnuto", "Automaticky", "Topení", "Chlazení"],
  };
  const expected = {
    en: ["Compressor", "Devices", "Energy hub", "Narrow · one column", "Automatic"],
    de: ["Kompressor", "Verbraucher", "Energie-Hub", "Schmal · eine Spalte", "Automatik"],
    fr: ["Compresseur", "Appareils", "Hub d'énergie", "Étroit · une colonne", "Automatique"],
    it: ["Compressore", "Dispositivi", "Hub energetico", "Stretto · una colonna", "Automatico"],
    nl: ["Compressor", "Apparaten", "Energiehub", "Smal · één kolom", "Automatisch"],
    pl: ["Sprężarka", "Urządzenia", "Hub energii", "Wąski · jedna kolumna", "Automatyczny"],
    cs: ["Kompresor", "Spotřebiče", "Energetický uzel", "Úzké · jeden sloupec", "Automaticky"],
  };
  const result = await page.evaluate((languages) => {
    const out = {};
    for (const lang of languages) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        electrics_style: "hub",
        heatpump: {
          state_entity: "binary_sensor.compressor",
          mode: "select.system_mode",
          compressor: "sensor.compressor_load",
        },
        pv: window.previewConfigs["energy-hub"].pv,
        buffer: {},
        circuits: [{ type: "radiator", mode: "climate.circuit_a", pump: "binary_sensor.circuit_a_pump" }],
      });
      document.body.appendChild(card);
      card.hass = window.makeHass(lang);
      const root = card.shadowRoot;
      root.querySelector(".hpfc-circuit .hpfc-chip").dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const editor = document.createElement("heatpump-flow-card-editor");
      document.body.appendChild(editor);
      editor.setConfig({ type: "custom:heatpump-flow-card", layout: "narrow" });
      editor.hass = window.makeHass(lang);
      const schema = editor._schema(editor._toData(editor._config), editor._texts);
      const option = (row, value) =>
        row.selector.select.options.find((entry) => entry.value === value).label;
      out[lang] = {
        compressor: root.querySelector(".hpfc-heatpump .hpfc-readout .hpfc-label").textContent,
        devices: [...root.querySelectorAll("svg text")].map((node) => node.textContent),
        hub: option(schema.find((entry) => entry.name === "electrics_style"), "hub"),
        narrow: option(schema.find((entry) => entry.name === "layout"), "narrow"),
        mode: root.querySelector(".hpfc-heatpump .hpfc-chip text").textContent,
        hvacModes: [...root.querySelectorAll(".hpfc-pop-options button")].map((button) => button.textContent),
      };
      card.remove();
      editor.remove();
    }
    return out;
  }, Object.keys(expected));
  for (const [lang, [compressor, devices, hub, narrow, mode]] of Object.entries(expected)) {
    assert.equal(result[lang].compressor, compressor, `${lang} names the compressor load`);
    assert.ok(result[lang].devices.includes(devices), `${lang} names the hub's devices`);
    assert.equal(result[lang].hub, hub);
    assert.equal(result[lang].narrow, narrow, `${lang} names the narrow layout`);
    assert.equal(result[lang].mode, mode, `${lang} names the automatic mode`);
    assert.deepEqual(result[lang].hvacModes, modes[lang], `${lang} names the heating modes`);
  }
  assert.deepEqual(pageErrors, []);
});

test("with an intermediate circuit the tank's side shows the heating circuit's own temperatures (#44)", async () => {
  await page.goto(`${previewUrl}?layout=intermediate&lang=en`);
  const result = await page.evaluate(() => {
    const badges = (card) =>
      [...card.shadowRoot.querySelectorAll(".hpfc-badge")].map((badge) => ({
        text: badge.querySelector("text").textContent,
        x: Number(badge.querySelector("text").getAttribute("x")),
        label: badge.getAttribute("aria-label"),
        fill: badge.querySelector("rect:not(.hpfc-badge-under)").style.fill,
      }));
    const preview = window.previewConfigs.intermediate;
    const wide = document.getElementById("card-intermediate");
    const svg = wide.shadowRoot.querySelector("svg");
    // The colour the heat pump's flow pipe leaves the cabinet with.
    const toTank = svg.querySelector(".hpfc-pipe-group:not([data-part]) .hpfc-pipe");
    const gradient = toTank.getAttribute("stroke").replace(/^url\(#(.+)\)$/, "$1");
    const start = svg.querySelector(`#${gradient} stop`).getAttribute("stop-color");

    const draw = (config, id) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(config);
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const out = badges(card);
      card.remove();
      return out;
    };
    return {
      wide: badges(wide),
      pipeStart: start,
      narrow: draw({ ...preview, layout: "narrow" }),
      withoutTank: draw({ ...preview, buffer: false }),
      onlyFlow: draw({
        ...preview,
        heatpump: { ...preview.heatpump, intermediate_return_temp: undefined },
      }),
    };
  });

  // The heat pump's own pipes carry the intermediate pair; the heating
  // circuit's pair sits where it leaves the tank.
  assert.deepEqual(
    result.wide.map((badge) => badge.text),
    ["43.8 °C", "39.3 °C", "41.3 °C", "38.4 °C", "18.4 l/min"]
  );
  assert.deepEqual(
    result.wide.map((badge) => badge.label),
    ["Intermediate circuit – Flow", "Intermediate circuit – Return", "Flow", "Return", "Flow rate"]
  );
  const [intermediateFlow, intermediateReturn, flow, ret, rate] = result.wide;
  assert.equal(intermediateFlow.x, rate.x, "the intermediate pair sits on the heat pump's pipes");
  assert.equal(intermediateReturn.x, rate.x);
  assert.equal(flow.x, ret.x, "the heating circuit's pair sits on the tank's outlet");
  assert.ok(flow.x > intermediateFlow.x + 60, "and that is on the other side of the tank");
  assert.equal(flow.x - intermediateFlow.x, ret.x - intermediateReturn.x);
  // The pipe from the heat pump to the tank takes its colour from the
  // intermediate circuit, the water it actually carries.
  assert.equal(result.pipeStart, intermediateFlow.fill);

  // One column: the same four readings.
  assert.deepEqual(
    result.narrow.map((badge) => badge.text),
    ["43.8 °C", "39.3 °C", "41.3 °C", "38.4 °C", "18.4 l/min"]
  );
  // Without a tank there is one circuit only, and the intermediate pair has
  // nowhere of its own to sit.
  assert.deepEqual(
    result.withoutTank.map((badge) => badge.text),
    ["41.3 °C", "38.4 °C", "18.4 l/min"]
  );
  // One of the two is enough to move that side's reading.
  assert.deepEqual(
    result.onlyFlow.map((badge) => badge.text),
    ["43.8 °C", "41.3 °C", "38.4 °C", "18.4 l/min"]
  );
  assert.equal(result.onlyFlow[0].x, result.onlyFlow[3].x,
    "the intermediate flow sits on the heat pump, next to the flow rate");
  assert.ok(result.onlyFlow[1].x > result.onlyFlow[0].x + 60, "only the flow moved to the tank");
  assert.equal(result.onlyFlow[2].x, result.onlyFlow[0].x, "the return stays on the heat pump");
  assert.deepEqual(pageErrors, []);
});

test("the editor offers the intermediate circuit and keeps its sensors", async () => {
  await page.goto(`${previewUrl}?layout=intermediate`);
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: {
        flow_temp: "sensor.heating_flow_temperature",
        return_temp: "sensor.heating_return_temperature",
        intermediate_flow_temp: "sensor.intermediate_flow_temperature",
        intermediate_return_temp: "sensor.intermediate_return_temperature",
      },
      buffer: { top: "sensor.buffer_top" },
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    };
    editor.setConfig(config);
    editor.hass = window.makeHass("de");
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const hpRow = schema.find((row) => row.name === "heatpump");
    const fields = hpRow.schema.flatMap((row) => (row.type === "grid" ? row.schema.map((f) => f.name) : [row.name]));
    return {
      fields,
      roundTrip: editor._toConfig(data).heatpump,
      computeLabel: editor._texts.intermediate_flow_temp,
    };
  });
  for (const field of ["intermediate_flow_temp", "intermediate_return_temp"]) {
    assert.ok(result.fields.includes(field), `editor is missing ${field}`);
  }
  assert.deepEqual(result.roundTrip, {
    flow_temp: "sensor.heating_flow_temperature",
    return_temp: "sensor.heating_return_temperature",
    intermediate_flow_temp: "sensor.intermediate_flow_temperature",
    intermediate_return_temp: "sensor.intermediate_return_temperature",
  });
  assert.equal(result.computeLabel, "Zwischenkreis, Vorlauftemperatur");
});

test("no pipe runs through the status strip", async () => {
  // `full` is the layout with the most going on below the plant: solar lanes
  // dropping in from the collector, and the row of chips.
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(() => {
    const svg = document.getElementById("card-full").shadowRoot.querySelector("svg");
    const chips = [...svg.querySelectorAll(".hpfc-status-chip")]
      .filter((chip) => chip.style.display !== "none")
      .map((chip) => chip.querySelector("rect").getBBox());
    const crossed = [];
    for (const pipe of svg.querySelectorAll(".hpfc-pipe")) {
      const length = pipe.getTotalLength();
      for (let at = 0; at <= length; at += 2) {
        const point = pipe.getPointAtLength(at);
        const hit = chips.some(
          (box) =>
            point.x > box.x - 5 &&
            point.x < box.x + box.width + 5 &&
            point.y > box.y - 5 &&
            point.y < box.y + box.height + 5
        );
        if (hit) {
          crossed.push(`${pipe.parentNode.getAttribute("class")} at ${Math.round(point.x)},${Math.round(point.y)}`);
          break;
        }
      }
    }
    return { chips: chips.length, crossed };
  });
  assert.ok(result.chips >= 5, "the demo plant configures a full strip");
  assert.deepEqual(result.crossed, [], "a pipe through a chip makes both hard to read");
});

test("the status strip wraps onto another line instead of hiding chips", async () => {
  await page.goto(`${previewUrl}?layout=narrow`);
  // The demo's narrow plant carries every chip there is - too many for one
  // line of a phone-wide column, and in German for the second card.
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-strip-dual";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: window.previewConfigs.narrow.heatpump,
      buffer: {},
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("de");
  });
  await page.waitForFunction(
    (count) =>
      ["card-narrow", "card-strip-dual"].every((id) =>
        [
          ...document.getElementById(id).shadowRoot.querySelectorAll(".hpfc-status-chip"),
        ].filter((chip) => chip.style.display !== "none").length >= count
      ),
    8
  );
  const result = await page.evaluate(() => {
    const read = (id) => {
      const card = document.getElementById(id);
      const svg = card.shadowRoot.querySelector("svg");
      const limit = Number(svg.getAttribute("viewBox").split(" ")[2]);
      const chips = [...svg.querySelectorAll(".hpfc-status-chip")]
        .filter((chip) => chip.style.display !== "none")
        .map((chip) => {
          const box = chip.querySelector("rect").getBBox();
          return { label: chip.querySelector("text").textContent, x: box.x, right: box.x + box.width, y: box.y };
        });
      const lines = [...new Set(chips.map((chip) => chip.y))];
      // On every line: in order, clear of each other, and inside the drawing.
      const tidy = lines.every((y) =>
        chips
          .filter((chip) => chip.y === y)
          .every((chip, index, line) =>
            index === 0 || line.slice(0, index).every((other) => other.right + 4 <= chip.x)
          )
      );
      return {
        chips,
        lines: lines.length,
        tidy,
        inside: chips.every((chip) => chip.x >= 0 && chip.right <= limit),
      };
    };
    return { narrow: read("card-narrow"), dual: read("card-strip-dual") };
  });
  for (const [name, strip] of Object.entries(result)) {
    assert.equal(strip.chips.length, 8, `${name}: every configured chip is shown`);
    assert.ok(strip.chips.every((chip) => !chip.label.endsWith("…")), `${name}: none is cut short`);
    assert.equal(strip.tidy, true, `${name}: the chips of a line do not overlap`);
    assert.equal(strip.inside, true, `${name}: the chips stay inside the drawing`);
  }
  // One column of a phone is too narrow for eight chips: they take several lines.
  assert.ok(result.narrow.lines >= 2, `narrow: expected several lines, got ${result.narrow.lines}`);
  await page.evaluate(() => document.getElementById("card-strip-dual").remove());
  assert.deepEqual(pageErrors, []);
});

/* ---- audit release 1.17.0 -------------------------------------------------
 * Every test from here on was written before its fix and watched failing.
 */

test("a compact circuit keeps its pump clear of its values", async () => {
  await page.goto(`${previewUrl}?layout=compact`);
  const hits = await page.evaluate(() => {
    const root = document.getElementById("card-compact").shadowRoot;
    const found = [];
    for (const circuit of root.querySelectorAll(".hpfc-circuit")) {
      const pump = circuit.querySelector(".hpfc-pump-body").getBoundingClientRect();
      for (const text of circuit.querySelectorAll(".hpfc-readout text")) {
        const rect = text.getBoundingClientRect();
        if (rect.left < pump.right && rect.right > pump.left && rect.top < pump.bottom && rect.bottom > pump.top) {
          found.push(text.textContent);
        }
      }
    }
    return found;
  });
  assert.deepEqual(hits, [], `the pump sits on a value: ${hits.join(", ")}`);
});

test("heat waves stay clear of the readouts while a circuit runs", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const hits = await page.evaluate(() => {
    const root = document.getElementById("card-dual").shadowRoot;
    const found = [];
    for (const emitter of root.querySelectorAll(".hpfc-emitter.hpfc-running")) {
      const values = [...emitter.parentNode.querySelectorAll(".hpfc-readout .hpfc-value")].map((node) => ({
        text: node.textContent,
        rect: node.getBoundingClientRect(),
      }));
      for (const wave of emitter.querySelectorAll(".hpfc-heatwave")) {
        // the resting place of the wave, plus the travel of hpfc-rise: 8 px up, 6 px down
        const box = wave.getBBox();
        const matrix = wave.parentNode.getScreenCTM();
        const top = new DOMPoint(box.x - 1, box.y - 9).matrixTransform(matrix);
        const bottom = new DOMPoint(box.x + box.width + 1, box.y + box.height + 7).matrixTransform(matrix);
        for (const { text, rect: value } of values) {
          if (value.left < bottom.x && value.right > top.x && value.top < bottom.y && value.bottom > top.y) {
            found.push(`a wave over "${text}"`);
          }
        }
      }
    }
    return found;
  });
  assert.deepEqual(hits, [], hits.join(", "));
});

test("hot-water columns share the width they are drawn in", async () => {
  const result = await page.evaluate(() => {
    const build = (layout, dhw) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout,
        heatpump: { power: "sensor.hp_power" },
        buffer: {},
        dhw,
        circuits: [],
      });
      document.body.appendChild(card);
      const hass = window.makeHass("fr");
      hass.states["sensor.dhw_charge"] = {
        entity_id: "sensor.dhw_charge",
        state: "100",
        attributes: { unit_of_measurement: "%" },
      };
      card.hass = hass;
      const root = card.shadowRoot;
      const values = [...root.querySelectorAll(".hpfc-dhw .hpfc-readout .hpfc-value")].map((node) =>
        node.getBoundingClientRect()
      );
      const badges = [...root.querySelectorAll(".hpfc-badge rect")].map((node) => node.getBoundingClientRect());
      const squeezed = values.some((a, i) => values.some((b, j) => i < j && a.left < b.right - 1 && a.right > b.left + 1));
      const onBadge = values.some((value) =>
        badges.some((badge) => value.left < badge.right && value.right > badge.left && value.top < badge.bottom && value.bottom > badge.top)
      );
      card.remove();
      return { drawn: values.length, squeezed, onBadge };
    };
    const four = {
      temp: "sensor.dhw_temperature",
      target_temp: "number.dhw_setpoint",
      charge: "sensor.dhw_charge",
      pump: "binary_sensor.dhw_pump",
    };
    return {
      dense: build("compact-dual", four),
      wide: build("narrow", four),
      withBadge: build("narrow", { ...four, flow_rate: "sensor.dhw_flow_rate" }),
    };
  });
  assert.equal(result.dense.drawn, 3, "a dense panel draws the three that fit");
  assert.equal(result.dense.squeezed, false, "the values sit on each other");
  assert.equal(result.wide.drawn, 4, "a panel with room for a fourth column draws it");
  assert.equal(result.withBadge.drawn, 3);
  assert.equal(result.withBadge.onBadge, false, "the flow badge sits on a value");
});

test("a long status text stays inside its chip", async () => {
  const inside = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { power: "sensor.hp_power", status: "sensor.hp_status_long" },
    });
    const hass = window.makeHass("de");
    hass.states["sensor.hp_status_long"] = {
      entity_id: "sensor.hp_status_long",
      state: "Heizen mit Wärmeübergabe über Pufferspeicher",
      attributes: {},
    };
    document.body.appendChild(card);
    card.hass = hass;
    const chip = card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-chip");
    const text = chip.querySelector("text").getBoundingClientRect();
    const rect = chip.querySelector("rect").getBoundingClientRect();
    card.remove();
    return { inside: text.left >= rect.left + 4 && text.right <= rect.right - 4, label: chip.querySelector("text").textContent };
  });
  assert.equal(inside.inside, true, `the status text leaves its chip: "${inside.label}"`);
});

test("the refrigerant list fits in French and Italian", async () => {
  const fits = {};
  for (const lang of ["fr", "it"]) {
    fits[lang] = await page.evaluate(
      ({ lang, heatpump }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({ type: "custom:heatpump-flow-card", layout: "single", heatpump });
        card.hass = window.makeHass(lang);
        document.body.appendChild(card);
        const list = card.shadowRoot.querySelector(".hpfc-ref-circuit");
        const labels = [...list.querySelectorAll(".hpfc-readout .hpfc-label")].map((node) => ({
          text: node.textContent,
          rect: node.getBoundingClientRect(),
        }));
        const clear = labels.every((a, i) =>
          labels.every(
            (b, j) =>
              i === j ||
              a.rect.right <= b.rect.left ||
              a.rect.left >= b.rect.right ||
              a.rect.bottom <= b.rect.top ||
              a.rect.top >= b.rect.bottom
          )
        );
        const marked = list.querySelectorAll(".hpfc-ref-marker").length;
        card.remove();
        return { clear, marked, words: labels.map((label) => label.text) };
      },
      { lang, heatpump: refCircuitFields }
    );
  }
  for (const [lang, state] of Object.entries(fits)) {
    assert.equal(state.clear, true, `${lang}: the list labels run into each other: ${state.words.join(" | ")}`);
    assert.equal(state.marked, 4, `${lang}: every reading carries its number`);
  }
  assert.deepEqual(fits.fr.words[2], "Ligne liquide");
});

test("heat output fits in French, Italian and Dutch", async () => {
  const cut = await page.evaluate(() => {
    const found = [];
    for (const lang of ["fr", "it", "nl"]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: {
          power: "sensor.hp_power",
          flow_temp: "sensor.hp_flow_temperature",
          cop: "sensor.hp_cop",
          thermal_power: { calculate: true, power: "sensor.hp_power", cop: "sensor.hp_cop" },
        },
      });
      card.hass = window.makeHass(lang);
      document.body.appendChild(card);
      for (const label of card.shadowRoot.querySelectorAll(".hpfc-heatpump .hpfc-readout .hpfc-label")) {
        if (/…$/.test(label.textContent)) found.push(`${lang}: ${label.textContent}`);
      }
      card.remove();
    }
    return found;
  });
  assert.deepEqual(cut, [], `a readout of the heat pump is cut short: ${cut.join(", ")}`);
});

test("long names stay inside their panel", async () => {
  const hits = await page.evaluate(() => {
    const config = JSON.parse(JSON.stringify(window.previewConfigs.full));
    config.heatpump.name = "Wärmepumpe mit integrierter Hydraulikweiche";
    config.buffer.name = "Pufferspeicher Heizungswasser Süd";
    config.pv.name = "Photovoltaikanlage Norddach und Westdach";
    config.solar.name = "Solarkollektoren Dach Süd";
    config.pv.battery = { entities: ["sensor.battery_1_soc", "sensor.battery_2_soc"], name: "Batteriespeicher Keller Nordseite" };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig(config);
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const root = card.shadowRoot;
    const found = [];
    for (const panel of root.querySelectorAll(".hpfc-node")) {
      const plate = panel.querySelector(".hpfc-panel");
      const title = panel.querySelector(".hpfc-title");
      if (!plate || !title) continue;
      const rect = title.getBoundingClientRect();
      const box = plate.getBoundingClientRect();
      if (rect.left < box.left || rect.right > box.right) found.push(title.textContent);
    }
    // a tank title is centred over a narrow tank: it may reach past it, but never into a badge
    const tankTitle = root.querySelector(".hpfc-buffer .hpfc-title, .hpfc-tank .hpfc-title");
    const titleRect = tankTitle.getBoundingClientRect();
    for (const badge of root.querySelectorAll(".hpfc-badge rect")) {
      const rect = badge.getBoundingClientRect();
      if (titleRect.left < rect.right && titleRect.right > rect.left && titleRect.top < rect.bottom && titleRect.bottom > rect.top) {
        found.push(`${tankTitle.textContent} over a badge`);
      }
    }
    card.remove();
    return found;
  });
  assert.deepEqual(hits, [], `a title leaves its room: ${hits.join(", ")}`);
});

test("the aux plate shows its whole label in all six languages", async () => {
  const shown = await page.evaluate(() => {
    const out = {};
    for (const lang of ["en", "de", "fr", "it", "nl", "pl"]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { entity: "switch.heat_pump", aux_heat: "binary_sensor.aux_heat", aux_heat_power: "sensor.aux_heat_power" },
      });
      document.body.appendChild(card);
      card.hass = window.makeHass(lang);
      const aux = card.shadowRoot.querySelector(".hpfc-aux");
      const label = aux.querySelector(".hpfc-label");
      const rect = label.getBoundingClientRect();
      const value = aux.querySelector(".hpfc-value").getBoundingClientRect();
      const plate = aux.querySelector(".hpfc-aux-plate").getBoundingClientRect();
      out[lang] = {
        whole: !/…$/.test(label.textContent),
        above: rect.bottom <= value.top,
        inside: rect.left >= plate.left && rect.right <= plate.right,
      };
      card.remove();
    }
    return out;
  });
  for (const [lang, state] of Object.entries(shown)) {
    assert.deepEqual(state, { whole: true, above: true, inside: true }, lang);
  }
});

test("every heat pump readout gets its row", async () => {
  const result = await page.evaluate(() => {
    const build = (heatpump) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "single", heatpump });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const hp = card.shadowRoot.querySelector(".hpfc-heatpump");
      const rows = [...hp.querySelectorAll(".hpfc-readout")].filter((node) => !node.closest(".hpfc-ref-circuit"));
      const out = {
        labels: rows.map((row) => row.querySelector(".hpfc-label").textContent),
        panel: Number(hp.querySelector(".hpfc-panel").getAttribute("height")),
      };
      card.remove();
      return out;
    };
    const three = { power: "sensor.hp_power", cop: "sensor.hp_cop", outside_temp: "sensor.outside_temperature" };
    const five = { ...three, eer: "sensor.hp_eer", compressor: "sensor.compressor_load" };
    return { three: build(three), five: build(five) };
  });
  assert.equal(result.three.labels.length, 3);
  assert.equal(result.five.labels.length, 5, `only these are drawn: ${result.five.labels.join(", ")}`);
  assert.equal(result.five.panel, result.three.panel + 2 * 38, "the panel grows with its rows");
});

test("tiles wrap inside the canvas and honour the flow threshold", async () => {
  const result = await page.evaluate(() => {
    // the fullest bus there can be: six of its own nodes and four custom consumers
    const consumers = "ABCD".split("").map((letter) => `sensor.node_${letter}`);
    for (const entity of consumers) {
      window.demoStates[entity] = {
        entity_id: entity,
        state: "20",
        attributes: { unit_of_measurement: "W", device_class: "power" },
      };
    }
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      heatpump: { power: "sensor.hp_power" },
      pv: {
        power: "sensor.pv_power",
        battery_power: "sensor.battery_power",
        grid_power: "sensor.grid_power",
        house: "sensor.house_power",
        wallbox: "sensor.wallbox_power",
        flow_threshold: 25,
        consumers,
      },
      circuits: [],
    });
    document.body.appendChild(card);
    card.hass = window.makeHass("en");
    const root = card.shadowRoot;
    const canvas = root.querySelector("svg.hpfc-svg").getBoundingClientRect();
    const tiles = [...root.querySelectorAll(".hpfc-enode")];
    const outside = tiles.filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.left < canvas.left - 1 || rect.right > canvas.right + 1 || rect.bottom > canvas.bottom + 1;
    }).length;
    const rows = new Set(tiles.map((node) => Math.round(node.querySelector("rect").getBoundingClientRect().top))).size;
    const running = root.querySelector(".hpfc-enode-consumer-0").classList.contains("hpfc-running");
    const out = { tiles: tiles.length, outside, rows, running };
    card.remove();
    return out;
  });
  assert.equal(result.tiles, 10);
  assert.equal(result.outside, 0, "a tile is drawn past the canvas");
  assert.equal(result.rows, 2, "ten tiles take two rows of at most six");
  assert.equal(result.running, false, "20 W is below a threshold of 25 W");
});

test("a plain badge has an opaque underlay", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const state = await page.evaluate(() => {
    const root = document.getElementById("card-full").shadowRoot;
    const plain = [...root.querySelectorAll(".hpfc-badge.hpfc-badge-plain")];
    const badge = plain.find((node) => node.classList.contains("hpfc-flowing")) || plain[0];
    const under = badge.querySelector(".hpfc-badge-under");
    return {
      plain: plain.length,
      present: Boolean(under),
      fill: under ? getComputedStyle(under).fill : "",
      plate: getComputedStyle(badge.querySelector("rect:not(.hpfc-badge-under)")).fill,
    };
  });
  assert.ok(state.plain > 0, "the demo has a plain badge");
  assert.equal(state.present, true, "a plain badge has no underlay");
  assert.match(state.plate, /^rgba\(/, "the plain plate itself is translucent grey");
  assert.doesNotMatch(state.fill, /rgba\(|\//, `the underlay lets a pipe show through: ${state.fill}`);
});

test("the sparkline steps back behind its label", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const style = await page.evaluate(() => {
    const root = document.getElementById("card-full").shadowRoot;
    const line = root.querySelector(".hpfc-spark-line");
    return line
      ? { width: getComputedStyle(line).strokeWidth, opacity: getComputedStyle(line).opacity }
      : null;
  });
  assert.ok(style, "the demo shows a sparkline");
  assert.equal(style.width, "1px");
  assert.ok(Number(style.opacity) <= 0.3, `the line still runs through its label: opacity ${style.opacity}`);
});

test("a wood stove charge shimmers the tank", async () => {
  const state = await page.evaluate(() => {
    const build = (sources) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        heatpump: { entity: "switch.heat_pump" },
        buffer: { top: "sensor.buffer_top" },
        circuits: [],
        ...sources,
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states["switch.heat_pump"] = { entity_id: "switch.heat_pump", state: "off", attributes: {} };
      hass.states["binary_sensor.wood_stove"] = { entity_id: "binary_sensor.wood_stove", state: "on", attributes: {} };
      card.hass = hass;
      const on = card.shadowRoot.querySelector(".hpfc-tank .hpfc-bubbles").classList.contains("hpfc-on");
      card.remove();
      return on;
    };
    return {
      idle: build({}),
      stove: build({ wood_stove: { entity: "binary_sensor.wood_stove" } }),
    };
  });
  assert.equal(state.idle, false, "nothing charges the tank");
  assert.equal(state.stove, true, "the tank stands still while the wood stove charges it");
});

test("a list with mixed units adds up converted", async () => {
  const value = await page.evaluate(() => {
    const hass = window.makeHass("en");
    hass.states["sensor.big_meter"] = {
      entity_id: "sensor.big_meter",
      state: "2",
      attributes: { unit_of_measurement: "kW", device_class: "power" },
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      pv: { power: { entities: ["sensor.pv_inverter_2", "sensor.big_meter"] } },
      heatpump: {},
      circuits: [],
    });
    document.body.appendChild(card);
    card.hass = hass;
    const text = card.shadowRoot.querySelector(".hpfc-pv .hpfc-readout .hpfc-value").textContent;
    card.remove();
    return text;
  });
  // 980 W + 2 kW
  assert.equal(value, "2,980 W");
});

test("a folded value is formatted like a single one", async () => {
  const values = await page.evaluate(() => {
    const read = (battery) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "pv-single",
        pv: { power: "sensor.pv_power", battery },
        heatpump: {},
        circuits: [],
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const readouts = card.shadowRoot.querySelectorAll(".hpfc-pv .hpfc-readout .hpfc-value");
      const text = readouts[readouts.length - 1].textContent;
      card.remove();
      return text;
    };
    return {
      single: read("sensor.battery_1_soc"),
      folded: read({ entities: ["sensor.battery_1_soc", "sensor.battery_2_soc"] }),
    };
  });
  assert.match(values.single, /^84/, `the demo's single battery reads ${values.single}`);
  assert.equal(values.folded, values.single.replace("84", "81"), "the folded share reads differently from a single sensor");
});

test("a value that rounds to zero prints unsigned", async () => {
  const shown = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      pv: { power: { entity: "sensor.tiny", decimals: 1 } },
      heatpump: {},
      circuits: [],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("de");
    hass.states["sensor.tiny"] = { entity_id: "sensor.tiny", state: "-0.04", attributes: { unit_of_measurement: "%" } };
    card.hass = hass;
    const text = card.shadowRoot.querySelector(".hpfc-pv .hpfc-readout .hpfc-value").textContent;
    card.remove();
    return text;
  });
  // the card's own formatter: one decimal, and no space before a percent
  assert.equal(shown, "0,0%");
});

test("a unit override reaches the sparkline", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.id = "card-override";
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      heatpump: {},
      circuits: [],
      pv: { power: { entity: "sensor.hp_power", unit: "kW", sparkline: true } },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    hass.states["sensor.hp_power"] = {
      state: "3480",
      attributes: { unit_of_measurement: "W", device_class: "power" },
    };
    // the recorder's rows are watts, as the sensor reports them
    const rows = Array.from({ length: 6 }, (_, index) => ({
      start: new Date(Date.now() - (6 - index) * 3600000).toISOString(),
      mean: 1000,
      unit: "W",
    }));
    hass.callWS = (msg) => Promise.resolve(Object.fromEntries(msg.statistic_ids.map((id) => [id, rows])));
    card.hass = hass;
  });
  await page.waitForFunction(() =>
    [...document.getElementById("card-override")._scene.spark.values()].some((spark) => spark.store.mode === "stats")
  );
  const scale = await page.evaluate(() => {
    const card = document.getElementById("card-override");
    const spark = [...card._scene.spark.values()].find((entry) => entry.store.mode === "stats");
    const out = { first: spark.store.points[0].v, live: spark.store.live };
    card.remove();
    return out;
  });
  // the field says kW: its live tip and its history count watts on one scale
  assert.equal(scale.live, 3480000);
  assert.equal(scale.first, 1000000, "the recorder's rows are read in the sensor's unit, not the overridden one");
});

test("Fahrenheit readings get the colours of their Celsius", async () => {
  const fills = await page.evaluate(() => {
    const build = (state, unit) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { flow_temp: "sensor.probe" },
        buffer: { top: "sensor.probe" },
        circuits: [{ type: "radiator", flow_temp: "sensor.probe", pump: "binary_sensor.circuit_a_pump" }],
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states["sensor.probe"] = {
        entity_id: "sensor.probe",
        state,
        attributes: { unit_of_measurement: unit, device_class: "temperature" },
      };
      card.hass = hass;
      const root = card.shadowRoot;
      const pipe = root.querySelector(".hpfc-pipe-group .hpfc-pipe");
      const gradient = pipe.getAttribute("stroke").replace(/^url\(#(.+)\)$/, "$1");
      const out = {
        badge: root.querySelector(".hpfc-badge:not(.hpfc-badge-plain) rect:not(.hpfc-badge-under)").style.fill,
        pipe: root.querySelector(`#${gradient} stop`).getAttribute("stop-color"),
        value: root.querySelector(".hpfc-circuit .hpfc-readout .hpfc-value").style.fill,
      };
      card.remove();
      return out;
    };
    return { celsius: build("60", "°C"), fahrenheit: build("140", "°F"), coolC: build("20", "°C"), coolF: build("68", "°F") };
  });
  assert.deepEqual(fills.fahrenheit, fills.celsius, "140 °F is 60 °C");
  assert.deepEqual(fills.coolF, fills.coolC, "68 °F is 20 °C");
});

test("an unknown status follows the running state", async () => {
  const modes = await page.evaluate(() => {
    const build = (status, pump) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: { entity: "switch.heat_pump", status: "sensor.hp_status_x" },
      });
      document.body.appendChild(card);
      const hass = window.makeHass("de");
      hass.states["sensor.hp_status_x"] = { entity_id: "sensor.hp_status_x", state: status, attributes: {} };
      hass.states["switch.heat_pump"] = { entity_id: "switch.heat_pump", state: pump, attributes: {} };
      card.hass = hass;
      const chip = card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-chip");
      const out = chip.getAttribute("class");
      card.remove();
      return out;
    };
    return { idle: build("Hält", "off"), running: build("Hält", "on"), heating: build("Heizen", "on") };
  });
  assert.match(modes.idle, /hpfc-mode-idle/, `a standing plant with an unknown status reads as heating: "${modes.idle}"`);
  assert.doesNotMatch(modes.idle, /hpfc-mode-heat/);
  assert.match(modes.running, /hpfc-mode-heat/);
  assert.match(modes.heating, /hpfc-mode-heat/);
});

test("the editor round trip keeps what the form does not show", async () => {
  const config = {
    type: "custom:heatpump-flow-card",
    layout: "dual",
    heatpump: { power: "sensor.hp_power" },
    buffer: {},
    circuits: false,
    electrics: false,
    dim_inactive: false,
    view_layout: { position: "sidebar" },
    grid_options: { columns: 6 },
  };
  const result = await page.evaluate((config) => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig(config);
    const data = editor._toData(config);
    const saved = editor._toConfig({ ...data, title: "Boiler room" });
    return { saved, count: data.circuit_count };
  }, config);
  assert.equal(result.count, 0, "a card without circuits opens without any");
  for (const key of ["electrics", "dim_inactive", "view_layout", "grid_options"]) {
    assert.deepEqual(result.saved[key], config[key], `${key} is dropped by the editor`);
  }
  assert.equal(result.saved.circuits, false);
  assert.equal(result.saved.title, "Boiler room");
});

test("the editor's entity pickers offer what their field reads", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      heatpump: { flow_temp: "device_tracker.hp_flow", mode: "climate.hp" },
      circuits: [{ type: "radiator", pump: "binary_sensor.pump", valve: "valve.mixer" }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const flat = (rows) => rows.flatMap((row) => (Array.isArray(row.schema) ? flat(row.schema) : [row]));
    const all = flat(editor._schema(data, editor._texts));
    const pick = (name) => all.filter((row) => row.name === name).map((row) => row.selector.entity.domain || null);
    const widened = editor._toData({ ...config, heatpump: { flow_temp: "sensor.other" } });
    return {
      flow: pick("flow_temp"),
      mode: pick("mode"),
      pump: pick("pump"),
      valve: pick("valve"),
      target: pick("target_temp"),
      charge: pick("charge"),
      power: pick("power"),
      ref: pick("ref_suction_temp"),
      top: pick("top"),
      entity: pick("entity"),
      boost: pick("boost"),
      heater_mode: pick("heater_mode"),
      stamps: [editor._schemaStamp(widened), editor._schemaStamp(data)],
    };
  });
  const temperature = ["sensor", "number", "input_number", "climate", "water_heater"];
  assert.deepEqual(
    result.flow[0],
    [...temperature, "device_tracker"],
    "a temperature reads sensors and thermostats, and the domain a configuration already names"
  );
  for (const domain of result.flow.slice(1)) assert.deepEqual(domain, temperature, "only the field that names it is widened");
  assert.equal(result.mode.length, 3, "the heat pump's, the hot water's and the circuit's mode");
  for (const domain of result.mode) assert.deepEqual(domain, ["select", "input_select", "climate", "water_heater", "sensor"]);
  for (const domain of result.pump) assert.deepEqual(domain, ["binary_sensor", "sensor", "switch", "input_boolean", "light", "fan"]);
  assert.deepEqual(result.valve, [["sensor", "number", "input_number", "valve"]], "a mixing valve in its own domain is still offered");
  for (const domain of result.target) assert.deepEqual(domain, ["number", "input_number", "climate", "water_heater", "sensor"]);
  for (const domain of result.charge) assert.deepEqual(domain, ["sensor", "number", "input_number", "binary_sensor"]);
  for (const domain of result.power) assert.deepEqual(domain, ["sensor", "number", "input_number"]);
  assert.deepEqual(result.ref, [["sensor", "number", "input_number"]]);
  for (const domain of result.top) assert.deepEqual(domain, temperature);
  for (const key of ["entity", "boost", "heater_mode"]) {
    assert.ok(result[key].length > 0, `${key} is in the form`);
    for (const domain of result[key]) assert.equal(domain, null, `${key} takes anything`);
  }
  assert.equal(result.stamps[0], result.stamps[1], "a value never changes the form's shape");
});

test("a graphic style is an option that marks the card and falls back to classic", async () => {
  const result = await page.evaluate(() => {
    const mount = (config) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "dual", ...config });
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      return card;
    };
    const out = {};
    for (const style of ["technical", "soft", "classic", "nope", undefined]) {
      const card = mount(style ? { style } : {});
      out[String(style)] = { config: card._config.style, attr: card.getAttribute("data-hpfc-style") };
      card.remove();
    }
    return out;
  });
  assert.deepEqual(result.technical, { config: "technical", attr: "technical" });
  assert.deepEqual(result.soft, { config: "soft", attr: "soft" });
  for (const key of ["classic", "nope", "undefined"]) {
    assert.deepEqual(result[key], { config: "classic", attr: "classic" }, key);
  }
});

test("a style changes weights, caps and radii, and never a colour the theme gives", async () => {
  const result = await page.evaluate(() => {
    const out = {};
    for (const style of ["classic", "technical", "soft"]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "dual", style });
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      const root = card.shadowRoot;
      const cs = (node) => (node ? getComputedStyle(node) : null);
      const panel = root.querySelector(".hpfc-panel");
      const pipe = root.querySelector(".hpfc-pipe");
      const tankOutline = root.querySelector(".hpfc-tank-outline");
      out[style] = {
        rx: Number(panel.getAttribute("rx")),
        panelStroke: cs(panel).strokeWidth,
        panelFill: cs(panel).fill,
        pipeWidth: cs(pipe).strokeWidth,
        pipeCap: cs(pipe).strokeLinecap,
        textFill: cs(root.querySelector(".hpfc-title, .hpfc-value, .hpfc-label")).fill,
        // text keeps its width in every style: wider letter-spacing once made a hub label collide
        labelText: (() => {
          const nodes = [...root.querySelectorAll(".hpfc-label, .hpfc-value, .hpfc-title")];
          return nodes.map((node) => `${node.textContent}:${Math.round(node.getBoundingClientRect().width * 10)}`).join("|");
        })(),
        strokeColor: cs(panel).stroke,
        tankRx: tankOutline ? Number(tankOutline.getAttribute("rx")) : null,
      };
      card.remove();
    }
    return out;
  });
  assert.deepEqual(
    [result.classic.rx, result.technical.rx, result.soft.rx],
    [16, 3, 22],
    "the panel's corner: hairline edges for technical, generous for soft"
  );
  assert.deepEqual([result.classic.panelStroke, result.technical.panelStroke, result.soft.panelStroke], ["1px", "0.8px", "1.25px"]);
  assert.deepEqual([result.classic.panelFill, result.technical.panelFill, result.soft.panelFill], [
    "rgba(127, 127, 127, 0.1)",
    "rgba(127, 127, 127, 0)",
    "rgba(127, 127, 127, 0.2)",
  ]);
  assert.deepEqual([result.classic.panelStroke, result.technical.panelStroke, result.soft.panelStroke], ["1px", "0.8px", "1.25px"]);
  assert.deepEqual([result.classic.pipeWidth, result.technical.pipeWidth, result.soft.pipeWidth], ["8px", "6px", "9px"]);
  assert.deepEqual([result.classic.pipeCap, result.technical.pipeCap, result.soft.pipeCap], ["round", "butt", "round"]);
  for (const style of ["technical", "soft"]) {
    assert.equal(result[style].textFill, result.classic.textFill, `${style}: text keeps the theme's colour`);
    assert.equal(result[style].strokeColor, result.classic.strokeColor, `${style}: strokes keep the theme's colour`);
    assert.equal(result[style].labelText, result.classic.labelText, `${style}: every text has the width it has in classic`);
  }
  assert.ok(result.technical.tankRx < result.classic.tankRx && result.soft.tankRx > result.classic.tankRx, "the tank's corners follow the style");
});

test("a style may draw a symbol differently, inside the same box and without a word", async () => {
  const result = await page.evaluate(() => {
    const out = {};
    const box = (node) => {
      const b = node.getBBox();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const inside = (inner, outer) =>
      inner.x >= outer.x - 0.01 && inner.y >= outer.y - 0.01 &&
      inner.x + inner.w <= outer.x + outer.w + 0.01 && inner.y + inner.h <= outer.y + outer.h + 0.01;
    for (const style of ["classic", "technical", "soft"]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "dual", style });
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      const root = card.shadowRoot;
      const housing = [...root.querySelectorAll(".hpfc-housing-mark")];
      const tank = [...root.querySelectorAll(".hpfc-tank-mark")];
      out[style] = {
        housing: housing.map((node) => node.getAttribute("class")),
        tank: tank.map((node) => node.getAttribute("class")),
        shapes: [...housing, ...tank].map((node) => node.tagName.toLowerCase()),
        words: [...housing, ...tank].reduce((sum, node) => sum + node.querySelectorAll("text").length, 0),
        housingInside: housing.every((node) => inside(box(node), box(root.querySelector(".hpfc-hp-body")))),
        tankInside: tank.every((node) => inside(box(node), box(root.querySelector(".hpfc-tank-outline")))),
      };
      card.remove();
    }
    return out;
  });
  assert.deepEqual(result.classic.housing, [], "classic draws no marks");
  assert.deepEqual(result.classic.tank, []);
  for (const style of ["technical", "soft"]) {
    assert.deepEqual(result[style].housing, [`hpfc-housing-mark hpfc-symbol-${style}`], `${style}: the housing carries its mark`);
    assert.deepEqual(result[style].tank, [`hpfc-tank-mark hpfc-symbol-${style}`], `${style}: the tank carries its mark`);
    assert.equal(result[style].words, 0, `${style}: a mark says nothing, so nothing can overlap`);
    assert.equal(result[style].housingInside, true, `${style}: the housing's mark stays in the housing's box`);
    assert.equal(result[style].tankInside, true, `${style}: the tank's mark stays in the tank's box`);
    for (const tag of result[style].shapes) assert.ok(["g", "rect", "line", "path", "circle", "ellipse"].includes(tag), `${style}: ${tag} is a shape`);
  }
});

test("the editor offers the graphic styles and writes only one that is chosen", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = { type: "custom:heatpump-flow-card", layout: "dual", style: "technical" };
    editor.setConfig(config);
    const data = editor._toData(config);
    const texts = editor._texts;
    const schema = editor._schema(data, texts);
    const row = schema[schema.findIndex((item) => item.name === "layout") + 1];
    return {
      row,
      dataStyle: data.style,
      saved: editor._toConfig(data).style,
      classicWritten: "style" in editor._toConfig({ ...data, style: "classic" }),
      odd: editor._toData({ ...config, style: "nope" }).style,
      stamps: [editor._schemaStamp(data), editor._schemaStamp({ ...data, style: "soft" })],
      words: [texts.style, texts.styles_hint, texts.styles_classic, texts.styles_technical, texts.styles_soft],
    };
  });
  assert.equal(result.row.name, "style", "the style follows the layout");
  assert.deepEqual(
    result.row.selector.select.options,
    [
      { value: "classic", label: result.words[2] },
      { value: "technical", label: result.words[3] },
      { value: "soft", label: result.words[4] },
    ]
  );
  assert.equal(result.row.description, result.words[1]);
  assert.equal(result.dataStyle, "technical");
  assert.equal(result.saved, "technical");
  assert.equal(result.classicWritten, false, "classic is the default and is never written");
  assert.equal(result.odd, "classic", "an unknown style shows as classic and is dropped");
  assert.equal(result.stamps[0], result.stamps[1], "the style is a value, never a shape");
  const english = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.hass = window.makeHass("en");
    return [editor._texts.styles_classic, editor._texts.styles_technical, editor._texts.styles_soft];
  });
  for (const language of ["en", "de", "fr", "it", "nl", "pl", "cs"]) {
    const texts = await page.evaluate((language) => {
      const editor = document.createElement("heatpump-flow-card-editor");
      editor.hass = window.makeHass(language);
      const { style, styles_hint, styles_classic, styles_technical, styles_soft } = editor._texts;
      return [style, styles_hint, styles_classic, styles_technical, styles_soft];
    }, language);
    assert.ok(texts.every((text) => typeof text === "string" && text.length > 0), `${language} has the style's words: ${texts}`);
    if (language !== "en") assert.notDeepEqual(texts.slice(2), english, `${language} is not left in English`);
  }
});

test("the editor keeps its schema object between keystrokes", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      title: "Before",
      heatpump: { power: "sensor.hp_power" },
      buffer: {},
      circuits: [],
    };
    editor.setConfig(config);
    const form = editor.shadowRoot.querySelector("ha-form");
    const first = form.schema;
    editor.setConfig({ ...config, title: "After" });
    const second = form.schema;
    editor.setConfig({ ...config, title: "After", buffer: false });
    const third = form.schema;
    return { same: first === second, rebuilt: third !== second };
  });
  assert.equal(result.same, true, "the schema is rebuilt for a changed title");
  assert.equal(result.rebuilt, true, "the schema is rebuilt when a section is switched off");
});

test("a real tap on a value inside the heat pump panel triggers one action", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const spot = await page.evaluate(() => {
    window.moreInfo = [];
    const root = document.getElementById("card-dual").shadowRoot;
    const readout = root.querySelector(".hpfc-heatpump .hpfc-readout");
    const rect = readout.querySelector(".hpfc-value").getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await page.mouse.click(spot.x, spot.y);
  // longer than the hold that opens the panel's own more-info dialog
  await page.waitForTimeout(800);
  const fired = await page.evaluate(() => window.moreInfo);
  assert.deepEqual(fired, ["sensor.hp_power"], `one tap fired: ${fired.join(", ")}`);
});

test("a removed card skips the update pass for a late answer", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(async () => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig(JSON.parse(JSON.stringify(window.previewConfigs.full)));
    let release;
    const answer = new Promise((resolve) => {
      release = resolve;
    });
    const hass = window.makeHass("en");
    const callWS = hass.callWS.bind(hass);
    // the recorder takes its time
    hass.callWS = (msg) => (/statistics/.test(msg.type) ? answer : callWS(msg));
    let passes = 0;
    const update = card._update.bind(card);
    card._update = (...args) => {
      passes += 1;
      return update(...args);
    };
    document.body.appendChild(card);
    card.hass = hass;
    await new Promise((resolve) => setTimeout(resolve, 400));
    card.remove();
    const before = passes;
    release({});
    await new Promise((resolve) => setTimeout(resolve, 400));
    return {
      late: passes - before,
      kept: Object.values(card._sparkStore || {}).every((store) => store.mode !== null),
    };
  });
  assert.equal(result.late, 0, "a late answer ran an update pass on the detached card");
  assert.equal(result.kept, true, "the answer is kept for when the card returns");
});

test("animations pause while the card is out of view", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const states = await page.evaluate(async () => {
    const card = document.getElementById("card-dual");
    const svg = card.shadowRoot.querySelector("svg.hpfc-svg");
    const dots = card.shadowRoot.querySelector(".hpfc-pipe-group:not(.hpfc-stopped) .hpfc-dots");
    const play = () => getComputedStyle(dots).animationPlayState;
    const visible = play();
    card.style.position = "absolute";
    card.style.top = "-4000px";
    await new Promise((resolve) => setTimeout(resolve, 500));
    const away = { marked: svg.classList.contains("hpfc-offscreen"), play: play() };
    card.style.position = "";
    card.style.top = "";
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { visible, away, back: play() };
  });
  assert.equal(states.visible, "running");
  assert.equal(states.away.marked, true, "the card off screen is not marked");
  assert.equal(states.away.play, "paused", "the dots keep running off screen");
  assert.equal(states.back, "running", "the dots stay paused after the card is back");
});

test("a push that changes only numbers measures no text and writes little", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const cost = await page.evaluate(() => {
    const card = document.getElementById("card-full");
    const root = card.shadowRoot;
    const textProto = SVGTextContentElement.prototype;
    const originalLength = textProto.getComputedTextLength;
    let reads = 0;
    textProto.getComputedTextLength = function (...args) {
      reads += 1;
      return originalLength.apply(this, args);
    };
    const originalSet = Element.prototype.setAttribute;
    let writes = 0;
    Element.prototype.setAttribute = function (...args) {
      if (this.getRootNode() === root) writes += 1;
      return originalSet.apply(this, args);
    };
    const hass = window.makeHass("en");
    hass.states["sensor.hp_power"] = { ...window.demoStates["sensor.hp_power"], state: "2345" };
    card.hass = hass;
    textProto.getComputedTextLength = originalLength;
    Element.prototype.setAttribute = originalSet;
    return { reads, writes };
  });
  assert.equal(cost.reads, 0, "text was measured for a change of numbers");
  assert.ok(cost.writes < 20, `${cost.writes} attribute writes for one number`);
});

test("the refrigerant circuit lists condenser and suction pressures", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        ref_discharge_temp: "sensor.hp_ref_discharge_temperature",
        ref_condenser_temp: "sensor.hp_ref_condenser_temperature",
        ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature",
        ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
        ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
        ref_suction_pressure: "sensor.hp_ref_suction_pressure",
      },
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const circuit = card.shadowRoot.querySelector(".hpfc-ref-circuit");
    const readouts = [...circuit.querySelectorAll(".hpfc-readout")].map((r) => ({
      label: r.querySelector(".hpfc-label").textContent,
      value: r.querySelector(".hpfc-value").textContent,
    }));
    const panelHeight = Number(
      card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-panel").getAttribute("height")
    );
    card.remove();
    return { readouts, panelHeight };
  });
  assert.equal(result.readouts.length, 6);
  assert.deepEqual(
    result.readouts.slice(4).map((r) => r.label),
    ["High pressure", "Low pressure"]
  );
  assert.deepEqual(
    result.readouts.slice(4).map((r) => r.value.replace(",", ".")),
    ["18.4 bar", "4.1 bar"]
  );
  // one row of readings past the four temperatures
  const baseline = await renderRefCircuit({ ...refCircuitFields });
  assert.equal(result.panelHeight, baseline.panelHeight + 38);
});

/** Renders the refrigerant circuit with the given extra heatpump fields and reports its readings. */
async function renderRefSides(extra) {
  return page.evaluate((extra) => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        ref_discharge_temp: "sensor.hp_ref_discharge_temperature",
        ref_condenser_temp: "sensor.hp_ref_condenser_temperature",
        ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature",
        ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
        ...extra,
      },
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const circuit = card.shadowRoot.querySelector(".hpfc-ref-circuit");
    const rows = [...circuit.querySelectorAll(".hpfc-readout")].map((readout) => {
      const marker = readout.nextElementSibling;
      return {
        label: readout.querySelector(".hpfc-label").textContent,
        value: readout.querySelector(".hpfc-value").textContent.replace(",", "."),
        x: Number(readout.querySelector(".hpfc-label").getAttribute("x")),
        y: Number(readout.querySelector(".hpfc-label").getAttribute("y")),
        marker: marker.querySelector("text").textContent,
        calculated: marker.classList.contains("hpfc-ref-calc"),
      };
    });
    const panelHeight = Number(
      card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-panel").getAttribute("height")
    );
    card.remove();
    return { rows, panelHeight, dots: circuit.querySelectorAll(".hpfc-ref-dot:not(.hpfc-ref-marker)").length };
  }, extra);
}

test("the refrigerant circuit lists the computed condensing and evaporating temperatures", async () => {
  const result = await renderRefSides({
    ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
    ref_suction_pressure: "sensor.hp_ref_suction_pressure",
    ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
    ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
  });
  // four measured temperatures, then the two sides below: the high side in
  // the left column, the low side in the right - the pressure first, then
  // the saturation temperature computed from it
  assert.deepEqual(
    result.rows.slice(4).map((row) => `${row.marker} ${row.label}: ${row.value}`),
    [
      "2 High pressure: 18.4 bar",
      "4 Low pressure: 4.1 bar",
      "2 Condensing: 51.1 °C",
      "4 Evaporating: 8.9 °C",
    ]
  );
  const [high, low, condensing, evaporating] = result.rows.slice(4);
  assert.equal(high.x, condensing.x, "the high side keeps to the left column");
  assert.equal(low.x, evaporating.x, "the low side keeps to the right column");
  assert.equal(condensing.y, evaporating.y, "the two computed temperatures share a row");
  // and every side reading sits below the two rows of temperatures
  const lastTemperature = result.rows[3];
  assert.ok(high.y > lastTemperature.y, "the sides start under the temperatures");
  assert.ok(high.y < condensing.y, "the saturation temperature follows its pressure");
  assert.deepEqual(
    result.rows.slice(4).map((row) => row.calculated),
    [false, false, true, true],
    "only the computed temperatures carry the dashed marker"
  );
  assert.equal(result.dots, 4, "the loop still numbers its four measuring points only");
  // two rows of readings past the four temperatures
  assert.equal(result.panelHeight, (await renderRefSides({})).panelHeight + 2 * 38);
});

test("the computed temperatures stand alone, without a pressure", async () => {
  const result = await renderRefSides({
    ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
    ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
  });
  assert.deepEqual(
    result.rows.slice(4).map((row) => row.label),
    ["Condensing", "Evaporating"]
  );
  assert.equal(result.panelHeight, (await renderRefSides({})).panelHeight + 38);
});

test("superheat and subcooling are computed from the loop's own sensors", async () => {
  const result = await renderRefSides({
    ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
    ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
    // the shorthand: no inputs of its own, so suction gas minus evaporating
    // and condensing minus liquid line
    ref_superheat: { calculate: true },
    ref_subcooling: { calculate: true },
  });
  assert.deepEqual(
    result.rows.slice(4).map((row) => `${row.marker} ${row.label}: ${row.value}`),
    [
      "2 Condensing: 51.1 °C",
      "4 Evaporating: 8.9 °C",
      "2 Subcooling: 7.9 K",
      "4 Superheat: 21.8 K",
    ]
  );
  assert.deepEqual(
    result.rows.slice(4).map((row) => row.calculated),
    [true, true, true, true]
  );
  assert.equal(result.dots, 4, "the loop still numbers its four measuring points only");
  assert.equal(result.panelHeight, (await renderRefSides({})).panelHeight + 2 * 38);
});

test("superheat and subcooling take sensors of their own", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
        ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
        ref_superheat: {
          calculate: true,
          suction: "sensor.suction_other",
          evaporation: "sensor.hp_ref_evaporation_temperature",
          decimals: 2,
        },
        ref_subcooling: { calculate: true, condensation: "sensor.hp_ref_condensation_temperature", liquid: "sensor.hp_ref_liquid_line_temperature" },
      },
    });
    const hass = window.makeHass("en");
    hass.states = {
      ...hass.states,
      "sensor.suction_other": { state: "40", attributes: { unit_of_measurement: "°C" } },
    };
    card.hass = hass;
    document.body.appendChild(card);
    const circuit = card.shadowRoot.querySelector(".hpfc-ref-circuit");
    const rows = [...circuit.querySelectorAll(".hpfc-readout")].map((readout) => ({
      label: readout.querySelector(".hpfc-label").textContent,
      value: readout.querySelector(".hpfc-value").textContent.replace(",", "."),
    }));
    card.remove();
    return rows;
  });
  // 40 - 8.9 with the configured second decimal, from the sensor of its own
  // and not the loop's suction gas (30.7); subcooling 51.1 - 43.2. The high
  // side has a single reading, so it takes the first row's left cell and the
  // low side's superheat follows its evaporating temperature below.
  assert.deepEqual(
    result.slice(4).map((row) => `${row.label}: ${row.value}`),
    ["Subcooling: 7.9 K", "Evaporating: 8.9 °C", "Superheat: 31.10 K"]
  );
});

test("a superheat without its sensors is not drawn", async () => {
  // suction gas is set, evaporating is not: nothing to subtract
  const result = await renderRefSides({ ref_superheat: { calculate: true } });
  assert.equal(result.rows.length, 4);
});

test("superheat follows its sensors and is never clamped", async () => {
  const render = (suction, evaporation, unit = "°C") =>
    page.evaluate(
      ({ suction, evaporation, unit }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "single",
          heatpump: {
            ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
            ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
            ref_superheat: { calculate: true },
          },
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "sensor.hp_ref_suction_gas_temperature": { state: suction, attributes: { unit_of_measurement: "°C" } },
          "sensor.hp_ref_evaporation_temperature": { state: evaporation, attributes: { unit_of_measurement: unit } },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const readouts = card.shadowRoot.querySelector(".hpfc-ref-circuit").querySelectorAll(".hpfc-readout");
        // the suction gas is a loop point, so the superheat is the last readout
        const readout = readouts[readouts.length - 1];
        const report = () => ({
          label: readout.querySelector(".hpfc-label").textContent,
          value: readout.querySelector(".hpfc-value").textContent.replace(",", "."),
          unset: readout.classList.contains("hpfc-unset"),
          markerUnset: readout.nextElementSibling.classList.contains("hpfc-unset"),
        });
        const first = report();
        card.remove();
        return { first };
      },
      { suction, evaporation, unit }
    );
  // a suction gas colder than the evaporating temperature is a fault worth
  // seeing, so the card prints the negative difference as it is
  assert.deepEqual((await render("5", "8.9")).first, {
    label: "Superheat",
    value: "-3.9 K",
    unset: false,
    markerUnset: false,
  });
  // a Fahrenheit sensor among Celsius ones: 50 °F are 10 °C
  assert.equal((await render("30.7", "50", "°F")).first.value, "20.7 K");
  // one reading unavailable: nothing to subtract
  assert.deepEqual((await render("30.7", "unavailable")).first, {
    label: "Superheat",
    value: "–",
    unset: true,
    markerUnset: true,
  });

  // a new reading on either input redraws the difference
  const after = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
        ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
        ref_superheat: { calculate: true },
      },
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const last = () =>
      card.shadowRoot
        .querySelector(".hpfc-ref-circuit")
        .querySelectorAll(".hpfc-readout")[5].querySelector(".hpfc-value")
        .textContent.replace(",", ".");
    const before = last();
    const hass = window.makeHass("en");
    hass.states["sensor.hp_ref_suction_gas_temperature"] = { state: "35", attributes: { unit_of_measurement: "°C" } };
    card.hass = hass;
    const result = { before, after: last() };
    card.remove();
    return result;
  });
  assert.deepEqual(after, { before: "21.8 K", after: "26.1 K" });
});

test("the editor keeps a computed superheat through a round-trip", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      heatpump: {
        ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
        ref_superheat: { calculate: true },
        ref_subcooling: { calculate: true, condensation: "sensor.a", liquid: "sensor.b" },
      },
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const names = (section) =>
      section.schema.flatMap((row) =>
        row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]
      );
    return {
      hpFields: names(schema.find((row) => row.name === "heatpump")),
      roundTrip: editor._toConfig(data).heatpump,
    };
  });
  assert.ok(result.hpFields.includes("ref_superheat"), "heat pump editor is missing ref_superheat");
  assert.ok(result.hpFields.includes("ref_subcooling"), "heat pump editor is missing ref_subcooling");
  assert.deepEqual(result.roundTrip.ref_superheat, { calculate: true });
  assert.deepEqual(result.roundTrip.ref_subcooling, { calculate: true, condensation: "sensor.a", liquid: "sensor.b" });
});

test("an unavailable computed temperature is marked unset", async () => {
  const unset = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
        ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
      },
    });
    const hass = window.makeHass("en");
    hass.states = {
      ...hass.states,
      "sensor.hp_ref_condensation_temperature": { state: "unavailable", attributes: {} },
    };
    card.hass = hass;
    document.body.appendChild(card);
    const circuit = card.shadowRoot.querySelector(".hpfc-ref-circuit");
    const readout = circuit.querySelectorAll(".hpfc-readout")[1];
    const result = {
      value: readout.querySelector(".hpfc-value").textContent,
      readout: readout.classList.contains("hpfc-unset"),
      marker: readout.nextElementSibling.classList.contains("hpfc-unset"),
    };
    card.remove();
    return result;
  });
  assert.deepEqual(unset, { value: "–", readout: true, marker: true });
});

test("the refrigerant circuit shows with only a computed temperature set", async () => {
  const result = await renderRefCircuit({ ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature" });
  assert.equal(result.present, true);
  assert.equal(result.readouts.length, 5);
  assert.equal(result.readouts[4].value.replace(",", "."), "8.9 °C");
  assert.equal(result.panelHeight, (await renderRefCircuit(refCircuitFields)).panelHeight + 38);
});

test("a hot-water status sensor decides whether the tank is loading", async () => {
  const report = (state) =>
    page.evaluate((state) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        buffer: false,
        dhw: {
          temp: "sensor.dhw_temperature",
          target_temp: "number.dhw_setpoint",
          status: "sensor.hp_active_mode",
        },
      });
      const hass = window.makeHass("en");
      hass.states = {
        ...hass.states,
        "sensor.dhw_temperature": { state: "60", attributes: { unit_of_measurement: "°C" } },
        "number.dhw_setpoint": { state: "55", attributes: { unit_of_measurement: "°C" } },
        "sensor.hp_active_mode": { state, attributes: {} },
      };
      card.hass = hass;
      document.body.appendChild(card);
      const running = card.shadowRoot.querySelector(".hpfc-dhw").classList.contains("hpfc-running");
      card.remove();
      return running;
    }, state);
  assert.equal(await report("hotwater"), true, "hotwater means loading");
  assert.equal(await report("heating"), false, "heating means the plant is busy elsewhere");
  assert.equal(await report("cooling"), false);
  assert.equal(await report("standby"), false);
  assert.equal(await report("off"), false);
});

test("the deviation bar fills below and above the target", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      buffer: false,
      circuits: [
        {
          type: "underfloor",
          room_temp: "sensor.bathroom_temperature", // 23.4, above the 20.0 target
          target_temp: "number.room_setpoint",
          target_bar: true,
        },
        {
          type: "radiator",
          room_temp: "sensor.living_room_temperature", // 21.6, below the 24.0 target
          target_temp: "number.radiator_setpoint",
          target_bar: { range: 3 },
        },
      ],
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const circuits = [...card.shadowRoot.querySelectorAll(".hpfc-circuit")];
    const read = (circuit) => {
      const gauge = circuit.querySelector(".hpfc-target-bar");
      const fill = gauge.querySelector(".hpfc-target-fill");
      const line = gauge.querySelector(".hpfc-target-line");
      return {
        present: Boolean(gauge),
        y: Number(fill.getAttribute("y")),
        height: Number(fill.getAttribute("height")),
        mid: Number(line.getAttribute("y1")),
        fill: getComputedStyle(fill).fill,
        panelHeight: Number(circuit.querySelector(".hpfc-panel").getAttribute("height")),
      };
    };
    const above = read(circuits[0]);
    const below = read(circuits[1]);
    card.remove();
    return { above, below };
  });
  assert.equal(result.above.present, true);
  assert.equal(result.below.present, true);
  assert.equal(result.above.fill, "rgb(239, 68, 68)", "above the target fills red");
  assert.equal(result.below.fill, "rgb(59, 130, 246)", "below the target fills blue");
  assert.ok(result.above.height > 0 && result.above.y < result.above.mid, "above fills upward");
  assert.ok(result.below.height > 0 && result.below.y === result.below.mid, "below fills downward");
  assert.ok(result.above.panelHeight > 150, "the circuit grows for the bar");
});

test("the editor offers the new fields and keeps their round-trip", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      dhw: { status: "sensor.hp_active_mode" },
      heatpump: {
        ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
        ref_suction_pressure: "sensor.hp_ref_suction_pressure",
      },
      circuits: [{ type: "underfloor", target_bar: true }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const names = (section) =>
      section.schema.flatMap((row) =>
        row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]
      );
    return {
      dhwFields: names(schema.find((row) => row.name === "dhw")),
      hpFields: names(schema.find((row) => row.name === "heatpump")),
      circuitFields: names(schema.find((row) => row.name === "circuit_1")),
      roundTrip: editor._toConfig(data),
    };
  });
  assert.ok(result.dhwFields.includes("status"), "dhw editor is missing status");
  assert.ok(result.hpFields.includes("ref_condenser_pressure"), "heat pump editor is missing ref_condenser_pressure");
  assert.ok(result.hpFields.includes("ref_suction_pressure"), "heat pump editor is missing ref_suction_pressure");
  assert.ok(result.circuitFields.includes("target_bar"), "circuit editor is missing target_bar");
  assert.equal(result.roundTrip.dhw.status, "sensor.hp_active_mode");
  assert.equal(result.roundTrip.circuits[0].target_bar, true);
});

test("the editor offers the computed refrigerant temperatures and keeps their round-trip", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      heatpump: {
        ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
        ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
      },
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const names = (section) =>
      section.schema.flatMap((row) =>
        row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]
      );
    return {
      hpFields: names(schema.find((row) => row.name === "heatpump")),
      roundTrip: editor._toConfig(data),
      label: editor._texts.ref_condensation_temp,
    };
  });
  assert.ok(result.hpFields.includes("ref_condensation_temp"), "heat pump editor is missing ref_condensation_temp");
  assert.ok(result.hpFields.includes("ref_evaporation_temp"), "heat pump editor is missing ref_evaporation_temp");
  assert.equal(result.roundTrip.heatpump.ref_condensation_temp, "sensor.hp_ref_condensation_temperature");
  assert.equal(result.roundTrip.heatpump.ref_evaporation_temp, "sensor.hp_ref_evaporation_temperature");
  assert.match(result.label, /computed/);
});

test("repeated hass updates with electrics do not leak scene updaters", async () => {
  const counts = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "pv-single",
      heatpump: { power: "sensor.hp_power" },
      pv: {
        power: "sensor.pv_power",
        battery: "sensor.battery_soc",
        battery_power: "sensor.battery_power",
        grid_power: "sensor.grid_power",
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    card.hass = hass;
    const initial = card._scene.updaters.length;
    for (let i = 0; i < 10; i++) {
      card.hass = { ...hass };
    }
    const after = card._scene.updaters.length;
    card.remove();
    return { initial, after };
  });
  assert.equal(counts.after, counts.initial);
});

test("url tap action blocks javascript URLs and uses noopener for external links", async () => {
  const calls = await page.evaluate(() => {
    const opened = [];
    const origOpen = window.open;
    window.open = (...args) => {
      opened.push(args);
      return null;
    };
    try {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        heatpump: {
          tap_action: { action: "url", url_path: "javascript:alert(1)" },
        },
        buffer: {
          tap_action: { action: "url", url_path: "https://example.com" },
        },
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      card.shadowRoot.querySelector(".hpfc-heatpump").dispatchEvent(new MouseEvent("click", { bubbles: true }));
      card.shadowRoot.querySelector(".hpfc-tank").dispatchEvent(new MouseEvent("click", { bubbles: true }));
      card.remove();
      return opened;
    } finally {
      window.open = origOpen;
    }
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ["https://example.com", "_blank", "noopener,noreferrer"]);
});

test("card handles missing hass.states without throwing", async () => {
  const ok = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { power: "sensor.hp_power" },
    });
    document.body.appendChild(card);
    card.hass = { locale: { language: "en" } };
    const hasSvg = Boolean(card.shadowRoot.querySelector("svg.hpfc-svg"));
    card.remove();
    return hasSvg;
  });
  assert.equal(ok, true);
});

test("editor preserves circuits: false and top-level flags on round-trip", async () => {
  const out = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const original = {
      type: "custom:heatpump-flow-card",
      layout: "dual",
      dim_inactive: false,
      electrics: false,
      circuits: false,
    };
    editor.setConfig(original);
    const data = editor._toData(original);
    const roundTripped = editor._toConfig(data);
    return { count: data.circuit_count, roundTripped };
  });
  assert.equal(out.count, 0);
  assert.equal(out.roundTripped.circuits, false);
  assert.equal(out.roundTripped.dim_inactive, false);
  assert.equal(out.roundTripped.electrics, false);
});

test("DHW circulation pump stays paused while hot water loads if its sensor is off (#57)", async () => {
  const res = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      heatpump: { status: "sensor.hp_status" },
      dhw: {
        temp: "sensor.dhw_temp",
        target: "sensor.dhw_target",
        circulation: "binary_sensor.dhw_circ",
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    hass.states["sensor.hp_status"] = { state: "Hot water", attributes: {} };
    hass.states["sensor.dhw_temp"] = { state: "42", attributes: { unit_of_measurement: "°C" } };
    hass.states["sensor.dhw_target"] = { state: "50", attributes: { unit_of_measurement: "°C" } };
    hass.states["binary_sensor.dhw_circ"] = { state: "off", attributes: {} };
    card.hass = hass;
    const dhw = card.shadowRoot.querySelector(".hpfc-dhw");
    const pump = dhw.querySelector(".hpfc-pump");
    const spin = pump.querySelector(".hpfc-spin");
    const offState = {
      dhwRunning: dhw.classList.contains("hpfc-running"),
      pumpRunning: pump.classList.contains("hpfc-running"),
      playState: getComputedStyle(spin).animationPlayState,
    };

    const hassOn = window.makeHass("en");
    hassOn.states["sensor.hp_status"] = { state: "Hot water", attributes: {} };
    hassOn.states["sensor.dhw_temp"] = { state: "42", attributes: { unit_of_measurement: "°C" } };
    hassOn.states["sensor.dhw_target"] = { state: "50", attributes: { unit_of_measurement: "°C" } };
    hassOn.states["binary_sensor.dhw_circ"] = { state: "on", attributes: {} };
    card.hass = hassOn;
    const onState = {
      pumpRunning: pump.classList.contains("hpfc-running"),
      playState: getComputedStyle(spin).animationPlayState,
    };
    card.remove();
    return { offState, onState };
  });
  assert.equal(res.offState.dhwRunning, true);
  assert.equal(res.offState.pumpRunning, false);
  assert.equal(res.offState.playState, "paused");
  assert.equal(res.onState.pumpRunning, true);
  assert.equal(res.onState.playState, "running");
});

test("heat circuit target bar compares flow_temp vs target_temp when no room_temp is set (#56)", async () => {
  const res = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { power: "sensor.hp_power" },
      circuits: [
        {
          type: "underfloor",
          flow_temp: "sensor.ufh_flow",
          target_temp: "sensor.ufh_target",
          target_bar: true,
        },
        {
          type: "radiator",
          flow_temp: "sensor.rad_flow",
          room_temp: "sensor.rad_room",
          target_temp: "sensor.rad_target",
          target_bar: { source: "flow", range: 4 },
        },
      ],
    });
    document.body.appendChild(card);
    const hass = window.makeHass("en");
    hass.states["sensor.ufh_flow"] = { state: "31", attributes: { unit_of_measurement: "°C" } };
    hass.states["sensor.ufh_target"] = { state: "30", attributes: { unit_of_measurement: "°C" } };
    hass.states["sensor.rad_flow"] = { state: "38", attributes: { unit_of_measurement: "°C" } };
    hass.states["sensor.rad_room"] = { state: "21", attributes: { unit_of_measurement: "°C" } };
    hass.states["sensor.rad_target"] = { state: "40", attributes: { unit_of_measurement: "°C" } };
    card.hass = hass;
    const bars = Array.from(card.shadowRoot.querySelectorAll(".hpfc-target-bar"));
    const info = bars.map((g) => {
      const fill = g.querySelector(".hpfc-target-fill");
      return {
        unset: g.classList.contains("hpfc-unset"),
        height: Number(fill.getAttribute("height")),
        color: fill.style.fill,
      };
    });
    card.remove();
    return info;
  });
  assert.equal(res.length, 2);
  assert.equal(res[0].unset, false);
  assert.ok(res[0].height > 0);
  assert.equal(res[0].color, "rgb(239, 68, 68)");
  assert.equal(res[1].unset, false);
  assert.ok(res[1].height > 0);
  assert.equal(res[1].color, "rgb(59, 130, 246)");
});

test("heat pump shows fan_speed readout and editor preserves it (#54)", async () => {
  const res = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: {
        power: "sensor.hp_power",
        fan_speed: "sensor.hp_fan_speed",
      },
    });
    document.body.appendChild(card);
    const hass = window.makeHass("de");
    hass.states["sensor.hp_fan_speed"] = { state: "650", attributes: { unit_of_measurement: "rpm" } };
    card.hass = hass;
    const text = card.shadowRoot.querySelector(".hpfc-heatpump").textContent;
    card.remove();

    const editor = document.createElement("heatpump-flow-card-editor");
    const original = {
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { fan_speed: "sensor.hp_fan_speed" },
    };
    editor.setConfig(original);
    const roundTripped = editor._toConfig(editor._toData(original));
    return { text, fanSpeed: roundTripped.heatpump.fan_speed };
  });
  assert.match(res.text, /Ventilator/);
  assert.match(res.text, /650/);
  assert.equal(res.fanSpeed, "sensor.hp_fan_speed");
});

test("a changeover valve decides whether the tank is loading (#58)", async () => {
  const report = (valve, state) =>
    page.evaluate(
      ({ valve, state }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "single",
          buffer: false,
          dhw: { temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump", changeover_valve: valve },
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "sensor.dhw_temperature": { state: "60", attributes: { unit_of_measurement: "°C" } },
          "binary_sensor.dhw_pump": { state: "on", attributes: {} },
          "sensor.changeover_valve": { state, attributes: {} },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const running = card.shadowRoot.querySelector(".hpfc-dhw").classList.contains("hpfc-running");
        card.remove();
        return running;
      },
      { valve, state }
    );
  const valve = "sensor.changeover_valve";
  // Without the valve the charging pump says "loading"; only the valve can say otherwise.
  assert.equal(await report(valve, "Warmwasser"), true, "Warmwasser means loading");
  assert.equal(await report(valve, "Heizen"), false, "Heizen means the heat pump is busy elsewhere");
  assert.equal(await report(valve, "on"), true, "a binary sensor: on is hot water");
  assert.equal(await report(valve, "off"), false, "a binary sensor: off is heating");
  assert.equal(await report({ entity: valve, invert: true }, "on"), false, "inverted: on is heating");
  assert.equal(await report({ entity: valve, invert: true }, "off"), true, "inverted: off is hot water");
  assert.equal(await report(valve, "unavailable"), true, "a dead entity says nothing");
  assert.equal(await report(valve, "pending"), true, "an unknown wording says nothing");
});

test("a changeover valve on hot water parks every circuit without a pump of its own (#58)", async () => {
  const read = (layout, valveState) =>
    page.evaluate(
      ({ layout, valveState }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout,
          buffer: false,
          heatpump: { state_entity: "binary_sensor.compressor" },
          dhw: { temp: "sensor.dhw_temperature", changeover_valve: "sensor.changeover_valve" },
          circuits: [
            { name: "climate", entity: "climate.living_room" },
            { name: "mixer", valve: "sensor.circuit_a_mixer" },
            { name: "pump", pump: "binary_sensor.circuit_a_pump" },
            { name: "nothing" },
          ],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "binary_sensor.compressor": { state: "on", attributes: {} },
          "sensor.dhw_temperature": { state: "60", attributes: { unit_of_measurement: "°C" } },
          "sensor.changeover_valve": { state: valveState, attributes: {} },
          "climate.living_room": { state: "heat", attributes: {} },
          "sensor.circuit_a_mixer": { state: "64", attributes: { unit_of_measurement: "%" } },
          "binary_sensor.circuit_a_pump": { state: "on", attributes: {} },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const root = card.shadowRoot;
        const result = {
          dhw: root.querySelector(".hpfc-dhw").classList.contains("hpfc-running"),
          circuits: [...root.querySelectorAll(".hpfc-circuit")].map((circuit) =>
            circuit.classList.contains("hpfc-running")
          ),
        };
        card.remove();
        return result;
      },
      { layout, valveState }
    );
  for (const layout of ["dual", "narrow"]) {
    const hotWater = await read(layout, "Warmwasser");
    assert.equal(hotWater.dhw, true, `${layout}: the tank loads`);
    assert.deepEqual(
      hotWater.circuits,
      [false, false, true, false],
      `${layout}: only the circuit with its own pump keeps running`
    );
    const heating = await read(layout, "Heizen");
    assert.equal(heating.dhw, false, `${layout}: the tank is not loading`);
    assert.deepEqual(heating.circuits, [true, true, true, true], `${layout}: every circuit answers to its signal`);
    const dead = await read(layout, "unavailable");
    assert.deepEqual(dead.circuits, heating.circuits, `${layout}: a dead valve entity parks nothing`);
  }
});

test("a hot-water status sensor alone parks no circuit", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "dual",
      buffer: false,
      heatpump: { state_entity: "binary_sensor.compressor" },
      dhw: { temp: "sensor.dhw_temperature", status: "sensor.hp_active_mode" },
      circuits: [{ name: "nothing" }],
    });
    const hass = window.makeHass("en");
    hass.states = {
      ...hass.states,
      "binary_sensor.compressor": { state: "on", attributes: {} },
      "sensor.dhw_temperature": { state: "60", attributes: { unit_of_measurement: "°C" } },
      "sensor.hp_active_mode": { state: "hotwater", attributes: {} },
    };
    card.hass = hass;
    document.body.appendChild(card);
    const root = card.shadowRoot;
    const read = {
      dhw: root.querySelector(".hpfc-dhw").classList.contains("hpfc-running"),
      circuit: root.querySelector(".hpfc-circuit").classList.contains("hpfc-running"),
    };
    card.remove();
    return read;
  });
  assert.equal(result.dhw, true, "the status loads the tank");
  assert.equal(result.circuit, true, "and leaves the circuits to their own signals");
});

test("the editor offers the changeover valve and keeps its round-trip (#58)", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      dhw: { changeover_valve: { entity: "binary_sensor.valve", invert: true } },
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const section = schema.find((row) => row.name === "dhw");
    const names = section.schema.flatMap((row) =>
      row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]
    );
    return { names, roundTrip: editor._toConfig(data).dhw, label: editor._texts.changeover_valve };
  });
  assert.ok(result.names.includes("changeover_valve"), "dhw editor is missing changeover_valve");
  assert.deepEqual(result.roundTrip.changeover_valve, { entity: "binary_sensor.valve", invert: true });
  assert.ok(result.label, "the editor label is missing");
});

test("the deviation bar compares room and target in one unit", async () => {
  const read = (room, roomUnit, target, targetUnit) =>
    page.evaluate(
      ({ room, roomUnit, target, targetUnit }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "dual",
          buffer: false,
          circuits: [
            {
              type: "underfloor",
              room_temp: { entity: "sensor.room", unit: roomUnit },
              target_temp: { entity: "number.room_setpoint", unit: targetUnit },
              target_bar: true,
            },
          ],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "sensor.room": { state: String(room), attributes: { unit_of_measurement: roomUnit } },
          "number.room_setpoint": { state: String(target), attributes: { unit_of_measurement: targetUnit } },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const fill = card.shadowRoot.querySelector(".hpfc-target-fill");
        const result = {
          hidden: fill.style.display === "none",
          height: Number(fill.getAttribute("height")),
        };
        card.remove();
        return result;
      },
      { room, roomUnit, target, targetUnit }
    );
  // 68 °F are 20 °C: a Fahrenheit room sensor against a Celsius setpoint is no deviation at all.
  assert.deepEqual(await read(68, "°F", 20, "°C"), { hidden: true, height: 0 }, "68 °F against 20 °C");
  // One kelvin of deviation fills a quarter of the ±2 °C bar, in either unit the plant reports.
  const celsius = await read(19, "°C", 20, "°C");
  const fahrenheit = await read(66.2, "°F", 68, "°F");
  assert.ok(celsius.height > 0 && fahrenheit.height > 0, "both draw a bar");
  assert.ok(Math.abs(celsius.height - fahrenheit.height) < 1.5, `${celsius.height} vs ${fahrenheit.height} px`);
});

test("the editor shows a long-form deviation bar as on and keeps its source and range", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      circuits: [
        {
          type: "underfloor",
          flow_temp: "sensor.circuit_a_flow",
          room_temp: "sensor.bathroom_temperature",
          target_temp: "number.room_setpoint",
          target_bar: { source: "flow", range: 4 },
        },
      ],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const shown = data.circuit_1.target_bar;
    const untouched = editor._toConfig(data).circuits[0].target_bar;
    // The user switches the bar off, then on again: on means the bar as it was configured.
    data.circuit_1.target_bar = false;
    const off = editor._toConfig(data).circuits[0].target_bar;
    data.circuit_1.target_bar = true;
    const onAgain = editor._toConfig(data).circuits[0].target_bar;
    return { shown, untouched, off, onAgain };
  });
  assert.equal(result.shown, true, "the toggle shows the bar as on");
  assert.deepEqual(result.untouched, { source: "flow", range: 4 }, "untouched, the long form survives");
  assert.equal(result.off, false, "off removes the bar, the way the editor writes any switched-off toggle");
  assert.deepEqual(result.onAgain, { source: "flow", range: 4 }, "switched on again, the long form returns");
});

test("three stratification pills in the hot-water tank keep clear of each other and of the element", async () => {
  const read = (layout, withHeater) =>
    page.evaluate(
      ({ layout, withHeater }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout,
          buffer: false,
          dhw: {
            temp: "sensor.dhw_temperature",
            top: "sensor.dhw_top",
            middle: "sensor.dhw_middle",
            bottom: "sensor.dhw_bottom",
            circulation: "binary_sensor.dhw_circulation_pump",
            ...(withHeater ? { heater: "switch.tank_heater", heater_power: "sensor.tank_heater_power" } : {}),
          },
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "sensor.dhw_top": { state: "58", attributes: { unit_of_measurement: "°C" } },
          "sensor.dhw_middle": { state: "45", attributes: { unit_of_measurement: "°C" } },
          "sensor.dhw_bottom": { state: "38", attributes: { unit_of_measurement: "°C" } },
          "switch.tank_heater": { state: "on", attributes: {} },
          "sensor.tank_heater_power": { state: "1500", attributes: { unit_of_measurement: "W" } },
        };
        card.hass = hass;
        document.body.appendChild(card);
        // The tank is drawn in the node layer beside its panel; without a
        // buffer tank every pill on the card belongs to the hot-water tank.
        const root = card.shadowRoot;
        const pills = [...root.querySelectorAll(".hpfc-tank-pill rect")].map((rect) => ({
          top: Number(rect.getAttribute("y")),
          bottom: Number(rect.getAttribute("y")) + Number(rect.getAttribute("height")),
        }));
        const rod = root.querySelector(".hpfc-heater-rod");
        const rodY = rod ? Number(rod.getAttribute("y1")) : null;
        card.remove();
        return { pills, rodY };
      },
      { layout, withHeater }
    );
  // Panels from 290 px wide draw the layers as pills; narrower ones as readout columns.
  for (const layout of ["single", "dual"]) {
    const plain = await read(layout, false);
    assert.equal(plain.pills.length, 3, `${layout}: the three layers are drawn as pills`);
    for (let i = 1; i < plain.pills.length; i++) {
      assert.ok(plain.pills[i].top >= plain.pills[i - 1].bottom, `${layout}: pill ${i + 1} sits on pill ${i}`);
    }
    const heated = await read(layout, true);
    assert.ok(heated.rodY !== null, `${layout}: the element is drawn`);
    for (const pill of heated.pills) {
      // The element's coil zigzags eight pixels around its rod.
      const clear = heated.rodY + 8 <= pill.top || heated.rodY - 8 >= pill.bottom;
      assert.ok(clear, `${layout}: the element crosses a pill (rod ${heated.rodY}, pill ${pill.top}–${pill.bottom})`);
    }
  }
});

test("an element pushed below the pills keeps its value readable", async () => {
  const read = (threeLayers) =>
    page.evaluate((threeLayers) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        buffer: false,
        dhw: {
          temp: "sensor.dhw_temperature",
          ...(threeLayers
            ? { top: "sensor.dhw_top", middle: "sensor.dhw_middle", bottom: "sensor.dhw_bottom" }
            : {}),
          circulation: "binary_sensor.dhw_circulation_pump",
          heater_power: "sensor.tank_heater_power",
        },
      });
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      const heater = card.shadowRoot.querySelector(".hpfc-heater");
      const result = { below: heater.classList.contains("hpfc-below") };
      card.remove();
      return result;
    }, threeLayers);
  // The value is white for the dark tank; under three pills it lands below the tank and needs the panel's own colour.
  assert.deepEqual(await read(true), { below: true }, "under three pills the value sits below the tank");
  assert.deepEqual(await read(false), { below: false }, "inside the tank the value stays white");
});

test("a changeover valve only speaks while the heat pump runs (#58)", async () => {
  const read = (power, mode, valveState) =>
    page.evaluate(
      ({ power, mode, valveState }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "single",
          buffer: false,
          heatpump: { power: "sensor.hp_power", mode: "sensor.hp_mode" },
          dhw: {
            temp: "sensor.dhw_temperature",
            target_temp: "sensor.dhw_target",
            changeover_valve: "sensor.changeover_valve",
          },
          circuits: [{ name: "mixer", valve: "sensor.circuit_a_mixer" }, { name: "nothing" }],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "sensor.hp_power": { state: power, attributes: { unit_of_measurement: "W" } },
          "sensor.hp_mode": { state: mode, attributes: {} },
          "sensor.dhw_temperature": { state: "60", attributes: { unit_of_measurement: "°C" } },
          "sensor.dhw_target": { state: "50", attributes: { unit_of_measurement: "°C" } },
          "sensor.changeover_valve": { state: valveState, attributes: {} },
          "sensor.circuit_a_mixer": { state: "64", attributes: { unit_of_measurement: "%" } },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const root = card.shadowRoot;
        const result = {
          dhw: root.querySelector(".hpfc-dhw").classList.contains("hpfc-running"),
          circuits: [...root.querySelectorAll(".hpfc-circuit")].map((circuit) =>
            circuit.classList.contains("hpfc-running")
          ),
        };
        card.remove();
        return result;
      },
      { power, mode, valveState }
    );
  // Standing still, a valve rests where its last cycle left it: the tank is at
  // its target and nothing but the valve would call it loading.
  const idle = await read("0", "Hot Water", "Warmwasser");
  assert.equal(idle.dhw, false, "a valve resting on hot water loads nothing while the heat pump stands still");
  assert.deepEqual(idle.circuits, [true, false], "standing still, the circuits answer to their own signals");
  // Defrosting takes its heat from the tank side, so the tank is not loading -
  // but no heating circuit is served either.
  const defrost = await read("900", "Defrost", "Warmwasser");
  assert.equal(defrost.dhw, false, "defrosting, the valve's position does not load the tank");
  assert.deepEqual(defrost.circuits, [false, false], "defrosting on hot water still serves no circuit");
  const running = await read("900", "Hot Water", "Warmwasser");
  assert.equal(running.dhw, true, "running, the valve loads the tank");
  assert.deepEqual(running.circuits, [false, false], "running on hot water, the valve parks the circuits");
});

test("an element in the buffer tank keeps its place", async () => {
  const read = (layout, layers, solar) =>
    page.evaluate(
      ({ layout, layers, solar }) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout,
          buffer: {
            heater: "switch.buffer_heater",
            ...(layers
              ? { top: "sensor.buffer_top", middle: "sensor.buffer_middle", bottom: "sensor.buffer_bottom" }
              : {}),
          },
          ...(solar ? { solar: { pump: "binary_sensor.solar_pump" } } : {}),
          dhw: { temp: "sensor.dhw_temperature" },
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          "sensor.buffer_top": { state: "60", attributes: { unit_of_measurement: "°C" } },
          "sensor.buffer_middle": { state: "50", attributes: { unit_of_measurement: "°C" } },
          "sensor.buffer_bottom": { state: "40", attributes: { unit_of_measurement: "°C" } },
          "switch.buffer_heater": { state: "on", attributes: {} },
        };
        card.hass = hass;
        document.body.appendChild(card);
        // The buffer is the first tank drawn.
        const tank = card.shadowRoot.querySelector(".hpfc-tank");
        const outline = tank.querySelector(".hpfc-tank-outline");
        const top = Number(outline.getAttribute("y"));
        const bottom = top + Number(outline.getAttribute("height"));
        const rod = tank.querySelector(".hpfc-heater-rod");
        const value = tank.querySelector(".hpfc-heater-value");
        const result = {
          rodY: rod ? Number(rod.getAttribute("y1")) : null,
          valueY: value ? Number(value.getAttribute("y")) : null,
          top,
          bottom,
          solarCoil: Boolean(tank.querySelector(".hpfc-coil")),
        };
        card.remove();
        return result;
      },
      { layout, layers, solar }
    );
  for (const layout of ["single", "dual", "narrow"]) {
    for (const layers of [false, true]) {
      for (const solar of layout === "narrow" ? [false] : [false, true]) {
        const where = `${layout}, ${layers ? "three" : "no"} layers${solar ? ", solar" : ""}`;
        const result = await read(layout, layers, solar);
        assert.ok(result.rodY !== null, `${where}: the element is drawn`);
        assert.equal(result.solarCoil, solar, `${where}: a solar circuit draws its coil`);
        // The place the element always had: the middle of the tank, below the
        // middle pill, clear of the solar coil, its value inside the tank.
        const middle = result.top + (result.bottom - result.top) * 0.55;
        assert.ok(Math.abs(result.rodY - middle) < 1, `${where}: the rod sits at ${result.rodY}, not at ${middle}`);
        if (solar) {
          // The coil occupies the bottom 52 pixels of the tank.
          assert.ok(result.rodY + 8 < result.bottom - 52, `${where}: the rod crosses the solar coil`);
        }
        assert.ok(result.valueY <= result.bottom, `${where}: the value leaves the tank`);
      }
    }
  }
});

test("a narrow card with a buffer gives three hot-water pills room", async () => {
  const read = (withHeater) =>
    page.evaluate((withHeater) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "narrow",
        buffer: {},
        dhw: {
          temp: "sensor.dhw_temperature",
          top: "sensor.dhw_top",
          middle: "sensor.dhw_middle",
          bottom: "sensor.dhw_bottom",
          circulation: "binary_sensor.dhw_circulation_pump",
          ...(withHeater ? { heater_power: "sensor.tank_heater_power" } : {}),
        },
      });
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      // The hot-water tank is the last tank drawn, after the buffer.
      const tanks = [...card.shadowRoot.querySelectorAll(".hpfc-tank")];
      const tank = tanks[tanks.length - 1];
      const outline = tank.querySelector(".hpfc-tank-outline");
      const bottom = Number(outline.getAttribute("y")) + Number(outline.getAttribute("height"));
      const pills = [...tank.querySelectorAll(".hpfc-tank-pill rect")].map((rect) => ({
        top: Number(rect.getAttribute("y")),
        bottom: Number(rect.getAttribute("y")) + Number(rect.getAttribute("height")),
      }));
      const rod = tank.querySelector(".hpfc-heater-rod");
      const value = tank.querySelector(".hpfc-heater-value");
      const result = {
        pills,
        bottom,
        rodY: rod ? Number(rod.getAttribute("y1")) : null,
        valueY: value ? Number(value.getAttribute("y")) : null,
        below: Boolean(tank.querySelector(".hpfc-heater.hpfc-below")),
      };
      card.remove();
      return result;
    }, withHeater);
  // A buffer widens the one column past the width from which the layers are
  // drawn as pills.
  const plain = await read(false);
  assert.equal(plain.pills.length, 3, "with a buffer the narrow card draws the layers as pills");
  for (let i = 1; i < plain.pills.length; i++) {
    assert.ok(plain.pills[i].top >= plain.pills[i - 1].bottom, `pill ${i + 1} sits on pill ${i}`);
  }
  const heated = await read(true);
  assert.ok(heated.rodY !== null, "the element is drawn");
  for (const pill of heated.pills) {
    const clear = heated.rodY + 8 <= pill.top || heated.rodY - 8 >= pill.bottom;
    assert.ok(clear, `the element crosses a pill (rod ${heated.rodY}, pill ${pill.top}–${pill.bottom})`);
  }
  // The value is white on the dark tank, so below the tank it needs the panel's colour.
  assert.ok(heated.valueY <= heated.bottom || heated.below, "a value below the tank takes the panel's colour");
});

/* ---- several rooms on one circuit (#60) ----------------------------------
 *
 * Every thermostat on a floor can call for heat, so a circuit lists its rooms:
 * a status dot for the demand, the name, and the temperature.
 */

/** Three rooms as Home Assistant hands them over: one heating, one satisfied, one plain sensor. */
const ROOMS = {
  "climate.living_room": {
    entity_id: "climate.living_room",
    state: "heat",
    attributes: {
      friendly_name: "Living room",
      hvac_modes: ["off", "heat"],
      hvac_action: "heating",
      current_temperature: 21,
      temperature: 21.5,
      min_temp: 15,
      max_temp: 30,
      target_temp_step: 0.5,
    },
  },
  "climate.bathroom": {
    entity_id: "climate.bathroom",
    state: "heat",
    attributes: { friendly_name: "Bathroom", hvac_modes: ["off", "heat"], hvac_action: "idle", current_temperature: 19.5 },
  },
  "sensor.study_temperature": {
    entity_id: "sensor.study_temperature",
    state: "19.7",
    attributes: { friendly_name: "Study", unit_of_measurement: "°C" },
  },
};

test("a circuit lists every room on it, with its demand and its temperature (#60)", async () => {
  const result = await page.evaluate(
    ({ states }) => {
      const mount = (circuit) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "compact",
          buffer: false,
          circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", ...circuit }],
        });
        const hass = window.makeHass("en");
        hass.states = { ...hass.states, ...states };
        card.hass = hass;
        document.body.appendChild(card);
        return card;
      };
      const read = (card) =>
        [...card.shadowRoot.querySelectorAll(".hpfc-circuit .hpfc-room")].map((row) => ({
          name: row.querySelector(".hpfc-room-name").textContent,
          value: row.querySelector(".hpfc-room-value").textContent,
          dot: row.querySelector("circle.hpfc-status")?.getAttribute("class") ?? null,
          label: row.getAttribute("aria-label"),
        }));
      const card = mount({
        room_temp: "sensor.bathroom_temperature",
        rooms: ["climate.living_room", { entity: "climate.bathroom", name: "Badkamer" }, "sensor.study_temperature"],
      });
      const circuit = card.shadowRoot.querySelector(".hpfc-circuit");
      const column = [...circuit.querySelectorAll(".hpfc-readout")].find(
        (block) => block.querySelector(".hpfc-label").textContent === "Room"
      );
      const rows = read(card);
      const roomColumn = column ? column.querySelector(".hpfc-value").textContent : null;
      card.remove();
      const bareCard = mount({ room_temp: "sensor.bathroom_temperature" });
      const bare = read(bareCard);
      bareCard.remove();
      return { rows, roomColumn, bare };
    },
    { states: ROOMS }
  );
  assert.deepEqual(result.rows, [
    { name: "Living room", value: "21 °C", dot: "hpfc-status hpfc-status-on", label: "Living room" },
    { name: "Badkamer", value: "19.5 °C", dot: "hpfc-status hpfc-status-off", label: "Badkamer" },
    // a plain sensor answers with a number only: it has no demand to show
    { name: "Study", value: "19.7 °C", dot: null, label: "Study" },
  ]);
  assert.equal(result.roomColumn, "23.4 °C", "room_temp keeps its column beside the list");
  assert.equal(result.bare.length, 0, "a circuit without rooms draws no list");
});

test("a room follows its thermostat: what it does beats what it was told, and a missing room shows a dash (#60)", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "compact",
      buffer: false,
      circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms: ["climate.living_room"] }],
    });
    const hass = window.makeHass("en");
    hass.states = {
      ...hass.states,
      "climate.living_room": { entity_id: "climate.living_room", state: "heat", attributes: { current_temperature: 21 } },
    };
    card.hass = hass;
    document.body.appendChild(card);
    const root = card.shadowRoot;
    const row = root.querySelector(".hpfc-circuit .hpfc-room");
    const read = () => ({
      value: row.querySelector(".hpfc-room-value").textContent,
      dot: row.querySelector("circle.hpfc-status").getAttribute("class"),
      dotShown: row.querySelector("circle.hpfc-status").style.display !== "none",
      unset: row.classList.contains("hpfc-unset"),
    });
    const readings = {};
    for (const [label, state, attributes] of [
      ["heating", "heat", { hvac_action: "heating", current_temperature: 21 }],
      // set to heat, but satisfied: it is not calling for anything
      ["idle", "heat", { hvac_action: "idle", current_temperature: 21.2 }],
      ["parked", "off", { hvac_action: "off", current_temperature: 20.4 }],
      // no word on what it does: what it was told stands in
      ["told to heat", "heat", { current_temperature: 20.1 }],
      ["told to cool", "cool", { current_temperature: 24.6 }],
      ["unavailable", "unavailable", {}],
      ["unknown", "unknown", {}],
    ]) {
      hass.states = {
        ...hass.states,
        "climate.living_room": { entity_id: "climate.living_room", state, attributes },
      };
      card.hass = { ...hass };
      readings[label] = read();
    }
    card.remove();
    return { readings, sameRow: row === root.querySelector(".hpfc-circuit .hpfc-room") };
  });
  assert.deepEqual(result.readings, {
    heating: { value: "21 °C", dot: "hpfc-status hpfc-status-on", dotShown: true, unset: false },
    idle: { value: "21.2 °C", dot: "hpfc-status hpfc-status-off", dotShown: true, unset: false },
    parked: { value: "20.4 °C", dot: "hpfc-status hpfc-status-off", dotShown: true, unset: false },
    "told to heat": { value: "20.1 °C", dot: "hpfc-status hpfc-status-on", dotShown: true, unset: false },
    "told to cool": { value: "24.6 °C", dot: "hpfc-status hpfc-status-on", dotShown: true, unset: false },
    // a room that cannot be read is not calling either: its dot goes, the line dims
    unavailable: { value: "–", dot: "hpfc-status hpfc-status-unknown", dotShown: false, unset: true },
    unknown: { value: "–", dot: "hpfc-status hpfc-status-unknown", dotShown: false, unset: true },
  });
  assert.equal(result.sameRow, true, "a push moves the reading; it does not redraw the circuit");
});

test("tapping a room operates its thermostat, and a plain sensor opens more-info (#60)", async () => {
  const result = await page.evaluate(
    ({ states }) => {
      window.serviceCalls = [];
      window.moreInfo = [];
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "compact",
        buffer: false,
        circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms: ["climate.living_room", "sensor.study_temperature"] }],
      });
      const hass = window.makeHass("en");
      hass.states = { ...hass.states, ...states };
      card.hass = hass;
      document.body.appendChild(card);
      const root = card.shadowRoot;
      const rows = [...root.querySelectorAll(".hpfc-circuit .hpfc-room")];
      const marked = rows.map((row) => {
        const line = row.querySelector(".hpfc-affordance");
        return Boolean(line) && line.style.display !== "none";
      });
      rows[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const pop = root.querySelector(".hpfc-pop");
      const options = pop ? [...pop.querySelectorAll(".hpfc-pop-options button")] : [];
      const labels = options.map((button) => button.textContent);
      options.find((button) => button.textContent === "Off")?.click();
      rows[1].dispatchEvent(new MouseEvent("click", { bubbles: true }));
      card.remove();
      return { marked, labels, calls: window.serviceCalls, moreInfo: window.moreInfo };
    },
    { states: ROOMS }
  );
  assert.deepEqual(result.marked, [true, false], "the thermostat is marked as operable, the sensor is not");
  assert.deepEqual(result.labels, ["Off", "Heat"], "a tap opens the room's own hvac modes");
  assert.deepEqual(result.calls, [
    { domain: "climate", service: "set_hvac_mode", data: { entity_id: "climate.living_room", hvac_mode: "off" } },
  ]);
  assert.deepEqual(result.moreInfo, ["sensor.study_temperature"]);
});

test("the circuit grows a line per two rooms, and the list stays clear of the values, the bar and the pump (#60)", async () => {
  const read = (layout, buffer, extra, count) =>
    page.evaluate(
      ({ layout, buffer, extra, count }) => {
        const rooms = Array.from({ length: count }, (_, index) => `climate.room_${index}`);
        const states = Object.fromEntries(
          rooms.map((id, index) => [
            id,
            {
              entity_id: id,
              state: index % 2 ? "heat" : "off",
              attributes: {
                friendly_name: `Room ${index}`,
                hvac_action: index % 2 ? "heating" : "idle",
                current_temperature: 18 + index,
              },
            },
          ])
        );
        const mount = (circuit) => {
          const card = document.createElement("heatpump-flow-card");
          card.setConfig({
            type: "custom:heatpump-flow-card",
            layout,
            buffer,
            circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", ...circuit }],
          });
          const hass = window.makeHass("en");
          hass.states = { ...hass.states, ...states };
          card.hass = hass;
          document.body.appendChild(card);
          return card;
        };
        const box = (node) => {
          const rect = node.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        };
        const measure = (card) => {
          const circuit = card.shadowRoot.querySelector(".hpfc-circuit");
          // the resting place of the waves, plus the travel of hpfc-rise
          const matrix = circuit.querySelector(".hpfc-emitter").getScreenCTM();
          const waveTop = Math.min(
            ...[...circuit.querySelectorAll(".hpfc-heatwave")].map((wave) => wave.getBBox().y - 9)
          );
          const rows = [...circuit.querySelectorAll(".hpfc-room")].map((row) => {
            const dot = row.querySelector("circle.hpfc-status");
            return {
              name: box(row.querySelector(".hpfc-room-name")),
              value: box(row.querySelector(".hpfc-room-value")),
              dot: dot && dot.style.display !== "none" ? box(dot) : null,
            };
          });
          const result = {
            height: Number(circuit.querySelector(".hpfc-panel").getAttribute("height")),
            rows,
            values: [...circuit.querySelectorAll(".hpfc-readout .hpfc-value")].map(box),
            bar: circuit.querySelector(".hpfc-target-bar")
              ? box(circuit.querySelector(".hpfc-target-bar"))
              : null,
            pump: box(circuit.querySelector(".hpfc-pump-body")),
            waveTop: new DOMPoint(0, waveTop).matrixTransform(matrix).y,
            panel: box(circuit.querySelector(".hpfc-panel")),
          };
          card.remove();
          return result;
        };
        const plain = measure(mount({ ...extra }));
        const listed = measure(mount({ ...extra, rooms }));
        return { plain, listed };
      },
      { layout, buffer, extra, count }
    );
  const assertClear = ({ plain, listed }, base, lines, where) => {
    assert.equal(plain.height, base, `${where}: a circuit without rooms keeps its height`);
    // With a deviation bar the list starts below it, which costs the first line a little more.
    const belowBar = listed.bar ? 8 : 0;
    assert.equal(listed.height, base + belowBar + lines * 20, `${where}: the circuit grows ${lines} line(s)`);
    const valuesBottom = Math.max(...listed.values.map((rect) => rect.bottom));
    listed.rows.forEach((row, index) => {
      assert.ok(row.name.top >= valuesBottom + 2, `${where}: room ${index + 1} starts below the values`);
      if (listed.bar) assert.ok(row.name.top >= listed.bar.bottom + 2, `${where}: room ${index + 1} starts below the bar`);
      assert.ok(row.value.bottom <= listed.pump.top - 2, `${where}: room ${index + 1} stays above the pump`);
      assert.ok(row.value.bottom <= listed.waveTop - 2, `${where}: room ${index + 1} stays clear of the heat waves`);
      if (row.dot) assert.ok(row.dot.right <= row.name.left, `${where}: the dot of room ${index + 1} sits clear of its name`);
      assert.ok(row.name.right <= row.value.left - 2, `${where}: the name of room ${index + 1} gives way to its temperature`);
      assert.ok(row.name.left >= listed.panel.left && row.value.right <= listed.panel.right, `${where}: room ${index + 1} stays inside the panel`);
    });
    for (let index = 0; index + 1 < listed.rows.length; index += 2) {
      const first = listed.rows[index];
      const second = listed.rows[index + 1];
      // two rooms to a line: the second begins where the first ends, on the same line
      assert.ok(Math.abs(first.name.top - second.name.top) < 1, `${where}: rooms ${index + 1} and ${index + 2} share a line`);
      assert.ok(second.name.left >= first.value.right + 4, `${where}: rooms ${index + 1} and ${index + 2} keep apart`);
    }
  };
  // Two rooms to a line wherever the panel is wide enough for two.
  assertClear(await read("compact", false, {}, 5), 134, 3, "compact, five rooms");
  assertClear(await read("dual", false, {}, 5), 134, 3, "wide, five rooms");
  assertClear(await read("compact", false, {}, 1), 134, 1, "compact, one room");
  assertClear(await read("narrow", {}, {}, 5), 134, 3, "narrow with a buffer, five rooms");
  // With the deviation bar the list starts below it.
  const bar = { room_temp: "sensor.bathroom_temperature", target_temp: "number.room_setpoint", target_bar: true };
  assertClear(await read("compact", false, bar, 5), 182, 3, "compact with a bar, five rooms");
  // The one-column scene without a tank is too narrow for two: one room a line.
  const single = await read("narrow", false, {}, 3);
  assert.equal(single.listed.height, 134 + 3 * 20, "narrow without a buffer: three rooms, three lines");
  single.listed.rows.slice(1).forEach((row, index) => {
    assert.ok(row.name.top >= single.listed.rows[index].value.bottom, "narrow without a buffer: one room a line");
  });
});

test("a long room name gives way to its line, in every layout (#60)", async () => {
  const read = (layout, buffer) =>
    page.evaluate(
      ({ layout, buffer }) => {
        const id = "climate.living_room";
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout,
          buffer,
          circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms: [id, "climate.bathroom"] }],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          [id]: { entity_id: id, state: "heat", attributes: { friendly_name: "Living room upstairs by the window", current_temperature: 21.5 } },
          "climate.bathroom": {
            entity_id: "climate.bathroom",
            state: "heat",
            attributes: { friendly_name: "Badkamer", current_temperature: 19.5 },
          },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const circuit = card.shadowRoot.querySelector(".hpfc-circuit");
        const box = (node) => {
          const rect = node.getBoundingClientRect();
          return { left: rect.left, right: rect.right };
        };
        const panel = box(circuit.querySelector(".hpfc-panel"));
        const rows = [...circuit.querySelectorAll(".hpfc-room")].map((row) => ({
          name: row.querySelector(".hpfc-room-name").textContent,
          ...box(row.querySelector(".hpfc-room-name")),
          value: box(row.querySelector(".hpfc-room-value")),
        }));
        card.remove();
        return { panel, rows };
      },
      { layout, buffer }
    );
  for (const [layout, buffer] of [
    ["compact", false],
    ["dual", false],
    ["narrow", false],
    ["narrow", {}],
  ]) {
    const { panel, rows } = await read(layout, buffer);
    assert.equal(rows.length, 2, `${layout}: both rooms are drawn`);
    assert.match(rows[0].name, /…$/, `${layout}: a long name is shortened with an ellipsis`);
    assert.equal(rows[1].name, "Badkamer", `${layout}: a name that fits stays whole`);
    for (const row of rows) {
      assert.ok(row.left >= panel.left, `${layout}: "${row.name}" starts inside the panel`);
      assert.ok(row.right <= row.value.left - 2, `${layout}: "${row.name}" gives way to its temperature`);
    }
  }
});

test("long room lists are kept, and an entry without an entity is dropped (#75)", async () => {
  const result = await page.evaluate(
    ({ states }) => {
      const mount = (rooms) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "compact",
          buffer: false,
          circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms }],
        });
        const hass = window.makeHass("en");
        hass.states = { ...hass.states, ...states };
        card.hass = hass;
        document.body.appendChild(card);
        const circuit = card.shadowRoot.querySelector(".hpfc-circuit");
        const names = [...circuit.querySelectorAll(".hpfc-room-name")].map((node) => node.textContent);
        const height = Number(circuit.querySelector(".hpfc-panel").getAttribute("height"));
        card.remove();
        return { names, height };
      };
      return {
        many: mount("abcdefghijk".split("").map((letter) => `climate.room_${letter}`)),
        junk: mount([{ name: "Nowhere" }, 42, "nowhere", "", null, "climate.living_room"]),
        bare: mount("climate.living_room"),
        none: mount([]),
      };
    },
    { states: ROOMS }
  );
  assert.equal(result.many.names.length, 11, "all eleven rooms on one circuit are drawn");
  assert.equal(result.many.height, 134 + 6 * 20, "eleven rooms take six lines");
  assert.deepEqual(result.junk.names, ["Living room"], "an entry needs an entity id");
  assert.deepEqual(result.bare.names, ["Living room"], "a single entity id in place of a list is one room");
  assert.deepEqual(result.none, { names: [], height: 134 }, "an empty list draws nothing and grows nothing");
});

test("a room without a state yet is watched, and appears with its first reading (#60)", async () => {
  const result = await page.evaluate(() => {
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "compact",
      buffer: false,
      circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms: ["climate.later"] }],
    });
    const hass = window.makeHass("en");
    card.hass = hass;
    document.body.appendChild(card);
    const root = card.shadowRoot;
    const row = root.querySelector(".hpfc-circuit .hpfc-room");
    const read = () => ({
      name: row.querySelector(".hpfc-room-name").textContent,
      value: row.querySelector(".hpfc-room-value").textContent,
      unset: row.classList.contains("hpfc-unset"),
    });
    const before = read();
    hass.states = {
      ...hass.states,
      "climate.later": {
        entity_id: "climate.later",
        state: "heat",
        attributes: { friendly_name: "Living room", hvac_action: "heating", current_temperature: 21 },
      },
    };
    card.hass = { ...hass };
    const after = read();
    card.remove();
    return { before, after, sameRow: row === root.querySelector(".hpfc-circuit .hpfc-room") };
  });
  assert.deepEqual(result.before, { name: "later", value: "–", unset: true }, "a room that has not reported yet shows a dash");
  assert.deepEqual(result.after, { name: "Living room", value: "21 °C", unset: false }, "its first reading arrives without a redraw");
  assert.equal(result.sameRow, true);
});

test("the editor picks a circuit's rooms together and keeps their round-trip (#60)", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const rooms = [
      "climate.living_room",
      { entity: "climate.bathroom", name: "Badkamer", attribute: "current_temperature" },
      { entity: "device_tracker.kitchen", name: "Kitchen" },
    ];
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const fields = editor._schema(data, editor._texts)
      .find((row) => row.name === "circuit_1")
      .schema.flatMap((row) => (row.type === "grid" ? row.schema : [row]));
    const picker = fields.find((row) => row.name === "rooms");
    const saved = editor._toConfig(data).circuits[0];
    // A single entity id in place of the list is one room.
    const bare = editor._toConfig(editor._toData({ ...config, circuits: [{ type: "underfloor", rooms: "climate.living_room" }] }));
    return {
      picker: picker.selector.entity,
      label: picker.label,
      picked: data.circuit_1.rooms,
      names: [data.circuit_1.room_1_name, data.circuit_1.room_2_name, data.circuit_1.room_3_name],
      fields: fields.map((row) => [row.name, row.label]),
      rooms: saved.rooms,
      bare: bare.circuits[0].rooms,
      vocabulary: Object.keys(saved).some((key) => key === "rooms_count" || (key.startsWith("room_") && key !== "room_temp")),
    };
  });
  assert.equal(result.picker.multiple, true, "one picker takes several rooms");
  assert.deepEqual(result.picker.domain, ["climate", "sensor", "device_tracker"], "a thermostat or a temperature sensor, and what is already set");
  assert.deepEqual(result.picked, ["climate.living_room", "climate.bathroom", "device_tracker.kitchen"]);
  assert.deepEqual(result.names, ["", "Badkamer", "Kitchen"]);
  assert.deepEqual(
    result.fields.filter(([name]) => /^room_\d+_/.test(name) || name === "rooms"),
    [
      ["rooms", result.label],
      ["room_1_name", "Room 1 – Name"],
      ["room_2_name", "Room 2 – Name"],
      ["room_3_name", "Room 3 – Name"],
    ],
    "the picker, then one name field per picked room - no count, no per-room entity field"
  );
  assert.deepEqual(result.rooms, [
    "climate.living_room",
    { entity: "climate.bathroom", name: "Badkamer", attribute: "current_temperature" },
    { entity: "device_tracker.kitchen", name: "Kitchen" },
  ]);
  assert.deepEqual(result.bare, ["climate.living_room"]);
  assert.equal(result.vocabulary, false, "the form's own keys never reach the configuration");
});

test("a room added, removed or renamed in the editor reaches the configuration (#60)", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms: ["climate.living_room"] }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const stamps = [editor._schemaStamp(data)];
    // The user picks a second room: the form hands the list over with the name
    // fields still where they were. Then both are named, one field at a time.
    data.circuit_1.rooms = ["climate.living_room", "climate.bathroom"];
    stamps.push(editor._schemaStamp(data));
    editor._toConfig(data);
    data.circuit_1.room_2_name = "Bad";
    data.circuit_1.room_1_name = "Living";
    const added = editor._toConfig(data).circuits[0].rooms;
    // The first room goes: the second keeps its name, because a name belongs
    // to the room's entity and not to its position - although the form hands
    // the old first name over in the first row.
    const removed = editor._toConfig({ ...data, circuit_1: { ...data.circuit_1, rooms: ["climate.bathroom"], room_1_name: "Living" } }).circuits[0];
    // The name is emptied: the room stays, without a name.
    const unnamed = editor._toConfig({ ...data, circuit_1: { ...data.circuit_1, rooms: ["climate.bathroom"], room_1_name: "" } }).circuits[0].rooms;
    // The picker hands over duplicates and things that are no entity: one of each, or none.
    const once = editor._toConfig({ ...data, circuit_1: { ...data.circuit_1, rooms: ["climate.bathroom", "climate.bathroom", 7, ""], room_1_name: "Bad" } }).circuits[0].rooms;
    // An emptied name must not come back when the saved configuration is read again.
    const reloaded = editor._toData({ ...config, circuits: [{ type: "underfloor", rooms: ["climate.bathroom"] }] });
    const reloadedName = reloaded.circuit_1.room_1_name;
    // The user takes the rooms away again; what the removed rows still say must not matter.
    const none = editor._toConfig({ ...data, circuit_1: { ...data.circuit_1, rooms: [], room_1_name: "Nowhere" } }).circuits[0];
    // A long YAML list must survive an editor save.
    const longer = Array.from({ length: 25 }, (_, index) => ({ entity: `climate.room_${index}`, name: `Room ${index}`, attribute: "current_temperature" }));
    const capped = editor._toConfig(editor._toData({ ...config, circuits: [{ type: "underfloor", rooms: longer }] }));
    return { stamps, added, removed, unnamed, reloadedName, none: Object.keys(none), once, capped: capped.circuits[0].rooms };
  });
  assert.notEqual(result.stamps[0], result.stamps[1], "another room is another shape: the form is rebuilt for it");
  assert.deepEqual(result.added, [{ entity: "climate.living_room", name: "Living" }, { entity: "climate.bathroom", name: "Bad" }]);
  assert.deepEqual(result.removed.rooms, [{ entity: "climate.bathroom", name: "Bad" }], "a name belongs to the room's entity, not its position");
  assert.deepEqual(result.unnamed, ["climate.bathroom"], "an emptied name writes no name");
  assert.equal(result.reloadedName, "", "and is not brought back on the next load");
  assert.equal(result.none.includes("rooms"), false, "no rooms left, no list written");
  assert.deepEqual(
    result.none.filter((key) => key.startsWith("room_") && key !== "room_temp"),
    [],
    "and nothing of the form's rooms is written either"
  );
  assert.deepEqual(result.once, [{ entity: "climate.bathroom", name: "Bad" }], "the same entity twice is one room; a thing that is no entity is none");
  assert.deepEqual(
    result.capped,
    Array.from({ length: 25 }, (_, index) => ({ entity: `climate.room_${index}`, name: `Room ${index}`, attribute: "current_temperature" })),
    "there is no cap left to exceed"
  );
});

test("a room picked in the form reaches the configuration and stays there (#60)", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "full",
      circuits: [{ type: "underfloor", rooms: ["climate.living_room"] }],
    });
    const form = () => editor._form.data.circuit_1;
    const names = () =>
      editor._form.schema
        .find((row) => row.name === "circuit_1")
        .schema.flatMap((row) => (row.type === "grid" ? row.schema : [row]))
        .map((row) => row.name)
        .filter((name) => /^room_\d+_/.test(name));
    // What the form does on every change: the editor writes the configuration
    // and hands it to the form again.
    const edit = (patch) => {
      const event = new Event("value-changed", { bubbles: true, composed: true });
      event.detail = { value: { ...editor._form.data, circuit_1: { ...form(), ...patch } } };
      editor._form.dispatchEvent(event);
    };
    const atStart = [form().rooms, names()];
    // The first room gets its name.
    edit({ room_1_name: "Living" });
    // The user picks a second room: the form hands the list over with the name
    // fields still where they were. The new room has no name yet.
    edit({ rooms: ["climate.living_room", "climate.bathroom"] });
    const picked = { saved: editor._config.circuits[0].rooms, asks: names() };
    // Home Assistant hands the saved configuration back, as it does after every change.
    editor.setConfig(editor._config);
    const handedBack = [form().rooms, form().room_1_name, form().room_2_name];
    // Now the room gets its name.
    edit({ room_2_name: "Bad" });
    const named = editor._config.circuits[0].rooms;
    // The first room is taken away: the second keeps its name, although the
    // form hands the old first name over in the first row.
    edit({ rooms: ["climate.bathroom"] });
    const removed = { saved: editor._config.circuits[0].rooms, asks: names() };
    // The first room comes back: it brings its name.
    edit({ rooms: ["climate.living_room", "climate.bathroom"] });
    const back = editor._config.circuits[0].rooms;
    // The picker hands over nothing: no list.
    edit({ rooms: [] });
    const empty = editor._config.circuits[0];
    // A configuration from elsewhere - pasted into the YAML editor, say -
    // is shown as it is, and the names this editor once knew are not its names.
    editor.setConfig({ ...editor._config, circuits: [{ type: "underfloor", rooms: ["climate.study"] }] });
    const pasted = [form().rooms, form().room_1_name, names()];
    return { atStart, picked, handedBack, named, removed, back, empty: Object.keys(empty), pasted };
  });
  assert.deepEqual(result.atStart, [["climate.living_room"], ["room_1_name"]]);
  assert.deepEqual(
    result.picked,
    { saved: [{ entity: "climate.living_room", name: "Living" }, "climate.bathroom"], asks: ["room_1_name", "room_2_name"] },
    "a picked room is saved at once and asked for its name; the other keeps its own"
  );
  assert.deepEqual(result.handedBack, [["climate.living_room", "climate.bathroom"], "Living", ""], "nor does the way through the configuration take it away");
  assert.deepEqual(result.named, [{ entity: "climate.living_room", name: "Living" }, { entity: "climate.bathroom", name: "Bad" }]);
  assert.deepEqual(result.removed, { saved: [{ entity: "climate.bathroom", name: "Bad" }], asks: ["room_1_name"] }, "the name follows its room, not its row");
  assert.deepEqual(result.back, [{ entity: "climate.living_room", name: "Living" }, { entity: "climate.bathroom", name: "Bad" }], "a room that comes back brings its name");
  assert.equal(result.empty.includes("rooms"), false);
  assert.deepEqual(result.pasted, [["climate.study"], "", ["room_1_name"]]);
});

test("a circuit added in the editor through the count opens without rooms, and takes some (#60)", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig({ type: "custom:heatpump-flow-card", layout: "full", circuits: false });
    const change = (value) => {
      const event = new Event("value-changed", { bubbles: true, composed: true });
      event.detail = { value: { ...editor._form.data, ...value } };
      editor._form.dispatchEvent(event);
    };
    change({ circuit_count: 1 });
    const added = {
      circuits: editor._config.circuits.length,
      rooms: Object.keys(editor._config.circuits[0]).includes("rooms"),
      asks: editor._form.data.circuit_1.rooms,
    };
    change({ circuit_1: { ...editor._form.data.circuit_1, rooms: ["climate.living_room"] } });
    const firstRoom = [editor._form.data.circuit_1.rooms, editor._config.circuits[0].rooms];
    // Another circuit comes; the first keeps its room.
    change({ circuit_count: 2 });
    const second = [editor._form.data.circuit_2.rooms, editor._form.data.circuit_1.rooms];
    // The second circuit goes again, and comes back new: it has no rooms.
    change({ circuit_count: 1 });
    change({ circuit_count: 2 });
    const fresh = editor._form.data.circuit_2.rooms;
    return { added, firstRoom, second, fresh };
  });
  assert.deepEqual(result.added, { circuits: 1, rooms: false, asks: [] }, "a new circuit opens without rooms and asks for them in one picker");
  assert.deepEqual(result.firstRoom, [["climate.living_room"], ["climate.living_room"]], "a picked room is written at once");
  assert.deepEqual(result.second, [[], ["climate.living_room"]]);
  assert.deepEqual(result.fresh, [], "a circuit that comes back new does not inherit rooms");
});

test("the editor keeps what it does not show of a room as long as the room stays the same (#60)", async () => {
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const longForm = {
      entity: "climate.living_room",
      name: "Living",
      tap_action: { action: "more-info" },
      decimals: 1,
    };
    const averaged = { entities: ["sensor.living_room_temperature", "sensor.bathroom_temperature"], name: "Average" };
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "full",
      circuits: [{ type: "underfloor", rooms: [longForm, averaged] }],
    };
    editor.setConfig(config);
    const data = editor._toData(config);
    const second = [data.circuit_1.rooms[1], data.circuit_1.room_2_name];
    const untouched = editor._toConfig(data).circuits[0].rooms;
    data.circuit_1.room_1_name = "Living room";
    const renamed = editor._toConfig(data).circuits[0].rooms;
    data.circuit_1.room_1_name = "";
    const cleared = editor._toConfig(data).circuits[0].rooms[0];
    // The user swaps the first room for another thermostat - the list first,
    // the way the picker hands it over - then names it: the old one's action
    // is not its.
    data.circuit_1.rooms = ["climate.bathroom", data.circuit_1.rooms[1]];
    editor._toConfig(data);
    data.circuit_1.room_1_name = "Bath";
    const swapped = editor._toConfig(data).circuits[0].rooms[0];
    return { second, untouched, renamed, cleared, swapped };
  });
  assert.deepEqual(result.second, ["sensor.living_room_temperature", "Average"], "a room of several sensors is shown by its first");
  assert.deepEqual(result.untouched, [
    {
      entity: "climate.living_room",
      name: "Living",
      tap_action: { action: "more-info" },
      decimals: 1,
    },
    { entities: ["sensor.living_room_temperature", "sensor.bathroom_temperature"], name: "Average" },
  ]);
  assert.deepEqual(result.renamed[0], {
    entity: "climate.living_room",
    name: "Living room",
    tap_action: { action: "more-info" },
    decimals: 1,
  });
  assert.deepEqual(result.cleared, { entity: "climate.living_room", tap_action: { action: "more-info" }, decimals: 1 });
  assert.deepEqual(result.swapped, { entity: "climate.bathroom", name: "Bath" });
});

test("a push that moves another number measures no room text (#60)", async () => {
  const cost = await page.evaluate(
    async ({ states }) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "compact",
        buffer: false,
        heatpump: { power: "sensor.hp_power" },
        circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", rooms: Object.keys(states) }],
      });
      const hass = window.makeHass("en");
      hass.states = { ...hass.states, ...states };
      card.hass = hass;
      document.body.appendChild(card);
      // The first passes fit the names to their lines; what follows is steady state.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const textProto = SVGTextContentElement.prototype;
      const originalLength = textProto.getComputedTextLength;
      let reads = 0;
      textProto.getComputedTextLength = function (...args) {
        reads += 1;
        return originalLength.apply(this, args);
      };
      hass.states["sensor.hp_power"] = { ...hass.states["sensor.hp_power"], state: "2345" };
      card.hass = { ...hass };
      textProto.getComputedTextLength = originalLength;
      const power = card.shadowRoot.querySelector(".hpfc-heatpump .hpfc-value").textContent;
      card.remove();
      return { reads, power };
    },
    { states: ROOMS }
  );
  assert.equal(cost.power, "2,345 W", "the push did reach the card");
  assert.equal(cost.reads, 0, `a room's text was measured for a change of numbers (${cost.reads} reads)`);
});

test("a circuit's rooms make the card ask its grid for the height they take (#60)", async () => {
  const sizes = await page.evaluate(() => {
    const measure = (rooms) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dual",
        buffer: false,
        circuits: [{ type: "underfloor", pump: "binary_sensor.circuit_a_pump", ...(rooms ? { rooms } : {}) }],
      });
      return { size: card.getCardSize(), rows: card.getGridOptions().rows };
    };
    const eight = "abcdefgh".split("").map((letter) => `climate.room_${letter}`);
    return { bare: measure(null), few: measure(eight.slice(0, 2)), five: measure(eight.slice(0, 5)), eight: measure(eight) };
  });
  // One circuit is five rows, with a line or two of rooms no more; from three
  // lines on the list is a row of its own.
  assert.deepEqual(sizes.bare, { size: 5, rows: 5 });
  assert.deepEqual(sizes.few, { size: 5, rows: 5 });
  assert.deepEqual(sizes.five, { size: 6, rows: 6 });
  assert.deepEqual(sizes.eight, { size: 6, rows: 6 });
});

test("a circuit without a pump of its own answers to its rooms, not to the heat pump (#60)", async () => {
  const result = await page.evaluate(
    ({ states }) => {
      const read = (compressor, rooms) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "single",
          heatpump: { entity: "switch.heat_pump", state_entity: "binary_sensor.compressor" },
          circuits: [{ name: "rooms only", type: "underfloor", rooms }],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          ...states,
          "binary_sensor.compressor": { entity_id: "binary_sensor.compressor", state: compressor ? "on" : "off", attributes: {} },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const circuit = card.shadowRoot.querySelector('.hpfc-circuit[data-part="circuit-1"]');
        const result = {
          running: circuit.classList.contains("hpfc-running"),
          cooling: circuit.classList.contains("hpfc-cooling"),
        };
        card.remove();
        return result;
      };
      const heating = "climate.living_room"; // set to heat, and heating
      const idle = "climate.bathroom"; // set to heat, but satisfied
      return {
        // The heat pump runs for something else, but no room of this circuit calls for heat.
        idleWhileThePumpRuns: read(true, [idle]),
        // A room calls, though the heat pump stands still: the circuit is being asked for.
        callingWhileThePumpStands: read(false, [heating]),
        oneOfTwo: read(false, [idle, heating]),
        // Rooms that only measure have no demand: such a circuit follows the plant as before.
        sensorsWhileThePumpRuns: read(true, ["sensor.study_temperature"]),
        sensorsWhileThePumpStands: read(false, ["sensor.study_temperature"]),
      };
    },
    { states: ROOMS }
  );
  assert.deepEqual(result, {
    idleWhileThePumpRuns: { running: false, cooling: false },
    callingWhileThePumpStands: { running: true, cooling: false },
    oneOfTwo: { running: true, cooling: false },
    sensorsWhileThePumpRuns: { running: true, cooling: false },
    sensorsWhileThePumpStands: { running: false, cooling: false },
  });
});

test("a calling room overrules neither the pump, nor a parked mode, nor the changeover valve (#60)", async () => {
  const result = await page.evaluate(
    ({ states }) => {
      const read = (circuit, extra = {}) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "dual",
          buffer: false,
          heatpump: { entity: "switch.heat_pump", state_entity: "binary_sensor.compressor" },
          ...(extra.config || {}),
          circuits: [{ type: "underfloor", rooms: ["climate.living_room"], ...circuit }],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          ...states,
          "binary_sensor.compressor": { entity_id: "binary_sensor.compressor", state: "on", attributes: {} },
          ...(extra.states || {}),
        };
        card.hass = hass;
        document.body.appendChild(card);
        const panel = card.shadowRoot.querySelector('.hpfc-circuit[data-part="circuit-1"]');
        const running = panel.classList.contains("hpfc-running");
        card.remove();
        return running;
      };
      return {
        // The room calls, but the pump says the water stands still.
        pumpOff: read({ pump: "binary_sensor.circuit_a_pump" }, {
          states: { "binary_sensor.circuit_a_pump": { state: "off", attributes: {} } },
        }),
        // No room calls, but the pump circulates: feedback beats demand.
        pumpOn: read({ pump: "binary_sensor.circuit_a_pump", rooms: ["climate.bathroom"] }, {
          states: { "binary_sensor.circuit_a_pump": { state: "on", attributes: {} } },
        }),
        modeOff: read({ mode: "select.circuit_a_mode" }, {
          states: { "select.circuit_a_mode": { state: "off", attributes: {} } },
        }),
        hotWater: read({}, {
          config: { dhw: { temp: "sensor.dhw_temperature", changeover_valve: "sensor.changeover_valve" } },
          states: { "sensor.changeover_valve": { state: "Warmwasser", attributes: {} } },
        }),
      };
    },
    { states: ROOMS }
  );
  assert.deepEqual(result, { pumpOff: false, pumpOn: true, modeOff: false, hotWater: false });
});

test("a calling room says whether its circuit cools (#60)", async () => {
  const result = await page.evaluate(
    ({ states }) => {
      const read = (rooms, plantCools) => {
        const card = document.createElement("heatpump-flow-card");
        card.setConfig({
          type: "custom:heatpump-flow-card",
          layout: "single",
          heatpump: {
            state_entity: "binary_sensor.compressor",
            ...(plantCools ? { cooling: "binary_sensor.plant_cooling" } : {}),
          },
          circuits: [{ type: "underfloor", rooms }],
        });
        const hass = window.makeHass("en");
        hass.states = {
          ...hass.states,
          ...states,
          "binary_sensor.compressor": { entity_id: "binary_sensor.compressor", state: "on", attributes: {} },
          "binary_sensor.plant_cooling": { entity_id: "binary_sensor.plant_cooling", state: "on", attributes: {} },
          "climate.no_word": { entity_id: "climate.no_word", state: "auto", attributes: { current_temperature: 22 } },
        };
        card.hass = hass;
        document.body.appendChild(card);
        const circuit = card.shadowRoot.querySelector('.hpfc-circuit[data-part="circuit-1"]');
        const result = {
          running: circuit.classList.contains("hpfc-running"),
          cooling: circuit.classList.contains("hpfc-cooling"),
        };
        card.remove();
        return result;
      };
      return {
        coolingRoom: read(["climate.circuit_cool"], false),
        heatingRoom: read(["climate.living_room"], false),
        // The plant cools, but the room says it is heating.
        heatingRoomWhileThePlantCools: read(["climate.living_room"], true),
        // A room that calls without a word on what it is doing leaves it to the plant.
        wordlessRoomWhileThePlantCools: read(["climate.no_word"], true),
      };
    },
    { states: ROOMS }
  );
  assert.deepEqual(result, {
    coolingRoom: { running: true, cooling: true },
    heatingRoom: { running: true, cooling: false },
    heatingRoomWhileThePlantCools: { running: true, cooling: false },
    wordlessRoomWhileThePlantCools: { running: true, cooling: true },
  });
});

const DHW_SOURCE_CONFIG = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  heatpump: {
    state_entity: "binary_sensor.compressor",
    flow_temp: "sensor.hp_flow_temperature",
    return_temp: "sensor.hp_return_temperature",
  },
  buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
  dhw: { temp: "sensor.dhw_temperature", pump: "binary_sensor.dhw_pump", source: "heatpump" },
  circuits: [
    { name: "radiators", pump: "binary_sensor.circuit_a_pump" },
    { name: "underfloor", pump: "binary_sensor.circuit_b_pump" },
  ],
};

/**
 * Mounts a card and reads the geometry and pipe states the hot-water source
 * tests are about. Runs in the page: `page.evaluate` cannot reach a helper
 * from the test file, so the tests hand this function over as text.
 */
const MOUNT_SOURCE_CARD = (config, states) => {
  const card = document.createElement("heatpump-flow-card");
  card.setConfig(config);
  document.body.appendChild(card);
  const hass = window.makeHass("en");
  card.hass = states
    ? {
        ...hass,
        states: {
          ...hass.states,
          ...Object.fromEntries(
            // a boolean is a pump's on/off, a string a sensor's wording
            Object.entries(states).map(([entity, value]) => [
              entity,
              { state: typeof value === "string" ? value : value ? "on" : "off", attributes: {} },
            ])
          ),
        },
      }
    : hass;
  const root = card.shadowRoot;
  const box = (selector) => {
    const node = typeof selector === "string" ? root.querySelector(selector) : selector;
    const b = node.getBBox();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  };
  const pipe = (group) => {
    if (!group) return null;
    const path = group.querySelector(".hpfc-pipe");
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    return {
      start: { x: start.x, y: start.y },
      end: { x: end.x, y: end.y },
      active: !group.classList.contains("hpfc-stopped"),
    };
  };
  const part = (name) => pipe(root.querySelector(`.hpfc-pipe-group[data-part="${name}"]`));
  // The buffer tank's drawing without its title: what the scene places below
  // the lanes. The hot water has a tank of its own, found by name.
  const bufferTank = [...root.querySelectorAll(".hpfc-nodes > .hpfc-tank")].find((candidate) => {
    const title = candidate.querySelector(".hpfc-title");
    return title && title.textContent === "Buffer tank";
  });
  return {
    root,
    hp: box(".hpfc-heatpump .hpfc-panel"),
    dhw: box('.hpfc-dhw[data-part="dhw"] .hpfc-panel'),
    tank: bufferTank ? box(bufferTank.querySelector(".hpfc-tank-fill")) : null,
    // the heat pump's own pair into the buffer, the first pipes drawn
    feed: [...root.querySelectorAll(".hpfc-pipe-group:not([data-part])")].slice(0, 2).map(pipe),
    // whether the buffer shimmers as while it charges
    charging: Boolean(bufferTank && bufferTank.querySelector(".hpfc-bubbles.hpfc-on")),
    flowDhw: part("flow-dhw"),
    returnDhw: part("return-dhw"),
    trunk: part("flow-trunk"),
    returnTrunk: part("return-trunk"),
    firstCircuit: part("flow-circuit-1"),
    chips: root.querySelectorAll(".hpfc-status-chip").length,
    dispose: () => card.remove(),
  };
};
const MOUNT_SOURCE_CARD_SOURCE = `(${MOUNT_SOURCE_CARD})`;

test("hot water can hang off the heat pump itself, ahead of the buffer tank (#64)", async () => {
  await page.goto(`${previewUrl}?layout=dhw-dual`);
  const result = await page.evaluate(
    ({ config, mount }) => {
      const mountSourceCard = (0, eval)(mount);
      const hotWater = { "binary_sensor.dhw_pump": true, "binary_sensor.circuit_a_pump": false, "binary_sensor.circuit_b_pump": false };
      const heating = { "binary_sensor.dhw_pump": false, "binary_sensor.circuit_a_pump": true, "binary_sensor.circuit_b_pump": false };
      const read = (cfg, states) => {
        const view = mountSourceCard(cfg, states);
        const out = {
          hp: view.hp,
          dhw: view.dhw,
          tank: view.tank,
          flowDhw: view.flowDhw,
          returnDhw: view.returnDhw,
          trunkActive: Boolean(view.trunk && view.trunk.active),
          returnTrunkActive: Boolean(view.returnTrunk && view.returnTrunk.active),
          firstCircuit: view.firstCircuit,
        };
        view.dispose();
        return out;
      };
      const buffered = { ...config, dhw: { ...config.dhw, source: undefined } };
      const onlyHotWater = { ...config, circuits: [] };
      return {
        direct: read(config, hotWater),
        directHeating: read(config, heating),
        buffered: read(buffered),
        withoutTank: read({ ...config, buffer: false }),
        withoutTankBuffered: read({ ...buffered, buffer: false }),
        alone: read(onlyHotWater),
        aloneBuffered: read({ ...onlyHotWater, dhw: { ...onlyHotWater.dhw, source: undefined } }),
      };
    },
    { config: DHW_SOURCE_CONFIG, mount: MOUNT_SOURCE_CARD_SOURCE }
  );

  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const { direct } = result;
  const { hp, dhw, tank } = direct;
  const hpRight = hp.x + hp.w;
  const laneY = dhw.y + dhw.h - 30;
  // The hot water's pair branches off the heat pump's own pipes: the flow
  // where they turn into the tank, the return where the tank's return turns
  // back to the heat pump - never at the distributor.
  near(direct.flowDhw.start.x, hpRight + 55, "the flow leaves the heat pump's channel");
  near(direct.flowDhw.end.x, dhw.x, "and enters the panel at its left edge");
  near(direct.flowDhw.end.y, dhw.y + 40, "at the panel's inlet");
  near(direct.returnDhw.start.x, dhw.x, "the return leaves the panel's left edge");
  near(direct.returnDhw.start.y, laneY, "at the panel's outlet");
  near(direct.returnDhw.end.x, hpRight + 81, "and comes back down the heat pump's channel");
  near(direct.returnDhw.end.y, hp.y + 130, "into the heat pump's return port");
  assert.ok(direct.flowDhw.start.y > laneY, "the lane to the tank starts below the hot water's own lanes");
  // The hot-water panel leads the column, and the tank sits below the lanes
  // it runs over it - its whole title below the return lane.
  assert.equal(dhw.y, 14, "the hot-water panel sits at the very top");
  assert.ok(tank.y - 26 >= laneY + 14 - 0.6, `the tank's title clears the return lane (${tank.y} vs ${laneY})`);
  // The circuits keep the distributor.
  near(direct.firstCircuit.start.x, tank.x + tank.w + 34, "the circuits still branch off the rails");
  // Each side animates with its own consumer.
  assert.equal(direct.flowDhw.active, true, "the hot water's pipes flow while it charges");
  assert.equal(direct.returnDhw.active, true);
  assert.equal(direct.trunkActive, false, "the distributor stands still while only the hot water draws");
  assert.equal(direct.returnTrunkActive, false);
  assert.equal(result.directHeating.flowDhw.active, false, "the hot water's pipes stand still while it rests");
  assert.equal(result.directHeating.returnDhw.active, false);
  assert.equal(result.directHeating.trunkActive, true, "and the distributor carries the circuits");

  // The usual tank: on the distributor, beside the circuits.
  const { buffered } = result;
  near(buffered.flowDhw.start.x, buffered.tank.x + buffered.tank.w + 34, "without the option the tank hangs off the rails");
  // Alone on the card, the usual tank is centred; fed by the heat pump it
  // stays at the top and the tank takes the height below it.
  assert.ok(result.aloneBuffered.dhw.y > 20, "a centred column");
  assert.equal(result.alone.dhw.y, 14);
  assert.ok(result.alone.tank.y + result.alone.tank.h - 26 >= 250 - 0.6, "the tank keeps its minimum height");
  // Without a buffer the heat pump feeds everything anyway: no change.
  for (const key of ["flowDhw", "returnDhw"]) {
    assert.deepEqual(result.withoutTank[key], result.withoutTankBuffered[key], `${key} is the same without a buffer`);
  }
  assert.deepEqual(pageErrors, []);
});

test("in one column the hot water from the heat pump sits above the plant, on two pipes (#64)", async () => {
  await page.goto(`${previewUrl}?layout=narrow`);
  const result = await page.evaluate(
    ({ config, mount }) => {
      const mountSourceCard = (0, eval)(mount);
      const full = window.previewConfigs.full;
      const narrow = {
        ...config,
        layout: "narrow",
        heatpump: full.heatpump,
        dhw: { ...full.dhw, source: "heatpump" },
        buffer: { ...config.buffer, charge: "sensor.buffer_charge" },
      };
      const read = (cfg) => {
        const view = mountSourceCard(cfg);
        const out = {
          hp: view.hp,
          dhw: view.dhw,
          tank: view.tank,
          flowDhw: view.flowDhw,
          returnDhw: view.returnDhw,
          firstCircuit: view.firstCircuit,
          chips: view.chips,
        };
        view.dispose();
        return out;
      };
      return { direct: read(narrow), usual: read({ ...narrow, dhw: { ...narrow.dhw, source: undefined } }) };
    },
    { config: DHW_SOURCE_CONFIG, mount: MOUNT_SOURCE_CARD_SOURCE }
  );

  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const { direct } = result;
  const { hp, dhw, tank } = direct;
  const bottom = dhw.y + dhw.h;
  assert.ok(bottom < hp.y, "the hot-water panel sits above the heat pump");
  assert.ok(
    result.usual.dhw.y > result.usual.hp.y + result.usual.hp.h,
    "usually it stacks below the plant"
  );
  // Two straight pipes rise from the heat pump's channel into the panel's
  // bottom edge: the flow from where the pipe turns into the tank, the
  // return down to where the tank's return arrives.
  near(direct.flowDhw.start.x, hp.x + hp.w + 30, "the flow rises in the heat pump's channel");
  near(direct.flowDhw.end.x, direct.flowDhw.start.x, "straight up");
  near(direct.flowDhw.end.y, bottom, "into the panel's bottom edge");
  near(direct.flowDhw.start.y, hp.y + 58, "from the tank's inlet corner");
  near(direct.returnDhw.start.y, bottom, "the return leaves the panel's bottom edge");
  near(direct.returnDhw.start.x, hp.x + hp.w + 56, "in the return channel");
  near(direct.returnDhw.end.y, tank.y + tank.h - 56, "at the tank's return corner");
  assert.ok(direct.returnDhw.end.y > direct.flowDhw.start.y, "nothing crosses on the way");
  // The circuits keep the rails, the status strip keeps its row.
  near(direct.firstCircuit.start.x, tank.x + tank.w + 34, "the circuits still branch off the rails");
  assert.ok(direct.chips > 0, "the status strip is still drawn");
  assert.deepEqual(pageErrors, []);
});

test("the editor offers the hot water's source only with a buffer, and keeps it (#64)", async () => {
  await page.goto(`${previewUrl}?layout=dhw-dual`);
  const result = await page.evaluate((config) => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const names = (data) =>
      editor
        ._schema(data, editor._texts)
        .find((row) => row.name === "dhw")
        .schema.flatMap((row) => (row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]));
    editor.setConfig(config);
    editor.hass = window.makeHass("de");
    const data = editor._toData(config);
    const source = editor
      ._schema(data, editor._texts)
      .find((row) => row.name === "dhw")
      .schema.find((row) => row.name === "source");
    const plain = editor._toConfig(
      editor._toData({ ...config, dhw: { ...config.dhw, source: undefined } })
    );
    return {
      fields: names(data),
      data: data.dhw.source,
      options: source.selector.select.options.map((option) => option.value),
      label: editor._texts.dhw_source,
      roundTrip: editor._toConfig(data).dhw.source,
      plain: "source" in plain.dhw,
      withoutTank: names(editor._toData({ ...config, buffer: false })),
    };
  }, DHW_SOURCE_CONFIG);

  assert.ok(result.fields.includes("source"), "the hot-water editor is missing source");
  assert.deepEqual(result.options, ["buffer", "heatpump"]);
  assert.equal(result.data, "heatpump");
  assert.equal(result.roundTrip, "heatpump");
  assert.equal(result.label, "Warmwasser gespeist von");
  assert.equal(result.plain, false, "the usual source is not written down");
  assert.equal(result.withoutTank.includes("source"), false, "without a buffer there is nothing to choose");
});

test("with the changeover valve named, the buffer's feed follows it (#58, #64)", async () => {
  await page.goto(`${previewUrl}?layout=dhw-dual`);
  const result = await page.evaluate(
    ({ config, mount }) => {
      const mountSourceCard = (0, eval)(mount);
      const valve = "sensor.changeover_valve";
      const withValve = { ...config, dhw: { ...config.dhw, changeover_valve: valve } };
      const pumps = {
        "binary_sensor.dhw_pump": false,
        "binary_sensor.circuit_a_pump": false,
        "binary_sensor.circuit_b_pump": false,
      };
      const read = (cfg, wording) => {
        const view = mountSourceCard(cfg, { ...pumps, [valve]: wording });
        const out = {
          feed: view.feed.map((pipe) => pipe.active),
          lanes: [view.flowDhw.active, view.returnDhw.active],
          charging: view.charging,
        };
        view.dispose();
        return out;
      };
      return {
        hotWater: read(withValve, "Warmwasser"),
        heating: read(withValve, "Heizen"),
        noValve: read(config, "Warmwasser"),
        throughTheBuffer: read(
          { ...withValve, dhw: { ...withValve.dhw, source: undefined } },
          "Warmwasser"
        ),
      };
    },
    { config: DHW_SOURCE_CONFIG, mount: MOUNT_SOURCE_CARD_SOURCE }
  );

  // Routed to hot water, the heat pump's water takes the tank's lanes and
  // none of it reaches the buffer.
  assert.deepEqual(result.hotWater, { feed: [false, false], lanes: [true, true], charging: false });
  // Routed to heating, the buffer is fed and the tank rests.
  assert.deepEqual(result.heating, { feed: [true, true], lanes: [false, false], charging: true });
  // Without a valve the pipes keep following the heat pump, as they always did.
  assert.deepEqual(result.noValve, { feed: [true, true], lanes: [false, false], charging: true });
  // And through the buffer the valve changes nothing about the feed: the
  // heat pump's water goes into the buffer either way.
  assert.deepEqual(result.throughTheBuffer, {
    feed: [true, true],
    lanes: [true, true],
    charging: true,
  });
});

test("hot water without a tank of its own is drawn as a heat exchanger (#64)", async () => {
  await page.goto(`${previewUrl}?layout=dhw-station`);
  const result = await page.evaluate(() => {
    const read = (dhw) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "dhw-dual",
        heatpump: { state_entity: "binary_sensor.compressor", flow_temp: "sensor.hp_flow_temperature" },
        buffer: { top: "sensor.buffer_top", bottom: "sensor.buffer_bottom" },
        dhw,
        circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
      });
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      const root = card.shadowRoot;
      const panel = root.querySelector('.hpfc-dhw[data-part="dhw"]');
      const exchanger = root.querySelector(".hpfc-nodes > .hpfc-exchanger");
      const out = {
        exchanger: Boolean(exchanger),
        // the buffer tank, and with a hot-water tank of its own that one too
        tanks: root.querySelectorAll(".hpfc-nodes > .hpfc-tank:not(.hpfc-exchanger)").length,
        plates: root.querySelectorAll(".hpfc-exchanger .hpfc-plate").length,
        pills: root.querySelectorAll(".hpfc-exchanger .hpfc-tank-pill").length,
        bubbles: root.querySelectorAll(".hpfc-exchanger .hpfc-bubbles").length,
        width: exchanger ? exchanger.querySelector(".hpfc-tank-fill").getBBox().width : null,
        lit: Boolean(exchanger && exchanger.querySelector(".hpfc-plates.hpfc-on")),
        readouts: [...panel.querySelectorAll(".hpfc-readout .hpfc-label")].map((node) => node.textContent),
        lanes: Boolean(root.querySelector('.hpfc-pipe-group[data-part="flow-dhw"]')),
      };
      card.remove();
      return out;
    };
    const temp = {
      temp: "sensor.dhw_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
    };
    return {
      station: read({ ...temp, type: "station" }),
      withLayers: read({ ...temp, top: "sensor.dhw_top_temperature", bottom: "sensor.dhw_bottom_temperature", type: "station" }),
      tank: read(temp),
      fromHeatpump: read({ ...temp, type: "station", source: "heatpump" }),
    };
  });

  // A plate heat exchanger takes the tank's place: the tank's width, its
  // temperature colour, no pills and no shimmer - the plates light up instead
  // while the station works.
  const { station } = result;
  assert.equal(station.exchanger, true);
  assert.equal(station.tanks, 1, "only the buffer is a tank now");
  assert.ok(station.plates >= 4, "a stack of plates");
  assert.equal(station.pills, 0);
  assert.equal(station.bubbles, 0);
  assert.equal(station.width, 46);
  assert.equal(station.lit, true, "the pump runs, the plates light up");
  assert.deepEqual(station.readouts, ["Now", "Target", "Pump"]);
  // Layer sensors have no strata to sit in: they become readouts, ahead of
  // the usual ones - as many as the column has room for, as in any panel.
  assert.deepEqual(result.withLayers.readouts, ["Top", "Bottom", "Now"]);
  assert.equal(result.withLayers.pills, 0);
  assert.equal(result.withLayers.width, 46);
  // A hot-water tank of its own is still the rule.
  assert.equal(result.tank.exchanger, false);
  assert.equal(result.tank.tanks, 2);
  // And the source is independent of the tank: no tank, straight from the heat pump.
  assert.equal(result.fromHeatpump.exchanger, true);
  assert.equal(result.fromHeatpump.lanes, true);
  assert.deepEqual(pageErrors, []);
});

test("the editor offers how the hot water is made and keeps a station (#64)", async () => {
  await page.goto(`${previewUrl}?layout=dhw-station`);
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dhw-dual",
      dhw: { temp: "sensor.dhw_temperature", type: "station" },
    };
    editor.setConfig(config);
    editor.hass = window.makeHass("de");
    const data = editor._toData(config);
    const row = editor
      ._schema(data, editor._texts)
      .find((section) => section.name === "dhw")
      .schema.find((section) => section.name === "type");
    const plain = editor._toData({ ...config, dhw: { temp: "sensor.dhw_temperature" } });
    return {
      data: data.dhw.type,
      roundTrip: editor._toConfig(data).dhw,
      label: row.label,
      options: row.selector.select.options.map((option) => option.label),
      plainData: plain.dhw.type,
      plain: "type" in editor._toConfig(plain).dhw,
    };
  });
  assert.equal(result.data, "station");
  assert.equal(result.roundTrip.type, "station");
  assert.equal(result.roundTrip.temp, "sensor.dhw_temperature");
  assert.equal(result.label, "Warmwasserbereitung");
  assert.deepEqual(result.options, [
    "Speicher",
    "Frischwasserstation, ohne Speicher",
    "Ein Tank im Kombispeicher",
  ]);
  assert.equal(result.plainData, "tank", "a tank is the default");
  assert.equal(result.plain, false, "and it is not written down");
});

/** One mounted combined-storage card, with the zones, pipes and pills read. */
const MOUNT_COMBINED_CARD = (config, layout) => {
  const card = document.createElement("heatpump-flow-card");
  card.setConfig({ ...config, layout: layout || config.layout });
  document.body.appendChild(card);
  card.hass = window.makeHass("en");
  const root = card.shadowRoot;
  const box = (node) => {
    const b = node.getBBox();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  };
  const pipe = (part) => {
    const group = root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
    if (!group) return null;
    const path = group.querySelector(".hpfc-pipe");
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    return { start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } };
  };
  const tank = root.querySelector(".hpfc-nodes > .hpfc-combined");
  const panel = root.querySelector('.hpfc-dhw[data-part="dhw"]');
  const out = { combined: Boolean(tank && panel) };
  if (out.combined) {
    const line = box(tank.querySelector(".hpfc-zone-line"));
    const pills = [...tank.querySelectorAll(".hpfc-tank-pill")].map((pill) => box(pill.querySelector("rect")));
    Object.assign(out, {
      zones: [...tank.querySelectorAll(".hpfc-zone-label")].map((node) => node.textContent),
      line: line.y,
      fill: box(tank.querySelector(".hpfc-tank-fill")),
      pillsAbove: pills.filter((pill) => pill.y + pill.h / 2 < line.y).length,
      pillsBelow: pills.filter((pill) => pill.y + pill.h / 2 > line.y).length,
      otherTanks: root.querySelectorAll(".hpfc-nodes > .hpfc-tank:not(.hpfc-combined)").length,
      exchanger: Boolean(root.querySelector(".hpfc-nodes > .hpfc-exchanger")),
      innerTank: Boolean(tank.querySelector(".hpfc-inner-tank")),
      tap: Boolean(panel.querySelector(".hpfc-tap")),
      panel: box(panel.querySelector(".hpfc-panel")),
      flowDhw: pipe("flow-dhw"),
      returnDhw: pipe("return-dhw"),
      trunk: pipe("flow-trunk"),
      hp: box(root.querySelector(".hpfc-heatpump .hpfc-panel")),
      readouts: [...panel.querySelectorAll(".hpfc-readout .hpfc-label")].map((node) => node.textContent),
    });
  }
  return { out, dispose: () => card.remove() };
};
const MOUNT_COMBINED_CARD_SOURCE = `(${MOUNT_COMBINED_CARD})`;

test("a combined storage is one tank with the hot water in its top zone (#64)", async () => {
  await page.goto(`${previewUrl}?layout=combined-storage`);
  const result = await page.evaluate((mount) => {
    const mountCombinedCard = (0, eval)(mount);
    const preview = window.previewConfigs["combined-storage"];
    const read = (patch) => {
      const view = mountCombinedCard({ ...preview, ...patch });
      const out = view.out;
      view.dispose();
      return out;
    };
    return {
      combined: read({}),
      station: read({ dhw: { ...preview.dhw, type: "station", top: undefined, bottom: undefined } }),
      circulation: read({ dhw: { ...preview.dhw, circulation: "binary_sensor.dhw_circulation_pump" } }),
      innerTank: read({ dhw: { ...preview.dhw, type: "tank_in_tank" } }),
      narrow: mountRead(mountCombinedCard, preview, "narrow"),
      plain: read({ buffer: { ...preview.buffer, combined: undefined } }),
      withoutHotWater: read({ dhw: false }),
    };

    function mountRead(mountCard, config, layout) {
      const view = mountCard(config, layout);
      const out = view.out;
      view.dispose();
      return out;
    }
  }, MOUNT_COMBINED_CARD_SOURCE);

  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const { combined } = result;
  const topZoneBottom = combined.line;
  // One outline, two zones: the hot water on top, named by the hot-water
  // section, the heating water below; the pills of each in its zone.
  assert.deepEqual(combined.zones, ["Hot water", "Heating"]);
  assert.ok(combined.line > combined.fill.y && combined.line < combined.fill.y + combined.fill.h);
  assert.equal(combined.pillsAbove, 2, "two hot-water layers in the top zone");
  assert.equal(combined.pillsBelow, 3, "three heating layers below the line");
  assert.equal(combined.otherTanks, 0, "no second tank: the hot water is in this one");
  assert.equal(combined.exchanger, false);
  assert.equal(combined.innerTank, false, "a coil or layer zone has no inner tank");
  assert.equal(combined.tap, true, "the panel shows the tap that empties the zone");
  assert.deepEqual(combined.readouts, ["Now", "Target", "Pump"], "the layers sit in the tank, not in the panel");
  // One pipe from the zone to the panel; the panel leads the column.
  near(combined.flowDhw.start.x, combined.fill.x + combined.fill.w, "the pipe leaves the tank's right edge");
  assert.ok(combined.flowDhw.start.y < topZoneBottom, "out of the hot-water zone");
  near(combined.flowDhw.end.y, combined.panel.y + 40, "into the panel's inlet");
  assert.equal(combined.flowDhw.end.x, combined.panel.x);
  assert.equal(combined.returnDhw, null, "drinking water is no loop");
  assert.equal(combined.panel.y, 14, "the hot-water panel sits at the very top");
  // The distributor leaves the tank from the heating zone, below the line.
  assert.ok(combined.trunk.start.y > topZoneBottom, "the circuits draw from below the line");
  near(combined.trunk.start.x, combined.fill.x + combined.fill.w);
  // The heat pump is centred beside the taller tank.
  assert.ok(combined.hp.y > 14);

  // A station on the storage keeps its exchanger and gets its loop back.
  assert.equal(result.station.exchanger, true);
  assert.equal(result.station.tap, false);
  assert.ok(result.station.returnDhw, "the station's return");
  near(result.station.returnDhw.end.x, result.station.fill.x + result.station.fill.w);
  assert.ok(result.station.returnDhw.end.y < result.station.line, "back into the top zone");
  // And a hot-water circulation is a loop as well.
  assert.ok(result.circulation.returnDhw, "the circulation's return");
  // The drinking water in an inner tank: outlined in the zone, the same panel.
  assert.equal(result.innerTank.innerTank, true);
  assert.equal(result.innerTank.tap, true);
  assert.equal(result.innerTank.pillsAbove, 2, "the pills sit inside the inner tank");

  // One column: the panel above the plant, the pipe rising from the zone.
  const narrow = result.narrow;
  assert.ok(narrow.panel.y + narrow.panel.h < narrow.hp.y, "the panel sits above the plant");
  near(narrow.flowDhw.end.y, narrow.panel.y + narrow.panel.h, "into the panel's bottom edge");
  assert.ok(narrow.flowDhw.start.y < narrow.line, "from the hot-water zone");
  assert.equal(narrow.returnDhw, null, "one pipe in the narrow strip beside the tank");

  // Without the switch it is a buffer and a tank as before; without hot
  // water there is no zone to describe.
  for (const key of ["plain", "withoutHotWater"]) {
    assert.equal(result[key].combined, false, key);
  }
  assert.deepEqual(pageErrors, []);
});

test("the editor offers the combined storage and keeps it (#64)", async () => {
  await page.goto(`${previewUrl}?layout=combined-storage`);
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dhw-dual",
      buffer: { top: "sensor.buffer_top", combined: true },
      dhw: { temp: "sensor.dhw_temperature" },
    };
    editor.setConfig(config);
    editor.hass = window.makeHass("de");
    const data = editor._toData(config);
    const row = editor
      ._schema(data, editor._texts)
      .find((section) => section.name === "buffer")
      .schema.find((section) => section.name === "combined");
    const plain = editor._toData({ ...config, buffer: { top: "sensor.buffer_top" } });
    return {
      data: data.buffer.combined,
      roundTrip: editor._toConfig(data).buffer,
      label: row.label,
      selector: row.selector,
      plainData: plain.buffer.combined,
      plain: "combined" in editor._toConfig(plain).buffer,
    };
  });
  assert.equal(result.data, true);
  assert.equal(result.roundTrip.combined, true);
  assert.equal(result.roundTrip.top, "sensor.buffer_top");
  assert.equal(result.label, "Kombispeicher");
  assert.deepEqual(result.selector, { boolean: {} });
  assert.equal(result.plainData, false, "a buffer is the default");
  assert.equal(result.plain, false, "and it is not written down");
});

test("a hydraulic separator is a slim vessel without layers, between the loops (#64)", async () => {
  await page.goto(`${previewUrl}?layout=hydraulic-separator`);
  const result = await page.evaluate(() => {
    const read = (patch, layout, states) => {
      const card = document.createElement("heatpump-flow-card");
      const preview = window.previewConfigs["hydraulic-separator"];
      card.setConfig({ ...preview, ...patch, ...(layout ? { layout } : {}) });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      card.hass = states ? { ...hass, states: { ...hass.states, ...states } } : hass;
      const root = card.shadowRoot;
      const bb = (node) => {
        const b = node.getBBox();
        return { x: b.x, y: b.y, w: b.width, h: b.height };
      };
      const pipe = (part) => {
        const group = root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
        const path = group.querySelector(".hpfc-pipe");
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        return { start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } };
      };
      // the vessel is the tank with a title; the hot water's has none
      const tank = [...root.querySelectorAll(".hpfc-nodes > .hpfc-tank")].find((node) =>
        node.querySelector(".hpfc-title")
      );
      const title = tank.querySelector(".hpfc-title").textContent;
      const body = bb(tank.querySelector(".hpfc-tank-fill"));
      const unparted = [...root.querySelectorAll(".hpfc-pipe-group:not([data-part])")].map((group) => {
        const path = group.querySelector(".hpfc-pipe");
        const start = path.getPointAtLength(0);
        const end = path.getPointAtLength(path.getTotalLength());
        return { start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } };
      });
      const out = {
        title,
        body,
        pills: tank.querySelectorAll(".hpfc-tank-pill").length,
        bubbles: tank.querySelectorAll(".hpfc-bubbles").length,
        toTank: unparted[0],
        fromTank: unparted[1],
        trunk: pipe("flow-trunk"),
        trunkReturn: pipe("return-trunk"),
        valve: Boolean(root.querySelector(".hpfc-diverter")),
        valveNeedle: root.querySelector(".hpfc-diverter-needle")
          ? {
              known: root.querySelector(".hpfc-diverter-needle").classList.contains("hpfc-known"),
              turn: root.querySelector(".hpfc-diverter-needle").style.transform,
            }
          : null,
        defrost: [...root.querySelectorAll(".hpfc-status-chip text")].map((node) => node.textContent),
        flowDhw: pipe("flow-dhw"),
      };
      card.remove();
      return out;
    };
    const preview = window.previewConfigs["hydraulic-separator"];
    return {
      separator: read({}),
      narrow: read({}, "narrow"),
      heating: read({ dhw: { ...preview.dhw, changeover_valve: "sensor.hp_status_heating" } }),
      wordless: read(
        { dhw: { ...preview.dhw, changeover_valve: "sensor.hp_active_mode" } },
        undefined,
        { "sensor.hp_active_mode": { state: "pending", attributes: {} } }
      ),
      noValve: read({ dhw: { ...preview.dhw, changeover_valve: undefined } }),
      buffer: read({ buffer: {} }),
    };
  });

  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const { separator } = result;
  // A slim vessel in the buffer's column, named for what it is, without
  // layers or shimmer - and everything that connects to it at its edges.
  assert.equal(separator.title, "Hydraulic separator");
  assert.equal(separator.body.w, 44);
  assert.equal(separator.pills, 0);
  assert.equal(separator.bubbles, 0);
  near(separator.toTank.end.x, separator.body.x, "the heat pump's flow enters the vessel's left edge");
  near(separator.fromTank.start.x, separator.body.x, "and its return leaves it there");
  near(separator.trunk.start.x, separator.body.x + separator.body.w, "the distributor leaves its right edge");
  near(separator.trunkReturn.end.x, separator.body.x + separator.body.w);
  // The valve on the hot water's lane: heating points it back to the buffer,
  // hot water towards the tank, a wordless valve leaves it at rest.
  assert.equal(separator.valve, true);
  assert.equal(separator.valveNeedle.known, true);
  assert.equal(separator.valveNeedle.turn, "", "hot water: along the lane to the tank");
  assert.equal(result.heating.valveNeedle.turn, "rotate(90deg)", "heating: back towards the buffer");
  assert.equal(result.wordless.valveNeedle.known, false, "a word the card does not know hides the needle");
  assert.ok(result.narrow.valve, "upright on the rising pipe in one column");
  assert.equal(result.noValve.valve, true, "the symbol is drawn without a valve too");
  assert.equal(result.noValve.valveNeedle.known, false);
  // The defrost countdown says its unit when the controller gives a bare count.
  assert.deepEqual(separator.defrost, ["Defrost in: 38 min"]);
  // A buffer in its place is a buffer.
  assert.notEqual(result.buffer.title, "Hydraulic separator");
  assert.equal(result.buffer.pills > 0, true);
  assert.equal(result.buffer.bubbles > 0, true);
  assert.deepEqual(pageErrors, []);
});

test("the editor offers the hydraulic separator and the defrost countdown (#64)", async () => {
  await page.goto(`${previewUrl}?layout=hydraulic-separator`);
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "dhw-dual",
      heatpump: { defrost_in: "sensor.hp_defrost_in" },
      buffer: { separator: true },
    };
    editor.setConfig(config);
    editor.hass = window.makeHass("de");
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const buffer = schema.find((section) => section.name === "buffer");
    const names = (section) =>
      section.schema.flatMap((row) => (row.type === "grid" ? row.schema.map((f) => f.name) : [row.name]));
    const row = buffer.schema.find((section) => section.name === "separator");
    const plain = editor._toData({ ...config, buffer: {}, heatpump: {} });
    return {
      data: data.buffer.separator,
      roundTrip: editor._toConfig(data),
      label: row.label,
      hpFields: names(schema.find((section) => section.name === "heatpump")),
      plainData: plain.buffer.separator,
      plain: "separator" in editor._toConfig(plain).buffer,
    };
  });
  assert.equal(result.data, true);
  assert.equal(result.roundTrip.buffer.separator, true);
  assert.equal(result.roundTrip.heatpump.defrost_in, "sensor.hp_defrost_in");
  assert.equal(result.label, "Hydraulikweiche");
  assert.ok(result.hpFields.includes("defrost_in"), "the heat pump editor is missing defrost_in");
  assert.equal(result.plainData, false);
  assert.equal(result.plain, false);
});

test("the last 24 hours are kept minute by minute and drawn under the plant", async () => {
  await page.goto(`${previewUrl}?layout=timeline`);
  const result = await page.evaluate(() => {
    localStorage.clear();
    const base = {
      type: "custom:heatpump-flow-card",
      layout: "single",
      heatpump: { state_entity: "binary_sensor.compressor", status: "sensor.hp_status" },
      buffer: { top: "sensor.buffer_top" },
      circuits: [{ type: "radiator", pump: "binary_sensor.circuit_a_pump" }],
    };
    const mount = (config) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(config);
      document.body.appendChild(card);
      card.hass = window.makeHass("en");
      return card;
    };
    const push = (card, status, on) => {
      const hass = window.makeHass("en");
      hass.states = {
        ...hass.states,
        "sensor.hp_status": { state: status, attributes: {} },
        "binary_sensor.compressor": { state: on ? "on" : "off", attributes: {} },
      };
      card.hass = hass;
    };
    const strip = (card) => {
      const root = card.shadowRoot;
      return {
        present: Boolean(root.querySelector(".hpfc-timeline")),
        runs: [...root.querySelectorAll(".hpfc-tl-cell")].map((cell) =>
          [...cell.classList].find((name) => /^hpfc-tl-(heat|water|defrost|cool|idle)$/.test(name)).slice(8)
        ),
        legend: [...root.querySelectorAll(".hpfc-tl-item")]
          .filter((item) => item.style.display !== "none")
          .map((item) => item.querySelector("text").textContent),
        hours: [...root.querySelectorAll(".hpfc-tl-label")].map((node) => node.textContent).slice(0, 5),
        bottom: Number(root.querySelector("svg").getAttribute("viewBox").split(" ")[3]),
      };
    };

    // Off by default: nothing is kept and nothing is drawn.
    const plain = mount(base);
    const off = { strip: strip(plain).present, record: plain._timeline, stored: localStorage.length };
    plain.remove();

    // The record follows the plant: a minute of heating, two of hot water,
    // then standby - with the clock held still where the tests want it.
    let now = 1798200000000;
    window.__hpfcSparkNow = () => now;
    const card = mount({ ...base, timeline: true });
    push(card, "heating", true);
    const first = { ...card._timeline };
    now += 2 * 60000;
    push(card, "hotwater", true);
    const second = { ...card._timeline };
    now += 60000;
    push(card, "standby", false);
    const third = { ...card._timeline };
    // a push that changes nothing within the minute adds nothing
    push(card, "standby", false);
    const sampled = card._timeline.cells;
    const fresh = strip(card);
    const stored = localStorage.getItem(card._timelineKey);
    card.remove();
    window.__hpfcSparkNow = undefined;

    // A new card with the same plant finds the record; one that reads other
    // entities starts its own. Read before the first push, which would fold
    // the minutes since into it.
    const again = document.createElement("heatpump-flow-card");
    again.setConfig({ ...base, timeline: true });
    const reloaded = { ...again._timeline };
    const other = document.createElement("heatpump-flow-card");
    other.setConfig({
      ...base,
      timeline: true,
      heatpump: { ...base.heatpump, power: "sensor.hp_power" },
    });
    const elsewhere = other._timeline;

    // The demo's day, seeded the way a watched plant would have kept it.
    const preview = window.previewConfigs.timeline;
    window.heatpumpFlowCardSeedTimeline(preview, window.demoTimelinePattern());
    const demo = mount(preview);
    const demoStrip = strip(demo);
    demo.remove();
    return { off, first, second, third, sampled, fresh, stored, reloaded, elsewhere, demoStrip };
  });

  assert.equal(result.off.strip, false, "nothing is drawn unless asked");
  assert.equal(result.off.record, null);
  assert.equal(result.off.stored, 0, "and nothing is kept");
  // One character a minute, the state of the plant.
  const minute = 1798200000000 / 60000;
  assert.deepEqual(result.first, { start: minute, cells: "h" });
  assert.deepEqual(result.second, { start: minute, cells: "hhw" }, "a minute without a push keeps the state");
  assert.deepEqual(result.third, { start: minute, cells: "hhwi" });
  assert.equal(result.sampled, "hhwi", "a push within the minute changes nothing");
  assert.deepEqual(result.fresh.runs, ["heat", "heat", "water", "idle"]);
  assert.deepEqual(result.fresh.legend, ["Heating 0:02", "Hot water 0:01", "Standby 0:01"]);
  assert.match(result.stored, /"cells":"hhwi"/);
  assert.deepEqual(result.reloaded, result.third, "the record survives the card");
  assert.equal(result.elsewhere, null, "another plant has another record");
  // The demo's day: every state in its colour, and the hours under it.
  assert.deepEqual([...new Set(result.demoStrip.runs)], ["heat", "defrost", "water", "idle", "cool"]);
  assert.deepEqual(result.demoStrip.legend, [
    "Heating 11:57",
    "Hot water 1:33",
    "Defrost 0:26",
    "Cooling 3:20",
    "Standby 6:44",
  ]);
  assert.equal(result.demoStrip.hours[0], "now", "the record ends at the right edge");
  assert.match(result.demoStrip.hours[4], /^\d\d$/, "and begins a day back, at a wall-clock hour");
  assert.deepEqual(pageErrors, []);
});

test("the editor offers the last 24 hours and keeps the switch", async () => {
  await page.goto(`${previewUrl}?layout=timeline`);
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    const config = { type: "custom:heatpump-flow-card", layout: "dual", timeline: true };
    editor.setConfig(config);
    editor.hass = window.makeHass("de");
    const data = editor._toData(config);
    const names = editor
      ._schema(data, editor._texts)
      .flatMap((row) => (row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]));
    const plain = editor._toConfig(editor._toData({ type: "custom:heatpump-flow-card", layout: "dual" }));
    return {
      data: data.timeline,
      roundTrip: editor._toConfig(data).timeline,
      names,
      plain: "timeline" in plain,
    };
  });
  assert.equal(result.data, true);
  assert.equal(result.roundTrip, true);
  assert.ok(result.names.includes("timeline"), "the editor is missing the timeline switch");
  assert.equal(result.plain, false, "off is not written down");
});

/** An instance the way the IDM heat pump integration names its entities. */
const IDM_STATES = {
  "select.navigator_system_mode": { state: "Automatic", attributes: {} },
  "sensor.navigator_active_mode": { state: "heating", attributes: {} },
  "binary_sensor.navigator_kompressor": { state: "on", attributes: {} },
  "sensor.navigator_current_heating_power": { state: "2140", attributes: { unit_of_measurement: "W" } },
  "sensor.navigator_calculated_cop": { state: "4.3", attributes: {} },
  "sensor.navigator_compressor_status_1": { state: "72", attributes: { unit_of_measurement: "%" } },
  "sensor.navigator_hp_flow_temperature": { state: "38.4", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_hp_return_temperature": { state: "32.1", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_outdoor_temperature": { state: "-2.5", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_storage_tank_temperature": { state: "46.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_cold_storage_temperature": { state: "28.6", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_dhw_temp_top": { state: "54.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_dhw_temp_bottom": { state: "47.9", attributes: { unit_of_measurement: "°C" } },
  "number.navigator_dhw_setpoint": { state: "55", attributes: { unit_of_measurement: "°C" } },
  "water_heater.navigator": { state: "heat_pump", attributes: { current_temperature: 52.4, temperature: 55 } },
  "binary_sensor.navigator_circulation_pump_status": { state: "on", attributes: {} },
  "climate.navigator_circuit_a": { state: "heat", attributes: { current_temperature: 21.6, temperature: 21.5 } },
  "select.navigator_circuit_a_mode": { state: "Normal", attributes: {} },
  "sensor.navigator_circuit_a_flow_temp": { state: "42.0", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_circuit_a_room_temp": { state: "21.6", attributes: { unit_of_measurement: "°C" } },
  "number.navigator_circuit_a_room_setpoint_heat_normal": { state: "21.5", attributes: {} },
  "climate.navigator_circuit_b": { state: "heat", attributes: { current_temperature: 23.4, temperature: 23 } },
  "sensor.navigator_circuit_b_flow_temp": { state: "29.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.navigator_pv_surplus": { state: "1230", attributes: { unit_of_measurement: "W" } },
  "binary_sensor.navigator_hp_sum_alarm": { state: "unavailable", attributes: {} },
};

test("a preset wires a card up from what its integration publishes", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate((states) => {
    const mount = (config, hass) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(config);
      card.hass = hass;
      document.body.appendChild(card);
      return card;
    };
    const hass = window.makeHass("de");
    hass.states = { ...hass.states, ...states };
    const plain = mount({ type: "custom:heatpump-flow-card", preset: "idm" }, hass);
    const config = plain._config;
    const drawn = {
      circuits: plain.shadowRoot.querySelectorAll(".hpfc-circuit").length,
      dhw: Boolean(plain.shadowRoot.querySelector(".hpfc-dhw")),
      hpMode: plain.shadowRoot.querySelector(".hpfc-heatpump .hpfc-chip text").textContent,
      error: Boolean(plain.shadowRoot.querySelector(".hpfc-error")),
    };
    const report = plain.diagnosticReport();
    plain.remove();
    // What the YAML says wins, field by field, and a layout keeps its say.
    const over = mount(
      {
        type: "custom:heatpump-flow-card",
        preset: "idm",
        layout: "single",
        heatpump: { name: "My Navigator", outside_temp: "sensor.my_outside" },
        dhw: false,
      },
      hass
    );
    const overConfig = over._config;
    over.remove();
    // The German words of the controller name the same plant.
    const german = mount({ type: "custom:heatpump-flow-card", preset: "idm" }, {
      ...hass,
      states: {
        ...window.makeHass("de").states,
        "select.wp_systembetriebsart": { state: "Automatic", attributes: {} },
        "sensor.wp_aussentemperatur": { state: "-2.5", attributes: { unit_of_measurement: "°C" } },
        "sensor.wp_leistung": { state: "2140", attributes: { unit_of_measurement: "W" } },
        "sensor.wp_vorlauftemperatur_warmesenke_b125": { state: "41.3", attributes: { unit_of_measurement: "°C" } },
        "sensor.wp_vorlauftemperatur_zwischenkreis_web": { state: "43.8", attributes: { unit_of_measurement: "°C" } },
        "sensor.wp_speichersensor_s1_oben": { state: "46.8", attributes: { unit_of_measurement: "°C" } },
        "binary_sensor.wp_heizkreispumpe_hk_a": { state: "on", attributes: {} },
        "sensor.wp_vorlauftemperatur_hk_a": { state: "42.0", attributes: { unit_of_measurement: "°C" } },
        "sensor.wp_mischer_hk_a": { state: "64", attributes: { unit_of_measurement: "%" } },
      },
    });
    const germanConfig = german._config;
    german.remove();
    return { config, drawn, report, overConfig, germanConfig };
  }, IDM_STATES);

  const { config } = result;
  // The device name does not matter: every field finds its entity by what
  // the integration calls it, and a circuit is made per letter it addresses.
  assert.equal(config.heatpump.mode.entity, "select.navigator_system_mode");
  assert.equal(config.heatpump.state_entity.entity, "binary_sensor.navigator_kompressor");
  assert.equal(config.heatpump.power.entity, "sensor.navigator_current_heating_power");
  assert.equal(config.heatpump.outside_temp.entity, "sensor.navigator_outdoor_temperature");
  assert.equal(config.buffer.top.entity, "sensor.navigator_storage_tank_temperature");
  assert.equal(config.dhw.entity, "water_heater.navigator");
  assert.equal(config.dhw.target_temp.entity, "number.navigator_dhw_setpoint");
  assert.equal(config.dhw.top.entity, config.dhw.temp.entity, "one probe, two words for it");
  assert.equal(config.pv.power.entity, "sensor.navigator_pv_surplus");
  assert.equal(config.circuits.length, 2, "circuit A and B, each with something of its own");
  assert.equal(config.circuits[0].pump, undefined, "what the integration does not publish stays empty");
  assert.equal(config.circuits[0].flow_temp.entity, "sensor.navigator_circuit_a_flow_temp");
  assert.equal(config.circuits[1].flow_temp.entity, "sensor.navigator_circuit_b_flow_temp");
  // The card draws from it like from YAML.
  assert.deepEqual(result.drawn, { circuits: 2, dhw: true, hpMode: "Heizen", error: false });
  // What the YAML says wins, and a section switched off stays off.
  assert.equal(result.overConfig.heatpump.name, "My Navigator");
  assert.equal(result.overConfig.heatpump.outside_temp.entity, "sensor.my_outside");
  assert.equal(result.overConfig.heatpump.power.entity, "sensor.navigator_current_heating_power");
  assert.equal(result.overConfig.dhw, null, "a section switched off stays off, whatever the preset finds");
  assert.equal(result.overConfig.layout, "single");
  assert.equal(result.overConfig.circuits.length, 2, "the preset's circuits stand where the YAML names none");
  // The controller's own German words name the same plant.
  const german = result.germanConfig;
  assert.equal(german.heatpump.mode.entity, "select.wp_systembetriebsart");
  assert.equal(german.heatpump.outside_temp.entity, "sensor.wp_aussentemperatur");
  assert.equal(german.heatpump.intermediate_flow_temp.entity, "sensor.wp_vorlauftemperatur_zwischenkreis_web");
  assert.equal(german.circuits.length, 1);
  assert.equal(german.circuits[0].pump.entity, "binary_sensor.wp_heizkreispumpe_hk_a");
  assert.equal(german.circuits[0].valve.entity, "sensor.wp_mischer_hk_a");
  // The report names every entity with what it says, and what is wrong.
  const report = result.report;
  assert.match(report, /^heatpump-flow-card v[\d.]+ - diagnostic report\n/);
  assert.match(report, /Layout: dual/);
  assert.match(report, /power: sensor\.navigator_current_heating_power \(2140 W\)/);
  assert.match(report, /Problems \(1\):\n  - heatpump\.alarm: binary_sensor\.navigator_hp_sum_alarm \(unavailable\)/);
  // The cold storage is the cooling buffer's (#74), not the heating storage's bottom.
  assert.equal(config.cooling_buffer.top.entity, "sensor.navigator_cold_storage_temperature");
  assert.equal(config.buffer.bottom, undefined);
  assert.deepEqual(pageErrors, []);
});

// What the IDM integration publishes today (#74): the heat pump's device
// named in the controller's German words, one heating circuit on it, a second
// on a device of its own in the integration's English ones - and a cold
// storage with its valve and pump. Entity ids only; the values are a heating
// day with the heat pump cooling into the buffer.
const IDM_CURRENT_STATES = {
  "select.alm6_15_systembetriebsart": { state: "automatic", attributes: {} },
  "sensor.alm6_15_warmepumpen_betriebsart": { state: "Cooling", attributes: {} },
  "binary_sensor.alm6_15_verdichter_1": { state: "on", attributes: {} },
  "sensor.alm6_15_elektrische_leistungsaufnahme_warmepumpe": { state: "1.35", attributes: { unit_of_measurement: "kW" } },
  "sensor.alm6_15_thermische_leistung_durchflusssensor": { state: "3.2", attributes: { unit_of_measurement: "kW" } },
  "sensor.alm6_15_thermische_momentanleistung": { state: "3.4", attributes: { unit_of_measurement: "kW" } },
  "sensor.alm6_15_advisor_anforderungsgrund": { state: "Netzbetrieb", attributes: {} },
  "sensor.alm6_15_jahresarbeitszahl_cop_momentan": { state: "2.37", attributes: {} },
  "sensor.alm6_15_warmepumpen_vorlauftemperatur": { state: "16.2", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_warmepumpen_rucklauftemperatur": { state: "19.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_vorlauftemperatur_zwischenkreis_web": { state: "unavailable", attributes: {} },
  "sensor.alm6_15_rucklauftemperatur_zwischenkreis_web": { state: "unavailable", attributes: {} },
  "sensor.alm6_15_aussentemperatur": { state: "31.0", attributes: { unit_of_measurement: "°C" } },
  "binary_sensor.alm6_15_zweiter_warmeerzeuger_web": { state: "off", attributes: {} },
  "sensor.alm6_15_e_heizstab_leistung": { state: "0.0", attributes: { unit_of_measurement: "kW" } },
  "binary_sensor.alm6_15_summenstorung": { state: "off", attributes: {} },
  "sensor.alm6_15_interne_meldung": { state: "000 - Keine Meldung", attributes: {} },
  "sensor.alm6_15_smart_grid_status": { state: "Yellow", attributes: {} },
  "sensor.alm6_15_warmepumpentakte_heute": { state: "7", attributes: {} },
  "sensor.alm6_15_abtauvorgange_heute": { state: "0", attributes: {} },
  "sensor.alm6_15_durchfluss_warmesenke_b2": { state: "24.5", attributes: { unit_of_measurement: "L/min" } },
  "sensor.alm6_15_heissgastemperatur_web": { state: "64.2", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_warmespeichertemperatur": { state: "47.4", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_trinkwassererwarmer_oben": { state: "48.0", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_trinkwassererwarmer_unten": { state: "48.2", attributes: { unit_of_measurement: "°C" } },
  "number.alm6_15_warmwasser_sollwert": { state: "52.0", attributes: { unit_of_measurement: "°C" } },
  "water_heater.alm6_15": { state: "heat_pump", attributes: { current_temperature: 48.0, temperature: 52 } },
  "binary_sensor.alm6_15_warmwasser_zirkulationspumpe_web": { state: "off", attributes: {} },
  "sensor.alm6_15_warmwasserstation_durchfluss_web": { state: "0.0", attributes: { unit_of_measurement: "L/min" } },
  "switch.alm6_15_einmalige_ww_anforderung": { state: "off", attributes: {} },
  "sensor.alm6_15_ventil_heizung_warmwasser_web": { state: "Heizen", attributes: {} },
  "sensor.alm6_15_pv_uberschuss": { state: "0.0", attributes: { unit_of_measurement: "kW" } },
  // the cold storage (#74)
  "sensor.alm6_15_kaltespeichertemperatur": { state: "16.5", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_ventil_heizen_kuhlen_web": { state: "Kühlen", attributes: {} },
  "sensor.alm6_15_isc_kaltespeicherpumpe_m84": { state: "60", attributes: { unit_of_measurement: "%" } },
  // heating circuit A, the controller's words on the heat pump's device
  "select.alm6_15_betriebsart_hk_a": { state: "normal", attributes: {} },
  "sensor.alm6_15_vorlauftemperatur_hk_a": { state: "16.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.alm6_15_raumtemperatur_hk_a": { state: "24.0", attributes: { unit_of_measurement: "°C" } },
  "number.alm6_15_raumsoll_heizen_normal_hk_a": { state: "21.0", attributes: {} },
  "number.alm6_15_heizkurve_hk_a": { state: "0.32", attributes: {} },
  "number.alm6_15_parallelverschiebung_hk_a": { state: "20.0", attributes: {} },
  "binary_sensor.alm6_15_pumpe_heizkreis_a_web": { state: "on", attributes: {} },
  "sensor.alm6_15_mischer_heizkreis_a_web": { state: "Aus", attributes: {} },
  // heating circuit D, on a device of its own in the integration's English words
  "climate.heizkreis_d_heizkreis_d": { state: "heat", attributes: { hvac_action: "idle", current_temperature: 21.3, temperature: 21 } },
  "select.alm6_15_hc_d_mode": { state: "normal", attributes: {} },
  "sensor.heizkreis_d_hc_d_flow_temp": { state: "31.5", attributes: { unit_of_measurement: "°C" } },
  "sensor.heizkreis_d_hc_d_room_temp": { state: "21.3", attributes: { unit_of_measurement: "°C" } },
  "number.alm6_15_hc_d_room_setpoint_heat_normal": { state: "21.0", attributes: {} },
  "number.alm6_15_hc_d_heating_curve": { state: "0.5", attributes: {} },
  "binary_sensor.heizkreis_d_pumpe_heizkreis_d_web": { state: "off", attributes: {} },
  "sensor.heizkreis_d_mischer_heizkreis_d_web": { state: "Aus", attributes: {} },
};

test("IDM auto preset does not infer cold charging from the heating-circuit valve or an undecoded storage register (#74)", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate((base) => {
    const rows = [];
    for (const layout of ["single", "dual"]) for (const [status, compressor, m61, m62, override] of [
      ["Heating", "on", "Kühlen", "0", null],
      ["Heating", "on", "Heizen", "1", null],
      ["Heating", "on", "Kühlen", "65535", null],
      ["Heating", "on", "Kühlen", null, null],
      ["Heating", "on", null, "1", null],
      ["Heating", "on", null, "65535", null],
      ["Hot water", "on", "Kühlen", "1", null],
      ["Cooling", "on", "Heizen", null, null],
      ["Cooling", "off", "Kühlen", "1", null],
      ["Heating", "on", "Heizen", null, "on"],
      ["Cooling", "on", "Kühlen", "1", "off"],
    ]) {
      const hass = window.makeHass("de");
      hass.states = { ...hass.states, ...base,
        "sensor.alm6_15_warmepumpen_betriebsart": {state: status, attributes: {}},
        "binary_sensor.alm6_15_verdichter_1": {state: compressor, attributes: {}},
        "sensor.alm6_15_ventil_heizen_kuhlen_web": {state: m61, attributes: {}},
      };
      if (m61 === null) delete hass.states["sensor.alm6_15_ventil_heizen_kuhlen_web"];
      if (m62 !== null) hass.states["sensor.alm6_15_umschaltventil_speicher_heizen_kuhlen"] = {state: m62, attributes: {}};
      const config = {type: "custom:heatpump-flow-card", preset: "idm", layout};
      if (override !== null) {
        hass.states["binary_sensor.confirmed_storage_routing"] = {state: override, attributes: {}};
        config.cooling_buffer = {charging: "binary_sensor.confirmed_storage_routing"};
      }
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(config);
      card.hass = hass;
      document.body.appendChild(card);
      const root = card.shadowRoot;
      const flow = root.querySelector('.hpfc-pipe-group[data-part="flow-hp-cold"]');
      rows.push({layout, status, compressor, m61, m62, override,
        binding: card._config.cooling_buffer.charging?.entity ?? null,
        cold: flow ? !flow.classList.contains("hpfc-stopped") : null,
      });
      card.remove();
    }
    return rows;
  }, IDM_CURRENT_STATES);
  for (const row of result) {
    const expected = row.override === null ? row.status === "Cooling" && row.compressor === "on" : row.override === "on";
    assert.equal(row.cold, expected, JSON.stringify(row));
    assert.equal(row.binding, row.override === null ? null : "binary_sensor.confirmed_storage_routing", JSON.stringify(row));
  }
  assert.deepEqual(pageErrors, []);
});

test("the IDM preset follows the integration's current names, cooling buffer included (#74)", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate((states) => {
    const mount = (hass) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", preset: "idm" });
      card.hass = hass;
      document.body.appendChild(card);
      return card;
    };
    const hass = window.makeHass("de");
    hass.states = { ...hass.states, ...states };
    const card = mount(hass);
    const config = card._config;
    const root = card.shadowRoot;
    const group = (part) => root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`);
    const flowing = (part) => (group(part) ? !group(part).classList.contains("hpfc-stopped") : null);
    const read = () => ({
      tanks: root.querySelectorAll(".hpfc-nodes > .hpfc-tank").length,
      circuits: root.querySelectorAll(".hpfc-circuit").length,
      dhw: Boolean(root.querySelector(".hpfc-dhw")),
      error: Boolean(root.querySelector(".hpfc-error")),
      hpMode: root.querySelector(".hpfc-heatpump .hpfc-chip text").textContent,
      coldBranch: flowing("flow-hp-cold"),
      coldTank: Boolean(root.querySelector('.hpfc-nodes > .hpfc-tank[data-part="cooling-buffer"].hpfc-cooling')),
    });
    const drawn = read();
    // The heat pump returns to heating while M61 still routes the distribution to cold.
    hass.states = { ...hass.states, "sensor.alm6_15_warmepumpen_betriebsart": { state: "Heating", attributes: {} } };
    card.hass = { ...hass };
    const pumpHeating = read();
    card.remove();
    // Without the cold storage's temperature, its valve and pump alone draw
    // no tank: they may be the controller's for a plant that has none.
    const noTemp = { ...hass, states: { ...hass.states } };
    delete noTemp.states["sensor.alm6_15_kaltespeichertemperatur"];
    const bare = mount(noTemp);
    const withoutTank = {
      cooling: bare._config.cooling_buffer,
      tanks: bare.shadowRoot.querySelectorAll(".hpfc-nodes > .hpfc-tank").length,
    };
    bare.remove();
    return { config, drawn, pumpHeating, withoutTank };
  }, IDM_CURRENT_STATES);

  const { config } = result;
  const entity = (field) => field && field.entity;
  // The heat pump, in the controller's German words.
  assert.equal(entity(config.heatpump.mode), "select.alm6_15_systembetriebsart");
  assert.equal(entity(config.heatpump.status), "sensor.alm6_15_warmepumpen_betriebsart");
  assert.equal(entity(config.heatpump.state_entity), "binary_sensor.alm6_15_verdichter_1");
  assert.equal(entity(config.heatpump.power), "sensor.alm6_15_elektrische_leistungsaufnahme_warmepumpe");
  // the controller's own reading comes before the flow sensor's
  assert.equal(entity(config.heatpump.thermal_power), "sensor.alm6_15_thermische_momentanleistung");
  assert.equal(entity(config.heatpump.cop), "sensor.alm6_15_jahresarbeitszahl_cop_momentan");
  assert.equal(entity(config.heatpump.reason), "sensor.alm6_15_advisor_anforderungsgrund");
  assert.equal(entity(config.heatpump.flow_temp), "sensor.alm6_15_warmepumpen_vorlauftemperatur");
  assert.equal(entity(config.heatpump.return_temp), "sensor.alm6_15_warmepumpen_rucklauftemperatur");
  assert.equal(entity(config.heatpump.outside_temp), "sensor.alm6_15_aussentemperatur");
  assert.equal(entity(config.heatpump.alarm), "binary_sensor.alm6_15_summenstorung");
  assert.equal(entity(config.heatpump.message), "sensor.alm6_15_interne_meldung");
  assert.equal(entity(config.heatpump.cycles_today), "sensor.alm6_15_warmepumpentakte_heute");
  assert.equal(entity(config.heatpump.defrosts_today), "sensor.alm6_15_abtauvorgange_heute");
  assert.equal(entity(config.heatpump.flow_rate), "sensor.alm6_15_durchfluss_warmesenke_b2");
  // The storage, the hot water with its changeover valve, the roof.
  assert.equal(entity(config.buffer.top), "sensor.alm6_15_warmespeichertemperatur");
  assert.equal(config.buffer.bottom, undefined, "the cold storage is not the heating storage's bottom");
  assert.equal(entity(config.dhw.temp), "sensor.alm6_15_trinkwassererwarmer_oben");
  assert.equal(entity(config.dhw.bottom), "sensor.alm6_15_trinkwassererwarmer_unten");
  assert.equal(entity(config.dhw.target_temp), "number.alm6_15_warmwasser_sollwert");
  assert.equal(entity(config.dhw.circulation), "binary_sensor.alm6_15_warmwasser_zirkulationspumpe_web");
  assert.equal(entity(config.dhw.flow_rate), "sensor.alm6_15_warmwasserstation_durchfluss_web");
  assert.equal(entity(config.dhw.boost), "switch.alm6_15_einmalige_ww_anforderung");
  assert.equal(entity(config.dhw.changeover_valve), "sensor.alm6_15_ventil_heizung_warmwasser_web");
  assert.equal(entity(config.pv.power), "sensor.alm6_15_pv_uberschuss");
  // The cooling buffer (#74): its temperature and distribution pump, not unverified primary routing.
  assert.equal(entity(config.cooling_buffer.top), "sensor.alm6_15_kaltespeichertemperatur");
  assert.equal(config.cooling_buffer.charging, undefined);
  assert.equal(entity(config.cooling_buffer.pump), "sensor.alm6_15_isc_kaltespeicherpumpe_m84");
  // Circuit A on the heat pump's device, in German; circuit D on a device of
  // its own, in English.
  assert.equal(config.circuits.length, 2);
  const [a, d] = config.circuits;
  assert.equal(entity(a.mode), "select.alm6_15_betriebsart_hk_a");
  assert.equal(entity(a.flow_temp), "sensor.alm6_15_vorlauftemperatur_hk_a");
  assert.equal(entity(a.room_temp), "sensor.alm6_15_raumtemperatur_hk_a");
  assert.equal(entity(a.target_temp), "number.alm6_15_raumsoll_heizen_normal_hk_a");
  assert.equal(entity(a.pump), "binary_sensor.alm6_15_pumpe_heizkreis_a_web");
  assert.equal(entity(a.valve), "sensor.alm6_15_mischer_heizkreis_a_web");
  assert.equal(entity(a.heat_curve_slope), "number.alm6_15_heizkurve_hk_a");
  assert.equal(entity(a.heat_curve_offset), "number.alm6_15_parallelverschiebung_hk_a");
  // a section's `entity` is the plain id
  assert.equal(d.entity, "climate.heizkreis_d_heizkreis_d");
  assert.equal(entity(d.mode), "select.alm6_15_hc_d_mode");
  assert.equal(entity(d.flow_temp), "sensor.heizkreis_d_hc_d_flow_temp");
  assert.equal(entity(d.room_temp), "sensor.heizkreis_d_hc_d_room_temp");
  assert.equal(entity(d.target_temp), "number.alm6_15_hc_d_room_setpoint_heat_normal");
  assert.equal(entity(d.pump), "binary_sensor.heizkreis_d_pumpe_heizkreis_d_web");
  assert.equal(entity(d.valve), "sensor.heizkreis_d_mischer_heizkreis_d_web");
  assert.equal(entity(d.heat_curve_slope), "number.alm6_15_hc_d_heating_curve");
  // The card draws it all: the storage, the hot water and the cold buffer as
  // three tanks, two circuits, no error - actual cooling status and compressor
  // feedback charge the cold buffer.
  assert.deepEqual(result.drawn, {
    tanks: 3,
    circuits: 2,
    dhw: true,
    error: false,
    hpMode: "Kühlen",
    coldBranch: true,
    coldTank: true,
  });
  // Actual heating does not charge the cold buffer even if M61 is on cooling.
  assert.equal(result.pumpHeating.coldBranch, false);
  assert.equal(result.pumpHeating.coldTank, false);
  // A plant with the valve and pump but no cold storage drawn: no second tank.
  assert.equal(result.withoutTank.cooling || null, null);
  assert.equal(result.withoutTank.tanks, 2);
  assert.deepEqual(pageErrors, []);
});

test("the editor fills a preset once chosen and saves plain entities", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate((states) => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.hass = { ...window.makeHass("de"), states: { ...window.makeHass("de").states, ...states } };
    // A card opened with the preset in its YAML shows what it finds, and
    // saves that as plain entities.
    editor.setConfig({ type: "custom:heatpump-flow-card", preset: "idm" });
    const data = editor._toData(editor._config);
    const saved = editor._toConfig(data);
    const schema = editor._schema(data, editor._texts);
    const row = schema.find((section) => section.name === "preset");
    // Choosing it in the form fills the form; taking it away clears what it filled.
    const chosen = editor._toData({ type: "custom:heatpump-flow-card", preset: "idm" });
    const cleared = editor._toData({ type: "custom:heatpump-flow-card" });
    return {
      dataPreset: data.preset,
      dataPower: data.heatpump.power,
      showDhw: data.show_dhw,
      circuits: data.circuit_count,
      savedPreset: "preset" in saved,
      savedPower: saved.heatpump && saved.heatpump.power,
      savedCircuits: saved.circuits && saved.circuits.length,
      options: row.selector.select.options.map((option) => option.label),
      clearedPreset: cleared.preset,
      clearedPower: cleared.heatpump.power,
      clearedCircuits: cleared.circuit_count,
      diagButton: Boolean(editor.shadowRoot.querySelector(".hpfc-diag-button")),
      diagLabel: editor.shadowRoot.querySelector(".hpfc-diag-button").textContent,
    };
  }, IDM_STATES);
  assert.equal(result.dataPreset, "idm");
  assert.equal(result.dataPower, "sensor.navigator_current_heating_power");
  assert.equal(result.showDhw, true, "a section the preset finds is shown");
  assert.equal(result.circuits, 2);
  assert.equal(result.savedPreset, false, "the saved card knows plain entities only");
  assert.equal(result.savedPower, "sensor.navigator_current_heating_power");
  assert.equal(result.savedCircuits, 2);
  assert.deepEqual(result.options, ["Keine — jede Entität von Hand", "IDM-Wärmepumpe (Navigator, AERO, iPump)"]);
  assert.equal(result.clearedPreset, "");
  assert.equal(result.clearedPower, undefined);
  assert.equal(result.clearedCircuits, 2, "the layout's own circuits stand where the preset filled none");
  assert.equal(result.diagButton, true, "the diagnostic report is one button away");
  assert.equal(result.diagLabel, "Diagnosebericht kopieren");
});

test("the editor says what a preset found and what it did not", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(
    (states) => {
      const rows = (hass, preset, language) => {
        const editor = document.createElement("heatpump-flow-card-editor");
        if (hass) editor.hass = hass;
        const config = { type: "custom:heatpump-flow-card", layout: "full", preset };
        editor.setConfig(config);
        const data = editor._toData(config);
        const texts = editor._texts;
        const flat = (value) =>
          typeof value === "string" && value.includes(".")
            ? [value]
            : value && typeof value === "object"
              ? Object.values(value).flatMap(flat)
              : [];
        // Every entity id the filled form names - the count the row must give.
        const ids = new Set(
          ["heatpump", "buffer", "dhw", "pv", "cooling_buffer", "circuit_1", "circuit_2"]
            .filter((key) => data[key])
            .flatMap((key) => flat(data[key]).filter((id) => id.includes(".")))
        );
        return {
          rows: editor
            ._schema(data, texts)
            .filter((row) => /^preset_/.test(row.name || ""))
            .map((row) => [row.name, row.label, row.value]),
          count: ids.size,
          labels: [texts.preset_found, texts.preset_missing, texts.preset_nothing],
          names: {
            heatpump: texts.heatpump,
            buffer: texts.buffer,
            dhw: texts.dhw,
            pv: texts.pv,
            cooling_buffer: texts.cooling_buffer,
            circuits: `${texts.circuit} A, B`,
            circuitsMissing: texts.circuit_count,
          },
        };
      };
      const base = window.makeHass("de");
      const withStates = (extra, language) => ({ ...window.makeHass(language), states: { ...window.makeHass(language).states, ...extra } });
      const only = (extra, language) => ({ ...window.makeHass(language), states: extra });
      return {
        full: rows(withStates(states, "de"), "idm", "de"),
        part: rows(
          only({ "select.navigator_system_mode": { state: "auto" }, "sensor.navigator_hp_flow_temperature": { state: "30" } }, "en"),
          "idm",
          "en"
        ),
        nothing: rows({ ...base, states: { "sun.sun": { state: "above_horizon" } } }, "idm", "de"),
        none: rows(withStates(states, "de"), "", "de"),
        // An editor that has not been given hass yet shows no rows.
        noHass: (() => {
          const editor = document.createElement("heatpump-flow-card-editor");
          editor.setConfig({ type: "custom:heatpump-flow-card", preset: "idm" });
          return editor._schema(editor._toData(editor._config), editor._texts).filter((row) => /^preset_/.test(row.name || ""));
        })(),
        stamps: (() => {
          const editor = document.createElement("heatpump-flow-card-editor");
          editor.hass = withStates(states, "de");
          const config = { type: "custom:heatpump-flow-card", preset: "idm" };
          const data = editor._toData(config);
          const first = editor._schemaStamp(data);
          const typed = editor._schemaStamp({ ...data, title: "Boiler room" });
          const grown = editor._schemaStamp(editor._toData(config));
          editor.hass = { ...editor._hass, states: { ...editor._hass.states, "binary_sensor.navigator_zweiter_warmeerzeuger_web": { state: "off" } } };
          return [first, typed, editor._schemaStamp(editor._toData(config))];
        })(),
      };
    },
    IDM_STATES
  );
  const [found, missing, nothing] = result.full.labels;
  const english = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.hass = window.makeHass("en");
    const { preset_found, preset_missing, preset_nothing } = editor._texts;
    return [preset_found, preset_missing, preset_nothing];
  });
  assert.deepEqual(
    result.full.rows,
    [[
      "preset_found",
      found,
      `${result.full.count} — ${result.full.names.heatpump}, ${result.full.names.buffer}, ${result.full.names.dhw}, ${result.full.names.pv}, ${result.full.names.cooling_buffer}, ${result.full.names.circuits}`,
    ]],
    "everything there: one row with the distinct entities and the sections in the form's order, a found cold storage included, circuits by their letters"
  );
  assert.ok(result.full.count >= 20, "it counts entities, not fields");
  assert.deepEqual(
    result.part.rows,
    [
      ["preset_found", result.part.labels[0], `2 — ${result.part.names.heatpump}`],
      ["preset_missing", result.part.labels[1], `${result.part.names.buffer}, ${result.part.names.dhw}, ${result.part.names.pv}, ${result.part.names.circuitsMissing}`],
    ],
    "a cold storage is never listed as missing"
  );
  assert.deepEqual(result.nothing.rows, [["preset_nothing", nothing, ""]]);
  assert.deepEqual(result.none.rows, [], "no preset chosen, no rows");
  assert.deepEqual(result.noHass, [], "no instance, no rows");
  assert.equal(result.stamps[0], result.stamps[1], "typing never rebuilds the form");
  assert.notEqual(result.stamps[0], result.stamps[2], "an instance that grew rebuilds it");
  for (const language of ["en", "de", "fr", "it", "nl", "pl", "cs"]) {
    const texts = await page.evaluate((language) => {
      const editor = document.createElement("heatpump-flow-card-editor");
      editor.hass = window.makeHass(language);
      const { preset_found, preset_missing, preset_nothing } = editor._texts;
      return [preset_found, preset_missing, preset_nothing];
    }, language);
    assert.ok(texts.every((text) => typeof text === "string" && text.length > 0), `${language} has the three rows' words: ${texts}`);
    if (language !== "en") assert.notDeepEqual(texts, english, `${language} is not left in English`);
  }
});

test("the diagnostic report reaches the clipboard, with or without the browser's API", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(async (states) => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.setConfig({ type: "custom:heatpump-flow-card", preset: "idm" });
    editor.hass = { ...window.makeHass("de"), states: { ...window.makeHass("de").states, ...states } };
    const note = () => editor.shadowRoot.querySelector(".hpfc-diag-note").textContent;
    const execCommand = document.execCommand;
    const captured = [];
    // A dashboard over plain http has no clipboard API, or is not granted it:
    // a hidden field carries the text instead.
    document.execCommand = (command) => {
      captured.push([command, document.activeElement && document.activeElement.value, document.activeElement === document.body ? "" : document.activeElement.parentNode && document.activeElement.parentNode.nodeName]);
      return true;
    };
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new Error("denied")) },
      configurable: true,
    });
    await editor._copyDiagnostics();
    const denied = { state: editor._diagState, note: note() };
    document.execCommand = () => false;
    await editor._copyDiagnostics();
    const nowhere = { state: editor._diagState, note: note() };
    document.execCommand = execCommand;
    delete navigator.clipboard;
    const leftovers = document.querySelectorAll("textarea").length;
    return { denied, nowhere, command: captured[0][0], where: captured[0][2], text: captured[0][1].slice(0, 70), leftovers };
  }, IDM_STATES);
  assert.deepEqual(result.denied, {
    state: "copied",
    note: "Kopiert — der Bericht liegt in der Zwischenablage, fertig für ein Issue.",
  });
  assert.equal(result.command, "copy");
  assert.equal(result.where, "BODY", "the hidden field is put in the page and taken out again");
  assert.equal(result.leftovers, 0);
  assert.match(result.text, /^heatpump-flow-card v[\d.]+ - diagnostic report\n/);
  assert.deepEqual(result.nowhere, {
    state: "failed",
    note: "Die Zwischenablage ist hier nicht verfügbar; der Bericht steht stattdessen in der Browser-Konsole.",
  });
  assert.deepEqual(pageErrors, []);
});

test("a boiler, a pellet boiler and a district heating exchanger are drawn in the heat pump's place", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(() => {
    const mount = (heatpump, extra) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ type: "custom:heatpump-flow-card", layout: "full", heatpump, ...(extra || {}) });
      document.body.appendChild(card);
      card.hass = window.makeHass("de");
      return card;
    };
    const look = (card) => {
      const root = card.shadowRoot;
      const hp = root.querySelector(".hpfc-heatpump");
      const burner = hp.querySelector(".hpfc-burner");
      return {
        title: hp.querySelector(".hpfc-title").textContent,
        fan: Boolean(hp.querySelector(".hpfc-fan")),
        steam: Boolean(hp.querySelector(".hpfc-steam")),
        burner: Boolean(burner),
        lit: burner ? burner.classList.contains("hpfc-on") : null,
        tray: hp.querySelectorAll(".hpfc-pellet-tray").length,
        pellets: hp.querySelectorAll(".hpfc-pellet").length,
        grille: hp.querySelectorAll(".hpfc-grille").length,
        plates: hp.querySelectorAll(".hpfc-hx-plate").length,
        ring: hp.querySelectorAll(".hpfc-fan-ring").length,
        platesLit: Boolean(hp.querySelector(".hpfc-hx.hpfc-on")),
        bus: {
          flame: root.querySelectorAll(".hpfc-eglyph-heatpump .hpfc-flame-outer").length,
          plates: root.querySelectorAll(".hpfc-eglyph-heatpump .hpfc-hx-plate").length,
          fan: root.querySelectorAll(".hpfc-eglyph-heatpump .hpfc-fan-ring").length,
        },
      };
    };
    const stop = (card, entity) => {
      const hass = window.makeHass("de");
      hass.states = { ...hass.states, [entity]: { state: "off", attributes: {} } };
      card.hass = hass;
    };
    const base = { power: "sensor.boiler_power", flow_temp: "sensor.boiler_flow_temperature" };
    const bus = { power: "sensor.pv_power", grid_power: "sensor.grid_power" };

    // The heat pump, as before: fan, steam while it runs, no flame.
    const heatpump = mount({ ...base, state_entity: "binary_sensor.compressor" }, { pv: bus });
    const pump = { ...look(heatpump), named: heatpump._config.heatpump.kind };
    heatpump.remove();

    // A boiler: the flame instead of the fan, lit while the burner runs, the
    // cabinet's grille kept - and no steam, for there is no air side.
    const boiler = mount({ ...base, kind: "boiler", state_entity: "binary_sensor.burner_running" }, { pv: bus });
    const lit = look(boiler);
    stop(boiler, "binary_sensor.burner_running");
    const out = look(boiler);
    const report = boiler.diagnosticReport();
    boiler.remove();

    // A pellet boiler burns from a tray where the grille was.
    const pellet = mount({ ...base, kind: "pellet", state_entity: "binary_sensor.burner_running" });
    const tray = look(pellet);
    pellet.remove();

    // A district heating station: the exchanger in the fan's ring.
    const district = mount(
      { ...base, kind: "district", name: "Stadtwerke", state_entity: "binary_sensor.district_station_running" },
      { pv: bus }
    );
    const exchanger = look(district);
    stop(district, "binary_sensor.district_station_running");
    const cold = look(district);
    district.remove();

    // A name of its own wins over the kind's; an unknown kind is the heat pump.
    const named = mount({ ...base, kind: "pellet", name: "Kessel im Keller" });
    const namedTitle = look(named).title;
    named.remove();
    const other = mount({ ...base, kind: "nuclear", state_entity: "binary_sensor.compressor" });
    const unknown = look(other);
    other.remove();

    return { pump, lit, out, tray, exchanger, cold, namedTitle, unknown, report };
  });

  assert.equal(result.pump.title, "Wärmepumpe");
  assert.equal(result.pump.fan, true);
  assert.equal(result.pump.burner, false);
  assert.equal(result.pump.named, undefined, "the heat pump is not written down");
  assert.deepEqual(result.pump.bus, { flame: 0, plates: 0, fan: 1 });

  assert.equal(result.lit.title, "Heizkessel", "the panel is named after what makes the heat");
  assert.equal(result.lit.fan, false);
  assert.equal(result.lit.burner, true);
  assert.equal(result.lit.lit, true, "the flame burns while the burner runs");
  assert.equal(result.out.lit, false, "and goes out with it");
  assert.equal(result.lit.steam, false, "no air side, no steam");
  assert.equal(result.lit.grille, 4, "the cabinet keeps its grille");
  assert.equal(result.lit.tray, 0);
  assert.deepEqual(result.lit.bus, { flame: 1, plates: 0, fan: 0 }, "the bus shows the boiler's flame");

  assert.equal(result.tray.title, "Pelletkessel");
  assert.equal(result.tray.tray, 1);
  assert.equal(result.tray.pellets, 4);
  assert.equal(result.tray.grille, 0, "the tray stands where the grille was");
  assert.equal(result.tray.lit, true);

  assert.equal(result.exchanger.title, "Stadtwerke", "a name of its own wins");
  assert.equal(result.exchanger.plates, 6);
  assert.equal(result.exchanger.ring, 1, "the exchanger sits in the fan's ring");
  assert.equal(result.exchanger.fan, false);
  assert.equal(result.exchanger.platesLit, true);
  assert.equal(result.cold.platesLit, false, "the plates go dark when the station stops drawing");
  assert.deepEqual(result.exchanger.bus, { flame: 0, plates: 3, fan: 1 }, "the bus shows the exchanger in its ring");

  assert.equal(result.namedTitle, "Kessel im Keller");
  assert.equal(result.unknown.fan, true, "an unknown kind is the heat pump");

  assert.match(result.report, /\nHeat source: boiler\n/);
  assert.deepEqual(pageErrors, []);
});

test("the editor names the heat source and keeps the kind", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const result = await page.evaluate(() => {
    const editor = document.createElement("heatpump-flow-card-editor");
    editor.hass = window.makeHass("de");
    const round = (heatpump) => {
      editor.setConfig({ type: "custom:heatpump-flow-card", heatpump });
      const data = editor._toData(editor._config);
      const schema = editor._schema(data, editor._texts);
      const section = schema.find((row) => row.name === "heatpump");
      const fields = section.schema.flatMap((row) => (row.type === "grid" ? row.schema.map((field) => field.name) : [row.name]));
      const kindRow = section.schema.find((row) => row.name === "kind");
      const saved = editor._toConfig(data).heatpump;
      return {
        kind: data.heatpump.kind,
        saved,
        title: section.title,
        icon: section.icon,
        hasKind: fields.includes("kind"),
        hasFan: fields.includes("fan"),
        options: kindRow.selector.select.options.map((option) => option.label),
      };
    };
    return {
      plain: round({ fan: false }),
      boiler: round({ kind: "boiler", fan: false }),
      pellet: round({ kind: "pellet" }),
      district: round({ kind: "district", power: "sensor.boiler_power" }),
      unknown: round({ kind: "nuclear" }),
    };
  });
  const { plain, boiler, pellet, district, unknown } = result;
  // The select always has a value; the heat pump is not written down.
  assert.equal(plain.kind, "heatpump");
  assert.equal(plain.saved.fan, false, "the fan stays where it was");
  assert.equal(plain.saved.kind, undefined);
  assert.equal(plain.title, "Wärmepumpe");
  assert.equal(plain.icon, "mdi:heat-pump");
  assert.equal(plain.hasKind, true, "the kind is always offered");
  assert.equal(plain.hasFan, true, "and the fan switch with the outdoor unit");
  assert.deepEqual(plain.options, [
    "Wärmepumpe",
    "Heizkessel — Gas, Öl oder Holz",
    "Pelletkessel",
    "Fernwärme — ein Wärmetauscher",
  ]);
  // A boiler keeps its kind, loses the fan it has not, and names its section.
  assert.equal(boiler.kind, "boiler");
  assert.equal(boiler.saved.kind, "boiler");
  assert.equal(boiler.saved.fan, undefined, "the fan belongs to the outdoor unit alone");
  assert.equal(boiler.title, "Heizkessel");
  assert.equal(boiler.icon, "mdi:fire");
  assert.equal(boiler.hasFan, false);
  assert.equal(pellet.title, "Pelletkessel");
  assert.equal(district.title, "Fernwärme");
  assert.equal(district.icon, "mdi:home-city");
  assert.equal(district.saved.power, "sensor.boiler_power");
  assert.equal(unknown.kind, "heatpump", "an unknown kind reads as the heat pump");
  assert.equal(unknown.saved.kind, undefined);
});

test("a circuit's heat curve button opens sliders and writes only on release", async () => {
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    window.demoStates["number.curve_slope"] = {
      entity_id: "number.curve_slope",
      state: "1.2",
      attributes: {
        friendly_name: "Heat curve slope",
        unit_of_measurement: "",
        min: 0.2,
        max: 3,
        step: 0.1,
      },
    };
    window.demoStates["input_number.curve_shift"] = {
      entity_id: "input_number.curve_shift",
      state: "0",
      attributes: {
        friendly_name: "Heat curve shift",
        unit_of_measurement: "°C",
        min: -5,
        max: 5,
        step: 0.5,
      },
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      circuits: [
        {
          type: "radiator",
          heat_curve_slope: "number.curve_slope",
          heat_curve_offset: "input_number.curve_shift",
        },
      ],
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    const root = card.shadowRoot;
    const button = root.querySelector(".hpfc-circuit .hpfc-curve-btn");
    button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const pop = root.querySelector(".hpfc-pop");
    const sliders = [...pop.querySelectorAll(".hpfc-pop-slider")];
    const before = {
      title: pop.querySelector(".hpfc-pop-title").textContent,
      labels: [...pop.querySelectorAll(".hpfc-pop-slider-label")].map((n) => n.textContent),
      values: [...pop.querySelectorAll(".hpfc-pop-value")].map((n) => n.textContent),
      ranges: sliders.map((s) => ({ min: s.min, max: s.max, step: s.step, value: s.value })),
    };
    sliders[0].value = "2.0";
    sliders[0].dispatchEvent(new Event("input", { bubbles: true }));
    const afterInput = {
      display: pop.querySelectorAll(".hpfc-pop-value")[0].textContent,
      calls: window.serviceCalls.slice(),
    };
    sliders[0].dispatchEvent(new Event("change", { bubbles: true }));
    sliders[1].value = "-2.3";
    sliders[1].dispatchEvent(new Event("change", { bubbles: true }));
    const afterChange = window.serviceCalls.slice();
    card.closeControl();
    card.hass = window.makeHass("cs");
    root.querySelector(".hpfc-curve-btn").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const czechTitle = root.querySelector(".hpfc-pop-title").textContent;
    card.remove();
    return { before, afterInput, afterChange, czechTitle };
  });
  assert.equal(result.before.title, "Heat curve");
  assert.equal(result.czechTitle, "Ekvitermní křivka");
  assert.deepEqual(result.before.labels, ["Heat curve slope", "Heat curve shift"]);
  assert.deepEqual(result.before.values, ["1.2", "0.0 °C"]);
  assert.deepEqual(result.before.ranges, [
    { min: "0.2", max: "3", step: "0.1", value: "1.2" },
    { min: "-5", max: "5", step: "0.5", value: "0" },
  ]);
  assert.equal(result.afterInput.display, "2.0");
  assert.deepEqual(result.afterInput.calls, [], "dragging alone never calls a service");
  assert.deepEqual(result.afterChange, [
    { domain: "number", service: "set_value", data: { entity_id: "number.curve_slope", value: 2 } },
    { domain: "input_number", service: "set_value", data: { entity_id: "input_number.curve_shift", value: -2.5 } },
  ]);
  assert.deepEqual(pageErrors, []);
});

test("heat curve sliders ignore a stale drag when the entity changes before release", async () => {
  const result = await page.evaluate(() => {
    const id = "number.curve_slope";
    const attributes = { min: 0.2, max: 3, step: 0.1, unit_of_measurement: "" };
    const initial = { entity_id: id, state: "1.2", attributes };
    const cases = [
      { name: "unavailable", entity: { ...initial, state: "unavailable" } },
      { name: "removed", entity: null },
      { name: "maximum", entity: { ...initial, attributes: { ...attributes, max: 1.5 } } },
      { name: "minimum", entity: { ...initial, attributes: { ...attributes, min: 2.5 } } },
      { name: "step", entity: { ...initial, attributes: { ...attributes, step: 0.3 } } },
      { name: "unit", entity: { ...initial, attributes: { ...attributes, unit_of_measurement: "°C" } } },
    ];
    const makeHass = (entity) => {
      const hass = window.makeHass("en");
      const states = { ...hass.states };
      if (entity) states[id] = entity;
      else delete states[id];
      return { ...hass, states };
    };
    return cases.map(({ name, entity }) => {
      window.serviceCalls = [];
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({
        type: "custom:heatpump-flow-card",
        layout: "single",
        circuits: [{ heat_curve_slope: id }],
      });
      card.hass = makeHass(initial);
      document.body.appendChild(card);
      const root = card.shadowRoot;
      root.querySelector(".hpfc-circuit .hpfc-curve-btn").dispatchEvent(
        new MouseEvent("click", { bubbles: true })
      );
      const slider = root.querySelector(".hpfc-pop-slider");
      slider.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      slider.value = "2";
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      card.hass = makeHass(entity);
      const dragStillOpen = slider === root.querySelector(".hpfc-pop-slider");
      slider.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      slider.dispatchEvent(new Event("change", { bubbles: true }));
      const refreshed = root.querySelector(".hpfc-pop-slider");
      const out = {
        name,
        dragStillOpen,
        replaced: refreshed !== slider,
        disabled: refreshed.disabled,
        min: refreshed.min,
        max: refreshed.max,
        step: refreshed.step,
        value: root.querySelector(".hpfc-pop-value").textContent,
        calls: window.serviceCalls.slice(),
      };
      card.remove();
      return out;
    });
  });
  for (const row of result) {
    assert.equal(row.dragStillOpen, true, row.name);
    assert.deepEqual(row.calls, [], row.name + " must not send a stale service call");
    assert.equal(row.replaced, true, row.name + " must refresh the slider");
    assert.equal(row.disabled, ["unavailable", "removed"].includes(row.name), row.name);
    if (row.disabled) assert.equal(row.value, "–", row.name);
  }
  assert.equal(result.find((row) => row.name === "maximum").max, "1.5");
  assert.equal(result.find((row) => row.name === "minimum").min, "2.5");
  assert.equal(result.find((row) => row.name === "step").step, "0.3");
  assert.match(result.find((row) => row.name === "unit").value, /°C$/);
  assert.deepEqual(pageErrors, []);
});

test("unavailable and unknown heat curve entities are disabled and never written", async () => {
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    window.demoStates["number.curve_slope"] = {
      entity_id: "number.curve_slope",
      state: "unavailable",
      attributes: { min: 0.2, max: 3, step: 0.1 },
    };
    window.demoStates["input_number.curve_shift"] = {
      entity_id: "input_number.curve_shift",
      state: "unknown",
      attributes: { min: -5, max: 5, step: 0.5 },
    };
    const card = document.createElement("heatpump-flow-card");
    card.setConfig({
      type: "custom:heatpump-flow-card",
      layout: "single",
      circuits: [{ heat_curve_slope: "number.curve_slope", heat_curve_offset: "input_number.curve_shift" }],
    });
    card.hass = window.makeHass("en");
    document.body.appendChild(card);
    card.shadowRoot.querySelector(".hpfc-circuit .hpfc-curve-btn").dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    const pop = card.shadowRoot.querySelector(".hpfc-pop");
    const sliders = [...pop.querySelectorAll(".hpfc-pop-slider")];
    sliders.forEach((slider) => slider.dispatchEvent(new Event("change", { bubbles: true })));
    const out = {
      disabled: sliders.map((s) => s.disabled),
      values: [...pop.querySelectorAll(".hpfc-pop-value")].map((n) => n.textContent),
      calls: window.serviceCalls.slice(),
    };
    card.remove();
    return out;
  });
  assert.deepEqual(result.disabled, [true, true]);
  assert.deepEqual(result.values, ["–", "–"]);
  assert.deepEqual(result.calls, []);
  assert.deepEqual(pageErrors, []);
});

test("the heat curve respects controls: false and stays absent when not configured", async () => {
  const result = await page.evaluate(() => {
    window.serviceCalls = [];
    window.moreInfo = [];
    window.demoStates["number.curve_slope"] = {
      entity_id: "number.curve_slope",
      state: "1.2",
      attributes: { min: 0.2, max: 3, step: 0.1 },
    };
    const config = (controls) => ({
      type: "custom:heatpump-flow-card",
      layout: "single",
      controls,
      circuits: [{ heat_curve_slope: "number.curve_slope" }],
    });
    const make = (cfg) => {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(cfg);
      card.hass = window.makeHass("en");
      document.body.appendChild(card);
      return card;
    };
    const locked = make(config(false));
    locked.shadowRoot.querySelector(".hpfc-circuit .hpfc-curve-btn").dispatchEvent(
      new MouseEvent("click", { bubbles: true })
    );
    const lockedOut = {
      pop: Boolean(locked.shadowRoot.querySelector(".hpfc-pop")),
      moreInfo: window.moreInfo.slice(),
      calls: window.serviceCalls.slice(),
    };
    locked.remove();

    const plain = make({ ...config(true), circuits: [{}] });
    const plainOut = { button: Boolean(plain.shadowRoot.querySelector(".hpfc-curve-btn")) };
    plain.remove();
    return { lockedOut, plainOut };
  });
  assert.equal(result.lockedOut.pop, false);
  assert.deepEqual(result.lockedOut.moreInfo, ["number.curve_slope"]);
  assert.deepEqual(result.lockedOut.calls, []);
  assert.equal(result.plainOut.button, false, "no button without heat curve entities");
  assert.deepEqual(pageErrors, []);
});

test("the editor offers heat curve fields and keeps them on a round-trip", async () => {
  const result = await page.evaluate(() => {
    const config = {
      type: "custom:heatpump-flow-card",
      layout: "single",
      circuits: [
        {
          type: "radiator",
          heat_curve_slope: "number.curve_slope",
          heat_curve_offset: "input_number.curve_shift",
        },
      ],
    };
    const editor = document.createElement("heatpump-flow-card-editor");
    document.body.appendChild(editor);
    editor.setConfig(config);
    editor.hass = window.makeHass("en");
    const data = editor._toData(config);
    const schema = editor._schema(data, editor._texts);
    const circuit = schema.find((row) => row.name === "circuit_1");
    const grid = circuit.schema.find((row) => row.type === "grid");
    const names = grid.schema.map((field) => field.name);
    const saved = editor._toConfig(data).circuits[0];
    editor.remove();
    return { names, labels: editor._texts, saved };
  });
  assert.ok(result.names.includes("heat_curve_slope"));
  assert.ok(result.names.includes("heat_curve_offset"));
  assert.equal(result.saved.heat_curve_slope, "number.curve_slope");
  assert.equal(result.saved.heat_curve_offset, "input_number.curve_shift");
  assert.deepEqual(pageErrors, []);
});

/* ---- the hot water's header: its title between its mode and its boost ---- */

const MOUNT_HOT_WATER_HEADER = (lang, dhw, extra) => {
  const host = document.createElement("div");
  host.style.width = "900px";
  const card = document.createElement("heatpump-flow-card");
  card.setConfig({
    type: "custom:heatpump-flow-card",
    heatpump: { power: "sensor.wp_leistung" },
    buffer: { top: "sensor.buffer_top" },
    ...extra,
    dhw: { entity: "water_heater.wp", temp: "sensor.dhw_top", target_temp: "number.dhw_soll", ...dhw },
  });
  card.hass = window.makeHass(lang);
  host.appendChild(card);
  document.body.appendChild(host);
  const root = card.shadowRoot;
  const panel = root.querySelector(".hpfc-dhw");
  const pb = panel.querySelector("rect").getBBox();
  const title = panel.querySelector(".hpfc-title");
  const tb = title.getBBox();
  const chips = [...panel.querySelectorAll(".hpfc-chip rect")].map((rect) => rect.getBBox());
  const result = {
    panelW: Math.round(pb.width),
    width: Math.round(root.querySelector("svg.hpfc-svg").viewBox.baseVal.width),
    title: title.textContent,
    titleEnd: Math.round(tb.x + tb.width - pb.x),
    firstChip: Math.round(Math.min(...chips.map((chip) => chip.x)) - pb.x),
  };
  host.remove();
  return result;
};

test("the hot water's title keeps its word beside its mode and its boost", async () => {
  await page.goto(`${previewUrl}?layout=dual`);
  const mount = (lang, dhw, extra) =>
    page.evaluate(`(${MOUNT_HOT_WATER_HEADER})(${JSON.stringify(lang)}, ${JSON.stringify(dhw)}, ${JSON.stringify(extra || {})})`);
  // German's "Warmwasser" is the longest of the card's own words for the panel
  // - too long for the column as it was beside the two chips.
  const both = { mode: "water_heater.wp", boost: "button.dhw_boost" };
  const de = await mount("de", both);
  assert.equal(de.title, "Warmwasser");
  assert.ok(de.titleEnd + 4 <= de.firstChip, `the title ends at ${de.titleEnd}, the mode chip starts at ${de.firstChip}`);
  const en = await mount("en", both);
  assert.equal(en.title, "Hot water");
  // The column takes the room for the two chips; with one of them it is as it was.
  const modeOnly = await mount("de", { mode: "water_heater.wp" });
  assert.equal(modeOnly.title, "Warmwasser");
  assert.equal(modeOnly.panelW, 304);
  assert.equal(de.panelW, 304 + 24);
  assert.ok(de.width > modeOnly.width);
  const boostOnly = await mount("de", { boost: "button.dhw_boost" });
  assert.equal(boostOnly.panelW, 304);
  // A name of the user's own is still cut short - short of the chips.
  const own = await mount("de", { ...both, name: "Brauchwarmwasserspeicher Nord" });
  assert.ok(own.title.endsWith("…"), own.title);
  assert.ok(own.titleEnd + 4 <= own.firstChip);
  assert.deepEqual(pageErrors, []);
});

/* ---- a cooling buffer beside the heating storage (#74) -------------------- */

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
  return { out, card, dispose: () => card.remove() };
};
const MOUNT_COOLING_CARD_SOURCE = `(${MOUNT_COOLING_CARD})`;

// A plant with a cooling buffer beside its storage (#74): the heat pump, the
// hot water, one reversible circuit, and the cold tank.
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
        tall: read({
          heatpump: {
            ...plant.heatpump,
            outside_temp: "sensor.outside_temperature",
            cop: "sensor.hp_cop",
            power: "sensor.hp_power",
            eer: "sensor.hp_eer",
          },
        }),
        withoutBuffer: read({ buffer: false }),
      };
    },
    { mount: MOUNT_COOLING_CARD_SOURCE, plant: COOLING_PLANT, states: COOLING_STATES }
  );

  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a} vs ${b}`);
  const F = (list) => list.map((on) => (on ? 1 : 0)).join("");
  const { cooling } = result;
  // Two tanks in one column, the heating storage above the cooling buffer.
  assert.equal(cooling.title, "Cooling buffer");
  near(cooling.cold.x, cooling.hot.x, "the same column");
  near(cooling.cold.w, cooling.hot.w, "the same width");
  assert.ok(cooling.hot.y + cooling.hot.h < cooling.cold.y, "the heating storage is above");
  assert.ok(cooling.cold.h >= 180 - 26 - 0.6, "the cooling buffer keeps its minimum height");
  assert.deepEqual(cooling.pills, ["16.5 °C", "18.2 °C"], "a pill per layer");
  // The heat pump sits on the span of both: its flow port between the tanks'
  // flow ports, its return port between their return ports - so its pipes
  // split at its ports without crossing. (A tank's ports sit 56 units from
  // its box's top and bottom; the box includes the 26 of the title.)
  const hotFlowY = cooling.hot.y + 56 - 26;
  const hotReturnY = cooling.hot.y + cooling.hot.h - 56;
  const coldFlowY = cooling.cold.y + 56 - 26;
  const coldReturnY = cooling.cold.y + cooling.cold.h - 56;
  assert.ok(hotFlowY < cooling.hp.y + 66, "the storage's flow port is above the heat pump's");
  assert.ok(cooling.hp.y + 66 < coldFlowY, "the heat pump's flow port is above the cooling buffer's");
  assert.ok(hotReturnY < cooling.hp.y + 130, "the storage's return port is above the heat pump's");
  assert.ok(cooling.hp.y + 130 < coldReturnY, "the heat pump's return port is above the cooling buffer's");
  assert.ok(
    cooling.hp.y >= cooling.hot.y - 26 - 0.6 && cooling.hp.y + cooling.hp.h <= cooling.cold.y + cooling.cold.h + 0.6,
    "the panel fits the stack"
  );
  // The stubs end at the heat pump's ports; the branches leave them there.
  near(cooling.hpFlow.start.x, cooling.hp.x + cooling.hp.w, "the flow stub leaves the heat pump");
  near(cooling.hpFlow.start.y, cooling.hp.y + 66, "at its flow port");
  near(cooling.hpReturn.end.x, cooling.hp.x + cooling.hp.w, "the return stub reaches the heat pump");
  near(cooling.hotFlow.start.y, cooling.hpFlow.end.y, "the hot branch leaves the stub at the port");
  near(cooling.coldFlow.start.y, cooling.hpFlow.end.y, "and so does the cold one");
  near(cooling.coldFlow.end.x, cooling.cold.x, "the cold branch arrives at the cooling buffer's edge");
  near(cooling.coldFlow.end.y, cooling.cold.y + 30, "at its flow port");
  near(cooling.coldReturn.start.y, cooling.cold.y + cooling.cold.h - 56, "its return leaves the bottom port");
  near(cooling.hotReturn.end.y, cooling.hpReturn.start.y, "the hot return reaches the heat pump's port");

  // Routing of the heat pump's pipes:
  // [stub flow, stub return, hot flow, hot return, cold flow, cold return]
  assert.equal(F(cooling.flows), "110011", "cooling: the heat pump charges the cooling buffer, not the storage");
  assert.equal(F(result.heating.flows), "111100", "heating: the storage, not the cooling buffer");
  assert.equal(F(result.standing.flows), "000000", "a cooling request with the heat pump standing still moves nothing");

  // One reading is one pill; no sensor keeps the three empty ones; a name of its own wins.
  assert.deepEqual(result.oneReading.pills, ["16.5 °C"]);
  assert.deepEqual(result.noSensors.pills, ["–", "–", "–"]);
  assert.equal(result.named.title, "Kältespeicher");

  // A taller panel: the heat pump is lowered to keep its return port below the
  // storage's, and the cooling buffer grows to hold it.
  const tall = result.tall;
  assert.ok(tall.hot.y + tall.hot.h - 56 < tall.hp.y + 130, "the storage's return port is above the heat pump's");
  assert.ok(tall.hp.y + tall.hp.h <= tall.cold.y + tall.cold.h + 0.6, "the taller panel still fits the stack");

  // Without a heating storage there is nothing to stand beside.
  assert.equal(result.withoutBuffer.cooling, false);
  assert.deepEqual(pageErrors, []);
});

test("the rails carry each consumer's water from the tank it draws from (#74)", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(
    ({ mount, plant, states }) => {
      const mountCard = (0, eval)(mount);
      const read = (patch, extra) => {
        const view = mountCard({ ...plant, ...patch }, { ...states, ...(extra || {}) });
        const root = view.card.shadowRoot;
        const groups = (part) => [...root.querySelectorAll(`.hpfc-pipe-group[data-part="${part}"]`)];
        const first = (part) => groups(part)[0];
        // A pipe's colour is the first stop of its gradient, which lives in the defs.
        const colour = (part) => {
          if (!first(part)) return null;
          const id = first(part).querySelector(".hpfc-pipe").getAttribute("stroke").slice(5, -1);
          return root.querySelector(`#${id} stop`).getAttribute("stop-color");
        };
        const flowing = (part) => (first(part) ? !first(part).classList.contains("hpfc-stopped") : null);
        const anyFlowing = (part) => groups(part).some((group) => !group.classList.contains("hpfc-stopped"));
        const cold = root.querySelector('.hpfc-nodes > .hpfc-tank[data-part="cooling-buffer"]');
        const out = {
          ...view.out,
          // [hot trunk, hot return trunk, cold trunk, cold return trunk, circuit flow, circuit return, dhw flow, dhw return]
          rails: ["flow-trunk", "return-trunk", "flow-trunk-cold", "return-trunk-cold", "flow-circuit-1", "return-circuit-1", "flow-dhw", "return-dhw"].map(flowing),
          spines: [anyFlowing("flow-spine"), anyFlowing("return-spine")],
          circuitColour: colour("flow-circuit-1"),
          hotTrunkColour: colour("flow-trunk"),
          coldTrunkColour: colour("flow-trunk-cold"),
          tankCooling: cold.classList.contains("hpfc-cooling"),
        };
        view.dispose();
        return out;
      };
      const off = (entity) => ({ [entity]: { state: "off", attributes: {} } });
      const on = (entity) => ({ [entity]: { state: "on", attributes: {} } });
      return {
        // The heat pump cools into the buffer, the circuit draws it, nobody draws heat.
        coolingIntoCold: read({}),
        // The issue's case: hot water is being made through the changeover
        // valve while the circuit draws the cold it stored.
        storedCold: read(
          { heatpump: { ...plant.heatpump, cooling: undefined, status: "sensor.hp_active_mode" }, dhw: { ...plant.dhw, changeover_valve: "binary_sensor.dhw_valve" } },
          on("binary_sensor.dhw_valve")
        ),
        // A cooling request with the circuit's pump standing still.
        circuitOff: read({}, off("binary_sensor.cooling_circuit_pump")),
        circuitHeating: read({}, { "select.cooling_circuit_mode": { state: "heat", attributes: {} } }),
        ownPump: read(
          { circuits: [{ ...plant.circuits[0], mode: undefined, cooling_pump: "binary_sensor.circuit_draws_cold" }] },
          off("binary_sensor.circuit_draws_cold")
        ),
        tankPump: read(
          { circuits: [{ ...plant.circuits[0], mode: undefined }], cooling_buffer: { ...plant.cooling_buffer, pump: "binary_sensor.cooling_pump" } },
          off("binary_sensor.cooling_pump")
        ),
        noCoolingSignal: read(
          { heatpump: { ...plant.heatpump, cooling: undefined }, circuits: [{ ...plant.circuits[0], mode: undefined }] },
          off("binary_sensor.hp_cooling")
        ),
        explicitCharging: read(
          { cooling_buffer: { ...plant.cooling_buffer, charging: "binary_sensor.hp_valve_cooling" } },
          { ...off("binary_sensor.hp_cooling"), ...on("binary_sensor.hp_valve_cooling") }
        ),
      };
    },
    { mount: MOUNT_COOLING_CARD_SOURCE, plant: COOLING_PLANT, states: COOLING_STATES }
  );
  const F = (list) => list.map((on) => (on ? 1 : 0)).join("");

  // The heat pump cools into the buffer and the circuit draws it: the cold
  // trunk moves, the hot one stands still, the buffer charges.
  assert.equal(F(result.coolingIntoCold.rails), "00111100", "cold trunk and circuit branches move, nothing hot");
  assert.deepEqual(result.coolingIntoCold.spines, [true, true]);
  assert.equal(result.coolingIntoCold.tankCooling, true, "the cooling buffer charges - its bubbles sink");
  assert.equal(result.coolingIntoCold.circuitColour, result.coolingIntoCold.coldTrunkColour, "the branch is the cooling buffer's colour");

  // The issue's case: the changeover valve sends the heat pump to the hot
  // water, so the storage is charged and the hot water drawn from it - while
  // the circuit's branch still comes from the cooling buffer. Nothing joins
  // the two tanks, and nothing charges the cold one.
  const stored = result.storedCold;
  assert.equal(F(stored.flows), "111100", "the heat pump heats, it does not charge the cooling buffer");
  assert.equal(F(stored.rails), "11111111", "hot water from the storage, cold water from the buffer");
  assert.equal(stored.tankCooling, false, "nothing charges the cooling buffer now");
  assert.equal(stored.circuitColour, stored.coldTrunkColour, "the circuit's branch is the cooling buffer's colour");
  assert.notEqual(stored.circuitColour, stored.hotTrunkColour, "and not the storage's");

  // A cooling request with the circuit's pump standing still moves nothing.
  assert.equal(F(result.circuitOff.rails), "00000000");
  assert.deepEqual(result.circuitOff.spines, [false, false]);
  // The same circuit heating draws from the storage instead.
  assert.equal(F(result.circuitHeating.rails), "11001100", "the hot trunk moves, the cold one stands still");
  assert.equal(result.circuitHeating.circuitColour, result.circuitHeating.hotTrunkColour, "the branch is the storage's colour");
  assert.equal(result.circuitHeating.tankCooling, true, "the two decisions are independent: the heat pump still charges the buffer");
  // A circuit's own signal beats its mode; so does the tank's pump; without
  // any cooling signal nothing draws cold.
  for (const key of ["ownPump", "tankPump", "noCoolingSignal"]) {
    assert.equal(F(result[key].rails), "11001100", key);
    assert.equal(result[key].circuitColour, result[key].hotTrunkColour, key);
  }
  // An explicit charging signal charges the buffer while the plant does not say it cools.
  assert.equal(result.explicitCharging.flows[4], true, "the cold branch moves on the valve's word");
  assert.equal(result.explicitCharging.tankCooling, true);
  assert.equal(F(result.explicitCharging.rails), "00111100");
  assert.deepEqual(pageErrors, []);
});

test("the narrow scene stacks the cooling buffer under the storage too (#74)", async () => {
  await page.goto(`${previewUrl}?layout=full`);
  const result = await page.evaluate(
    ({ mount, plant, states }) => {
      const mountCard = (0, eval)(mount);
      const narrow = { ...plant, layout: "narrow" };
      const read = (extra) => {
        const view = mountCard(narrow, { ...states, ...(extra || {}) });
        const root = view.card.shadowRoot;
        const groups = (part) => [...root.querySelectorAll(`.hpfc-pipe-group[data-part="${part}"]`)];
        const flowing = (part) => (groups(part)[0] ? !groups(part)[0].classList.contains("hpfc-stopped") : null);
        const anyFlowing = (part) => groups(part).some((group) => !group.classList.contains("hpfc-stopped"));
        const out = {
          ...view.out,
          rails: ["flow-trunk", "return-trunk", "flow-trunk-cold", "return-trunk-cold", "flow-circuit-1", "return-circuit-1", "flow-dhw", "return-dhw"].map(flowing),
          spines: [anyFlowing("flow-spine"), anyFlowing("return-spine")],
        };
        view.dispose();
        return out;
      };
      return {
        cooling: read({}),
        heating: read({
          "binary_sensor.hp_cooling": { state: "off", attributes: {} },
          "select.cooling_circuit_mode": { state: "heat", attributes: {} },
        }),
        // the heat pump heating while the circuit still draws the cold it stored
        storedCold: read({ "binary_sensor.hp_cooling": { state: "off", attributes: {} } }),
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
  assert.ok(cooling.hot.y + cooling.hot.h - 56 < cooling.hp.y + 130, "the storage's return port above the heat pump's");
  assert.ok(cooling.hp.y + 130 < cooling.cold.y + cooling.cold.h - 56, "the heat pump's return port above the cooling buffer's");
  assert.ok(cooling.hp.y + cooling.hp.h <= cooling.cold.y + cooling.cold.h + 0.6, "the panel fits the stack");
  near(cooling.coldFlow.end.x, cooling.cold.x, "the cold branch arrives at the buffer");
  near(cooling.coldFlow.end.y, cooling.cold.y + 30, "at its flow port");
  near(cooling.cold.h, cooling.hot.h, "the column gives the cooling buffer the storage's height");
  // The same two decisions, taken the same way.
  assert.equal(F(cooling.flows), "110011", "cooling");
  assert.equal(F(cooling.rails), "00111100", "cold trunk and circuit branches move");
  assert.deepEqual(cooling.spines, [true, true]);
  assert.equal(F(result.heating.flows), "111100", "heating");
  assert.equal(F(result.heating.rails), "11001100", "the hot trunk moves, the cold one stands still");
  // Stored cold while the heat pump heats: the circuit's branch from the buffer, the heat pump's from the storage.
  assert.equal(F(result.storedCold.flows), "111100", "the heat pump heats");
  assert.equal(F(result.storedCold.rails), "00111100", "and the circuit draws the cold it stored");
  assert.deepEqual(pageErrors, []);
});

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
    const circuitRow = schema
      .find((row) => row.name === "circuit_1")
      .schema.find((row) => row.name === "cooling_pump");
    const roundTrip = editor._toConfig(data);
    const plain = editor._toData({ ...plant, cooling_buffer: undefined });
    const plainSchema = editor._schema(plain, editor._texts);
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
      plain: {
        shown: plain.show_cooling_buffer,
        section: Boolean(plainSchema.find((row) => row.name === "cooling_buffer")),
        toggle: Boolean(plainSchema.find((row) => row.name === "show_cooling_buffer")),
        circuitRow: Boolean(plainSchema.find((row) => row.name === "circuit_1").schema.find((row) => row.name === "cooling_pump")),
        written: "cooling_buffer" in editor._toConfig(plain),
      },
      noBuffer: {
        shown: noBuffer.show_cooling_buffer,
        section: Boolean(noBufferSchema.find((row) => row.name === "cooling_buffer")),
        written: "cooling_buffer" in noBufferConfig,
      },
    };
  }, {
    ...COOLING_PLANT,
    circuits: [{ ...COOLING_PLANT.circuits[0], cooling_pump: "binary_sensor.circuit_draws_cold" }],
  });
  assert.equal(result.shown, true);
  assert.equal(result.sectionTitle, "Kühlpuffer");
  assert.deepEqual(result.fields, ["top", "middle", "bottom", "temp", "charging", "pump"]);
  assert.equal(result.toggle.label, "Kühlpuffer anzeigen");
  assert.ok(result.toggle.description.length > 20, "the switch says what the tank does");
  assert.equal(result.circuitLabel, "Entnimmt dem Kühlpuffer");
  assert.deepEqual(result.roundTrip, COOLING_PLANT.cooling_buffer);
  assert.equal(result.circuit, "binary_sensor.circuit_draws_cold");
  // A card without a cooling buffer does not gain one, and is not offered the rows.
  assert.deepEqual(result.plain, { shown: false, section: false, toggle: true, circuitRow: false, written: false });
  // Without a storage there is nothing to stand beside.
  assert.deepEqual(result.noBuffer, { shown: false, section: false, written: false });
  assert.deepEqual(pageErrors, []);
});


test("eleven rooms on one circuit keep their demand, names and editor identity in both layouts (#75)", async () => {
  const result = await page.evaluate(() => {
    const rooms = Array.from({ length: 11 }, (_, i) => ({ entity: `climate.zone_${i + 1}`, name: `Room ${i + 1}` }));
    const states = Object.fromEntries(rooms.map((room, i) => [room.entity, { state: "heat", attributes: { current_temperature: 20 + i / 10, hvac_action: i === 10 ? "heating" : "idle" } }]));
    const outcomes = [];
    for (const layout of ["full", "narrow"]) {
      const config = { type: "custom:heatpump-flow-card", layout, buffer: false, dhw: false, pv: false, solar: false, heatpump: { state_entity: "binary_sensor.compressor" }, circuits: [{ type: "underfloor", rooms }] };
      const editor = document.createElement("heatpump-flow-card-editor");
      editor.setConfig(config);
      const data = editor._toData(config);
      const schema = editor._schema(data, editor._texts).find((row) => row.name === "circuit_1").schema;
      const picker = schema.find((row) => row.name === "rooms").selector.entity;
      const nameRows = schema.filter((row) => row.type === "grid" && row.schema.length === 1 && /^room_\d+_name$/.test(row.schema[0].name)).length;
      const saved = editor._toConfig(data);
      const card = document.createElement("heatpump-flow-card");
      card.setConfig(saved);
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states = { ...hass.states, ...states, "binary_sensor.compressor": { state: "off", attributes: {} } };
      card.hass = hass;
      const circuit = card.shadowRoot.querySelector(".hpfc-circuit");
      const rows = [...circuit.querySelectorAll(".hpfc-room")];
      const active = circuit.classList.contains("hpfc-running");
      const panel = circuit.querySelector(".hpfc-panel").getBBox();
      const listFits = rows.every((row) => {const b = row.getBBox(); return b.y >= panel.y && b.y + b.height <= panel.y + panel.height;});
      hass.states = { ...hass.states, "climate.zone_11": { ...states["climate.zone_11"], attributes: { ...states["climate.zone_11"].attributes, hvac_action: "idle" } } };
      card.hass = { ...hass };
      outcomes.push({ layout, names: rows.map((row) => row.querySelector(".hpfc-room-name").textContent), active, stopped: !circuit.classList.contains("hpfc-running"), count: saved.circuits.length, rooms: saved.circuits[0].rooms, multiple: picker.multiple, nameRows, listFits });
      card.remove();
    }
    return { rooms, outcomes };
  });
  for (const item of result.outcomes) {
    assert.equal(item.count, 1);
    assert.deepEqual(item.rooms, result.rooms);
    assert.deepEqual(item.names, result.rooms.map((room) => room.name));
    assert.equal(item.multiple, true, "the editor takes the rooms in one picker, with no cap");
    assert.equal(item.nameRows, 11, "and asks for each room's name");
    assert.ok(item.listFits, item.layout);
    assert.equal(item.active, true, "eleventh room calls for heat");
    assert.equal(item.stopped, true, "no demand when last room stops");
  }
});

test("cooling storage status chips clear the full refrigerant panel with and without auxiliary heat (#74)", async () => {
  const result = await page.evaluate(({ plant, states }) => {
    const output = [];
    for (const layout of ["full", "narrow"]) for (const aux of [false, true]) {
      const card = document.createElement("heatpump-flow-card");
      const heatpump = { ...plant.heatpump, power: "sensor.hp_power", thermal_power: "sensor.hp_thermal_power", compressor: "sensor.compressor_load", outside_temp: "sensor.outside_temperature", reason: "sensor.hp_reason", smart_grid: "sensor.hp_smart_grid", cycles_today: "sensor.hp_cycles_today", ref_discharge_temp: "sensor.hp_ref_discharge_temperature", ref_condenser_temp: "sensor.hp_ref_condenser_temperature", ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature", ref_suction_temp: "sensor.hp_ref_suction_gas_temperature", ref_condenser_pressure: "sensor.hp_ref_condenser_pressure", ref_suction_pressure: "sensor.hp_ref_suction_pressure", ref_condensation_temp: "sensor.hp_ref_condensation_temperature", ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature", ref_superheat: { calculate: true }, ref_subcooling: { calculate: true }, ...(aux ? { aux_heat: "binary_sensor.aux_heat" } : {}) };
      card.setConfig({ ...plant, layout, heatpump, pv: false, solar: false, buffer: { ...plant.buffer, combined: true }, dhw: { ...plant.dhw, type: "station", top: "sensor.dhw_temperature" }, cooling_buffer: { temp: "sensor.cold_buffer_top" } });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      hass.states = { ...hass.states, ...states, "sensor.hp_reason": { state: "Hot water", attributes: {} }, "sensor.hp_smart_grid": { state: "Yellow", attributes: {} }, "sensor.hp_cycles_today": { state: "12", attributes: {} } };
      card.hass = hass;
      const root = card.shadowRoot;
      const panel = root.querySelector(".hpfc-heatpump .hpfc-panel").getBBox();
      const chips = [...root.querySelectorAll(".hpfc-status-chip")].filter((chip) => chip.style.display !== "none").map((chip) => chip.querySelector("rect").getBBox());
      output.push({ layout, aux, chips: chips.length, gap: Math.min(...chips.map((chip) => chip.y)) - panel.y - panel.height, ref: Boolean(root.querySelector(".hpfc-ref-circuit")) });
      card.remove();
    }
    return output;
  }, { plant: COOLING_PLANT, states: COOLING_STATES });
  for (const item of result) {
    assert.ok(item.ref && item.chips, JSON.stringify(item));
    assert.ok(item.gap >= 0, JSON.stringify(item));
  }
});

test("a tall combined storage and cooling buffer use a compact wide layout without merging return branches (#74)", async () => {
  const results = await page.evaluate(({ mount, plant, states }) => {
    const mountCard = (0, eval)(mount);
    const heatpump = { ...plant.heatpump, status: "sensor.hp_active_mode", power: "sensor.hp_power", thermal_power: "sensor.hp_thermal_power", compressor: "sensor.compressor_load", outside_temp: "sensor.outside_temperature", cop: "sensor.hp_cop", aux_heat: "binary_sensor.aux_heat", reason: "sensor.hp_reason", smart_grid: "sensor.hp_smart_grid", cycles_today: "sensor.hp_cycles_today", ref_discharge_temp: "sensor.hp_ref_discharge_temperature", ref_condenser_temp: "sensor.hp_ref_condenser_temperature", ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature", ref_suction_temp: "sensor.hp_ref_suction_gas_temperature", ref_condenser_pressure: "sensor.hp_ref_condenser_pressure", ref_suction_pressure: "sensor.hp_ref_suction_pressure", ref_condensation_temp: "sensor.hp_ref_condensation_temperature", ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature", ref_superheat: { calculate: true }, ref_subcooling: { calculate: true } };
    const outcomes = [];
    for (const style of ["classic", "technical", "soft"]) for (const layers of [false, true]) {
      const config = { ...plant, style, layout: "full", pv: false, solar: false, heatpump, buffer: { ...plant.buffer, combined: true, ...(layers ? { charge: "sensor.buffer_charge" } : {}) }, dhw: { ...plant.dhw, type: "station", top: "sensor.dhw_temperature", ...(layers ? { middle: "sensor.dhw_middle", bottom: "sensor.dhw_bottom" } : {}), changeover_valve: "binary_sensor.dhw_valve" }, cooling_buffer: { temp: "sensor.cold_buffer_top" } };
      const read = (mode, compressor, valve, circuitMode) => {
        const view = mountCard(config, { ...states, "sensor.hp_reason": { state: "Hot water", attributes: {} }, "sensor.hp_smart_grid": { state: "Yellow", attributes: {} }, "sensor.hp_cycles_today": { state: "12", attributes: {} }, "sensor.hp_active_mode": { state: mode, attributes: {} }, "binary_sensor.compressor": { state: compressor, attributes: {} }, "binary_sensor.dhw_valve": { state: valve, attributes: {} }, "select.cooling_circuit_mode": { state: circuitMode, attributes: {} }, "binary_sensor.hp_cooling": { state: mode === "Cooling" ? "on" : "off", attributes: {} } });
        const root = view.card.shadowRoot;
        const path = part => root.querySelector(`.hpfc-pipe-group[data-part="${part}"] .hpfc-pipe`);
        const parts = ["return-hp-hot", "return-hp-cold"];
        const ends = parts.map(part => {
          const p = path(part);
          const last = p.getTotalLength();
          const end = p.getPointAtLength(last);
          const before = p.getPointAtLength(last - 5);
          return { x: end.x, y: end.y, beforeY: before.y };
        });
        // The layout audit checks text/chip overlap, not pipe-on-pipe. Sample
        // the actual rounded SVG paths; only the shared junction may touch.
        const flowJunction = path("flow-hp-hot").getPointAtLength(0);
        const separate = (first, second, junction) => {
          const samples = part => {
            const p = path(part);
            const points = [];
            const length = p.getTotalLength();
            for (let distance = 0; distance <= length; distance += 2) {
              const point = p.getPointAtLength(distance);
              if (Math.hypot(point.x - junction.x, point.y - junction.y) > 12) points.push(point);
            }
            return points;
          };
          const left = samples(first), right = samples(second);
          return left.every(a => right.every(b => Math.hypot(a.x - b.x, a.y - b.y) > 2));
        };
        const branchesSeparate = [
          separate("flow-hp-hot", "flow-hp-cold", flowJunction),
          separate("return-hp-hot", "return-hp-cold", ends[0]),
          separate("return-hp", "return-hp-hot", ends[0]),
          separate("return-hp", "return-hp-cold", ends[0]),
        ];
        const chips = [...root.querySelectorAll(".hpfc-status-chip")].filter(chip => chip.style.display !== "none").map(chip => chip.querySelector("rect").getBBox());
        const flowing = part => !root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`).classList.contains("hpfc-stopped");
        const { hp, hot, hpReturn, flows } = view.out;
        const out = { offset: hp.y - hot.y + (layers ? 44 : 26), branchesSeparate, height: root.querySelector("svg.hpfc-svg").viewBox.baseVal.height, hpHeight: hp.h, hpReturn, ends, flows, gap: Math.min(...chips.map(chip => chip.y)) - hp.y - hp.h, ref: Boolean(root.querySelector(".hpfc-ref-circuit")), hotDistribution: flowing("flow-trunk"), coldDistribution: flowing("flow-trunk-cold") };
        view.dispose();
        return out;
      };
      outcomes.push({ style, layers, standby: read("Standby", "off", "off", "heat"), cooling: read("Cooling", "on", "off", "cool"), dhw: read("Hot water", "on", "on", "cool") });
    }
    return outcomes;
  }, { mount: MOUNT_COOLING_CARD_SOURCE, plant: COOLING_PLANT, states: COOLING_STATES });
  for (const { style, layers, standby, cooling, dhw } of results) {
    const why = `${style}/${layers}: ${JSON.stringify(standby)}`;
    assert.ok(Math.abs(standby.offset) <= 1, why);
    assert.ok(standby.height <= standby.hpHeight + 170, why);
    assert.ok(standby.ref && standby.gap >= 0, why);
    for (const item of [standby, cooling, dhw]) {
      assert.deepEqual(item.branchesSeparate, [true, true, true, true], "supply and return paths meet only at their intended junctions");
      assert.equal(item.ends[0].x, item.ends[1].x);
      assert.equal(item.ends[0].y, item.ends[1].y);
      assert.ok(item.ends[0].beforeY < item.ends[0].y, "hot return approaches from above");
      assert.ok(item.ends[1].beforeY > item.ends[1].y, "cold return approaches from below");
      assert.ok(Math.abs(item.hpReturn.start.x - item.ends[0].x) < 0.6 && Math.abs(item.hpReturn.start.y - item.ends[0].y) < 0.6, "common return starts at the junction");
      assert.ok(item.height === standby.height, "operating state does not change geometry");
    }
    assert.deepEqual(standby.flows, [false, false, false, false, false, false]);
    assert.equal(standby.hotDistribution, true);
    assert.equal(standby.coldDistribution, false);
    assert.deepEqual(cooling.flows, [true, true, false, false, true, true]);
    assert.deepEqual(dhw.flows, [true, true, true, true, false, false]);
    assert.equal(dhw.coldDistribution, true, "stored cooling can supply the floor during hot-water production");
  }
  assert.deepEqual(pageErrors, []);
});

test("unavailable cold temperature is neutral and idle branches do not borrow hot water colour (#74)", async () => {
  const result = await page.evaluate(({ plant, states }) => {
    const outcomes = [];
    for (const layout of ["full", "narrow"]) for (const layered of [false, true]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ ...plant, layout, pv: false, solar: false, cooling_buffer: layered ? { top: "sensor.cold_buffer_top", bottom: "sensor.cold_buffer_bottom" } : { temp: "sensor.cold_buffer_top" } });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      const root = card.shadowRoot;
      const temp = (state) => ({ state, attributes: { unit_of_measurement: "°C" } });
      function colors(element, attr) {
        const id = element.getAttribute(attr).match(/#([^)]*)/)[1];
        return [...root.querySelector(`#${id}`).querySelectorAll("stop")].map((s) => s.getAttribute("stop-color"));
      }
      function read(top, bottom, running = false) {
        hass.states = { ...hass.states, ...states, "sensor.cold_buffer_top": temp(top), "sensor.cold_buffer_bottom": temp(bottom), "sensor.hp_flow_temperature": temp("55"), "sensor.hp_return_temperature": temp("45"), "binary_sensor.compressor": { state: "on", attributes: {} }, "binary_sensor.hp_cooling": { state: running ? "on" : "off", attributes: {} }, "binary_sensor.cooling_circuit_pump": { state: "off", attributes: {} } };
        card.hass = { ...hass };
        const tank = root.querySelector('[data-part="cooling-buffer"]');
        const branches = ["flow-hp-cold", "return-hp-cold", "flow-trunk-cold", "return-trunk-cold"].map((part) => root.querySelector(`.hpfc-pipe-group[data-part="${part}"]`));
        return { tank: colors(tank.querySelector(".hpfc-tank-fill"), "fill"), pipes: branches.map((branch) => colors(branch.querySelector(".hpfc-pipe"), "stroke")), stopped: branches.map((branch) => branch.classList.contains("hpfc-stopped")) };
      }
      outcomes.push({ layout, layered, missing: read("unavailable", "unknown"), known: read(layered ? "unavailable" : "16.4", "16.4"), missingAgain: read("unavailable", "unknown"), active: read("unavailable", "unknown", true) });
      card.remove();
    }
    return outcomes;
  }, { plant: COOLING_PLANT, states: COOLING_STATES });
  const grey = "#9ca3af";
  for (const item of result) {
    for (const missing of [item.missing, item.missingAgain]) {
      assert.deepEqual(missing.tank, [grey, grey, grey]);
      assert.deepEqual(missing.pipes, Array.from({length: 4}, () => [grey, grey]));
      assert.deepEqual(missing.stopped, [true, true, true, true]);
    }
    assert.ok(item.known.tank.every((color) => color !== grey));
    assert.ok(item.known.pipes.flat().every((color) => color !== grey));
    assert.deepEqual(item.active.stopped, [false, false, true, true], "unknown temperature does not suppress valid charge feedback");
  }
});

test("combined storage routes charging below or above the plate independently of station draw (#81)", async () => {
  const results = await page.evaluate(({ plant, states }) => {
    const results = [];
    for (const layout of ["dhw-dual", "narrow", "full"]) for (const style of ["classic", "technical", "soft"]) for (const cold of [false, true]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ ...plant, layout, style, pv: false, solar: false,
        heatpump: { ...plant.heatpump, status: "sensor.hp_active_mode" },
        buffer: { ...plant.buffer, combined: true },
        dhw: { ...plant.dhw, type: "station", changeover_valve: "sensor.diverter", pump: "binary_sensor.station", flow_rate: "sensor.station_flow" },
        cooling_buffer: cold ? { temp: "sensor.cold_buffer_top" } : false,
      });
      document.body.appendChild(card);
      const hass = window.makeHass("de");
      const state = (state) => ({ state, attributes: {} });
      const read = (mode, compressor, valve, pump, flow) => {
        hass.states = { ...hass.states, ...states,
          "sensor.hp_active_mode": state(mode), "binary_sensor.compressor": state(compressor),
          "binary_sensor.hp_cooling": state(mode === "Cooling" ? "on" : "off"),
          "sensor.diverter": state(valve), "binary_sensor.station": state(pump),
          "sensor.station_flow": state(flow),
        };
        card.hass = { ...hass };
        const root = card.shadowRoot;
        const part = name => root.querySelector(`.hpfc-pipe-group[data-part="${name}"]`);
        const flowing = name => part(name) ? !part(name).classList.contains("hpfc-stopped") : null;
        const path = name => part(name)?.querySelector(".hpfc-pipe");
        const end = name => path(name)?.getPointAtLength(path(name).getTotalLength());
        const start = name => path(name)?.getPointAtLength(0);
        const point = p => p && [p.x, p.y];
        const common = cold ? "flow-hp-hot" : "flow-hp";
        const junction = end(common);
        const samples = name => {
          const p = path(name);
          if (!p || !junction) return [];
          const points = [];
          for (let d = 0; d < p.getTotalLength(); d += 2) {
            const point = p.getPointAtLength(d);
            if (Math.hypot(point.x - junction.x, point.y - junction.y) > 12) points.push(point);
          }
          return points;
        };
        const paths = [common, "flow-hp-heating-zone", "flow-hp-dhw-zone"].map(samples);
        const separate = paths.every((a, i) => paths.slice(i + 1).every(b =>
          a.every(x => b.every(y => Math.hypot(x.x - y.x, x.y - y.y) > 2))));
        const line = root.querySelector(".hpfc-zone-line").getBBox().y;
        return { common: flowing(common), heating: flowing("flow-hp-heating-zone"), separate,
          water: flowing("flow-hp-dhw-zone"), cold: flowing("flow-hp-cold"), station: flowing("flow-dhw"),
          line, upper: point(end("flow-hp-dhw-zone")), lower: point(end("flow-hp-heating-zone")),
          junction: [point(end(common)), point(start("flow-hp-dhw-zone")), point(start("flow-hp-heating-zone"))],
          valve: Boolean(root.querySelector(".hpfc-diverter")), stationReturn: flowing("return-dhw"),
        };
      };
      results.push({ layout, style, cold,
        heat: read("Heating", "on", "Heizen", "off", "0"),
        water: read("Hot water", "on", "Warmwasser", "off", "0"),
        draw: read("Heating", "on", "Heizen", "on", "8"),
        standby: read("Standby", "off", "Warmwasser", "off", "0"),
        conflictingStandby: read("Standby", "on", "Warmwasser", "off", "0"),
        idleDraw: read("Standby", "off", "Warmwasser", "on", "8"),
        unknown: read("Heating", "on", "unavailable", "off", "0"),
        defrost: read("Defrosting", "on", "Heizen", "off", "0"),
        cooling: read("Cooling", "on", "Heizen", "off", "0"),
      });
      card.remove();
    }
    return results;
  }, { plant: COOLING_PLANT, states: COOLING_STATES });
  for (const result of results) {
    const why = `${result.layout}/${result.style}/${result.cold}`;
    const { heat, water, draw, standby, conflictingStandby, idleDraw, unknown, defrost, cooling } = result;
    assert.ok(heat.valve && heat.upper && heat.lower && heat.separate, why);
    assert.ok(heat.upper[1] < heat.line && heat.lower[1] > heat.line, why);
    assert.equal(heat.upper[0], heat.lower[0], why);
    assert.deepEqual(heat.junction, [heat.junction[0], heat.junction[0], heat.junction[0]], why);
    const activity = row => [row.common, row.heating, row.water, row.station];
    assert.deepEqual(activity(heat), [true, true, false, false], why);
    assert.deepEqual(activity(water), [true, false, true, false], why);
    assert.deepEqual(activity(draw), [true, true, false, true], why);
    assert.deepEqual(activity(standby), [false, false, false, false], why);
    assert.deepEqual(activity(conflictingStandby), [false, false, false, false], why);
    assert.deepEqual(activity(idleDraw), [false, false, false, true], why);
    assert.deepEqual(activity(unknown), [true, false, false, false], why);
    assert.equal(defrost.heating, false, why);
    assert.equal(defrost.water, false, why);
    if (result.cold) {
      assert.deepEqual(activity(cooling), [false, false, false, false], why);
      assert.equal(cooling.cold, true, why);
    }
    if (result.layout !== "narrow") {
      assert.equal(draw.stationReturn, true, why);
      assert.equal(water.stationReturn, false, why);
    }
  }
  assert.deepEqual(pageErrors, []);
});

test("combined charging uses configured binary polarity and preserves the unconfigured single-port schematic (#81)", async () => {
  const cases = await page.evaluate(({ plant, states }) => {
    const cases = [];
    for (const layout of ["dhw-dual", "narrow"]) for (const invert of [false, true, null]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ ...plant, layout, pv: false, solar: false, cooling_buffer: false,
        buffer: { ...plant.buffer, combined: true },
        dhw: { ...plant.dhw, type: "station", changeover_valve: invert === null ? undefined : { entity: "binary_sensor.test_diverter", invert } },
      });
      document.body.appendChild(card);
      const hass = window.makeHass("en");
      const read = state => {
        hass.states = { ...hass.states, ...states,
          "binary_sensor.compressor": { state: "on", attributes: {} },
          "binary_sensor.test_diverter": { state, attributes: {} },
        };
        card.hass = { ...hass };
        const root = card.shadowRoot;
        const flow = name => {
          const g = root.querySelector(`.hpfc-pipe-group[data-part="${name}"]`);
          return g ? !g.classList.contains("hpfc-stopped") : null;
        };
        return [flow("flow-hp-heating-zone"), flow("flow-hp-dhw-zone")];
      };
      cases.push({ invert, on: read("on"), off: read("off"), unknown: read("unknown") });
      card.remove();
    }
    return cases;
  }, { plant: COOLING_PLANT, states: COOLING_STATES });
  for (const { invert, on, off, unknown } of cases) {
    assert.deepEqual(on, invert === null ? [null, null] : [invert, !invert]);
    assert.deepEqual(off, invert === null ? [null, null] : [!invert, invert]);
    assert.deepEqual(unknown, invert === null ? [null, null] : [false, false]);
  }
  assert.deepEqual(pageErrors, []);
});

test("iDM Web valve Vorrang selects only the upper DHW zone (#81 field retest)", async () => {
  const results = await page.evaluate(({ plant, states }) => {
    const results = [];
    for (const layout of ["dhw-dual", "narrow", "full"]) for (const style of ["classic", "technical", "soft"]) for (const cold of [false, true]) {
      const card = document.createElement("heatpump-flow-card");
      card.setConfig({ ...plant, layout, style, pv: false, solar: false,
        heatpump: { ...plant.heatpump, status: "sensor.hp_active_mode" },
        buffer: { ...plant.buffer, combined: true },
        // Textual positions name the physical route, even with binary inversion configured.
        dhw: { ...plant.dhw, type: "station", changeover_valve: { entity: "sensor.diverter", invert: true }, pump: "binary_sensor.station", flow_rate: "sensor.station_flow" },
        cooling_buffer: cold ? { temp: "sensor.cold_buffer_top" } : false,
      });
      document.body.appendChild(card);
      const hass = window.makeHass("de");
      const state = state => ({ state, attributes: {} });
      const read = (mode, compressor, valve, pump = "off", flow = "0") => {
        hass.states = { ...hass.states, ...states,
          "sensor.hp_active_mode": state(mode), "binary_sensor.compressor": state(compressor),
          "binary_sensor.hp_cooling": state("off"), "sensor.diverter": state(valve),
          "binary_sensor.station": state(pump), "sensor.station_flow": state(flow),
        };
        card.hass = { ...hass };
        const root = card.shadowRoot;
        const active = name => {
          const part = root.querySelector(`.hpfc-pipe-group[data-part="${name}"]`);
          return part ? !part.classList.contains("hpfc-stopped") : null;
        };
        return [active(cold ? "flow-hp-hot" : "flow-hp"), active("flow-hp-heating-zone"), active("flow-hp-dhw-zone"), active("flow-dhw")];
      };
      results.push({ layout, style, cold,
        heat: read("Heating", "on", "Heizen"),
        dhw: read("DHW", "on", "Vorrang"),
        trimmed: read("DHW", "on", " VORRANG "),
        normal: read("DHW", "on", "Warmwasser"),
        standby: read("Standby", "off", "Vorrang"),
        defrost: read("Defrosting", "on", "Vorrang"),
        unknown: read("DHW", "on", "Vorrangmodus"),
        unavailable: read("DHW", "on", "unavailable"),
        stationDraw: read("DHW", "on", "Vorrang", "on", "8"),
        inactiveDraw: read("Standby", "off", "Vorrang", "on", "8"),
      });
      card.remove();
    }
    return results;
  }, { plant: COOLING_PLANT, states: COOLING_STATES });
  for (const r of results) {
    const why = `${r.layout}/${r.style}/${r.cold}`;
    assert.deepEqual(r.heat, [true, true, false, false], why);
    for (const key of ["dhw", "trimmed", "normal"]) assert.deepEqual(r[key], [true, false, true, false], `${why}/${key}`);
    assert.deepEqual(r.standby, [false, false, false, false], why);
    assert.deepEqual(r.defrost.slice(1, 3), [false, false], why);
    for (const key of ["unknown", "unavailable"]) assert.deepEqual(r[key], [true, false, false, false], `${why}/${key}`);
    assert.deepEqual(r.stationDraw, [true, false, true, true], why);
    assert.deepEqual(r.inactiveDraw, [false, false, false, true], why);
  }
  assert.deepEqual(pageErrors, []);
});
