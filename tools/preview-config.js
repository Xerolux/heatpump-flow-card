/* The layouts, wired to the demo entities from demo-hass.js. */
const heatpump = {
  name: "Heat pump",
  entity: "switch.heat_pump",
  state_entity: "binary_sensor.compressor",
  power: "sensor.hp_power",
  cop: "sensor.hp_cop",
  flow_temp: "sensor.hp_flow_temperature",
  return_temp: "sensor.hp_return_temperature",
  outside_temp: "sensor.outside_temperature",
  compressor: "sensor.compressor_load",
  mode: "select.system_mode",
  flow_rate: "sensor.hp_flow_rate",
};

const buffer = {
  name: "Buffer tank",
  top: "sensor.buffer_top",
  middle: "sensor.buffer_middle",
  bottom: "sensor.buffer_bottom",
  charge: "sensor.buffer_charge",
};

const radiators = {
  name: "Radiators",
  type: "radiator",
  entity: "switch.circuit_a",
  flow_temp: "sensor.circuit_a_flow",
  return_temp: "sensor.circuit_a_return",
  room_temp: "sensor.living_room_temperature",
  pump: "binary_sensor.circuit_a_pump",
  valve: "sensor.circuit_a_mixer",
  mode: "climate.circuit_a",
  target_temp: "climate.circuit_a",
};

const underfloor = {
  name: "Underfloor heating",
  type: "underfloor",
  entity: "switch.circuit_b",
  flow_temp: "sensor.circuit_b_flow",
  return_temp: "sensor.circuit_b_return",
  room_temp: "sensor.bathroom_temperature",
  pump: "binary_sensor.circuit_b_pump",
  valve: "sensor.circuit_b_mixer",
};

