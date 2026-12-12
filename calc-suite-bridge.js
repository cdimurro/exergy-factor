"use strict";

// Bridges the upgraded Exergy Factor calculator page with the rest of the suite
// (URL handoff from Resolve/Ledger, plain-language electricity equivalent gloss,
// and Copy Notation button) without altering script.js calculation contracts.

(function initCalculatorSuiteBridge() {
  const $ = (id) => document.getElementById(id);

  function updatePlainGloss() {
    const gloss = $("gloss-output");
    if (!gloss) return;
    const fxTxt = ($("fx-output")?.textContent || "").trim();
    const workTxt = ($("work-output")?.textContent || "").trim();
    const qty = ($("energy-value")?.value || "").trim();
    const unit = $("energy-unit")?.value || "MWh";
    const formSelect = $("energy-form");
    const formLabel = formSelect && formSelect.selectedOptions[0] ? formSelect.selectedOptions[0].textContent.trim().toLowerCase() : "energy";

    if (!fxTxt || fxTxt === "No result" || !workTxt || workTxt === "No result") {
      gloss.hidden = true;
      gloss.textContent = "";
      return;
    }

    const formVal = formSelect ? formSelect.value : "";
    let desc = formLabel;
    if (formVal === "heat" || formVal === "cooling") {
      const sVal = ($("source-temp")?.value || "").trim();
      const sUnit = $("source-unit")?.value || "C";
      const unitSym = sUnit === "K" ? "K" : `°${sUnit}`;
      if (sVal !== "") desc = `${sVal} ${unitSym} ${formLabel}`;
    }

    gloss.hidden = false;
    gloss.textContent = `Plain-language equivalent: ${qty} ${unit} of ${desc} can do at most the work of ${workTxt} of electricity.`;
  }

  const PAIRED_FORM_TOGGLE = {
    naturalGasLhv: ["naturalGasHhv", false],
    hydrogenLhv: ["hydrogen", false],
    dieselHhv: ["dieselLhv", true],
    gasolineHhv: ["gasolineLhv", true],
    coalHhv: ["coalLhv", true],
    crudeOilHhv: ["crudeOil", true],
    methanolHhv: ["methanolLhv", true],
    ammoniaHhv: ["ammoniaLhv", true],
    ethanolHhv: ["ethanolLhv", true],
    propaneHhv: ["propaneLhv", true],
    keroseneHhv: ["keroseneLhv", true],
    bunkerFuelHhv: ["bunkerFuelLhv", true],
    biomassHhv: ["biomassLhv", true],
    biogasLhv: ["biogasHhv", false],
    syngasHhv: ["syngasLhv", true],
  };

  function applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    if (![...params.keys()].length) return;
    const form = params.get("form");
    const unit = params.get("unit");
    const qty = params.get("qty");
    const source = params.get("source");
    const sink = params.get("sink");

    if (form && $("energy-form")) {
      const hasOpt = [...$("energy-form").options].some((o) => o.value === form);
      if (hasOpt) {
        $("energy-form").value = form;
        $("energy-form").dispatchEvent(new Event("change", { bubbles: true }));
      } else if (PAIRED_FORM_TOGGLE[form]) {
        const [optVal, hhvChecked] = PAIRED_FORM_TOGGLE[form];
        $("energy-form").value = optVal;
        $("energy-form").dispatchEvent(new Event("change", { bubbles: true }));
        const toggle = $("energy-basis-toggle");
        if (toggle && toggle.checked !== hhvChecked) {
          toggle.checked = hhvChecked;
          toggle.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    }
    if (unit && $("energy-unit")) {
      const hasUnit = [...$("energy-unit").options].some((o) => o.value === unit);
      if (hasUnit) {
        $("energy-unit").value = unit;
        $("energy-unit").dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    if (qty !== null && $("energy-value")) {
      $("energy-value").value = qty;
      $("energy-value").dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (source !== null && $("source-temp")) {
      $("source-temp").value = source;
      $("source-temp").dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (sink !== null && $("sink-temp")) {
      $("sink-temp").value = sink;
      $("sink-temp").dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      applyQueryParams();
      updatePlainGloss();
    }, 0);

    const form = $("calculator-form");
    if (form) {
      form.addEventListener("input", () => setTimeout(updatePlainGloss, 0));
      form.addEventListener("change", () => setTimeout(updatePlainGloss, 0));
    }
    document.querySelectorAll("[data-example]").forEach((btn) => {
      btn.addEventListener("click", () => setTimeout(updatePlainGloss, 0));
    });

    const copyBtn = $("copy-notation");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const notation = ($("notation-output")?.textContent || "").trim();
        if (!notation || !navigator.clipboard) return;
        navigator.clipboard.writeText(notation).then(() => {
          copyBtn.textContent = "Copied";
          setTimeout(() => {
            copyBtn.textContent = "Copy notation";
          }, 1200);
        });
      });
    }
  });
})();
