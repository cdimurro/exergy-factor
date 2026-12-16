/* Cost Analysis page: dynamic fuel-and-equipment cost comparison with
   ranked breakdown table, semantic bars, and break-even price solver. */
(function () {
  "use strict";

  const C = window.EXERGY_FACTOR_ENERGY_COSTS;
  const E = window.EXERGY_FACTOR_EQUIPMENT;
  if (!C || !E) return;

  const $ = function (id) { return document.getElementById(id); };
  const MAX_OPTIONS = 6;
  const FUEL_KEYS = Object.keys(C.FUEL_TYPES);
  const EQUIP_KEYS = Object.keys(C.EQUIPMENT_TYPES);
  const PRICE_UNITS = [
    ["Wh", "Wh"],
    ["kWh", "kWh"],
    ["MWh", "MWh"],
    ["GWh", "GWh"],
    ["TWh", "TWh"],
    ["J", "J"],
    ["kJ", "kJ"],
    ["MJ", "MJ"],
    ["GJ", "GJ"],
    ["TJ", "TJ"],
    ["EJ", "EJ"],
    ["Btu", "Btu"],
    ["kBtu", "kBtu"],
    ["MMBtu_IT", "MMBtu"],
    ["therm", "therm"],
    ["Quad", "Quad"],
    ["kcal", "kcal"],
    ["ton-hr", "ton-hr"],
    ["boe", "boe"],
    ["scf(natural gas)", "scf"],
    ["Mcf(natural gas)", "Mcf"],
    ["MMcf(natural gas)", "MMcf"],
  ];

  const DEFAULT_ROWS = [
    { fuel: "natural_gas", equipment: "boiler", price: 12, unit: "MMBtu_IT", heatContent: "", efficiency: 80, efficiencyType: "pct" },
    { fuel: "electricity", equipment: "heat_pump", price: 0.105, unit: "kWh", heatContent: "", efficiency: 3, efficiencyType: "cop" },
  ];

  const state = {
    displayUnit: "kWh",
    rows: [],
    lastResult: null,
  };

  function escapeHtml(text) {
    return String(text || "").replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  function moneyDecimals(value, displayUnit) {
    if (Math.abs(value) > 0 && Math.abs(value) < 0.01) return 4;
    if (displayUnit === "kWh" || Math.abs(value) < 0.5) return 3;
    return 2;
  }

  function formatUnitCost(value, displayUnit, unitLabel) {
    if (value === null || value === undefined || !Number.isFinite(value)) return null;
    return C.formatMoney(value, moneyDecimals(value, displayUnit)) + "/" + unitLabel;
  }

  function buildFuelOptionsHtml(selectedFuel) {
    return FUEL_KEYS.map(function (key) {
      return '<option value="' + escapeHtml(key) + '"' + (key === selectedFuel ? " selected" : "") + ">" + escapeHtml(C.FUEL_TYPES[key].label) + "</option>";
    }).join("");
  }

  function buildEquipmentOptionsHtml(fuelKey, selectedEquip) {
    const compat = E.compatibleEquipmentForFuel(fuelKey);
    const other = EQUIP_KEYS.filter(function (k) { return compat.indexOf(k) === -1; });
    const renderOpts = function (keys) {
      return keys.map(function (key) {
        return '<option value="' + escapeHtml(key) + '"' + (key === selectedEquip ? " selected" : "") + ">" + escapeHtml(C.EQUIPMENT_TYPES[key].label) + "</option>";
      }).join("");
    };
    if (!other.length) return renderOpts(compat);
    return '<optgroup label="Recommended for ' + escapeHtml(C.FUEL_TYPES[fuelKey].label) + '">' +
      renderOpts(compat) +
      '</optgroup><optgroup label="Other equipment">' +
      renderOpts(other) +
      "</optgroup>";
  }

  function buildPriceUnitOptionsHtml(selectedUnit) {
    return PRICE_UNITS.map(function (pair) {
      return '<option value="' + escapeHtml(pair[0]) + '"' + (pair[0] === selectedUnit ? " selected" : "") + ">" + escapeHtml(pair[1]) + "</option>";
    }).join("");
  }

  function renderRows() {
    const form = $("cost-form");
    const canRemove = state.rows.length > 2;
    form.innerHTML = state.rows.map(function (row, idx) {
      const side = String.fromCharCode(65 + idx);
      const isVol = row.unit in C.VOLUME_MULTIPLIER;
      return (
        '<section class="costs-option-row" data-row-index="' + idx + '" aria-label="Option ' + side + '">' +
          '<div class="compare-side-label" aria-hidden="true">' + side + "</div>" +
          '<div class="costs-option-fields">' +
            '<div class="field-row">' +
              '<div class="field-label"><label for="opt-' + idx + '-fuel">Fuel type</label></div>' +
              '<select id="opt-' + idx + '-fuel" data-field="fuel" aria-label="Option ' + side + ' fuel type">' +
                buildFuelOptionsHtml(row.fuel) +
              "</select>" +
            "</div>" +
            '<div class="field-row">' +
              '<div class="field-label"><label for="opt-' + idx + '-price">Fuel price</label></div>' +
              '<div class="input-pair">' +
                '<input id="opt-' + idx + '-price" data-field="price" type="number" min="0" step="any" inputmode="decimal" value="' + escapeHtml(row.price) + '" aria-label="Option ' + side + ' fuel price" />' +
                '<select id="opt-' + idx + '-unit" data-field="unit" aria-label="Option ' + side + ' fuel price unit">' +
                  buildPriceUnitOptionsHtml(row.unit) +
                "</select>" +
              "</div>" +
            "</div>" +
            '<div class="field-row">' +
              '<div class="field-label"><label for="opt-' + idx + '-equip">Equipment type</label></div>' +
              '<select id="opt-' + idx + '-equip" data-field="equipment" aria-label="Option ' + side + ' equipment type">' +
                buildEquipmentOptionsHtml(row.fuel, row.equipment) +
              "</select>" +
            "</div>" +
            '<div class="field-row">' +
              '<div class="field-label"><label for="opt-' + idx + '-eff">Efficiency</label></div>' +
              '<div class="input-pair">' +
                '<input id="opt-' + idx + '-eff" data-field="efficiency" type="number" min="0" step="any" inputmode="decimal" value="' + escapeHtml(row.efficiency) + '" aria-label="Option ' + side + ' efficiency" />' +
                '<select id="opt-' + idx + '-eff-type" data-field="efficiencyType" aria-label="Option ' + side + ' efficiency unit">' +
                  '<option value="pct"' + (row.efficiencyType === "pct" ? " selected" : "") + ">%</option>" +
                  '<option value="cop"' + (row.efficiencyType === "cop" ? " selected" : "") + ">COP</option>" +
                "</select>" +
              "</div>" +
            "</div>" +
            '<div id="opt-' + idx + '-heat-row" class="field-row costs-heat-row"' + (isVol ? "" : " hidden") + ">" +
              '<div class="field-label"><label for="opt-' + idx + '-heat">Heat content (Btu/scf)</label></div>' +
              '<input id="opt-' + idx + '-heat" data-field="heatContent" type="number" min="0" step="any" inputmode="decimal" placeholder="Enter Btu/scf (e.g. 1036)" value="' + escapeHtml(row.heatContent || "") + '" aria-label="Option ' + side + ' heat content" />' +
            "</div>" +
          "</div>" +
          '<button type="button" class="row-remove-btn costs-row-remove" data-remove="' + idx + '" aria-label="Remove option ' + side + '"' + (canRemove ? "" : " disabled") + ">Remove</button>" +
        "</section>"
      );
    }).join("");
    $("add-cost-option").disabled = state.rows.length >= MAX_OPTIONS;
  }

  function paintBars() {
    Array.prototype.forEach.call(document.querySelectorAll("#cost-bars .costs-bar-row"), function (row) {
      const fill = row.querySelector(".costs-bar-fill");
      if (fill) fill.style.width = row.getAttribute("data-fill") + "%";
    });
  }

  function formatEff(opt) {
    if (opt.efficiency === null || opt.efficiency === undefined) return "-";
    return opt.efficiencyType === "cop"
      ? "COP " + C.formatNumber(opt.efficiency, 2)
      : C.formatNumber(opt.efficiency, 0) + "%";
  }

  function renderCalculator() {
    const result = C.compareOptions(state.rows, state.displayUnit);
    state.lastResult = result;

    const activeRanked = result.ranked;
    const effRanked = result.options
      .filter(function (item) { return item.efficiencyRatio !== null && item.efficiencyRatio > 0; })
      .slice()
      .sort(function (a, b) { return b.efficiencyRatio - a.efficiencyRatio; });
    const validSet = new Set(activeRanked.map(function (item) { return item.side; }));
    const ordered = activeRanked.concat(result.options.filter(function (item) { return !validSet.has(item.side); }));
    const winnerSide = activeRanked.length >= 2 && (activeRanked[1].delivered - activeRanked[0].delivered) > 1e-9
      ? activeRanked[0].side
      : (activeRanked.length >= 2 ? activeRanked[0].side : null);
    const mostEffSide = effRanked.length >= 2 && (effRanked[0].efficiencyRatio - effRanked[1].efficiencyRatio) > 1e-9
      ? effRanked[0].side
      : null;

    const warn = E.detectServiceMismatch(state.rows);
    const noticeEl = $("cost-warning");
    if (warn) {
      noticeEl.textContent = warn;
      noticeEl.hidden = false;
    } else {
      noticeEl.hidden = true;
      noticeEl.textContent = "";
    }

    const unitLabel = result.unitLabel;
    const tableHead =
      "<tr>" +
        '<th scope="col">Option</th>' +
        '<th scope="col" class="num">Purchased ($/' + escapeHtml(unitLabel) + ")</th>" +
        '<th scope="col" class="num">Efficiency</th>' +
        '<th scope="col" class="num">Useful Delivered ($/' + escapeHtml(unitLabel) + ")</th>" +
        '<th scope="col" class="num">vs. Lowest Delivered</th>' +
      "</tr>";

    const tableBody = ordered.map(function (opt) {
      const isWinner = winnerSide !== null && opt.side === winnerSide;
      const isMostEff = mostEffSide !== null && opt.side === mostEffSide;
      const effText = formatEff(opt);
      const purText = opt.purchased === null
        ? "-"
        : formatUnitCost(opt.purchased, result.displayUnit, unitLabel);
      const delText = opt.delivered === null
        ? "-"
        : formatUnitCost(opt.delivered, result.displayUnit, unitLabel);

      const diffVal = opt.diffDelivered;
      const pctVal = opt.pctAboveDelivered;
      let diffHtml = "-";
      if (diffVal !== null) {
        if (Math.abs(diffVal) < 1e-9) {
          diffHtml = "Lowest";
        } else {
          diffHtml = "+" + escapeHtml(formatUnitCost(diffVal, result.displayUnit, unitLabel)) +
            ' <span class="costs-diff-sub">(+' + C.formatNumber(pctVal, 0) + "%)</span>";
        }
      }

      const compatWarn = !E.isCompatiblePair(opt.fuel, opt.equipment) ? '<span class="warn-badge">Check fuel match</span>' : "";
      const winBadge = isWinner ? '<span class="winner-badge">Lowest cost</span>' : "";
      const effBadge = isMostEff ? '<span class="eff-badge">Most efficient</span>' : "";

      return (
        '<tr class="' + (isWinner ? "is-winner" : "") + '">' +
          '<td><div class="costs-option-cell">' +
            '<span class="compare-side-label" aria-hidden="true">' + escapeHtml(opt.side) + "</span>" +
            '<div class="costs-option-meta"><span>' + escapeHtml(opt.label) + "</span>" +
            winBadge + effBadge + compatWarn +
          "</div></div></td>" +
          '<td class="num">' + escapeHtml(purText) + "</td>" +
          '<td class="num">' + escapeHtml(effText) + "</td>" +
          '<td class="num is-primary">' + escapeHtml(delText) + "</td>" +
          '<td class="num">' + diffHtml + "</td>" +
        "</tr>"
      );
    }).join("");

    $("cost-table").innerHTML = "<thead>" + tableHead + "</thead><tbody>" + tableBody + "</tbody>";

    const maxVal = Math.max.apply(null, [0].concat(ordered.reduce(function (acc, opt) {
      if (opt.purchased !== null) acc.push(opt.purchased);
      if (opt.delivered !== null) acc.push(opt.delivered);
      return acc;
    }, [])));

    $("cost-bars").innerHTML = ordered.map(function (opt) {
      const isWinner = winnerSide !== null && opt.side === winnerSide;
      const isMostEff = mostEffSide !== null && opt.side === mostEffSide;
      const purDisplay = opt.purchased === null ? "-" : formatUnitCost(opt.purchased, result.displayUnit, unitLabel);
      const delDisplay = opt.delivered === null ? "-" : formatUnitCost(opt.delivered, result.displayUnit, unitLabel);
      const purFill = opt.purchased !== null && maxVal > 0 ? Math.max(Math.min(opt.purchased / maxVal, 1) * 100, 0).toFixed(2) : "0";
      const delFill = opt.delivered !== null && maxVal > 0 ? Math.max(Math.min(opt.delivered / maxVal, 1) * 100, 0).toFixed(2) : "0";
      const badges =
        (isWinner ? '<span class="winner-badge">Lowest cost</span>' : "") +
        (isMostEff ? '<span class="eff-badge">Most efficient</span>' : "");
      return (
        '<div class="costs-bar-group">' +
          '<div class="costs-bar-group-head">' +
            '<span class="costs-bar-group-title">' + escapeHtml(opt.side + " · " + opt.label) + badges + "</span>" +
            '<span class="costs-bar-eff">Efficiency: ' + escapeHtml(formatEff(opt)) + "</span>" +
          "</div>" +
          '<div class="costs-bar-row is-purchased" data-fill="' + purFill + '">' +
            '<span class="costs-bar-label">Purchased ($/' + escapeHtml(unitLabel) + ")</span>" +
            '<span class="costs-bar-track"><span class="costs-bar-fill"></span></span>' +
            '<span class="costs-bar-value">' + escapeHtml(purDisplay) + "</span>" +
          "</div>" +
          '<div class="costs-bar-row is-delivered' + (isWinner ? " is-winner" : "") + '" data-fill="' + delFill + '">' +
            '<span class="costs-bar-label">Useful delivered ($/' + escapeHtml(unitLabel) + ")</span>" +
            '<span class="costs-bar-track"><span class="costs-bar-fill"></span></span>' +
            '<span class="costs-bar-value">' + escapeHtml(delDisplay) + "</span>" +
          "</div>" +
        "</div>"
      );
    }).join("");
    paintBars();

    let conclusion;
    let mostEfficientText;
    let breakEvenText = "";
    if (activeRanked.length < 2) {
      conclusion = "Enter prices and efficiencies for at least two options to compare.";
    } else {
      const best = activeRanked[0];
      const second = activeRanked[1];
      const diff = second.delivered - best.delivered;
      const pctSaved = second.delivered > 0 ? (diff / second.delivered) * 100 : 0;

      if (diff < 1e-9) {
        conclusion = "The lowest options tie on useful delivered cost (" + formatUnitCost(best.delivered, result.displayUnit, unitLabel) + ").";
      } else {
        conclusion = best.label + " (" +
          formatUnitCost(best.delivered, result.displayUnit, unitLabel) + " delivered), " +
          C.formatNumber(pctSaved, 1) + "% (" +
          formatUnitCost(diff, result.displayUnit, unitLabel) + ") less than " + second.label + ".";
      }

      if (result.breakEven) {
        const be = result.breakEven;
        const beFmt = formatUnitCost(be.price, be.unit, be.unitLabel);
        const curFmt = formatUnitCost(be.currentPrice, be.unit, be.unitLabel);
        breakEvenText = "Break-even fuel price: " + best.label + " stays cheaper than " + second.label + " up to " + beFmt + " (currently " + curFmt + ").";
      }
    }

    if (effRanked.length < 2) {
      mostEfficientText = "Enter efficiencies for at least two options to compare.";
    } else {
      const bestEff = effRanked[0];
      const secondEff = effRanked[1];
      const ratio = bestEff.efficiencyRatio / secondEff.efficiencyRatio;
      if (Math.abs(bestEff.efficiencyRatio - secondEff.efficiencyRatio) < 1e-9) {
        mostEfficientText = "Compared options match at " + formatEff(bestEff) + " conversion efficiency.";
      } else {
        mostEfficientText = bestEff.label + " (" + formatEff(bestEff) + "), " +
          C.formatNumber(ratio, 2) + "x higher than " + secondEff.label + " (" + formatEff(secondEff) + ").";
      }
    }

    $("cost-conclusion").textContent = conclusion;
    $("cost-most-efficient").textContent = mostEfficientText;
    $("cost-breakeven").textContent = breakEvenText;
    $("cost-breakdown").innerHTML =
      "<dl>" +
        "<dt>Energy conversions</dt><dd>1 MWh = 1,000 kWh = 3.6 GJ · 1 MMBtu = 0.293071 MWh · 1 therm = 0.029300 MWh · 1 ton-hr = 3.51685 kWh</dd>" +
        "<dt>Delivered formula</dt><dd>Useful delivered cost = Purchased cost per unit / Efficiency ratio (COP or % / 100)</dd>" +
        "<dt>Break-even formula</dt><dd>Break-even fuel price = Runner-up delivered cost x Lowest option efficiency ratio</dd>" +
      "</dl>";

    updateHandoffLink();
  }

  function updateHandoffLink() {
    const link = $("handoff-to-equipment");
    if (!link) return;
    const qs = E.encodeHandoffParams(state.rows, {
      out_unit: state.displayUnit,
    });
    link.setAttribute("href", "equipment.html?" + qs);
  }

  function loadDefaultTwoOptions() {
    state.displayUnit = "kWh";
    state.rows = DEFAULT_ROWS.map(function (r) { return Object.assign({}, r); });
    $("display-unit").value = state.displayUnit;
    renderRows();
    renderCalculator();
  }

  function applyQueryParams() {
    const decoded = E.decodeHandoffParams(window.location.search);
    if (decoded.options.length >= 2) {
      if (decoded.displayUnit && (decoded.displayUnit in C.MWH_PER_UNIT)) state.displayUnit = decoded.displayUnit;
      state.rows = decoded.options.slice(0, MAX_OPTIONS).map(function (o) {
        const fuel = C.FUEL_TYPES[o.fuel] ? o.fuel : "custom";
        const equipment = C.EQUIPMENT_TYPES[o.equipment] ? o.equipment : "custom";
        const effDef = C.defaultEfficiencyFor(fuel, equipment);
        const unit = o.unit || (C.FUEL_TYPES[fuel] ? C.FUEL_TYPES[fuel].defaultUnit : "kWh");
        const fallbackPrice = fuel === "electricity" ? 0.12 : (fuel === "natural_gas" ? 12 : "");
        return {
          fuel: fuel,
          equipment: equipment,
          price: o.price !== "" ? Number(o.price) : fallbackPrice,
          unit: unit,
          heatContent: "",
          efficiency: o.efficiency !== "" ? Number(o.efficiency) : effDef.efficiency,
          efficiencyType: o.efficiency !== "" ? o.efficiencyType : effDef.efficiencyType,
        };
      });
      $("display-unit").value = state.displayUnit;
      renderRows();
      renderCalculator();
      return true;
    }
    return false;
  }

  function showStatus(msg) {
    const el = $("cost-copy-status");
    if (!el) return;
    el.textContent = msg;
    clearTimeout(showStatus._t);
    showStatus._t = setTimeout(function () { el.textContent = ""; }, 2600);
  }

  function copySummary() {
    const r = state.lastResult;
    if (!r) return;
    const lines = ["Cost Analysis ($/" + r.unitLabel + ")"];
    r.ranked.forEach(function (opt) {
      const eff = opt.efficiencyType === "cop" ? "COP " + C.formatNumber(opt.efficiency, 2) : C.formatNumber(opt.efficiency, 0) + "%";
      lines.push(opt.side + ". " + opt.label + ": Purchased " + formatUnitCost(opt.purchased, r.displayUnit, r.unitLabel) + " | Eff " + eff + " | Delivered " + formatUnitCost(opt.delivered, r.displayUnit, r.unitLabel));
    });
    lines.push("Lowest Cost Option: " + $("cost-conclusion").textContent);
    lines.push("Most Efficient Option: " + $("cost-most-efficient").textContent);
    if ($("cost-breakeven").textContent) lines.push($("cost-breakeven").textContent);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lines.join("\n")).then(function () { showStatus("Summary copied."); });
    }
  }

  function copyLink() {
    const qs = E.encodeHandoffParams(state.rows, {
      unit: state.displayUnit,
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
      { label: "Option", value: "side" },
      { label: "Label", value: "label" },
      { label: "Fuel Price", value: "rawPrice" },
      { label: "Fuel Unit", value: "unit" },
      { label: "Efficiency", value: function (o) { return o.efficiencyType === "cop" ? "COP " + o.efficiency : o.efficiency + "%"; } },
      { label: "Purchased ($/" + r.unitLabel + ")", value: "purchased" },
      { label: "Delivered ($/" + r.unitLabel + ")", value: "delivered" },
    ];
    const blob = new Blob([C.toCsv(r.options, cols)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cost-analysis.csv";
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
    const height = 210 + r.ranked.length * 64 + 90;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f8faf7";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#0a4f4a";
    ctx.font = "700 24px Inter, Arial, sans-serif";
    ctx.fillText("Exergy Factor — Cost Analysis", 36, 48);
    ctx.fillStyle = "#586761";
    ctx.font = "500 15px Inter, Arial, sans-serif";
    ctx.fillText("Ranked by delivered cost ($/" + r.unitLabel + ")", 36, 76);

    const maxDel = Math.max.apply(null, r.ranked.map(function (o) { return o.delivered || 0; }));
    let y = 114;
    r.ranked.forEach(function (opt, idx) {
      ctx.fillStyle = idx === 0 ? "#f2fbf5" : "#ffffff";
      ctx.fillRect(36, y, width - 72, 52);
      ctx.strokeStyle = "#cbd8d3";
      ctx.strokeRect(36, y, width - 72, 52);
      ctx.fillStyle = "#17201d";
      ctx.font = "700 15px Inter, Arial, sans-serif";
      ctx.fillText(opt.side + ". " + opt.label, 50, y + 22);
      ctx.fillStyle = "#586761";
      ctx.font = "500 12px monospace";
      const eff = opt.efficiencyType === "cop" ? "COP " + C.formatNumber(opt.efficiency, 2) : C.formatNumber(opt.efficiency, 0) + "%";
      ctx.fillText("Purchased: " + formatUnitCost(opt.purchased, r.displayUnit, r.unitLabel) + "  |  Eff: " + eff, 50, y + 41);
      const barW = maxDel > 0 ? (opt.delivered / maxDel) * 240 : 0;
      ctx.fillStyle = "#e2ebe7";
      ctx.fillRect(540, y + 18, 240, 16);
      ctx.fillStyle = idx === 0 ? "#16803d" : "#64748b";
      ctx.fillRect(540, y + 18, barW, 16);
      ctx.fillStyle = idx === 0 ? "#16803d" : "#17201d";
      ctx.font = "700 15px monospace";
      ctx.fillText(formatUnitCost(opt.delivered, r.displayUnit, r.unitLabel), 795, y + 31);
      y += 62;
    });

    ctx.fillStyle = "#0a4f4a";
    ctx.font = "600 14px Inter, Arial, sans-serif";
    ctx.fillText($("cost-conclusion").textContent.slice(0, 110), 36, height - 50);
    ctx.fillStyle = "#586761";
    ctx.font = "500 13px Inter, Arial, sans-serif";
    ctx.fillText($("cost-breakeven").textContent.slice(0, 110), 36, height - 24);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "cost-analysis.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function bind() {
    $("cost-form").addEventListener("change", function (event) {
      const rowEl = event.target.closest("[data-row-index]");
      if (!rowEl) return;
      const idx = Number(rowEl.getAttribute("data-row-index"));
      const field = event.target.getAttribute("data-field");
      const row = state.rows[idx];
      if (!row || !field) return;

      if (field === "fuel") {
        row.fuel = event.target.value;
        if (!E.isCompatiblePair(row.fuel, row.equipment)) {
          const compat = E.compatibleEquipmentForFuel(row.fuel);
          row.equipment = compat[0] || "custom";
        }
        if (C.FUEL_TYPES[row.fuel] && C.FUEL_TYPES[row.fuel].defaultUnit) {
          row.unit = C.FUEL_TYPES[row.fuel].defaultUnit;
        }
        const effDef = C.defaultEfficiencyFor(row.fuel, row.equipment);
        row.efficiency = effDef.efficiency;
        row.efficiencyType = effDef.efficiencyType;
        renderRows();
        renderCalculator();
      } else if (field === "equipment") {
        row.equipment = event.target.value;
        const effDef = C.defaultEfficiencyFor(row.fuel, row.equipment);
        row.efficiency = effDef.efficiency;
        row.efficiencyType = effDef.efficiencyType;
        renderRows();
        renderCalculator();
      } else if (field === "unit") {
        row.unit = event.target.value;
        renderRows();
        renderCalculator();
      } else if (field === "efficiencyType") {
        row.efficiencyType = event.target.value;
        renderCalculator();
      }
    });

    $("cost-form").addEventListener("input", function (event) {
      const rowEl = event.target.closest("[data-row-index]");
      if (!rowEl) return;
      const idx = Number(rowEl.getAttribute("data-row-index"));
      const field = event.target.getAttribute("data-field");
      const row = state.rows[idx];
      if (!row || !field) return;
      if (field === "price" || field === "efficiency" || field === "heatContent") {
        row[field] = event.target.value;
        renderCalculator();
      }
    });

    $("cost-form").addEventListener("click", function (event) {
      const btn = event.target.closest("[data-remove]");
      if (!btn || state.rows.length <= 2) return;
      const idx = Number(btn.getAttribute("data-remove"));
      state.rows.splice(idx, 1);
      renderRows();
      renderCalculator();
    });

    $("add-cost-option").addEventListener("click", function () {
      if (state.rows.length >= MAX_OPTIONS) return;
      state.rows.push({
        fuel: "electricity",
        equipment: "electric_resistance",
        price: 0.105,
        unit: "kWh",
        heatContent: "",
        efficiency: 100,
        efficiencyType: "pct",
      });
      renderRows();
      renderCalculator();
    });

    $("display-unit").addEventListener("change", function () {
      state.displayUnit = $("display-unit").value;
      renderCalculator();
    });

    $("reset-example").addEventListener("click", loadDefaultTwoOptions);

    $("cost-copy-summary").addEventListener("click", copySummary);
    $("cost-copy-link").addEventListener("click", copyLink);
    $("cost-export-csv").addEventListener("click", exportCsv);
    $("cost-export-png").addEventListener("click", exportPng);
  }

  function init() {
    bind();
    if (!applyQueryParams()) {
      loadDefaultTwoOptions();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.EXERGY_FACTOR_ENERGY_COSTS_PAGE = { state: state, renderCalculator: renderCalculator };
})();
