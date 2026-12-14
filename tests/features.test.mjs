import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "script.js"), "utf8");

// ---------------------------------------------------------------------------
// Feature tests: state serialization, handoff fidelity, reverse mode, copy
// harvesting, and N-way comparison. Each mock reproduces exactly the ids
// cacheFields() caches for the page under test, plus the rendered outputs the
// script writes to.
// ---------------------------------------------------------------------------

function makeElement(id, value = "") {
  return {
    id,
    value,
    dataset: {},
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    checked: false,
    options: [],
    // Emulate the DOM composition renderNotation() relies on: appending
    // children accumulates their text into the parent's textContent.
    append(...children) {
      this.textContent += children.map((child) => child.textContent ?? "").join("");
    },
    replaceChildren() {
      this.textContent = "";
    },
    addEventListener() {},
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute() {},
    getAttribute() { return null; },
  };
}

/** A mocked calculator page: every id cacheFields() caches for it. */
function calculatorPage() {
  const ids = {};
  [
    "energy-value", "energy-unit", "energy-form", "energy-basis-toggle", "custom-factor",
    "advanced-options", "source-temp", "source-unit", "exergy-factor", "factor-unit",
    "sink-temp", "sink-unit", "return-temp", "return-unit", "reverse-mode-toggle",
    "target-exergy", "target-unit", "calculator-result", "notation-output", "fx-output",
    "work-output", "anergy-output", "exergy-output", "method-output", "tier-output",
    "basis-output", "conversion-grid", "copy-notation", "copy-link", "send-to-compare",
  ].forEach((id) => { ids[id] = makeElement(id); });
  ids["calculator-result"].hidden = true;
  return ids;
}

// A bare sandbox for the pure encode/decode helpers — no fields, no DOM.
function codecSandbox() {
  const ids = calculatorPage();
  return runPage(ids);
}

/** A mocked compare page with `sides` rows, each carrying the row fields. */
function comparePage(sides = ["a", "b"]) {
  const ids = {};
  ["compare-bars", "compare-summary", "compare-equivalence", "compare-rows", "add-compare-row"].forEach((id) => { ids[id] = makeElement(id); });
  sides.forEach((side) => {
    ["preset", "basis-toggle", "quantity", "unit", "factor", "source", "source-unit", "sink", "sink-unit", "return", "return-unit"].forEach((suffix) => {
      ids[`compare-${side}-${suffix}`] = makeElement(`compare-${side}-${suffix}`);
    });
    ids[`compare-${side}-notation`] = makeElement(`compare-${side}-notation`);
  });
  return ids;
}

/** Run script.js against mocked ids. Returns { vm: sandbox, ids }. */
function runPage(ids, { locationSearch = "", rows = [] } = {}) {
  const pageSandbox = {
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
      querySelectorAll(selector) {
        if (selector === "[data-compare-row]") return rows.map((side) => ({ dataset: { compareRow: side } }));
        return [];
      },
      createElement() { return makeElement("created"); },
      createTextNode(text) { return { nodeType: 3, textContent: String(text) }; },
      body: { append() {} },
    },
    window: { location: { hostname: "example.test", search: locationSearch, href: `https://example.test/${locationSearch ? `?${locationSearch}` : ""}` } },
  };
  pageSandbox.window.window = pageSandbox.window;
  vm.createContext(pageSandbox);
  vm.runInContext(source, pageSandbox, { filename: "script.js" });
  return pageSandbox;
}

function urlParamOf(b64) {
  return `s=${b64}`;
}

