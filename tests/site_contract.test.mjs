import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contract = JSON.parse(fs.readFileSync(path.join(root, "data", "conformance_contract_v1.json"), "utf8"));
const source = fs.readFileSync(path.join(root, "script.js"), "utf8");
const sandbox = {
  console,
  document: {
    addEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  },
  window: { location: { hostname: "example.test" } },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: "script.js" });
const kernel = sandbox.window.EXERGY_FACTOR_KERNEL;

function runCase(caseDefinition) {
  const input = caseDefinition.inputs;
  switch (caseDefinition.operation) {
    case "thermal_exergy_factor_c":
      return kernel.thermal_exergy_factor_c(input.source_c, input.reference_c);
    case "cooling_exergy_factor_c":
      return kernel.cooling_exergy_factor_c(input.cold_c, input.ambient_c);
    case "sensible_heat_exergy_factor_c":
      return kernel.sensible_heat_exergy_factor_c(input.supply_c, input.return_c, input.reference_c);
    case "petela_exergy_factor":
      return kernel.petela_exergy_factor(input.reference_k, input.radiation_temperature_k);
    case "accessible_exergy":
      return kernel.accessible_exergy(input.energy, input.exergy_factor);
    case "weighted_exergy_factor":
      return kernel.weighted_exergy_factor(input.records);
    case "format_energy_notation":
      return kernel.format_energy_notation(input.quantity, input.unit, input.exergy_factor, input.precision);
    default:
      throw new Error(`unhandled operation ${caseDefinition.operation}`);
  }
}

for (const caseDefinition of contract.valid_cases.filter((item) => item.implementations.includes("exergy-factor-browser"))) {
  test(`valid contract: ${caseDefinition.id}`, () => {
    const actual = runCase(caseDefinition);
    if (typeof caseDefinition.expected === "string") {
      assert.equal(actual, caseDefinition.expected);
    } else {
      assert.ok(Math.abs(actual - caseDefinition.expected) <= caseDefinition.absolute_tolerance);
    }
  });
}

for (const caseDefinition of contract.invalid_cases.filter((item) => item.implementations.includes("exergy-factor-browser"))) {
  test(`invalid contract: ${caseDefinition.id}`, () => {
    assert.throws(() => runCase(caseDefinition), { name: /^(RangeError|TypeError)$/ });
  });
}

test("hosted API page points to the live keyless service", () => {
  const html = fs.readFileSync(path.join(root, "api-key.html"), "utf8");
  assert.match(html, /https:\/\/api\.exergyfactor\.com\/v1/);
  assert.match(html, /No API key required/);
  assert.match(html, /id="api-health-check"/);
  assert.match(html, /id="api-health-status"/);
  assert.match(html, /href="\/terms"/);
  assert.match(source, /https:\/\/api\.exergyfactor\.com\/v1/);
  assert.doesNotMatch(source, /api-keys\/request|requestApiKey|accept_terms/);
});

