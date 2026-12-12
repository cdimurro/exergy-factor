"use strict";

(function initResolvePage() {
  const S = window.EXERGY_FACTOR_SUITE;
  if (!S) return;

  let dictionary = [];
  let lastResult = null;
  const $ = (id) => document.getElementById(id);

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

  function populateProcessSelect() {
    const select = $("resolve-process");
    if (!select) return;
    select.innerHTML = "";
    dictionary.forEach((entry) => {
      const opt = document.createElement("option");
      opt.value = entry.process_id;
      opt.textContent = `${entry.label} (${entry.temp_c_min}–${entry.temp_c_max} °C)`;
      select.appendChild(opt);
    });
    const match = dictionary.find((e) => e.process_id === "food_pasteurization_scalding");
    if (match) select.value = match.process_id;
  }

  function syncModeVisibility() {
    const mode = $("resolve-mode").value;
    $("panel-mode-steam").hidden = mode !== "steam";
    $("panel-mode-dictionary").hidden = mode !== "dictionary";
    $("panel-mode-measured-supply").hidden = mode !== "measured";
    $("panel-mode-measured-return").hidden = mode !== "measured";
  }

  function formatFxDisplay(res) {
    if (Number.isFinite(res.fx)) return S.formatFx(res.fx, 3);
    if (res.fidelity_tier === "F0") return "0.000–1.000";
    const suffix = res.fx_high_open ? "+" : "";
    return `${S.formatFx(res.fx_low, 3)}–${S.formatFx(res.fx_high, 3)}${suffix}`;
  }

  function formatExergyDisplay(res) {
    if (Number.isFinite(res.accessible_exergy)) {
      return `${S.formatCompact(res.accessible_exergy, 3)} ${res.unit}`;
    }
    if (res.fx_high_open) {
      return `≥ ${S.formatCompact(res.accessible_exergy_low, 3)} ${res.unit}`;
    }
    return `${S.formatCompact(res.accessible_exergy_low, 3)}–${S.formatCompact(res.accessible_exergy_high, 3)} ${res.unit}`;
  }

  function formatAnergyDisplay(res) {
    const energy = Number(res.energy);
    if (!Number.isFinite(energy)) return "—";
    if (Number.isFinite(res.accessible_exergy)) {
      const an = Math.max(0, energy - res.accessible_exergy);
      return `${S.formatCompact(an, 3)} ${res.unit}`;
    }
    const lo = Math.max(0, energy - res.accessible_exergy_high);
    const hi = Math.max(0, energy - res.accessible_exergy_low);
    return `${S.formatCompact(lo, 3)}–${S.formatCompact(hi, 3)} ${res.unit}`;
  }

  function evaluateResolver() {
    syncModeVisibility();
    const errBox = $("resolve-error");
    const mode = $("resolve-mode").value;
    const qty = $("resolve-energy").value;
    const unit = $("resolve-unit").value;
    const sinkC = S.toCelsius($("resolve-sink").value, $("resolve-sink-unit").value);

    const payload = { energy: qty, unit, sinkC, mode };
    if (mode === "steam") {
      payload.pressureValue = $("resolve-pressure").value;
      payload.pressureUnit = $("resolve-pressure-unit").value;
    } else if (mode === "dictionary") {
      payload.processId = $("resolve-process").value;
    } else if (mode === "measured") {
      const mVal = $("resolve-measured").value;
      const mUnit = $("resolve-measured-unit").value;
      const rVal = $("resolve-return").value;
      payload.measuredC = mVal === "" ? "" : S.toCelsius(mVal, mUnit);
      payload.returnC = rVal === "" ? "" : S.toCelsius(rVal, mUnit);
    }

    try {
      const res = S.resolvePhysicalState(payload, dictionary);
      lastResult = res;
      errBox.hidden = true;
      errBox.textContent = "";

      $("resolve-fx-out").textContent = formatFxDisplay(res);
      $("resolve-notation-out").textContent = res.notation;
      $("resolve-exergy-out").textContent = formatExergyDisplay(res);
      $("resolve-anergy-out").textContent = formatAnergyDisplay(res);

      const calcLink = $("resolve-open-calculator");
      const targetTemp = Number.isFinite(res.source_c)
        ? res.source_c
        : Number.isFinite(res.source_c_min)
          ? res.source_c_min
          : null;
      if (targetTemp !== null) {
        const params = new URLSearchParams({
          form: res.stream_type === "cooling" ? "cooling" : "heat",
          qty: String(res.energy),
          unit: res.unit,
          source: String(Number(targetTemp.toFixed(2))),
          sink: String(Number(res.sink_c.toFixed(2))),
        });
        calcLink.href = `index.html?${params.toString()}`;
        calcLink.hidden = false;
      } else {
        calcLink.hidden = true;
      }
    } catch (err) {
      lastResult = null;
      errBox.hidden = false;
      errBox.textContent = err.message;
      $("resolve-fx-out").textContent = "No result";
      $("resolve-notation-out").textContent = "Check the inputs";
      $("resolve-exergy-out").textContent = "No result";
      $("resolve-anergy-out").textContent = "No result";
    }
  }

  function applyExample(key) {
    $("resolve-sink").value = "20";
    $("resolve-sink-unit").value = "C";
    $("resolve-unit").value = "MWh";
    if (key === "steam10") {
      $("resolve-mode").value = "steam";
      $("resolve-pressure").value = "10";
      $("resolve-pressure-unit").value = "bar_g";
      $("resolve-energy").value = "50";
    } else if (key === "pasteurization") {
      $("resolve-mode").value = "dictionary";
      $("resolve-process").value = "food_pasteurization_scalding";
      $("resolve-energy").value = "100";
    } else if (key === "district85") {
      $("resolve-mode").value = "measured";
      $("resolve-measured").value = "85";
      $("resolve-return").value = "55";
      $("resolve-measured-unit").value = "C";
      $("resolve-energy").value = "200";
    } else if (key === "spaceheat") {
      $("resolve-mode").value = "dictionary";
      $("resolve-process").value = "space_heating_low_temp_hydronic";
      $("resolve-energy").value = "80";
    } else if (key === "glass") {
      $("resolve-mode").value = "dictionary";
      $("resolve-process").value = "glass_and_ceramics_melting";
      $("resolve-energy").value = "400";
    } else if (key === "cooling") {
      $("resolve-mode").value = "dictionary";
      $("resolve-process").value = "chilled_water_hvac";
      $("resolve-energy").value = "100";
      $("resolve-sink").value = "30";
    }
    evaluateResolver();
  }

  function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadDictionary().then(() => {
      populateProcessSelect();
      const params = new URLSearchParams(window.location.search);
      if (params.get("process")) {
        const match = dictionary.find((e) => e.process_id === params.get("process"));
        if (match) {
          $("resolve-mode").value = "dictionary";
          $("resolve-process").value = match.process_id;
        }
      } else if (params.get("pressure_barg")) {
        $("resolve-mode").value = "steam";
        $("resolve-pressure").value = params.get("pressure_barg");
      }
      if (params.get("qty")) $("resolve-energy").value = params.get("qty");
      evaluateResolver();
    });

    [
      "resolve-mode",
      "resolve-energy",
      "resolve-unit",
      "resolve-sink",
      "resolve-sink-unit",
      "resolve-pressure",
      "resolve-pressure-unit",
      "resolve-process",
      "resolve-measured",
      "resolve-return",
      "resolve-measured-unit",
    ].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener("input", evaluateResolver);
        el.addEventListener("change", evaluateResolver);
      }
    });

    document.querySelectorAll("[data-resolve-example]").forEach((btn) => {
      btn.addEventListener("click", () => applyExample(btn.getAttribute("data-resolve-example")));
    });

    $("resolve-export-csv").addEventListener("click", () => {
      if (!lastResult) return;
      const headers = [
        "resolution_tier",
        "fidelity_tier",
        "evidence_class",
        "energy",
        "unit",
        "sink_c",
        "fx",
        "fx_low",
        "fx_high",
        "accessible_exergy_low",
        "accessible_exergy_high",
        "notation",
        "method",
        "citation",
      ];
      const row = [
        lastResult.resolution_tier,
        lastResult.fidelity_tier,
        lastResult.evidence_class,
        lastResult.energy,
        lastResult.unit,
        lastResult.sink_c,
        Number.isFinite(lastResult.fx) ? lastResult.fx.toFixed(6) : "",
        Number.isFinite(lastResult.fx_low) ? lastResult.fx_low.toFixed(6) : "",
        Number.isFinite(lastResult.fx_high) ? lastResult.fx_high.toFixed(6) : "",
        Number.isFinite(lastResult.accessible_exergy_low) ? lastResult.accessible_exergy_low.toFixed(6) : "",
        Number.isFinite(lastResult.accessible_exergy_high) ? lastResult.accessible_exergy_high.toFixed(6) : "",
        lastResult.notation,
        lastResult.method,
        lastResult.citation || "",
      ];
      downloadFile("exergy-factor-process.csv", S.toCsv(headers, [row]), "text/csv;charset=utf-8");
    });

    $("resolve-export-json").addEventListener("click", () => {
      if (!lastResult) return;
      downloadFile("exergy-factor-process.json", JSON.stringify(lastResult, null, 2), "application/json;charset=utf-8");
    });
  });
})();
