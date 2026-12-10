// Senate — cross-domain expert demo.
// Proves the expert-reasoning criteria are domain-AGNOSTIC: the *same* engine
// (ground state → forward cause → sensitivity → probabilities → evidence) is
// applied to contexts the user did NOT name — business, geography, history,
// technology — in addition to the named chemistry/physics/biology/math.
//
// Each "scenario" below is a small, honest model of the domain. The point is
// not that the models are deep (they are deliberately compact) but that the
// *expert move* is identical everywhere: establish the world, reason forward,
// find the lever, give the distribution, show the evidence.

import { expertRead } from "../expertEngine.js";

/**
 * BUSINESS: a firm's break-even and growth under demand elasticity.
 * Ground state: fixed cost, unit price, variable cost, demand curve.
 * The expert lever: price elasticity — what shifts profit the most.
 */
export function businessScenario() {
  const state = { fixedCost: 50000, price: 100, variableCost: 40, baseDemand: 1200, elasticity: -1.5 };
  const response = (s) => {
    // profit = Q*(price - variableCost) - fixedCost ; Q = baseDemand*(price/100)^elasticity
    const Q = s.baseDemand * Math.pow(s.price / 100, s.elasticity);
    s._profit = Q * (s.price - s.variableCost) - s.fixedCost;
    s._demand = Q;
    return s._profit;
  };
  return {
    name: "Firm pricing & break-even",
    state,
    response,
    constraints: (s) => [
      { ok: s.price > s.variableCost, margin: s.price - s.variableCost, detail: `price (${s.price}) must exceed variable cost (${s.variableCost}) for positive margin` },
      { ok: s.baseDemand > 0, margin: 0, detail: "base demand must be positive" },
    ],
    branches: [
      { id: "raise", label: "raise price 20%", outcome: "raise price 20% to 120", mutate: (s) => { s.price = 120; return s; } },
      { id: "cut", label: "cut price 20%", outcome: "cut price 20% to 80", mutate: (s) => { s.price = 80; return s; } },
      { id: "status", label: "hold price", outcome: "hold price at 100", mutate: (s) => s },
    ],
  };
}

/**
 * GEOGRAPHY: watershed discharge from rainfall & area (a simplified runoff model).
 * Ground state: rainfall intensity, catchment area, land-cover runoff coefficient.
 * The expert lever: the runoff coefficient (urban vs forest) — "what alters the reaction."
 */
export function geographyScenario() {
  const state = { rainfallMmHr: 40, areaKmq2: 120, runoffCoeff: 0.55 };
  const response = (s) => {
    // Q (m3/s) ≈ C * I * A  (rational method), I in mm/hr → convert to m/hr
    const I = s.rainfallMmHr / 1000; // m/hr
    const A = s.areaKmq2 * 1e6; // m2
    const Q = s.runoffCoeff * I * A / 3600;
    s._dischargeM3s = Q;
    return Q;
  };
  return {
    name: "Watershed flood discharge",
    state,
    response,
    constraints: (s) => [
      { ok: s.runoffCoeff > 0 && s.runoffCoeff <= 1, margin: 0, detail: `runoff coefficient C=${s.runoffCoeff} must be in (0,1]` },
      { ok: s.areaKmq2 > 0, margin: 0, detail: "catchment area must be positive" },
    ],
    branches: [
      { id: "urban", label: "urbanize (C→0.85)", outcome: "urbanize catchment (C=0.85)", mutate: (s) => { s.runoffCoeff = 0.85; return s; } },
      { id: "forest", label: "reforest (C→0.20)", outcome: "reforest catchment (C=0.20)", mutate: (s) => { s.runoffCoeff = 0.2; return s; } },
      { id: "status", label: "current cover", outcome: "current land cover", mutate: (s) => s },
    ],
  };
}

/**
 * HISTORY: a simple demographic transition model (a society's population over
 * time with a mortality-drop shock). The expert lever: the mortality shock.
 */
export function historyScenario() {
  const state = { population: 2e7, natGrowth: 0.012, mortalityDrop: 0.5, years: 50 };
  const response = (s) => {
    const g = s.natGrowth + s.mortalityDrop * 0.02;
    const future = s.population * Math.pow(1 + g, s.years);
    s._population50 = future;
    return future;
  };
  return {
    name: "Population after a mortality transition",
    state,
    response,
    constraints: (s) => [
      { ok: s.population > 0, margin: 0, detail: "population must be positive" },
      { ok: s.mortalityDrop >= 0 && s.mortalityDrop <= 1, margin: 0, detail: `mortality drop factor must be in [0,1]` },
    ],
    branches: [
      { id: "strong", label: "strong mortality drop (0.9)", outcome: "strong mortality transition", mutate: (s) => { s.mortalityDrop = 0.9; return s; } },
      { id: "mild", label: "mild mortality drop (0.2)", outcome: "mild mortality transition", mutate: (s) => { s.mortalityDrop = 0.2; return s; } },
      { id: "none", label: "no mortality drop", outcome: "no mortality transition", mutate: (s) => { s.mortalityDrop = 0; return s; } },
    ],
  };
}

/**
 * TECHNOLOGY: the Jevons / energy-paradox style efficiency trade-off.
 * Ground state: energy intensity, price of energy, demand elasticity to price.
 * The expert lever: elasticity — the "rebound effect" that alters the outcome.
 */
export function technologyScenario() {
  const state = { energyUse: 1000, price: 1, elasticity: -0.8, effGain: 0.5 };
  const response = (s) => {
    // efficiency: unit energy falls; price falls with it; demand rebounds via elasticity
    const effFactor = 1 - s.effGain * 0.2;
    const newPrice = s.price * effFactor;
    const newDemand = s.energyUse * Math.pow(newPrice / s.price, s.elasticity);
    const total = newDemand * effFactor;
    s._totalEnergy = total;
    s._reboundPct = ((total - s.energyUse) / s.energyUse) * 100;
    // expert objective: minimize total energy (savings)
    return -total;
  };
  return {
    name: "Energy efficiency & the rebound effect",
    state,
    response,
    constraints: (s) => [
      { ok: s.energyUse > 0, margin: 0, detail: "baseline energy use must be positive" },
      { ok: s.elasticity < 0, margin: 0, detail: `demand elasticity must be negative (=${s.elasticity})` },
    ],
    branches: [
      { id: "elastic", label: "elastic demand (-1.5)", outcome: "elastic demand (rebound large)", mutate: (s) => { s.elasticity = -1.5; return s; } },
      { id: "inelastic", label: "inelastic demand (-0.3)", outcome: "inelastic demand (savings hold)", mutate: (s) => { s.elasticity = -0.3; return s; } },
      { id: "status", label: "current elasticity", outcome: "current elasticity", mutate: (s) => s },
    ],
  };
}

const DEMOS = {
  business: businessScenario,
  geography: geographyScenario,
  history: historyScenario,
  technology: technologyScenario,
};

/**
 * Run every cross-domain demo and return their expert readings.
 * @returns {{[key:string]: object}}
 */
export function runAll() {
  const out = {};
  for (const [key, fn] of Object.entries(DEMOS)) out[key] = expertRead(fn());
  return out;
}

export { expertRead, DEMOS };