window.previewConfigs = {
  "wood-stove": {
    type: "custom:heatpump-flow-card",
    layout: "dual",
    title: "A wood stove alongside the heat pump",
    heatpump: { ...heatpump, name: "Vaillant Arotherm" },
    wood_stove: {
      name: "Wood stove",
      entity: "binary_sensor.wood_stove",
      state_entity: "binary_sensor.wood_stove",
      flow_temp: "sensor.wood_stove_flow_temperature",
      return_temp: "sensor.wood_stove_return_temperature",
    },
    buffer,
    circuits: [radiators, underfloor],
  },
  extras: {
    type: "custom:heatpump-flow-card",
    layout: "dhw-dual",
    title: "Defrosting, with the element in the tank running",
    heatpump: {
      ...heatpump,
      status: "sensor.hp_status",
      aux_heat: "binary_sensor.aux_heat",
      aux_heat_power: "sensor.aux_heat_power",
      alarm: "binary_sensor.hp_alarm",
      message: "sensor.hp_message",
      cycles_today: "sensor.hp_cycles_today",
      defrosts_today: "sensor.hp_defrosts_today",
      ref_discharge_temp: "sensor.hp_ref_discharge_temperature",
      ref_condenser_temp: "sensor.hp_ref_condenser_temperature",
      ref_liquid_temp: "sensor.hp_ref_liquid_line_temperature",
      ref_suction_temp: "sensor.hp_ref_suction_gas_temperature",
      ref_condenser_pressure: "sensor.hp_ref_condenser_pressure",
      ref_suction_pressure: "sensor.hp_ref_suction_pressure",
      ref_condensation_temp: "sensor.hp_ref_condensation_temperature",
      ref_evaporation_temp: "sensor.hp_ref_evaporation_temperature",
      // Superheat and subcooling, computed from the loop's own sensors.
      ref_superheat: { calculate: true },
      ref_subcooling: { calculate: true },
    },
    buffer: {
      ...buffer,
      heater: { entity: "switch.tank_heater", name: "AC-Thor" },
      heater_power: "sensor.tank_heater_power",
      heater_temp: "sensor.tank_heater_temperature",
      heater_mode: "select.tank_heater_mode",
    },
    dhw: {
      name: "Hot water",
      entity: "switch.hot_water",
      temp: "sensor.dhw_temperature",
      top: "sensor.dhw_top_temperature",
      bottom: "sensor.dhw_bottom_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
      circulation: "binary_sensor.dhw_circulation_pump",
      flow_rate: "sensor.dhw_flow_rate",
      status: "sensor.hp_active_mode",
      boost: "button.dhw_boost",
    },
    circuits: [radiators, underfloor],
  },
  "dhw-dual": {
    type: "custom:heatpump-flow-card",
    layout: "dhw-dual",
    title: "Without PV and solar thermal",
    heatpump,
    buffer,
    dhw: {
      name: "Hot water",
      entity: "switch.hot_water",
      temp: "sensor.dhw_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
      boost: "button.dhw_boost",
    },
    circuits: [radiators, underfloor],
  },
  "pv-dual": {
    type: "custom:heatpump-flow-card",
    layout: "pv-dual",
    title: "With PV, without solar thermal",
    heatpump,
    buffer,
    pv: { name: "Photovoltaics", power: "sensor.pv_power", battery: "sensor.battery_soc" },
    circuits: [radiators, underfloor],
  },
  circuits: {
    type: "custom:heatpump-flow-card",
    layout: "full",
    title: "Four circuits, each with its own state",
    pv: false,
    solar: false,
    dhw: false,
    heatpump,
    buffer,
    circuits: [
      {
        name: "Heating circuit A",
        type: "radiator",
        mode: "select.circuit_a_mode",
        pump: "binary_sensor.circuit_a_pump",
        flow_temp: "sensor.circuit_a_flow",
        return_temp: "sensor.circuit_a_return",
        room_temp: "sensor.living_room_temperature",
      },
      {
        name: "Heating circuit B",
        type: "underfloor",
        mode: "select.circuit_b_mode",
        pump: "binary_sensor.circuit_b_pump",
        flow_temp: "sensor.circuit_b_flow",
        return_temp: "sensor.circuit_b_return",
        room_temp: "sensor.bathroom_temperature",
      },
      {
        name: "Heating circuit C",
        type: "underfloor",
        mode: "select.circuit_c_mode",
        pump: "binary_sensor.circuit_c_pump",
        flow_temp: "sensor.circuit_c_flow",
      },
      {
        name: "Heating circuit D",
        type: "fancoil",
        mode: "select.circuit_d_mode",
        pump: "binary_sensor.circuit_d_pump",
        flow_temp: "sensor.circuit_d_flow",
      },
    ],
  },
  advanced: {
    type: "custom:heatpump-flow-card",
    layout: "dual",
    title: "Without a buffer tank, four circuits",
    buffer: false,
    flow_speed: 1.4,
    heatpump,
    dhw: {
      name: "Hot water",
      entity: "switch.hot_water",
      temp: "sensor.dhw_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
      boost: "button.dhw_boost",
    },
    circuits: [
      radiators,
      underfloor,
      { name: "Fan coil, office", type: "fancoil", flow_temp: "sensor.circuit_a_flow", pump: "binary_sensor.circuit_a_pump" },
      { name: "Pool heating", type: "pool", flow_temp: "sensor.circuit_b_flow", return_temp: "sensor.circuit_b_return", pump: "binary_sensor.solar_pump" },
    ],
  },
  compact: {
    type: "custom:heatpump-flow-card",
    layout: "compact",
    title: "Heating, compact",
    heatpump,
    buffer,
    circuits: [radiators],
  },
  single: {
    type: "custom:heatpump-flow-card",
    layout: "single",
    heatpump,
    // one layer and an element, like a plant that only meters the buffer top
    // and the AC-Thor in it - the element sits below the lone pill
    buffer: {
      name: "Buffer tank",
      top: "sensor.buffer_top",
      heater: { entity: "sensor.tank_heater_power", name: "AC-Thor", threshold: 20 },
      heater_power: "sensor.tank_heater_power",
      heater_temp: "sensor.tank_heater_temperature",
    },
    circuits: [underfloor],
  },
  cooling: {
    type: "custom:heatpump-flow-card",
    layout: "direct-dual",
    title: "Cooling",
    heatpump: {
      ...heatpump,
      status: "sensor.hp_status_passive",
      passive_cooling: "binary_sensor.hp_passive_cooling",
      cop: undefined,
      eer: { calculate: true, power: "sensor.hp_power", thermal_power: "sensor.hp_thermal_power", sparkline: true },
      flow_temp: "sensor.hp_flow_cool",
      return_temp: "sensor.hp_return_cool",
    },
    buffer: false,
    circuits: [
      // reports what it does: hvac_action "cooling"
      { name: "Cooling circuit", type: "fancoil", entity: "climate.circuit_cool", flow_temp: "sensor.hp_flow_cool" },
      // without a signal of its own it follows the plant
      { ...underfloor, mode: undefined, entity: undefined, pump: "binary_sensor.circuit_a_pump", flow_temp: "sensor.hp_flow_cool" },
    ],
  },
  dual: {
    type: "custom:heatpump-flow-card",
    layout: "dual",
    title: "Heat pump and heating circuits",
    heatpump,
    buffer,
    circuits: [radiators, underfloor],
  },
  full: {
    type: "custom:heatpump-flow-card",
    layout: "full",
    title: "Heating plant",
    heatpump: {
      ...heatpump,
      power: { entity: "sensor.hp_power", sparkline: true },
      thermal_power: { entity: "sensor.hp_thermal_power", sparkline: true },
      outside_temp: { entity: "sensor.outside_temperature", day_min_max: true },
      energy_thermal: "sensor.hp_energy_thermal_today",
      energy_electric: "sensor.hp_energy_electric_today",
      spf: {
        thermal: "sensor.hp_thermal_energy_total",
        electric: "sensor.hp_electric_energy_total",
        period: "year",
      },
      reason: "sensor.hp_reason",
      smart_grid: "sensor.hp_smart_grid",
      cycles_today: "sensor.hp_cycles_today",
      defrosts_today: "sensor.hp_defrosts_today",
    },
    buffer,
    dhw: {
      name: "Hot water",
      entity: "switch.hot_water",
      temp: "sensor.dhw_temperature",
      top: "sensor.dhw_top_temperature",
      bottom: "sensor.dhw_bottom_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
      circulation: "binary_sensor.dhw_circulation_pump",
      flow_rate: "sensor.dhw_flow_rate",
      boost: "button.dhw_boost",
    },
    pv: {
      name: "Photovoltaics",
      // four inverters and two batteries, folded into one value each
      power: [
        "sensor.pv_inverter_1",
        "sensor.pv_inverter_2",
        "sensor.pv_inverter_3",
        "sensor.pv_inverter_4",
      ],
      battery: ["sensor.battery_1_soc", "sensor.battery_2_soc"],
    },
    solar: {
      name: "Solar thermal",
      collector_temp: "sensor.collector_temperature",
      flow_temp: "sensor.solar_flow_temperature",
      pump: "binary_sensor.solar_pump",
      yield: "sensor.solar_yield",
      return_temp: "sensor.solar_return_temperature",
    },
    circuits: [radiators, underfloor],
  },

  // The electrical side, with the heat pump in standby: the sun is on the
  // roof, and every watt of it goes to the battery and the grid.
  electrics: {
    type: "custom:heatpump-flow-card",
    layout: "full",
    title: "Heating plant",
    heatpump: { ...heatpump, power: "sensor.hp_power_idle", state_entity: undefined, entity: "switch.heat_pump" },
    buffer,
    dhw: {
      name: "Hot water",
      entity: "switch.hot_water",
      temp: "sensor.dhw_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
      boost: "button.dhw_boost",
    },
    pv: {
      name: "Photovoltaics",
      power: [
        "sensor.pv_inverter_1",
        "sensor.pv_inverter_2",
        "sensor.pv_inverter_3",
        "sensor.pv_inverter_4",
      ],
      battery: ["sensor.battery_1_soc", "sensor.battery_2_soc"],
      battery_power: "sensor.battery_power",
      grid_power: "sensor.grid_power",
      wallbox: "sensor.wallbox_power",
      house: "sensor.house_power",
    },
    solar: {
      name: "Solar thermal",
      collector_temp: "sensor.collector_temperature",
      flow_temp: "sensor.solar_flow_temperature",
      pump: "binary_sensor.solar_pump",
      yield: "sensor.solar_yield",
      return_temp: "sensor.solar_return_temperature",
    },
    circuits: [radiators, underfloor],
  },

  // The same plant with the light energy bus: round nodes on one line,
  // custom consumers, and a house reading that no longer counts the heat
  // pump twice.
  "energy-flow": {
    type: "custom:heatpump-flow-card",
    layout: "full",
    title: "Energy bus, round nodes",
    electrics_style: "flow",
    heatpump: { ...heatpump, power: "sensor.hp_power_idle" },
    buffer,
    dhw: {
      name: "Hot water",
      entity: "switch.hot_water",
      temp: "sensor.dhw_temperature",
      target_temp: "number.dhw_setpoint",
      pump: "binary_sensor.dhw_pump",
      boost: "button.dhw_boost",
    },
    pv: {
      name: "Photovoltaics",
      power: [
        "sensor.pv_inverter_1",
        "sensor.pv_inverter_2",
        "sensor.pv_inverter_3",
        "sensor.pv_inverter_4",
      ],
      battery: ["sensor.battery_1_soc", "sensor.battery_2_soc"],
      battery_power: "sensor.battery_power",
      grid_power: "sensor.grid_power",
      wallbox: "sensor.wallbox_power",
      house: { entity: "sensor.house_power", subtract: ["heatpump"] },
      consumers: [
        { entity: "sensor.airco_power", name: "Airco" },
        { entity: "sensor.dryer_power", name: "Dryer" },
      ],
    },
    solar: {
      name: "Solar thermal",
      collector_temp: "sensor.collector_temperature",
      flow_temp: "sensor.solar_flow_temperature",
      pump: "binary_sensor.solar_pump",
      yield: "sensor.solar_yield",
      return_temp: "sensor.solar_return_temperature",
    },
    circuits: [radiators, underfloor],
  },
};