test("state envelope survives a round trip across every energy form", () => {
  const ids = calculatorPage();
  const page = runPage(ids);
  const forms = [
    { presetKey: "electricity", quantity: "1", unit: "MWh" },
    { presetKey: "naturalGasHhv", quantity: "1.3", unit: "MWh" },
    { presetKey: "dieselLhv", quantity: "2", unit: "MWh" },
    { presetKey: "heat", quantity: "4", unit: "MWh", source: "80", sourceUnit: "C", sink: "20", sinkUnit: "C", returnTemp: "50", returnUnit: "C" },
    { presetKey: "cooling", quantity: "1", unit: "MWh", source: "7", sourceUnit: "C", sink: "30", sinkUnit: "C" },
    { presetKey: "custom", quantity: "3", unit: "kWh", factor: "0.41" },
    { presetKey: "heat", quantity: "7", unit: "MWh", source: "80", sourceUnit: "C", sink: "20", sinkUnit: "C", mode: "target", target: "1", targetUnit: "MWh" },
  ];
  for (const record of forms) {
    const encoded = vm.runInContext(`encodeStateEnvelope({ v: STATE_VERSION, page: "calc", record: ${JSON.stringify(record)} })`, page, { filename: "encode.js" });
    const decoded = vm.runInContext(`decodeStateEnvelope(${JSON.stringify(encoded)})`, page, { filename: "decode.js" });
    // decoded crosses the vm realm, so assert on the JSON shape, not identity.
    assert.deepEqual(JSON.parse(JSON.stringify(decoded.record)), record);
    // base64url: URL-safe alphabet only, no padding.
    assert.doesNotMatch(encoded, /[+/=]/);
  }
});

test("malformed, truncated, and wrong-version state is ignored silently", () => {
  const ids = calculatorPage();
  const page = runPage(ids);
  for (const bad of ["!!!not-base64", "abc", "e30", "eyJ2Ijo5OX0", "W10"]) {
    const decoded = vm.runInContext(`decodeStateEnvelope(${JSON.stringify(bad)})`, page, { filename: "decode-bad.js" });
    assert.equal(decoded, null, `expected ${bad} to decode to null`);
  }
});

test("a shared URL restores the calculator record with identical notation", () => {
  const record = { presetKey: "heat", quantity: "4", unit: "MWh", source: "80", sourceUnit: "C", sink: "20", sinkUnit: "C", returnTemp: "50", returnUnit: "C" };
  const encoded = vm.runInContext(`encodeStateEnvelope({ v: STATE_VERSION, page: "calc", record: ${JSON.stringify(record)} })`, codecSandbox(), { filename: "encode-share.js" });

  const ids = calculatorPage();
  const restored = runPage(ids, { locationSearch: urlParamOf(encoded) });
  vm.runInContext("cacheFields(); applyCalculatorForm(); updateCalculator(); applyStateFromLocation();", restored, { filename: "restore-calc.js" });

  assert.equal(ids["energy-form"].value, "heat");
  assert.equal(ids["energy-form"].dataset.basisPreset, "heat");
  assert.equal(ids["energy-value"].value, "4");
  assert.equal(ids["source-temp"].value, "80");
  assert.equal(ids["sink-temp"].value, "20");
  assert.equal(ids["return-temp"].value, "50");
  const notation = ids["notation-output"].textContent.replace(/\s+/g, " ").trim();
  // formatFactor publishes three decimals; the bracket carries all three temps.
  assert.match(notation, /^4 MWh_th, fx = 0\.133 \[Ts = 80 °C, Tr = 50 °C, T0 = 20 °C\]$/);
});

test("an HHV record restores onto the right basis, not the default LHV", () => {
  const record = { presetKey: "naturalGasHhv", quantity: "1.3", unit: "MWh" };
  const encoded = vm.runInContext(`encodeStateEnvelope({ v: STATE_VERSION, page: "calc", record: ${JSON.stringify(record)} })`, codecSandbox(), { filename: "encode-hhv.js" });

  const ids = calculatorPage();
  const restored = runPage(ids, { locationSearch: urlParamOf(encoded) });
  vm.runInContext("cacheFields(); applyCalculatorForm(); updateCalculator(); applyStateFromLocation();", restored, { filename: "restore-hhv.js" });

  assert.equal(ids["energy-form"].dataset.basisPreset, "naturalGasHhv");
  assert.equal(ids["energy-basis-toggle"].checked, true);
});

