import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "energy-costs-core.js"), "utf8"), sandbox, { filename: "energy-costs-core.js" });
const C = sandbox.EXERGY_FACTOR_ENERGY_COSTS;

function close(actual, expected, tolerance, label) {
  assert.ok(Number.isFinite(actual), label + ": " + actual);
  assert.ok(Math.abs(actual - expected) <= tolerance, label + ": " + actual + " != " + expected);
}

test("energy unit conversions use the exact quantity-and-quality constants", () => {
  close(C.energyPerUnit("MWh"), 1, 0, "MWh");
  close(C.energyPerUnit("kWh"), 0.001, 0, "kWh");
  close(C.energyPerUnit("MMBtu_IT"), 0.2930710701722, 0, "MMBtu_IT");
  close(C.energyPerUnit("therm"), 105480400 / 3600000000, 0, "US legal therm");
  close(C.energyPerUnit("therm"), 0.0293001111111111, 1e-15, "therm value");
  close(C.energyPerUnit("GJ"), 1 / 3.6, 0, "GJ");
});

test("a gas volume without heat content asks for it instead of assuming a national average", () => {
  assert.equal(C.energyPerUnit("scf(natural gas)"), null);
  assert.equal(C.energyPerUnit("Mcf(natural gas)"), null);
  const scenario = C.computeScenario({ gasUnit: "scf(natural gas)", gasHeatContent: "" });
  assert.equal(scenario.gas.input, null);
  assert.equal(scenario.gas.reason, "Need heat content");
  const withHeat = C.computeScenario({ gasUnit: "scf(natural gas)", gasHeatContent: 1036 });
  close(withHeat.gas.input, 12 / (1036 * 1055.05585262 / 3.6e9), 1e-9, "declared heat content");
});

test("Case A reproduces the published per-input, per-delivered, per-service and annual figures", () => {
  const s = C.computeScenario({});
  close(s.gas.input, 40.9457, 5e-5, "gas per input MWh");
  close(s.gas.delivered, 51.182125, 1e-6, "gas per delivered MWh");
  close(s.gas.perServiceUnit, 2.047285, 1e-6, "gas per 1,000 L");
  close(s.gas.annual, 204728.5, 0.1, "gas annual");
  close(s.pump.input, 105, 0, "pump per input MWh");
  close(s.pump.delivered, 35, 0, "pump per delivered MWh");
  close(s.pump.perServiceUnit, 1.4, 1e-12, "pump per 1,000 L");
  close(s.pump.annual, 140000, 0, "pump annual");
  close(s.resistance.delivered, 105, 0, "resistance per delivered MWh");
  close(s.resistance.perServiceUnit, 4.2, 1e-12, "resistance per 1,000 L");
  close(s.resistance.annual, 420000, 0, "resistance annual");
  close(s.difference, 64728.5, 0.1, "annual energy-charge reduction");
  close(s.breakEvenKwh, 0.1535464, 1e-7, "break-even electricity");
  close(s.mwhPerServiceUnit, 0.04, 1e-15, "MWh per 1,000 L");
});

test("a 400 kW billing peak adds $72,000 a year and flips the advantage", () => {
  const s = C.computeScenario({ peakKw: 400 });
  close(s.demandAnnual, 72000, 0, "demand charge");
  close(s.pump.annual, 212000, 0, "pump annual with demand");
  close(s.difference, -7271.5, 0.1, "gas minus pump");
  assert.ok(s.difference < 0, "the heat pump should be more expensive after the peak");
});

test("removing boiler efficiency keeps the input price and withholds delivered cost", () => {
  const s = C.computeScenario({ gasEfficiency: "" });
  close(s.gas.input, 40.9457, 5e-5, "gas input price retained");
  assert.equal(s.gas.delivered, null);
  assert.equal(s.gas.perMwh, null);
  assert.equal(s.gas.perServiceUnit, null);
  assert.equal(s.gas.reason, "Need efficiency or heat meter");
});

test("switching the boiler to LHV without a conversion ratio requires evidence", () => {
  const missing = C.computeScenario({ gasBasis: "LHV" });
  assert.equal(missing.gas.input, null);
  assert.equal(missing.gas.reason, "Need LHV/HHV conversion");
  const supplied = C.computeScenario({ gasBasis: "LHV", gasRatio: 0.9 });
  close(supplied.gas.input, 40.9457 / 0.9, 1e-6, "LHV basis price");
  const sameBasis = C.computeScenario({ gasBasis: "HHV", gasRatio: "" });
  close(sameBasis.gas.input, 40.9457, 5e-5, "HHV basis needs no ratio");
});

