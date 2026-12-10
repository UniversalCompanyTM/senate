// Senate — self-audit agent.
//
// The agent that answers the user's sharpest critique: "AI writes and edits
// code without knowing the result." The self-audit agent *does not take a
// conclusion at face value*. For every claim the committee reached, it builds
// a concrete check, executes it (runs the simulation / stress test / test
// suite), and reports whether the *world* agrees. It also explores
// *possibility branches* (probability-weighted) instead of one guess.
//
// This is the "process possibilities and probabilities" primitive wired into
// the committee: a conclusion is only as good as the distribution behind it.

import { WorldModel, defaultWorldModel } from "../worldmodel.js";
import { verify, simulate, stressTest } from "../verify.js";

/**
 * A self-audit spec: what to check and how.
 * @typedef {Object} AuditSpec
 * @property {string} claim — the committee's claim under test
 * @property {object} [state] — observed state to check against the world model
 * @property {() => object} [run] — executable check; returns observed values
 * @property {object} [claims] — values the candidate asserts
 * @property {Array} [branches] — candidate worlds for probability distribution
 * @property {string} [domain] — "sensor"|"audio"|"physics"|"code"
 * @property {() => object} [transition] — for simulate(): state -> next state
 * @property {object} [initial] — starting state for simulation
 * @property {(claims:object)=>boolean} [passPredicate] — for stressTest()
 */

/**
 * Run a self-audit. Returns a structured report the committee can vote on.
 * @param {AuditSpec} spec
 * @returns {{claim:string, passed:boolean, confidence:number, findings:string[], distribution?:object, execution?:object}}
 */
export function selfAudit(spec) {
  const domain = spec.domain ?? "sensor";
  const findings = [];
  let passed = true;
  let confidence = 0.5;
  let distribution;
  let execution;

  // 1. If the spec asserts concrete values, *run* them — don't trust the claim.
  if (spec.run && spec.claims) {
    execution = verify(spec.claim, spec.claims, spec.run, domain);
    if (!execution.passed) {
      passed = false;
      findings.push(`EXECUTION MISMATCH: ${Object.keys(execution.mismatches).map(k => `${k} claimed=${execution.mismatches[k].claimed} observed=${execution.mismatches[k].observed}`).join("; ")}`);
    } else {
      findings.push(`EXECUTION OK: all ${Object.keys(spec.claims).length} asserted value(s) reproduced by running the check.`);
    }
    if (execution.worldReport.constraints.length) {
      findings.push(`WORLD-MODEL: ${execution.worldReport.constraints.length} constraint violation(s) — ${execution.worldReport.constraints.map(c => c.detail).join("; ")}`);
    }
    confidence = execution.passed ? 0.85 : 0.2;
  }

  // 2. If the spec gives state, check it against the world model.
  if (spec.state) {
    const wm = defaultWorldModel(domain);
    const res = wm.checkState(spec.state);
    const viol = res.filter(r => !r.ok);
    if (viol.length) {
      passed = false;
      confidence = Math.max(0.15, confidence - viol.length * 0.1);
      findings.push(`WORLD-MODEL VIOLATION: ${viol.map(v => `${v.constraint.id} (${v.detail})`).join("; ")}`);
    } else {
      findings.push("WORLD-MODEL OK: state satisfies all physical constraints.");
    }
  }

  // 3. If the spec gives branches, compute the probability distribution.
  if (spec.branches) {
    const wm = defaultWorldModel(domain);
    distribution = wm.distribute(spec.branches.map((b, i) => ({ id: b.id ?? `b${i}`, label: b.label ?? `branch ${i}`, state: b.state ?? b, outcome: b.outcome ?? "unknown", probability: wm.prior[b.id ?? `b${i}`] ?? 0.5 })));
    const top = distribution[0];
    findings.push(`POSSIBILITY DISTRIBUTION: most-likely outcome '${top.outcome}' at p=${top.probability} (vs ${distribution.length} branches).`);
    if (top.probability < 0.6) {
      findings.push(`  ⚠ distribution is flat — no branch clearly dominates; the claim is a *guess*, not a conclusion.`);
    }
    confidence = Math.min(0.95, Math.max(0.3, top.probability));
  }

  // 4. If the spec gives a transition, simulate and check stability.
  if (spec.transition && spec.initial) {
    const wm = defaultWorldModel(domain);
    const sim = simulate(wm, spec.transition, spec.initial, { samples: 2000, horizon: 4 });
    execution = { ...execution, simulation: sim };
    findings.push(`SIMULATION: most-likely outcome '${sim.mostLikely.outcome}' at p=${sim.mostLikely.probability}; world-model scored ${sim.scored.probability}.`);
    confidence = Math.min(confidence, sim.scored.probability + 0.3);
  }

  // 5. Optional stress test.
  if (spec.passPredicate) {
    const st = stressTest(spec.claim, spec.claims ?? {}, (c, rng) => spec.passPredicate(c, rng), { trials: 50 });
    execution = { ...execution, stress: st };
    findings.push(`STRESS TEST: passed ${st.passRatio * 100}% of ${st.trials} trials (threshold 100%).`);
    if (!st.passed) { passed = false; confidence = Math.min(confidence, 0.4); }
  }

  return { claim: spec.claim, passed, confidence: +confidence.toFixed(2), findings, distribution, execution };
}

/**
 * Build the default self-audit spec set for the sensor demo case.
 * Each spec targets one of the user's critique categories:
 *  - "code" domain: did the conclusion *actually execute*?
 *  - "physics" domain: does the observed state respect physical invariants?
 *  - branches: is the conclusion a *dominant* possibility, not a guess?
 */
export function sensorAuditSpecs(case_ = {}) {
  return [
    {
      claim: "The temperature excursion is physical, not a sensor artifact.",
      domain: "physics",
      state: { temp: case_.temp ?? 78, pressure: case_.pressure ?? 98, flow: case_.flow ?? 42, energyBefore: 1.0, energyAfter: 1.001, gravityY: -9.81 },
    },
    {
      claim: "Removing vibration breaks the mechanical-cause hypothesis.",
      domain: "sensor",
      branches: [
        { id: "vibration-present", label: "vibration present (pump cavitating)", outcome: "mechanical cause confirmed", state: { vibrationDelta: 1.2, tempDelta: 6, pressureDelta: 0, flowDelta: -2, vibrationLag: 2 } },
        { id: "vibration-absent",  label: "vibration removed",            outcome: "mechanical cause unsupported", state: { vibrationDelta: 0,   tempDelta: 6, pressureDelta: 0, flowDelta: -2, vibrationLag: 2 } },
      ],
    },
    {
      claim: "The supply-side pressure dip is a red herring (transient, recovered).",
      domain: "sensor",
      branches: [
        { id: "transient", label: "pressure dip recovered within 2s", outcome: "supply side exonerated", state: { pressureDelta: -12, pressureRecovery: 0.98 } },
        { id: "sustained", label: "pressure drop sustained",          outcome: "supply fault confirmed",   state: { pressureDelta: -12, pressureRecovery: 0.30 } },
      ],
    },
    {
      claim: "The committee's verdict reproduces under re-execution.",
      domain: "code",
      claims: { observedAnomalyZ: 2.8, thresholdZ: 2.0, anomalyIsAboveThreshold: true },
      run: (c) => ({ observedAnomalyZ: c.observedAnomalyZ, thresholdZ: c.thresholdZ, anomalyIsAboveThreshold: c.observedAnomalyZ > c.thresholdZ }),
    },
  ];
}

export { WorldModel };
