const ENERGY_TO_J = {
  Wh: 3600,
  kWh: 3.6e6,
  MWh: 3.6e9,
  GWh: 3.6e12,
  J: 1,
  kJ: 1e3,
  MJ: 1e6,
  GJ: 1e9,
  TJ: 1e12,
  EJ: 1e18,
  Btu: 1055.05585262,
  MMBtu: 1.05505585262e9,
  Quad: 1.05505585262e18,
  // NIST U.S. legal therm. It intentionally differs slightly from 100,000
  // International Table Btu.
  therm: 105480400,
  // BOE is a carrier-neutral energy-equivalent unit. The fuel-volume shortcuts
  // below use pinned EIA 2026 U.S.-average heating values.
  boe: 5.8 * 1.05505585262e9,
  "bbl(oil)": 5.689 * 1.05505585262e9,
  "scf(natural gas)": 1036 * 1055.05585262,
  "Mcf(natural gas)": 1.036 * 1.05505585262e9,
  "MMcf(natural gas)": 1036 * 1.05505585262e9,
};

// This small pure kernel is exercised against the versioned conformance
// contract published by quantity-and-quality. UI code calls the same functions,
// so a browser result cannot quietly diverge from the Python implementations.
function finiteNumber(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new RangeError(`${name} must be finite`);
  return number;
}

function thermalExergyFactorC(sourceC, referenceC) {
  const sourceK = finiteNumber(sourceC, "source_c") + 273.15;
  const referenceK = finiteNumber(referenceC, "reference_c") + 273.15;
  if (sourceK <= 0 || referenceK <= 0) throw new RangeError("temperatures must be above absolute zero");
  if (sourceK < referenceK) throw new RangeError("source temperature must not be below reference temperature");
  return 1 - referenceK / sourceK;
}

function coolingExergyFactorC(coldC, ambientC) {
  const coldK = finiteNumber(coldC, "cold_c") + 273.15;
  const ambientK = finiteNumber(ambientC, "ambient_c") + 273.15;
  if (coldK <= 0 || ambientK <= 0) throw new RangeError("temperatures must be above absolute zero");
  if (coldK > ambientK) throw new RangeError("cold service temperature must not exceed ambient temperature");
  return ambientK / coldK - 1;
}

function sensibleHeatExergyFactorC(supplyC, returnC, referenceC) {
  const supplyK = finiteNumber(supplyC, "supply_c") + 273.15;
  const returnK = finiteNumber(returnC, "return_c") + 273.15;
  const referenceK = finiteNumber(referenceC, "reference_c") + 273.15;
  if (Math.min(supplyK, returnK, referenceK) <= 0) throw new RangeError("temperatures must be above absolute zero");
  if (supplyK <= returnK) throw new RangeError("supply temperature must exceed return temperature");
  const relativeLift = (supplyK - returnK) / returnK;
  let correction;
  if (relativeLift < 1e-4) {
    correction = relativeLift * (0.5 + relativeLift * (-1 / 3 + relativeLift * (0.25 - relativeLift / 5)));
  } else {
    correction = 1 - Math.log1p(relativeLift) / relativeLift;
  }
  const factor = (returnK - referenceK) / returnK + (referenceK / returnK) * correction;
  if (factor < -1e-12) throw new RangeError("reference state produces negative sensible-heat exergy");
  return Math.max(0, factor);
}

function petelaExergyFactor(referenceK = 293.15, radiationTemperatureK = 5778) {
  const reference = finiteNumber(referenceK, "reference_k");
  const radiation = finiteNumber(radiationTemperatureK, "radiation_temperature_k");
  if (reference <= 0 || radiation <= 0) throw new RangeError("temperatures must be positive");
  if (reference > radiation) throw new RangeError("reference temperature must not exceed radiation temperature");
  const ratio = reference / radiation;
  return 1 - (4 / 3) * ratio + (1 / 3) * ratio ** 4;
}

function accessibleExergy(energy, exergyFactor) {
  const quantity = finiteNumber(energy, "energy");
  const factor = finiteNumber(exergyFactor, "exergy_factor");
  if (quantity < 0 || factor < 0) throw new RangeError("energy and exergy factor must be nonnegative");
  return quantity * factor;
}

function inaccessibleAnergy(energy, exergy) {
  const quantity = finiteNumber(energy, "energy");
  const accessible = finiteNumber(exergy, "exergy");
  if (quantity < 0 || accessible < 0) throw new RangeError("energy and exergy must be nonnegative");
  return Math.max(0, quantity - accessible);
}

function weightedExergyFactor(records) {
  if (!Array.isArray(records)) throw new TypeError("records must be an array");
  let energy = 0;
  let exergy = 0;
  records.forEach(([weightValue, factorValue]) => {
    const weight = finiteNumber(weightValue, "weight");
    const factor = finiteNumber(factorValue, "exergy_factor");
    if (weight < 0 || factor < 0) throw new RangeError("weights and factors must be nonnegative");
    energy += weight;
    exergy += weight * factor;
  });
  if (energy <= 0) throw new RangeError("at least one positive weight is required");
  return exergy / energy;
}

function formatEnergyNotation(quantityValue, unit, exergyFactor, precision = 3) {
  const quantity = finiteNumber(quantityValue, "quantity");
  const factor = finiteNumber(exergyFactor, "exergy_factor");
  if (quantity < 0 || factor < 0) throw new RangeError("quantity and exergy factor must be nonnegative");
  if (!unit) throw new TypeError("unit is required");
  const quantityText = precision === 0 ? quantity.toFixed(0) : quantity.toFixed(precision).replace(/\.?0+$/, "") || "0";
  const factorText = Number.isInteger(factor) ? factor.toFixed(1) : factor.toFixed(precision);
  return `${quantityText} ${unit}, fx = ${factorText}`;
}

window.EXERGY_FACTOR_KERNEL = Object.freeze({
  thermal_exergy_factor_c: thermalExergyFactorC,
  cooling_exergy_factor_c: coolingExergyFactorC,
  sensible_heat_exergy_factor_c: sensibleHeatExergyFactorC,
  petela_exergy_factor: petelaExergyFactor,
  accessible_exergy: accessibleExergy,
  inaccessible_anergy: inaccessibleAnergy,
  weighted_exergy_factor: weightedExergyFactor,
  format_energy_notation: formatEnergyNotation,
});

function apiBaseUrl() {
  if (window.EXERGY_FACTOR_API_BASE_URL) return String(window.EXERGY_FACTOR_API_BASE_URL).replace(/\/$/, "");
  if (window.location && ["localhost", "127.0.0.1"].includes(window.location.hostname)) {
    return "http://127.0.0.1:8000/v1";
  }
  return "https://exergy-factor-api.onrender.com/v1";
}

// These name carriers, so they had to follow the carrier list when it was
// deduplicated: `heat80`, `steam150` and `methaneHhv` no longer exist, and
// setting a <select> to a value that is not in it leaves the control on whatever
// was there before — the example button appeared to do nothing. The two heat
// examples now select "Heat" and supply their temperature, which is the point.
const examples = {
  electric: { energy: 1, unit: "MWh", form: "electricity", fx: 1, auto: false },
  // Replaces an "I already know fx = 0.73" example. That is not something this
  // tool does any more — the factor is its output — and cooling was the one
  // path with no example at all.
  cooling7: { energy: 1, unit: "MWh", form: "cooling", source: 7, sourceUnit: "C", sink: 30, sinkUnit: "C", auto: true },
  heat80: { energy: 4, unit: "MWh", form: "heat", source: 80, sourceUnit: "C", sink: 20, sinkUnit: "C", auto: true },
  steam150: { energy: 0.5, unit: "Btu", form: "heat", source: 150, sourceUnit: "C", sink: 20, sinkUnit: "C", auto: true },
  methane: { energy: 1.3, unit: "MWh", form: "naturalGasHhv", fx: 0.93, auto: false },
  hydrogen: { energy: 2.47, unit: "MWh", form: "hydrogen", fx: 0.83, auto: false },
};

const comparePresets = {
  // ONE entry for electricity-like output whose Exergy Factor is 1 by definition.
  // PV DC output, battery discharge, and pumped hydro output use the electricity
  // carrier at their delivery boundary; mechanical shaft work is kept separate
  // because it has its own MWh_m carrier suffix.
  electricity: { label: "Electricity", unit: "MWh", typedUnit: "MWh_e", fx: 1, tier: "F1", basis: "Delivered work at point of use" },
  mechanical: { label: "Mechanical work", unit: "MWh", typedUnit: "MWh_m", fx: 1, tier: "F1", basis: "Shaft work at the machine boundary" },

  // `needsTemperature` means the user supplies the number, not a preset. There
  // used to be thirteen fixed heat temperatures — 35, 40, 50, 60, 70, 80, 90,
  // 120, 150, 180, 250, 500 °C — and the chance a real stream sits exactly on one
  // of them is close to nil, so almost every visitor either picked a wrong
  // neighbour or gave up. The temperature is the answer; it should be typed in.
  heat: { label: "Heat", unit: "MWh", typedUnit: "MWh_th", tier: "F2", needsTemperature: "heat", basis: "Carnot factor from your source and reference temperatures" },
  cooling: { label: "Cooling", unit: "MWh", typedUnit: "MWh_cooling", tier: "F2", needsTemperature: "cooling", basis: "Cooling service against your stated ambient" },

  // Natural gas is ~93% methane and the framework's screening factor is the same
  // number, so they were literally duplicate rows: `methane` and `naturalGasLhv`
  // carried identical fx AND identical typed units. Named together instead.
  naturalGasHhv: { label: "Natural gas HHV", unit: "MWh", typedUnit: "MWh_HHV_NG", fx: 0.93, tier: "F1", basis: "Higher heating value fuel basis" },
  naturalGasLhv: { label: "Natural gas LHV", unit: "MWh", typedUnit: "MWh_LHV_CH4", fx: 1.04, tier: "F1", basis: "Lower heating value fuel basis" },
  hydrogen: { label: "Hydrogen HHV", unit: "MWh", typedUnit: "MWh_HHV_H2", fx: 0.83, tier: "F1", basis: "Higher heating value hydrogen basis" },
  hydrogenLhv: { label: "Hydrogen LHV", unit: "MWh", typedUnit: "MWh_LHV_H2", fx: 0.98, tier: "F1", basis: "Lower heating value hydrogen basis" },
  // These HHV values are screening conversions of the existing illustrative
  // LHV presets. Use an assay- or composition-specific chemical-exergy model
  // for engineering work; the basis switch must never imply a universal fuel
  // factor for grade-dependent products.
  dieselHhv: { label: "Diesel HHV", unit: "MWh", typedUnit: "MWh_HHV_diesel", fx: 0.98, tier: "F1", source: "Local illustrative HHV preset (not generated canonical data)", confidence: "illustrative_reference", basis: "Approximate chemical exergy divided by higher heating value" },
  dieselLhv: { label: "Diesel LHV", unit: "MWh", typedUnit: "MWh_LHV_diesel", fx: 1.06, tier: "F1", basis: "Lower heating value fuel basis" },
  gasolineHhv: { label: "Gasoline HHV", unit: "MWh", typedUnit: "MWh_HHV_gasoline", fx: 1.00, tier: "F1", source: "Local illustrative HHV preset (not generated canonical data)", confidence: "illustrative_reference", basis: "Approximate chemical exergy divided by higher heating value" },
  gasolineLhv: { label: "Gasoline LHV", unit: "MWh", typedUnit: "MWh_LHV_gasoline", fx: 1.07, tier: "F1", basis: "Lower heating value fuel basis" },
  coalHhv: { label: "Coal HHV", unit: "MWh", typedUnit: "MWh_HHV_coal", fx: 0.94, tier: "F1", source: "Local illustrative HHV preset (not generated canonical data)", confidence: "illustrative_reference", basis: "Approximate chemical exergy divided by higher heating value; grade and moisture matter" },
  coalLhv: { label: "Coal LHV", unit: "MWh", typedUnit: "MWh_LHV_coal", fx: 1.05, tier: "F1", basis: "Lower heating value fuel basis" },
  crudeOilHhv: { label: "Crude oil HHV", unit: "MWh", typedUnit: "MWh_HHV_crude", fx: 1.00, tier: "F1", source: "Local illustrative HHV preset (not generated canonical data)", confidence: "illustrative_reference", basis: "Approximate crude oil chemical exergy factor on a higher heating value basis" },
  crudeOil: { label: "Crude oil", unit: "MWh", typedUnit: "MWh_LHV_crude", fx: 1.06, tier: "F1", basis: "Approximate crude oil chemical exergy factor" },
  methanolHhv: { label: "Methanol HHV", unit: "MWh", typedUnit: "MWh_HHV_CH3OH", fx: 0.99, tier: "F1", basis: "Higher heating value methanol chemical exergy ratio (Szargut 1988)" },
  methanolLhv: { label: "Methanol LHV", unit: "MWh", typedUnit: "MWh_LHV_CH3OH", fx: 1.13, tier: "F1", basis: "Lower heating value methanol chemical exergy ratio (Szargut 1988)" },
  ammoniaHhv: { label: "Ammonia HHV", unit: "MWh", typedUnit: "MWh_HHV_NH3", fx: 0.88, tier: "F1", basis: "Higher heating value ammonia chemical exergy ratio (Szargut 1988)" },
  ammoniaLhv: { label: "Ammonia LHV", unit: "MWh", typedUnit: "MWh_LHV_NH3", fx: 1.07, tier: "F1", basis: "Lower heating value ammonia chemical exergy ratio (Szargut 1988)" },
  ethanolHhv: { label: "Ethanol HHV", unit: "MWh", typedUnit: "MWh_HHV_C2H5OH", fx: 0.99, tier: "F1", basis: "Higher heating value ethanol chemical exergy ratio (Szargut 1988)" },
  ethanolLhv: { label: "Ethanol LHV", unit: "MWh", typedUnit: "MWh_LHV_C2H5OH", fx: 1.10, tier: "F1", basis: "Lower heating value ethanol chemical exergy ratio (Szargut 1988)" },
  propaneHhv: { label: "Propane / LPG HHV", unit: "MWh", typedUnit: "MWh_HHV_C3H8", fx: 0.97, tier: "F1", basis: "Higher heating value propane/LPG chemical exergy ratio (Szargut 1988)" },
  propaneLhv: { label: "Propane / LPG LHV", unit: "MWh", typedUnit: "MWh_LHV_C3H8", fx: 1.05, tier: "F1", basis: "Lower heating value propane/LPG chemical exergy ratio (Szargut 1988)" },
  keroseneHhv: { label: "Kerosene / Jet fuel HHV", unit: "MWh", typedUnit: "MWh_HHV_kerosene", fx: 1.00, tier: "F1", basis: "Approximate kerosene/jet fuel chemical exergy factor on an HHV basis" },
  keroseneLhv: { label: "Kerosene / Jet fuel LHV", unit: "MWh", typedUnit: "MWh_LHV_kerosene", fx: 1.07, tier: "F1", basis: "Approximate kerosene/jet fuel chemical exergy factor on an LHV basis" },
  bunkerFuelHhv: { label: "Bunker fuel HHV", unit: "MWh", typedUnit: "MWh_HHV_bunker", fx: 1.00, tier: "F1", basis: "Approximate heavy fuel oil / marine bunker fuel chemical exergy factor (HHV)" },
  bunkerFuelLhv: { label: "Bunker fuel LHV", unit: "MWh", typedUnit: "MWh_LHV_bunker", fx: 1.06, tier: "F1", basis: "Approximate heavy fuel oil / marine bunker fuel chemical exergy factor (LHV)" },
  biomassHhv: { label: "Wood / Biomass HHV", unit: "MWh", typedUnit: "MWh_HHV_biomass", fx: 1.05, tier: "F1", basis: "Approximate dry wood/biomass chemical exergy factor (HHV; moisture matters)" },
  biomassLhv: { label: "Wood / Biomass LHV", unit: "MWh", typedUnit: "MWh_LHV_biomass", fx: 1.15, tier: "F1", basis: "Approximate dry wood/biomass chemical exergy factor (LHV; Szargut-Styrylska)" },
  biogasHhv: { label: "Biogas HHV", unit: "MWh", typedUnit: "MWh_HHV_biogas", fx: 0.94, tier: "F1", basis: "Approximate raw biogas chemical exergy factor on an HHV basis" },
  biogasLhv: { label: "Biogas LHV", unit: "MWh", typedUnit: "MWh_LHV_biogas", fx: 1.04, tier: "F1", basis: "Approximate raw biogas chemical exergy factor on an LHV basis" },
  syngasHhv: { label: "Syngas HHV", unit: "MWh", typedUnit: "MWh_HHV_syngas", fx: 0.90, tier: "F1", basis: "Approximate CO/H2 synthesis gas chemical exergy factor (HHV; H2:CO ratio matters)" },
  syngasLhv: { label: "Syngas LHV", unit: "MWh", typedUnit: "MWh_LHV_syngas", fx: 0.97, tier: "F1", basis: "Approximate CO/H2 synthesis gas chemical exergy factor (LHV; H2:CO ratio matters)" },

  solar: { label: "Solar radiation", unit: "MWh", typedUnit: "MWh_solar", fx: 0.932, tier: "F2", basis: "Petela radiation Exergy Factor" },
  custom: { label: "Custom", unit: "MWh", typedUnit: "", fx: 0.73, tier: "F1", needsCustomFactor: true, basis: "User-defined Exergy Factor" },
};

