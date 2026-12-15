/* Equipment Analysis page: compare fuel + equipment conversion efficiencies
   (1st-law and 2nd-law exergy efficiency) for a shared end-use service. */
(function () {
  "use strict";

  const C = window.EXERGY_FACTOR_ENERGY_COSTS;
  const E = window.EXERGY_FACTOR_EQUIPMENT;
  if (!C || !E) return;

  const $ = function (id) { return document.getElementById(id); };
  const MAX_ROWS = 6;
  const FUEL_KEYS = Object.keys(C.FUEL_TYPES);
  const EQUIP_KEYS = Object.keys(C.EQUIPMENT_TYPES);

  const state = {
    presetId: "heating",
    service: "space_heating",
    deliveryC: 45,
    ambientC: 20,
    customOutputFx: 0.5,
    outputQty: 1,
    outputUnit: "MWh",
    rows: [],
    lastResult: null,
  };

  function escapeHtml(text) {
    return String(text || "").replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  function formatQty(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "-";
    if (Math.abs(value) >= 100) return C.formatNumber(value, 1);
    if (Math.abs(value) >= 10) return C.formatNumber(value, 2);
    return C.formatNumber(value, 3);
  }

  function buildFuelOptionsHtml(selectedFuel) {
    return FUEL_KEYS.map(function (key) {
      const sel = key === selectedFuel ? " selected" : "";
      return '<option value="' + escapeHtml(key) + '"' + sel + ">" + escapeHtml(C.FUEL_TYPES[key].label) + "</option>";
    }).join("");
  }

  function buildEquipmentOptionsHtml(fuelKey, selectedEquip) {
    const compat = E.compatibleEquipmentForFuel(fuelKey);
    const other = EQUIP_KEYS.filter(function (k) { return compat.indexOf(k) === -1; });
    const renderOpts = function (keys) {
      return keys.map(function (key) {
        const sel = key === selectedEquip ? " selected" : "";
        return '<option value="' + escapeHtml(key) + '"' + sel + ">" + escapeHtml(C.EQUIPMENT_TYPES[key].label) + "</option>";
      }).join("");
    };
    if (!other.length) return renderOpts(compat);
    return '<optgroup label="Recommended for ' + escapeHtml(C.FUEL_TYPES[fuelKey].label) + '">' +
      renderOpts(compat) +
      '</optgroup><optgroup label="Other equipment">' +
      renderOpts(other) +
      "</optgroup>";
  }

  function syncServiceControls() {
    const svc = E.SERVICES[state.service] || E.SERVICES.custom;
    $("equip-service").value = state.service;
    $("equip-output-qty").value = state.outputQty;
    $("equip-output-unit").value = state.outputUnit;

    const isThermal = svc.kind === "heat" || svc.kind === "cooling";
    const isCustom = svc.kind === "custom";
    $("equip-delivery-wrap").hidden = !isThermal;
    $("equip-ambient-wrap").hidden = !isThermal;
    $("equip-custom-fx-wrap").hidden = !isCustom;
    $("equip-delivery-label").textContent = svc.kind === "cooling" ? "Cooling temp (°C)" : "Delivery temp (°C)";
    if (isThermal) {
      $("equip-delivery-c").value = state.deliveryC !== null && state.deliveryC !== "" ? state.deliveryC : svc.defaultDeliveryC;
      $("equip-ambient-c").value = state.ambientC !== null && state.ambientC !== "" ? state.ambientC : svc.defaultAmbientC;
    }
    if (isCustom) {
      $("equip-custom-fx").value = state.customOutputFx;
    }
  }

  function renderPresetPills() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-preset]"), function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-preset") === state.presetId));
    });
  }

  function renderRows() {
    const container = $("equip-rows");
    const canRemove = state.rows.length > 2;
    container.innerHTML = state.rows.map(function (row, idx) {
      const side = String.fromCharCode(65 + idx);
      return (
        '<div class="equip-row" data-row-index="' + idx + '">' +
          '<div class="compare-side-label" aria-hidden="true">' + side + "</div>" +
          '<div class="field-row">' +
            '<div class="field-label"><label for="eq-' + idx + '-fuel">Fuel / Source</label></div>' +
            '<select id="eq-' + idx + '-fuel" data-field="fuel" aria-label="Option ' + side + ' fuel type">' +
              buildFuelOptionsHtml(row.fuel) +
            "</select>" +
          "</div>" +
          '<div class="field-row">' +
            '<div class="field-label"><label for="eq-' + idx + '-equip">Equipment type</label></div>' +
            '<select id="eq-' + idx + '-equip" data-field="equipment" aria-label="Option ' + side + ' equipment type">' +
              buildEquipmentOptionsHtml(row.fuel, row.equipment) +
            "</select>" +
          "</div>" +
          '<div class="field-row">' +
            '<div class="field-label"><label for="eq-' + idx + '-eff">Efficiency</label></div>' +
            '<div class="input-pair">' +
              '<input id="eq-' + idx + '-eff" data-field="efficiency" type="number" min="0" step="any" inputmode="decimal" value="' + escapeHtml(row.efficiency) + '" aria-label="Option ' + side + ' efficiency" />' +
              '<select id="eq-' + idx + '-eff-type" data-field="efficiencyType" aria-label="Option ' + side + ' efficiency unit">' +
                '<option value="pct"' + (row.efficiencyType === "pct" ? " selected" : "") + ">%</option>" +
                '<option value="cop"' + (row.efficiencyType === "cop" ? " selected" : "") + ">COP</option>" +
              "</select>" +
            "</div>" +
          "</div>" +
          '<button type="button" class="row-remove-btn" data-remove="' + idx + '" aria-label="Remove option ' + side + '"' + (canRemove ? "" : " disabled") + ">Remove</button>" +
        "</div>"
      );
    }).join("");
    $("add-equip-row").disabled = state.rows.length >= MAX_ROWS;
  }

  function renderResults() {
    const result = E.evaluateEquipmentComparison({
      service: state.service,
      deliveryC: state.deliveryC,
      ambientC: state.ambientC,
      customOutputFx: state.customOutputFx,
      outputQty: state.outputQty,
      outputUnit: state.outputUnit,
      options: state.rows,
    });
    state.lastResult = result;

    // Service meta line
    const meta = $("equip-service-meta");
    if (result.error) {
      meta.textContent = result.error;
    } else {
      const fxText = "Output Exergy Factor: fx = " + C.formatNumber(result.outputFx, 3);
      const carnotText = result.service.kind === "heat" || result.service.kind === "cooling"
        ? " · Carnot max COP = " + C.formatNumber(result.carnotLimit, 1)
        : "";
      meta.textContent = result.outputBasis + " · " + fxText + carnotText;
    }

    const notice = $("equip-warning");
    if (result.serviceWarning) {
      notice.textContent = result.serviceWarning;
      notice.hidden = false;
    } else {
      notice.hidden = true;
      notice.textContent = "";
    }

    const bestKey = result.ranked.length ? result.ranked[0].side : null;
    const displayList = result.ranked.length ? result.ranked.concat(result.options.filter(function (o) { return !o.valid; })) : result.options;

    if (result.error) {
      $("equip-results").innerHTML = '<p class="equip-notice">' + escapeHtml(result.error) + "</p>";
      $("equip-summary-input").textContent = "Check service temperatures and target output.";
      $("equip-summary-exergy").textContent = "";
      updateHandoffLink();
      return;
    }

    $("equip-results").innerHTML =
      '<div class="equip-result-head">' +
        "<span>Equipment Option</span>" +
        "<span>Input Needed</span>" +
        "<span>1st-Law Eff.</span>" +
        "<span>Exergy Eff.</span>" +
        "<span>Useful Exergy vs. Destroyed</span>" +
      "</div>" +
      displayList.map(function (item) {
        const isBest = item.valid && item.side === bestKey && result.ranked.length >= 2;
        const firstLawLabel = item.efficiency === null
          ? "-"
          : (item.efficiencyType === "cop"
            ? "COP " + C.formatNumber(item.efficiency, 2)
            : C.formatNumber(item.efficiency, 0) + "%");
        const firstLawSub = item.efficiencyType === "cop" && item.firstLawPct !== null
          ? C.formatNumber(item.firstLawPct, 0) + "% thermal"
          : "fx_in = " + C.formatNumber(item.fxIn, 2);
        const badges =
          (isBest ? '<span class="winner-badge">Highest efficiency</span>' : "") +
          (item.exceedsCarnot ? '<span class="warn-badge">Exceeds Carnot limit (' + C.formatNumber(item.carnotMaxRatio, 1) + ")</span>" : "") +
          (!item.compatibleFuel ? '<span class="warn-badge">Check fuel match</span>' : "");

        const usefulW = item.usefulSharePct !== null ? item.usefulSharePct.toFixed(1) : "0";
        const destW = item.destroyedSharePct !== null ? item.destroyedSharePct.toFixed(1) : "100";
        const barHtml = item.valid
          ? (
            '<div class="equip-split-cell">' +
              '<span class="compare-quality-meter" role="img" aria-label="' + usefulW + '% useful exergy, ' + destW + '% exergy destroyed">' +
                '<svg class="compare-quality-chart" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">' +
                  '<rect class="compare-quality-track" x="0" y="0" width="100" height="14"></rect>' +
                  '<rect class="compare-quality-accessible" x="0" y="0" width="' + usefulW + '" height="14"></rect>' +
                  '<rect class="compare-quality-anergy" x="' + usefulW + '" y="0" width="' + destW + '" height="14"></rect>' +
                "</svg>" +
              "</span>" +
              '<div class="equip-split-labels">' +
                '<span class="accessible">Useful ' + usefulW + "%</span>" +
                '<span class="inaccessible">Destroyed ' + destW + "%</span>" +
              "</div>" +
            "</div>"
          )
          : '<div class="equip-split-cell"><span class="equip-num-sub">Enter a positive efficiency</span></div>';

        return (
          '<div class="equip-result-row">' +
            '<div class="equip-option-title">' +
              '<span class="compare-side-label" aria-hidden="true">' + escapeHtml(item.side) + "</span>" +
              '<div class="equip-option-meta"><span>' + escapeHtml(item.label) + "</span>" +
              badges +
            "</div></div>" +
            '<div class="equip-num' + (isBest ? " is-best" : "") + '">' +
              (item.valid ? escapeHtml(formatQty(item.inputRequired) + " " + result.outputUnitLabel) : "-") +
              (item.valid ? '<span class="equip-num-sub">for ' + escapeHtml(formatQty(result.outputQty) + " " + result.outputUnitLabel) + " out</span>" : "") +
            "</div>" +
            '<div class="equip-num">' +
              escapeHtml(firstLawLabel) +
              '<span class="equip-num-sub">' + escapeHtml(firstLawSub) + "</span>" +
            "</div>" +
            '<div class="equip-num' + (isBest ? " is-best" : "") + '">' +
              (item.valid ? C.formatNumber(item.exergyEfficiencyPct, 1) + "%" : "-") +
              (item.valid ? '<span class="equip-num-sub">2nd law</span>' : "") +
            "</div>" +
            barHtml +
          "</div>"
        );
      }).join("");

    if (result.ranked.length < 2) {
      $("equip-summary-input").textContent = "Enter efficiencies for at least two equipment options to compare.";
      $("equip-summary-exergy").textContent = "";
    } else {
      const best = result.ranked[0];
      const worst = result.ranked[result.ranked.length - 1];
      const inputRatio = worst.inputRequired / best.inputRequired;
      const exRatio = best.exergyEfficiency / worst.exergyEfficiency;
      if (Math.abs(inputRatio - 1) < 1e-3 && Math.abs(exRatio - 1) < 1e-3) {
        $("equip-summary-input").textContent = "All compared options require the same input energy for " + formatQty(result.outputQty) + " " + result.outputUnitLabel + " of " + result.service.label.toLowerCase() + ".";
        $("equip-summary-exergy").textContent = "Exergy efficiency is equal at " + C.formatNumber(best.exergyEfficiencyPct, 1) + "%.";
      } else {
        $("equip-summary-input").textContent = best.label + " uses " + C.formatNumber(inputRatio, 2) + "x less input energy than " + worst.label + " (" + formatQty(best.inputRequired) + " vs. " + formatQty(worst.inputRequired) + " " + result.outputUnitLabel + ") for the same " + result.service.label.toLowerCase() + ".";
        $("equip-summary-exergy").textContent = best.label + " achieves " + C.formatNumber(best.exergyEfficiencyPct, 1) + "% exergy efficiency (" + C.formatNumber(exRatio, 2) + "x higher than " + worst.label + " at " + C.formatNumber(worst.exergyEfficiencyPct, 1) + "%).";
      }
    }
    updateHandoffLink();
  }

  function updateHandoffLink() {
    const handoff = $("handoff-to-costs");
    if (!handoff) return;
    const qs = E.encodeHandoffParams(state.rows, {
      preset: state.presetId || "",
      usage: state.outputQty,
      usage_unit: state.outputUnit,
    });
    handoff.setAttribute("href", "energy-costs.html?" + qs);
  }

  function loadPreset(presetId) {
    const preset = E.SCENARIO_PRESETS[presetId] || E.SCENARIO_PRESETS.heating;
    state.presetId = preset.id;
    state.service = preset.service;
    state.deliveryC = preset.deliveryC;
    state.ambientC = preset.ambientC;
    state.outputQty = preset.outputQty;
    state.outputUnit = preset.outputUnit;
    state.rows = preset.options.map(function (opt) {
      return {
        fuel: opt.fuel,
        equipment: opt.equipment,
        efficiency: opt.efficiency,
        efficiencyType: opt.efficiencyType,
        price: opt.price,
        unit: opt.unit,
      };
    });
    syncServiceControls();
    renderPresetPills();
    renderRows();
    renderResults();
  }

  function applyQueryParams() {
    const decoded = E.decodeHandoffParams(window.location.search);
    if (decoded.options.length >= 2) {
      state.presetId = "";
      if (decoded.service && E.SERVICES[decoded.service]) state.service = decoded.service;
      if (decoded.deliveryC !== null && decoded.deliveryC !== "") state.deliveryC = Number(decoded.deliveryC);
      if (decoded.ambientC !== null && decoded.ambientC !== "") state.ambientC = Number(decoded.ambientC);
      if (decoded.outputQty !== null && decoded.outputQty !== "") state.outputQty = Number(decoded.outputQty);
      if (decoded.outputUnit && (decoded.outputUnit in C.MWH_PER_UNIT)) state.outputUnit = decoded.outputUnit;
      state.rows = decoded.options.slice(0, MAX_ROWS).map(function (o) {
        const effFallback = C.defaultEfficiencyFor(o.fuel, o.equipment);
        return {
          fuel: C.FUEL_TYPES[o.fuel] ? o.fuel : "custom",
          equipment: C.EQUIPMENT_TYPES[o.equipment] ? o.equipment : "custom",
          efficiency: o.efficiency !== "" ? Number(o.efficiency) : effFallback.efficiency,
          efficiencyType: o.efficiency !== "" ? o.efficiencyType : effFallback.efficiencyType,
          price: o.price !== "" ? Number(o.price) : "",
          unit: o.unit || (C.FUEL_TYPES[o.fuel] ? C.FUEL_TYPES[o.fuel].defaultUnit : "kWh"),
        };
      });
      syncServiceControls();
      renderPresetPills();
      renderRows();
      renderResults();
      return true;
    }
    if (decoded.preset && E.SCENARIO_PRESETS[decoded.preset]) {
      loadPreset(decoded.preset);
      return true;
    }
    return false;
  }

  function showStatus(msg) {
    const el = $("equip-copy-status");
    if (!el) return;
    el.textContent = msg;
    clearTimeout(showStatus._t);
    showStatus._t = setTimeout(function () { el.textContent = ""; }, 2600);
  }

  function copySummary() {
    const r = state.lastResult;
    if (!r || !r.ranked.length) return;
    const lines = [
      "Equipment Efficiency Comparison (" + r.service.label + ", target " + formatQty(r.outputQty) + " " + r.outputUnitLabel + ")",
      r.outputBasis + " | fx_out = " + C.formatNumber(r.outputFx, 3),
    ];
    r.ranked.forEach(function (item) {
      const eff = item.efficiencyType === "cop" ? "COP " + C.formatNumber(item.efficiency, 2) : C.formatNumber(item.efficiency, 0) + "%";
      lines.push(item.side + ". " + item.label + ": " + formatQty(item.inputRequired) + " " + r.outputUnitLabel + " in | 1st-law " + eff + " | Exergy eff. " + C.formatNumber(item.exergyEfficiencyPct, 1) + "%");
    });
    lines.push($("equip-summary-input").textContent);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lines.join("\n")).then(function () { showStatus("Summary copied."); });
    }
  }

  function copyLink() {
    const qs = E.encodeHandoffParams(state.rows, {
      service: state.service,
      t_out: state.deliveryC,
      t0: state.ambientC,
      qty: state.outputQty,
      out_unit: state.outputUnit,
    });
    const url = window.location.origin + window.location.pathname + "?" + qs;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { showStatus("Link copied."); });
    }
  }

  function exportCsv() {
    const r = state.lastResult;
    if (!r) return;
    const cols = [
      { label: "Side", value: "side" },
      { label: "Option", value: "label" },
      { label: "Service", value: function () { return r.service.label; } },
      { label: "Target Output (" + r.outputUnitLabel + ")", value: function () { return r.outputQty; } },
      { label: "Input Required (" + r.outputUnitLabel + ")", value: "inputRequired" },
      { label: "1st-Law Efficiency", value: function (row) { return row.efficiencyType === "cop" ? "COP " + row.efficiency : row.efficiency + "%"; } },
      { label: "Input fx", value: "fxIn" },
      { label: "Output fx", value: "fxOut" },
      { label: "Exergy Efficiency (%)", value: function (row) { return row.exergyEfficiencyPct !== null ? Number(row.exergyEfficiencyPct.toFixed(2)) : ""; } },
      { label: "Exergy Destroyed (%)", value: function (row) { return row.destroyedSharePct !== null ? Number(row.destroyedSharePct.toFixed(2)) : ""; } },
    ];
    const blob = new Blob([C.toCsv(r.options, cols)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "equipment-efficiency-comparison.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function exportPng() {
    const r = state.lastResult;
    if (!r || !r.ranked.length) return;
    const canvas = document.createElement("canvas");
    const width = 960;
    const height = 190 + r.ranked.length * 76 + 80;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f8faf7";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#0a4f4a";
    ctx.font = "700 24px Inter, Arial, sans-serif";
    ctx.fillText("Exergy Factor — Equipment Efficiency Comparison", 36, 48);
    ctx.fillStyle = "#586761";
    ctx.font = "500 15px Inter, Arial, sans-serif";
    ctx.fillText(r.service.label + " · Target " + formatQty(r.outputQty) + " " + r.outputUnitLabel + " · " + r.outputBasis, 36, 76);

    let y = 118;
    r.ranked.forEach(function (item) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(36, y, width - 72, 62);
      ctx.strokeStyle = "#cbd8d3";
      ctx.strokeRect(36, y, width - 72, 62);
      ctx.fillStyle = "#17201d";
      ctx.font = "700 16px Inter, Arial, sans-serif";
      ctx.fillText(item.side + ". " + item.label, 52, y + 25);
      ctx.fillStyle = "#586761";
      ctx.font = "500 13px monospace";
      const eff = item.efficiencyType === "cop" ? "COP " + C.formatNumber(item.efficiency, 2) : C.formatNumber(item.efficiency, 0) + "%";
      ctx.fillText("Input: " + formatQty(item.inputRequired) + " " + r.outputUnitLabel + "   |   1st-Law: " + eff + "   |   Exergy Eff: " + C.formatNumber(item.exergyEfficiencyPct, 1) + "%", 52, y + 48);
      const barX = 650;
      const barW = 250;
      const greenW = (item.usefulSharePct / 100) * barW;
      ctx.fillStyle = "#b2372f";
      ctx.fillRect(barX, y + 23, barW, 16);
      ctx.fillStyle = "#16803d";
      ctx.fillRect(barX, y + 23, greenW, 16);
      y += 74;
    });

    ctx.fillStyle = "#0a4f4a";
    ctx.font = "600 14px Inter, Arial, sans-serif";
    ctx.fillText($("equip-summary-exergy").textContent.slice(0, 110), 36, height - 34);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "equipment-efficiency-comparison.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-preset]"), function (btn) {
      btn.addEventListener("click", function () {
        loadPreset(btn.getAttribute("data-preset"));
      });
    });

    $("equip-service").addEventListener("change", function () {
      state.presetId = "";
      state.service = $("equip-service").value;
      const svc = E.SERVICES[state.service] || E.SERVICES.custom;
      if (svc.defaultDeliveryC !== null) state.deliveryC = svc.defaultDeliveryC;
      state.ambientC = svc.defaultAmbientC;
      syncServiceControls();
      renderPresetPills();
      renderResults();
    });

    ["equip-output-qty", "equip-output-unit", "equip-delivery-c", "equip-ambient-c", "equip-custom-fx"].forEach(function (id) {
      const el = $(id);
      const handler = function () {
        state.outputQty = $("equip-output-qty").value;
        state.outputUnit = $("equip-output-unit").value;
        state.deliveryC = $("equip-delivery-c").value;
        state.ambientC = $("equip-ambient-c").value;
        state.customOutputFx = $("equip-custom-fx").value;
        renderResults();
      };
      el.addEventListener("input", handler);
      el.addEventListener("change", handler);
    });

    $("equip-rows").addEventListener("change", function (event) {
      const rowEl = event.target.closest("[data-row-index]");
      if (!rowEl) return;
      const idx = Number(rowEl.getAttribute("data-row-index"));
      const field = event.target.getAttribute("data-field");
      const row = state.rows[idx];
      if (!row || !field) return;
      state.presetId = "";
      renderPresetPills();

      if (field === "fuel") {
        row.fuel = event.target.value;
        if (!E.isCompatiblePair(row.fuel, row.equipment)) {
          const compat = E.compatibleEquipmentForFuel(row.fuel);
          row.equipment = compat[0] || "custom";
        }
        const preset = C.defaultEfficiencyFor(row.fuel, row.equipment);
        row.efficiency = preset.efficiency;
        row.efficiencyType = preset.efficiencyType;
        row.unit = C.FUEL_TYPES[row.fuel] ? C.FUEL_TYPES[row.fuel].defaultUnit : "kWh";
        renderRows();
        renderResults();
      } else if (field === "equipment") {
        row.equipment = event.target.value;
        const preset = C.defaultEfficiencyFor(row.fuel, row.equipment);
        row.efficiency = preset.efficiency;
        row.efficiencyType = preset.efficiencyType;
        renderRows();
        renderResults();
      } else if (field === "efficiencyType") {
        row.efficiencyType = event.target.value;
        renderResults();
      }
    });

    $("equip-rows").addEventListener("input", function (event) {
      const rowEl = event.target.closest("[data-row-index]");
      if (!rowEl) return;
      const idx = Number(rowEl.getAttribute("data-row-index"));
      const field = event.target.getAttribute("data-field");
      if (field === "efficiency" && state.rows[idx]) {
        state.presetId = "";
        renderPresetPills();
        state.rows[idx].efficiency = event.target.value;
        renderResults();
      }
    });

    $("equip-rows").addEventListener("click", function (event) {
      const removeBtn = event.target.closest("[data-remove]");
      if (!removeBtn || state.rows.length <= 2) return;
      const idx = Number(removeBtn.getAttribute("data-remove"));
      state.presetId = "";
      state.rows.splice(idx, 1);
      renderPresetPills();
      renderRows();
      renderResults();
    });

    $("add-equip-row").addEventListener("click", function () {
      if (state.rows.length >= MAX_ROWS) return;
      state.presetId = "";
      state.rows.push({
        fuel: "electricity",
        equipment: "electric_resistance",
        efficiency: 100,
        efficiencyType: "pct",
        price: "",
        unit: "kWh",
      });
      renderPresetPills();
      renderRows();
      renderResults();
    });

    $("reset-equipment").addEventListener("click", function () { loadPreset("heating"); });
    $("equip-copy-summary").addEventListener("click", copySummary);
    $("equip-copy-link").addEventListener("click", copyLink);
    $("equip-export-csv").addEventListener("click", exportCsv);
    $("equip-export-png").addEventListener("click", exportPng);
  }

  function init() {
    bind();
    if (!applyQueryParams()) {
      loadPreset("heating");
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.EXERGY_FACTOR_EQUIPMENT_PAGE = { state: state, renderResults: renderResults, loadPreset: loadPreset };
})();
