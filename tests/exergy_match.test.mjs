import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Load suite-physics.js the way index.html does: a browser global
// with the calculator kernel already defined.
function loadSuite() {
  const sandbox = { console, window: {} };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "suite-physics.js"), "utf8"), sandbox, { filename: "suite-physics.js" });
  return sandbox.window.EXERGY_FACTOR_SUITE;
}

const suite = loadSuite();
const KELVIN = 273.15;
const JOULES_PER_MWH = 3600; // MJ per MWh

test("assessExergyMatch is exported on the frozen suite surface", () => {
  assert.equal(typeof suite.assessExergyMatch, "function");
  assert.ok(Object.isFrozen(suite));
});

test("gas boiler (85%) vs COP 4.0 heat pump: the heat pump destroys far less exergy", () => {
  const sourceFx = 0.93; // natural gas, HHV
  const demandFx = 0.12; // ~60 C task against a 20 C sink
  const demandEnergy = 1; // MWh
  const sinkC = 20;

  const boiler = suite.assessExergyMatch(sourceFx, demandFx, demandEnergy, 0.85, sinkC);
  const heatPump = suite.assessExergyMatch(sourceFx, demandFx, demandEnergy, 1, sinkC, 4);

  // Independent first-principles expectation: source energy is the demand the
  // device must supply, divided by its efficiency (COP for a heat pump).
  for (const [result, efficiency] of [[boiler, 0.85], [heatPump, 4]]) {
    const sourceEnergy = demandEnergy / efficiency;
    const sourceExergy = sourceEnergy * sourceFx;
    const demandExergy = demandEnergy * demandFx;
    assert.ok(Math.abs(result.source_energy - sourceEnergy) < 1e-12);
    assert.ok(Math.abs(result.source_exergy - sourceExergy) < 1e-12);
    assert.ok(Math.abs(result.demand_exergy - demandExergy) < 1e-12);
    assert.ok(Math.abs(result.exergy_destroyed - (sourceExergy - demandExergy)) < 1e-12);
    assert.ok(Math.abs(result.matching_efficiency - demandExergy / sourceExergy) < 1e-12);
    assert.ok(Math.abs(result.quality_mismatch - (sourceFx - demandFx)) < 1e-12);
    assert.equal(result.first_law_efficiency, efficiency);
    assert.equal(result.sink_c, sinkC);
  }

  assert.equal(boiler.source_energy, 1 / 0.85);
  assert.equal(heatPump.source_energy, 0.25);
  assert.equal(boiler.source_exergy, 0.93 / 0.85);
  assert.equal(heatPump.source_exergy, 0.2325);
  assert.ok(heatPump.exergy_destroyed < boiler.exergy_destroyed);
  assert.ok(heatPump.entropy_generated_mj_per_k < boiler.entropy_generated_mj_per_k);
  // COP 4 delivers 4x the useful heat per unit of source energy, so the match is
  // graded better than a boiler's even though both serve the same task.
  assert.equal(boiler.match_grade, "severe_mismatch");
  assert.equal(heatPump.match_grade, "moderate_mismatch");
  assert.match(boiler.recommendation, /cascade/i);
  assert.ok(boiler.recommendation.length > 20 && heatPump.recommendation.length > 20);
});

test("Gouy-Stodola entropy is exact: S_gen = X_dest * 3600 / (sinkC + 273.15) MJ/K", () => {
  const sinkC = 20;
  const result = suite.assessExergyMatch(0.93, 0.12, 1, 0.85, sinkC);
  const sinkK = sinkC + KELVIN;
  assert.equal(result.entropy_generated_mj_per_k, (result.exergy_destroyed * JOULES_PER_MWH) / sinkK);

  // Pinned physical check: 1 MWh_ex destroyed into a 293.15 K sink.
  const pinned = suite.assessExergyMatch(1.0, 0.0, 1, 1.0, sinkC);
  assert.equal(pinned.exergy_destroyed, 1);
  assert.ok(Math.abs(pinned.entropy_generated_mj_per_k - 3600 / 293.15) < 1e-12);
  // Round trip: entropy times the sink temperature returns the destroyed exergy.
  assert.ok(Math.abs(pinned.entropy_generated_mj_per_k * sinkK - 3600) < 1e-9);

  // A colder sink generates more entropy for the same exergy loss.
  const colder = suite.assessExergyMatch(1.0, 0.0, 1, 1.0, 0);
  assert.ok(colder.entropy_generated_mj_per_k > pinned.entropy_generated_mj_per_k);
});

test("Second-Law guard rejects a COP that would create exergy", () => {
  // COP 10 from fx 0.5 can only carry 0.05 MWh_ex while the task needs 0.9.
  assert.throws(
    () => suite.assessExergyMatch(0.5, 0.9, 1, 1, 20, 10),
    { name: "RangeError", message: /Second Law forbids creating exergy/ },
  );
  // The same demand with a source that can actually carry it passes.
  const feasible = suite.assessExergyMatch(0.93, 0.12, 1, 1, 20, 4);
  assert.equal(feasible.first_law_efficiency, 4);
  assert.equal(feasible.source_energy, 0.25);
  assert.ok(feasible.exergy_destroyed > 0 && feasible.exergy_destroyed < 1);

  // An exactly balanced match sits on the boundary with zero destruction.
  const balanced = suite.assessExergyMatch(0.5, 0.5, 1, 1, 20);
  assert.equal(balanced.exergy_destroyed, 0);
  assert.equal(balanced.matching_efficiency, 1);
  assert.equal(balanced.match_grade, "well_matched");
});

test("invalid inputs are rejected rather than silently coerced", () => {
  assert.throws(() => suite.assessExergyMatch(-0.1, 0.2, 1, 0.85, 20), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch(1.5, 0.2, 1, 0.85, 20), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch(0.9, 0.2, -1, 0.85, 20), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch(0.9, 0.2, 1, 0, 20), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch(0.9, 0.2, 1, 1.5, 20), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch(0.9, 0.2, 1, 0.85, -273.15), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch("0.9", 0.2, 1, 0.85, 20), { name: "RangeError" });
  // A COP form does not accept a first-law efficiency above 1 as a substitute.
  assert.throws(() => suite.assessExergyMatch(0.9, 0.2, 1, 1.5, 20, null), { name: "RangeError" });
  assert.throws(() => suite.assessExergyMatch(0.9, 0.2, 1, 1, 20, 0), { name: "RangeError" });
});

test("index.html keeps core calculator contract without Exergy Match Meter panel", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.doesNotMatch(html, /id="match-meter"/);
  for (const id of ["calculator-form", "fx-output", "notation-output", "work-output", "anergy-output", "energy-form", "source-temp", "sink-temp"]) {
    assert.match(html, new RegExp(`id="${id}"`), `lost #${id}`);
  }
  assert.match(html, /<link rel="canonical" href="https:\/\/exergyfactor\.com\/" \/>/);
  assert.match(html, /<meta\s+name="description"/);
});