// HHV and LHV are reporting bases, not different kinds of fuel. Keep the
// paired reference factors together so the UI can expose one fuel choice and a
// single, explicit basis switch instead of duplicate select options.
const fuelBasisGroups = {
  naturalGas: {
    label: "Natural gas",
    keys: { LHV: "naturalGasLhv", HHV: "naturalGasHhv" },
  },
  hydrogen: {
    label: "Hydrogen",
    keys: { LHV: "hydrogenLhv", HHV: "hydrogen" },
  },
  diesel: {
    label: "Diesel",
    keys: { LHV: "dieselLhv", HHV: "dieselHhv" },
  },
  gasoline: {
    label: "Gasoline",
    keys: { LHV: "gasolineLhv", HHV: "gasolineHhv" },
  },
  coal: {
    label: "Coal",
    keys: { LHV: "coalLhv", HHV: "coalHhv" },
  },
  crudeOil: {
    label: "Crude oil",
    keys: { LHV: "crudeOil", HHV: "crudeOilHhv" },
  },
  methanol: {
    label: "Methanol",
    keys: { LHV: "methanolLhv", HHV: "methanolHhv" },
  },
  ammonia: {
    label: "Ammonia",
    keys: { LHV: "ammoniaLhv", HHV: "ammoniaHhv" },
  },
  ethanol: {
    label: "Ethanol",
    keys: { LHV: "ethanolLhv", HHV: "ethanolHhv" },
  },
  propane: {
    label: "Propane / LPG",
    keys: { LHV: "propaneLhv", HHV: "propaneHhv" },
  },
  kerosene: {
    label: "Kerosene / Jet fuel",
    keys: { LHV: "keroseneLhv", HHV: "keroseneHhv" },
  },
  bunkerFuel: {
    label: "Bunker fuel",
    keys: { LHV: "bunkerFuelLhv", HHV: "bunkerFuelHhv" },
  },
  biomass: {
    label: "Wood / Biomass",
    keys: { LHV: "biomassLhv", HHV: "biomassHhv" },
  },
  biogas: {
    label: "Biogas",
    keys: { LHV: "biogasLhv", HHV: "biogasHhv" },
  },
  syngas: {
    label: "Syngas",
    keys: { LHV: "syngasLhv", HHV: "syngasHhv" },
  },
};

function fuelBasisGroupForKey(key) {
  return Object.values(fuelBasisGroups).find((group) => Object.values(group.keys).includes(key)) || null;
}

function basisControlIds(prefix) {
  return prefix === "calculator"
    ? { preset: "energy-form", control: "energy-basis-control", toggle: "energy-basis-toggle" }
    : {
        preset: `compare-${prefix}-preset`,
        control: `compare-${prefix}-basis-control`,
        toggle: `compare-${prefix}-basis-toggle`,
      };
}

function updateFuelBasisControl(prefix, presetKey) {
  const ids = basisControlIds(prefix);
  const control = byId(ids.control);
  const toggle = byId(ids.toggle);
  if (!control || !toggle) return;

  const group = fuelBasisGroupForKey(presetKey);
  const basisLockedToVolumeReference = prefix === "calculator"
    && Boolean(FUEL_VOLUME_UNITS[fields["energy-unit"]?.value]);
  control.hidden = !group || basisLockedToVolumeReference;
  toggle.disabled = basisLockedToVolumeReference;
  if (!group) {
    toggle.checked = false;
    return;
  }

  const basis = Object.entries(group.keys).find(([, key]) => key === presetKey)?.[0] || "HHV";
  toggle.checked = basis === "HHV";
  toggle.setAttribute("aria-label", `${group.label} basis: ${basis}. Toggle to switch between HHV and LHV.`);
}

function currentPresetKey(prefix) {
  const select = byId(basisControlIds(prefix).preset);
  return select?.dataset.basisPreset || select?.value || "custom";
}

function syncPresetSelection(prefix) {
  const select = byId(basisControlIds(prefix).preset);
  if (select) select.dataset.basisPreset = select.value;
}

function applyFuelBasisToggle(prefix) {
  const ids = basisControlIds(prefix);
  const select = byId(ids.preset);
  const toggle = byId(ids.toggle);
  if (!select || !toggle) return;

  const group = fuelBasisGroupForKey(currentPresetKey(prefix));
  if (!group) return;
  // Keep the visible fuel option selected. The internal HHV/LHV preset is
  // stored separately because it is not itself an option in the select.
  select.dataset.basisPreset = group.keys[toggle.checked ? "HHV" : "LHV"];
}

applyCanonicalReferenceData(
  comparePresets,
  window.EXERGY_FACTOR_REFERENCE_DATA && window.EXERGY_FACTOR_REFERENCE_DATA.presets,
);

// ---------------------------------------------------------------------------
// Shareable state
//
// One versioned envelope serves shareable links and the calculate/compare
// handoff: base64url-encoded JSON in a single `?s=` parameter. Decode never
// throws — a malformed, truncated, or unknown-version link silently falls back
// to the page defaults rather than looking broken.
// ---------------------------------------------------------------------------

