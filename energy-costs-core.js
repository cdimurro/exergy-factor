/* Energy Costs core: unit conversions, cost arithmetic, table filtering and CSV
   helpers. Pure functions only, so the Node tests can exercise them without a DOM. */
(function () {
  "use strict";

  const root = typeof window !== "undefined" ? window : globalThis;

  // Exact quantity-and-quality constants. A therm is the US legal therm.
  const MWH_PER_UNIT = {
    Wh: 1e-6,
    kWh: 0.001,
    MWh: 1,
    GWh: 1000,
    TWh: 1e6,
    J: 1 / 3.6e9,
    kJ: 1 / 3.6e6,
    MJ: 1 / 3600,
    GJ: 1 / 3.6,
    TJ: 1000 / 3.6,
    EJ: 1e9 / 3.6,
    Btu: 1055.05585262 / 3.6e9,
    kBtu: 1055.05585262 / 3.6e6,
    MMBtu_IT: 0.2930710701722,
    MMBtu: 0.2930710701722,
    Quad: 1.05505585262e18 / 3.6e9,
    therm: 105480400 / 3600000000,
    kcal: 4184 / 3.6e9,
    "ton-hr": (12000 * 1055.05585262) / 3.6e9,
    boe: (5.8 * 1.05505585262e9) / 3.6e9,
  };
  // These are volumes, not energies: they need a declared heat content.
  const VOLUME_MULTIPLIER = { "scf(natural gas)": 1, "Mcf(natural gas)": 1000, "MMcf(natural gas)": 1000000 };
  const BTU_IT_TO_MWH = 1055.05585262 / 3.6e9;
  const CANONICAL_T0_C = 20;

  const JOBS = {
    wash: { label: "Wash water 15 -> 55 C", service: "Wash water 15-55 C", inlet: 15, outlet: 55, cooling: false },
    space: { label: "Space heating 20 -> 45 C", service: "Space heating 20-45 C", inlet: 20, outlet: 45, cooling: false },
    process: { label: "Process heat 80 -> 120 C", service: "Process heat 80-120 C", inlet: 80, outlet: 120, cooling: false },
    cold: { label: "Cold store cooling 2 -> 30 C", service: "Cold store cooling 2-30 C", inlet: 2, outlet: 30, cooling: true },
    custom: { label: "Custom", service: "Custom job", inlet: null, outlet: null, cooling: false },
  };

  const DEFAULTS = {
    job: "wash",
    duty: 4000,
    productionLitres: 100000000,
    scope: "energy",
    currency: "USD",
    t0: CANONICAL_T0_C,
    gasPrice: 12,
    gasUnit: "MMBtu_IT",
    gasHeatContent: "",
    gasEfficiency: 80,
    gasBasis: "HHV",
    gasRatio: "",
    electricPrice: 0.105,
    electricUnit: "kWh",
    cop: 3,
    peakKw: 0,
    peakRate: 15,
    resistanceIncluded: true,
  };

  const MWH_PER_SERVICE_UNIT = 0.04; // 40 kWh_th per 1,000 L at the example duty.

  function finite(value) {
    if (value === "" || value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function mwhFromVolume(volumeUnit, heatContentBtuPerScf) {
    const heat = finite(heatContentBtuPerScf);
    if (!(heat > 0) || !(volumeUnit in VOLUME_MULTIPLIER)) return null;
    return VOLUME_MULTIPLIER[volumeUnit] * heat * BTU_IT_TO_MWH;
  }

  function energyPerUnit(unit, heatContentBtuPerScf) {
    if (unit in VOLUME_MULTIPLIER) return mwhFromVolume(unit, heatContentBtuPerScf);
    return unit in MWH_PER_UNIT ? MWH_PER_UNIT[unit] : null;
  }

  // Price per purchased MWh, on the basis the price was stated in.
  function pricePerInputMwh(price, unit, heatContentBtuPerScf) {
    const value = finite(price);
    const energy = energyPerUnit(unit, heatContentBtuPerScf);
    if (value === null || value < 0 || !(energy > 0)) return null;
    return value / energy;
  }

  // Convert a stated-basis input cost to the appliance's efficiency basis.
  // ratio is the LHV/HHV energy ratio of the fuel (LHV content / HHV content).
  function toEfficiencyBasis(inputCost, priceBasis, efficiencyBasis, ratio) {
    if (inputCost === null) return { cost: null, reason: "Need price" };
    if (!priceBasis || priceBasis === efficiencyBasis) return { cost: inputCost, reason: null };
    const factor = finite(ratio);
    if (!(factor > 0)) return { cost: null, reason: "Need LHV/HHV conversion" };
    return { cost: priceBasis === "HHV" ? inputCost / factor : inputCost * factor, reason: null };
  }

  function qualityFactor(jobKey, t0) {
    const job = JOBS[jobKey] || JOBS.custom;
    const reference = finite(t0) ?? CANONICAL_T0_C;
    if (job.inlet === null || job.outlet === null) return null;
    const referenceK = reference + 273.15;
    if (job.cooling) return referenceK / (job.inlet + 273.15) - 1;
    return 1 - referenceK / (job.outlet + 273.15);
  }

  function optionCosts(input) {
    const duty = finite(input.dutyMwh);
    const delivered = input.inputCost !== null && finite(input.efficiency) > 0
      ? input.inputCost / input.efficiency
      : null;
    const reason = delivered === null ? (input.reason || "Need efficiency or heat meter") : null;
    const energyAnnual = delivered !== null && duty !== null ? delivered * duty : null;
    const extras = (finite(input.demandAnnual) || 0) + (finite(input.otherAnnual) || 0) + (finite(input.capitalAnnual) || 0);
    const annual = energyAnnual === null ? null : energyAnnual + extras;
    const serviceUnits = finite(input.serviceUnits);
    return {
      input: input.inputCost,
      delivered: delivered,
      annual: annual,
      perMwh: annual !== null && duty > 0 ? annual / duty : null,
      perServiceUnit: annual !== null && serviceUnits > 0 ? annual / serviceUnits : null,
      reason: reason,
    };
  }

  function computeScenario(state) {
    const settings = Object.assign({}, DEFAULTS, state || {});
    const duty = finite(settings.duty);
    const litres = finite(settings.productionLitres);
    const serviceUnits = litres !== null && litres > 0 ? litres / 1000 : null;
    const mwhPerServiceUnit = duty !== null && serviceUnits ? duty / serviceUnits : MWH_PER_SERVICE_UNIT;

    const gasPriceMwh = pricePerInputMwh(settings.gasPrice, settings.gasUnit, settings.gasHeatContent);
    const gasVolume = settings.gasUnit in VOLUME_MULTIPLIER;
    const gasReason = gasPriceMwh === null
      ? (gasVolume && mwhFromVolume(settings.gasUnit, settings.gasHeatContent) === null ? "Need heat content" : "Need price")
      : null;
    const gasBasis = toEfficiencyBasis(gasPriceMwh, settings.gasPriceBasis || "HHV", settings.gasBasis, settings.gasRatio);
    const efficiencyPct = finite(settings.gasEfficiency);

    const electricMwh = pricePerInputMwh(settings.electricPrice, settings.electricUnit, null);
    const cop = finite(settings.cop);
    const peakKw = finite(settings.peakKw) || 0;
    const peakRate = finite(settings.peakRate) || 0;
    const demandAnnual = peakKw * peakRate * 12;
    const scope = settings.scope || "energy";
    const otherAnnual = scope === "energy" ? 0 : finite(settings.otherAnnual) || 0;
    const capitalAnnual = scope === "lifetime" ? finite(settings.capitalAnnual) || 0 : 0;

    const gas = optionCosts({
      inputCost: gasBasis.cost,
      efficiency: efficiencyPct === null ? null : efficiencyPct / 100,
      dutyMwh: duty,
      serviceUnits: serviceUnits,
      demandAnnual: 0,
      otherAnnual: otherAnnual,
      capitalAnnual: capitalAnnual,
      reason: gasReason || gasBasis.reason,
    });
    const pump = optionCosts({
      inputCost: electricMwh,
      efficiency: cop,
      dutyMwh: duty,
      serviceUnits: serviceUnits,
      demandAnnual: demandAnnual,
      otherAnnual: otherAnnual,
      capitalAnnual: capitalAnnual,
      reason: cop > 0 ? null : "Need COP",
    });
    const resistance = optionCosts({
      inputCost: electricMwh,
      efficiency: 1,
      dutyMwh: duty,
      serviceUnits: serviceUnits,
      demandAnnual: 0,
      otherAnnual: otherAnnual,
      capitalAnnual: capitalAnnual,
      reason: "Need price",
    });

    const difference = gas.annual !== null && pump.annual !== null ? gas.annual - pump.annual : null;
    // Break-even electricity price ignores demand charges so it stays comparable
    // with the published energy-charge threshold.
    const breakEvenKwh = gas.delivered !== null && cop > 0 ? (gas.delivered * cop) / 1000 : null;

    return {
      settings: settings,
      job: JOBS[settings.job] || JOBS.custom,
      duty: duty,
      serviceUnits: serviceUnits,
      mwhPerServiceUnit: mwhPerServiceUnit,
      gas: gas,
      pump: pump,
      resistance: resistance,
      demandAnnual: demandAnnual,
      difference: difference,
      breakEvenKwh: breakEvenKwh,
      quality: qualityFactor(settings.job, settings.t0),
      productionAvailable: serviceUnits !== null,
    };
  }

  // Case B: incremental outlay, level annual saving, discounted horizon.
  function caseB(input) {
    const options = Object.assign({ baseline: 1200000, proposed: 1650000, saving: 150000, years: 5, rate: 0.08 }, input || {});
    const outlay = finite(options.proposed) - finite(options.baseline);
    const years = finite(options.years);
    const rate = finite(options.rate);
    const saving = finite(options.saving);
    const annuity = rate > 0 ? (1 - Math.pow(1 + rate, -years)) / rate : years;
    const npv = -outlay + saving * annuity;
    return {
      outlay: outlay,
      npv: npv,
      payback: saving > 0 ? outlay / saving : null,
      maxBid: finite(options.baseline) + saving * annuity,
      breakEvenSaving: annuity > 0 ? outlay / annuity : null,
      annuity: annuity,
    };
  }

  // Case C: what stranded heat is worth at a source-side transfer meter.
  function caseC(input) {
    const options = Object.assign({
      extracted: 600, compressorMwh: 300, electricity: 100, loss: 0.1, cop: 3,
      buyerAvoided: 60, otherOperation: 3000, network: 6000, supplierCost: 2400, transfer: 10,
    }, input || {});
    // Accounted at the transfer meter: recovered source heat plus the metered
    // compressor electricity that upgrades it, less network loss. The COP sets
    // what the compressor delivers, so the same electricity is never counted
    // twice as both input and output.
    const dispatched = options.extracted + options.compressorMwh;
    const delivered = dispatched * (1 - options.loss);
    const lost = dispatched - delivered;
    const buyerValue = delivered * options.buyerAvoided;
    const buyerCosts = options.compressorMwh * options.electricity + options.otherOperation + options.network;
    const ceiling = options.extracted > 0 ? (buyerValue - buyerCosts) / options.extracted : null;
    const floor = options.extracted > 0 ? options.supplierCost / options.extracted : null;
    const surplus = ceiling !== null && floor !== null ? (ceiling - floor) * options.extracted : null;
    const deal = ceiling !== null && floor !== null && ceiling > floor;
    const transfer = options.transfer;
    return {
      dispatched: dispatched,
      delivered: delivered,
      lost: lost,
      ceiling: ceiling,
      floor: floor,
      surplus: surplus,
      deal: deal,
      buyerShare: ceiling !== null ? (ceiling - transfer) * options.extracted : null,
      supplierShare: floor !== null ? (transfer - floor) * options.extracted : null,
    };
  }

  function normalizeRows(kind, rows, context) {
    const sources = (context && context.sources) || {};
    const list = Array.isArray(rows) ? rows : [];
    return list.map(function (row, index) {
      const sourceId = row.source_id || "";
      const source = sources[sourceId] || {};
      const redistributable = row.redistributable || source.redistributable || "N";
      const base = {
        kind: kind,
        index: index,
        raw: row,
        sourceId: sourceId,
        sourceName: source.name || sourceId,
        license: row.license || source.license || "",
        redistributable: redistributable,
        quality: row.data_quality_flag || "ok",
        geo: row.geo_code || "",
        carrier: row.carrier || "",
        effectiveStart: row.effective_start || "",
        effectiveEnd: row.effective_end || "",
        scope: row.scope || row.charge_scope || "",
        attribution: row.utility || row.place_label || row.manufacturer || "",
      };
      if (kind === "price") {
        base.id = row.price_id;
        base.title = [row.place_label, row.utility, row.carrier].filter(Boolean).join(" - ");
        base.pricePerInputMwh = finite(row.price_per_input_mwh);
        base.originalUnit = row.original_unit || "";
        base.originalPrice = finite(row.original_price);
        base.tempC = null;
        base.demandCharge = finite(row.demand_charge_per_kw_month);
      } else if (kind === "service") {
        base.id = row.service_id;
        base.title = row.job_label || row.service_id;
        base.deliveredCostPerMwh = finite(row.delivered_cost_per_mwh);
        base.inputPrice = finite(row.input_price_mwh);
        base.serviceCost = finite(row.service_cost_per_unit);
        base.productionUnit = row.production_unit || "";
        base.cop = finite(row.cop);
        base.tempC = finite(row.inlet_c);
        base.outletC = finite(row.outlet_c);
      } else if (kind === "equipment") {
        base.id = row.equipment_id;
        base.title = [row.manufacturer, row.model].filter(Boolean).join(" ") || row.equipment_id;
        base.equipmentType = row.equipment_type || "";
        base.tempC = finite(row.source_c);
        base.maxSupplyC = finite(row.max_supply_c);
        base.cop = finite(row.cop);
        base.ratedKw = finite(row.rated_thermal_kw);
        base.capexUsd = finite(row.capex_usd);
      } else if (kind === "project") {
        base.id = row.project_id;
        base.title = row.measure_label || row.project_id;
        base.measure = row.measure_category || row.measure_code || "";
        base.equipmentType = "";
        base.capexUsd = finite(row.capex_usd);
        base.savingsUsd = finite(row.annual_savings_usd);
        base.paybackYears = finite(row.simple_payback_years);
        base.tempC = null;
        base.cop = null;
      } else if (kind === "available_heat") {
        base.id = row.record_id || row.opportunity_id || row.source_label || ("heat-" + index);
        base.title = row.source_label || [row.carrier, row.sector_code ? "ISIC " + row.sector_code : "", row.record_id].filter(Boolean).join(" - ") || "Unnamed heat source";
        base.fx = finite(row.fx) !== null ? finite(row.fx) : finite(row.fx_low);
        base.fxHigh = finite(row.fx_high);
        base.energyMwh = finite(row.energy_mwh);
        base.tempC = finite(row.source_c) !== null ? finite(row.source_c) : finite(row.source_c_min);
        base.maxSupplyC = finite(row.source_c_max);
        base.notation = row.notation || "";
        base.synthetic = /^SYMB-/.test(String(row.opportunity_id || row.id || row.record_id || ""));
      } else {
        base.id = row.record_id;
        base.title = row.plain_gloss || row.notation || row.record_id;
        base.fx = finite(row.fx);
        base.fxLow = finite(row.fx_low);
        base.fxHigh = finite(row.fx_high);
        base.energyMwh = finite(row.energy_mwh);
        // A binned record states only a range, so the lower bound is the
        // temperature a filter can honestly compare against.
        base.tempC = finite(row.source_c) !== null ? finite(row.source_c) : finite(row.source_c_min);
        base.maxSupplyC = finite(row.source_c_max);
        base.stage = row.stage || "";
        base.notation = row.notation || "";
        base.synthetic = /^SYMB-/.test(String(row.record_id || ""));
      }
      return base;
    });
  }

  function publicRows(rows) {
    return rows.filter(function (row) {
      return row.redistributable === "Y" && row.quality !== "example" && !row.synthetic;
    });
  }

  function filterRows(rows, filters) {
    const settings = filters || {};
    const geo = (settings.geo || "").trim().toUpperCase();
    const carrier = (settings.carrier || "").trim().toLowerCase();
    const needle = (settings.query || "").trim().toLowerCase();
    const maxTemp = finite(settings.maxTempC);
    return rows.filter(function (row) {
      if (geo && String(row.geo || "").toUpperCase() !== geo) return false;
      if (carrier && String(row.carrier || "").toLowerCase() !== carrier) return false;
      if (maxTemp !== null) {
        if (row.tempC === null || row.tempC === undefined) return false;
        if (row.tempC > maxTemp) return false;
        if (row.maxSupplyC !== null && row.maxSupplyC !== undefined && row.maxSupplyC < maxTemp) return false;
      }
      if (needle) {
        const text = [row.title, row.geo, row.carrier, row.attribution, row.scope, row.sourceName, row.notation]
          .filter(Boolean).join(" ").toLowerCase();
        if (text.indexOf(needle) === -1) return false;
      }
      return true;
    });
  }

  function compareBy(key, descending) {
    return function (a, b) {
      const left = finite(a[key]);
      const right = finite(b[key]);
      if (left === null && right === null) return String(a[key] || "").localeCompare(String(b[key] || ""));
      if (left === null) return 1;
      if (right === null) return -1;
      return descending ? right - left : left - right;
    };
  }

  function sortRows(rows, key, descending) {
    return rows.slice().sort(compareBy(key, descending));
  }

  function csvCell(value) {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    if (/[",\n\r]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function toCsv(rows, columns) {
    const header = columns.map(function (column) { return csvCell(column.label); }).join(",");
    const lines = rows.map(function (row) {
      return columns.map(function (column) {
        const value = typeof column.value === "function" ? column.value(row) : row[column.value];
        return csvCell(value);
      }).join(",");
    });
    return [header].concat(lines).join("\n") + "\n";
  }

  function formatMoney(value, decimals) {
    const number = finite(value);
    if (number === null) return "No result";
    const digits = decimals === undefined ? (Math.abs(number) >= 1000 ? 0 : 2) : decimals;
    return "$" + number.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function formatNumber(value, decimals) {
    const number = finite(value);
    if (number === null) return "No result";
    const digits = decimals === undefined ? 2 : decimals;
    return number.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  const UNIT_LABELS = {
    Wh: "Wh",
    kWh: "kWh",
    MWh: "MWh",
    GWh: "GWh",
    TWh: "TWh",
    J: "J",
    kJ: "kJ",
    MJ: "MJ",
    GJ: "GJ",
    TJ: "TJ",
    EJ: "EJ",
    Btu: "Btu",
    kBtu: "kBtu",
    MMBtu_IT: "MMBtu",
    MMBtu: "MMBtu",
    Quad: "Quad",
    therm: "therm",
    kcal: "kcal",
    "ton-hr": "ton-hr",
    boe: "boe",
  };

  const FUEL_TYPES = {
    natural_gas: { label: "Natural gas", defaultUnit: "MMBtu_IT" },
    electricity: { label: "Electricity", defaultUnit: "kWh" },
    gasoline: { label: "Gasoline", defaultUnit: "MMBtu_IT" },
    diesel: { label: "Diesel", defaultUnit: "MMBtu_IT" },
    propane: { label: "Propane", defaultUnit: "MMBtu_IT" },
    fuel_oil: { label: "Fuel oil", defaultUnit: "MMBtu_IT" },
    bunker_fuel: { label: "Bunker fuel", defaultUnit: "MMBtu_IT" },
    kerosene: { label: "Kerosene / Jet fuel", defaultUnit: "MMBtu_IT" },
    coal: { label: "Coal", defaultUnit: "MMBtu_IT" },
    biomass: { label: "Wood / Biomass", defaultUnit: "MMBtu_IT" },
    methanol: { label: "Methanol", defaultUnit: "MMBtu_IT" },
    ammonia: { label: "Ammonia", defaultUnit: "MMBtu_IT" },
    syngas: { label: "Syngas", defaultUnit: "MMBtu_IT" },
    hydrogen: { label: "Hydrogen", defaultUnit: "MWh" },
    district_heat: { label: "Heat", defaultUnit: "MWh" },
    steam: { label: "Steam", defaultUnit: "MWh" },
    custom: { label: "Custom", defaultUnit: "kWh" },
  };

  const EQUIPMENT_TYPES = {
    boiler: { label: "Boiler", efficiency: 80, efficiencyType: "pct" },
    furnace: { label: "Furnace", efficiency: 85, efficiencyType: "pct" },
    heat_pump: { label: "Heat pump", efficiency: 3, efficiencyType: "cop" },
    chiller: { label: "Chiller / Air conditioner", efficiency: 3.5, efficiencyType: "cop" },
    electric_resistance: { label: "Electric resistance", efficiency: 100, efficiencyType: "pct" },
    water_heater: { label: "Water heater", efficiency: 80, efficiencyType: "pct", electricEfficiency: 95 },
    appliance: { label: "Stove / Oven / Dryer", efficiency: 60, efficiencyType: "pct", electricEfficiency: 80 },
    electric_motor: { label: "Electric motor / Drive", efficiency: 92, efficiencyType: "pct" },
    gas_turbine: { label: "Gas turbine", efficiency: 38, efficiencyType: "pct" },
    steam_turbine: { label: "Steam turbine", efficiency: 32, efficiencyType: "pct" },
    combined_cycle: { label: "Combined cycle", efficiency: 58, efficiencyType: "pct" },
    chp: { label: "Combined heat and power", efficiency: 75, efficiencyType: "pct" },
    ice_vehicle: { label: "Internal combustion engine", efficiency: 28, efficiencyType: "pct" },
    hybrid: { label: "Hybrid powertrain", efficiency: 40, efficiencyType: "pct" },
    ev_drivetrain: { label: "Electric drivetrain (EV)", efficiency: 88, efficiencyType: "pct" },
    generator: { label: "Generator", efficiency: 35, efficiencyType: "pct" },
    fuel_cell: { label: "Fuel cell", efficiency: 55, efficiencyType: "pct" },
    custom: { label: "Custom", efficiency: 100, efficiencyType: "pct" },
  };

  function defaultEfficiencyFor(fuel, equipment) {
    const preset = EQUIPMENT_TYPES[equipment] || EQUIPMENT_TYPES.custom;
    if (preset.electricEfficiency && fuel === "electricity") {
      return { efficiency: preset.electricEfficiency, efficiencyType: "pct" };
    }
    return { efficiency: preset.efficiency, efficiencyType: preset.efficiencyType };
  }

  function optionDisplayLabel(opt, index) {
    if (opt.label && String(opt.label).trim()) return String(opt.label).trim();
    const fuel = FUEL_TYPES[opt.fuel] ? FUEL_TYPES[opt.fuel].label : (opt.fuel || "");
    const equip = EQUIPMENT_TYPES[opt.equipment] ? EQUIPMENT_TYPES[opt.equipment].label : (opt.equipment || "");
    if (fuel && equip && opt.equipment !== "custom") return fuel + " \u00B7 " + equip;
    if (fuel) return fuel;
    return "Option " + String.fromCharCode(65 + index);
  }

  const OPTION_DEFAULTS = {
    displayUnit: "kWh",
    options: [
      { key: "a", fuel: "natural_gas", equipment: "boiler", price: 12, unit: "MMBtu_IT", heatContent: "", efficiency: 80, efficiencyType: "pct" },
      { key: "b", fuel: "electricity", equipment: "heat_pump", price: 0.105, unit: "kWh", heatContent: "", efficiency: 3, efficiencyType: "cop" },
      { key: "c", fuel: "electricity", equipment: "electric_resistance", price: 0.105, unit: "kWh", heatContent: "", efficiency: 100, efficiencyType: "pct" },
    ],
  };

  // Input price (in target's own billing unit) at which target matches reference's delivered cost.
  function breakEvenPrice(targetOpt, referenceOpt) {
    if (!targetOpt || !referenceOpt) return null;
    if (referenceOpt.deliveredMwh === null || !(targetOpt.efficiencyRatio > 0)) return null;
    const unitEnergy = energyPerUnit(targetOpt.unit, targetOpt.heatContent);
    if (!(unitEnergy > 0)) return null;
    const neededInputMwh = referenceOpt.deliveredMwh * targetOpt.efficiencyRatio;
    return {
      price: neededInputMwh * unitEnergy,
      unit: targetOpt.unit,
      unitLabel: UNIT_LABELS[targetOpt.unit] || targetOpt.unit,
      currentPrice: finite(targetOpt.rawPrice),
    };
  }

  function compareOptions(options, displayUnit, usageConfig) {
    const unit = displayUnit && (displayUnit in MWH_PER_UNIT) ? displayUnit : "kWh";
    const factor = MWH_PER_UNIT[unit];
    const usageQty = usageConfig ? finite(usageConfig.quantity) : null;
    const usageUnit = usageConfig && usageConfig.unit && (usageConfig.unit in MWH_PER_UNIT)
      ? usageConfig.unit
      : unit;
    const usageMwh = usageQty !== null && usageQty > 0 ? usageQty * MWH_PER_UNIT[usageUnit] : null;

    const items = (options || []).map(function (opt, index) {
      const label = optionDisplayLabel(opt, index);
      const inputMwh = pricePerInputMwh(opt.price, opt.unit, opt.heatContent);
      const isVol = opt.unit in VOLUME_MULTIPLIER;
      const inputReason = inputMwh === null
        ? (isVol && mwhFromVolume(opt.unit, opt.heatContent) === null ? "Need heat content" : "Need price")
        : null;
      const rawEff = finite(opt.efficiency);
      const isCop = opt.efficiencyType === "cop";
      const eff = rawEff !== null && rawEff > 0 ? (isCop ? rawEff : rawEff / 100) : null;
      const effReason = eff === null ? (isCop ? "Need COP" : "Need efficiency") : null;
      const deliveredMwh = inputMwh !== null && eff !== null ? inputMwh / eff : null;
      return {
        key: opt.key || String.fromCharCode(97 + index),
        side: String.fromCharCode(65 + index),
        fuel: opt.fuel || "custom",
        equipment: opt.equipment || "custom",
        label: label,
        rawPrice: finite(opt.price),
        heatContent: opt.heatContent || "",
        unit: opt.unit,
        efficiency: rawEff,
        efficiencyType: isCop ? "cop" : "pct",
        efficiencyRatio: eff,
        inputMwh: inputMwh,
        deliveredMwh: deliveredMwh,
        purchased: inputMwh !== null ? inputMwh * factor : null,
        delivered: deliveredMwh !== null ? deliveredMwh * factor : null,
        totalPurchased: usageMwh !== null && inputMwh !== null ? inputMwh * usageMwh : null,
        totalDelivered: usageMwh !== null && deliveredMwh !== null ? deliveredMwh * usageMwh : null,
        diffDelivered: null,
        pctAboveDelivered: null,
        diffPurchased: null,
        pctAbovePurchased: null,
        inputReason: inputReason,
        reason: inputReason || effReason,
      };
    });
    const ranked = items.filter(function (item) { return item.delivered !== null; })
      .slice()
      .sort(function (left, right) { return left.delivered - right.delivered; });
    const rankedPurchased = items.filter(function (item) { return item.purchased !== null; })
      .slice()
      .sort(function (left, right) { return left.purchased - right.purchased; });

    if (ranked.length > 0) {
      const bestDel = ranked[0].delivered;
      ranked.forEach(function (item) {
        item.diffDelivered = item.delivered - bestDel;
        item.pctAboveDelivered = bestDel > 0 ? ((item.delivered - bestDel) / bestDel) * 100 : 0;
      });
    }
    if (rankedPurchased.length > 0) {
      const bestPur = rankedPurchased[0].purchased;
      rankedPurchased.forEach(function (item) {
        item.diffPurchased = item.purchased - bestPur;
        item.pctAbovePurchased = bestPur > 0 ? ((item.purchased - bestPur) / bestPur) * 100 : 0;
      });
    }

    const breakEven = ranked.length >= 2 ? breakEvenPrice(ranked[0], ranked[1]) : null;

    return {
      displayUnit: unit,
      unitLabel: UNIT_LABELS[unit] || unit,
      usageQty: usageQty !== null && usageQty > 0 ? usageQty : null,
      usageUnit: usageUnit,
      usageUnitLabel: UNIT_LABELS[usageUnit] || usageUnit,
      usageMwh: usageMwh,
      options: items,
      ranked: ranked,
      rankedPurchased: rankedPurchased,
      breakEven: breakEven,
    };
  }

  root.EXERGY_FACTOR_ENERGY_COSTS = {
    MWH_PER_UNIT: MWH_PER_UNIT,
    UNIT_LABELS: UNIT_LABELS,
    FUEL_TYPES: FUEL_TYPES,
    EQUIPMENT_TYPES: EQUIPMENT_TYPES,
    VOLUME_MULTIPLIER: VOLUME_MULTIPLIER,
    BTU_IT_TO_MWH: BTU_IT_TO_MWH,
    CANONICAL_T0_C: CANONICAL_T0_C,
    JOBS: JOBS,
    DEFAULTS: DEFAULTS,
    OPTION_DEFAULTS: OPTION_DEFAULTS,
    defaultEfficiencyFor: defaultEfficiencyFor,
    energyPerUnit: energyPerUnit,
    mwhFromVolume: mwhFromVolume,
    pricePerInputMwh: pricePerInputMwh,
    toEfficiencyBasis: toEfficiencyBasis,
    qualityFactor: qualityFactor,
    optionCosts: optionCosts,
    computeScenario: computeScenario,
    breakEvenPrice: breakEvenPrice,
    compareOptions: compareOptions,
    caseB: caseB,
    caseC: caseC,
    normalizeRows: normalizeRows,
    publicRows: publicRows,
    filterRows: filterRows,
    sortRows: sortRows,
    compareBy: compareBy,
    csvCell: csvCell,
    toCsv: toCsv,
    formatMoney: formatMoney,
    formatNumber: formatNumber,
    finite: finite,
  };
})();
