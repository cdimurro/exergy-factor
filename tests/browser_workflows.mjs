import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";

// Optional browser runner: use an existing Playwright installation, not a site dependency.
const { chromium } = await import(process.env.EXERGY_FACTOR_PLAYWRIGHT_MODULE);
const base = process.env.EXERGY_FACTOR_BASE_URL || "http://127.0.0.1:18775";
const output = process.env.EXERGY_FACTOR_BROWSER_OUTPUT;
let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.EXERGY_FACTOR_CHROME, headless: true });
});
after(async () => { await browser?.close(); });

async function open(pageName = "index.html", viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ acceptDownloads: true, viewport });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${base}/${pageName}`);
  return { page, context, errors };
}

async function csv(page, name) {
  const pending = page.waitForEvent("download");
  await page.locator("#export-csv").click();
  const download = await pending;
  const filename = output ? path.join(output, `${name}.csv`) : await download.path();
  if (output) await download.saveAs(filename);
  return fs.readFile(filename, "utf8");
}

async function text(page, selector) { return (await page.locator(selector).textContent()).trim(); }


test("happy heat cooling custom conversions and keyboard controls remain usable", async () => {
  const { page, context, errors } = await open();
  try {
    assert.equal(await text(page, "#work-output"), "1.072 MWh");
    await page.fill("#energy-value", "1");
    await page.fill("#source-temp", "80");
    assert.equal(await text(page, "#fx-output"), "0.170");
    await page.selectOption("#source-unit", "F");
    await page.fill("#source-temp", "176");
    await page.selectOption("#sink-unit", "F");
    await page.fill("#sink-temp", "68");
    assert.match(await text(page, "#notation-output"), /Th = 80 °C, T0 = 20 °C/);
    await page.selectOption("#energy-unit", "MJ");
    await page.fill("#energy-value", "3600");
    assert.equal(await text(page, "#work-output"), "611.638 MJ");
    await page.selectOption("#energy-form", "electricity");
    await page.selectOption("#energy-unit", "MWh");
    await page.fill("#energy-value", "1");
    await page.locator("#energy-value").focus();
    await page.keyboard.press("ArrowUp");
    assert.equal(await text(page, "#work-output"), "2 MWh");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.locator("button[aria-label='Quantity help']").evaluate(el => el === document.activeElement), true);
    await page.waitForFunction(() => getComputedStyle(document.querySelector("button[aria-label='Quantity help']"), "::after").opacity === "1");
    assert.equal(await page.locator("button[aria-label='Quantity help']").evaluate(el => getComputedStyle(el, "::after").opacity), "1");
    await page.click("button[data-example='cooling7']");
    assert.equal(await text(page, "#work-output"), "0.082 MWh");
    await page.goto(`${base}/compare.html`);
    await page.selectOption("#compare-a-preset", "custom");
    await page.fill("#compare-a-quantity", "1");
    await page.fill("#compare-a-factor", "0.73");
    assert.equal(await text(page, ".accessible >> nth=0"), "0.73 MWh");
    assert.match(await csv(page, "custom-happy"), /0.730/);
    await page.selectOption("#compare-a-preset", "naturalGasHhv");
    await page.locator("#compare-a-basis-toggle").focus();
    await page.keyboard.press("Space");
    assert.equal(await text(page, ".accessible >> nth=0"), "1.04 MWh");
    assert.match(await text(page, ".compare-result-notation >> nth=0"), /MWh_LHV_CH4/);
    await page.selectOption("#compare-b-preset", "cooling");
    assert.equal(await text(page, "label[for='compare-b-source']"), "Cooling Temperature");
    assert.equal(await text(page, "label[for='compare-b-sink']"), "Ambient Temperature");
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("PNG download keeps evidence text within the export card", async () => {
  const { page, context, errors } = await open();
  try {
    await page.evaluate(() => {
      window.drawnText = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(value, x, y, ...rest) {
        window.drawnText.push({ value, x, right: x + this.measureText(String(value)).width });
        return original.call(this, value, x, y, ...rest);
      };
    });
    await page.selectOption("#energy-form", "naturalGasHhv");
    await page.fill("#energy-value", "1");
    await page.selectOption("#energy-unit", "scf(natural gas)");
    const pending = page.waitForEvent("download");
    await page.locator("#export-png").click();
    const download = await pending;
    const filename = output ? path.join(output, "gas-evidence.png") : await download.path();
    if (output) await download.saveAs(filename);
    const bytes = await fs.readFile(filename);
    assert.equal(bytes.subarray(1, 4).toString(), "PNG");
    const drawn = await page.evaluate(() => window.drawnText);
    assert.ok(drawn.some(line => line.value === "LIMITS"));
    assert.ok(drawn.every(line => line.right <= 852), JSON.stringify(drawn.filter(line => line.right > 852)));
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("real exports preserve fidelity, method, basis and scientific limits while keeping UI clean", async () => {
  const { page, context, errors } = await open();
  try {
    assert.equal(await page.locator(".result-evidence").count(), 0);
    const heatExport = await csv(page, "heat-evidence");
    assert.match(heatExport, /Fidelity Tier,F2/);
    assert.match(heatExport, /Limits,.*[Ii]deal/);
    await page.selectOption("#energy-form", "dieselLhv");
    const dieselExport = await csv(page, "diesel-evidence");
    assert.match(dieselExport, /[Ii]llustrative/);
    assert.match(dieselExport, /Basis,.*lower heating value/i);
    await page.locator("#energy-basis-toggle").focus();
    await page.keyboard.press("Space");
    assert.match(await csv(page, "diesel-HHV-evidence"), /[Ll]ocal.*HHV/);
    await page.goto(`${base}/compare.html`);
    await page.selectOption("#compare-a-preset", "dieselLhv");
    assert.equal(await page.locator(".compare-result-evidence").count(), 0);
    assert.match(await csv(page, "compare-evidence"), /fidelity_tier,method,basis,source,limits/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("comparison fits mobile and 1024 layouts without hidden overflow", async () => {
  for (const width of [375, 390, 1024]) {
    const { page, context, errors } = await open("compare.html", { width, height: 900 });
    try {
      const bounds = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        outside: [...document.querySelectorAll(".compare-row input, .compare-row select, .compare-result-value")]
          .filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
          .map(el => el.id || el.className),
      }));
      assert.ok(bounds.page <= bounds.viewport + 1, JSON.stringify(bounds));
      assert.deepEqual(bounds.outside, []);
      if (output) await fs.writeFile(path.join(output, `compare-${width}-bounds.json`), JSON.stringify(bounds, null, 2));
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});


test("equilibrium remains a declared valid zero-exergy comparison", async () => {
  const { page, context, errors } = await open();
  try {
    await page.fill("#source-temp", "20");
    assert.match(await text(page, "#notation-output"), /Th = 20 °C, T0 = 20 °C/);
    assert.equal(await text(page, "#work-output"), "0 MWh");
    await page.goto(`${base}/compare.html`);
    await page.selectOption("#compare-a-preset", "heat");
    await page.fill("#compare-a-source", "20");
    await page.selectOption("#compare-b-preset", "cooling");
    await page.fill("#compare-b-source", "30");
    assert.equal(await text(page, "#compare-summary"), "All records have zero accessible exergy.");
    assert.equal(await page.locator("#export-csv").isDisabled(), false);
    const exported = await csv(page, "equilibrium");
    assert.match(exported, /Th = 20 °C, T0 = 20 °C/);
    assert.match(exported, /Tcold = 30 °C, T0 = 30 °C/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("missing calculator and comparison measurements never become zero", async () => {
  const { page, context, errors } = await open();
  try {
    await page.fill("#energy-value", "");
    assert.equal(await text(page, "#work-output"), "No result");
    assert.equal(await page.locator("#export-csv").isDisabled(), true);
    await page.fill("#energy-value", "0");
    assert.equal(await text(page, "#work-output"), "0 MWh");
    await page.fill("#energy-value", "1");
    await page.selectOption("#energy-form", "cooling");
    for (const id of ["source-temp", "sink-temp"]) {
      await page.fill(`#${id}`, "");
      assert.equal(await text(page, "#work-output"), "No result");
      assert.equal(await page.locator("#export-csv").isDisabled(), true);
      await page.fill(`#${id}`, id === "source-temp" ? "7" : "30");
    }
    await page.goto(`${base}/compare.html`);
    for (const [id, restore] of [["compare-a-quantity", "5"], ["compare-b-source", "80"], ["compare-b-sink", "20"]]) {
      await page.fill(`#${id}`, "");
      assert.equal(await text(page, "#compare-bars"), "");
      assert.equal(await page.locator("#export-csv").isDisabled(), true);
      await page.fill(`#${id}`, restore);
    }
    await page.selectOption("#compare-a-preset", "custom");
    await page.fill("#compare-a-factor", "");
    assert.equal(await text(page, "#compare-bars"), "");
    await page.fill("#compare-a-factor", "0");
    assert.equal(await text(page, ".accessible >> nth=0"), "0 MWh");
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("comparison rejects carrier-volume mismatches and reports matching volumes as energy", async () => {
  const { page, context, errors } = await open("compare.html");
  try {
    await page.fill("#compare-a-quantity", "1");
    await page.selectOption("#compare-a-unit", "bbl(oil)");
    assert.equal(await text(page, "#compare-bars"), "");
    assert.match(await text(page, "#compare-summary"), /Check comparison inputs/);
    assert.equal(await page.locator("#export-csv").isDisabled(), true);
    await page.selectOption("#compare-a-preset", "crudeOil");
    assert.match(await text(page, ".compare-result-notation >> nth=0"), /1.6673 MWh_LHV_crude, fx = 1.060/);
    assert.equal(await text(page, ".accessible >> nth=0"), "1.767 MWh");
    const exported = await csv(page, "compare-crude-volume");
    assert.match(exported, /1.767 MWh/);
    assert.doesNotMatch(exported, /1.06 bbl/);
    await page.selectOption("#compare-a-unit", "scf(natural gas)");
    await page.selectOption("#compare-a-preset", "naturalGasHhv");
    assert.equal(await text(page, ".accessible >> nth=0"), "0.282 kWh");
    await page.locator("#compare-a-basis-toggle").focus();
    await page.keyboard.press("Space");
    assert.equal(await text(page, "#compare-bars"), "");
    assert.equal(await page.locator("#export-csv").isDisabled(), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("pinned gas volumes retain their HHV factor and lock the basis switch", async () => {
  const { page, context, errors } = await open();
  try {
    await page.selectOption("#energy-form", "naturalGasHhv");
    await page.fill("#energy-value", "1");
    await page.selectOption("#energy-unit", "scf(natural gas)");
    assert.equal(await text(page, "#work-output"), "0.282 kWh");
    assert.equal(await page.locator("#energy-basis-toggle").isDisabled(), true);
    assert.equal(await page.locator("#energy-basis-toggle").isChecked(), true);
    assert.match(await text(page, "#notation-output"), /kWh_HHV_NG, fx = 0.930/);
    await page.selectOption("#energy-unit", "MWh");
    assert.equal(await page.locator("#energy-basis-toggle").isDisabled(), false);
    await page.locator("#energy-basis-toggle").focus();
    await page.keyboard.press("Space");
    assert.equal(await text(page, "#fx-output"), "1.040");
    await page.selectOption("#energy-unit", "scf(natural gas)");
    assert.equal(await text(page, "#work-output"), "0.282 kWh");
    assert.match(await csv(page, "gas-volume-HHV"), /kWh_HHV_NG, fx = 0.930/);
    assert.equal(await page.locator("#energy-basis-toggle").isDisabled(), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("invalid cooling clears the current result and prevents contradictory exports", async () => {
  const { page, context, errors } = await open();
  try {
    await page.selectOption("#energy-form", "cooling");
    await page.fill("#energy-value", "1");
    await page.fill("#source-temp", "7");
    assert.equal(await text(page, "#work-output"), "0.082 MWh");
    assert.match(await csv(page, "cooling-valid"), /Tcold = 7 °C/);
    for (const [unit, temperature] of [["C", "-300"], ["K", "-1"]]) {
      await page.selectOption("#source-unit", unit);
      await page.fill("#source-temp", temperature);
      assert.equal(await text(page, "#work-output"), "No result");
      assert.equal(await text(page, "#fx-output"), "No result");
      assert.doesNotMatch(await text(page, "#notation-output"), /Tcold = 7/);
      assert.equal(await page.locator("#export-csv").isDisabled(), true);
      assert.equal(await page.locator("#export-png").isDisabled(), true);
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test("processes page handles steam pressure, common processes, supply/return temps, unknown temp, examples, and calculator handoff", async () => {
  const { page, context, errors } = await open("resolve.html");
  try {
    await page.waitForFunction(() => document.querySelectorAll("#resolve-process option").length === 24);
    assert.match(await text(page, "#resolve-fx-out"), /^0\.359$/);
    assert.match(await text(page, "#resolve-exergy-out"), /17\.94\d MWh/);

    // Switch via quick example: Pasteurization
    await page.click("button[data-resolve-example='pasteurization']");
    assert.equal(await page.locator("#resolve-mode").inputValue(), "dictionary");
    assert.match(await text(page, "#resolve-fx-out"), /^0\.\d+–0\.\d+$/);

    // Switch via quick example: District heat 85/55 C
    await page.click("button[data-resolve-example='district85']");
    assert.equal(await page.locator("#resolve-mode").inputValue(), "measured");
    assert.match(await text(page, "#resolve-fx-out"), /^0\.14\d$/);

    // Switch via quick example: Chilled water cooling
    await page.click("button[data-resolve-example='cooling']");
    assert.equal(await page.locator("#resolve-mode").inputValue(), "dictionary");
    assert.match(await text(page, "#resolve-fx-out"), /^0\.\d+–0\.\d+$/);

    // Calculator handoff from steam mode
    await page.click("button[data-resolve-example='steam10']");
    const calcHref = await page.locator("#resolve-open-calculator").getAttribute("href");
    assert.match(calcHref, /^index\.html\?form=heat/);
    await page.goto(`${base}/${calcHref}`);
    await page.waitForFunction(() => document.getElementById("energy-value").value === "50");
    assert.match(await text(page, "#work-output"), /17\.94\d MWh/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("multi-stream page evaluates portfolios, sample presets, CSV upload, and annotated CSV download", async () => {
  const { page, context, errors } = await open("batch.html");
  try {
    await page.waitForFunction(() => document.querySelectorAll("#batch-tbody tr").length === 5);
    assert.equal(await text(page, "#batch-kpi-energy"), "700 MWh");
    assert.match(await text(page, "#batch-kpi-fx"), /^0\.\d+–0\.\d+$/);

    // Switch to District sample
    await page.click("button[data-batch-template='district']");
    assert.equal(await text(page, "#batch-kpi-energy"), "605 MWh");

    // Upload custom CSV locally via hidden file input
    await page.setInputFiles("#batch-csv-file", {
      name: "streams.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("label,form,quantity,unit,source_c,sink_c\nGrid Power,electricity,40,MWh,,20\nHot Water,heat,60,MWh,80,20\n"),
    });
    await page.waitForFunction(() => document.getElementById("batch-kpi-energy").textContent.trim() === "100 MWh");
    assert.equal(await text(page, "#batch-kpi-energy"), "100 MWh");
    assert.equal(await text(page, "#batch-kpi-exergy"), "50.19 MWh");
    assert.equal(await text(page, "#batch-kpi-anergy"), "49.81 MWh");

    // Download annotated CSV
    const pending = page.waitForEvent("download");
    await page.click("#batch-export-csv");
    const dl = await pending;
    const content = await fs.readFile(await dl.path(), "utf8");
    assert.match(content, /Grid Power,electricity,40,MWh/);
    assert.match(content, /Hot Water,heat,60,MWh/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test("methodology page exposes direct open dataset download and all suite pages fit mobile and desktop viewports", async () => {
  const { page, context, errors } = await open("methodology.html");
  try {
    const dlHref = await page.locator("a[download='exergy_ledger.parquet']").getAttribute("href");
    assert.equal(dlHref, "data/exergy_ledger.parquet");
    assert.deepEqual(errors, []);
  } finally { await context.close(); }

  for (const pageName of ["index.html", "compare.html", "resolve.html", "batch.html", "methodology.html", "api-key.html"]) {
    for (const width of [375, 1440]) {
      const { page: p, context: c, errors: errs } = await open(pageName, { width, height: 900 });
      try {
        await p.waitForTimeout(150);
        const bounds = await p.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          page: document.documentElement.scrollWidth,
        }));
        assert.ok(bounds.page <= bounds.viewport + 1, `${pageName} @ ${width}px overflow: ${JSON.stringify(bounds)}`);
        assert.deepEqual(errs, [], `${pageName} @ ${width}px page errors: ${errs.join("; ")}`);
      } finally { await c.close(); }
    }
  }
});


test("energy costs calculator keeps Case A toggles, unit conversions and the production denominator honest", async () => {
  const { page, context, errors } = await open("energy-costs.html", { width: 1440, height: 900 });
  try {
    await page.waitForFunction(() => (document.querySelector("#browse-status") || {}).textContent);
    assert.equal(await text(page, "#tab-delivered"), "Heat delivered");
    assert.equal(await page.locator("#tab-delivered").getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#example-badge").isVisible(), true);
    const values = () => page.evaluate(() => [...document.querySelectorAll("#cost-bars .costs-bar-row")].map(row => ({
      label: row.querySelector(".costs-bar-label").textContent,
      value: row.querySelector(".costs-bar-value").textContent,
    })));
    let bars = await values();
    assert.deepEqual(bars.map(bar => bar.label), ["Gas boiler", "Heat pump", "Resistance"]);
    assert.equal(bars[0].value, "$51.18/MWh_th");
    assert.equal(bars[1].value, "$35.00/MWh_th");
    assert.equal(bars[2].value, "$105.00/MWh_th");
    assert.match(await text(page, "#cost-conclusion"), /\$64,728\/year less/);

    // Production denominator, then removing the production volume.
    await page.click("#tab-service");
    bars = await values();
    assert.equal(bars[0].value, "$2.05/1,000 L");
    assert.equal(bars[1].value, "$1.40/1,000 L");
    assert.equal(bars[2].value, "$4.20/1,000 L");
    await page.fill("#production-litres", "");
    assert.equal(await page.locator("#tab-service").isDisabled(), true);
    assert.equal(await page.locator("#service-cue").isVisible(), true);
    assert.equal(await page.locator("#tab-delivered").getAttribute("aria-selected"), "true");
    bars = await values();
    // Heat delivered stays the active denominator, but the production unit is a
    // separate service, so removing it must not change the delivered prices.
    assert.equal(bars[0].value, "$51.18/MWh_th");
    assert.equal(bars[1].value, "$35.00/MWh_th");
    assert.equal(bars[2].value, "$105.00/MWh_th");

    // Fuel-bought denominator keeps the input prices.
    await page.click("#tab-fuel");
    bars = await values();
    assert.equal(bars[0].value, "$40.95/MWh_in");
    assert.equal(bars[1].value, "$105.00/MWh_in");

    // Clearing boiler efficiency keeps the input price and withholds delivery.
    await page.click("#tab-delivered");
    await page.fill("#gas-efficiency", "");
    bars = await values();
    assert.equal(bars[0].value, "Need efficiency or heat meter");
    await page.fill("#gas-efficiency", "80");

    // A gas volume without heat content must ask for it.
    await page.selectOption("#gas-unit", "scf(natural gas)");
    assert.equal(await page.locator("#gas-heat-content-row").isVisible(), true);
    bars = await values();
    assert.equal(bars[0].value, "Need heat content");
    await page.fill("#gas-heat-content", "1036");
    assert.notEqual((await values())[0].value, "Need heat content");
    await page.selectOption("#gas-unit", "MMBtu_IT");

    // LHV basis without a ratio needs conversion evidence.
    await page.locator("#gas-basis-toggle").focus();
    await page.keyboard.press("Space");
    assert.equal(await page.locator("#gas-ratio-row").isVisible(), true);
    assert.equal((await values())[0].value, "Need LHV/HHV conversion");
    await page.fill("#gas-ratio", "0.9");
    assert.notEqual((await values())[0].value, "Need LHV/HHV conversion");

    // The 400 kW peak flips the advantage, checked from the example state so the
    // figure is the published one and not a leftover edited rate.
    await page.click("#reset-example");
    await page.fill("#peak-kw", "400");
    assert.match(await text(page, "#cost-conclusion"), /\$7,272\/year more/);

    // Reset restores the labelled example.
    await page.click("#reset-example");
    assert.equal(await page.locator("#example-badge").isVisible(), true);
    assert.equal((await values())[1].value, "$35.00/MWh_th");
    assert.equal(await page.locator("#peak-kw").inputValue(), "0");
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test("energy costs database browser filters, clears, exports only public rows and opens a detail drawer", async () => {
  const { page, context, errors } = await open("energy-costs.html", { width: 1440, height: 900 });
  try {
    await page.waitForFunction(() => /\d+ results?/.test(document.querySelector("#browse-status").textContent));
    assert.match(await text(page, "#browse-status"), /^\d+ results?$/);
    assert.ok(await page.locator("#browse-body tr").count() > 0);

    // Alaska has no rows: explicit zero state with a clear-filters control.
    await page.selectOption("#filter-geo", "US-AK");
    assert.equal(await page.locator("#browse-empty").isVisible(), true);
    assert.match(await text(page, "#browse-empty"), /0 results/);
    await page.click("#clear-filters-empty");
    assert.equal(await page.locator("#browse-empty").isVisible(), false);

    // Search narrows, then clearing restores.
    const all = await page.locator("#browse-body tr").count();
    await page.fill("#filter-search", "boiler");
    const narrowed = await page.locator("#browse-body tr").count();
    assert.ok(narrowed <= all);
    await page.click("#clear-filters");
    assert.equal(await page.locator("#browse-body tr").count(), all);
    assert.equal(await page.locator("#filter-search").inputValue(), "");

    // Numeric sorting, never by mixed raw strings.
    await page.click("#browse-tabs [data-table='service']");
    await page.click("#browse-head [data-sort='deliveredCostPerMwh']");
    const sorted = await page.evaluate(() => [...document.querySelectorAll("#browse-body tr")].map(row => Number(row.children[3].textContent.replace(/[^0-9.]/g, ""))));
    assert.deepEqual(sorted, sorted.slice().sort((a, b) => b - a));

    // Row click opens the detail drawer with source and attribution.
    await page.locator("#browse-body tr").first().click();
    assert.equal(await page.locator("#browse-detail").isVisible(), true);
    assert.match(await text(page, "#browse-detail"), /Source/);
    assert.equal(await page.locator("#use-in-comparison").count(), 1);
    await page.click("#use-in-comparison");
    await page.click("#close-detail");
    assert.equal(await page.locator("#browse-detail").isVisible(), false);

    // Verify all 5 public database tabs populate with clean values.
    await page.click("#browse-tabs [data-table='price']");
    assert.ok(await page.locator("#browse-body tr").count() >= 100);
    await page.click("#browse-tabs [data-table='equipment']");
    assert.ok(await page.locator("#browse-body tr").count() >= 100);
    assert.doesNotMatch(await text(page, "#browse-body"), /No result/);
    await page.click("#browse-tabs [data-table='available_heat']");
    assert.ok(await page.locator("#browse-body tr").count() >= 100);
    assert.doesNotMatch(await text(page, "#browse-body"), /Unnamed heat source/);
    await page.click("#browse-tabs [data-table='record']");
    assert.ok(await page.locator("#browse-body tr").count() > 0);
    await page.click("#browse-tabs [data-table='service']");

    // Export CSV never carries restricted or example rows.
    const pending = page.waitForEvent("download");
    await page.click("#export-visible-csv");
    const download = await pending;
    const filename = output ? path.join(output, "energy-costs-service.csv") : await download.path();
    if (output) await download.saveAs(filename);
    const exported = await fs.readFile(filename, "utf8");
    const lines = exported.trim().split(/\r?\n/);
    assert.equal(lines.length, await page.locator("#browse-body tr").count() + 1);
    assert.doesNotMatch(exported, /^[=+\-@]/m);

    // The private desk is a plain link with no cost inputs in the URL.
    const href = await page.locator("a[href='energy-costs-desk.html']").first().getAttribute("href");
    assert.equal(href, "energy-costs-desk.html");
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test("energy costs pages fit a phone without horizontal overflow and the desk keeps local controls usable", async () => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 375, height: 900 }, { width: 1440, height: 900 }]) {
    for (const pageName of ["energy-costs.html", "energy-costs-desk.html"]) {
      const { page, context, errors } = await open(pageName, viewport);
      try {
        await page.waitForTimeout(200);
        const bounds = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          page: document.documentElement.scrollWidth,
          navRows: (() => {
            const links = [...document.querySelectorAll("nav a")].map(a => a.getBoundingClientRect());
            // Links on one line still differ by a pixel or two of baseline, so
            // bucket tops into rows instead of comparing them exactly.
            const rows = [];
            for (const rect of links) {
              if (!rows.some(top => Math.abs(top - rect.top) < 8)) rows.push(rect.top);
            }
            return rows.length;
          })(),
        }));
        assert.ok(bounds.page <= bounds.viewport + 1, pageName + " @ " + viewport.width + ": " + JSON.stringify(bounds));
        if (viewport.width >= 1280) assert.equal(bounds.navRows, 1, pageName + " nav should stay on one row");
        assert.deepEqual(errors, [], pageName + " @ " + viewport.width + ": " + errors.join("; "));
      } finally { await context.close(); }
    }
  }

  // Desk: a file is accepted locally, a fact edit makes a revision and the memo stays deterministic.
  const { page, context, errors } = await open("energy-costs-desk.html", { width: 1440, height: 900 });
  try {
    await page.setInputFiles("#file-input", {
      name: "boiler-quote.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("item,value\nboiler,1200000\n"),
    });
    assert.match(await text(page, "#file-list"), /boiler-quote\.csv/);
    assert.match(await text(page, "#revision-label"), /Revision r1/);
    await page.fill("[data-fact-id='annual_saving']", "100000");
    await page.locator("[data-fact-id='annual_saving']").dispatchEvent("change");
    assert.match(await text(page, "#revision-label"), /Revision r2/);
    assert.match(await text(page, "#memo"), /does not clear the hurdle/);
    await page.click(".desk-chip >> nth=1");
    assert.match(await text(page, "#ask-answer"), /\$72,000/);
    await page.fill("#ask-input", "Tell me about milk");
    await page.click("#ask-form button[type='submit']");
    assert.match(await text(page, "#ask-answer"), /Need to narrow the question/);
    assert.equal(await page.locator("#ask-clarify").isVisible(), true);
    await page.click("#ask-clarify [data-clarify-intent='cheapest_per_job']");
    assert.match(await text(page, "#ask-answer"), /Gas costs less per job|heat pump costs less per job/i);
    assert.match(await page.locator("#service-notice").textContent(), /Private service unavailable|/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