window.previewConfigs["energy-hub"] = {
  type: "custom:heatpump-flow-card", layout: "direct", title: "Energy hub · estimated distribution",
  electrics_style: "hub",
  heatpump: { ...heatpump, name: "Xtend Warmtepomp", power: "sensor.hub_hp", state_entity: "binary_sensor.hub_compressor", cop: null, compressor: null },
  pv: {
    power: "sensor.hub_pv", grid_power: "sensor.hub_grid",
    battery_power: "sensor.hub_battery", battery: "sensor.battery_soc",
    wallbox: "sensor.hub_wallbox", house: { entity: "sensor.hub_house", subtract: ["heatpump", "consumers"] },
    flow_threshold: 25, consumers: [{ entity: "sensor.hub_airco", name: "Airco" }],
  },
  circuits: [underfloor],
};

// One column: the plant stacked, for dashboard columns half a phone wide.
window.previewConfigs.narrow = {
  type: "custom:heatpump-flow-card",
  layout: "narrow",
  title: "Heating plant, one column",
  heatpump: window.previewConfigs.full.heatpump,
  buffer,
  dhw: window.previewConfigs.full.dhw,
  circuits: [radiators, underfloor],
};

// A hydraulic separation: the heat pump fills the tank through a heat
// exchanger, so there are two circuits and four temperatures to show (#44).
window.previewConfigs.intermediate = {
  type: "custom:heatpump-flow-card",
  layout: "dual",
  title: "Intermediate circuit, hydraulically separated",
  heatpump: {
    ...heatpump,
    name: "iDM AERO ALM 6–15",
    flow_temp: "sensor.heating_flow_temperature",
    return_temp: "sensor.heating_return_temperature",
    intermediate_flow_temp: "sensor.intermediate_flow_temperature",
    intermediate_return_temp: "sensor.intermediate_return_temperature",
  },
  buffer,
  circuits: [radiators, underfloor],
};