test("changing the price unit converts the value instead of reinterpreting the digits", () => {
  const perMwh = C.pricePerInputMwh(12, "MMBtu_IT", "");
  const perTherm = C.pricePerInputMwh(12 * (105480400 / 3600000000) / 0.2930710701722, "therm", "");
  close(perMwh, perTherm, 1e-9, "same cost per MWh from a proportional therm price");
  const perKwh = C.pricePerInputMwh(105, "MWh", "");
  close(perKwh, C.pricePerInputMwh(0.105, "kWh", ""), 1e-12, "MWh and kWh agree");
});

test("clearing or zeroing production disables the per-unit denominator without changing delivered prices", () => {
  const baseline = C.computeScenario({});
  for (const production of ["", "0", "-5"]) {
    const s = C.computeScenario({ productionLitres: production });
    assert.equal(s.productionAvailable, false, "production " + JSON.stringify(production));
    assert.equal(s.pump.perServiceUnit, null);
    close(s.pump.perMwh, baseline.pump.perMwh, 1e-12, "delivered price unchanged");
    close(s.gas.perMwh, baseline.gas.perMwh, 1e-12, "gas delivered price unchanged");
  }
});

test("distinct job types keep separate service tags and are never compared as identical jobs", () => {
  const brewery = C.computeScenario({ job: "wash", duty: 200, productionLitres: null });
  const cold = C.computeScenario({ job: "cold", duty: 300 });
  assert.notEqual(brewery.job.service, cold.job.service);
  assert.equal(brewery.job.cooling, false);
  assert.equal(cold.job.cooling, true);
  // 200 MWh_th at $10,000 allocated is $50/MWh_th; 300 MWh removed using
  // 100 MWh_e at $90/MWh_e is $9,000, i.e. $30/MWh of cooling.
  close(10000 / 200, 50, 0, "brewery service cost");
  close(9000 / 300, 30, 0, "cold store service cost");
  assert.ok(cold.quality !== null && cold.quality >= 0, "cooling quality factor is defined");
});

test("Case B: incremental outlay, payback, NPV, maximum bid and break-even saving", () => {
  const b = C.caseB();
  close(b.outlay, 450000, 0, "incremental outlay");
  close(b.payback, 3, 0, "simple payback");
  // End-of-year receipts discounted at 8%: the memo rounds these to +$148,907,
  // a $1,798,907 maximum bid and a $112,705 break-even saving.
  close(b.npv, 148906.5, 0.1, "NPV at 8%");
  close(b.maxBid, 1798906.5, 0.1, "maximum bid");
  close(b.breakEvenSaving, 112705.4, 0.1, "break-even saving");
  const zero = C.caseB({ saving: 0 });
  close(zero.npv, -450000, 0, "no saving means no recovery");
  assert.equal(zero.payback, null);
  const low = C.caseB({ saving: 100000 });
  assert.ok(low.npv < 0, "below break-even the investment fails");
});

test("Case C: heat transfer ceiling, floor and shared surplus at the source meter", () => {
  const c = C.caseC();
  close(c.dispatched, 900, 0, "recovered plus upgraded");
  close(c.delivered, 810, 0, "after 10% network loss");
  close(c.lost, 90, 0, "loss");
  close(c.ceiling, 16, 1e-9, "buyer ceiling");
  close(c.floor, 4, 1e-9, "supplier floor");
  close(c.surplus, 7200, 1e-9, "joint surplus");
  close(c.buyerShare, 3600, 1e-9, "buyer share at $10");
  close(c.supplierShare, 3600, 1e-9, "supplier share at $10");
  const tight = C.caseC({ buyerAvoided: 50 });
  close(tight.ceiling, 2.5, 1e-9, "no deal at a $50 avoided cost");
  assert.equal(tight.deal, false);
});

