/* Energy Cost Analysis page: universal fuel-cost comparison and public
   database browser. Every number stays in this tab; nothing is submitted. */
(function () {
  "use strict";

  const C = window.EXERGY_FACTOR_ENERGY_COSTS;
  if (!C) return;

  const $ = function (id) { return document.getElementById(id); };
  const TABLES = ["price", "service", "equipment", "available_heat", "record"];
  const OPTION_KEYS = ["a", "b", "c"];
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
      { key: "title", label: "Application", sortable: false },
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

  function escapeHtml(text) {
    return String(text || "").replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  function readForm() {
    return {
      displayUnit: $("display-unit").value,
      options: OPTION_KEYS.map(function (key) {
        return {
          key: key,
          fuel: $("opt-" + key + "-fuel").value,
          equipment: $("opt-" + key + "-equip").value,
          price: $("opt-" + key + "-price").value,
          unit: $("opt-" + key + "-unit").value,
          heatContent: $("opt-" + key + "-heat").value,
          efficiency: $("opt-" + key + "-eff").value,
          efficiencyType: $("opt-" + key + "-eff-type").value,
        };
      }),
    };
  }

  function writeForm(defaults) {
    const d = defaults || C.OPTION_DEFAULTS;
    $("display-unit").value = d.displayUnit || "kWh";
    (d.options || C.OPTION_DEFAULTS.options).forEach(function (opt, index) {
      const key = opt.key || OPTION_KEYS[index];
      $("opt-" + key + "-fuel").value = opt.fuel || "custom";
      $("opt-" + key + "-equip").value = opt.equipment || "custom";
      $("opt-" + key + "-price").value = opt.price;
      $("opt-" + key + "-unit").value = opt.unit;
      $("opt-" + key + "-heat").value = opt.heatContent || "";
      $("opt-" + key + "-eff").value = opt.efficiency;
      $("opt-" + key + "-eff-type").value = opt.efficiencyType || "pct";
    });
    syncConditionalRows();
  }

  function applyEquipmentDefaults(key) {
    const fuel = $("opt-" + key + "-fuel").value;
    const equip = $("opt-" + key + "-equip").value;
    const preset = C.defaultEfficiencyFor(fuel, equip);
    $("opt-" + key + "-eff").value = preset.efficiency;
    $("opt-" + key + "-eff-type").value = preset.efficiencyType;
  }

  function applyFuelDefaults(key) {
    const fuel = $("opt-" + key + "-fuel").value;
    const equip = $("opt-" + key + "-equip").value;
    const unitEl = $("opt-" + key + "-unit");
    if (fuel === "electricity" && (unitEl.value in C.VOLUME_MULTIPLIER)) {
      unitEl.value = "kWh";
    } else if (C.FUEL_TYPES[fuel] && C.FUEL_TYPES[fuel].defaultUnit) {
      unitEl.value = C.FUEL_TYPES[fuel].defaultUnit;
    }
    if (C.EQUIPMENT_TYPES[equip] && C.EQUIPMENT_TYPES[equip].electricEfficiency) {
      applyEquipmentDefaults(key);
    }
  }

  function syncConditionalRows() {
    OPTION_KEYS.forEach(function (key) {
      const unit = $("opt-" + key + "-unit").value;
      $("opt-" + key + "-heat-row").hidden = !(unit in C.VOLUME_MULTIPLIER);
    });
  }

  function barRow(label, value, max, display, note) {
    return (
      '<div class="costs-bar-row" data-fill="' + (value !== null && max > 0 ? Math.max(Math.min(value / max, 1) * 100, 0).toFixed(2) : "0") + '">' +
        '<span class="costs-bar-label">' + escapeHtml(label) + "</span>" +
        '<span class="costs-bar-track"><span class="costs-bar-fill"></span></span>' +
        '<span class="costs-bar-value">' + escapeHtml(display) + "</span>" +
      "</div>" +
      (note ? '<p class="costs-bar-note">' + escapeHtml(note) + "</p>" : "")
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

  function moneyDecimals(value, displayUnit) {
    if (displayUnit === "kWh" || Math.abs(value) < 0.5) return 3;
    return 2;
  }

  function formatUnitCost(value, displayUnit, unitLabel) {
    if (value === null) return null;
    return C.formatMoney(value, moneyDecimals(value, displayUnit)) + "/" + unitLabel;
  }

  function renderCalculator() {
    const settings = readForm();
    const result = C.compareOptions(settings.options, settings.displayUnit);
    const values = result.options.map(function (opt) {
      const raw = state.denominator === "purchased" ? opt.purchased : opt.delivered;
      const reason = state.denominator === "purchased" ? (opt.inputReason || "Need price") : (opt.reason || "No result");
      return {
        label: opt.label,
        value: raw,
        display: raw === null ? reason : formatUnitCost(raw, result.displayUnit, result.unitLabel),
        note: "",
      };
    });

    const max = Math.max.apply(null, [0].concat(values.map(function (item) { return item.value || 0; })));
    $("cost-bars").innerHTML = values.map(function (item) {
      return barRow(item.label, item.value, max, item.display, item.note);
    }).join("");
    paintBars();

    let conclusion;
    if (result.ranked.length < 2) {
      conclusion = "Enter prices and efficiencies for at least two options to compare.";
    } else {
      const best = result.ranked[0];
      const second = result.ranked[1];
      const diff = second.delivered - best.delivered;
      if (diff < 1e-9) {
        conclusion = "The lowest options cost the same per delivered " + result.unitLabel + ".";
      } else {
        conclusion = best.label + " is lowest on delivered cost (" +
          formatUnitCost(best.delivered, result.displayUnit, result.unitLabel) + "), " +
          formatUnitCost(diff, result.displayUnit, result.unitLabel) + " less than " + second.label + ".";
      }
    }
    $("cost-conclusion").textContent = conclusion;
    $("cost-breakdown").innerHTML = breakdownHtml(result);
  }

  function breakdownHtml(result) {
    const rows = result.options.map(function (opt) {
      const effText = opt.efficiency === null ? "-" : (opt.efficiencyType === "cop" ? "COP " + C.formatNumber(opt.efficiency, 2) : C.formatNumber(opt.efficiency, 0) + "%");
      const bought = opt.purchased === null ? (opt.inputReason || "Need price") : formatUnitCost(opt.purchased, result.displayUnit, result.unitLabel);
      const delivered = opt.delivered === null ? (opt.reason || "Need efficiency") : formatUnitCost(opt.delivered, result.displayUnit, result.unitLabel);
      return [opt.label, "Purchased: " + bought + " · Efficiency: " + effText + " · Delivered: " + delivered];
    });
    rows.push(["Unit basis", "Exact energy unit conversions (1 MWh = 1,000 kWh = 3.6 GJ)"]);
    return "<dl>" + rows.map(function (row) {
      return "<dt>" + escapeHtml(row[0]) + "</dt><dd>" + escapeHtml(row[1]) + "</dd>";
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
      $("opt-b-fuel").value = "electricity";
      $("opt-b-equip").value = "heat_pump";
      $("opt-b-price").value = (pricePerMwh / 1000).toFixed(5);
      $("opt-b-unit").value = "kWh";
      $("opt-b-eff").value = row.cop;
      $("opt-b-eff-type").value = "cop";
    } else if (row.carrier && GAS_CARRIERS[String(row.carrier).toLowerCase()]) {
      $("opt-a-fuel").value = "natural_gas";
      $("opt-a-price").value = pricePerMwh.toFixed(2);
      $("opt-a-unit").value = "MWh";
    } else {
      $("opt-c-fuel").value = "electricity";
      $("opt-c-price").value = (pricePerMwh / 1000).toFixed(5);
      $("opt-c-unit").value = "kWh";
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
    OPTION_KEYS.forEach(function (key) {
      $("opt-" + key + "-fuel").addEventListener("change", function () {
        applyFuelDefaults(key);
        syncConditionalRows();
        renderCalculator();
      });
      $("opt-" + key + "-equip").addEventListener("change", function () {
        applyEquipmentDefaults(key);
        syncConditionalRows();
        renderCalculator();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll("#cost-form input, #cost-form select, #display-unit"), function (element) {
      element.addEventListener("input", renderCalculator);
      element.addEventListener("change", function () { syncConditionalRows(); renderCalculator(); });
    });
    $("reset-example").addEventListener("click", function () { writeForm(C.OPTION_DEFAULTS); renderCalculator(); });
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
    writeForm(C.OPTION_DEFAULTS);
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