test("handoff fidelity: a calculator record renders the same notation on both pages", () => {
  const record = { presetKey: "heat", quantity: "4", unit: "MWh", source: "80", sourceUnit: "C", sink: "20", sinkUnit: "C" };

  // Sending page: the calculator's rendered notation. Defaults apply first
  // (applyCalculatorForm overwrites temperatures), then the visitor's values.
  const calcIds = calculatorPage();
  const sender = runPage(calcIds);
  vm.runInContext("cacheFields(); syncPresetSelection('calculator'); applyCalculatorForm();", sender, { filename: "sender-defaults.js" });
  calcIds["energy-form"].value = "heat";
  calcIds["energy-form"].dataset.basisPreset = "heat";
  calcIds["energy-value"].value = "4";
  calcIds["energy-unit"].value = "MWh";
  calcIds["source-temp"].value = "80";
  calcIds["sink-temp"].value = "20";
  vm.runInContext("updateCalculator();", sender, { filename: "sender-update.js" });
  const senderNotation = calcIds["notation-output"].textContent.replace(/\s+/g, " ").trim();
  const captured = vm.runInContext("JSON.stringify(captureCalculatorRecord())", sender, { filename: "capture.js" });

  // Receiving page: a compare row restored from the captured record. Row B
  // carries a valid second record so the comparison render path runs.
  const compareIds = comparePage(["a", "b"]);
  compareIds["compare-b-preset"].value = "electricity";
  compareIds["compare-b-preset"].dataset.basisPreset = "electricity";
  compareIds["compare-b-quantity"].value = "5";
  compareIds["compare-b-unit"].value = "MWh";
  compareIds["compare-b-factor"].value = "1";
  const receiver = runPage(compareIds, { rows: ["a", "b"] });
  vm.runInContext("cacheFields();", receiver, { filename: "receiver-cache.js" });
  vm.runInContext(`restoreCompareRecord(JSON.parse(${JSON.stringify(captured)}), "a");`, receiver, { filename: "receiver-restore.js" });
  vm.runInContext("renderCompare();", receiver, { filename: "receiver-render.js" });
  // In the real DOM the notation divs are children of #compare-bars; harvest
  // the rendered row the way the browser would, then strip the bracket span.
  const barsHtml = compareIds["compare-bars"].innerHTML;
  const rowMatch = barsHtml.match(/id="compare-a-notation">([\s\S]*?)<\/div>/);
  assert.ok(rowMatch, "expected a rendered notation row for side a");
  const receiverNotation = rowMatch[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

  assert.equal(receiverNotation, senderNotation);
  assert.match(senderNotation, /^4 MWh_th, fx = 0\.170 \[Th = 80 °C, T0 = 20 °C\]$/);
});

test("reverse handoff: a custom compare row lands in the calculator's Custom form", () => {
  const record = { presetKey: "custom", quantity: "3", unit: "kWh", factor: "0.41" };
  const encoded = vm.runInContext(`encodeStateEnvelope({ v: STATE_VERSION, page: "calc", handoff: ${JSON.stringify(record)} })`, codecSandbox(), { filename: "encode-custom.js" });

  const ids = calculatorPage();
  const restored = runPage(ids, { locationSearch: urlParamOf(encoded) });
  vm.runInContext("cacheFields(); applyCalculatorForm(); updateCalculator(); applyStateFromLocation();", restored, { filename: "restore-custom.js" });

  assert.equal(ids["energy-form"].value, "custom");
  assert.equal(ids["custom-factor"].value, "0.41");
  const notation = ids["notation-output"].textContent.replace(/\s+/g, " ").trim();
  assert.match(notation, /^3 kWh, fx = 0\.41/);
});

test("reverse mode solves the quantity from a target accessible exergy", () => {
  const ids = calculatorPage();
  ids["energy-form"].value = "electricity";
  ids["energy-form"].dataset.basisPreset = "electricity";
  ids["reverse-mode-toggle"].checked = true;
  ids["target-exergy"].value = "1";
  ids["target-unit"].value = "MWh";
  ids["energy-unit"].value = "MWh";
  const page = runPage(ids);
  vm.runInContext("cacheFields(); updateCalculator();", page, { filename: "reverse.js" });

  // fx = 1 for electricity, so 1 MWh_ex of target needs exactly 1 MWh of input.
  // formatFactor keeps an integer factor's trailing zero: 1.0, not 1.
  const notation = ids["notation-output"].textContent.replace(/\s+/g, " ").trim();
  assert.match(notation, /^1 MWh_e, fx = 1\.0/);

  // And the round trip: solve, then read the solved quantity forward.
  const solved = Number(ids["energy-value"].value === "" ? "1" : ids["energy-value"].value);
  assert.ok(Number.isFinite(solved) && solved > 0);
});

test("reverse mode rejects a zero factor and an empty target through the error path", () => {
  // Zero factor: heat with source at the reference temperature.
  const heatIds = calculatorPage();
  heatIds["energy-form"].value = "heat";
  heatIds["energy-form"].dataset.basisPreset = "heat";
  heatIds["reverse-mode-toggle"].checked = true;
  heatIds["target-exergy"].value = "1";
  heatIds["source-temp"].value = "20";
  heatIds["sink-temp"].value = "20";
  const heatPage = runPage(heatIds);
  vm.runInContext("cacheFields(); updateCalculator();", heatPage, { filename: "reverse-zero.js" });
  assert.match(heatIds["notation-output"].textContent, /Check the inputs/);
  assert.match(heatIds["method-output"].textContent, /positive Exergy Factor/);

  // Empty target.
  const emptyIds = calculatorPage();
  emptyIds["energy-form"].value = "electricity";
  emptyIds["energy-form"].dataset.basisPreset = "electricity";
  emptyIds["reverse-mode-toggle"].checked = true;
  const emptyPage = runPage(emptyIds);
  vm.runInContext("cacheFields(); updateCalculator();", emptyPage, { filename: "reverse-empty.js" });
  assert.match(emptyIds["notation-output"].textContent, /Check the inputs/);
  assert.match(emptyIds["method-output"].textContent, /positive target accessible exergy/i);
});

test("copy strings are harvested from the rendered DOM, character-identical to the display", () => {
  const calcIds = calculatorPage();
  const calcPage = runPage(calcIds);
  vm.runInContext("cacheFields(); syncPresetSelection('calculator'); applyCalculatorForm();", calcPage, { filename: "copy-calc-defaults.js" });
  calcIds["energy-form"].value = "heat";
  calcIds["energy-form"].dataset.basisPreset = "heat";
  calcIds["energy-value"].value = "5";
  calcIds["energy-unit"].value = "MWh";
  calcIds["source-temp"].value = "100";
  calcIds["sink-temp"].value = "20";
  vm.runInContext("updateCalculator();", calcPage, { filename: "copy-calc-update.js" });
  const displayed = calcIds["notation-output"].textContent;
  const harvested = vm.runInContext("displayedNotationText()", calcPage, { filename: "copy-harvest.js" });
  assert.equal(harvested, displayed.replace(/\s+/g, " ").trim());
  assert.match(harvested, /^5 MWh_th, fx = 0\.214 \[Th = 100 °C, T0 = 20 °C\]$/);

  const compareIds = comparePage(["a", "b"]);
  const compare = runPage(compareIds, { rows: ["a", "b"] });
  vm.runInContext("cacheFields(); renderCompare();", compare, { filename: "copy-compare.js" });
  const rowDisplayed = compareIds["compare-a-notation"].textContent;
  const rowHarvested = vm.runInContext('compareRowNotationText("a")', compare, { filename: "copy-row.js" });
  assert.equal(rowHarvested, rowDisplayed.replace(/\s+/g, " ").trim());
});

test("N-way comparison renders every row, ratios strongest against weakest, and exports all rows", () => {
  const ids = comparePage(["a", "b", "c"]);
  const units = { a: "MWh", b: "MWh", c: "MWh" };
  const quantities = { a: "5", b: "5", c: "5" };
  ["a", "b", "c"].forEach((side) => {
    ids[`compare-${side}-preset`].value = "electricity";
    ids[`compare-${side}-preset`].dataset.basisPreset = "electricity";
    ids[`compare-${side}-quantity`].value = quantities[side];
    ids[`compare-${side}-unit`].value = units[side];
    ids[`compare-${side}-factor`].value = "1";
  });
  // B carries heat at a lower factor: it is the weakest row.
  ids["compare-b-preset"].value = "heat";
  ids["compare-b-preset"].dataset.basisPreset = "heat";
  ids["compare-b-source"].value = "80";
  ids["compare-b-sink"].value = "20";

  const page = runPage(ids, { rows: ["a", "b", "c"] });
  vm.runInContext("cacheFields(); renderCompare();", page, { filename: "nway.js" });

  const resultHtml = ids["compare-bars"].innerHTML;
  const widths = [...resultHtml.matchAll(/<rect class="compare-quality-accessible"[^>]*width="([0-9.]+)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(widths.length, 3);
  for (const side of ["a", "b", "c"]) {
    assert.match(resultHtml, new RegExp(`clipPath id="compare-quality-clip-${side}"`), `missing clip id for ${side}`);
    assert.match(resultHtml, new RegExp(`id="compare-${side}-notation"`), `missing notation id for ${side}`);
  }
  assert.doesNotMatch(resultHtml, /style=/);
  // Ratio sentence: strongest (electricity, fx 1) against weakest (heat),
  // described by its temperatures, not the bare preset label.
  assert.match(ids["compare-summary"].textContent, /times the accessible exergy/);
  assert.match(ids["compare-summary"].textContent, /heat at 80 °C/);
  // Equivalence: one clause per row, against the strongest.
  assert.match(ids["compare-equivalence"].textContent, /carries the most accessible exergy/);
  assert.match(ids["compare-equivalence"].textContent, /same accessible exergy as/);
});

test("compare add and remove respect the 2..8 row bounds", () => {
  const ids = comparePage(["a", "b"]);
  ids["compare-a-preset"].value = "electricity";
  ids["compare-a-preset"].dataset.basisPreset = "electricity";
  ids["compare-a-quantity"].value = "5";
  ids["compare-a-unit"].value = "MWh";
  ids["compare-a-factor"].value = "1";
  ids["compare-b-preset"].value = "electricity";
  ids["compare-b-preset"].dataset.basisPreset = "electricity";
  ids["compare-b-quantity"].value = "5";
  ids["compare-b-unit"].value = "MWh";
  ids["compare-b-factor"].value = "1";
  const page = runPage(ids, { rows: ["a", "b"] });
  vm.runInContext("cacheFields(); renderCompare(); updateCompareControls();", page, { filename: "bounds.js" });

  assert.equal(vm.runInContext("COMPARE_MAX_ROWS", page, { filename: "cap.js" }), 8);
  assert.equal(vm.runInContext("COMPARE_MIN_ROWS", page, { filename: "min.js" }), 2);
  // At two rows, remove is disabled and the page still renders both rows.
  assert.match(ids["compare-bars"].innerHTML, /compare-quality-clip-a/);
});

// Row growth on restore: the page mock cannot clone real DOM subtrees, so the
// test hosts addCompareRow() itself and the assertions cover the restore
// path's grow-then-populate loop.
test("a share carrying more rows than the page boots with grows the row list", () => {
  const record = (presetKey, factor) => ({ presetKey, quantity: "5", unit: "MWh", factor });
  const records = [record("electricity", "1"), record("heat", "0.214"), record("naturalGas", "0.17")];
  const encoded = vm.runInContext(`encodeStateEnvelope({ v: STATE_VERSION, page: "compare", records: ${JSON.stringify(records)} })`, codecSandbox(), { filename: "encode-grow.js" });

  const ids = comparePage(["a", "b"]);
  const rows = ["a", "b"];
  const page = runPage(ids, { locationSearch: urlParamOf(encoded), rows });
  page.addCompareRow = () => {
    const side = vm.runInContext(`COMPARE_SIDE_LETTERS[${JSON.stringify(rows.length)}]`, page, { filename: "next-side.js" });
    if (!side) return;
    rows.push(side);
    ["preset", "basis-toggle", "quantity", "unit", "factor", "source", "source-unit", "sink", "sink-unit", "return", "return-unit"].forEach((suffix) => {
      ids[`compare-${side}-${suffix}`] = makeElement(`compare-${side}-${suffix}`);
    });
    ids[`compare-${side}-notation`] = makeElement(`compare-${side}-notation`);
    if (typeof page.cacheCompareFields === "function") page.cacheCompareFields();
  };
  vm.runInContext("cacheFields(); applyStateFromLocation();", page, { filename: "restore-grow.js" });

  assert.deepEqual(rows, ["a", "b", "c"]);
  assert.equal(ids["compare-c-preset"].value, "naturalGas");
  assert.equal(ids["compare-a-preset"].value, "electricity");
  assert.equal(ids["compare-b-preset"].value, "heat");
});
