// Senate — counterfactual simulator.
// Perturbs the input and re-runs perception + a lightweight numeric re-vote to
// measure *how much* the decision moves. This is what makes the confidence honest:
// it's not a number the model guessed, it's the observed stability of the committee
// under deliberate perturbation.

import { perceive, resetObservationCounter } from "../perception/channels.js";
import { deterministicAgents } from "../agents/deterministic.js";

/**
 * Re-run the *deterministic* half of the committee under a perturbation.
 * LLM agents are expensive and not deterministic; the numeric half is the stable
 * reference we can stress-test. We measure how the net stance and confidence move.
 * @param {import('../types').Case} base
 * @param {(payload:any)=>any} perturb — returns a mutated payload
 * @returns {{decision:string, confidence:number, delta:number, details:object}}
 */
export function counterfactual(base, perturb, label) {
  const mutated = { ...base, payload: perturb(structuredClone(base.payload)) };
  const obs = perceive(mutated);
  const readings = deterministicAgents(obs);
  const support = readings.filter(r => r.stance === "support").length;
  const challenge = readings.filter(r => r.stance === "challenge").length;
  const baseReadings = deterministicAgents(perceive(base));
  const baseSupport = baseReadings.filter(r => r.stance === "support").length;
  const baseChal = baseReadings.filter(r => r.stance === "challenge").length;

  const conf = (s, c) => Math.max(0, Math.min(1, 0.5 + (s - c) * 0.12));
  const newConf = conf(support, challenge);
  const oldConf = conf(baseSupport, baseChal);

  return {
    label,
    decision: support >= challenge ? "incident confirmed (numeric reference)" : "benign / hold",
    confidence: +newConf.toFixed(2),
    delta: +((newConf - oldConf) * 100).toFixed(1),
    details: {
      perturbLabel: label,
      stances: Object.fromEntries(readings.map(r => [r.agent, r.stance])),
      topClaim: readings.sort((a, b) => b.strength - a.strength)[0].claim,
    },
  };
}

/**
 * The three perturbations the chair's counterfactual map refers to.
 * @param {import('../types').Case} base
 * @returns {Array<ReturnType<typeof counterfactual>>}
 */
export function counterfactualSuite(base) {
  return [
    counterfactual(base, p => { p.series.temp = (p.series.temp ?? []).map(v => v * 0.3 + 0.1 * Math.random()); return p; }, "if the temp signal were flattened to noise"),
    counterfactual(base, p => { p.series.pressure = (p.series.pressure ?? []).map((v, i, a) => i >= a.length - 3 ? v * 0.6 : v); return p; }, "if terminal pressure dropped ~40%"),
    counterfactual(base, p => { p.series.vibration = (p.series.vibration ?? []).map(() => 0); return p; }, "if vibration were removed entirely"),
  ];
}

export { resetObservationCounter };
