#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const context = {
  window: { EXERGY_FACTOR_REFERENCE_DATA: null, location: { hostname: "localhost" } },
  document: { addEventListener() {} },
  console,
  Number,
  Math,
  Object,
  String,
  URL,
  Blob,
  setTimeout,
  fetch: async () => { throw new Error("network is disabled in calculation checks"); },
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, "script.js"), "utf8"), context);

const internals = context.window.EXERGY_FACTOR_CALCULATION_INTERNALS;
if (!internals) throw new Error("calculator internals were not exposed");
const { ENERGY_TO_J, thermalFactorFromTemperatures, sensibleHeatExergyFactorC } = internals;

function close(actual, expected, tolerance, label) {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
    throw new Error(`${label}: ${actual} != ${expected}`);
  }
}

// NIST exact/authoritative conversion values used by the Python library.
close(ENERGY_TO_J.Wh, 3600, 0, "Wh to J");
close(ENERGY_TO_J.Btu, 1055.05585262, 0, "Btu_IT to J");
close(ENERGY_TO_J.therm, 105480400, 0, "U.S. therm to J");

// Pinned EIA 2026 U.S.-average estimates and the separate nominal BOE convention.
close(ENERGY_TO_J["scf(natural gas)"] / ENERGY_TO_J.Btu, 1036, 1e-12, "gas Btu/scf");
close(ENERGY_TO_J["bbl(oil)"] / ENERGY_TO_J.MMBtu, 5.689, 1e-12, "crude MMBtu/bbl");
close(ENERGY_TO_J.boe / ENERGY_TO_J.MMBtu, 5.8, 1e-12, "nominal MMBtu/boe");

// Independent published thermal examples and physical-domain rejection.
close(thermalFactorFromTemperatures(80, "C", 20, "C"), 1 - 293.15 / 353.15, 1e-15, "80 C heat");
close(thermalFactorFromTemperatures(40, "C", 20, "C"), 1 - 293.15 / 313.15, 1e-15, "40 C heat");
if (!Number.isNaN(thermalFactorFromTemperatures(10, "C", 20, "C"))) {
  throw new Error("reversed thermal state was accepted");
}

// Pinned glide-aware sensible-heat values from data/conformance_contract_v1.json.
// These are deliberately different from the plain Carnot 0.085 at the same
// temperatures — the two heat equations must never be conflated. Tolerances are
// the contract's own: summation-order float noise at the near-equal case is
// within its pinned 1e-11.
close(sensibleHeatExergyFactorC(80, 50, 20), 0.13250774341974225, 1e-12, "80/50/20 sensible heat");
close(sensibleHeatExergyFactorC(80, 79.999, 20), 0.1698983008677889, 1e-11, "near-equal sensible heat");
let threwReversed = false;
try {
  sensibleHeatExergyFactorC(50, 80, 20);
} catch (err) {
  // script.js runs in a vm context here, so its RangeError is that realm's,
  // not this one's — assert.throws-style name matching is the reliable check.
  threwReversed = err instanceof RangeError || err?.name === "RangeError";
}
if (!threwReversed) {
  throw new Error("reversed supply/return temperatures were accepted");
}

console.log("browser calculation constants and thermal equations passed");
