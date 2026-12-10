// Senate — verification harness.
//
// The "run it and see" layer: for any candidate (a generated artifact, a code
// change, a physical claim), execute a concrete check and compare the *observed*
// result to what the candidate *claimed*. This is the direct antidote to the
// critique "AI writes code without knowing the result" — we don't trust the
// claim, we run the check.

import { defaultWorldModel } from "./worldmodel.js";

/**
 * Run a candidate through a verification harness.
 * @param {string} candidate — description / label of what is being checked
 * @param {object} claims    — what the candidate asserts: { [name]: value }
 * @param {(claims:object)=>object} run   — the actual execution, returns observed { [name]: value }
 * @param {string} [domain] — "sensor" | "audio" | "physics" | "code"
 * @returns {{candidate:string, domain:string, observed:object, mismatches:object[], passed:boolean, worldReport:object}}
 */
export function verify(candidate, claims, run, domain = "sensor") {
  const observed = run(claims);
  const mismatches = {};
  for (const [k, claimed] of Object.entries(claims)) {
    const obs = observed[k];
    if (obs === undefined) continue;
    if (typeof claimed === "number" && typeof obs === "number") {
      if (Math.abs(obs - claimed) > 1e-6) mismatches[k] = { claimed, observed: obs, delta: +(obs - claimed).toFixed(6) };
    } else if (claimed !== obs) {
      mismatches[k] = { claimed, observed: obs };
    }
  }
  const passed = Object.keys(mismatches).length === 0;

  // world-model plausibility of the observed state
  const wm = defaultWorldModel(domain);
  const world = wm.checkState(flatten(observed));
  return { candidate, domain, observed, mismatches, passed, worldReport: { constraints: world.filter(w => !w.ok) } };
}

function flatten(o) {
  // world-model checks read a flat state; flatten one level
  const out = {};
  for (const [k, v] of Object.entries(o ?? {})) {
    if (v !== null && typeof v === "object" && !Array.isArray(v)) Object.assign(out, v);
    else out[k] = v;
  }
  return out;
}

/**
 * Simulate N random branches through a transition function and report the
 * probability-weighted outcome distribution. This is the "process
 * possibilities and probabilities" primitive: instead of one deterministic
 * answer, a distribution with a most-likely outcome.
 *
 * @param {object} worldModel — a WorldModel instance
 * @param {(state:object, rng:()=>number)=>object} transition
 * @param {object} initial
 * @param {{samples?: number, horizon?: number}} opts
 * @returns {{mostLikely:object, distribution:Record<string, number>, expected:object, samples:number}}
 */
export function simulate(worldModel, transition, initial, opts = {}) {
  const samples = opts.samples ?? 2000;
  const horizon = opts.horizon ?? 4;
  // xorshift-lite
  let s = 0x9e3779b9;
  const rng = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };

  const outcomes = {};
  let sum = {};
  for (let i = 0; i < samples; i++) {
    let st = { ...initial };
    for (let h = 0; h < horizon; h++) st = transition(st, rng);
    const key = bucket(st);
    outcomes[key] = (outcomes[key] ?? 0) + 1;
    for (const [k, v] of Object.entries(st)) sum[k] = (sum[k] ?? 0) + v;
  }
  const distribution = {};
  for (const [k, n] of Object.entries(outcomes)) distribution[k] = +(n / samples).toFixed(4);
  const mostLikely = Object.entries(distribution).sort((a, b) => b[1] - a[1])[0];
  const expected = {};
  for (const [k, v] of Object.entries(sum)) expected[k] = +(v / samples).toFixed(4);

  // score the most-likely branch against the world model
  const mostLikelyState = parseBucket(mostLikely[0]);
  const scored = worldModel.scoreBranch({ id: "most-likely", label: mostLikely[0], state: mostLikelyState, outcome: mostLikely[0] });

  return { mostLikely: { outcome: mostLikely[0], probability: mostLikely[1] }, distribution, expected, samples, scored };
}

function bucket(st) {
  // discretize into a coarse outcome key so we get a *distribution*
  const parts = Object.keys(st).filter(k => typeof st[k] === "number").sort();
  if (!parts.length) return "unknown";
  const key = parts.map(k => `${k}~${round(st[k])}`).join(" ");
  return key;
}
function round(x) { return Math.round(x * 10) / 10; }
function parseBucket(key) {
  const out = {};
  for (const pair of key.split(" ")) {
    const [k, v] = pair.split("~");
    out[k] = parseFloat(v);
  }
  return out;
}

/**
 * The "did it actually happen?" test that the user asked for: take a claim,
 * *execute* the candidate, and report whether the world agrees.
 * @param {string} label
 * @param {object} claims
 * @param {(claims:object, rng?:()=>number)=>object} run
 * @param {{trials?: number, passRatio?: number}} opts
 * @returns {{label:string, passed:boolean, passRatio:number, trials:number, observedSamples:object[]}}
 */
export function stressTest(label, claims, run, opts = {}) {
  const trials = opts.trials ?? 50;
  const passRatio = opts.passRatio ?? 1.0;
  let passes = 0;
  const observedSamples = [];
  let s = 0x517cc1b7;
  const rng = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let i = 0; i < trials; i++) {
    const obs = run(claims, rng);
    observedSamples.push(obs);
    const ok = Object.entries(claims).every(([k, cv]) => obs[k] !== undefined && Math.abs((obs[k] ?? 0) - cv) <= 0.02);
    if (ok) passes += 1;
  }
  return { label, passed: passes / trials >= passRatio, passRatio: +(passes / trials).toFixed(3), trials, observedSamples: observedSamples.slice(0, 3) };
}
