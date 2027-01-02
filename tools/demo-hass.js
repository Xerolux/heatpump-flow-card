/* A minimal Home Assistant stand-in used for previews, screenshots and tests. */
window.demoStates = {
  "switch.heat_pump": { entity_id: "switch.heat_pump", state: "on", attributes: { friendly_name: "Heat pump" } },
  "binary_sensor.compressor": { entity_id: "binary_sensor.compressor", state: "on", attributes: {} },
  "sensor.hp_operating_mode": { entity_id: "sensor.hp_operating_mode", state: "heating", attributes: {} },
  "select.system_mode": {
    entity_id: "select.system_mode",
    state: "Automatic",
    attributes: {
      friendly_name: "System mode",
      options: ["Standby", "Automatic", "Away", "Hot water only", "Heating/cooling only"],
    },
  },
  "sensor.hp_power": { entity_id: "sensor.hp_power", state: "2140", attributes: { unit_of_measurement: "W", device_class: "power" } },
  "sensor.hp_cop": { entity_id: "sensor.hp_cop", state: "4.3", attributes: {} },
  "sensor.hp_flow_temperature": { entity_id: "sensor.hp_flow_temperature", state: "38.4", attributes: { unit_of_measurement: "°C", device_class: "temperature" } },
  "sensor.hp_return_temperature": { entity_id: "sensor.hp_return_temperature", state: "32.1", attributes: { unit_of_measurement: "°C", device_class: "temperature" } },
  "sensor.outside_temperature": { entity_id: "sensor.outside_temperature", state: "-2.5", attributes: { unit_of_measurement: "°C", device_class: "temperature" } },
  "sensor.compressor_load": { entity_id: "sensor.compressor_load", state: "72", attributes: { unit_of_measurement: "%" } },

  "sensor.buffer_top": { entity_id: "sensor.buffer_top", state: "46.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.buffer_middle": { entity_id: "sensor.buffer_middle", state: "39.2", attributes: { unit_of_measurement: "°C" } },
  "sensor.buffer_bottom": { entity_id: "sensor.buffer_bottom", state: "28.6", attributes: { unit_of_measurement: "°C" } },
  "sensor.buffer_charge": { entity_id: "sensor.buffer_charge", state: "68", attributes: { unit_of_measurement: "%" } },

  "switch.hot_water": { entity_id: "switch.hot_water", state: "on", attributes: { friendly_name: "Hot water" } },
  "sensor.dhw_temperature": { entity_id: "sensor.dhw_temperature", state: "52.4", attributes: { unit_of_measurement: "°C" } },
  "number.dhw_setpoint": {
    entity_id: "number.dhw_setpoint",
    state: "55",
    attributes: { friendly_name: "Hot water setpoint", unit_of_measurement: "°C", min: 35, max: 65, step: 0.5 },
  },
  "button.dhw_boost": { entity_id: "button.dhw_boost", state: "unknown", attributes: { friendly_name: "One-time charge" } },
  "climate.circuit_a": {
    entity_id: "climate.circuit_a",
    state: "heat",
    attributes: {
      friendly_name: "Heating circuit A",
      hvac_modes: ["off", "auto", "heat", "cool"],
      hvac_action: "heating",
      current_temperature: 21.6,
      temperature: 21.5,
      min_temp: 15,
      max_temp: 30,
      target_temp_step: 0.5,
    },
  },
  "binary_sensor.dhw_pump": { entity_id: "binary_sensor.dhw_pump", state: "on", attributes: {} },

  "sensor.pv_power": { entity_id: "sensor.pv_power", state: "3480", attributes: { unit_of_measurement: "W", device_class: "power" } },
  "sensor.battery_soc": { entity_id: "sensor.battery_soc", state: "84", attributes: { unit_of_measurement: "%" } },

  "sensor.collector_temperature": { entity_id: "sensor.collector_temperature", state: "61.5", attributes: { unit_of_measurement: "°C" } },
  "binary_sensor.solar_pump": { entity_id: "binary_sensor.solar_pump", state: "on", attributes: {} },
  "sensor.solar_yield": { entity_id: "sensor.solar_yield", state: "12.4", attributes: { unit_of_measurement: "kWh" } },
  "sensor.solar_return_temperature": { entity_id: "sensor.solar_return_temperature", state: "31.0", attributes: { unit_of_measurement: "°C" } },

  "switch.circuit_a": { entity_id: "switch.circuit_a", state: "on", attributes: { friendly_name: "Radiators" } },
  "sensor.circuit_a_flow": { entity_id: "sensor.circuit_a_flow", state: "42.0", attributes: { unit_of_measurement: "°C" } },
  "sensor.circuit_a_return": { entity_id: "sensor.circuit_a_return", state: "34.5", attributes: { unit_of_measurement: "°C" } },
  "binary_sensor.circuit_a_pump": { entity_id: "binary_sensor.circuit_a_pump", state: "on", attributes: {} },
  "sensor.circuit_a_mixer": { entity_id: "sensor.circuit_a_mixer", state: "64", attributes: { unit_of_measurement: "%" } },
  "sensor.living_room_temperature": { entity_id: "sensor.living_room_temperature", state: "21.6", attributes: { unit_of_measurement: "°C" } },

  "switch.circuit_b": { entity_id: "switch.circuit_b", state: "on", attributes: { friendly_name: "Underfloor heating" } },
  "sensor.circuit_b_flow": { entity_id: "sensor.circuit_b_flow", state: "29.8", attributes: { unit_of_measurement: "°C" } },
  "sensor.circuit_b_return": { entity_id: "sensor.circuit_b_return", state: "25.2", attributes: { unit_of_measurement: "°C" } },
  "binary_sensor.circuit_b_pump": { entity_id: "binary_sensor.circuit_b_pump", state: "off", attributes: {} },
  "sensor.circuit_b_mixer": { entity_id: "sensor.circuit_b_mixer", state: "30", attributes: { unit_of_measurement: "%" } },
  "sensor.bathroom_temperature": { entity_id: "sensor.bathroom_temperature", state: "23.4", attributes: { unit_of_measurement: "°C" } },
};

// Four circuits in different states: A and C are being served, B and D are not.
const circuitModes = {
  "select.circuit_a_mode": "Normal",
  "select.circuit_b_mode": "Time program",
  "select.circuit_c_mode": "Normal",
  "select.circuit_d_mode": "Off",
};
for (const [entity, state] of Object.entries(circuitModes)) {
  window.demoStates[entity] = {
    entity_id: entity,
    state,
    attributes: {
      friendly_name: `Mode circuit ${entity.slice(-6, -5).toUpperCase()}`,
      options: ["Off", "Time program", "Normal", "Eco", "Manual heating", "Manual cooling"],
    },
  };
}
window.demoStates["binary_sensor.circuit_c_pump"] = {
  entity_id: "binary_sensor.circuit_c_pump",
  state: "on",
  attributes: {},
};
window.demoStates["binary_sensor.circuit_d_pump"] = {
  entity_id: "binary_sensor.circuit_d_pump",
  state: "off",
  attributes: {},
};
window.demoStates["sensor.circuit_c_flow"] = {
  entity_id: "sensor.circuit_c_flow",
  state: "35.2",
  attributes: { unit_of_measurement: "°C" },
};
window.demoStates["sensor.circuit_d_flow"] = {
  entity_id: "sensor.circuit_d_flow",
  state: "24.1",
  attributes: { unit_of_measurement: "°C" },
};

// Second heat generator, an element in the tank, and a defrost cycle
window.demoStates["sensor.hp_status"] = {
  entity_id: "sensor.hp_status",
  state: "defrost",
  attributes: { friendly_name: "Operating state" },
};
window.demoStates["binary_sensor.aux_heat"] = {
  entity_id: "binary_sensor.aux_heat",
  state: "on",
  attributes: { friendly_name: "Second heat generator" },
};
window.demoStates["sensor.aux_heat_power"] = {
  entity_id: "sensor.aux_heat_power",
  state: "3000",
  attributes: { friendly_name: "Element power", unit_of_measurement: "W", device_class: "power" },
};
for (const [entity, state] of Object.entries({
  "sensor.hp_ref_discharge_temperature": "96.4",
  "sensor.hp_ref_condenser_temperature": "52.8",
  "sensor.hp_ref_liquid_line_temperature": "43.2",
  "sensor.hp_ref_suction_gas_temperature": "30.7",
})) {
  window.demoStates[entity] = {
    entity_id: entity,
    state,
    attributes: { unit_of_measurement: "°C", device_class: "temperature" },
  };
}
// The two sides of the refrigerant loop (#52): the pressure at the condenser
// and at the evaporator, each with the saturation temperature the controller
// computes from it. No sensor measures those two.
for (const [entity, state] of Object.entries({
  "sensor.hp_ref_condenser_pressure": "18.4",
  "sensor.hp_ref_suction_pressure": "4.1",
})) {
  window.demoStates[entity] = {
    entity_id: entity,
    state,
    attributes: { unit_of_measurement: "bar", device_class: "pressure" },
  };
}
for (const [entity, state] of Object.entries({
  "sensor.hp_ref_condensation_temperature": "51.1",
  "sensor.hp_ref_evaporation_temperature": "8.9",
})) {
  window.demoStates[entity] = {
    entity_id: entity,
    state,
    attributes: { unit_of_measurement: "°C", device_class: "temperature" },
  };
}
// The iPump's only notion of what it is doing: an active-mode sensor whose
// value reads "hotwater" while it loads the tank (#51).
window.demoStates["sensor.hp_active_mode"] = {
  entity_id: "sensor.hp_active_mode",
  state: "hotwater",
  attributes: { friendly_name: "Active mode" },
};
// Room setpoints for the room-vs-target deviation bar (#53): one clearly below
// its reading, one clearly above, so the bar fills both ways in the demo.
for (const [entity, state] of Object.entries({
  "number.room_setpoint": "20.0",
  "number.radiator_setpoint": "24.0",
})) {
  window.demoStates[entity] = {
    entity_id: entity,
    state,
    attributes: { friendly_name: "Room setpoint", unit_of_measurement: "°C", min: 10, max: 30, step: 0.5 },
  };
}
// A wood stove: a second, hand-fed heat source feeding the buffer alongside
// the heat pump.
window.demoStates["binary_sensor.wood_stove"] = {
  entity_id: "binary_sensor.wood_stove",
  state: "on",
  attributes: { friendly_name: "Wood stove burning" },
};
window.demoStates["sensor.wood_stove_flow_temperature"] = {
  entity_id: "sensor.wood_stove_flow_temperature",
  state: "68.4",
  attributes: { friendly_name: "Wood stove flow", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["sensor.wood_stove_return_temperature"] = {
  entity_id: "sensor.wood_stove_return_temperature",
  state: "52.1",
  attributes: { friendly_name: "Wood stove return", unit_of_measurement: "°C", device_class: "temperature" },
};
// A pellet boiler and a district heating station: heat sources in the heat
// pump's place, with the readings any of them reports. A boiler has no COP
// and no compressor; a district heating station has a primary loop instead.
window.demoStates["binary_sensor.burner_running"] = {
  entity_id: "binary_sensor.burner_running",
  state: "on",
  attributes: { friendly_name: "Burner" },
};
window.demoStates["sensor.boiler_power"] = {
  entity_id: "sensor.boiler_power",
  state: "12600",
  attributes: { friendly_name: "Boiler output", unit_of_measurement: "W" },
};
window.demoStates["sensor.boiler_flow_temperature"] = {
  entity_id: "sensor.boiler_flow_temperature",
  state: "64.2",
  attributes: { friendly_name: "Boiler flow", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["sensor.boiler_return_temperature"] = {
  entity_id: "sensor.boiler_return_temperature",
  state: "51.7",
  attributes: { friendly_name: "Boiler return", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["binary_sensor.district_station_running"] = {
  entity_id: "binary_sensor.district_station_running",
  state: "on",
  attributes: { friendly_name: "District heating station" },
};
window.demoStates["sensor.district_power"] = {
  entity_id: "sensor.district_power",
  state: "9800",
  attributes: { friendly_name: "District heating output", unit_of_measurement: "W" },
};
window.demoStates["sensor.district_flow_temperature"] = {
  entity_id: "sensor.district_flow_temperature",
  state: "66.9",
  attributes: { friendly_name: "District heating flow", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["sensor.district_return_temperature"] = {
  entity_id: "sensor.district_return_temperature",
  state: "49.4",
  attributes: { friendly_name: "District heating return", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["sensor.district_primary_temperature"] = {
  entity_id: "sensor.district_primary_temperature",
  state: "81.3",
  attributes: { friendly_name: "Primary flow", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["switch.tank_heater"] = {
  entity_id: "switch.tank_heater",
  state: "on",
  attributes: { friendly_name: "Immersion heater" },
};
window.demoStates["sensor.tank_heater_power"] = {
  entity_id: "sensor.tank_heater_power",
  state: "2450",
  attributes: { friendly_name: "Immersion heater power", unit_of_measurement: "W", device_class: "power" },
};

// A string of inverters and two batteries: the card adds the powers up and
// averages the states of charge.
const inverters = { pv_inverter_1: 1180, pv_inverter_2: 980, pv_inverter_3: 760, pv_inverter_4: 560 };
for (const [key, watts] of Object.entries(inverters)) {
  window.demoStates[`sensor.${key}`] = {
    entity_id: `sensor.${key}`,
    state: String(watts),
    attributes: {
      friendly_name: `Inverter ${key.slice(-1)}`,
      unit_of_measurement: "W",
      device_class: "power",
    },
  };
}
for (const [key, soc] of Object.entries({ battery_1_soc: 84, battery_2_soc: 78 })) {
  window.demoStates[`sensor.${key}`] = {
    entity_id: `sensor.${key}`,
    state: String(soc),
    attributes: { friendly_name: `Battery ${key.slice(8, 9)}`, unit_of_measurement: "%" },
  };
}

window.demoStates["sensor.hp_flow_rate"] = {
  entity_id: "sensor.hp_flow_rate",
  state: "18.4",
  attributes: { friendly_name: "Flow rate", unit_of_measurement: "l/min" },
};
window.demoStates["sensor.dhw_flow_rate"] = {
  entity_id: "sensor.dhw_flow_rate",
  state: "7.2",
  attributes: { friendly_name: "Hot water flow", unit_of_measurement: "l/min" },
};
window.demoStates["sensor.dhw_top_temperature"] = {
  entity_id: "sensor.dhw_top_temperature",
  state: "54.8",
  attributes: { friendly_name: "Hot water top", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["sensor.dhw_bottom_temperature"] = {
  entity_id: "sensor.dhw_bottom_temperature",
  state: "47.9",
  attributes: { friendly_name: "Hot water bottom", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["binary_sensor.dhw_circulation_pump"] = {
  entity_id: "binary_sensor.dhw_circulation_pump",
  state: "on",
  attributes: { friendly_name: "Hot water circulation" },
};
window.demoStates["sensor.hp_thermal_power"] = {
  entity_id: "sensor.hp_thermal_power",
  state: "6.2",
  attributes: { friendly_name: "Thermal power", unit_of_measurement: "kW" },
};
// A hydraulically separated plant: the heat pump's intermediate circuit and
// the heating circuit it feeds through a heat exchanger, each with a pair of
// probes of its own.
for (const [key, value, name] of [
  ["intermediate_flow_temperature", "43.8", "Intermediate circuit, flow"],
  ["intermediate_return_temperature", "39.3", "Intermediate circuit, return"],
  ["heating_flow_temperature", "41.3", "Heating circuit, flow"],
  ["heating_return_temperature", "38.4", "Heating circuit, return"],
]) {
  window.demoStates[`sensor.${key}`] = {
    entity_id: `sensor.${key}`,
    state: value,
    attributes: { friendly_name: name, unit_of_measurement: "°C", device_class: "temperature" },
  };
}
window.demoStates["binary_sensor.hp_alarm"] = {
  entity_id: "binary_sensor.hp_alarm",
  state: "on",
  attributes: { friendly_name: "Sum alarm" },
};
window.demoStates["sensor.hp_message"] = {
  entity_id: "sensor.hp_message",
  state: "Error 123 · high pressure",
  attributes: { friendly_name: "Internal message" },
};
window.demoStates["sensor.hp_reason"] = {
  entity_id: "sensor.hp_reason",
  state: "Hot water",
  attributes: { friendly_name: "Demand reason" },
};
window.demoStates["sensor.hp_smart_grid"] = {
  entity_id: "sensor.hp_smart_grid",
  state: "Yellow",
  attributes: { friendly_name: "Smart grid" },
};
window.demoStates["sensor.hp_cycles_today"] = {
  entity_id: "sensor.hp_cycles_today",
  state: "12",
  attributes: { friendly_name: "Compressor starts today" },
};
window.demoStates["sensor.hp_defrosts_today"] = {
  entity_id: "sensor.hp_defrosts_today",
  state: "1",
  attributes: { friendly_name: "Defrost starts today" },
};
// A cooling pass: cold flow, cold return, and a circuit that reports it.
window.demoStates["sensor.hp_status_cool"] = {
  entity_id: "sensor.hp_status_cool",
  state: "cool",
  attributes: { friendly_name: "Operating state" },
};
window.demoStates["sensor.hp_flow_cool"] = {
  entity_id: "sensor.hp_flow_cool",
  state: "16.2",
  attributes: { friendly_name: "Flow (cooling)", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["sensor.hp_return_cool"] = {
  entity_id: "sensor.hp_return_cool",
  state: "19.8",
  attributes: { friendly_name: "Return (cooling)", unit_of_measurement: "°C", device_class: "temperature" },
};
window.demoStates["climate.circuit_cool"] = {
  entity_id: "climate.circuit_cool",
  state: "cool",
  attributes: {
    friendly_name: "Cooling circuit",
    hvac_modes: ["off", "auto", "heat", "cool"],
    hvac_action: "cooling",
    current_temperature: 25.4,
    temperature: 23.0,
    min_temp: 15,
    max_temp: 30,
    target_temp_step: 0.5,
  },
};
window.demoStates["sensor.solar_flow_temperature"] = {
  entity_id: "sensor.solar_flow_temperature",
  state: "58.2",
  attributes: { friendly_name: "Solar flow", unit_of_measurement: "°C" },
};
window.demoStates["sensor.tank_heater_temperature"] = {
  entity_id: "sensor.tank_heater_temperature",
  state: "48.6",
  attributes: { friendly_name: "Element temperature", unit_of_measurement: "°C" },
};
window.demoStates["select.tank_heater_mode"] = {
  entity_id: "select.tank_heater_mode",
  state: "Automatic",
  attributes: { friendly_name: "Element mode", options: ["Off", "Automatic", "Boost"] },
};

// Energy counters for the day's balance and the seasonal performance
// factor: today's counters as plain sensors, lifetime totals whose window
// work the card does itself, from the recorder's sums.
window.demoStates["sensor.hp_energy_thermal_today"] = {
  entity_id: "sensor.hp_energy_thermal_today",
  state: "12.4",
  attributes: { friendly_name: "Thermal energy today", unit_of_measurement: "kWh", device_class: "energy", state_class: "total_increasing" },
};
window.demoStates["sensor.hp_energy_electric_today"] = {
  entity_id: "sensor.hp_energy_electric_today",
  state: "4.1",
  attributes: { friendly_name: "Electrical energy today", unit_of_measurement: "kWh", device_class: "energy", state_class: "total_increasing" },
};
window.demoStates["sensor.hp_thermal_energy_total"] = {
  entity_id: "sensor.hp_thermal_energy_total",
  state: "8420.5",
  attributes: { friendly_name: "Thermal energy total", unit_of_measurement: "kWh", device_class: "energy", state_class: "total_increasing" },
};
window.demoStates["sensor.hp_electric_energy_total"] = {
  entity_id: "sensor.hp_electric_energy_total",
  state: "2210.3",
  attributes: { friendly_name: "Electrical energy total", unit_of_measurement: "kWh", device_class: "energy", state_class: "total_increasing" },
};
window.demoStates["sensor.hp_eer"] = {
  entity_id: "sensor.hp_eer",
  state: "3.4",
  attributes: { friendly_name: "EER", unit_of_measurement: "" },
};
// Natural cooling: the compressor sleeps, only the cold is carried.
window.demoStates["sensor.hp_status_passive"] = {
  entity_id: "sensor.hp_status_passive",
  state: "Natural cooling",
  attributes: { friendly_name: "Operating state" },
};
window.demoStates["binary_sensor.hp_passive_cooling"] = {
  entity_id: "binary_sensor.hp_passive_cooling",
  state: "on",
  attributes: { friendly_name: "Natural cooling active" },
};

// A day in the life of the demo plant, one character per minute, newest last:
// a cold night with a defrost, two hot-water cycles, a morning and an evening
// of heating, and a cooling afternoon in between - what the card's record of
// the last 24 hours looks like on a plant that was watched all day.
window.demoTimelinePattern = () => {
  const cells = [];
  const push = (minutes, state) => {
    for (let i = 0; i < minutes; i++) cells.push(state);
  };
  push(90, "idle");
  push(240, "heat");
  push(12, "defrost");
  push(150, "heat");
  push(28, "water");
  push(40, "heat");
  push(130, "idle");
  push(35, "water");
  push(95, "idle");
  push(200, "cool");
  push(60, "idle");
  push(14, "defrost");
  push(226, "heat");
  push(30, "water");
  push(100, "heat");
  push(120, "idle");
  return cells;
};

window.serviceCalls = [];

// Long-term statistics the way the recorder serves them: one series per
// entity, hourly buckets. The two demo meters deliberately differ - W rows
// without a unit against kW rows with one, epoch-second timestamps against
// ISO strings - so every normalization path the card knows stays covered.
window.demoStatistics = (ids, startTime, endTime) => {
  // The recorder's buckets are aligned, so the demo's are too: whole minutes,
  // whichever timestamp format a row then carries.
  const end = Math.floor((endTime ? Date.parse(endTime) : Date.now()) / 60000) * 60000;
  const start = Math.floor((startTime ? Date.parse(startTime) : end - 24 * 3600000) / 60000) * 60000;
  const shapes = {
    "sensor.hp_power": { kind: "power", base: 400, amp: 1900, unit: null, time: "s" },
    "sensor.hp_thermal_power": { kind: "power", base: 1.4, amp: 4.9, unit: "kW", time: "iso" },
    // A COP answers in means, like any unitless reading.
    "sensor.hp_cop": { kind: "reading", base: 3.1, amp: 1.5, unit: null, time: "iso" },
    // Energy totals answer with a running `sum` and the `change` that led to
    // it: only the change is what a bucket added, the sum is what the
    // counter has counted since it started.
    "sensor.hp_thermal_energy_total": { kind: "energy", base: 1.4, amp: 0.9, unit: "kWh", time: "ms", total: 8420.5 },
    "sensor.hp_electric_energy_total": { kind: "energy", base: 0.45, amp: 0.25, unit: "kWh", time: "s", total: 2210.3 },
    // A temperature answers in minima and maxima per bucket.
    "sensor.outside_temperature": { kind: "temp", base: 6, amp: 2.2, unit: null, time: "iso" },
  };
  const result = {};
  for (const id of ids || []) {
    const shape = shapes[id];
    if (!shape) {
      result[id] = [];
      continue;
    }
    const rows = [];
    const hours = Math.max(1, Math.round((end - start) / 3600000));
    // A day of compressor cycles: quiet at night, busy around noon.
    const phase = (index) => Math.max(0, Math.sin((index / hours) * Math.PI * 2 - Math.PI / 2));
    // The counter grows while the plant runs, and stands still at night.
    const adds = [];
    for (let index = 0; index < hours; index++) {
      const p = phase(index);
      adds.push(Number((shape.base * (0.25 + p) + shape.amp * p * p).toFixed(3)));
    }
    // A lifetime counter ends the window where its sensor stands; the row
    // before the window is where the first change starts.
    const sums = [];
    let running = shape.total || adds.reduce((sum, add) => sum + add, 0);
    for (let index = hours - 1; index >= 0; index--) {
      sums[index] = Number(running.toFixed(3));
      running -= adds[index];
    }
    const before = Number(running.toFixed(3));
    for (let index = 0; index < hours; index++) {
      const t = end - (hours - index) * 3600000;
      const p = phase(index);
      const stamp = (at) =>
        shape.time === "s" ? Math.round(at / 1000) : shape.time === "iso" ? new Date(at).toISOString() : Math.round(at);
      const row = { start: stamp(t), end: stamp(t + 3600000) };
      if (shape.kind === "power" || shape.kind === "reading") {
        const mean = shape.base + shape.amp * p;
        row.mean = Number(mean.toFixed(2));
        row.min = Number((mean * 0.9).toFixed(2));
        row.max = Number((mean * 1.1).toFixed(2));
      } else if (shape.kind === "energy") {
        row.change = Number((sums[index] - (index ? sums[index - 1] : before)).toFixed(3));
        row.sum = sums[index];
        row.last_reset = null;
      } else if (shape.kind === "temp") {
        // the day's swing: cold at six, mild at three
        row.min = Number((shape.base - shape.amp + shape.amp * p).toFixed(1));
        row.max = Number((shape.base + shape.amp * p).toFixed(1));
        row.mean = Number(((row.min + row.max) / 2).toFixed(1));
      }
      if (shape.unit) row.unit = shape.unit;
      rows.push(row);
    }
    result[id] = rows;
  }
  return result;
};

window.makeHass = (language) => ({
  locale: { language: language || "en" },
  themes: {},
  config: { unit_system: { temperature: "°C" } },
  states: window.demoStates,
  callService: (domain, service, data) => {
    window.serviceCalls.push({ domain, service, data });
    return Promise.resolve();
  },
  callWS: (msg) => {
    if (msg && msg.type === "recorder/statistics_during_period") {
      return Promise.resolve(window.demoStatistics(msg.statistic_ids, msg.start_time, msg.end_time));
    }
    return Promise.reject(new Error(`demo: unsupported websocket message ${msg && msg.type}`));
  },
  formatEntityState: (stateObj) => {
    const unit = stateObj.attributes && stateObj.attributes.unit_of_measurement;
    const value = Number(stateObj.state);
    if (!Number.isFinite(value)) return stateObj.state;
    const text = value.toLocaleString(language || "en", { maximumFractionDigits: 1 });
    return unit ? `${text} ${unit}` : text;
  },
});

// The electrical side: what the plant does with the current when the heat
// pump is not asking for any.
for (const [id, state, unit, name] of [
  ["sensor.battery_power", "1820", "W", "Battery power"],
  ["sensor.grid_power", "-740", "W", "Grid power"],
  ["sensor.wallbox_power", "0", "W", "Wallbox"],
  ["sensor.house_power", "410", "W", "House"],
  ["sensor.hp_power_idle", "0", "W", "Heat pump power"],
]) {
  window.demoStates[id] = {
    entity_id: id,
    state,
    attributes: { friendly_name: name, unit_of_measurement: unit, device_class: "power" },
  };
}

// Minutes until the heat pump next defrosts, the way a controller counts
// them down - a plain number, so the card adds the unit.
window.demoStates["sensor.hp_defrost_in"] = {
  entity_id: "sensor.hp_defrost_in",
  state: "38",
  attributes: { friendly_name: "Next defrost in" },
};

// A combined storage while it heats the rooms: the changeover wording for
// heating, so that the circuits are the ones served (#64).
window.demoStates["sensor.hp_status_heating"] = {
  entity_id: "sensor.hp_status_heating",
  state: "heating",
  attributes: { friendly_name: "Operating state" },
};

// A tank that is already hotter than its target: enabled, but not charging.
window.demoStates["water_heater.dhw"] = {
  entity_id: "water_heater.dhw",
  state: "heat_pump",
  attributes: {
    friendly_name: "Hot water",
    current_temperature: 61.5,
    temperature: 48,
    operation_list: ["off", "eco", "heat_pump", "performance"],
    operation_mode: "heat_pump",
  },
};

// Custom consumers on the energy bus, plus a house reading that includes the
// heat pump - the flow-bus preview subtracts it again.
window.demoStates["sensor.airco_power"] = {
  entity_id: "sensor.airco_power",
  state: "640",
  attributes: { friendly_name: "Air conditioning", unit_of_measurement: "W", device_class: "power" },
};
window.demoStates["sensor.dryer_power"] = {
  entity_id: "sensor.dryer_power",
  state: "0",
  attributes: { friendly_name: "Dryer", unit_of_measurement: "W", device_class: "power" },
};

for (const [key, state] of Object.entries({ pv: 290, grid: 11403, battery: 0, house: 782, hp: 10, airco: 0, wallbox: 10893 })) {
  window.demoStates[`sensor.hub_${key}`] = {
    entity_id: `sensor.hub_${key}`, state: String(state), attributes: { unit_of_measurement: "W" },
  };
}
window.demoStates["binary_sensor.hub_compressor"] = { entity_id: "binary_sensor.hub_compressor", state: "off", attributes: {} };

// A cooling buffer beside a combined storage (#74): the heat pump making hot
// water while the underfloor circuit draws the cold it stored - two routing
// decisions, taken independently.
for (const [entity, state, friendly_name] of [
  ["sensor.cold_buffer_top", "16.5", "Cooling buffer, top"],
  ["sensor.cold_buffer_bottom", "18.2", "Cooling buffer, bottom"],
  ["sensor.cooling_circuit_flow", "16.8", "Flow (cooling circuit)"],
  ["sensor.cooling_circuit_return", "19.4", "Return (cooling circuit)"],
]) {
  window.demoStates[entity] = {
    entity_id: entity,
    state,
    attributes: { friendly_name, unit_of_measurement: "°C", device_class: "temperature" },
  };
}
window.demoStates["binary_sensor.cooling_circuit_pump"] = {
  entity_id: "binary_sensor.cooling_circuit_pump",
  state: "on",
  attributes: {},
};

// Separate synthetic feedback for the two combined storage demo scenes (#81).
window.demoStates["sensor.demo_valve_heating"] = { entity_id: "sensor.demo_valve_heating", state: "Heating", attributes: {} };
window.demoStates["sensor.demo_valve_water"] = { entity_id: "sensor.demo_valve_water", state: "Hot water", attributes: {} };