// The last 24 hours under the plant: what it did, minute by minute,
// with the day's record seeded the way a watched plant would have kept it.
window.previewConfigs.timeline = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "The last 24 hours",
  timeline: true,
  heatpump: { ...heatpump, status: "sensor.hp_status_heating" },
  buffer,
  dhw: {
    name: "Hot water",
    entity: "switch.hot_water",
    temp: "sensor.dhw_temperature",
    target_temp: "number.dhw_setpoint",
    pump: "binary_sensor.dhw_pump",
    flow_rate: "sensor.dhw_flow_rate",
  },
  circuits: [radiators, underfloor],
};

// A pellet boiler in the heat pump's place: a flame over a tray of pellets,
// lit while the burner runs. The readouts, the pipes and the circuits stay as
// they are; the panel is named after what makes the heat.
window.previewConfigs.boiler = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "Pellet boiler",
  heatpump: {
    kind: "pellet",
    state_entity: "binary_sensor.burner_running",
    power: "sensor.boiler_power",
    flow_temp: "sensor.boiler_flow_temperature",
    return_temp: "sensor.boiler_return_temperature",
    outside_temp: "sensor.outside_temperature",
  },
  buffer,
  dhw: {
    name: "Hot water",
    entity: "switch.hot_water",
    temp: "sensor.dhw_temperature",
    target_temp: "number.dhw_setpoint",
    pump: "binary_sensor.dhw_pump",
    flow_rate: "sensor.dhw_flow_rate",
  },
  circuits: [radiators, underfloor],
};

