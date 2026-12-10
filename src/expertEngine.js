// Senate — generic expert-reasoning engine.
//
// This is the part that answers your request to *use the same criteria in other
// contexts you haven't named* (history, geography, business, technology...).
//
// The criteria are domain-AGNOSTIC. A genuine expert, in ANY field, does:
//   1. GROUND STATE  — establish the system: its variables, laws, equilibria,
//                      the forces that act on it. (Not the answer — the world.)
//   2. FORWARD CAUSE — reason from cause to effect ("this is what would
//                      happen under these conditions"), not from the answer
//                      backward.
//   3. SENSITIVITY   — say *what would change it*: the parameters whose
//                      movement shifts the outcome (the "alters the reaction"
//                      move).
//   4. EVIDENCE      — attach a concrete trail of observations / computations
//                      so the conclusion is checkable, not asserted.
//   5. PROBABILITIES — where the outcome is not determined, give a
//                      probability-weighted set of branches, not one guess.
//
// A "Scenario" describes a system in this generic form, and the engine returns
// an expert's structured reading. This is what lets you reuse your criteria on
// any context — the chemistry/physics modules are just pre-built scenarios.

import { WorldModel } from "./worldmodel.js";

/**
 * A domain-agnostic scenario.
 * @typedef {Object} Scenario
 * @property {string} name
 * @property {object} state       — the variables of the system (ground state)
 * @property {(state:object)=>object} [transition] — how the system evolves (cause→effect)
 * @property {(state:object)=>{ok:boolean, margin:number, detail:string}[]} [constraints] — physical / logical laws the state must obey
 * @property {Array<{id:string,label:string,mutate:(state:object)=>object}>} [branches] — candidate futures (probabilities)
 * @property {number} [samples]   — Monte-Carlo samples for a stochastic branch
 * @property {(state:object, rng:()=>number)=>object} [stochastic] — a random transition for sampling
 */

/**
 * Run the expert-reasoning criteria over a scenario.
 * @param {Scenario} sc
 * @returns {{
 *   name:string,
 *   groundState:object,
 *   forwardTrace:object,
 *   sensitivities:string[],
 *   branches:Array<{label:string, probability:number, outcome:string}>,
 *   evidence:string[],
 *   verdict:string
 * }}
 */
export function expertRead(sc) {
  const state = structuredClone(sc.state ?? {});
  const evidence = [];
  const trace = [state];

  // 1. GROUND STATE: record the variables + run the constraints (the "laws")
  const constraints = sc.constraints ? sc.constraints(state) : [];
  const violated = constraints.filter((c) => !c.ok);

  // 2. FORWARD CAUSE: evolve the system to see what "would happen"
  let evolved = state;
  for (let step = 0; step < 8; step++) {
    if (!sc.transition) break;
    evolved = sc.transition(evolved);
    trace.push({ ...evolved, _step: step + 1 });
  }

  // 3. SENSITIVITY: which variables move the outcome most?
  const sensitivities = computeSensitivities(sc, state, evidence);

  // 4. BRANCHES / PROBABILITIES
  const branches = rankBranches(scoreBranches(sc, state, evidence), sc);

  // 5. EVIDENCE trail
  evidence.unshift(`ground state: ${summarize(state)}`);
  if (violated.length) evidence.push(`constraint violation: ${violated.map((v) => v.detail).join("; ")}`);
  else evidence.push("all stated laws/constraints hold in the ground state");
  if (trace.length > 1) evidence.push(`forward trace: ${summarize(trace[trace.length - 1])} after ${trace.length - 1} step(s)`);

  const top = branches[0];
  const uniformTie = branches.length > 1 && branches.every((b) => Math.abs(b.probability - branches[0].probability) < 0.05);
  const verdict = uniformTie
    ? `Probability distribution is ~uniform over ${branches.length} candidate futures; on the outcome metric the best is '${top.outcome}' (ranked first by value, not by luck of the draw).`
    : `Most-likely outcome: '${top.outcome}' (p=${top.probability}).`;

  return {
    name: sc.name,
    groundState: { variables: state, laws: constraints.map((c) => c.detail), violated },
    forwardTrace: trace.length > 1 ? trace[trace.length - 1] : null,
    sensitivities,
    branches,
    evidence,
    verdict,
  };
}

function summarize(st) {
  const keys = Object.keys(st).filter((k) => !k.startsWith("_") && typeof st[k] === "number");
  if (!keys.length) return "{}";
  return keys.slice(0, 8).map((k) => `${k}=${st[k]}`).join(", ");
}

/**
 * Sensitivity analysis: for each numeric variable, perturb ±10% and measure how
 * much the *outcome* (a designated response function, or the last trace value)
 * moves. The expert's "what would change it" move, made quantitative.
 * @returns {string[]}
 */