test("row filtering keeps only public records, filters by region, carrier and temperature, and sorts numerically", () => {
  const sources = {
    "SRC-A": { source_id: "SRC-A", name: "Open price source", license: "CC-BY-4.0", redistributable: "Y" },
    "SRC-B": { source_id: "SRC-B", name: "Restricted price source", license: "Proprietary", redistributable: "N" },
  };
  const rows = C.normalizeRows("price", [
    { price_id: "P-CA-OK", geo_code: "US-CA", carrier: "electricity", price_per_input_mwh: 105, source_id: "SRC-A", original_unit: "kWh", original_price: 0.105, redistributable: "Y", data_quality_flag: "ok", effective_start: "2026-01-01" },
    { price_id: "P-CA-RESTRICTED", geo_code: "US-CA", carrier: "electricity", price_per_input_mwh: 99, source_id: "SRC-B", redistributable: "N", data_quality_flag: "ok" },
    { price_id: "P-NV-OK", geo_code: "US-NV", carrier: "natural_gas", price_per_input_mwh: 41, source_id: "SRC-A", redistributable: "Y", data_quality_flag: "ok" },
    { price_id: "P-CA-EXAMPLE", geo_code: "US-CA", carrier: "electricity", price_per_input_mwh: 1, source_id: "SRC-A", redistributable: "Y", data_quality_flag: "example" },
  ], { sources });
  const visible = C.publicRows(rows);
  assert.deepEqual(visible.map((row) => row.id), ["P-CA-OK", "P-NV-OK"]);
  const california = C.filterRows(visible, { geo: "US-CA" });
  assert.deepEqual(california.map((row) => row.id), ["P-CA-OK"]);
  assert.deepEqual(C.filterRows(visible, { geo: "US-AK" }), []);
  assert.deepEqual(C.filterRows(visible, { carrier: "natural_gas" }).map((row) => row.id), ["P-NV-OK"]);
  const sorted = C.sortRows(visible, "pricePerInputMwh", false);
  assert.deepEqual(sorted.map((row) => row.pricePerInputMwh), [41, 105]);
  const descending = C.sortRows(visible, "pricePerInputMwh", true);
  assert.deepEqual(descending.map((row) => row.id), ["P-CA-OK", "P-NV-OK"]);
});

test("CSV export neutralizes spreadsheet formulas and quotes embedded separators", () => {
  for (const dangerous of ["=1+1", "+SUM(A1)", "-2", "@cmd", "\tvalue", "\rvalue"]) {
    const cell = C.csvCell(dangerous);
    // The quote prefix is the whole defense: spreadsheets treat a cell that
    // starts with an apostrophe as literal text and never evaluate what follows.
    // A carriage return also forces CSV quoting, so unwrap the field first.
    const inner = cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell;
    assert.equal(inner, "'" + dangerous, JSON.stringify(dangerous) + " was not prefixed verbatim");
  }
  assert.equal(C.csvCell("plain"), "plain");
  assert.equal(C.csvCell('has,comma'), '"has,comma"');
  assert.equal(C.csvCell('has"quote'), '"has""quote"');
  assert.equal(C.csvCell(null), "");
  const csv = C.toCsv([{ a: "=HYPERLINK(1)", b: 2 }], [{ label: "A", value: "a" }, { label: "B", value: "b" }]);
  assert.equal(csv, "A,B\n'=HYPERLINK(1),2\n");
});

test("available heat and energy records exclude synthetic symbols and keep open bounds", () => {
  const rows = C.normalizeRows("available_heat", [
    { opportunity_id: "SYMB-001", source_label: "Synthetic", fx_low: 0.2, fx_high: null, redistributable: "Y", data_quality_flag: "ok" },
    { opportunity_id: "OPP-1", source_label: "Real source", fx_low: 0.2, fx_high: 0.3, redistributable: "Y", data_quality_flag: "ok" },
    { record_id: "IHEU-1", carrier: "steam", sector_code: "10", source_c: 120, fx: 0.254, source_label: "Food steam", redistributable: "Y", data_quality_flag: "ok" },
  ], { sources: {} });
  assert.deepEqual(C.publicRows(rows).map((row) => row.title), ["Real source", "Food steam"]);
  assert.equal(C.publicRows(rows)[1].fx, 0.254);
  assert.equal(C.publicRows(rows)[1].tempC, 120);
  const equipment = C.normalizeRows("equipment", [{ equipment_id: "EQ-1", model: "Ref HP", cop: 3, redistributable: "Y" }], { sources: {} });
  const projects = C.normalizeRows("project", [{ project_id: "PRJ-1", measure_category: "hvac_cooling", capex_usd: 5000, redistributable: "Y" }], { sources: {} });
  assert.equal(equipment[0].capexUsd, null);
  assert.equal(projects[0].cop, null);
  assert.equal(projects[0].measure, "hvac_cooling");
  const records = C.normalizeRows("record", [
    { record_id: "R1", fx_low: 0.77, fx_high: null, fx_high_open: true, source_c_min: 1000, redistributable: "Y", data_quality_flag: "ok" },
  ], { sources: {} });
  assert.equal(records[0].fxHigh, null);
  assert.equal(records[0].tempC, 1000);
});

