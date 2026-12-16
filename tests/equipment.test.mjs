import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sandbox = { console, URLSearchParams };
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "energy-costs-core.js"), "utf8"), sandbox, { filename: "energy-costs-core.js" });
vm.runInContext(fs.readFileSync(path.join(root, "equipment-core.js"), "utf8"), sandbox, { filename: "equipment-core.js" });

const C = sandbox.EXERGY_FACTOR_ENERGY_COSTS;
const E = sandbox.EXERGY_FACTOR_EQUIPMENT;

function close(actual, expected, tol, msg) {
  assert.ok(Number.isFinite(actual), `${msg}: expected finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: ${actual} != ${expected}`);
}

test("outputExergyFactor computes Carnot heat, cooling, work, and rejects reversed temperatures", () => {
  const heat = E.outputExergyFactor("space_heating", 45, 20);
  close(heat.fx, 1 - 293.15 / 318.15, 1e-12, "45 C at 20 C ambient");
  close(heat.carnotLimit, 318.15 / 25, 1e-12, "Carnot max COP");
  assert.equal(heat.error, null);

  const cool = E.outputExergyFactor("cooling", 7, 30);
  close(cool.fx, 303.15 / 280.15 - 1, 1e-12, "7 C cooling at 30 C ambient");
  assert.equal(cool.error, null);

  const work = E.outputExergyFactor("transport", null, 20);
  assert.equal(work.fx, 1.0);
  assert.equal(work.error, null);

  const badHeat = E.outputExergyFactor("space_heating", 15, 20);
  assert.equal(badHeat.fx, null);
  assert.ok(badHeat.error);

  const badCool = E.outputExergyFactor("cooling", 35, 30);
  assert.equal(badCool.fx, null);
  assert.ok(badCool.error);
});

test("evaluateEquipmentComparison ranks space heating boiler vs heat pump vs resistance accurately", () => {
  const res = E.evaluateEquipmentComparison({
    service: "space_heating",
    deliveryC: 45,
    ambientC: 20,
    outputQty: 1,
    outputUnit: "MWh",
    options: [
      { fuel: "natural_gas", equipment: "boiler", efficiency: 80, efficiencyType: "pct" },
      { fuel: "electricity", equipment: "heat_pump", efficiency: 3, efficiencyType: "cop" },
      { fuel: "electricity", equipment: "electric_resistance", efficiency: 100, efficiencyType: "pct" },
    ],
  });

  assert.equal(res.error, null);
  assert.equal(res.ranked.length, 3);
  assert.equal(res.ranked[0].equipment, "heat_pump");
  assert.equal(res.ranked[1].equipment, "electric_resistance");
  assert.equal(res.ranked[2].equipment, "boiler");

  const fxOut = 1 - 293.15 / 318.15;
  close(res.ranked[0].inputRequired, 1 / 3, 1e-9, "HP input MWh");
  close(res.ranked[0].exergyEfficiency, 3 * fxOut, 1e-9, "HP 2nd-law efficiency");
  close(res.ranked[2].inputRequired, 1.25, 1e-9, "Boiler input MWh");
  close(res.ranked[2].exergyEfficiency, 0.8 * (fxOut / 0.93), 1e-9, "Boiler 2nd-law efficiency");
  assert.equal(res.ranked[0].exceedsCarnot, false);
});

test("evaluateEquipmentComparison flags Carnot limit violations and ranks driving EV vs ICE", () => {
  const impossible = E.evaluateEquipmentComparison({
    service: "space_heating",
    deliveryC: 45,
    ambientC: 20,
    outputQty: 1,
    outputUnit: "MWh",
    options: [
      { fuel: "electricity", equipment: "heat_pump", efficiency: 20, efficiencyType: "cop" },
    ],
  });
  assert.equal(impossible.options[0].exceedsCarnot, true);
  assert.equal(impossible.options[0].usefulSharePct, 100);
  assert.equal(impossible.options[0].destroyedSharePct, 0);

  const driving = E.evaluateEquipmentComparison({
    service: "transport",
    outputQty: 100,
    outputUnit: "kWh",
    options: E.SCENARIO_PRESETS.driving.options,
  });
  assert.equal(driving.ranked.length, 2);
  assert.equal(driving.ranked[0].equipment, "ev_drivetrain");
  close(driving.ranked[0].exergyEfficiencyPct, 88, 1e-9, "EV exergy efficiency");
  close(driving.ranked[1].exergyEfficiencyPct, 28, 1e-9, "Gasoline HHV ICE exergy efficiency");
  assert.equal(driving.serviceWarning, null);
});