const STATE_VERSION = 1;
const COMPARE_SIDE_LETTERS = ["a", "b", "c", "d", "e", "f", "g", "h"];
// A comparison needs two records to be a comparison; eight keeps the row grid
// and the exports readable. Raising the cap is a usability decision, not a
// thermodynamic one.
const COMPARE_MAX_ROWS = 8;
const COMPARE_MIN_ROWS = 2;
const COMPARE_FIELD_SUFFIXES = ["preset", "basis-toggle", "quantity", "unit", "factor", "source", "source-unit", "sink", "sink-unit", "return", "return-unit"];
const TEMPERATURE_UNITS = ["C", "F", "K"];

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded) {
  const padded = String(encoded).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeStateEnvelope(state) {
  return toBase64Url(JSON.stringify(state));
}

function decodeStateEnvelope(raw) {
  try {
    const parsed = JSON.parse(fromBase64Url(raw));
    if (!parsed || typeof parsed !== "object" || parsed.v !== STATE_VERSION || typeof parsed.page !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

const fields = {};
let exportReady = false;

function setExportReady(valid) {
  exportReady = valid;
  ["export-csv", "export-png"].forEach((id) => {
    if (fields[id]) fields[id].disabled = !valid;
  });
}

function applyCanonicalReferenceData(presets, canonicalPresets) {
  if (!canonicalPresets) return;
  Object.entries(canonicalPresets).forEach(([key, canonical]) => {
    const preset = presets[key];
    if (!preset) return;
    if (Number.isFinite(canonical.fx)) preset.fx = canonical.fx;
    if (canonical.base_unit) preset.unit = canonical.base_unit;
    if (canonical.typed_unit) preset.typedUnit = canonical.typed_unit;
    if (canonical.tier) preset.tier = canonical.tier;
    if (canonical.basis) preset.basis = canonical.basis;
    if (canonical.reference) preset.reference = canonical.reference;
    if (canonical.boundary) preset.boundary = canonical.boundary;
    if (canonical.calculation) preset.calculation = canonical.calculation;
    if (canonical.adoption_note) preset.adoptionNote = canonical.adoption_note;
    if (canonical.source) preset.source = canonical.source;
    if (canonical.confidence) preset.confidence = canonical.confidence;
    if (Number.isFinite(canonical.sourceC)) preset.sourceC = canonical.sourceC;
    if (Number.isFinite(canonical.sinkC)) preset.sinkC = canonical.sinkC;
  });
}

function byId(id) {
  return document.getElementById(id);
}

function hasField(id) {
  return Boolean(fields[id]);
}

function hasCalculator() {
  return hasField("energy-value") && hasField("energy-unit") && hasField("notation-output");
}

function hasCompare() {
  return hasField("compare-bars") && compareSides().length >= 2;
}

// The side list comes from the DOM, so the page owns the row count and the
// script follows it. Everything per-row is already side-interpolated.
function compareSides() {
  return [...document.querySelectorAll("[data-compare-row]")].map((el) => el.dataset.compareRow);
}

function cacheCompareFields() {
  compareSides().forEach((side) => {
    COMPARE_FIELD_SUFFIXES.forEach((suffix) => {
      fields[`compare-${side}-${suffix}`] = byId(`compare-${side}-${suffix}`);
    });
  });
}

function hasApiHealthCheck() {
  return hasField("api-health-check") && hasField("api-health-status");
}

function cacheFields() {
  [
    "energy-value",
    "energy-unit",
    "energy-form",
    "energy-basis-toggle",
    "custom-factor",
    "advanced-options",
    "source-temp",
    "source-unit",
    "exergy-factor",
    "factor-unit",
    "sink-temp",
    "sink-unit",
    "return-temp",
    "return-unit",
    "reverse-mode-toggle",
    "target-exergy",
    "target-unit",
    "calculator-result",
    "notation-output",
    "fx-output",
    "work-output",
    "anergy-output",
    "exergy-output",
    "method-output",
    "tier-output",
    "basis-output",
    "conversion-grid",
    "copy-notation",
    "copy-link",
    "send-to-compare",
  ].forEach((id) => {
    fields[id] = byId(id);
  });
  cacheCompareFields();
  matchMeterFields().forEach((id) => {
    fields[id] = byId(id);
  });
  [
    "compare-bars",
    "compare-summary",
    "compare-equivalence",
    "compare-rows",
    "add-compare-row",
    "api-health-check",
    "api-health-status",
    "export-csv",
    "export-png",
  ].forEach((id) => {
    fields[id] = byId(id);
  });
}

function inputNumber(value) {
  return value == null || String(value).trim() === "" ? NaN : Number(value);
}

function tempToK(value, unit) {
  const number = inputNumber(value);
  if (!Number.isFinite(number)) return NaN;
  if (unit === "K") return number;
  if (unit === "C") return number + 273.15;
  if (unit === "F") return ((number - 32) * 5) / 9 + 273.15;
  return NaN;
}

// The declaration bracket is published in Celsius whatever the user typed, so two
// records from two people are comparable without unit archaeology.
function toCelsius(value, unit) {
  const kelvin = tempToK(value, unit);
  return Number.isFinite(kelvin) ? kelvin - 273.15 : NaN;
}

// Each temperature keeps its own unit picker. Falling back to Celsius rather
// than returning undefined matters: undefined reaches tempToK, which yields NaN,
// and the entire thermal answer disappears with nothing on screen to say why.
function sourceUnit() {
  return fields["source-unit"]?.value || "C";
}

function sinkUnit() {
  return fields["sink-unit"]?.value || "C";
}

function format(value, precision = 4) {
  if (!Number.isFinite(value)) return "invalid";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 100000 || abs < 0.0001) return value.toExponential(3);
  return Number(value.toFixed(precision)).toString();
}

// A COMPUTED Exergy Factor keeps its trailing zeros: 0.170, not 0.17, and 0.730,
// not 0.73. Those digits show the precision being claimed, and dropping them made
// the published figure look different from the value a reader recomputes
// (1 - 293.15/353.15 = 0.16990 -> 0.170).
//
// An EXACT factor is not padded. Electricity is 1 by definition, not 1 measured to
// three decimals, so it reads fx = 1.0. The quantity is never padded either.
function formatFactor(value) {
  if (!Number.isFinite(value)) return "invalid";
  if (Number.isInteger(value)) return value.toFixed(1);
  return value.toFixed(3);
}

// A temperature as it appears inside the declaration bracket. Keep the degree
// symbol visible so the notation matches the on-page temperature controls.
function formatBracketTemp(celsius) {
  // One decimal. A stream entered as 340 F is 171.1111... C, and printing
  // `Th = 171.111 C` claims a precision the reading never had.
  return `${Number(celsius.toFixed(1))} °C`;
}

// The declaration bracket, wherever there is one to declare.
//
// The full form is the useful one: it carries the conditions the factor was
// derived at, so a reader can re-derive it instead of taking it on trust. The
// short form is correct only when there is genuinely nothing to declare —
// electricity is 1 whatever the environment does.
//
// A fuel has something to declare too, and it was being dropped: HHV and LHV give
// materially different factors for the same fuel (0.930 against 1.040 for natural
// gas), so a bare `1 MWh_HHV_NG, fx = 0.930` leaves the reader to infer the basis
// from the unit suffix. The library states it as `[basis = HHV]`; so does this.
function declarationBracket({ preset, sourceC, sinkC, coldC, returnC }) {
  if (Number.isFinite(coldC) && Number.isFinite(sinkC)) {
    return ` [Tcold = ${formatBracketTemp(coldC)}, T0 = ${formatBracketTemp(sinkC)}]`;
  }
  // Supply/return heat carries all three temperatures so the glide-aware
  // sensible-heat factor stays re-derivable from the record alone.
  if (Number.isFinite(returnC) && Number.isFinite(sourceC) && Number.isFinite(sinkC)) {
    return ` [Ts = ${formatBracketTemp(sourceC)}, Tr = ${formatBracketTemp(returnC)}, T0 = ${formatBracketTemp(sinkC)}]`;
  }
  if (Number.isFinite(sourceC) && Number.isFinite(sinkC) && sourceC >= sinkC) {
    return ` [Th = ${formatBracketTemp(sourceC)}, T0 = ${formatBracketTemp(sinkC)}]`;
  }
  const basis = /_(HHV|LHV)_/.exec(preset?.typedUnit || "");
  if (basis) return ` [basis = ${basis[1]}]`;
  return "";
}

function renderNotation(output, notation, bracket = "") {
  if (!output) return;
  output.replaceChildren();

  const main = document.createElement("span");
  main.className = "exergy-notation-main";
  main.textContent = notation;
  output.append(main);

  if (!bracket) return;
  output.append(document.createTextNode(" "));
  const conditions = document.createElement("span");
  conditions.className = "exergy-notation-bracket";
  conditions.textContent = bracket.trim();
  output.append(conditions);
}

function formatDisplayEnergy(value) {
  return format(value, 3);
}

function normalizeUnit(unit) {
  return unit;
}

function typedSuffix(typedUnit) {
  if (!typedUnit || !typedUnit.includes("_")) return "";
  return typedUnit.slice(typedUnit.indexOf("_"));
}

function displayUnit(unit, preset = null) {
  if (!preset || !preset.typedUnit || unit.includes("(")) return unit;
  const suffix = typedSuffix(preset.typedUnit);
  return suffix ? `${unit}${suffix}` : unit;
}

function displayExergyUnit(unit) {
  return unit.replace(/\(.+\)/, "");
}

// Fuel-volume units carry a heating value the calculator applies for you.
//
// A barrel and an scf measure VOLUME, so `ENERGY_TO_J` is already assuming an
// energy content to convert them — here, pinned EIA 2026 U.S.-average estimates.
// A volume and fuel name still cannot determine a meter-specific heating value. That
// assumption was invisible: a visitor picking `bbl(oil)` had no way to see which
// heating value they had just accepted, and the carrier they picked in the form
// above could contradict the one the unit implies.
//
// Both are now locked and shown. The unit already decides the fuel and its energy
// content, so those two fields stop being editable, which is also the clearest
// way to show what IS still theirs to enter.
// `reportIn` keeps the reported figure at a readable size. A single scf in MWh is
// 0.0003, and its exergy rounds to a bare "0" on screen — a number that looks like
// an error rather than a small quantity.
const FUEL_VOLUME_UNITS = {
  "bbl(oil)": { form: "crudeOil", reportIn: "MWh", display: "5.689 MMBtu per barrel (EIA 2026 estimated U.S. crude-oil average)" },
  "scf(natural gas)": { form: "naturalGasHhv", reportIn: "kWh", display: "1,036 Btu per scf (EIA 2026 estimated U.S. natural-gas average), HHV" },
  "Mcf(natural gas)": { form: "naturalGasHhv", reportIn: "MWh", display: "1.036 MMBtu per Mcf (EIA 2026 estimated U.S. natural-gas average), HHV" },
  "MMcf(natural gas)": { form: "naturalGasHhv", reportIn: "MWh", display: "1,036 MMBtu per MMcf (EIA 2026 estimated U.S. natural-gas average), HHV" },
};

const ENERGY_UNIT_TOOLTIPS = {
  boe: "1 boe is defined here as 5.800 MMBtu (nominal U.S. DOE convention). It is an energy-equivalent unit, not a barrel of crude oil or a meter-specific heating value.",
};

function fuelVolumeTooltip(fixed) {
  return `Uses ${fixed.display}. This is an estimated reference conversion, not a meter-specific heating value; use the Python library with your measured HHV or LHV when accuracy matters.`;
}

// Exposed for the repository's headless numerical conformance check. The public
// UI still uses the same objects and functions directly.
window.EXERGY_FACTOR_CALCULATION_INTERNALS = Object.freeze({
  ENERGY_TO_J,
  FUEL_VOLUME_UNITS,
  thermalFactorFromTemperatures,
  sensibleHeatExergyFactorC,
});

function applyFixedValuesForUnit() {
  if (!hasField("energy-unit") || !hasField("energy-form")) return;
  const selectedUnit = fields["energy-unit"].value;
  const fixed = FUEL_VOLUME_UNITS[selectedUnit];
  const unitHelp = byId("energy-unit-help");
  const form = fields["energy-form"];

  if (!fixed) {
    if (unitHelp) unitHelp.dataset.tooltip = ENERGY_UNIT_TOOLTIPS[selectedUnit] || unitHelp.dataset.defaultTooltip || "";
    form.disabled = false;
    updateFuelBasisControl("calculator", currentPresetKey("calculator"));
    return;
  }

  // The unit names the fuel, so the carrier is not a free choice any more.
  if (currentPresetKey("calculator") !== fixed.form) {
    form.value = fixed.form;
    syncPresetSelection("calculator");
    applyCalculatorForm();
  }
  updateFuelBasisControl("calculator", fixed.form);
  form.disabled = true;
  if (unitHelp) unitHelp.dataset.tooltip = fuelVolumeTooltip(fixed);
}

function tierDescription(tier) {
  const tiers = window.EXERGY_FACTOR_REFERENCE_DATA && window.EXERGY_FACTOR_REFERENCE_DATA.fidelity_tiers;
  const match = Array.isArray(tiers) ? tiers.find((item) => item.tier === tier) : null;
  if (!match) return tier || "F1";
  return `${match.tier} ${match.name}`;
}

function resultEvidence(preset, unit, method = "", tier = preset.tier || "F1") {
  let source = preset.source || "Exergy Factor browser model";
  let limits;
  if (preset.needsTemperature === "heat") {
    limits = "Ideal Carnot work potential at the stated temperatures; not equipment output or a finite-stream heat-recovery calculation.";
    method ||= "Thermal Carnot factor from stated source and reference temperatures.";
    source = "Carnot relation and user-entered temperatures";
  } else if (preset.needsTemperature === "cooling") {
    limits = "Ideal minimum work for the stated cooling service; not actual chiller electricity use or COP.";
    method ||= "Cooling-service factor from stated cold and ambient temperatures.";
    source = "Reversible cooling relation and user-entered temperatures";
  } else if (preset.needsCustomFactor) {
    limits = "User-defined factor; source, reference conditions and boundary not supplied or independently validated.";
    method ||= "User-defined Exergy Factor.";
    source = "User input";
  } else if (/_(HHV|LHV)_/.test(preset.typedUnit || "")) {
    limits = preset.confidence === "illustrative_reference"
      ? "Illustrative screening preset; use measured heating value and composition-specific chemical exergy for engineering studies."
      : "Reference screening factor; not a fuel assay or guaranteed work output. Declare composition for engineering studies.";
    method ||= preset.calculation || "Approximate chemical exergy divided by declared heating value.";
  } else if (preset === comparePresets.solar) {
    limits = "Reference solar radiation factor at 20 °C; not PV output or site-specific radiation quality.";
    method ||= preset.calculation;
  } else {
    limits = "Work potential at the stated delivery boundary; conversion losses are separate.";
    method ||= preset.calculation;
  }
  const fixed = FUEL_VOLUME_UNITS[unit];
  if (fixed) {
    source += `; ${fixed.display}`;
    limits += " Volume conversion is an estimated average, not a measured heating value.";
  }
  return { tier: tierDescription(tier), method, basis: preset.basis, source, limits };
}

function hasAdvancedSourceOverride() {
  return hasField("source-temp") && fields["source-temp"].value.trim() !== "";
}

function hasCustomFactorOverride() {
  return hasField("custom-factor") && fields["custom-factor"].value.trim() !== "";
}

function thermalFactorFromTemperatures(sourceValue, sourceUnit, sinkValue, sinkUnit) {
  const hasSinkTemp = String(sinkValue).trim() !== "";
  const sourceK = tempToK(sourceValue, sourceUnit);
  const sinkK = tempToK(sinkValue, sinkUnit);
  if (!hasSinkTemp || !Number.isFinite(sourceK) || !Number.isFinite(sinkK) || sourceK <= 0 || sinkK <= 0 || sourceK < sinkK) {
    return NaN;
  }
  return 1 - sinkK / sourceK;
}

function returnTempValue() {
  return fields["return-temp"]?.value?.trim() ?? "";
}

function hasReturnTemp() {
  return hasField("return-temp") && returnTempValue() !== "";
}

function returnUnit() {
  return fields["return-unit"]?.value || "C";
}

function calculateFactor() {
  if (hasField("energy-form")) {
    const formKey = currentPresetKey("calculator");
    const preset = comparePresets[formKey] || comparePresets.custom;

    // Cooling is decided FIRST. It shares the two temperature inputs with heat but
    // uses a different equation, and the generic thermal branch below would read a
    // chiller as a heat source colder than its sink and simply refuse it.
    if (preset.needsTemperature === "cooling") {
      const coldC = toCelsius(fields["source-temp"]?.value, sourceUnit());
      const ambientC = toCelsius(fields["sink-temp"]?.value, sinkUnit());
      if (!Number.isFinite(coldC) || !Number.isFinite(ambientC) || coldC <= -273.15 || ambientC <= -273.15) {
        return { factor: NaN, method: "Enter the temperature you are cooling to, and the ambient you reject heat to.", tier: "F2" };
      }
      if (coldC > ambientC) {
        return { factor: NaN, method: "A cooling service cannot be warmer than the ambient it is rejected to.", tier: "F2" };
      }
      return {
        factor: coolingExergyFactorC(coldC, ambientC),
        method: "F2 cooling factor from your service and ambient temperatures.",
        tier: "F2",
        coldC,
        sinkC: ambientC,
      };
    }

    if (hasAdvancedSourceOverride()) {
      // A filled return temperature switches heat to the glide-aware
      // sensible-heat kernel, with the reference environment as ambient. The
      // empty-return case below keeps the plain Carnot relation. The two heat
      // equations are deliberately distinct: the district80to50 preset reports
      // plain Carnot at the same temperatures, and data/ is never hand-edited.
      if (preset.needsTemperature === "heat" && hasReturnTemp()) {
        const supplyC = toCelsius(fields["source-temp"].value, sourceUnit());
        const returnC = toCelsius(returnTempValue(), returnUnit());
        const referenceC = toCelsius(fields["sink-temp"].value, sinkUnit());
        if (!Number.isFinite(supplyC) || !Number.isFinite(returnC) || !Number.isFinite(referenceC)) {
          return { factor: NaN, method: "Enter supply, return, and reference temperatures with supply greater than return.", tier: "F2" };
        }
        try {
          const sensibleFactor = sensibleHeatExergyFactorC(supplyC, returnC, referenceC);
          return {
            factor: sensibleFactor,
            method: "F2 sensible-heat factor from supply, return, and reference temperatures.",
            tier: "F2",
            sourceC: supplyC,
            returnC,
            sinkC: referenceC,
          };
        } catch (error) {
          // The kernel stays throw-pure (the conformance contract asserts the
          // invalid case throws), so the UI maps the rejection onto the same
          // user-facing error path every other invalid input takes.
          if (error instanceof RangeError) {
            return { factor: NaN, method: "Supply temperature must exceed return temperature.", tier: "F2" };
          }
          throw error;
        }
      }
      const factor = thermalFactorFromTemperatures(
        fields["source-temp"].value,
        sourceUnit(),
        fields["sink-temp"].value,
        sinkUnit(),
      );
      if (!Number.isFinite(factor)) {
        return { factor: NaN, method: "Enter source and sink temperatures with source greater than or equal to sink.", tier: "F2" };
      }
      // Carry the temperatures out with the factor. Without them the caller can
      // only print the short form, which is why this calculator published records
      // nobody could check even when it knew both temperatures.
      return {
        factor,
        method: "F2 thermal factor from source and sink temperatures.",
        tier: "F2",
        sourceC: toCelsius(fields["source-temp"].value, sourceUnit()),
        sinkC: toCelsius(fields["sink-temp"].value, sinkUnit()),
      };
    }

    if (hasCustomFactorOverride()) {
      const custom = Number(fields["custom-factor"]?.value);
      if (Number.isFinite(custom) && custom >= 0) {
        return { factor: custom, method: "F1 custom Exergy Factor provided by user.", tier: "F1" };
      }
      return { factor: NaN, method: "Custom Exergy Factor must be a nonnegative number.", tier: "F1" };
    }

    // Heat with no temperature yet: say what is needed instead of showing a
    // number from a preset the visitor did not choose.
    if (preset.needsTemperature === "heat") {
      return { factor: NaN, method: "Enter the temperature your heat is delivered at, and your reference temperature.", tier: "F2" };
    }

    if (formKey !== "custom") {
      return { factor: preset.fx, method: `${preset.tier || "F1"} reference factor for ${preset.label}.`, tier: preset.tier || "F1" };
    }

    return { factor: NaN, method: "Enter a custom Exergy Factor or source and sink temperatures.", tier: "F1" };
  }

  return { factor: NaN, method: "Enter source and sink temperatures with source greater than or equal to sink.", tier: "F2" };
}

function currentEnergyJ() {
  const quantity = inputNumber(fields["energy-value"].value);
  const unit = fields["energy-unit"].value;
  if (!Number.isFinite(quantity) || quantity < 0 || !ENERGY_TO_J[unit]) return NaN;
  return quantity * ENERGY_TO_J[unit];
}

function renderConversions(energyJ, exergyJ) {
  if (!hasField("conversion-grid")) return;

  const rows = [
    ["Energy", `${formatDisplayEnergy(energyJ / ENERGY_TO_J.kWh)} kWh`],
    ["Energy", `${formatDisplayEnergy(energyJ / ENERGY_TO_J.MWh)} MWh`],
    ["Energy", `${formatDisplayEnergy(energyJ / ENERGY_TO_J.GJ)} GJ`],
    ["Energy", `${formatDisplayEnergy(energyJ / ENERGY_TO_J.MMBtu)} MMBtu`],
    ["Exergy", `${formatDisplayEnergy(exergyJ / ENERGY_TO_J.kWh)} kWh_ex`],
    ["Exergy", `${formatDisplayEnergy(exergyJ / ENERGY_TO_J.MWh)} MWh_ex`],
    ["Exergy", `${formatDisplayEnergy(exergyJ / ENERGY_TO_J.GJ)} GJ_ex`],
    ["Exergy", `${formatDisplayEnergy(exergyJ / ENERGY_TO_J.MMBtu)} MMBtu_ex`],
  ];

  fields["conversion-grid"].innerHTML = rows
    .map(
      ([label, value]) => `
        <div class="conversion-card">
          <span>${label}</span>
          <strong>${value}</strong>
        </div>
      `
    )
    .join("");
}

// Heat and cooling get their factor from this row's own temperatures. Everything
// else keeps the editable factor field, which is the right control for a carrier
// whose factor is a property of the fuel rather than of your site.
function compareRowTemperatures(side, preset) {
  if (!preset.needsTemperature) return {};
  const sourceC = fields[`compare-${side}-source`]?.value;
  const sinkC = fields[`compare-${side}-sink`]?.value;
  const sourceUnit = fields[`compare-${side}-source-unit`]?.value || "C";
  const sinkUnit = fields[`compare-${side}-sink-unit`]?.value || "C";
  const sourceK = tempToK(sourceC, sourceUnit);
  const sinkK = tempToK(sinkC, sinkUnit);
  const sourceCelsius = toCelsius(sourceC, sourceUnit);
  const sinkCelsius = toCelsius(sinkC, sinkUnit);
  if (!Number.isFinite(sourceK) || !Number.isFinite(sinkK)) return { factor: NaN };
  if (preset.needsTemperature === "cooling") {
    if (sourceK > sinkK || sourceK <= 0 || sinkK <= 0) return { factor: NaN };
    return { factor: sinkK / sourceK - 1, coldC: sourceCelsius, sinkC: sinkCelsius };
  }
  // A filled return temperature switches this heat row to the glide-aware
  // sensible-heat kernel; an empty one keeps the plain Carnot relation. The
  // two heat equations stay deliberately distinct — the district80to50 preset
  // reports plain Carnot at the same temperatures.
  const returnRaw = fields[`compare-${side}-return`]?.value?.trim() ?? "";
  if (returnRaw !== "") {
    const returnC = fields[`compare-${side}-return`]?.value;
    const returnUnitValue = fields[`compare-${side}-return-unit`]?.value || "C";
    const returnCelsius = toCelsius(returnC, returnUnitValue);
    if (!Number.isFinite(returnCelsius)) return { factor: NaN };
    try {
      return {
        factor: sensibleHeatExergyFactorC(sourceCelsius, returnCelsius, sinkCelsius),
        sourceC: sourceCelsius,
        returnC: returnCelsius,
        sinkC: sinkCelsius,
      };
    } catch (error) {
      if (error instanceof RangeError) return { factor: NaN };
      throw error;
    }
  }
  if (sourceK < sinkK || sourceK <= 0 || sinkK <= 0) return { factor: NaN };
  return { factor: 1 - sinkK / sourceK, sourceC: sourceCelsius, sinkC: sinkCelsius };
}

function compareRow(side) {
  const prefix = `compare-${side}`;
  const presetKey = currentPresetKey(side);
  const preset = comparePresets[presetKey] || comparePresets.custom;
  const quantity = inputNumber(fields[`${prefix}-quantity`].value);
  const unit = fields[`${prefix}-unit`].value;
  const derived = compareRowTemperatures(side, preset);
  const factor = preset.needsTemperature ? derived.factor : inputNumber(fields[`${prefix}-factor`].value);
  const fixed = FUEL_VOLUME_UNITS[unit];
  const compatible = !fixed || presetKey === fixed.form;
  const energyJ = compatible && Number.isFinite(quantity) && quantity >= 0 && ENERGY_TO_J[unit]
    ? quantity * ENERGY_TO_J[unit]
    : NaN;
  const reportUnit = fixed ? fixed.reportIn : unit;
  const reportQuantity = fixed ? energyJ / ENERGY_TO_J[reportUnit] : quantity;
  const exergyJ = Number.isFinite(energyJ) && Number.isFinite(factor) && factor >= 0
    ? energyJ * factor
    : NaN;
  return {
    side: side.toUpperCase(),
    evidence: resultEvidence(preset, unit),
    presetKey,
    label: preset.label,
    quantity,
    unit,
    reportQuantity,
    displayUnit: displayUnit(reportUnit, preset),
    // Now that a heat or cooling row carries its own temperatures, it has a full
    // declaration to publish like everything else.
    bracket: declarationBracket({ preset, ...derived }),
    sourceC: derived.sourceC,
    sinkC: derived.sinkC,
    coldC: derived.coldC,
    returnC: derived.returnC,
    factor,
    energyJ,
    exergyJ,
    exergyInUnit: exergyJ / ENERGY_TO_J[reportUnit],
    exergyUnit: displayExergyUnit(reportUnit),
    mwhEx: exergyJ / ENERGY_TO_J.MWh,
  };
}

function renderCompare() {
  if (!hasCompare()) return;

  setExportReady(false);
  const rows = compareSides().map(compareRow);
  if (rows.some((row) => !Number.isFinite(row.exergyJ))) {
    fields["compare-bars"].innerHTML = "";
    fields["compare-summary"].textContent = "Check comparison inputs.";
    if (hasField("compare-equivalence")) fields["compare-equivalence"].textContent = "";
    return;
  }

  setExportReady(true);

  fields["compare-bars"].innerHTML = `
    <div class="compare-result-head">
      <span></span>
      <span>Exergy Factor Notation</span>
      <span>Exergy Factor</span>
      <span>Total Energy</span>
    </div>
    ${rows.map((row) => {
      const factorLabel = formatFactor(row.factor);
      const inaccessibleJ = inaccessibleAnergy(row.energyJ, row.exergyJ);
      const inaccessibleInUnit = inaccessibleJ / ENERGY_TO_J[row.exergyUnit];
      const splitTotalJ = row.exergyJ + inaccessibleJ;
      const accessiblePct = splitTotalJ > 0 ? Math.min(100, Math.max(0, (row.exergyJ / splitTotalJ) * 100)) : 0;
      const anergyPct = splitTotalJ > 0 ? Math.max(0, 100 - accessiblePct) : 0;
      const accessibleBarWidth = Number(accessiblePct.toFixed(2));
      const anergyBarWidth = Number(anergyPct.toFixed(2));
      const accessiblePctLabel = `${accessiblePct.toFixed(1)}%`;
      const anergyPctLabel = `${anergyPct.toFixed(1)}%`;
      const bracket = row.bracket.trim();
      return `
        <div class="compare-result-row">
          <div class="compare-result-side">${row.side}</div>
          <div class="compare-result-notation" id="compare-${row.side.toLowerCase()}-notation">${format(row.reportQuantity, 4)} ${row.displayUnit}, fx = ${factorLabel}${bracket ? ` <span class="compare-result-bracket">${bracket}</span>` : ""}</div>
          <div class="compare-result-factor" data-label="Exergy Factor">
            <strong class="compare-factor-value">${factorLabel}</strong>
          </div>
          <div class="compare-result-quality" data-label="Total Energy">
            <div class="compare-quality-meter" id="compare-quality-meter-${row.side.toLowerCase()}" role="img" aria-label="Accessible Exergy ${accessiblePctLabel}, Inaccessible Anergy ${anergyPctLabel}">
              <svg class="compare-quality-chart" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <rect class="compare-quality-track" x="0" y="0" width="100" height="14"></rect>
                <rect class="compare-quality-accessible" x="0" y="0" width="${accessibleBarWidth}" height="14"></rect>
                <rect class="compare-quality-anergy" x="${accessibleBarWidth}" y="0" width="${anergyBarWidth}" height="14"></rect>
              </svg>
            </div>
            <div class="compare-quality-legend">
              <div class="compare-quality-stat">
                <span class="compare-quality-label">
                  <span class="compare-quality-swatch is-accessible" aria-hidden="true"></span>
                  <span class="compare-quality-name is-accessible">Accessible Exergy</span>
                </span>
                <span class="compare-quality-metric">
                  <strong class="compare-result-value accessible" data-label="Accessible Exergy">${formatDisplayEnergy(row.exergyInUnit)} ${row.exergyUnit}</strong>
                  <span class="compare-quality-pct is-accessible">(${accessiblePctLabel})</span>
                </span>
              </div>
              <div class="compare-quality-stat">
                <span class="compare-quality-label">
                  <span class="compare-quality-swatch is-anergy" aria-hidden="true"></span>
                  <span class="compare-quality-name is-anergy">Inaccessible Anergy</span>
                </span>
                <span class="compare-quality-metric">
                  <strong class="compare-result-value inaccessible" data-label="Inaccessible Anergy">${formatDisplayEnergy(inaccessibleInUnit)} ${row.exergyUnit}</strong>
                  <span class="compare-quality-pct is-anergy">(${anergyPctLabel})</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join("")}
  `;

  if (rows.every((row) => row.mwhEx === 0)) {
    fields["compare-summary"].textContent = "All records have zero accessible exergy.";
    if (hasField("compare-equivalence")) fields["compare-equivalence"].textContent = "";
    return;
  }
  // The ratio sentence compares the strongest and weakest rows by accessible
  // exergy. At exactly two rows that is the same a-against-b wording as before,
  // so the shipped sentence is unchanged.
  const higher = rows.reduce((best, row) => (row.mwhEx > best.mwhEx ? row : best), rows[0]);
  const lower = rows.reduce((worst, row) => (row.mwhEx < worst.mwhEx ? row : worst), rows[0]);
  if (lower.mwhEx === 0) {
    fields["compare-summary"].textContent = `${higher.label} carries accessible exergy; ${lower.label} is zero for these inputs.`;
    renderEquivalence(rows);
    return;
  }
  fields["compare-summary"].textContent = `${format(higher.quantity, 3)} ${higher.unit} of ${sentenceLabel(higher)} carries ${format(higher.mwhEx / lower.mwhEx, 2)} times the accessible exergy of ${format(lower.quantity, 3)} ${lower.unit} of ${sentenceLabel(lower)}.`;
  renderEquivalence(rows);
}

function sentenceLabel(row) {
  const label = row.label.replace(/\s+(HHV|LHV)$/i, "").toLowerCase();
  if (row.presetKey === "heat" && Number.isFinite(row.sourceC) && Number.isFinite(row.sinkC)) {
    return `${label} at ${formatBracketTemp(row.sourceC)} in a ${formatBracketTemp(row.sinkC)} environment`;
  }
  if (row.presetKey === "cooling" && Number.isFinite(row.coldC) && Number.isFinite(row.sinkC)) {
    return `${label} at ${formatBracketTemp(row.coldC)} in a ${formatBracketTemp(row.sinkC)} environment`;
  }
  return label;
}

function renderEquivalence(rows) {
  if (!hasField("compare-equivalence")) return;

  // Every row is expressed against the strongest row, one line each.
  const strongest = rows.reduce((best, row) => (row.mwhEx > best.mwhEx ? row : best), rows[0]);
  if (!Number.isFinite(strongest.factor) || strongest.factor <= 0 || !ENERGY_TO_J[strongest.unit]) {
    fields["compare-equivalence"].textContent = "Equivalence requires the strongest row to have a positive Exergy Factor.";
    return;
  }

  fields["compare-equivalence"].textContent = rows
    .map((row) => {
      if (row === strongest) {
        return `${format(row.quantity, 3)} ${row.unit} of ${sentenceLabel(row)} carries the most accessible exergy of the records compared.`;
      }
      if (!Number.isFinite(row.factor) || row.factor <= 0 || !ENERGY_TO_J[row.unit] || !Number.isFinite(row.exergyJ)) {
        return `${sentenceLabel(row)}: check the inputs — no equivalence could be solved.`;
      }
      const equivalentQuantity = row.exergyJ / (strongest.factor * ENERGY_TO_J[strongest.unit]);
      return `${format(equivalentQuantity, 3)} ${strongest.unit} of ${sentenceLabel(strongest)} carries the same accessible exergy as ${format(row.quantity, 3)} ${row.unit} of ${sentenceLabel(row)}.`;
    })
    .join(" ");
}

function applyCalculatorForm() {
  if (!hasCalculator() || !hasField("energy-form")) return;

  const presetKey = currentPresetKey("calculator");
  const preset = comparePresets[presetKey] || comparePresets.custom;
  updateFuelBasisControl("calculator", presetKey);
  if (hasField("factor-unit")) fields["factor-unit"].value = "decimal";
  if (hasField("exergy-factor")) fields["exergy-factor"].value = preset.fx;
  if (hasField("custom-factor")) fields["custom-factor"].value = "";
  if (hasField("source-temp")) {
    fields["source-temp"].value = preset.needsTemperature === "heat"
      ? "100"
      : preset.needsTemperature === "cooling" ? "0" : "";
  }
  if (hasField("source-unit")) fields["source-unit"].value = "C";
  // Cooling is rejected to ambient, which is warmer than the service, so its
  // sensible default differs from heat's.
  if (hasField("sink-temp")) fields["sink-temp"].value = preset.needsTemperature === "cooling" ? "30" : "20";
  if (hasField("sink-unit")) fields["sink-unit"].value = "C";
  if (hasField("return-temp")) fields["return-temp"].value = "";
  if (hasField("return-unit")) fields["return-unit"].value = "C";

  // Show the temperatures only for the carriers whose factor depends on them,
  // the way the comparison page does. A fuel's factor is a property of the fuel;
  // leaving two temperature boxes sitting there implied they did something.
  const wantsTemps = Boolean(preset.needsTemperature);
  const wantsReturnTemp = preset.needsTemperature === "heat";
  const sourceRow = byId("source-temp-row");
  const sinkRow = byId("sink-temp-row");
  const returnRow = byId("return-temp-row");
  // The Custom form is the one carrier whose factor is stated, not derived: the
  // compare rows' editable-factor pattern, revived in the calculator so a custom
  // record can be shared and handed off without losing its factor.
  const customRow = byId("custom-factor-row");
  if (customRow) customRow.hidden = presetKey !== "custom";
  if (sourceRow) sourceRow.hidden = !wantsTemps;
  if (sinkRow) sinkRow.hidden = !wantsTemps;
  // The return temperature is optional and heat-specific: filling it switches
  // the factor to the glide-aware sensible-heat kernel, leaving it empty keeps
  // the plain Carnot relation with the sink as reference.
  if (returnRow) returnRow.hidden = !wantsReturnTemp;

  // "Source" and "Sink" are the wrong words for a chiller: nothing is sourced
  // from the cold side, and the ambient is what heat is rejected TO.
  const cooling = preset.needsTemperature === "cooling";
  const sourceLabel = sourceRow?.querySelector("label");
  const sinkLabel = sinkRow?.querySelector("label");
  if (sourceLabel) sourceLabel.textContent = cooling ? "Cooling Temperature" : "Source Temperature";
  if (sinkLabel) sinkLabel.textContent = cooling ? "Ambient Temperature" : "Sink Temperature";
  if (hasField("source-temp")) fields["source-temp"].placeholder = cooling ? "7" : "80";
}

function calculatorReverseMode() {
  return hasField("reverse-mode-toggle") && fields["reverse-mode-toggle"].checked === true;
}

function renderCalculatorError(method, tier, preset) {
  setExportReady(false);
  window.__exergyLatestEvidence = {
    tier: tierDescription(tier),
    method,
    basis: preset.basis || "No basis",
    source: "No result",
    limits: "No valid result to export.",
  };
  renderNotation(fields["notation-output"], "Check the inputs");
  if (hasField("fx-output")) fields["fx-output"].textContent = "No result";
  if (hasField("work-output")) fields["work-output"].textContent = "No result";
  if (hasField("anergy-output")) fields["anergy-output"].textContent = "No result";
  if (hasField("exergy-output")) fields["exergy-output"].textContent = "No result";
  if (hasField("method-output")) fields["method-output"].textContent = method;
  if (hasField("tier-output")) fields["tier-output"].textContent = tierDescription(tier);
  if (hasField("basis-output")) fields["basis-output"].textContent = preset.basis || "No basis";
  if (hasField("conversion-grid")) fields["conversion-grid"].innerHTML = "";
  if (hasField("calculator-result")) fields["calculator-result"].hidden = false;
  if (hasMatchMeter()) {
    ["match-source-fx", "match-demand-fx-output", "match-exergy-destroyed", "match-entropy", "match-efficiency"].forEach((id) => {
      if (hasField(id)) fields[id].textContent = "—";
    });
    if (hasField("match-grade")) {
      fields["match-grade"].textContent = "Not assessed";
      fields["match-grade"].dataset.grade = "";
    }
    if (hasField("match-recommendation")) fields["match-recommendation"].textContent = method;
  }
}

function updateCalculator() {
  if (!hasCalculator()) {
    renderCompare();
    return;
  }

  setExportReady(false);
  applyFixedValuesForUnit();

  const reverse = calculatorReverseMode();
  const energyUnit = normalizeUnit(fields["energy-unit"].value);
  const preset = comparePresets[currentPresetKey("calculator")] || comparePresets.custom;
  const derived = calculateFactor();
  let energy;
  let energyJ;

  if (reverse) {
    // In target mode the quantity is the unknown. Everything downstream —
    // notation, work/anergy breakdown, conversions — consumes energyJ, so the
    // solve is one division ahead of the forward path.
    const targetValue = inputNumber(fields["target-exergy"]?.value);
    const targetUnit = fields["target-unit"]?.value || "MWh";
    const targetJ = Number.isFinite(targetValue) && targetValue > 0 && ENERGY_TO_J[targetUnit]
      ? targetValue * ENERGY_TO_J[targetUnit]
      : NaN;
    if (!Number.isFinite(targetJ)) {
      renderCalculatorError("Enter a positive target accessible exergy to solve against.", derived.tier || "F1", preset);
      return;
    }
    if (!Number.isFinite(derived.factor) || derived.factor <= 0) {
      renderCalculatorError("Reverse mode needs a positive Exergy Factor. A source at the reference temperature carries no accessible exergy, so no quantity can be solved.", derived.tier || "F1", preset);
      return;
    }
    energyJ = targetJ / derived.factor;
    energy = energyJ / ENERGY_TO_J[fields["energy-unit"].value];
  } else {
    energy = inputNumber(fields["energy-value"].value);
    energyJ = currentEnergyJ();
  }

  const { factor, method, tier, sourceC, sinkC, coldC, returnC } = derived;

  if (!Number.isFinite(energy) || energy < 0 || !Number.isFinite(energyJ) || !Number.isFinite(factor)) {
    renderCalculatorError(method, tier, preset);
    return;
  }

  // An Exergy Factor is work potential per unit ENERGY, so it cannot be applied to
  // a volume. Reporting `1 bbl(oil), fx = 1.060` and `1.06 bbl_ex` produced
  // "barrels of exergy", which is not a quantity. For a fuel-volume unit the
  // notation states the energy the volume represents — via the heating value shown
  // and locked above — and the exergy comes out in energy units too.
  const fixedForUnit = FUEL_VOLUME_UNITS[fields["energy-unit"].value];
  const reportInJ = fixedForUnit ? ENERGY_TO_J[fixedForUnit.reportIn] : 0;
  // The carrier suffix rides on whichever energy unit we report in. Taking
  // preset.typedUnit wholesale pinned an "MWh" prefix onto a quantity that was
  // actually in kWh, so an scf read `0.2931 MWh_HHV_NG` beside `0.273 kWh_ex`.
  const typedEnergyUnit = fixedForUnit
    ? `${fixedForUnit.reportIn}${typedSuffix(preset.typedUnit)}`
    : displayUnit(energyUnit, preset);
  const notationQuantity = fixedForUnit ? energyJ / reportInJ : energy;

  // THE FULL OPERATIONAL NOTATION.
  //
  //     1 MWh, fx = 0.170 [Th = 80 C, T0 = 20 C]
  //
  // The bracket is the whole point: it is what lets whoever receives the record
  // re-derive the factor themselves, in one division, without trusting this
  // calculator. This page previously published only the short form even when it
  // had both temperatures in hand, while the methodology page promised the
  // notation "can be short or self-verifying" — so the claim was made and the
  // evidence withheld.
  const isCooling = Number.isFinite(coldC) && Number.isFinite(sinkC);
  const bracket = declarationBracket({ preset, sourceC, sinkC, coldC, returnC });
  const notation = `${format(notationQuantity, 4)} ${typedEnergyUnit}, fx = ${formatFactor(factor)}`;
  const exergyJ = energyJ * factor;
  const exergyInInputUnit = fixedForUnit
    ? exergyJ / reportInJ
    : exergyJ / ENERGY_TO_J[fields["energy-unit"].value];
  const inaccessibleJ = inaccessibleAnergy(energyJ, exergyJ);
  const inaccessibleInInputUnit = fixedForUnit
    ? inaccessibleJ / reportInJ
    : inaccessibleJ / ENERGY_TO_J[fields["energy-unit"].value];
  const exergyUnit = fixedForUnit ? fixedForUnit.reportIn : displayExergyUnit(energyUnit);

  const evidence = resultEvidence(preset, energyUnit, method, tier);
  window.__exergyLatestEvidence = {
    tier: tierDescription(tier),
    method,
    basis: evidence.basis || method,
    source: evidence.source,
    limits: evidence.limits,
  };
  renderNotation(fields["notation-output"], notation, bracket);
  if (hasField("fx-output")) fields["fx-output"].textContent = formatFactor(factor);
  renderExergyMatch({ factor, sourceC, sinkC, coldC, energyJ, energyUnit, fixedForUnit });
  if (hasField("work-output")) fields["work-output"].textContent = `${formatDisplayEnergy(exergyInInputUnit)} ${exergyUnit}`;
  if (hasField("anergy-output")) fields["anergy-output"].textContent = `${formatDisplayEnergy(inaccessibleInInputUnit)} ${exergyUnit}`;
  if (hasField("exergy-output")) fields["exergy-output"].textContent = `${formatDisplayEnergy(exergyInInputUnit)} ${exergyUnit}`;
  if (hasField("method-output")) fields["method-output"].textContent = method;
  if (hasField("tier-output")) fields["tier-output"].textContent = tierDescription(tier);
  if (hasField("basis-output")) fields["basis-output"].textContent = evidence.basis || method;
  if (hasField("calculator-result")) fields["calculator-result"].hidden = false;
  renderConversions(energyJ, exergyJ);
  setExportReady(true);
  renderCompare();
}

// The Exergy Match Meter reads the same inputs as the calculator: the source
// quality is the factor just computed, and the task quality is either the stated
// Task fx or the same temperature treated as the demand. It reports the
// Gouy-Stodola cost of the mismatch (X_dest = T0 * S_gen) as guidance, never as
// a certified equipment design.
const MATCH_GRADE_LABELS = {
  well_matched: "Well matched",
  moderate_mismatch: "Moderate mismatch",
  severe_mismatch: "Severe mismatch",
  under_qualified: "Under-qualified",
};

const MATCH_CONVERSION = {
  boiler: { efficiency: 0.85, cop: null },
  resistance: { efficiency: 0.99, cop: null },
  heatpump: { efficiency: 1, cop: true },
};

function matchMeterFields() {
  return ["match-meter", "match-demand-fx", "match-conversion", "match-cop", "match-source-fx", "match-demand-fx-output", "match-exergy-destroyed", "match-entropy", "match-efficiency", "match-grade", "match-recommendation"];
}

function hasMatchMeter() {
  return hasField("match-meter") && hasField("match-grade") && Boolean(window.EXERGY_FACTOR_SUITE?.assessExergyMatch);
}

function matchDemandFactor(sourceC, sinkC, coldC, factor) {
  const typed = inputNumber(fields["match-demand-fx"]?.value);
  if (Number.isFinite(typed) && typed >= 0) return { fx: typed, implied: false };
  // No stated task quality: the source temperature is the task temperature, so
  // the meter reports the loss of serving that task from this same stream.
  if (Number.isFinite(coldC) && Number.isFinite(sinkC)) return { fx: coolingExergyFactorC(coldC, sinkC), implied: true };
  if (Number.isFinite(sourceC) && Number.isFinite(sinkC) && sourceC >= sinkC) {
    return { fx: thermalFactorFromTemperatures(sourceC, "C", sinkC, "C"), implied: true };
  }
  if (Number.isFinite(factor) && factor >= 0) return { fx: factor, implied: true };
  return { fx: NaN, implied: true };
}

function renderExergyMatch({ factor, sourceC, sinkC, coldC, energyJ, energyUnit, fixedForUnit }) {
  if (!hasMatchMeter()) return;
  const suite = window.EXERGY_FACTOR_SUITE;
  const demand = matchDemandFactor(sourceC, sinkC, coldC, factor);
  const sink = Number.isFinite(sinkC) ? sinkC : toCelsius(fields["sink-temp"]?.value, sinkUnit());
  const conversionKey = fields["match-conversion"]?.value || "boiler";
  const conversion = MATCH_CONVERSION[conversionKey] || MATCH_CONVERSION.boiler;
  const copValue = inputNumber(fields["match-cop"]?.value);

  const unitToJ = fixedForUnit ? ENERGY_TO_J[fixedForUnit.reportIn] : ENERGY_TO_J[energyUnit];
  const demandEnergyMWh = Number.isFinite(energyJ) && unitToJ ? energyJ / ENERGY_TO_J.MWh : NaN;
  const sourceFx = Number.isFinite(factor) && factor >= 0 ? factor : NaN;

  let result = null;
  let problem = "";
  if (!Number.isFinite(sourceFx) || !Number.isFinite(demand.fx) || !Number.isFinite(demandEnergyMWh) || !Number.isFinite(sink)) {
    problem = "Enter a valid quantity, temperature, and reference condition to meter the match.";
  } else {
    try {
      result = suite.assessExergyMatch(
        sourceFx,
        demand.fx,
        demandEnergyMWh,
        conversion.efficiency,
        sink,
        conversion.cop ? (Number.isFinite(copValue) && copValue > 0 ? copValue : 4) : null,
      );
    } catch (error) {
      // The kernel stays throw-pure, so the Second-Law guard surfaces as the
      // meter's own message rather than an unhandled page error.
      problem = error && error.message ? error.message : "The match could not be assessed.";
    }
  }

  const setText = (id, value) => {
    if (hasField(id)) fields[id].textContent = value;
  };
  if (!result) {
    setText("match-source-fx", Number.isFinite(sourceFx) ? formatFactor(sourceFx) : "—");
    setText("match-demand-fx-output", Number.isFinite(demand.fx) ? formatFactor(demand.fx) : "—");
    setText("match-exergy-destroyed", "—");
    setText("match-entropy", "—");
    setText("match-efficiency", "—");
    setText("match-grade", "Not assessed");
    if (hasField("match-grade")) fields["match-grade"].dataset.grade = "";
    setText("match-recommendation", problem);
    return;
  }

  const exergyUnit = fixedForUnit ? fixedForUnit.reportIn : energyUnit;
  const exergyScale = ENERGY_TO_J[exergyUnit] / ENERGY_TO_J.MWh;
  setText("match-source-fx", formatFactor(result.source_fx));
  setText("match-demand-fx-output", `${formatFactor(result.demand_fx)}${demand.implied ? " (from source)" : ""}`);
  setText("match-exergy-destroyed", `${formatDisplayEnergy(result.exergy_destroyed / exergyScale)} ${exergyUnit}_ex`);
  setText("match-entropy", `${format(result.entropy_generated_mj_per_k, 3)} MJ/K`);
  setText("match-efficiency", `${(result.matching_efficiency * 100).toFixed(1)} %`);
  setText("match-grade", MATCH_GRADE_LABELS[result.match_grade] || result.match_grade);
  if (hasField("match-grade")) fields["match-grade"].dataset.grade = result.match_grade;
  setText("match-recommendation", result.recommendation);
}

function applyComparePreset(side) {
  if (!hasCompare()) return;

  const presetKey = currentPresetKey(side);
  const preset = comparePresets[presetKey] || comparePresets.custom;
  updateFuelBasisControl(side, presetKey);

  // Show whichever control this carrier actually needs — the factor, or the two
  // temperatures it is derived from. They are alternatives, so the row does not
  // grow. Heat and cooling used to show an empty "enter fx" box with nowhere to
  // get the number, which asked the visitor for the one thing they came without.
  const factorRow = byId(`compare-${side}-factor-row`);
  const tempsRow = byId(`compare-${side}-temps`);
  const needsTemps = Boolean(preset.needsTemperature);
  const needsCustomFactor = presetKey === "custom";
  if (factorRow) factorRow.hidden = needsTemps || !needsCustomFactor;
  if (tempsRow) tempsRow.hidden = !needsTemps;
  // Two temperature boxes need more of the row than one factor box did.
  const rowEl = document.querySelector(`[data-compare-row="${side}"]`);
  if (rowEl) {
    rowEl.classList.toggle("has-temps", needsTemps);
    rowEl.classList.toggle("has-factor", needsCustomFactor);
  }

  if (needsTemps) {
    const cooling = preset.needsTemperature === "cooling";
    const source = fields[`compare-${side}-source`];
    const sink = fields[`compare-${side}-sink`];
    const sourceLabel = tempsRow?.querySelector(`label[for="compare-${side}-source"]`);
    const sinkLabel = tempsRow?.querySelector(`label[for="compare-${side}-sink"]`);
    if (sourceLabel) sourceLabel.textContent = cooling ? "Cooling Temperature" : "Source Temperature";
    if (sinkLabel) sinkLabel.textContent = cooling ? "Ambient Temperature" : "Sink Temperature";
    if (source) source.setAttribute("aria-label", `Comparison ${side.toUpperCase()} ${cooling ? "cooling" : "source"} temperature`);
    if (sink) sink.setAttribute("aria-label", `Comparison ${side.toUpperCase()} ${cooling ? "ambient" : "reference"} temperature`);
    // Two bare boxes give no clue which is which, and a placeholder of "7" or
    // "80" only looks like a value someone forgot to type. They say what they are.
    if (source) {
      source.value = cooling ? "0" : "100";
      source.placeholder = cooling ? "cooling to" : "source";
    }
    // Cooling is rejected to ambient, which is warmer than the service.
    if (sink) {
      sink.value = cooling ? "30" : "20";
      sink.placeholder = cooling ? "ambient" : "reference";
    }
    fields[`compare-${side}-source-unit`].value = "C";
    fields[`compare-${side}-sink-unit`].value = "C";
    // The optional return temperature resets with the row; it is only
    // meaningful for heat, where filling it switches to the sensible-heat
    // kernel.
    if (fields[`compare-${side}-return`]) {
      fields[`compare-${side}-return`].value = "";
      fields[`compare-${side}-return-unit`].value = "C";
    }
  } else {
    fields[`compare-${side}-factor`].value = preset.fx;
  }
  // Heat rows show the optional return temperature beside their source and
  // reference fields; every other carrier hides it.
  const returnWrap = byId(`compare-${side}-return-field`);
  if (returnWrap) returnWrap.hidden = preset.needsTemperature !== "heat";
  renderCompare();
}

function setExample(name) {
  if (!hasCalculator()) return;

  const example = examples[name];
  if (!example) return;
  fields["energy-value"].value = example.energy;
  fields["energy-unit"].value = example.unit;
  if (hasField("energy-form")) {
    fields["energy-form"].value = example.form || "custom";
    syncPresetSelection("calculator");
  }
  applyCalculatorForm();
  fields["energy-unit"].value = example.unit;

  // An example that carries temperatures has to keep them. This blanked
  // source-temp unconditionally, which was harmless while heat came from a fixed
  // preset and fatal once the temperature became the input: both heat examples
  // set "Heat", immediately erased their own 80 °C or 150 °C, and rendered
  // "Check the inputs".
  if (hasField("source-temp")) fields["source-temp"].value = example.source ?? "";
  if (hasField("source-unit")) fields["source-unit"].value = example.sourceUnit || "C";
  if (hasField("sink-temp")) fields["sink-temp"].value = example.sink ?? "20";
  if (hasField("sink-unit")) fields["sink-unit"].value = example.sinkUnit || "C";
  if (hasField("return-temp")) fields["return-temp"].value = example.returnTemp ?? "";
  if (hasField("return-unit")) fields["return-unit"].value = example.returnUnit || "C";
  if (hasField("factor-unit")) fields["factor-unit"].value = "decimal";
  if (hasField("exergy-factor")) fields["exergy-factor"].value = example.fx;
  if (hasField("custom-factor")) {
    fields["custom-factor"].value = currentPresetKey("calculator") === "custom" ? example.fx : "";
  }
  updateCalculator();
}

// ---------------------------------------------------------------------------
// Record capture and restore
//
// A record is the full definition of one calculation: form, fuel basis,
// quantity, unit, temperatures, and (for Custom) the stated factor. Capture and
// restore are pure functions over the field cache, so the same envelope serves
// shareable links, the calculate/compare handoff, and reverse mode — and a
// restored record renders the same notation string it published where it was
// captured.
// ---------------------------------------------------------------------------

function tempFields(prefix) {
  // The calculator's temperature ids are bare ("source-temp"); compare rows
  // nest theirs under the row ("compare-a-source"). Resolve both from one map
  // so a capture can never silently read a nonexistent id and record empty
  // temperatures — that would strip the very conditions a shared or handed-off
  // heat record needs to stay re-derivable.
  const ids = prefix === "calculator"
    ? {
        source: "source-temp", sourceUnit: "source-unit",
        sink: "sink-temp", sinkUnit: "sink-unit",
        return: "return-temp", returnUnit: "return-unit",
      }
    : {
        source: `compare-${prefix}-source`, sourceUnit: `compare-${prefix}-source-unit`,
        sink: `compare-${prefix}-sink`, sinkUnit: `compare-${prefix}-sink-unit`,
        return: `compare-${prefix}-return`, returnUnit: `compare-${prefix}-return-unit`,
      };
  return {
    source: fields[ids.source],
    sourceUnit: fields[ids.sourceUnit],
    sink: fields[ids.sink],
    sinkUnit: fields[ids.sinkUnit],
    return: fields[ids.return],
    returnUnit: fields[ids.returnUnit],
  };
}

function captureCalculatorRecord() {
  const presetKey = currentPresetKey("calculator");
  const temps = tempFields("calculator");
  const record = {
    presetKey,
    quantity: fields["energy-value"]?.value ?? "",
    unit: fields["energy-unit"]?.value ?? "MWh",
    source: temps.source?.value ?? "",
    sourceUnit: temps.sourceUnit?.value ?? "C",
    sink: temps.sink?.value ?? "",
    sinkUnit: temps.sinkUnit?.value ?? "C",
  };
  if (record.presetKey === "custom") {
    record.factor = fields["custom-factor"]?.value ?? "";
  }
  if (hasReturnTemp()) {
    record.returnTemp = temps.return?.value ?? "";
    record.returnUnit = temps.returnUnit?.value || "C";
  }
  if (calculatorReverseMode()) {
    record.mode = "target";
    record.target = fields["target-exergy"]?.value ?? "";
    record.targetUnit = fields["target-unit"]?.value || "MWh";
  }
  return record;
}

function captureCompareRecord(side) {
  const presetKey = currentPresetKey(side);
  const temps = tempFields(`compare-${side}`);
  const preset = comparePresets[presetKey] || comparePresets.custom;
  const record = {
    presetKey,
    quantity: fields[`compare-${side}-quantity`]?.value ?? "",
    unit: fields[`compare-${side}-unit`]?.value ?? "MWh",
    source: temps.source?.value ?? "",
    sourceUnit: temps.sourceUnit?.value || "C",
    sink: temps.sink?.value ?? "",
    sinkUnit: temps.sinkUnit?.value || "C",
  };
  // A custom row's factor is the record: without it the handoff would arrive
  // as a different form. Temperature rows derive their factor, so they carry
  // nothing extra.
  if (record.presetKey === "custom" && !preset.needsTemperature) {
    record.factor = fields[`compare-${side}-factor`]?.value ?? "";
  }
  if (record.presetKey === "heat" && fields[`compare-${side}-return`]?.value?.trim()) {
    record.returnTemp = temps.return?.value ?? "";
    record.returnUnit = temps.returnUnit?.value || "C";
  }
  return record;
}

function restoreCalculatorRecord(record) {
  if (!record || typeof record !== "object") return;
  const formSelect = fields["energy-form"];
  const restorePreset = () => {
    if (formSelect && record.presetKey) {
      // HHV/LHV variants are dataset keys, not select options: restore must
      // land on the visible fuel option and set the dataset key, or the
      // restored record silently reports the wrong basis.
      const group = fuelBasisGroupForKey(record.presetKey);
      formSelect.value = group
        ? Object.entries(group.keys).find(([, key]) => key === record.presetKey)?.[0] || Object.values(group.keys)[0]
        : record.presetKey;
      if (group) {
        const basis = Object.entries(group.keys).find(([, key]) => key === record.presetKey)?.[0];
        const toggle = fields["energy-basis-toggle"];
        if (toggle) toggle.checked = basis === "HHV";
      }
      formSelect.dataset.basisPreset = record.presetKey;
    }
  };

  // applyCalculatorForm() overwrites temperatures and the custom factor, so
  // the serialized values overlay AFTER it, never before.
  restorePreset();
  applyCalculatorForm();
  if (formSelect && record.quantity !== undefined) fields["energy-value"].value = record.quantity;
  if (record.unit && ENERGY_TO_J[record.unit] && !FUEL_VOLUME_UNITS[record.unit]) fields["energy-unit"].value = record.unit;
  if (record.source !== undefined && fields["source-temp"]) fields["source-temp"].value = record.source;
  if (record.sourceUnit && fields["source-unit"]) fields["source-unit"].value = record.sourceUnit;
  if (record.sink !== undefined && fields["sink-temp"]) fields["sink-temp"].value = record.sink;
  if (record.sinkUnit && fields["sink-unit"]) fields["sink-unit"].value = record.sinkUnit;
  if (record.returnTemp !== undefined && fields["return-temp"]) {
    fields["return-temp"].value = record.returnTemp;
    if (record.returnUnit && fields["return-unit"]) fields["return-unit"].value = record.returnUnit;
  }
  if (record.presetKey === "custom" && record.factor !== undefined && fields["custom-factor"]) {
    fields["custom-factor"].value = record.factor;
  }
  if (record.mode === "target" && fields["reverse-mode-toggle"]) {
    fields["reverse-mode-toggle"].checked = true;
    applyReverseModeVisibility();
    if (record.target !== undefined && fields["target-exergy"]) fields["target-exergy"].value = record.target;
    if (record.targetUnit && ENERGY_TO_J[record.targetUnit] && fields["target-unit"]) fields["target-unit"].value = record.targetUnit;
  }
  updateCalculator();
}

function restoreCompareRecord(record, side) {
  if (!record || typeof record !== "object") return;
  const select = fields[`compare-${side}-preset`];
  if (select && record.presetKey) {
    const group = fuelBasisGroupForKey(record.presetKey);
    select.value = group
      ? Object.entries(group.keys).find(([, key]) => key === record.presetKey)?.[0] || Object.values(group.keys)[0]
      : record.presetKey;
    if (group) {
      const basis = Object.entries(group.keys).find(([, key]) => key === record.presetKey)?.[0];
      const toggle = fields[`compare-${side}-basis-toggle`];
      if (toggle) toggle.checked = basis === "HHV";
    }
    select.dataset.basisPreset = record.presetKey;
  }
  applyComparePreset(side);
  if (record.quantity !== undefined && fields[`compare-${side}-quantity`]) fields[`compare-${side}-quantity`].value = record.quantity;
  if (record.unit && ENERGY_TO_J[record.unit] && fields[`compare-${side}-unit`]) fields[`compare-${side}-unit`].value = record.unit;
  if (record.source !== undefined && fields[`compare-${side}-source`]) fields[`compare-${side}-source`].value = record.source;
  if (record.sourceUnit && fields[`compare-${side}-source-unit`]) fields[`compare-${side}-source-unit`].value = record.sourceUnit;
  if (record.sink !== undefined && fields[`compare-${side}-sink`]) fields[`compare-${side}-sink`].value = record.sink;
  if (record.sinkUnit && fields[`compare-${side}-sink-unit`]) fields[`compare-${side}-sink-unit`].value = record.sinkUnit;
  if (record.returnTemp !== undefined && fields[`compare-${side}-return`]) fields[`compare-${side}-return`].value = record.returnTemp;
  if (record.returnUnit && fields[`compare-${side}-return-unit`]) fields[`compare-${side}-return-unit`].value = record.returnUnit;
  if (record.presetKey === "custom" && record.factor !== undefined && fields[`compare-${side}-factor`]) {
    fields[`compare-${side}-factor`].value = record.factor;
  }
}

// ---------------------------------------------------------------------------
// Compare row cloning and per-row actions
//
// New rows are assembled from the same field-row / temperature-field markup the
// static A and B rows ship with, with ids, `for` attributes, aria-labels,
// tooltip labels, basis-control ids, and SVG id suffixes rewritten per side.
// Generated HTML stays style-free (the contract test enforces it): meters are
// JS-generated SVG for CSP reasons.
// ---------------------------------------------------------------------------

function cloneCompareRow(side) {
  const row = document.createElement("div");
  row.className = "compare-row";
  row.dataset.compareRow = side;

  const sideLabel = document.createElement("div");
  sideLabel.className = "compare-side-label";
  sideLabel.setAttribute("aria-hidden", "true");
  sideLabel.textContent = side.toUpperCase();
  row.append(sideLabel);

  const fieldRow = (id) => {
    const wrap = document.createElement("div");
    wrap.className = "field-row";
    if (id) wrap.id = id;
    return wrap;
  };

  const fieldLabel = (forId, text, tooltip, ariaName) => {
    const wrap = document.createElement("div");
    wrap.className = "field-label";
    const label = document.createElement("label");
    label.setAttribute("for", forId);
    label.textContent = text;
    wrap.append(label);
    if (tooltip) {
      const info = document.createElement("button");
      info.type = "button";
      info.className = "info-button";
      info.setAttribute("aria-label", ariaName || `Comparison ${side} ${text} help`);
      info.dataset.tooltip = tooltip;
      info.textContent = "ⓘ";
      wrap.append(info);
    }
    return wrap;
  };

  const numberInput = (id, aria, value) => {
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.step = "any";
    input.id = id;
    input.value = value;
    input.setAttribute("aria-label", aria);
    return input;
  };

  const selectOption = (value, text, selected) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    if (selected) option.selected = true;
    return option;
  };

  const cloneOptions = (templateId, target) => {
    [...(byId(templateId)?.options || [])].forEach((option) => {
      target.append(selectOption(option.value, option.textContent, option.selected));
    });
  };

  // Energy Form row, cloned with the HHV/LHV basis switch.
  const presetRow = fieldRow();
  presetRow.append(
    fieldLabel(
      `compare-${side}-preset`,
      "Energy Form",
      "Choose the energy form you want to compare. Example: Electricity, mechanical work, 80 °C hot water, hydrogen, or Custom. For fuels with both bases available, use the HHV/LHV switch to match your reporting basis.",
      `Comparison ${side} energy form help`,
    ),
  );
  const presetSelect = document.createElement("select");
  presetSelect.id = `compare-${side}-preset`;
  presetSelect.setAttribute("aria-label", `Comparison ${side} energy form`);
  cloneOptions("compare-b-preset", presetSelect);
  presetRow.append(presetSelect);
  const basisControl = document.createElement("div");
  basisControl.className = "basis-control";
  basisControl.id = `compare-${side}-basis-control`;
  basisControl.hidden = true;
  const basisLabelText = document.createElement("span");
  basisLabelText.className = "basis-control-label";
  basisLabelText.textContent = "Fuel basis";
  const basisSwitch = document.createElement("label");
  basisSwitch.className = "basis-switch";
  const lo = document.createElement("span");
  lo.setAttribute("aria-hidden", "true");
  lo.textContent = "LHV";
  const basisToggle = document.createElement("input");
  basisToggle.type = "checkbox";
  basisToggle.id = `compare-${side}-basis-toggle`;
  basisToggle.setAttribute("role", "switch");
  basisToggle.setAttribute("aria-label", "Fuel basis");
  const track = document.createElement("span");
  track.className = "basis-switch-track";
  track.setAttribute("aria-hidden", "true");
  const hi = document.createElement("span");
  hi.setAttribute("aria-hidden", "true");
  hi.textContent = "HHV";
  basisSwitch.append(lo, basisToggle, track, hi);
  basisControl.append(basisLabelText, basisSwitch);
  presetRow.append(basisControl);
  row.append(presetRow);

  const quantityRow = fieldRow();
  quantityRow.append(
    fieldLabel(
      `compare-${side}-quantity`,
      "Quantity",
      `Enter the amount of energy for side ${side.toUpperCase()}. Use the number from your meter, invoice, model, or dataset. Example: 1 for 1 MWh, 45 for 45 Btu, or 2.738 for 2.738 kWh.`,
      `Comparison ${side} quantity help`,
    ),
    numberInput(`compare-${side}-quantity`, `Comparison ${side} quantity`, "5"),
  );
  row.append(quantityRow);

  const unitRow = fieldRow();
  unitRow.append(
    fieldLabel(
      `compare-${side}-unit`,
      "Unit",
      `Select the base unit for side ${side.toUpperCase()}. The result adds the typed suffix, such as MWh_e, MWh_th, or MWh_HHV_NG.`,
      `Comparison ${side} unit help`,
    ),
  );
  const unitSelect = document.createElement("select");
  unitSelect.id = `compare-${side}-unit`;
  unitSelect.setAttribute("aria-label", `Comparison ${side} unit`);
  cloneOptions("compare-b-unit", unitSelect);
  unitRow.append(unitSelect);
  row.append(unitRow);

  const factorRow = fieldRow(`compare-${side}-factor-row`);
  factorRow.append(
    fieldLabel(
      `compare-${side}-factor`,
      "Exergy Factor",
      `The quality multiplier for side ${side.toUpperCase()}. Presets fill this automatically, but you can edit it for a custom basis. Example: 1 for electricity, 0.17 for 80 °C hot water, or 0.73 for a custom record.`,
      `Comparison ${side} Exergy Factor help`,
    ),
    numberInput(`compare-${side}-factor`, `Comparison ${side} Exergy Factor`, "1"),
  );
  row.append(factorRow);

  // Temperature fields for heat and cooling rows, including the optional
  // return temperature (heat only, shown when the row carries heat).
  const tempsRow = fieldRow(`compare-${side}-temps`);
  tempsRow.hidden = true;
  const tempsPair = document.createElement("div");
  tempsPair.className = "input-pair temperature-pair";
  const temperatureField = (key, labelText, placeholder, ariaName, withHelp, hidden) => {
    const wrap = document.createElement("div");
    wrap.className = "temperature-field";
    if (key === "return") wrap.id = `compare-${side}-return-field`;
    wrap.hidden = Boolean(hidden);
    const labelWrap = document.createElement("div");
    labelWrap.className = "field-label";
    const label = document.createElement("label");
    label.setAttribute("for", `compare-${side}-${key}`);
    label.textContent = labelText;
    labelWrap.append(label);
    if (withHelp) {
      const info = document.createElement("button");
      info.type = "button";
      info.className = "info-button";
      info.setAttribute("aria-label", `Comparison ${side} temperatures help`);
      info.dataset.tooltip = "The temperature the heat is delivered at, the return temperature it comes back at, and the reference environment. Supply must exceed return. These set the Exergy Factor for this row.";
      info.textContent = "ⓘ";
      labelWrap.append(info);
    }
    const inputPair = document.createElement("div");
    inputPair.className = "temperature-input";
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.id = `compare-${side}-${key}`;
    input.placeholder = placeholder;
    input.setAttribute("aria-label", `Comparison ${side} ${ariaName}`);
    const unitSelect2 = document.createElement("select");
    unitSelect2.id = `compare-${side}-${key}-unit`;
    unitSelect2.setAttribute("aria-label", `Comparison ${side} ${ariaName} unit`);
    TEMPERATURE_UNITS.forEach((unit) => {
      unitSelect2.append(selectOption(unit, unit === "C" ? "°C" : unit === "F" ? "°F" : "K", unit === "C"));
    });
    inputPair.append(input, unitSelect2);
    wrap.append(labelWrap, inputPair);
    return wrap;
  };
  tempsPair.append(
    temperatureField("source", "Source Temperature", "source", "source temperature", true, false),
    temperatureField("sink", "Sink Temperature", "reference", "reference temperature", false, false),
    temperatureField("return", "Return Temperature", "return", "return temperature", false, true),
  );
  tempsRow.append(tempsPair);
  row.append(tempsRow);

  // Per-row actions: the same .export-actions treatment at row scale, so no
  // new visual pattern enters the page.
  const actions = document.createElement("div");
  actions.className = "compare-row-actions";
  const actionButton = (id, text, aria) => {
    const button = document.createElement("button");
    button.type = "button";
    button.id = id;
    button.className = "compare-row-action";
    button.textContent = text;
    button.setAttribute("aria-label", aria);
    return button;
  };
  actions.append(
    actionButton(`compare-${side}-send`, "Send to Calculate", `Send comparison ${side} to the calculator`),
    actionButton(`compare-${side}-copy`, "Copy", `Copy comparison ${side} notation`),
    actionButton(`compare-${side}-remove`, "Remove", `Remove comparison ${side}`),
  );
  row.append(actions);

  return row;
}

function addCompareRow() {
  if (!hasField("compare-rows")) return;
  const sides = compareSides();
  if (sides.length >= COMPARE_MAX_ROWS) return;
  const side = COMPARE_SIDE_LETTERS[sides.length];
  if (!side) return;
  fields["compare-rows"].append(cloneCompareRow(side));
  cacheCompareFields();
  wireCompareRow(side);
  const select = fields[`compare-${side}-preset`];
  if (select) {
    select.value = "heat";
    syncPresetSelection(side);
  }
  applyComparePreset(side);
  updateCompareControls();
}

function removeCompareRow(side) {
  const sides = compareSides();
  if (sides.length <= COMPARE_MIN_ROWS) return;
  const rowEl = document.querySelector(`[data-compare-row="${side}"]`);
  if (!rowEl) return;
  rowEl.remove();
  // Relabel remaining rows so the letters stay contiguous.
  compareSides().forEach((kept, index) => {
    const el = document.querySelector(`[data-compare-row="${kept}"]`);
    const labelEl = el?.querySelector(".compare-side-label");
    if (labelEl) labelEl.textContent = COMPARE_SIDE_LETTERS[index].toUpperCase();
  });
  cacheCompareFields();
  renderCompare();
  updateCompareControls();
}

function updateCompareControls() {
  const sides = compareSides();
  const add = fields["add-compare-row"];
  if (add) add.disabled = sides.length >= COMPARE_MAX_ROWS;
  sides.forEach((side) => {
    const remove = byId(`compare-${side}-remove`);
    if (remove) remove.disabled = sides.length <= COMPARE_MIN_ROWS;
  });
}

function wireCompareRow(side) {
  fields[`compare-${side}-preset`]?.addEventListener("change", () => {
    syncPresetSelection(side);
    applyComparePreset(side);
  });
  fields[`compare-${side}-basis-toggle`]?.addEventListener("change", () => {
    applyFuelBasisToggle(side);
    applyComparePreset(side);
  });
  fields[`compare-${side}-quantity`]?.addEventListener("input", renderCompare);
  // Changing the unit no longer drops the row to "Custom". The carrier and
  // the unit are independent — natural gas is natural gas whether you meter
  // it in MMBtu or MWh — and for a heat row the reset was worse than
  // surprising: it hid the temperature fields mid-entry and put the empty
  // factor box back.
  fields[`compare-${side}-unit`]?.addEventListener("change", renderCompare);
  // Typing a factor by hand IS an override, so that still becomes Custom.
  fields[`compare-${side}-factor`]?.addEventListener("input", () => {
    const presetField = fields[`compare-${side}-preset`];
    if (presetField) presetField.value = "custom";
    syncPresetSelection(side);
    updateFuelBasisControl(side, "custom");
    renderCompare();
  });
  [`compare-${side}-source`, `compare-${side}-source-unit`, `compare-${side}-sink`, `compare-${side}-sink-unit`, `compare-${side}-return`, `compare-${side}-return-unit`].forEach((id) => {
    if (fields[id]) {
      fields[id].addEventListener("input", renderCompare);
      fields[id].addEventListener("change", renderCompare);
    }
  });
  byId(`compare-${side}-remove`)?.addEventListener("click", () => removeCompareRow(side));
  byId(`compare-${side}-send`)?.addEventListener("click", () => sendRowToCalculator(side));
  byId(`compare-${side}-copy`)?.addEventListener("click", () => copyCompareNotation(side));
}

function initCompareControls() {
  fields["add-compare-row"]?.addEventListener("click", addCompareRow);
  compareSides().forEach(wireCompareRow);
  updateCompareControls();
}

// ---------------------------------------------------------------------------
// Reverse mode, clipboard, shareable links, and the calculate/compare handoff
// ---------------------------------------------------------------------------

function applyReverseModeVisibility() {
  const reverse = calculatorReverseMode();
  const quantityRow = byId("energy-value-row");
  const targetRow = byId("target-exergy-row");
  if (quantityRow) quantityRow.hidden = reverse;
  if (targetRow) targetRow.hidden = !reverse;
}

async function copyTextToClipboard(text, statusRegion) {
  let succeeded = false;
  try {
    await navigator.clipboard.writeText(text);
    succeeded = true;
  } catch {
    // Insecure contexts have no async clipboard API; fall back to the
    // deprecated execCommand path before reporting failure.
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      document.body.append(textarea);
      textarea.select();
      succeeded = document.execCommand("copy");
      textarea.remove();
    } catch {
      succeeded = false;
    }
  }
  if (statusRegion) {
    statusRegion.textContent = succeeded
      ? "Copied to clipboard."
      : "Copy failed — select the notation text and copy it manually.";
  }
  return succeeded;
}

// The copied string is harvested from the rendered DOM, never rebuilt: the
// kernel's formatter uses different precision rules than the UI path, and the
// copied text must be character-identical to what the visitor sees.
function displayedNotationText() {
  return (fields["notation-output"]?.textContent || "").replace(/\s+/g, " ").trim();
}

async function copyCalculatorNotation() {
  await copyTextToClipboard(displayedNotationText(), fields["calculator-result"]);
}

function compareRowNotationText(side) {
  // Notation elements are rendered by renderCompare(), not shipped in the HTML,
  // so a cached field reference can be stale or null — look the row up fresh.
  const row = byId(`compare-${side}-notation`);
  return (row?.textContent || "").replace(/\s+/g, " ").trim();
}

async function copyCompareNotation(side) {
  await copyTextToClipboard(compareRowNotationText(side), fields["compare-result"]);
}

function stateFromLocation() {
  try {
    const raw = new URLSearchParams(window.location.search).get("s");
    return raw ? decodeStateEnvelope(raw) : null;
  } catch {
    return null;
  }
}

function currentUrlWithState(state) {
  const url = new URL(window.location.href);
  url.searchParams.set("s", encodeStateEnvelope(state));
  return url.toString();
}

async function copyShareLink() {
  const state = hasCalculator()
    ? { v: STATE_VERSION, page: "calc", record: captureCalculatorRecord() }
    : { v: STATE_VERSION, page: "compare", records: compareSides().map(captureCompareRecord) };
  await copyTextToClipboard(currentUrlWithState(state), hasCalculator() ? fields["calculator-result"] : fields["compare-result"]);
}

function sendRecordToCompare() {
  const record = captureCalculatorRecord();
  window.location.href = `compare.html?s=${encodeStateEnvelope({ v: STATE_VERSION, page: "compare", handoff: record })}`;
}

function sendRowToCalculator(side) {
  const record = captureCompareRecord(side);
  window.location.href = `index.html?s=${encodeStateEnvelope({ v: STATE_VERSION, page: "calc", handoff: record })}`;
}

function applyCalculatorState(state) {
  // A shared link carries `record`; the compare→calculator handoff carries
  // `handoff`. Both restore the same way — the shape, not the flag, matters.
  const record = state.record || (state.handoff && typeof state.handoff === "object" ? state.handoff : null);
  if (state.page !== "calc" || !record || typeof record !== "object") return;
  restoreCalculatorRecord(record);
}
function applyCompareState(state) {
  if (state.page !== "compare") return;
  const records = Array.isArray(state.records) ? state.records : state.handoff ? [state.handoff] : null;
  if (!records) return;
  const sides = compareSides();
  // A handoff lands in the first free comparison row (row A when all rows are
  // occupied). A full share restores one record per row — growing the row list
  // when the share carries more rows than the page boots with.
  const wanted = state.handoff ? sides.length : Math.min(records.length, COMPARE_MAX_ROWS);
  while (compareSides().length < wanted) addCompareRow();
  const restored = compareSides();
  if (state.handoff) {
    const occupied = new Set(records.slice(0, restored.length).map((_, index) => index));
    restoreCompareRecord(state.handoff, restored.find((side, index) => !occupied.has(index)) || restored[0]);
  }
  records.forEach((record, index) => {
    if (record && restored[index]) restoreCompareRecord(record, restored[index]);
  });
  renderCompare();
}

function applyStateFromLocation() {
  const state = stateFromLocation();
  if (!state) return;
  if (hasCalculator()) applyCalculatorState(state);
  else if (hasCompare()) applyCompareState(state);
}

// ---------------------------------------------------------------------------
// Export
//
// Both formats are built with nothing but the platform. The site is deliberately
// zero-build and zero-dependency, and pulling a screenshot library off a CDN to
// make an image would trade that for a third-party script on every page load.
//
// The PNG is DRAWN rather than screenshotted. A DOM capture would also take the
// export buttons, the tooltips and whatever the layout happens to be doing at
// that width, and the usual foreignObject route silently loses external
// stylesheets and misbehaves in Safari. Drawing the record onto a canvas gives
// the same information as a deliberate, legible card that looks the same
// everywhere — and it cannot capture something the reader did not mean to share.
// ---------------------------------------------------------------------------

/** What is currently on screen, in one shape both exporters can use. */
function exportModel() {
  if (!exportReady) return null;
  const stamp = new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC";

  if (hasCalculator()) {
    const preset = comparePresets[currentPresetKey("calculator")] || comparePresets.custom;
    const inputs = [
      ["Carrier", preset.label],
      ["Quantity", fields["energy-value"].value],
      ["Unit", fields["energy-unit"].value],
    ];
    if (preset.needsTemperature) {
      const isCooling = preset.needsTemperature === "cooling";
      inputs.push([isCooling ? "Cooling to" : "Source temperature",
        `${fields["source-temp"].value} ${sourceUnit()}`]);
      inputs.push([isCooling ? "Ambient" : "Reference temperature",
        `${fields["sink-temp"].value} ${sinkUnit()}`]);
      // The return temperature is part of the record: a sensible-heat factor is
      // not re-derivable from the export without it.
      if (preset.needsTemperature === "heat" && hasReturnTemp()) {
        inputs.push(["Return temperature", `${returnTempValue()} ${returnUnit()}`]);
      }
    }
    if (calculatorReverseMode()) {
      const targetUnit = fields["target-unit"]?.value || "MWh";
      inputs.push(["Mode", "Reverse: quantity solved from a target accessible exergy"]);
      inputs.push(["Target accessible exergy", `${fields["target-exergy"]?.value ?? ""} ${targetUnit}`]);
    }
    const fixed = FUEL_VOLUME_UNITS[fields["energy-unit"].value];
    if (fixed) inputs.push(["Heating value", fixed.display]);
    return {
      kind: "calculator",
      title: "Exergy Factor",
      inputs,
      results: [
        ["Exergy Factor", fields["fx-output"]?.textContent.trim() || ""],
        ["Exergy Factor Notation", fields["notation-output"].textContent.trim()],
        ["Accessible Exergy", fields["work-output"].textContent.trim()],
        ["Inaccessible Anergy", fields["anergy-output"]?.textContent.trim() || ""],
        ["Fidelity Tier", fields["tier-output"]?.textContent.trim() || window.__exergyLatestEvidence?.tier || ""],
        ["Method", fields["method-output"]?.textContent.trim() || window.__exergyLatestEvidence?.method || ""],
        ["Basis", fields["basis-output"]?.textContent.trim() || window.__exergyLatestEvidence?.basis || ""],
        ["Source", fields["source-output"]?.textContent.trim() || window.__exergyLatestEvidence?.source || ""],
        ["Limits", fields["limits-output"]?.textContent.trim() || window.__exergyLatestEvidence?.limits || ""],
      ],
      stamp,
    };
  }

  if (hasCompare()) {
    const rows = compareSides().map(compareRow);
    return {
      kind: "compare",
      title: "Exergy Factor — comparison",
      rows: rows.map((row) => ({
        side: row.side,
        evidence: row.evidence,
        carrier: row.label,
        quantity: row.quantity,
        unit: row.unit,
        factor: row.factor,
        notation: `${format(row.reportQuantity, 4)} ${row.displayUnit}, fx = ${formatFactor(row.factor)}${row.bracket}`,
        exergy: `${formatDisplayEnergy(row.exergyInUnit)} ${row.exergyUnit}`,
      })),
      results: [
        ["Accessible Exergy Ratio", fields["compare-summary"].textContent.trim()],
        ["Equivalent Quantity", hasField("compare-equivalence") ? fields["compare-equivalence"].textContent.trim() : ""],
      ].filter((pair) => pair[1]),
      stamp,
    };
  }
  return null;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately cancels the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function exportCsv() {
  const model = exportModel();
  if (!model) return;
  let lines;
  if (model.kind === "compare") {
    lines = [["side", "carrier", "quantity", "unit", "exergy_factor", "notation", "accessible_exergy", "fidelity_tier", "method", "basis", "source", "limits"].join(",")];
    for (const row of model.rows) {
      lines.push([row.side, row.carrier, row.quantity, row.unit, formatFactor(row.factor), row.notation, row.exergy, row.evidence.tier, row.evidence.method, row.evidence.basis, row.evidence.source, row.evidence.limits].map(csvCell).join(","));
    }
  } else {
    lines = [["field", "value"].join(",")];
    for (const [key, value] of [...model.inputs, ...model.results]) {
      lines.push([key, value].map(csvCell).join(","));
    }
  }
  lines.push([].join(""));
  lines.push(["generated", model.stamp].map(csvCell).join(","));
  lines.push(["source", "https://exergyfactor.com/"].map(csvCell).join(","));
  const stampForName = model.stamp.slice(0, 10);
  downloadBlob(
    new Blob([lines.join("\n") + "\n"], { type: "text/csv;charset=utf-8" }),
    `exergy-factor-${model.kind}-${stampForName}.csv`,
  );
}

function exportPng() {
  const model = exportModel();
  if (!model) return;

  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const width = 900;
  const pad = 48;
  const lineGap = 30;

  // Lay the card out once to find its height, then draw it. Measuring first
  // avoids a fixed height that clips a long comparison or leaves a gap under a
  // short one.
  const blocks = [];
  blocks.push({ type: "title", text: model.title });
  if (model.kind === "compare") {
    for (const row of model.rows) {
      blocks.push({ type: "label", text: `Side ${row.side} — ${row.carrier}` });
      blocks.push({ type: "value", text: row.notation });
      blocks.push({ type: "value", text: `Accessible exergy: ${row.exergy}` });
      blocks.push({ type: "value", text: `${row.evidence.tier} · ${row.evidence.method}` });
      blocks.push({ type: "value", text: `Basis: ${row.evidence.basis}` });
      blocks.push({ type: "value", text: `Source: ${row.evidence.source}` });
      blocks.push({ type: "value", text: row.evidence.limits });
      blocks.push({ type: "gap" });
    }
  } else {
    for (const [key, value] of model.inputs) blocks.push({ type: "pair", key, text: value });
    blocks.push({ type: "gap" });
  }
  for (const [key, value] of model.results) {
    blocks.push({ type: "label", text: key });
    blocks.push({ type: "value", text: value });
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const fontFor = (type) => ({
    title: "700 24px Arial, Helvetica, sans-serif",
    label: "600 13px Arial, Helvetica, sans-serif",
    pair: "600 15px Arial, Helvetica, sans-serif",
    value: "600 17px Arial, Helvetica, sans-serif",
  })[type];
  for (const block of blocks) {
    if (block.type === "gap") continue;
    ctx.font = fontFor(block.type);
    const maxWidth = width - 2 * pad - (block.type === "pair" ? 250 : 0);
    const text = block.type === "label" ? block.text.toUpperCase() : String(block.text);
    block.lines = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth) {
        block.lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    block.lines.push(line);
  }

  const advanceFor = (block) => {
    if (block.type === "gap") return 14;
    if (block.type === "title") return lineGap + 6;
    if (block.type === "label") return lineGap - 8;
    return lineGap * block.lines.length;
  };
  const height = pad * 2 + 8 + blocks.reduce((total, block) => total + advanceFor(block), 0);

  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(0, 0, width, 6);

  let y = pad + 8;
  for (const block of blocks) {
    if (block.type === "title") {
      ctx.fillStyle = "#134e4a";
      ctx.font = "700 24px Arial, Helvetica, sans-serif";
      ctx.fillText(block.text, pad, y);
    } else if (block.type === "label") {
      ctx.fillStyle = "#5b6b68";
      ctx.font = "600 13px Arial, Helvetica, sans-serif";
      ctx.fillText(block.text.toUpperCase(), pad, y);
    } else if (block.type === "pair") {
      ctx.fillStyle = "#5b6b68";
      ctx.font = "400 15px Arial, Helvetica, sans-serif";
      ctx.fillText(block.key, pad, y);
      ctx.fillStyle = "#1d2b2b";
      ctx.font = "600 15px Arial, Helvetica, sans-serif";
      block.lines.forEach((line, index) => ctx.fillText(line, pad + 250, y + index * lineGap));
    } else if (block.type === "value") {
      ctx.fillStyle = "#1d2b2b";
      ctx.font = "600 17px Arial, Helvetica, sans-serif";
      block.lines.forEach((line, index) => ctx.fillText(line, pad, y + index * lineGap));
    }
    y += advanceFor(block);
  }

  ctx.fillStyle = "#8a9895";
  ctx.font = "400 12px Arial, Helvetica, sans-serif";
  ctx.fillText(`exergyfactor.com · ${model.stamp}`, pad, height - 20);

  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, `exergy-factor-${model.kind}-${model.stamp.slice(0, 10)}.png`);
  }, "image/png");
}

async function checkApiHealth() {
  if (!hasApiHealthCheck()) return;

  const status = fields["api-health-status"];
  const button = fields["api-health-check"];
  const baseUrl = apiBaseUrl();
  status.dataset.state = "pending";
  status.textContent = "Checking the live API...";
  button.disabled = true;

  try {
    const response = await fetch(`${baseUrl}/health`, {
      headers: { Accept: "application/json" },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      throw new Error(data.detail || `Health check returned HTTP ${response.status}.`);
    }
    status.dataset.state = "success";
    status.textContent = `Live API is healthy (${data.schema_version}).`;
  } catch (error) {
    status.dataset.state = "error";
    status.textContent = error && error.message ? error.message : "Unable to reach the live API.";
  } finally {
    button.disabled = false;
  }
}

function wireCalculatorControls() {
  byId("calculator-form").addEventListener("submit", (event) => event.preventDefault());
  document.querySelectorAll("#calculator-form input, #calculator-form select").forEach((element) => {
    const update = () => {
      if (element.id === "energy-basis-toggle") applyFuelBasisToggle("calculator");
      if (element.id === "energy-form") {
        syncPresetSelection("calculator");
        applyCalculatorForm();
      }
      updateCalculator();
    };
    element.addEventListener("input", update);
    element.addEventListener("change", update);
  });
  document.querySelectorAll("[data-example]").forEach((button) => {
    button.addEventListener("click", () => setExample(button.dataset.example));
  });
  // Reverse mode is an explicit toggle: flipping it swaps the quantity field
  // for the target-exergy field and re-renders.
  fields["reverse-mode-toggle"]?.addEventListener("change", () => {
    applyReverseModeVisibility();
    updateCalculator();
  });
  fields["copy-notation"]?.addEventListener("click", copyCalculatorNotation);
  fields["copy-link"]?.addEventListener("click", copyShareLink);
  fields["send-to-compare"]?.addEventListener("click", sendRecordToCompare);
  // The meter sits outside #calculator-form, so it needs its own listeners. The
  // COP box only exists for the heat-pump conversion.
  const updateMatchMeter = () => {
    if (hasField("match-cop") && hasField("match-conversion")) {
      fields["match-cop"].hidden = fields["match-conversion"].value !== "heatpump";
    }
    updateCalculator();
  };
  ["match-demand-fx", "match-conversion", "match-cop"].forEach((id) => {
    fields[id]?.addEventListener("input", updateMatchMeter);
    fields[id]?.addEventListener("change", updateMatchMeter);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  cacheFields();

  if (hasCalculator()) {
    wireCalculatorControls();
    applyCalculatorForm();
    updateCalculator();
    // Restore LAST: applyCalculatorForm() overwrites temperatures and the
    // custom factor with defaults, so a shared or handed-off record only
    // survives if it overlays the defaults, never before them.
    applyStateFromLocation();
  }

  if (hasCompare()) {
    initCompareControls();
    compareSides().forEach((side) => applyComparePreset(side));
    renderCompare();
    applyStateFromLocation();
  }

  if (hasField("export-csv")) fields["export-csv"].addEventListener("click", exportCsv);
  if (hasField("export-png")) fields["export-png"].addEventListener("click", exportPng);

  if (hasApiHealthCheck()) {
    fields["api-health-check"].addEventListener("click", checkApiHealth);
  }
});