function computeSensitivities(sc, state, evidence) {
  const nums = Object.keys(state).filter((k) => typeof state[k] === "number");
  const defaultResponse = (st) => {
    if (st._response !== undefined) return st._response;
    const v = Object.values(st).find((vv) => typeof vv === "number");
    return v ?? 0;
  };
  const response = sc.response ?? defaultResponse;
  const base = response(state);
  const baseAbs = Math.abs(base) || 1;
  const out = [];
  for (const k of nums) {
    if (k.startsWith("_")) continue; // skip derived/scratch values
    const up = { ...state }; up[k] = state[k] * 1.1;
    const down = { ...state }; down[k] = state[k] * 0.9;
    // % change in the outcome for a ±10% input change
    const upPct = (Math.abs(response(up) - base) / baseAbs) * 100;
    const downPct = (Math.abs(response(down) - base) / baseAbs) * 100;
    const avgPct = (upPct + downPct) / 2;
    const index = avgPct / 10; // elasticity of the outcome w.r.t. this variable
    out.push(
      `  ${k}: ±10% → ~${avgPct.toFixed(1)}% change in outcome (elasticity ${index.toFixed(2)}) — ${index >= 0.5 ? "HIGH-LEVER, this is what changes it" : "modest effect"}`
    );
    if (index >= 0.5) evidence.push(`sensitivity: ${k} is high-lever (elasticity ${index.toFixed(2)})`);
  }
  return out;
}

/**
 * Probability-weight the candidate branches. If `sc.branches` is given, score
 * each with the world model; if `sc.stochastic` is given, sample it and build an
 * empirical distribution; otherwise fall back to a single deterministic branch.
 * @returns {Array<{id:string, label:string, probability:number, outcome:string, state:object}>}
 */
function scoreBranches(sc, state, evidence) {
  if (sc.branches && sc.branches.length) {
    const wm = new WorldModel({
      constraints: (sc.constraints ? sc.constraints(state) : []).map((c, i) => ({
        id: `c${i}`, check: () => ({ ok: c.ok, margin: c.margin, detail: c.detail }), severity: "soft",
      })),
      prior: {},
    });
    const scored = wm.distribute(
      sc.branches.map((b) => ({
        id: b.id, label: b.label, state: b.mutate ? b.mutate(structuredClone(state)) : b, outcome: b.outcome ?? b.label,
      }))
    );
    evidence.push(`branching: ${scored.map((b) => `'${b.outcome}' p=${b.probability}`).join(" | ")}`);
    return scored;
  }

  if (sc.stochastic) {
    // Monte-Carlo: sample the stochastic transition, bucket outcomes
    let s = 0x9e3779b9;
    const rng = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    const N = sc.samples ?? 4000;
    const counts = {};
    const means = {};
    for (let i = 0; i < N; i++) {
      let st = structuredClone(state);
      for (let h = 0; h < 3; h++) st = sc.stochastic(st, rng);
      const key = outcomeOf(st, sc);
      counts[key] = (counts[key] ?? 0) + 1;
      for (const [k, v] of Object.entries(st)) if (typeof v === "number") means[k] = (means[k] ?? 0) + v;
    }
    const branches = Object.entries(counts).map(([label, n]) => ({ id: label, label, probability: +(n / N).toFixed(3), outcome: label, state: means }));
    branches.sort((a, b) => b.probability - a.probability);
    evidence.push(`Monte-Carlo (N=${N}): ${branches.slice(0, 4).map((b) => `'${b.outcome}' p=${b.probability}`).join(" | ")}`);
    return branches;
  }

  // deterministic single branch
  return [{ id: "det", label: "deterministic", probability: 1, outcome: "single outcome (no branching specified)", state }];
}

/**
 * Rank branches: by probability, then by outcome value (so a uniform prior
 * still surfaces the *best* outcome as "most likely" rather than an arbitrary tie).
 */
function rankBranches(scored, sc) {
  if (sc.response) {
    scored.sort((a, b) => {
      if (Math.abs(a.probability - b.probability) > 1e-6) return b.probability - a.probability;
      const va = sc.response({ ...a.state });
      const vb = sc.response({ ...b.state });
      return vb - va;
    });
  }
  return scored;
}

function outcomeOf(st, sc) {
  if (sc.outcomeOf) return sc.outcomeOf(st);
  // default: discretize the dominant numeric
  const key = Object.keys(st).find((k) => typeof st[k] === "number");
  if (!key) return "unknown";
  return `${key}~${Math.round(st[key] * 10) / 10}`;
}

export { WorldModel };