// A district heating station: a heat exchanger in the outdoor unit's ring,
// the network's loop handing its heat to the house's across the plates. The
// primary flow stands in the readout the compressor would have.
window.previewConfigs["district-heating"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "District heating",
  heatpump: {
    kind: "district",
    state_entity: "binary_sensor.district_station_running",
    power: "sensor.district_power",
    flow_temp: "sensor.district_flow_temperature",
    return_temp: "sensor.district_return_temperature",
    compressor: { entity: "sensor.district_primary_temperature", name: "Primary" },
  },
  buffer,
  dhw: {
    name: "Hot water",
    entity: "switch.hot_water",
    temp: "sensor.dhw_temperature",
    target_temp: "number.dhw_setpoint",
    pump: "binary_sensor.dhw_pump",
    flow_rate: "sensor.dhw_flow_rate",
  },
  circuits: [radiators],
};

// The room-vs-target deviation bar (#53): one circuit below its target, one
// above, so the bar fills blue and red in the same card.
window.previewConfigs.deviation = {
  type: "custom:heatpump-flow-card",
  layout: "dual",
  title: "Room vs target",
  heatpump,
  buffer,
  circuits: [
    {
      name: "Underfloor heating",
      type: "underfloor",
      flow_temp: "sensor.circuit_b_flow",
      pump: "binary_sensor.circuit_b_pump",
      room_temp: "sensor.bathroom_temperature",
      target_temp: "number.room_setpoint",
      target_bar: true,
    },
    {
      name: "Radiators",
      type: "radiator",
      flow_temp: "sensor.circuit_a_flow",
      pump: "binary_sensor.circuit_a_pump",
      room_temp: "sensor.living_room_temperature",
      target_temp: "number.radiator_setpoint",
      target_bar: { range: 3 },
    },
  ],
};

