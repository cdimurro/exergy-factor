import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Load suite-physics.js the way resolve.html/batch.html do: a browser global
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

test("index.html carries the Exergy Match Meter panel and preserves existing ids", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const id of [
    "match-meter",
    "match-demand-fx",
    "match-conversion",
    "match-cop",
    "match-source-fx",
    "match-demand-fx-output",
    "match-exergy-destroyed",
    "match-entropy",
    "match-efficiency",
    "match-grade",
    "match-recommendation",
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  // The pre-existing calculator contract stays intact.
  for (const id of ["calculator-form", "fx-output", "notation-output", "work-output", "anergy-output", "energy-form", "source-temp", "sink-temp"]) {
    assert.match(html, new RegExp(`id="${id}"`), `lost #${id}`);
  }
  assert.match(html, /<link rel="canonical" href="https:\/\/exergyfactor.com\/" \/>/);
  assert.match(html, /<meta\s+name="description"/);
  // suite-physics.js must load before script.js, which reads it at call time.
  assert.ok(html.indexOf('src="suite-physics.js') < html.indexOf('src="script.js'));
  assert.match(fs.readFileSync(path.join(root, "styles.css"), "utf8"), /\.match-meter\s*\{/);
});

test("the meter renders from the calculator's own inputs", () => {
  const ids = {};
  const makeElement = (id, value = "") => ({
    id,
    value,
    dataset: {},
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    checked: false,
    options: [],
    append(...children) { this.textContent += children.map((child) => child.textContent ?? "").join(""); },
    replaceChildren() { this.textContent = ""; },
    addEventListener() {},
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute() {},
    getAttribute() { return null; },
    querySelector() { return null; },
  });
  [
    "energy-value", "energy-unit", "energy-form", "energy-basis-toggle", "custom-factor",
    "advanced-options", "source-temp", "source-unit", "exergy-factor", "factor-unit",
    "sink-temp", "sink-unit", "return-temp", "return-unit", "reverse-mode-toggle",
    "target-exergy", "target-unit", "calculator-result", "notation-output", "fx-output",
    "work-output", "anergy-output", "exergy-output", "method-output", "tier-output",
    "basis-output", "conversion-grid", "copy-notation", "copy-link", "send-to-compare",
    "match-meter", "match-demand-fx", "match-conversion", "match-cop", "match-source-fx",
    "match-demand-fx-output", "match-exergy-destroyed", "match-entropy", "match-efficiency",
    "match-grade", "match-recommendation",
  ].forEach((id) => { ids[id] = makeElement(id); });

  const sandbox = {
    console,
    TextEncoder,
    TextDecoder,
    btoa: (binary) => Buffer.from(binary, "binary").toString("base64"),
    atob: (b64) => Buffer.from(b64, "base64").toString("binary"),
    URL,
    URLSearchParams,
    document: {
      addEventListener() {},
      getElementById(id) { return ids[id] || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      createElement() { return makeElement("created"); },
      createTextNode(value) { return { nodeType: 3, textContent: String(value) }; },
      body: { append() {} },
    },
    window: { location: { hostname: "example.test", search: "", href: "https://example.test/" } },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "script.js"), "utf8"), sandbox, { filename: "script.js" });
  vm.runInContext(fs.readFileSync(path.join(root, "suite-physics.js"), "utf8"), sandbox, { filename: "suite-physics.js" });

  ids["energy-form"].value = "heat";
  ids["energy-value"].value = "5";
  ids["energy-unit"].value = "MWh";
  ids["source-temp"].value = "100";
  ids["source-unit"].value = "C";
  ids["sink-temp"].value = "20";
  ids["sink-unit"].value = "C";
  ids["match-demand-fx"].value = "0.12";
  ids["match-conversion"].value = "boiler";
  vm.runInContext("cacheFields(); updateCalculator();", sandbox, { filename: "meter.js" });

  const sourceFx = Number(ids["match-source-fx"].textContent);
  assert.ok(Math.abs(sourceFx - (1 - 293.15 / 373.15)) < 5e-4, `source fx ${ids["match-source-fx"].textContent}`);
  assert.equal(ids["match-demand-fx-output"].textContent, "0.120");
  assert.match(ids["match-exergy-destroyed"].textContent, /^-?[\d.]+ MWh_ex$/);
  assert.match(ids["match-entropy"].textContent, /^[\d.]+ MJ\/K$/);
  assert.match(ids["match-efficiency"].textContent, /^[\d.]+ %$/);
  assert.equal(ids["match-grade"].dataset.grade, "moderate_mismatch");
  assert.match(ids["match-recommendation"].textContent, /cascade/i);

  // The displayed entropy is the displayed destruction converted by
  // Gouy-Stodola, so the two cards can never disagree.
  const destroyedBoiler = Number(ids["match-exergy-destroyed"].textContent.split(" ")[0]);
  const entropyBoiler = Number(ids["match-entropy"].textContent.split(" ")[0]);
  assert.ok(Math.abs(entropyBoiler - (destroyedBoiler * 3600) / 293.15) < 5e-3);

  // A heat pump COP 4 driven by 100 C heat is Second-Law impossible: the meter
  // says so instead of printing a number.
  ids["match-conversion"].value = "heatpump";
  ids["match-cop"].value = "4";
  vm.runInContext("updateCalculator();", sandbox, { filename: "meter-hp.js" });
  assert.equal(ids["match-grade"].textContent, "Not assessed");
  assert.match(ids["match-recommendation"].textContent, /Second Law/);

  // The same COP from electricity is a well-matched heat pump.
  ids["energy-form"].value = "electricity";
  ids["source-temp"].value = "";
  ids["match-cop"].value = "8";
  vm.runInContext("updateCalculator();", sandbox, { filename: "meter-hp-electric.js" });
  assert.equal(ids["match-source-fx"].textContent, "1.0");
  assert.equal(ids["match-grade"].dataset.grade, "well_matched");
  assert.match(ids["match-recommendation"].textContent, /Use the source directly/);
});
