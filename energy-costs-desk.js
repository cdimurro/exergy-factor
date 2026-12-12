/* Private desk shell: local file intake, confirmed facts as immutable
   revisions, grounded questions and the Before You Buy memo. No upload leaves
   this tab unless a private service is configured, and none is by default. */
(function () {
  "use strict";

  const C = window.EXERGY_FACTOR_ENERGY_COSTS;
  if (!C) return;
  const $ = function (id) { return document.getElementById(id); };
  const MAX_FILES = 10;
  const MAX_BYTES = 25 * 1024 * 1024;
  const ALLOWED = ["csv", "xlsx", "pdf"];

  const state = {
    files: [],
    revision: 1,
    facts: [
      { id: "gas_price", label: "Gas price", value: "12.00", unit: "USD/MMBtu_IT", locator: "example", confirmed: true },
      { id: "gas_efficiency", label: "Boiler efficiency", value: "80", unit: "%", locator: "example", confirmed: true },
      { id: "electric_price", label: "Electricity price", value: "0.105", unit: "USD/kWh", locator: "example", confirmed: true },
      { id: "cop", label: "Heat-pump COP", value: "3.0", unit: "-", locator: "example", confirmed: true },
      { id: "duty", label: "Duty load", value: "4000", unit: "MWh_th/yr", locator: "example", confirmed: true },
      { id: "peak_kw", label: "New billing peak", value: "0", unit: "kW", locator: "example", confirmed: true },
      { id: "baseline_boiler", label: "Replacement boiler", value: "1200000", unit: "USD", locator: "example", confirmed: true },
      { id: "proposed_system", label: "Heat-recovery bid", value: "1650000", unit: "USD", locator: "example", confirmed: true },
      { id: "annual_saving", label: "Net annual saving", value: "150000", unit: "USD/yr", locator: "example", confirmed: true },
    ],
    answers: [],
  };

  function fact(id) {
    const row = state.facts.find(function (item) { return item.id === id; });
    return row ? row.value : "";
  }

  function caseAScenario() {
    return {
      gasPrice: fact("gas_price"),
      gasUnit: "MMBtu_IT",
      gasEfficiency: fact("gas_efficiency"),
      electricPrice: fact("electric_price"),
      electricUnit: "kWh",
      cop: fact("cop"),
      duty: fact("duty"),
      peakKw: fact("peak_kw"),
      peakRate: 15,
    };
  }

  function memoModel() {
    const a = C.computeScenario(caseAScenario());
    const b = C.caseB({
      baseline: fact("baseline_boiler"),
      proposed: fact("proposed_system"),
      saving: fact("annual_saving"),
      years: 5,
      rate: 0.08,
    });
    const c = C.caseC({});
    return { a: a, b: b, c: c };
  }

  function renderMemo() {
    const model = memoModel();
    const decision = model.b.npv > 0
      ? "Investigate the heat-recovery bid before ordering a boiler."
      : "The bid does not clear the hurdle on the numbers entered.";
    const numbers = [
      ["Extra cost", C.formatMoney(model.b.outlay, 0)],
      ["Net annual saving", C.formatMoney(Number(fact("annual_saving")), 0)],
      ["Payback", model.b.payback === null ? "Never" : C.formatNumber(model.b.payback, 1) + " yr"],
    ];
    const secondary = [
      ["NPV at 8%", C.formatMoney(model.b.npv, 0)],
      ["Max bid", C.formatMoney(model.b.maxBid, 0)],
      ["Break-even saving", C.formatMoney(model.b.breakEvenSaving, 0) + "/yr"],
    ];
    const reversal = model.b.breakEvenSaving === null
      ? "Without a saving there is nothing to reverse."
      : "Below " + C.formatMoney(model.b.breakEvenSaving, 0) + "/year of savings, the project loses value over five years at 8%.";
    const next = Number(fact("peak_kw")) > 0
      ? "Confirm the billing peak change with your utility before signing."
      : "Verify the replacement budget and firm capacity with plant engineering.";
    const alternatives = [
      ["Gas boiler", model.a.gas.annual],
      ["Heat pump", model.a.pump.annual],
      ["Resistance", model.a.resistance.annual],
    ];
    $("memo").innerHTML =
      '<p class="desk-memo-headline">' + decision + "</p>" +
      '<div class="desk-memo-numbers">' + numbers.map(function (item) {
        return '<div class="desk-memo-number"><span>' + item[0] + "</span><strong>" + item[1] + "</strong></div>";
      }).join("") + "</div>" +
      '<div class="desk-memo-numbers">' + secondary.map(function (item) {
        return '<div class="desk-memo-number"><span>' + item[0] + "</span><strong>" + item[1] + "</strong></div>";
      }).join("") + "</div>" +
      '<p class="desk-memo-line"><strong>What would reverse it:</strong> ' + reversal + "</p>" +
      '<p class="desk-memo-line"><strong>Next:</strong> ' + next + "</p>" +
      '<details class="costs-details"><summary>How we got this</summary>' + howWeGotThis(model) + "</details>" +
      '<details class="costs-details"><summary>Compare alternatives</summary>' + compareTable(alternatives) + "</details>";
  }

  function howWeGotThis(model) {
    return "<dl>" +
      "<dt>Incremental outlay</dt><dd>" + C.formatMoney(model.b.outlay, 0) + " = bid - unavoidable replacement</dd>" +
      "<dt>Annuity factor</dt><dd>" + C.formatNumber(model.b.annuity, 4) + " at 8% over 5 years</dd>" +
      "<dt>NPV</dt><dd>-" + C.formatMoney(model.b.outlay, 0) + " + saving x annuity = " + C.formatMoney(model.b.npv, 0) + "</dd>" +
      "<dt>Max bid</dt><dd>baseline + saving x annuity = " + C.formatMoney(model.b.maxBid, 0) + "</dd>" +
      "<dt>Heat pump delivered</dt><dd>" + (model.a.pump.delivered === null ? "-" : C.formatMoney(model.a.pump.delivered, 2) + "/MWh_th") + "</dd>" +
      "<dt>Gas delivered</dt><dd>" + (model.a.gas.delivered === null ? "-" : C.formatMoney(model.a.gas.delivered, 2) + "/MWh_th") + "</dd>" +
      "<dt>Heat transfer ceiling</dt><dd>" + (model.c.ceiling === null ? "-" : C.formatMoney(model.c.ceiling, 2) + "/source MWh_th") + "</dd>" +
      "</dl>";
  }

  function compareTable(rows) {
    return '<table class="desk-table"><thead><tr><th scope="col">Route</th><th scope="col">Annual energy charges</th></tr></thead><tbody>' +
      rows.map(function (row) {
        return "<tr><td>" + row[0] + '</td><td class="num">' + (row[1] === null ? "Unsupported" : C.formatMoney(row[1], 0)) + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  function renderFacts() {
    $("facts-body").innerHTML = state.facts.map(function (row, index) {
      return '<tr><td>' + row.label + "</td>" +
        '<td><input data-fact="' + index + '" data-fact-id="' + row.id + '" value="' + row.value + '" aria-label="' + row.label + '" /></td>' +
        "<td>" + row.locator + "</td></tr>";
    }).join("");
    $("revision-label").textContent = "Revision r" + state.revision + (state.revision > 1 ? " - edited from r" + (state.revision - 1) : "");
  }

  function commitFact(index, value) {
    const row = state.facts[index];
    if (!row || row.value === value) return;
    state.facts[index] = Object.assign({}, row, { value: value, priorRevisionId: "r" + state.revision });
    state.revision += 1;
    renderFacts();
    renderMemo();
    invalidateAnswers();
  }

  function invalidateAnswers() {
    state.answers.forEach(function (answer) { answer.stale = true; });
  }

  function renderFiles() {
    $("file-list").innerHTML = state.files.map(function (file, index) {
      return '<li class="desk-file">' +
        '<span class="desk-file-name">' + file.name + "</span>" +
        '<span class="desk-state" data-state="' + file.state + '">' + file.state.replace("-", " ") + "</span>" +
        (file.state === "cancelled"
          ? '<button type="button" class="browse-button" data-retry="' + index + '">Retry</button>'
          : '<button type="button" class="browse-button" data-cancel="' + index + '">Cancel</button>') +
        "</li>";
    }).join("");
  }

  function acceptFiles(fileList) {
    Array.prototype.forEach.call(fileList, function (file) {
      const extension = (file.name.split(".").pop() || "").toLowerCase();
      let state_ = "ready";
      if (state.files.length >= MAX_FILES) state_ = "needs-review";
      else if (file.size > MAX_BYTES) state_ = "needs-review";
      else if (ALLOWED.indexOf(extension) === -1) state_ = "needs-review";
      else if (extension === "pdf") state_ = "partial";
      state.files.push({ name: file.name, size: file.size, state: state_, extension: extension });
    });
    renderFiles();
  }

  const CHIP_INTENTS = {
    "what costs less per job?": "cheapest_per_job",
    "why is cheaper gas costing more?": "cheapest_per_job",
    "what changes?": "sensitivity_peak",
    "what changes with 400 kw peak?": "sensitivity_peak",
    "what if our electricity peak rises by 400 kw every month?": "sensitivity_peak",
    "what can we sell this heat for?": "stranded_price",
    "is the $1.65m quote worth investigating?": "replacement_worth",
    "is the quote worth investigating?": "replacement_worth",
    "which supplier performs best?": "supplier_rank",
  };

  const CLARIFY_OPTIONS = [
    { intent: "cheapest_per_job", label: "What costs less per job?" },
    { intent: "sensitivity_peak", label: "What changes with 400 kW peak?" },
    { intent: "stranded_price", label: "What can we sell this heat for?" },
    { intent: "replacement_worth", label: "Is the $1.65m quote worth investigating?" },
  ];

  function resolveIntent(text, explicitIntent) {
    if (explicitIntent) return explicitIntent;
    const key = String(text || "").trim().replace(/\s+/g, " ").toLowerCase();
    return CHIP_INTENTS[key] || null;
  }

  function answerQuestion(text, explicitIntent) {
    const question = (text || "").trim();
    if (!question && !explicitIntent) return;
    const model = memoModel();
    const a = model.a;
    const intent = resolveIntent(question, explicitIntent);
    $("ask-clarify").hidden = true;
    let body;
    if (intent === "sensitivity_peak") {
      const withPeak = C.computeScenario(Object.assign(caseAScenario(), { peakKw: 400 }));
      body = {
        headline: C.formatMoney(withPeak.demandAnnual, 0) + " of demand charge",
        detail: "At $15/kW-month, 400 kW every month adds " + C.formatMoney(withPeak.demandAnnual, 0) +
          " a year. On these components the heat pump is then " + C.formatMoney(Math.abs(withPeak.difference), 0) +
          (withPeak.difference < 0 ? " more" : " less") + " than gas, against " + C.formatMoney(Math.abs(a.difference), 0) +
          " before the peak.",
      };
    } else if (intent === "stranded_price") {
      body = {
        headline: model.c.ceiling === null ? "No identified use" : C.formatMoney(model.c.ceiling, 2) + " per source MWh_th",
        detail: model.c.deal
          ? "The buyer ceiling is " + C.formatMoney(model.c.ceiling, 2) + " and the supplier floor is " + C.formatMoney(model.c.floor, 2) +
            ", a joint surplus of " + C.formatMoney(model.c.surplus, 0) + " a year before sharing. This is a negotiation screen, not an offer."
          : "The buyer ceiling does not clear the supplier floor, so there is no mutually beneficial deal at these costs.",
      };
    } else if (intent === "cheapest_per_job") {
      body = a.difference === null
        ? { headline: "Need a price and an efficiency", detail: "Confirm a fuel price, a delivery efficiency and an electricity price first." }
        : {
            headline: a.difference > 0 ? "The heat pump costs less per job" : "Gas costs less per job",
            detail: "Per delivered MWh: gas " + C.formatMoney(a.gas.delivered, 2) + " versus heat pump " + C.formatMoney(a.pump.delivered, 2) +
              ". Energy charges only, before capital and maintenance.",
          };
    } else if (intent === "replacement_worth") {
      body = model.b.payback === null
        ? { headline: "Need annual net saving", detail: "Enter a positive net annual saving to evaluate payback and NPV." }
        : {
            headline: (model.b.npv > 0 ? "Worth investigating if due now" : "Does not clear the 8% hurdle"),
            detail: "Extra cost " + C.formatMoney(model.b.outlay, 0) + ", simple payback " + C.formatNumber(model.b.payback, 1) +
              " years, NPV " + C.formatMoney(model.b.npv, 0) + ".",
          };
    } else if (intent === "supplier_rank") {
      body = {
        headline: "Insufficient peer evidence",
        detail: "There aren't enough comparable measured installations to rank suppliers. Compare the guaranteed performance at your temperatures.",
      };
    } else {
      body = {
        headline: "Need to narrow the question",
        detail: "Choose a structured decision question below instead of guessing from free text.",
      };
      renderClarify(CLARIFY_OPTIONS);
    }
    $("ask-answer").hidden = false;
    $("ask-answer").innerHTML = "<strong>" + body.headline + "</strong>" + body.detail;
  }

  function renderClarify(options) {
    const box = $("ask-clarify");
    box.hidden = false;
    box.innerHTML = options.map(function (option) {
      return '<button type="button" class="desk-chip" data-clarify="' + option.label + '" data-clarify-intent="' + option.intent + '">' + option.label + "</button>";
    }).join("") + '<button type="button" class="desk-chip" data-clarify="__skip">I don\u2019t know</button>';
  }

  const PRIVATE_MARKERS = ["SYMB-", "internal_only", "private_model_trace", "raw_attachment"];

  function scrub(text) {
    let value = String(text === null || text === undefined ? "" : text);
    PRIVATE_MARKERS.forEach(function (marker) { value = value.split(marker).join("[withheld]"); });
    return value;
  }

  function memoExportRows() {
    const model = memoModel();
    return [
      { item: "Incremental outlay", value: model.b.outlay, unit: "USD" },
      { item: "Net annual saving", value: Number(fact("annual_saving")), unit: "USD/yr" },
      { item: "Payback", value: model.b.payback, unit: "years" },
      { item: "NPV at 8%", value: model.b.npv, unit: "USD" },
      { item: "Maximum bid", value: model.b.maxBid, unit: "USD" },
      { item: "Break-even saving", value: model.b.breakEvenSaving, unit: "USD/yr" },
      { item: "Gas delivered", value: model.a.gas.delivered, unit: "USD/MWh_th" },
      { item: "Heat-pump delivered", value: model.a.pump.delivered, unit: "USD/MWh_th" },
      { item: "Heat transfer ceiling", value: model.c.ceiling, unit: "USD/source MWh_th" },
    ];
  }

  function download(name, contents, type) {
    const blob = new Blob([contents], { type: type || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  function bind() {
    $("file-input").addEventListener("change", function (event) { acceptFiles(event.target.files); event.target.value = ""; });
    const zone = $("drop-zone");
    zone.addEventListener("dragover", function (event) { event.preventDefault(); zone.classList.add("is-active"); });
    zone.addEventListener("dragleave", function () { zone.classList.remove("is-active"); });
    zone.addEventListener("drop", function (event) {
      event.preventDefault();
      zone.classList.remove("is-active");
      acceptFiles(event.dataTransfer.files);
    });
    $("file-list").addEventListener("click", function (event) {
      const cancel = event.target.closest("[data-cancel]");
      const retry = event.target.closest("[data-retry]");
      if (cancel) state.files[Number(cancel.getAttribute("data-cancel"))].state = "cancelled";
      if (retry) state.files[Number(retry.getAttribute("data-retry"))].state = "ready";
      renderFiles();
    });
    $("facts-body").addEventListener("change", function (event) {
      const input = event.target.closest("[data-fact]");
      if (input) commitFact(Number(input.getAttribute("data-fact")), input.value);
    });
    $("ask-form").addEventListener("submit", function (event) {
      event.preventDefault();
      answerQuestion($("ask-input").value);
    });
    $("ask-chips").addEventListener("click", function (event) {
      const chip = event.target.closest(".desk-chip");
      if (chip) {
        $("ask-input").value = chip.textContent;
        answerQuestion(chip.textContent, chip.getAttribute("data-intent"));
      }
    });
    $("ask-clarify").addEventListener("click", function (event) {
      const chip = event.target.closest("[data-clarify]");
      if (!chip) return;
      const value = chip.getAttribute("data-clarify");
      const intent = chip.getAttribute("data-clarify-intent");
      $("ask-clarify").hidden = true;
      if (value === "__skip") {
        $("ask-answer").hidden = false;
        $("ask-answer").innerHTML = "<strong>No change yet</strong>Answer with a confirmed value, or leave the field unknown rather than guessing.";
        return;
      }
      answerQuestion(value, intent);
    });
    $("memo-export-csv").addEventListener("click", function () {
      const rows = memoExportRows().map(function (row) {
        return { item: scrub(row.item), value: row.value === null ? "" : row.value, unit: row.unit };
      });
      download("before-you-buy.csv", C.toCsv(rows, [
        { label: "Item", value: "item" },
        { label: "Value", value: "value" },
        { label: "Unit", value: "unit" },
      ]));
    });
    $("memo-export-json").addEventListener("click", function () {
      const payload = {
        schema: "decision-view/1",
        revision: "r" + state.revision,
        status: memoModel().b.npv > 0 ? "conditional" : "unfavourable",
        evidence: "illustration",
        metrics: memoExportRows().map(function (row) {
          return { id: row.item, value: row.value, unit: row.unit };
        }),
      };
      download("before-you-buy.json", scrub(JSON.stringify(payload, null, 2)), "application/json;charset=utf-8");
    });
    $("memo-print").addEventListener("click", function () { window.print(); });
  }

  function checkService() {
    const base = window.EXERGY_DESK_API_BASE || "http://127.0.0.1:8080";
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(function () { if (controller) controller.abort(); }, 2500);
    fetch(base + "/api/v1/health", { credentials: "omit", signal: controller ? controller.signal : undefined })
      .then(function (response) { return response.ok ? response.json() : Promise.reject(new Error("unavailable")); })
      .then(function (health) {
        if (!health || health.private_enabled !== true) throw new Error("unavailable");
      })
      .catch(function () {
        const notice = $("service-notice");
        notice.hidden = false;
        notice.textContent = "Private service unavailable. File analysis is paused; the local memo controls below still work with confirmed values.";
      })
      .finally(function () { clearTimeout(timer); });
  }

  function init() {
    bind();
    renderFiles();
    renderFacts();
    renderMemo();
    checkService();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.EXERGY_FACTOR_ENERGY_COSTS_DESK = { state: state, memoModel: memoModel, scrub: scrub };
})();