// Hot water charged by the heat pump itself, ahead of the buffer (#64): the
// way a hydraulic station with a diverting valve builds it - the tank on the
// heat pump's own pipes, the buffer left to the heating circuits.
window.previewConfigs["dhw-from-heatpump"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "Hot water straight from the heat pump",
  heatpump: { ...heatpump, name: "aroTHERM plus" },
  buffer: { ...buffer, name: "Heating buffer" },
  dhw: { ...window.previewConfigs.full.dhw, source: "heatpump" },
  circuits: [radiators, underfloor],
};

// A combined (layered) storage (#64): one tank whose top zone holds the hot
// water and whose lower zone is the heating buffer - the valve selects the
// charging zone, the circuits draw below the line, and the hot-water panel
// shows what leaves the zone.
window.previewConfigs["combined-storage"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "One tank for hot water and heating",
  heatpump: { ...heatpump, status: "sensor.hp_status_heating" },
  buffer: {
    name: "Combined storage",
    top: "sensor.heating_flow_temperature",
    middle: "sensor.buffer_middle",
    bottom: "sensor.buffer_bottom",
    charge: "sensor.buffer_charge",
    combined: true,
    heater: { entity: "switch.tank_heater", name: "Backup heater" },
    heater_power: "sensor.tank_heater_power",
  },
  dhw: {
    name: "Hot water",
    temp: "sensor.dhw_temperature",
    top: "sensor.dhw_top_temperature",
    bottom: "sensor.dhw_bottom_temperature",
    target_temp: "number.dhw_setpoint",
    pump: "binary_sensor.dhw_pump",
    flow_rate: "sensor.dhw_flow_rate",
    changeover_valve: "sensor.demo_valve_heating",
  },
  circuits: [radiators, underfloor],
};

// A hydraulic separator where the buffer would be (#64): a slim vessel that
// only decouples the heat pump's loop from the circuits - here with the two
// loops' own temperatures (#44), the hot water charged by the heat pump ahead
// of it through its changeover valve, and the defrost countdown.
window.previewConfigs["hydraulic-separator"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "A hydraulic separator between the loops",
  heatpump: {
    ...heatpump,
    name: "iDM AERO ALM 6–15",
    flow_temp: "sensor.heating_flow_temperature",
    return_temp: "sensor.heating_return_temperature",
    intermediate_flow_temp: "sensor.intermediate_flow_temperature",
    intermediate_return_temp: "sensor.intermediate_return_temperature",
    defrost_in: "sensor.hp_defrost_in",
  },
  buffer: { name: "Hydraulic separator", separator: true },
  dhw: {
    ...window.previewConfigs["dhw-dual"].dhw,
    source: "heatpump",
    changeover_valve: "sensor.hp_active_mode",
  },
  circuits: [radiators, underfloor],
};

// Hot water without a tank of its own (#64): a fresh-water station heats the
// drinking water on demand, so the panel draws a heat exchanger in the tank's
// place - here fed from the buffer, the way a station usually takes its heat.
window.previewConfigs["dhw-station"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "Hot water on demand, without a tank",
  heatpump,
  buffer,
  dhw: {
    name: "Fresh-water station",
    entity: "switch.hot_water",
    temp: "sensor.dhw_temperature",
    target_temp: "number.dhw_setpoint",
    pump: "binary_sensor.dhw_pump",
    flow_rate: "sensor.dhw_flow_rate",
    type: "station",
  },
  circuits: [radiators, underfloor],
};

// A cooling buffer beside a combined storage (#74): the heat pump makes hot
// water - its active mode says so - while the underfloor circuit draws the
// cold it stored. Two routing decisions, taken independently: nothing flows
// between the tanks.
window.previewConfigs["cooling-buffer"] = {
  type: "custom:heatpump-flow-card",
  layout: "dhw-dual",
  title: "A cooling buffer beside the combined storage",
  heatpump: { ...heatpump, status: "sensor.hp_active_mode" },
  buffer: { ...window.previewConfigs["combined-storage"].buffer, heater: undefined, heater_power: undefined },
  dhw: { ...window.previewConfigs["combined-storage"].dhw, flow_rate: undefined, changeover_valve: "sensor.demo_valve_water" },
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
