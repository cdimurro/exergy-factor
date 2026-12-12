/* Energy Costs public page: local cost-per-job calculator and the public
   database browser. Every number stays in this tab; nothing is submitted. */
(function () {
  "use strict";

  const C = window.EXERGY_FACTOR_ENERGY_COSTS;
  if (!C) return;

  const $ = function (id) { return document.getElementById(id); };
  const TABLES = ["price", "service", "equipment", "available_heat", "record"];
  const SNAPSHOT_FALLBACK = "data/companion_snapshot.json";
  const BUNDLE_URL = "data/ledger_bundle.json";

  const state = {
    denominator: "delivered",
    table: "service",
    filters: { geo: "", carrier: "", maxTempC: "", query: "" },
    sortKey: null,
    sortDescending: true,
    rows: { price: [], service: [], equipment: [], available_heat: [], record: [] },
    visible: [],
    selected: null,
    snapshot: null,
    bundle: null,
  };

  const COLUMNS = {
    price: [
      { key: "title", label: "Place / utility", sortable: false },
      { key: "carrier", label: "Carrier", sortable: false },
      { key: "originalPrice", label: "As billed", sortable: false, format: function (row) {
        return row.originalPrice === null ? "-" : C.formatMoney(row.originalPrice) + " / " + (row.originalUnit || "-");
      } },
      { key: "pricePerInputMwh", label: "$/input MWh", sortable: true, numeric: true, format: function (row) { return C.formatMoney(row.pricePerInputMwh); } },
      { key: "effectiveStart", label: "Effective", sortable: false },
    ],
    service: [
      { key: "title", label: "Job", sortable: false },
      { key: "tempC", label: "Inlet C", sortable: true, numeric: true, format: function (row) { return C.formatNumber(row.tempC, 0); } },
      { key: "inputPrice", label: "$/input MWh", sortable: true, numeric: true, format: function (row) { return C.formatMoney(row.inputPrice); } },
      { key: "deliveredCostPerMwh", label: "$/MWh delivered", sortable: true, numeric: true, format: function (row) { return C.formatMoney(row.deliveredCostPerMwh); } },
      { key: "serviceCost", label: "$/" + "unit", sortable: true, numeric: true, format: function (row) { return C.formatMoney(row.serviceCost) + " / " + (row.productionUnit || "unit"); } },
    ],
    equipment: [
      { key: "title", label: "Equipment / project", sortable: false },
      { key: "equipmentType", label: "Type", sortable: false, format: function (row) { return row.equipmentType || row.measure || "-"; } },
      { key: "tempC", label: "Source C", sortable: true, numeric: true, format: function (row) { return row.tempC === null || row.tempC === undefined ? "-" : C.formatNumber(row.tempC, 1); } },
      { key: "cop", label: "COP", sortable: true, numeric: true, format: function (row) { return row.cop === null || row.cop === undefined ? "-" : C.formatNumber(row.cop); } },
      { key: "capexUsd", label: "Capex USD", sortable: true, numeric: true, format: function (row) { return row.capexUsd === null || row.capexUsd === undefined ? "-" : C.formatMoney(row.capexUsd, 0); } },
    ],
    available_heat: [
      { key: "title", label: "Source or demand", sortable: false },
      { key: "geo", label: "Region", sortable: false },
      { key: "tempC", label: "Min C", sortable: true, numeric: true, format: function (row) { return row.tempC === null || row.tempC === undefined ? "-" : C.formatNumber(row.tempC, 1); } },
      { key: "maxSupplyC", label: "Max C", sortable: true, numeric: true, format: function (row) { return row.maxSupplyC === null || row.maxSupplyC === undefined ? "-" : C.formatNumber(row.maxSupplyC, 1); } },
      { key: "fx", label: "fx low", sortable: true, numeric: true, format: function (row) { return row.fx === null || row.fx === undefined ? "-" : C.formatNumber(row.fx, 3); } },
      { key: "energyMwh", label: "Energy MWh", sortable: true, numeric: true, format: function (row) { return row.energyMwh === null || row.energyMwh === undefined ? "-" : C.formatNumber(row.energyMwh, 0); } },
    ],
    record: [
      { key: "title", label: "Record", sortable: false },
      { key: "geo", label: "Geography", sortable: false },
      { key: "carrier", label: "Carrier", sortable: false },
      { key: "energyMwh", label: "Energy MWh", sortable: true, numeric: true, format: function (row) { return C.formatNumber(row.energyMwh, 1); } },
      { key: "fx", label: "fx", sortable: true, numeric: true, format: function (row) { return C.formatNumber(row.fx, 3); } },
      { key: "stage", label: "Stage", sortable: false },
    ],
  };

  function readForm() {
    return {
      job: $("job-type").value,
      duty: $("duty-mwh").value,
      productionLitres: $("production-litres").value,
      scope: $("cost-scope").value,
      otherAnnual: $("other-annual").value,
      capitalAnnual: $("capital-annual").value,
      gasPrice: $("gas-price").value,
      gasUnit: $("gas-unit").value,
      gasHeatContent: $("gas-heat-content").value,
      gasEfficiency: $("gas-efficiency").value,
      gasBasis: $("gas-basis-toggle").checked ? "LHV" : "HHV",
      gasRatio: $("gas-ratio").value,
      electricPrice: $("electric-price").value,
      electricUnit: $("electric-unit").value,
      cop: $("cop").value,
      peakKw: $("peak-kw").value,
      peakRate: $("peak-rate").value,
      resistanceIncluded: $("resistance-toggle").checked,
      // Fixed by the page rather than entered: the reference environment and
      // currency are stated, not chosen, so they still count for the example badge.
      t0: C.CANONICAL_T0_C,
      currency: $("cost-currency").value,
    };
  }

  function writeForm(settings) {
    const s = Object.assign({}, C.DEFAULTS, settings);
    $("job-type").value = s.job;
    $("duty-mwh").value = s.duty;
    $("production-litres").value = s.productionLitres;
    $("cost-scope").value = s.scope;
    $("other-annual").value = s.otherAnnual || 0;
    $("capital-annual").value = s.capitalAnnual || 0;
    $("gas-price").value = s.gasPrice;
    $("gas-unit").value = s.gasUnit;
    $("gas-heat-content").value = s.gasHeatContent;
    $("gas-efficiency").value = s.gasEfficiency;
    $("gas-basis-toggle").checked = s.gasBasis === "LHV";
    $("gas-ratio").value = s.gasRatio;
    $("electric-price").value = s.electricPrice;
    $("electric-unit").value = s.electricUnit;
    $("cop").value = s.cop;
    $("peak-kw").value = s.peakKw;
    $("peak-rate").value = s.peakRate;
    $("resistance-toggle").checked = s.resistanceIncluded !== false;
    syncConditionalRows();
  }

  function isExample(settings) {
    const keys = Object.keys(C.DEFAULTS);
    return keys.every(function (key) {
      const left = settings[key];
      const right = C.DEFAULTS[key];
      return String(left === undefined ? "" : left) === String(right === null ? "" : right);
    });
  }

  function syncConditionalRows() {
    const gasUnit = $("gas-unit").value;
    $("gas-heat-content-row").hidden = !(gasUnit in C.VOLUME_MULTIPLIER);
    $("gas-ratio-row").hidden = $("gas-basis-toggle").checked === false;
    $("other-annual-row").hidden = $("cost-scope").value === "energy";
    $("capital-annual-row").hidden = $("cost-scope").value !== "lifetime";
  }

  function barRow(label, value, max, display, note) {
    return (
      '<div class="costs-bar-row" data-fill="' + (value !== null && max > 0 ? Math.max(Math.min(value / max, 1) * 100, 0).toFixed(2) : "0") + '">' +
        '<span class="costs-bar-label">' + label + "</span>" +
        '<span class="costs-bar-track"><span class="costs-bar-fill"></span></span>' +
        '<span class="costs-bar-value">' + display + "</span>" +
      "</div>" +
      (note ? '<p class="costs-bar-note">' + note + "</p>" : "")
    );
  }

  // Widths are assigned through the CSSOM: the site's CSP forbids inline style
  // attributes, and a style attribute in generated markup would be dropped.
  function paintBars() {
    Array.prototype.forEach.call(document.querySelectorAll("#cost-bars .costs-bar-row"), function (row) {
      const fill = row.querySelector(".costs-bar-fill");
      if (fill) fill.style.width = row.getAttribute("data-fill") + "%";
    });
  }

  function denominatorValue(option) {
    if (state.denominator === "fuel") return { value: option.input, display: option.input === null ? "Need price" : C.formatMoney(option.input) + "/MWh_in" };
    if (state.denominator === "service") return { value: option.perServiceUnit, display: option.perServiceUnit === null ? (option.reason || "No result") : C.formatMoney(option.perServiceUnit) + "/1,000 L" };
    return { value: option.perMwh, display: option.perMwh === null ? (option.reason || "No result") : C.formatMoney(option.perMwh) + "/MWh_th" };
  }

  function renderCalculator() {
    const settings = readForm();
    const result = C.computeScenario(settings);
    // Fall back before pricing anything: the per-unit denominator has no
    // meaning without a production volume, and the bars below must not render
    // "No result" for a job whose delivered cost is perfectly well known.
    $("service-cue").hidden = result.productionAvailable;
    $("tab-service").disabled = !result.productionAvailable;
    if (!result.productionAvailable && state.denominator === "service") {
      state.denominator = "delivered";
      Array.prototype.forEach.call(document.querySelectorAll("[data-denominator]"), function (button) {
        button.setAttribute("aria-selected", String(button.getAttribute("data-denominator") === "delivered"));
      });
    }
    const gas = denominatorValue(result.gas);
    const pump = denominatorValue(result.pump);
    const resistance = denominatorValue(result.resistance);

    $("example-badge").hidden = !isExample(settings);
    $("production-hint").textContent = result.serviceUnits
      ? C.formatNumber(result.mwhPerServiceUnit * 1000, 0) + " kWh_th per 1,000 L processed"
      : "Add a production volume to price the job per 1,000 L";

    const max = Math.max(gas.value || 0, pump.value || 0, $("resistance-toggle").checked ? resistance.value || 0 : 0);
    let html = "";
    html += barRow("Gas boiler", gas.value, max, gas.display, result.gas.reason ? result.gas.reason : "");
    html += barRow("Heat pump", pump.value, max, pump.display, result.pump.reason ? result.pump.reason : "");
    if ($("resistance-toggle").checked) html += barRow("Resistance", resistance.value, max, resistance.display, "");
    $("cost-bars").innerHTML = html;
    paintBars();
    let conclusion;
    if (result.difference === null) {
      conclusion = "Add a price and an efficiency to compare the two options.";
    } else if (result.difference > 0) {
      conclusion = "The heat pump costs " + C.formatMoney(result.difference, 0) + "/year less on these rates.";
    } else if (result.difference < 0) {
      conclusion = "The heat pump costs " + C.formatMoney(-result.difference, 0) + "/year more on these rates.";
    } else {
      conclusion = "Both options cost the same on these rates.";
    }
    $("cost-conclusion").textContent = conclusion;

    $("cost-breakdown").innerHTML = breakdownHtml(result);
    $("resistance-hint").textContent = result.resistance.input === null
      ? "Enter an electricity price."
      : C.formatMoney(result.resistance.input) + "/MWh at 100%: " +
        (result.resistance.perMwh === null ? C.formatMoney(result.resistance.input) + "/MWh" : C.formatMoney(result.resistance.perMwh) + "/MWh") +
        (result.resistance.perServiceUnit === null ? "" : ", " + C.formatMoney(result.resistance.perServiceUnit) + "/1,000 L");
  }

  function breakdownHtml(result) {
    const rows = [];
    const gasInput = result.gas.input;
    rows.push(["Gas bought", gasInput === null ? "Need heat content or price" : C.formatMoney(gasInput, 2) + " per input MWh"]);
    rows.push(["Gas delivered", result.gas.delivered === null ? (result.gas.reason || "Need efficiency") : C.formatMoney(result.gas.delivered, 2) + " per MWh_th"]);
    rows.push(["Heat pump delivered", result.pump.delivered === null ? "-" : C.formatMoney(result.pump.delivered, 2) + " per MWh_th (electricity / COP)"]);
    rows.push(["Annual gas charges", result.gas.annual === null ? "-" : C.formatMoney(result.gas.annual, 0)]);
    rows.push(["Annual heat-pump charges", result.pump.annual === null ? "-" : C.formatMoney(result.pump.annual, 0)]);
    if (result.demandAnnual) rows.push(["Demand charge added", C.formatMoney(result.demandAnnual, 0) + "/year"]);
    if (result.breakEvenKwh !== null) rows.push(["Break-even electricity", C.formatMoney(result.breakEvenKwh, 5) + "/kWh at COP " + C.formatNumber(result.settings.cop, 1)]);
    if (result.quality !== null) rows.push(["Job Exergy Factor", C.formatNumber(result.quality, 3) + " at T0 = 20 C"]);
    return "<dl>" + rows.map(function (row) {
      return "<dt>" + row[0] + "</dt><dd>" + row[1] + "</dd>";
    }).join("") + "</dl>";
  }

  function setDenominator(next) {
    state.denominator = next;
    Array.prototype.forEach.call(document.querySelectorAll("[data-denominator]"), function (button) {
      button.setAttribute("aria-selected", String(button.getAttribute("data-denominator") === next));
    });
    renderCalculator();
  }

  function loadJson(url) {
    return fetch(url, { credentials: "omit" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  }

  function snapshotSources(snapshot) {
    const sources = {};
    ((snapshot && snapshot.sources) || []).forEach(function (source) { sources[source.source_id] = source; });
    return sources;
  }

  function buildRows(snapshot, bundle) {
    const sources = {};
    ((bundle && bundle.meta && bundle.meta.sources) || []).forEach(function (source) { sources[source.source_id] = source; });
    Object.assign(sources, snapshotSources(snapshot));
    const context = { sources: sources };
    const snap = snapshot || {};
    const rows = {
      price: C.normalizeRows("price", snap.prices, context),
      service: C.normalizeRows("service", snap.services, context),
      equipment: C.normalizeRows("equipment", snap.equipment, context)
        .concat(C.normalizeRows("project", snap.projects, context)),
      available_heat: C.normalizeRows(
        "available_heat",
        (snap.available_heat && snap.available_heat.length) ? snap.available_heat : ((bundle && bundle.opportunities) || []),
        context
      ),
      record: C.normalizeRows("record", (bundle && bundle.records) || [], context),
    };
    TABLES.forEach(function (table) { state.rows[table] = C.publicRows(rows[table]); });
  }

  function fillSelect(id, values) {
    const select = $(id);
    const first = select.options[0].outerHTML;
    select.innerHTML = first + values.map(function (value) {
      return '<option value="' + value + '">' + value + "</option>";
    }).join("");
  }

  // State-level codes stay selectable even when the loaded rows hold none, so a
  // filter that legitimately matches nothing shows "0 results" rather than
  // silently disappearing from the list.
  const BASE_GEO = ["US-CA", "US-NV", "US-AK"];

  function refreshFilterOptions() {
    const all = [];
    TABLES.forEach(function (table) { all.push.apply(all, state.rows[table]); });
    const geos = Array.from(new Set(BASE_GEO.concat(all.map(function (row) { return row.geo; }).filter(Boolean)))).sort();
    const carriers = Array.from(new Set(all.map(function (row) { return row.carrier; }).filter(Boolean))).sort();
    fillSelect("filter-geo", geos);
    fillSelect("filter-carrier", carriers);
    $("filter-geo").value = state.filters.geo;
    $("filter-carrier").value = state.filters.carrier;
  }

  function renderTable() {
    const columns = COLUMNS[state.table];
    state.visible = C.filterRows(state.rows[state.table], state.filters);
    if (state.sortKey) state.visible = C.sortRows(state.visible, state.sortKey, state.sortDescending);

    $("browse-head").innerHTML = "<tr>" + columns.map(function (column) {
      if (!column.sortable) return "<th scope=\"col\">" + column.label + "</th>";
      const active = state.sortKey === column.key;
      const marker = active ? (state.sortDescending ? " \u25BC" : " \u25B2") : "";
      return '<th scope="col"><button type="button" class="browse-sort" data-sort="' + column.key + '">' + column.label + marker + "</button></th>";
    }).join("") + "</tr>";

    $("browse-body").innerHTML = state.visible.map(function (row, index) {
      return '<tr data-row="' + index + '" tabindex="0">' + columns.map(function (column) {
        const text = column.format ? column.format(row) : (row[column.key] || "-");
        const cls = column.numeric ? ' class="num"' : "";
        return "<td" + cls + ">" + String(text) + "</td>";
      }).join("") + "</tr>";
    }).join("");

    $("browse-empty").hidden = state.visible.length !== 0;
    $("browse-table").hidden = state.visible.length === 0;
    $("browse-status").textContent = state.visible.length + (state.visible.length === 1 ? " result" : " results");
    if (state.selected !== null && state.selected >= state.visible.length) closeDetail();
  }

  function detailHtml(row) {
    const facts = [];
    function add(label, value) { if (value !== null && value !== undefined && value !== "" && value !== "-") facts.push([label, value]); }
    add("Source", row.sourceName);
    add("Source reference", row.raw.source_record_ref || row.raw.source_id);
    add("Effective start", row.effectiveStart);
    add("Effective end", row.effectiveEnd);
    add("Scope", row.scope);
    add("Attribution", row.attribution);
    add("Region", row.geo);
    add("Carrier", row.carrier);
    add("License", row.license);
    add("Evidence", row.raw.evidence_class);
    add("Quality flag", row.quality);
    add("Production unit", row.productionUnit);
    add("Measure", row.measure);
    if (row.capexUsd !== null && row.capexUsd !== undefined) add("Capex", C.formatMoney(row.capexUsd, 0));
    if (row.savingsUsd !== null && row.savingsUsd !== undefined) add("Annual saving", C.formatMoney(row.savingsUsd, 0) + "/yr");
    if (row.paybackYears !== null && row.paybackYears !== undefined) add("Simple payback", C.formatNumber(row.paybackYears, 1) + " yr");
    if (row.fx !== null && row.fx !== undefined) add("Exergy factor", C.formatNumber(row.fx, 3));
    if (row.energyMwh !== null && row.energyMwh !== undefined) add("Energy", C.formatNumber(row.energyMwh, 1) + " MWh");
    add("Notation", row.notation);
    add("Notes", row.raw.notes);
    const canUse = (row.kind === "price" || row.kind === "service") && row.redistributable === "Y";
    return (
      '<div class="browse-detail-head"><div><strong>' + row.title + "</strong>" +
        '<p class="browse-detail-id">' + (row.id || "") + "</p></div>" +
        '<button type="button" class="browse-button" id="close-detail">Close</button></div>' +
      "<dl>" + facts.map(function (fact) { return "<dt>" + fact[0] + "</dt><dd>" + fact[1] + "</dd>"; }).join("") + "</dl>" +
      (canUse ? '<button type="button" class="browse-button" id="use-in-comparison">Use in comparison</button>' : "")
    );
  }

  function openDetail(index) {
    state.selected = index;
    const row = state.visible[index];
    const detail = $("browse-detail");
    detail.innerHTML = detailHtml(row);
    detail.hidden = false;
    $("close-detail").addEventListener("click", closeDetail);
    const use = $("use-in-comparison");
    if (use) use.addEventListener("click", function () { useInComparison(row); });
  }

  function closeDetail() {
    state.selected = null;
    $("browse-detail").hidden = true;
    $("browse-detail").innerHTML = "";
  }

  const GAS_CARRIERS = { natural_gas: true, gas: true, methane: true, biogas: true, fuel_gas: true };

  function useInComparison(row) {
    let pricePerMwh = null;
    if (row.kind === "price") pricePerMwh = row.pricePerInputMwh;
    if (row.kind === "service") pricePerMwh = row.inputPrice;
    if (pricePerMwh === null || pricePerMwh === undefined) return;
    if (row.kind === "service" && row.cop) {
      $("electric-price").value = (pricePerMwh / 1000).toFixed(5);
      $("electric-unit").value = "kWh";
      $("cop").value = row.cop;
    } else if (row.carrier && GAS_CARRIERS[String(row.carrier).toLowerCase()]) {
      $("gas-price").value = pricePerMwh.toFixed(2);
      $("gas-unit").value = "MWh";
    } else {
      $("electric-price").value = (pricePerMwh / 1000).toFixed(5);
      $("electric-unit").value = "kWh";
    }
    syncConditionalRows();
    renderCalculator();
    document.querySelector(".costs-card").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function exportVisible() {
    const columns = COLUMNS[state.table].map(function (column) {
      return { label: column.label, value: column.format ? function (row) { return column.format(row); } : column.key };
    }).concat([{ label: "Source", value: "sourceName" }, { label: "License", value: "license" }]);
    const exportable = state.visible.filter(function (row) { return row.redistributable === "Y" && row.quality !== "example"; });
    download("energy-costs-" + state.table + ".csv", C.toCsv(exportable, columns));
  }

  function download(name, contents) {
    const blob = new Blob([contents], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  function readFilters() {
    state.filters = {
      geo: $("filter-geo").value,
      carrier: $("filter-carrier").value,
      maxTempC: $("filter-max-temp").value,
      query: $("filter-search").value,
    };
    renderTable();
  }

  function clearFilters() {
    $("filter-geo").value = "";
    $("filter-carrier").value = "";
    $("filter-max-temp").value = "";
    $("filter-search").value = "";
    state.sortKey = null;
    readFilters();
  }

  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll("#cost-form input, #cost-form select"), function (element) {
      element.addEventListener("input", renderCalculator);
      element.addEventListener("change", function () { syncConditionalRows(); renderCalculator(); });
    });
    $("reset-example").addEventListener("click", function () { writeForm(C.DEFAULTS); renderCalculator(); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-denominator]"), function (button) {
      button.addEventListener("click", function () { setDenominator(button.getAttribute("data-denominator")); });
    });
    Array.prototype.forEach.call(document.querySelectorAll("#browse-tabs [data-table]"), function (button) {
      button.addEventListener("click", function () {
        state.table = button.getAttribute("data-table");
        state.sortKey = null;
        closeDetail();
        Array.prototype.forEach.call(document.querySelectorAll("#browse-tabs [data-table]"), function (other) {
          other.setAttribute("aria-selected", String(other === button));
        });
        renderTable();
      });
    });
    ["filter-geo", "filter-carrier", "filter-max-temp", "filter-search"].forEach(function (id) {
      $(id).addEventListener("input", readFilters);
      $(id).addEventListener("change", readFilters);
    });
    $("clear-filters").addEventListener("click", clearFilters);
    $("clear-filters-empty").addEventListener("click", clearFilters);
    $("export-visible-csv").addEventListener("click", exportVisible);
    $("browse-head").addEventListener("click", function (event) {
      const button = event.target.closest("[data-sort]");
      if (!button) return;
      const key = button.getAttribute("data-sort");
      state.sortDescending = state.sortKey === key ? !state.sortDescending : true;
      state.sortKey = key;
      renderTable();
    });
    function activate(event) {
      const row = event.target.closest("tr[data-row]");
      if (row) openDetail(Number(row.getAttribute("data-row")));
    }
    $("browse-body").addEventListener("click", activate);
    $("browse-body").addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(event); }
    });
  }

  function init() {
    bind();
    writeForm(C.DEFAULTS);
    renderCalculator();
    const snapshot = window.EXERGY_FACTOR_COMPANION_SNAPSHOT
      ? Promise.resolve(window.EXERGY_FACTOR_COMPANION_SNAPSHOT)
      : loadJson(SNAPSHOT_FALLBACK).catch(function () { return null; });
    Promise.all([snapshot, loadJson(BUNDLE_URL).catch(function () { return null; })]).then(function (values) {
      state.snapshot = values[0];
      state.bundle = values[1];
      buildRows(state.snapshot, state.bundle);
      refreshFilterOptions();
      renderTable();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.EXERGY_FACTOR_ENERGY_COSTS_PAGE = { state: state, renderCalculator: renderCalculator, renderTable: renderTable };
})();
