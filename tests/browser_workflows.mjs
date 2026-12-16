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
    assert.equal(await text(page, "#work-output"), "0.093 MWh");
    assert.equal(await text(page, "#anergy-output"), "0.907 MWh");
    assert.equal(await text(page, "#work-pct"), "(9.3%)");
    assert.equal(await text(page, "#anergy-pct"), "(90.7%)");
    assert.equal(await page.locator("#calc-quality-meter").getAttribute("data-tooltip"), "Exergy Factor: 0.093");
    assert.equal(await page.locator("#return-temp, #reverse-mode-toggle, #target-exergy, #match-meter, .costs-context-link").count(), 0);
    assert.equal(await text(page, "nav a[href='energy-costs.html']"), "Cost Analysis");
    const calcLayout = await page.evaluate(() => {
      const inputs = [...document.querySelectorAll("#calculator-form input:not([type='checkbox']), #calculator-form select")]
        .filter((el) => el.offsetParent !== null);
      const btns = [...document.querySelectorAll(".calculator-row-actions .compare-row-action")];
      const footerBtns = [...document.querySelectorAll(".results-footer-bar .export-actions button")];
      return {
        heights: inputs.map((el) => Math.round(el.getBoundingClientRect().height)),
        btnTops: btns.map((el) => Math.round(el.getBoundingClientRect().top)),
        btnCount: btns.length,
        footerLabels: footerBtns.map((el) => el.textContent.trim()),
        footerTops: footerBtns.map((el) => Math.round(el.getBoundingClientRect().top)),
      };
    });
    assert.ok(calcLayout.heights.every((h) => h === 40), `expected uniform 40px calculator controls, got ${JSON.stringify(calcLayout.heights)}`);
    assert.equal(calcLayout.btnCount, 1);
    assert.deepEqual(calcLayout.footerLabels, ["Copy notation", "Copy link", "Export CSV", "Export PNG"]);
    assert.ok(
      calcLayout.footerTops.every((t) => Math.abs(t - calcLayout.footerTops[0]) < 2),
      "Copy and export actions should share one row"
    );
    // Copying reports into the footer status line and leaves the result intact.
    const copyStatus = page.locator("#copy-status");
    assert.equal(await copyStatus.textContent(), "");
    await page.click("#copy-notation");
    await page.waitForFunction(() => document.querySelector("#copy-status").textContent.trim().length > 0);
    assert.match(await copyStatus.textContent(), /Copied|Copy failed/);
    assert.equal(await text(page, "#work-output"), "0.093 MWh");
    assert.equal(await page.locator("#notation-output .exergy-notation-main").count(), 1);
    const calcBracketRects = await page.locator("#notation-output .exergy-notation-bracket").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).length;
    });
    assert.equal(calcBracketRects, 1, "Calculate bracket [Th = 50 °C, T0 = 20 °C] must stay on one line");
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
    const exampleLabels = await page.evaluate(() => [...document.querySelectorAll(".example-grid button")].map((b) => b.textContent.trim()));
    assert.ok(exampleLabels.some((t) => t.includes("MWh_th")), "expected MWh_th in Examples");
    assert.ok(exampleLabels.some((t) => t.includes("f_X")), "expected f_X in Examples");
    assert.ok(exampleLabels.some((t) => t.includes("MWh_solar")), "expected MWh_solar in Examples");
    assert.ok(exampleLabels.some((t) => t.includes("EJ")), "expected EJ in Examples");
    await page.click("button[data-example='solar']");
    assert.equal(await page.locator("#energy-form").inputValue(), "solar");
    assert.equal(await text(page, "#fx-output"), "0.932");
    assert.match(await text(page, "#notation-output"), /1\.3 MWh_solar, fx = 0\.932/);
    await page.click("button[data-example='hydrogen']");
    assert.equal(await page.locator("#energy-unit").inputValue(), "EJ");
    assert.equal(await text(page, "#work-output"), "2.05 EJ");
    const calcHeadLayout = await page.evaluate(() => {
      const head = document.querySelector(".panel-head").getBoundingClientRect();
      const h2 = document.querySelector(".panel-head h2").getBoundingClientRect();
      const btn = document.querySelector("#reset-calculator").getBoundingClientRect();
      return {
        headCenter: (head.left + head.right) / 2,
        h2Center: (h2.left + h2.right) / 2,
        btnRightDiff: Math.abs(btn.right - head.right),
        h2Right: h2.right,
        btnLeft: btn.left,
      };
    });
    assert.ok(Math.abs(calcHeadLayout.h2Center - calcHeadLayout.headCenter) <= 2, "Energy Quality Calculator heading should be centered");
    assert.ok(calcHeadLayout.btnRightDiff <= 2, "Reset button should align to the right edge of the panel header");
    assert.ok(calcHeadLayout.h2Right <= calcHeadLayout.btnLeft, "Reset button must not overlap heading");
    await page.click("#reset-calculator");
    assert.equal(await page.locator("#energy-form").inputValue(), "heat");
    assert.equal(await page.locator("#energy-value").inputValue(), "1");
    assert.equal(await page.locator("#energy-unit").inputValue(), "MWh");
    assert.equal(await text(page, "#fx-output"), "0.093");
    assert.equal(await text(page, "#work-output"), "0.093 MWh");
    await page.goto(`${base}/compare.html`);
    await page.selectOption("#compare-a-preset", "custom");
    await page.fill("#compare-a-quantity", "1");
    await page.fill("#compare-a-factor", "0.73");
    assert.equal(await text(page, ".accessible >> nth=0"), "0.73 MWh");
    assert.match(await csv(page, "custom-happy"), /0.730/);
    const compareFooter = await page.evaluate(() =>
      [...document.querySelectorAll(".results-footer-bar .export-actions button")].map((el) => el.textContent.trim())
    );
    assert.deepEqual(compareFooter, ["Copy notations", "Copy link", "Export CSV", "Export PNG"]);
    const barsBefore = await page.locator("#compare-bars .compare-result-notation").count();
    assert.ok(barsBefore >= 2, `expected rendered comparison rows before copying, got ${barsBefore}`);
    await page.click("#copy-notations");
    await page.waitForFunction(() => document.querySelector("#copy-status").textContent.trim().length > 0);
    assert.match(await page.locator("#copy-status").textContent(), /Copied|Copy failed/);
    assert.equal(await page.locator("#compare-bars .compare-result-notation").count(), barsBefore);
    const btnMetrics = await page.evaluate(() => {
      const btns = [...document.querySelectorAll("[data-compare-row='a'] .compare-row-action")];
      return btns.map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent.trim(), top: r.top, height: r.height, width: r.width };
      });
    });
    assert.equal(btnMetrics.length, 2);
    assert.ok(btnMetrics.every((b) => Math.abs(b.top - btnMetrics[0].top) < 2), "Compare row action buttons should share one row");
    assert.ok(btnMetrics.every((b) => Math.abs(b.height - btnMetrics[0].height) < 2 && b.width >= 160), "Compare row action buttons should match size");
    await page.selectOption("#compare-a-preset", "methanolLhv");
    assert.equal(await page.locator("#compare-a-factor").inputValue(), "1.13");
    await page.selectOption("#compare-a-preset", "ammoniaLhv");
    assert.equal(await page.locator("#compare-a-factor").inputValue(), "1.07");
    await page.selectOption("#compare-a-preset", "syngasLhv");
    assert.equal(await page.locator("#compare-a-factor").inputValue(), "0.97");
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

