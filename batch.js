"use strict";

(function initBatchPage() {
  const S = window.EXERGY_FACTOR_SUITE;
  if (!S) return;

  let dictionary = [];
  let rows = [];
  let lastSummary = null;
  const $ = (id) => document.getElementById(id);

  const FORM_OPTIONS = [
    ["electricity", "Electricity"],
    ["mechanical", "Mechanical work"],
    ["heat", "Heat"],
    ["sensible_heat", "Heat (supply/return)"],
    ["steam_pressure", "Steam (bar g)"],
    ["cooling", "Cooling"],
    ["process_lookup", "Common process"],
    ["unknown_heat", "Heat (unknown T)"],
    ["natural_gas_hhv", "Natural gas (HHV)"],
    ["natural_gas_lhv", "Natural gas (LHV)"],
    ["hydrogen_hhv", "Hydrogen (HHV)"],
    ["hydrogen_lhv", "Hydrogen (LHV)"],
    ["methanol_hhv", "Methanol (HHV)"],
    ["methanol_lhv", "Methanol (LHV)"],
    ["ammonia_hhv", "Ammonia (HHV)"],
    ["ammonia_lhv", "Ammonia (LHV)"],
    ["ethanol_hhv", "Ethanol (HHV)"],
    ["ethanol_lhv", "Ethanol (LHV)"],
    ["propane_hhv", "Propane / LPG (HHV)"],
    ["propane_lhv", "Propane / LPG (LHV)"],
    ["diesel_lhv", "Diesel (LHV)"],
    ["diesel_hhv", "Diesel (HHV)"],
    ["gasoline_lhv", "Gasoline (LHV)"],
    ["gasoline_hhv", "Gasoline (HHV)"],
    ["kerosene_lhv", "Kerosene / Jet fuel (LHV)"],
    ["kerosene_hhv", "Kerosene / Jet fuel (HHV)"],
    ["bunker_fuel_lhv", "Bunker fuel (LHV)"],
    ["bunker_fuel_hhv", "Bunker fuel (HHV)"],
    ["crude_oil", "Crude oil (LHV)"],
    ["crude_oil_hhv", "Crude oil (HHV)"],
    ["coal_lhv", "Coal (LHV)"],
    ["coal_hhv", "Coal (HHV)"],
    ["biomass_lhv", "Wood / Biomass (LHV)"],
    ["biomass_hhv", "Wood / Biomass (HHV)"],
    ["biogas_hhv", "Biogas (HHV)"],
    ["biogas_lhv", "Biogas (LHV)"],
    ["syngas_hhv", "Syngas (HHV)"],
    ["syngas_lhv", "Syngas (LHV)"],
    ["solar", "Solar radiation"],
  ];

  const CSV_FORM_ALIASES = {
    natural_gas: "natural_gas_hhv",
    hydrogen: "hydrogen_hhv",
    methanol: "methanol_lhv",
    ammonia: "ammonia_lhv",
    ethanol: "ethanol_lhv",
    propane: "propane_lhv",
    lpg: "propane_lhv",
    diesel: "diesel_lhv",
    gasoline: "gasoline_lhv",
    kerosene: "kerosene_lhv",
    jet_fuel: "kerosene_lhv",
    bunker_fuel: "bunker_fuel_lhv",
    coal: "coal_lhv",
    biomass: "biomass_lhv",
    wood: "biomass_lhv",
    biogas: "biogas_hhv",
    syngas: "syngas_lhv",
  };

  const UNIT_OPTIONS = ["MWh", "kWh", "GWh", "GJ", "MJ", "MMBtu", "therm", "boe"];

  const TEMPLATES = {
    industrial: [
      { label: "Plant electricity", form: "electricity", quantity: 120, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
      { label: "Process steam (10 bar)", form: "steam_pressure", quantity: 240, unit: "MWh", source_c: "", return_c: "", pressure_barg: 10, process_id: "", sink_c: 20 },
      { label: "Food pasteurization", form: "process_lookup", quantity: 95, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "food_pasteurization_scalding", sink_c: 20 },
      { label: "Natural gas burner", form: "natural_gas_hhv", quantity: 180, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
      { label: "Hot water wash", form: "heat", quantity: 65, unit: "MWh", source_c: 80, return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
    ],
    district: [
      { label: "District heating", form: "sensible_heat", quantity: 320, unit: "MWh", source_c: 85, return_c: 55, pressure_barg: "", process_id: "", sink_c: 20 },
      { label: "Chilled water", form: "cooling", quantity: 110, unit: "MWh", source_c: 7, return_c: "", pressure_barg: "", process_id: "", sink_c: 30 },
      { label: "Building heat pumps", form: "process_lookup", quantity: 140, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "space_heating_low_temp_hydronic", sink_c: 20 },
      { label: "Pump electricity", form: "electricity", quantity: 35, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
    ],
    heavy: [
      { label: "Electric arc furnace", form: "electricity", quantity: 500, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
      { label: "Glass melting", form: "heat", quantity: 420, unit: "MWh", source_c: 1450, return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
      { label: "Hydrogen burner", form: "hydrogen_hhv", quantity: 260, unit: "MWh", source_c: "", return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
      { label: "Waste heat recovery", form: "heat", quantity: 190, unit: "MWh", source_c: 95, return_c: "", pressure_barg: "", process_id: "", sink_c: 20 },
    ],
  };

  function loadDictionary() {
    if (window.EXERGY_FACTOR_TEMPERATURE_DICTIONARY && Array.isArray(window.EXERGY_FACTOR_TEMPERATURE_DICTIONARY.entries)) {
      dictionary = window.EXERGY_FACTOR_TEMPERATURE_DICTIONARY.entries;
      return Promise.resolve(dictionary);
    }
    return fetch("data/temperature_dictionary.json")
      .then((r) => r.json())
      .then((d) => {
        dictionary = Array.isArray(d.entries) ? d.entries : [];
        return dictionary;
      })
      .catch(() => []);
  }

  function renderQualityChart(summary) {
    const barEx = $("batch-bar-exergy");
    const barInt = $("batch-bar-interval");
    const barAn = $("batch-bar-anergy");
    const chartSummary = $("batch-chart-summary");
    const legend = $("batch-chart-legend");
    if (!barEx || !barAn || !chartSummary || !legend) return;

    const total = summary.total_energy_mwh;
    if (!(total > 0)) {
      barEx.style.width = "0%";
      barEx.textContent = "";
      if (barInt) {
        barInt.hidden = true;
        barInt.style.width = "0%";
      }
      barAn.style.width = "0%";
      barAn.textContent = "";
      chartSummary.textContent = "Add energy quantities to see the split";
      legend.innerHTML = "";
      return;
    }

    const exLo = summary.accessible_exergy_low_mwh;
    const exHi = summary.accessible_exergy_high_mwh;
    const anLo = Math.max(0, total - exHi);
    const anHi = Math.max(0, total - exLo);
    const pctExLo = (exLo / total) * 100;
    const pctExHi = (exHi / total) * 100;
    const pctAnLo = (anLo / total) * 100;
    const pctAnHi = (anHi / total) * 100;
    const scaleTotal = Math.max(total, exHi);
    const wEx = (exLo / scaleTotal) * 100;
    const wInt = summary.has_interval ? (Math.max(0, exHi - exLo) / scaleTotal) * 100 : 0;
    const wAn = (anLo / scaleTotal) * 100;

    barEx.style.width = `${wEx.toFixed(2)}%`;
    barEx.textContent = wEx >= 14 ? `${pctExLo.toFixed(1)}%` : "";
    if (barInt) {
      barInt.hidden = !summary.has_interval || wInt <= 0.05;
      barInt.style.width = `${wInt.toFixed(2)}%`;
      barInt.textContent = "";
    }
    barAn.style.width = `${wAn.toFixed(2)}%`;
    barAn.textContent = wAn >= 14 ? `${pctAnLo.toFixed(1)}%` : "";

    const fmtPct = (v) => `${v.toFixed(1)}%`;
    if (summary.has_interval) {
      chartSummary.textContent = `${fmtPct(pctExLo)}–${fmtPct(pctExHi)} Accessible · ${fmtPct(pctAnLo)}–${fmtPct(pctAnHi)} Inaccessible`;
    } else {
      chartSummary.textContent = `${fmtPct(pctExLo)} Accessible · ${fmtPct(pctAnLo)} Inaccessible`;
    }

    legend.innerHTML = "";
    const addLegend = (cls, text) => {
      const item = document.createElement("span");
      item.className = "batch-legend-item";
      const dot = document.createElement("span");
      dot.className = `batch-legend-dot ${cls}`;
      item.append(dot, document.createTextNode(text));
      legend.appendChild(item);
    };
    if (summary.has_interval) {
      addLegend("is-accessible", `Accessible exergy: ${fmtPct(pctExLo)}–${fmtPct(pctExHi)} (${S.formatCompact(exLo, 1)}–${S.formatCompact(exHi, 1)} MWh)`);
      addLegend("is-interval", `Interval band: ${fmtPct(pctExHi - pctExLo)} (${S.formatCompact(exHi - exLo, 1)} MWh)`);
      addLegend("is-anergy", `Inaccessible anergy: ${fmtPct(pctAnLo)}–${fmtPct(pctAnHi)} (${S.formatCompact(anLo, 1)}–${S.formatCompact(anHi, 1)} MWh)`);
    } else {
      addLegend("is-accessible", `Accessible exergy: ${fmtPct(pctExLo)} (${S.formatCompact(exLo, 2)} MWh)`);
      addLegend("is-anergy", `Inaccessible anergy: ${fmtPct(pctAnLo)} (${S.formatCompact(anLo, 2)} MWh)`);
    }
  }

  function renderResultsOnly() {
    const summary = S.evaluateBatchPortfolio(rows, dictionary);
    lastSummary = summary;

    $("batch-kpi-energy").textContent = `${S.formatCompact(summary.total_energy_mwh, 2)} MWh`;
    if (summary.has_interval) {
      $("batch-kpi-exergy").textContent = `${S.formatCompact(summary.accessible_exergy_low_mwh, 1)}–${S.formatCompact(summary.accessible_exergy_high_mwh, 1)} MWh`;
      $("batch-kpi-fx").textContent = `${S.formatFx(summary.weighted_fx_low, 3)}–${S.formatFx(summary.weighted_fx_high, 3)}`;
      const anLo = Math.max(0, summary.total_energy_mwh - summary.accessible_exergy_high_mwh);
      const anHi = Math.max(0, summary.total_energy_mwh - summary.accessible_exergy_low_mwh);
      $("batch-kpi-anergy").textContent = `${S.formatCompact(anLo, 1)}–${S.formatCompact(anHi, 1)} MWh`;
    } else {
      $("batch-kpi-exergy").textContent = `${S.formatCompact(summary.accessible_exergy_low_mwh, 2)} MWh`;
      $("batch-kpi-fx").textContent = S.formatFx(summary.weighted_fx_low, 3);
      const an = Math.max(0, summary.total_energy_mwh - summary.accessible_exergy_low_mwh);
      $("batch-kpi-anergy").textContent = `${S.formatCompact(an, 2)} MWh`;
    }
    renderQualityChart(summary);
  }

  function renderTable() {
    const tbody = $("batch-tbody");
    tbody.innerHTML = "";
    rows.forEach((row, idx) => {
      const tr = document.createElement("tr");

      const tdLabel = document.createElement("td");
      const inpLabel = document.createElement("input");
      inpLabel.type = "text";
      inpLabel.value = row.label;
      inpLabel.setAttribute("aria-label", `Stream ${idx + 1} name`);
      inpLabel.addEventListener("input", () => {
        row.label = inpLabel.value;
        renderResultsOnly();
      });
      tdLabel.appendChild(inpLabel);

      const tdForm = document.createElement("td");
      const selForm = document.createElement("select");
      selForm.setAttribute("aria-label", `Stream ${idx + 1} energy form`);
      FORM_OPTIONS.forEach(([val, txt]) => {
        const o = document.createElement("option");
        o.value = val;
        o.textContent = txt;
        selForm.appendChild(o);
      });
      selForm.value = row.form;
      selForm.addEventListener("change", () => {
        row.form = selForm.value;
        if (row.form === "heat" && row.source_c === "") row.source_c = 100;
        if (row.form === "sensible_heat") {
          if (row.source_c === "") row.source_c = 85;
          if (row.return_c === "") row.return_c = 55;
        }
        if (row.form === "cooling") {
          if (row.source_c === "") row.source_c = 7;
          if (!row.sink_c || row.sink_c === 20) row.sink_c = 30;
        }
        if (row.form === "steam_pressure" && row.pressure_barg === "") row.pressure_barg = 10;
        if (row.form === "process_lookup" && !row.process_id && dictionary.length) {
          row.process_id = dictionary[0].process_id;
        }
        renderTable();
      });
      tdForm.appendChild(selForm);

      const tdQty = document.createElement("td");
      const inpQty = document.createElement("input");
      inpQty.type = "number";
      inpQty.step = "any";
      inpQty.min = "0";
      inpQty.value = row.quantity;
      inpQty.setAttribute("aria-label", `Stream ${idx + 1} quantity`);
      inpQty.addEventListener("input", () => {
        row.quantity = inpQty.value;
        renderResultsOnly();
      });
      tdQty.appendChild(inpQty);

      const tdUnit = document.createElement("td");
      const selUnit = document.createElement("select");
      selUnit.setAttribute("aria-label", `Stream ${idx + 1} unit`);
      UNIT_OPTIONS.forEach((u) => {
        const o = document.createElement("option");
        o.value = u;
        o.textContent = u;
        selUnit.appendChild(o);
      });
      selUnit.value = UNIT_OPTIONS.includes(row.unit) ? row.unit : "MWh";
      selUnit.addEventListener("change", () => {
        row.unit = selUnit.value;
        renderResultsOnly();
      });
      tdUnit.appendChild(selUnit);

      const tdState = document.createElement("td");
      if (row.form === "heat" || row.form === "cooling") {
        const inp = document.createElement("input");
        inp.type = "number";
        inp.step = "any";
        inp.placeholder = "°C";
        inp.value = row.source_c;
        inp.setAttribute("aria-label", `Stream ${idx + 1} temperature in Celsius`);
        inp.addEventListener("input", () => {
          row.source_c = inp.value;
          renderResultsOnly();
        });
        tdState.appendChild(inp);
      } else if (row.form === "sensible_heat") {
        const pair = document.createElement("div");
        pair.className = "batch-state-pair";
        const inp1 = document.createElement("input");
        inp1.type = "number";
        inp1.step = "any";
        inp1.placeholder = "In";
        inp1.value = row.source_c;
        inp1.setAttribute("aria-label", `Stream ${idx + 1} supply temperature`);
        inp1.addEventListener("input", () => {
          row.source_c = inp1.value;
          renderResultsOnly();
        });
        const inp2 = document.createElement("input");
        inp2.type = "number";
        inp2.step = "any";
        inp2.placeholder = "Out";
        inp2.value = row.return_c;
        inp2.setAttribute("aria-label", `Stream ${idx + 1} return temperature`);
        inp2.addEventListener("input", () => {
          row.return_c = inp2.value;
          renderResultsOnly();
        });
        pair.append(inp1, inp2);
        tdState.appendChild(pair);
      } else if (row.form === "steam_pressure") {
        const inp = document.createElement("input");
        inp.type = "number";
        inp.step = "any";
        inp.placeholder = "bar g";
        inp.value = row.pressure_barg;
        inp.setAttribute("aria-label", `Stream ${idx + 1} steam pressure`);
        inp.addEventListener("input", () => {
          row.pressure_barg = inp.value;
          renderResultsOnly();
        });
        tdState.appendChild(inp);
      } else if (row.form === "process_lookup") {
        const sel = document.createElement("select");
        sel.setAttribute("aria-label", `Stream ${idx + 1} common process`);
        dictionary.forEach((d) => {
          const o = document.createElement("option");
          o.value = d.process_id;
          o.textContent = d.label;
          sel.appendChild(o);
        });
        sel.value = row.process_id || (dictionary[0] ? dictionary[0].process_id : "");
        sel.addEventListener("change", () => {
          row.process_id = sel.value;
          renderResultsOnly();
        });
        tdState.appendChild(sel);
      } else if (row.form === "unknown_heat") {
        tdState.textContent = "Unknown";
      } else {
        tdState.textContent = "—";
      }

      const tdAct = document.createElement("td");
      const del = document.createElement("button");
      del.type = "button";
      del.className = "batch-remove-btn";
      del.textContent = "×";
      del.setAttribute("aria-label", `Remove ${row.label || "stream"}`);
      del.addEventListener("click", () => {
        rows.splice(idx, 1);
        renderTable();
      });
      tdAct.appendChild(del);

      tr.append(tdLabel, tdForm, tdQty, tdUnit, tdState, tdAct);
      tbody.appendChild(tr);
    });

    renderResultsOnly();
  }

  function importCsvString(text) {
    const status = $("batch-import-status");
    const parsed = S.parseCsvText(text);
    if (!parsed.length) {
      status.hidden = false;
      status.className = "inline-notice is-error";
      status.textContent = "No data rows found in CSV. Include headers such as label,form,quantity,unit,source_c,sink_c.";
      return;
    }
    const ambient = Number($("batch-ambient-c").value);
    const sinkFallback = Number.isFinite(ambient) ? ambient : 20;
    rows = parsed.map((rec, i) => {
      const rawForm = (rec.form || rec.stream_type || "heat").toLowerCase().trim();
      return {
        label: rec.label || rec.stream || rec.name || `Stream ${i + 1}`,
        form: CSV_FORM_ALIASES[rawForm] || rawForm,
        quantity: rec.quantity || rec.energy || rec.value || 10,
        unit: rec.unit || "MWh",
        source_c: rec.source_c !== undefined ? rec.source_c : (rec.temp_c !== undefined ? rec.temp_c : ""),
        return_c: rec.return_c !== undefined ? rec.return_c : "",
        pressure_barg: rec.pressure_barg !== undefined ? rec.pressure_barg : "",
        process_id: rec.process_id || "",
        sink_c: rec.sink_c !== undefined && rec.sink_c !== "" ? rec.sink_c : sinkFallback,
      };
    });
    status.hidden = false;
    status.className = "inline-notice";
    status.textContent = `Loaded ${rows.length} stream${rows.length === 1 ? "" : "s"} from CSV.`;
    renderTable();
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCsv() {
    if (!lastSummary) return;
    const headers = [
      "label",
      "form",
      "quantity",
      "unit",
      "energy_mwh",
      "fx",
      "fx_low",
      "fx_high",
      "accessible_exergy_low_mwh",
      "accessible_exergy_high_mwh",
      "fidelity_tier",
      "notation",
    ];
    const data = lastSummary.rows.map((r) => [
      r.label,
      r.form,
      r.quantity,
      r.unit,
      Number.isFinite(r.energy_mwh) ? r.energy_mwh.toFixed(6) : "",
      Number.isFinite(r.fx) ? r.fx.toFixed(6) : "",
      Number.isFinite(r.fx_low) ? r.fx_low.toFixed(6) : "",
      Number.isFinite(r.fx_high) ? r.fx_high.toFixed(6) : "",
      Number.isFinite(r.exergy_mwh_low) ? r.exergy_mwh_low.toFixed(6) : "",
      Number.isFinite(r.exergy_mwh_high) ? r.exergy_mwh_high.toFixed(6) : "",
      r.fidelity_tier || "",
      r.notation || "",
    ]);
    triggerDownload("exergy-factor-multi-stream.csv", S.toCsv(headers, data), "text/csv;charset=utf-8");
  }

  function exportJson() {
    if (!lastSummary) return;
    triggerDownload("exergy-factor-multi-stream.json", JSON.stringify(lastSummary, null, 2), "application/json;charset=utf-8");
  }

  loadDictionary().then(() => {
    rows = TEMPLATES.industrial.map((r) => ({ ...r }));
    renderTable();

    document.querySelectorAll("[data-batch-template]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-batch-template");
        if (TEMPLATES[key]) {
          rows = TEMPLATES[key].map((r) => ({ ...r }));
          $("batch-import-status").hidden = true;
          renderTable();
        }
      });
    });

    $("batch-ambient-c").addEventListener("input", () => {
      const val = Number($("batch-ambient-c").value);
      if (!Number.isFinite(val)) return;
      rows.forEach((r) => {
        if (r.form !== "cooling") r.sink_c = val;
      });
      renderResultsOnly();
    });

    $("batch-add-row").addEventListener("click", () => {
      const ambient = Number($("batch-ambient-c").value);
      rows.push({
        label: `Stream ${rows.length + 1}`,
        form: "heat",
        quantity: 100,
        unit: "MWh",
        source_c: 100,
        return_c: "",
        pressure_barg: "",
        process_id: "",
        sink_c: Number.isFinite(ambient) ? ambient : 20,
      });
      renderTable();
    });

    $("batch-csv-file").addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => importCsvString(String(reader.result || ""));
      reader.readAsText(file);
    });

    $("batch-export-csv").addEventListener("click", exportCsv);
    $("batch-export-json").addEventListener("click", exportJson);
  });
})();