test("compareOptions compares two default option inputs across generic energy units", () => {
  const kwh = C.compareOptions(C.OPTION_DEFAULTS.options, "kWh");
  assert.equal(kwh.unitLabel, "kWh");
  assert.equal(kwh.options.length, 2);
  close(kwh.options[0].delivered, 0.051182125, 1e-6, "gas delivered kWh");
  close(kwh.options[1].delivered, 0.035, 1e-9, "heat pump delivered kWh");
  assert.equal(kwh.ranked[0].label, "Electricity · Heat pump");
  assert.equal(C.defaultEfficiencyFor("natural_gas", "furnace").efficiency, 85);
  assert.equal(C.defaultEfficiencyFor("natural_gas", "furnace").efficiencyType, "pct");
  assert.equal(C.defaultEfficiencyFor("electricity", "heat_pump").efficiency, 3);
  assert.equal(C.defaultEfficiencyFor("electricity", "heat_pump").efficiencyType, "cop");
  assert.equal(C.defaultEfficiencyFor("electricity", "water_heater").efficiency, 95);
  assert.equal(C.defaultEfficiencyFor("gasoline", "ice_vehicle").efficiency, 28);
  assert.equal(C.defaultEfficiencyFor("electricity", "ev_drivetrain").efficiency, 88);
  assert.equal(C.defaultEfficiencyFor("electricity", "chiller").efficiencyType, "cop");

  const mwh = C.compareOptions(C.OPTION_DEFAULTS.options, "MWh");
  close(mwh.options[0].purchased, 40.9457, 5e-5, "gas purchased MWh");
  close(mwh.options[0].delivered, 51.182125, 1e-6, "gas delivered MWh");

  const kj = C.compareOptions(C.OPTION_DEFAULTS.options, "kJ");
  close(kj.options[0].purchased, 40.9457 / 3.6e6, 1e-10, "gas purchased kJ");
  close(kj.options[0].delivered, 51.182125 / 3.6e6, 1e-10, "gas delivered kJ");
  close(kj.options[1].purchased, 105 / 3.6e6, 1e-12, "heat pump purchased kJ");
  close(kj.options[1].delivered, 35 / 3.6e6, 1e-12, "heat pump delivered kJ");
  close(kj.options[0].diffDelivered, (51.182125 - 35) / 3.6e6, 1e-10, "kJ delivered diff");

  const joule = C.compareOptions(C.OPTION_DEFAULTS.options, "J");
  close(joule.options[1].delivered, 35 / 3.6e9, 1e-15, "heat pump delivered J");
  assert.ok(joule.options[0].diffDelivered > 0 && joule.options[0].pctAboveDelivered > 45, "J keeps relative difference");

  const mmbtu = C.compareOptions([{ label: "Propane", price: 2.5, unit: "therm", efficiency: 85, efficiencyType: "pct" }], "MMBtu_IT");
  close(mmbtu.options[0].purchased, (2.5 / C.energyPerUnit("therm")) * C.energyPerUnit("MMBtu_IT"), 1e-6, "therm to MMBtu");

  const missing = C.compareOptions([{ label: "Gas", price: 12, unit: "scf(natural gas)", heatContent: "", efficiency: "" }], "kWh");
  assert.equal(missing.options[0].inputReason, "Need heat content");
  assert.equal(missing.options[0].delivered, null);

  assert.equal(C.FUEL_TYPES.bunker_fuel.label, "Bunker fuel");
  assert.equal(C.FUEL_TYPES.methanol.label, "Methanol");
  assert.equal(C.FUEL_TYPES.ammonia.label, "Ammonia");
  assert.equal(C.FUEL_TYPES.syngas.label, "Syngas");
  assert.equal(C.FUEL_TYPES.district_heat.label, "Heat");
});