test("compare page keeps inputs uniform, wraps long notations cleanly, and renders decimal fx plus green/red quality bars", async () => {
  const { page, context, errors } = await open("compare.html", { width: 1440, height: 900 });
  try {
    const layout = await page.evaluate(() => {
      const inputs = [...document.querySelectorAll(".compare-row input:not([type='checkbox']), .compare-row select")]
        .filter((el) => el.offsetParent !== null);
      const heights = inputs.map((el) => Math.round(el.getBoundingClientRect().height));
      const sourceWidth = document.getElementById("compare-b-source").getBoundingClientRect().width;
      const sinkWidth = document.getElementById("compare-b-sink").getBoundingClientRect().width;
      const notationRect = document.getElementById("compare-b-notation").getBoundingClientRect();
      const factorRect = document.querySelectorAll(".compare-result-factor")[1].getBoundingClientRect();
      const headLabels = [...document.querySelectorAll(".compare-result-head > span")].map((s) => s.textContent.trim());
      return { heights, sourceWidth, sinkWidth, factorRight: factorRect.right, notationLeft: notationRect.left, headLabels };
    });
    for (const h of layout.heights) {
      assert.equal(h, 40, `expected uniform 40px controls, got ${JSON.stringify(layout.heights)}`);
    }
    assert.ok(layout.sourceWidth >= 100, `expected wide source temperature input, got ${layout.sourceWidth}`);
    assert.ok(Math.abs(layout.sourceWidth - layout.sinkWidth) <= 2, "source and sink inputs should match width");
    assert.deepEqual(layout.headLabels, ["", "Exergy Factor", "Exergy Factor Notation", "Total Energy"]);
    assert.ok(layout.factorRight <= layout.notationLeft + 1, "Exergy Factor must sit to the left of Exergy Factor Notation without overlap");
    assert.equal(await text(page, ".compare-factor-value >> nth=0"), "1.0");
    assert.equal(await text(page, ".compare-factor-value >> nth=1"), "0.093");
    assert.equal(await page.locator("#compare-quality-meter-b").getAttribute("data-tooltip"), "Exergy Factor: 0.093");
    const compareWrap = await page.locator("#compare-b-notation").evaluate((el) => {
      const main = el.querySelector(".exergy-notation-main");
      const bracket = el.querySelector(".compare-result-bracket");
      const rMain = document.createRange();
      rMain.selectNodeContents(main);
      const rBracket = document.createRange();
      rBracket.selectNodeContents(bracket);
      const mainRects = [...rMain.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      const bracketRects = [...rBracket.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      return {
        mainLines: mainRects.length,
        bracketLines: bracketRects.length,
        sameOrNextLine: bracketRects[0].top >= mainRects[0].top - 1,
        text: el.textContent.replace(/\s+/g, " ").trim(),
      };
    });
    assert.equal(compareWrap.mainLines, 1);
    assert.equal(compareWrap.bracketLines, 1, "Compare bracket [Th = 50 °C, T0 = 20 °C] must stay intact on one line");
    assert.equal(compareWrap.sameOrNextLine, true);
    assert.equal(compareWrap.text, "1 MWh_th, fx = 0.093 [Th = 50 °C, T0 = 20 °C]");
    assert.equal(await text(page, ".compare-quality-pct.is-accessible >> nth=0"), "(100.0%)");
    assert.equal(await text(page, ".compare-quality-pct.is-accessible >> nth=1"), "(9.3%)");
    assert.equal(await text(page, ".compare-quality-pct.is-anergy >> nth=1"), "(90.7%)");
    const legendLayout = await page.locator(".compare-result-quality").first().evaluate((el) => {
      const meter = el.querySelector(".compare-quality-meter").getBoundingClientRect();
      const stats = [...el.querySelectorAll(".compare-quality-stat")].map((s) => s.getBoundingClientRect());
      return {
        meterLeft: meter.left,
        meterRight: meter.right,
        leftStat: stats[0],
        rightStat: stats[1],
      };
    });
    assert.ok(Math.abs(legendLayout.leftStat.top - legendLayout.rightStat.top) <= 2, "Legend stats must align horizontally on the same row");
    assert.ok(legendLayout.leftStat.right < legendLayout.rightStat.left, "Left and right legend stats must not overlap");
    assert.ok(Math.abs(legendLayout.leftStat.left - legendLayout.meterLeft) <= 2, "Accessible Exergy must align to the left edge of the bar");
    assert.ok(Math.abs(legendLayout.rightStat.right - legendLayout.meterRight) <= 2, "Inaccessible Anergy must align to the right edge of the bar");
    assert.equal(await page.locator("#compare-a-quantity").inputValue(), "1");
    assert.equal(await page.locator("#compare-b-quantity").inputValue(), "1");
    assert.equal(await text(page, "#add-compare-row"), "Add energy form");
    assert.doesNotMatch(await text(page, "#compare-equivalence"), /carries the most accessible exergy/);
    assert.match(await text(page, "#compare-equivalence"), /carries the same accessible exergy as/);
    await page.click("#add-compare-row");
    assert.equal(await page.locator("#compare-c-quantity").inputValue(), "1");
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

  for (const pageName of ["index.html", "compare.html", "equipment.html", "energy-costs.html", "advisor.html", "methodology.html", "api-key.html"]) {
    for (const width of [375, 1440]) {
      const { page: p, context: c, errors: errs } = await open(pageName, { width, height: 900 });
      try {
        await p.waitForTimeout(150);
        const bounds = await p.evaluate(() => {
          const mark = document.querySelector("img.brand-mark");
          const rect = mark ? mark.getBoundingClientRect() : null;
          return {
            viewport: document.documentElement.clientWidth,
            page: document.documentElement.scrollWidth,
            brandSrc: mark?.getAttribute("src"),
            brandLoaded: Boolean(mark && mark.complete && mark.naturalWidth > 0),
            brandWidth: rect ? Math.round(rect.width) : 0,
            brandHeight: rect ? Math.round(rect.height) : 0,
          };
        });
        assert.match(bounds.brandSrc || "", /^logo\.svg(?:\?v=\w+)?$/, `${pageName} @ ${width}px expected logo.svg`);
        assert.equal(bounds.brandLoaded, true, `${pageName} @ ${width}px logo.svg failed to load`);
        assert.equal(bounds.brandWidth, width === 375 ? 30 : 34, `${pageName} @ ${width}px brand mark width`);
        assert.equal(bounds.brandHeight, width === 375 ? 30 : 34, `${pageName} @ ${width}px brand mark height`);
        assert.ok(bounds.page <= bounds.viewport + 1, `${pageName} @ ${width}px overflow: ${JSON.stringify(bounds)}`);
        assert.deepEqual(errs, [], `${pageName} @ ${width}px page errors: ${errs.join("; ")}`);
      } finally { await c.close(); }
    }
  }
});


test("energy cost analysis compares two options across units and keeps missing inputs honest", async () => {
  const { page, context, errors } = await open("energy-costs.html", { width: 1440, height: 900 });
  try {
    assert.equal(await page.locator("#browse-data").count(), 0);
    assert.equal(await page.locator("#tab-purchased, #tab-delivered, #cost-bars, .costs-view-note").count(), 0);
    assert.equal(await text(page, "nav a[href='energy-costs.html']"), "Cost Analysis");
    assert.equal(await page.locator("#reset-example").textContent(), "Reset");
    const costsHeadLayout = await page.evaluate(() => {
      const head = document.querySelector(".costs-card-head").getBoundingClientRect();
      const h2 = document.querySelector(".costs-card-head h2").getBoundingClientRect();
      const btn = document.querySelector("#reset-example").getBoundingClientRect();
      return {
        headCenter: (head.left + head.right) / 2,
        h2Center: (h2.left + h2.right) / 2,
        btnRightDiff: Math.abs(btn.right - head.right),
        h2Right: h2.right,
        btnLeft: btn.left,
      };
    });
    assert.ok(Math.abs(costsHeadLayout.h2Center - costsHeadLayout.headCenter) <= 2, "Energy Cost Analysis heading should be centered");
    assert.ok(costsHeadLayout.btnRightDiff <= 2, "Reset button should align to the right edge of the cost card header");
    assert.ok(costsHeadLayout.h2Right <= costsHeadLayout.btnLeft, "Reset button must not overlap Energy Cost Analysis heading");
    assert.equal(await text(page, ".costs-details summary"), "Unit Conversions & Formulas");
    assert.match(await text(page, ".intro p.speakable"), /Purchased fuel prices can flip/);
    const unitSelectWidth = await page.locator("#opt-0-unit").evaluate((el) => Math.round(el.getBoundingClientRect().width));
    assert.ok(unitSelectWidth >= 100, `expected widened Cost Analysis unit box >= 100px for MMBtu, got ${unitSelectWidth}px`);
    const dividerBorder = await page.locator(".compare-answers .answer-item + .answer-item").evaluate((el) => getComputedStyle(el).borderLeftWidth);
    assert.equal(dividerBorder, "0px", "expected no vertical divider line between .compare-answers items");
    const costRowAlignment = await page.evaluate(() =>
      [...document.querySelectorAll(".costs-option-row")].map((row) => {
        const circle = row.querySelector(".compare-side-label").getBoundingClientRect();
        const input = row.querySelector("select").getBoundingClientRect();
        const remove = row.querySelector(".costs-row-remove").getBoundingClientRect();
        const mid = (r) => (r.top + r.bottom) / 2;
        return {
          circleDelta: Math.abs(mid(circle) - mid(input)),
          removeTopDelta: Math.abs(remove.top - input.top),
          removeHeightDelta: Math.abs(remove.height - input.height),
        };
      })
    );
    assert.ok(
      costRowAlignment.every((a) => a.circleDelta <= 1.5 && a.removeTopDelta <= 1.5 && a.removeHeightDelta <= 1.5),
      "expected A/B circles and Remove buttons aligned with inputs, got " + JSON.stringify(costRowAlignment)
    );
    assert.equal(await page.locator(".costs-option-row").count(), 2);
    assert.equal(await page.locator("#opt-2-fuel").count(), 0);
    const tableHeaders = await page.evaluate(() => [...document.querySelectorAll("#cost-table thead th")].map((th) => th.textContent.trim()));
    assert.equal(tableHeaders[4], "Cost vs. Lowest");
    const values = () => page.evaluate(() => [...document.querySelectorAll("#cost-table tbody tr")].map(tr => {
      const tds = [...tr.querySelectorAll("td")];
      return {
        side: tr.querySelector(".compare-side-label").textContent.trim(),
        label: tr.querySelector(".costs-option-meta span:first-child").textContent.trim(),
        purchased: tds[1].textContent.trim(),
        eff: tds[2].textContent.trim(),
        delivered: tds[3].textContent.trim(),
        diff: tds[4].textContent.trim(),
        diffColor: getComputedStyle(tds[4]).color,
        isCostlier: tds[4].classList.contains("is-costlier"),
      };
    }));
    const bySide = (list, side) => list.find((item) => item.side === side);
    let rows = await values();
    assert.deepEqual(rows.map(r => r.side + " · " + r.label), [
      "B · Electricity · Heat pump",
      "A · Natural gas · Boiler",
    ]);
    assert.equal(bySide(rows, "A").purchased, "$0.041/kWh");
    assert.equal(bySide(rows, "A").delivered, "$0.051/kWh");
    assert.equal(bySide(rows, "A").isCostlier, true);
    assert.equal(bySide(rows, "A").diffColor, "rgb(178, 55, 47)");
    assert.equal(bySide(rows, "B").purchased, "$0.105/kWh");
    assert.equal(bySide(rows, "B").delivered, "$0.035/kWh");
    assert.equal(bySide(rows, "B").diff, "Lowest");
    assert.match(await text(page, "#cost-conclusion"), /Electricity · Heat pump \(\$0\.035\/kWh delivered\)/);
    assert.match(await text(page, "#cost-most-efficient"), /Electricity · Heat pump \(COP 3\.00\)/);

    // Switch output unit to MWh and check both purchased and useful delivered values.
    await page.selectOption("#display-unit", "MWh");
    rows = await values();
    assert.equal(bySide(rows, "A").purchased, "$40.95/MWh");
    assert.equal(bySide(rows, "A").delivered, "$51.18/MWh");
    assert.equal(bySide(rows, "B").purchased, "$105.00/MWh");
    assert.equal(bySide(rows, "B").delivered, "$35.00/MWh");

    // Purchased column is left-aligned and sits close to Option.
    const tableSpacing = await page.evaluate(() => {
      const thPur = document.querySelectorAll("#cost-table thead th")[1];
      const tdPur = document.querySelectorAll("#cost-table tbody tr td")[1];
      const optMeta = document.querySelector("#cost-table tbody tr .costs-option-meta").getBoundingClientRect();
      return {
        thAlign: getComputedStyle(thPur).textAlign,
        tdAlign: getComputedStyle(tdPur).textAlign,
        gapPx: Math.round(tdPur.getBoundingClientRect().left - optMeta.right),
      };
    });
    assert.equal(tableSpacing.thAlign, "left");
    assert.equal(tableSpacing.tdAlign, "left");
    assert.ok(tableSpacing.gapPx >= 8 && tableSpacing.gapPx <= 48, "expected Purchased column close to Option, got " + JSON.stringify(tableSpacing));

    // Small energy units (kJ, J) preserve significant digits instead of rounding to $0.0000 and keep tie detection unit-independent.
    await page.selectOption("#display-unit", "kJ");
    rows = await values();
    assert.equal(bySide(rows, "A").purchased, "$0.0000114/kJ");
    assert.equal(bySide(rows, "A").delivered, "$0.0000142/kJ");
    assert.equal(bySide(rows, "B").purchased, "$0.0000292/kJ");
    assert.equal(bySide(rows, "B").delivered, "$0.00000972/kJ");
    assert.equal(bySide(rows, "B").diff, "Lowest");
    assert.match(bySide(rows, "A").diff, /^\+\$0\.00000450\/kJ/);
    await page.selectOption("#display-unit", "J");
    rows = await values();
    assert.equal(bySide(rows, "B").delivered, "$0.00000000972/J");
    assert.equal(bySide(rows, "B").diff, "Lowest");
    assert.match(bySide(rows, "A").diff, /^\+\$0\.00000000450\/J \(\+46%\)/);
    await page.selectOption("#display-unit", "MWh");

    // Clearing efficiency keeps the purchased price and withholds delivered cost without placeholder text.
    await page.fill("#opt-0-eff", "");
    rows = await values();
    assert.equal(bySide(rows, "A").purchased, "$40.95/MWh");
    assert.equal(bySide(rows, "A").delivered, "-");
    await page.fill("#opt-0-eff", "80");

    // A gas volume without heat content asks for it.
    await page.selectOption("#opt-0-unit", "scf(natural gas)");
    assert.equal(await page.locator("#opt-0-heat-row").isVisible(), true);
    rows = await values();
    assert.equal(bySide(rows, "A").purchased, "-");
    assert.equal(bySide(rows, "A").delivered, "-");
    await page.fill("#opt-0-heat", "1036");
    assert.notEqual(bySide(await values(), "A").delivered, "-");

    // Fuel and equipment dropdowns work and prefill efficiency automatically.
    await page.selectOption("#opt-1-fuel", "gasoline");
    await page.selectOption("#opt-1-equip", "ice_vehicle");
    assert.equal(await page.locator("#opt-1-eff").inputValue(), "28");
    assert.equal(await page.locator("#opt-1-eff-type").inputValue(), "pct");
    await page.selectOption("#opt-1-fuel", "propane");
    await page.selectOption("#opt-1-equip", "furnace");
    assert.equal(await page.locator("#opt-1-eff").inputValue(), "85");
    assert.equal(await page.locator("#opt-1-eff-type").inputValue(), "pct");
    await page.selectOption("#opt-1-equip", "heat_pump");
    assert.equal(await page.locator("#opt-1-eff").inputValue(), "3");
    assert.equal(await page.locator("#opt-1-eff-type").inputValue(), "cop");
    rows = await values();
    assert.equal(bySide(rows, "B").label, "Propane · Heat pump");

    await page.selectOption("#opt-1-fuel", "methanol");
    await page.selectOption("#opt-1-equip", "boiler");
    rows = await values();
    assert.equal(bySide(rows, "B").label, "Methanol · Boiler");
    await page.selectOption("#opt-1-fuel", "ammonia");
    assert.equal(bySide(await values(), "B").label, "Ammonia · Boiler");
    await page.selectOption("#opt-1-fuel", "syngas");
    assert.equal(bySide(await values(), "B").label, "Syngas · Boiler");
    await page.selectOption("#opt-1-fuel", "bunker_fuel");
    assert.equal(bySide(await values(), "B").label, "Bunker fuel · Boiler");
    await page.selectOption("#opt-1-fuel", "district_heat");
    assert.equal(bySide(await values(), "B").label, "Heat · Boiler");

    // Reset restores defaults.
    await page.click("#reset-example");
    rows = await values();
    assert.equal(bySide(rows, "A").label, "Natural gas · Boiler");
    assert.equal(bySide(rows, "B").delivered, "$0.035/kWh");
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test("energy advisor renders icon-only controls, composer reasoning selector, collapsible thinking trace, and downloads", async () => {
  const { page, context, errors } = await open("advisor.html", { width: 1440, height: 900 });
  let capturedPayload = null;
  try {
    await page.route("**/v1/advisor/chat", async (route) => {
      capturedPayload = JSON.parse(route.request().postData() || "{}");
      const csvB64 = Buffer.from("stream,fx\nHot water,0.1928\n", "utf8").toString("base64");
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: [
          "event: meta\ndata: " + JSON.stringify({ model: "energy-advisor", tools_count: 60 }) + "\n\n",
          "event: reasoning_delta\ndata: " + JSON.stringify({ text: "Converting 90 C and 20 C to Kelvin for Carnot fx." }) + "\n\n",
          "event: delta\ndata: " + JSON.stringify({ text: "Let me compute that first." }) + "\n\n",
          "event: tool_start\ndata: " + JSON.stringify({ id: "t1", name: "qq_thermal_exergy", layer: "qq", layer_badge: "Physics", arguments: { source_c: 90, sink_c: 20 } }) + "\n\n",
          "event: tool_result\ndata: " + JSON.stringify({ id: "t1", name: "qq_thermal_exergy", layer: "qq", layer_badge: "Physics", ok: true, duration_ms: 0.4, summary: "fx = 0.1928", result: { fx: 0.1928 } }) + "\n\n",
          "event: clear_interim\ndata: " + JSON.stringify({ reason: "tool_calls_completed" }) + "\n\n",
          "event: artifact\ndata: " + JSON.stringify({ filename: "streams_exergy.csv", mime_type: "text/csv", size_bytes: 26, content_base64: csvB64 }) + "\n\n",
          "event: delta\ndata: " + JSON.stringify({ text: "At 90 °C, **fx = 0.1928**.\n\n| Area | What I can do |\n| --- | --- |\n| Energy quality & exergy | Calculate exergy factors for heat, cooling, electricity, fuels, and steam; compare heat pumps vs. boilers; assess waste-heat recovery and thermal cascades; run pinch analysis |\n| Economics | Calculate LCOE, LCOH, LCOS, and LCOEx; compare options on delivered $/MWh, NPV, IRR, payback, demand charges, and marginal abatement cost |\n\n- [Download CSV](artifact://streams_exergy.csv)\n- [Exergy Factor](https://exergyfactor.com)" }) + "\n\n",
          "event: done\ndata: " + JSON.stringify({ model: "energy-advisor", tool_calls_count: 1 }) + "\n\n",
        ].join(""),
      });
    });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await text(page, "nav a[href='advisor.html']"), "Energy Advisor");
    assert.equal(await page.locator("#advisor-stage.is-empty").count(), 1);
    assert.equal(await page.locator(".empty-ai-icon svg").count(), 1);
    assert.equal(await text(page, ".empty-heading"), "Energy Advisor");
    assert.equal(
      await text(page, ".empty-subtitle"),
      "Designed to answer energy related questions, including economics, environmental and policy questions."
    );

    // Removed tools indicator, tools dialog, settings button, settings dialog, and text on icon buttons
    assert.equal(await page.locator("#advisor-status-pill").count(), 0);
    assert.equal(await page.locator("#open-tools-btn").count(), 0);
    assert.equal(await page.locator("#open-settings-btn").count(), 0);
    assert.equal(await text(page, "#sidebar-toggle"), "");
    assert.equal(await page.locator("#sidebar-toggle").getAttribute("data-tooltip"), "Hide sidebar");
    assert.equal(await text(page, "#attach-file-btn"), "");
    assert.equal(await page.locator("#attach-file-btn").getAttribute("data-tooltip"), "Attach files");

    // Toggle sidebar via panel icon updates tooltip
    await page.click("#sidebar-toggle");
    assert.equal(await page.locator("#advisor-shell.sidebar-collapsed").count(), 1);
    assert.equal(await page.locator("#sidebar-toggle").getAttribute("data-tooltip"), "Show sidebar");
    await page.click("#sidebar-toggle");
    assert.equal(await page.locator("#advisor-shell.sidebar-collapsed").count(), 0);

    // Custom reasoning dropdown inside composer opens, selects effort, and closes
    assert.equal(await page.locator("#reasoning-menu").isHidden(), true);
    await page.click("#reasoning-trigger");
    assert.equal(await page.locator("#reasoning-menu").isVisible(), true);
    await page.click("[data-reasoning-option='high']");
    assert.equal(await page.locator("#reasoning-menu").isHidden(), true);
    assert.equal(await text(page, "#reasoning-value"), "High");

    await page.setInputFiles("#file-input", {
      name: "plant_streams.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("stream,source_c\nHot water,90\n", "utf8"),
    });
    await page.waitForSelector(".pending-chip");
    assert.match(await text(page, ".pending-chip-name"), /plant_streams\.csv/);

    await page.fill("#composer-input", "Calculate fx for this file and export CSV");
    await page.click("#composer-send");
    await page.waitForSelector(".thinking-toggle");
    await page.waitForSelector(".artifact-card");
    await page.waitForSelector(".msg-row.assistant .msg-actions");

    assert.equal(capturedPayload.reasoning_effort, "high");
    assert.equal(capturedPayload.attachments.length, 1);
    assert.equal(capturedPayload.attachments[0].name, "plant_streams.csv");

    // Thinking trace starts collapsed, expands on click to show reasoning & tools, collapses again on second click
    assert.equal(await page.locator(".thinking-trace.is-open").count(), 0);
    await page.click(".thinking-toggle");
    assert.equal(await page.locator(".thinking-trace.is-open").count(), 1);
    assert.match(await text(page, ".thinking-text"), /Converting 90 C and 20 C to Kelvin/);
    assert.equal(await page.locator(".thinking-body .tool-card-item.ok").count(), 1);
    await page.click(".thinking-toggle");
    assert.equal(await page.locator(".thinking-trace.is-open").count(), 0);

    const mdText = await text(page, ".msg-markdown");
    assert.match(mdText, /0\.1928/);
    assert.doesNotMatch(mdText, /Let me compute that first/);
    assert.equal(await page.locator(".msg-markdown table").count(), 1);
    assert.equal(await page.locator(".msg-markdown a.md-download-link").count(), 1);
    assert.equal(await page.locator(".msg-markdown a.md-external-link[target='_blank']").count(), 1);
    assert.equal(await page.locator(".artifact-dl-btn[data-download-artifact='streams_exergy.csv']").count(), 1);

    // Agent text is pure black, uses wider desktop width, and wraps long table cells without sideways scrolling
    const desktopLayout = await page.evaluate(() => {
      const mdEl = document.querySelector(".msg-markdown");
      const wrap = document.querySelector(".md-table-wrap");
      const table = document.querySelector(".md-table-wrap table");
      const td = document.querySelector(".md-table-wrap td");
      const container = document.querySelector(".chat-container");
      return {
        mdColor: getComputedStyle(mdEl).color,
        tdColor: getComputedStyle(td).color,
        containerWidth: container.getBoundingClientRect().width,
        wrapClientWidth: wrap.clientWidth,
        tableScrollWidth: table.scrollWidth,
        tdFontSize: parseFloat(getComputedStyle(td).fontSize),
        mdFontSize: parseFloat(getComputedStyle(mdEl).fontSize),
      };
    });
    assert.equal(desktopLayout.mdColor, "rgb(0, 0, 0)");
    assert.equal(desktopLayout.tdColor, "rgb(0, 0, 0)");
    assert.ok(desktopLayout.containerWidth >= 900, "desktop chat container should use more screen: " + desktopLayout.containerWidth);
    assert.ok(desktopLayout.tableScrollWidth <= desktopLayout.wrapClientWidth + 1, "desktop table should wrap instead of scrolling sideways: " + JSON.stringify(desktopLayout));

    // Mobile viewport check: multi-line table fits without sideways overflow and table font size is not inflated
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(100);
    const mobileLayout = await page.evaluate(() => {
      const mdEl = document.querySelector(".msg-markdown");
      const wrap = document.querySelector(".md-table-wrap");
      const table = document.querySelector(".md-table-wrap table");
      const td = document.querySelector(".md-table-wrap td:nth-child(2)");
      return {
        pageClientWidth: document.documentElement.clientWidth,
        pageScrollWidth: document.documentElement.scrollWidth,
        wrapClientWidth: wrap.clientWidth,
        tableScrollWidth: table.scrollWidth,
        tdHeight: td.getBoundingClientRect().height,
        tdFontSize: parseFloat(getComputedStyle(td).fontSize),
        mdFontSize: parseFloat(getComputedStyle(mdEl).fontSize),
      };
    });
    assert.ok(mobileLayout.pageScrollWidth <= mobileLayout.pageClientWidth + 1, "mobile page overflow: " + JSON.stringify(mobileLayout));
    assert.ok(mobileLayout.tableScrollWidth <= mobileLayout.wrapClientWidth + 1, "mobile table should wrap without horizontal scroll: " + JSON.stringify(mobileLayout));
    assert.ok(mobileLayout.tdHeight > 40, "long table description should wrap across multiple lines on mobile: " + mobileLayout.tdHeight);
    assert.ok(mobileLayout.tdFontSize <= mobileLayout.mdFontSize + 0.5, "mobile table font must not inflate above prose font: " + JSON.stringify(mobileLayout));
    await page.setViewportSize({ width: 1440, height: 900 });

    // Icon-only Copy, Share, Edit buttons on user message (no visible text, tooltips present)
    assert.equal(await text(page, ".msg-row.user [data-copy-msg]"), "");
    assert.equal(await text(page, ".msg-row.user [data-share-msg]"), "");
    assert.equal(await text(page, ".msg-row.user [data-edit-msg]"), "");
    assert.equal(await page.locator(".msg-row.user [data-copy-msg]").getAttribute("data-tooltip"), "Copy");
    assert.equal(await page.locator(".msg-row.user [data-share-msg]").getAttribute("data-tooltip"), "Share");
    assert.equal(await page.locator(".msg-row.user [data-edit-msg]").getAttribute("data-tooltip"), "Edit");

    // Icon-only Copy, Share, Regenerate buttons on assistant message
    assert.equal(await page.locator(".msg-row.assistant [data-copy-msg]").getAttribute("data-tooltip"), "Copy");
    assert.equal(await page.locator(".msg-row.assistant [data-share-msg]").getAttribute("data-tooltip"), "Share");
    assert.equal(await page.locator(".msg-row.assistant [data-regen-msg]").getAttribute("data-tooltip"), "Regenerate");

    // Edit puts user message back into the composer
    await page.click(".msg-row.user [data-edit-msg]");
    assert.equal(await page.locator("#composer-input").inputValue(), "Calculate fx for this file and export CSV");
    assert.equal(await page.locator("#advisor-stage.is-empty").count(), 1);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test("energy cost analysis page fits phone and desktop without horizontal overflow", async () => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 375, height: 900 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
    const pageName = "energy-costs.html";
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
});

test("equipment analysis defaults to 2 options at 50 C, omits Input Needed, and exposes exergy factor bar tooltips", async () => {
  const { page, context, errors } = await open("equipment.html", { width: 1440, height: 900 });
  try {
    assert.equal(await page.locator("#equip-delivery-c").inputValue(), "50");
    assert.equal(await page.locator(".equip-row").count(), 2);
    const headers = await page.evaluate(() => [...document.querySelectorAll("#equip-results .equip-result-head > span")].map((s) => s.textContent.trim()));
    assert.deepEqual(headers, ["Equipment Option", "1st-Law Efficiency", "2nd-Law Efficiency", "Accessible Exergy vs. Inaccessible Anergy"]);
    const answerLabels = await page.evaluate(() => [...document.querySelectorAll(".compare-answers .result-label")].map((s) => s.textContent.trim()));
    assert.deepEqual(answerLabels, ["Input Energy Comparison", "Exergy Efficiency"]);
    const resultsText = await text(page, "#equip-results");
    assert.doesNotMatch(resultsText, /fx_in|thermal|Input Needed/i);
    const meterTooltips = await page.evaluate(() => [...document.querySelectorAll("#equip-results .compare-quality-meter")].map((m) => m.getAttribute("data-tooltip")));
    assert.equal(meterTooltips.length, 2);
    assert.ok(meterTooltips.every((t) => /^Exergy Factor:\s+\d/.test(t || "")));
    const equipBadgeAlignment = await page.evaluate(() =>
      [...document.querySelectorAll("#equip-results .equip-option-title")].map((el) => {
        const box = el.getBoundingClientRect();
        const circle = el.querySelector(".compare-side-label").getBoundingClientRect();
        return Math.abs((circle.top + circle.height / 2) - (box.top + box.height / 2));
      })
    );
    assert.ok(equipBadgeAlignment.every((delta) => delta <= 2), "expected A/B circles vertically centered in Equipment Option, got " + JSON.stringify(equipBadgeAlignment));
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
