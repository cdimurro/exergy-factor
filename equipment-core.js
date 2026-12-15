/* Shared fuel-equipment catalog, 2nd-law equipment physics, scenario presets,
   and URL handoff helpers used by Equipment Analysis and Energy Cost Analysis.
   Pure functions only so Node tests run without a DOM. */
(function () {
  "use strict";

  const root = typeof window !== "undefined" ? window : globalThis;

  // Canonical fuel Exergy Factors aligned with script.js comparePresets.
  const FUEL_FX = {
    electricity: { fx: 1.0, basis: "Delivered electrical work" },
    natural_gas: { fx: 0.93, basis: "Natural gas (HHV)" },
    gasoline: { fx: 1.0, basis: "Gasoline (HHV)" },
    diesel: { fx: 0.98, basis: "Diesel (HHV)" },
    propane: { fx: 0.97, basis: "Propane / LPG (HHV)" },
    fuel_oil: { fx: 0.99, basis: "Fuel oil (HHV)" },
    bunker_fuel: { fx: 1.0, basis: "Bunker fuel (HHV)" },
    kerosene: { fx: 1.0, basis: "Kerosene / Jet fuel (HHV)" },
    coal: { fx: 0.94, basis: "Coal (HHV)" },
    biomass: { fx: 1.05, basis: "Wood / Biomass (HHV)" },
    methanol: { fx: 0.99, basis: "Methanol (HHV)" },
    ammonia: { fx: 0.88, basis: "Ammonia (HHV)" },
    syngas: { fx: 0.9, basis: "Syngas (HHV)" },
    hydrogen: { fx: 0.83, basis: "Hydrogen (HHV)" },
    district_heat: { fx: 0.17, basis: "District heat (80 °C, T0 = 20 °C)" },
    steam: { fx: 0.307, basis: "Steam (150 °C, T0 = 20 °C)" },
    custom: { fx: 1.0, basis: "Custom energy source" },
  };

  // End-use services keep equipment comparisons apples-to-apples and supply
  // sensible starter pairings when selected (no separate Presets bar needed).
  const SERVICES = {
    space_heating: {
      label: "Space heating",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 45,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Warm air or hydronic heat delivered to a building.",
      defaultOptions: [
        { fuel: "natural_gas", equipment: "boiler", efficiency: 80, efficiencyType: "pct", price: 12, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "heat_pump", efficiency: 3, efficiencyType: "cop", price: 0.105, unit: "kWh" },
        { fuel: "electricity", equipment: "electric_resistance", efficiency: 100, efficiencyType: "pct", price: 0.105, unit: "kWh" },
      ],
    },
    radiant_heating: {
      label: "Radiant floor heating (low temp)",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 35,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Low-temperature hydronic radiant floor heating.",
      defaultOptions: [
        { fuel: "electricity", equipment: "heat_pump", efficiency: 4.2, efficiencyType: "cop", price: 0.105, unit: "kWh" },
        { fuel: "natural_gas", equipment: "boiler", efficiency: 92, efficiencyType: "pct", price: 12, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "electric_resistance", efficiency: 100, efficiencyType: "pct", price: 0.105, unit: "kWh" },
      ],
    },
    water_heating: {
      label: "Domestic hot water",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 60,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Domestic or commercial hot water supply.",
      defaultOptions: [
        { fuel: "natural_gas", equipment: "water_heater", efficiency: 80, efficiencyType: "pct", price: 12, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "heat_pump", efficiency: 3.2, efficiencyType: "cop", price: 0.14, unit: "kWh" },
        { fuel: "electricity", equipment: "water_heater", efficiency: 95, efficiencyType: "pct", price: 0.14, unit: "kWh" },
      ],
    },
    district_heating: {
      label: "District heating",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 80,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 10,
      description: "City or campus hot-water thermal distribution network.",
      defaultOptions: [
        { fuel: "electricity", equipment: "heat_pump", efficiency: 2.8, efficiencyType: "cop", price: 0.09, unit: "kWh" },
        { fuel: "natural_gas", equipment: "boiler", efficiency: 88, efficiencyType: "pct", price: 10, unit: "MMBtu_IT" },
        { fuel: "biomass", equipment: "boiler", efficiency: 82, efficiencyType: "pct", price: 8, unit: "MMBtu_IT" },
      ],
    },
    process_heat_low: {
      label: "Process heat — low temp (wash / drying)",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 90,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Industrial wash water, pasteurization, or low-temperature drying.",
      defaultOptions: [
        { fuel: "electricity", equipment: "heat_pump", efficiency: 2.5, efficiencyType: "cop", price: 0.105, unit: "kWh" },
        { fuel: "natural_gas", equipment: "boiler", efficiency: 82, efficiencyType: "pct", price: 10, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "electric_resistance", efficiency: 98, efficiencyType: "pct", price: 0.105, unit: "kWh" },
      ],
    },
    process_heat: {
      label: "Process heat — medium temp (steam)",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 150,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Industrial saturated steam and medium-temperature process heat.",
      defaultOptions: [
        { fuel: "natural_gas", equipment: "boiler", efficiency: 82, efficiencyType: "pct", price: 10, unit: "MMBtu_IT" },
        { fuel: "biomass", equipment: "boiler", efficiency: 78, efficiencyType: "pct", price: 8, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "electric_resistance", efficiency: 98, efficiencyType: "pct", price: 0.105, unit: "kWh" },
      ],
    },
    process_heat_high: {
      label: "Process heat — high temp (furnace / kiln)",
      category: "heat",
      kind: "heat",
      defaultDeliveryC: 500,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "High-temperature industrial furnace, kiln, or thermal reactor.",
      defaultOptions: [
        { fuel: "natural_gas", equipment: "furnace", efficiency: 65, efficiencyType: "pct", price: 8, unit: "MMBtu_IT" },
        { fuel: "hydrogen", equipment: "furnace", efficiency: 65, efficiencyType: "pct", price: 90, unit: "MWh" },
        { fuel: "electricity", equipment: "electric_resistance", efficiency: 90, efficiencyType: "pct", price: 0.09, unit: "kWh" },
      ],
    },
    cooling: {
      label: "Space cooling / Air conditioning",
      category: "cooling",
      kind: "cooling",
      defaultDeliveryC: 7,
      defaultAmbientC: 30,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Chilled water or building air conditioning.",
      defaultOptions: [
        { fuel: "electricity", equipment: "chiller", efficiency: 4.5, efficiencyType: "cop", price: 0.12, unit: "kWh" },
        { fuel: "electricity", equipment: "chiller", efficiency: 3.0, efficiencyType: "cop", price: 0.12, unit: "kWh" },
        { fuel: "steam", equipment: "chiller", efficiency: 1.2, efficiencyType: "cop", price: 35, unit: "MWh" },
      ],
    },
    refrigeration: {
      label: "Refrigeration / Cold storage",
      category: "cooling",
      kind: "cooling",
      defaultDeliveryC: -18,
      defaultAmbientC: 25,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Commercial freezer or industrial cold-storage cooling.",
      defaultOptions: [
        { fuel: "electricity", equipment: "chiller", efficiency: 2.6, efficiencyType: "cop", price: 0.11, unit: "kWh" },
        { fuel: "electricity", equipment: "chiller", efficiency: 1.8, efficiencyType: "cop", price: 0.11, unit: "kWh" },
      ],
    },
    transport: {
      label: "Passenger driving (Gas vs EV)",
      category: "work",
      kind: "work",
      defaultDeliveryC: null,
      defaultAmbientC: 20,
      defaultOutputUnit: "kWh",
      defaultOutputQty: 100,
      description: "Mechanical shaft work at the wheels (fx_out = 1.0).",
      defaultOptions: [
        { fuel: "gasoline", equipment: "ice_vehicle", efficiency: 28, efficiencyType: "pct", price: 29, unit: "MMBtu_IT" },
        { fuel: "gasoline", equipment: "hybrid", efficiency: 40, efficiencyType: "pct", price: 29, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "ev_drivetrain", efficiency: 88, efficiencyType: "pct", price: 0.15, unit: "kWh" },
      ],
    },
    freight: {
      label: "Heavy transport / Freight",
      category: "work",
      kind: "work",
      defaultDeliveryC: null,
      defaultAmbientC: 20,
      defaultOutputUnit: "kWh",
      defaultOutputQty: 500,
      description: "Heavy-duty drivetrain mechanical work (fx_out = 1.0).",
      defaultOptions: [
        { fuel: "diesel", equipment: "ice_vehicle", efficiency: 42, efficiencyType: "pct", price: 28, unit: "MMBtu_IT" },
        { fuel: "hydrogen", equipment: "fuel_cell", efficiency: 52, efficiencyType: "pct", price: 110, unit: "MWh" },
        { fuel: "electricity", equipment: "ev_drivetrain", efficiency: 88, efficiencyType: "pct", price: 0.14, unit: "kWh" },
      ],
    },
    mechanical_drive: {
      label: "Industrial shaft work / Motors",
      category: "work",
      kind: "work",
      defaultDeliveryC: null,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Pumps, compressors, fans, and industrial shaft drives (fx_out = 1.0).",
      defaultOptions: [
        { fuel: "electricity", equipment: "electric_motor", efficiency: 92, efficiencyType: "pct", price: 0.10, unit: "kWh" },
        { fuel: "natural_gas", equipment: "gas_turbine", efficiency: 36, efficiencyType: "pct", price: 8, unit: "MMBtu_IT" },
        { fuel: "diesel", equipment: "generator", efficiency: 38, efficiencyType: "pct", price: 28, unit: "MMBtu_IT" },
      ],
    },
    power_gen: {
      label: "Power generation",
      category: "power",
      kind: "work",
      defaultDeliveryC: null,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Electrical work delivered to the busbar or grid (fx_out = 1.0).",
      defaultOptions: [
        { fuel: "natural_gas", equipment: "gas_turbine", efficiency: 38, efficiencyType: "pct", price: 4.5, unit: "MMBtu_IT" },
        { fuel: "natural_gas", equipment: "combined_cycle", efficiency: 58, efficiencyType: "pct", price: 4.5, unit: "MMBtu_IT" },
        { fuel: "hydrogen", equipment: "fuel_cell", efficiency: 55, efficiencyType: "pct", price: 90, unit: "MWh" },
      ],
    },
    custom: {
      label: "Custom service",
      category: "custom",
      kind: "custom",
      defaultDeliveryC: null,
      defaultAmbientC: 20,
      defaultOutputUnit: "MWh",
      defaultOutputQty: 1,
      description: "Specify a custom output Exergy Factor directly.",
      defaultOptions: null,
    },
  };

  // Service category produced by each equipment type (for cross-service warnings).
  const EQUIPMENT_SERVICE = {
    boiler: "heat",
    furnace: "heat",
    heat_pump: "heat",
    chiller: "cooling",
    electric_resistance: "heat",
    water_heater: "heat",
    appliance: "heat",
    electric_motor: "work",
    gas_turbine: "power",
    steam_turbine: "power",
    combined_cycle: "power",
    chp: "mixed",
    ice_vehicle: "work",
    hybrid: "work",
    ev_drivetrain: "work",
    generator: "power",
    fuel_cell: "power",
    custom: "custom",
  };

  const SERVICE_CATEGORY_LABELS = {
    heat: "heat",
    cooling: "cooling",
    work: "mechanical work",
    power: "electricity",
    mixed: "combined heat and power",
    custom: "custom output",
  };

  // Physically compatible equipment lists per fuel type.
  const FUEL_COMPATIBLE_EQUIPMENT = {
    electricity: ["heat_pump", "chiller", "electric_resistance", "water_heater", "appliance", "electric_motor", "ev_drivetrain", "custom"],
    natural_gas: ["boiler", "furnace", "water_heater", "appliance", "gas_turbine", "combined_cycle", "chp", "generator", "fuel_cell", "custom"],
    gasoline: ["ice_vehicle", "hybrid", "generator", "custom"],
    diesel: ["ice_vehicle", "hybrid", "generator", "boiler", "furnace", "chp", "custom"],
    propane: ["boiler", "furnace", "water_heater", "appliance", "ice_vehicle", "generator", "chp", "custom"],
    fuel_oil: ["boiler", "furnace", "gas_turbine", "steam_turbine", "generator", "chp", "custom"],
    bunker_fuel: ["boiler", "furnace", "steam_turbine", "ice_vehicle", "generator", "chp", "custom"],
    kerosene: ["gas_turbine", "boiler", "furnace", "generator", "custom"],
    coal: ["boiler", "furnace", "steam_turbine", "chp", "custom"],
    biomass: ["boiler", "furnace", "steam_turbine", "chp", "custom"],
    methanol: ["boiler", "furnace", "gas_turbine", "combined_cycle", "chp", "ice_vehicle", "fuel_cell", "generator", "custom"],
    ammonia: ["boiler", "furnace", "gas_turbine", "combined_cycle", "chp", "ice_vehicle", "fuel_cell", "generator", "custom"],
    syngas: ["boiler", "furnace", "gas_turbine", "combined_cycle", "chp", "fuel_cell", "generator", "custom"],
    hydrogen: ["fuel_cell", "gas_turbine", "combined_cycle", "chp", "boiler", "furnace", "ice_vehicle", "custom"],
    district_heat: ["heat_pump", "chiller", "boiler", "custom"],
    steam: ["steam_turbine", "chp", "heat_pump", "chiller", "custom"],
    custom: Object.keys(EQUIPMENT_SERVICE),
  };

  // Shared quick-start scenario presets for both Equipment Analysis and Cost Analysis.
  const SCENARIO_PRESETS = {
    heating: {
      id: "heating",
      label: "Space Heating",
      service: "space_heating",
      deliveryC: 45,
      ambientC: 20,
      outputQty: 1,
      outputUnit: "MWh",
      displayUnit: "kWh",
      usageQty: 15000,
      usageUnit: "kWh",
      options: [
        { fuel: "natural_gas", equipment: "boiler", efficiency: 80, efficiencyType: "pct", price: 12, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "heat_pump", efficiency: 3, efficiencyType: "cop", price: 0.105, unit: "kWh" },
        { fuel: "electricity", equipment: "electric_resistance", efficiency: 100, efficiencyType: "pct", price: 0.105, unit: "kWh" },
      ],
    },
    water: {
      id: "water",
      label: "Hot Water",
      service: "water_heating",
      deliveryC: 60,
      ambientC: 20,
      outputQty: 1,
      outputUnit: "MWh",
      displayUnit: "kWh",
      usageQty: 4000,
      usageUnit: "kWh",
      options: [
        { fuel: "natural_gas", equipment: "water_heater", efficiency: 80, efficiencyType: "pct", price: 12, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "heat_pump", efficiency: 3.2, efficiencyType: "cop", price: 0.14, unit: "kWh" },
        { fuel: "electricity", equipment: "water_heater", efficiency: 95, efficiencyType: "pct", price: 0.14, unit: "kWh" },
      ],
    },
    driving: {
      id: "driving",
      label: "Driving (Gas vs EV)",
      service: "transport",
      deliveryC: null,
      ambientC: 20,
      outputQty: 100,
      outputUnit: "kWh",
      displayUnit: "kWh",
      usageQty: 3000,
      usageUnit: "kWh",
      options: [
        { fuel: "gasoline", equipment: "ice_vehicle", efficiency: 28, efficiencyType: "pct", price: 29, unit: "MMBtu_IT" },
        { fuel: "gasoline", equipment: "hybrid", efficiency: 40, efficiencyType: "pct", price: 29, unit: "MMBtu_IT" },
        { fuel: "electricity", equipment: "ev_drivetrain", efficiency: 88, efficiencyType: "pct", price: 0.15, unit: "kWh" },
      ],
    },
    power: {
      id: "power",
      label: "Power Generation",
      service: "power_gen",
      deliveryC: null,
      ambientC: 20,
      outputQty: 1,
      outputUnit: "MWh",
      displayUnit: "MWh",
      usageQty: 1000,
      usageUnit: "MWh",
      options: [
        { fuel: "natural_gas", equipment: "gas_turbine", efficiency: 38, efficiencyType: "pct", price: 4.5, unit: "MMBtu_IT" },
        { fuel: "natural_gas", equipment: "combined_cycle", efficiency: 58, efficiencyType: "pct", price: 4.5, unit: "MMBtu_IT" },
        { fuel: "hydrogen", equipment: "fuel_cell", efficiency: 55, efficiencyType: "pct", price: 90, unit: "MWh" },
      ],
    },
  };

  function finite(value) {
    if (value === "" || value === null || value === undefined) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function compatibleEquipmentForFuel(fuelKey) {
    return FUEL_COMPATIBLE_EQUIPMENT[fuelKey] || FUEL_COMPATIBLE_EQUIPMENT.custom;
  }

  function isCompatiblePair(fuelKey, equipKey) {
    if (!fuelKey || fuelKey === "custom" || !equipKey || equipKey === "custom") return true;
    return compatibleEquipmentForFuel(fuelKey).indexOf(equipKey) !== -1;
  }

  function detectServiceMismatch(options) {
    const categories = [];
    (options || []).forEach(function (opt) {
      const cat = EQUIPMENT_SERVICE[opt.equipment] || "custom";
      if (cat !== "custom" && cat !== "mixed" && categories.indexOf(cat) === -1) {
        categories.push(cat);
      }
    });
    if (categories.length <= 1) return null;
    return "These options deliver different outputs (" +
      categories.map(function (c) { return SERVICE_CATEGORY_LABELS[c] || c; }).join(" vs. ") +
      "). Verify you intend to compare across services.";
  }

  function fuelExergyFactor(fuelKey, customFx) {
    if (fuelKey === "custom") {
      const n = finite(customFx);
      return n !== null && n > 0 ? n : 1.0;
    }
    return FUEL_FX[fuelKey] ? FUEL_FX[fuelKey].fx : 1.0;
  }

  function outputExergyFactor(serviceKey, deliveryC, ambientC, customFx) {
    const svc = SERVICES[serviceKey] || SERVICES.custom;
    if (svc.kind === "work") {
      return { fx: 1.0, carnotLimit: 1.0, error: null, basis: svc.description };
    }
    if (svc.kind === "custom") {
      const fx = finite(customFx);
      if (fx === null || fx <= 0) {
        return { fx: null, carnotLimit: null, error: "Enter a positive output Exergy Factor.", basis: svc.description };
      }
      return { fx: fx, carnotLimit: 1 / fx, error: null, basis: "User-defined output Exergy Factor" };
    }
    const tOut = finite(deliveryC);
    const tAmb = finite(ambientC);
    if (tOut === null || tAmb === null) {
      return { fx: null, carnotLimit: null, error: "Enter valid source and sink temperatures.", basis: svc.description };
    }
    const tOutK = tOut + 273.15;
    const tAmbK = tAmb + 273.15;
    if (tOutK <= 0 || tAmbK <= 0) {
      return { fx: null, carnotLimit: null, error: "Temperatures must be above absolute zero.", basis: svc.description };
    }
    if (svc.kind === "heat") {
      if (tOutK <= tAmbK) {
        return { fx: null, carnotLimit: null, error: "Source temperature must be higher than sink temperature.", basis: svc.description };
      }
      const fx = 1 - tAmbK / tOutK;
      return { fx: fx, carnotLimit: tOutK / (tOutK - tAmbK), error: null, basis: "Carnot heat quality [Th = " + tOut + " °C, T0 = " + tAmb + " °C]" };
    }
    // cooling
    if (tOutK >= tAmbK) {
      return { fx: null, carnotLimit: null, error: "Source temperature must be lower than sink temperature for cooling.", basis: svc.description };
    }
    const fx = tAmbK / tOutK - 1;
    return { fx: fx, carnotLimit: tOutK / (tAmbK - tOutK), error: null, basis: "Carnot cooling quality [Tc = " + tOut + " °C, T0 = " + tAmb + " °C]" };
  }

  function evaluateEquipmentComparison(config) {
    const cfg = config || {};
    const serviceKey = cfg.service || "space_heating";
    const svc = SERVICES[serviceKey] || SERVICES.custom;
    const outputQty = finite(cfg.outputQty);
    const outputUnit = cfg.outputUnit || svc.defaultOutputUnit || "MWh";
    const out = outputExergyFactor(serviceKey, cfg.deliveryC, cfg.ambientC, cfg.customOutputFx);
    const costsApi = root.EXERGY_FACTOR_ENERGY_COSTS;

    const items = (cfg.options || []).map(function (opt, index) {
      const fuelKey = opt.fuel || "custom";
      const equipKey = opt.equipment || "custom";
      const fuelLabel = (costsApi && costsApi.FUEL_TYPES[fuelKey]) ? costsApi.FUEL_TYPES[fuelKey].label : fuelKey;
      const equipLabel = (costsApi && costsApi.EQUIPMENT_TYPES[equipKey]) ? costsApi.EQUIPMENT_TYPES[equipKey].label : equipKey;
      const label = opt.label || (equipKey !== "custom" ? fuelLabel + " \u00B7 " + equipLabel : fuelLabel);
      const rawEff = finite(opt.efficiency);
      const isCop = opt.efficiencyType === "cop";
      const firstLawRatio = rawEff !== null && rawEff > 0 ? (isCop ? rawEff : rawEff / 100) : null;
      const fxIn = fuelExergyFactor(fuelKey, opt.customFuelFx);
      const inputRequired = outputQty !== null && outputQty > 0 && firstLawRatio !== null ? outputQty / firstLawRatio : null;
      const inputExergy = inputRequired !== null ? inputRequired * fxIn : null;
      const outputExergy = outputQty !== null && outputQty > 0 && out.fx !== null ? outputQty * out.fx : null;
      const exergyEfficiency = firstLawRatio !== null && out.fx !== null && fxIn > 0
        ? firstLawRatio * (out.fx / fxIn)
        : null;
      const exceedsCarnot = exergyEfficiency !== null && exergyEfficiency > 1.0001;
      const exergyDestroyed = inputExergy !== null && outputExergy !== null
        ? Math.max(0, inputExergy - outputExergy)
        : null;
      const usefulSharePct = exergyEfficiency !== null
        ? Math.max(0, Math.min(100, exergyEfficiency * 100))
        : null;
      const destroyedSharePct = usefulSharePct !== null ? Math.max(0, 100 - usefulSharePct) : null;
      const carnotMaxRatio = out.fx !== null && out.fx > 0 ? fxIn / out.fx : null;

      return {
        key: opt.key || String.fromCharCode(97 + index),
        side: String.fromCharCode(65 + index),
        fuel: fuelKey,
        equipment: equipKey,
        label: label,
        efficiency: rawEff,
        efficiencyType: isCop ? "cop" : "pct",
        firstLawRatio: firstLawRatio,
        firstLawPct: firstLawRatio !== null ? firstLawRatio * 100 : null,
        fxIn: fxIn,
        fxOut: out.fx,
        inputRequired: inputRequired,
        inputExergy: inputExergy,
        outputExergy: outputExergy,
        exergyDestroyed: exergyDestroyed,
        exergyEfficiency: exergyEfficiency,
        exergyEfficiencyPct: exergyEfficiency !== null ? exergyEfficiency * 100 : null,
        accessibleSharePct: usefulSharePct,
        inaccessibleSharePct: destroyedSharePct,
        usefulSharePct: usefulSharePct,
        destroyedSharePct: destroyedSharePct,
        exceedsCarnot: exceedsCarnot,
        carnotMaxRatio: carnotMaxRatio,
        compatibleFuel: isCompatiblePair(fuelKey, equipKey),
        valid: inputRequired !== null && exergyEfficiency !== null,
      };
    });

    const ranked = items.filter(function (item) { return item.valid; })
      .slice()
      .sort(function (a, b) { return b.exergyEfficiency - a.exergyEfficiency; });

    return {
      serviceKey: serviceKey,
      service: svc,
      outputQty: outputQty,
      outputUnit: outputUnit,
      outputUnitLabel: (costsApi && costsApi.UNIT_LABELS[outputUnit]) ? costsApi.UNIT_LABELS[outputUnit] : outputUnit,
      outputFx: out.fx,
      outputBasis: out.basis,
      carnotLimit: out.carnotLimit,
      error: out.error || (!(outputQty > 0) ? "Enter a positive energy quantity." : null),
      options: items,
      ranked: ranked,
      serviceWarning: detectServiceMismatch(cfg.options),
    };
  }

  // Compact query-string handoff so Equipment Analysis <-> Cost Analysis and
  // Copy Link share rows cleanly without storing anything on a server.
  function encodeHandoffParams(options, extra) {
    const params = new URLSearchParams();
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        if (extra[k] !== null && extra[k] !== undefined && extra[k] !== "") {
          params.set(k, String(extra[k]));
        }
      });
    }
    (options || []).forEach(function (opt, i) {
      const parts = [
        opt.fuel || "custom",
        opt.equipment || "custom",
        opt.efficiency !== undefined && opt.efficiency !== null ? String(opt.efficiency) : "",
        opt.efficiencyType || "pct",
        opt.price !== undefined && opt.price !== null ? String(opt.price) : "",
        opt.unit || "",
      ];
      params.set("opt" + (i + 1), parts.join("~"));
    });
    return params.toString();
  }

  function decodeHandoffParams(search) {
    const params = new URLSearchParams(search || "");
    const options = [];
    for (let i = 1; i <= 6; i += 1) {
      const raw = params.get("opt" + i);
      if (!raw) continue;
      const parts = raw.split("~");
      options.push({
        fuel: parts[0] || "custom",
        equipment: parts[1] || "custom",
        efficiency: parts[2] !== undefined ? parts[2] : "",
        efficiencyType: parts[3] === "cop" ? "cop" : "pct",
        price: parts[4] !== undefined ? parts[4] : "",
        unit: parts[5] || "",
      });
    }
    return {
      options: options,
      preset: params.get("preset") || "",
      service: params.get("service") || "",
      deliveryC: params.get("t_out"),
      ambientC: params.get("t0"),
      outputQty: params.get("qty"),
      outputUnit: params.get("out_unit") || "",
      displayUnit: params.get("unit") || "",
      usageQty: params.get("usage"),
      usageUnit: params.get("usage_unit") || "",
    };
  }

  root.EXERGY_FACTOR_EQUIPMENT = {
    FUEL_FX: FUEL_FX,
    SERVICES: SERVICES,
    EQUIPMENT_SERVICE: EQUIPMENT_SERVICE,
    SERVICE_CATEGORY_LABELS: SERVICE_CATEGORY_LABELS,
    FUEL_COMPATIBLE_EQUIPMENT: FUEL_COMPATIBLE_EQUIPMENT,
    SCENARIO_PRESETS: SCENARIO_PRESETS,
    compatibleEquipmentForFuel: compatibleEquipmentForFuel,
    isCompatiblePair: isCompatiblePair,
    detectServiceMismatch: detectServiceMismatch,
    fuelExergyFactor: fuelExergyFactor,
    outputExergyFactor: outputExergyFactor,
    evaluateEquipmentComparison: evaluateEquipmentComparison,
    encodeHandoffParams: encodeHandoffParams,
    decodeHandoffParams: decodeHandoffParams,
  };
})();
