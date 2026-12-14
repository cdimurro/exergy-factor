/* Energy Cost Analysis page: universal fuel-cost comparison.
   Every number stays in this tab; nothing is submitted. */
(function () {
  "use strict";

  const C = window.EXERGY_FACTOR_ENERGY_COSTS;
  if (!C) return;

  const $ = function (id) { return document.getElementById(id); };
  const OPTION_KEYS = ["a", "b"];

  const state = {
    denominator: "delivered",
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
    // Defaults can carry more entries than the page has rows; rows win by position.
    const source = d.options || C.OPTION_DEFAULTS.options;
    OPTION_KEYS.forEach(function (key, index) {
      const opt = source[index] || {};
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
  }

  function init() {
    bind();
    writeForm(C.OPTION_DEFAULTS);
    renderCalculator();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.EXERGY_FACTOR_ENERGY_COSTS_PAGE = { state: state, renderCalculator: renderCalculator };
})();