test("calculator and compare default to 1 MWh and share the unified result layout", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const compareHtml = fs.readFileSync(path.join(root, "compare.html"), "utf8");
  assert.match(html, /<option value="heat" selected>Heat<\/option>/);
  assert.match(html, /id="energy-value"[^>]*value="1"/);
  assert.match(html, /id="source-temp"[^>]*value="50"/);
  assert.match(html, /<option value="boe">boe<\/option>/);
  assert.match(html, /class="exergy-notation-bracket">\[Th = 50 °C, T0 = 20 °C\]<\/span>/);
  assert.match(html, /id="work-output"[^>]*>0\.093 MWh<\/strong>/);
  assert.match(html, /id="anergy-output"[^>]*>0\.907 MWh<\/strong>/);
  assert.match(html, /id="calc-quality-meter"[^>]*data-tooltip="Exergy Factor: 0\.093"/);
  assert.match(html, /<span>Total Energy<\/span>/);
  assert.match(html, /id="work-pct">\(9\.3%\)<\/span>/);
  assert.match(html, /id="anergy-pct">\(90\.7%\)<\/span>/);
  const costsHtml = fs.readFileSync(path.join(root, "energy-costs.html"), "utf8");
  assert.doesNotMatch(html, /id="return-temp"|id="reverse-mode-toggle"|id="target-exergy"|id="match-meter"|costs-context-link/);
  assert.doesNotMatch(costsHtml, /id="browse-data"/);
  assert.match(html, /<a href="\/energy-costs">Cost Analysis<\/a>/);
  assert.match(compareHtml, /<a href="\/energy-costs">Cost Analysis<\/a>/);
  assert.match(costsHtml, /<a href="\/energy-costs" aria-current="page">Cost Analysis<\/a>/);
  assert.match(compareHtml, /id="compare-a-quantity"[^>]*value="1"/);
  assert.match(compareHtml, /id="compare-b-quantity"[^>]*value="1"/);
  assert.match(compareHtml, /id="add-compare-row">Add energy form<\/button>/);
  assert.doesNotMatch(compareHtml, /compare-[ab]-return/);
  assert.match(source, /preset\.needsTemperature === "cooling" \? "0" : ""/);
  assert.doesNotMatch(source, /preset\.unit && ENERGY_TO_J\[preset\.unit\]\) fields\["energy-unit"\]\.value = preset\.unit/);
  assert.match(source, /"Inaccessible Anergy", fields\["anergy-output"\]/);
  assert.match(source, /function displayExergyUnit\(unit\) \{\s*return unit\.replace/);
  assert.match(source, /function renderNotation\(output, notation, bracket = ""\)/);
  assert.match(source, /function inaccessibleAnergy\(energy, exergy\)/);
  assert.match(source, /inaccessibleAnergy\(energyJ, exergyJ\)/);
  assert.match(html, /id="energy-unit-help"[^>]*data-default-tooltip=/);
  assert.doesNotMatch(html, /id="fixed-note"/);
  assert.match(source, /unitHelp\.dataset\.tooltip = fuelVolumeTooltip\(fixed\)/);
  assert.doesNotMatch(source, /"boe": \{ form: "crudeOil"/);
  assert.match(source, /boe: "1 boe is defined here as 5\.800 MMBtu/);
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /--accessible-green: #16803d/);
  assert.match(css, /--anergy-red: #b2372f/);
  assert.match(css, /\.answer-item strong\.accessible\s*\{\s*color: var\(--accessible-green\)/);
  assert.match(css, /\.answer-item strong\.inaccessible\s*\{\s*color: var\(--anergy-red\)/);
  assert.match(css, /\.exergy-notation-bracket,\s*\.compare-result-bracket\s*\{\s*display: inline-block;\s*max-width: 100%;\s*white-space: normal/);
  assert.match(css, /\.calculator-result-head,\s*\.calculator-result-row\s*\{\s*display: grid;\s*align-items: center;\s*grid-template-columns: minmax\(112px, 0\.52fr\) minmax\(0, 1\.4fr\) minmax\(270px, 1\.85fr\)/);
});

test("every local HTML link resolves", () => {
  for (const filename of fs.readdirSync(root).filter((name) => name.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(root, filename), "utf8");
    for (const match of html.matchAll(/(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)) {
      const target = match[1];
      if (/^(?:https?:|mailto:)/.test(target)) continue;
      if (target === "/") {
        assert.ok(fs.existsSync(path.join(root, "index.html")), `${filename}: missing index.html`);
        continue;
      }
      const rel = target.replace(/^\//, "");
      const candidate = path.resolve(root, rel);
      const resolved = fs.existsSync(candidate) || (!path.extname(candidate) && fs.existsSync(candidate + ".html"));
      assert.ok(resolved, `${filename}: missing ${target}`);
    }
  }
});

test("comparison factor meters preserve partial widths and tooltip structure", () => {
  const elements = new Map();
  const field = (value = "") => ({
    value,
    dataset: {},
    textContent: "",
    innerHTML: "",
    hidden: false,
  });
  for (const [id, value] of Object.entries({
    "compare-a-preset": "electricity",
    "compare-a-quantity": "5",
    "compare-a-unit": "MWh",
    "compare-a-factor": "1",
    "compare-b-preset": "heat",
    "compare-b-quantity": "5",
    "compare-b-unit": "MWh",
    "compare-b-factor": "0.17",
    "compare-b-source": "100",
    "compare-b-source-unit": "C",
    "compare-b-sink": "20",
    "compare-b-sink-unit": "C",
    "compare-bars": "",
    "compare-summary": "",
    "compare-equivalence": "",
  })) {
    elements.set(id, field(value));
  }

  const comparisonSandbox = {
    console,
    document: {
      addEventListener() {},
      getElementById(id) { return elements.get(id) || null; },
      querySelector() { return null; },
      // The side list is derived from the DOM, so the mocked document reports
      // the same a/b rows the mocked field set describes.
      querySelectorAll(selector) {
        if (selector === "[data-compare-row]") return [{ dataset: { compareRow: "a" } }, { dataset: { compareRow: "b" } }];
        return [];
      },
    },
    window: { location: { hostname: "example.test" } },
  };
  comparisonSandbox.window.window = comparisonSandbox.window;
  vm.createContext(comparisonSandbox);
  vm.runInContext(source, comparisonSandbox, { filename: "script.js" });
  vm.runInContext("cacheFields(); renderCompare();", comparisonSandbox, { filename: "comparison-render.js" });

  const resultHtml = elements.get("compare-bars").innerHTML;
  const accessibleWidths = [...resultHtml.matchAll(/<rect class="compare-quality-accessible"[^>]*width="([0-9.]+)"/g)].map((match) => Number(match[1]));
  const anergyWidths = [...resultHtml.matchAll(/<rect class="compare-quality-anergy"[^>]*width="([0-9.]+)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(accessibleWidths.length, 2);
  assert.deepEqual(anergyWidths.length, 2);
  assert.equal(accessibleWidths[0], 100);
  assert.equal(anergyWidths[0], 0);
  assert.ok(accessibleWidths[1] > 0 && accessibleWidths[1] < 100, `expected a partial Heat accessible bar, received ${accessibleWidths[1]}%`);
  assert.ok(Math.abs(accessibleWidths[1] + anergyWidths[1] - 100) < 0.05, "accessible + anergy bar widths must sum to 100%");
  assert.match(resultHtml, /<span>Total Energy<\/span>/);
  assert.match(resultHtml, /id="compare-quality-meter-a"/);
  assert.match(resultHtml, /id="compare-quality-meter-b"/);
  assert.match(resultHtml, /Accessible Exergy<\/span>/);
  assert.match(resultHtml, /Inaccessible Anergy<\/span>/);
  assert.match(resultHtml, /<strong class="compare-factor-value">1\.0<\/strong>/);
  assert.match(resultHtml, /<strong class="compare-factor-value">0\.214<\/strong>/);
  assert.match(resultHtml, /\(100\.0%\)/);
  assert.match(resultHtml, /\(21\.4%\)/);
  assert.match(resultHtml, /\(78\.6%\)/);
  assert.doesNotMatch(resultHtml, /style=/);

  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /\.compare-quality-accessible\s*\{\s*fill: var\(--accessible-green\)/);
  assert.match(css, /\.compare-quality-anergy\s*\{\s*fill: var\(--anergy-red\)/);
  assert.match(css, /\.compare-page \.temperature-pair\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.compare-page \.temperature-input\s*\{\s*grid-template-columns: minmax\(0, 1fr\) 72px/);
  assert.doesNotMatch(css, /--factor-fill/);

  elements.get("compare-a-preset").value = "crudeOil";
  elements.get("compare-a-quantity").value = "5";
  elements.get("compare-a-unit").value = "Quad";
  elements.get("compare-a-factor").value = "1.06";
  vm.runInContext("renderCompare();", comparisonSandbox, { filename: "comparison-lhv-render.js" });
  assert.match(elements.get("compare-bars").innerHTML, /data-label="Inaccessible Anergy">0 Quad<\/strong>/);
});

test("precision-zero notation preserves integer significant zeros", () => {
  assert.equal(kernel.format_energy_notation(10, "MWh", 1, 0), "10 MWh, fx = 1.0");
  assert.equal(kernel.format_energy_notation(100, "MWh", 1, 0), "100 MWh, fx = 1.0");
});

test("anergy is never negative when an LHV exergy factor exceeds one", () => {
  assert.equal(kernel.inaccessible_anergy(5, 5.3), 0);
  assert.equal(kernel.inaccessible_anergy(5, 1.072), 3.928);
});

test("energy-form changes preserve the selected unit and default cooling to 0 C", () => {
  const elements = new Map();
  const field = (value = "") => ({ value, dataset: {}, textContent: "", hidden: false });
  for (const [id, value] of Object.entries({
    "energy-value": "5",
    "energy-unit": "MMBtu",
    "energy-form": "cooling",
    "source-temp": "100",
    "source-unit": "C",
    "sink-temp": "20",
    "sink-unit": "C",
    "notation-output": "",
  })) {
    elements.set(id, field(value));
  }

  const calculatorSandbox = {
    console,
    document: {
      addEventListener() {},
      getElementById(id) { return elements.get(id) || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
    },
    window: { location: { hostname: "example.test" } },
  };
  calculatorSandbox.window.window = calculatorSandbox.window;
  vm.createContext(calculatorSandbox);
  vm.runInContext(source, calculatorSandbox, { filename: "script.js" });
  vm.runInContext("cacheFields(); syncPresetSelection('calculator'); applyCalculatorForm();", calculatorSandbox, { filename: "calculator-form.js" });

  assert.equal(elements.get("energy-unit").value, "MMBtu");
  assert.equal(elements.get("source-temp").value, "0");
  assert.equal(elements.get("sink-temp").value, "30");

  elements.get("energy-unit").value = "boe";
  elements.get("energy-form").value = "electricity";
  vm.runInContext("syncPresetSelection('calculator'); applyCalculatorForm(); applyFixedValuesForUnit();", calculatorSandbox, { filename: "calculator-boe.js" });
  assert.equal(elements.get("energy-unit").value, "boe");
  assert.equal(elements.get("energy-form").value, "electricity");
  assert.equal(elements.get("energy-form").disabled, false);
});

test("consolidated Exergy Factor suite physics: IAPWS-97, resolver, distinguishability, verifier, batch, and live-T0 ledger", () => {
  const suiteSource = fs.readFileSync(path.join(root, "suite-physics.js"), "utf8");
  const dict = JSON.parse(fs.readFileSync(path.join(root, "data", "temperature_dictionary.json"), "utf8")).entries;
  const bundle = JSON.parse(fs.readFileSync(path.join(root, "data", "ledger_bundle.json"), "utf8"));
  assert.equal(dict.length, 33);
  assert.equal(bundle.meta.total_records, 20124);
  assert.ok(fs.existsSync(path.join(root, "data", "exergy_ledger.parquet")));

  const suiteSandbox = {
    console,
    window: { EXERGY_FACTOR_KERNEL: kernel },
  };
  suiteSandbox.window.window = suiteSandbox.window;
  vm.createContext(suiteSandbox);
  vm.runInContext(suiteSource, suiteSandbox, { filename: "suite-physics.js" });
  const S = suiteSandbox.window.EXERGY_FACTOR_SUITE;

  // Exact IAPWS-IF97 saturation temperatures
  const sat0 = S.steamSaturationCFromPressure(0, "barg");
  assert.ok(Math.abs(sat0.temperature_c - 100.0) < 0.05, `0 barg expected ~100 C, got ${sat0.temperature_c}`);
  const sat10 = S.steamSaturationCFromPressure(10, "barg");
  assert.ok(Math.abs(sat10.temperature_c - 184.1) < 0.1, `10 barg expected ~184.1 C, got ${sat10.temperature_c}`);
  assert.equal(S.steamSaturationCFromPressure(500, "bara"), null);

  // Resolver strict precedence: steam -> F2, dictionary -> F1 bounded, unknown -> F0 [0,1)
  const resSteam = S.resolvePhysicalState({ energy: 50, unit: "MWh", sinkC: 20, mode: "steam", pressureValue: 10, pressureUnit: "barg" }, dict);
  assert.equal(resSteam.fidelity_tier, "F2");
  assert.ok(resSteam.fx > 0.35 && resSteam.fx < 0.365);
  assert.match(resSteam.plain_gloss, /electricity/);

  const resDict = S.resolvePhysicalState({ energy: 10, unit: "MWh", sinkC: 20, mode: "dictionary", processId: "pasteurization" }, dict);
  assert.equal(resDict.fidelity_tier, "F1");
  assert.equal(resDict.fx, null);
  assert.ok(resDict.fx_low > 0.12 && resDict.fx_high < 0.21);
  assert.ok(resDict.citation && resDict.source_url);

  const resUnknown = S.resolvePhysicalState({ energy: 10, unit: "MWh", sinkC: 20, mode: "unknown" }, dict);
  assert.equal(resUnknown.fidelity_tier, "F0");
  assert.equal(resUnknown.fx_low, 0);
  assert.equal(resUnknown.fx_high, 1);
  assert.ok(resUnknown.next_question && resUnknown.next_question.length > 10);

  const resCooling = S.resolvePhysicalState({ energy: 25, unit: "MWh", sinkC: 30, mode: "cooling", coldC: 7 }, dict);
  assert.equal(resCooling.fidelity_tier, "F2");
  assert.equal(resCooling.stream_type, "cooling");
  assert.ok(Math.abs(resCooling.fx - (303.15 / 280.15 - 1)) < 1e-12);

  const resMethanol = S.resolvePhysicalState({ energy: 50, unit: "MWh", mode: "fuel", fuelKey: "methanol_lhv" }, dict);
  assert.equal(resMethanol.fidelity_tier, "F1");
  assert.equal(resMethanol.fx, 1.13);
  assert.equal(resMethanol.typed_unit, "MWh_LHV_CH3OH");

  const resAmmonia = S.resolvePhysicalState({ energy: 50, unit: "MWh", mode: "fuel", fuelKey: "ammonia_lhv" }, dict);
  assert.equal(resAmmonia.fx, 1.07);
  assert.equal(resAmmonia.typed_unit, "MWh_LHV_NH3");

  const resSyngas = S.resolvePhysicalState({ energy: 50, unit: "MWh", mode: "fuel", fuelKey: "syngas_lhv" }, dict);
  assert.equal(resSyngas.fx, 0.97);
  assert.equal(resSyngas.typed_unit, "MWh_LHV_syngas");

  const resRadiation = S.resolvePhysicalState({ energy: 100, unit: "MWh", sinkC: 20, mode: "radiation", radiationK: 5778 }, dict);
  assert.equal(resRadiation.fidelity_tier, "F2");
  assert.ok(resRadiation.fx > 0.93 && resRadiation.fx < 0.935);

  // Distinguishability check
  const sep = S.assessBandDistinguishability({ minC: 60, maxC: 85 }, { minC: 120, maxC: 180 }, 20);
  assert.equal(sep.status, "strictly_separated");
  assert.ok(sep.minimum_fx_gap > 0.05);
  const ov = S.assessBandDistinguishability({ minC: 60, maxC: 110 }, { minC: 90, maxC: 150 }, 20);
  assert.equal(ov.status, "overlapping");

  // Notation self-verifier
  assert.equal(S.parseAndVerifyNotation("1 MWh_th, fx = 0.170 [Th = 80 °C, T0 = 20 °C]").status, "verified");
  assert.equal(S.parseAndVerifyNotation("1 MWh_th, fx = 0.400 [Th = 80 °C, T0 = 20 °C]").status, "mismatch");
  assert.equal(S.parseAndVerifyNotation("1 MWh_th, fx = 0.170").status, "unverifiable_short_form");

  // Batch portfolio accounting & F0 blindness
  const batch = S.evaluateBatchPortfolio([
    { label: "Power", form: "electricity", quantity: 100, unit: "MWh", sink_c: 20 },
    { label: "Unstated heat", form: "unknown_heat", quantity: 100, unit: "MWh", sink_c: 20 },
  ], dict);
  assert.equal(batch.total_energy_mwh, 200);
  assert.equal(batch.f0_share, 0.5);
  assert.equal(batch.accessible_exergy_low_mwh, 100);
  assert.equal(batch.accessible_exergy_high_mwh, 200);

  // Live T0 recomputation on a thermal ledger record
  const thermalRec = bundle.records.find((r) => r.stream_type === "heat" && Number.isFinite(r.source_c) && r.source_c > 50);
  assert.ok(thermalRec, "expected a point-temperature heat record in ledger_bundle.json");
  const at20 = S.recomputeLedgerRecordAtT0(thermalRec, 20);
  const at0 = S.recomputeLedgerRecordAtT0(thermalRec, 0);
  assert.ok(at0.fx > at20.fx, "colder ambient T0 must increase thermal exergy factor");
});