test("fuel compatibility and cross-service warnings catch invalid pairings", () => {
  assert.equal(E.isCompatiblePair("electricity", "heat_pump"), true);
  assert.equal(E.isCompatiblePair("gasoline", "ev_drivetrain"), false);
  assert.equal(E.isCompatiblePair("custom", "boiler"), true);

  const mismatch = E.detectServiceMismatch([
    { equipment: "boiler" },
    { equipment: "ev_drivetrain" },
  ]);
  assert.ok(mismatch && mismatch.includes("heat") && mismatch.includes("mechanical work"));
  assert.equal(E.detectServiceMismatch([{ equipment: "boiler" }, { equipment: "heat_pump" }]), null);
});

test("URL handoff round-trips equipment and cost rows cleanly", () => {
  const qs = E.encodeHandoffParams(E.SCENARIO_PRESETS.driving.options, {
    service: "transport",
    qty: 100,
    out_unit: "kWh",
    unit: "kWh",
    usage: 3000,
    usage_unit: "kWh",
  });
  const decoded = E.decodeHandoffParams("?" + qs);
  assert.equal(decoded.service, "transport");
  assert.equal(decoded.options.length, 2);
  assert.equal(decoded.options[0].fuel, "gasoline");
  assert.equal(decoded.options[1].equipment, "ev_drivetrain");
  assert.equal(decoded.usageQty, "3000");
});

test("compareOptions computes exact break-even price, purchased ranking, diffs, and total spend", () => {
  const res = C.compareOptions(
    [
      { fuel: "natural_gas", equipment: "boiler", price: 12, unit: "MMBtu_IT", efficiency: 80, efficiencyType: "pct" },
      { fuel: "electricity", equipment: "heat_pump", price: 0.105, unit: "kWh", efficiency: 3, efficiencyType: "cop" },
    ],
    "kWh",
    { quantity: 10000, unit: "kWh" }
  );

  assert.equal(res.ranked[0].equipment, "heat_pump");
  assert.equal(res.rankedPurchased[0].equipment, "boiler");
  close(res.breakEven.price, 0.1535464, 1e-6, "heat pump break-even $/kWh");
  assert.equal(res.breakEven.unit, "kWh");
  close(res.ranked[0].totalDelivered, 350, 1e-9, "HP total cost for 10,000 kWh");
  close(res.ranked[1].totalDelivered, 511.82125, 1e-4, "Boiler total cost for 10,000 kWh");
  close(res.ranked[1].diffDelivered, 0.051182125 - 0.035, 1e-7, "delivered diff");
});

test("equipment.html and energy-costs.html preserve navigation, terminology, units, footer AI prompt, and CSP contracts", () => {
  const eqHtml = fs.readFileSync(path.join(root, "equipment.html"), "utf8");
  const ecHtml = fs.readFileSync(path.join(root, "energy-costs.html"), "utf8");
  const cmpHtml = fs.readFileSync(path.join(root, "compare.html"), "utf8");
  const idxHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");

  assert.match(eqHtml, /<a href="equipment\.html" aria-current="page">Equipment Analysis<\/a>/);
  assert.match(ecHtml, /<a href="equipment\.html">Equipment Analysis<\/a>/);
  assert.match(cmpHtml, /<a href="equipment\.html">Equipment Analysis<\/a>/);
  assert.match(eqHtml, /<title>Equipment Analysis \| Exergy Factor<\/title>/);
  assert.match(ecHtml, /<title>Cost Analysis \| Exergy Factor<\/title>/);

  // Presets removed; expanded end-use services, Energy quantity, Source/Sink temp present
  assert.doesNotMatch(eqHtml, /scenario-pill/);
  assert.doesNotMatch(ecHtml, /scenario-pill/);
  assert.doesNotMatch(ecHtml, /id="usage-qty"/);
  assert.match(eqHtml, /Energy quantity/);
  assert.match(eqHtml, /Source temp/);
  assert.match(eqHtml, /Sink temp/);
  assert.ok(Object.keys(E.SERVICES).length >= 12, "expanded end-use service catalog");

  // Expanded units available in core and pages
  for (const u of ["TWh", "kBtu", "kcal", "ton-hr", "boe", "Quad"]) {
    assert.ok(u in C.MWH_PER_UNIT, "MWH_PER_UNIT includes " + u);
    assert.match(eqHtml, new RegExp('value="' + u + '"'));
    assert.match(ecHtml, new RegExp('value="' + u + '"'));
  }

  // Footer dataset + Copy AI prompt present site-wide
  for (const html of [idxHtml, cmpHtml, eqHtml, ecHtml]) {
    assert.match(html, /data-copy-ai-prompt/);
    assert.match(html, /data-ai-prompt/);
    assert.match(html, /footer-prompt\.js/);
  }

  assert.match(eqHtml, /id="handoff-to-costs"/);
  assert.match(ecHtml, /id="handoff-to-equipment"/);
  assert.match(ecHtml, /id="cost-table"/);
  assert.match(ecHtml, /id="cost-breakeven"/);
  assert.match(ecHtml, /id="add-cost-option"/);
  assert.doesNotMatch(eqHtml, /style="/);
  assert.doesNotMatch(ecHtml, /style="/);
});
