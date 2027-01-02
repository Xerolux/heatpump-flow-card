/*!
 * heatpump-flow-card
 * An animated hydraulic scheme for Home Assistant: heat pump, buffer tank,
 * domestic hot water, PV, solar thermal and up to seven heating circuits.
 *
 * https://github.com/Xerolux/heatpump-flow-card
 * MIT License - Copyright (c) 2026 Xerolux
 */

(() => {
"use strict";

const CARD_VERSION = "1.33.3";

console.info(
  `%c HEATPUMP-FLOW-CARD %c v${CARD_VERSION} `,
  "color:#fff;background:#0369a1;font-weight:700;border-radius:3px 0 0 3px;padding:2px 4px",
  "color:#0369a1;background:#e0f2fe;font-weight:700;border-radius:0 3px 3px 0;padding:2px 4px"
);

/* Element names are global to the page, and this card's tag is generic enough
 * that another custom card can claim it first (a hydraulic scheme card from
 * another author uses the same idea, and the same name). Whichever script
 * loads first owns the name; a second definition would throw, or with a guard
 * silently lose. If the tag is taken when this file loads, the card registers
 * under a fallback name instead, so both cards keep working - such a setup
 * addresses this card as `type: custom:heatpump-flow-card-xerolux`.
 */
const CARD_ELEMENT_TAKEN = Boolean(window.customElements && customElements.get("heatpump-flow-card"));
const EDITOR_ELEMENT_TAKEN = Boolean(
  window.customElements && customElements.get("heatpump-flow-card-editor")
);
const CARD_TAG = CARD_ELEMENT_TAKEN ? "heatpump-flow-card-xerolux" : "heatpump-flow-card";
const EDITOR_TAG = EDITOR_ELEMENT_TAKEN
  ? "heatpump-flow-card-xerolux-editor"
  : "heatpump-flow-card-editor";
if (CARD_ELEMENT_TAKEN) {
  console.warn(
    "[heatpump-flow-card] the element <heatpump-flow-card> is already registered by another " +
      "card. This card is available as <heatpump-flow-card-xerolux> - use " +
      "`type: custom:heatpump-flow-card-xerolux` in your dashboard."
  );
}

const SVG_NS = "http://www.w3.org/2000/svg";

/* =========================================================================
 * Generic helpers
 * ========================================================================= */

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

function finiteNumber(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function isSafeUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed, window.location.href);
    return parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:";
  } catch (err) {
    return false;
  }
}

const TOGGLE_DOMAINS = new Set([
  "switch",
  "light",
  "fan",
  "input_boolean",
  "automation",
  "humidifier",
  "siren",
  "valve",
  "script",
]);

const ON_STATES = new Set([
  "on",
  "true",
  "open",
  "opening",
  "active",
  "running",
  "heat",
  "heating",
  "cool",
  "cooling",
  "auto",
  "home",
  "playing",
  "1",
]);

function domainOf(entityId) {
  return typeof entityId === "string" && entityId.includes(".")
    ? entityId.split(".")[0]
    : "";
}

function fireEvent(node, type, detail) {
  const event = new Event(type, { bubbles: true, cancelable: false, composed: true });
  event.detail = detail || {};
  node.dispatchEvent(event);
  return event;
}

/**
 * Config fields accept either a plain entity id or an object with extras:
 *   flow_temp: sensor.vl
 *   flow_temp: { entity: sensor.vl, name: "VL", decimals: 1, attribute: temperature }
 */
function asField(value) {
  if (!value) return null;
  if (typeof value === "string") return { entity: value };
  if (Array.isArray(value)) {
    const entities = value.filter((entry) => typeof entry === "string" && entry.includes("."));
    return entities.length ? { entity: entities[0], entities } : null;
  }
  if (typeof value === "object") {
    if (Array.isArray(value.entities)) {
      const entities = value.entities.filter((entry) => typeof entry === "string" && entry.includes("."));
      if (!entities.length) return null;
      return { ...value, entity: value.entity || entities[0], entities };
    }
    if (value.calculate === true) return { unit: "W", ...value };
    if (value.entity || value.attribute) return { ...value };
  }
  return null;
}

/** Every entity a field reads - one, or a whole string of inverters. */
function fieldEntities(field) {
  if (!field) return [];
  if (field.entities && field.entities.length) return field.entities;
  return field.entity ? [field.entity] : [];
}

function isTemperatureUnit(unit) {
  return typeof unit === "string" && (unit.includes("°") || unit === "K");
}

function isShareLike(unit) {
  return unit === "%" || unit === "°C" || unit === "°F" || unit === "K";
}

/**
 * How several entities become one number. Powers and energies add up, shares
 * and temperatures average - and `combine` overrides both.
 */
function combineValues(values, mode) {
  if (!values.length) return null;
  switch (mode) {
    case "avg":
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    case "min":
      return Math.min(...values);
    case "max":
      return Math.max(...values);
    case "first":
      return values[0];
    default:
      return values.reduce((sum, value) => sum + value, 0);
  }
}

function stateOf(hass, field) {
  if (!hass || !hass.states || !field) return undefined;
  const entities = fieldEntities(field);
  if (!entities.length) return undefined;
  for (const entity of entities) {
    const st = hass.states[entity];
    if (st && !isMissing(st)) return st;
  }
  return hass.states[entities[0]];
}

function isMissing(st) {
  return (
    !st ||
    st.state === undefined ||
    st.state === "unavailable" ||
    st.state === "unknown" ||
    st.state === "none" ||
    st.state === ""
  );
}

/** Raw value of a field, honouring an optional attribute. */
function rawValue(hass, field) {
  const st = stateOf(hass, field);
  if (!st) return undefined;
  if (field.attribute) return st.attributes ? st.attributes[field.attribute] : undefined;
  return st.state;
}

function singleNumber(hass, field) {
  const raw = rawValue(hass, field);
  if (raw === undefined || raw === null || raw === "") return null;
  const parsed = typeof raw === "number" ? raw : parseFloat(String(raw).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Numeric value of a field, several entities folded into one. */
function numberValue(hass, field) {
  if (!field) return null;
  const entities = fieldEntities(field);
  if (entities.length < 2) return singleNumber(hass, field);
  // A list adds and averages in the unit of its first reading: a kW meter
  // among W meters is converted first, not counted as raw watts.
  const unit = unitOf(hass, field);
  const values = entities
    .map((entity) => {
      const single = { ...field, entity, entities: undefined };
      const value = singleNumber(hass, single);
      return value === null ? null : convertUnit(value, unitOf(hass, single), unit);
    })
    .filter((value) => value !== null);
  if (!values.length) return null;
  return combineValues(values, field.combine || (isShareLike(unit) ? "avg" : "sum"));
}

const POWER_UNIT_FACTORS = { mW: 0.001, W: 1, kW: 1000, MW: 1000000, GW: 1000000000 };

/** Convert one power field to watts before comparing or balancing it. */
function powerWatts(hass, field) {
  if (!field || !field.entity) return null;
  const entities = fieldEntities(field);
  const values = (entities.length ? entities : [field.entity])
    .map((entity) => {
      const single = { ...field, entity, entities: undefined };
      const value = singleNumber(hass, single);
      if (value === null) return null;
      const unit = unitOf(hass, single);
      const factor = POWER_UNIT_FACTORS[unit] === undefined ? 1 : POWER_UNIT_FACTORS[unit];
      return value * factor;
    })
    .filter((value) => value !== null);
  if (!values.length) return null;
  const value = combineValues(values, field.combine || "sum");
  return field.invert ? -value : value;
}

/**
 * Signed power in watts. Meters disagree about which way is positive, so
 * `invert: true` flips the sign of one without touching the entity.
 */
function signedPower(hass, field) {
  return powerWatts(hass, field);
}

/* ---- sparklines: the day's curve behind a readout ------------------------
 *
 * A readout whose long form carries `sparkline: true` (or
 * `sparkline: { hours: n }`) draws the field's recent history as a quiet
 * area behind its label and value. The curve comes from the recorder's
 * long-term statistics - hourly buckets, refreshed every ten minutes - and
 * while those are missing (no recorder, no statistics recorded yet) the card
 * falls back to a ring buffer of live readings, one point per minute.
 * Whatever arrives is normalized when it is fetched: powers to watts, a
 * calculated COP to the quotient of two watt-normalized series, bucket by
 * bucket. So the live tip, drawn from the current state, always lands on
 * the same scale as the curve it closes.
 */

const SPARK_DEFAULT_HOURS = 24;
const SPARK_MIN_HOURS = 1;
const SPARK_MAX_HOURS = 168;
const SPARK_REFRESH_MS = 10 * 60 * 1000;
const SPARK_BUFFER_STEP_MS = 60 * 1000;

/** Test seam: the preview can freeze time to exercise the ring buffer. */
function sparkNow() {
  return typeof window !== "undefined" && typeof window.__hpfcSparkNow === "function"
    ? window.__hpfcSparkNow()
    : Date.now();
}

function sparklineHours(field) {
  const option = field && field.sparkline;
  if (option && typeof option === "object" && Number.isFinite(option.hours)) {
    return Math.min(SPARK_MAX_HOURS, Math.max(SPARK_MIN_HOURS, option.hours));
  }
  return SPARK_DEFAULT_HOURS;
}

/**
 * The two series a calculated field is made of: a COP's thermal and
 * electrical meter, or a thermal output's draw and COP. Empty for a plain
 * field.
 */
function sparkInputs(field) {
  if (!field || field.calculate !== true) return [];
  if (field.thermal_power && field.power) return [field.thermal_power, field.power];
  if (field.power && field.cop) return [field.power, field.cop];
  return [];
}

/**
 * Whether a curve exists for this field: one entity behind it, or a
 * calculated value over exactly two single-entity inputs.
 * A string of entities has no single statistics series to plot.
 */
function sparkAvailable(field) {
  if (!field || !field.sparkline) return false;
  if (field.calculate === true) {
    const inputs = sparkInputs(field);
    return inputs.length === 2 && inputs.every((input) => fieldEntities(input).length === 1);
  }
  return fieldEntities(field).length === 1;
}

/** Stable identity across renders: the entities behind the curve. */
function sparkKey(field) {
  if (field.calculate === true) {
    const [first, second] = sparkInputs(field).map((input) => fieldEntities(input)[0]);
    return `${field.thermal_power ? "cop" : "th"}:${first}/${second}`;
  }
  const entity = fieldEntities(field)[0];
  return `${entity}${field.attribute ? `#${field.attribute}` : ""}`;
}

/** One bucket timestamp in milliseconds, whatever the recorder handed over. */
function statTime(value) {
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isFinite(num)) return num < 1e12 ? num * 1000 : num;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The mean of one statistics bucket, in whatever unit it was recorded. */
function statMean(row) {
  if (row.mean !== undefined && row.mean !== null) return row.mean;
  if (row.state !== undefined && row.state !== null) return Number(row.state);
  if (row.min !== undefined && row.max !== undefined) return (Number(row.min) + Number(row.max)) / 2;
  return null;
}

/**
 * Rows to points, oldest first, one number per bucket. Powers are brought to
 * watts - by the rows' own unit when they carry one, otherwise by the
 * entity's - so a kW meter and a W meter come out on the same scale.
 */
function statSeries(rows, fallbackUnit, pick, overrideUnit) {
  const points = [];
  // A field with a `unit` of its own reads every row in that unit, whatever
  // the recorder says the sensor reported - the curve then meets its live tip.
  let factor = overrideUnit !== undefined ? POWER_UNIT_FACTORS[overrideUnit] || 1 : undefined;
  for (const row of Array.isArray(rows) ? rows : []) {
    const t = statTime(row.start);
    const raw = pick(row);
    if (t === null || raw === null || !Number.isFinite(raw)) continue;
    if (factor === undefined && typeof row.unit === "string") {
      factor = POWER_UNIT_FACTORS[row.unit] !== undefined ? POWER_UNIT_FACTORS[row.unit] : 1;
    }
    const scale = factor !== undefined ? factor : POWER_UNIT_FACTORS[fallbackUnit] || 1;
    points.push({ t, v: raw * scale });
  }
  points.sort((a, b) => a.t - b.t);
  return points;
}

function statPoints(rows, fallbackUnit, overrideUnit) {
  return statSeries(rows, fallbackUnit, statMean, overrideUnit);
}

/** Two series joined bucket by bucket, where both have a number. */
function joinedSeries(rows, otherRows, fallbackUnit, otherUnit, combine, overrideUnit, otherOverride) {
  const other = new Map();
  for (const point of statSeries(otherRows, otherUnit, statMean, otherOverride)) other.set(point.t, point.v);
  const points = [];
  for (const point of statSeries(rows, fallbackUnit, statMean, overrideUnit)) {
    if (!other.has(point.t)) continue;
    const value = combine(point.v, other.get(point.t));
    if (value !== null) points.push({ t: point.t, v: value });
  }
  return points;
}

/** A calculated COP per bucket: thermal watts over electrical watts. */
function copPoints(thermalRows, electricRows, thermalUnit, electricUnit, thermalOverride, electricOverride) {
  return joinedSeries(
    thermalRows,
    electricRows,
    thermalUnit,
    electricUnit,
    (heat, draw) => (draw > 0 ? heat / draw : null),
    thermalOverride,
    electricOverride
  );
}

/** A calculated thermal output per bucket: electrical watts times the COP of that hour. */
function thermalPoints(powerRows, copRows, powerUnit, powerOverride) {
  return joinedSeries(
    powerRows,
    copRows,
    powerUnit,
    undefined,
    (watts, cop) => (cop > 0 ? watts * cop : null),
    powerOverride
  );
}

/** The recorder's answer, or null when it has nothing to say. */
async function fetchStatSeries(hass, entities, start, end, period) {
  const response = await hass.callWS({
    type: "recorder/statistics_during_period",
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
    period: period || "hour",
    statistic_ids: entities,
  });
  return response || {};
}

/** The curve's live value, on the same normalized scale as its points. */
function sparkLive(hass, field) {
  if (field.calculate === true) {
    const electric = powerWatts(hass, field.power);
    if (electric === null || electric <= 0) return null;
    if (field.thermal_power) {
      const heat = powerWatts(hass, field.thermal_power);
      return heat === null ? null : heat / electric;
    }
    // A thermal output calculated from the draw times a COP sensor.
    const factor = numberValue(hass, field.cop);
    return factor === null || factor <= 0 ? null : electric * factor;
  }
  const unit = unitOf(hass, field);
  if (POWER_UNIT_FACTORS[unit] !== undefined) return powerWatts(hass, field);
  return numberValue(hass, field);
}

/** One field's points, held by the card so a re-render keeps them. */
function sparkStoreEntry(card, key, field) {
  if (!card._sparkStore) card._sparkStore = {};
  if (!card._sparkStore[key]) {
    card._sparkStore[key] = { field, points: [], live: null, mode: null, lastFetch: 0, lastAppend: 0 };
  }
  return card._sparkStore[key];
}

/** Fetches one field's statistics and hands them to its curve. */
async function fetchSparkline(card, scene, spark) {
  const store = spark.store;
  const field = spark.field;
  const hass = scene.hass();
  const inputs = sparkInputs(field);
  const ids = inputs.length
    ? inputs.map((input) => fieldEntities(input)[0])
    : fieldEntities(field);
  let response = null;
  try {
    const now = sparkNow();
    response = await fetchStatSeries(hass, ids, now - spark.hours * 3600000, now, "hour");
  } catch (err) {
    response = null;
  }
  // The card may have redrawn while we waited - the old curve is gone.
  if (card._scene !== scene) return;
  if (response) {
    let points = [];
    if (inputs.length === 2) {
      const [first, second] = ids;
      points = field.thermal_power
        ? copPoints(
            response[first] || [],
            response[second] || [],
            unitOf(hass, inputs[0]),
            unitOf(hass, inputs[1]),
            inputs[0].unit,
            inputs[1].unit
          )
        : thermalPoints(response[first] || [], response[second] || [], unitOf(hass, inputs[0]), inputs[0].unit);
    } else {
      points = statPoints(response[ids[0]] || [], unitOf(hass, field), field.unit);
    }
    if (points.length) {
      store.points = points;
      store.mode = "stats";
      // The answer is kept for a card that returns; the pass over a tree that
      // is not in the document is not worth making.
      if (card.isConnected) spark.update(hass);
      return;
    }
  }
  // Nothing to plot from the recorder: the ring buffer takes over.
  store.mode = "buffer";
  if (card.isConnected) spark.update(hass);
}

/**
 * Called on every update pass: keeps the live tip moving, appends ring
 * buffer points while statistics are missing, and refreshes the fetches
 * often enough without ever asking twice inside one window.
 */
function advanceSparklines(card, scene, hass) {
  const now = sparkNow();
  for (const spark of scene.spark.values()) {
    const store = spark.store;
    store.live = sparkLive(hass, spark.field);
    if (store.mode === "stats") {
      // The last bucket is still running: say what it says right now.
      if (store.points.length && store.live !== null && Number.isFinite(store.live)) {
        store.points[store.points.length - 1].v = store.live;
      }
    } else if (store.live !== null && Number.isFinite(store.live) && now - store.lastAppend >= SPARK_BUFFER_STEP_MS) {
      store.lastAppend = now;
      store.points.push({ t: now, v: store.live });
      const cutoff = now - spark.hours * 3600000;
      while (store.points.length && store.points[0].t < cutoff) store.points.shift();
    }
    spark.update(hass);
    if (hass.callWS && now - store.lastFetch >= SPARK_REFRESH_MS) {
      store.lastFetch = now;
      // A rejected answer must not surface as an unhandled rejection; the
      // curve simply asks again at the next window.
      fetchSparkline(card, scene, spark).catch(() => {});
    }
  }
}

/* ---- statistics questions ------------------------------------------------
 *
 * The sparkline layer asks one kind of question ("the hourly means over this
 * window"); the chips below the plant ask others - the day's energy from the
 * buckets' changes, an outside temperature's range from their minima and
 * maxima, a seasonal performance factor as one energy sum over another. Same
 * recorder, same ten minute cadence: a question is registered once and its
 * answer is kept where the chip finds it on every update pass.
 */

const ENERGY_UNIT_FACTORS = { Wh: 0.001, kWh: 1, MWh: 1000, GWh: 1000000 };
const SPF_PERIODS = ["day", "week", "month", "year"];

/** Where a period begins, the way it reads on the wall: midnight, Monday,
 * the first of the month, the first of January. */
function startOfPeriod(period, now) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  if (period === "week") {
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  } else if (period === "month") {
    date.setDate(1);
  } else if (period === "year") {
    date.setMonth(0, 1);
  }
  return date.getTime();
}

/** The unit the recorder sums a power meter in: watts become watt-hours. */
const POWER_ENERGY_UNITS = { mW: "mWh", W: "Wh", kW: "kWh", MW: "MWh", GW: "GWh" };

/** kWh per unit of an energy reading. Null where the unit says nothing. */
function energyFactor(unit) {
  if (typeof unit !== "string" || !unit) return null;
  const energyUnit = ENERGY_UNIT_FACTORS[unit] !== undefined ? unit : POWER_ENERGY_UNITS[unit];
  return energyUnit === undefined ? null : ENERGY_UNIT_FACTORS[energyUnit];
}

const UNIT_FACTORS = { ...POWER_UNIT_FACTORS, ...ENERGY_UNIT_FACTORS };

/** A number from one unit of measure into another; unchanged where neither table knows them. */
function convertUnit(value, from, to) {
  if (from === to) return value;
  const source = UNIT_FACTORS[from];
  const target = UNIT_FACTORS[to];
  return source !== undefined && target !== undefined ? (value * source) / target : value;
}

/**
 * The energy a window saw, in kWh: what every bucket added to the counter.
 *
 * The recorder hands each row a running `sum` and the `change` that led to
 * it - only the change is the bucket's energy; the sums added up would count
 * everything that came before, once per hour. A counter that was reset inside
 * a bucket reports that reset as a negative change; what it has counted
 * since is its new sum. A row without a change (an older recorder) is read
 * as the step of the sum.
 */
function statEnergyTotal(rows, fallbackUnit) {
  const ordered = (Array.isArray(rows) ? rows : [])
    .filter((row) => row && statTime(row.start) !== null)
    .sort((a, b) => statTime(a.start) - statTime(b.start));
  let total = 0;
  let seen = false;
  let previous = null;
  for (const row of ordered) {
    const before = previous;
    previous = row;
    const factor = energyFactor(typeof row.unit === "string" ? row.unit : fallbackUnit);
    if (factor === null) continue;
    let change = null;
    if (Number.isFinite(row.change)) {
      change = row.change;
      if (
        change < 0 &&
        row.last_reset &&
        (!before || before.last_reset !== row.last_reset) &&
        Number.isFinite(row.sum)
      ) {
        change = row.sum;
      }
    } else if (before && Number.isFinite(row.sum) && Number.isFinite(before.sum)) {
      change = row.sum - before.sum;
    }
    if (change === null) continue;
    total += change * factor;
    seen = true;
  }
  return seen ? total : null;
}

/** The range a window covered: the smallest minimum to the largest maximum. */
function statRange(rows) {
  let min = null;
  let max = null;
  for (const row of Array.isArray(rows) ? rows : []) {
    const lo = row.min !== undefined && row.min !== null && Number.isFinite(row.min) ? row.min : null;
    const hi = row.max !== undefined && row.max !== null && Number.isFinite(row.max) ? row.max : null;
    if (lo !== null) min = min === null ? lo : Math.min(min, lo);
    if (hi !== null) max = max === null ? hi : Math.max(max, hi);
  }
  return min === null || max === null ? null : { min, max };
}

/** One field's answer, held by the card so a re-render keeps it. */
function statsStoreEntry(card, key) {
  if (!card._statsStore) card._statsStore = {};
  if (!card._statsStore[key]) card._statsStore[key] = { value: null, lastFetch: 0 };
  return card._statsStore[key];
}

/**
 * Registers one question: which entities, which window, and what the chip
 * reads out of the answer. `read(rowsById, hass)` returns the value to show
 * or null for "nothing to say yet". The card does the asking.
 */
function registerStats(scene, key, spec) {
  const store = statsStoreEntry(scene.card, key);
  scene.stats.set(key, { spec, store });
  return store;
}

/** Asks one question, keeps the answer, and lets the card redraw. */
async function fetchStats(card, scene, entry) {
  const { spec, store } = entry;
  const hass = scene.hass();
  const end = sparkNow();
  let response = null;
  try {
    response = await fetchStatSeries(hass, spec.ids(), spec.start(), end, spec.period || "hour");
  } catch (err) {
    response = null;
  }
  // The card may have redrawn while we waited - the old chips are gone.
  if (card._scene !== scene) return;
  store.value = response ? spec.read(response, hass) : null;
  if (card.isConnected) card._update();
}

/** Refreshes the registered questions, never twice inside one window. */
function advanceStats(card, scene, hass) {
  if (!hass.callWS) return;
  const now = sparkNow();
  for (const entry of scene.stats.values()) {
    if (now - entry.store.lastFetch < SPARK_REFRESH_MS) continue;
    entry.store.lastFetch = now;
    // Like the curves: a failed question is asked again next window.
    fetchStats(card, scene, entry).catch(() => {});
  }
}

/** Truthiness of a field: on-ish states, or a number above the threshold. */
const IDLE_ACTIONS = new Set(["off", "idle"]);

function isActive(hass, field) {
  if (!field) return false;
  const entities = fieldEntities(field);
  if (entities.length > 1) {
    return entities.some((entity) =>
      isActive(hass, { ...field, entity, entities: undefined })
    );
  }
  // An entity that reports what it is actually doing beats what it was told:
  // a climate set to "heat" that answers with hvac_action "idle" is not
  // heating, and drawing it as running would be a lie.
  if (hass && field.entity) {
    const st = hass.states[field.entity];
    const action = st && st.attributes ? st.attributes.hvac_action : undefined;
    if (action !== undefined && action !== null && action !== "") {
      return !IDLE_ACTIONS.has(String(action).toLowerCase());
    }
  }
  const raw = rawValue(hass, field);
  if (raw === undefined || raw === null) return false;
  if (typeof raw === "boolean") return raw;
  const num = numberValue(hass, field);
  if (num !== null) return num > (field.threshold !== undefined ? field.threshold : 0);
  return ON_STATES.has(String(raw).toLowerCase());
}

function unitOf(hass, field) {
  if (field && field.unit !== undefined) return field.unit;
  const st = stateOf(hass, field);
  const unit = st && st.attributes ? st.attributes.unit_of_measurement || "" : "";
  if (unit) return unit;
  if (field && field.attribute && String(field.attribute).includes("temp") && hass && hass.config) {
    const system = hass.config.unit_system;
    if (system && system.temperature) return system.temperature;
  }
  return unit;
}

/** Display text of a field, localized through Home Assistant when possible. */
function displayValue(hass, field, fallback) {
  const dash = fallback === undefined ? "–" : fallback;
  if (!hass || !field || !field.entity) return dash;

  // Several entities: show what they add up to (or average to).
  if (fieldEntities(field).length > 1) {
    const total = numberValue(hass, field);
    if (total === null) return dash;
    // The sum reads like its parts: formatted by Home Assistant, as a single
    // sensor would be - unless the field asks for its own digits or unit.
    const reference = stateOf(hass, field);
    if (
      field.decimals === undefined &&
      field.unit === undefined &&
      reference &&
      typeof hass.formatEntityState === "function"
    ) {
      try {
        return hass.formatEntityState({
          ...reference,
          state: String(total),
          attributes: { ...reference.attributes, unit_of_measurement: unitOf(hass, field) },
        });
      } catch (err) {
        /* fall through to the manual formatter */
      }
    }
    return formatNumber(hass, total, field) + suffix(unitOf(hass, field));
  }

  const st = hass.states ? hass.states[field.entity] : undefined;
  if (isMissing(st)) return dash;

  if (field.attribute) {
    const raw = rawValue(hass, field);
    if (raw === undefined || raw === null || raw === "") return dash;
    const num = numberValue(hass, field);
    if (num === null) return String(raw);
    return formatNumber(hass, num, field) + suffix(unitOf(hass, field));
  }

  const num = numberValue(hass, field);
  if (num !== null) {
    if (field.decimals !== undefined || field.unit !== undefined) {
      return formatNumber(hass, num, field) + suffix(unitOf(hass, field));
    }
    if (typeof hass.formatEntityState === "function") {
      try {
        return hass.formatEntityState(st);
      } catch (err) {
        /* fall through to the manual formatter */
      }
    }
    return formatNumber(hass, num, field) + suffix(unitOf(hass, field));
  }

  if (typeof hass.formatEntityState === "function") {
    try {
      return hass.formatEntityState(st);
    } catch (err) {
      /* fall through */
    }
  }
  return String(st.state);
}

function suffix(unit) {
  if (!unit) return "";
  return unit === "%" || unit === "°" ? unit : ` ${unit}`;
}

/** Pump feedback is a running signal, independent of HA's device-class wording. */
function pumpLabel(hass, field) {
  if (isMissing(stateOf(hass, field))) return "–";
  const raw = String(rawValue(hass, field) ?? "").trim().toLowerCase();
  const texts = textsFor(hass);
  const num = numberValue(hass, field);
  if (num !== null) {
    if (!unitOf(hass, field) && (num === 0 || num === 1)) return num ? texts.on : texts.off;
    return displayValue(hass, field);
  }
  if (["off", "false", "aus", "stopped", "idle", "inactive"].includes(raw)) return texts.off;
  if (ON_STATES.has(raw) || raw === "ein") return texts.on;
  return displayValue(hass, field);
}

/** Textual mixer outputs report drive direction, never an absolute valve position. */
function mixerState(hass, field) {
  if (isMissing(stateOf(hass, field))) return { text: "–", moving: false };
  const raw = String(rawValue(hass, field) ?? "").trim().toLowerCase();
  const texts = textsFor(hass);
  if (["auf", "opening"].includes(raw)) return { text: texts.opening, moving: true };
  if (["zu", "closing"].includes(raw)) return { text: texts.closing, moving: true };
  if (["aus", "off", "idle", "stop", "stopped"].includes(raw)) {
    return { text: texts.holding, moving: false };
  }
  return { text: displayValue(hass, field), moving: isActive(hass, field) };
}

function formatNumber(hass, value, field) {
  const decimals =
    field && field.decimals !== undefined
      ? field.decimals
      : Math.abs(value) >= 100 || Number.isInteger(value)
        ? 0
        : 1;
  // A value that rounds to zero has no sign: "-0.0" is a rounding artefact.
  if (Math.abs(value) < 10 ** -decimals / 2) value = 0;
  const locale = hass && hass.locale ? hass.locale.language : undefined;
  try {
    return value.toLocaleString(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  } catch (err) {
    return value.toFixed(decimals);
  }
}

/* =========================================================================
 * Colours
 * ========================================================================= */

const TEMP_STOPS = [
  [-10, [29, 78, 216]],
  [5, [59, 130, 246]],
  [15, [56, 189, 248]],
  [22, [148, 163, 184]],
  [30, [251, 191, 36]],
  [40, [249, 115, 22]],
  [50, [239, 68, 68]],
  [70, [185, 28, 28]],
];

const COLOR_FLOW = "#ef4444";
const COLOR_RETURN = "#3b82f6";
const COLOR_UNKNOWN = "#9ca3af";
const COLOR_SOLAR = "#f59e0b";
const COLOR_PV = "#fbbf24";

/* =========================================================================
 * Graphic styles: another look, the same drawing
 * =========================================================================
 * A style changes how the card looks - weights, radii, fills and a few
 * symbols - and never moves anything: every layout draws the same geometry in
 * every style, so labels, hit areas and the overlap rules hold alike. The
 * card wears its style as `data-hpfc-style` on its host, and CARD_STYLES
 * overrides the class rules under it. A style never sets a colour the Home
 * Assistant theme provides, so light and dark keep their contrast. `classic`
 * is the look the card always had; it is the default and is never written.
 */
const CARD_STYLES_LIST = ["classic", "technical", "soft"];

/** The style a configuration names, or `classic`. */
function styleOf(config) {
  return config && CARD_STYLES_LIST.includes(config.style) ? config.style : "classic";
}

/** The corner radius of a panel and of a storage tank, by style. */
function panelRadius(style) {
  return style === "technical" ? 3 : style === "soft" ? 22 : 16;
}
function tankRadius(style, radius) {
  return style === "technical" ? 5 : style === "soft" ? radius + 8 : radius;
}

/**
 * A temperature reading in Celsius - the scale the colour ramp and the card's
 * own °C rules work in, whatever unit the sensor reports. A plant in °F would
 * otherwise be coloured as if its Fahrenheit numbers were degrees Celsius.
 */
function tempCelsius(hass, field) {
  const value = numberValue(hass, field);
  if (value === null) return null;
  const unit = unitOf(hass, field);
  if (unit === "°F") return ((value - 32) * 5) / 9;
  if (unit === "K") return value - 273.15;
  return value;
}

function tempColor(celsius) {
  if (celsius === null || celsius === undefined || !Number.isFinite(celsius)) return null;
  const stops = TEMP_STOPS;
  if (celsius <= stops[0][0]) return rgb(stops[0][1]);
  if (celsius >= stops[stops.length - 1][0]) return rgb(stops[stops.length - 1][1]);
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (celsius >= t0 && celsius <= t1) {
      const f = (celsius - t0) / (t1 - t0);
      return rgb([
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ]);
    }
  }
  return rgb(stops[stops.length - 1][1]);
}

function rgb(triplet) {
  return `rgb(${triplet[0]}, ${triplet[1]}, ${triplet[2]})`;
}

/**
 * Temperature colour for text. Near-neutral values (roughly room temperature)
 * keep the theme text colour so they stay readable on light and dark cards.
 */
function tempTextColor(celsius) {
  const color = tempColor(celsius);
  if (!color) return null;
  const parts = color.match(/\d+/g);
  if (!parts) return null;
  const values = parts.map(Number);
  const chroma = Math.max(...values) - Math.min(...values);
  return chroma < 70 ? null : color;
}

/* =========================================================================
 * SVG primitives
 * ========================================================================= */

function svgEl(tag, attrs, children) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value === undefined || value === null || value === false) continue;
      node.setAttribute(key, String(value));
    }
  }
  if (children) {
    for (const child of children) {
      if (child) node.appendChild(child);
    }
  }
  return node;
}

function svgText(x, y, content, attrs) {
  const node = svgEl("text", { x, y, ...(attrs || {}) });
  node.textContent = content === undefined || content === null ? "" : String(content);
  return node;
}

/** Orthogonal polyline with rounded corners. */
function roundedPath(points, radius) {
  const pts = points.filter((point, index) => {
    if (index === 0) return true;
    const prev = points[index - 1];
    return prev[0] !== point[0] || prev[1] !== point[1];
  });
  if (pts.length < 2) return "";
  const r = radius === undefined ? 14 : radius;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const len1 = Math.hypot(cx - px, cy - py);
    const len2 = Math.hypot(nx - cx, ny - cy);
    if (!len1 || !len2) continue;
    const corner = Math.min(r, len1 / 2, len2 / 2);
    const ax = cx - ((cx - px) / len1) * corner;
    const ay = cy - ((cy - py) / len1) * corner;
    const bx = cx + ((nx - cx) / len2) * corner;
    const by = cy + ((ny - cy) / len2) * corner;
    d += ` L ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

/* =========================================================================
 * Tap / hold actions
 * ========================================================================= */

const TOGGLE_VIA_HOMEASSISTANT = new Set(["climate", "water_heater", "media_player", "cover"]);
const PRESS_SERVICES = {
  button: ["button", "press"],
  input_button: ["input_button", "press"],
  scene: ["scene", "turn_on"],
  script: ["script", "turn_on"],
};

const HVAC_LABELS = {
  en: {
    off: "Off",
    heat: "Heat",
    cool: "Cool",
    heat_cool: "Heat/Cool",
    auto: "Auto",
    dry: "Dry",
    fan_only: "Fan only",
    eco: "Eco",
    performance: "Boost",
    electric: "Electric",
    heat_pump: "Heat pump",
    gas: "Gas",
    high_demand: "High demand",
  },
  de: {
    off: "Aus",
    heat: "Heizen",
    cool: "Kühlen",
    heat_cool: "Heizen/Kühlen",
    auto: "Automatik",
    dry: "Entfeuchten",
    fan_only: "Nur Lüfter",
    eco: "Eco",
    performance: "Boost",
    electric: "Elektrisch",
    heat_pump: "Wärmepumpe",
    gas: "Gas",
    high_demand: "Hoher Bedarf",
  },
  fr: {
    off: "Arrêt",
    heat: "Chauffage",
    cool: "Climatisation",
    heat_cool: "Chauffage/Climatisation",
    auto: "Automatique",
    dry: "Déshumidification",
    fan_only: "Ventilation",
    eco: "Éco",
    performance: "Boost",
    electric: "Électrique",
    heat_pump: "Pompe à chaleur",
    gas: "Gaz",
    high_demand: "Demande élevée",
  },
  it: {
    off: "Spento",
    heat: "Riscaldamento",
    cool: "Raffreddamento",
    heat_cool: "Riscaldamento/Raffreddamento",
    auto: "Automatico",
    dry: "Deumidificazione",
    fan_only: "Solo ventilazione",
    eco: "Eco",
    performance: "Boost",
    electric: "Elettrico",
    heat_pump: "Pompa di calore",
    gas: "Gas",
    high_demand: "Alta richiesta",
  },
  nl: {
    off: "Uit",
    heat: "Verwarmen",
    cool: "Koelen",
    heat_cool: "Verwarmen/Koelen",
    auto: "Automatisch",
    dry: "Drogen",
    fan_only: "Alleen ventilatie",
    eco: "Eco",
    performance: "Boost",
    electric: "Elektrisch",
    heat_pump: "Warmtepomp",
    gas: "Gas",
    high_demand: "Hoge vraag",
  },
  pl: {
    off: "Wył.",
    heat: "Grzanie",
    cool: "Chłodzenie",
    heat_cool: "Grzanie/Chłodzenie",
    auto: "Automatyczny",
    dry: "Osuszanie",
    fan_only: "Tylko wentylator",
    eco: "Eco",
    performance: "Boost",
    electric: "Elektryczne",
    heat_pump: "Pompa ciepła",
    gas: "Gaz",
    high_demand: "Wysokie zapotrzebowanie",
  },
  cs: {
    off: "Vypnuto",
    heat: "Topení",
    cool: "Chlazení",
    heat_cool: "Topení/Chlazení",
    auto: "Automaticky",
    dry: "Odvlhčování",
    fan_only: "Jen ventilátor",
    eco: "Eko",
    performance: "Boost",
    electric: "Elektrické",
    heat_pump: "Tepelné čerpadlo",
    gas: "Plyn",
    high_demand: "Vysoká poptávka",
  },
};

/** Human readable label for a select option or an hvac mode. */
function optionLabel(hass, raw) {
  const key = String(raw);
  const language = hass && hass.locale && hass.locale.language ? hass.locale.language : "en";
  // Every language the card speaks names the modes; the rest reads English.
  const table = HVAC_LABELS[String(language).slice(0, 2).toLowerCase()] || HVAC_LABELS.en;
  if (table[key.toLowerCase()]) return table[key.toLowerCase()];
  const words = key.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Describes how an entity can be operated straight from the card:
 * a list of options, a setpoint stepper, a toggle, a press - or nothing.
 */
function controlModel(hass, entityId) {
  if (!hass || !entityId) return null;
  const st = hass.states ? hass.states[entityId] : undefined;
  if (!st) return null;
  const domain = domainOf(entityId);
  const attrs = st.attributes || {};
  const model = {
    entityId,
    title: attrs.friendly_name || entityId,
    kind: "none",
    options: null,
    stepper: null,
  };

  const temperatureUnit =
    (hass.config && hass.config.unit_system && hass.config.unit_system.temperature) || "°C";

  if (domain === "number" || domain === "input_number") {
    const min = finiteNumber(attrs.min, -50);
    const max = finiteNumber(attrs.max, 100);
    const step = finiteNumber(attrs.step, 1);
    model.kind = "stepper";
    model.stepper = {
      value: finiteNumber(st.state, clamp(0, min, max)),
      min,
      max,
      step: step > 0 ? step : 1,
      unit: attrs.unit_of_measurement || "",
      service: [domain, "set_value"],
      field: "value",
    };
  } else if (domain === "select" || domain === "input_select") {
    model.kind = "options";
    model.options = (attrs.options || []).map((option) => ({
      value: option,
      label: optionLabel(hass, option),
      active: st.state === option,
    }));
    model.optionService = [domain, "select_option"];
    model.optionField = "option";
  } else if (domain === "climate") {
    model.kind = "panel";
    model.options = (attrs.hvac_modes || []).map((mode) => ({
      value: mode,
      label: optionLabel(hass, mode),
      active: st.state === mode,
    }));
    model.optionService = ["climate", "set_hvac_mode"];
    model.optionField = "hvac_mode";
    const temp = finiteNumber(attrs.temperature, null);
    if (temp !== null) {
      const step = finiteNumber(attrs.target_temp_step, 0.5);
      model.stepper = {
        value: temp,
        min: finiteNumber(attrs.min_temp, 5),
        max: finiteNumber(attrs.max_temp, 35),
        step: step > 0 ? step : 0.5,
        unit: temperatureUnit,
        service: ["climate", "set_temperature"],
        field: "temperature",
      };
    }
  } else if (domain === "water_heater") {
    model.kind = "panel";
    model.options = (attrs.operation_list || []).map((mode) => ({
      value: mode,
      label: optionLabel(hass, mode),
      active: st.state === mode,
    }));
    model.optionService = ["water_heater", "set_operation_mode"];
    model.optionField = "operation_mode";
    const temp = finiteNumber(attrs.temperature, null);
    if (temp !== null) {
      model.stepper = {
        value: temp,
        min: finiteNumber(attrs.min_temp, 30),
        max: finiteNumber(attrs.max_temp, 80),
        step: 0.5,
        unit: temperatureUnit,
        service: ["water_heater", "set_temperature"],
        field: "temperature",
      };
    }
  } else if (PRESS_SERVICES[domain]) {
    model.kind = "press";
  } else if (TOGGLE_DOMAINS.has(domain) || TOGGLE_VIA_HOMEASSISTANT.has(domain)) {
    model.kind = "toggle";
  }

  if (model.kind === "panel" && !model.stepper && !(model.options && model.options.length)) {
    model.kind = "none";
  }
  if (model.kind === "options" && !(model.options && model.options.length)) model.kind = "none";
  return model;
}

/** True when tapping this entity does something other than open more-info. */
function isControllable(hass, entityId) {
  const model = controlModel(hass, entityId);
  return Boolean(model && model.kind !== "none");
}

/** True when tapping opens the little control panel (rather than acting at once). */
function opensPanel(hass, entityId) {
  const model = controlModel(hass, entityId);
  if (!model) return false;
  return model.kind === "options" || model.kind === "panel" || model.kind === "stepper";
}

function applyOption(hass, model, option) {
  if (!model || !model.optionService) return;
  hass.callService(model.optionService[0], model.optionService[1], {
    entity_id: model.entityId,
    [model.optionField]: option,
  });
}

function applyStep(hass, model, direction) {
  const stepper = model && model.stepper;
  if (!hass || !stepper) return null;
  const step = Number.isFinite(stepper.step) && stepper.step > 0 ? stepper.step : 1;
  const min = Number.isFinite(stepper.min) ? stepper.min : -Infinity;
  const max = Number.isFinite(stepper.max) ? stepper.max : Infinity;
  const base = Number.isFinite(stepper.min) ? stepper.min : 0;
  const current = Number.isFinite(stepper.value) ? stepper.value : base;
  const raw = current + direction * step;
  const snapped = base + Math.round((raw - base) / step) * step;
  const value = Number(clamp(snapped, min, max).toFixed(3));
  stepper.value = value;
  hass.callService(stepper.service[0], stepper.service[1], {
    entity_id: model.entityId,
    [stepper.field]: value,
  });
  return value;
}

function defaultActionFor(entityId) {
  return entityId ? { action: "control" } : { action: "none" };
}

function performAction(node, scene, actionConfig, entityId) {
  const hass = scene ? scene.hass() : undefined;
  const config = actionConfig || defaultActionFor(entityId);
  const action = config.action || "more-info";
  const target = config.entity || entityId;

  switch (action) {
    case "none":
      return;
    case "more-info":
      if (target) fireEvent(node, "hass-more-info", { entityId: target });
      return;
    case "control": {
      if (!target || !hass) return;
      if (scene && scene.config && scene.config.controls === false) {
        fireEvent(node, "hass-more-info", { entityId: target });
        return;
      }
      const model = controlModel(hass, target);
      const kind = model ? model.kind : "none";
      if (kind === "toggle") {
        hass.callService("homeassistant", "toggle", { entity_id: target });
      } else if (kind === "press") {
        const service = PRESS_SERVICES[domainOf(target)];
        hass.callService(service[0], service[1], { entity_id: target });
      } else if (kind === "none") {
        fireEvent(node, "hass-more-info", { entityId: target });
      } else if (scene && scene.card) {
        scene.card.openControl(target, node);
      } else {
        fireEvent(node, "hass-more-info", { entityId: target });
      }
      return;
    }
    case "toggle": {
      if (!target || !hass) return;
      const domain = domainOf(target);
      if (TOGGLE_DOMAINS.has(domain) || TOGGLE_VIA_HOMEASSISTANT.has(domain)) {
        hass.callService("homeassistant", "toggle", { entity_id: target });
      } else if (PRESS_SERVICES[domain]) {
        const service = PRESS_SERVICES[domain];
        hass.callService(service[0], service[1], { entity_id: target });
      } else {
        fireEvent(node, "hass-more-info", { entityId: target });
      }
      return;
    }
    case "heat-curve": {
      if (!hass) return;
      const ids = (config.entities || []).filter(Boolean);
      const fallback = target || ids[0];
      if (scene && scene.config && scene.config.controls === false) {
        if (fallback) fireEvent(node, "hass-more-info", { entityId: fallback });
        return;
      }
      if (scene && scene.card && ids.length) {
        scene.card.openHeatCurve(ids, node);
      } else if (fallback) {
        fireEvent(node, "hass-more-info", { entityId: fallback });
      }
      return;
    }
    case "navigate":
      if (!config.navigation_path) return;
      history.pushState(null, "", config.navigation_path);
      fireEvent(window, "location-changed", { replace: false });
      return;
    case "url":
      if (isSafeUrl(config.url_path)) {
        const targetWin = config.new_tab === false ? "_self" : "_blank";
        window.open(config.url_path, targetWin, targetWin === "_blank" ? "noopener,noreferrer" : undefined);
      }
      return;
    case "call-service":
    case "perform-action": {
      const call = config.perform_action || config.service;
      if (!hass || !call || !call.includes(".")) return;
      const [domain, service] = call.split(".", 2);
      hass.callService(domain, service, config.data || config.service_data || {}, config.target);
      return;
    }
    default:
      if (target) fireEvent(node, "hass-more-info", { entityId: target });
  }
}

/**
 * Makes an SVG group clickable (mouse, touch and keyboard). A tap operates the
 * entity - toggle, press, or a small popover with modes and setpoints - and
 * holding it opens the more-info dialog.
 */
function attachAction(scene, node, options) {
  const entityId = options && options.entity;
  const tapAction = options && options.tap_action;
  const holdAction = options && options.hold_action;
  if (!entityId && (!tapAction || tapAction.action === "none")) return;
  if (tapAction && tapAction.action === "none" && !holdAction) return;

  node.classList.add("hpfc-clickable");
  node.setAttribute("tabindex", "0");
  node.setAttribute("role", "button");
  if (options && options.label) node.setAttribute("aria-label", options.label);

  const hold = holdAction || (entityId ? { action: "more-info" } : null);
  let holdTimer = null;
  let held = false;

  // The innermost operable element owns a pointer. pointerdown bubbles, and an
  // ancestor that armed its hold timer for it would open its own more-info
  // dialog half a second after a tap on one of its values.
  const start = (event) => {
    cancel();
    held = false;
    if (event && event.__hpfcClaimed) return;
    if (event) event.__hpfcClaimed = true;
    if (!hold) return;
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      held = true;
      performAction(node, scene, hold, entityId);
    }, 500);
  };
  const cancel = () => {
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
    }
  };
  const finish = (event) => {
    cancel();
    event.stopPropagation();
    if (held) {
      held = false;
      return;
    }
    performAction(node, scene, tapAction, entityId);
  };

  node.addEventListener("pointerdown", start);
  node.addEventListener("pointercancel", cancel);
  node.addEventListener("pointerleave", cancel);
  node.addEventListener("click", finish);
  node.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    performAction(node, scene, tapAction, entityId);
  });
}

/* =========================================================================
 * Building blocks
 * ========================================================================= */

/** Rounded container with an optional heading. */
function drawPanel(scene, box, title, options) {
  const opts = options || {};
  const group = svgEl("g", { class: "hpfc-node" });
  group.appendChild(
    svgEl("rect", {
      x: box.x,
      y: box.y,
      width: box.w,
      height: box.h,
      rx: panelRadius(styleOf(scene.config)),
      class: "hpfc-panel",
    })
  );
  if (title) {
    const node = svgText(box.x + 14, box.y + 21, title, { class: "hpfc-title" });
    group.appendChild(node);
    if (opts.titleWidth) fitText(scene, node, title, opts.titleWidth);
  }
  scene.root.appendChild(group);
  if (opts.entity || opts.tap_action) {
    attachAction(scene, group, {
      entity: opts.entity,
      tap_action: opts.tap_action,
      hold_action: opts.hold_action,
      label: title,
    });
  }
  return group;
}

/** Width of a text node, 0 where the browser cannot measure it. */
function textWidth(node) {
  try {
    return node.getComputedTextLength();
  } catch (err) {
    return 0;
  }
}

/**
 * Shortens a label to the room its neighbour leaves it. Unlike fitText this
 * runs on every update, because the room depends on a value that changes - and
 * on the language: "Zusatzheizung" needs half again the width of "Aux heat".
 * The same text in the same room is already fitted: no write, no measurement.
 */
const fitted = new WeakMap();

function shrinkToFit(node, text, maxWidth) {
  const done = fitted.get(node);
  if (done && done.text === text && done.maxWidth === maxWidth) return;
  setText(node, text);
  if (!(maxWidth > 0)) {
    fitted.set(node, { text, maxWidth });
    return;
  }
  const width = textWidth(node);
  // 0 means the node is not laid out yet: the next pass measures again.
  if (!width) {
    fitted.delete(node);
    return;
  }
  fitted.set(node, { text, maxWidth });
  if (width <= maxWidth) return;
  let lo = 1;
  let hi = text.length - 1;
  let best = 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    node.textContent = `${text.slice(0, mid).trimEnd()}…`;
    if (textWidth(node) <= maxWidth) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  node.textContent = `${text.slice(0, best).trimEnd()}…`;
}

/*
 * Writes that repeat what is already there are skipped: a push that moves one
 * number must not touch the other hundred nodes of the drawing.
 */
function setAttr(node, name, value) {
  const text = String(value);
  if (node.getAttribute(name) !== text) node.setAttribute(name, text);
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function setStyle(node, property, value) {
  if (node.style[property] !== value) node.style[property] = value;
}

function setClass(node, name, on) {
  if (node.classList.contains(name) !== on) node.classList.toggle(name, on);
}

function fitText(scene, node, text, maxWidth) {
  let done = false;
  scene.add(() => {
    if (done) return;
    if (!textWidth(node)) return;
    done = true;
    shrinkToFit(node, text, maxWidth);
  });
}

/**
 * The curve behind a readout: a quiet area with the window's shape, a line
 * on top of it and a dot on the live tip. Its points arrive asynchronously -
 * it draws hidden until then - and the card's update pass keeps the tip
 * moving with the value it belongs to.
 */
function createSparkline(scene, block, x, y, field, options) {
  const opts = options || {};
  const width = Math.max(32, opts.width || 96);
  const anchor = opts.anchor || "start";
  const left = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  const top = y - 7;
  const bottom = y + 20;
  const group = svgEl("g", { class: "hpfc-spark" });
  const area = svgEl("path", { class: "hpfc-spark-area" });
  const line = svgEl("path", { class: "hpfc-spark-line" });
  const tip = svgEl("circle", { class: "hpfc-spark-tip", r: 2 });
  const title = svgEl("title");
  group.appendChild(area);
  group.appendChild(line);
  group.appendChild(tip);
  group.appendChild(title);
  block.insertBefore(group, block.firstChild);

  const entry = {
    field,
    hours: sparklineHours(field),
    store: sparkStoreEntry(scene.card, sparkKey(field), field),
    update(hass) {
      const points = entry.store.points;
      if (points.length < 2) {
        group.classList.add("hpfc-spark-empty");
        return;
      }
      group.classList.remove("hpfc-spark-empty");
      const first = points[0];
      const last = points[points.length - 1];
      const t0 = first.t;
      const spanT = Math.max(1, last.t - t0);
      const inner = width - 3;
      let min = Infinity;
      let max = -Infinity;
      let sum = 0;
      for (const point of points) {
        if (point.v < min) min = point.v;
        if (point.v > max) max = point.v;
        sum += point.v;
      }
      const spanV = max - min;
      const px = (point) => left + 1 + ((point.t - t0) / spanT) * inner;
      const py = (point) =>
        spanV === 0 ? (top + bottom) / 2 : top + 1 + (1 - (point.v - min) / spanV) * (bottom - top - 2);
      const coords = points.map((point) => `${px(point).toFixed(1)} ${py(point).toFixed(1)}`);
      const lastX = left + 1 + inner;
      setAttr(line, "d", `M ${coords.join(" L ")}`);
      setAttr(
        area,
        "d",
        `M ${left + 1} ${bottom} L ${coords.join(" L ")} L ${lastX} ${bottom} Z`
      );
      const live = entry.store.live;
      if (live !== null && live !== undefined && Number.isFinite(live)) {
        setAttr(tip, "cx", lastX.toFixed(1));
        setAttr(
          tip,
          "cy",
          (spanV === 0 ? (top + bottom) / 2 : top + 1 + (1 - (live - min) / spanV) * (bottom - top - 2)).toFixed(1)
        );
        setStyle(tip, "display", "");
      } else {
        setStyle(tip, "display", "none");
      }
      // The wording a hover or a screen reader gets: window, average, range.
      const texts = textsFor(hass);
      // A thermal output calculated from two meters is normalized to watts,
      // exactly like a power meter's own series.
      const unit = field.calculate === true && field.cop ? "W" : unitOf(hass, field);
      const decimals =
        field.decimals !== undefined ? field.decimals : unit && POWER_UNIT_FACTORS[unit] === undefined ? 1 : 0;
      const fmt = (value) => {
        if (unit && POWER_UNIT_FACTORS[unit] !== undefined) {
          return formatWatts(hass, { unit: Math.abs(value) >= 1000 ? "kW" : "W", decimals: Math.abs(value) >= 1000 ? 1 : 0 }, value);
        }
        const text = formatNumber(hass, value, { decimals });
        return unit ? `${text} ${unit}` : text;
      };
      const avg = sum / points.length;
      setText(
        title,
        `${texts.spark_last} ${entry.hours} h · ⌀ ${fmt(avg)} · ↓ ${fmt(min)} · ↑ ${fmt(max)}`
      );
    },
  };
  entry.update(scene.hass());
  scene.spark.set(sparkKey(field), entry);
  return entry;
}

/** Small "label over value" block. Returns nothing, registers its updater. */
function drawReadout(scene, group, x, y, label, field, options) {
  const opts = options || {};
  const anchor = opts.anchor || "start";
  // An indented value leaves room for a marker in front of it.
  const valueX = x + (opts.indent || 0);
  const block = svgEl("g", { class: "hpfc-readout" });
  const labelEl = svgText(x, y, label, { class: "hpfc-label", "text-anchor": anchor });
  block.appendChild(labelEl);
  const value = svgText(valueX, y + 16, "–", {
    class: opts.strong ? "hpfc-value hpfc-value-strong" : "hpfc-value",
    "text-anchor": anchor,
  });
  block.appendChild(value);
  const affordance = svgEl("line", {
    class: "hpfc-affordance",
    x1: valueX,
    y1: y + 21,
    x2: valueX,
    y2: y + 21,
  });
  block.appendChild(affordance);
  group.appendChild(block);

  // what the underline was fitted to
  const underline = { text: null, width: 0 };

  // The day's curve, when the field's long form asks for it.
  if (sparkAvailable(field)) {
    createSparkline(scene, block, x, y, field, {
      width: opts.sparkWidth || opts.labelWidth || 96,
      anchor,
    });
  }

  if (field && field.entity) {
    attachAction(scene, block, {
      entity: field.entity,
      tap_action: field.tap_action,
      hold_action: field.hold_action,
      label,
    });
  }

  scene.add(() => {
    const hass = scene.hass();
    // A long label gives way to what stands beside the column - the heat
    // pump's badges sit close enough for "Thermal power" to reach them.
    shrinkToFit(labelEl, label, opts.labelWidth || 0);
    let text;
    let unset;
    if (opts.compute) {
      // A computed readout (a calculated COP) has no entity behind it: its
      // helper returns the finished text, or null for "nothing to show".
      const computed = opts.compute(hass);
      text = computed === null || computed === undefined ? "–" : computed;
      unset = computed === null || computed === undefined;
    } else {
      text = displayValue(hass, field);
      unset = !field || !field.entity || isMissing(stateOf(hass, field));
    }
    setText(value, text);
    setClass(block, "hpfc-unset", unset);
    if (opts.colorize) {
      const colored =
        scene.config.temperature_colors !== false && isTemperatureUnit(unitOf(hass, field));
      setStyle(value, "fill", (colored ? tempTextColor(tempCelsius(hass, field)) : null) || "");
    }
    const operable =
      scene.config.controls !== false && field && field.entity && isControllable(hass, field.entity);
    // The underline follows the value: it is measured when the value or the
    // operability changed, not on every pass.
    const key = operable ? text : null;
    if (underline.text !== key) {
      underline.text = key;
      underline.width = 0;
      if (operable) {
        try {
          underline.width = value.getComputedTextLength();
        } catch (err) {
          underline.width = String(value.textContent).length * 6.6;
        }
        // 0 means the value is not laid out yet: the next pass measures again.
        if (!(underline.width > 0)) underline.text = null;
      }
    }
    const shown = operable && underline.width > 0;
    setStyle(affordance, "display", shown ? "" : "none");
    if (shown) {
      const start = anchor === "middle" ? valueX - underline.width / 2 : anchor === "end" ? valueX - underline.width : valueX;
      setAttr(affordance, "x1", start);
      setAttr(affordance, "x2", start + underline.width);
    }
  });
  return block;
}

/** Pill shaped value badge that sits on a pipe. */
function drawBadge(scene, x, y, field, options) {
  const opts = options || {};
  const group = svgEl("g", { class: "hpfc-badge" });
  // The pill centres on x - unless `rightEdge` is set, in which case it grows
  // to the left, so a long value never runs into what stands beside it.
  const center = (width) => (opts.rightEdge !== undefined ? opts.rightEdge - width / 2 : x);
  // A plain badge is translucent grey; an underlay in the surface colour
  // keeps the pipe it sits on from showing through the value.
  const under = svgEl("rect", {
    x: center(54) - 27,
    y: y - 11,
    width: 54,
    height: 22,
    rx: 11,
    class: "hpfc-badge-under",
  });
  const rect = svgEl("rect", { x: center(54) - 27, y: y - 11, width: 54, height: 22, rx: 11 });
  const text = svgText(center(54), y + 4, "–", { "text-anchor": "middle" });
  group.appendChild(under);
  group.appendChild(rect);
  group.appendChild(text);
  scene.root.appendChild(group);

  if (field && field.entity) {
    attachAction(scene, group, {
      entity: field.entity,
      tap_action: field.tap_action,
      hold_action: field.hold_action,
      label: opts.label,
    });
  }

  scene.add(() => {
    const hass = scene.hass();
    const value = displayValue(hass, field);
    setText(text, value);
    const width = Math.max(46, value.length * 6.6 + 16);
    const cx = center(width);
    for (const plate of [under, rect]) {
      setAttr(plate, "x", cx - width / 2);
      setAttr(plate, "width", width);
    }
    setAttr(text, "x", cx);
    const colored =
      scene.config.temperature_colors !== false && isTemperatureUnit(unitOf(hass, field));
    const color = colored ? tempColor(tempCelsius(hass, field)) : null;
    setStyle(rect, "fill", color || "");
    setClass(group, "hpfc-badge-plain", !color);
    setClass(group, "hpfc-unset", !field || !field.entity || isMissing(stateOf(hass, field)));
  });
  return group;
}

let gradientCounter = 0;

/**
 * A pipe: coloured base line plus a dashed overlay whose dashes travel along
 * the path while the circuit is running.
 *
 * options:
 *   points        orthogonal polyline [[x, y], ...]
 *   role          "flow" | "return" | "solar" | "pv"
 *   from / to     temperature fields for the colour gradient (to is optional)
 *   active        field deciding whether the medium moves
 *   reverse       animate the dashes against the path direction
 */
function drawPipe(scene, options) {
  const points = options.points;
  const d = options.d || roundedPath(points, options.radius);
  const group = svgEl("g", {
    class: `hpfc-pipe-group${options.className ? ` ${options.className}` : ""}`,
  });
  if (options.part) group.setAttribute("data-part", options.part);
  if (options.segment) group.setAttribute("data-segment", options.segment);

  const gradientId = `hpfc-grad-${++gradientCounter}`;
  const first = points[0];
  const last = points[points.length - 1];
  const stopA = svgEl("stop", { offset: "0%" });
  const stopB = svgEl("stop", { offset: "100%" });
  const gradient = svgEl(
    "linearGradient",
    {
      id: gradientId,
      gradientUnits: "userSpaceOnUse",
      x1: first[0],
      y1: first[1],
      x2: last[0],
      y2: last[1],
    },
    [stopA, stopB]
  );
  scene.defs.appendChild(gradient);

  const base = svgEl("path", {
    d,
    class: "hpfc-pipe",
    stroke: `url(#${gradientId})`,
    fill: "none",
  });
  const reverseFn = typeof options.reverse === "function" ? options.reverse : null;
  const dots = svgEl("path", {
    d,
    class: `hpfc-dots${options.reverse === true ? " hpfc-dots-reverse" : ""}`,
    fill: "none",
  });
  group.appendChild(base);
  group.appendChild(dots);
  scene.pipeLayer.appendChild(group);

  const fallback =
    options.fallbackColor ||
    (options.role === "return"
      ? COLOR_RETURN
      : options.role === "solar"
        ? COLOR_SOLAR
        : options.role === "pv"
          ? COLOR_PV
          : COLOR_FLOW);

  scene.add(() => {
    const hass = scene.hass();
    const colored = scene.config.temperature_colors !== false;
    // `from` and `to` may also be resolvers: a pipe whose water comes from one
    // tank or the other, decided per update (#74).
    const cFrom = colored
      ? tempColor(tempCelsius(hass, typeof options.from === "function" ? options.from(hass) : options.from))
      : null;
    const cTo = colored
      ? tempColor(tempCelsius(hass, typeof options.to === "function" ? options.to(hass) : options.to))
      : null;
    const running =
      options.active === undefined
        ? true
        : typeof options.active === "function"
          ? options.active(hass)
          : isActive(hass, options.active);
    let start = cFrom || fallback;
    let end = cTo || start;
    // When the cold branch is idle, the other end may be carrying hot water
    // for the heating tank. Do not colour this isolated branch from that
    // reading, nor imply heat in an unmeasured cooling buffer (#74).
    if (options.coldBuffer && !running) {
      const cold = options.coldBuffer;
      const fields = [coldTopOf(cold), coldBottomOf(cold), cold.top, cold.middle, cold.bottom, cold.temp];
      const measured = fields.map((field) => tempCelsius(hass, field)).find((value) => value !== null);
      start = end = (colored ? tempColor(measured) : null) || COLOR_UNKNOWN;
    }
    setAttr(stopA, "stop-color", start);
    setAttr(stopB, "stop-color", end);
    if (reverseFn) dots.classList.toggle("hpfc-dots-reverse", Boolean(reverseFn(hass)));
    group.classList.toggle("hpfc-idle", !running && scene.config.dim_inactive !== false);
    group.classList.toggle("hpfc-stopped", !running);
    setStyle(dots, "display", running && scene.config.animation !== false ? "" : "none");
  });

  return group;
}

/* =========================================================================
 * Localisation (only the built-in labels - every name can be overridden)
 * ========================================================================= */

const TEXTS = {
  en: {
    heatpump: "Heat pump",
    boiler: "Boiler",
    pellet_boiler: "Pellet boiler",
    district_heat: "District heating",
    power: "Power",
    intermediate: "Intermediate circuit",
    compressor: "Compressor",
    fan_speed: "Fan",
    devices: "Devices",
    hub_note: "Estimated distribution from power readings",
    cop: "COP",
    eer: "EER",
    outside: "Outside",
    compressor: "Compressor",
    flow: "Flow",
    ret: "Return",
    flow_rate: "Flow rate",
    buffer: "Buffer tank",
    combined: "Combined storage",
    separator: "Hydraulic separator",
    cooling_buffer: "Cooling buffer",
    temp: "Temp",
    defrost_in: "Defrost in",
    tl_heat: "Heating",
    tl_water: "Hot water",
    tl_defrost: "Defrost",
    tl_cool: "Cooling",
    tl_idle: "Standby",
    tl_now: "now",
    minutes_short: "min",
    heating_zone: "Heating",
    dhw: "Hot water",
    pv: "Photovoltaics",
    solar: "Solar thermal",
    collector: "Collector",
    room: "Room",
    target: "Target",
    pump: "Pump",
    mixer: "Mixer",
    on: "On",
    opening: "Opening",
    closing: "Closing",
    holding: "Holding",
    mixer_output: "Drive signal, not valve position",
    circuit: "Heating circuit",
    radiators: "Radiators",
    underfloor: "Underfloor heating",
    yield: "Yield",
    charge: "Charge",
    top: "Top",
    middle: "Middle",
    bottom: "Bottom",
    circulation: "Circulation",
    battery: "Battery",
    grid: "Grid",
    wallbox: "Wallbox",
    house: "House",
    electrics: "Electricity",
    enlarge: "Enlarge",
    shrink: "Back to the dashboard",
    current: "Now",
    mode: "Mode",
    boost: "Boost",
    details: "Details",
    aux_heat: "Aux heat",
    discharge: "Discharge",
    condenser: "Condenser",
    liquid_line: "Liquid line",
    suction: "Suction gas",
    condenser_pressure: "High pressure",
    condensation: "Condensing",
    evaporation: "Evaporating",
    superheat: "Superheat",
    subcooling: "Subcooling",
    suction_pressure: "Low pressure",
    heater: "Element",
    defrosting: "Defrosting",
    heat: "Heating",
    cool: "Cooling",
    water: "Hot water",
    defrost: "Defrost",
    thermal_power: "Heat output",
    fault: "Fault",
    reason: "Reason",
    smart_grid: "SG",
    starts_today: "Starts today",
    defrosts_today: "Defrosts today",
    spark_last: "Last",
    energy_thermal: "Heat",
    energy_electric: "Electricity",
    spf: "SPF",
    idle: "Standby",
    auto: "Automatic",
    off: "Off",
    wood_stove: "Wood stove",
    heat_curve: "Heat curve",
    heat_curve_slope: "Heat curve slope",
    heat_curve_offset: "Heat curve offset",
  },
  de: {
    heatpump: "Wärmepumpe",
    boiler: "Heizkessel",
    pellet_boiler: "Pelletkessel",
    district_heat: "Fernwärme",
    power: "Leistung",
    intermediate: "Zwischenkreis",
    compressor: "Kompressor",
    fan_speed: "Ventilator",
    devices: "Verbraucher",
    hub_note: "Geschätzte Verteilung aus den Leistungsmesswerten",
    cop: "COP",
    eer: "EER",
    outside: "Außen",
    compressor: "Kompressor",
    flow: "Vorlauf",
    ret: "Rücklauf",
    flow_rate: "Durchfluss",
    buffer: "Pufferspeicher",
    combined: "Kombispeicher",
    separator: "Hydraulikweiche",
    cooling_buffer: "Kühlpuffer",
    temp: "Temp.",
    defrost_in: "Abtauen in",
    tl_heat: "Heizen",
    tl_water: "Warmwasser",
    tl_defrost: "Abtauen",
    tl_cool: "Kühlen",
    tl_idle: "Bereitschaft",
    tl_now: "jetzt",
    minutes_short: "Min.",
    heating_zone: "Heizung",
    dhw: "Warmwasser",
    pv: "Photovoltaik",
    solar: "Solarthermie",
    collector: "Kollektor",
    room: "Raum",
    target: "Soll",
    pump: "Pumpe",
    mixer: "Mischer",
    on: "Ein",
    opening: "Öffnet",
    closing: "Schließt",
    holding: "Hält",
    mixer_output: "Ansteuerung, keine Ventilposition",
    circuit: "Heizkreis",
    radiators: "Heizkörper",
    underfloor: "Fußbodenheizung",
    yield: "Ertrag",
    charge: "Ladung",
    top: "Oben",
    middle: "Mitte",
    bottom: "Unten",
    circulation: "Zirkulation",
    battery: "Batterie",
    grid: "Netz",
    wallbox: "Wallbox",
    house: "Haus",
    electrics: "Strom",
    enlarge: "Vergrößern",
    shrink: "Zurück zum Dashboard",
    current: "Ist",
    mode: "Betriebsart",
    boost: "Boost",
    details: "Details",
    aux_heat: "Zusatzheizung",
    discharge: "Heißgas",
    condenser: "Verflüssiger",
    liquid_line: "Flüssigkeit",
    suction: "Sauggas",
    condenser_pressure: "Hochdruck",
    condensation: "Kondensation",
    evaporation: "Verdampfung",
    superheat: "Überhitzung",
    subcooling: "Unterkühlung",
    suction_pressure: "Niederdruck",
    heater: "Heizstab",
    defrosting: "Abtauen",
    heat: "Heizen",
    cool: "Kühlen",
    water: "Warmwasser",
    defrost: "Abtauen",
    idle: "Bereitschaft",
    auto: "Automatik",
    off: "Aus",
    wood_stove: "Holzofen",
    thermal_power: "Heizleistung",
    fault: "Störung",
    reason: "Grund",
    smart_grid: "SG",
    starts_today: "Starts heute",
    defrosts_today: "Abtaustarts heute",
    spark_last: "Letzte",
    energy_thermal: "Wärme",
    energy_electric: "Strom",
    spf: "JAZ",
    heat_curve: "Heizkurve",
    heat_curve_slope: "Heizkurvensteigung",
    heat_curve_offset: "Heizkurvenverschiebung",
  },
  fr: {
    heatpump: "Pompe à chaleur",
    boiler: "Chaudière",
    pellet_boiler: "Chaudière à granulés",
    district_heat: "Réseau de chaleur",
    power: "Puissance",
    intermediate: "Circuit intermédiaire",
    compressor: "Compresseur",
    fan_speed: "Ventilateur",
    devices: "Appareils",
    hub_note: "Répartition estimée d'après les mesures de puissance",
    cop: "COP",
    eer: "EER",
    outside: "Extérieur",
    flow: "Départ",
    ret: "Retour",
    flow_rate: "Débit",
    buffer: "Ballon tampon",
    combined: "Ballon combiné",
    separator: "Séparateur hydraulique",
    cooling_buffer: "Ballon de froid",
    temp: "Temp.",
    defrost_in: "Dégivrage dans",
    tl_heat: "Chauffage",
    tl_water: "Eau chaude",
    tl_defrost: "Dégivrage",
    tl_cool: "Refroidissement",
    tl_idle: "Veille",
    tl_now: "maintenant",
    minutes_short: "min",
    heating_zone: "Chauffage",
    dhw: "Eau chaude",
    pv: "Photovoltaïque",
    solar: "Solaire thermique",
    collector: "Capteur",
    room: "Pièce",
    target: "Consigne",
    pump: "Pompe",
    mixer: "Mélangeur",
    on: "Marche",
    opening: "Ouverture",
    closing: "Fermeture",
    holding: "Maintien",
    mixer_output: "Signal de commande, pas la position",
    circuit: "Circuit de chauffage",
    radiators: "Radiateurs",
    underfloor: "Plancher chauffant",
    yield: "Production",
    charge: "Charge",
    top: "Haut",
    middle: "Milieu",
    bottom: "Bas",
    circulation: "Circulation",
    battery: "Batterie",
    grid: "Réseau",
    wallbox: "Borne",
    house: "Maison",
    electrics: "Électricité",
    enlarge: "Agrandir",
    shrink: "Retour au tableau de bord",
    current: "Actuel",
    mode: "Mode",
    boost: "Boost",
    details: "Détails",
    aux_heat: "Chauffage d'appoint",
    discharge: "Refoulement",
    condenser: "Condenseur",
    liquid_line: "Ligne liquide",
    suction: "Gaz aspiré",
    condenser_pressure: "Haute pression",
    condensation: "Condensation",
    evaporation: "Évaporation",
    superheat: "Surchauffe",
    subcooling: "Sous-refroid.",
    suction_pressure: "Basse pression",
    heater: "Résistance",
    defrosting: "Dégivrage",
    heat: "Chauffage",
    cool: "Refroidissement",
    water: "Eau chaude",
    defrost: "Dégivrage",
    thermal_power: "Chaleur",
    fault: "Défaut",
    reason: "Motif",
    smart_grid: "SG",
    starts_today: "Démarrages aujourd'hui",
    defrosts_today: "Dégivrages aujourd'hui",
    spark_last: "Dernières",
    energy_thermal: "Chaleur",
    energy_electric: "Électricité",
    spf: "SPF",
    idle: "Veille",
    auto: "Automatique",
    off: "Arrêt",
    wood_stove: "Poêle à bois",
    heat_curve: "Courbe de chauffe",
    heat_curve_slope: "Pente de la courbe de chauffe",
    heat_curve_offset: "Décalage de la courbe de chauffe",
  },
  it: {
    heatpump: "Pompa di calore",
    boiler: "Caldaia",
    pellet_boiler: "Caldaia a pellet",
    district_heat: "Teleriscaldamento",
    power: "Potenza",
    intermediate: "Circuito intermedio",
    compressor: "Compressore",
    fan_speed: "Ventola",
    devices: "Dispositivi",
    hub_note: "Distribuzione stimata dalle letture di potenza",
    cop: "COP",
    eer: "EER",
    outside: "Esterna",
    flow: "Mandata",
    ret: "Ritorno",
    flow_rate: "Portata",
    buffer: "Puffer",
    combined: "Puffer combinato",
    separator: "Separatore idraulico",
    cooling_buffer: "Puffer di raffreddamento",
    temp: "Temp.",
    defrost_in: "Sbrinamento tra",
    tl_heat: "Riscaldamento",
    tl_water: "Acqua calda",
    tl_defrost: "Sbrinamento",
    tl_cool: "Raffrescamento",
    tl_idle: "Standby",
    tl_now: "ora",
    minutes_short: "min",
    heating_zone: "Riscaldamento",
    dhw: "Acqua calda",
    pv: "Fotovoltaico",
    solar: "Solare termico",
    collector: "Collettore",
    room: "Stanza",
    target: "Setpoint",
    pump: "Pompa",
    mixer: "Miscelatore",
    on: "On",
    opening: "Apertura",
    closing: "Chiusura",
    holding: "Mantenimento",
    mixer_output: "Segnale di comando, non la posizione",
    circuit: "Circuito di riscaldamento",
    radiators: "Radiatori",
    underfloor: "Pavimento radiante",
    yield: "Rendimento",
    charge: "Carica",
    top: "Alto",
    middle: "Centro",
    bottom: "Basso",
    circulation: "Circolazione",
    battery: "Batteria",
    grid: "Rete",
    wallbox: "Wallbox",
    house: "Casa",
    electrics: "Elettricità",
    enlarge: "Ingrandisci",
    shrink: "Torna alla dashboard",
    current: "Ora",
    mode: "Modalità",
    boost: "Boost",
    details: "Dettagli",
    aux_heat: "Integrazione",
    discharge: "Gas in mandata",
    condenser: "Condensatore",
    liquid_line: "Linea liquido",
    suction: "Gas aspirato",
    condenser_pressure: "Alta pressione",
    condensation: "Condensazione",
    evaporation: "Evaporazione",
    superheat: "Surriscaldam.",
    subcooling: "Sottoraffr.",
    suction_pressure: "Bassa pressione",
    heater: "Resistenza",
    defrosting: "Sbrinamento",
    heat: "Riscaldamento",
    cool: "Raffrescamento",
    water: "Acqua calda",
    defrost: "Sbrinamento",
    thermal_power: "Calore",
    fault: "Guasto",
    reason: "Motivo",
    smart_grid: "SG",
    starts_today: "Avvii oggi",
    defrosts_today: "Sbrinamenti oggi",
    spark_last: "Ultime",
    energy_thermal: "Calore",
    energy_electric: "Elettricità",
    spf: "SPF",
    idle: "Standby",
    auto: "Automatico",
    off: "Off",
    wood_stove: "Stufa a legna",
    heat_curve: "Curva di riscaldamento",
    heat_curve_slope: "Pendenza della curva",
    heat_curve_offset: "Offset della curva",
  },
  nl: {
    heatpump: "Warmtepomp",
    boiler: "CV-ketel",
    pellet_boiler: "Pelletketel",
    district_heat: "Stadsverwarming",
    power: "Vermogen",
    intermediate: "Tussencircuit",
    compressor: "Compressor",
    fan_speed: "Ventilator",
    devices: "Apparaten",
    hub_note: "Geschatte verdeling op basis van vermogensmetingen",
    cop: "COP",
    eer: "EER",
    outside: "Buiten",
    flow: "Aanvoer",
    ret: "Retour",
    flow_rate: "Debiet",
    buffer: "Buffer",
    combined: "Gecombineerd vat",
    separator: "Hydraulische scheider",
    cooling_buffer: "Koelbuffervat",
    temp: "Temp.",
    defrost_in: "Ontdooien over",
    tl_heat: "Verwarmen",
    tl_water: "Warm water",
    tl_defrost: "Ontdooien",
    tl_cool: "Koelen",
    tl_idle: "Stand-by",
    tl_now: "nu",
    minutes_short: "min",
    heating_zone: "Verwarming",
    dhw: "Warm water",
    pv: "Zon-PV",
    solar: "Zonnewarmte",
    collector: "Collector",
    room: "Kamer",
    target: "Doel",
    pump: "Pomp",
    mixer: "Menger",
    on: "Aan",
    opening: "Opent",
    closing: "Sluit",
    holding: "Houdt stand",
    mixer_output: "Aansturing, geen klepstand",
    circuit: "Verwarmingskring",
    radiators: "Radiatoren",
    underfloor: "Vloerverwarming",
    yield: "Opbrengst",
    charge: "Lading",
    top: "Boven",
    middle: "Midden",
    bottom: "Onder",
    circulation: "Circulatie",
    battery: "Batterij",
    grid: "Net",
    wallbox: "Laadpaal",
    house: "Huis",
    electrics: "Elektriciteit",
    enlarge: "Vergroten",
    shrink: "Terug naar het dashboard",
    current: "Nu",
    mode: "Modus",
    boost: "Boost",
    details: "Details",
    aux_heat: "Bijverwarming",
    discharge: "Persgas",
    condenser: "Condensor",
    liquid_line: "Vloeistoflijn",
    suction: "Zuiggas",
    condenser_pressure: "Hogedruk",
    condensation: "Condensatie",
    evaporation: "Verdamping",
    superheat: "Oververhitting",
    subcooling: "Onderkoeling",
    suction_pressure: "Lagedruk",
    heater: "Element",
    defrosting: "Ontdooien",
    heat: "Verwarmen",
    cool: "Koelen",
    water: "Warm water",
    defrost: "Ontdooien",
    thermal_power: "Warmte",
    fault: "Storing",
    reason: "Reden",
    smart_grid: "SG",
    starts_today: "Starts vandaag",
    defrosts_today: "Ontdooibeurten vandaag",
    spark_last: "Afgelopen",
    energy_thermal: "Warmte",
    energy_electric: "Elektriciteit",
    spf: "SPF",
    idle: "Standby",
    auto: "Automatisch",
    off: "Uit",
    wood_stove: "Houtkachel",
    heat_curve: "Verwarmingscurve",
    heat_curve_slope: "Helling van de verwarmingscurve",
    heat_curve_offset: "Verschuiving van de verwarmingscurve",
  },
  pl: {
    heatpump: "Pompa ciepła",
    boiler: "Kocioł",
    pellet_boiler: "Kocioł na pelet",
    district_heat: "Sieć cieplna",
    power: "Moc",
    intermediate: "Obieg pośredni",
    compressor: "Sprężarka",
    fan_speed: "Wentylator",
    devices: "Urządzenia",
    hub_note: "Szacunkowy podział na podstawie odczytów mocy",
    cop: "COP",
    eer: "EER",
    outside: "Zewnętrzna",
    flow: "Zasilanie",
    ret: "Powrót",
    flow_rate: "Przepływ",
    buffer: "Zasobnik buforowy",
    combined: "Zasobnik łączony",
    separator: "Separator hydrauliczny",
    cooling_buffer: "Bufor chłodniczy",
    temp: "Temp.",
    defrost_in: "Odmrażanie za",
    tl_heat: "Ogrzewanie",
    tl_water: "Ciepła woda",
    tl_defrost: "Odmrażanie",
    tl_cool: "Chłodzenie",
    tl_idle: "Czuwanie",
    tl_now: "teraz",
    minutes_short: "min",
    heating_zone: "Ogrzewanie",
    dhw: "Ciepła woda",
    pv: "Fotowoltaika",
    solar: "Kolektory słoneczne",
    collector: "Kolektor",
    room: "Pokój",
    target: "Zadana",
    pump: "Pompa",
    mixer: "Mieszacz",
    on: "Wł.",
    opening: "Otwiera",
    closing: "Zamyka",
    holding: "Utrzymuje",
    mixer_output: "Sygnał sterowania, nie pozycja zaworu",
    circuit: "Obieg grzewczy",
    radiators: "Grzejniki",
    underfloor: "Ogrzewanie podłogowe",
    yield: "Uzysk",
    charge: "Ładowanie",
    top: "Góra",
    middle: "Środek",
    bottom: "Dół",
    circulation: "Cyrkulacja",
    battery: "Bateria",
    grid: "Sieć",
    wallbox: "Ładowarka",
    house: "Dom",
    electrics: "Elektryczność",
    enlarge: "Powiększ",
    shrink: "Z powrotem do pulpitu",
    current: "Teraz",
    mode: "Tryb",
    boost: "Boost",
    details: "Szczegóły",
    aux_heat: "Dogrzewacz",
    discharge: "Sprężony gaz",
    condenser: "Skraplacz",
    liquid_line: "Linia cieczy",
    suction: "Gaz ssany",
    condenser_pressure: "Wys. ciśnienie",
    condensation: "Kondensacja",
    evaporation: "Parowanie",
    superheat: "Przegrzanie",
    subcooling: "Podchłodz.",
    suction_pressure: "Nisk. ciśnienie",
    heater: "Grzałka",
    defrosting: "Odmrażanie",
    heat: "Grzanie",
    cool: "Chłodzenie",
    water: "Ciepła woda",
    defrost: "Odmrażanie",
    thermal_power: "Moc cieplna",
    fault: "Awaria",
    reason: "Powód",
    smart_grid: "SG",
    starts_today: "Starty dziś",
    defrosts_today: "Odmrożenia dziś",
    spark_last: "Ostatnie",
    energy_thermal: "Ciepło",
    energy_electric: "Prąd",
    spf: "SPF",
    idle: "Gotowość",
    auto: "Automatyczny",
    off: "Wył.",
    wood_stove: "Piec na drewno",
    heat_curve: "Krzywa grzania",
    heat_curve_slope: "Nachylenie krzywej grzania",
    heat_curve_offset: "Przesunięcie krzywej grzania",
  },
  cs: {
    heatpump: "Tepelné čerpadlo",
    heat_curve: "Ekvitermní křivka",
    heat_curve_slope: "Sklon ekvitermní křivky",
    heat_curve_offset: "Posun ekvitermní křivky",
    boiler: "Kotel",
    pellet_boiler: "Peletový kotel",
    district_heat: "Dálkové vytápění",
    power: "Výkon",
    intermediate: "Mezikruh",
    compressor: "Kompresor",
    fan_speed: "Ventilátor",
    devices: "Spotřebiče",
    hub_note: "Odhadované rozdělení podle odběrů",
    cop: "COP",
    eer: "EER",
    outside: "Venkovní",
    flow: "Přívod",
    ret: "Zpátečka",
    flow_rate: "Průtok",
    buffer: "Akumulační nádrž",
    combined: "Kombinovaná nádrž",
    separator: "Hydraulický oddělovač",
    cooling_buffer: "Chladicí buffer",
    temp: "Temp.",
    defrost_in: "Odtávání za",
    tl_heat: "Topení",
    tl_water: "Teplá voda",
    tl_defrost: "Odtávání",
    tl_cool: "Chlazení",
    tl_idle: "Pohotovost",
    tl_now: "nyní",
    minutes_short: "min",
    heating_zone: "Topení",
    dhw: "Teplá voda",
    pv: "Fotovoltaika",
    solar: "Solární termika",
    collector: "Kolektor",
    room: "Místnost",
    target: "Požadovaná",
    pump: "Čerpadlo",
    mixer: "Směšovač",
    on: "Zap.",
    opening: "Otevírá",
    closing: "Zavírá",
    holding: "Drží",
    mixer_output: "Řídicí signál, nikoli poloha ventilu",
    circuit: "Topný okruh",
    radiators: "Radiátory",
    underfloor: "Podlahové topení",
    yield: "Výnos",
    charge: "Nabíjení",
    top: "Nahoře",
    middle: "Uprostřed",
    bottom: "Dole",
    circulation: "Cirkulace",
    battery: "Baterie",
    grid: "Síť",
    wallbox: "Wallbox",
    house: "Dům",
    electrics: "Elektřina",
    enlarge: "Zvětšit",
    shrink: "Zpět na panel",
    current: "Nyní",
    mode: "Režim",
    boost: "Boost",
    details: "Podrobnosti",
    aux_heat: "Přitápění",
    discharge: "Výtlačný plyn",
    condenser: "Kondenzátor",
    liquid_line: "Kapalina",
    suction: "Sací plyn",
    condenser_pressure: "Vysoký tlak",
    condensation: "Kondenzace",
    evaporation: "Vypařování",
    superheat: "Přehřátí",
    subcooling: "Podchlazení",
    suction_pressure: "Nízký tlak",
    heater: "Topné těleso",
    defrosting: "Odtávání",
    heat: "Topení",
    cool: "Chlazení",
    water: "Teplá voda",
    defrost: "Odtávání",
    thermal_power: "Tepelný výkon",
    fault: "Porucha",
    reason: "Důvod",
    smart_grid: "SG",
    starts_today: "Starty dnes",
    defrosts_today: "Odtávání dnes",
    spark_last: "Poslední",
    energy_thermal: "Teplo",
    energy_electric: "Elektřina",
    spf: "SPF",
    idle: "Pohotovost",
    auto: "Automaticky",
    off: "Vypnuto",
    wood_stove: "Krbová kamna",
  },
};

function textsFor(hass) {
  const language = hass && hass.locale && hass.locale.language ? hass.locale.language : "en";
  const key = String(language).slice(0, 2).toLowerCase();
  return TEXTS[key] || TEXTS.en;
}

/* =========================================================================
 * Small graphical primitives
 * ========================================================================= */

/**
 * Rotating group. The invisible circle pins the bounding box so that
 * transform-box: fill-box rotates around the real centre.
 */
function spinner(cx, cy, radius, children, className) {
  const inner = svgEl("g", { class: `hpfc-spin${className ? ` ${className}` : ""}` }, [
    svgEl("circle", { cx: 0, cy: 0, r: radius, fill: "none", stroke: "none" }),
    ...children,
  ]);
  const outer = svgEl("g", { transform: `translate(${cx} ${cy})` }, [inner]);
  return { outer, inner };
}

function fanBlades(radius) {
  const blades = [];
  for (let i = 0; i < 3; i++) {
    blades.push(
      svgEl("path", {
        class: "hpfc-blade",
        transform: `rotate(${i * 120})`,
        d: `M 0 -2 C ${radius * 0.35} -${radius * 0.7} ${radius * 0.9} -${radius * 0.65} ${radius} -${radius * 0.15} C ${radius * 0.6} 0 ${radius * 0.25} ${radius * 0.25} 0 2 Z`,
      })
    );
  }
  return blades;
}

/** Circulation pump: housing plus a spinning impeller. */
function drawPump(scene, group, cx, cy, field, options) {
  const opts = options || {};
  const radius = opts.radius || 15;
  const wrap = svgEl("g", { class: "hpfc-pump" });
  wrap.appendChild(svgEl("circle", { cx, cy, r: radius, class: "hpfc-pump-body" }));
  const vanes = [];
  for (let i = 0; i < 3; i++) {
    vanes.push(
      svgEl("path", {
        class: "hpfc-vane",
        transform: `rotate(${i * 120})`,
        d: `M 0 0 Q ${radius * 0.55} -${radius * 0.2} ${radius * 0.72} -${radius * 0.6} Q ${radius * 0.25} -${radius * 0.5} 0 0 Z`,
      })
    );
  }
  const spin = spinner(cx, cy, radius - 3, vanes, "hpfc-impeller");
  wrap.appendChild(spin.outer);
  group.appendChild(wrap);

  if (field && field.entity) {
    attachAction(scene, wrap, {
      entity: field.entity,
      tap_action: field.tap_action,
      hold_action: field.hold_action,
      label: opts.label,
    });
  }

  scene.add(() => {
    const hass = scene.hass();
    const running =
      field && field.entity
        ? isActive(hass, field)
        : opts.running
          ? opts.running(hass)
          : Boolean(opts.fallbackRunning);
    wrap.classList.toggle("hpfc-running", running);
    setStyle(spin.inner, "animationDuration", `${opts.duration || 1.4}s`);
  });
  return wrap;
}

/** Status LED in the top right corner of a panel. */
function drawStatusDot(scene, group, cx, cy, resolver) {
  const dot = svgEl("circle", { cx, cy, r: 5, class: "hpfc-status" });
  group.appendChild(dot);
  scene.add(() => {
    const state = resolver(scene.hass());
    setAttr(dot, "class", `hpfc-status hpfc-status-${state}`);
  });
  return dot;
}

/** One or two readouts along the bottom edge of a panel. */
function drawBottomReadouts(scene, group, box, items) {
  const usable = items.filter(Boolean);
  if (!usable.length) return;
  const columns = Math.min(usable.length, 2);
  const width = (box.w - 28) / columns;
  usable.slice(0, 2).forEach((item, index) => {
    drawReadout(scene, group, box.x + 14 + width * index, box.y + box.h - 30, item.label, item.field, {
      colorize: item.colorize,
      strong: index === 0,
      // a name of the user's own gives way to its column
      labelWidth: width - 8,
    });
  });
}


/**
 * Small rounded label. When its entity can be operated the chip becomes a
 * button and shows a chevron.
 */
function drawChip(scene, group, box, field, options) {
  const opts = options || {};
  const chip = svgEl("g", { class: "hpfc-chip" });
  const rect = svgEl("rect", { x: box.x, y: box.y, width: box.w, height: box.h, rx: box.h / 2 });
  const text = svgText(box.x + box.w / 2, box.y + box.h / 2 + 4, opts.text || "", {
    "text-anchor": "middle",
  });
  const chevron = svgEl("path", {
    class: "hpfc-chevron",
    fill: "none",
    d: `M ${box.x + box.w - 17} ${box.y + box.h / 2 - 2} l 4 4.5 l 4 -4.5`,
  });
  chip.appendChild(rect);
  chip.appendChild(text);
  chip.appendChild(chevron);
  group.appendChild(chip);

  if (field && field.entity) {
    attachAction(scene, chip, {
      entity: field.entity,
      tap_action: field.tap_action,
      hold_action: field.hold_action,
      label: opts.label,
    });
  }

  scene.add(() => {
    const hass = scene.hass();
    const info = opts.resolve ? opts.resolve(hass) : {};
    const label = info.text !== undefined ? info.text : opts.text || displayValue(hass, field, "");
    const controls = scene.config.controls !== false && field && field.entity;
    const operable = Boolean(controls && isControllable(hass, field.entity));
    const menu = Boolean(controls && opensPanel(hass, field.entity));
    // A controller's wording can be a whole sentence; it gives way to the chip.
    shrinkToFit(text, label, box.w - 24 - (menu ? 14 : 0));
    const classes = ["hpfc-chip"];
    if (info.mode) classes.push(`hpfc-mode-${info.mode}`);
    if (info.active) classes.push("hpfc-chip-active");
    if (operable) classes.push("hpfc-chip-operable");
    setAttr(chip, "class", classes.join(" "));
    setStyle(chevron, "display", menu ? "" : "none");
    setAttr(text, "x", box.x + box.w / 2 - (menu ? 7 : 0));
  });
  return chip;
}

/* =========================================================================
 * The last 24 hours: what the plant did, minute by minute
 * =========================================================================
 * A dashboard sees its entities every time any of them changes, so the card
 * can keep a minute-by-minute record of what the plant was doing while the
 * dashboard was open - and keep it in the browser's storage, so that it
 * survives a reload and adds up to a day. A stretch without a record (the
 * dashboard was closed) takes the state of the minute before it: nothing
 * pushed, so nothing changed as far as the card knows.
 */

const TIMELINE_MINUTES = 24 * 60;
/** The strip, the hours under it and the legend below: what the row needs. */
const TIMELINE_HEIGHT = 58;

/** The states a minute can have, in the order the legend lists them, and the
 * character each takes in the record - one per minute, so a day is 1,440. */
const TIMELINE_STATES = ["heat", "water", "defrost", "cool", "idle"];
const TIMELINE_CHARS = { heat: "h", water: "w", defrost: "d", cool: "c", idle: "i" };
const TIMELINE_NAMES = Object.fromEntries(
  Object.entries(TIMELINE_CHARS).map(([state, char]) => [char, state])
);

/**
 * What the plant is doing this minute: defrosting, cooling or making hot
 * water when its wording says so, then the changeover valve's verdict, and
 * otherwise heating or standing still by its own running state.
 */
function plantState(hass, config, flags) {
  const heatpump = config.heatpump || {};
  const mode = heatPumpMode(hass, heatpump);
  if (mode === "defrost" || mode === "cool" || mode === "water") return mode;
  if (flags && flags.heatingPaused && flags.heatingPaused(hass)) return "water";
  const running = flags && flags.heatpumpRunning ? flags.heatpumpRunning(hass) : heatPumpRunning(hass, heatpump);
  return running ? "heat" : "idle";
}

/** The storage key of a card's record: what the card reads of its heat pump. */
function timelineKey(config) {
  const heatpump = config.heatpump || {};
  const watched = ["state_entity", "power", "compressor", "mode", "status", "entity", "defrost"]
    .map((key) => (heatpump[key] && heatpump[key].entity) || "")
    .concat([(config.dhw && config.dhw.changeover_valve && config.dhw.changeover_valve.entity) || ""]);
  const text = watched.join("|");
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return `heatpump-flow-card:timeline:${text}:${hash}`;
}

function readTimeline(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !Number.isFinite(entry.start) || typeof entry.cells !== "string") return null;
    return entry;
  } catch (err) {
    return null;
  }
}

function writeTimeline(key, entry) {
  try {
    window.localStorage.setItem(key, JSON.stringify(entry));
  } catch (err) {
    // A storage that is full or forbidden loses the record, never the card.
  }
}

/**
 * Folds this minute's state into the record. The record is a start minute
 * and one character per minute since; it never grows past a day, and a gap
 * of more than a day starts it over rather than filling it with one state.
 */
function sampleTimeline(entry, minute, state) {
  const char = TIMELINE_CHARS[state] || (state && TIMELINE_NAMES[state] ? state : TIMELINE_CHARS.idle);
  if (!entry || minute - (entry.start + entry.cells.length - 1) >= TIMELINE_MINUTES) {
    return { start: minute, cells: char };
  }
  const last = entry.start + entry.cells.length - 1;
  let cells = entry.cells;
  let start = entry.start;
  if (minute > last) {
    // nothing pushed in between: the state stood as far as the card knows
    cells += cells[cells.length - 1].repeat(minute - last - 1) + char;
  } else if (minute >= start) {
    cells = cells.slice(0, minute - start) + char + cells.slice(minute - start + 1);
  }
  if (cells.length > TIMELINE_MINUTES) {
    const cut = cells.length - TIMELINE_MINUTES;
    start += cut;
    cells = cells.slice(cut);
  }
  return { start, cells };
}

/** The runs of one state in the day that ends at `minute`, oldest first. */
function timelineRuns(entry, minute) {
  const runs = [];
  if (!entry) return runs;
  const from = minute - TIMELINE_MINUTES + 1;
  let start = Math.max(entry.start, from);
  const end = Math.min(entry.start + entry.cells.length - 1, minute);
  while (start <= end) {
    const state = TIMELINE_NAMES[entry.cells[start - entry.start]] || "idle";
    let stop = start;
    while (stop < end && entry.cells[stop - entry.start + 1] === state) stop++;
    runs.push({ state, from: start, to: stop });
    start = stop + 1;
  }
  return runs;
}

/** The minutes of one state in the day that ends at `minute`. */
function timelineMinutes(entry, minute, state) {
  return timelineRuns(entry, minute).reduce(
    (sum, run) => sum + (run.state === state ? run.to - run.from + 1 : 0),
    0
  );
}

function hoursLabel(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours}:${String(rest).padStart(2, "0")}`;
}

/**
 * The strip of the last 24 hours: a run of colour per state, the wall-clock
 * hours under it and a legend with the time each state took. The record ends
 * at the right edge; what lies before it is a day old.
 */
function drawTimeline(scene, box, config) {
  const texts = textsFor(scene.hass());
  const group = svgEl("g", { class: "hpfc-timeline" });
  scene.root.appendChild(group);
  const track = { x: box.x, y: box.y, w: box.w, h: 16 };
  group.appendChild(
    svgEl("rect", { x: track.x, y: track.y, width: track.w, height: track.h, rx: track.h / 2, class: "hpfc-tl-track" })
  );
  const runs = svgEl("g", { class: "hpfc-tl-runs" });
  group.appendChild(runs);
  const clipId = `hpfc-tl-clip-${++gradientCounter}`;
  scene.defs.appendChild(
    svgEl("clipPath", { id: clipId }, [
      svgEl("rect", { x: track.x, y: track.y, width: track.w, height: track.h, rx: track.h / 2 }),
    ])
  );
  runs.setAttribute("clip-path", `url(#${clipId})`);

  // The hours: every sixth hour back from now, labelled with its wall-clock time.
  const hourLabels = [];
  for (let back = 0; back <= 24; back += 6) {
    const x = track.x + track.w - (back / 24) * track.w;
    if (back > 0) {
      group.appendChild(
        svgEl("line", { x1: x, y1: track.y + track.h, x2: x, y2: track.y + track.h + 4, class: "hpfc-tl-tick" })
      );
    }
    const label = svgText(x, track.y + track.h + 15, "", {
      class: "hpfc-tl-label",
      "text-anchor": back === 0 ? "end" : back === 24 ? "start" : "middle",
    });
    group.appendChild(label);
    hourLabels.push({ back, label });
  }

  const legend = TIMELINE_STATES.map((state) => {
    const item = svgEl("g", { class: `hpfc-tl-item hpfc-tl-${state}` });
    const swatch = svgEl("rect", { x: 0, y: 0, width: 8, height: 8, rx: 2 });
    const text = svgText(12, 8, "", { class: "hpfc-tl-label" });
    item.appendChild(swatch);
    item.appendChild(text);
    group.appendChild(item);
    return { state, item, text, swatch };
  });

  let drawnKey = "";
  scene.add(() => {
    const hass = scene.hass();
    const minute = Math.floor(sparkNow() / 60000);
    const entry = scene.card._timeline;
    const key = entry ? `${entry.start}:${entry.cells.length}:${entry.cells[entry.cells.length - 1]}` : "";
    if (key !== drawnKey) {
      drawnKey = key;
      runs.innerHTML = "";
      for (const run of timelineRuns(entry, minute)) {
        const x = track.x + ((run.from - (minute - TIMELINE_MINUTES + 1)) / TIMELINE_MINUTES) * track.w;
        const w = Math.max(0.6, ((run.to - run.from + 1) / TIMELINE_MINUTES) * track.w);
        runs.appendChild(
          svgEl("rect", { x, y: track.y, width: w, height: track.h, class: `hpfc-tl-cell hpfc-tl-${run.state}` })
        );
      }
      // the legend, left to right, only for what the day held; a narrow card
      // names the states without their hours, which would not fit beside them
      let x = track.x;
      const brief = box.w < 620;
      for (const { state, item, text } of legend) {
        const minutes = timelineMinutes(entry, minute, state);
        setStyle(item, "display", minutes ? "" : "none");
        if (!minutes) continue;
        const name = texts[`tl_${state}`];
        setText(text, brief ? name : `${name} ${hoursLabel(minutes)}`);
        item.setAttribute("transform", `translate(${x} ${track.y + track.h + 22})`);
        // 10 px type: about 5.6 units a character, and room for the swatch
        x += 12 + String(name).length * 5.6 + (brief ? 12 : 7 * 5.6 + 14);
      }
    }
    const now = new Date(sparkNow());
    for (const { back, label } of hourLabels) {
      const at = new Date(now.getTime() - back * 3600000);
      setText(label, back === 0 ? texts.tl_now : String(at.getHours()).padStart(2, "0"));
    }
  });
  return group;
}

/** Wording a controller uses when there is nothing to report. */
const QUIET_MESSAGE = /^(0+|-{2,}|)$|keine|none|no active|nothing|alles ok|^ok$/i;

/**
 * Whether the plant reports a fault. An explicit alarm entity decides when it
 * is wired (on means fault, the way a sum alarm works); a message sensor alone
 * counts as quiet while it says there is nothing to report.
 */
function alarmActive(hass, cfg) {
  if (cfg.alarm && cfg.alarm.entity) return isActive(hass, cfg.alarm);
  if (cfg.message && cfg.message.entity) {
    if (isMissing(stateOf(hass, cfg.message))) return false;
    const text = String(rawValue(hass, cfg.message) || "");
    return text !== "" && !QUIET_MESSAGE.test(text.trim());
  }
  return false;
}

/**
 * The chips a configuration asks for, by their label, in the order they are
 * laid out: the fault first, so that it is never the one left out when space
 * runs short.
 */
function statusChipLabels(cfg, texts) {
  const labels = [];
  if (cfg.alarm || cfg.message) labels.push(texts.fault);
  if (cfg.reason) labels.push(texts.reason);
  if (cfg.smart_grid) labels.push(texts.smart_grid);
  if (cfg.cycles_today) labels.push(texts.starts_today);
  if (cfg.defrosts_today) labels.push(texts.defrosts_today);
  if (cfg.defrost_in) labels.push(texts.defrost_in);
  if (cfg.energy_thermal) labels.push(texts.energy_thermal);
  if (cfg.energy_electric) labels.push(texts.energy_electric);
  if (cfg.spf && cfg.spf.thermal && cfg.spf.electric) labels.push(texts.spf);
  if (cfg.outside_temp && cfg.outside_temp.day_min_max === true && fieldEntities(cfg.outside_temp).length === 1) {
    labels.push(texts.outside);
  }
  return labels;
}

/** One chip's width for a label - the estimate the strip lays its rows out with. */
function statusChipWidth(label) {
  return label.length * 6.2 + 22;
}

/**
 * How many rows the status strip needs to say everything it may have to say.
 * The chips wrap like text, and the plant is laid out around the rows - so
 * the count has to be known before anything is drawn. What a chip will say
 * is not known yet; a value of six characters is assumed.
 */
function statusStripRows(cfg, texts, boxWidth) {
  const labels = statusChipLabels(cfg, texts);
  if (!labels.length) return 0;
  let rows = 1;
  let used = 0;
  for (const label of labels) {
    const width = statusChipWidth(`${label}: ${"x".repeat(6)}`);
    if (used && used + 8 + width > boxWidth) {
      rows += 1;
      used = 0;
    }
    used += (used ? 8 : 0) + width;
  }
  return rows;
}

/**
 * A slim row of chips below the plant: a red fault chip while something is
 * wrong, the demand reason, the smart-grid state, and small diagnostic pills
 * (compressor starts today, defrost starts today). Everything is optional and
 * the row only exists when at least one field is configured. More chips than
 * fit on one line wrap onto the next - the scene reserved `rows` of them.
 */
function drawStatusStrip(scene, box, cfg, options) {
  const texts = textsFor(scene.hass());
  const rows = Math.max(1, (options && options.rows) || 1);
  const ROW_H = 32;
  const group = svgEl("g", { class: "hpfc-status" });
  scene.root.appendChild(group);

  const items = [];
  if (cfg.alarm || cfg.message) items.push({ kind: "alarm", field: cfg.message || cfg.alarm });
  if (cfg.reason) items.push({ kind: "reason", field: cfg.reason, label: texts.reason });
  if (cfg.smart_grid) items.push({ kind: "sg", field: cfg.smart_grid, label: texts.smart_grid });
  if (cfg.cycles_today) items.push({ kind: "cycles", field: cfg.cycles_today, label: texts.starts_today });
  if (cfg.defrosts_today) items.push({ kind: "defrosts", field: cfg.defrosts_today, label: texts.defrosts_today });
  if (cfg.defrost_in) items.push({ kind: "defrost_in", field: cfg.defrost_in, label: texts.defrost_in });

  // The statistics chips: the day's energies, the seasonal performance factor,
  // and the outside temperature's range. Each asks the recorder its question
  // once and keeps the answer where its chip finds it.
  const stats = [];
  if (cfg.energy_thermal) {
    items.push({ kind: "energy_thermal", field: cfg.energy_thermal, label: texts.energy_thermal });
    if (cfg.energy_thermal.today === true && fieldEntities(cfg.energy_thermal).length === 1) {
      const entity = fieldEntities(cfg.energy_thermal)[0];
      items[items.length - 1].statKey = `energy:${entity}`;
      stats.push({
        key: `energy:${entity}`,
        spec: {
          ids: () => [entity],
          start: () => startOfPeriod("day", sparkNow()),
          read: (rows, hass) => statEnergyTotal(rows[entity], unitOf(hass, cfg.energy_thermal)),
        },
        apply: (store, hass) =>
          store.value === null ? null : `${formatNumber(hass, store.value, { decimals: 1 })} kWh`,
      });
    }
  }
  if (cfg.energy_electric) {
    items.push({ kind: "energy_electric", field: cfg.energy_electric, label: texts.energy_electric });
    if (cfg.energy_electric.today === true && fieldEntities(cfg.energy_electric).length === 1) {
      const entity = fieldEntities(cfg.energy_electric)[0];
      items[items.length - 1].statKey = `energy:${entity}`;
      stats.push({
        key: `energy:${entity}`,
        spec: {
          ids: () => [entity],
          start: () => startOfPeriod("day", sparkNow()),
          read: (rows, hass) => statEnergyTotal(rows[entity], unitOf(hass, cfg.energy_electric)),
        },
        apply: (store, hass) =>
          store.value === null ? null : `${formatNumber(hass, store.value, { decimals: 1 })} kWh`,
      });
    }
  }
  if (cfg.spf && cfg.spf.thermal && cfg.spf.electric) {
    items.push({ kind: "spf", field: cfg.spf, label: texts.spf });
    const thermal = fieldEntities(cfg.spf.thermal)[0];
    const electric = fieldEntities(cfg.spf.electric)[0];
    if (thermal && electric) {
      items[items.length - 1].statKey = `spf:${thermal}/${electric}:${cfg.spf.period}`;
      stats.push({
        key: `spf:${thermal}/${electric}:${cfg.spf.period}`,
        spec: {
          ids: () => [thermal, electric],
          start: () => startOfPeriod(cfg.spf.period, sparkNow()),
          read: (rows, hass) => {
            const heat = statEnergyTotal(rows[thermal], unitOf(hass, cfg.spf.thermal));
            const draw = statEnergyTotal(rows[electric], unitOf(hass, cfg.spf.electric));
            if (heat === null || draw === null || draw <= 0) return null;
            return heat / draw;
          },
        },
        apply: (store, hass) =>
          store.value === null || !Number.isFinite(store.value)
            ? null
            : formatNumber(hass, store.value, { decimals: cfg.spf.decimals }),
      });
    }
  }
  if (cfg.outside_temp && cfg.outside_temp.day_min_max === true) {
    const entities = fieldEntities(cfg.outside_temp);
    if (entities.length === 1) {
      items.push({ kind: "outside", field: cfg.outside_temp, label: texts.outside });
      items[items.length - 1].statKey = `outside:${entities[0]}`;
      stats.push({
        key: `outside:${entities[0]}`,
        spec: {
          ids: () => entities,
          start: () => startOfPeriod("day", sparkNow()),
          read: (rows) => statRange(rows[entities[0]]),
        },
        apply: (store, hass) => {
          if (!store.value) return null;
          const unit = unitOf(hass, cfg.outside_temp) || "";
          const lo = formatNumber(hass, store.value.min, { decimals: 1 });
          const hi = formatNumber(hass, store.value.max, { decimals: 1 });
          return unit ? `${lo} … ${hi} ${unit}` : `${lo} … ${hi}`;
        },
      });
    }
  }
  const stores = {};
  for (const entry of stats) stores[entry.key] = registerStats(scene, entry.key, entry.spec);
  const statAnswers = new Map(stats.map((entry) => [entry.key, entry.apply]));

  const chips = items.map((item) => {
    const chip = svgEl("g", { class: `hpfc-status-chip hpfc-status-${item.kind}` });
    const rect = svgEl("rect", { y: box.y, height: box.h, rx: box.h / 2 });
    const text = svgText(0, box.y + box.h / 2 + 4, "", { "text-anchor": "start" });
    chip.appendChild(rect);
    chip.appendChild(text);
    group.appendChild(chip);
    if (item.field && item.field.entity) {
      attachAction(scene, chip, {
        entity: item.field.entity,
        tap_action: item.field.tap_action,
        hold_action: item.field.hold_action,
        label: item.label || texts.fault,
      });
    }
    return { item, chip, rect, text };
  });

  scene.add(() => {
    const hass = scene.hass();
    const right = box.x + box.w;
    // Chip after chip, row after row: the plant left room for `rows` of them.
    let x = box.x;
    let row = 0;
    let y = box.y;
    for (const { item, chip, rect, text } of chips) {
      let label = "";
      let show = true;
      if (item.kind === "alarm") {
        const active = alarmActive(hass, cfg);
        show = active;
        chip.classList.toggle("hpfc-alarm-on", active);
        if (active) {
          const wording =
            cfg.message && cfg.message.entity && !isMissing(stateOf(hass, cfg.message))
              ? displayValue(hass, cfg.message, "")
              : "";
          label = wording || texts.fault;
        }
      } else if (item.kind === "defrost_in") {
        // Minutes until the next defrost: a plain count gets its unit, and a
        // controller that gives no number hides the chip.
        const minutes = numberValue(hass, item.field);
        show = minutes !== null;
        const value = displayValue(hass, item.field, "");
        label = show
          ? `${item.label}: ${unitOf(hass, item.field) ? value : `${value} ${textsFor(hass).minutes_short}`}`
          : "";
      } else if (item.statKey) {
        // A statistics chip says what the recorder answered, or nothing at all.
        const apply = statAnswers.get(item.statKey);
        const store = stores[item.statKey];
        const value = apply ? apply(store, hass) : null;
        show = value !== null && value !== undefined && value !== "";
        label = show ? `${item.label}: ${value}` : "";
      } else {
        const st = stateOf(hass, item.field);
        show = Boolean(st) && !isMissing(st);
        const value = displayValue(hass, item.field, "");
        if (show && value === "") show = false;
        label = `${item.label}: ${value}`;
      }
      if (!show) {
        setStyle(chip, "display", "none");
        continue;
      }
      let width = statusChipWidth(label);
      // What does not fit on this line starts the next, as long as one is reserved.
      if (x > box.x && x + width > right && row + 1 < rows) {
        row += 1;
        x = box.x;
        y = box.y + row * ROW_H;
      }
      const remaining = right - x;
      if (width > remaining) {
        // On the last line a chip gives way: shortened, or left out.
        const maxChars = Math.floor((remaining - 32) / 6.2);
        if (maxChars < 4 || x + 46 > right) {
          setStyle(chip, "display", "none");
          continue;
        }
        label = `${label.slice(0, maxChars)}…`;
        width = statusChipWidth(label);
      }
      setStyle(chip, "display", "");
      setText(text, label);
      setAttr(text, "x", x + 11);
      setAttr(text, "y", y + box.h / 2 + 4);
      setAttr(rect, "x", x);
      setAttr(rect, "y", y);
      setAttr(rect, "width", width);
      x += width + 8;
    }
  });
  return group;
}

/* =========================================================================
 * Components
 * ========================================================================= */

const MODE_PATTERNS = [
  ["defrost", ["defrost", "abtau", "enteis"]],
  ["water", ["water", "wasser", "dhw", "brauch", "ww"]],
  ["cool", ["cool", "kühl", "kuehl", "klima"]],
  ["heat", ["heat", "heiz", "warm"]],
  ["auto", ["automat", "auto", "zeitprogramm", "time program", "normal"]],
  ["idle", ["idle", "standby", "bereit", "pause", "ready"]],
  ["off", ["off", "aus", "unavailable"]],
];

/**
 * Label for a mode chip: the entity's own (already translated) state, unless
 * that state is a technical token such as "heating" - then our own wording.
 */
function modeLabel(hass, field, fallback) {
  if (!field || !field.entity) return fallback;
  const raw = rawValue(hass, field);
  const text = displayValue(hass, field, "");
  if (raw === undefined || raw === null || text === "") return fallback;
  const technical = /^[a-z][a-z0-9_]*$/i.test(String(raw));
  return technical ? fallback : text;
}

function heatPumpMode(hass, cfg) {
  // An explicit defrost signal beats everything else.
  if (cfg.defrost && cfg.defrost.entity && isActive(hass, cfg.defrost)) return "defrost";
  // `status` is what the heat pump is doing, `mode` is what it was told to do.
  const source = cfg.status && cfg.status.entity ? cfg.status : cfg.mode;
  if (source && source.entity) {
    const st = stateOf(hass, source);
    if (!isMissing(st)) {
      const raw = String(
        source.attribute
          ? rawValue(hass, source)
          : st.attributes && st.attributes.hvac_action
            ? st.attributes.hvac_action
            : st.state
      ).toLowerCase();
      for (const [mode, needles] of MODE_PATTERNS) {
        if (needles.some((needle) => raw.includes(needle))) return mode;
      }
      // A wording the card does not know says nothing about heating: the
      // plant's own running state decides, as it does without any status.
    }
  }
  return heatPumpRunning(hass, cfg) ? "heat" : "idle";
}

/**
 * Which known mode a status/mode field's wording names - "water", "cool",
 * "heat", "defrost", "auto", "idle" or "off" - or null when the wording says
 * nothing the card knows.
 */
function modeCategory(hass, field) {
  if (!field || !field.entity) return null;
  const st = stateOf(hass, field);
  if (!st || isMissing(st)) return null;
  const raw = String(field.attribute ? rawValue(hass, field) : st.state).toLowerCase();
  for (const [mode, needles] of MODE_PATTERNS) {
    if (needles.some((needle) => raw.includes(needle))) return mode;
  }
  return null;
}

/** The binary readings a changeover valve can give, each naming its side. */
const VALVE_HOT_WATER_WORDS = new Set(["on", "open", "true", "1"]);
const VALVE_HEATING_WORDS = new Set(["off", "closed", "false", "0"]);

/**
 * Whether the changeover valve between heating and hot water routes the heat
 * pump to the tank (#58). `true` on hot water, `false` on heating or any other
 * position the card knows, `null` when the valve says nothing - no field, a
 * dead entity, or a wording the card does not know. `invert: true` flips the
 * binary readings of a valve whose "on" means heating.
 */
function valveOnHotWater(hass, field) {
  if (!field || !field.entity) return null;
  const st = stateOf(hass, field);
  if (!st || isMissing(st)) return null;
  const raw = field.attribute ? rawValue(hass, field) : st.state;
  if (raw === undefined || raw === null || raw === "") return null;
  const text = String(raw).trim().toLowerCase();
  const flip = (onHotWater) => (field.invert ? !onHotWater : onHotWater);
  if (VALVE_HOT_WATER_WORDS.has(text)) return flip(true);
  if (VALVE_HEATING_WORDS.has(text)) return flip(false);
  const num = Number(text.replace(",", "."));
  if (Number.isFinite(num)) return flip(num > 0);
  // iDM M63 Web feedback names the DHW priority position "Vorrang" (#81).
  // Match this physical valve label only; do not broaden generic mode detection.
  if (text === "vorrang") return true;
  const category = modeCategory(hass, field);
  if (category === "water") return true;
  if (category && category !== "auto") return false;
  return null;
}

/**
 * The changeover valve's verdict while it means anything (#58). A valve shows
 * where the heat pump sends its water, so it keeps quiet whenever a signal of
 * the heat pump says it stands still: then the valve rests wherever its last
 * cycle left it. A heat pump without any signal of its own leaves the valve
 * to speak - it is the only thing on the card that moves.
 */
function routedValveOnHotWater(scene, hass, field) {
  const heatpump = (scene.config && scene.config.heatpump) || {};
  const signalled = ["state_entity", "power", "compressor", "entity", "mode"].some(
    (key) => heatpump[key] && heatpump[key].entity
  );
  if (signalled && scene.flags.heatpumpRunning && !scene.flags.heatpumpRunning(hass)) return null;
  return valveOnHotWater(hass, field);
}

/**
 * Whether the plant cools right now. An explicit `cooling` signal beats
 * everything (the way `defrost` does); otherwise the mode says it - a status
 * or mode text of "Kühlen"/"cooling" is exactly what the heat pump reports.
 */
function heatPumpCooling(hass, cfg) {
  if (cfg.cooling && cfg.cooling.entity) return isActive(hass, cfg.cooling);
  return heatPumpMode(hass, cfg) === "cool";
}

/** How controllers word natural (passive) cooling - no compressor, just
 * brine or water carrying the cold, the fan standing still. */
const PASSIVE_COOLING_PATTERN =
  /natural\s*cool|passive\s*cool|free\s*cool|nat(ü|ue)rliche[\s\S]*?k(ü|ue)hl|passiv[\s\S]*?k(ü|ue)hl|freie[\s\S]*?k(ü|ue)hl/i;

/**
 * Whether the plant cools passively right now. Counts only while it cools
 * at all: a natural-cooling mode that is not running is a plan, not a state.
 */
function heatPumpPassiveCooling(hass, cfg) {
  if (cfg.passive_cooling && cfg.passive_cooling.entity) return isActive(hass, cfg.passive_cooling);
  if (!heatPumpCooling(hass, cfg)) return false;
  const source = cfg.status || cfg.mode;
  if (!source || !source.entity) return false;
  const text = String(rawValue(hass, source) || "");
  return PASSIVE_COOLING_PATTERN.test(text);
}

function heatPumpRunning(hass, cfg) {
  if (cfg.state_entity && cfg.state_entity.entity) return isActive(hass, cfg.state_entity);
  if (cfg.power && cfg.power.entity) {
    const value = powerWatts(hass, cfg.power);
    if (value !== null) return value > (cfg.power_threshold === undefined ? 20 : cfg.power_threshold);
  }
  if (cfg.compressor && cfg.compressor.entity) {
    const value = numberValue(hass, cfg.compressor);
    if (value !== null) return value > 0;
  }
  if (cfg.entity) return isActive(hass, { entity: cfg.entity });
  if (cfg.mode && cfg.mode.entity) {
    const mode = String(rawValue(hass, cfg.mode) || "").toLowerCase();
    return !["off", "aus", "idle", "standby", "unavailable", "unknown"].some((needle) =>
      mode.includes(needle)
    );
  }
  return false;
}

/**
 * The COP the plant achieves right now, from two meters the card already
 * knows: thermal output over electrical draw. Both are normalized to watts
 * first, so a kW meter against a W meter comes out right. Null while either
 * side is missing or the heat pump is switched off - division by zero is not
 * a working number.
 */
function computedCop(cop) {
  if (!cop || cop.calculate !== true) return null;
  const thermal = cop.thermal_power;
  const power = cop.power;
  return (hass) => {
    const heat = powerWatts(hass, thermal);
    const electric = powerWatts(hass, power);
    if (heat === null || electric === null || electric <= 0) return null;
    return formatNumber(hass, heat / electric, { decimals: cop.decimals });
  };
}

/**
 * The thermal output from two values the card already knows: electrical draw
 * times COP, in kilowatts. Null while either side is missing or the plant is
 * off - zero draw times any factor is not a reading worth showing.
 */
function computedThermal(thermal) {
  if (!thermal || thermal.calculate !== true) return null;
  const power = thermal.power;
  const cop = thermal.cop;
  return (hass) => {
    const electric = powerWatts(hass, power);
    const factor = numberValue(hass, cop);
    if (electric === null || electric <= 0 || factor === null || factor <= 0) return null;
    const kw = (electric * factor) / 1000;
    const decimals = thermal.decimals !== undefined ? thermal.decimals : 1;
    return `${formatNumber(hass, kw, { decimals })} kW`;
  };
}

const REF_CIRCUIT_FIELDS = [
  "ref_discharge_temp",
  "ref_condenser_temp",
  "ref_liquid_temp",
  "ref_suction_temp",
  "ref_condenser_pressure",
  "ref_suction_pressure",
  "ref_condensation_temp",
  "ref_evaporation_temp",
  "ref_subcooling",
  "ref_superheat",
];
const REF_CIRCUIT_HEIGHT = 190;
// The refrigerant loop's four temperature points, in loop order - the order
// is also the numbering on the drawing. These are the measured values.
const REF_CIRCUIT_POINTS = [
  { field: "ref_discharge_temp", text: "discharge" },
  { field: "ref_condenser_temp", text: "condenser" },
  { field: "ref_liquid_temp", text: "liquid_line" },
  { field: "ref_suction_temp", text: "suction" },
];
// The two sides of the loop, in the order they stack in their column: each
// with its pressure, the saturation temperature the controller computes from
// that pressure, and the difference to the measured temperature beside it -
// subcooling to the liquid line, superheat to the suction gas. Only the
// pressure is measured; the saturation temperature is the controller's, the
// difference the card's own, and both get a dashed marker. They sit on the
// same physical spots as the condenser and the evaporator - marker 2 and
// marker 4 on the loop - and are listed below the temperatures, the high side
// in the left column and the low side in the right (#52).
const REF_CIRCUIT_SIDES = [
  { field: "ref_condenser_pressure", text: "condenser_pressure", marker: 2 },
  { field: "ref_condensation_temp", text: "condensation", marker: 2, calculated: true },
  { field: "ref_subcooling", text: "subcooling", marker: 2, calculated: true, computed: true },
  { field: "ref_suction_pressure", text: "suction_pressure", marker: 4 },
  { field: "ref_evaporation_temp", text: "evaporation", marker: 4, calculated: true },
  { field: "ref_superheat", text: "superheat", marker: 4, calculated: true, computed: true },
];
const REF_CIRCUIT_COLORS = {
  discharge: "#dc2626",
  condenser: "#f97316",
  liquid: "#a855f7",
  suction: "#3b82f6",
};

/** The refrigerant circuit is drawn when a sensor for it is set and it is not switched off. */
function refCircuitShown(cfg) {
  return cfg.ref_circuit !== false && REF_CIRCUIT_FIELDS.some((key) => cfg[key]);
}

/**
 * Superheat or subcooling in kelvin: one refrigerant temperature minus
 * another - suction gas minus evaporating, condensing minus liquid line.
 * Both readings are taken in Celsius first, so a Fahrenheit sensor among
 * Celsius ones still gives the right difference. Null while either side is
 * missing. Never clamped: a negative superheat is a fault, and a technician
 * wants to see exactly that.
 */
function computedDifference(field) {
  if (!field || field.calculate !== true) return null;
  return (hass) => {
    const hot = tempCelsius(hass, field.hot);
    const cold = tempCelsius(hass, field.cold);
    if (hot === null || cold === null) return null;
    return `${formatNumber(hass, hot - cold, { decimals: field.decimals !== undefined ? field.decimals : 1 })} K`;
  };
}

/**
 * The side readings in their two columns: the high side (marker 2) on the
 * left, the low side (marker 4) on the right, each stacked in list order.
 */
function refCircuitColumns(cfg) {
  const columns = [[], []];
  for (const point of REF_CIRCUIT_SIDES) {
    if (!cfg[point.field]) continue;
    const column = point.marker === 2 ? 0 : 1;
    const row = columns[column].length;
    columns[column].push({ ...point, column, row, compute: computedDifference(cfg[point.field]) });
  }
  return columns;
}

/** The readings listed under the loop, row by row: the four measured
 * temperature points, then the two sides - the high side in the left column,
 * the low side in the right. `dot` names the numbered dot on the loop a
 * reading belongs to; the side readings have none of their own. */
function refCircuitReadings(cfg) {
  const readings = REF_CIRCUIT_POINTS.map((point, index) => ({
    ...point,
    marker: index + 1,
    dot: index,
    column: index % 2,
    row: Math.floor(index / 2),
  }));
  const columns = refCircuitColumns(cfg);
  const rows = Math.max(columns[0].length, columns[1].length);
  // the sides start under the two rows of temperatures
  for (let row = 0; row < rows; row++) {
    for (const column of columns) if (column[row]) readings.push({ ...column[row], row: row + 2 });
  }
  return readings;
}

/** The refrigerant circuit's height: the four temperature readings, plus as
 * many rows as the taller side needs (#52). */
function refCircuitHeight(cfg) {
  if (!refCircuitShown(cfg)) return 0;
  const columns = refCircuitColumns(cfg);
  return REF_CIRCUIT_HEIGHT + Math.max(columns[0].length, columns[1].length) * 38;
}

/**
 * Refrigerant loop inside the heat pump panel: compressor, condenser, expansion
 * valve and evaporator, with the four measuring points numbered on the loop and
 * listed underneath.
 */
function drawRefCircuit(scene, parent, box, cfg, running) {
  const texts = textsFor(scene.hass());
  const group = svgEl("g", { class: "hpfc-ref-circuit" });
  parent.appendChild(group);
  const x0 = box.x + 44;
  const x1 = box.x + 156;
  const y0 = box.y + 14;
  const y1 = box.y + 98;
  const mid = (a, b) => (a + b) / 2;
  const at = (a, b, f) => a + (b - a) * f;
  const surface = { fill: "var(--hpfc-surface)" };

  const gearX = at(x0, x1, 0.3);

  const loop = svgEl("g", { class: "hpfc-pipe-group hpfc-ref-loop" });
  const dotLayer = [];
  [
    ["M", [x0, y0], [gearX, y0], REF_CIRCUIT_COLORS.suction],
    ["M", [gearX, y0], [x1, y0], REF_CIRCUIT_COLORS.discharge],
    ["M", [x1, y0], [x1, y1], REF_CIRCUIT_COLORS.condenser],
    ["M", [x1, y1], [x0, y1], REF_CIRCUIT_COLORS.liquid],
    ["M", [x0, y1], [x0, y0], REF_CIRCUIT_COLORS.suction],
  ].forEach(([, from, to, color]) => {
    const d = `M ${from[0]} ${from[1]} L ${to[0]} ${to[1]}`;
    loop.appendChild(svgEl("path", { d, class: "hpfc-pipe", stroke: color, fill: "none" }));
    const dots = svgEl("path", { d, class: "hpfc-dots", fill: "none" });
    dotLayer.push(dots);
    loop.appendChild(dots);
  });
  group.appendChild(loop);

  // condenser and evaporator coils, expansion valve
  const coil = (x, color) =>
    svgEl("rect", {
      x: x - 7,
      y: at(y0, y1, 0.4),
      width: 14,
      height: (y1 - y0) * 0.4,
      rx: 3,
      class: "hpfc-ref-part",
      stroke: color,
      ...surface,
    });
  group.appendChild(coil(x1, REF_CIRCUIT_COLORS.condenser));
  group.appendChild(coil(x0, REF_CIRCUIT_COLORS.suction));
  const valveX = mid(x0, x1) - 8;
  group.appendChild(
    svgEl("polygon", {
      points: `${valveX - 8},${y1 - 6} ${valveX + 8},${y1 + 6} ${valveX + 8},${y1 - 6} ${valveX - 8},${y1 + 6}`,
      class: "hpfc-ref-part",
      ...surface,
    })
  );

  // compressor on the top edge, between the suction corner and the discharge point
  const spokes = [0, 45, 90, 135].map((angle) =>
    svgEl("rect", { x: -2, y: -13, width: 4, height: 26, rx: 1.5, transform: `rotate(${angle})`, class: "hpfc-ref-gear" })
  );
  const gear = spinner(gearX, y0, 13, [svgEl("circle", { r: 9, class: "hpfc-ref-gear" }), ...spokes], "hpfc-ref-spin");
  group.appendChild(svgEl("circle", { cx: gearX, cy: y0, r: 15, class: "hpfc-ref-part", ...surface }));
  group.appendChild(gear.outer);
  group.appendChild(svgEl("circle", { cx: gearX, cy: y0, r: 4, ...surface }));

  // measuring points on the loop, numbered the way the readings below are
  const spots = [
    [at(x0, x1, 0.74), y0],
    [x1, at(y0, y1, 0.62)],
    [at(x0, x1, 0.8), y1],
    [x0, at(y0, y1, 0.25)],
  ];
  const dots = REF_CIRCUIT_POINTS.map((point, index) => {
    const dot = svgEl("g", { class: "hpfc-ref-dot", "data-point": index + 1 });
    dot.appendChild(svgEl("circle", { cx: spots[index][0], cy: spots[index][1], r: 7.5 }));
    dot.appendChild(
      svgText(spots[index][0], spots[index][1] + 3.2, String(index + 1), { "text-anchor": "middle" })
    );
    group.appendChild(dot);
    return dot;
  });

  // readings, two by two: the number sits in front of the value, the same
  // marker as on the loop, so the label keeps the whole column. Below the
  // temperatures follow the two sides, reusing the loop's markers 2 and 4:
  // the high side in the left column, the low side in the right - the
  // pressure, the saturation temperature computed from it and their
  // difference to the measured temperature, dashed for the computed ones,
  // which no sensor measures.
  const gridY = box.y + 122;
  const readings = refCircuitReadings(cfg);
  const markers = [];
  readings.forEach((point, index) => {
    const x = box.x + 12 + point.column * 90;
    const y = gridY + point.row * 38;
    drawReadout(scene, group, x, y, texts[point.text], cfg[point.field], {
      labelWidth: 86,
      indent: 18,
      compute: point.compute,
    });
    const marker = svgEl(
      "g",
      { class: point.calculated ? "hpfc-ref-dot hpfc-ref-marker hpfc-ref-calc" : "hpfc-ref-dot hpfc-ref-marker" },
      [
      svgEl("circle", { cx: x + 7, cy: y + 12, r: 6.5 }),
      svgText(x + 7, y + 14.6, String(point.marker), { "text-anchor": "middle" }),
    ]);
    group.appendChild(marker);
    markers.push(marker);
  });

  scene.add(() => {
    const hass = scene.hass();
    const on = running(hass);
    group.classList.toggle("hpfc-running", on);
    loop.classList.toggle("hpfc-idle", !on && scene.config.dim_inactive !== false);
    loop.classList.toggle("hpfc-stopped", !on);
    for (const dotPath of dotLayer) {
      setStyle(dotPath, "display", on && scene.config.animation !== false ? "" : "none");
    }
    readings.forEach((point, index) => {
      const field = cfg[point.field];
      // A computed difference is unset while either of its readings is.
      const unset = point.compute
        ? point.compute(hass) === null
        : !field || isMissing(stateOf(hass, field));
      // The loop only numbers the four temperature points; a side reading has
      // a marker but no dot of its own on the loop.
      if (point.dot !== undefined) dots[point.dot].classList.toggle("hpfc-unset", unset);
      markers[index].classList.toggle("hpfc-unset", unset);
    });
  });
}

/** The refrigerant loop follows the compressor itself when it reports a value, otherwise the heat pump. */
function compressorRunning(hass, cfg) {
  const load = cfg.compressor ? numberValue(hass, cfg.compressor) : null;
  return load !== null ? load > 0 : heatPumpRunning(hass, cfg);
}

/** How many readouts stand beside the heat pump's unit; the panel grows 38 px per row past the third. */
function heatPumpReadoutCount(cfg) {
  return [cfg.power, cfg.thermal_power, cfg.cop, cfg.eer, cfg.outside_temp, cfg.compressor, cfg.fan_speed].filter(Boolean).length;
}

/**
 * A boiler's burner: the stove's two-tone flame in a cabinet, lit while the
 * boiler runs. A pellet boiler burns from a tray of pellets at the bottom,
 * where the fan unit has its grille.
 */
function drawBurner(scene, unit, cx, pellets, running) {
  const burner = svgEl("g", { class: "hpfc-burner" });
  const cy = unit.y + 30;
  burner.appendChild(
    svgEl("path", {
      class: "hpfc-flame-outer",
      d: `M ${cx} ${cy - 22} c 10 10 14 18 14 26 a 14 14 0 1 1 -28 0 c 0 -8 4 -16 14 -26 Z`,
    })
  );
  burner.appendChild(
    svgEl("path", {
      class: "hpfc-flame-inner",
      d: `M ${cx} ${cy - 8} c 5 6 7 10 7 14 a 7 7 0 1 1 -14 0 c 0 -4 2 -8 7 -14 Z`,
    })
  );
  if (pellets) {
    burner.appendChild(
      svgEl("rect", { x: unit.x + 22, y: unit.y + unit.h - 22, width: unit.w - 44, height: 11, rx: 3, class: "hpfc-pellet-tray" })
    );
    for (let i = 0; i < 4; i++) {
      burner.appendChild(
        svgEl("circle", { cx: unit.x + 31 + i * 6, cy: unit.y + unit.h - 16.5, r: 2.2, class: "hpfc-pellet" })
      );
    }
  }
  scene.add(() => burner.classList.toggle("hpfc-on", Boolean(running(scene.hass()))));
  return burner;
}

/**
 * What a style adds to a symbol, inside the symbol's own box and without a
 * word: the heat pump's housing and the storage tank. `classic` adds nothing.
 * The marks carry no class the overlap rules read, and they stay inside the
 * outline, so every rule holds as it does for classic.
 */
function drawHousingMark(scene, unit) {
  const style = styleOf(scene.config);
  if (style === "classic") return null;
  const group = svgEl("g", { class: `hpfc-housing-mark hpfc-symbol-${style}` });
  if (style === "technical") {
    // the enclosure's inner frame
    group.appendChild(
      svgEl("rect", { x: unit.x + 4, y: unit.y + 4, width: unit.w - 8, height: unit.h - 8, rx: 1, class: "hpfc-mark-frame" })
    );
  } else if (style === "soft") {
    // a strip of light down the left of the cabinet
    group.appendChild(
      svgEl("rect", { x: unit.x + 6, y: unit.y + 8, width: 7, height: unit.h - 16, rx: 3.5, class: "hpfc-mark-light" })
    );
  }
  return group;
}

/** The storage tank's mark, by style: level ticks, or a band of light. */
function drawTankMark(scene, tank) {
  const style = styleOf(scene.config);
  if (style === "classic") return null;
  const group = svgEl("g", { class: `hpfc-tank-mark hpfc-symbol-${style}` });
  // a slim vessel has no room for a mark
  if (tank.w < 30) return group;
  if (style === "technical") {
    for (const share of [0.25, 0.5, 0.75]) {
      const y = tank.y + tank.h * share;
      group.appendChild(svgEl("line", { x1: tank.x + 6, x2: tank.x + 12, y1: y, y2: y, class: "hpfc-mark-line" }));
    }
  } else if (style === "soft") {
    const radius = tankRadius(style, 26);
    group.appendChild(
      svgEl("rect", {
        x: tank.x + 5,
        y: tank.y + radius * 0.7,
        width: 5,
        height: tank.h - radius * 1.4,
        rx: 2.5,
        class: "hpfc-mark-light",
      })
    );
  }
  return group;
}

function drawHeatPump(scene, box, cfg) {
  const texts = textsFor(scene.hass());
  // The refrigerant circuit sits below the mode chip; everything above keeps its place.
  const baseH = box.h - refCircuitHeight(cfg);
  const kind = heatSourceKind({ heatpump: cfg });
  const group = drawPanel(scene, box, cfg.name || texts[heatSourceText({ heatpump: cfg })], {
    entity: cfg.entity,
    tap_action: cfg.tap_action,
    hold_action: cfg.hold_action,
    // the status dot keeps its corner
    titleWidth: box.w - 48,
  });
  group.classList.add("hpfc-heatpump");

  drawStatusDot(scene, group, box.x + box.w - 16, box.y + 16, (hass) => {
    if (cfg.entity && isMissing(hass && hass.states ? hass.states[cfg.entity] : undefined)) {
      return "unknown";
    }
    return heatPumpRunning(hass, cfg) ? "on" : "off";
  });

  // Outdoor unit with fan. A brine-to-water or water-to-water heat pump has
  // no air-side at all: `fan: false` leaves the cabinet with its grille and
  // draws the primary circuit's brine ports instead of blades that would
  // never turn.
  const unit = { x: box.x + 14, y: box.y + 52, w: 80, h: 80 };
  group.appendChild(
    svgEl("rect", { x: unit.x, y: unit.y, width: unit.w, height: unit.h, rx: 12, class: "hpfc-hp-body" })
  );
  // A pellet boiler burns from a tray of pellets where the fan unit has its
  // grille; the tray is drawn with the burner below.
  if (kind !== "pellet") {
    for (let i = 0; i < 4; i++) {
      group.appendChild(
        svgEl("line", {
          x1: unit.x + 10,
          x2: unit.x + unit.w - 10,
          y1: unit.y + unit.h - 26 + i * 6,
          y2: unit.y + unit.h - 26 + i * 6,
          class: "hpfc-grille",
        })
      );
    }
  }
  const housingMark = drawHousingMark(scene, unit);
  if (housingMark) group.appendChild(housingMark);
  const fanCenter = { x: unit.x + unit.w / 2, y: unit.y + 32 };
  let fan = null;
  if (kind === "boiler" || kind === "pellet") {
    // A burner instead of the outdoor unit: the stove's flame in the cabinet,
    // lit while the boiler runs. No air side, so no steam over it.
    group.appendChild(drawBurner(scene, unit, fanCenter.x, kind === "pellet", (hass) => heatPumpRunning(hass, cfg)));
  } else if (kind === "district") {
    // A heat exchanger in the outdoor unit's ring: the network's loop hands
    // its heat to the house's across the plates, which light up while the
    // station draws.
    const exchanger = svgEl("g", { class: "hpfc-hx" });
    exchanger.appendChild(svgEl("circle", { cx: fanCenter.x, cy: fanCenter.y, r: 27, class: "hpfc-fan-ring" }));
    for (let dx = -16.5; dx <= 17; dx += 6.6) {
      const reach = Math.sqrt(23 * 23 - dx * dx);
      exchanger.appendChild(
        svgEl("line", {
          x1: fanCenter.x + dx,
          y1: fanCenter.y - reach,
          x2: fanCenter.x + dx,
          y2: fanCenter.y + reach,
          class: "hpfc-hx-plate",
        })
      );
    }
    group.appendChild(exchanger);
    scene.add(() => exchanger.classList.toggle("hpfc-on", heatPumpRunning(scene.hass(), cfg)));
  } else if (cfg.fan === false) {
    // two brine ports, fed by the primary loop
    const portY = fanCenter.y + 6;
    group.appendChild(
      svgEl("line", {
        x1: unit.x + 8,
        y1: portY,
        x2: unit.x + 30,
        y2: portY,
        class: "hpfc-brine-port hpfc-brine-in",
      })
    );
    group.appendChild(
      svgEl("line", {
        x1: unit.x + unit.w - 30,
        y1: portY,
        x2: unit.x + unit.w - 8,
        y2: portY,
        class: "hpfc-brine-port hpfc-brine-out",
      })
    );
    group.appendChild(
      svgEl("circle", { cx: unit.x + 32, cy: portY, r: 4.5, class: "hpfc-brine-port" })
    );
    group.appendChild(
      svgEl("circle", { cx: unit.x + unit.w - 32, cy: portY, r: 4.5, class: "hpfc-brine-port" })
    );
  } else {
    group.appendChild(
      svgEl("circle", { cx: fanCenter.x, cy: fanCenter.y, r: 27, class: "hpfc-fan-ring" })
    );
    fan = spinner(fanCenter.x, fanCenter.y, 26, fanBlades(24), "hpfc-fan");
    group.appendChild(fan.outer);
    group.appendChild(svgEl("circle", { cx: fanCenter.x, cy: fanCenter.y, r: 5, class: "hpfc-hub" }));
  }

  // Vapour off the coil while the heat pump defrosts - an air-side symptom,
  // so it stays hidden on a unit without a fan.
  if (fan) {
    const steam = svgEl("g", { class: "hpfc-steam" });
    for (let i = 0; i < 3; i++) {
      steam.appendChild(
        svgEl("path", {
          style: `animation-delay:${i * 0.8}s`,
          fill: "none",
          d: `M ${unit.x + 16 + i * 24} ${unit.y - 3} c -6 -6 6 -10 0 -16`,
        })
      );
    }
    group.appendChild(steam);
  }

  // Readouts on the right. The thermal output is the plant's headline number,
  // so it takes the second place; three rows fit above the mode chip that
  // closes the panel (measured: a fourth would run into it).
  const copCompute = computedCop(cfg.cop);
  const eerCompute = computedCop(cfg.eer);
  const thermalCompute = computedThermal(cfg.thermal_power);
  const rows = [
    cfg.power ? { label: texts.power, field: cfg.power } : null,
    cfg.thermal_power
      ? { label: texts.thermal_power, field: cfg.thermal_power, compute: thermalCompute }
      : null,
    cfg.cop ? { label: texts.cop, field: cfg.cop, compute: copCompute } : null,
    cfg.eer ? { label: texts.eer, field: cfg.eer, compute: eerCompute } : null,
    cfg.outside_temp ? { label: texts.outside, field: cfg.outside_temp, colorize: true } : null,
    cfg.compressor ? { label: cfg.compressor.name || texts.compressor, field: cfg.compressor } : null,
    cfg.fan_speed ? { label: cfg.fan_speed.name || texts.fan_speed, field: cfg.fan_speed } : null,
  ].filter(Boolean);
  const startY = box.y + 52;
  const sparkWidth = box.w - 122;
  rows.forEach((row, index) => {
    drawReadout(scene, group, box.x + 108, startY + index * 38, row.label, row.field, {
      colorize: row.colorize,
      strong: index === 0,
      compute: row.compute,
      labelWidth: cfg.flow_temp || cfg.return_temp || cfg.flow_rate ? box.w - 120 : 0,
      sparkWidth: row.field.sparkline ? sparkWidth : 0,
    });
  });

  // A fault turns the panel's frame red - hard to miss even from across the
  // room, with the wording in the status strip below the plant.
  if (cfg.alarm || cfg.message) {
    scene.add(() => {
      group.classList.toggle("hpfc-alarm", alarmActive(scene.hass(), cfg));
    });
  }

  // While the plant cools, the fan ring turns cool blue; while it cools
  // passively, the fan itself stands still - no compressor running, only the
  // cold being carried - and the emitters' waves fall gently.
  scene.add(() => {
    const hass = scene.hass();
    const cooling = heatPumpCooling(hass, cfg);
    const passive = cooling && heatPumpPassiveCooling(hass, cfg);
    group.classList.toggle("hpfc-cooling", cooling);
    group.classList.toggle("hpfc-passive-cooling", passive);
    scene.svg.classList.toggle("hpfc-passive", passive);
  });

  // Second heat generator: the bit that quietly switches in on cold days
  if (cfg.aux_heat || cfg.aux_heat_power) {
    // Two lines: the label across the plate - every language's word for it,
    // which is half again as long as the English one - and the value beneath
    // it, the coil at the right of the value.
    const plateTop = box.y + baseH - 78;
    const aux = svgEl("g", { class: "hpfc-aux" });
    aux.appendChild(
      svgEl("rect", { x: box.x + 14, y: plateTop, width: box.w - 28, height: 36, rx: 10, class: "hpfc-aux-plate" })
    );
    aux.appendChild(
      svgEl("path", {
        class: "hpfc-coil",
        fill: "none",
        d: `M ${box.x + 150} ${plateTop + 24} l 5 -7 l 5 14 l 5 -14 l 5 14 l 5 -7`,
      })
    );
    const auxLabel = svgText(box.x + 24, plateTop + 14, texts.aux_heat, { class: "hpfc-label" });
    aux.appendChild(auxLabel);
    const auxValue = svgText(box.x + 24, plateTop + 29, "", { class: "hpfc-value" });
    aux.appendChild(auxValue);
    fitText(scene, auxLabel, texts.aux_heat, 140);
    group.appendChild(aux);

    const auxField = cfg.aux_heat || cfg.aux_heat_power;
    attachAction(scene, aux, {
      entity: auxField.entity,
      tap_action: auxField.tap_action,
      hold_action: auxField.hold_action,
      label: texts.aux_heat,
    });

    scene.add(() => {
      const hass = scene.hass();
      const power = numberValue(hass, cfg.aux_heat_power);
      const running = cfg.aux_heat ? isActive(hass, cfg.aux_heat) : power !== null && power > 0;
      aux.classList.toggle("hpfc-on", running);
      setText(
        auxValue,
        cfg.aux_heat_power ? displayValue(hass, cfg.aux_heat_power, "") : displayValue(hass, cfg.aux_heat, "")
      );
    });
  }

  // Mode chip - tapping it offers the operating modes when the entity has any
  drawChip(
    scene,
    group,
    { x: box.x + 14, y: box.y + baseH - 36, w: box.w - 28, h: 24 },
    cfg.mode,
    {
      label: cfg.name || texts.heatpump,
      resolve: (hass) => {
        const localized = textsFor(hass);
        const mode = heatPumpMode(hass, cfg);
        const fallback = localized[mode] || localized.idle;
        // While the heat pump reports something of its own - defrosting, hot
        // water - that beats the mode it was set to.
        const source = cfg.status && cfg.status.entity ? cfg.status : cfg.mode;
        return { text: modeLabel(hass, source, fallback), mode };
      },
    }
  );

  if (refCircuitShown(cfg)) {
    drawRefCircuit(scene, group, { x: box.x, y: box.y + baseH, w: box.w }, cfg, (hass) =>
      compressorRunning(hass, cfg)
    );
  }

  scene.add(() => {
    const hass = scene.hass();
    group.classList.toggle("hpfc-running", heatPumpRunning(hass, cfg));
    group.classList.toggle("hpfc-defrost", fan !== null && heatPumpMode(hass, cfg) === "defrost");
    const load = numberValue(hass, cfg.compressor);
    const duration = load !== null ? clamp(3.2 - (load / 100) * 2.4, 0.6, 3.2) : 1.5;
    if (fan) setStyle(fan.inner, "animationDuration", `${duration}s`);
  });

  return {
    group,
    running: (hass) => heatPumpRunning(hass, cfg),
    cooling: (hass) => heatPumpCooling(hass, cfg),
  };
}

/**
 * Whether a solid-fuel stove counts as running. There is usually no power or
 * compressor reading to fall back on - just a state entity, a reported status
 * text, or the tap entity's own state, in that order.
 */
function woodStoveRunning(hass, cfg) {
  if (cfg.state_entity && cfg.state_entity.entity) return isActive(hass, cfg.state_entity);
  if (cfg.status && cfg.status.entity) {
    const st = stateOf(hass, cfg.status);
    if (!isMissing(st)) {
      const raw = String(st.state || "").toLowerCase();
      return !["off", "aus", "idle", "standby", "unavailable", "unknown", "burned_out"].some(
        (needle) => raw.includes(needle)
      );
    }
  }
  if (cfg.entity) return isActive(hass, { entity: cfg.entity });
  return false;
}

/**
 * A second, independent heat source feeding the buffer alongside the heat
 * pump - a wood stove, a pellet boiler, anything fed and lit by hand rather
 * than run from a compressor. Deliberately plain: no power, COP or mode chip,
 * because none of that exists for something you load with logs.
 */
function drawWoodStove(scene, box, cfg) {
  const texts = textsFor(scene.hass());
  const group = drawPanel(scene, box, cfg.name || texts.wood_stove, {
    entity: cfg.entity,
    tap_action: cfg.tap_action,
    hold_action: cfg.hold_action,
    // the status dot keeps its corner
    titleWidth: box.w - 48,
  });
  group.classList.add("hpfc-woodstove");

  drawStatusDot(scene, group, box.x + box.w - 16, box.y + 16, (hass) => {
    if (cfg.entity && isMissing(hass && hass.states ? hass.states[cfg.entity] : undefined)) {
      return "unknown";
    }
    return woodStoveRunning(hass, cfg) ? "on" : "off";
  });

  // Firebox: a simple two-tone flame, lit while the stove is running.
  const boxSize = { x: box.x + 14, y: box.y + 46, w: 80, h: 62 };
  group.appendChild(
    svgEl("rect", { x: boxSize.x, y: boxSize.y, width: boxSize.w, height: boxSize.h, rx: 10, class: "hpfc-ws-body" })
  );
  const flameCx = boxSize.x + boxSize.w / 2;
  const flameCy = boxSize.y + boxSize.h / 2 + 4;
  const flame = svgEl("g", { class: "hpfc-flame" });
  flame.appendChild(
    svgEl("path", {
      class: "hpfc-flame-outer",
      d: `M ${flameCx} ${flameCy - 22} c 10 10 14 18 14 26 a 14 14 0 1 1 -28 0 c 0 -8 4 -16 14 -26 Z`,
    })
  );
  flame.appendChild(
    svgEl("path", {
      class: "hpfc-flame-inner",
      d: `M ${flameCx} ${flameCy - 8} c 5 6 7 10 7 14 a 7 7 0 1 1 -14 0 c 0 -4 2 -8 7 -14 Z`,
    })
  );
  group.appendChild(flame);

  // Readout on the right, if a probe exists - most installs will not have one.
  if (cfg.flow_temp || cfg.return_temp) {
    const field = cfg.flow_temp || cfg.return_temp;
    drawReadout(scene, group, box.x + 108, box.y + 60, texts.flow, field, { colorize: true, strong: true });
  }

  scene.add(() => {
    const hass = scene.hass();
    group.classList.toggle("hpfc-on", woodStoveRunning(hass, cfg));
  });

  return { group, running: (hass) => woodStoveRunning(hass, cfg) };
}

/** Where a tank's layer pills sit, as a share of its height. */
const LAYER_SHARES = (count) =>
  count === 1 ? [0.5] : count === 2 ? [0.26, 0.7] : [0.18, 0.47, 0.75];

/**
 * The three stops a tank's fill runs through: top, middle and bottom. A
 * gradient spans the element it fills, so a zone's fill runs over the zone.
 */
function tankGradient(scene) {
  const id = `hpfc-tank-${++gradientCounter}`;
  const stops = [
    svgEl("stop", { offset: "0%" }),
    svgEl("stop", { offset: "50%" }),
    svgEl("stop", { offset: "100%" }),
  ];
  scene.defs.appendChild(
    svgEl("linearGradient", { id, x1: "0", y1: "0", x2: "0", y2: "1" }, stops)
  );
  return { id, stops };
}

/** Keeps a fill's stops coloured by the layers' temperatures, top to bottom. */
function watchTankFill(scene, stops, layers, cold = false) {
  scene.add(() => {
    const hass = scene.hass();
    const colored = scene.config.temperature_colors !== false;
    const values = layers.map((layer) => tempCelsius(hass, layer.field));
    const known = values.filter((value) => value !== null);
    // An unmeasured cooling tank is not a hot storage (#74).
    if (cold && (!colored || !known.length)) {
      stops.forEach((stop) => setAttr(stop, "stop-color", COLOR_UNKNOWN));
      return;
    }
    const top = values[0] !== null && values[0] !== undefined ? values[0] : known[0];
    const bottom =
      values[values.length - 1] !== null && values[values.length - 1] !== undefined
        ? values[values.length - 1]
        : known[known.length - 1];
    const middle = values.length === 3 && values[1] !== null ? values[1] : null;
    const fallbackTop = colored ? tempColor(top) : null;
    const fallbackBottom = colored ? tempColor(bottom) : null;
    setAttr(stops[0], "stop-color", fallbackTop || "var(--hpfc-tank-warm)");
    setAttr(
      stops[1],
      "stop-color",
      (colored ? tempColor(middle) : null) ||
        mixFallback(fallbackTop, fallbackBottom) ||
        "var(--hpfc-tank-mid)"
    );
    setAttr(stops[2], "stop-color", fallbackBottom || "var(--hpfc-tank-cold)");
  });
}

/**
 * The electric element in a tank, or in one of its zones - an AC-Thor, a
 * booster, a backup heater. Any of its fields is enough to draw it: a plant
 * whose only feedback is the element's power meter still gets the rod,
 * glowing above its own threshold.
 *
 * In a zone of a combined storage the element gets a band of its own at the
 * zone's bottom, placed by `at` and captioned by `caption`: the pills keep
 * the room above it. Where they would not fit there, the zone has no room
 * for the element, and the scene does not draw it.
 */
function drawTankHeater(scene, group, tank, opts) {
  if (!(opts.heater || opts.heaterPower || opts.heaterTemp || opts.heaterMode)) return;
  const layers = opts.layers || [];
  // With a single layer the tank's pill sits in the middle - exactly where
  // the rod would run, crossing the reading. Drop the element below it
  // (still clear of a solar coil, which occupies the bottom of the tank).
  const pilled = layers.filter((layer) => layer && layer.pill !== false).length;
  let heaterY = tank.y + tank.h * (pilled === 1 ? (opts.coil ? 0.62 : 0.72) : 0.55);
  // Only a tank grown for its three pills has room to move in: the
  // hot-water panel's. The buffer keeps the element where it always ran,
  // clear of a solar coil at its bottom.
  if (opts.spreadPills && pilled >= 3) {
    heaterY = gapHeaterY(tank, pilled) ?? heaterY;
  }
  if (Number.isFinite(opts.at)) heaterY = opts.at;
  // A caption only fits under the element in a full height tank - or in the
  // band a zone keeps for it.
  const roomy = opts.caption === true || (opts.caption !== false && tank.h >= 150);
  const heater = svgEl("g", { class: `hpfc-heater${opts.caption === true ? " hpfc-heater-in-band" : ""}` });
  // Pushed below the last pill, the value lands under the tank on the
  // panel's light ground, and takes the panel's own colour there.
  heater.classList.toggle("hpfc-below", heaterY + (roomy ? 31 : 17) > tank.y + tank.h);
  const coilStart = tank.x + tank.w * 0.42;
  const step = (tank.w * 0.58 - 12) / 5;
  let coil = `M ${coilStart} ${heaterY}`;
  for (let i = 0; i < 5; i++) {
    coil += ` l ${step / 2} ${i % 2 ? 8 : -8} l ${step / 2} ${i % 2 ? -8 : 8}`;
  }
  heater.appendChild(
    svgEl("line", { x1: tank.x + 8, y1: heaterY, x2: coilStart, y2: heaterY, class: "hpfc-heater-rod" })
  );
  heater.appendChild(svgEl("path", { d: coil, fill: "none", class: "hpfc-heater-rod" }));
  const heaterName = roomy
    ? svgText(tank.x + tank.w / 2, heaterY + 17, "", {
        class: "hpfc-heater-name",
        "text-anchor": "middle",
      })
    : null;
  const heaterValue = svgText(tank.x + tank.w / 2, heaterY + (roomy ? 31 : 17), "", {
    class: "hpfc-heater-value",
    "text-anchor": "middle",
  });
  if (heaterName) heater.appendChild(heaterName);
  heater.appendChild(heaterValue);
  group.appendChild(heater);

  // Tapping it operates the mode when there is one - off, auto, boost -
  // the element itself, or at least the power meter that reports it.
  const control =
    opts.heaterMode || opts.heater || (opts.heaterPower ? { entity: opts.heaterPower.entity } : null);
  if (control && control.entity) {
    attachAction(scene, heater, {
      entity: control.entity,
      tap_action: control.tap_action,
      hold_action: control.hold_action,
      label: opts.heaterLabel,
    });
  }

  // The glow threshold is read in watts, so a kW meter glows as well.
  const glowThreshold =
    (opts.heaterPower && opts.heaterPower.threshold !== undefined
      ? opts.heaterPower.threshold
      : opts.heater && opts.heater.threshold !== undefined
        ? opts.heater.threshold
        : 0);
  scene.add(() => {
    const hass = scene.hass();
    const watts = powerWatts(hass, opts.heaterPower);
    const running =
      (opts.heater && opts.heater.entity ? isActive(hass, opts.heater) : false) ||
      (watts !== null && watts > glowThreshold);
    heater.classList.toggle("hpfc-on", running);

    const parts = [];
    if (opts.heaterPower) parts.push(displayValue(hass, opts.heaterPower, ""));
    if (opts.heaterTemp) parts.push(displayValue(hass, opts.heaterTemp, ""));
    setText(heaterValue, parts.filter(Boolean).join(" · "));

    if (heaterName) {
      const name =
        (opts.heater && opts.heater.name) || opts.heaterLabel || textsFor(hass).heater;
      // A plain switch that is on says only that the element is *allowed* to
      // run. Whether it is running is already in the glow and in the watts,
      // and an "on" next to 0 W reads like a contradiction. Off is worth the
      // word, because nothing else in the drawing shows it.
      let mode = "";
      if (opts.heaterMode && opts.heaterMode.entity) {
        const domain = domainOf(opts.heaterMode.entity);
        const plainSwitch = domain === "switch" || domain === "input_boolean";
        const raw = String(rawValue(hass, opts.heaterMode) || "").toLowerCase();
        if (!plainSwitch || raw === "off") {
          mode = displayValue(hass, opts.heaterMode, "");
        }
      }
      setText(heaterName, mode ? `${name} · ${mode}` : name);
    }
  });
}

/**
 * Where three pills leave the tallest gap of at least 16 units in a tank:
 * above the first, between two, or below the last. Null when there is none.
 */
function gapHeaterY(tank, pilled) {
  // Three pills leave no room between them: the rod takes the tallest
  // gap they leave open, above the first or below the last.
  const centres = LAYER_SHARES(pilled).map((share) => tank.h * share);
  const edges = [0, ...centres.flatMap((centre) => [centre - 12, centre + 12]), tank.h];
  let tallest = null;
  for (let i = 0; i < edges.length; i += 2) {
    if (edges[i + 1] - edges[i] >= 16 && (!tallest || edges[i + 1] - edges[i] > tallest[1] - tallest[0])) {
      tallest = [edges[i], edges[i + 1]];
    }
  }
  return tallest ? tank.y + (tallest[0] + tallest[1]) / 2 : null;
}

/** The layers' pills at their heights in a tank or in one of its zones. */
function drawTankPills(scene, group, tank, layers) {
  const positions = LAYER_SHARES(layers.length);
  layers.forEach((layer, index) => {
    if (layer.pill === false) return;
    const y = tank.y + tank.h * positions[index];
    const pill = svgEl("g", { class: "hpfc-tank-pill" });
    const rect = svgEl("rect", { x: tank.x + 8, y: y - 12, width: tank.w - 16, height: 24, rx: 12 });
    const text = svgText(tank.x + tank.w / 2, y + 5, "–", { "text-anchor": "middle" });
    pill.appendChild(rect);
    pill.appendChild(text);
    group.appendChild(pill);
    if (layer.field && layer.field.entity) {
      attachAction(scene, pill, {
        entity: layer.field.entity,
        tap_action: layer.field.tap_action,
        hold_action: layer.field.hold_action,
        label: layer.label,
      });
    }
    scene.add(() => {
      const hass = scene.hass();
      setText(text, displayValue(hass, layer.field));
      pill.classList.toggle("hpfc-unset", !layer.field || isMissing(stateOf(hass, layer.field)));
    });
  });
}

/**
 * How much of a combined storage's tank the hot water takes, from the top,
 * and how tall the band is that names a zone above its pills.
 */
const COMBINED_SHARE = 0.38;
const ZONE_LABEL_H = 20;
/** The band an electric element takes at the bottom of its zone. */
const HEATER_BAND = 48;

/** Whether a tank's pills fit a height without touching each other or its edges. */
function pillsFit(layers, height) {
  const pilled = layers.filter((layer) => layer && layer.pill !== false).length;
  if (!pilled) return true;
  const shares = LAYER_SHARES(pilled);
  if (height * shares[0] - 12 < 0 || height - height * shares[pilled - 1] - 12 < 0) return false;
  return shares.every((share, index) => index === 0 || (share - shares[index - 1]) * height - 24 >= 4);
}

/**
 * A dripping tap: hot water taken from a storage that holds it, the
 * drinking water itself never drawn as a loop. `field` colours nothing - the
 * tap takes the panel's text colour - and the drops fall only while water is
 * drawn, which is what the panel's flow rate decides.
 */
function drawTap(scene, group, box) {
  const x = box.x + box.w / 2 - 16;
  const y = box.y + Math.max(0, (box.h - 40) / 2);
  const tap = svgEl("g", { class: "hpfc-tap" });
  tap.appendChild(
    svgEl("path", {
      d: `M ${x + 8} ${y + 6} H ${x + 24} M ${x + 16} ${y + 6} V ${y + 20} H ${x + 32} V ${y + 30}`,
      class: "hpfc-tap-body",
    })
  );
  group.appendChild(tap);
  return { x: x + 32, y: y + 36 };
}

/**
 * The diverting valve between heating and hot water, drawn where the hot
 * water's lane leaves the heat pump's pipe for its tank (#58): a three-way
 * symbol on the lane - in from the heat pump, on to the tank, down to the
 * buffer - whose needle says where the heat pump's water goes while a
 * `changeover_valve` does: along the lane to the tank, or back towards the
 * buffer. Without a valve that answers, the needle rests out of sight.
 * `turn` is how far the needle swings for heating: a quarter on a lane that
 * runs sideways, half on one that runs upright.
 */
function drawDiverterValve(scene, x, y, field, options) {
  const opts = options || {};
  const group = svgEl("g", {
    class: "hpfc-node hpfc-diverter",
    transform: `translate(${x} ${y})${opts.upright ? " rotate(-90)" : ""}`,
  });
  scene.root.appendChild(group);
  group.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 9, class: "hpfc-diverter-body" }));
  group.appendChild(svgEl("path", { d: opts.split ? "M -9 0 H 0 M 0 -9 V 9" : "M -9 0 H 9 M 0 0 V 9", class: "hpfc-diverter-ports" }));
  const needle = svgEl("path", {
    d: "M -2 0 H 6 M 3.5 -2.5 L 6 0 L 3.5 2.5",
    class: "hpfc-diverter-needle",
  });
  group.appendChild(needle);
  if (field && field.entity) {
    scene.add(() => {
      const onHotWater = opts.route ? opts.route(scene.hass()) : routedValveOnHotWater(scene, scene.hass(), field);
      needle.classList.toggle("hpfc-known", onHotWater !== null);
      needle.style.transform = opts.split
        ? `rotate(${onHotWater === true ? -90 : 90}deg)`
        : onHotWater === false ? `rotate(${opts.upright ? 180 : 90}deg)` : "";
    });
  }
  return group;
}

/**
 * Vertical tank with a temperature gradient - used for buffer and DHW; with
 * `kind: "exchanger"` a plate heat exchanger in its place, for hot water
 * without a tank of its own.
 *
 * `zones` makes it a combined (layered) storage: one outline around two
 * zones, each with its label, its fill and its pills - the hot water on top,
 * the heating water below it, divided by a dashed line.
 */
function drawTank(scene, box, cfg, options) {
  const opts = options || {};
  const exchanger = opts.kind === "exchanger";
  const zoned = Boolean(opts.zones);
  const group = svgEl("g", {
    class: `hpfc-node hpfc-tank${exchanger ? " hpfc-exchanger" : ""}${zoned ? " hpfc-combined" : ""}`,
  });
  scene.root.appendChild(group);
  const radius = tankRadius(
    styleOf(scene.config),
    exchanger ? 9 : opts.radius === undefined ? 26 : opts.radius
  );

  const titleHeight = opts.title ? (opts.subtitle ? 44 : 26) : 0;
  const tank = { x: box.x, y: box.y + titleHeight, w: box.w, h: box.h - titleHeight };

  if (opts.title) {
    const title = svgText(box.x + box.w / 2, box.y + 16, opts.title, {
      class: "hpfc-title",
      "text-anchor": "middle",
    });
    group.appendChild(title);
    if (opts.titleWidth) fitText(scene, title, opts.title, opts.titleWidth);
  }
  if (opts.subtitle) {
    const subtitle = svgText(box.x + box.w / 2, box.y + 34, "", {
      class: "hpfc-subtitle",
      "text-anchor": "middle",
    });
    group.appendChild(subtitle);
    if (opts.subtitle.field && opts.subtitle.field.entity) {
      attachAction(scene, subtitle, {
        entity: opts.subtitle.field.entity,
        tap_action: opts.subtitle.field.tap_action,
        label: opts.subtitle.label,
      });
    }
    scene.add(() => {
      const value = displayValue(scene.hass(), opts.subtitle.field, "");
      setText(subtitle, value ? `${opts.subtitle.label} ${value}` : "");
    });
  }

  // The zones of a combined storage: two fills clipped to the one outline.
  let bodies = null;
  if (zoned) {
    const clipId = `hpfc-tank-clip-${++gradientCounter}`;
    scene.defs.appendChild(
      svgEl("clipPath", { id: clipId }, [
        svgEl("rect", { x: tank.x, y: tank.y, width: tank.w, height: tank.h, rx: radius }),
      ])
    );
    const share = Number.isFinite(opts.zones[0].share) ? opts.zones[0].share : COMBINED_SHARE;
    const splitY = tank.y + tank.h * share;
    bodies = [
      { x: tank.x, y: tank.y, w: tank.w, h: splitY - tank.y },
      { x: tank.x, y: splitY, w: tank.w, h: tank.y + tank.h - splitY },
    ];
    bodies.forEach((body, index) => {
      const { id, stops } = tankGradient(scene);
      group.appendChild(
        svgEl("rect", {
          x: body.x,
          y: body.y,
          width: body.w,
          height: body.h,
          class: "hpfc-tank-fill",
          fill: `url(#${id})`,
          "clip-path": `url(#${clipId})`,
        })
      );
      watchTankFill(scene, stops, opts.zones[index].layers || []);
    });
  } else {
    const { id, stops } = tankGradient(scene);
    group.appendChild(
      svgEl("rect", {
        x: tank.x,
        y: tank.y,
        width: tank.w,
        height: tank.h,
        rx: radius,
        class: "hpfc-tank-fill",
        fill: `url(#${id})`,
      })
    );
    watchTankFill(scene, stops, opts.layers || [], opts.cold);
  }
  group.appendChild(
    svgEl("rect", {
      x: tank.x,
      y: tank.y,
      width: tank.w,
      height: tank.h,
      rx: radius,
      class: "hpfc-tank-outline",
    })
  );
  const tankMark = drawTankMark(scene, tank);
  if (tankMark) group.appendChild(tankMark);
  if (bodies) {
    group.appendChild(
      svgEl("line", {
        x1: tank.x + 10,
        y1: bodies[1].y,
        x2: tank.x + tank.w - 10,
        y2: bodies[1].y,
        class: "hpfc-zone-line",
      })
    );
    opts.zones.forEach((zone, index) => {
      if (!zone.label) return;
      const label = svgText(tank.x + tank.w / 2, bodies[index].y + 14, zone.label, {
        class: "hpfc-zone-label",
        "text-anchor": "middle",
      });
      group.appendChild(label);
      fitText(scene, label, zone.label, tank.w - 14);
    });
  }

  // A tank in the tank: where a combined storage keeps its drinking water in
  // an inner tank inside the hot-water zone, that tank is outlined in the zone.
  if (bodies && opts.zones[0].innerTank) {
    group.appendChild(
      svgEl("rect", {
        x: tank.x + 13,
        y: bodies[0].y + ZONE_LABEL_H - 2,
        width: tank.w - 26,
        height: bodies[0].h - ZONE_LABEL_H - 8,
        rx: 12,
        class: "hpfc-inner-tank",
      })
    );
  }

  // A plate heat exchanger where the tank would be (#64): drinking water
  // heated on demand, by a fresh-water station or a module integrated in the
  // heat pump or the buffer. The plates light up while the station works.
  if (exchanger) {
    const plates = svgEl("g", { class: "hpfc-plates" });
    for (let x = tank.x + 8; x < tank.x + tank.w - 6; x += 8) {
      plates.appendChild(
        svgEl("line", {
          x1: x,
          y1: tank.y + 7,
          x2: x,
          y2: tank.y + tank.h - 7,
          class: "hpfc-plate",
        })
      );
    }
    group.appendChild(plates);
    if (opts.charging) {
      scene.add(() => {
        plates.classList.toggle("hpfc-on", Boolean(opts.charging(scene.hass())));
      });
    }
  }

  // Warmth rises through the tank while it charges - a subtle shimmer, so the
  // tank tells the same story as the pipes that feed it.
  if (opts.charging && !exchanger) {
    const bubbles = svgEl("g", { class: "hpfc-bubbles" });
    for (let i = 0; i < 4; i++) {
      bubbles.appendChild(
        svgEl("circle", {
          cx: tank.x + 16 + (i % 2) * (tank.w - 32),
          cy: tank.y + tank.h - 22 - i * Math.max(12, tank.h / 6),
          r: 2.2,
          style: `animation-delay:${i * 0.7}s`,
        })
      );
    }
    group.appendChild(bubbles);
    scene.add(() => {
      const on =
        scene.config.animation !== false && Boolean(opts.charging(scene.hass()));
      bubbles.classList.toggle("hpfc-on", on);
    });
  }

  // Heat exchanger coil (drawn when a solar circuit feeds the tank)
  if (opts.coil) {
    const coilTop = tank.y + tank.h - 52;
    const points = [];
    for (let i = 0; i <= 5; i++) {
      points.push(`${tank.x + 16 + (i % 2) * (tank.w - 32)},${coilTop + i * 9}`);
    }
    group.appendChild(svgEl("polyline", { points: points.join(" "), class: "hpfc-coil" }));
  }

  if (bodies) {
    // Each zone's pills live in its body below its label. An element takes a
    // band of its own at the zone's bottom and the pills keep the room above
    // it; where they would not fit there, the element is left out.
    opts.zones.forEach((zone, index) => {
      const body = bodies[index];
      const full = { x: body.x, y: body.y + ZONE_LABEL_H, w: body.w, h: body.h - ZONE_LABEL_H };
      const layers = zone.layers || [];
      const hasHeater = Boolean(zone.heater || zone.heaterPower || zone.heaterTemp || zone.heaterMode);
      const room = hasHeater ? { ...full, h: full.h - HEATER_BAND } : full;
      const band =
        hasHeater && pillsFit(layers, room.h)
          ? { x: body.x, y: room.y + room.h, w: body.w, h: HEATER_BAND }
          : null;
      drawTankPills(scene, group, band ? room : full, layers);
      if (band) {
        drawTankHeater(scene, group, band, {
          ...zone,
          layers: [],
          caption: true,
          at: band.y + 9,
        });
      }
    });
  } else {
    drawTankHeater(scene, group, tank, opts);
    drawTankPills(scene, group, tank, opts.layers || []);
  }

  if (opts.entity || opts.tap_action) {
    attachAction(scene, group, {
      entity: opts.entity,
      tap_action: opts.tap_action,
      hold_action: opts.hold_action,
      label: opts.title,
    });
  }

  return { group, tank, bodies };
}

function mixFallback(a, b) {
  if (!a || !b) return a || b;
  const pa = a.match(/\d+/g);
  const pb = b.match(/\d+/g);
  if (!pa || !pb) return a;
  return `rgb(${Math.round((+pa[0] + +pb[0]) / 2)}, ${Math.round((+pa[1] + +pb[1]) / 2)}, ${Math.round((+pa[2] + +pb[2]) / 2)})`;
}

function drawPv(scene, box, cfg) {
  const texts = textsFor(scene.hass());
  const group = drawPanel(scene, box, cfg.name || texts.pv, {
    entity: cfg.entity || (cfg.power ? cfg.power.entity : undefined),
    tap_action: cfg.tap_action,
    hold_action: cfg.hold_action,
    titleWidth: box.w - 28,
  });
  group.classList.add("hpfc-pv");

  const panelArea = { x: box.x + 12, y: box.y + 34, w: 78, h: 46 };
  group.appendChild(
    svgEl("path", {
      class: "hpfc-pv-panel",
      d: `M ${panelArea.x + 10} ${panelArea.y} L ${panelArea.x + panelArea.w} ${panelArea.y} L ${panelArea.x + panelArea.w - 10} ${panelArea.y + panelArea.h} L ${panelArea.x} ${panelArea.y + panelArea.h} Z`,
    })
  );
  for (let i = 1; i < 4; i++) {
    const fx = panelArea.x + (panelArea.w / 4) * i;
    group.appendChild(
      svgEl("line", {
        class: "hpfc-pv-cell",
        x1: fx + 8,
        y1: panelArea.y,
        x2: fx - 2,
        y2: panelArea.y + panelArea.h,
      })
    );
  }
  group.appendChild(
    svgEl("line", {
      class: "hpfc-pv-cell",
      x1: panelArea.x + 5,
      y1: panelArea.y + panelArea.h / 2,
      x2: panelArea.x + panelArea.w - 5,
      y2: panelArea.y + panelArea.h / 2,
    })
  );

  const sun = svgEl("g", { class: "hpfc-sun" });
  const sunCenter = { x: box.x + box.w - 32, y: box.y + 52 };
  sun.appendChild(svgEl("circle", { cx: sunCenter.x, cy: sunCenter.y, r: 11, class: "hpfc-sun-core" }));
  const rays = svgEl("g", { class: "hpfc-rays" });
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI / 4) * i;
    rays.appendChild(
      svgEl("line", {
        x1: sunCenter.x + Math.cos(angle) * 15,
        y1: sunCenter.y + Math.sin(angle) * 15,
        x2: sunCenter.x + Math.cos(angle) * 20,
        y2: sunCenter.y + Math.sin(angle) * 20,
      })
    );
  }
  sun.appendChild(rays);
  group.appendChild(sun);

  drawBottomReadouts(scene, group, box, [
    { label: texts.power, field: cfg.power },
    cfg.battery
      ? { label: cfg.battery.name || texts.battery, field: cfg.battery }
      : cfg.grid
        ? { label: cfg.grid.name || texts.grid, field: cfg.grid }
        : null,
  ]);

  const producing = (hass) => {
    if (cfg.power && cfg.power.entity) {
      const value = powerWatts(hass, cfg.power);
      if (value !== null) return value > (cfg.threshold === undefined ? 5 : cfg.threshold);
    }
    return cfg.entity ? isActive(hass, { entity: cfg.entity }) : false;
  };

  scene.add(() => {
    group.classList.toggle("hpfc-running", producing(scene.hass()));
  });

  return { group, producing };
}

/* ---- the electrical side ------------------------------------------------
 * Where the current actually goes. Photovoltaics feed a bus; the battery, the
 * grid, a wallbox, the house, the heat pump and an element in a tank hang off
 * it, and each one decides for itself which way its own energy is travelling.
 */

/** The nodes that have an entity behind them, in the order they are drawn. */
function electricNodes(config) {
  const pv = config.pv || {};
  const tankHeater =
    (config.buffer && config.buffer.heater_power) ||
    (config.dhw && config.dhw.heater_power) ||
    null;
  const nodes = [
    { key: "pv", kind: "source", field: pv.power, text: "pv", name: pv.name },
    { key: "battery", kind: "battery", field: pv.battery_power, soc: pv.battery, text: "battery" },
    { key: "grid", kind: "grid", field: pv.grid_power || pv.grid, text: "grid" },
    { key: "wallbox", kind: "sink", field: pv.wallbox, text: "wallbox" },
    {
      key: "house",
      kind: "sink",
      field: pv.house,
      text: "house",
      calculate:
        pv.house && (pv.house.calculate === true || houseSubtractions(config).length)
          ? (hass) => houseNodePower(hass, config)
          : null,
    },
    {
      key: "heatpump",
      kind: "sink",
      field: config.heatpump.power,
      text: heatSourceText(config),
      source: heatSourceKind(config),
      name: config.heatpump.name,
    },
    { key: "heater", kind: "sink", field: tankHeater, text: "heater" },
    ...(pv.consumers || []).map((consumer, index) => ({
      key: `consumer-${index}`,
      kind: "sink",
      field: { entity: consumer.entity, threshold: consumer.threshold, unit: consumer.unit, invert: consumer.invert },
      text: null,
      name: consumer.name,
    })),
  ];
  return nodes.filter((node) => node.field && (node.field.entity || node.calculate));
}

/**
 * Which of the bus's own consumers a `house` reading already contains, so the
 * card can subtract them instead of counting the same load twice.
 */
function houseSubtractions(config) {
  const house = config.pv && config.pv.house;
  if (!house || !Array.isArray(house.subtract)) return [];
  return house.subtract.filter((key) =>
    key === "heatpump" || key === "wallbox" || key === "consumers"
  );
}

/** The watts of one named subtraction on the house reading. */
function subtractionPower(hass, config, key) {
  const pv = config.pv || {};
  if (key === "heatpump") return signedPower(hass, config.heatpump.power);
  if (key === "wallbox") return signedPower(hass, pv.wallbox);
  if (key === "consumers") {
    const consumers = pv.consumers || [];
    if (!consumers.length) return 0;
    let total = 0;
    for (const consumer of consumers) {
      const value = signedPower(hass, consumer);
      if (value === null) return null;
      total += value;
    }
    return total;
  }
  return null;
}

/**
 * The house consumption the bus shows: the sensor's own reading, less every
 * load the configuration says it already includes. With `calculate: true` the
 * reading comes from the plant balance instead of a sensor.
 */
function houseNodePower(hass, config) {
  const pv = config.pv || {};
  const house = pv.house;
  const base =
    house && house.calculate === true
      ? calculatedHousePower(hass, config)
      : signedPower(hass, house);
  if (base === null) return null;
  const subtractions = houseSubtractions(config);
  if (!subtractions.length) return base;
  let result = base;
  for (const key of subtractions) {
    const value = subtractionPower(hass, config, key);
    // a load without its own meter cannot be subtracted - skipping it keeps
    // the house reading alive instead of blanking it
    if (value === null) continue;
    result -= Math.max(0, value);
  }
  return result;
}

/**
 * The strip is only worth drawing once there is something to route to: a
 * battery, the grid as a power reading, a wallbox or the house. A card that
 * only names its photovoltaic power keeps the single line to the heat pump.
 */
function hasElectrics(config) {
  const pv = config.pv;
  if (!pv || config.electrics === false) return false;
  return Boolean(
    pv.battery_power || pv.grid_power || pv.wallbox || pv.house || (pv.consumers && pv.consumers.length)
  );
}

/**
 * Residual building consumption from net inverter output and the normalized
 * grid meter. A DC-coupled battery is already reflected in inverter AC power;
 * the wallbox is subtracted because it has its own node on the bus.
 */
function calculatedHousePower(hass, config) {
  const pv = config.pv || {};
  const production = signedPower(hass, pv.power);
  const grid = signedPower(hass, pv.grid_power || pv.grid);
  if (production === null || grid === null) return null;
  // The wallbox has a node of its own, so it leaves the house balance - but
  // only while the balance is on its own; an explicit `subtract` list replaces
  // this default bookkeeping entirely.
  let wallbox = 0;
  if (!houseSubtractions(config).length) {
    const reading = signedPower(hass, pv.wallbox);
    wallbox = reading === null ? 0 : Math.max(0, reading);
  }
  return production + grid - wallbox;
}

/**
 * Which way the energy of one node travels: "in" towards the bus, "out" from
 * the bus into the node, or null while it is carrying nothing.
 */
function electricDirection(node) {
  return (hass) => {
    const value = electricNodePower(hass, node);
    if (value === null) return null;
    const threshold = node.field.threshold === undefined ? 5 : node.field.threshold;
    if (node.kind === "source") return value > threshold ? "in" : null;
    if (node.kind === "sink") return value > threshold ? "out" : null;
    if (Math.abs(value) <= threshold) return null;
    // A battery counts charging as positive, a meter counts importing as
    // positive; `invert: true` on the entity settles a plant that disagrees.
    if (node.kind === "battery") return value > 0 ? "out" : "in";
    if (node.kind === "grid") return value > 0 ? "in" : "out";
    return null;
  };
}

function electricGlyph(node, x, y) {
  const g = svgEl("g", { class: `hpfc-eglyph hpfc-eglyph-${node.key}` });
  if (node.key === "pv") {
    g.appendChild(
      svgEl("path", { class: "hpfc-pv-panel", d: `M ${x + 4} ${y - 8} L ${x + 18} ${y - 8} L ${x + 14} ${y + 8} L ${x} ${y + 8} Z` })
    );
  } else if (node.key === "battery") {
    g.appendChild(svgEl("rect", { class: "hpfc-battery-cap", x: x + 5, y: y - 12, width: 6, height: 3, rx: 1 }));
    g.appendChild(svgEl("rect", { class: "hpfc-battery-fill", x: x + 3, y: y - 6, width: 10, height: 12, rx: 1.5 }));
    g.appendChild(svgEl("rect", { class: "hpfc-battery-shell", x, y: y - 9, width: 16, height: 18, rx: 3 }));
  } else if (node.key === "grid") {
    // a pylon: two legs leaning together, braced, with the crossarms the
    // lines hang from
    g.appendChild(
      svgEl("path", {
        class: "hpfc-pylon",
        d:
          `M ${x + 1} ${y + 10} L ${x + 7} ${y - 10} ` +
          `M ${x + 17} ${y + 10} L ${x + 11} ${y - 10} ` +
          `M ${x + 3} ${y + 3} L ${x + 15} ${y + 3} ` +
          `M ${x + 3} ${y + 3} L ${x + 14} ${y - 4} ` +
          `M ${x + 15} ${y + 3} L ${x + 4} ${y - 4}`,
      })
    );
    g.appendChild(svgEl("line", { class: "hpfc-pylon", x1: x - 1, y1: y - 4, x2: x + 19, y2: y - 4 }));
    g.appendChild(svgEl("line", { class: "hpfc-pylon", x1: x + 2, y1: y - 10, x2: x + 16, y2: y - 10 }));
  } else if (node.key === "wallbox") {
    g.appendChild(svgEl("rect", { class: "hpfc-wallbox-body", x: x + 1, y: y - 10, width: 12, height: 20, rx: 3 }));
    g.appendChild(
      svgEl("path", { class: "hpfc-wallbox-bolt", d: `M ${x + 8} ${y - 5} L ${x + 4} ${y + 1} L ${x + 7} ${y + 1} L ${x + 5} ${y + 6}` })
    );
    g.appendChild(
      svgEl("path", { class: "hpfc-wallbox-cable", d: `M ${x + 13} ${y + 4} Q ${x + 19} ${y + 6} ${x + 18} ${y - 4}` })
    );
  } else if (node.key === "house") {
    g.appendChild(
      svgEl("path", { class: "hpfc-house", d: `M ${x} ${y + 1} L ${x + 9} ${y - 9} L ${x + 18} ${y + 1} L ${x + 18} ${y + 9} L ${x} ${y + 9} Z` })
    );
  } else if (node.key === "heater") {
    g.appendChild(
      svgEl("path", { class: "hpfc-eheater", d: `M ${x} ${y - 6} L ${x + 6} ${y - 6} L ${x + 3} ${y} L ${x + 9} ${y} L ${x + 6} ${y + 6} L ${x + 16} ${y + 6}` })
    );
  } else if (node.key.startsWith("consumer-")) {
    // a plug with its cable, for a consumer of the user's own choosing
    g.appendChild(
      svgEl("path", {
        class: "hpfc-plug",
        d:
          `M ${x + 3} ${y - 8} L ${x + 3} ${y - 4} M ${x + 9} ${y - 8} L ${x + 9} ${y - 4} ` +
          `M ${x + 1} ${y - 4} L ${x + 11} ${y - 4} L ${x + 11} ${y - 1} A 5 5 0 0 1 ${x + 6} ${y + 4} ` +
          `L ${x + 6} ${y + 9}`,
      })
    );
  } else if (node.key === "heatpump" && (node.source === "boiler" || node.source === "pellet")) {
    // a boiler on the bus: its flame, small
    g.appendChild(
      svgEl("path", {
        class: "hpfc-flame-outer",
        d: `M ${x + 9} ${y - 11} c 5 5 7 9 7 13 a 7 7 0 1 1 -14 0 c 0 -4 2 -8 7 -13 Z`,
      })
    );
    g.appendChild(
      svgEl("path", {
        class: "hpfc-flame-inner",
        d: `M ${x + 9} ${y - 4} c 2.5 3 3.5 5 3.5 7 a 3.5 3.5 0 1 1 -7 0 c 0 -2 1.5 -4 3.5 -7 Z`,
      })
    );
  } else if (node.key === "heatpump" && node.source === "district") {
    g.appendChild(svgEl("circle", { class: "hpfc-fan-ring", cx: x + 9, cy: y, r: 9 }));
    for (let dx = -5; dx <= 5; dx += 5) {
      const reach = Math.sqrt(36 - dx * dx);
      g.appendChild(svgEl("line", { x1: x + 9 + dx, y1: y - reach, x2: x + 9 + dx, y2: y + reach, class: "hpfc-hx-plate" }));
    }
  } else {
    g.appendChild(svgEl("circle", { class: "hpfc-fan-ring", cx: x + 9, cy: y, r: 9 }));
    g.appendChild(svgEl("circle", { class: "hpfc-hub", cx: x + 9, cy: y, r: 2.5 }));
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 * i) / 3;
      g.appendChild(
        svgEl("line", {
          class: "hpfc-grille",
          x1: x + 9,
          y1: y,
          x2: x + 9 + Math.cos(a) * 7,
          y2: y + Math.sin(a) * 7,
        })
      );
    }
  }
  return g;
}

/** Watts rendered in the unit the field declares - a kW meter reads in kW. */
function formatWatts(hass, field, watts) {
  const unit = field && field.unit !== undefined ? field.unit : "W";
  const factor = POWER_UNIT_FACTORS[unit];
  const value = factor ? watts / factor : watts;
  return formatNumber(hass, value, field) + suffix(factor ? unit : "W");
}

/** The text a bus node shows: its reading, or its computed balance. */
function electricNodeValue(hass, node) {
  if (node.calculate) {
    const watts = node.calculate(hass);
    return watts === null ? "–" : formatWatts(hass, node.field, watts);
  }
  return displayValue(hass, node.field);
}

/** What the bus can work with for one node: signed watts, or null. */
function electricNodePower(hass, node) {
  return node.calculate ? node.calculate(hass) : signedPower(hass, node.field);
}

/**
 * Keeps a bus node's label, value and direction classes current. Both bus
 * styles lay their nodes out differently, but what a node *says* is the same.
 * `parts.socInLabel` decides where a battery's state of charge goes: appended
 * to the label on the tiles, on its own line inside a round node.
 */
function watchElectricNode(scene, group, node, parts) {
  const fill = group.querySelector(".hpfc-battery-fill");
  scene.add(() => {
    const hass = scene.hass();
    const t = textsFor(hass);
    const own =
      node.field.entity && hass.states[node.field.entity] && hass.states[node.field.entity].attributes
        ? hass.states[node.field.entity].attributes.friendly_name
        : undefined;
    let title = node.name || node.field.name || own || t[node.text] || node.key;
    if (parts.socInLabel !== false && node.soc && node.soc.entity) {
      const soc = displayValue(hass, node.soc, "");
      if (soc && soc !== "–") title += ` · ${soc}`;
    }
    if (parts.socText) {
      const soc = node.soc && node.soc.entity ? displayValue(hass, node.soc, "") : "";
      setText(parts.socText, soc && soc !== "–" ? soc : "");
    }
    if (parts.fullLabel) electricLabel(parts.label, title, parts.titleWidth);
    else shrinkToFit(parts.label, title, parts.titleWidth);
    const watts = electricNodePower(hass, node);
    setText(
      parts.value,
      parts.autoPower
        ? watts === null ? "–" : formatWatts(hass, { unit: Math.abs(watts) >= 1000 ? "kW" : "W", decimals: Math.abs(watts) >= 1000 ? 1 : 0 }, watts)
        : electricNodeValue(hass, node)
    );
    const direction = node.direction(hass);
    group.classList.toggle("hpfc-running", direction !== null);
    group.classList.toggle("hpfc-feeding", direction === "in");
    group.classList.toggle("hpfc-idle", direction === null && scene.config.dim_inactive !== false);
    if (fill) {
      const soc = node.soc ? numberValue(hass, node.soc) : null;
      const level = soc === null ? 100 : Math.max(0, Math.min(100, soc));
      const filled = Math.max(1, (12 * level) / 100);
      setAttr(fill, "height", filled);
      setAttr(fill, "y", parts.glyphY + 6 - filled);
    }
  });
}

/** Keep full names in two lines rather than removing their distinguishing end. */
function electricLabel(label, title, width) {
  // The same name in the same room keeps its lines: no rebuilding, no measuring.
  const done = fitted.get(label);
  if (done && done.text === title && done.maxWidth === width) return;
  const words = String(title).split(/\s+/);
  let split = 0;
  let score = Infinity;
  for (let i = 1; i < words.length; i++) {
    const difference = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (difference < score) { score = difference; split = i; }
  }
  const lines = title.length > 13 && split
    ? [words.slice(0, split).join(" "), words.slice(split).join(" ")]
    : [title];
  label.replaceChildren();
  let laidOut = true;
  lines.forEach((line, index) => {
    const span = svgEl("tspan", { x: label.getAttribute("x"), dy: index ? 13 : 0 });
    span.textContent = line;
    label.appendChild(span);
    const measured = textWidth(span);
    // 0 means the node is not laid out yet: the next pass fits it.
    if (!measured) laidOut = false;
    else if (measured > width) {
      span.setAttribute("textLength", width);
      span.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
  });
  if (laidOut) fitted.set(label, { text: title, maxWidth: width });
}

const ELECTRIC_COLORS = { pv: "#f59e0b", grid: "#818cf8", battery: "#22c55e", house: "#94a3b8" };

/** Signed, thresholded watts: positive feeds the drawing, negative consumes. */
function electricIntoBus(hass, node, config) {
  const value = electricNodePower(hass, node);
  if (value === null) return null;
  const threshold = node.field.threshold ?? config.pv.flow_threshold;
  if (Math.abs(value) <= threshold) return 0;
  if (node.kind === "source") return Math.max(0, value);
  if (node.kind === "sink") return -Math.max(0, value);
  return node.kind === "battery" ? -value : value;
}

/** Fixed CSS timing + playback-rate updates preserve the current dot position. */
function watchElectricSpeed(scene, group, flow) {
  group.style.setProperty("--hpfc-dash", "4s");
  const dots = group.querySelector(".hpfc-dots");
  let previousAnimation;
  let previousRate;
  scene.add(() => {
    const watts = Math.abs(flow(scene.hass()) || 0);
    const seconds = watts < 250 ? 6 : watts < 1000 ? 4 : watts < 3000 ? 2.4 : 1.2;
    const rate = 4 / seconds * scene.config.flow_speed;
    const animation = dots.getAnimations ? dots.getAnimations()[0] : null;
    if (animation && (animation !== previousAnimation || rate !== previousRate)) {
      animation.updatePlaybackRate(rate);
      previousAnimation = animation;
      previousRate = rate;
    }
  });
}

/** Deterministic estimate from net meters, not measured source attribution. */
function electricHubRoutes(hass, nodes, config) {
  const measured = nodes.map((node) => ({ node, watts: electricIntoBus(hass, node, config) }));
  const sources = measured.filter((item) => item.watts > 0)
    .sort((a, b) => ["pv", "battery", "grid"].indexOf(a.node.key) - ["pv", "battery", "grid"].indexOf(b.node.key));
  const sinks = measured.filter((item) => item.watts < 0)
    .sort((a, b) => (a.node.kind === "sink" ? 0 : a.node.kind === "battery" ? 1 : 2) - (b.node.kind === "sink" ? 0 : b.node.kind === "battery" ? 1 : 2));
  const routes = new Map();
  for (const source of sources) {
    for (const sink of sinks) {
      const watts = Math.min(source.watts, -sink.watts);
      if (watts <= 0) continue;
      source.watts -= watts;
      sink.watts += watts;
      if (watts > config.pv.flow_threshold) routes.set(`${source.node.key}-${sink.node.key}`, watts);
    }
  }
  return routes;
}

function hubHeight(nodes) {
  return Math.max(300, Math.ceil(nodes.filter((node) => node.kind === "sink" && node.key !== "house").length / 2) * 94 + 100);
}

function drawElectricsHub(scene, box, nodes) {
  const R = 27;
  const middle = box.y + box.h / 2;
  const texts = textsFor(scene.hass());
  scene.pipeLayer.appendChild(svgEl("rect", {
    x: box.x, y: box.y + 4, width: box.w, height: box.h - 8, rx: 18, class: "hpfc-electric-panel",
  }));
  scene.pipeLayer.appendChild(svgEl("rect", {
    x: box.x + box.w * 0.59, y: box.y + 36, width: box.w * 0.39 - 10, height: box.h - 66, rx: 12, class: "hpfc-electric-devices",
  }));
  scene.root.appendChild(svgText(box.x + 18, box.y + 27, texts.electrics, { class: "hpfc-title" }));
  scene.root.appendChild(svgText(box.x + box.w * 0.785, box.y + 57,
    texts.devices,
    { "text-anchor": "middle", class: "hpfc-label" }));
  let device = 0;
  const placed = nodes.map((node) => {
    let cx, cy;
    if (node.key === "pv") { cx = box.x + box.w * 0.28; cy = box.y + 68; }
    else if (node.key === "grid") { cx = box.x + box.w * 0.10; cy = middle; }
    else if (node.key === "battery") { cx = box.x + box.w * 0.28; cy = box.y + box.h - 66; }
    else if (node.key === "house") { cx = box.x + box.w * 0.49; cy = middle; }
    else { cx = box.x + box.w * (0.69 + 0.19 * (device % 2)); cy = box.y + 104 + Math.floor(device++ / 2) * 94; }
    const isDevice = node.kind === "sink" && node.key !== "house";
    return { ...node, cx, cy, isDevice, radius: node.key === "house" ? 32 : R, direction: electricDirection({ ...node, field: { ...node.field, threshold: node.field.threshold ?? scene.config.pv.flow_threshold } }) };
  });
  let routes = new Map();
  scene.add(() => { routes = electricHubRoutes(scene.hass(), nodes, scene.config); });
  const routePower = (hass, from, to) => {
    return routes.get(`${from}-${to}`) || 0;
  };
  for (const source of placed.filter((node) => node.kind !== "sink")) {
    for (const sink of placed.filter((node) => node.kind !== "source" && node.key !== source.key)) {
      const dx = sink.cx - source.cx, dy = sink.cy - source.cy;
      const length = Math.hypot(dx, dy);
      const x1 = source.cx + dx / length * (source.radius + 3), y1 = source.cy + dy / length * (source.radius + 3);
      const inset = sink.isDevice ? Math.min((box.w * 0.085 + 3) / Math.abs(dx), 38 / Math.abs(dy || 1)) : (sink.radius + 3) / length;
      const x2 = sink.cx - dx * inset, y2 = sink.cy - dy * inset;
      const bow = source.key === "pv" ? -35 : source.key === "battery" ? 35 : 0;
      const lane = sink.isDevice ? (sink.cy < middle ? middle - 70 : middle + 70) : null;
      // Take top-row grid feeds above the PV caption, rather than through it.
      const gridTopRoute = source.key === "grid" && sink.isDevice && sink.cy < middle;
      const topRail = box.y + 38;
      const gate = source.cx + source.radius + 40;
      const d = gridTopRoute
        ? `M ${x1} ${y1} C ${gate} ${y1}, ${gate - 20} ${topRail}, ${gate + 8} ${topRail} L ${x2 - 24} ${topRail} Q ${x2} ${topRail}, ${x2} ${y2}`
        : `M ${x1} ${y1} C ${x1 + dx * 0.35} ${lane ?? y1 + bow}, ${x2 - dx * 0.35} ${lane ?? y2 + bow}, ${x2} ${y2}`;
      const flow = (hass) => routePower(hass, source.key, sink.key);
      const group = drawPipe(scene, {
        points: [[x1, y1], [x2, y2]],
        d,
        role: "pv", className: "hpfc-energy hpfc-flow-seg hpfc-hub-route",
        part: `power-route-${source.key}-${sink.key}`,
        fallbackColor: ELECTRIC_COLORS[source.key], active: (hass) => flow(hass) > 0,
      });
      const title = svgEl("title");
      group.appendChild(title);
      scene.add(() => {
        const hass = scene.hass();
        const watts = flow(hass);
        const key = String(watts);
        if (group.dataset.watts !== key) group.dataset.watts = key;
        const name = (part) => part.name || textsFor(hass)[part.text] || part.key;
        setText(
          title,
          `${name(source)} → ${name(sink)}: ${formatWatts(hass, { unit: watts >= 1000 ? "kW" : "W", decimals: watts >= 1000 ? 1 : 0 }, watts)}`
        );
      });
      watchElectricSpeed(scene, group, flow);
    }
  }
  for (const node of placed) {
    const group = svgEl("g", { class: `hpfc-node hpfc-enode hpfc-flow-node hpfc-hub-node hpfc-enode-${node.key}` });
    if (node.isDevice) {
      group.classList.add("hpfc-hub-device");
      group.appendChild(svgEl("rect", { x: node.cx - box.w * 0.085, y: node.cy - 35, width: box.w * 0.17, height: 70, rx: 10, class: "hpfc-device-surface" }));
    } else {
      group.appendChild(svgEl("circle", { cx: node.cx, cy: node.cy, r: node.radius, class: "hpfc-flow-body" }));
    }
    group.appendChild(electricGlyph(node, node.isDevice ? node.cx - box.w * 0.085 + 9 : node.cx - 8, node.cy - 14));
    const socText = node.soc ? svgText(node.cx, node.cy + 6, "", { "text-anchor": "middle", class: "hpfc-flow-soc" }) : null;
    if (socText) group.appendChild(socText);
    const value = svgText(node.cx, node.cy + (socText ? 20 : 15), "", { "text-anchor": "middle", class: "hpfc-value hpfc-flow-value" });
    const label = svgText(node.isDevice ? node.cx + 12 : node.cx, node.isDevice ? node.cy - 17 : node.cy + node.radius + 16, "", { "text-anchor": "middle", class: "hpfc-label" });
    group.appendChild(value); group.appendChild(label); scene.root.appendChild(group);
    if (node.field.entity) attachAction(scene, group, { entity: node.field.entity, tap_action: node.field.tap_action, hold_action: node.field.hold_action, label: node.name || textsFor(scene.hass())[node.text] });
    watchElectricNode(scene, group, node, { label, value, titleWidth: node.isDevice ? box.w * 0.17 - 42 : Math.min(140, box.w * 0.16), glyphY: node.cy - 14, socInLabel: false, socText, autoPower: true, fullLabel: true });
  }
  scene.root.appendChild(svgText(box.x + box.w / 2, box.y + box.h - 14,
    texts.hub_note,
    { "text-anchor": "middle", class: "hpfc-label" }));
}

function drawElectrics(scene, box, nodes) {
  if (scene.config.electrics_style === "hub") drawElectricsHub(scene, box, nodes);
  else if (scene.config.electrics_style === "flow") drawElectricsFlow(scene, box, nodes);
  else drawElectricsTiles(scene, box, nodes);
}

/** How tall the electrical side is: the hub by its devices, the tiles by their rows. */
function busHeight(config, electrics) {
  if (config.electrics_style === "hub") return hubHeight(electrics);
  if (config.electrics_style === "flow") return 110;
  return 110 + 70 * (Math.ceil(electrics.length / 6) - 1);
}

function drawElectricsTiles(scene, box, nodes) {
  const texts = textsFor(scene.hass());
  const busY = box.y + 10;
  const tileY = box.y + 40;
  const tileH = 56;
  const gap = 14;
  // Up to six tiles on a row. A fuller bus wraps onto another rather than
  // squeezing every tile - and with ten nodes, drawing its last one off the
  // canvas.
  const perRow = Math.max(1, Math.min(nodes.length, 6));
  const tileW = Math.min(150, (box.w - gap * (perRow - 1)) / perRow);
  const flowThreshold = scene.config.pv ? scene.config.pv.flow_threshold : undefined;

  const placed = nodes.map((node, index) => {
    const row = Math.floor(index / perRow);
    const inRow = Math.min(perRow, nodes.length - row * perRow);
    const span = tileW * inRow + gap * (inRow - 1);
    const x = box.x + Math.max(0, (box.w - span) / 2) + (index % perRow) * (tileW + gap);
    const y = tileY + row * (tileH + gap);
    return {
      ...node,
      x,
      y,
      cx: x + tileW / 2,
      busY: busY + row * (tileH + gap),
      // the tiles read pv.flow_threshold like the round nodes do
      direction: electricDirection({
        ...node,
        field: { ...node.field, threshold: node.field.threshold ?? flowThreshold },
      }),
    };
  });

  // the bus every row of tiles hangs off
  for (let row = 0; row < placed.length; row += perRow) {
    const line = placed.slice(row, row + perRow);
    if (line.length < 2) continue;
    drawPipe(scene, {
      points: [
        [line[0].cx, line[0].busY],
        [line[line.length - 1].cx, line[0].busY],
      ],
      role: "pv",
      className: "hpfc-energy",
      part: row ? `power-bus-${row / perRow + 1}` : "power-bus",
      active: (hass) => line.some((node) => node.direction(hass) !== null),
    });
  }

  for (const node of placed) {
    drawPipe(scene, {
      points: [
        [node.cx, node.busY],
        [node.cx, node.y],
      ],
      role: "pv",
      className: "hpfc-energy",
      part: `power-${node.key}`,
      active: (hass) => node.direction(hass) !== null,
      reverse: (hass) => node.direction(hass) === "in",
    });

    const group = svgEl("g", { class: `hpfc-node hpfc-enode hpfc-enode-${node.key}` });
    group.appendChild(
      svgEl("rect", { x: node.x, y: node.y, width: tileW, height: tileH, rx: 14, class: "hpfc-panel" })
    );
    group.appendChild(electricGlyph(node, node.x + 12, node.y + tileH / 2));
    // The name takes two lines when it is long; the value sits on one
    // baseline for every tile, under the shorter names as well.
    const label = svgText(node.x + 40, node.y + 19, "", { class: "hpfc-label" });
    const value = svgText(node.x + 40, node.y + 46, "–", { class: "hpfc-value" });
    group.appendChild(label);
    group.appendChild(value);
    scene.root.appendChild(group);
    if (node.field.entity) {
      attachAction(scene, group, {
        entity: node.field.entity,
        tap_action: node.field.tap_action,
        hold_action: node.field.hold_action,
        label: node.name || texts[node.text],
      });
    }

    watchElectricNode(scene, group, node, {
      label,
      value,
      titleWidth: tileW - 52,
      glyphY: node.y + tileH / 2,
      fullLabel: true,
    });
  }
}

/**
 * The lighter bus: round nodes on one line, thin solid segments between them,
 * dots whose speed follows the watts. A segment carries current when the nodes
 * to its left put energy on the bus or take some off, and its dots run
 * against the line when the balance flows right to left.
 */
function drawElectricsFlow(scene, box, nodes) {
  const texts = textsFor(scene.hass());
  const R = 26;
  const cy = box.y + R + 16;
  const gap = 24;
  const span = R * 2 * nodes.length + gap * (nodes.length - 1);
  const startX = box.x + Math.max(0, (box.w - span) / 2);

  const placed = nodes.map((node, index) => {
    const cx = startX + index * (R * 2 + gap) + R;
    return { ...node, cx, direction: electricDirection({ ...node, field: { ...node.field, threshold: node.field.threshold ?? scene.config.pv.flow_threshold } }) };
  });

  for (let i = 0; i < placed.length - 1; i++) {
    const a = placed[i];
    const b = placed[i + 1];
    const flow = (hass) => {
      const values = placed.map((node) => electricIntoBus(hass, node, scene.config));
      // Unknown meters must not silently become zero and manufacture a route.
      if (values.some((value) => value === null)) return null;
      const left = values.slice(0, i + 1).reduce((a, b) => a + b, 0);
      const right = -values.slice(i + 1).reduce((a, b) => a + b, 0);
      if (Math.sign(left) !== Math.sign(right)) return 0;
      const watts = Math.min(Math.abs(left), Math.abs(right));
      return watts > scene.config.pv.flow_threshold ? Math.sign(left) * watts : 0;
    };
    const group = drawPipe(scene, {
      points: [
        [a.cx + R + 3, cy],
        [b.cx - R - 3, cy],
      ],
      role: "pv",
      className: "hpfc-energy hpfc-flow-seg",
      part: `power-seg-${i}`,
      fallbackColor: "var(--hpfc-stroke, #d5d5d5)",
      active: (hass) => Math.abs(flow(hass) || 0) > 0,
      reverse: (hass) => (flow(hass) || 0) < 0,
    });
    watchElectricSpeed(scene, group, flow);
  }

  for (const node of placed) {
    const group = svgEl("g", { class: `hpfc-node hpfc-enode hpfc-flow-node hpfc-enode-${node.key}` });
    group.appendChild(svgEl("circle", { cx: node.cx, cy, r: R, class: "hpfc-flow-body" }));
    group.appendChild(electricGlyph(node, node.cx - 8, cy - 14));
    const socText = node.soc
      ? svgText(node.cx, cy + 6, "", { "text-anchor": "middle", class: "hpfc-flow-soc" })
      : null;
    if (socText) group.appendChild(socText);
    const value = svgText(node.cx, socText ? cy + 18 : cy + 14, "–", {
      "text-anchor": "middle",
      class: "hpfc-value hpfc-flow-value",
    });
    const label = svgText(node.cx, cy + R + 16, "", { "text-anchor": "middle", class: "hpfc-label" });
    group.appendChild(value);
    group.appendChild(label);
    scene.root.appendChild(group);
    if (node.field.entity) {
      attachAction(scene, group, {
        entity: node.field.entity,
        tap_action: node.field.tap_action,
        hold_action: node.field.hold_action,
        label: node.name || texts[node.text],
      });
    }

    watchElectricNode(scene, group, node, {
      label,
      value,
      titleWidth: R * 2 + gap - 8,
      glyphY: cy - 14,
      socInLabel: false,
      socText,
      autoPower: true,
      fullLabel: true,
    });
  }
}

function drawSolar(scene, box, cfg) {
  const texts = textsFor(scene.hass());
  const group = drawPanel(scene, box, cfg.name || texts.solar, {
    entity: cfg.entity || (cfg.collector_temp ? cfg.collector_temp.entity : undefined),
    tap_action: cfg.tap_action,
    hold_action: cfg.hold_action,
    titleWidth: box.w - 28,
  });
  group.classList.add("hpfc-solar");

  const area = { x: box.x + 12, y: box.y + 34, w: box.w - 46, h: 42 };
  const body = svgEl("rect", {
    x: area.x,
    y: area.y,
    width: area.w,
    height: area.h,
    rx: 6,
    class: "hpfc-collector",
  });
  group.appendChild(body);
  for (let i = 1; i < 5; i++) {
    group.appendChild(
      svgEl("line", {
        class: "hpfc-absorber",
        x1: area.x + (area.w / 5) * i,
        y1: area.y + 5,
        x2: area.x + (area.w / 5) * i,
        y2: area.y + area.h - 5,
      })
    );
  }
  const sun = svgEl("g", { class: "hpfc-sun" });
  sun.appendChild(
    svgEl("circle", { cx: box.x + box.w - 26, cy: box.y + 46, r: 10, class: "hpfc-sun-core" })
  );
  group.appendChild(sun);

  drawBottomReadouts(scene, group, box, [
    { label: (cfg.collector_temp && cfg.collector_temp.name) || texts.collector, field: cfg.collector_temp, colorize: true },
    cfg.yield ? { label: cfg.yield.name || texts.yield, field: cfg.yield } : null,
  ]);

  const running = (hass) => {
    if (cfg.pump && cfg.pump.entity) return isActive(hass, cfg.pump);
    if (cfg.yield && cfg.yield.entity) {
      const value = numberValue(hass, cfg.yield);
      if (value !== null) return value > 0;
    }
    const collector = tempCelsius(hass, cfg.collector_temp);
    return collector !== null ? collector > 35 : false;
  };

  scene.add(() => {
    const hass = scene.hass();
    group.classList.toggle("hpfc-running", running(hass));
    const colored = scene.config.temperature_colors !== false;
    const color = colored ? tempColor(tempCelsius(hass, cfg.collector_temp)) : null;
    setStyle(body, "fill", color || "");
  });

  return { group, running };
}

/* --------------------------- heat emitters ------------------------------ */

function drawEmitter(scene, group, area, type, options) {
  const opts = options || {};
  const wrap = svgEl("g", { class: `hpfc-emitter hpfc-emitter-${type}` });
  group.appendChild(wrap);
  const parts = [];

  if (type === "underfloor") {
    wrap.appendChild(
      svgEl("rect", {
        x: area.x,
        y: area.y + area.h - 10,
        width: area.w,
        height: 10,
        rx: 3,
        class: "hpfc-floor",
      })
    );
    const inset = 8;
    const points = [
      [area.x + inset, area.y + 8],
      [area.x + area.w - inset, area.y + 8],
      [area.x + area.w - inset, area.y + 20],
      [area.x + inset, area.y + 20],
      [area.x + inset, area.y + 32],
      [area.x + area.w - inset, area.y + 32],
    ];
    const d = roundedPath(points, 6);
    const base = svgEl("path", { d, class: "hpfc-emitter-line", fill: "none" });
    const dots = svgEl("path", { d, class: "hpfc-dots hpfc-dots-slim", fill: "none" });
    wrap.appendChild(base);
    wrap.appendChild(dots);
    parts.push({ node: base, kind: "stroke" }, { node: dots, kind: "dots" });
    for (let i = 0; i < 3; i++) {
      wrap.appendChild(
        svgEl("path", {
          class: "hpfc-heatwave",
          style: `animation-delay:${i * 0.7}s`,
          fill: "none",
          d: `M ${area.x + 24 + i * (area.w / 3)} ${area.y + 16} q 4 -3 0 -6 q -4 -3 0 -6`,
        })
      );
    }
  } else if (type === "fancoil") {
    wrap.appendChild(
      svgEl("rect", { x: area.x, y: area.y, width: area.w, height: area.h, rx: 8, class: "hpfc-emitter-box" })
    );
    const fanX = area.x + 28;
    const spin = spinner(fanX, area.y + area.h / 2, 15, fanBlades(14), "hpfc-fancoil-fan");
    wrap.appendChild(spin.outer);
    parts.push({ node: spin.inner, kind: "spin" });
    const gridStart = fanX + 26;
    const columns = Math.max(3, Math.floor((area.x + area.w - 10 - gridStart) / 14));
    for (let i = 0; i < columns; i++) {
      const line = svgEl("rect", {
        x: gridStart + i * 14,
        y: area.y + 10,
        width: 6,
        height: area.h - 20,
        rx: 3,
        class: "hpfc-fin",
      });
      wrap.appendChild(line);
      parts.push({ node: line, kind: "fill" });
    }
  } else if (type === "pool") {
    wrap.appendChild(
      svgEl("path", {
        class: "hpfc-emitter-box",
        d: `M ${area.x} ${area.y} L ${area.x + 10} ${area.y + area.h} L ${area.x + area.w - 10} ${area.y + area.h} L ${area.x + area.w} ${area.y} Z`,
      })
    );
    for (let i = 0; i < 2; i++) {
      const y = area.y + 16 + i * 12;
      wrap.appendChild(
        svgEl("path", {
          class: "hpfc-wave",
          fill: "none",
          d: `M ${area.x + 14} ${y} q 12 -7 24 0 t 24 0 t 24 0 t 24 0`,
        })
      );
    }
  } else if (type === "generic") {
    // A neutral emitter: a box the flow temperature tints, with heat rising
    // off it while the circuit runs. For anything that is not a radiator,
    // floor coils, a fan coil or a pool.
    const box = svgEl("rect", {
      x: area.x,
      y: area.y + 6,
      width: area.w,
      height: area.h - 6,
      rx: 10,
      class: "hpfc-emitter-box",
    });
    wrap.appendChild(box);
    parts.push({ node: box, kind: "fill" });
    const rise = area.y + area.h - 12;
    for (let i = 0; i < 3; i++) {
      wrap.appendChild(
        svgEl("path", {
          class: "hpfc-heatwave",
          style: `animation-delay:${i * 0.7}s`,
          fill: "none",
          d: `M ${area.x + area.w / 2 + (i - 1) * 20} ${rise} q 6 -6 0 -12 q -6 -6 0 -12`,
        })
      );
    }
  } else {
    // radiator (default) - vertical fins between two rails
    const top = area.y + 14;
    const finHeight = area.h - 16;
    const count = clamp(Math.floor(area.w / 18), 4, 9);
    const gap = (area.w - 8) / count;
    for (let i = 0; i < count; i++) {
      const fin = svgEl("rect", {
        x: area.x + 4 + i * gap,
        y: top,
        width: Math.max(6, gap - 7),
        height: finHeight,
        rx: 3,
        class: "hpfc-fin",
      });
      wrap.appendChild(fin);
      parts.push({ node: fin, kind: "fill" });
    }
    [top + 5, top + finHeight - 5].forEach((y) => {
      wrap.appendChild(
        svgEl("line", { x1: area.x, y1: y, x2: area.x + area.w, y2: y, class: "hpfc-rail" })
      );
    });
    for (let i = 0; i < 3; i++) {
      wrap.appendChild(
        svgEl("path", {
          class: "hpfc-heatwave",
          style: `animation-delay:${i * 0.7}s`,
          fill: "none",
          d: `M ${area.x + 24 + i * (area.w / 3)} ${top + 2} q 4 -3 0 -6 q -4 -3 0 -6`,
        })
      );
    }
  }

  scene.add(() => {
    const hass = scene.hass();
    const running = opts.running ? opts.running(hass) : false;
    wrap.classList.toggle("hpfc-running", running);
    const colored = scene.config.temperature_colors !== false;
    const color = (colored ? tempColor(tempCelsius(hass, opts.temp)) : null) || COLOR_FLOW;
    for (const part of parts) {
      if (part.kind === "fill") setStyle(part.node, "fill", color);
      if (part.kind === "stroke" || part.kind === "dots") setStyle(part.node, "stroke", color);
      if (part.kind === "dots") setStyle(part.node, "display", running && scene.config.animation !== false ? "" : "none");
    }
    wrap.style.setProperty("--hpfc-emitter-color", color);
  });

  return wrap;
}

const OFF_MODE_WORDS = [
  "off",
  "aus",
  "standby",
  "idle",
  "closed",
  "inaktiv",
  "geschlossen",
  "out of service",
  "no demand",
  "keine anforderung",
  "abgeschaltet",
  "deaktiviert",
  "disabled",
  "gesperrt",
  "blocked",
];

/** Whether a mode-like field names one of the states that mean "parked". */
function modeSaysOff(hass, field) {
  if (!field || !field.entity) return false;
  const raw = rawValue(hass, field);
  if (raw === undefined || raw === null || raw === "") return false;
  const text = String(raw).toLowerCase();
  return OFF_MODE_WORDS.some((word) => text.includes(word));
}

/**
 * Whether a single circuit is being served right now. Every circuit answers
 * this for itself - circuit A running says nothing about circuit D - and only
 * a circuit without any state source of its own follows the heat pump. The
 * rooms on a circuit are such a source (#60): one calling for heat is being
 * served, and with none calling the water stands still, whatever the heat pump
 * does for the hot water. Rooms that only measure have no answer, and such a
 * circuit follows the plant like any other.
 */
function circuitRunning(scene, cfg) {
  // Resolved once: the rooms of a drawn circuit do not change under it.
  const rooms = callingRooms(cfg);
  return (hass) => {
    if (cfg.pump && cfg.pump.entity) return isActive(hass, cfg.pump);

    // A mode set to "off" wins over everything below: that circuit is parked.
    let modeRaw = null;
    if (cfg.mode && cfg.mode.entity) {
      const raw = rawValue(hass, cfg.mode);
      if (raw !== undefined && raw !== null && raw !== "") {
        modeRaw = String(raw).toLowerCase();
        if (OFF_MODE_WORDS.some((word) => modeRaw.includes(word))) return false;
      }
    }

    // A changeover valve on hot water serves no heating circuit (#58): a
    // circuit without a pump of its own is standing still, whatever its
    // mixer, its climate entity or the running heat pump suggest. A circuit
    // that names its pump keeps answering to it - a buffer can keep it
    // circulating while the heat pump charges the tank.
    if (scene.flags.heatingPaused && scene.flags.heatingPaused(hass)) return false;

    if (cfg.valve && cfg.valve.entity) {
      const value = numberValue(hass, cfg.valve);
      if (value !== null) return value > 0;
    }
    if (cfg.entity) return isActive(hass, { entity: cfg.entity });
    if (rooms.length) {
      for (const room of rooms) {
        if (roomDemand(hass, room) === "on") return true;
      }
      return false;
    }
    // A mode is what the circuit was told to do, not what it is doing: on its
    // own it says nothing, so such a circuit follows the plant.
    return scene.flags.heatpumpRunning ? scene.flags.heatpumpRunning(hass) : false;
  };
}

/**
 * Whether a running circuit cools rather than heats. The precedence mirrors
 * `circuitRunning`: what a climate entity reports (`hvac_action: cooling`)
 * decides, then the mode's own wording, then what the calling rooms say they
 * are doing, and a circuit without any signal of its own follows the plant.
 */
function circuitCooling(scene, cfg, running) {
  const coolWords = MODE_PATTERNS.find(([mode]) => mode === "cool")[1];
  const rooms = callingRooms(cfg);
  return (hass) => {
    if (!running(hass)) return false;
    if (cfg.entity) {
      const st = hass.states[cfg.entity];
      const action = st && st.attributes ? st.attributes.hvac_action : undefined;
      if (action !== undefined && action !== null && action !== "") {
        return String(action).toLowerCase() === "cooling";
      }
    }
    if (cfg.mode && cfg.mode.entity) {
      const raw = String(rawValue(hass, cfg.mode) || "").toLowerCase();
      if (raw) return coolWords.some((word) => raw.includes(word));
    }
    // A room that says it is cooling settles it, and so does one that says it
    // is not; a room without a word leaves it to the plant.
    let cooling = null;
    for (const room of rooms) {
      if (roomDemand(hass, room) !== "on") continue;
      const answer = roomCooling(hass, room, coolWords);
      if (answer === true) return true;
      if (answer === false) cooling = false;
    }
    if (cooling === false) return false;
    return scene.flags.heatpumpCooling ? scene.flags.heatpumpCooling(hass) : false;
  };
}

/** Which temperature field the deviation bar compares against target_temp (#53, #56). */
function targetBarCurrentField(cfg) {
  if (cfg.target_bar && typeof cfg.target_bar === "object" && cfg.target_bar.source === "flow") {
    return cfg.flow_temp || null;
  }
  return cfg.room_temp || cfg.flow_temp || null;
}

/** Whether a circuit draws the actual-vs-target deviation bar (#53, #56). */
function targetBarShown(cfg) {
  return Boolean(cfg.target_bar) && Boolean(targetBarCurrentField(cfg)) && Boolean(cfg.target_temp);
}

/** The ±range the deviation bar spans, configurable, default 2 °C. */
function targetBarRange(cfg) {
  if (cfg.target_bar && typeof cfg.target_bar === "object" && Number.isFinite(Number(cfg.target_bar.range))) {
    const range = Math.abs(Number(cfg.target_bar.range));
    if (range > 0) return range;
  }
  return 2;
}

/** One line of a circuit's room list (#60). */
const ROOM_LINE_H = 20;
/** From this width inside the panel a line holds two rooms; a narrower one stacks them. */
const ROOM_TWO_COLUMNS = 214;
/** What the dot takes of a line, the space left between a name and its temperature, and between two rooms. */
const ROOM_DOT_W = 10;
const ROOM_GAP = 4;
const ROOM_GUTTER = 12;

/** Two rooms to a line wherever the panel has the width for two, one below the other otherwise. */
function roomColumns(width) {
  return width - 28 >= ROOM_TWO_COLUMNS ? 2 : 1;
}

/**
 * How many lines a circuit's rooms take. As with the status strip's rows this
 * has to be known before anything is drawn: the panel is laid out around it.
 */
function roomLines(cfg, width) {
  const rooms = cfg.rooms || [];
  return rooms.length ? Math.ceil(rooms.length / roomColumns(width)) : 0;
}

/**
 * The height of a heating-circuit panel: taller when it draws the deviation
 * bar, and for every line of its room list. With a bar the list starts below
 * it, which costs its first line a little more.
 */
function circuitHeight(cfg, width) {
  const lines = roomLines(cfg, width);
  const bar = targetBarShown(cfg);
  return 134 + (bar ? 48 : 0) + lines * ROOM_LINE_H + (lines && bar ? 8 : 0);
}

/**
 * How many grid rows the card asks for: three for the plant and two per
 * consumer panel, and a circuit's room list on top - three lines of rooms come
 * to about a row.
 */
function cardRows(config) {
  const consumers = config.circuits.length + (config.dhw ? 1 : 0);
  // counted for the wide panel, where a line holds two rooms
  const lines = config.circuits.reduce((sum, circuit) => sum + roomLines(circuit, 304), 0);
  // A consumer panel is 134 units for two rows: 67 units to a row.
  return Math.max(5, 3 + consumers * 2 + Math.round((lines * ROOM_LINE_H) / 67));
}

/** Panels this wide draw the hot-water tank's stratification as pills. */
const DHW_PILL_WIDTH = 290;

/**
 * The height of the hot-water panel. A circulation pump takes a row of its
 * own below the tank (#49). Three stratification pills - 24 pixels each, and
 * an element that needs a gap of its own between or beside them - ask for a
 * taller tank; a narrower panel shows the layers as readout columns instead.
 */
function dhwPanelHeight(cfg, roomy) {
  if (!cfg) return 118;
  const layers = ["top", "middle", "bottom"].filter((key) => cfg[key]).length;
  const heater = Boolean(cfg.heater || cfg.heater_power || cfg.heater_temp || cfg.heater_mode);
  const grow = roomy && layers === 3 ? (heater ? 44 : 28) : 0;
  return (cfg.circulation ? 162 : 118) + grow;
}

/**
 * A compact vertical gauge for how far the room sits from its target: the
 * target is the middle, the reading fills downward (below, blue) or upward
 * (above, red), and ±range spans the whole height (#53).
 */
function drawTargetBar(scene, group, box, cfg) {
  const range = targetBarRange(cfg);
  const cx = box.x + box.w / 2;
  const top = box.y + 76;
  const h = 52;
  const mid = top + h / 2;
  const half = h / 2;

  const gauge = svgEl("g", { class: "hpfc-target-bar" });
  group.appendChild(gauge);
  gauge.appendChild(svgEl("rect", { x: cx - 4, y: top, width: 8, height: h, rx: 4, class: "hpfc-target-track" }));
  gauge.appendChild(svgEl("line", { x1: cx - 9, y1: mid, x2: cx + 9, y2: mid, class: "hpfc-target-line" }));
  const bar = svgEl("rect", { x: cx - 3, y: mid, width: 6, height: 0, rx: 3, class: "hpfc-target-fill" });
  gauge.appendChild(bar);

  const currentField = targetBarCurrentField(cfg);
  scene.add(() => {
    const hass = scene.hass();
    // Both sides in Celsius first: a Fahrenheit room sensor against a
    // Celsius setpoint is one reading, not two scales subtracted.
    const current = tempCelsius(hass, currentField);
    const target = tempCelsius(hass, cfg.target_temp);
    const unset = current === null || target === null;
    gauge.classList.toggle("hpfc-unset", unset);
    if (unset) return;
    const deviation = current - target;
    const clamped = Math.max(-range, Math.min(range, deviation));
    const nearTarget = Math.abs(clamped) < 0.05;
    setStyle(bar, "display", nearTarget ? "none" : "");
    if (nearTarget) return;
    const length = (Math.abs(clamped) / range) * half;
    const above = clamped >= 0;
    const intensity = Math.min(1, Math.abs(clamped) / range);
    setAttr(bar, "y", above ? mid - length : mid);
    setAttr(bar, "height", Math.max(length, 1));
    setStyle(bar, "fill", above ? "#ef4444" : "#3b82f6");
    setStyle(bar, "opacity", String(0.45 + intensity * 0.55));
  });
  return gauge;
}

/** What a room on a circuit is called: its configuration's name, the entity's own, else its id. */
function roomName(hass, room) {
  if (room.name) return room.name;
  const st = stateOf(hass, room);
  const friendly = st && st.attributes ? st.attributes.friendly_name : undefined;
  if (friendly) return String(friendly);
  return String(room.entity).split(".").slice(1).join(".") || String(room.entity);
}

/**
 * Whether a room is calling for heat: what its thermostat says it is doing -
 * `hvac_action` - and, where it says nothing, what it was told, the way a mode
 * chip is read. A reading that is a number has no demand to report: null.
 */
function roomDemand(hass, room) {
  if (isMissing(stateOf(hass, room))) return "unknown";
  // The entity's own state, never the attribute the temperature reads.
  const entities = fieldEntities(room);
  const state = { entity: room.entity, entities: entities.length > 1 ? entities : undefined };
  if (numberValue(hass, state) !== null) return null;
  return isActive(hass, state) ? "on" : "off";
}

/** Whether a room can call for heat at all: a thermostat answers, a plain sensor only measures. */
const canCall = (room) => domainOf(room.entity) !== "sensor";

/** The rooms of a circuit that can call for heat. */
function callingRooms(cfg) {
  return (cfg.rooms || []).filter(canCall);
}

/**
 * What a calling room says it is doing: cooling, or not - and nothing (null)
 * from a room that only reports a mode with no cool word in it. What such a
 * room leaves open, the plant answers.
 */
function roomCooling(hass, room, coolWords) {
  const st = hass.states ? hass.states[room.entity] : undefined;
  const action = st && st.attributes ? st.attributes.hvac_action : undefined;
  if (action !== undefined && action !== null && action !== "") {
    return String(action).toLowerCase() === "cooling";
  }
  const raw = String(rawValue(hass, { entity: room.entity }) || "").toLowerCase();
  return coolWords.some((word) => raw.includes(word)) ? true : null;
}

/**
 * The rooms of a circuit, between its values - or its deviation bar - and its
 * pump row (#60): a status dot for the demand, the name, and the temperature,
 * two rooms to a line. A name gives way to the temperature beside it, the way
 * a readout's label gives way to its column, and a tap operates the room.
 */
function drawRoomList(scene, group, box, cfg) {
  const rooms = cfg.rooms || [];
  if (!rooms.length) return;
  const columns = roomColumns(box.w);
  const lines = roomLines(cfg, box.w);
  const columnWidth = (box.w - 28 - (columns - 1) * ROOM_GUTTER) / columns;

  rooms.forEach((room, index) => {
    const x = box.x + 14 + (index % columns) * (columnWidth + ROOM_GUTTER);
    // The list ends a set distance above the pump row, its last line the lowest.
    const y = box.y + box.h - 70 - (lines - 1 - Math.floor(index / columns)) * ROOM_LINE_H;
    // A plain sensor answers with a number only: it has no demand to show.
    const dot = canCall(room) ? svgEl("circle", { cx: x + 3, cy: y - 3.5, r: 3, class: "hpfc-status" }) : null;
    const name = svgText(x + (dot ? ROOM_DOT_W : 0), y, "", { class: "hpfc-room-name" });
    const value = svgText(x + columnWidth, y, "–", { class: "hpfc-room-value", "text-anchor": "end" });
    const affordance = svgEl("line", {
      class: "hpfc-affordance",
      x1: x + columnWidth,
      y1: y + 4,
      x2: x + columnWidth,
      y2: y + 4,
    });
    const row = svgEl("g", { class: "hpfc-room" });
    if (dot) row.appendChild(dot);
    row.appendChild(name);
    row.appendChild(value);
    row.appendChild(affordance);
    group.appendChild(row);

    attachAction(scene, row, {
      entity: room.entity,
      tap_action: room.tap_action,
      hold_action: room.hold_action,
      label: roomName(scene.hass(), room),
    });

    // the reading the name and the underline were fitted to
    const fittedTo = { text: null, width: 0 };
    scene.add(() => {
      const hass = scene.hass();
      const text = displayValue(hass, room);
      const label = roomName(hass, room);
      setText(value, text);
      if (row.hasAttribute("aria-label")) setAttr(row, "aria-label", label);
      setClass(row, "hpfc-unset", isMissing(stateOf(hass, room)));
      if (dot) {
        const calling = roomDemand(hass, room);
        setAttr(dot, "class", `hpfc-status hpfc-status-${calling === "on" || calling === "off" ? calling : "unknown"}`);
        // What cannot be read, or only measures, has no dot to show.
        setStyle(dot, "display", calling === "on" || calling === "off" ? "" : "none");
      }
      // The name gives way to what the reading leaves on its line, and the
      // underline follows it. Its width is measured when the reading changes,
      // not on every pass.
      if (fittedTo.text !== text) {
        const measured = textWidth(value);
        // 0 means the value is not laid out yet: the next pass measures again.
        if (measured) fittedTo.text = text;
        fittedTo.width = measured || text.length * 6.2;
      }
      const budget = columnWidth - (dot ? ROOM_DOT_W : 0) - fittedTo.width - ROOM_GAP;
      const named = budget >= 14;
      setStyle(name, "display", named ? "" : "none");
      if (named) shrinkToFit(name, label, budget);

      const operable = scene.config.controls !== false && isControllable(hass, room.entity);
      const marked = operable && fittedTo.width > 0;
      setStyle(affordance, "display", marked ? "" : "none");
      if (marked) {
        setAttr(affordance, "x1", x + columnWidth - fittedTo.width);
        setAttr(affordance, "x2", x + columnWidth);
      }
    });
  });
}

function drawCircuit(scene, box, cfg) {
  const texts = textsFor(scene.hass());
  const fallbackName =
    cfg.type === "underfloor" ? texts.underfloor : cfg.type === "radiator" ? texts.radiators : texts.circuit;
  // An optional heat curve control: slope and/or parallel shift of the
  // ekvitermic curve, operated together from one popover.
  const curveEntities = [
    cfg.heat_curve_slope && cfg.heat_curve_slope.entity,
    cfg.heat_curve_offset && cfg.heat_curve_offset.entity,
  ].filter(Boolean);
  const group = drawPanel(scene, box, cfg.name || fallbackName, {
    entity: cfg.entity,
    tap_action: cfg.tap_action,
    hold_action: cfg.hold_action,
    titleWidth: box.w - (cfg.mode ? 170 : 44) - (curveEntities.length ? 28 : 0),
  });
  group.classList.add("hpfc-circuit");

  const running = circuitRunning(scene, cfg);
  drawStatusDot(scene, group, box.x + box.w - 16, box.y + 16, (hass) => (running(hass) ? "on" : "off"));

  if (curveEntities.length) {
    const cx = box.x + box.w - 38;
    const cy = box.y + 16;
    const button = svgEl("g", { class: "hpfc-curve-btn" });
    button.appendChild(svgEl("circle", { cx, cy, r: 9, class: "hpfc-curve-btn-bg" }));
    button.appendChild(
      svgEl("path", {
        class: "hpfc-curve-btn-icon",
        d: `M ${cx - 5} ${cy + 4} Q ${cx - 1} ${cy + 3} ${cx + 1} ${cy - 1} T ${cx + 5} ${cy - 4}`,
        fill: "none",
      })
    );
    const tip = svgEl("title");
    tip.textContent = texts.heat_curve;
    button.appendChild(tip);
    group.appendChild(button);
    attachAction(scene, button, {
      entity: curveEntities[0],
      tap_action: { action: "heat-curve", entities: curveEntities },
      label: `${cfg.name || fallbackName} – ${texts.heat_curve}`,
    });
  }

  if (cfg.mode) {
    drawChip(
      scene,
      group,
      { x: box.x + box.w - (curveEntities.length ? 170 : 142), y: box.y + 8, w: 114, h: 21 },
      cfg.mode,
      {
        label: `${cfg.name || fallbackName} – ${texts.mode}`,
        resolve: (hass) => ({
          text: modeLabel(hass, cfg.mode, optionLabel(hass, rawValue(hass, cfg.mode) || "")),
          active: isActive(hass, cfg.mode),
        }),
      }
    );
  }

  const columns = [
    cfg.flow_temp ? { label: texts.flow, field: cfg.flow_temp, colorize: true } : null,
    cfg.return_temp ? { label: texts.ret, field: cfg.return_temp, colorize: true } : null,
    cfg.room_temp ? { label: cfg.room_temp.name || texts.room, field: cfg.room_temp } : null,
    cfg.target_temp ? { label: texts.target, field: cfg.target_temp } : null,
    cfg.humidity ? { label: cfg.humidity.name || "rH", field: cfg.humidity } : null,
  ].filter(Boolean);
  const visible = columns.slice(0, 4);
  const columnWidth = (box.w - 28) / Math.max(visible.length, 1);
  visible.forEach((column, index) => {
    drawReadout(scene, group, box.x + 14 + columnWidth * index, box.y + 46, column.label, column.field, {
      colorize: column.colorize,
      strong: index === 0,
    });
  });

  // The room-vs-target deviation bar sits in the row the panel grew for it.
  if (targetBarShown(cfg)) {
    drawTargetBar(scene, group, box, cfg);
  }

  // The rooms take the lines between the values - or the bar - and the pump.
  drawRoomList(scene, group, box, cfg);

  // Pump, mixer and emitter along the bottom
  const baseY = box.y + box.h - 42;
  let cursor = box.x + 30;
  drawPump(scene, group, cursor, baseY, cfg.pump, {
    label: `${cfg.name || fallbackName} – ${texts.pump}`,
    running,
  });
  group.appendChild(svgText(cursor, baseY + 24, texts.pump, { "text-anchor": "middle", class: "hpfc-component-label" }));
  const pumpText = svgText(cursor, baseY + 35, "", { "text-anchor": "middle", class: "hpfc-component-state" });
  group.appendChild(pumpText);
  scene.add(() => { setText(pumpText, pumpLabel(scene.hass(), cfg.pump)); });
  cursor += 54;

  if (cfg.valve) {
    const valve = svgEl("g", { class: "hpfc-valve" });
    valve.appendChild(
      svgEl("path", {
        class: "hpfc-valve-body",
        d: `M ${cursor - 12} ${baseY - 11} L ${cursor} ${baseY} L ${cursor - 12} ${baseY + 11} Z M ${cursor + 12} ${baseY - 11} L ${cursor} ${baseY} L ${cursor + 12} ${baseY + 11} Z`,
      })
    );
    valve.appendChild(svgText(cursor, baseY + 22, texts.mixer, { "text-anchor": "middle", class: "hpfc-component-label" }));
    const valveText = svgText(cursor, baseY + 35, "", { "text-anchor": "middle", class: "hpfc-component-state" });
    valve.appendChild(valveText);
    group.appendChild(valve);
    attachAction(scene, valve, {
      entity: cfg.valve.entity,
      tap_action: cfg.valve.tap_action,
      label: `${cfg.name || fallbackName} – ${texts.mixer}: ${texts.mixer_output}`,
    });
    scene.add(() => {
      const hass = scene.hass();
      const state = mixerState(hass, cfg.valve);
      setText(valveText, state.text);
      valve.classList.toggle("hpfc-running", state.moving);
    });
    cursor += 30;
  }

  const emitterArea = {
    x: cursor + 8,
    y: box.y + box.h - 58,
    w: box.x + box.w - 14 - (cursor + 8),
    h: 46,
  };
  drawEmitter(scene, group, emitterArea, cfg.type || "radiator", {
    running,
    temp: cfg.flow_temp || cfg.room_temp,
  });

  const cooling = circuitCooling(scene, cfg, running);
  scene.add(() => {
    group.classList.toggle("hpfc-running", running(scene.hass()));
    // While the circuit cools, its waves fall and turn blue - the same
    // emitter, telling the opposite story.
    group.classList.toggle("hpfc-cooling", cooling(scene.hass()));
  });

  return { group, running, cooling };
}

function drawDhw(scene, box, cfg, options) {
  const opts = options || {};
  const texts = textsFor(scene.hass());
  // What the header's right side takes: the status dot's room, then the mode
  // chip and the boost chip with their gap - the title gets the rest, eight
  // pixels short of the first chip.
  const headerChips = (cfg.mode ? 114 : 0) + (cfg.boost ? 66 + (cfg.mode ? 8 : 0) : 0);
  const headerRight = cfg.mode || cfg.boost ? 28 : 44;
  const group = drawPanel(scene, box, cfg.name || texts.dhw, {
    entity: cfg.entity,
    tap_action: cfg.tap_action,
    hold_action: cfg.hold_action,
    titleWidth: box.w - 14 - 8 - headerChips - headerRight,
  });
  group.classList.add("hpfc-dhw");

  const running = (hass) => {
    // In a combined storage, the station draws from the upper zone. Its
    // pump/flow/circulation is independent of the heat pump charging that zone.
    if (opts.combined && cfg.type === "station") {
      const rate = numberValue(hass, cfg.flow_rate);
      return (rate !== null && rate > (cfg.flow_rate.threshold ?? 0.5)) ||
        Boolean(cfg.pump && cfg.pump.entity && isActive(hass, cfg.pump)) ||
        Boolean(cfg.circulation && cfg.circulation.entity && isActive(hass, cfg.circulation));
    }
    // A mode that says off parks the tank, whatever anything else reports.
    if (modeSaysOff(hass, cfg.mode)) return false;
    // A `status` that reports the plant is actually making hot water - the
    // iDM iPump has no dedicated DHW entity, only an active-mode sensor whose
    // value reads "hotwater" while it loads - says the tank is loading. A
    // status that reports the pump is busy elsewhere (heating, cooling,
    // defrosting, standby) says it is not (#51).
    if (cfg.status && cfg.status.entity) {
      const category = modeCategory(hass, cfg.status);
      if (category === "water") return true;
      if (category && category !== "auto") return false;
    }
    // A changeover valve says where the heat pump's water goes: on hot water
    // the tank is loading, routed to the heating circuits it is not (#58).
    // It only speaks while the heat pump runs, and a defrosting heat pump
    // draws its heat from the tank rather than adding any.
    if (cfg.changeover_valve && cfg.changeover_valve.entity) {
      const onHotWater = routedValveOnHotWater(scene, hass, cfg.changeover_valve);
      if (onHotWater !== null) {
        return onHotWater && heatPumpMode(hass, scene.config.heatpump || {}) !== "defrost";
      }
    }
    // Litres leaving the fresh-water station: someone is drawing water, so the
    // station is loading - whatever its circulation pump reports at the moment.
    if (cfg.flow_rate && cfg.flow_rate.entity) {
      const drawn = numberValue(hass, cfg.flow_rate);
      if (drawn !== null && drawn > (cfg.flow_rate.threshold !== undefined ? cfg.flow_rate.threshold : 0.5)) {
        return true;
      }
    }
    if (cfg.pump && cfg.pump.entity) return isActive(hass, cfg.pump);
    if (cfg.charge && cfg.charge.entity) {
      const value = numberValue(hass, cfg.charge);
      if (value !== null) return value > 0;
    }
    if (cfg.entity) {
      const domain = domainOf(cfg.entity);
      if (domain === "climate" || domain === "water_heater") {
        // Their state is the selected mode. "off" is off; anything else only
        // says the thermostat is enabled, so the temperatures decide below.
        const raw = String(rawValue(hass, { entity: cfg.entity }) || "").toLowerCase();
        if (!raw || raw === "off" || raw === "unavailable" || raw === "unknown") return false;
      } else {
        return isActive(hass, { entity: cfg.entity });
      }
    }
    const current = numberValue(hass, cfg.temp);
    const target = numberValue(hass, cfg.target_temp);
    if (current !== null && target !== null) return current < target - 1;
    return false;
  };
  drawStatusDot(scene, group, box.x + box.w - 16, box.y + 16, (hass) => (running(hass) ? "on" : "off"));

  let chipRight = box.x + box.w - 28;
  if (cfg.boost) {
    chipRight -= 66;
    drawChip(scene, group, { x: chipRight, y: box.y + 8, w: 66, h: 21 }, cfg.boost, {
      text: cfg.boost.name || texts.boost,
      label: texts.boost,
      resolve: (hass) => ({
        text: cfg.boost.name || textsFor(hass).boost,
        active: isActive(hass, cfg.boost),
      }),
    });
    chipRight -= 8;
  }
  if (cfg.mode) {
    drawChip(scene, group, { x: chipRight - 114, y: box.y + 8, w: 114, h: 21 }, cfg.mode, {
      label: `${cfg.name || texts.dhw} – ${texts.mode}`,
      resolve: (hass) => ({
        text: modeLabel(hass, cfg.mode, optionLabel(hass, rawValue(hass, cfg.mode) || "")),
        active: isActive(hass, cfg.mode),
      }),
    });
  }

  // Stratification sensors (top/middle/bottom) turn the hot-water tank into
  // the buffer's little sibling: a wider tank with a pill per configured
  // layer, coloured in strata (#49). Where the panel is too narrow for a
  // widened tank next to its readouts, the layers become readout columns of
  // their own instead. Without them the tank keeps its single-temperature
  // look.
  // No tank of its own (#64) - drinking water heated on demand by a
  // fresh-water station, or a module integrated in the heat pump or the
  // buffer - is drawn as a plate heat exchanger in the tank's place: one
  // temperature, no pills, and any layer sensor named becomes a readout.
  // A combined storage keeps its hot water in the buffer's top zone: the
  // panel has no tank of its own to draw - a tap says what leaves the zone -
  // and the zone shows the layer sensors as its pills. A station on such a
  // storage still has its exchanger here, fed from the zone.
  const station = cfg.type === "station";
  const inTank = Boolean(opts.combined) && !station;
  const layerKeys = ["top", "middle", "bottom"].filter((key) => cfg[key]);
  const stratified = layerKeys.length > 0 && !inTank;
  const roomy = box.w >= DHW_PILL_WIDTH && !station;
  const tankW = stratified && roomy ? 92 : 46;
  const layers = stratified
    ? layerKeys.map((key) => ({ label: texts[key], field: cfg[key], pill: roomy }))
    : [{ label: texts.dhw, field: cfg.temp, pill: false }];
  // A circulation pump takes a row of its own below the tank and readouts;
  // the scene makes the panel taller for it.
  const tankH = box.h - 46 - (cfg.circulation ? 44 : 0);

  let spout = null;
  if (inTank) {
    spout = drawTap(scene, group, { x: box.x + 14, y: box.y + 32, w: 46, h: tankH });
  } else {
    drawTank(
      scene,
      { x: box.x + 14, y: box.y + 32, w: tankW, h: tankH },
      cfg,
      {
        radius: 16,
        kind: station ? "exchanger" : undefined,
        layers,
        // A tank grown for three pills lets the element take the gap they leave.
        spreadPills: stratified && roomy,
        heater: cfg.heater,
        heaterPower: cfg.heater_power,
        heaterTemp: cfg.heater_temp,
        heaterMode: cfg.heater_mode,
        heaterLabel: texts.heater,
        entity: cfg.entity,
        tap_action: cfg.tap_action,
        charging: running,
      }
    );
  }

  // The hot-water circulation pump: housing and impeller like the circuits'
  // pumps, spinning while it runs (#49).
  if (cfg.circulation) {
    const baseY = box.y + box.h - 42;
    const cx = box.x + 14 + tankW + 34;
    drawPump(scene, group, cx, baseY, cfg.circulation, {
      label: `${cfg.name || texts.dhw} – ${texts.circulation}`,
    });
    group.appendChild(
      svgText(cx, baseY + 22, texts.circulation, {
        "text-anchor": "middle",
        class: "hpfc-component-label",
      })
    );
    const circText = svgText(cx, baseY + 35, "", {
      "text-anchor": "middle",
      class: "hpfc-component-state",
    });
    group.appendChild(circText);
    scene.add(() => {
      setText(circText, pumpLabel(scene.hass(), cfg.circulation));
    });
  }

  // A dripping tap while water is drawn: three drops under the tank, in step
  // with the flow badge's pulse.
  if (cfg.flow_rate && cfg.flow_rate.entity) {
    const drops = svgEl("g", { class: "hpfc-drops" });
    // under the tank's middle - or, where a tap stands in for the tank,
    // under its spout
    const tankCx = spout ? spout.x : box.x + 14 + tankW / 2;
    const dropsY = spout ? spout.y : box.y + 32 + tankH + 1;
    for (let i = 0; i < 3; i++) {
      drops.appendChild(
        svgEl("circle", {
          cx: tankCx - 8 + i * 8,
          cy: dropsY,
          r: 1.8,
          style: `animation-delay:${i * 0.55}s`,
        })
      );
    }
    group.appendChild(drops);
    scene.add(() => {
      const value = numberValue(scene.hass(), cfg.flow_rate);
      const flowing =
        value !== null &&
        value > (cfg.flow_rate.threshold !== undefined ? cfg.flow_rate.threshold : 0.5);
      drops.classList.toggle("hpfc-on", flowing && scene.config.animation !== false);
    });
  }

  const columns = [
    { label: cfg.temp && cfg.temp.name ? cfg.temp.name : texts.current, field: cfg.temp, colorize: true },
    cfg.target_temp ? { label: texts.target, field: cfg.target_temp } : null,
    cfg.charge ? { label: cfg.charge.name || texts.charge, field: cfg.charge } : null,
    cfg.pump ? { label: cfg.pump.name || texts.pump, field: cfg.pump } : null,
  ].filter(Boolean);
  // In a panel too narrow for the widened tank the stratification pills have
  // no room, so the layers become readout columns of their own instead.
  if (stratified && !roomy) {
    columns.unshift(
      ...layerKeys.map((key) => ({ label: texts[key], field: cfg[key], colorize: true }))
    );
  }
  // The columns share the width they are drawn in - not the width of a fourth
  // that has no room - and a flow badge inside the panel keeps its corner.
  const reserve = opts.flowBadgeInside && cfg.flow_rate && cfg.flow_rate.entity ? 84 : 0;
  const room = box.w - tankW - 44 - reserve;
  const count = columns.length >= 4 && room / 4 >= 76 ? 4 : Math.min(columns.length, 3);
  const width = room / Math.max(count, 1);
  columns.slice(0, count).forEach((column, index) => {
    drawReadout(scene, group, box.x + 30 + tankW + width * index, box.y + 50, column.label, column.field, {
      colorize: column.colorize,
      strong: index === 0,
      labelWidth: width - 8,
      compute: column.field === cfg.pump ? (hass) => pumpLabel(hass, cfg.pump) : undefined,
    });
  });

  scene.add(() => {
    group.classList.toggle("hpfc-running", running(scene.hass()));
  });

  return { group, running };
}

/* =========================================================================
 * Configuration
 * ========================================================================= */

/**
 * How far the enlarged view may scale the drawing down before it stops. Below
 * this the labels stop being readable, and scrolling is the better answer.
 */
const MIN_ZOOM_SCALE = 0.75;

/**
 * And how far up. A 4K screen is filled comfortably within this; past it the
 * drawing would only get bigger, not more readable, which on an 8K panel means
 * finger-thick pipes. Beyond the cap the card is centred instead.
 */
const MAX_ZOOM_SCALE = 3;

/** IDM and friends address their circuits A-G, so seven is the practical ceiling. */
const MAX_CIRCUITS = 7;

/**
 * Ready made plants. A layout only decides what is drawn *by default* - any
 * section can still be added or removed per card.
 */
const LAYOUT_PRESETS = {
  // heat pump, buffer tank, heating circuits
  compact: { sections: ["buffer"], circuits: 1, dense: true },
  "compact-dual": { sections: ["buffer"], circuits: 2, dense: true },
  single: { sections: ["buffer"], circuits: 1 },
  dual: { sections: ["buffer"], circuits: 2 },
  triple: { sections: ["buffer"], circuits: 3 },
  quad: { sections: ["buffer"], circuits: 4 },
  // ... plus domestic hot water
  dhw: { sections: ["buffer", "dhw"], circuits: 1 },
  "dhw-dual": { sections: ["buffer", "dhw"], circuits: 2 },
  "dhw-quad": { sections: ["buffer", "dhw"], circuits: 4 },
  // ... plus photovoltaics, without solar thermal
  "pv-single": { sections: ["buffer", "pv"], circuits: 1 },
  "pv-dual": { sections: ["buffer", "pv"], circuits: 2 },
  "pv-dhw-dual": { sections: ["buffer", "pv", "dhw"], circuits: 2 },
  // ... plus solar thermal
  "solar-dual": { sections: ["buffer", "solar", "dhw"], circuits: 2 },
  full: { sections: ["buffer", "pv", "solar", "dhw"], circuits: 2 },
  "full-quad": { sections: ["buffer", "pv", "solar", "dhw"], circuits: 4 },
  // no buffer tank: the heat pump feeds the circuits directly
  direct: { sections: [], circuits: 1 },
  "direct-dual": { sections: [], circuits: 2 },
  "direct-dhw": { sections: ["dhw"], circuits: 2 },
  // one column: the plant stacked for dashboard columns half a phone wide
  narrow: { sections: ["buffer"], circuits: 2, dense: true },
};

const SECTION_FIELDS = {
  heatpump: [
    "power",
    "thermal_power",
    "cop",
    "eer",
    "outside_temp",
    "flow_temp",
    "return_temp",
    "intermediate_flow_temp",
    "intermediate_return_temp",
    "compressor",
    "fan_speed",
    "mode",
    "status",
    "state_entity",
    "aux_heat",
    "aux_heat_power",
    "defrost",
    "defrost_in",
    "cooling",
    "passive_cooling",
    "flow_rate",
    "alarm",
    "message",
    "reason",
    "smart_grid",
    "cycles_today",
    "defrosts_today",
    "energy_thermal",
    "energy_electric",
    "spf",
    ...REF_CIRCUIT_FIELDS,
  ],
  pv: ["power", "battery", "grid", "battery_power", "grid_power", "wallbox", "house", "consumers"],
  solar: ["collector_temp", "pump", "yield", "return_temp", "flow_temp"],
  wood_stove: ["state_entity", "status", "flow_temp", "return_temp"],
  buffer: ["top", "middle", "bottom", "charge", "heater", "heater_power", "heater_temp", "heater_mode"],
  dhw: [
    "temp",
    "top",
    "middle",
    "bottom",
    "target_temp",
    "charge",
    "pump",
    "circulation",
    "flow_rate",
    "mode",
    "status",
    "changeover_valve",
    "boost",
    "heater",
    "heater_power",
    "heater_temp",
    "heater_mode",
  ],
  // A second tank for chilled water beside the heating storage (#74): its
  // layers or its one reading, and the two signals that route it.
  cooling_buffer: ["top", "middle", "bottom", "temp", "charging", "pump"],
  circuit: [
    "flow_temp",
    "return_temp",
    "room_temp",
    "target_temp",
    "pump",
    "cooling_pump",
    "valve",
    "humidity",
    "mode",
    "rooms",
    "heat_curve_slope",
    "heat_curve_offset",
  ],
};

const FIELD_ALIASES = {
  outdoor_temp: "outside_temp",
  outside_temperature: "outside_temp",
  ambient_temp: "outside_temp",
  flow_temperature: "flow_temp",
  return_temperature: "return_temp",
  temp_top: "top",
  temp_middle: "middle",
  temp_bottom: "bottom",
  temperature: "temp",
  target: "target_temp",
  setpoint: "target_temp",
  room_temperature: "room_temp",
  collector: "collector_temp",
  mixer: "valve",
  jaz: "spf",
  thermal_energy: "energy_thermal",
  electric_energy: "energy_electric",
};

const PASSTHROUGH_KEYS = ["name", "entity", "type", "tap_action", "hold_action", "power_threshold", "threshold", "fan", "target_bar"];

/**
 * What makes the heat where there is no heat pump: a boiler's flame - gas,
 * oil or wood -, a pellet boiler's, or the heat exchanger of a district
 * heating network. Anything else draws the heat pump's outdoor unit.
 */
const HEAT_SOURCE_KINDS = ["boiler", "pellet", "district"];

/** The kind a configuration names, the heat pump where it names none. */
function heatSourceKind(config) {
  const kind = config && config.heatpump && config.heatpump.kind;
  return HEAT_SOURCE_KINDS.includes(kind) ? kind : "heatpump";
}

/** The text under which a heat source is named: its kind, or the heat pump. */
function heatSourceText(config) {
  return { heatpump: "heatpump", boiler: "boiler", pellet: "pellet_boiler", district: "district_heat" }[heatSourceKind(config)];
}

/**
 * A climate or water_heater entity carries its temperatures in attributes, so
 * `target_temp: climate.hc_a` should show the setpoint rather than "heat".
 */
const AUTO_ATTRIBUTES = {
  target_temp: { climate: "temperature", water_heater: "temperature" },
  temp: { climate: "current_temperature", water_heater: "current_temperature" },
  room_temp: { climate: "current_temperature" },
};

function normalizeSection(raw, fields) {
  if (!raw || typeof raw !== "object") return {};
  const result = {};
  for (const key of PASSTHROUGH_KEYS) {
    if (raw[key] !== undefined) result[key] = raw[key];
  }
  for (const key of Object.keys(raw)) {
    const target = FIELD_ALIASES[key] || key;
    if (!fields.includes(target)) continue;
    // A circuit's rooms are a list of their own, kept entry by entry below.
    if (target === "rooms") continue;
    // A seasonal performance factor is no sensor at all: two energy counters
    // divided over a period, from what the recorder says they added.
    if (target === "spf" && raw[key] && typeof raw[key] === "object") {
      const thermal = asField(raw[key].thermal || raw[key].thermal_energy);
      const electric = asField(raw[key].electric || raw[key].electric_energy || raw[key].energy);
      if (thermal && electric) {
        result.spf = {
          thermal,
          electric,
          period: SPF_PERIODS.includes(raw[key].period) ? raw[key].period : "year",
          decimals: raw[key].decimals !== undefined ? raw[key].decimals : 2,
        };
        continue;
      }
    }
    let field = asField(raw[key]);
    if (!field) continue;
    // A calculated COP (or EER, its cooling twin) is not a sensor reading: it
    // divides the thermal output by the electrical power, both given as
    // fields of their own.
    if ((target === "cop" || target === "eer") && field.calculate === true) {
      const thermal = asField(field.thermal_power || field.heat_output);
      const electric = asField(field.power);
      if (thermal && electric) {
        result[target] = {
          calculate: true,
          thermal_power: thermal,
          power: electric,
          decimals: field.decimals !== undefined ? field.decimals : 2,
        };
        if (field.sparkline) result[target].sparkline = field.sparkline;
        continue;
      }
    }
    // A calculated thermal output multiplies the electrical draw by the COP,
    // the same way round: both sides given as fields of their own.
    if (target === "thermal_power" && field.calculate === true) {
      const electric = asField(field.power);
      const cop = asField(field.cop);
      if (electric && cop) {
        result[target] = {
          calculate: true,
          power: electric,
          cop,
          decimals: field.decimals !== undefined ? field.decimals : 1,
        };
        if (field.sparkline) result[target].sparkline = field.sparkline;
        continue;
      }
    }
    // Superheat and subcooling are no sensor reading either: one refrigerant
    // temperature minus another, both given as fields of their own - or left
    // out, in which case the loop's own sensors stand in (resolved below,
    // once every field is in place).
    if ((target === "ref_superheat" || target === "ref_subcooling") && field.calculate === true) {
      const keys = target === "ref_superheat" ? ["suction", "evaporation"] : ["condensation", "liquid"];
      result[target] = {
        calculate: true,
        hot: asField(field[keys[0]]),
        cold: asField(field[keys[1]]),
        decimals: field.decimals !== undefined ? field.decimals : 1,
      };
      continue;
    }
    const auto = AUTO_ATTRIBUTES[target];
    if (auto && !field.attribute && field.entity) {
      const attribute = auto[domainOf(field.entity)];
      if (attribute) field.attribute = attribute;
    }
    result[target] = field;
  }

  // A superheat or subcooling without inputs of its own takes the loop's:
  // suction gas minus evaporating, condensing minus liquid line. Without
  // both readings there is nothing to subtract, and no readout either.
  for (const [target, keys] of [
    ["ref_superheat", ["ref_suction_temp", "ref_evaporation_temp"]],
    ["ref_subcooling", ["ref_condensation_temp", "ref_liquid_temp"]],
  ]) {
    const field = result[target];
    if (!field || field.calculate !== true) continue;
    field.hot = field.hot || result[keys[0]];
    field.cold = field.cold || result[keys[1]];
    if (!field.hot || !field.cold) delete result[target];
  }

  // Custom consumers on the energy bus: each entry keeps its own entity,
  // name and threshold rather than folding into one field.
  if (fields.includes("consumers") && Array.isArray(raw.consumers)) {
    const consumers = raw.consumers
      .map((entry) => {
        if (typeof entry === "string" && entry.includes(".")) return { entity: entry };
        if (entry && typeof entry === "object" && typeof entry.entity === "string") return entry;
        return null;
      })
      .filter(Boolean)
      .slice(0, 4);
    if (consumers.length) result.consumers = consumers;
  }

  // The rooms on a circuit (#60): every thermostat on a floor can call for
  // heat, so each keeps its own entity and name rather than folding into one
  // reading - the way the bus keeps its custom consumers. A single entity id
  // in place of the list is one room.
  if (fields.includes("rooms") && raw.rooms) {
    const entries = Array.isArray(raw.rooms) ? raw.rooms : [raw.rooms];
    const rooms = entries
      .map((entry) => {
        const field = asField(entry);
        if (!field || typeof field.entity !== "string" || !field.entity.includes(".")) return null;
        // A climate entity answers with the temperature in its attribute.
        const auto = AUTO_ATTRIBUTES.room_temp[domainOf(field.entity)];
        if (auto && !field.attribute) field.attribute = auto;
        return field;
      })
      .filter(Boolean);
    if (rooms.length) result.rooms = rooms;
  }
  return result;
}

function sectionEnabled(raw, key, preset) {
  const value = raw[key];
  if (value === false || value === null) return false;
  if (value === undefined) return preset.sections.includes(key);
  return true;
}

function normalizeConfig(raw) {
  if (!raw || typeof raw !== "object") throw new Error("Invalid configuration");
  const layout = LAYOUT_PRESETS[raw.layout] ? raw.layout : "dual";
  const preset = LAYOUT_PRESETS[layout];

  const config = {
    type: raw.type,
    title: raw.title,
    layout,
    style: styleOf(raw),
    dense: Boolean(preset.dense),
    animation: raw.animation !== false,
    flow_speed: Number.isFinite(Number(raw.flow_speed)) ? clamp(Number(raw.flow_speed), 0.1, 5) : 1,
    temperature_colors: raw.temperature_colors !== false,
    controls: raw.controls !== false,
    dim_inactive: raw.dim_inactive !== false,
    zoom: raw.zoom !== false,
    // The last 24 hours under the plant, kept in the browser while the
    // dashboard is open.
    timeline: raw.timeline === true,
    electrics: raw.electrics !== false,
    electrics_style: ["flow", "hub"].includes(raw.electrics_style) ? raw.electrics_style : "tiles",
    heatpump: normalizeSection(raw.heatpump || {}, SECTION_FIELDS.heatpump),
    pv: null,
    solar: null,
    buffer: null,
    dhw: null,
    wood_stove: null,
    cooling_buffer: null,
    circuits: [],
  };

  if (raw.heatpump && raw.heatpump.ref_circuit === false) {
    config.heatpump.ref_circuit = false;
  }
  // What makes the heat. `heatpump: { kind: boiler }` is a gas, oil or wood
  // boiler in the heat pump's place, `pellet` a pellet boiler, `district` the
  // heat exchanger of a district heating network: the unit is drawn
  // accordingly, and everything else - readouts, pipes, circuits - stays.
  if (raw.heatpump && HEAT_SOURCE_KINDS.includes(raw.heatpump.kind)) config.heatpump.kind = raw.heatpump.kind;

  for (const key of ["pv", "solar", "buffer", "dhw", "wood_stove", "cooling_buffer"]) {
    if (!sectionEnabled(raw, key, preset)) continue;
    const source = typeof raw[key] === "object" && raw[key] !== null ? raw[key] : {};
    config[key] = normalizeSection(source, SECTION_FIELDS[key]);
    if (key === "pv") {
      const threshold = Number(source.flow_threshold ?? 25);
      config.pv.flow_threshold = Number.isFinite(threshold) && threshold >= 0 ? threshold : 25;
    }
    // Where the hot water is fed from. `dhw: { source: heatpump }` is a plant
    // whose hydraulic station charges the tank through its own diverting
    // valve, ahead of the buffer - the buffer is left to the heating
    // circuits (#64). Anything else is the usual tank on the buffer's rails.
    if (key === "dhw" && source.source === "heatpump") config.dhw.source = "heatpump";
    // How the hot water is made. `dhw: { type: station }` is drinking water
    // heated on demand - a fresh-water station, or a module integrated in the
    // heat pump or the buffer (#64): the panel then draws a heat exchanger in
    // the tank's place.
    if (key === "dhw" && (source.type === "station" || source.type === "tank_in_tank")) {
      config.dhw.type = source.type;
    }
    // A combined (layered) storage: `buffer: { combined: true }` is one tank
    // whose top zone holds the hot water and whose lower zone is the heating
    // buffer (#64). The `dhw` section then describes the top zone.
    if (key === "buffer" && source.combined === true) config.buffer.combined = true;
    // A hydraulic separator stands where the buffer would and is no storage:
    // `buffer: { separator: true }` draws a slim vessel that only decouples
    // the heat pump from the circuits.
    if (key === "buffer" && source.separator === true) config.buffer.separator = true;
  }

  let circuits = raw.circuits;
  if (circuits === undefined || circuits === null) {
    circuits = [];
    for (let i = 0; i < preset.circuits; i++) {
      circuits.push({ type: i % 2 === 0 ? "radiator" : "underfloor" });
    }
  } else if (typeof circuits === "number" && Number.isFinite(circuits)) {
    // `circuits: 3` — count shorthand, alternating radiator and underfloor
    const count = clamp(Math.floor(circuits), 0, MAX_CIRCUITS);
    circuits = [];
    for (let i = 0; i < count; i++) {
      circuits.push({ type: i % 2 === 0 ? "radiator" : "underfloor" });
    }
  } else if (circuits === false) {
    circuits = [];
  } else if (!Array.isArray(circuits)) {
    circuits = [circuits];
  }
  config.circuits = circuits
    .filter((circuit) => circuit && circuit !== true)
    .slice(0, MAX_CIRCUITS)
    .map((circuit) => {
      const normalized = normalizeSection(circuit, SECTION_FIELDS.circuit);
      if (!normalized.type) normalized.type = "radiator";
      return normalized;
    });

  return config;
}

/* =========================================================================
 * Presets: a plant wired up from what its integration publishes
 * =========================================================================
 * An integration names its entities the same way on every installation,
 * except for the device name in front: `sensor.<device>_outdoor_temperature`
 * or, in German, `sensor.<gerät>_aussentemperatur`. A preset is a table of
 * what the card's fields are called there - by the end of the entity id, so
 * the device name does not matter - and `preset: idm` fills a card from
 * whatever of it the instance has. Whatever the YAML says still wins, field
 * by field, so a preset is a starting point and never a correction.
 */

/** The circuit letters an integration addresses, lower-case. */
const PRESET_CIRCUITS = "abcdefg";

/**
 * The IDM heat pump integration (Xerolux/idm-heatpump-hass), in every naming
 * it went through: the English scheme of its first days, the controller's own
 * German words, and the English ones it publishes today. A rule is
 * `domain:suffix`; an entity matches when its id is a `domain` and ends in
 * `_<suffix>`. In a suffix, `prefix` stands for the device name and `circuit`
 * for the letter of the circuit - `circuit` spelled the English scheme's way
 * (`circuit_a`), `_hk` the controller's (`hk_a`), `{circuit}` the bare letter
 * in a name of its own (`hc_d_flow_temp`, `pumpe_heizkreis_a_web`). A rule
 * whose suffix is just `prefix` names the device's own entity of that domain,
 * one with `heizkreis_{circuit}` in it a circuit's device of its own, whose
 * id names the whole entity (#74). The rules of a field are tried in turn:
 * the first that matches the instance wins.
 */
const PRESETS = {
  idm: {
    heatpump: {
      entity: ["select:system_mode", "select:systembetriebsart"],
      mode: ["select:system_mode", "select:systembetriebsart"],
      status: [
        "sensor:active_mode",
        "sensor:warmepumpen_betriebsart",
        "sensor:heat_pump_operating_mode",
      ],
      state_entity: ["binary_sensor:kompressor", "binary_sensor:verdichter_1", "binary_sensor:compressor_1"],
      power: [
        "sensor:current_heating_power",
        "sensor:leistung",
        "sensor:elektrische_leistungsaufnahme_warmepumpe",
        "sensor:heat_pump_power_consumption",
      ],
      // the controller's own reading first, then the one from the flow sensor
      thermal_power: [
        "sensor:thermische_momentanleistung",
        "sensor:current_thermal_power",
        "sensor:thermal_power_flow_sensor",
        "sensor:thermische_leistung_durchflusssensor",
      ],
      cop: [
        "sensor:calculated_cop",
        "sensor:cop",
        "sensor:jahresarbeitszahl_cop_momentan",
        "sensor:coefficient_of_performance_current",
      ],
      compressor: ["sensor:compressor_status_1"],
      flow_temp: [
        "sensor:hp_flow_temperature",
        "sensor:vorlauftemperatur_warmesenke_b125",
        "sensor:warmepumpen_vorlauftemperatur",
        "sensor:heat_pump_flow_temperature",
        "sensor:heat_sink_flow_temperature_b125",
      ],
      return_temp: [
        "sensor:hp_return_temperature",
        "sensor:rucklauftemperatur_warmesenke_b124",
        "sensor:warmepumpen_rucklauftemperatur",
        "sensor:heat_pump_return_temperature",
        "sensor:heat_sink_return_temperature_b124",
      ],
      intermediate_flow_temp: [
        "sensor:vorlauftemperatur_zwischenkreis_web",
        "sensor:intermediate_circuit_flow_temperature_web",
      ],
      intermediate_return_temp: [
        "sensor:rucklauftemperatur_zwischenkreis_web",
        "sensor:intermediate_circuit_return_temperature_web",
      ],
      outside_temp: ["sensor:outdoor_temperature", "sensor:aussentemperatur"],
      aux_heat: ["binary_sensor:zweiter_warmeerzeuger_web", "binary_sensor:second_heat_generator_web"],
      aux_heat_power: ["sensor:e_heizstab_leistung"],
      alarm: ["binary_sensor:hp_sum_alarm", "binary_sensor:summenstorung", "binary_sensor:collective_fault"],
      message: ["sensor:internal_message", "sensor:interne_meldung"],
      reason: [
        "sensor:demand_reason_web",
        "sensor:anforderungsgrund_web",
        "sensor:advisor_operation_reason",
        "sensor:advisor_anforderungsgrund",
      ],
      smart_grid: ["sensor:smart_grid_status"],
      cycles_today: [
        "sensor:analysis_heat_pump_cycles_today",
        "sensor:warmepumpentakte_heute",
        "sensor:heat_pump_cycles_today",
      ],
      defrosts_today: [
        "sensor:analysis_defrost_starts_today",
        "sensor:abtauvorgange_heute",
        "sensor:defrost_cycles_today",
      ],
      flow_rate: ["sensor:heat_sink_flow_rate_b2", "sensor:durchfluss_warmesenke_b2"],
      ref_discharge_temp: [
        "sensor:ref_discharge_temp",
        "sensor:heissgastemperatur_web",
        "sensor:hot_gas_temperature_web",
      ],
      ref_condenser_temp: [
        "sensor:ref_condenser_temp",
        "sensor:kondensator_temperatur_web",
        "sensor:condenser_temperature_web",
      ],
      ref_liquid_temp: [
        "sensor:ref_liquid_temp",
        "sensor:flussigkeitsleitung_temperatur_web",
        "sensor:liquid_line_temperature_web",
      ],
      ref_suction_temp: [
        "sensor:ref_suction_temp",
        "sensor:verdampfer_austrittstemperatur_web",
        "sensor:evaporator_outlet_temperature_web",
      ],
      ref_condenser_pressure: [
        "sensor:ref_condenser_pressure",
        "sensor:kondensator_druck_web",
        "sensor:condenser_pressure_web",
      ],
      ref_suction_pressure: [
        "sensor:ref_suction_pressure",
        "sensor:verdampfer_druck_web",
        "sensor:evaporator_pressure_web",
      ],
      ref_condensation_temp: ["sensor:condenser_temperature", "sensor:kondensationstemperatur_web"],
      ref_evaporation_temp: [
        "sensor:evaporator_temperature",
        "sensor:verdampfungstemperatur_web",
        "sensor:evaporation_temperature_web",
      ],
    },
    // the heating storage: its temperature alone - the cold storage's belongs
    // to the cooling buffer below
    buffer: {
      top: [
        "sensor:storage_tank_temperature",
        "sensor:speichersensor_s1_oben",
        "sensor:warmespeichertemperatur",
        "sensor:heat_storage_temperature",
      ],
      bottom: ["sensor:speichersensor_s4_unten"],
    },
    dhw: {
      entity: ["water_heater:prefix"],
      mode: ["water_heater:prefix"],
      status: ["sensor:active_mode", "sensor:warmepumpen_betriebsart"],
      temp: ["sensor:dhw_temp_top", "sensor:trinkwassererwarmer_oben"],
      top: ["sensor:dhw_temp_top", "sensor:trinkwassererwarmer_oben"],
      bottom: ["sensor:dhw_temp_bottom", "sensor:trinkwassererwarmer_unten"],
      target_temp: ["number:dhw_setpoint", "number:warmwasser_sollwert", "number:hot_water_setpoint"],
      circulation: [
        "binary_sensor:circulation_pump_status",
        "binary_sensor:warmwasser_zirkulationspumpe_web",
        "binary_sensor:hot_water_circulation_pump_web",
      ],
      flow_rate: ["sensor:hotwater_station_flow_web", "sensor:warmwasserstation_durchfluss_web"],
      boost: [
        "switch:demand_onetime_dhw",
        "switch:einmalige_ww_anforderung",
        "switch:one_time_hot_water_demand",
      ],
      // the changeover valve between heating and hot water (#58)
      changeover_valve: [
        "sensor:valve_heating_hotwater_web",
        "sensor:ventil_heizung_warmwasser_web",
        "sensor:valve_heat_dhw",
        "sensor:umschaltventil_heizen_warmwasser",
      ],
    },
    pv: {
      power: ["sensor:pv_surplus", "sensor:pv_uberschuss"],
    },
    // The cold storage (#74): detect its temperature and distribution pump.
    // Navigator M61 (register 1110, heating/cooling valve in Web) belongs to
    // the heating circuits, not primary storage routing. M62 (1111) is the
    // storage changeover but the integration exposes raw, unlabelled numbers;
    // its cooling polarity is not established. Do not bind either as charging.
    // The normal running/cooling feedback decides unless YAML supplies a
    // separately verified storage charging signal.
    cooling_buffer: {
      top: ["sensor:cold_storage_temperature", "sensor:kaltespeichertemperatur"],
      pump: ["sensor:isc_cold_storage_pump_m84", "sensor:isc_kaltespeicherpumpe_m84"],
    },
    // the circuits, by letter: `circuit_a` in the English scheme, `hk_a` in
    // the controller's words, `hc_d` in the integration's own - on a device
    // of the circuit's own, the id names that device as well
    circuit: {
      entity: ["climate:prefix_circuit", "climate:heizkreis_{circuit}_heizkreis_{circuit}"],
      mode: [
        "select:circuit_mode",
        "select:betriebsart_hk",
        "select:hc_{circuit}_mode",
        "select:heating_circuit_operating_mode",
        "climate:prefix_circuit",
        "climate:heizkreis_{circuit}_heizkreis_{circuit}",
      ],
      flow_temp: [
        "sensor:circuit_flow_temp",
        "sensor:vorlauftemperatur_hk",
        "sensor:heizkreis_{circuit}_hc_{circuit}_flow_temp",
        "sensor:heating_circuit_flow_temperature",
      ],
      return_temp: [
        "sensor:circuit_return_temp",
        "sensor:rucklauftemperatur_hk",
        "sensor:heizkreis_{circuit}_hc_{circuit}_return_temp",
        "sensor:heating_circuit_return_temperature",
      ],
      room_temp: [
        "sensor:circuit_room_temp",
        "sensor:raumtemperatur_hk",
        "sensor:heizkreis_{circuit}_hc_{circuit}_room_temp",
        "sensor:heating_circuit_room_temperature",
      ],
      target_temp: [
        "number:circuit_room_setpoint_heat_normal",
        "number:raumsoll_heizen_normal_hk",
        "number:hc_{circuit}_room_setpoint_heat_normal",
        "number:heating_circuit_room_setpoint_heating_normal",
      ],
      pump: [
        "binary_sensor:circuit_pump",
        "binary_sensor:heizkreispumpe_hk",
        "binary_sensor:pumpe_heizkreis_{circuit}_web",
        "binary_sensor:heizkreis_{circuit}_pumpe_heizkreis_{circuit}_web",
        "binary_sensor:heating_circuit_pump_web",
      ],
      valve: [
        "sensor:circuit_mixer",
        "sensor:mischer_hk",
        "sensor:mischer_heizkreis_{circuit}_web",
        "sensor:heizkreis_{circuit}_mischer_heizkreis_{circuit}_web",
        "sensor:heating_circuit_mixer_web",
      ],
      heat_curve_slope: [
        "number:circuit_heating_curve",
        "number:heizkurve_hk",
        "number:hc_{circuit}_heating_curve",
        "number:heating_circuit_heating_curve",
      ],
      heat_curve_offset: [
        "number:circuit_parallel_shift",
        "number:parallelverschiebung_hk",
        "number:hc_{circuit}_parallel_shift",
        "number:heating_circuit_parallel_shift",
      ],
    },
  },
};

/**
 * The entity of a rule: the one entity in the instance that is of the rule's
 * domain and ends in its suffix - or, for the rules that name the device
 * itself, the device's own entity. Where several match, the shortest id wins:
 * an integration's own entity is the plain one, a template built on it is
 * longer.
 */
function presetEntity(hass, rules, prefix, letter) {
  if (!rules || !hass || !hass.states) return undefined;
  const ids = Object.keys(hass.states);
  for (const rule of rules) {
    const at = rule.indexOf(":");
    const domain = rule.slice(0, at);
    let suffix = rule.slice(at + 1);
    if (suffix === "prefix") {
      const id = `${domain}.${prefix}`;
      if (prefix && hass.states[id]) return id;
      continue;
    }
    // A rule spells a circuit's letter the way the integration does (see
    // PRESETS): `circuit` as the English scheme's word, `_hk` as the
    // controller's, `{circuit}` as the bare letter in a name. One pass over
    // the rule, so a letter put in is not taken for a word to replace again -
    // `heating_circuit_pump_web` has the word once and means it once.
    const namesDevice = suffix.includes("prefix") || suffix.startsWith("heizkreis_{circuit}");
    suffix = suffix.replace(
      /\{circuit\}|circuit(?=_|$)|_hk(?=$|_)/g,
      (token) => (token === "{circuit}" ? letter : token === "_hk" ? `_hk_${letter}` : `circuit_${letter}`)
    );
    if (prefix) suffix = suffix.replace("prefix", prefix);
    const local = (id) => id.slice(domain.length + 1);
    // Behind the one device the preset goes by, the entity is named exactly;
    // a rule with the device name in it names the whole id after the domain.
    // Without a device to go by, any is taken - the shortest, an
    // integration's own rather than a template built on it.
    const exact = namesDevice ? suffix : prefix ? `${prefix}_${suffix}` : null;
    const hits = ids.filter((id) => {
      if (!id.startsWith(`${domain}.`)) return false;
      if (exact) return local(id) === exact;
      return local(id).endsWith(`_${suffix}`);
    });
    if (hits.length) return hits.sort((a, b) => a.length - b.length)[0];
  }
  return undefined;
}

/**
 * The device name an integration gave its entities: the part in front of a
 * few telling suffixes, counted over the instance - the most common one, so a
 * template sensor built on another name does not mislead.
 */
function presetPrefix(hass, preset) {
  const counts = new Map();
  const keys = Object.keys((hass && hass.states) || {});
  for (const [field, rules] of Object.entries(preset.heatpump || {})) {
    if (!["outside_temp", "power", "flow_temp", "cop"].includes(field)) continue;
    for (const rule of rules) {
      const [domain, suffix] = rule.split(":");
      for (const id of keys) {
        if (!id.startsWith(`${domain}.`)) continue;
        const local = id.slice(domain.length + 1);
        if (!local.endsWith(`_${suffix}`)) continue;
        const prefix = local.slice(0, local.length - suffix.length - 1);
        if (prefix) counts.set(prefix, (counts.get(prefix) || 0) + 1);
      }
    }
  }
  let best = null;
  for (const [prefix, count] of counts) {
    if (!best || count > best[1]) best = [prefix, count];
  }
  return best ? best[0] : null;
}

/**
 * What a preset finds on the instance, as a configuration: a section only
 * where at least one of its fields matched, a circuit for every letter the
 * integration addresses with something of its own.
 */
function resolvePreset(name, hass) {
  const preset = PRESETS[name];
  if (!preset || !hass || !hass.states) return null;
  const prefix = presetPrefix(hass, preset);
  const section = (rules, letter) => {
    const out = {};
    for (const [field, list] of Object.entries(rules)) {
      const entity = presetEntity(hass, list, prefix, letter);
      if (entity) out[field] = entity;
    }
    return Object.keys(out).length ? out : null;
  };
  const resolved = {};
  for (const key of ["heatpump", "buffer", "dhw", "pv", "cooling_buffer"]) {
    const found = section(preset[key]);
    // a cold storage is drawn only where its temperature is published: a valve
    // or pump alone may be the controller's for a plant that has none
    if (found && (key !== "cooling_buffer" || found.top || found.temp)) resolved[key] = found;
  }
  const circuits = [];
  for (const letter of PRESET_CIRCUITS) {
    const found = section(preset.circuit, letter);
    if (!found) continue;
    // a circuit needs something of its own beyond the mode's wording
    const own = ["pump", "flow_temp", "return_temp", "room_temp", "target_temp", "entity"].some(
      (field) => found[field]
    );
    if (!own) continue;
    found.type = "underfloor";
    found.name = `Heating circuit ${letter.toUpperCase()}`;
    circuits.push(found);
  }
  if (circuits.length) resolved.circuits = circuits;
  return resolved;
}

/** A preset's configuration under the YAML's: what the YAML says wins, field by field. */
function mergePreset(resolved, raw) {
  const merged = { ...resolved, ...raw };
  for (const key of ["heatpump", "buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
    if (resolved[key] && raw[key] && typeof raw[key] === "object") {
      merged[key] = { ...resolved[key], ...raw[key] };
    }
  }
  return merged;
}

/* =========================================================================
 * Diagnostic report
 * =========================================================================
 * What a report needs to see a card the way its user does: the card's version
 * and layout, every field with the entity it reads and what that entity says
 * right now, and what is missing or unavailable. Entity ids only - no names,
 * no history, no tokens - so it can be pasted into an issue as it is.
 */
function buildDiagnosticReport(config, hass, extra) {
  const lines = [];
  const states = (hass && hass.states) || {};
  const version = (hass && hass.config && hass.config.version) || "unknown";
  const more = extra || {};
  lines.push(`heatpump-flow-card v${CARD_VERSION} - diagnostic report`);
  lines.push(`Home Assistant ${version}; language ${more.language || "unknown"}`);
  lines.push(`Layout: ${config.layout}${more.viewBox ? `, drawing ${more.viewBox}` : ""}`);
  lines.push(
    `Sections: ${["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"].map((key) => `${key} ${config[key] ? "on" : "off"}`).join(", ")}; circuits ${config.circuits.length}`
  );
  if (config.dhw) {
    const valve = config.dhw.changeover_valve && config.dhw.changeover_valve.entity;
    lines.push(
      `Hot water: source ${config.dhw.source || "buffer"}, type ${config.dhw.type || "tank"}; changeover valve ${valve || "none"}`
    );
  }
  if (config.buffer && config.buffer.combined) lines.push("Buffer: a combined storage");
  if (config.buffer && config.buffer.separator) lines.push("Buffer: a hydraulic separator");
  if (config.cooling_buffer) lines.push("Cooling buffer: a second tank beside the storage");
  lines.push(`Timeline: ${config.timeline ? "on" : "off"}`);
  const sourceKind = heatSourceKind(config);
  lines.push(
    `Heat source: ${sourceKind === "pellet" ? "pellet boiler" : sourceKind === "district" ? "district heating" : sourceKind}`
  );
  const describe = (field) => {
    if (!field) return null;
    const entity = typeof field === "string" ? field : field.entity;
    if (!entity) return `(${Object.keys(field).join(", ")})`;
    const st = states[entity];
    if (!st) return `${entity} (not found)`;
    if (st.state === "unavailable" || st.state === "unknown") return `${entity} (${st.state})`;
    const unit = st.attributes && st.attributes.unit_of_measurement ? ` ${st.attributes.unit_of_measurement}` : "";
    return `${entity} (${st.state}${unit})`;
  };
  const problems = [];
  // what a section says in words rather than in entities
  const words = new Set([
    "name", "type", "source", "combined", "separator", "fan", "ref_circuit",
    "power_threshold", "tap_action", "hold_action",
  ]);
  const list = (title, section) => {
    lines.push(`${title}:`);
    for (const [field, value] of Object.entries(section)) {
      if (words.has(field)) continue;
      if (typeof value !== "string" && !(value && typeof value === "object" && value.entity)) continue;
      const text = describe(value);
      if (/not found|unavailable|unknown/.test(text || "")) problems.push(`${title}.${field}: ${text}`);
      lines.push(`  ${field}: ${text}`);
    }
  };
  for (const key of ["heatpump", "buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
    if (config[key]) list(key, config[key]);
  }
  config.circuits.forEach((circuit, index) => {
    list(`circuit ${index + 1} (${circuit.type || "radiator"}${circuit.name ? `, ${circuit.name}` : ""})`, circuit);
  });
  lines.push(problems.length ? `Problems (${problems.length}):` : "Problems: none");
  for (const problem of problems) lines.push(`  - ${problem}`);
  lines.push(`Browser: ${more.userAgent || "unknown"}`);
  return lines.join("\n");
}


const WATCHED_ATTRIBUTES = [
  "unit_of_measurement",
  "friendly_name",
  "temperature",
  "current_temperature",
  "target_temp_step",
  "min_temp",
  "max_temp",
  "min",
  "max",
  "step",
  "hvac_action",
  "hvac_modes",
  "operation_mode",
  "operation_list",
  "options",
  "supported_features",
];

/**
 * Every entity a field (or a calculated field) reads, and every attribute it
 * reads by name.
 */
function collectField(field, entities, attributes) {
  if (!field) return;
  if (typeof field === "string") {
    if (field.includes(".")) entities.add(field);
    return;
  }
  if (Array.isArray(field)) {
    for (const entry of field) collectField(entry, entities, attributes);
    return;
  }
  if (typeof field !== "object") return;
  if (typeof field.entity === "string") {
    entities.add(field.entity);
    // An attribute a readout is fed by is part of what the card reads. It has
    // to reach the signature, or the value stays as it was when the card drew.
    if (field.attribute && typeof field.attribute === "string") {
      if (!attributes.has(field.entity)) attributes.set(field.entity, new Set());
      attributes.get(field.entity).add(field.attribute);
    }
  }
  if (Array.isArray(field.entities)) {
    for (const entity of field.entities) {
      if (typeof entity === "string") entities.add(entity);
    }
  }
  // A calculated COP divides two meters, a calculated thermal output
  // multiplies two values, a superheat or subcooling subtracts one
  // temperature from another - all name their inputs under other keys.
  if (field.calculate === true) {
    for (const input of [field.thermal_power, field.heat_output, field.power, field.cop, field.hot, field.cold]) {
      collectField(input, entities, attributes);
    }
  }
  // A seasonal performance factor names its two energy counters.
  if (field.thermal !== undefined || field.electric !== undefined) {
    collectField(field.thermal, entities, attributes);
    collectField(field.electric, entities, attributes);
  }
}

/**
 * Text into the clipboard; true once it got there. The browser's own API needs
 * a secure context and the page's focus, so a dashboard opened over plain
 * http - or from a dialog the browser does not trust - falls back to a hidden
 * field, the way pages copied before that API existed.
 */
async function copyText(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    // not granted: the field below may still be allowed to
  }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.top = "0";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return Boolean(copied);
  } catch (err) {
    return false;
  }
}

/* =========================================================================
 * Change detection
 * =========================================================================
 * A busy dashboard pushes a fresh hass object onto every card whenever *any*
 * entity on the instance changes. Redrawing the whole scheme for that is
 * wasted work, so the card remembers which entities it reads and compares a
 * cheap signature over them: only a change in a state, in one of the
 * attributes that shape the drawing or the controls, or in an attribute a
 * field was pointed at triggers an update pass.
 */
/**
 * What the card reads of its configuration: every entity, and per entity the
 * attributes fields were pointed at by name.
 */
function collectWatched(config) {
  const entities = new Set();
  const attributes = new Map();
  const sections = [
    config.heatpump,
    config.pv,
    config.solar,
    config.buffer,
    config.dhw,
    config.wood_stove,
    config.cooling_buffer,
    ...config.circuits,
  ];
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    for (const key of Object.keys(section)) {
      collectField(section[key], entities, attributes);
    }
  }
  return { entities, attributes };
}

/**
 * What the card sees of its entities, folded into one comparable string: each
 * state, the attributes that shape the drawing or the controls, and the
 * attributes a field reads by name.
 */
function entitySignature(hass, watched) {
  let signature = "";
  const states = hass && hass.states ? hass.states : {};
  const entities = watched instanceof Set ? watched : watched.entities;
  const attributes = watched instanceof Set ? null : watched.attributes;
  for (const entityId of entities) {
    const st = states[entityId];
    if (!st) {
      signature += `${entityId}=?;`;
      continue;
    }
    signature += `${entityId}=${st.state}`;
    const attrs = st.attributes;
    if (attrs) {
      for (const attr of WATCHED_ATTRIBUTES) {
        const value = attrs[attr];
        if (value !== undefined) signature += `|${attr}=${String(value)}`;
      }
      const named = attributes ? attributes.get(entityId) : null;
      if (named) {
        for (const attr of named) {
          if (WATCHED_ATTRIBUTES.includes(attr)) continue;
          const value = attrs[attr];
          if (value !== undefined) signature += `|${attr}=${String(value)}`;
        }
      }
    }
    signature += ";";
  }
  return signature;
}

/* =========================================================================
 * Scene / layout
 * ========================================================================= */

const GEOMETRY = {
  pad: 14,
  hp: { w: 200, h: 190 },
  ws: { w: 200, h: 120 },
  pv: { w: 170, h: 118 },
  solar: { w: 170, h: 122 },
  buffer: { w: 126, min: 250, max: 330 },
  sourceGap: 74,
  hpGap: 110,
  hpGapWithWoodStove: 150,
  railGap: 92,
  gapY: 16,
};

/**
 * A plant with a hydraulic separation - a heat exchanger between the heat
 * pump and the heating circuit, the way iDM and others build it - has two
 * circuits where the drawing has one pair of pipes. The intermediate pair
 * (`intermediate_flow_temp` / `intermediate_return_temp`) then belongs to the
 * heat pump's own pipes, and `flow_temp` / `return_temp` to what leaves the
 * tank for the circuits, so the two circuits' temperatures can be read off
 * next to each other (#44). Without a tank the drawing has one circuit only,
 * and the intermediate readings have nowhere of their own to sit.
 */
function intermediateSplit(config) {
  const heatpump = config.heatpump || {};
  return {
    flow: Boolean(config.buffer) && Boolean(heatpump.intermediate_flow_temp),
    return: Boolean(config.buffer) && Boolean(heatpump.intermediate_return_temp),
  };
}

/**
 * Hot water the heat pump charges itself, ahead of the buffer tank: the way
 * a hydraulic station with a diverting valve builds it - the tank on the
 * heat pump's own pair of pipes, the buffer left to the heating circuits
 * (#64). The hot water then hangs off the heat pump's pipes rather than the
 * buffer's distributor, each scene in its own way. Without a buffer every
 * consumer hangs off the heat pump anyway, so nothing changes.
 */
function dhwFromHeatpump(config) {
  return Boolean(config.buffer) && Boolean(config.dhw) && config.dhw.source === "heatpump";
}

/**
 * How far below the hot water's return lane the buffer tank begins in the
 * wide scene when the tank is charged from the heat pump: the lane runs over
 * the tank and has to clear its title.
 */
const DHW_LANE_GAP = 14;

/**
 * A hydraulic separator in the buffer's place: a slim vessel that decouples
 * the heat pump's loop from the heating circuits and stores nothing. It has
 * no layers and no charge, only the heat pump's flow at its top and its
 * return at its bottom; a combined storage wins where both are said.
 */
function separatorTank(config) {
  return Boolean(config.buffer) && config.buffer.separator === true && !config.buffer.combined;
}

/** How slim a hydraulic separator is drawn, in the buffer's column. */
const SEPARATOR_WIDTH = 44;

/**
 * A combined (layered) storage: one tank whose top zone holds the hot water
 * and whose lower zone is the heating buffer (#64). The `dhw` section then
 * describes the top zone - its sensors, its target, its controls - and the
 * hot-water panel draws a tap instead of a tank, on a pipe from the zone. A
 * fresh-water station on the storage keeps its exchanger in the panel and
 * takes its heat from the zone. It takes both the buffer and the hot water;
 * `dhw.source` has nothing to decide here, the hot water is in the tank.
 */
function combinedStorage(config) {
  return Boolean(config.buffer) && config.buffer.combined === true && Boolean(config.dhw);
}

/**
 * How tall a combined storage is drawn: never below 330 units, so that both
 * zones have room for their pills, and 400 where the hot-water zone carries
 * three layer sensors. Above that it may follow a taller heat pump.
 */
function combinedTankHeight(config) {
  const dhw = config.dhw || {};
  const layers = ["top", "middle", "bottom"].filter((key) => dhw[key]).length;
  return layers >= 3 ? 400 : 330;
}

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
 * is left to. A `charging` valve that words its position - "Kühlen", "Cooling",
 * "Heizen" - names the side it routes to, as the hot water's changeover valve
 * does; a binary one just says on or off. A cooling request with the heat pump
 * standing still moves nothing; without any cooling signal the path stays
 * inactive for good.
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
      const side = modeCategory(hass, cfg.charging);
      const cooling = side ? side === "cool" : isActive(hass, cfg.charging);
      return cooling && (!signalled || running(hass));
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

/**
 * The layers of a zone of a combined storage, as its pills: the sensors the
 * section names or - where none is and `fallback` says so - the hot water's
 * one temperature. A heating zone without sensors keeps the buffer's rule of
 * three empty pills.
 */
function zoneLayers(cfg, texts, keys, fallback) {
  const named = keys.filter((key) => cfg[key]);
  if (named.length) return named.map((key) => ({ label: texts[key], field: cfg[key], pill: true }));
  if (fallback) return [{ label: texts.dhw, field: fallback, pill: true }];
  return keys.map((key) => ({ label: texts[key], field: undefined, pill: true }));
}

/**
 * The two zones of a combined storage in the scene's coordinates: the hot
 * water on top, the heating water below, and the line between them. The
 * tank's box is the one the tank is drawn in; its title takes the band above.
 */
function combinedZones(box, titleHeight) {
  const top = box.y + titleHeight;
  const h = box.h - titleHeight;
  const splitY = top + h * COMBINED_SHARE;
  return {
    top: { x: box.x, y: top, w: box.w, h: splitY - top },
    bottom: { x: box.x, y: splitY, w: box.w, h: top + h - splitY },
    splitY,
  };
}

/** A configured valve identifies a combined storage with two charging ports. */
function routedCombinedStorage(config) {
  return combinedStorage(config) && Boolean(config.dhw.changeover_valve && config.dhw.changeover_valve.entity);
}

/**
 * The two primary supply branches of a stratified combined storage (#81).
 * The common inlet goes to a three-way valve; one branch enters each zone.
 * A distinct feed lane prevents overlap with the separate cooling branch
 * even if the heat pump's port is above both storage ports. The return is
 * unchanged: the card does not invent a second return or a different sensor.
 */
function drawCombinedSupply(scene, { startX, startY, mid, tankX, upperY, lowerY, field, active, part, valveOffset = 40 }) {
  const branchX = mid + valveOffset;
  const feedX = mid + 12;
  const junctionY = clamp(startY, upperY + 20, lowerY - 20);
  const valve = scene.config.dhw.changeover_valve;
  const route = (hass) => {
    if (!active(hass) || heatPumpMode(hass, scene.config.heatpump) === "defrost") return null;
    return routedValveOnHotWater(scene, hass, valve);
  };
  const points = [[startX, startY], [feedX, startY]];
  if (junctionY !== startY) points.push([feedX, junctionY]);
  points.push([branchX, junctionY]);
  drawPipe(scene, { points, role: "flow", part, from: field, to: field, active });
  drawPipe(scene, {
    points: [[branchX, junctionY], [branchX, upperY], [tankX, upperY]],
    role: "flow", part: "flow-hp-dhw-zone",
    from: field, to: scene.config.dhw.top || scene.config.dhw.temp,
    active: (hass) => route(hass) === true,
  });
  drawPipe(scene, {
    points: [[branchX, junctionY], [branchX, lowerY], [tankX, lowerY]],
    role: "flow", part: "flow-hp-heating-zone",
    from: field, to: scene.config.buffer.top,
    active: (hass) => route(hass) === false,
  });
  drawDiverterValve(scene, branchX, junctionY, valve, { split: true, route });
}

/**
 * The temperature pills on a heat pump's pipes. `unit` is where its own flow
 * and return leave the cabinet, `tank` the side the heating circuit draws
 * from; without an intermediate circuit every pill sits on the unit.
 */
function drawHeatPumpTemperatures(scene, config, unit, tank) {
  const heatpump = config.heatpump;
  const texts = textsFor(scene.hass());
  const split = intermediateSplit(config);
  if (split.flow) {
    drawBadge(scene, unit.x, unit.flowY - 16, heatpump.intermediate_flow_temp, {
      label: `${texts.intermediate} – ${texts.flow}`,
    });
  }
  if (split.return) {
    drawBadge(scene, unit.x, unit.returnY + 17, heatpump.intermediate_return_temp, {
      label: `${texts.intermediate} – ${texts.ret}`,
    });
  }
  if (heatpump.flow_temp) {
    const spot = split.flow ? tank : unit;
    drawBadge(scene, spot.x, spot.flowY - 16, heatpump.flow_temp, { label: texts.flow });
  }
  if (heatpump.return_temp) {
    const spot = split.return ? tank : unit;
    drawBadge(scene, spot.x, spot.returnY + 17, heatpump.return_temp, { label: texts.ret });
  }
  if (heatpump.flow_rate) {
    drawBadge(scene, unit.x, unit.flowY + 17, heatpump.flow_rate, { label: texts.flow_rate });
  }
}

/**
 * One side of a distribution spine, drawn stretch by stretch: from the
 * source's level to the nearest branch, and from every branch to the next.
 * A stretch carries water only while a consumer *beyond* it draws. Drawn as
 * one path instead, the rail animated all the way up to a consumer that was
 * switched off, as long as anything else on that side ran (#42).
 * `items` are that side's consumers, nearest to the source first; `at` gives
 * the branch's y; `from` and `to` colour a stretch by the nearest consumer
 * beyond it.
 */
function drawSpine(scene, options) {
  if (options.entries) return drawManifold(scene, options);
  const { x, sourceY, role, part, segment, at, from, to } = options;
  const running = (items) => (hass) => items.some((item) => item.running(hass));
  let startY = sourceY;
  options.items.forEach((item, index) => {
    const endY = at(item);
    // A branch level with the source connection needs no rail above the trunk.
    if (Math.abs(endY - startY) >= 1) {
      const beyond = options.items.slice(index);
      drawPipe(scene, {
        // Flow leaves the source; returns travel back towards it.
        points: role === "return" ? [[x, endY], [x, startY]] : [[x, startY], [x, endY]],
        role,
        part,
        segment,
        from: from(beyond[0]),
        to: to ? to(beyond[0]) : undefined,
        active: running(beyond),
      });
    }
    startY = endY;
  });
}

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
    items
      .map((item) => ({ item, way: way(item, hass) }))
      .filter(({ way }) => way && way.lo <= lo + 0.5 && way.hi >= hi - 0.5);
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
      points: [
        [x, lo],
        [x, hi],
      ],
      role,
      part,
      segment,
      from: (hass) => {
        const one = nearest(hass);
        return one ? from(one.item, hass) : null;
      },
      to: to
        ? (hass) => {
            const one = nearest(hass);
            return one ? to(one.item, hass) : undefined;
          }
        : undefined,
      active: (hass) => crossing(hass).some(({ item }) => item.running(hass)),
      // Water runs from the source to the sink: an entry for a flow, the
      // consumer for a return. The path is drawn top to bottom.
      reverse: (hass) => {
        const one = firstRunning(hass);
        return one ? (role === "return" ? one.way.end > one.way.entryY : one.way.entryY > one.way.end) : false;
      },
    });
  }
}

/**
 * What a consumer hands back: its return temperature, or its flow's. A hot
 * water tank has neither - it hands back what its heat exchanger leaves
 * behind, closest to the tank's own temperature. Without any of them the
 * answer stays null, and the pipe keeps the return blue (#48).
 */
function returnOf(item) {
  return item ? item.cfg.return_temp || item.cfg.flow_temp || item.cfg.temp : null;
}

/**
 * The narrow scene: the plant in one column, for dashboard columns half a
 * phone wide. The heat pump and its tank sit side by side at the top, the
 * consumers stack below at full width, and the distribution rails run down
 * the right edge. Photovoltaics, solar thermal and a wood stove keep their
 * horizontal claims - a narrow card that configures them falls back to the
 * wide scene rather than squeezing them.
 *
 * Hot water charged by the heat pump itself does not stack with the
 * consumers - a full-width panel would swallow any pipe that tried to reach
 * its edge - but sits above the plant, on the two pipes that rise from the
 * heat pump's channel into its bottom edge (#64). The hot water of a combined
 * storage sits there too, on the one pipe that rises from the tank's top zone.
 */
function buildNarrowScene(card, config) {
  const G = GEOMETRY;
  // The same height in every layout: a dense one keeps its narrower width,
  // but a pump never sits on the values. A hot-water circulation pump takes
  // a row of its own below the tank (#49).
  const hpHeight =
    G.hp.h +
    (config.heatpump.aux_heat || config.heatpump.aux_heat_power ? 42 : 0) +
    Math.max(0, heatPumpReadoutCount(config.heatpump) - 3) * 38 +
    refCircuitHeight(config.heatpump);
  // Keep the valve clear of the narrow layout's primary temperature and
  // flow-rate badges, which extend from the heat-pump ports.
  const tankGap = 64 + (routedCombinedStorage(config) ? 66 : 0);
  const bufX = config.buffer ? G.pad + G.hp.w + tankGap : null;
  const flowRailX = (config.buffer ? bufX + G.buffer.w : G.pad + G.hp.w) + 34;
  const consumerW = flowRailX - 12 - G.pad;
  // Without a buffer the one column is too narrow for stratification pills; a
  // buffer widens it past that mark, and three pills need the taller tank. A
  // combined storage keeps its layers in the tank: the panel has no tank to
  // grow (#64).
  const combined = combinedStorage(config);
  const dhwHeight = dhwPanelHeight(config.dhw, consumerW >= DHW_PILL_WIDTH && !combined);
  const directDhw = dhwFromHeatpump(config);
  // Hot water that belongs above the plant: charged by the heat pump itself,
  // or kept in a combined storage's top zone - a full-width panel would
  // swallow any pipe that tried to reach its edge, so it takes the strip
  // above the plant either way and the row moves down by the panel and a gap.
  const dhwAbove = directDhw || combined;
  const rowTop = G.pad + (dhwAbove ? dhwHeight + G.gapY : 0);

  // Top row: the heat pump, its tank close enough for the pipes' badges. A
  // combined storage is the taller of the two and stands a little lower, so
  // that it is centred in the row beside the heat pump.
  const combinedMin = combinedTankHeight(config);
  const cooling = coolingBuffer(config);
  const bufH = config.buffer
    ? combined
      ? Math.min(Math.max(hpHeight - 4, combinedMin), Math.max(400, hpHeight - 4))
      : Math.min(hpHeight - 4, G.buffer.max)
    : 0;
  // Two tanks in the column (#74): the cooling buffer as tall as the storage,
  // and at least tall enough for the heat pump's panel to fit the stack.
  const coldMin = Math.max(COOLING_MIN, hpHeight - 178);
  const coldH = cooling ? Math.max(bufH, coldMin) : 0;
  const stackH = bufH + (cooling ? G.gapY + coldH : 0);
  const topH = Math.max(hpHeight, stackH);
  const hpX = G.pad;
  const rowCentre = rowTop + Math.max(0, (topH - hpHeight) / 2);
  const bufY = cooling
    ? rowTop + 2 + Math.max(0, (topH - stackH) / 2)
    : combined
      ? rowTop + 2 + Math.max(0, (topH - bufH) / 2)
      : rowCentre + 2;
  // The heat pump on the span of both tanks, lowered if need be so that its
  // return port sits below the storage's: the hot return then reaches the port
  // from above and the cold one from below (#74).
  const hpY = cooling ? Math.max(rowCentre, bufY + bufH - 56 + 12 - 130) : rowCentre;
  const coldY = cooling ? bufY + bufH + G.gapY : null;
  // A hydraulic separator is a slim vessel in the buffer's column: whatever
  // connects to the tank connects to its edges, the column keeps its width.
  const separator = separatorTank(config);
  const tankW = separator ? SEPARATOR_WIDTH : G.buffer.w;
  const tankX = config.buffer ? bufX + (G.buffer.w - tankW) / 2 : null;
  const tankRight = config.buffer ? tankX + tankW : null;
  const returnRailX = flowRailX + 30;
  const width = returnRailX + G.pad + 4;

  const consumers = [];
  if (config.dhw) consumers.push({ kind: "dhw", cfg: config.dhw, h: dhwHeight });
  config.circuits.forEach((circuit, index) =>
    consumers.push({
      kind: "circuit",
      cfg: circuit,
      h: circuitHeight(circuit, consumerW),
      number: index + 1,
    })
  );

  // Hot water charged by the heat pump itself hangs off its pipes, not off
  // the distributor: the rails and everything that animates with them look
  // at the circuits alone. Here it does not stack with the consumers at all -
  // its panel would swallow the pipes that feed it - but sits above the
  // plant, on the two pipes that rise from the heat pump's channel into it.
  const stack = dhwAbove ? consumers.filter((item) => item.kind !== "dhw") : consumers;
  const dhwY = dhwAbove ? G.pad : null;

  // The status strip wraps inside the consumers' width - the rails run down
  // the right of it - and the column makes room for every row it needs.
  const statusRows = statusStripRows(config.heatpump, textsFor(card._hass), consumerW);

  let cursorY = rowTop + topH + (statusRows ? statusRows * 32 + 4 : G.gapY);
  const electrics = hasElectrics(config) ? electricNodes(config) : [];
  const showElectrics = electrics.length > 1;
  const electricsHeight = busHeight(config, electrics);

  const timelineH = config.timeline ? TIMELINE_HEIGHT + 4 : 0;
  const height =
    stack.reduce((sum, item) => sum + item.h + G.gapY, 0) +
    cursorY +
    timelineH +
    (showElectrics ? electricsHeight : 0);

  // ---- scene scaffolding ----------------------------------------------
  const svg = svgEl("svg", {
    viewBox: `0 0 ${Math.round(width)} ${Math.round(height)}`,
    preserveAspectRatio: "xMidYMid meet",
    class: "hpfc-svg",
    role: config.controls === false ? "img" : "group",
  });
  const defs = svgEl("defs");
  const pipeLayer = svgEl("g", { class: "hpfc-pipes" });
  const nodeLayer = svgEl("g", { class: "hpfc-nodes" });
  svg.appendChild(defs);
  svg.appendChild(pipeLayer);
  svg.appendChild(nodeLayer);

  const scene = {
    card,
    config,
    svg,
    defs,
    pipeLayer,
    root: nodeLayer,
    updaters: [],
    flags: {},
    hass: () => card._hass,
    spark: new Map(),
    stats: new Map(),
    add(fn) {
      this.updaters.push(fn);
    },
  };

  if (statusRows) {
    drawStatusStrip(
      scene,
      { x: G.pad, y: rowTop + topH + 4, w: consumerW, h: 24 },
      config.heatpump,
      { rows: statusRows }
    );
  }

  // ---- nodes ------------------------------------------------------------
  // Hot water above the plant (#64): charged by the heat pump, on the two
  // pipes that rise from its channel into the panel's bottom edge; or kept
  // in a combined storage, on the one pipe that rises from the tank's zone.
  let directDhwRunning = null;
  if (dhwAbove) {
    const box = { x: G.pad, y: dhwY, w: consumerW, h: dhwHeight };
    // the flow badge sits inside the hot-water panel here, at its right edge
    const drawn = drawDhw(scene, box, config.dhw, { flowBadgeInside: true, combined });
    drawn.group.setAttribute("data-part", "dhw");
    directDhwRunning = drawn.running;
    if (config.dhw.flow_rate && config.dhw.flow_rate.entity) {
      const flowBadge = drawBadge(scene, box.x + box.w - 46, box.y + 57, config.dhw.flow_rate, {
        label: textsFor(scene.hass()).flow_rate,
        rightEdge: box.x + box.w - 8,
      });
      flowBadge.setAttribute("data-part", "dhw-flow");
      const deadband =
        config.dhw.flow_rate.threshold !== undefined ? config.dhw.flow_rate.threshold : 0.5;
      scene.add(() => {
        const value = numberValue(scene.hass(), config.dhw.flow_rate);
        flowBadge.classList.toggle("hpfc-flowing", value !== null && value > deadband);
      });
    }
  }

  const heatpump = drawHeatPump(scene, { x: hpX, y: hpY, w: G.hp.w, h: hpHeight }, config.heatpump);
  scene.flags.heatpumpRunning = heatpump.running;
  scene.flags.heatpumpCooling = heatpump.cooling;
  scene.flags.heatingPaused = (hass) =>
    routedValveOnHotWater(scene, hass, config.dhw && config.dhw.changeover_valve) === true;

  // A changeover valve says where the heat pump's water goes (#58). With the
  // hot water ahead of the buffer it decides the buffer's feed as well:
  // routed to hot water, the water takes the tank's own lanes and none of it
  // reaches the buffer (#64). Without a valve the pipes follow the heat pump.
  const feedsBuffer = directDhw
    ? (hass) => heatpump.running(hass) && !(scene.flags.heatingPaused && scene.flags.heatingPaused(hass))
    : routedCombinedStorage(config)
      ? (hass) => heatpump.running(hass) && !["idle", "off"].includes(heatPumpMode(hass, config.heatpump))
      : heatpump.running;
  // With a cooling buffer the heat pump's water goes to one tank or the
  // other (#74): the storage while it heats, the cooling buffer while it cools.
  const chargesCold = cooling ? coolingCharge(scene, config.cooling_buffer) : null;
  const feedsHeating = (hass) => feedsBuffer(hass) && !(chargesCold && chargesCold(hass));

  if (config.buffer) {
    const texts = textsFor(scene.hass());
    const keys = ["top", "middle", "bottom"];
    const configured = keys.filter((key) => config.buffer[key]);
    const used = configured.length ? configured : keys;
    const zones = combined
      ? [
          {
            label: config.dhw.name || texts.dhw,
            layers: zoneLayers(config.dhw, texts, keys, config.dhw.temp),
            share: COMBINED_SHARE,
            innerTank: config.dhw.type === "tank_in_tank",
            heater: config.dhw.heater,
            heaterPower: config.dhw.heater_power,
            heaterTemp: config.dhw.heater_temp,
            heaterMode: config.dhw.heater_mode,
            heaterLabel: texts.heater,
          },
          {
            label: texts.heating_zone,
            layers: zoneLayers(config.buffer, texts, keys),
            heater: config.buffer.heater,
            heaterPower: config.buffer.heater_power,
            heaterTemp: config.buffer.heater_temp,
            heaterMode: config.buffer.heater_mode,
            heaterLabel: texts.heater,
          },
        ]
      : undefined;
    drawTank(scene, { x: tankX, y: bufY, w: tankW, h: bufH }, config.buffer, {
      zones,
      heater: separator ? undefined : config.buffer.heater,
      heaterPower: separator ? undefined : config.buffer.heater_power,
      heaterTemp: separator ? undefined : config.buffer.heater_temp,
      heaterMode: separator ? undefined : config.buffer.heater_mode,
      heaterLabel: texts.heater,
      radius: separator ? 20 : undefined,
      title: combined
        ? config.buffer.name || texts.combined
        : separator
          ? config.buffer.name || texts.separator
          : config.buffer.name || texts.buffer,
      // a centred title may reach a little past the narrow tank - unless the
      // pipe from a combined storage's zone rises right beside it
      titleWidth: combined ? G.buffer.w + 4 : G.buffer.w + 24,
      subtitle:
        !separator && config.buffer.charge
          ? { label: texts.charge, field: config.buffer.charge }
          : null,
      coil: false,
      // a separator stores nothing and never shimmer
      charging: separator ? undefined : feedsHeating,
      entity: config.buffer.entity,
      tap_action: config.buffer.tap_action,
      // its water is the heat pump's: the flow comes in at the top, the
      // return leaves at the bottom - and neither is a layer to read
      layers: separator
        ? [
            { field: config.heatpump.intermediate_flow_temp || config.heatpump.flow_temp, pill: false },
            { field: config.heatpump.intermediate_return_temp || config.heatpump.return_temp, pill: false },
          ]
        : used.map((key) => ({ label: texts[key], field: config.buffer[key] })),
    });
  }

  // The cooling buffer under the storage (#74), the same tank as in the wide
  // scene: its layers as pills, or its one reading, and the shimmer while the
  // heat pump charges it - its bubbles sinking, for cold settles.
  if (cooling) {
    const coldCfg = config.cooling_buffer;
    const texts = textsFor(scene.hass());
    const keys = ["top", "middle", "bottom"];
    const named = keys.filter((key) => coldCfg[key]);
    const coldLayers = named.length
      ? named.map((key) => ({ label: texts[key], field: coldCfg[key] }))
      : coldCfg.temp
        ? [{ label: texts.temp, field: coldCfg.temp }]
        : keys.map((key) => ({ label: texts[key], field: undefined }));
    const drawn = drawTank(scene, { x: bufX, y: coldY, w: G.buffer.w, h: coldH }, coldCfg, {
      title: coldCfg.name || texts.cooling_buffer,
      // the title keeps to the tank: the heat pump's return badge sits in the
      // strip beside the lower tank, a long name must not reach into it
      titleWidth: G.buffer.w,
      layers: coldLayers,
      cold: true,
      charging: chargesCold,
      entity: coldCfg.entity,
      tap_action: coldCfg.tap_action,
    });
    drawn.group.setAttribute("data-part", "cooling-buffer");
    scene.add(() => drawn.group.classList.toggle("hpfc-cooling", chargesCold(scene.hass())));
  }

  stack.forEach((item) => {
    const box = { x: G.pad, y: cursorY, w: consumerW, h: item.h };
    // the flow badge sits inside the hot-water panel here, at its right edge
    const drawn =
      item.kind === "dhw"
        ? drawDhw(scene, box, item.cfg, { flowBadgeInside: true })
        : drawCircuit(scene, box, item.cfg);
    drawn.group.setAttribute("data-part", item.kind === "dhw" ? "dhw" : `circuit-${item.number}`);
    item.running = drawn.running;
    // Which tank a consumer draws from (#74), decided per update - the cooling
    // buffer while a circuit draws cold, the heating storage otherwise.
    item.drawsCold =
      cooling && item.kind === "circuit"
        ? circuitDrawsCold(scene, item.cfg, drawn.running, drawn.cooling, config.cooling_buffer)
        : () => false;
    item.flowSource = (hass) =>
      item.drawsCold(hass) ? coldTopOf(config.cooling_buffer) : config.buffer ? config.buffer.top : config.heatpump.flow_temp;
    item.returnSink = (hass) =>
      item.drawsCold(hass)
        ? coldBottomOf(config.cooling_buffer)
        : config.buffer
          ? config.buffer.bottom
          : config.heatpump.return_temp;
    item.y = cursorY;
    item.inletY = item.y + 40;
    item.outletY = item.y + item.h - 30;
    cursorY += item.h + G.gapY;
  });

  // The last 24 hours close the column, under the consumers.
  if (config.timeline) {
    drawTimeline(scene, { x: G.pad, y: cursorY - G.gapY + 6, w: consumerW, h: TIMELINE_HEIGHT }, config);
    cursorY += timelineH;
  }

  // ---- pipes ------------------------------------------------------------
  const hpRight = hpX + G.hp.w;
  const hpFlowY = hpY + 66;
  const hpReturnY = hpY + 130;
  const anyConsumer = (hass) => stack.some((item) => item.running && item.running(hass));
  const bufferFlowY = config.buffer ? bufY + 56 : hpFlowY;
  const bufferReturnY = config.buffer ? bufY + bufH - 56 : hpReturnY;
  // The heating circuits of a combined storage draw from its heating zone.
  const zones = combined
    ? combinedZones({ x: tankX, y: bufY, w: tankW, h: bufH }, config.buffer.charge ? 44 : 26)
    : null;
  const railFlowY = zones ? Math.max(bufferFlowY, zones.splitY + 24) : bufferFlowY;
  const mid = hpRight + 30;
  const split = intermediateSplit(config);
  const coldFlowY = cooling ? coldY + 56 : null;
  const coldReturnY = cooling ? coldY + coldH - 56 : null;
  const hpFlowField = split.flow ? config.heatpump.intermediate_flow_temp : config.heatpump.flow_temp;
  const hpReturnField = split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp;

  if (config.buffer && cooling) {
    // The same split as in the wide scene (#74): stubs that move while either
    // tank is charged, and the branches leaving them at the heat pump's ports.
    drawPipe(scene, {
      points: [
        [hpRight, hpFlowY],
        [mid, hpFlowY],
      ],
      role: "flow",
      part: "flow-hp",
      from: hpFlowField,
      to: hpFlowField,
      active: feedsBuffer,
    });
    drawPipe(scene, {
      points: [
        [mid + 26, hpReturnY],
        [hpRight, hpReturnY],
      ],
      role: "return",
      part: "return-hp",
      from: hpReturnField,
      to: hpReturnField,
      active: feedsBuffer,
    });
    if (routedCombinedStorage(config)) {
      drawCombinedSupply(scene, { startX: mid, startY: hpFlowY, mid, tankX,
        upperY: bufferFlowY, lowerY: railFlowY, field: hpFlowField, active: feedsHeating, part: "flow-hp-hot", valveOffset: 64 });
    } else {
      drawPipe(scene, {
        points: [
          [mid, hpFlowY],
          [mid, bufferFlowY],
          [tankX, bufferFlowY],
        ],
        role: "flow",
        part: "flow-hp-hot",
        from: hpFlowField,
        to: config.buffer.top,
        active: feedsHeating,
      });
    }
    drawPipe(scene, {
      points: [
        [tankX, bufferReturnY],
        [mid + 26, bufferReturnY],
        [mid + 26, hpReturnY],
      ],
      role: "return",
      part: "return-hp-hot",
      from: config.buffer.bottom,
      to: hpReturnField,
      active: feedsHeating,
    });
    drawPipe(scene, {
      points: [
        [mid, hpFlowY],
        [mid, coldFlowY],
        [bufX, coldFlowY],
      ],
      role: "flow",
      part: "flow-hp-cold",
      coldBuffer: config.cooling_buffer,
      fallbackColor: COLOR_UNKNOWN,
      from: hpFlowField,
      to: coldTopOf(config.cooling_buffer),
      active: chargesCold,
    });
    drawPipe(scene, {
      points: [
        [bufX, coldReturnY],
        [mid + 26, coldReturnY],
        [mid + 26, hpReturnY],
      ],
      role: "return",
      part: "return-hp-cold",
      coldBuffer: config.cooling_buffer,
      fallbackColor: COLOR_UNKNOWN,
      from: coldBottomOf(config.cooling_buffer),
      to: hpReturnField,
      active: chargesCold,
    });
  } else if (config.buffer) {
    if (routedCombinedStorage(config)) {
      drawCombinedSupply(scene, { startX: hpRight, startY: hpFlowY, mid, tankX,
        upperY: bufferFlowY, lowerY: railFlowY, field: hpFlowField, active: feedsHeating, part: "flow-hp", valveOffset: 64 });
    } else {
      drawPipe(scene, {
        points: [
          [hpRight, hpFlowY],
          [mid, hpFlowY],
          [mid, bufferFlowY],
          [tankX, bufferFlowY],
        ],
        role: "flow",
        from: hpFlowField,
        to: config.buffer.top,
        active: feedsBuffer,
      });
    }
    drawPipe(scene, {
      points: [
        [tankX, bufferReturnY],
        [mid + 26, bufferReturnY],
        [mid + 26, hpReturnY],
        [hpRight, hpReturnY],
      ],
      role: "return",
      from: config.buffer.bottom,
      to: split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp,
      active: feedsBuffer,
    });
  } else if (consumers.length) {
    // the same agreement as the wide scene: no distribution on the generator
    // alone, it takes a consumer that actually draws (#42)
    const distributing = (hass) => heatpump.running(hass) && anyConsumer(hass);
    drawPipe(scene, {
      points: [
        [hpRight, hpFlowY],
        [flowRailX, hpFlowY],
      ],
      role: "flow",
      from: config.heatpump.flow_temp,
      to: null,
      active: distributing,
    });
    drawPipe(scene, {
      points: [
        [returnRailX, hpReturnY],
        [hpRight, hpReturnY],
      ],
      role: "return",
      // The water in this stub is what the return sensor measures: colour it
      // so at both ends, never the cold fallback blue (#48).
      from: config.heatpump.return_temp,
      to: config.heatpump.return_temp,
      active: distributing,
    });
  }

  drawHeatPumpTemperatures(
    scene,
    config,
    { x: hpRight + 28, flowY: hpFlowY, returnY: hpReturnY },
    { x: tankRight + 32, flowY: railFlowY, returnY: bufferReturnY }
  );

  // Hot water out of a combined storage's top zone (#64): the one pipe that
  // rises from the zone into the panel's bottom edge. The strip between the
  // tank and the distributor has room for one; a station's return or the
  // circulation loop are not drawn here.
  if (combined) {
    const zoneFlowY = zones.top.y + zones.top.h * 0.4;
    const zoneDrawn = (hass) => {
      if (
        config.dhw.circulation &&
        config.dhw.circulation.entity &&
        isActive(hass, config.dhw.circulation)
      ) {
        return true;
      }
      const rate = config.dhw.flow_rate ? numberValue(hass, config.dhw.flow_rate) : null;
      return (
        rate !== null &&
        rate >
          (config.dhw.flow_rate.threshold !== undefined ? config.dhw.flow_rate.threshold : 0.5)
      );
    };
    drawPipe(scene, {
      points: [
        [tankRight, zoneFlowY],
        [tankRight + (G.buffer.w - tankW) / 2 + 14, zoneFlowY],
        [tankRight + (G.buffer.w - tankW) / 2 + 14, dhwY + dhwHeight],
      ],
      role: "flow",
      part: "flow-dhw",
      from: config.dhw.temp,
      to: config.dhw.temp,
      active: config.dhw.type === "station" ? directDhwRunning : zoneDrawn,
    });
  }

  // Hot water from the heat pump itself (#64): two pipes rise from the heat
  // pump's channel into the panel's bottom edge - the flow from where the
  // pipe turns into the tank, the return down to where the tank's return
  // arrives - so the tank and the hot water hang off the heat pump side by
  // side, and nothing crosses.
  if (directDhw) {
    const dhwBottom = dhwY + dhwHeight;
    drawPipe(scene, {
      points: [
        [mid, bufferFlowY],
        [mid, dhwBottom],
      ],
      role: "flow",
      part: "flow-dhw",
      from: split.flow ? config.heatpump.intermediate_flow_temp : config.heatpump.flow_temp,
      to: config.dhw.temp,
      active: directDhwRunning,
    });
    drawPipe(scene, {
      points: [
        [mid + 26, dhwBottom],
        [mid + 26, bufferReturnY],
      ],
      role: "return",
      part: "return-dhw",
      from: returnOf(consumers[0]),
      to: split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp,
      active: directDhwRunning,
    });
    // The valve that switches these pipes stands upright on the rising flow,
    // in the clear between the panel above and the heat pump's badges below.
    drawDiverterValve(scene, mid, hpY + 12, config.dhw.changeover_valve, { upright: true });
  }

  // The distribution rails run down the right edge and hand each consumer
  // its share on the way: a corner piece where they leave the tank, then one
  // stretch per consumer - a stretch only moves while a consumer further
  // down is actually drawing (#42).
  if (stack.length) {
    const source = config.buffer ? tankRight : hpRight;
    const railFlow = config.buffer ? config.buffer.top : config.heatpump.flow_temp;
    const railReturn = config.buffer ? config.buffer.bottom : config.heatpump.return_temp;
    if (config.buffer) {
      // A trunk moves while any consumer draws from its tank (#74).
      const supplies = (cold) => (hass) =>
        stack.some((item) => item.running(hass) && item.drawsCold(hass) === cold);
      const firstOf = (cold) => (hass) => stack.find((item) => item.drawsCold(hass) === cold);
      drawPipe(scene, {
        points: [
          [source, railFlowY],
          [flowRailX, railFlowY],
        ],
        role: "flow",
        part: "flow-trunk",
        from: railFlow,
        active: supplies(false),
      });
      drawPipe(scene, {
        points: [
          [returnRailX, bufferReturnY],
          [source, bufferReturnY],
        ],
        role: "return",
        part: "return-trunk",
        from: (hass) => {
          const item = firstOf(false)(hass);
          return item ? returnOf(item) : railReturn;
        },
        to: railReturn,
        active: supplies(false),
      });
      if (cooling) {
        const coldRight = bufX + G.buffer.w;
        drawPipe(scene, {
          points: [
            [coldRight, coldFlowY],
            [flowRailX, coldFlowY],
          ],
          role: "flow",
          part: "flow-trunk-cold",
          coldBuffer: config.cooling_buffer,
          fallbackColor: COLOR_UNKNOWN,
          from: coldTopOf(config.cooling_buffer),
          active: supplies(true),
        });
        drawPipe(scene, {
          points: [
            [returnRailX, coldReturnY],
            [coldRight, coldReturnY],
          ],
          role: "return",
          part: "return-trunk-cold",
          coldBuffer: config.cooling_buffer,
          fallbackColor: COLOR_UNKNOWN,
          from: (hass) => {
            const item = firstOf(true)(hass);
            return item ? returnOf(item) : coldBottomOf(config.cooling_buffer);
          },
          to: coldBottomOf(config.cooling_buffer),
          active: supplies(true),
        });
      }
    }
    if (cooling) {
      // Two tanks feed the rails (#74): a stretch moves only for a running
      // consumer whose way from its tank's port crosses it.
      drawSpine(scene, {
        x: flowRailX,
        role: "flow",
        part: "flow-spine",
        items: stack,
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
        items: stack,
        at: (item) => item.outletY,
        entries: [
          { y: bufferReturnY, serves: (item, hass) => !item.drawsCold(hass) },
          { y: coldReturnY, serves: (item, hass) => item.drawsCold(hass) },
        ],
        from: (item) => returnOf(item),
        to: (item, hass) => item.returnSink(hass),
      });
    } else {
      drawSpine(scene, {
        x: flowRailX,
        sourceY: railFlowY,
        role: "flow",
        part: "flow-spine",
        segment: "lower",
        items: stack.slice().sort((a, b) => a.inletY - b.inletY),
        at: (item) => item.inletY,
        from: () => railFlow,
      });
      drawSpine(scene, {
        x: returnRailX,
        sourceY: bufferReturnY,
        role: "return",
        part: "return-spine",
        segment: "lower",
        items: stack.slice().sort((a, b) => a.outletY - b.outletY),
        at: (item) => item.outletY,
        from: returnOf,
        to: () => railReturn,
      });
    }
  }
  stack.forEach((item) => {
    const part = item.kind === "dhw" ? "dhw" : `circuit-${item.number}`;
    const edge = G.pad + consumerW;
    drawPipe(scene, {
      points: [
        [flowRailX, item.inletY],
        [edge, item.inletY],
      ],
      role: "flow",
      part: `flow-${part}`,
      // the tank the consumer draws from, where there are two (#74)
      from: cooling ? (hass) => item.flowSource(hass) : config.buffer ? config.buffer.top : config.heatpump.flow_temp,
      to: item.cfg.flow_temp || item.cfg.temp,
      active: item.running,
    });
    drawPipe(scene, {
      points: [
        [edge, item.outletY],
        [returnRailX, item.outletY],
      ],
      role: "return",
      part: `return-${part}`,
      from: returnOf(item),
      to: cooling ? (hass) => item.returnSink(hass) : config.buffer ? config.buffer.bottom : config.heatpump.return_temp,
      active: item.running,
    });
    if (item.kind === "dhw" && item.cfg.flow_rate && item.cfg.flow_rate.entity) {
      const flowBadge = drawBadge(scene, edge - 46, item.inletY + 17, item.cfg.flow_rate, {
        label: textsFor(scene.hass()).flow_rate,
        rightEdge: edge - 8,
      });
      flowBadge.setAttribute("data-part", "dhw-flow");
      const deadband =
        item.cfg.flow_rate.threshold !== undefined ? item.cfg.flow_rate.threshold : 0.5;
      scene.add(() => {
        const value = numberValue(scene.hass(), item.cfg.flow_rate);
        flowBadge.classList.toggle("hpfc-flowing", value !== null && value > deadband);
      });
    }
  });

  if (showElectrics) {
    drawElectrics(
      scene,
      { x: G.pad, y: cursorY + G.gapY, w: width - G.pad * 2, h: electricsHeight },
      electrics
    );
  }

  return scene;
}

function buildScene(card) {
  const config = card._config;
  // One column when the card is narrow - unless sources or a wood stove ask
  // for the width only the wide scene can give them.
  if (config.layout === "narrow" && !config.pv && !config.solar && !config.wood_stove) {
    return buildNarrowScene(card, config);
  }
  const G = GEOMETRY;
  // The hot water's header carries its title between its mode and its boost.
  // Where both chips are there, the column takes the room the three need:
  // German's "Warmwasser" was cut short to "Warmw…" beside them.
  const hotWater = config.dhw || {};
  const headerRoom = hotWater.mode && hotWater.mode.entity && hotWater.boost && hotWater.boost.entity ? 24 : 0;
  const consumerWidth = (config.dense ? 268 : 304) + headerRoom;
  // A combined storage keeps its hot water in the tank's top zone: the
  // hot-water panel has no tank to grow, the tank does (#64).
  const combined = combinedStorage(config);
  // The same height in every layout: a dense one keeps its narrower width,
  // but a pump never sits on the values. A hot-water circulation pump takes
  // a row of its own below the tank (#49).
  const dhwHeight = dhwPanelHeight(config.dhw, consumerWidth >= DHW_PILL_WIDTH && !combined);
  const showSources = Boolean(config.pv || config.solar);
  const hpHeight =
    G.hp.h +
    (config.heatpump.aux_heat || config.heatpump.aux_heat_power ? 42 : 0) +
    Math.max(0, heatPumpReadoutCount(config.heatpump) - 3) * 38 +
    refCircuitHeight(config.heatpump);
  const wsHeight = config.wood_stove ? G.ws.h : 0;
  const leftHeight = config.wood_stove ? hpHeight + G.gapY + wsHeight : hpHeight;

  // ---- horizontal placement -------------------------------------------
  let x = G.pad;
  const srcX = x;
  if (showSources) x += G.pv.w + G.sourceGap;
  const hpX = x;
  x += G.hp.w + (config.wood_stove ? G.hpGapWithWoodStove : G.hpGap) + (routedCombinedStorage(config) ? 42 : 0);
  let bufX = null;
  if (config.buffer) {
    bufX = x;
    x += G.buffer.w + G.railGap;
  }
  const rightX = x;
  const width = rightX + consumerWidth + G.pad;
  // A hydraulic separator is a slim vessel in the buffer's column: whatever
  // connects to the tank connects to its edges, the column keeps its width.
  const separator = separatorTank(config);
  const tankW = separator ? SEPARATOR_WIDTH : G.buffer.w;
  const tankX = config.buffer ? bufX + (G.buffer.w - tankW) / 2 : null;
  const tankRight = config.buffer ? tankX + tankW : null;

  // ---- vertical placement ---------------------------------------------
  const consumers = [];
  if (config.dhw) consumers.push({ kind: "dhw", cfg: config.dhw, h: dhwHeight });
  config.circuits.forEach((circuit, index) =>
    consumers.push({
      kind: "circuit",
      cfg: circuit,
      h: circuitHeight(circuit, consumerWidth),
      number: index + 1,
    })
  );

  const rightH = consumers.length
    ? consumers.reduce((sum, item) => sum + item.h, 0) + G.gapY * (consumers.length - 1)
    : 0;
  const sourcesH =
    (config.pv ? G.pv.h : 0) +
    (config.solar ? G.solar.h : 0) +
    (config.pv && config.solar ? G.gapY : 0);
  const combinedMin = combinedTankHeight(config);
  const bufferMin = combined ? combinedMin : config.dense ? 200 : G.buffer.min;
  const bufMax = combined ? Math.max(G.buffer.max, combinedMin) : G.buffer.max;
  // Two tanks share the column (#74): the heating storage keeps its minimum
  // and its maximum, the cooling buffer takes the rest - never below its own
  // minimum, nor below what the heat pump's panel needs to fit the stack -
  // and the column holds both.
  const cooling = coolingBuffer(config);
  const directDhw = dhwFromHeatpump(config);
  // A tall panel beside a combined Hygienik-style storage need not be
  // lowered just to make its return port the two tanks' junction (#74).
  // The junction gets its own lane instead; the tank stack only needs room
  // for the panel's height, not the extra offset. Other arrangements keep
  // their existing placement and routing, including the narrow scene.
  const compactCooling = cooling && combined && !directDhw && !config.wood_stove && hpHeight > bufferMin;
  const coldRequired = compactCooling
    ? hpHeight - bufferMin - G.gapY
    : hpHeight + (config.wood_stove ? wsHeight + G.gapY : 0) - 178;
  const coldMin = cooling ? Math.max(COOLING_MIN, coldRequired) : 0;
  const stackMin = bufferMin + G.gapY + coldMin;
  // Hot water charged by the heat pump itself (#64) runs over the tank on a
  // pair of lanes of its own, so the tank begins below them: the plant then
  // has to be tall enough for the hot-water panel, the lanes and a tank of
  // at least its minimum height.
  const laneRoom = directDhw ? dhwHeight - 30 + DHW_LANE_GAP : 0;
  const contentH = Math.max(
    rightH,
    leftHeight + 30,
    sourcesH,
    config.buffer ? (cooling ? stackMin : bufferMin) : 0,
    directDhw ? laneRoom + (cooling ? stackMin : bufferMin) : 0
  );
  // The room the tanks have: below the hot water's lanes where there are any.
  const tankRoom = cooling ? contentH - laneRoom : contentH;
  let bufH = cooling
    ? clamp(tankRoom - G.gapY - coldMin, bufferMin, bufMax)
    : Math.min(contentH, bufMax);
  let coldH = cooling ? Math.min(tankRoom - G.gapY - bufH, G.buffer.max) : 0;
  const stackH = bufH + (cooling ? G.gapY + coldH : 0);
  let bufY = cooling ? G.pad + Math.max(laneRoom, (contentH - stackH) / 2) : G.pad + (contentH - bufH) / 2;
  let coldY = cooling ? bufY + bufH + G.gapY : null;
  // With the lanes over the tank, or with the hot water in the tank's top
  // zone, the hot-water panel leads the column at the top - beside what it
  // belongs to.
  let cursorY = directDhw || combined ? G.pad : G.pad + (contentH - rightH) / 2;
  for (const item of consumers) {
    item.y = cursorY;
    cursorY += item.h + G.gapY;
  }
  if (directDhw && !cooling) {
    const belowLanes = consumers[0].y + consumers[0].h - 30 + DHW_LANE_GAP;
    if (bufY < belowLanes) {
      bufY = belowLanes;
      bufH = Math.min(bufH, G.pad + contentH - bufY);
    }
  }
  // With two tanks the heat pump sits on their span, lowered if need be so
  // that its return port is below the storage's return port: the hot return
  // then reaches the port from above and the cold one from below (#74).
  let hpY = G.pad + (contentH - leftHeight) / 2;
  if (compactCooling) {
    hpY = bufY;
  } else if (cooling) {
    hpY = Math.max(bufY + (stackH - hpHeight) / 2, bufY + bufH - 56 + 12 - 130);
  }
  const wsY = hpY + hpHeight + G.gapY;
  const srcY = G.pad + (contentH - sourcesH) / 2;
  // The rails and everything that animates with them are the circuits' alone
  // when the hot water hangs off the heat pump - or sits in a combined
  // storage's top zone, whose pipe rises from the zone rather than the rail
  // (#64, #74): the hot water then draws from the storage, not from the rails.
  const railConsumers = directDhw || combined ? consumers.filter((item) => item.kind !== "dhw") : consumers;

  const solarLanes = config.solar && config.buffer;
  const electrics = hasElectrics(config) ? electricNodes(config) : [];
  const showElectrics = electrics.length > 1;

  // The status strip: fault wording, demand reason, smart-grid state, the
  // day's diagnostics and the statistics chips - only drawn when at least one
  // of them is configured.
  // How many rows of chips the plant has to make room for below it.
  const statusRows = statusStripRows(config.heatpump, textsFor(card._hass), width - G.pad * 2);
  const statusH = statusRows * 32;

  // The solar circuit's lanes run right under the plant, and its pipes drop
  // to them from the collector at the far left - straight through a row of
  // chips placed there. With lanes the strip therefore goes below them,
  // clear of the return badge that hangs under the lower lane.
  // The cooling tank can lower the heat pump after the nominal plant height
  // has been computed. Anchor the strip, solar lanes and timeline to the
  // placed nodes, not the original estimate (#74).
  const plantBottom = Math.max(G.pad + contentH, hpY + hpHeight, config.wood_stove ? wsY + wsHeight : 0);
  const laneBase = plantBottom + (solarLanes ? 0 : statusH);
  const laneA = laneBase + 20;
  const laneB = laneBase + 54;
  const stripAt = plantBottom + (solarLanes ? laneB - laneBase + 35 : 4);
  const stripY = solarLanes ? stripAt + statusH - 4 + G.pad : plantBottom + statusH + G.pad;
  const electricsHeight = busHeight(config, electrics);
  // The last 24 hours follow the status strip, clear of the solar lanes and
  // of the chips; the electrical side comes after them.
  const timelineY = stripY;
  const belowTimeline = stripY + (config.timeline ? TIMELINE_HEIGHT + 6 : 0);
  const height = belowTimeline + (showElectrics ? electricsHeight : 0);

  // ---- scene scaffolding ----------------------------------------------
  const svg = svgEl("svg", {
    viewBox: `0 0 ${Math.round(width)} ${Math.round(height)}`,
    preserveAspectRatio: "xMidYMid meet",
    class: "hpfc-svg",
    // role="img" would hide the operable parts from assistive technology;
    // the drawing only *is* an image when nothing on it can be operated.
    role: config.controls === false ? "img" : "group",
  });
  const defs = svgEl("defs");
  const pipeLayer = svgEl("g", { class: "hpfc-pipes" });
  const nodeLayer = svgEl("g", { class: "hpfc-nodes" });
  svg.appendChild(defs);
  svg.appendChild(pipeLayer);
  svg.appendChild(nodeLayer);

  const scene = {
    card,
    config,
    svg,
    defs,
    pipeLayer,
    root: nodeLayer,
    updaters: [],
    flags: {},
    hass: () => card._hass,
    spark: new Map(),
    stats: new Map(),
    add(fn) {
      this.updaters.push(fn);
    },
  };

  // The status strip sits between the plant and whatever follows below.
  if (statusRows) {
    drawStatusStrip(
      scene,
      { x: G.pad, y: stripAt, w: width - G.pad * 2, h: 24 },
      config.heatpump,
      { rows: statusRows }
    );
  }
  if (config.timeline) {
    drawTimeline(scene, { x: G.pad, y: timelineY, w: width - G.pad * 2, h: TIMELINE_HEIGHT }, config);
  }

  // ---- nodes ------------------------------------------------------------
  const heatpump = drawHeatPump(scene, { x: hpX, y: hpY, w: G.hp.w, h: hpHeight }, config.heatpump);
  scene.flags.heatpumpRunning = heatpump.running;
  scene.flags.heatpumpCooling = heatpump.cooling;
  scene.flags.heatingPaused = (hass) =>
    routedValveOnHotWater(scene, hass, config.dhw && config.dhw.changeover_valve) === true;

  // A changeover valve says where the heat pump's water goes (#58). With the
  // hot water ahead of the buffer it decides the buffer's feed as well:
  // routed to hot water, the water takes the tank's own lanes and none of it
  // reaches the buffer (#64). Without a valve the pipes follow the heat pump.
  const feedsBuffer = directDhw
    ? (hass) => heatpump.running(hass) && !(scene.flags.heatingPaused && scene.flags.heatingPaused(hass))
    : routedCombinedStorage(config)
      ? (hass) => heatpump.running(hass) && !["idle", "off"].includes(heatPumpMode(hass, config.heatpump))
      : heatpump.running;
  // With a cooling buffer the heat pump's water goes to one tank or the
  // other (#74): the storage while it heats, the cooling buffer while it
  // cools. The stubs to the heat pump follow either.
  const chargesCold = cooling ? coolingCharge(scene, config.cooling_buffer) : null;
  const feedsHeating = (hass) => feedsBuffer(hass) && !(chargesCold && chargesCold(hass));

  let woodStove = null;
  if (config.wood_stove) {
    woodStove = drawWoodStove(scene, { x: hpX, y: wsY, w: G.ws.w, h: wsHeight }, config.wood_stove);
    scene.flags.woodStoveRunning = woodStove.running;
  }

  let pv = null;
  let solar = null;
  if (config.pv) {
    pv = drawPv(scene, { x: srcX, y: srcY, w: G.pv.w, h: G.pv.h }, config.pv);
  }
  if (config.solar) {
    const solarY = srcY + (config.pv ? G.pv.h + G.gapY : 0);
    solar = drawSolar(scene, { x: srcX, y: solarY, w: G.solar.w, h: G.solar.h }, config.solar);
    solar.box = { x: srcX, y: solarY, w: G.solar.w, h: G.solar.h };
  }

  if (config.buffer) {
    const texts = textsFor(scene.hass());
    const keys = ["top", "middle", "bottom"];
    const configured = keys.filter((key) => config.buffer[key]);
    const used = configured.length ? configured : keys;
    const tankBox = { x: tankX, y: bufY, w: tankW, h: bufH };
    const tankTitle = combined
      ? config.buffer.name || texts.combined
      : separator
        ? config.buffer.name || texts.separator
        : config.buffer.name || texts.buffer;
    // A combined storage is one outline around two zones: the hot water on
    // top, named and pillowed by the `dhw` section, the heating water below,
    // as the buffer always was (#64).
    const zones = combined
      ? [
          {
            label: config.dhw.name || texts.dhw,
            layers: zoneLayers(config.dhw, texts, keys, config.dhw.temp),
            share: COMBINED_SHARE,
            innerTank: config.dhw.type === "tank_in_tank",
            heater: config.dhw.heater,
            heaterPower: config.dhw.heater_power,
            heaterTemp: config.dhw.heater_temp,
            heaterMode: config.dhw.heater_mode,
            heaterLabel: texts.heater,
          },
          {
            label: texts.heating_zone,
            layers: zoneLayers(config.buffer, texts, keys),
            heater: config.buffer.heater,
            heaterPower: config.buffer.heater_power,
            heaterTemp: config.buffer.heater_temp,
            heaterMode: config.buffer.heater_mode,
            heaterLabel: texts.heater,
          },
        ]
      : undefined;
    drawTank(scene, tankBox, config.buffer, {
      zones,
      heater: separator ? undefined : config.buffer.heater,
      heaterPower: separator ? undefined : config.buffer.heater_power,
      heaterTemp: separator ? undefined : config.buffer.heater_temp,
      heaterMode: separator ? undefined : config.buffer.heater_mode,
      heaterLabel: texts.heater,
      radius: separator ? 20 : undefined,
      title: tankTitle,
      // the hot-water flow badge sits beside the tank: the title keeps to the
      // tank itself there, and may reach a little past it everywhere else -
      // including with the hot water charged from the heat pump, whose badge
      // then sits by its own panel. A combined storage keeps its title over
      // the tank: the pipe from its hot-water zone rises right beside it.
      titleWidth: combined
        ? G.buffer.w + 12
        : !directDhw && config.dhw && config.dhw.flow_rate && config.dhw.flow_rate.entity
          ? G.buffer.w
          : G.buffer.w + 24,
      subtitle:
        !separator && config.buffer.charge
          ? { label: texts.charge, field: config.buffer.charge }
          : null,
      coil: Boolean(config.solar),
      // Every source that feeds the tank shimmers it - the stove and the
      // collectors as much as the heat pump, though not a heat pump that is
      // cooling into the cooling buffer (#74). A separator stores nothing and
      // never shimmers.
      charging: separator
        ? undefined
        : (hass) =>
            [feedsHeating, woodStove && woodStove.running, solar && solar.running].some(
              (running) => running && running(hass)
            ),
      entity: config.buffer.entity,
      tap_action: config.buffer.tap_action,
      // A separator's water is the heat pump's: the flow comes in at the top,
      // the return leaves at the bottom - and neither is a layer to read.
      layers: separator
        ? [
            {
              field: config.heatpump.intermediate_flow_temp || config.heatpump.flow_temp,
              pill: false,
            },
            {
              field: config.heatpump.intermediate_return_temp || config.heatpump.return_temp,
              pill: false,
            },
          ]
        : used.map((key) => ({ label: texts[key], field: config.buffer[key] })),
    });
  }

  // The cooling buffer under the storage (#74): its layers as pills - or its
  // one reading, or the three empty pills of a tank without sensors - and
  // the shimmer while the heat pump charges it.
  if (cooling) {
    const coldCfg = config.cooling_buffer;
    const texts = textsFor(scene.hass());
    const keys = ["top", "middle", "bottom"];
    const named = keys.filter((key) => coldCfg[key]);
    const coldLayers = named.length
      ? named.map((key) => ({ label: texts[key], field: coldCfg[key] }))
      : coldCfg.temp
        ? [{ label: texts.temp, field: coldCfg.temp }]
        : keys.map((key) => ({ label: texts[key], field: undefined }));
    const drawn = drawTank(scene, { x: bufX, y: coldY, w: G.buffer.w, h: coldH }, coldCfg, {
      title: coldCfg.name || texts.cooling_buffer,
      titleWidth: G.buffer.w + 24,
      layers: coldLayers,
      cold: true,
      charging: chargesCold,
      entity: coldCfg.entity,
      tap_action: coldCfg.tap_action,
    });
    drawn.group.setAttribute("data-part", "cooling-buffer");
    // Cold settles: while the buffer charges, its bubbles sink instead of rising.
    scene.add(() => drawn.group.classList.toggle("hpfc-cooling", chargesCold(scene.hass())));
  }

  consumers.forEach((item) => {
    const box = { x: rightX, y: item.y, w: consumerWidth, h: item.h };
    const drawn =
      item.kind === "dhw"
        ? drawDhw(scene, box, item.cfg, { combined })
        : drawCircuit(scene, box, item.cfg);
    drawn.group.setAttribute("data-part", item.kind === "dhw" ? "dhw" : `circuit-${item.number}`);
    item.running = drawn.running;
    item.inletY = item.y + 40;
    item.outletY = item.y + item.h - 30;
    // Which tank a consumer draws from (#74), decided per update: the cooling
    // buffer while a circuit draws cold, the heating storage otherwise. Hot
    // water never draws cold.
    item.drawsCold =
      cooling && item.kind === "circuit"
        ? circuitDrawsCold(scene, item.cfg, drawn.running, drawn.cooling, config.cooling_buffer)
        : () => false;
    item.flowSource = (hass) =>
      item.drawsCold(hass) ? coldTopOf(config.cooling_buffer) : config.buffer ? config.buffer.top : config.heatpump.flow_temp;
    item.returnSink = (hass) =>
      item.drawsCold(hass)
        ? coldBottomOf(config.cooling_buffer)
        : config.buffer
          ? config.buffer.bottom
          : config.heatpump.return_temp;
  });

  // ---- pipes ------------------------------------------------------------
  const hpRight = hpX + G.hp.w;
  const hpFlowY = hpY + 66;
  const hpReturnY = hpY + 130;
  const anyConsumer = (hass) => railConsumers.some((item) => item.running && item.running(hass));

  const sourceRight = config.buffer ? bufX + G.buffer.w : hpRight;
  const flowRailX = sourceRight + 34;
  const returnRailX = sourceRight + 64;
  const bufferFlowY = config.buffer ? bufY + 56 : hpFlowY;
  const bufferReturnY = config.buffer ? bufY + bufH - 56 : hpReturnY;
  // A combined storage's heating circuits draw from its heating zone, below
  // the line: the distributor leaves the tank there. With a configured
  // changeover valve the primary supply also has a port in that zone.
  const zones = combined
    ? combinedZones({ x: tankX, y: bufY, w: tankW, h: bufH }, config.buffer.charge ? 44 : 26)
    : null;
  const railFlowY = zones ? Math.max(bufferFlowY, zones.splitY + 24) : bufferFlowY;
  // The channel the heat pump's pipes take to the tank: flow on the left,
  // return 26 px to its right.
  const mid = hpRight + 55;
  const split = intermediateSplit(config);

  const coldFlowY = cooling ? coldY + 56 : null;
  const coldReturnY = cooling ? coldY + coldH - 56 : null;
  const hpFlowField = split.flow ? config.heatpump.intermediate_flow_temp : config.heatpump.flow_temp;
  const hpReturnField = split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp;
  if (config.buffer && cooling) {
    // The branches join between the two tank return ports. In the compact
    // combined-storage layout, a third lane halfway between flow and return
    // carries the common return up to the heat pump without drawing either
    // branch over the other. The ordinary layout joins at the port as before.
    const returnJunctionY = compactCooling ? Math.max(hpReturnY, bufferReturnY + 12) : hpReturnY;
    const returnStub = returnJunctionY === hpReturnY
      ? [[mid + 26, hpReturnY], [hpRight, hpReturnY]]
      : [
          [mid + 26, returnJunctionY],
          [mid + 13, returnJunctionY],
          [mid + 13, hpReturnY],
          [hpRight, hpReturnY],
        ];
    // Both common stubs move while either tank is charged (#74).
    drawPipe(scene, {
      points: [
        [hpRight, hpFlowY],
        [mid, hpFlowY],
      ],
      role: "flow",
      part: "flow-hp",
      from: hpFlowField,
      to: hpFlowField,
      active: feedsBuffer,
    });
    drawPipe(scene, {
      points: returnStub,
      role: "return",
      part: "return-hp",
      from: hpReturnField,
      to: hpReturnField,
      active: feedsBuffer,
    });
    if (routedCombinedStorage(config)) {
      drawCombinedSupply(scene, { startX: mid, startY: hpFlowY, mid, tankX,
        upperY: bufferFlowY, lowerY: railFlowY, field: hpFlowField, active: feedsHeating, part: "flow-hp-hot" });
    } else {
      drawPipe(scene, {
        points: [
          [mid, hpFlowY],
          [mid, bufferFlowY],
          [tankX, bufferFlowY],
        ],
        role: "flow",
        part: "flow-hp-hot",
        from: hpFlowField,
        to: config.buffer.top,
        active: feedsHeating,
      });
    }
    drawPipe(scene, {
      points: [
        [tankX, bufferReturnY],
        [mid + 26, bufferReturnY],
        [mid + 26, returnJunctionY],
      ],
      role: "return",
      part: "return-hp-hot",
      from: config.buffer.bottom,
      to: hpReturnField,
      active: feedsHeating,
    });
    drawPipe(scene, {
      points: [
        [mid, hpFlowY],
        [mid, coldFlowY],
        [bufX, coldFlowY],
      ],
      role: "flow",
      part: "flow-hp-cold",
      coldBuffer: config.cooling_buffer,
      fallbackColor: COLOR_UNKNOWN,
      from: hpFlowField,
      to: coldTopOf(config.cooling_buffer),
      active: chargesCold,
    });
    drawPipe(scene, {
      points: [
        [bufX, coldReturnY],
        [mid + 26, coldReturnY],
        [mid + 26, returnJunctionY],
      ],
      role: "return",
      part: "return-hp-cold",
      coldBuffer: config.cooling_buffer,
      fallbackColor: COLOR_UNKNOWN,
      from: coldBottomOf(config.cooling_buffer),
      to: hpReturnField,
      active: chargesCold,
    });
  } else if (config.buffer) {
    if (routedCombinedStorage(config)) {
      drawCombinedSupply(scene, { startX: hpRight, startY: hpFlowY, mid, tankX,
        upperY: bufferFlowY, lowerY: railFlowY, field: hpFlowField, active: feedsHeating, part: "flow-hp" });
    } else {
      drawPipe(scene, {
        points: [
          [hpRight, hpFlowY],
          [mid, hpFlowY],
          [mid, bufferFlowY],
          [tankX, bufferFlowY],
        ],
        role: "flow",
        from: hpFlowField,
        to: config.buffer.top,
        active: feedsBuffer,
      });
    }
    drawPipe(scene, {
      points: [
        [tankX, bufferReturnY],
        [mid + 26, bufferReturnY],
        [mid + 26, hpReturnY],
        [hpRight, hpReturnY],
      ],
      role: "return",
      from: config.buffer.bottom,
      to: split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp,
      active: feedsBuffer,
    });
  } else if (consumers.length) {
    // Without a buffer the heat pump feeds the rails directly - so the stubs
    // must not flow on the generator alone: a burner running against closed
    // pumps is standby, not distribution (#42). It takes a consumer drawing.
    const distributing = (hass) => heatpump.running(hass) && anyConsumer(hass);
    drawPipe(scene, {
      points: [
        [hpRight, hpFlowY],
        [flowRailX, hpFlowY],
      ],
      role: "flow",
      from: config.heatpump.flow_temp,
      to: null,
      active: distributing,
    });
    drawPipe(scene, {
      points: [
        [returnRailX, hpReturnY],
        [hpRight, hpReturnY],
      ],
      role: "return",
      // The water in this stub is what the return sensor measures: colour it
      // so at both ends, never the cold fallback blue (#48).
      from: config.heatpump.return_temp,
      to: config.heatpump.return_temp,
      active: distributing,
    });
  }

  // A wood stove (or any second, hand-fed heat source) plumbs into the buffer
  // on its own pair of pipes, in a channel of its own so it never crosses the
  // heat pump's. Only wired up when there is a buffer for it to feed - same
  // as solar, this does not attempt to feed circuits directly.
  let woodStoveFlowY = null;
  let woodStoveReturnY = null;
  if (config.buffer && config.wood_stove) {
    const wsMid = hpRight + 18;
    woodStoveFlowY = wsY + 40;
    woodStoveReturnY = wsY + wsHeight - 30;
    const bufferWsFlowY = bufY + 20;
    const bufferWsReturnY = bufY + 92;
    drawPipe(scene, {
      points: [
        [hpRight, woodStoveFlowY],
        [wsMid, woodStoveFlowY],
        [wsMid, bufferWsFlowY],
        [tankX, bufferWsFlowY],
      ],
      role: "flow",
      from: config.wood_stove.flow_temp,
      to: config.buffer.top,
      active: woodStove.running,
    });
    drawPipe(scene, {
      points: [
        [tankX, bufferWsReturnY],
        [wsMid + 24, bufferWsReturnY],
        [wsMid + 24, woodStoveReturnY],
        [hpRight, woodStoveReturnY],
      ],
      role: "return",
      from: config.buffer.bottom,
      to: config.wood_stove.return_temp,
      active: woodStove.running,
    });
  }

  if (config.wood_stove && config.wood_stove.flow_temp && woodStoveFlowY !== null) {
    drawBadge(scene, hpRight + 28, woodStoveFlowY - 16, config.wood_stove.flow_temp, {
      label: textsFor(scene.hass()).flow,
    });
  }
  if (config.wood_stove && config.wood_stove.return_temp && woodStoveReturnY !== null) {
    drawBadge(scene, hpRight + 28, woodStoveReturnY + 17, config.wood_stove.return_temp, {
      label: textsFor(scene.hass()).ret,
    });
  }

  drawHeatPumpTemperatures(
    scene,
    config,
    { x: hpRight + 28, flowY: hpFlowY, returnY: hpReturnY },
    { x: tankRight + 32, flowY: railFlowY, returnY: bufferReturnY }
  );

  // distribution spines and branches
  if (config.buffer && railConsumers.length) {
    // A trunk moves while any rail consumer draws from its tank (#74).
    const supplies = (cold) => (hass) =>
      railConsumers.some((item) => item.running(hass) && item.drawsCold(hass) === cold);
    const firstOf = (cold) => (hass) => railConsumers.find((item) => item.drawsCold(hass) === cold);
    drawPipe(scene, {
      points: [
        [tankRight, railFlowY],
        [flowRailX, railFlowY],
      ],
      role: "flow",
      part: "flow-trunk",
      from: config.buffer.top,
      active: supplies(false),
    });
    drawPipe(scene, {
      points: [
        [returnRailX, bufferReturnY],
        [tankRight, bufferReturnY],
      ],
      role: "return",
      part: "return-trunk",
      from: (hass) => {
        const item = firstOf(false)(hass);
        return item ? returnOf(item) : config.buffer.bottom;
      },
      to: config.buffer.bottom,
      active: supplies(false),
    });
    if (cooling) {
      const coldRight = bufX + G.buffer.w;
      drawPipe(scene, {
        points: [
          [coldRight, coldFlowY],
          [flowRailX, coldFlowY],
        ],
        role: "flow",
        part: "flow-trunk-cold",
        coldBuffer: config.cooling_buffer,
        fallbackColor: COLOR_UNKNOWN,
        from: coldTopOf(config.cooling_buffer),
        active: supplies(true),
      });
      drawPipe(scene, {
        points: [
          [returnRailX, coldReturnY],
          [coldRight, coldReturnY],
        ],
        role: "return",
        part: "return-trunk-cold",
        coldBuffer: config.cooling_buffer,
        fallbackColor: COLOR_UNKNOWN,
        from: (hass) => {
          const item = firstOf(true)(hass);
          return item ? returnOf(item) : coldBottomOf(config.cooling_buffer);
        },
        to: coldBottomOf(config.cooling_buffer),
        active: supplies(true),
      });
    }
  }

  // A distributor can have consumers above and below the source connection,
  // and the two sides flow in opposite directions - so each side is a spine
  // of its own, stretch by stretch: the rail between a drawing consumer and
  // one that is switched off stays still (#42).
  const railFlow = config.buffer ? config.buffer.top : config.heatpump.flow_temp;
  const railReturn = config.buffer ? config.buffer.bottom : config.heatpump.return_temp;
  const nearestFirst = (items, at) => items.slice().sort((a, b) => at(a) - at(b));
  const flowAbove = nearestFirst(
    railConsumers.filter((item) => item.inletY < railFlowY - 2),
    (item) => -item.inletY
  );
  const flowBelow = nearestFirst(
    railConsumers.filter((item) => item.inletY > railFlowY + 2),
    (item) => item.inletY
  );
  const returnAbove = nearestFirst(
    railConsumers.filter((item) => item.outletY < bufferReturnY - 2),
    (item) => -item.outletY
  );
  const returnBelow = nearestFirst(
    railConsumers.filter((item) => item.outletY > bufferReturnY + 2),
    (item) => item.outletY
  );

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
    drawSpine(scene, {
      x: flowRailX,
      sourceY: railFlowY,
      role: "flow",
      part: "flow-spine",
      segment: "upper",
      items: flowAbove,
      at: (item) => item.inletY,
      from: () => railFlow,
    });
    drawSpine(scene, {
      x: flowRailX,
      sourceY: railFlowY,
      role: "flow",
      part: "flow-spine",
      segment: "lower",
      items: flowBelow,
      at: (item) => item.inletY,
      from: () => railFlow,
    });
    drawSpine(scene, {
      x: returnRailX,
      sourceY: bufferReturnY,
      role: "return",
      part: "return-spine",
      segment: "upper",
      items: returnAbove,
      at: (item) => item.outletY,
      from: returnOf,
      to: () => railReturn,
    });
    drawSpine(scene, {
      x: returnRailX,
      sourceY: bufferReturnY,
      role: "return",
      part: "return-spine",
      segment: "lower",
      items: returnBelow,
      at: (item) => item.outletY,
      from: returnOf,
      to: () => railReturn,
    });
  }

  consumers.forEach((item) => {
    const part = item.kind === "dhw" ? "dhw" : `circuit-${item.number}`;
    if (item.kind === "dhw" && combined) {
      // Hot water out of the storage's top zone (#64): one pipe from the zone
      // to the panel, where the drinking water leaves the tank. A station on
      // the storage has its loop - and the return comes back into the zone -
      // and so has a hot-water circulation; a tank-in-tank gives one pipe.
      const zoneFlowY = zones.top.y + zones.top.h * 0.4;
      const zoneReturnY = zones.top.y + zones.top.h * 0.68;
      // A station's loop moves while the station works; water out of the
      // zone moves while someone draws, or while the circulation runs.
      const zoneDrawn = (hass) => {
        if (item.cfg.circulation && item.cfg.circulation.entity && isActive(hass, item.cfg.circulation)) {
          return true;
        }
        const rate = item.cfg.flow_rate ? numberValue(hass, item.cfg.flow_rate) : null;
        return (
          rate !== null &&
          rate > (item.cfg.flow_rate.threshold !== undefined ? item.cfg.flow_rate.threshold : 0.5)
        );
      };
      const zoneActive = item.cfg.type === "station" ? item.running : zoneDrawn;
      drawPipe(scene, {
        points: [
          [tankRight, zoneFlowY],
          [tankRight + (G.buffer.w - tankW) / 2 + 20, zoneFlowY],
          [tankRight + (G.buffer.w - tankW) / 2 + 20, item.inletY],
          [rightX, item.inletY],
        ],
        role: "flow",
        part: `flow-${part}`,
        from: item.cfg.temp,
        to: item.cfg.temp,
        active: zoneActive,
      });
      if (item.cfg.type === "station" || item.cfg.circulation) {
        drawPipe(scene, {
          points: [
            [rightX, item.outletY],
            [tankRight + (G.buffer.w - tankW) / 2 + 49, item.outletY],
            [tankRight + (G.buffer.w - tankW) / 2 + 49, zoneReturnY],
            [tankRight, zoneReturnY],
          ],
          role: "return",
          part: `return-${part}`,
          from: returnOf(item),
          to: returnOf(item),
          active: zoneActive,
        });
      }
    } else if (item.kind === "dhw" && directDhw) {
      // Hot water from the heat pump itself (#64): its pair branches off the
      // heat pump's pipes before the tank - the flow where the pipe turns
      // into the tank, the return where the tank's return turns to the heat
      // pump - and crosses above the tank on two lanes of its own. A tank fed
      // from above the heat pump's port shares its corner with the lane, so
      // the lane starts at whichever end of the shared stretch is higher.
      drawPipe(scene, {
        points: [
          [mid, Math.min(hpFlowY, bufferFlowY)],
          [mid, item.inletY],
          [rightX, item.inletY],
        ],
        role: "flow",
        part: `flow-${part}`,
        from: split.flow ? config.heatpump.intermediate_flow_temp : config.heatpump.flow_temp,
        to: item.cfg.temp,
        active: item.running,
      });
      drawPipe(scene, {
        points: [
          [rightX, item.outletY],
          [mid + 26, item.outletY],
          [mid + 26, hpReturnY],
        ],
        role: "return",
        part: `return-${part}`,
        from: returnOf(item),
        to: split.return ? config.heatpump.intermediate_return_temp : config.heatpump.return_temp,
        active: item.running,
      });
      // The valve that switches this lane is drawn on it, clear of its corner.
      drawDiverterValve(scene, mid + 40, item.inletY, config.dhw.changeover_valve);
    } else {
      drawPipe(scene, {
        points: [
          [flowRailX, item.inletY],
          [rightX, item.inletY],
        ],
        role: "flow",
        part: `flow-${part}`,
        // the tank the consumer draws from, where there are two (#74)
        from: cooling ? (hass) => item.flowSource(hass) : config.buffer ? config.buffer.top : config.heatpump.flow_temp,
        to: item.cfg.flow_temp || item.cfg.temp,
        active: item.running,
      });
      drawPipe(scene, {
        points: [
          [rightX, item.outletY],
          [returnRailX, item.outletY],
        ],
        role: "return",
        part: `return-${part}`,
        from: returnOf(item),
        to: cooling ? (hass) => item.returnSink(hass) : config.buffer ? config.buffer.bottom : config.heatpump.return_temp,
        active: item.running,
      });
    }
    // Litres through the fresh-water station while someone draws water - the
    // hot-water counterpart of the heat pump's flow-rate badge, pulsing while
    // the tap is open. Anchored on the panel's edge, growing to the left.
    if (item.kind === "dhw" && item.cfg.flow_rate && item.cfg.flow_rate.entity) {
      const flowBadge = drawBadge(scene, rightX - 46, item.inletY + 17, item.cfg.flow_rate, {
        label: textsFor(scene.hass()).flow_rate,
        rightEdge: rightX - 8,
      });
      flowBadge.setAttribute("data-part", "dhw-flow");
      const deadband =
        item.cfg.flow_rate.threshold !== undefined ? item.cfg.flow_rate.threshold : 0.5;
      scene.add(() => {
        const value = numberValue(scene.hass(), item.cfg.flow_rate);
        flowBadge.classList.toggle("hpfc-flowing", value !== null && value > deadband);
      });
    }
  });

  // solar thermal circuit
  if (solar && config.buffer) {
    const collectorBottom = solar.box.y + solar.box.h;
    const tankCenter = tankX + tankW / 2;
    drawPipe(scene, {
      points: [
        [srcX + G.solar.w - 42, collectorBottom],
        [srcX + G.solar.w - 42, laneA],
        [tankCenter - 18, laneA],
        [tankCenter - 18, bufY + bufH - 12],
      ],
      role: "solar",
      from: config.solar.collector_temp,
      to: config.buffer.bottom,
      active: solar.running,
    });
    drawPipe(scene, {
      points: [
        [tankCenter + 18, bufY + bufH - 12],
        [tankCenter + 18, laneB],
        [srcX + G.solar.w - 76, laneB],
        [srcX + G.solar.w - 76, collectorBottom],
      ],
      role: "return",
      from: config.solar.return_temp || config.buffer.bottom,
      to: config.solar.return_temp || config.buffer.bottom,
      active: solar.running,
    });

    // What the collector sends down and what comes back up
    const solarTexts = textsFor(scene.hass());
    const solarBadgeX = (srcX + G.solar.w - 42 + tankCenter - 18) / 2;
    if (config.solar.flow_temp || config.solar.collector_temp) {
      drawBadge(scene, solarBadgeX, laneA - 16, config.solar.flow_temp || config.solar.collector_temp, {
        label: solarTexts.flow,
      });
    }
    if (config.solar.return_temp) {
      drawBadge(scene, solarBadgeX, laneB + 16, config.solar.return_temp, { label: solarTexts.ret });
    }
  }

  // The electrical side. With a battery, a meter, a wallbox or the house it is
  // a bus of its own, because that is where the current goes when the heat
  // pump is not asking for any. Without them a single line to the heat pump
  // says enough - but only while the heat pump is actually drawing.
  if (showElectrics) {
    drawElectrics(scene, { x: G.pad, y: belowTimeline, w: width - G.pad * 2, h: electricsHeight }, electrics);
  } else if (pv) {
    drawPipe(scene, {
      points: [
        [srcX + G.pv.w, srcY + 62],
        [srcX + G.pv.w + 26, srcY + 62],
        [srcX + G.pv.w + 26, hpY + 96],
        [hpX, hpY + 96],
      ],
      role: "pv",
      className: "hpfc-energy",
      radius: 10,
      active: (hass) =>
        pv.producing(hass) &&
        (scene.flags.heatpumpRunning ? scene.flags.heatpumpRunning(hass) : true),
    });
  }

  return scene;
}

/* =========================================================================
 * Styles
 * ========================================================================= */

const CARD_STYLES = `
:host { display: block; }
ha-card { overflow: hidden; padding: 10px 8px 6px; }
ha-card.hpfc-has-title { padding-top: 4px; }
.hpfc-header {
  font-size: var(--ha-card-header-font-size, 22px);
  font-weight: 400;
  color: var(--ha-card-header-color, var(--primary-text-color));
  padding: 10px 12px 2px;
  line-height: 1.2;
}
.hpfc-error { padding: 16px; color: var(--error-color, #db4437); font-size: 14px; }
.hpfc-stage { position: relative; }
.hpfc-zoom {
  position: absolute;
  right: 6px;
  bottom: 6px;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--divider-color, #d5d5d5);
  background: var(--card-background-color, #fff);
  color: var(--secondary-text-color, #757575);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity 0.2s ease;
}
.hpfc-zoom:hover, .hpfc-zoom:focus-visible { opacity: 1; }
.hpfc-zoom svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.9;
  stroke-linecap: round;
}
/* dropping the upright stroke turns the plus into a minus */
.hpfc-zoom-open .hpfc-zoom-plus { display: none; }
.hpfc-zoom-shell {
  position: absolute;
  inset: 0;
  display: flex;
  /* centring is done with the child's auto margins: centring with
     justify-content would make the overflow on the left unreachable when the
     drawing is wider than the screen */
  align-items: flex-start;
  justify-content: flex-start;
  overflow: auto;
  padding: 16px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.72);
}
.hpfc-stage-zoom {
  margin: auto;
  padding: 8px;
  border-radius: 16px;
  background: var(--card-background-color, var(--ha-color-surface-default, #fff));
  box-shadow: var(--ha-box-shadow-l, 0 18px 48px rgba(0, 0, 0, 0.45));
}
.hpfc-backdrop { position: absolute; inset: 0; z-index: 1; }
.hpfc-pop {
  position: absolute;
  z-index: 2;
  min-width: 156px;
  max-width: 264px;
  padding: 10px;
  border-radius: 14px;
  border: 1px solid var(--divider-color, #d5d5d5);
  background: var(--card-background-color, var(--ha-color-surface-default, #fff));
  color: var(--primary-text-color, #212121);
  box-shadow: var(--ha-box-shadow-m, 0 8px 26px rgba(0, 0, 0, 0.3));
}
.hpfc-pop-title { font-size: 12px; font-weight: 600; opacity: 0.7; margin-bottom: 8px; }
.hpfc-pop-step { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.hpfc-pop-step button {
  width: 34px;
  height: 34px;
  flex: none;
  border: none;
  border-radius: 50%;
  font-size: 19px;
  line-height: 1;
  cursor: pointer;
  background: var(--primary-color, #03a9f4);
  color: var(--text-primary-color, #fff);
}
.hpfc-pop-step button:disabled { opacity: 0.4; cursor: default; }
.hpfc-pop-value { font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.hpfc-pop-slider-row { margin-bottom: 10px; }
.hpfc-pop-slider-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 4px; }
.hpfc-pop-slider-label { font-size: 11px; opacity: 0.75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hpfc-pop-slider {
  width: 100%;
  margin: 0;
  accent-color: var(--primary-color, #03a9f4);
  cursor: pointer;
}
.hpfc-pop-slider:disabled { opacity: 0.4; cursor: default; }
.hpfc-pop-options { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.hpfc-pop-options button {
  padding: 5px 10px;
  border-radius: 14px;
  border: 1px solid var(--divider-color, #d5d5d5);
  background: transparent;
  color: inherit;
  font-size: 12px;
  cursor: pointer;
}
.hpfc-pop-options button.hpfc-on {
  background: var(--primary-color, #03a9f4);
  border-color: transparent;
  color: var(--text-primary-color, #fff);
}
.hpfc-pop-more {
  margin-top: 8px;
  width: 100%;
  padding: 4px;
  border: none;
  background: transparent;
  color: var(--primary-color, #03a9f4);
  font-size: 12px;
  cursor: pointer;
}
.hpfc-svg {
  display: block;
  width: 100%;
  height: auto;
  /* Home Assistant 2026 ships its own typography tokens; the paper variable
     and the font list remain as fallbacks for older instances. */
  font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, Noto, sans-serif));
  --hpfc-stroke: var(--divider-color, #d5d5d5);
  --hpfc-text: var(--primary-text-color, #212121);
  --hpfc-muted: var(--secondary-text-color, #757575);
  /* the surface token of 2026 as a fallback keeps custom themes that only
     set it, and instances before it, working alike */
  --hpfc-surface: var(--card-background-color, var(--ha-color-surface-default, #fff));
  --hpfc-panel-bg: var(--hpfc-panel-color, rgba(127, 127, 127, 0.10));
  --hpfc-tank-warm: #f97316;
  --hpfc-tank-mid: #eab308;
  --hpfc-tank-cold: #3b82f6;
}

/* panels ---------------------------------------------------------------- */
.hpfc-panel { fill: var(--hpfc-panel-bg); stroke: var(--hpfc-stroke); stroke-width: 1; }
.hpfc-title { font-size: 13px; font-weight: 600; fill: var(--hpfc-text); }
.hpfc-label {
  font-size: 9.5px;
  fill: var(--hpfc-muted);
  letter-spacing: 0.4px;
  text-transform: uppercase;
}
.hpfc-value { font-size: 13px; font-weight: 600; fill: var(--hpfc-text); }
.hpfc-subtitle { font-size: 11px; fill: var(--hpfc-muted); }
.hpfc-value-strong { font-size: 14px; }
.hpfc-unset { opacity: 0.42; }

.hpfc-clickable { cursor: pointer; outline: none; }
.hpfc-clickable:hover { filter: brightness(1.12); }
.hpfc-clickable:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 2px; }

/* pipes ----------------------------------------------------------------- */
.hpfc-pipe {
  stroke-width: 8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: stroke 0.8s ease, opacity 0.4s ease;
}
.hpfc-dots {
  stroke: #ffffff;
  stroke-opacity: 0.9;
  stroke-width: 3.6;
  stroke-linecap: round;
  stroke-dasharray: 0.1 17.9;
  animation: hpfc-dash var(--hpfc-dash, 4s) linear infinite;
}
.hpfc-dots-reverse { animation-direction: reverse; }
.hpfc-pipe-group.hpfc-idle .hpfc-pipe { opacity: 0.32; }
.hpfc-pipe-group.hpfc-stopped .hpfc-dots { display: none; }
.hpfc-energy .hpfc-pipe { stroke-width: 5; stroke-dasharray: 8 5; }
.hpfc-energy .hpfc-dots { stroke: #fff8dc; stroke-width: 3; }
@keyframes hpfc-dash { to { stroke-dashoffset: -180; } }

/* rotating parts -------------------------------------------------------- */
.hpfc-spin {
  transform-origin: center;
  transform-box: fill-box;
  animation: hpfc-spin 2s linear infinite;
  animation-play-state: paused;
}
.hpfc-running .hpfc-spin { animation-play-state: running; }
@keyframes hpfc-spin { to { transform: rotate(360deg); } }

/* heat pump ------------------------------------------------------------- */
.hpfc-hp-body { fill: rgba(127, 127, 127, 0.14); stroke: var(--hpfc-stroke); }
.hpfc-grille { stroke: var(--hpfc-stroke); stroke-width: 2; opacity: 0.7; stroke-linecap: round; }
.hpfc-fan-ring { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); }
.hpfc-blade { fill: var(--hpfc-muted); transition: fill 0.5s ease; }
.hpfc-running .hpfc-blade { fill: var(--info-color, #39b0e5); }
.hpfc-hub { fill: var(--hpfc-muted); }

/* brine ports, where an air-source unit would have its fan */
.hpfc-brine-port { stroke: var(--hpfc-stroke); stroke-width: 2; fill: var(--hpfc-surface); }
.hpfc-brine-in { stroke: var(--return-color, #3b82f6); }
.hpfc-brine-out { stroke: #ef4444; }
.hpfc-ref-circuit .hpfc-spin { animation-play-state: paused; }
.hpfc-ref-circuit.hpfc-running .hpfc-spin { animation-play-state: running; }
.hpfc-ref-loop .hpfc-pipe { stroke-width: 5; }
.hpfc-ref-loop .hpfc-dots { stroke-width: 2.4; stroke-dasharray: 0.1 11.9; }
.hpfc-ref-part { stroke: var(--hpfc-muted); stroke-width: 1.6; }
.hpfc-ref-gear { fill: var(--hpfc-text); }
.hpfc-ref-dot circle { fill: var(--hpfc-text); }
.hpfc-ref-dot text { fill: var(--hpfc-surface); font-size: 9px; font-weight: 700; }
/* the computed saturation temperatures: no sensor measures them, so the marker is dashed */
.hpfc-ref-calc circle { fill: var(--hpfc-surface); stroke: var(--hpfc-text); stroke-width: 1.4; stroke-dasharray: 2 1.6; }
.hpfc-ref-calc text { fill: var(--hpfc-text); }

/* defrost vapour */
.hpfc-steam path {
  stroke: #bae6fd;
  stroke-width: 3.4;
  stroke-linecap: round;
  opacity: 0;
}
.hpfc-defrost .hpfc-steam path { animation: hpfc-steam 2.6s ease-out infinite; }
.hpfc-defrost .hpfc-fan-ring { stroke: #7dd3fc; }
@keyframes hpfc-steam {
  0% { opacity: 0; transform: translateY(6px) scale(0.9); }
  25% { opacity: 0.85; }
  100% { opacity: 0; transform: translateY(-14px) scale(1.15); }
}

/* second heat generator */
.hpfc-aux-plate { fill: rgba(127, 127, 127, 0.14); stroke: none; transition: fill 0.5s ease; }
.hpfc-aux .hpfc-coil { stroke: var(--hpfc-muted); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.hpfc-aux .hpfc-value { font-size: 12px; }
.hpfc-aux.hpfc-on .hpfc-aux-plate { fill: rgba(249, 115, 22, 0.18); }
.hpfc-aux.hpfc-on .hpfc-coil { stroke: #f97316; animation: hpfc-glow 1.6s ease-in-out infinite; }
.hpfc-aux.hpfc-on .hpfc-value { fill: #f97316; }
.hpfc-ws-body { fill: rgba(127, 127, 127, 0.14); stroke: var(--hpfc-stroke); }
.hpfc-flame-outer, .hpfc-flame-inner { fill: var(--hpfc-muted); transition: fill 0.5s ease; }
.hpfc-woodstove.hpfc-on .hpfc-flame-outer { fill: #fb923c; }
.hpfc-woodstove.hpfc-on .hpfc-flame-inner { fill: #fde68a; animation: hpfc-glow 1.6s ease-in-out infinite; }
/* a boiler's burner in the heat pump's cabinet, lit while the boiler runs,
 * and the tray of pellets it burns from */
.hpfc-burner.hpfc-on .hpfc-flame-outer { fill: #fb923c; }
.hpfc-burner.hpfc-on .hpfc-flame-inner { fill: #fde68a; animation: hpfc-glow 1.6s ease-in-out infinite; }
.hpfc-pellet-tray { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1.4; }
.hpfc-pellet { fill: var(--hpfc-muted); transition: fill 0.5s ease; }
.hpfc-burner.hpfc-on .hpfc-pellet { fill: #d9a066; }
/* the plates of a district heating exchanger in the outdoor unit's ring;
 * they light up while the station draws */
.hpfc-hx-plate { stroke: var(--hpfc-muted); stroke-width: 1.6; stroke-linecap: round; transition: stroke 0.5s ease; }
.hpfc-hx.hpfc-on .hpfc-hx-plate { stroke: #fb923c; animation: hpfc-glow 1.6s ease-in-out infinite; }
@keyframes hpfc-glow { 0%, 100% { opacity: 0.65; } 50% { opacity: 1; } }

/* electric element in a tank */
.hpfc-heater-rod {
  stroke: rgba(255, 255, 255, 0.55);
  stroke-width: 4;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
  transition: stroke 0.5s ease;
}
.hpfc-heater-name { font-size: 10px; font-weight: 600; fill: #ffffff; opacity: 0.8; }
.hpfc-heater-value { font-size: 11px; font-weight: 700; fill: #ffffff; opacity: 0.9; }
.hpfc-heater.hpfc-below .hpfc-heater-value { fill: var(--primary-text-color); }
/* in the band a zone of a combined storage keeps for its element, down where
 * the fill may be pale: the caption gets its own outline */
.hpfc-heater-in-band .hpfc-heater-name, .hpfc-heater-in-band .hpfc-heater-value {
  opacity: 1;
  paint-order: stroke;
  stroke: rgba(0, 0, 0, 0.35);
  stroke-width: 2.5px;
  stroke-linejoin: round;
}
.hpfc-heater.hpfc-on .hpfc-heater-rod { stroke: #fff3c4; animation: hpfc-glow 1.4s ease-in-out infinite; }

.hpfc-status { fill: var(--hpfc-muted); opacity: 0.4; }
.hpfc-status-on { fill: var(--success-color, #43a047); opacity: 1; }
.hpfc-status-unknown { fill: var(--warning-color, #ffa726); opacity: 0.9; }

.hpfc-chip rect { fill: rgba(127, 127, 127, 0.18); }
.hpfc-chip text { font-size: 11px; font-weight: 600; fill: var(--hpfc-muted); }
.hpfc-chip-operable rect { stroke: var(--hpfc-stroke); stroke-width: 1; }
.hpfc-chip-active rect { fill: rgba(67, 160, 71, 0.22); }
.hpfc-chip-active text { fill: var(--success-color, #43a047); }
/* rooms on a circuit: the name and its temperature, a line each two rooms */
.hpfc-room-name { font-size: 10.5px; fill: var(--hpfc-muted); }
.hpfc-room-value { font-size: 10.5px; font-weight: 600; fill: var(--hpfc-text); }
.hpfc-chevron { stroke: var(--hpfc-muted); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.hpfc-affordance { stroke: var(--hpfc-muted); stroke-width: 1.2; stroke-dasharray: 2 2; opacity: 0.55; }

/* room-vs-target deviation bar (#53) */
.hpfc-target-track { fill: rgba(127, 127, 127, 0.16); }
.hpfc-target-line { stroke: var(--hpfc-muted); stroke-width: 1.6; stroke-linecap: round; }
.hpfc-target-fill { transition: y 0.5s ease, height 0.5s ease, opacity 0.5s ease; }
/* The curve behind a readout: quiet enough to read the value on top of it. */
.hpfc-spark { pointer-events: none; }
.hpfc-spark-area { fill: var(--hpfc-muted); opacity: 0.16; }
.hpfc-spark-line { fill: none; stroke: var(--hpfc-muted); stroke-width: 1; stroke-linecap: round; stroke-linejoin: round; opacity: 0.3; }
.hpfc-spark-tip { fill: var(--hpfc-muted); opacity: 0.85; }
.hpfc-spark-empty, .hpfc-readout.hpfc-unset .hpfc-spark { display: none; }
.hpfc-mode-heat rect { fill: rgba(249, 115, 22, 0.2); } .hpfc-mode-heat text { fill: #f97316; }
.hpfc-mode-cool rect { fill: rgba(14, 165, 233, 0.2); } .hpfc-mode-cool text { fill: #0ea5e9; }
.hpfc-mode-water rect { fill: rgba(245, 158, 11, 0.2); } .hpfc-mode-water text { fill: #d97706; }
.hpfc-mode-defrost rect { fill: rgba(56, 189, 248, 0.2); } .hpfc-mode-defrost text { fill: #38bdf8; }

/* badges ---------------------------------------------------------------- */
.hpfc-badge rect {
  fill: var(--hpfc-muted);
  stroke: var(--hpfc-surface);
  stroke-width: 2;
  transition: fill 0.8s ease;
}
.hpfc-badge text { font-size: 11px; font-weight: 700; fill: #ffffff; }
.hpfc-badge-plain rect { fill: rgba(127, 127, 127, 0.22); }
.hpfc-badge-plain text { fill: var(--hpfc-text); }
/* Water is being drawn: the flow badge breathes while the tap is open. */
.hpfc-badge.hpfc-flowing rect { animation: hpfc-glow 1.6s ease-in-out infinite; }
/* The underlay of a badge: opaque in the surface colour, and still while the plate breathes. */
.hpfc-badge rect.hpfc-badge-under {
  fill: var(--hpfc-surface);
  stroke: none;
  transition: none;
  animation: none;
}

/* status strip ----------------------------------------------------------- */
.hpfc-status-chip rect {
  fill: rgba(127, 127, 127, 0.14);
  stroke: var(--hpfc-stroke);
  stroke-width: 1;
}
.hpfc-status-chip text { font-size: 10.5px; font-weight: 600; fill: var(--hpfc-text); }
.hpfc-status-chip.hpfc-status-reason rect,
.hpfc-status-chip.hpfc-status-sg rect { fill: rgba(57, 176, 229, 0.14); }
.hpfc-status-chip.hpfc-alarm-on rect {
  fill: var(--error-color, #db4437);
  stroke: transparent;
}
.hpfc-status-chip.hpfc-alarm-on text { fill: #ffffff; }
.hpfc-heatpump.hpfc-alarm .hpfc-panel { stroke: var(--error-color, #db4437); stroke-width: 1.6; }
.hpfc-heatpump.hpfc-alarm .hpfc-hp-body { stroke: var(--error-color, #db4437); stroke-width: 1.8; }

/* tank charging shimmer and the dripping tap ----------------------------- */
.hpfc-bubbles circle { fill: #ffffff; opacity: 0; }
.hpfc-bubbles.hpfc-on circle { animation: hpfc-rise 2.6s ease-out infinite; }
/* A cooling buffer charges with cold, which settles: its bubbles sink (#74). */
.hpfc-tank.hpfc-cooling .hpfc-bubbles circle { animation-direction: reverse; }
.hpfc-drops circle { fill: #38bdf8; opacity: 0; }
.hpfc-drops.hpfc-on circle { animation: hpfc-drop 1.4s linear infinite; }
@keyframes hpfc-drop {
  0% { opacity: 0; transform: translateY(0); }
  15% { opacity: 0.9; }
  100% { opacity: 0; transform: translateY(9px); }
}

/* tanks ----------------------------------------------------------------- */
.hpfc-tank-fill { transition: fill 1s ease; }
.hpfc-tank-outline { fill: none; stroke: var(--hpfc-stroke); stroke-width: 1.5; }
.hpfc-tank-pill rect { fill: rgba(0, 0, 0, 0.34); }
.hpfc-tank-pill text { font-size: 11px; font-weight: 700; fill: #ffffff; }
.hpfc-coil { fill: none; stroke: rgba(255, 255, 255, 0.7); stroke-width: 3; stroke-linecap: round; }
/* the two zones of a combined storage: the line between them and their names */
.hpfc-zone-line { stroke: rgba(255, 255, 255, 0.85); stroke-width: 1.5; stroke-dasharray: 5 4; }
.hpfc-inner-tank { fill: none; stroke: rgba(255, 255, 255, 0.75); stroke-width: 1.5; }
.hpfc-zone-label {
  font-size: 10px;
  font-weight: 700;
  fill: #ffffff;
  paint-order: stroke;
  stroke: rgba(0, 0, 0, 0.35);
  stroke-width: 2.5px;
  stroke-linejoin: round;
}
/* the last 24 hours: a track with a run of colour per state, hours and a legend */
.hpfc-tl-track { fill: var(--hpfc-stroke); opacity: 0.25; }
.hpfc-tl-cell.hpfc-tl-heat { fill: #ef4444; }
.hpfc-tl-cell.hpfc-tl-water { fill: #f97316; }
.hpfc-tl-cell.hpfc-tl-defrost { fill: #93c5fd; }
.hpfc-tl-cell.hpfc-tl-cool { fill: #3b82f6; }
.hpfc-tl-cell.hpfc-tl-idle { fill: var(--hpfc-stroke); }
.hpfc-tl-tick { stroke: var(--hpfc-stroke); stroke-width: 1; }
.hpfc-tl-label { font-size: 10px; fill: var(--hpfc-muted); }
.hpfc-tl-item rect { fill: var(--hpfc-stroke); }
.hpfc-tl-item.hpfc-tl-heat rect { fill: #ef4444; }
.hpfc-tl-item.hpfc-tl-water rect { fill: #f97316; }
.hpfc-tl-item.hpfc-tl-defrost rect { fill: #93c5fd; }
.hpfc-tl-item.hpfc-tl-cool rect { fill: #3b82f6; }
/* the diverting valve on the hot water's lane; its needle turns while the
 * changeover valve says where the heat pump's water goes */
.hpfc-diverter-body { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1.5; }
.hpfc-diverter-ports { fill: none; stroke: var(--hpfc-muted); stroke-width: 1.6; stroke-linecap: round; }
.hpfc-diverter-needle {
  fill: none;
  stroke: var(--hpfc-text);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transform-origin: 0 0;
  transition: transform 0.6s ease, opacity 0.5s ease;
  opacity: 0;
}
.hpfc-diverter-needle.hpfc-known { opacity: 1; }
/* the tap that stands in for a hot-water tank kept inside a storage */
.hpfc-tap-body { fill: none; stroke: var(--hpfc-text); stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; }
/* the plates of a heat exchanger standing in for a hot-water tank; they
 * light up while the station works */
.hpfc-plate { stroke: rgba(255, 255, 255, 0.55); stroke-width: 1.6; stroke-linecap: round; transition: stroke 0.5s ease; }
.hpfc-plates.hpfc-on .hpfc-plate { stroke: #ffffff; animation: hpfc-glow 1.6s ease-in-out infinite; }

/* sources --------------------------------------------------------------- */
.hpfc-pv-panel { fill: #1e3a8a; stroke: var(--hpfc-stroke); }
.hpfc-battery-shell { fill: none; stroke: var(--hpfc-stroke); stroke-width: 1.5; }
.hpfc-battery-cap { fill: var(--hpfc-muted); }
.hpfc-battery-fill { fill: #22c55e; opacity: 0.85; transition: height 0.6s ease, y 0.6s ease; }
.hpfc-pylon { fill: none; stroke: var(--hpfc-muted); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.hpfc-wallbox-body { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1.5; }
.hpfc-wallbox-bolt { fill: none; stroke: #f59e0b; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.hpfc-wallbox-cable { fill: none; stroke: var(--hpfc-muted); stroke-width: 1.6; stroke-linecap: round; }
.hpfc-house { fill: rgba(127, 127, 127, 0.2); stroke: var(--hpfc-stroke); stroke-width: 1.4; stroke-linejoin: round; }
.hpfc-eheater { fill: none; stroke: #ef4444; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.hpfc-enode .hpfc-panel { transition: stroke 0.5s ease; }
.hpfc-enode.hpfc-running .hpfc-panel { stroke: var(--hpfc-accent, #f59e0b); }
/* a node that is feeding the bus - the PV, a discharging battery, an
   exporting meter - reads its value in the success colour, so producing and
   consuming can be told apart at a glance */
.hpfc-enode.hpfc-feeding .hpfc-value { fill: var(--success-color, #43a047); }

/* the light bus: round nodes on a line, thin solid segments */
.hpfc-flow-body { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1.5; transition: stroke 0.5s ease, opacity 0.5s ease; }
.hpfc-flow-node.hpfc-running .hpfc-flow-body { stroke-width: 2; }
.hpfc-flow-node.hpfc-enode-pv .hpfc-flow-body { stroke: #f59e0b; }
.hpfc-flow-node.hpfc-enode-battery .hpfc-flow-body { stroke: #22c55e; }
.hpfc-flow-node.hpfc-enode-grid .hpfc-flow-body { stroke: #818cf8; }
.hpfc-flow-node.hpfc-feeding .hpfc-flow-body { stroke: var(--success-color, #43a047); }
.hpfc-flow-node.hpfc-enode-pv .hpfc-value { fill: #f59e0b; }
.hpfc-flow-node.hpfc-enode-grid .hpfc-value { fill: #818cf8; }
.hpfc-flow-node.hpfc-enode-battery .hpfc-value { fill: #22c55e; }
.hpfc-flow-node.hpfc-feeding.hpfc-enode-pv .hpfc-flow-body { stroke: #f59e0b; }
.hpfc-flow-node.hpfc-feeding.hpfc-enode-grid .hpfc-flow-body { stroke: #818cf8; }
.hpfc-flow-node.hpfc-feeding.hpfc-enode-battery .hpfc-flow-body { stroke: #22c55e; }
.hpfc-hub-route.hpfc-stopped { opacity: 0; }
.hpfc-electric-panel { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1; }
.hpfc-electric-devices { fill: rgba(127, 127, 127, 0.06); }
.hpfc-device-surface { fill: var(--card-background-color, #fff); stroke: var(--hpfc-stroke); stroke-width: 1; }
.hpfc-flow-node.hpfc-hub-node.hpfc-idle { opacity: 0.8; }
.hpfc-hub-device .hpfc-label { font-size: 10px; }
.hpfc-hub-device .hpfc-value { font-size: 13px; }
.hpfc-flow-node .hpfc-label { text-transform: none; letter-spacing: 0; font-size: 10.5px; }
.hpfc-flow-value { font-size: 11px; }
.hpfc-flow-soc { font-size: 8.5px; font-weight: 600; fill: var(--hpfc-muted); }
.hpfc-flow-node.hpfc-idle { opacity: 0.5; }
.hpfc-flow-node .hpfc-battery-fill { fill: #22c55e; opacity: 0.85; transition: height 0.6s ease, y 0.6s ease; }
.hpfc-flow-seg .hpfc-pipe { stroke-width: 2.5; stroke-dasharray: none; }
.hpfc-flow-seg .hpfc-dots { stroke-width: 4; }
.hpfc-plug { fill: none; stroke: var(--hpfc-muted); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.hpfc-pv-cell { stroke: rgba(255, 255, 255, 0.35); stroke-width: 1; }
.hpfc-sun-core { fill: #fbbf24; }
.hpfc-rays line { stroke: #fbbf24; stroke-width: 2; stroke-linecap: round; }
.hpfc-sun { opacity: 0.35; transition: opacity 0.6s ease; transform-origin: center; transform-box: fill-box; }
.hpfc-running .hpfc-sun { opacity: 1; animation: hpfc-pulse 2.8s ease-in-out infinite; }
@keyframes hpfc-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.12); } }
.hpfc-collector { fill: #334155; stroke: var(--hpfc-stroke); transition: fill 1s ease; }
.hpfc-absorber { stroke: rgba(255, 255, 255, 0.3); stroke-width: 1.5; }

/* emitters -------------------------------------------------------------- */
.hpfc-fin { fill: #94a3b8; transition: fill 1s ease, opacity 0.5s ease; }
.hpfc-emitter:not(.hpfc-running) .hpfc-fin { opacity: 0.45; }
.hpfc-rail { stroke: var(--hpfc-stroke); stroke-width: 3; stroke-linecap: round; }
.hpfc-heatwave { stroke: var(--hpfc-emitter-color, #ef4444); stroke-width: 2; opacity: 0; }
.hpfc-emitter.hpfc-running .hpfc-heatwave { animation: hpfc-rise 2.8s ease-out infinite; }
@keyframes hpfc-rise {
  0% { opacity: 0; transform: translateY(6px); }
  25% { opacity: 0.85; }
  100% { opacity: 0; transform: translateY(-8px); }
}
.hpfc-floor { fill: rgba(127, 127, 127, 0.35); }
.hpfc-emitter-line { stroke-width: 6; stroke-linecap: round; opacity: 0.9; }
.hpfc-emitter:not(.hpfc-running) .hpfc-emitter-line { opacity: 0.4; }
.hpfc-dots-slim { stroke-width: 2.8; stroke-dasharray: 0.1 13.9; }
.hpfc-emitter-box { fill: rgba(127, 127, 127, 0.16); stroke: var(--hpfc-stroke); }
.hpfc-wave { stroke: var(--hpfc-emitter-color, #38bdf8); stroke-width: 2.5; stroke-linecap: round; }

/* cooling ---------------------------------------------------------------- */
/* The pipes carry their colour from the temperatures they read, so cold water
   is blue already; the emitters tell the rest: while a circuit cools, its
   waves fall and turn the cool blue of the drawing. */
.hpfc-heatpump.hpfc-cooling .hpfc-fan-ring { stroke: #38bdf8; }
/* Natural cooling runs no compressor: the fan stands still while the cold is
   carried, and what falls from the emitters falls gently - cold air sinks. */
.hpfc-heatpump.hpfc-passive-cooling .hpfc-fan { animation-play-state: paused; }
svg.hpfc-passive .hpfc-circuit.hpfc-cooling .hpfc-heatwave,
svg.hpfc-passive .hpfc-circuit.hpfc-cooling .hpfc-wave { animation-duration: 5.6s; }
.hpfc-circuit.hpfc-cooling { --hpfc-emitter-color: #38bdf8; }
.hpfc-circuit.hpfc-cooling .hpfc-heatwave,
.hpfc-circuit.hpfc-cooling .hpfc-wave { animation-direction: reverse; }

/* pump & valve ---------------------------------------------------------- */
.hpfc-curve-btn-bg { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1.5; }
.hpfc-curve-btn-icon { stroke: var(--primary-text-color, #212121); stroke-width: 1.6; stroke-linecap: round; }
.hpfc-pump-body { fill: var(--hpfc-surface); stroke: var(--hpfc-stroke); stroke-width: 1.5; transition: stroke 0.5s ease; }
.hpfc-vane { fill: var(--hpfc-muted); transition: fill 0.5s ease; }
.hpfc-pump .hpfc-spin { animation-play-state: paused; }
.hpfc-pump.hpfc-running .hpfc-spin { animation-play-state: running; }
.hpfc-pump.hpfc-running .hpfc-vane { fill: var(--info-color, #39b0e5); }
.hpfc-pump.hpfc-running .hpfc-pump-body { stroke: var(--info-color, #39b0e5); }
.hpfc-valve-body { fill: var(--hpfc-muted); transition: fill 0.5s ease; }
.hpfc-component-label { font-size: 8px; fill: var(--hpfc-muted); }
.hpfc-component-state { font-size: 9px; font-weight: 600; fill: var(--hpfc-text); }
.hpfc-valve.hpfc-running .hpfc-valve-body { fill: var(--info-color, #39b0e5); }

/* graphic styles -------------------------------------------------------- */
/* technical: a schematic. Hairlines, edges, nothing filled in. Only weights
   and the card's own greys change; every colour the theme gives stays. */
:host([data-hpfc-style="technical"]) .hpfc-panel {
  stroke-width: 0.8;
  stroke-linejoin: miter;
  fill: rgba(127, 127, 127, 0);
}
:host([data-hpfc-style="technical"]) .hpfc-pipe {
  stroke-width: 6;
  stroke-linecap: butt;
  stroke-linejoin: miter;
}
:host([data-hpfc-style="technical"]) .hpfc-dots { stroke-width: 2.6; }
:host([data-hpfc-style="technical"]) .hpfc-energy .hpfc-pipe { stroke-width: 4; }
:host([data-hpfc-style="technical"]) .hpfc-tank-outline { stroke-width: 1; }
:host([data-hpfc-style="technical"]) .hpfc-hp-body { stroke-width: 1.2; }
:host([data-hpfc-style="technical"]) .hpfc-grille { stroke-width: 1; stroke-dasharray: 4 3; opacity: 0.9; }
:host([data-hpfc-style="technical"]) .hpfc-fan-ring,
:host([data-hpfc-style="technical"]) .hpfc-pump-body { stroke-width: 1; }
:host([data-hpfc-style="technical"]) .hpfc-zoom { border-radius: 4px; }

/* soft: a model. Generous corners, fuller fills, a quiet shadow under the
   vessels and a softer stream in the pipes. Nothing that moves carries a
   shadow, so the animation stays cheap. */
:host([data-hpfc-style="soft"]) .hpfc-panel {
  stroke-width: 1.25;
  stroke-linejoin: round;
  fill: rgba(127, 127, 127, 0.2);
}
:host([data-hpfc-style="soft"]) .hpfc-pipe { stroke-width: 9; opacity: 0.92; }
:host([data-hpfc-style="soft"]) .hpfc-dots { stroke-width: 4.6; }
:host([data-hpfc-style="soft"]) .hpfc-tank-outline,
:host([data-hpfc-style="soft"]) .hpfc-hp-body {
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.12));
}
:host([data-hpfc-style="soft"]) .hpfc-tank-outline { stroke-width: 1.75; }
:host([data-hpfc-style="soft"]) .hpfc-hp-body { stroke-width: 1.25; fill: rgba(127, 127, 127, 0.2); }
:host([data-hpfc-style="soft"]) .hpfc-grille { stroke-width: 2.25; }
:host([data-hpfc-style="soft"]) .hpfc-zoom { border-radius: 10px; }

/* what a style adds to a symbol: a frame in the housing's own line, light
   on the tank's fill, and light on the cabinet */
.hpfc-mark-frame { fill: none; stroke: var(--hpfc-stroke); stroke-width: 0.8; opacity: 0.9; }
.hpfc-mark-line { stroke: #ffffff; stroke-opacity: 0.6; stroke-width: 1; }
.hpfc-mark-light { fill: #ffffff; fill-opacity: 0.34; }

/* Out of view, everything stands still; the timeline resumes where it was. */
.hpfc-offscreen, .hpfc-offscreen * { animation-play-state: paused !important; }

/* Anyone who asked the system for less motion gets stillness everywhere:
   no turning, no travelling dots, no steam, no glow. */
@media (prefers-reduced-motion: reduce) {
  .hpfc-spin, .hpfc-dots, .hpfc-heatwave, .hpfc-sun, .hpfc-flowing rect,
  .hpfc-bubbles circle, .hpfc-drops circle, .hpfc-steam path, .hpfc-plates.hpfc-on .hpfc-plate,
  .hpfc-aux.hpfc-on .hpfc-coil, .hpfc-woodstove.hpfc-on .hpfc-flame-inner,
  .hpfc-burner.hpfc-on .hpfc-flame-inner, .hpfc-hx.hpfc-on .hpfc-hx-plate,
  .hpfc-heater.hpfc-on .hpfc-heater-rod { animation: none !important; }
}
`;

/* =========================================================================
 * The card
 * ========================================================================= */

class HeatpumpFlowCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig() {
    return {
      type: `custom:${CARD_TAG}`,
      layout: "dual",
      heatpump: {},
      buffer: {},
      circuits: [{ type: "radiator" }, { type: "underfloor" }],
    };
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._scene = null;
    this._hass = undefined;
    this._language = undefined;
    this._watched = { entities: new Set(), attributes: new Map() };
    this._signature = null;
    this._control = null;
    this._popover = null;
    this._backdrop = null;
    this._onKeyDown = (event) => {
      if (event.key === "Escape") this.closeControl();
    };
  }

  setConfig(config) {
    this._rawConfig = config;
    this._config = this._normalize(config);
    this._watched = collectWatched(this._config);
    this._signature = null;
    this._scene = null;
    // The day's record belongs to what the card reads of its heat pump.
    this._timelineKey = this._config.timeline ? timelineKey(this._config) : null;
    this._timeline = this._timelineKey ? readTimeline(this._timelineKey) : null;
    this._timelineSampled = null;
    // A new configuration must not inherit another one's curves and answers.
    this._sparkStore = {};
    this._statsStore = {};
    if (this._hass) this._render();
  }

  set hass(hass) {
    const language = hass && hass.locale ? hass.locale.language : undefined;
    this._hass = hass;
    if (!this._config) return;
    if (!this._scene || language !== this._language) {
      this._language = language;
      this._render();
      return;
    }
    // A push that changes nothing this card reads would redraw the same
    // drawing; the pass is skipped instead.
    const signature = entitySignature(hass, this._watched);
    if (signature === this._signature) return;
    this._signature = signature;
    // The signature is handed over rather than recomputed: a busy instance
    // pushes a fresh hass object for every entity anywhere in it, and this
    // way the watched entities are walked once per push, not twice.
    this._update(signature);
  }

  get hass() {
    return this._hass;
  }

  connectedCallback() {
    if (this._config && this._hass && !this._scene) {
      this._render();
    } else {
      // Re-measure text once the card is actually laid out.
      this._update();
    }
    this._watchVisibility();
    // The day's record moves on with the minutes, whether or not anything
    // pushes: a quiet plant is a minute of standby, not a gap.
    if (this._config && this._config.timeline && !this._timelineTimer) {
      this._timelineTimer = setInterval(() => {
        if (!this._scene || !this._hass) return;
        this._sampleTimeline();
        this._update();
      }, 60000);
    }
  }

  /** Folds this minute's state of the plant into the day's record. */
  _sampleTimeline() {
    if (!this._timelineKey || !this._hass || !this._config) return;
    const minute = Math.floor(sparkNow() / 60000);
    const state = plantState(this._hass, this._config, this._scene ? this._scene.flags : null);
    const stamped = `${minute}:${state}`;
    if (stamped === this._timelineSampled) return;
    this._timelineSampled = stamped;
    this._timeline = sampleTimeline(this._timeline, minute, state);
    writeTimeline(this._timelineKey, this._timeline);
  }

  /**
   * Stillness while the card is out of view: the dots, fans and waves cost
   * compositor time that a scroller never sees. Resumes where it stood.
   */
  _watchVisibility() {
    if (this._observer || typeof IntersectionObserver !== "function" || !this._scene) return;
    this._observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.classList.toggle("hpfc-offscreen", !entry.isIntersecting);
      }
    });
    this._observer.observe(this._scene.svg);
  }

  /**
   * The configuration as the card reads it: a preset's findings under the
   * YAML, where the YAML wins field by field. Resolved against the instance
   * that is set, so it comes out plain before the first push.
   */
  _normalize(config) {
    const resolved = config && config.preset && this._hass ? resolvePreset(config.preset, this._hass) : null;
    return normalizeConfig(resolved ? mergePreset(resolved, config) : config);
  }

  /** The diagnostic report of this card, as text for an issue. */
  diagnosticReport() {
    return buildDiagnosticReport(this._config, this._hass, {
      language: this._language,
      viewBox: this._scene ? this._scene.svg.getAttribute("viewBox") : "",
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    });
  }

  _render() {
    // A preset is read against the instance: what it finds may have grown
    // since the card was configured, so it is resolved again whenever the
    // card is drawn anew.
    if (this._rawConfig && this._rawConfig.preset) {
      const config = this._normalize(this._rawConfig);
      if (config !== this._config) {
        this._config = config;
        this._watched = collectWatched(config);
        this._signature = null;
      }
    }
    this.closeZoom();
    this.closeControl();
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    if (this._rafId && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    const root = this.shadowRoot;
    root.innerHTML = "";
    // the style is worn on the host: the stylesheet overrides under it, and
    // the zoomed copy inside the card inherits it
    this.setAttribute("data-hpfc-style", styleOf(this._config));
    const style = document.createElement("style");
    style.textContent = CARD_STYLES;
    root.appendChild(style);

    const card = document.createElement("ha-card");
    root.appendChild(card);

    if (this._config.title) {
      card.classList.add("hpfc-has-title");
      const header = document.createElement("div");
      header.className = "hpfc-header";
      header.textContent = this._config.title;
      card.appendChild(header);
    }

    try {
      this._scene = buildScene(this);
    } catch (err) {
      this._scene = null;
      const error = document.createElement("div");
      error.className = "hpfc-error";
      error.textContent = `heatpump-flow-card: ${err && err.message ? err.message : err}`;
      card.appendChild(error);
      // eslint-disable-next-line no-console
      console.error("heatpump-flow-card", err);
      return;
    }

    this._scene.svg.style.setProperty("--hpfc-dash", `${(4 / this._config.flow_speed).toFixed(2)}s`);
    this._stage = document.createElement("div");
    this._stage.className = "hpfc-stage";
    this._stage.appendChild(this._scene.svg);
    if (this._config.zoom !== false) this._stage.appendChild(this._buildZoomButton());
    card.appendChild(this._stage);
    this._update();
    if (typeof window.requestAnimationFrame === "function") {
      this._rafId = window.requestAnimationFrame(() => {
        this._rafId = null;
        this._update();
      });
    }
    this._watchVisibility();
  }

  _update(signature) {
    if (!this._scene || !this._hass) return;
    this._signature = signature !== undefined ? signature : entitySignature(this._hass, this._watched);
    // Before the updaters run, so that the strip draws this minute's state.
    this._sampleTimeline();
    for (const updater of this._scene.updaters) {
      try {
        updater();
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("heatpump-flow-card update failed", err);
      }
    }
    this._refreshControl();
    this._advanceSparklines();
  }

  /* ---- sparklines ---- */

  /** Keeps the curves moving, and their fetches from ever overlapping. */
  _advanceSparklines() {
    if (!this._scene || !this._hass) return;
    try {
      if (this._scene.spark.size) advanceSparklines(this, this._scene, this._hass);
      if (this._scene.stats.size) advanceStats(this, this._scene, this._hass);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("heatpump-flow-card sparkline failed", err);
    }
  }

  /* ---- inline controls ---- */

  /** Opens the small control panel for an entity, or closes it when it is open. */
  openControl(entityId, anchor) {
    if (this._control && !this._control.group && this._control.entityId === entityId) {
      this.closeControl();
      return;
    }
    this._control = { entityId, anchor, signature: null };
    this._renderControl();
  }

  /** Opens the heat curve sliders for one circuit's slope/offset entities. */
  openHeatCurve(entityIds, anchor) {
    const ids = Array.isArray(entityIds) ? entityIds.filter(Boolean) : [];
    if (!ids.length) return;
    if (this._control && this._control.group && this._control.entityId === ids[0]) {
      this.closeControl();
      return;
    }
    this._control = { entityId: ids[0], anchor, signature: null, group: ids };
    this._renderControl();
  }

  closeControl() {
    this._control = null;
    this._sliderDragging = false;
    if (this._popover) {
      this._popover.remove();
      this._popover = null;
    }
    if (this._backdrop) {
      this._backdrop.remove();
      this._backdrop = null;
    }
    this.removeEventListener("keydown", this._onKeyDown);
  }

  /** Signature of every entity currently shown in the control popover. */
  _controlSignature() {
    if (!this._control || !this._hass) return null;
    const ids = this._control.group || [this._control.entityId];
    return ids
      .map((id) => {
        const st = this._hass.states ? this._hass.states[id] : undefined;
        if (!st) return `${id}:missing`;
        const a = st.attributes || {};
        return `${st.state}|${a.min}|${a.max}|${a.step}|${a.unit_of_measurement}|${a.temperature}`;
      })
      .join(";");
  }

  _refreshControl() {
    if (!this._control || this._sliderDragging) return;
    if (!this._control.group) {
      const st = this._hass && this._hass.states ? this._hass.states[this._control.entityId] : undefined;
      if (!st) {
        this.closeControl();
        return;
      }
    }
    const signature = this._controlSignature();
    if (signature !== this._control.signature) this._renderControl();
  }

  /** One slider row in the heat curve popover, honouring the entity's attributes. */
  _renderSlider(hass, id, st, model) {
    const row = document.createElement("div");
    row.className = "hpfc-pop-slider-row";
    const head = document.createElement("div");
    head.className = "hpfc-pop-slider-head";
    const label = document.createElement("span");
    label.className = "hpfc-pop-slider-label";
    const name = (st && st.attributes && st.attributes.friendly_name) || id;
    label.textContent = name;
    const value = document.createElement("span");
    value.className = "hpfc-pop-value";
    head.appendChild(label);
    head.appendChild(value);
    row.appendChild(head);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "hpfc-pop-slider";
    slider.setAttribute("aria-label", name);
    row.appendChild(slider);

    const stepper = model && model.kind === "stepper" ? model.stepper : null;
    const domain = domainOf(id);
    const usable = Boolean(
      stepper &&
        (domain === "number" || domain === "input_number") &&
        stepper.max > stepper.min &&
        st &&
        !isMissing(st)
    );
    if (!usable) {
      value.textContent = "–";
      slider.disabled = true;
      return row;
    }

    const decimals = String(stepper.step).includes(".")
      ? String(stepper.step).split(".")[1].length
      : 0;
    const display = (number) => {
      value.textContent = formatNumber(hass, number, { decimals }) + suffix(stepper.unit);
    };
    const snap = (raw) => {
      const step = stepper.step > 0 ? stepper.step : 1;
      const snapped = stepper.min + Math.round((raw - stepper.min) / step) * step;
      return Number(clamp(snapped, stepper.min, stepper.max).toFixed(3));
    };
    slider.min = String(stepper.min);
    slider.max = String(stepper.max);
    slider.step = String(stepper.step);
    slider.value = String(stepper.value);
    display(stepper.value);

    slider.addEventListener("pointerdown", () => {
      this._sliderDragging = true;
    });
    slider.addEventListener("pointerup", () => {
      this._sliderDragging = false;
    });
    slider.addEventListener("pointercancel", () => {
      this._sliderDragging = false;
    });
    // Drag gives live feedback; the service is called only on release.
    slider.addEventListener("input", () => {
      display(snap(Number(slider.value)));
    });
    slider.addEventListener("change", () => {
      this._sliderDragging = false;
      // HA can push a new state during the drag. Do not write a value
      // selected against an unavailable entity or outdated slider limits.
      const liveState = this._hass?.states?.[id];
      const live = controlModel(this._hass, id)?.stepper;
      if (
        isMissing(liveState) ||
        !live ||
        ["min", "max", "step", "unit"].some((key) => live[key] !== stepper[key])
      ) {
        this._refreshControl();
        return;
      }
      const number = snap(Number(slider.value));
      display(number);
      stepper.value = number;
      this._hass.callService(stepper.service[0], stepper.service[1], {
        entity_id: id,
        [stepper.field]: number,
      });
    });
    return row;
  }

  _renderControl() {
    if (!this._control || !this._stage || !this._hass) return;
    const hass = this._hass;
    const group = this._control.group;
    const models = (group || [this._control.entityId]).map((id) => ({
      id,
      st: hass.states ? hass.states[id] : undefined,
      model: controlModel(hass, id),
    }));
    if (!group) {
      const first = models[0];
      if (!first.model || first.model.kind === "none" || !first.st) {
        this.closeControl();
        return;
      }
    }
    this._control.signature = this._controlSignature();

    if (!this._backdrop) {
      this._backdrop = document.createElement("div");
      this._backdrop.className = "hpfc-backdrop";
      this._backdrop.addEventListener("click", () => this.closeControl());
      this._stage.appendChild(this._backdrop);
    }
    if (!this._popover) {
      this._popover = document.createElement("div");
      this._popover.className = "hpfc-pop";
      this._popover.addEventListener("click", (event) => event.stopPropagation());
      this._stage.appendChild(this._popover);
      this.addEventListener("keydown", this._onKeyDown);
    }

    const pop = this._popover;
    pop.innerHTML = "";
    const title = document.createElement("div");
    title.className = "hpfc-pop-title";
    title.textContent = group ? textsFor(hass).heat_curve : models[0].model.title;
    pop.appendChild(title);

    if (group) {
      for (const entry of models) {
        pop.appendChild(this._renderSlider(hass, entry.id, entry.st, entry.model));
      }
    } else {
      const model = models[0].model;
      if (model.stepper) {
        const stepper = model.stepper;
        const row = document.createElement("div");
        row.className = "hpfc-pop-step";
        const decimals = String(stepper.step).includes(".")
          ? String(stepper.step).split(".")[1].length
          : 0;
        const value = document.createElement("span");
        value.className = "hpfc-pop-value";
        let decrease;
        let increase;
        const refresh = () => {
          value.textContent =
            formatNumber(hass, stepper.value, { decimals }) + suffix(stepper.unit);
          decrease.disabled = stepper.value <= stepper.min;
          increase.disabled = stepper.value >= stepper.max;
        };
        const makeButton = (label, direction) => {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.setAttribute("aria-label", `${model.title} ${label}`);
          button.addEventListener("click", () => {
            applyStep(this._hass, model, direction);
            refresh();
          });
          return button;
        };
        decrease = makeButton("\u2212", -1);
        increase = makeButton("+", 1);
        refresh();
        row.appendChild(decrease);
        row.appendChild(value);
        row.appendChild(increase);
        pop.appendChild(row);
      }

      if (model.options && model.options.length) {
        const list = document.createElement("div");
        list.className = "hpfc-pop-options";
        for (const option of model.options) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = option.label;
          if (option.active) button.classList.add("hpfc-on");
          button.addEventListener("click", () => applyOption(this._hass, model, option.value));
          list.appendChild(button);
        }
        pop.appendChild(list);
      }
    }

    const more = document.createElement("button");
    more.type = "button";
    more.className = "hpfc-pop-more";
    more.textContent = textsFor(hass).details;
    more.addEventListener("click", () => {
      const entityId = this._control.entityId;
      this.closeControl();
      fireEvent(this, "hass-more-info", { entityId });
    });
    pop.appendChild(more);

    this._positionControl();
  }

  _positionControl() {
    const pop = this._popover;
    const anchor = this._control ? this._control.anchor : null;
    if (!pop || !this._stage) return;
    const stageRect = this._stage.getBoundingClientRect();
    const anchorRect =
      anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : stageRect;
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    let left = anchorRect.left - stageRect.left + anchorRect.width / 2 - width / 2;
    left = clamp(left, 8, Math.max(8, stageRect.width - width - 8));
    let top = anchorRect.bottom - stageRect.top + 8;
    if (top + height > stageRect.height - 4) {
      top = anchorRect.top - stageRect.top - height - 8;
    }
    top = clamp(top, 4, Math.max(4, stageRect.height - height - 4));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  /* ---- enlarging the card ---- */

  /**
   * A dashboard column is often narrower than the scheme was drawn for - on a
   * phone in portrait the whole plant ends up thumbnail sized. The button in
   * the corner lifts the *live* scene out into a full screen layer, so it is
   * the same card with the same animations, only as large as the screen
   * allows.
   */
  _buildZoomButton() {
    const button = document.createElement("button");
    button.className = "hpfc-zoom";
    button.type = "button";
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<circle cx="10.5" cy="10.5" r="6.2" /><line x1="15.2" y1="15.2" x2="20.5" y2="20.5" />' +
      '<line class="hpfc-zoom-plus" x1="10.5" y1="7.6" x2="10.5" y2="13.4" />' +
      '<line x1="7.6" y1="10.5" x2="13.4" y2="10.5" /></svg>';
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.toggleZoom();
    });
    this._zoomButton = button;
    this._labelZoomButton();
    return button;
  }

  _labelZoomButton() {
    if (!this._zoomButton) return;
    const texts = textsFor(this._hass);
    const label = this._zoomHost ? texts.shrink : texts.enlarge;
    this._zoomButton.setAttribute("aria-label", label);
    this._zoomButton.setAttribute("title", label);
    this._zoomButton.classList.toggle("hpfc-zoom-open", Boolean(this._zoomHost));
  }

  toggleZoom() {
    if (this._zoomHost) this.closeZoom();
    else this.openZoom();
  }

  openZoom() {
    if (this._zoomHost || !this._stage) return;
    this.closeControl();

    const host = document.createElement("div");
    host.className = "heatpump-flow-card-zoom";
    host.style.cssText = "position:fixed;inset:0;z-index:9999";
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-modal", "true");
    host.setAttribute(
      "aria-label",
      (this._config && this._config.title) || textsFor(this._hass).heatpump
    );
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = CARD_STYLES;
    root.appendChild(style);

    const shell = document.createElement("div");
    shell.className = "hpfc-zoom-shell";
    shell.addEventListener("click", (event) => {
      if (event.target === shell) this.closeZoom();
    });
    shell.appendChild(this._stage);
    root.appendChild(shell);
    document.body.appendChild(host);

    this._zoomHost = host;
    this._zoomShell = shell;
    this._stage.classList.add("hpfc-stage-zoom");
    this._onZoomKey = (event) => {
      if (event.key === "Escape") this.closeZoom();
    };
    this._onZoomResize = () => this._fitZoom();
    document.addEventListener("keydown", this._onZoomKey);
    window.addEventListener("resize", this._onZoomResize);
    if (window.screen && window.screen.orientation) {
      window.screen.orientation.addEventListener("change", this._onZoomResize);
    }
    this._fitZoom();
    // A drawing wider than the screen opens in the middle rather than at one
    // edge; both sides stay reachable by scrolling. The scroll extent only
    // exists once the browser has laid the layer out.
    const centre = () => {
      shell.scrollLeft = Math.max(0, (shell.scrollWidth - shell.clientWidth) / 2);
      shell.scrollTop = Math.max(0, (shell.scrollHeight - shell.clientHeight) / 2);
    };
    if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(centre);
    else centre();
    this._labelZoomButton();
    if (this._zoomButton) this._zoomButton.focus();
  }

  closeZoom() {
    if (!this._zoomHost) return;
    document.removeEventListener("keydown", this._onZoomKey);
    window.removeEventListener("resize", this._onZoomResize);
    if (window.screen && window.screen.orientation) {
      window.screen.orientation.removeEventListener("change", this._onZoomResize);
    }
    const card = this.shadowRoot ? this.shadowRoot.querySelector("ha-card") : null;
    this._stage.classList.remove("hpfc-stage-zoom");
    if (this._scene) {
      this._scene.svg.style.width = "";
      this._scene.svg.style.height = "";
    }
    if (card) card.appendChild(this._stage);
    this._zoomHost.remove();
    this._zoomHost = null;
    this._zoomShell = null;
    this._labelZoomButton();
  }

  /**
   * Fills the screen, but never shrinks the drawing below the size it was
   * designed at: on a narrow screen it stays readable and scrolls sideways
   * instead of becoming a thumbnail again.
   */
  _fitZoom() {
    if (!this._zoomHost || !this._scene) return;
    const box = this._scene.svg.viewBox.baseVal;
    if (!box || !box.width || !box.height) return;
    const available = { w: window.innerWidth - 32, h: window.innerHeight - 32 };
    const fit = Math.min(available.w / box.width, available.h / box.height);
    const scale = clamp(fit, MIN_ZOOM_SCALE, MAX_ZOOM_SCALE);
    this._scene.svg.style.width = `${Math.round(box.width * scale)}px`;
    this._scene.svg.style.height = "auto";
  }

  disconnectedCallback() {
    if (this._rafId && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this.closeControl();
    this.closeZoom();
    if (this._timelineTimer) {
      clearInterval(this._timelineTimer);
      this._timelineTimer = null;
    }
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
  }

  getCardSize() {
    if (!this._config) return 6;
    return cardRows(this._config);
  }

  getGridOptions() {
    return {
      columns: "full",
      min_columns: 6,
      rows: this._config ? cardRows(this._config) : 7,
    };
  }
}

if (!customElements.get(CARD_TAG)) {
  customElements.define(CARD_TAG, HeatpumpFlowCard);
}

/* =========================================================================
 * Visual editor
 * ========================================================================= */

const EDITOR_TEXTS = {
  en: {
    title: "Card title",
    preset: "Preset",
    preset_none: "None — every entity by hand",
    preset_hint: "Fills the fields from what the integration publishes on this instance; the form shows the result and saves it as plain entities. What you set yourself wins.",
    presets_idm: "IDM heat pump (Navigator, AERO, iPump)",
    preset_found: "Found",
    preset_missing: "Not found",
    preset_nothing: "Nothing found on this instance — is the integration set up?",
    diag_copy: "Copy diagnostic report",
    diag_copied: "Copied — the report is in the clipboard, ready for an issue.",
    diag_failed: "The clipboard is not available here; the report is in the browser console instead.",
    layout: "Layout",
    animation: "Animate the flow",
    temperature_colors: "Colour pipes by temperature",
    controls: "Operate entities from the card",
    zoom: "Button to enlarge the card",
    timeline: "The last 24 hours on the card",
    timeline_on: "A strip under the plant: what it did minute by minute - heating, hot water, defrost, cooling or standby - kept in this browser while the dashboard is open.",
    flow_speed: "Flow speed",
    electrics_style: "Energy bus style",
    style: "Graphic style",
    styles_hint: "Changes how the card looks — line weights, corners, fills and two symbols. Nothing moves.",
    styles_classic: "Classic",
    styles_technical: "Technical",
    styles_soft: "Soft",
    style_tiles: "Tiles (classic)",
    flow_threshold: "Power flow deadband (W)",
    style_flow: "Round nodes on a line",
    style_hub: "Energy hub",
    show_buffer: "Show buffer tank",
    show_dhw: "Show domestic hot water",
    show_pv: "Show photovoltaics",
    show_solar: "Show solar thermal",
    show_wood_stove: "Show wood stove",
    dhw_source: "Hot water fed from",
    dhw_source_buffer: "The buffer tank",
    dhw_source_heatpump: "The heat pump directly, ahead of the buffer",
    dhw_type: "Hot water made by",
    dhw_type_tank: "A storage tank",
    dhw_type_station: "A fresh-water station, without a tank",
    dhw_type_tank_in_tank: "An inner tank in the combined storage",
    circuit_count: "Heating circuits",
    heatpump: "Heat pump",
    boiler: "Boiler",
    pellet_boiler: "Pellet boiler",
    district_heat: "District heating",
    hp_kind: "Heat source",
    hp_kind_heatpump: "Heat pump",
    hp_kind_boiler: "Boiler — gas, oil or wood",
    hp_kind_pellet: "Pellet boiler",
    hp_kind_district: "District heating — a heat exchanger",
    wood_stove: "Wood stove",
    buffer: "Buffer tank",
    buffer_combined: "Combined storage",
    buffer_combined_on: "One tank for hot water and heating: the hot water lives in the buffer's top zone, and the hot water section describes that zone.",
    buffer_separator: "Hydraulic separator",
    show_cooling_buffer: "Show cooling buffer",
    cooling_buffer: "Cooling buffer",
    cooling_buffer_on:
      "A second tank for chilled water beside the heating storage: the heat pump charges it while it cools, and a circuit draws from it while it cools too.",
    charging: "Charging (heat pump → cooling buffer)",
    cooling_pump: "Draws from the cooling buffer",
    buffer_separator_on: "No storage, a slim vessel that only decouples the heat pump from the circuits: its water is the heat pump's flow at the top and return at the bottom.",
    dhw: "Domestic hot water",
    pv: "Photovoltaics",
    solar: "Solar thermal",
    circuit: "Heating circuit",
    name: "Name",
    entity: "Entity (tap to switch)",
    state_entity: "Running (binary sensor)",
    mode: "Operating mode (select / climate)",
    status: "Reported state (defrost, hot water …)",
    changeover_valve: "Changeover valve heating / hot water",
    boost: "Boost (button / switch)",
    aux_heat: "Second heat generator",
    aux_heat_power: "Second heat generator, power",
    ref_discharge_temp: "Refrigerant, discharge gas temperature",
    ref_condenser_temp: "Refrigerant, condenser temperature",
    ref_liquid_temp: "Refrigerant, liquid line temperature",
    ref_suction_temp: "Refrigerant, suction gas temperature",
    ref_condenser_pressure: "Refrigerant, condenser pressure",
    ref_suction_pressure: "Refrigerant, suction pressure",
    ref_condensation_temp: "Refrigerant, condensing temperature (computed from the high pressure)",
    ref_evaporation_temp: "Refrigerant, evaporating temperature (computed from the low pressure)",
    ref_superheat: "Refrigerant, superheat (or { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Refrigerant, subcooling (or { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Show the refrigerant circuit",
    fan: "Outdoor unit fan (off for brine or water)",
    defrost: "Defrosting (binary sensor)",
    defrost_in: "Defrost in (minutes until the next defrost)",
    cooling: "Cooling (binary sensor) - forces the cooling look",
    passive_cooling: "Natural / passive cooling (binary sensor or status text)",
    eer: "EER (cooling efficiency)",
    energy_thermal: "Thermal energy today (kWh sensor)",
    energy_electric: "Electrical energy today (kWh sensor)",
    sparkline: "Sparkline",
    heater: "Element in the tank",
    heater_power: "Element power",
    heater_temp: "Element temperature",
    heater_mode: "Element mode",
    power: "Power",
    cop: "COP / efficiency",
    flow_temp: "Flow temperature",
    return_temp: "Return temperature",
    intermediate_flow_temp: "Intermediate circuit, flow temperature",
    intermediate_return_temp: "Intermediate circuit, return temperature",
    outside_temp: "Outside temperature",
    compressor: "Compressor load",
    fan_speed: "Fan speed",
    thermal_power: "Thermal power (or { calculate: true, power: …, cop: … })",
    alarm: "Fault (binary sensor)",
    message: "Fault message (text sensor)",
    reason: "Demand reason - why it runs",
    smart_grid: "Smart grid / SG-Ready state",
    cycles_today: "Compressor starts today",
    defrosts_today: "Defrost starts today",
    flow_rate: "Flow rate",
    top: "Top temperature",
    middle: "Middle temperature",
    bottom: "Bottom temperature",
    charge: "Charge level",
    temp: "Temperature",
    target_temp: "Target temperature",
    pump: "Circulation pump",
    circulation: "Hot water circulation pump",
    valve: "Mixing valve",
    room_temp: "Room temperature",
    battery: "Battery",
    battery_power: "Battery power (+ charging)",
    grid: "Grid",
    grid_power: "Grid power (+ import)",
    wallbox: "Wallbox power",
    house: "House consumption",
    collector_temp: "Collector temperature",
    yield: "Yield",
    type: "Emitter type",
    humidity: "Humidity",
    target_bar: "Deviation bar (room vs target)",
    rooms_count: "Rooms on this circuit",
    room: "Room",
    yaml_only: "Configured in YAML",
    layouts: {
      compact: "Compact · tank · 1 circuit",
      "compact-dual": "Compact · tank · 2 circuits",
      single: "Tank · 1 circuit",
      dual: "Tank · 2 circuits",
      triple: "Tank · 3 circuits",
      quad: "Tank · 4 circuits",
      dhw: "Tank · hot water · 1 circuit",
      "dhw-dual": "Tank · hot water · 2 circuits",
      "dhw-quad": "Tank · hot water · 4 circuits",
      "pv-single": "PV · tank · 1 circuit",
      "pv-dual": "PV · tank · 2 circuits",
      "pv-dhw-dual": "PV · tank · hot water · 2 circuits",
      "solar-dual": "Solar thermal · tank · hot water · 2 circuits",
      full: "Everything · PV · solar thermal · hot water · 2 circuits",
      "full-quad": "Everything · 4 circuits",
      direct: "Without a tank · 1 circuit",
      "direct-dual": "Without a tank · 2 circuits",
      "direct-dhw": "Without a tank · hot water · 2 circuits",
      narrow: "Narrow · one column",
    },
    types: {
      radiator: "Radiators",
      underfloor: "Underfloor heating",
      fancoil: "Fan coil",
      pool: "Pool / swimming pool",
      generic: "Generic",
    },
    heat_curve: "Heat curve",
    heat_curve_slope: "Heat curve slope (number / input_number)",
    heat_curve_offset: "Heat curve offset / parallel shift (number / input_number)",
  },
  de: {
    title: "Kartentitel",
    preset: "Vorbelegung",
    preset_none: "Keine — jede Entität von Hand",
    preset_hint: "Füllt die Felder mit dem, was die Integration auf dieser Instanz veröffentlicht; das Formular zeigt das Ergebnis und speichert es als normale Entitäten. Was Sie selbst setzen, gewinnt.",
    presets_idm: "IDM-Wärmepumpe (Navigator, AERO, iPump)",
    preset_found: "Gefunden",
    preset_missing: "Nicht gefunden",
    preset_nothing: "Auf dieser Instanz nichts gefunden – ist die Integration eingerichtet?",
    diag_copy: "Diagnosebericht kopieren",
    diag_copied: "Kopiert — der Bericht liegt in der Zwischenablage, fertig für ein Issue.",
    diag_failed: "Die Zwischenablage ist hier nicht verfügbar; der Bericht steht stattdessen in der Browser-Konsole.",
    layout: "Layout",
    animation: "Fluss animieren",
    temperature_colors: "Rohre nach Temperatur einfärben",
    controls: "Entitäten direkt in der Karte bedienen",
    zoom: "Schaltfläche zum Vergrößern",
    timeline: "Die letzten 24 Stunden auf der Karte",
    timeline_on: "Ein Streifen unter der Anlage: was sie Minute für Minute tat – Heizen, Warmwasser, Abtauen, Kühlen oder Bereitschaft –, in diesem Browser festgehalten, solange das Dashboard offen ist.",
    flow_speed: "Fließgeschwindigkeit",
    electrics_style: "Stil des Strombusses",
    style: "Grafikstil",
    styles_hint: "Ändert, wie die Karte aussieht – Linienstärken, Ecken, Füllungen und zwei Symbole. Nichts verschiebt sich.",
    styles_classic: "Klassisch",
    styles_technical: "Technisch",
    styles_soft: "Sanft",
    style_tiles: "Kacheln (klassisch)",
    flow_threshold: "Totzone für Leistungsflüsse (W)",
    style_flow: "Runde Knoten auf einer Linie",
    style_hub: "Energie-Hub",
    show_buffer: "Pufferspeicher anzeigen",
    show_dhw: "Warmwasser anzeigen",
    show_pv: "Photovoltaik anzeigen",
    show_solar: "Solarthermie anzeigen",
    show_wood_stove: "Holzofen anzeigen",
    dhw_source: "Warmwasser gespeist von",
    dhw_source_buffer: "Vom Pufferspeicher",
    dhw_source_heatpump: "Direkt von der Wärmepumpe, vor dem Pufferspeicher",
    dhw_type: "Warmwasserbereitung",
    dhw_type_tank: "Speicher",
    dhw_type_station: "Frischwasserstation, ohne Speicher",
    dhw_type_tank_in_tank: "Ein Tank im Kombispeicher",
    circuit_count: "Heizkreise",
    heatpump: "Wärmepumpe",
    boiler: "Heizkessel",
    pellet_boiler: "Pelletkessel",
    district_heat: "Fernwärme",
    hp_kind: "Wärmeerzeuger",
    hp_kind_heatpump: "Wärmepumpe",
    hp_kind_boiler: "Heizkessel — Gas, Öl oder Holz",
    hp_kind_pellet: "Pelletkessel",
    hp_kind_district: "Fernwärme — ein Wärmetauscher",
    wood_stove: "Holzofen",
    buffer: "Pufferspeicher",
    buffer_combined: "Kombispeicher",
    buffer_combined_on: "Ein Speicher für Warmwasser und Heizung: Das Warmwasser liegt in der oberen Zone des Pufferspeichers, der Warmwasser-Abschnitt beschreibt diese Zone.",
    buffer_separator: "Hydraulikweiche",
    show_cooling_buffer: "Kühlpuffer anzeigen",
    cooling_buffer: "Kühlpuffer",
    cooling_buffer_on:
      "Ein zweiter Tank für Kaltwasser neben dem Heizspeicher: Die Wärmepumpe lädt ihn, während sie kühlt, und ein Heizkreis entnimmt ihm Wasser, während er kühlt.",
    charging: "Laden (Wärmepumpe → Kühlpuffer)",
    cooling_pump: "Entnimmt dem Kühlpuffer",
    buffer_separator_on: "Kein Speicher, ein schlankes Gefäß, das nur die Wärmepumpe von den Heizkreisen entkoppelt: sein Wasser ist der Vorlauf der Wärmepumpe oben, der Rücklauf unten.",
    dhw: "Warmwasser",
    pv: "Photovoltaik",
    solar: "Solarthermie",
    circuit: "Heizkreis",
    name: "Name",
    entity: "Entität (Klick schaltet)",
    state_entity: "Läuft (Binärsensor)",
    mode: "Betriebsart (select / climate)",
    status: "Gemeldeter Zustand (Abtauen, Warmwasser …)",
    changeover_valve: "Umschaltventil Heizen / Warmwasser",
    boost: "Boost (button / switch)",
    aux_heat: "Zweiter Wärmeerzeuger",
    aux_heat_power: "Zweiter Wärmeerzeuger, Leistung",
    ref_discharge_temp: "Kältekreis, Heißgastemperatur",
    ref_condenser_temp: "Kältekreis, Verflüssigertemperatur",
    ref_liquid_temp: "Kältekreis, Flüssigkeitsleitung",
    ref_suction_temp: "Kältekreis, Sauggastemperatur",
    ref_condenser_pressure: "Kältekreis, Verflüssigerdruck",
    ref_suction_pressure: "Kältekreis, Saugdruck",
    ref_condensation_temp: "Kältekreis, Kondensationstemperatur (aus dem Hochdruck berechnet)",
    ref_evaporation_temp: "Kältekreis, Verdampfungstemperatur (aus dem Niederdruck berechnet)",
    ref_superheat: "Kältekreis, Überhitzung (oder { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Kältekreis, Unterkühlung (oder { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Kältekreis anzeigen",
    fan: "Ventilator des Außengeräts (aus für Sole oder Wasser)",
    defrost: "Abtauen (Binärsensor)",
    defrost_in: "Abtauen in (Minuten bis zum nächsten Abtauen)",
    cooling: "Kühlen (Binärsensor) – erzwingt die Kühl-Darstellung",
    passive_cooling: "Natürliche/passive Kühlung (Binärsensor oder Statustext)",
    eer: "EER (Kälte-Leistungszahl)",
    energy_thermal: "Wärmeenergie heute (kWh-Sensor)",
    energy_electric: "Elektrische Energie heute (kWh-Sensor)",
    sparkline: "Verlaufskurve",
    heater: "Heizstab im Speicher",
    heater_power: "Leistung des Heizstabs",
    heater_temp: "Temperatur des Heizstabs",
    heater_mode: "Betriebsart des Heizstabs",
    power: "Leistung",
    cop: "COP / Arbeitszahl",
    flow_temp: "Vorlauftemperatur",
    return_temp: "Rücklauftemperatur",
    intermediate_flow_temp: "Zwischenkreis, Vorlauftemperatur",
    intermediate_return_temp: "Zwischenkreis, Rücklauftemperatur",
    outside_temp: "Außentemperatur",
    compressor: "Verdichterlast",
    fan_speed: "Ventilatordrehzahl",
    thermal_power: "Thermische Leistung (oder { calculate: true, power: …, cop: … })",
    alarm: "Störung (Binary Sensor)",
    message: "Störungstext (Text-Sensor)",
    reason: "Anforderungsgrund – warum sie läuft",
    smart_grid: "Smart-Grid-/SG-Ready-Status",
    cycles_today: "Verdichterstarts heute",
    defrosts_today: "Abtaustarts heute",
    flow_rate: "Volumenstrom",
    top: "Temperatur oben",
    middle: "Temperatur Mitte",
    bottom: "Temperatur unten",
    charge: "Ladezustand",
    temp: "Temperatur",
    target_temp: "Solltemperatur",
    pump: "Umwälzpumpe",
    circulation: "Zirkulationspumpe (Warmwasser)",
    valve: "Mischer",
    room_temp: "Raumtemperatur",
    battery: "Batterie",
    battery_power: "Batterieleistung (+ laden)",
    grid: "Netz",
    grid_power: "Netzleistung (+ Bezug)",
    wallbox: "Wallbox-Leistung",
    house: "Hausverbrauch",
    collector_temp: "Kollektortemperatur",
    yield: "Ertrag",
    type: "Heizflächen-Typ",
    humidity: "Luftfeuchte",
    target_bar: "Abweichungsbalken (Ist vs. Soll)",
    rooms_count: "Räume an diesem Heizkreis",
    room: "Raum",
    yaml_only: "In YAML konfiguriert",
    layouts: {
      compact: "Kompakt · Speicher · 1 Heizkreis",
      "compact-dual": "Kompakt · Speicher · 2 Heizkreise",
      single: "Speicher · 1 Heizkreis",
      dual: "Speicher · 2 Heizkreise",
      triple: "Speicher · 3 Heizkreise",
      quad: "Speicher · 4 Heizkreise",
      dhw: "Speicher · Warmwasser · 1 Heizkreis",
      "dhw-dual": "Speicher · Warmwasser · 2 Heizkreise",
      "dhw-quad": "Speicher · Warmwasser · 4 Heizkreise",
      "pv-single": "PV · Speicher · 1 Heizkreis",
      "pv-dual": "PV · Speicher · 2 Heizkreise",
      "pv-dhw-dual": "PV · Speicher · Warmwasser · 2 Heizkreise",
      "solar-dual": "Solarthermie · Speicher · Warmwasser · 2 Heizkreise",
      full: "Alles · PV · Solarthermie · Warmwasser · 2 Heizkreise",
      "full-quad": "Alles · 4 Heizkreise",
      direct: "Ohne Speicher · 1 Heizkreis",
      "direct-dual": "Ohne Speicher · 2 Heizkreise",
      "direct-dhw": "Ohne Speicher · Warmwasser · 2 Heizkreise",
      narrow: "Schmal · eine Spalte",
    },
    types: {
      radiator: "Heizkörper",
      underfloor: "Fußbodenheizung",
      fancoil: "Gebläsekonvektor",
      pool: "Pool / Schwimmbad",
      generic: "Allgemein",
    },
    heat_curve: "Heizkurve",
    heat_curve_slope: "Heizkurvensteigung (number / input_number)",
    heat_curve_offset: "Heizkurvenverschiebung / Parallelverschiebung (number / input_number)",
  },
  fr: {
    title: "Titre de la carte",
    preset: "Préréglage",
    preset_none: "Aucun — chaque entité à la main",
    preset_hint: "Remplit les champs avec ce que l'intégration publie sur cette instance ; le formulaire montre le résultat et l'enregistre comme entités simples. Ce que vous réglez vous-même l'emporte.",
    presets_idm: "Pompe à chaleur IDM (Navigator, AERO, iPump)",
    preset_found: "Trouvé",
    preset_missing: "Introuvable",
    preset_nothing: "Rien trouvé sur cette instance — l'intégration est-elle configurée ?",
    diag_copy: "Copier le rapport de diagnostic",
    diag_copied: "Copié — le rapport est dans le presse-papiers, prêt pour un ticket.",
    diag_failed: "Le presse-papiers n'est pas disponible ici ; le rapport est dans la console du navigateur.",
    layout: "Disposition",
    animation: "Animer le flux",
    temperature_colors: "Couleurs des tuyaux selon la température",
    controls: "Piloter les entités depuis la carte",
    zoom: "Bouton pour agrandir la carte",
    timeline: "Les 24 dernières heures sur la carte",
    timeline_on: "Une bande sous l'installation : ce qu'elle a fait minute par minute – chauffage, eau chaude, dégivrage, refroidissement ou veille –, gardée dans ce navigateur tant que le tableau de bord est ouvert.",
    flow_speed: "Vitesse du flux",
    electrics_style: "Style du bus d'énergie",
    style: "Style graphique",
    styles_hint: "Change l'apparence de la carte — épaisseurs des traits, angles, remplissages et deux symboles. Rien ne bouge.",
    styles_classic: "Classique",
    styles_technical: "Technique",
    styles_soft: "Douce",
    style_tiles: "Tuiles (classique)",
    flow_threshold: "Zone morte du flux (W)",
    style_flow: "Nœuds ronds sur une ligne",
    style_hub: "Hub d'énergie",
    show_buffer: "Afficher le ballon tampon",
    show_dhw: "Afficher l'eau chaude sanitaire",
    show_pv: "Afficher le photovoltaïque",
    show_solar: "Afficher le solaire thermique",
    show_wood_stove: "Afficher le poêle à bois",
    dhw_source: "Eau chaude sanitaire alimentée par",
    dhw_source_buffer: "Le ballon tampon",
    dhw_source_heatpump: "Directement par la pompe à chaleur, avant le ballon",
    dhw_type: "Eau chaude sanitaire produite par",
    dhw_type_tank: "Un ballon de stockage",
    dhw_type_station: "Une station d'eau fraîche, sans ballon",
    dhw_type_tank_in_tank: "Un ballon intérieur dans le ballon combiné",
    circuit_count: "Circuits de chauffage",
    heatpump: "Pompe à chaleur",
    boiler: "Chaudière",
    pellet_boiler: "Chaudière à granulés",
    district_heat: "Réseau de chaleur",
    hp_kind: "Source de chaleur",
    hp_kind_heatpump: "Pompe à chaleur",
    hp_kind_boiler: "Chaudière — gaz, fioul ou bois",
    hp_kind_pellet: "Chaudière à granulés",
    hp_kind_district: "Réseau de chaleur — un échangeur",
    wood_stove: "Poêle à bois",
    buffer: "Ballon tampon",
    buffer_combined: "Ballon combiné",
    buffer_combined_on: "Un seul ballon pour l'eau chaude et le chauffage : l'eau chaude occupe la zone supérieure du ballon tampon, et la section eau chaude sanitaire décrit cette zone.",
    buffer_separator: "Séparateur hydraulique",
    show_cooling_buffer: "Afficher le ballon de froid",
    cooling_buffer: "Ballon de froid",
    cooling_buffer_on:
      "Un second ballon d'eau glacée à côté du ballon de chauffage : la pompe à chaleur le charge pendant qu'elle refroidit, et un circuit y puise pendant qu'il refroidit aussi.",
    charging: "Charge (pompe à chaleur → ballon de froid)",
    cooling_pump: "Puise dans le ballon de froid",
    buffer_separator_on: "Pas de stockage : un vase mince qui ne fait que découpler la pompe à chaleur des circuits ; son eau est le départ de la pompe à chaleur en haut, le retour en bas.",
    dhw: "Eau chaude sanitaire",
    pv: "Photovoltaïque",
    solar: "Solaire thermique",
    circuit: "Circuit de chauffage",
    name: "Nom",
    entity: "Entité (toucher pour commuter)",
    state_entity: "En marche (capteur binaire)",
    mode: "Mode de fonctionnement (select / climate)",
    status: "État signalé (dégivrage, eau chaude …)",
    changeover_valve: "Vanne d'inversion chauffage / eau chaude",
    boost: "Boost (bouton / interrupteur)",
    aux_heat: "Second générateur de chaleur",
    aux_heat_power: "Second générateur de chaleur, puissance",
    ref_discharge_temp: "Frigorigène, température de refoulement",
    ref_condenser_temp: "Frigorigène, température du condenseur",
    ref_liquid_temp: "Frigorigène, température de la ligne de liquide",
    ref_suction_temp: "Frigorigène, température du gaz aspiré",
    ref_condenser_pressure: "Frigorigène, pression du condenseur",
    ref_suction_pressure: "Frigorigène, pression d'aspiration",
    ref_condensation_temp: "Frigorigène, température de condensation (calculée depuis la haute pression)",
    ref_evaporation_temp: "Frigorigène, température d'évaporation (calculée depuis la basse pression)",
    ref_superheat: "Frigorigène, surchauffe (ou { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Frigorigène, sous-refroidissement (ou { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Afficher le circuit frigorifique",
    fan: "Ventilateur de l'unité extérieure (désactivé pour géo-eau)",
    defrost: "Dégivrage (capteur binaire)",
    defrost_in: "Dégivrage dans (minutes avant le prochain dégivrage)",
    cooling: "Refroidissement (capteur binaire) – force l'affichage froid",
    passive_cooling: "Refroidissement naturel / passif (capteur binaire ou texte d'état)",
    eer: "EER (efficacité en refroidissement)",
    energy_thermal: "Énergie thermique du jour (capteur kWh)",
    energy_electric: "Énergie électrique du jour (capteur kWh)",
    sparkline: "Courbe de tendance",
    heater: "Résistance dans le ballon",
    heater_power: "Puissance de la résistance",
    heater_temp: "Température de la résistance",
    heater_mode: "Mode de la résistance",
    power: "Puissance",
    cop: "COP / efficacité",
    flow_temp: "Température de départ",
    return_temp: "Température de retour",
    intermediate_flow_temp: "Circuit intermédiaire, température de départ",
    intermediate_return_temp: "Circuit intermédiaire, température de retour",
    outside_temp: "Température extérieure",
    compressor: "Charge du compresseur",
    fan_speed: "Vitesse du ventilateur",
    thermal_power: "Puissance thermique (ou { calculate: true, power: …, cop: … })",
    alarm: "Défaut (capteur binaire)",
    message: "Message de défaut (capteur texte)",
    reason: "Motif d'appel – pourquoi ça tourne",
    smart_grid: "État Smart grid / SG-Ready",
    cycles_today: "Démarrages du compresseur aujourd'hui",
    defrosts_today: "Dégivrages aujourd'hui",
    flow_rate: "Débit",
    top: "Température en haut",
    middle: "Température au milieu",
    bottom: "Température en bas",
    charge: "Niveau de charge",
    temp: "Température",
    target_temp: "Température de consigne",
    pump: "Pompe de circulation",
    circulation: "Pompe de circulation d'eau chaude",
    valve: "Vanne de mélange",
    room_temp: "Température ambiante",
    battery: "Batterie",
    battery_power: "Puissance batterie (+ charge)",
    grid: "Réseau",
    grid_power: "Puissance réseau (+ import)",
    wallbox: "Puissance de la borne",
    house: "Consommation de la maison",
    collector_temp: "Température du capteur",
    yield: "Production",
    type: "Type d'émetteur",
    humidity: "Humidité",
    target_bar: "Barre d'écart (consigne vs. mesure)",
    rooms_count: "Pièces sur ce circuit",
    room: "Pièce",
    yaml_only: "Configuré en YAML",
    layouts: {
      compact: "Compact · ballon · 1 circuit",
      "compact-dual": "Compact · ballon · 2 circuits",
      single: "Ballon · 1 circuit",
      dual: "Ballon · 2 circuits",
      triple: "Ballon · 3 circuits",
      quad: "Ballon · 4 circuits",
      dhw: "Ballon · eau chaude · 1 circuit",
      "dhw-dual": "Ballon · eau chaude · 2 circuits",
      "dhw-quad": "Ballon · eau chaude · 4 circuits",
      "pv-single": "PV · ballon · 1 circuit",
      "pv-dual": "PV · ballon · 2 circuits",
      "pv-dhw-dual": "PV · ballon · eau chaude · 2 circuits",
      "solar-dual": "Solaire · ballon · eau chaude · 2 circuits",
      full: "Tout · PV · solaire · eau chaude · 2 circuits",
      "full-quad": "Tout · 4 circuits",
      direct: "Sans ballon · 1 circuit",
      "direct-dual": "Sans ballon · 2 circuits",
      "direct-dhw": "Sans ballon · eau chaude · 2 circuits",
      narrow: "Étroit · une colonne",
    },
    types: {
      radiator: "Radiateurs",
      underfloor: "Plancher chauffant",
      fancoil: "Ventilo-convecteur",
      pool: "Piscine",
      generic: "Générique",
    },
    heat_curve: "Courbe de chauffe",
    heat_curve_slope: "Pente de la courbe de chauffe (number / input_number)",
    heat_curve_offset: "Décalage de la courbe de chauffe (number / input_number)",
  },
  it: {
    title: "Titolo della carta",
    preset: "Preset",
    preset_none: "Nessuno — ogni entità a mano",
    preset_hint: "Compila i campi con ciò che l'integrazione pubblica su questa istanza; il modulo mostra il risultato e lo salva come entità semplici. Ciò che imposti tu vince.",
    presets_idm: "Pompa di calore IDM (Navigator, AERO, iPump)",
    preset_found: "Trovato",
    preset_missing: "Non trovato",
    preset_nothing: "Nulla trovato su questa istanza: l'integrazione è configurata?",
    diag_copy: "Copia il rapporto diagnostico",
    diag_copied: "Copiato — il rapporto è negli appunti, pronto per una segnalazione.",
    diag_failed: "Gli appunti non sono disponibili qui; il rapporto è nella console del browser.",
    layout: "Layout",
    animation: "Anima il flusso",
    temperature_colors: "Colora le tubazioni secondo la temperatura",
    controls: "Comanda le entità dalla carta",
    zoom: "Pulsante per ingrandire la carta",
    timeline: "Le ultime 24 ore sulla scheda",
    timeline_on: "Una striscia sotto l'impianto: cosa ha fatto minuto per minuto – riscaldamento, acqua calda, sbrinamento, raffrescamento o standby –, tenuta in questo browser finché il pannello è aperto.",
    flow_speed: "Velocità del flusso",
    electrics_style: "Stile del bus energetico",
    style: "Stile grafico",
    styles_hint: "Cambia l'aspetto della carta — spessori delle linee, angoli, riempimenti e due simboli. Nulla si sposta.",
    styles_classic: "Classico",
    styles_technical: "Tecnico",
    styles_soft: "Morbido",
    style_tiles: "Riquadri (classico)",
    flow_threshold: "Zona morta del flusso (W)",
    style_flow: "Nodi rotondi su una linea",
    style_hub: "Hub energetico",
    show_buffer: "Mostra il puffer",
    show_dhw: "Mostra l'acqua calda",
    show_pv: "Mostra il fotovoltaico",
    show_solar: "Mostra il solare termico",
    show_wood_stove: "Mostra la stufa a legna",
    dhw_source: "Acqua calda sanitaria alimentata da",
    dhw_source_buffer: "Il puffer",
    dhw_source_heatpump: "Direttamente dalla pompa di calore, prima del puffer",
    dhw_type: "Acqua calda sanitaria prodotta da",
    dhw_type_tank: "Un serbatoio",
    dhw_type_station: "Una stazione per acqua fresca, senza serbatoio",
    dhw_type_tank_in_tank: "Un serbatoio interno nel puffer combinato",
    circuit_count: "Circuiti di riscaldamento",
    heatpump: "Pompa di calore",
    boiler: "Caldaia",
    pellet_boiler: "Caldaia a pellet",
    district_heat: "Teleriscaldamento",
    hp_kind: "Generatore di calore",
    hp_kind_heatpump: "Pompa di calore",
    hp_kind_boiler: "Caldaia — gas, olio o legna",
    hp_kind_pellet: "Caldaia a pellet",
    hp_kind_district: "Teleriscaldamento — uno scambiatore",
    wood_stove: "Stufa a legna",
    buffer: "Puffer",
    buffer_combined: "Puffer combinato",
    buffer_combined_on: "Un solo serbatoio per acqua calda e riscaldamento: l'acqua calda sta nella zona superiore del puffer, e la sezione acqua calda sanitaria descrive quella zona.",
    buffer_separator: "Separatore idraulico",
    show_cooling_buffer: "Mostra il puffer di raffreddamento",
    cooling_buffer: "Puffer di raffreddamento",
    cooling_buffer_on:
      "Un secondo serbatoio di acqua fredda accanto al puffer di riscaldamento: la pompa di calore lo carica mentre raffredda, e un circuito attinge da esso mentre raffredda a sua volta.",
    charging: "Carica (pompa di calore → puffer di raffreddamento)",
    cooling_pump: "Attinge dal puffer di raffreddamento",
    buffer_separator_on: "Nessun accumulo: un vaso sottile che sola la pompa di calore dai circuiti; la sua acqua è il mandato della pompa di calore in alto, il ritorno in basso.",
    dhw: "Acqua calda sanitaria",
    pv: "Fotovoltaico",
    solar: "Solare termico",
    circuit: "Circuito di riscaldamento",
    name: "Nome",
    entity: "Entità (tocca per commutare)",
    state_entity: "In funzione (sensore binario)",
    mode: "Modalità di funzionamento (select / climate)",
    status: "Stato riportato (sbrinamento, acqua calda …)",
    changeover_valve: "Valvola di commutazione riscaldamento / acqua calda",
    boost: "Boost (pulsante / interruttore)",
    aux_heat: "Secondo generatore di calore",
    aux_heat_power: "Secondo generatore di calore, potenza",
    ref_discharge_temp: "Refrigerante, temperatura gas in mandata",
    ref_condenser_temp: "Refrigerante, temperatura condensatore",
    ref_liquid_temp: "Refrigerante, temperatura linea liquido",
    ref_suction_temp: "Refrigerante, temperatura gas aspirato",
    ref_condenser_pressure: "Refrigerante, pressione condensatore",
    ref_suction_pressure: "Refrigerante, pressione aspirazione",
    ref_condensation_temp: "Refrigerante, temperatura di condensazione (calcolata dalla pressione alta)",
    ref_evaporation_temp: "Refrigerante, temperatura di evaporazione (calcolata dalla pressione bassa)",
    ref_superheat: "Refrigerante, surriscaldamento (oppure { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Refrigerante, sottoraffreddamento (oppure { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Mostra il circuito frigorifero",
    fan: "Ventilatore unità esterna (off per sonde geotermiche)",
    defrost: "Sbrinamento (sensore binario)",
    defrost_in: "Sbrinamento tra (minuti al prossimo sbrinamento)",
    cooling: "Raffrescamento (sensore binario) – forza l'aspetto raffrescamento",
    passive_cooling: "Raffrescamento naturale / passivo (sensore binario o testo di stato)",
    eer: "EER (efficienza in raffrescamento)",
    energy_thermal: "Energia termica di oggi (sensore kWh)",
    energy_electric: "Energia elettrica di oggi (sensore kWh)",
    sparkline: "Curva di tendenza",
    heater: "Resistenza nel puffer",
    heater_power: "Potenza della resistenza",
    heater_temp: "Temperatura della resistenza",
    heater_mode: "Modalità della resistenza",
    power: "Potenza",
    cop: "COP / efficienza",
    flow_temp: "Temperatura di mandata",
    return_temp: "Temperatura di ritorno",
    intermediate_flow_temp: "Circuito intermedio, temperatura di mandata",
    intermediate_return_temp: "Circuito intermedio, temperatura di ritorno",
    outside_temp: "Temperatura esterna",
    compressor: "Carico del compressore",
    fan_speed: "Velocità ventola",
    thermal_power: "Potenza termica (oppure { calculate: true, power: …, cop: … })",
    alarm: "Guasto (sensore binario)",
    message: "Messaggio di guasto (sensore testo)",
    reason: "Motivo di funzionamento – perché gira",
    smart_grid: "Stato Smart grid / SG-Ready",
    cycles_today: "Avvii compressore oggi",
    defrosts_today: "Sbrinamenti oggi",
    flow_rate: "Portata",
    top: "Temperatura in alto",
    middle: "Temperatura al centro",
    bottom: "Temperatura in basso",
    charge: "Livello di carica",
    temp: "Temperatura",
    target_temp: "Temperatura desiderata",
    pump: "Pompa di circolazione",
    circulation: "Pompa di circolazione dell'acqua calda",
    valve: "Valvola miscelatrice",
    room_temp: "Temperatura ambiente",
    battery: "Batteria",
    battery_power: "Potenza batteria (+ carica)",
    grid: "Rete",
    grid_power: "Potenza rete (+ prelievo)",
    wallbox: "Potenza wallbox",
    house: "Consumi casa",
    collector_temp: "Temperatura collettore",
    yield: "Rendimento",
    type: "Tipo di emettitore",
    humidity: "Umidità",
    target_bar: "Barra scostamento (setpoint vs. misura)",
    rooms_count: "Stanze su questo circuito",
    room: "Stanza",
    yaml_only: "Configurato in YAML",
    layouts: {
      compact: "Compatto · puffer · 1 circuito",
      "compact-dual": "Compatto · puffer · 2 circuiti",
      single: "Puffer · 1 circuito",
      dual: "Puffer · 2 circuiti",
      triple: "Puffer · 3 circuiti",
      quad: "Puffer · 4 circuiti",
      dhw: "Puffer · acqua calda · 1 circuito",
      "dhw-dual": "Puffer · acqua calda · 2 circuiti",
      "dhw-quad": "Puffer · acqua calda · 4 circuiti",
      "pv-single": "PV · puffer · 1 circuito",
      "pv-dual": "PV · puffer · 2 circuiti",
      "pv-dhw-dual": "PV · puffer · acqua calda · 2 circuiti",
      "solar-dual": "Solare · puffer · acqua calda · 2 circuiti",
      full: "Tutto · PV · solare · acqua calda · 2 circuiti",
      "full-quad": "Tutto · 4 circuiti",
      direct: "Senza puffer · 1 circuito",
      "direct-dual": "Senza puffer · 2 circuiti",
      "direct-dhw": "Senza puffer · acqua calda · 2 circuiti",
      narrow: "Stretto · una colonna",
    },
    types: {
      radiator: "Radiatori",
      underfloor: "Pavimento radiante",
      fancoil: "Ventilconvettore",
      pool: "Piscina",
      generic: "Generico",
    },
    heat_curve: "Curva di riscaldamento",
    heat_curve_slope: "Pendenza della curva (number / input_number)",
    heat_curve_offset: "Offset della curva (number / input_number)",
  },
  nl: {
    title: "Kaarttitel",
    preset: "Voorinstelling",
    preset_none: "Geen — elke entiteit met de hand",
    preset_hint: "Vult de velden met wat de integratie op deze instantie publiceert; het formulier toont het resultaat en slaat het op als gewone entiteiten. Wat je zelf invult wint.",
    presets_idm: "IDM-warmtepomp (Navigator, AERO, iPump)",
    preset_found: "Gevonden",
    preset_missing: "Niet gevonden",
    preset_nothing: "Niets gevonden op deze instantie — is de integratie ingesteld?",
    diag_copy: "Diagnostisch rapport kopiëren",
    diag_copied: "Gekopieerd — het rapport staat op het klembord, klaar voor een issue.",
    diag_failed: "Het klembord is hier niet beschikbaar; het rapport staat in de console van de browser.",
    layout: "Layout",
    animation: "Animatie van de stroom",
    temperature_colors: "Kleur leidingen op temperatuur",
    controls: "Bedien entiteiten vanaf de kaart",
    zoom: "Knop om de kaart te vergroten",
    timeline: "De afgelopen 24 uur op de kaart",
    timeline_on: "Een strook onder de installatie: wat hij minuut voor minuut deed – verwarmen, warm water, ontdooien, koelen of stand-by –, in deze browser bewaard zolang het dashboard open is.",
    flow_speed: "Stroomsnelheid",
    electrics_style: "Stijl van de energiebus",
    style: "Grafische stijl",
    styles_hint: "Verandert hoe de kaart eruitziet — lijndikten, hoeken, vullingen en twee symbolen. Niets verschuift.",
    styles_classic: "Klassiek",
    styles_technical: "Technisch",
    styles_soft: "Zacht",
    style_tiles: "Tegels (klassiek)",
    flow_threshold: "Dode zone van de stroom (W)",
    style_flow: "Ronde knooppunten op een lijn",
    style_hub: "Energiehub",
    show_buffer: "Toon buffervat",
    show_dhw: "Toon warm water",
    show_pv: "Toon zonnepanelen",
    show_solar: "Toon zonnewarmte",
    show_wood_stove: "Toon houtkachel",
    dhw_source: "Warm tapwater gevoed door",
    dhw_source_buffer: "Het buffervat",
    dhw_source_heatpump: "Rechtstreeks door de warmtepomp, vóór het buffervat",
    dhw_type: "Warm tapwater gemaakt door",
    dhw_type_tank: "Een boiler",
    dhw_type_station: "Een verswaterstation, zonder boiler",
    dhw_type_tank_in_tank: "Een binnenvat in het gecombineerde vat",
    circuit_count: "Verwarmingskringen",
    heatpump: "Warmtepomp",
    boiler: "CV-ketel",
    pellet_boiler: "Pelletketel",
    district_heat: "Stadsverwarming",
    hp_kind: "Warmtebron",
    hp_kind_heatpump: "Warmtepomp",
    hp_kind_boiler: "CV-ketel — gas, olie of hout",
    hp_kind_pellet: "Pelletketel",
    hp_kind_district: "Stadsverwarming — een warmtewisselaar",
    wood_stove: "Houtkachel",
    buffer: "Buffervat",
    buffer_combined: "Gecombineerd vat",
    buffer_combined_on: "Eén vat voor warm water en verwarming: het warm water zit in de bovenste zone van het buffervat, en het warmwateronderdeel beschrijft die zone.",
    buffer_separator: "Hydraulische scheider",
    show_cooling_buffer: "Koelbuffervat tonen",
    cooling_buffer: "Koelbuffervat",
    cooling_buffer_on:
      "Een tweede tank voor koud water naast de verwarmingsbuffer: de warmtepomp laadt hem terwijl ze koelt, en een circuit put uit hem terwijl het ook koelt.",
    charging: "Laden (warmtepomp → koelbuffervat)",
    cooling_pump: "Put uit het koelbuffervat",
    buffer_separator_on: "Geen opslag: een slank vat dat alleen de warmtepomp van de kringen ontkoppelt; zijn water is de aanvoer van de warmtepomp boven, het retour onder.",
    dhw: "Warm tapwater",
    pv: "Zonnepanelen",
    solar: "Zonnewarmte",
    circuit: "Verwarmingskring",
    name: "Naam",
    entity: "Entiteit (tikken om te schakelen)",
    state_entity: "In bedrijf (binaire sensor)",
    mode: "Bedrijfsmodus (select / climate)",
    status: "Gerapporteerde status (ontdooien, warm water …)",
    changeover_valve: "Omschakelklep verwarming / warm water",
    boost: "Boost (knop / schakelaar)",
    aux_heat: "Tweede warmtebron",
    aux_heat_power: "Tweede warmtebron, vermogen",
    ref_discharge_temp: "Koudemiddel, persgastemperatuur",
    ref_condenser_temp: "Koudemiddel, condensortemperatuur",
    ref_liquid_temp: "Koudemiddel, vloeistoflijntemperatuur",
    ref_suction_temp: "Koudemiddel, zuiggastemperatuur",
    ref_condenser_pressure: "Koudemiddel, condensordruk",
    ref_suction_pressure: "Koudemiddel, zuigdruk",
    ref_condensation_temp: "Koudemiddel, condensatietemperatuur (berekend uit de hoge druk)",
    ref_evaporation_temp: "Koudemiddel, verdampingstemperatuur (berekend uit de lage druk)",
    ref_superheat: "Koudemiddel, oververhitting (of { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Koudemiddel, onderkoeling (of { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Toon het koudemiddelcircuit",
    fan: "Ventilator van het buitenunit (uit bij bodem- of waterwarmte)",
    defrost: "Ontdooien (binaire sensor)",
    defrost_in: "Ontdooien over (minuten tot de volgende ontdooiing)",
    cooling: "Koelen (binaire sensor) – forceert de koelweergave",
    passive_cooling: "Natuurlijk / passief koelen (binaire sensor of statustekst)",
    eer: "EER (koelrendement)",
    energy_thermal: "Warmte-energie vandaag (kWh-sensor)",
    energy_electric: "Elektrische energie vandaag (kWh-sensor)",
    sparkline: "Trendlijn",
    heater: "Element in het vat",
    heater_power: "Vermogen van het element",
    heater_temp: "Temperatuur van het element",
    heater_mode: "Modus van het element",
    power: "Vermogen",
    cop: "COP / rendement",
    flow_temp: "Aanvoertemperatuur",
    return_temp: "Retourtemperatuur",
    intermediate_flow_temp: "Tussencircuit, aanvoertemperatuur",
    intermediate_return_temp: "Tussencircuit, retourtemperatuur",
    outside_temp: "Buitentemperatuur",
    compressor: "Compressorbelasting",
    fan_speed: "Ventilatorsnelheid",
    thermal_power: "Warmtevermogen (of { calculate: true, power: …, cop: … })",
    alarm: "Storing (binaire sensor)",
    message: "Storingsmelding (tekstsensor)",
    reason: "Aanleiding – waarom hij draait",
    smart_grid: "Smart grid / SG-Ready-status",
    cycles_today: "Compressorstarts vandaag",
    defrosts_today: "Ontdooibeurten vandaag",
    flow_rate: "Debiet",
    top: "Temperatuur boven",
    middle: "Temperatuur midden",
    bottom: "Temperatuur onder",
    charge: "Laadstand",
    temp: "Temperatuur",
    target_temp: "Gewenste temperatuur",
    pump: "Circulatiepomp",
    circulation: "Warmwatercirculatiepomp",
    valve: "Mengklep",
    room_temp: "Kamertemperatuur",
    battery: "Batterij",
    battery_power: "Batterijvermogen (+ laden)",
    grid: "Net",
    grid_power: "Netvermogen (+ afname)",
    wallbox: "Laadpaalvermogen",
    house: "Huisverbruik",
    collector_temp: "Collectortemperatuur",
    yield: "Opbrengst",
    type: "Afgifetype",
    humidity: "Vochtigheid",
    target_bar: "Afwijkingsbalk (ruimte vs. doel)",
    rooms_count: "Kamers op dit circuit",
    room: "Kamer",
    yaml_only: "In YAML ingesteld",
    layouts: {
      compact: "Compact · vat · 1 kring",
      "compact-dual": "Compact · vat · 2 kringen",
      single: "Vat · 1 kring",
      dual: "Vat · 2 kringen",
      triple: "Vat · 3 kringen",
      quad: "Vat · 4 kringen",
      dhw: "Vat · warm water · 1 kring",
      "dhw-dual": "Vat · warm water · 2 kringen",
      "dhw-quad": "Vat · warm water · 4 kringen",
      "pv-single": "PV · vat · 1 kring",
      "pv-dual": "PV · vat · 2 kringen",
      "pv-dhw-dual": "PV · vat · warm water · 2 kringen",
      "solar-dual": "Zonnewarmte · vat · warm water · 2 kringen",
      full: "Alles · PV · zonnewarmte · warm water · 2 kringen",
      "full-quad": "Alles · 4 kringen",
      direct: "Zonder vat · 1 kring",
      "direct-dual": "Zonder vat · 2 kringen",
      "direct-dhw": "Zonder vat · warm water · 2 kringen",
      narrow: "Smal · één kolom",
    },
    types: {
      radiator: "Radiatoren",
      underfloor: "Vloerverwarming",
      fancoil: "Fancoil",
      pool: "Zwembad",
      generic: "Algemeen",
    },
    heat_curve: "Verwarmingscurve",
    heat_curve_slope: "Helling van de verwarmingscurve (number / input_number)",
    heat_curve_offset: "Verschuiving van de verwarmingscurve (number / input_number)",
  },
  pl: {
    title: "Tytuł karty",
    preset: "Szablon",
    preset_none: "Brak — każda encja ręcznie",
    preset_hint: "Wypełnia pola tym, co integracja publikuje na tej instancji; formularz pokazuje wynik i zapisuje go jako zwykłe encje. To, co ustawisz sam, wygrywa.",
    presets_idm: "Pompa ciepła IDM (Navigator, AERO, iPump)",
    preset_found: "Znaleziono",
    preset_missing: "Nie znaleziono",
    preset_nothing: "Nic nie znaleziono w tej instancji — czy integracja jest skonfigurowana?",
    diag_copy: "Kopiuj raport diagnostyczny",
    diag_copied: "Skopiowano — raport jest w schowku, gotowy na zgłoszenie.",
    diag_failed: "Schowek nie jest tu dostępny; raport jest w konsoli przeglądarki.",
    layout: "Układ",
    animation: "Animuj przepływ",
    temperature_colors: "Koloruj rury według temperatury",
    controls: "Steruj encjami z karty",
    zoom: "Przycisk powiększenia karty",
    timeline: "Ostatnie 24 godziny na karcie",
    timeline_on: "Pasek pod instalacją: co robiła minuta po minucie – ogrzewanie, ciepła woda, odmrażanie, chłodzenie czy czuwanie –, przechowywany w tej przeglądarce, dopóki pulpit jest otwarty.",
    flow_speed: "Prędkość przepływu",
    electrics_style: "Styl magistrali energetycznej",
    style: "Styl graficzny",
    styles_hint: "Zmienia wygląd karty — grubość linii, narożniki, wypełnienia i dwa symbole. Nic się nie przesuwa.",
    styles_classic: "Klasyczny",
    styles_technical: "Techniczny",
    styles_soft: "Miękki",
    style_tiles: "Kafelki (klasycznie)",
    flow_threshold: "Strefa martwa przepływu (W)",
    style_flow: "Okrągłe węzły na linii",
    style_hub: "Hub energii",
    show_buffer: "Pokaż zasobnik buforowy",
    show_dhw: "Pokaż ciepłą wodę użytkową",
    show_pv: "Pokaż fotowoltaikę",
    show_solar: "Pokaż kolektory słoneczne",
    show_wood_stove: "Pokaż piec na drewno",
    dhw_source: "Ciepła woda użytkowa zasilana z",
    dhw_source_buffer: "Zasobnika buforowego",
    dhw_source_heatpump: "Bezpośrednio z pompy ciepła, przed zasobnikiem",
    dhw_type: "Ciepła woda użytkowa wytwarzana przez",
    dhw_type_tank: "Zasobnik",
    dhw_type_station: "Stację ciepłej wody użytkowej, bez zasobnika",
    dhw_type_tank_in_tank: "Wewnętrzny zasobnik w zasobniku łączonym",
    circuit_count: "Obiegi grzewcze",
    heatpump: "Pompa ciepła",
    boiler: "Kocioł",
    pellet_boiler: "Kocioł na pelet",
    district_heat: "Sieć cieplna",
    hp_kind: "Źródło ciepła",
    hp_kind_heatpump: "Pompa ciepła",
    hp_kind_boiler: "Kocioł — gaz, olej lub drewno",
    hp_kind_pellet: "Kocioł na pelet",
    hp_kind_district: "Sieć cieplna — wymiennik ciepła",
    wood_stove: "Piec na drewno",
    buffer: "Zasobnik buforowy",
    buffer_combined: "Zasobnik łączony",
    buffer_combined_on: "Jeden zasobnik dla ciepłej wody i ogrzewania: ciepła woda znajduje się w górnej strefie zasobnika buforowego, a sekcja ciepłej wody opisuje tę strefę.",
    buffer_separator: "Separator hydrauliczny",
    show_cooling_buffer: "Pokaż bufor chłodniczy",
    cooling_buffer: "Bufor chłodniczy",
    cooling_buffer_on:
      "Drugi zbiornik na schłodzoną wodę obok zasobnika grzewczego: pompa ciepła ładuje go, gdy chłodzi, a obieg pobiera z niego wodę, gdy również chłodzi.",
    charging: "Ładowanie (pompa ciepła → bufor chłodniczy)",
    cooling_pump: "Pobiera z bufora chłodniczego",
    buffer_separator_on: "Bez magazynowania: smukłe naczynie, które tylko oddziela pompę ciepła od obiegów; jego woda to zasilanie pompy u góry, powrót na dole.",
    dhw: "Ciepła woda użytkowa",
    pv: "Fotowoltaika",
    solar: "Kolektory słoneczne",
    circuit: "Obieg grzewczy",
    name: "Nazwa",
    entity: "Encja (stuknij, aby przełączyć)",
    state_entity: "Praca (sensor binarny)",
    mode: "Tryb pracy (select / climate)",
    status: "Zgłaszany stan (odmrażanie, ciepła woda …)",
    changeover_valve: "Zawór przełączający ogrzewanie / ciepła woda",
    boost: "Boost (przycisk / przełącznik)",
    aux_heat: "Drugie źródło ciepła",
    aux_heat_power: "Drugie źródło ciepła, moc",
    ref_discharge_temp: "Czynnik, temperatura gazu tłocznego",
    ref_condenser_temp: "Czynnik, temperatura skraplacza",
    ref_liquid_temp: "Czynnik, temperatura linii cieczy",
    ref_suction_temp: "Czynnik, temperatura gazu ssanego",
    ref_condenser_pressure: "Czynnik, ciśnienie skraplania",
    ref_suction_pressure: "Czynnik, ciśnienie ssania",
    ref_condensation_temp: "Czynnik, temperatura kondensacji (liczona z wysokiego ciśnienia)",
    ref_evaporation_temp: "Czynnik, temperatura parowania (liczona z niskiego ciśnienia)",
    ref_superheat: "Czynnik, przegrzanie (lub { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Czynnik, podchłodzenie (lub { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Pokaż obieg czynnika",
    fan: "Wentylator jednostki zewnętrznej (wyłączony dla pomp glikol/woda)",
    defrost: "Odmrażanie (sensor binarny)",
    defrost_in: "Odmrażanie za (minuty do następnego odmrażania)",
    cooling: "Chłodzenie (sensor binarny) – wymusza wygląd chłodzenia",
    passive_cooling: "Chłodzenie naturalne / pasywne (sensor binarny lub tekst stanu)",
    eer: "EER (sprawność chłodnicza)",
    energy_thermal: "Energia cieplna dzisiaj (sensor kWh)",
    energy_electric: "Energia elektryczna dzisiaj (sensor kWh)",
    sparkline: "Krzywa trendu",
    heater: "Grzałka w zasobniku",
    heater_power: "Moc grzałki",
    heater_temp: "Temperatura grzałki",
    heater_mode: "Tryb grzałki",
    power: "Moc",
    cop: "COP / sprawność",
    flow_temp: "Temperatura zasilania",
    return_temp: "Temperatura powrotu",
    intermediate_flow_temp: "Obieg pośredni, temperatura zasilania",
    intermediate_return_temp: "Obieg pośredni, temperatura powrotu",
    outside_temp: "Temperatura zewnętrzna",
    compressor: "Obciążenie sprężarki",
    fan_speed: "Prędkość wentylatora",
    thermal_power: "Moc cieplna (lub { calculate: true, power: …, cop: … })",
    alarm: "Awaria (sensor binarny)",
    message: "Komunikat awarii (sensor tekstowy)",
    reason: "Powód pracy – dlaczego działa",
    smart_grid: "Stan Smart grid / SG-Ready",
    cycles_today: "Starty sprężarki dzisiaj",
    defrosts_today: "Odmrożenia dzisiaj",
    flow_rate: "Przepływ",
    top: "Temperatura u góry",
    middle: "Temperatura w środku",
    bottom: "Temperatura na dole",
    charge: "Poziom naładowania",
    temp: "Temperatura",
    target_temp: "Temperatura zadana",
    pump: "Pompa obiegowa",
    circulation: "Pompa cyrkulacji ciepłej wody",
    valve: "Zawór mieszający",
    room_temp: "Temperatura w pomieszczeniu",
    battery: "Bateria",
    battery_power: "Moc baterii (+ ładowanie)",
    grid: "Sieć",
    grid_power: "Moc sieci (+ pobór)",
    wallbox: "Moc ładowarki",
    house: "Zużycie domu",
    collector_temp: "Temperatura kolektora",
    yield: "Uzysk",
    type: "Typ grzejnika",
    humidity: "Wilgotność",
    target_bar: "Pasek odchylenia (pomiar vs. zadana)",
    rooms_count: "Pokoje na tym obiegu",
    room: "Pokój",
    yaml_only: "Skonfigurowane w YAML",
    layouts: {
      compact: "Kompaktowo · zasobnik · 1 obieg",
      "compact-dual": "Kompaktowo · zasobnik · 2 obiegi",
      single: "Zasobnik · 1 obieg",
      dual: "Zasobnik · 2 obiegi",
      triple: "Zasobnik · 3 obiegi",
      quad: "Zasobnik · 4 obiegi",
      dhw: "Zasobnik · c.w.u. · 1 obieg",
      "dhw-dual": "Zasobnik · c.w.u. · 2 obiegi",
      "dhw-quad": "Zasobnik · c.w.u. · 4 obiegi",
      "pv-single": "PV · zasobnik · 1 obieg",
      "pv-dual": "PV · zasobnik · 2 obiegi",
      "pv-dhw-dual": "PV · zasobnik · c.w.u. · 2 obiegi",
      "solar-dual": "Kolektory · zasobnik · c.w.u. · 2 obiegi",
      full: "Wszystko · PV · kolektory · c.w.u. · 2 obiegi",
      "full-quad": "Wszystko · 4 obiegi",
      direct: "Bez zasobnika · 1 obieg",
      "direct-dual": "Bez zasobnika · 2 obiegi",
      "direct-dhw": "Bez zasobnika · c.w.u. · 2 obiegi",
      narrow: "Wąski · jedna kolumna",
    },
    types: {
      radiator: "Grzejniki",
      underfloor: "Ogrzewanie podłogowe",
      fancoil: "Wentylator konwektorowy",
      pool: "Basen",
      generic: "Ogólny",
    },
    heat_curve: "Krzywa grzania",
    heat_curve_slope: "Nachylenie krzywej grzania (number / input_number)",
    heat_curve_offset: "Przesunięcie krzywej grzania (number / input_number)",
  },
  cs: {
    title: "Název karty",
    preset: "Předvolba",
    preset_none: "Žádná — každá entita ručně",
    preset_hint: "Vyplní pole podle toho, co integrace na této instalaci publikuje; formulář zobrazí výsledek a uloží jej jako obyčejné entity. To, co nastavíte sami, má přednost.",
    presets_idm: "Tepelné čerpadlo IDM (Navigator, AERO, iPump)",
    preset_found: "Nalezeno",
    preset_missing: "Nenalezeno",
    preset_nothing: "V této instanci nic nenalezeno — je integrace nastavena?",
    heat_curve: "Ekvitermní křivka",
    heat_curve_slope: "Sklon ekvitermní křivky (number / input_number)",
    heat_curve_offset: "Posun ekvitermní křivky (number / input_number)",
    diag_copy: "Kopírovat diagnostickou zprávu",
    diag_copied: "Zkopírováno — zpráva je ve schránce, připravená pro hlášení chyby.",
    diag_failed: "Schránka zde není dostupná; zpráva je místo toho v konzoli prohlížeče.",
    layout: "Rozvržení",
    animation: "Animovat tok",
    temperature_colors: "Barvit potrubí podle teploty",
    controls: "Ovládat entity z karty",
    zoom: "Tlačítko pro zvětšení karty",
    timeline: "Posledních 24 hodin na kartě",
    timeline_on: "Pruh pod zařízením: co dělalo minutu po minutě — topení, teplá voda, odmrazování, chlazení nebo pohotovost — ukládané v tomto prohlížeči, dokud je panel otevřený.",
    flow_speed: "Rychlost toku",
    electrics_style: "Styl energetické sběrnice",
    style: "Grafický styl",
    styles_hint: "Mění, jak karta vypadá — tloušťku čar, rohy, výplně a dva symboly. Nic se neposouvá.",
    styles_classic: "Klasický",
    styles_technical: "Technický",
    styles_soft: "Měkký",
    style_tiles: "Dlaždice (klasické)",
    flow_threshold: "Necitlivost toku výkonu (W)",
    style_flow: "Kulaté uzly na lince",
    style_hub: "Energetický uzel",
    show_buffer: "Zobrazit akumulační nádrž",
    show_dhw: "Zobrazit teplou vodu",
    show_pv: "Zobrazit fotovoltaiku",
    show_solar: "Zobrazit solární termiku",
    show_wood_stove: "Zobrazit krbová kamna",
    dhw_source: "Teplá voda napájená z",
    dhw_source_buffer: "Akumulační nádrže",
    dhw_source_heatpump: "Přímo z tepelného čerpadla, před nádrží",
    dhw_type: "Teplá voda připravovaná",
    dhw_type_tank: "Zásobníkovou nádrží",
    dhw_type_station: "Průtokovou stanicí, bez zásobníku",
    dhw_type_tank_in_tank: "Vnitřní nádrží v kombinovaném zásobníku",
    circuit_count: "Topné okruhy",
    heatpump: "Tepelné čerpadlo",
    boiler: "Kotel",
    pellet_boiler: "Peletový kotel",
    district_heat: "Dálkové vytápění",
    hp_kind: "Zdroj tepla",
    hp_kind_heatpump: "Tepelné čerpadlo",
    hp_kind_boiler: "Kotel — plyn, olej nebo dřevo",
    hp_kind_pellet: "Peletový kotel",
    hp_kind_district: "Dálkové vytápění — výměník tepla",
    wood_stove: "Krbová kamna",
    buffer: "Akumulační nádrž",
    buffer_combined: "Kombinovaná nádrž",
    buffer_combined_on: "Jedna nádrž pro teplou vodu i topení: teplá voda je v horní zóně nádrže a sekce teplé vody tuto zónu popisuje.",
    buffer_separator: "Hydraulický oddělovač",
    show_cooling_buffer: "Zobrazit chladicí buffer",
    cooling_buffer: "Chladicí buffer",
    cooling_buffer_on:
      "Druhá nádrž na chlazenou vodu vedle topinné nádrže: tepelné čerpadlo ji nabíjí, když chladí, a okruh z ní čerpá, když také chladí.",
    charging: "Nabíjení (tepelné čerpadlo → chladicí buffer)",
    cooling_pump: "Čerpá z chladicího bufferu",
    buffer_separator_on: "Bez akumulace, štíhlá nádoba, která pouze hydraulicky odděluje tepelné čerpadlo od okruhů: její voda je přívod z čerpadla nahoře a zpátečka dole.",
    dhw: "Teplá voda",
    pv: "Fotovoltaika",
    solar: "Solární termika",
    circuit: "Topný okruh",
    name: "Název",
    entity: "Entita (klepnutím přepnout)",
    state_entity: "Běh (binární senzor)",
    mode: "Provozní režim (select / climate)",
    status: "Hlášený stav (odmrazování, teplá voda …)",
    changeover_valve: "Přepínací ventil topení / teplá voda",
    boost: "Boost (tlačítko / spínač)",
    aux_heat: "Druhý zdroj tepla",
    aux_heat_power: "Druhý zdroj tepla, výkon",
    ref_discharge_temp: "Chladivo, teplota výtlačného plynu",
    ref_condenser_temp: "Chladivo, teplota kondenzátoru",
    ref_liquid_temp: "Chladivo, teplota kapaliny",
    ref_suction_temp: "Chladivo, teplota sacího plynu",
    ref_condenser_pressure: "Chladivo, tlak kondenzátoru",
    ref_suction_pressure: "Chladivo, sací tlak",
    ref_condensation_temp: "Chladivo, kondenzační teplota (vypočtená z vysokého tlaku)",
    ref_evaporation_temp: "Chladivo, vypařovací teplota (vypočtená z nízkého tlaku)",
    ref_superheat: "Chladivo, přehřátí (nebo { calculate: true, suction: …, evaporation: … })",
    ref_subcooling: "Chladivo, podchlazení (nebo { calculate: true, condensation: …, liquid: … })",
    ref_circuit: "Zobrazit okruh chladiva",
    fan: "Ventilátor venkovní jednotky (vypnuto pro země/vodu)",
    defrost: "Odmrazování (binární senzor)",
    defrost_in: "Odmrazování za (minuty do dalšího odmrazení)",
    cooling: "Chlazení (binární senzor) - vynutí vzhled chlazení",
    passive_cooling: "Přirozené / pasivní chlazení (binární senzor nebo text stavu)",
    eer: "EER (chladicí účinnost)",
    energy_thermal: "Tepelná energie dnes (senzor kWh)",
    energy_electric: "Elektrická energie dnes (senzor kWh)",
    sparkline: "Minigraf",
    heater: "Topné těleso v nádrži",
    heater_power: "Příkon topného tělesa",
    heater_temp: "Teplota topného tělesa",
    heater_mode: "Režim topného tělesa",
    power: "Výkon",
    cop: "COP / účinnost",
    flow_temp: "Teplota přívodu",
    return_temp: "Teplota zpátečky",
    intermediate_flow_temp: "Mezikruh, teplota přívodu",
    intermediate_return_temp: "Mezikruh, teplota zpátečky",
    outside_temp: "Venkovní teplota",
    compressor: "Zátěž kompresoru",
    fan_speed: "Otáčky ventilátoru",
    thermal_power: "Tepelný výkon (nebo { calculate: true, power: …, cop: … })",
    alarm: "Porucha (binární senzor)",
    message: "Hlášení poruchy (textový senzor)",
    reason: "Důvod požadavku - proč běží",
    smart_grid: "Smart grid / stav SG-Ready",
    cycles_today: "Starty kompresoru dnes",
    defrosts_today: "Starty odmrazování dnes",
    flow_rate: "Průtok",
    top: "Teplota nahoře",
    middle: "Teplota uprostřed",
    bottom: "Teplota dole",
    charge: "Úroveň nabití",
    temp: "Teplota",
    target_temp: "Cílová teplota",
    pump: "Oběhové čerpadlo",
    circulation: "Cirkulační čerpadlo teplé vody",
    valve: "Směšovací ventil",
    room_temp: "Pokojová teplota",
    battery: "Baterie",
    battery_power: "Výkon baterie (+ nabíjení)",
    grid: "Síť",
    grid_power: "Výkon sítě (+ odběr)",
    wallbox: "Výkon wallboxu",
    house: "Spotřeba domu",
    collector_temp: "Teplota kolektoru",
    yield: "Výnos",
    type: "Typ výměníku",
    humidity: "Vlhkost",
    target_bar: "Odchylkový pruh (místnost vs. cíl)",
    rooms_count: "Místnosti v tomto okruhu",
    room: "Místnost",
    yaml_only: "Nastaveno v YAML",
    layouts: {
      compact: "Kompaktní · nádrž · 1 okruh",
      "compact-dual": "Kompaktní · nádrž · 2 okruhy",
      single: "Nádrž · 1 okruh",
      dual: "Nádrž · 2 okruhy",
      triple: "Nádrž · 3 okruhy",
      quad: "Nádrž · 4 okruhy",
      dhw: "Nádrž · teplá voda · 1 okruh",
      "dhw-dual": "Nádrž · teplá voda · 2 okruhy",
      "dhw-quad": "Nádrž · teplá voda · 4 okruhy",
      "pv-single": "FV · nádrž · 1 okruh",
      "pv-dual": "FV · nádrž · 2 okruhy",
      "pv-dhw-dual": "FV · nádrž · teplá voda · 2 okruhy",
      "solar-dual": "Solární termika · nádrž · teplá voda · 2 okruhy",
      full: "Vše · FV · solární termika · teplá voda · 2 okruhy",
      "full-quad": "Vše · 4 okruhy",
      direct: "Bez nádrže · 1 okruh",
      "direct-dual": "Bez nádrže · 2 okruhy",
      "direct-dhw": "Bez nádrže · teplá voda · 2 okruhy",
      narrow: "Úzké · jeden sloupec",
    },
    types: {
      radiator: "Radiátory",
      underfloor: "Podlahové topení",
      fancoil: "Fancoil",
      pool: "Bazén",
      generic: "Obecné",
    },
  },
};

/** The readout fields a sparkline can sit behind, in the editor's reach:
 * plain single-entity fields, the ones the form shows as entity ids. */
const SPARKLINE_FIELDS = ["power", "thermal_power", "cop", "eer", "outside_temp"];

const EDITOR_SECTIONS = {
  heatpump: [
    "state_entity",
    "mode",
    "status",
    "power",
    "thermal_power",
    "cop",
    "eer",
    "flow_temp",
    "return_temp",
    "intermediate_flow_temp",
    "intermediate_return_temp",
    "outside_temp",
    "compressor",
    "fan_speed",
    "aux_heat",
    "aux_heat_power",
    "defrost",
    "defrost_in",
    "cooling",
    "passive_cooling",
    "flow_rate",
    "alarm",
    "message",
    "reason",
    "smart_grid",
    "cycles_today",
    "defrosts_today",
    "energy_thermal",
    "energy_electric",
    ...REF_CIRCUIT_FIELDS,
  ],
  buffer: ["top", "middle", "bottom", "charge", "heater", "heater_power", "heater_temp", "heater_mode"],
  dhw: [
    "temp",
    "top",
    "middle",
    "bottom",
    "target_temp",
    "mode",
    "status",
    "changeover_valve",
    "boost",
    "pump",
    "circulation",
    "flow_rate",
    "charge",
    "heater",
    "heater_power",
    "heater_temp",
    "heater_mode",
  ],
  pv: ["power", "battery", "battery_power", "grid_power", "wallbox", "house", "grid"],
  solar: ["collector_temp", "pump", "yield", "return_temp", "flow_temp"],
  wood_stove: ["state_entity", "status", "flow_temp", "return_temp"],
  cooling_buffer: ["top", "middle", "bottom", "temp", "charging", "pump"],
};
const EDITOR_CIRCUIT_FIELDS = [
  "flow_temp",
  "return_temp",
  "room_temp",
  "target_temp",
  "mode",
  "pump",
  "valve",
  "humidity",
  "heat_curve_slope",
  "heat_curve_offset",
];

/* What a field reads, as entity domains. A field's picker offers its group's
 * domains and nothing else - a flow temperature no longer lists the lights -
 * and, where the configuration names an entity of another domain, that one
 * too, so nothing that is set is ever made invalid. The filter is written the
 * way every Home Assistant reads it: `entity: { domain }`, which the current
 * frontend turns into a filter and older ones know as they are. `entity`
 * (tapping switches it), `boost` and `heater_mode` take anything.
 */
const EDITOR_DOMAINS = {
  VALUE: ["sensor", "number", "input_number"],
  // a temperature also comes from a thermostat's or a water heater's attribute
  TEMP: ["sensor", "number", "input_number", "climate", "water_heater"],
  BINARY: ["binary_sensor", "sensor", "switch", "input_boolean", "light", "fan"],
  // a storage's charge is a percentage or an on/off
  CHARGE: ["sensor", "number", "input_number", "binary_sensor"],
  MODE: ["select", "input_select", "climate", "water_heater", "sensor"],
  TARGET: ["number", "input_number", "climate", "water_heater", "sensor"],
  VALVE: ["sensor", "number", "input_number", "valve"],
  // a room is a thermostat or a plain temperature sensor (#60)
  ROOM: ["climate", "sensor"],
};
const EDITOR_FIELD_DOMAINS = {
  power: "VALUE",
  thermal_power: "VALUE",
  cop: "VALUE",
  eer: "VALUE",
  compressor: "VALUE",
  fan_speed: "VALUE",
  aux_heat_power: "VALUE",
  defrost_in: "VALUE",
  flow_rate: "VALUE",
  cycles_today: "VALUE",
  defrosts_today: "VALUE",
  energy_thermal: "VALUE",
  energy_electric: "VALUE",
  heater_power: "VALUE",
  humidity: "VALUE",
  yield: "VALUE",
  battery: "VALUE",
  battery_power: "VALUE",
  grid_power: "VALUE",
  wallbox: "VALUE",
  house: "VALUE",
  grid: "VALUE",
  flow_temp: "TEMP",
  return_temp: "TEMP",
  intermediate_flow_temp: "TEMP",
  intermediate_return_temp: "TEMP",
  outside_temp: "TEMP",
  top: "TEMP",
  middle: "TEMP",
  bottom: "TEMP",
  temp: "TEMP",
  collector_temp: "TEMP",
  heater_temp: "TEMP",
  state_entity: "BINARY",
  pump: "BINARY",
  circulation: "BINARY",
  charging: "BINARY",
  aux_heat: "BINARY",
  defrost: "BINARY",
  cooling: "BINARY",
  passive_cooling: "BINARY",
  alarm: "BINARY",
  heater: "BINARY",
  cooling_pump: "BINARY",
  charge: "CHARGE",
  mode: "MODE",
  status: "MODE",
  message: "MODE",
  reason: "MODE",
  smart_grid: "MODE",
  changeover_valve: "MODE",
  target_temp: "TARGET",
  valve: "VALVE",
};

/** A list of domains, widened by those of the entity ids named as values. */
function widenDomains(domains, ...values) {
  const out = [...domains];
  for (const value of values) {
    const at = typeof value === "string" ? value.indexOf(".") : -1;
    const domain = at > 0 ? value.slice(0, at) : "";
    if (domain && !out.includes(domain)) out.push(domain);
  }
  return out;
}

/**
 * The domains a field's picker offers, or null where the field takes
 * anything. The refrigerant circuit's readouts all read values.
 */
function fieldDomains(field, ...values) {
  const group = field.startsWith("ref_") ? "VALUE" : EDITOR_FIELD_DOMAINS[field];
  return group ? widenDomains(EDITOR_DOMAINS[group], ...values) : null;
}

/** The picker of a field: filtered where the field says what it reads. */
function entitySelectorFor(field, value) {
  const domain = fieldDomains(field, value);
  return domain ? { entity: { domain } } : { entity: {} };
}

/* The form's own name for a room of a circuit (#60): `room_3_name` - the room
 * itself is picked, with the others, in the circuit's `rooms`. */
const ROOM_FORM_KEY = /^room_\d+_name$/;

const SECTION_ICONS = {
  heatpump: "mdi:heat-pump",
  boiler: "mdi:fire",
  pellet: "mdi:fire",
  district: "mdi:home-city",
  buffer: "mdi:storage-tank",
  cooling_buffer: "mdi:snowflake",
  dhw: "mdi:water-boiler",
  pv: "mdi:solar-power-variant",
  solar: "mdi:solar-panel",
  circuit: "mdi:radiator",
  wood_stove: "mdi:fireplace",
};

/**
 * What a preset found, for the rows under its dropdown: the distinct entities
 * - the hot water's `entity` and `mode` are one - the sections in the form's
 * order, the circuits as one entry naming their letters, and the sections
 * that found nothing. A cold storage is never missing: it exists only where
 * the plant has one.
 */
function presetSummary(found) {
  const ids = new Set();
  const count = (rules) => {
    for (const value of Object.values(rules || {})) if (typeof value === "string" && value.includes(".")) ids.add(value);
  };
  const sections = [];
  const missing = [];
  for (const key of ["heatpump", "buffer", "dhw", "pv", "cooling_buffer"]) {
    if (found[key]) {
      sections.push(key);
      count(found[key]);
    } else if (key !== "cooling_buffer") missing.push(key);
  }
  // the name resolvePreset gives a circuit ends in its letter
  const circuits = (found.circuits || []).map((circuit) => {
    count(circuit);
    return String(circuit.name || "").slice(-1).toUpperCase();
  });
  if (circuits.length) sections.push({ circuits });
  else missing.push("circuits");
  return { count: ids.size, sections, missing };
}

/**
 * The rows under the preset dropdown, the moment a preset is chosen: how
 * much it found and where, and what stayed empty. The labels are translated;
 * the values are counts and names that are translated already.
 */
function presetRows(data, found, texts) {
  if (!data.preset || !found) return [];
  const summary = presetSummary(found);
  if (!summary.count) return [{ name: "preset_nothing", type: "constant", label: texts.preset_nothing, value: "" }];
  const names = summary.sections.map((entry) =>
    typeof entry === "string" ? texts[entry] : `${texts.circuit} ${entry.circuits.join(", ")}`
  );
  return [
    { name: "preset_found", type: "constant", label: texts.preset_found, value: `${summary.count} — ${names.join(", ")}` },
    ...(summary.missing.length
      ? [
          {
            name: "preset_missing",
            type: "constant",
            label: texts.preset_missing,
            // the circuits are one entry, in the plural
            value: summary.missing.map((key) => (key === "circuits" ? texts.circuit_count : texts[key])).join(", "),
          },
        ]
      : []),
  ];
}

class HeatpumpFlowCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._preserved = {};
    // What the chosen preset found on the instance the form was last read against
    this._presetFound = null;
    // What a room's long form says beyond what the form shows, and the name
    // the form gave it - both kept by the room's entity, so that a name
    // follows its room when the order changes (#60).
    this._roomExtras = new Map();
    this._roomNames = new Map();
  }

  setConfig(config) {
    this._config = config || {};
    this._render();
  }

  set hass(hass) {
    const language = hass && hass.locale ? hass.locale.language : undefined;
    const relabel = language !== this._editorLanguage;
    this._hass = hass;
    this._editorLanguage = language;
    if (this._form && !relabel) {
      this._form.hass = hass;
      return;
    }
    this._render();
  }

  get _texts() {
    const language = this._hass && this._hass.locale ? this._hass.locale.language : "en";
    const key = String(language).slice(0, 2).toLowerCase();
    const table = EDITOR_TEXTS[key];
    // A translation covers what it covers; the rest stays English rather
    // than falling apart.
    return table ? { ...EDITOR_TEXTS.en, ...table } : EDITOR_TEXTS.en;
  }

  _render() {
    if (!this.shadowRoot) return;
    if (!this._form) {
      const style = document.createElement("style");
      style.textContent =
        ".hpfc-editor { display: block; }" +
        ".hpfc-diag { display: flex; align-items: center; gap: 12px; margin: 8px 0 0; padding: 12px 0 4px; border-top: 1px solid var(--divider-color, #e0e0e0); }" +
        ".hpfc-diag-button { font: inherit; font-size: 14px; color: var(--primary-text-color, #212121); background: var(--card-background-color, #fff); border: 1px solid var(--divider-color, #e0e0e0); border-radius: 8px; padding: 6px 14px; cursor: pointer; }" +
        ".hpfc-diag-button:hover { border-color: var(--primary-color, #03a9f4); }" +
        ".hpfc-diag-note { font-size: 12px; color: var(--secondary-text-color, #727272); }";
      this.shadowRoot.appendChild(style);
      this._form = document.createElement("ha-form");
      this._form.className = "hpfc-editor";
      this._form.addEventListener("value-changed", (event) => this._valueChanged(event));
      this.shadowRoot.appendChild(this._form);
      this._diag = null;
    }
    const texts = this._texts;
    this._form.hass = this._hass;
    const data = this._toData(this._config);
    this._rememberRooms(data);
    // The same shape keeps the same schema object: the form is rebuilt for a
    // structural change, not for every keystroke.
    const stamp = this._schemaStamp(data);
    if (stamp !== this._schemaKey || !this._schemaObject) {
      this._schemaKey = stamp;
      this._schemaObject = this._schema(data, texts);
      this._form.computeLabel = (schema) => texts[schema.name] || schema.label || schema.name;
    }
    this._form.data = data;
    this._form.schema = this._schemaObject;
    this._renderDiagnostics(texts);
  }

  /**
   * The diagnostic report, one button under the form: what the card reads,
   * with every entity and what it says, and what is missing - text for an
   * issue, copied to the clipboard.
   */
  _renderDiagnostics(texts) {
    if (!this._diag) {
      this._diag = document.createElement("div");
      this._diag.className = "hpfc-diag";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "hpfc-diag-button";
      button.addEventListener("click", () => this._copyDiagnostics());
      const note = document.createElement("span");
      note.className = "hpfc-diag-note";
      this._diag.appendChild(button);
      this._diag.appendChild(note);
      this._diagButton = button;
      this._diagNote = note;
      this.shadowRoot.appendChild(this._diag);
    }
    this._diagButton.textContent = texts.diag_copy;
    const state = this._diagState || "";
    this._diagNote.textContent = state === "copied" ? texts.diag_copied : state === "failed" ? texts.diag_failed : "";
  }

  async _copyDiagnostics() {
    const report = buildDiagnosticReport(normalizeConfig(this._config), this._hass, {
      language: this._editorLanguage,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    });
    const copied = await copyText(report);
    if (!copied) {
      // eslint-disable-next-line no-console
      console.info("heatpump-flow-card diagnostic report\n" + report);
    }
    this._diagState = copied ? "copied" : "failed";
    this._renderDiagnostics(this._texts);
  }

  /** What the form's shape depends on: on what is set at all, never on a value. */
  _schemaStamp(data) {
    return JSON.stringify({
      language: this._editorLanguage,
      ref: REF_CIRCUIT_FIELDS.some((field) => data.heatpump && data.heatpump[field]),
      spark: SPARKLINE_FIELDS.filter(
        (field) => typeof data.heatpump[field] === "string" && data.heatpump[field]
      ),
      fan: data.heatpump.fan !== undefined,
      kind: data.heatpump.kind,
      shows: ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"].map((key) =>
        Boolean(data[`show_${key}`])
      ),
      preserved: Object.keys(this._preserved).sort(),
      // the preset's rows: another preset, or an instance that grew, is another shape
      preset: data.preset || "",
      presetFound: data.preset && this._presetFound ? presetSummary(this._presetFound).count : -1,
      circuits: data.circuit_count || 0,
      rooms: Array.from({ length: data.circuit_count || 0 }, (_, index) => data[`circuit_${index + 1}`].rooms || []),
    });
  }

  _schema(data, texts) {
    const entitySelector = { entity: {} };
    const sectionSchema = (key, fields) => {
      const rows = [
        { name: "name", selector: { text: {} } },
        { name: "entity", selector: entitySelector },
        { name: "", type: "grid", schema: fields.map((field) => ({ name: field, selector: entitySelectorFor(field, data[key][field]) })) },
      ];
      if (key === "heatpump" && REF_CIRCUIT_FIELDS.some((field) => data.heatpump && data.heatpump[field])) {
        rows.push({ name: "ref_circuit", selector: { boolean: {} } });
      }
      // One sparkline switch per configured plain readout - the curve behind
      // the value, without leaving the form for YAML.
      if (key === "heatpump" && data.heatpump) {
        const sparkRows = SPARKLINE_FIELDS.filter(
          (field) => typeof data.heatpump[field] === "string" && data.heatpump[field]
        ).map((field) => ({
          name: `${field}_sparkline`,
          selector: { boolean: {} },
          label: `${texts.sparkline}: ${texts[field] || field}`,
        }));
        if (sparkRows.length) rows.push({ type: "grid", schema: sparkRows });
      }
      // The fan switch only appears once the configuration says something
      // about it, so an untouched card keeps its untouched round-trip.
      // ... and only on the heat pump's outdoor unit: a boiler or a district
      // heating exchanger has no fan to switch off.
      if (key === "heatpump" && data.heatpump && data.heatpump.kind === "heatpump" && data.heatpump.fan !== undefined) {
        rows.splice(2, 0, { name: "fan", selector: { boolean: {} } });
      }
      // What makes the heat: the outdoor unit, a boiler's flame, a pellet
      // boiler's, or the exchanger of a district heating network.
      if (key === "heatpump") {
        rows.splice(2, 0, {
          name: "kind",
          label: texts.hp_kind,
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "heatpump", label: texts.hp_kind_heatpump },
                { value: "boiler", label: texts.hp_kind_boiler },
                { value: "pellet", label: texts.hp_kind_pellet },
                { value: "district", label: texts.hp_kind_district },
              ],
            },
          },
        });
      }
      // A combined storage (#64): one tank whose top zone holds the hot water.
      // Or a hydraulic separator in the buffer's place, decoupling the loops.
      if (key === "buffer") {
        rows.splice(2, 0, {
          name: "combined",
          label: texts.buffer_combined,
          selector: { boolean: {} },
          description: texts.buffer_combined_on,
        });
        rows.splice(2, 0, {
          name: "separator",
          label: texts.buffer_separator,
          selector: { boolean: {} },
          description: texts.buffer_separator_on,
        });
      }
      // How the hot water is made (#64): a storage tank, or a fresh-water
      // station that heats the drinking water on demand.
      if (key === "dhw") {
        rows.splice(2, 0, {
          name: "type",
          label: texts.dhw_type,
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "tank", label: texts.dhw_type_tank },
                { value: "station", label: texts.dhw_type_station },
                { value: "tank_in_tank", label: texts.dhw_type_tank_in_tank },
              ],
            },
          },
        });
      }
      // Where the hot water is fed from - a choice only while there is a
      // buffer tank it could hang off instead of the heat pump (#64).
      if (key === "dhw" && data.show_buffer) {
        rows.splice(2, 0, {
          name: "source",
          label: texts.dhw_source,
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "buffer", label: texts.dhw_source_buffer },
                { value: "heatpump", label: texts.dhw_source_heatpump },
              ],
            },
          },
        });
      }
      if (key === "pv") rows.push({ name: "flow_threshold", selector: { number: { min: 0, max: 1000, step: 1, mode: "box", unit_of_measurement: "W" } } });
      const preserved = Object.keys(this._preserved)
        .filter((path) => path.startsWith(`${key}.`))
        .map((path) => path.split(".")[1]);
      if (preserved.length) {
        rows.unshift({
          name: `${key}_yaml`,
          type: "constant",
          label: texts.yaml_only,
          value: preserved.join(", "),
        });
      }
      return rows;
    };

    const schema = [
      { name: "title", selector: { text: {} } },
      {
        name: "preset",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "", label: texts.preset_none },
              ...Object.keys(PRESETS).map((value) => ({ value, label: texts[`presets_${value}`] || value })),
            ],
          },
        },
        description: texts.preset_hint,
      },
      ...presetRows(data, this._presetFound, texts),
      {
        name: "layout",
        selector: {
          select: {
            mode: "dropdown",
            options: Object.keys(LAYOUT_PRESETS).map((value) => ({
              value,
              label: texts.layouts[value] || value,
            })),
          },
        },
      },
      {
        name: "style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "classic", label: texts.styles_classic },
              { value: "technical", label: texts.styles_technical },
              { value: "soft", label: texts.styles_soft },
            ],
          },
        },
        description: texts.styles_hint,
      },
      {
        name: "",
        type: "grid",
        schema: [
          { name: "animation", selector: { boolean: {} } },
          { name: "temperature_colors", selector: { boolean: {} } },
          { name: "controls", selector: { boolean: {} } },
          { name: "zoom", selector: { boolean: {} } },
          { name: "timeline", selector: { boolean: {} }, description: texts.timeline_on },
        ],
      },
      { name: "flow_speed", selector: { number: { min: 0.1, max: 5, step: 0.1, mode: "slider" } } },
      {
        name: "electrics_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "tiles", label: texts.style_tiles },
              { value: "flow", label: texts.style_flow },
              { value: "hub", label: texts.style_hub },
            ],
          },
        },
      },
      {
        name: "heatpump",
        type: "expandable",
        // the section is named after what makes the heat
        title: texts[heatSourceText({ heatpump: data.heatpump })],
        icon: SECTION_ICONS[heatSourceKind({ heatpump: data.heatpump })],
        schema: sectionSchema("heatpump", EDITOR_SECTIONS.heatpump),
      },
    ];

    for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
      // The cooling buffer stands beside the heating storage (#74): nothing
      // to show while the storage is switched off, and its switch says what
      // the tank does.
      if (key === "cooling_buffer" && !data.show_buffer) continue;
      schema.push(
        key === "cooling_buffer"
          ? { name: `show_${key}`, selector: { boolean: {} }, description: texts.cooling_buffer_on }
          : { name: `show_${key}`, selector: { boolean: {} } }
      );
      if (data[`show_${key}`]) {
        schema.push({
          name: key,
          type: "expandable",
          title: texts[key],
          icon: SECTION_ICONS[key],
          schema: sectionSchema(key, EDITOR_SECTIONS[key]),
        });
      }
    }

    schema.push({
      name: "circuit_count",
      selector: { number: { min: 0, max: MAX_CIRCUITS, step: 1, mode: "box" } },
    });
    for (let index = 1; index <= (data.circuit_count || 0); index++) {
      schema.push({
        name: `circuit_${index}`,
        type: "expandable",
        title: `${texts.circuit} ${index}`,
        icon: SECTION_ICONS.circuit,
        schema: [
          { name: "name", selector: { text: {} } },
          {
            name: "type",
            selector: {
              select: {
                mode: "dropdown",
                options: Object.keys(texts.types).map((value) => ({ value, label: texts.types[value] })),
              },
            },
          },
          { name: "entity", selector: { entity: {} } },
          {
            name: "",
            type: "grid",
            schema: EDITOR_CIRCUIT_FIELDS.map((field) => ({
              name: field,
              selector: entitySelectorFor(field, data[`circuit_${index}`][field]),
            })),
          },
          { name: "target_bar", selector: { boolean: {} } },
          // Which tank a circuit draws from (#74) - a question only with a
          // cooling buffer to draw from.
          ...(data.show_buffer && data.show_cooling_buffer
            ? [{ name: "cooling_pump", selector: entitySelectorFor("cooling_pump", data[`circuit_${index}`].cooling_pump) }]
            : []),
          // The rooms of the circuit (#60): picked together - a thermostat or
          // a plain temperature sensor - then a line per room for its name.
          {
            name: "rooms",
            label: texts.rooms_count,
            selector: {
              entity: { multiple: true, domain: widenDomains(EDITOR_DOMAINS.ROOM, ...(data[`circuit_${index}`].rooms || [])) },
            },
          },
          ...Array.from({ length: (data[`circuit_${index}`].rooms || []).length }, (_, room) => ({
            name: "",
            type: "grid",
            schema: [{ name: `room_${room + 1}_name`, label: `${texts.room} ${room + 1} – ${texts.name}`, selector: { text: {} } }],
          })),
        ],
      });
    }
    return schema;
  }

  /** Config -> form data. Object style fields are parked in this._preserved. */
  _toData(config) {
    this._preserved = {};
    this._roomExtras = new Map();
    const layout = LAYOUT_PRESETS[config.layout] ? config.layout : "dual";
    const preset = LAYOUT_PRESETS[layout];
    // An integration preset is read against the instance here and now: the
    // form shows what it found under what the YAML says, and saves that as
    // plain entities - the preset itself is a one-time filler.
    const chosen = config.preset && PRESETS[config.preset] ? config.preset : "";
    const found = chosen && this._hass ? resolvePreset(chosen, this._hass) : null;
    this._presetFound = found;
    if (found) config = mergePreset(found, config);
    const data = {
      title: config.title || "",
      preset: chosen,
      layout,
      style: styleOf(config),
      animation: config.animation !== false,
      temperature_colors: config.temperature_colors !== false,
      controls: config.controls !== false,
      zoom: config.zoom !== false,
      timeline: config.timeline === true,
      flow_speed: config.flow_speed === undefined ? 1 : config.flow_speed,
      electrics_style: ["flow", "hub"].includes(config.electrics_style) ? config.electrics_style : "tiles",
    };

    const simplify = (raw, path) => {
      const result = {};
      if (!raw || typeof raw !== "object") return result;
      for (const key of Object.keys(raw)) {
        const value = raw[key];
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
          result[key] = value;
        } else if (value && typeof value === "object") {
          this._preserved[`${path}.${key}`] = value;
        }
      }
      return result;
    };

    data.heatpump = simplify(config.heatpump, "heatpump");
    // The sparkline switches, one per readout the form shows as a plain
    // entity id - a long form beyond the toggle stays YAML's to own.
    for (const field of SPARKLINE_FIELDS) {
      const raw = config.heatpump && config.heatpump[field];
      if (typeof data.heatpump[field] === "string" && data.heatpump[field]) {
        data.heatpump[`${field}_sparkline`] =
          raw && typeof raw === "object" && raw.sparkline !== undefined ? raw.sparkline === true : false;
      }
    }
    if (REF_CIRCUIT_FIELDS.some((field) => data.heatpump[field])) {
      data.heatpump.ref_circuit = data.heatpump.ref_circuit !== false;
    }
    if (data.heatpump.fan !== undefined) data.heatpump.fan = data.heatpump.fan !== false;
    // What makes the heat is always shown, so it always has a value.
    data.heatpump.kind = heatSourceKind(config);
    for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
      const raw = config[key];
      data[`show_${key}`] =
        raw === false || raw === null ? false : raw !== undefined ? true : preset.sections.includes(key);
      data[key] = simplify(typeof raw === "object" ? raw : {}, key);
    }
    // A cooling buffer without a heating storage beside it (#74) is not shown.
    data.show_cooling_buffer = data.show_cooling_buffer && data.show_buffer;
    // The hot water's source, spelled out: the form's select always has a value.
    data.dhw.source = config.dhw && config.dhw.source === "heatpump" ? "heatpump" : "buffer";
    // The type is always shown, so it always has a value.
    data.dhw.type =
      config.dhw && ["station", "tank_in_tank"].includes(config.dhw.type) ? config.dhw.type : "tank";
    // And so are the buffer's switches.
    data.buffer.combined = Boolean(config.buffer && config.buffer.combined === true);
    data.buffer.separator = Boolean(config.buffer && config.buffer.separator === true);

    let circuits = config.circuits;
    if (typeof circuits === "number" && Number.isFinite(circuits)) {
      const count = clamp(Math.floor(circuits), 0, MAX_CIRCUITS);
      circuits = [];
      for (let i = 0; i < count; i++) {
        circuits.push({ type: i % 2 === 0 ? "radiator" : "underfloor" });
      }
    }
    if (circuits && !Array.isArray(circuits)) circuits = [circuits];
    // A card that says it has no circuits opens without any - the preset's
    // defaults are for a configuration that says nothing at all.
    if (circuits === false || circuits === null) circuits = [];
    if (!circuits) {
      circuits = [];
      for (let i = 0; i < preset.circuits; i++) {
        circuits.push({ type: i % 2 === 0 ? "radiator" : "underfloor" });
      }
    }
    data.circuit_count = Math.min(circuits.length, MAX_CIRCUITS);
    circuits.slice(0, MAX_CIRCUITS).forEach((circuit, index) => {
      data[`circuit_${index + 1}`] = simplify(circuit, `circuit_${index + 1}`);
      if (!data[`circuit_${index + 1}`].type) data[`circuit_${index + 1}`].type = "radiator";
      // A deviation bar in long form (`{ source: flow, range: 4 }`) is parked
      // with the other objects; its switch still has to say that it is on.
      const form = data[`circuit_${index + 1}`];
      if (form.target_bar === undefined && this._preserved[`circuit_${index + 1}.target_bar`]) {
        form.target_bar = true;
      }
      // The rooms are the form's own (#60): the picked entities, in their
      // order, and per room its name. What a long form says beyond that waits
      // in this._roomExtras for the same entity. A name is kept by the entity
      // it names, so it follows its room when the order changes - and a name
      // the configuration leaves out is not brought back from memory.
      delete this._preserved[`circuit_${index + 1}.rooms`];
      const listed = circuit && circuit.rooms;
      const entries = Array.isArray(listed) ? listed : listed ? [listed] : [];
      form.rooms = [];
      const seen = new Set();
      entries.forEach((entry) => {
        const field = asField(entry);
        if (!field || typeof field.entity !== "string" || !field.entity || seen.has(field.entity)) return;
        seen.add(field.entity);
        const key = `${index + 1}.${field.entity}`;
        // what a long form says beyond the entity waits for the same entity
        if (entry && typeof entry === "object") this._roomExtras.set(key, { entity: field.entity, room: entry });
        else this._roomExtras.delete(key);
        form.rooms.push(field.entity);
        // On load the configuration is the truth about a name: it gives one or it does not.
        const named = typeof field.name === "string";
        if (named) this._roomNames.set(key, field.name);
        else this._roomNames.delete(key);
        form[`room_${form.rooms.length}_name`] = named ? field.name : "";
      });
    });
    return data;
  }

  /** Form data -> config. */
  _toConfig(data) {
    // The saved configuration is the loaded one with the form's own keys
    // replaced: everything the form does not show - `electrics`, `dim_inactive`,
    // Home Assistant's own `view_layout` and `grid_options` - survives the editor.
    const owned = [
      "title",
      "preset",
      "layout",
      "style",
      "animation",
      "temperature_colors",
      "controls",
      "zoom",
      "timeline",
      "flow_speed",
      "electrics_style",
      "heatpump",
      "buffer",
      "dhw",
      "pv",
      "solar",
      "wood_stove",
      "cooling_buffer",
      "circuits",
    ];
    const config = { ...this._config };
    for (const key of owned) delete config[key];
    config.type = config.type || "custom:heatpump-flow-card";
    // A preset chosen in the form is read against the instance and folded
    // under what the form says; the saved card knows plain entities only.
    const found = data.preset && PRESETS[data.preset] && this._hass ? resolvePreset(data.preset, this._hass) : null;
    if (data.title) config.title = data.title;
    config.layout = data.layout || "dual";
    // the classic look is the default and is never written down
    if (data.style && data.style !== "classic") config.style = data.style;
    if (data.animation === false) config.animation = false;
    if (data.temperature_colors === false) config.temperature_colors = false;
    if (data.controls === false) config.controls = false;
    if (data.zoom === false) config.zoom = false;
    if (data.timeline === true) config.timeline = true;
    if (this._config.dim_inactive === false) config.dim_inactive = false;
    if (this._config.electrics === false) config.electrics = false;
    if (data.flow_speed !== undefined && Number(data.flow_speed) !== 1) {
      config.flow_speed = Number(data.flow_speed);
    }
    if (["flow", "hub"].includes(data.electrics_style)) config.electrics_style = data.electrics_style;

    const preset = LAYOUT_PRESETS[config.layout] || LAYOUT_PRESETS.dual;
    const clean = (raw, path) => {
      const result = {};
      for (const key of Object.keys(raw || {})) {
        const value = raw[key];
        if (value === "" || value === undefined || value === null) continue;
        result[key] = value;
      }
      for (const preservedPath of Object.keys(this._preserved)) {
        if (!preservedPath.startsWith(`${path}.`)) continue;
        const key = preservedPath.slice(path.length + 1);
        // A switch that is on while its long form is parked keeps that long
        // form: switching the bar on again means the bar as it was configured.
        if (result[key] === undefined || (key === "target_bar" && result[key] === true)) {
          result[key] = this._preserved[preservedPath];
        }
      }
      return result;
    };

    config.heatpump = clean(data.heatpump, "heatpump");
    // The toggles turn a plain entity id into its sparklined long form; off
    // leaves whatever the configuration had. Either way the switch itself is
    // form vocabulary, not card configuration, and never survives here.
    for (const field of SPARKLINE_FIELDS) {
      if (data.heatpump[`${field}_sparkline`] && typeof config.heatpump[field] === "string") {
        config.heatpump[field] = { entity: config.heatpump[field], sparkline: true };
      }
      delete config.heatpump[`${field}_sparkline`];
    }
    if (config.heatpump.ref_circuit !== false) delete config.heatpump.ref_circuit;
    if (config.heatpump.fan !== false) delete config.heatpump.fan;
    // The kind is only written down where it is not the heat pump, and the
    // fan belongs to the outdoor unit alone.
    if (heatSourceKind(config) === "heatpump") delete config.heatpump.kind;
    else delete config.heatpump.fan;
    for (const key of ["buffer", "dhw", "pv", "solar", "wood_stove", "cooling_buffer"]) {
      if (!data[`show_${key}`]) {
        // No layout draws a cooling buffer, so its absence needs no word (#74).
        if (key !== "cooling_buffer" && preset.sections.includes(key)) config[key] = false;
        continue;
      }
      config[key] = clean(data[key], key);
    }
    // The hot water's source and type are only written down when they are not
    // the usual ones.
    if (config.dhw && config.dhw.source !== "heatpump") delete config.dhw.source;
    if (config.dhw && !["station", "tank_in_tank"].includes(config.dhw.type)) delete config.dhw.type;
    if (config.buffer && config.buffer.combined !== true) delete config.buffer.combined;
    if (config.buffer && config.buffer.separator !== true) delete config.buffer.separator;

    const circuits = [];
    for (let index = 1; index <= (data.circuit_count || 0); index++) {
      // The rooms are form vocabulary here: the list is written from the
      // picked entities below.
      const source = data[`circuit_${index}`] || {};
      const form = {};
      for (const key of Object.keys(source)) {
        if (key === "rooms" || ROOM_FORM_KEY.test(key)) continue;
        form[key] = source[key];
      }
      const circuit = clean(form, `circuit_${index}`);
      if (!circuit.type) circuit.type = "radiator";
      // A picked room is an entity id; the same one twice is one room.
      const rooms = [...new Set((Array.isArray(source.rooms) ? source.rooms : []).filter((entity) => typeof entity === "string" && entity))];
      // The names are the form's, by position - but the picker hands a changed
      // list over with the name fields still where they were. So when the list
      // changed in this event, every room takes the name it was last given,
      // which is kept by its entity; otherwise the field at its position says
      // it, and an emptied one is forgotten.
      const shown = this._roomsShown && this._roomsShown.get(index);
      const moved = !shown || shown.join("\n") !== rooms.join("\n");
      const nameOf = (entity, room) => {
        const key = `${index}.${entity}`;
        const field = source[`room_${room + 1}_name`];
        if (!moved) {
          if (field) this._roomNames.set(key, field);
          else this._roomNames.delete(key);
          return field;
        }
        return this._roomNames.get(key) || "";
      };
      if (rooms.length) circuit.rooms = rooms.map((entity, room) => this._roomForm(index, entity, nameOf(entity, room)));
      circuits.push(circuit);
    }
    this._rememberRooms(data);
    // A card that came without circuits, by its own word, keeps that word.
    config.circuits = !circuits.length && this._config && this._config.circuits === false ? false : circuits;
    if (found) {
      for (const key of ["heatpump", "buffer", "dhw", "pv"]) {
        if (!found[key]) continue;
        config[key] = {
          ...found[key],
          ...(config[key] && typeof config[key] === "object" ? config[key] : {}),
        };
      }
      if (found.circuits && !circuits.length) config.circuits = found.circuits;
    }
    return config;
  }

  /**
   * A room as the configuration lists it. A long form keeps what the form does
   * not show - its action, its digits, its other sensors - as long as the form
   * still names the entity it was loaded with - a room is found by its
   * entity, not its position. The name is the form's, and a room that is no
   * more than an entity is written as a bare entity id.
   */
  _roomForm(circuit, entity, name) {
    const loaded = this._roomExtras.get(`${circuit}.${entity}`);
    if (!loaded) return name ? { entity, name } : entity;
    const saved = { ...loaded.room };
    if (name) saved.name = name;
    else delete saved.name;
    return saved;
  }

  /**
   * What the form shows of every circuit's rooms, the picked entities: the
   * next save tells a changed list from a changed name by it.
   */
  _rememberRooms(data) {
    this._roomsShown = new Map();
    for (let index = 1; index <= (data.circuit_count || 0); index++) {
      // a circuit the count just gained has no form data yet
      const circuit = data[`circuit_${index}`];
      this._roomsShown.set(index, circuit ? [...(circuit.rooms || [])] : []);
    }
  }

  _valueChanged(event) {
    event.stopPropagation();
    let data = event.detail.value;
    if (!data) return;
    const chosen = data.preset || "";
    if (chosen !== (this._config.preset || "")) {
      // A preset fills the form the moment it is chosen - and clears what it
      // filled the moment it is taken away; everything else stays as it was.
      data = this._toData({ ...this._config, preset: chosen || undefined });
    }
    const config = this._toConfig(data);
    this._config = config;
    fireEvent(this, "config-changed", { config });
    this._render();
  }
}

if (!customElements.get(EDITOR_TAG)) {
  customElements.define(EDITOR_TAG, HeatpumpFlowCardEditor);
}

/**
 * For the demo and the tests: a day of states for one configuration, one
 * character per minute, newest last - the record the card would have kept
 * had it watched that plant.
 */
window.heatpumpFlowCardSeedTimeline = (config, cells) => {
  const normalized = normalizeConfig(config);
  const key = timelineKey({ ...normalized, timeline: true });
  const minute = Math.floor(sparkNow() / 60000);
  let entry = null;
  for (let i = 0; i < cells.length; i++) {
    entry = sampleTimeline(entry, minute - cells.length + 1 + i, cells[i]);
  }
  writeTimeline(key, entry);
};

/* =========================================================================
 * Card picker registration
 * ========================================================================= */

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_TAG)) {
  window.customCards.push({
    type: CARD_TAG,
    name: CARD_ELEMENT_TAKEN ? "Heat Pump Flow Card (Xerolux)" : "Heat Pump Flow Card",
    description:
      "Animated hydraulic scheme for a heat pump with buffer tank, hot water, PV, solar thermal and up to seven heating circuits.",
    preview: true,
    documentationURL: "https://github.com/Xerolux/heatpump-flow-card",
  });
}

})();
