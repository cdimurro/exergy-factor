"use strict";

// Deterministic physics, state resolution, notation verification, batch
// accounting, and live-T0 ledger recomputation for the Exergy Factor suite.
// Uses the exact IAPWS-IF97 Region 4 equation and conformance kernel from
// quantity-and-quality so browser results never drift from Python.

(function initExergyFactorSuite(globalScope) {
  const ATM_BAR = 1.01325;
  const PSI_TO_BAR = 0.06894757293168361;
  const IF97_TRIPLE_BAR = 0.00611213;
  const IF97_CRITICAL_BAR = 220.64;
  const IF97_N = [
    0.11670521452767e4,
    -0.72421316703206e6,
    -0.17073846940092e2,
    0.12020824702470e5,
    -0.32325550322333e7,
    0.14915108613530e2,
    -0.48232657361591e4,
    0.40511340542057e6,
    -0.23855557567849,
    0.65017534844798e3,
  ];

  const ENERGY_TO_J = {
    J: 1,
    kJ: 1e3,
    MJ: 1e6,
    GJ: 1e9,
    TJ: 1e12,
    EJ: 1e18,
    Wh: 3600,
    kWh: 3.6e6,
    MWh: 3.6e9,
    GWh: 3.6e12,
    TWh: 3.6e15,
    Btu: 1055.05585262,
    MMBtu: 1.05505585262e9,
    Quad: 1.05505585262e18,
    therm: 105480400,
    boe: 5.8 * 1.05505585262e9,
    "bbl(oil)": 5.689 * 1.05505585262e9,
    "scf(natural gas)": 1036 * 1055.05585262,
    "Mcf(natural gas)": 1.036 * 1.05505585262e9,
    "MMcf(natural gas)": 1036 * 1.05505585262e9,
  };

  const FUEL_FACTORS = {
    electricity: { fx: 1.0, suffix: "_e", label: "Electricity", tier: "F2", basis: "electrical work", calcForm: "electricity" },
    mechanical: { fx: 1.0, suffix: "_m", label: "Mechanical work", tier: "F2", basis: "mechanical shaft work", calcForm: "mechanical" },
    natural_gas_hhv: { fx: 0.93, suffix: "_HHV_NG", label: "Natural gas (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "naturalGasHhv" },
    natural_gas_lhv: { fx: 1.04, suffix: "_LHV_CH4", label: "Natural gas (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "naturalGasLhv" },
    hydrogen_hhv: { fx: 0.83, suffix: "_HHV_H2", label: "Hydrogen (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "hydrogen" },
    hydrogen_lhv: { fx: 0.985, suffix: "_LHV_H2", label: "Hydrogen (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "hydrogenLhv" },
    methanol_hhv: { fx: 0.99, suffix: "_HHV_CH3OH", label: "Methanol (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "methanolHhv" },
    methanol_lhv: { fx: 1.13, suffix: "_LHV_CH3OH", label: "Methanol (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "methanolLhv" },
    ammonia_hhv: { fx: 0.88, suffix: "_HHV_NH3", label: "Ammonia (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "ammoniaHhv" },
    ammonia_lhv: { fx: 1.07, suffix: "_LHV_NH3", label: "Ammonia (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "ammoniaLhv" },
    ethanol_hhv: { fx: 0.99, suffix: "_HHV_C2H5OH", label: "Ethanol (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "ethanolHhv" },
    ethanol_lhv: { fx: 1.10, suffix: "_LHV_C2H5OH", label: "Ethanol (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "ethanolLhv" },
    propane_hhv: { fx: 0.97, suffix: "_HHV_C3H8", label: "Propane / LPG (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "propaneHhv" },
    propane_lhv: { fx: 1.05, suffix: "_LHV_C3H8", label: "Propane / LPG (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "propaneLhv" },
    diesel_lhv: { fx: 1.07, suffix: "_LHV_diesel", label: "Diesel (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "dieselLhv" },
    diesel_hhv: { fx: 1.0, suffix: "_HHV_diesel", label: "Diesel (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "dieselHhv" },
    gasoline_lhv: { fx: 1.07, suffix: "_LHV_gasoline", label: "Gasoline (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "gasolineLhv" },
    gasoline_hhv: { fx: 1.0, suffix: "_HHV_gasoline", label: "Gasoline (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "gasolineHhv" },
    kerosene_lhv: { fx: 1.07, suffix: "_LHV_kerosene", label: "Kerosene / Jet fuel (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "keroseneLhv" },
    kerosene_hhv: { fx: 1.0, suffix: "_HHV_kerosene", label: "Kerosene / Jet fuel (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "keroseneHhv" },
    bunker_fuel_lhv: { fx: 1.06, suffix: "_LHV_bunker", label: "Bunker fuel (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "bunkerFuelLhv" },
    bunker_fuel_hhv: { fx: 1.0, suffix: "_HHV_bunker", label: "Bunker fuel (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "bunkerFuelHhv" },
    coal_lhv: { fx: 1.09, suffix: "_LHV_coal", label: "Coal (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "coalLhv" },
    coal_hhv: { fx: 0.94, suffix: "_HHV_coal", label: "Coal (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "coalHhv" },
    crude_oil: { fx: 1.06, suffix: "_LHV_crude", label: "Crude oil (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "crudeOil" },
    crude_oil_hhv: { fx: 1.0, suffix: "_HHV_crude", label: "Crude oil (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "crudeOilHhv" },
    biomass_lhv: { fx: 1.15, suffix: "_LHV_biomass", label: "Wood / Biomass (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "biomassLhv" },
    biomass_hhv: { fx: 1.05, suffix: "_HHV_biomass", label: "Wood / Biomass (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "biomassHhv" },
    biogas_hhv: { fx: 0.94, suffix: "_HHV_biogas", label: "Biogas (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "biogasHhv" },
    biogas_lhv: { fx: 1.04, suffix: "_LHV_biogas", label: "Biogas (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "biogasLhv" },
    syngas_hhv: { fx: 0.90, suffix: "_HHV_syngas", label: "Syngas (HHV)", tier: "F1", basis: "higher heating value (HHV)", calcForm: "syngasHhv" },
    syngas_lhv: { fx: 0.97, suffix: "_LHV_syngas", label: "Syngas (LHV)", tier: "F1", basis: "lower heating value (LHV)", calcForm: "syngasLhv" },
    solar: { fx: null, suffix: "_solar", label: "Solar radiation", tier: "F2", basis: "Petela radiation model (5778 K)", calcForm: "solar" },
  };

  function getKernel() {
    if (globalScope.EXERGY_FACTOR_KERNEL) return globalScope.EXERGY_FACTOR_KERNEL;
    return {
      thermal_exergy_factor_c(sourceC, refC) {
        const sK = Number(sourceC) + 273.15;
        const rK = Number(refC) + 273.15;
        if (!Number.isFinite(sK) || !Number.isFinite(rK) || sK <= 0 || rK <= 0 || sK < rK) {
          throw new RangeError("invalid thermal temperatures");
        }
        return 1 - rK / sK;
      },
      cooling_exergy_factor_c(coldC, ambientC) {
        const cK = Number(coldC) + 273.15;
        const aK = Number(ambientC) + 273.15;
        if (!Number.isFinite(cK) || !Number.isFinite(aK) || cK <= 0 || aK <= 0 || cK > aK) {
          throw new RangeError("invalid cooling temperatures");
        }
        return aK / cK - 1;
      },
      sensible_heat_exergy_factor_c(supplyC, returnC, refC) {
        const sK = Number(supplyC) + 273.15;
        const retK = Number(returnC) + 273.15;
        const rK = Number(refC) + 273.15;
        if (Math.min(sK, retK, rK) <= 0 || sK <= retK) {
          throw new RangeError("invalid sensible heat temperatures");
        }
        const rel = (sK - retK) / retK;
        const corr =
          rel < 1e-4
            ? rel * (0.5 + rel * (-1 / 3 + rel * (0.25 - rel / 5)))
            : 1 - Math.log1p(rel) / rel;
        const fx = (retK - rK) / retK + (rK / retK) * corr;
        if (fx < -1e-12) throw new RangeError("negative sensible heat exergy");
        return Math.max(0, fx);
      },
      petela_exergy_factor(refK = 293.15, radK = 5778) {
        const r = Number(refK) / Number(radK);
        return 1 - (4 / 3) * r + (1 / 3) * r ** 4;
      },
      inaccessible_anergy(energy, exergy) {
        return Math.max(0, Number(energy) - Number(exergy));
      },
    };
  }

  function toCelsius(value, unit = "C") {
    const n = Number(value);
    if (!Number.isFinite(n)) return NaN;
    if (unit === "F") return ((n - 32) * 5) / 9;
    if (unit === "K") return n - 273.15;
    return n;
  }

  function energyToMWh(quantity, unit = "MWh") {
    const q = Number(quantity);
    const factor = ENERGY_TO_J[unit];
    if (!Number.isFinite(q) || q < 0 || !factor) return NaN;
    return (q * factor) / ENERGY_TO_J.MWh;
  }

  function formatCompact(value, decimals = 3) {
    if (!Number.isFinite(value)) return "—";
    const rounded = Number(value.toFixed(decimals));
    if (Math.abs(rounded) === 0) return "0";
    if (Math.abs(rounded) >= 1000) {
      return rounded.toLocaleString("en-US", { maximumFractionDigits: decimals });
    }
    return String(rounded);
  }

  function formatFx(value, decimals = 3) {
    if (!Number.isFinite(value)) return "—";
    if (Math.abs(value - Math.round(value)) < 1e-9 && (value === 0 || value === 1)) {
      return value.toFixed(1);
    }
    return value.toFixed(decimals);
  }

  // Exact IAPWS-IF97 Region 4 explicit saturation temperature T_sat(p) in °C.
  function steamSaturationCFromBarAbs(pressureBarAbs) {
    const p = Number(pressureBarAbs);
    if (!Number.isFinite(p) || p < IF97_TRIPLE_BAR || p > IF97_CRITICAL_BAR) {
      return null;
    }
    const pMpa = p / 10.0;
    const beta = Math.pow(pMpa, 0.25);
    const [n1, n2, n3, n4, n5, n6, n7, n8, n9, n10] = IF97_N;
    const eVal = beta * beta + n3 * beta + n6;
    const fVal = n1 * beta * beta + n4 * beta + n7;
    const gVal = n2 * beta * beta + n5 * beta + n8;
    const disc = fVal * fVal - 4.0 * eVal * gVal;
    const dVal = (2.0 * gVal) / (-fVal - Math.sqrt(disc));
    const inner = (n10 + dVal) ** 2 - 4.0 * (n9 + n10 * dVal);
    const tempK = (n10 + dVal - Math.sqrt(inner)) / 2.0;
    return tempK - 273.15;
  }

  function steamSaturationCFromPressure(value, unit = "barg") {
    const raw = Number(value);
    if (!Number.isFinite(raw)) return null;
    const u = String(unit || "barg").toLowerCase();
    let pAbs;
    if (u === "bara" || u === "bar_abs") {
      pAbs = raw;
    } else if (u === "barg" || u === "bar_g" || u === "bar") {
      pAbs = raw + ATM_BAR;
    } else if (u === "psig" || u === "psi_g") {
      pAbs = raw * PSI_TO_BAR + ATM_BAR;
    } else if (u === "psia" || u === "psi_a") {
      pAbs = raw * PSI_TO_BAR;
    } else if (u === "kpa") {
      pAbs = raw / 100.0;
    } else if (u === "kpag") {
      pAbs = raw / 100.0 + ATM_BAR;
    } else {
      return null;
    }
    const satC = steamSaturationCFromBarAbs(pAbs);
    if (satC === null) return null;
    return {
      temperature_c: Number(satC.toFixed(4)),
      pressure_bar_abs: Number(pAbs.toFixed(5)),
      method: "IAPWS-IF97 Region 4",
    };
  }

  function formatPlainGloss(opts) {
    const qty = Number(opts.quantity);
    const unit = opts.unit || "MWh";
    const t0 = Number.isFinite(Number(opts.sinkC)) ? Number(opts.sinkC) : 20;
    if (!Number.isFinite(qty) || qty < 0) return "";
    const qtyTxt = formatCompact(qty, 3);
    const descriptor = opts.descriptor || "energy";

    if (Number.isFinite(opts.fx)) {
      const work = qty * opts.fx;
      return `${qtyTxt} ${unit} of ${descriptor} can do at most the work of ${formatCompact(work, 3)} ${unit} of electricity (at T0 = ${formatCompact(t0, 1)} °C).`;
    }
    if (Number.isFinite(opts.fxLow) && Number.isFinite(opts.fxHigh)) {
      const lo = qty * opts.fxLow;
      const hi = qty * opts.fxHigh;
      if (opts.fxHighOpen) {
        return `${qtyTxt} ${unit} of ${descriptor} can do at least the work of ${formatCompact(lo, 3)} ${unit} of electricity (open upper temperature bound; at T0 = ${formatCompact(t0, 1)} °C).`;
      }
      if (opts.fidelityTier === "F0") {
        return `${qtyTxt} ${unit} of ${descriptor} has no stated temperature, so its work equivalent is bounded only between 0 and ${qtyTxt} ${unit} of electricity.`;
      }
      return `${qtyTxt} ${unit} of ${descriptor} can do the work of ${formatCompact(lo, 3)} to ${formatCompact(hi, 3)} ${unit} of electricity (at T0 = ${formatCompact(t0, 1)} °C).`;
    }
    return "";
  }

  function resolvePhysicalState(input, dictionary = []) {
    const kernel = getKernel();
    const energy = Number(input.energy);
    if (!Number.isFinite(energy) || energy < 0) {
      throw new RangeError("Energy quantity must be a nonnegative finite number.");
    }
    const unit = input.unit || "MWh";
    const sinkC = Number.isFinite(Number(input.sinkC)) ? Number(input.sinkC) : 20.0;
    const mode = input.mode || "auto";

    // Tier 0 / explicit cooling, fuel, or radiation modes
    if (mode === "cooling") {
      const coldC = Number(input.coldC);
      if (!Number.isFinite(coldC)) {
        throw new RangeError("Enter a finite cooling setpoint temperature.");
      }
      const fx = kernel.cooling_exergy_factor_c(coldC, sinkC);
      const exergy = energy * fx;
      const typedUnit = `${unit}_cooling`;
      const bracket = `[Tcold = ${formatCompact(coldC, 1)} °C, T0 = ${formatCompact(sinkC, 1)} °C]`;
      return {
        resolution_tier: "measured_temperature",
        fidelity_tier: "F2",
        evidence_class: "Reported",
        stream_type: "cooling",
        energy,
        unit,
        typed_unit: typedUnit,
        source_c: coldC,
        return_c: null,
        sink_c: sinkC,
        fx,
        fx_low: fx,
        fx_high: fx,
        fx_high_open: false,
        accessible_exergy: exergy,
        accessible_exergy_low: exergy,
        accessible_exergy_high: exergy,
        inaccessible_anergy: kernel.inaccessible_anergy(energy, exergy),
        notation: `${formatCompact(energy, 3)} ${typedUnit}, fx = ${formatFx(fx, 3)} ${bracket}`,
        plain_gloss: formatPlainGloss({ quantity: energy, unit, descriptor: `${formatCompact(coldC, 1)} °C cooling`, fx, sinkC }),
        method: "Carnot cooling (cold-service setpoint temperature)",
        citation: "Second-law minimum cooling work: T0 / Tcold - 1.",
        source_url: null,
        next_question: null,
      };
    }

    if (mode === "fuel") {
      const fuelKey = String(input.fuelKey || "natural_gas_hhv").trim();
      const meta = FUEL_FACTORS[fuelKey];
      if (!meta || meta.fx === null) {
        throw new RangeError("Select a supported fuel or energy carrier.");
      }
      const fx = meta.fx;
      const exergy = energy * fx;
      const typedUnit = `${unit}${meta.suffix}`;
      const refNote = meta.tier === "F2" ? "" : " [Tchem = 25 °C]";
      return {
        resolution_tier: "fuel_carrier_lookup",
        fidelity_tier: meta.tier,
        evidence_class: "Derived",
        stream_type: meta.tier === "F2" ? fuelKey : "fuel",
        fuel_key: fuelKey,
        calc_form: meta.calcForm || "custom",
        energy,
        unit,
        typed_unit: typedUnit,
        sink_c: 25,
        fx,
        fx_low: fx,
        fx_high: fx,
        fx_high_open: false,
        accessible_exergy: exergy,
        accessible_exergy_low: exergy,
        accessible_exergy_high: exergy,
        inaccessible_anergy: kernel.inaccessible_anergy(energy, exergy),
        notation: `${formatCompact(energy, 3)} ${typedUnit}, fx = ${formatFx(fx, 3)}${refNote}`,
        plain_gloss: formatPlainGloss({ quantity: energy, unit, descriptor: meta.label.toLowerCase(), fx, sinkC: 25 }),
        method: `Carrier chemical/work reference factor (${meta.basis})`,
        citation: "Standard thermochemical exergy ratio (Szargut 1988; quantity-and-quality carrier presets).",
        source_url: null,
        next_question: null,
      };
    }

    if (mode === "radiation") {
      const radK = input.radiationK !== undefined && input.radiationK !== "" && input.radiationK !== null
        ? Number(input.radiationK)
        : 5778;
      const sinkK = sinkC + 273.15;
      if (!Number.isFinite(radK) || radK <= 0 || radK <= sinkK) {
        throw new RangeError("Emitter temperature must be above the sink temperature.");
      }
      const fx = kernel.petela_exergy_factor(sinkK, radK);
      const exergy = energy * fx;
      const isSolar = Math.abs(radK - 5778) < 1;
      const typedUnit = `${unit}_solar`;
      const bracket = `[Trad = ${formatCompact(radK, 0)} K, T0 = ${formatCompact(sinkC, 1)} °C]`;
      return {
        resolution_tier: "petela_radiation",
        fidelity_tier: "F2",
        evidence_class: "Derived",
        stream_type: "solar",
        energy,
        unit,
        typed_unit: typedUnit,
        source_c: isSolar ? null : radK - 273.15,
        sink_c: sinkC,
        fx,
        fx_low: fx,
        fx_high: fx,
        fx_high_open: false,
        accessible_exergy: exergy,
        accessible_exergy_low: exergy,
        accessible_exergy_high: exergy,
        inaccessible_anergy: kernel.inaccessible_anergy(energy, exergy),
        notation: `${formatCompact(energy, 3)} ${typedUnit}, fx = ${formatFx(fx, 3)} ${bracket}`,
        plain_gloss: formatPlainGloss({ quantity: energy, unit, descriptor: isSolar ? "solar radiation" : `${formatCompact(radK, 0)} K blackbody radiation`, fx, sinkC }),
        method: "Petela (2003) blackbody radiation exergy factor",
        citation: "Petela, R. (2003), Exergy of undiluted thermal radiation, Solar Energy 74(6):469-488.",
        source_url: null,
        next_question: null,
      };
    }

    // Tier 1: Measured / setpoint temperature (point or sensible supply/return)
    const measuredC =
      input.measuredC !== "" && input.measuredC !== null && input.measuredC !== undefined
        ? Number(input.measuredC)
        : NaN;
    const returnC =
      input.returnC !== "" && input.returnC !== null && input.returnC !== undefined
        ? Number(input.returnC)
        : NaN;

    if ((mode === "auto" || mode === "measured") && Number.isFinite(measuredC)) {
      const isCooling = input.streamType === "cooling" || measuredC < sinkC;
      let fx;
      let method;
      let bracket;
      let typedUnit;
      let descriptor;
      if (isCooling) {
        fx = kernel.cooling_exergy_factor_c(measuredC, sinkC);
        method = "Carnot cooling (measured cold-service temperature)";
        bracket = `[Tcold = ${formatCompact(measuredC, 1)} °C, T0 = ${formatCompact(sinkC, 1)} °C]`;
        typedUnit = `${unit}_cooling`;
        descriptor = `${formatCompact(measuredC, 1)} °C cooling`;
      } else if (Number.isFinite(returnC) && returnC < measuredC && returnC >= sinkC) {
        fx = kernel.sensible_heat_exergy_factor_c(measuredC, returnC, sinkC);
        method = "Log-mean sensible heat (supply & return temperatures)";
        bracket = `[Tsup = ${formatCompact(measuredC, 1)} °C, Tret = ${formatCompact(returnC, 1)} °C, T0 = ${formatCompact(sinkC, 1)} °C]`;
        typedUnit = `${unit}_th`;
        descriptor = `${formatCompact(measuredC, 1)}/${formatCompact(returnC, 1)} °C sensible heat`;
      } else {
        fx = kernel.thermal_exergy_factor_c(measuredC, sinkC);
        method = "Carnot thermal (measured / setpoint temperature)";
        bracket = `[Th = ${formatCompact(measuredC, 1)} °C, T0 = ${formatCompact(sinkC, 1)} °C]`;
        typedUnit = `${unit}_th`;
        descriptor = `${formatCompact(measuredC, 1)} °C heat`;
      }
      const exergy = energy * fx;
      const anergy = kernel.inaccessible_anergy(energy, exergy);
      return {
        resolution_tier: "measured_temperature",
        fidelity_tier: "F2",
        evidence_class: "Reported",
        stream_type: isCooling ? "cooling" : "heat",
        energy,
        unit,
        typed_unit: typedUnit,
        source_c: measuredC,
        return_c: Number.isFinite(returnC) ? returnC : null,
        sink_c: sinkC,
        fx,
        fx_low: fx,
        fx_high: fx,
        fx_high_open: false,
        accessible_exergy: exergy,
        accessible_exergy_low: exergy,
        accessible_exergy_high: exergy,
        inaccessible_anergy: anergy,
        notation: `${formatCompact(energy, 3)} ${typedUnit}, fx = ${formatFx(fx, 3)} ${bracket}`,
        plain_gloss: formatPlainGloss({ quantity: energy, unit, descriptor, fx, sinkC }),
        method,
        citation: "Direct temperature input evaluated with deterministic thermodynamics.",
        source_url: null,
        next_question: null,
      };
    }

    // Tier 2: Steam pressure -> IAPWS-IF97 saturation temperature
    const pVal =
      input.pressureValue !== "" && input.pressureValue !== null && input.pressureValue !== undefined
        ? Number(input.pressureValue)
        : NaN;
    if ((mode === "auto" || mode === "steam") && Number.isFinite(pVal)) {
      const pUnit = input.pressureUnit || "barg";
      const sat = steamSaturationCFromPressure(pVal, pUnit);
      if (!sat) {
        throw new RangeError(
          "Steam pressure is outside the liquid-vapor saturation range (0.00612 to 220.64 bar abs)."
        );
      }
      if (sat.temperature_c < sinkC) {
        throw new RangeError(
          `Saturation temperature (${sat.temperature_c.toFixed(1)} °C) is below sink temperature (${sinkC} °C).`
        );
      }
      const fx = kernel.thermal_exergy_factor_c(sat.temperature_c, sinkC);
      const exergy = energy * fx;
      const anergy = kernel.inaccessible_anergy(energy, exergy);
      const typedUnit = `${unit}_th`;
      const pLabel = `${formatCompact(pVal, 2)} ${pUnit}`;
      return {
        resolution_tier: "steam_pressure_iapws97",
        fidelity_tier: "F2",
        evidence_class: "Derived",
        stream_type: "heat",
        energy,
        unit,
        typed_unit: typedUnit,
        source_c: sat.temperature_c,
        pressure_bar_abs: sat.pressure_bar_abs,
        sink_c: sinkC,
        fx,
        fx_low: fx,
        fx_high: fx,
        fx_high_open: false,
        accessible_exergy: exergy,
        accessible_exergy_low: exergy,
        accessible_exergy_high: exergy,
        inaccessible_anergy: anergy,
        notation: `${formatCompact(energy, 3)} ${typedUnit}, fx = ${formatFx(fx, 3)} [Tsat = ${sat.temperature_c.toFixed(1)} °C (${pLabel}), T0 = ${formatCompact(sinkC, 1)} °C]`,
        plain_gloss: formatPlainGloss({
          quantity: energy,
          unit,
          descriptor: `saturated steam at ${pLabel} (${sat.temperature_c.toFixed(1)} °C)`,
          fx,
          sinkC,
        }),
        method: "IAPWS-IF97 Region 4 saturated steam -> Carnot thermal factor",
        citation: "IAPWS Industrial Formulation 1997 (Region 4 saturation equation).",
        source_url: "http://www.iapws.org/relguide/IF97-Rev.html",
        next_question:
          "Confirm whether the steam is saturated (not superheated) and whether condensate returns above ambient.",
      };
    }

    // Tier 3: Cited Temperature Dictionary lookup
    const processId = (input.processId || "").trim().toLowerCase();
    if ((mode === "auto" || mode === "dictionary") && processId) {
      const entry = dictionary.find(
        (item) =>
          item.process_id.toLowerCase() === processId ||
          (item.aliases || []).some((a) => a.toLowerCase() === processId)
      );
      if (entry) {
        const isCooling = entry.stream_type === "cooling";
        let fxLow;
        let fxHigh;
        let typedUnit;
        let bracket;
        if (isCooling) {
          const tWarm = Math.min(entry.temp_c_max, sinkC);
          const tCold = Math.min(entry.temp_c_min, sinkC);
          fxLow = kernel.cooling_exergy_factor_c(tWarm, sinkC);
          fxHigh = kernel.cooling_exergy_factor_c(tCold, sinkC);
          typedUnit = `${unit}_cooling`;
          bracket = `[Tcold = ${entry.temp_c_min}..${entry.temp_c_max} °C, T0 = ${formatCompact(sinkC, 1)} °C]`;
        } else {
          const tMin = Math.max(entry.temp_c_min, sinkC);
          const tMax = Math.max(entry.temp_c_max, sinkC);
          fxLow = kernel.thermal_exergy_factor_c(tMin, sinkC);
          fxHigh = kernel.thermal_exergy_factor_c(tMax, sinkC);
          typedUnit = `${unit}_th`;
          const rangeText = entry.fx_high_open
            ? `>= ${entry.temp_c_min} °C`
            : `${entry.temp_c_min}..${entry.temp_c_max} °C`;
          bracket = `[Th = ${rangeText}, T0 = ${formatCompact(sinkC, 1)} °C]`;
        }
        const exLow = energy * fxLow;
        const exHigh = energy * fxHigh;
        const fxLabel = entry.fx_high_open
          ? `[${formatFx(fxLow, 3)}, ${formatFx(fxHigh, 3)}+)`
          : `[${formatFx(fxLow, 3)}, ${formatFx(fxHigh, 3)}]`;
        return {
          resolution_tier: "cited_temperature_dictionary",
          fidelity_tier: "F1",
          evidence_class: "Bounded",
          stream_type: entry.stream_type,
          process_id: entry.process_id,
          process_label: entry.label,
          energy,
          unit,
          typed_unit: typedUnit,
          source_c_min: entry.temp_c_min,
          source_c_max: entry.temp_c_max,
          typical_return_c: entry.typical_return_c ?? null,
          sink_c: sinkC,
          fx: null,
          fx_low: fxLow,
          fx_high: fxHigh,
          fx_high_open: Boolean(entry.fx_high_open),
          accessible_exergy: null,
          accessible_exergy_low: exLow,
          accessible_exergy_high: exHigh,
          inaccessible_anergy: null,
          notation: `${formatCompact(energy, 3)} ${typedUnit}, fx in ${fxLabel} ${bracket}`,
          plain_gloss: formatPlainGloss({
            quantity: energy,
            unit,
            descriptor: `${entry.label.toLowerCase()} (${entry.temp_c_min}–${entry.temp_c_max} °C)`,
            fxLow,
            fxHigh,
            fxHighOpen: Boolean(entry.fx_high_open),
            sinkC,
            fidelityTier: "F1",
          }),
          method: `Cited process dictionary range (${entry.process_id})`,
          citation: entry.citation,
          source_url: entry.source_url,
          next_question: `To upgrade from F1 to F2, what is the measured delivery temperature${entry.typical_return_c ? " (and return temperature)" : ""} or steam header pressure for ${entry.label}?`,
        };
      }
    }

    // Tier 4: Honest Unknown (F0)
    return {
      resolution_tier: "honest_unknown_f0",
      fidelity_tier: "F0",
      evidence_class: "Bounded",
      stream_type: "heat",
      energy,
      unit,
      typed_unit: `${unit}_th`,
      sink_c: sinkC,
      fx: null,
      fx_low: 0.0,
      fx_high: 1.0,
      fx_high_open: false,
      accessible_exergy: null,
      accessible_exergy_low: 0.0,
      accessible_exergy_high: energy,
      inaccessible_anergy: null,
      notation: `${formatCompact(energy, 3)} ${unit}_th, fx in [0.000, 1.000) [Th = unstated, T0 = ${formatCompact(sinkC, 1)} °C]`,
      plain_gloss: formatPlainGloss({
        quantity: energy,
        unit,
        descriptor: "unstated-temperature heat",
        fxLow: 0,
        fxHigh: 1,
        sinkC,
        fidelityTier: "F0",
      }),
      method: "Conservative F0 thermal envelope (no temperature or process provided)",
      citation: "Second-law thermal bound: 0 <= fx < 1 for heat above ambient without stated temperature.",
      source_url: null,
      next_question:
        "What is the delivery temperature (°C/°F), steam header pressure (bar(g)/psig), or named industrial process for this thermal stream?",
    };
  }

  function assessBandDistinguishability(bandA, bandB, sinkC = 20) {
    const kernel = getKernel();
    const toFxBand = (band) => {
      const minC = Number(band.minC);
      const maxC = Number(band.maxC);
      if (!Number.isFinite(minC) || !Number.isFinite(maxC) || minC > maxC) {
        throw new RangeError("Temperature band requires finite min <= max.");
      }
      const lo = kernel.thermal_exergy_factor_c(Math.max(minC, sinkC), sinkC);
      const hi = kernel.thermal_exergy_factor_c(Math.max(maxC, sinkC), sinkC);
      return { minC, maxC, fxLow: lo, fxHigh: hi };
    };
    const a = toFxBand(bandA);
    const b = toFxBand(bandB);
    const aAboveB = a.fxLow > b.fxHigh + 1e-9;
    const bAboveA = b.fxLow > a.fxHigh + 1e-9;
    const separated = aAboveB || bAboveA;
    const gap = aAboveB ? a.fxLow - b.fxHigh : bAboveA ? b.fxLow - a.fxHigh : 0;
    const overlapLow = Math.max(a.fxLow, b.fxLow);
    const overlapHigh = Math.min(a.fxHigh, b.fxHigh);
    return {
      status: separated ? "strictly_separated" : "overlapping",
      distinguishable: separated,
      sink_c: sinkC,
      band_a: a,
      band_b: b,
      minimum_fx_gap: gap,
      overlap_fx_interval: separated ? null : [overlapLow, overlapHigh],
      summary: separated
        ? `Strictly separated at T0 = ${formatCompact(sinkC, 1)} °C: minimum exergy-factor gap is Δfx = ${gap.toFixed(3)} (${aAboveB ? "Stream A" : "Stream B"} is strictly higher quality).`
        : `Overlapping quality bands [${overlapLow.toFixed(3)}, ${overlapHigh.toFixed(3)}] at T0 = ${formatCompact(sinkC, 1)} °C: narrower temperature measurements are required to rank them definitively.`,
    };
  }

  function parseAndVerifyNotation(rawText) {
    const text = String(rawText || "").trim();
    if (!text) {
      return { valid: false, status: "empty", message: "Paste an Exergy Factor notation string to verify." };
    }
    const mainMatch = text.match(
      /^([0-9]+(?:\.[0-9]+)?)\s+([A-Za-z0-9_()/%-]+)\s*,\s*f[_]?[xX]\s*=\s*([0-9]+(?:\.[0-9]+)?)(?:\s*\[([^\]]+)\])?$/
    );
    if (!mainMatch) {
      return {
        valid: false,
        status: "invalid_syntax",
        message: "Expected canonical format: <quantity> <typed_unit>, fx = <factor> [optional context].",
      };
    }
    const quantity = Number(mainMatch[1]);
    const typedUnit = mainMatch[2];
    const declaredFx = Number(mainMatch[3]);
    const bracket = mainMatch[4] ? mainMatch[4].trim() : "";
    const kernel = getKernel();

    if (!bracket) {
      if (/_e$|_m$/.test(typedUnit)) {
        const expectedFx = 1.0;
        const delta = Math.abs(declaredFx - expectedFx);
        const ok = delta <= 0.005;
        return {
          valid: ok,
          status: ok ? "verified" : "mismatch",
          quantity,
          typed_unit: typedUnit,
          declared_fx: declaredFx,
          expected_fx: expectedFx,
          delta,
          message: ok
            ? `Verified: ${typedUnit} represents work-grade energy (expected fx = 1.000).`
            : `Mismatch: ${typedUnit} expects fx = 1.000, but notation declared fx = ${declaredFx}.`,
        };
      }
      return {
        valid: true,
        status: "unverifiable_short_form",
        quantity,
        typed_unit: typedUnit,
        declared_fx: declaredFx,
        expected_fx: null,
        delta: null,
        message:
          "Valid short-form notation, but missing [declared context] (e.g., [Th = 80 °C, T0 = 20 °C]) so fx cannot be independently recomputed.",
      };
    }

    const extractTemp = (regex) => {
      const m = bracket.match(regex);
      if (!m) return null;
      return toCelsius(Number(m[1]), (m[2] || "C").toUpperCase());
    };
    const th = extractTemp(/Th\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)\s*°?\s*([CFK])?/i);
    const tsup = extractTemp(/Tsup\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)\s*°?\s*([CFK])?/i);
    const tret = extractTemp(/Tret\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)\s*°?\s*([CFK])?/i);
    const tcold = extractTemp(/Tcold\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)\s*°?\s*([CFK])?/i);
    const t0 = extractTemp(/T0\s*=\s*(-?[0-9]+(?:\.[0-9]+)?)\s*°?\s*([CFK])?/i);

    let expectedFx = null;
    let basis = "";
    try {
      if (tsup !== null && tret !== null && t0 !== null) {
        expectedFx = kernel.sensible_heat_exergy_factor_c(tsup, tret, t0);
        basis = `sensible heat (${tsup.toFixed(1)}/${tret.toFixed(1)} °C, T0 = ${t0.toFixed(1)} °C)`;
      } else if (th !== null && t0 !== null) {
        expectedFx = kernel.thermal_exergy_factor_c(th, t0);
        basis = `Carnot heat (Th = ${th.toFixed(1)} °C, T0 = ${t0.toFixed(1)} °C)`;
      } else if (tcold !== null && t0 !== null) {
        expectedFx = kernel.cooling_exergy_factor_c(tcold, t0);
        basis = `Carnot cooling (Tcold = ${tcold.toFixed(1)} °C, T0 = ${t0.toFixed(1)} °C)`;
      } else if (/_solar$/i.test(typedUnit) && t0 !== null) {
        expectedFx = kernel.petela_exergy_factor(t0 + 273.15, 5778);
        basis = `Petela solar radiation (T0 = ${t0.toFixed(1)} °C)`;
      }
    } catch (err) {
      return {
        valid: false,
        status: "invalid_physics",
        quantity,
        typed_unit: typedUnit,
        declared_fx: declaredFx,
        expected_fx: null,
        delta: null,
        message: `Physically invalid context: ${err.message}`,
      };
    }

    if (expectedFx === null) {
      return {
        valid: true,
        status: "unverifiable_context",
        quantity,
        typed_unit: typedUnit,
        declared_fx: declaredFx,
        expected_fx: null,
        delta: null,
        message:
          "Context bracket parsed, but no supported temperature pair (Th/T0, Tsup/Tret/T0, or Tcold/T0) was present for automated recomputation.",
      };
    }

    const delta = Math.abs(declaredFx - expectedFx);
    const verified = delta <= 0.005;
    return {
      valid: verified,
      status: verified ? "verified" : "mismatch",
      quantity,
      typed_unit: typedUnit,
      declared_fx: declaredFx,
      expected_fx: expectedFx,
      delta,
      basis,
      message: verified
        ? `Verified against ${basis}: recomputed fx = ${expectedFx.toFixed(4)} (Δ = ${delta.toFixed(4)}).`
        : `Mismatch against ${basis}: declared fx = ${declaredFx.toFixed(4)}, expected fx = ${expectedFx.toFixed(4)} (Δ = ${delta.toFixed(4)}).`,
    };
  }

  function recomputeLedgerRecordAtT0(record, t0C = 20.0) {
    const kernel = getKernel();
    const energy = Number.isFinite(record.energy_mwh) ? record.energy_mwh : null;
    const isHeat = record.stream_type === "heat";
    const isCooling = record.stream_type === "cooling";
    let fx = record.fx;
    let fxLow = record.fx_low;
    let fxHigh = record.fx_high;
    const fxHighOpen = Boolean(record.fx_high_open);

    if (isHeat) {
      if (Number.isFinite(record.source_c) && Number.isFinite(record.return_c) && record.return_c < record.source_c && record.return_c >= t0C) {
        fx = kernel.sensible_heat_exergy_factor_c(record.source_c, record.return_c, t0C);
        fxLow = fx;
        fxHigh = fx;
      } else if (Number.isFinite(record.source_c)) {
        fx = record.source_c >= t0C ? kernel.thermal_exergy_factor_c(record.source_c, t0C) : 0;
        fxLow = fx;
        fxHigh = fx;
      } else if (Number.isFinite(record.source_c_min) || Number.isFinite(record.source_c_max)) {
        fx = null;
        fxLow = Number.isFinite(record.source_c_min)
          ? kernel.thermal_exergy_factor_c(Math.max(record.source_c_min, t0C), t0C)
          : 0;
        fxHigh = Number.isFinite(record.source_c_max)
          ? kernel.thermal_exergy_factor_c(Math.max(record.source_c_max, t0C), t0C)
          : 1;
      } else {
        fx = null;
        fxLow = 0;
        fxHigh = 1;
      }
    } else if (isCooling && Number.isFinite(record.cold_service_c)) {
      fx = record.cold_service_c <= t0C ? kernel.cooling_exergy_factor_c(record.cold_service_c, t0C) : 0;
      fxLow = fx;
      fxHigh = fx;
    } else if (record.stream_type === "solar") {
      fx = kernel.petela_exergy_factor(t0C + 273.15, 5778);
      fxLow = fx;
      fxHigh = fx;
    }

    const ex = energy !== null && Number.isFinite(fx) ? energy * fx : null;
    const exLow = energy !== null && Number.isFinite(fxLow) ? energy * fxLow : ex;
    const exHigh = energy !== null && Number.isFinite(fxHigh) ? energy * fxHigh : ex;
    return { fx, fx_low: fxLow, fx_high: fxHigh, fx_high_open: fxHighOpen, exergy_mwh: ex, exergy_mwh_low: exLow, exergy_mwh_high: exHigh };
  }

  // Exergy matching: pair a source's quality with the quality a task needs.
  // Gouy-Stodola fixes the accounting: X_dest = X_source - X_demand = T0 * S_gen.
  const MATCH_MAX_FX = 1.2;
  const MATCH_SECOND_LAW_TOLERANCE = 1e-12;
  const KELVIN_OFFSET = 273.15;

  function matchNumber(value, field) {
    const number = typeof value === "string" || typeof value === "boolean" ? NaN : Number(value);
    if (!Number.isFinite(number)) throw new RangeError(`${field} must be a finite number`);
    return number;
  }

  function matchExergyFactor(value, field) {
    const number = matchNumber(value, field);
    if (number < 0 || number > MATCH_MAX_FX) {
      throw new RangeError(`${field} must be between 0 and ${MATCH_MAX_FX}`);
    }
    return number;
  }

  function matchSinkKelvin(sinkC) {
    const kelvin = matchNumber(sinkC, "sink_c") + KELVIN_OFFSET;
    if (kelvin <= 0) throw new RangeError("sink_c must be above absolute zero");
    return kelvin;
  }

  function matchGrade(sourceFx, demandFx, efficiency, upgraded) {
    if (sourceFx < demandFx && !upgraded) return "under_qualified";
    if (efficiency >= 0.7) return "well_matched";
    if (efficiency >= 0.35) return "moderate_mismatch";
    return "severe_mismatch";
  }

  function matchRecommendation(grade, sourceFx, demandFx) {
    if (grade === "under_qualified") {
      return "Source quality is below demand quality: use a heat pump or mechanical vapor recompression (MVR), or supply a higher-temperature source.";
    }
    if (grade === "well_matched") return "Use the source directly; little work potential is lost in the match.";
    if (grade === "moderate_mismatch") {
      return "Serve lower-temperature demands first with a thermal cascade, and reserve the high-quality source for the highest-temperature task.";
    }
    if (sourceFx > demandFx) {
      return "Source quality far exceeds the demand: cascade the source through several stages, or use a lower-quality source such as ambient heat with a heat pump.";
    }
    return "Quality ranges are close but the match is poor; check the demand energy and sink.";
  }

  // Mirrors quantity-and-quality assess_exergy_match: demand energy is the
  // useful output, so source energy is demand / efficiency, and the loss is the
  // exergy gap between them. A COP may exceed 1 (it moves heat, not creates it);
  // the Second-Law guard still rejects a COP delivering more exergy than the
  // source carries.
  function assessExergyMatch(sourceFx, demandFx, demandEnergy = 1, firstLawEff = 1, sinkC = 20, cop = null) {
    const sourceFactor = matchExergyFactor(sourceFx, "source_fx");
    const demandFactor = matchExergyFactor(demandFx, "demand_fx");
    const demand = matchNumber(demandEnergy, "demand_energy");
    if (demand < 0) throw new RangeError("demand_energy must be nonnegative");
    const sinkK = matchSinkKelvin(sinkC);
    let efficiency;
    if (cop !== null && cop !== undefined) {
      efficiency = matchNumber(cop, "cop");
      if (efficiency <= 0) throw new RangeError("cop must be positive");
    } else {
      efficiency = matchNumber(firstLawEff, "first_law_efficiency");
      if (!(efficiency > 0 && efficiency <= 1)) {
        throw new RangeError("first_law_efficiency must be between 0 and 1; use cop for > 1");
      }
    }
    const sourceEnergy = demand / efficiency;
    const sourceExergy = sourceEnergy * sourceFactor;
    const demandExergy = demand * demandFactor;
    if (demandExergy > sourceExergy + MATCH_SECOND_LAW_TOLERANCE) {
      throw new RangeError(
        `demand_exergy (${demandExergy}) exceeds source_exergy (${sourceExergy}): the Second Law forbids creating exergy`
      );
    }
    const exergyDestroyed = Math.max(0, sourceExergy - demandExergy);
    const matchingEfficiency = sourceExergy > 0 ? demandExergy / sourceExergy : 0;
    const grade = matchGrade(sourceFactor, demandFactor, matchingEfficiency, cop !== null && cop !== undefined);
    return {
      source_fx: sourceFactor,
      demand_fx: demandFactor,
      quality_mismatch: sourceFactor - demandFactor,
      source_energy: sourceEnergy,
      demand_energy: demand,
      source_exergy: sourceExergy,
      demand_exergy: demandExergy,
      exergy_destroyed: exergyDestroyed,
      entropy_generated_mj_per_k: (exergyDestroyed * 3600) / sinkK,
      matching_efficiency: matchingEfficiency,
      first_law_efficiency: efficiency,
      match_grade: grade,
      recommendation: matchRecommendation(grade, sourceFactor, demandFactor),
      sink_c: Number(sinkC),
    };
  }

  function evaluateBatchPortfolio(rows, dictionary = []) {
    const kernel = getKernel();
    const evaluated = [];
    let totalEnergyMWh = 0;
    let totalExergyLowMWh = 0;
    let totalExergyHighMWh = 0;
    let f0EnergyMWh = 0;
    let hasInterval = false;
    let validCount = 0;

    rows.forEach((row, index) => {
      const label = (row.label || `Stream ${index + 1}`).trim();
      const form = (row.form || "heat").trim();
      const unit = (row.unit || "MWh").trim();
      const qty = Number(row.quantity);
      const sinkC = Number.isFinite(Number(row.sink_c)) && row.sink_c !== "" ? Number(row.sink_c) : 20;

      if (!Number.isFinite(qty) || qty < 0 || !ENERGY_TO_J[unit]) {
        evaluated.push({ index, label, form, unit, quantity: row.quantity, error: "Invalid quantity or unit." });
        return;
      }
      const energyMWh = energyToMWh(qty, unit);
      try {
        let out;
        if (FUEL_FACTORS[form]) {
          const meta = FUEL_FACTORS[form];
          const fx = form === "solar" ? kernel.petela_exergy_factor(sinkC + 273.15, 5778) : meta.fx;
          const ex = qty * fx;
          out = {
            fidelity_tier: meta.tier,
            fx,
            fx_low: fx,
            fx_high: fx,
            fx_high_open: false,
            typed_unit: `${unit}${meta.suffix}`,
            notation: `${formatCompact(qty, 3)} ${unit}${meta.suffix}, fx = ${formatFx(fx, 3)}`,
            plain_gloss: formatPlainGloss({ quantity: qty, unit, descriptor: meta.label.toLowerCase(), fx, sinkC }),
            exergy_mwh_low: energyMWh * fx,
            exergy_mwh_high: energyMWh * fx,
            exergy_display: `${formatCompact(ex, 3)} ${unit}`,
            anergy_display: `${formatCompact(kernel.inaccessible_anergy(qty, ex), 3)} ${unit}`,
            method: meta.basis,
          };
        } else if (form === "steam_pressure") {
          const r = resolvePhysicalState({ energy: qty, unit, sinkC, mode: "steam", pressureValue: row.pressure_barg, pressureUnit: "barg" }, dictionary);
          out = {
            fidelity_tier: r.fidelity_tier,
            fx: r.fx,
            fx_low: r.fx_low,
            fx_high: r.fx_high,
            fx_high_open: false,
            typed_unit: r.typed_unit,
            notation: r.notation,
            plain_gloss: r.plain_gloss,
            exergy_mwh_low: energyMWh * r.fx_low,
            exergy_mwh_high: energyMWh * r.fx_high,
            exergy_display: `${formatCompact(r.accessible_exergy, 3)} ${unit}`,
            anergy_display: `${formatCompact(r.inaccessible_anergy, 3)} ${unit}`,
            method: r.method,
          };
        } else if (form === "process_lookup") {
          const r = resolvePhysicalState({ energy: qty, unit, sinkC, mode: "dictionary", processId: row.process_id }, dictionary);
          out = {
            fidelity_tier: r.fidelity_tier,
            fx: r.fx,
            fx_low: r.fx_low,
            fx_high: r.fx_high,
            fx_high_open: r.fx_high_open,
            typed_unit: r.typed_unit,
            notation: r.notation,
            plain_gloss: r.plain_gloss,
            exergy_mwh_low: energyMWh * r.fx_low,
            exergy_mwh_high: energyMWh * r.fx_high,
            exergy_display: `${formatCompact(r.accessible_exergy_low, 3)}–${formatCompact(r.accessible_exergy_high, 3)} ${unit}`,
            anergy_display: "Bounded range",
            method: r.method,
          };
        } else if (form === "unknown_heat") {
          const r = resolvePhysicalState({ energy: qty, unit, sinkC, mode: "unknown" }, dictionary);
          out = {
            fidelity_tier: "F0",
            fx: null,
            fx_low: 0,
            fx_high: 1,
            fx_high_open: false,
            typed_unit: r.typed_unit,
            notation: r.notation,
            plain_gloss: r.plain_gloss,
            exergy_mwh_low: 0,
            exergy_mwh_high: energyMWh,
            exergy_display: `0–${formatCompact(qty, 3)} ${unit}`,
            anergy_display: "Unstated T (F0)",
            method: r.method,
          };
        } else {
          // heat, sensible_heat, cooling
          const streamType = form === "cooling" ? "cooling" : "heat";
          const r = resolvePhysicalState(
            {
              energy: qty,
              unit,
              sinkC,
              mode: "measured",
              streamType,
              measuredC: row.source_c,
              returnC: form === "sensible_heat" ? row.return_c : null,
            },
            dictionary
          );
          out = {
            fidelity_tier: r.fidelity_tier,
            fx: r.fx,
            fx_low: r.fx_low,
            fx_high: r.fx_high,
            fx_high_open: false,
            typed_unit: r.typed_unit,
            notation: r.notation,
            plain_gloss: r.plain_gloss,
            exergy_mwh_low: energyMWh * r.fx_low,
            exergy_mwh_high: energyMWh * r.fx_high,
            exergy_display: `${formatCompact(r.accessible_exergy, 3)} ${unit}`,
            anergy_display: `${formatCompact(r.inaccessible_anergy, 3)} ${unit}`,
            method: r.method,
          };
        }

        totalEnergyMWh += energyMWh;
        totalExergyLowMWh += out.exergy_mwh_low;
        totalExergyHighMWh += out.exergy_mwh_high;
        if (out.fidelity_tier === "F0") f0EnergyMWh += energyMWh;
        if (Math.abs(out.fx_high - out.fx_low) > 1e-9) hasInterval = true;
        validCount += 1;
        evaluated.push({ index, label, form, unit, quantity: qty, energy_mwh: energyMWh, ...out, error: null });
      } catch (err) {
        evaluated.push({ index, label, form, unit, quantity: qty, error: err.message });
      }
    });

    const weightedFxLow = totalEnergyMWh > 0 ? totalExergyLowMWh / totalEnergyMWh : 0;
    const weightedFxHigh = totalEnergyMWh > 0 ? totalExergyHighMWh / totalEnergyMWh : 0;
    const f0Share = totalEnergyMWh > 0 ? f0EnergyMWh / totalEnergyMWh : 0;

    return {
      rows: evaluated,
      valid_count: validCount,
      total_energy_mwh: totalEnergyMWh,
      accessible_exergy_low_mwh: totalExergyLowMWh,
      accessible_exergy_high_mwh: totalExergyHighMWh,
      inaccessible_anergy_low_mwh: Math.max(0, totalEnergyMWh - totalExergyHighMWh),
      inaccessible_anergy_high_mwh: Math.max(0, totalEnergyMWh - totalExergyLowMWh),
      weighted_fx_low: weightedFxLow,
      weighted_fx_high: weightedFxHigh,
      has_interval: hasInterval,
      f0_energy_mwh: f0EnergyMWh,
      f0_share: f0Share,
    };
  }

  function parseCsvText(raw) {
    const text = String(raw || "").trim();
    if (!text) return [];
    const lines = [];
    let current = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === "," || ch === "\t") {
        current.push(field.trim());
        field = "";
      } else if (ch === "\n") {
        current.push(field.trim());
        if (current.some((cell) => cell !== "")) lines.push(current);
        current = [];
        field = "";
      } else if (ch !== "\r") {
        field += ch;
      }
    }
    if (field !== "" || current.length > 0) {
      current.push(field.trim());
      if (current.some((cell) => cell !== "")) lines.push(current);
    }
    if (lines.length < 2) return [];
    const headers = lines[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    return lines.slice(1).map((cols) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = cols[idx] !== undefined ? cols[idx] : "";
      });
      return obj;
    });
  }

  function toCsv(headers, rows) {
    const esc = (v) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
  }

  globalScope.EXERGY_FACTOR_SUITE = Object.freeze({
    ATM_BAR,
    ENERGY_TO_J,
    FUEL_FACTORS,
    toCelsius,
    energyToMWh,
    formatCompact,
    formatFx,
    steamSaturationCFromBarAbs,
    steamSaturationCFromPressure,
    formatPlainGloss,
    resolvePhysicalState,
    assessBandDistinguishability,
    assessExergyMatch,
    parseAndVerifyNotation,
    recomputeLedgerRecordAtT0,
    evaluateBatchPortfolio,
    parseCsvText,
    toCsv,
  });
})(typeof window !== "undefined" ? window : globalThis);
