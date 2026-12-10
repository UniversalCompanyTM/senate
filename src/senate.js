// Senate — top-level orchestrator.
//
// This is the public face of the system: one call, a fully-wired run.
// It composes every layer in the order that makes the result *trustworthy*:
//
//   perceive → committee (debate) → agentic research loop (optional)
//            → counterfactual simulation → self-audit (gates confidence)
//            → expert layer (grades the verdict in the relevant domain)
//
// The layers are otherwise independent modules; this file is the architecture
// that makes them one system. `Senate.run` is what an application calls.

import { perceive } from "./perception/channels.js";
import { deliberate } from "./protocol/deliberate.js";
import { counterfactualSuite } from "./protocol/counterfactual.js";
import { agenticDiagnose } from "./protocol/agentic.js";
import { expertSimulate, detectDomain } from "./simulate.js";
import { expertRead as _expertRead } from "./expertEngine.js";

/**
 * @typedef {Object} RunOptions
 * @property {number} [rounds=2]        — committee critique rounds
 * @property {boolean} [agentic=false]  — run the research loop before the committee
 * @property {number} [budget=4]        — agentic loop budget
 * @property {boolean} [expert=false]   — grade the verdict with the expert layer
 * @property {boolean} [calibrate=false] — run a calibration study over a case panel
 * @property {string} [domain]          — force a domain for the expert layer
 * @property {boolean} [counterfactual=true] — run the counterfactual suite
 */

/**
 * One fully-wired SENATE run.
 * @param {import('./types').Case} c
 * @param {RunOptions} [opts]
 * @returns {Promise<import('./types').Verdict & {observations:object[], counterfactuals:object, expertReport?:object}>}
 */
export async function run(c, opts = {}) {
  const rounds = opts.rounds ?? 2;

  // 1. perceive
  let observations = perceive(c);

  // 2. committee (with optional agentic research loop ahead of it)
  let verdict;
  if (opts.agentic) {
    verdict = await agenticDiagnose(opts.question ?? "diagnose this incident", c, {
      budget: opts.budget ?? 4,
      rounds,
    });
    observations = verdict._observations ?? observations;
  } else {
    verdict = await deliberate(c, observations, { rounds });
  }

  // 3. counterfactual simulation
  if (opts.counterfactual !== false) {
    const suite = counterfactualSuite(c);
    verdict.counterfactuals = {
      ...(verdict.counterfactuals ?? {}),
      _simulated: suite.map((s) => `${s.label}: decision=${s.decision}, Δconf ${s.delta >= 0 ? "+" : ""}${s.delta}%`),
      _stability: suite.map((s) => ({ label: s.label, decision: s.decision, confidence: s.confidence, delta: s.delta })),
    };
  }

  // 4. expert layer (grade the verdict in the relevant domain)
  if (opts.expert) {
    const domain = opts.domain ?? detectDomain(opts.question ?? "") ?? "sensor";
    const expertReport = gradeWithExpert(domain, c, verdict, opts);
    verdict.expertReport = expertReport;
    // let the expert grade modulate the final confidence
    if (expertReport.confidence != null) {
      verdict.calibratedConfidence = +(Math.min(verdict.calibratedConfidence, expertReport.confidence) * 100).toFixed(1) / 100;
    }
  }

  // 5. optional calibration study (measure, don't just assert, the confidence)
  if (opts.calibrate) {
    const { calibrate } = await import("./calibration.js");
    verdict.calibration = calibrate();
  }

  verdict.observations = observations;
  return verdict;
}

/**
 * Grade a verdict with the expert layer. For the sensor domain we read the
 * case through the generic engine: establish the ground state, then branch the
 * *mechanism hypotheses* (the expert move), and find the high-lever variable.
 * For a registered domain we run that domain's expert module.
 * @returns {{domain:string, report:string, confidence:number|null, groundState?:object, branches?:object[]}}
 */
function gradeWithExpert(domain, c, verdict, opts) {
  if (domain === "sensor" || !opts.input) {
    const series = c.payload.series ?? {};
    const state = {};
    for (const [k, v] of Object.entries(series)) state[k] = v[v.length - 1] ?? 0;

    // the expert move: branch the *mechanism hypotheses* and let the world
    // (correlation structure + causality) weight them
    const corr = (c.payload.series?.temp && c.payload.series?.vibration) ?
      correlationIndex(series.temp, series.vibration) : 0;
    const branches = [
      {
        id: "pump-cavitation", label: "thermal/mechanical (pump cavitation)",
        outcome: "pump cavitation", 
        mutate: (s) => s,
        // weight: proportional to how strongly temp and vibration co-move
      },
      {
        id: "supply-sag", label: "upstream supply pressure sag",
        outcome: "supply pressure sag",
        mutate: (s) => s,
      },
      {
        id: "sensor-drift", label: "sensor drift / noise (benign)",
        outcome: "benign sensor drift",
        mutate: (s) => s,
      },
    ];
    // weight the branches by the co-movement evidence: pump-cavitation is
    // supported when temp & vibration rise together; supply-sag when pressure
    // falls; benign when nothing moves.
    const tempUp = series.temp ? series.temp[series.temp.length - 1] - series.temp[0] : 0;
    const pressDown = series.pressure ? series.pressure[0] - series.pressure[series.pressure.length - 1] : 0;
    const w = {
      "pump-cavitation": Math.max(0.1, corr) * Math.max(0.3, tempUp / 5 + 0.3),
      "supply-sag": Math.max(0.1, pressDown / 10),
      "sensor-drift": Math.max(0.05, 0.2),
    };
    const sc = {
      name: "sensor case — mechanism hypotheses",
      state,
      response: (s) => Object.values(s).reduce((a, b) => a + (typeof b === "number" ? b : 0), 0),
      branches: branches.map((b) => ({ ...b, weight: w[b.id] })),
    };
    // custom: weight the WorldModel by each branch's evidence weight
    const r = expertReadWeighted(sc);
    return {
      domain,
      report: r.verdict,
      confidence: r.branches[0]?.probability ?? 0.5,
      groundState: r.groundState,
      branches: r.branches,
      sensitivities: r.sensitivities,
    };
  }
  // a registered domain with concrete input
  const out = expertSimulate(opts.question ?? "", opts.input, domain);
  return {
    domain,
    report: out.answer,
    confidence: out.simulation?.groundState?.quantitative ? 0.8 : 0.5,
  };
}

function correlationIndex(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return 0;
  const ma = a.slice(0, n).reduce((x, y) => x + y, 0) / n;
  const mb = b.slice(0, n).reduce((x, y) => x + y, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return num / (Math.sqrt(da * db) || 1);
}

// A variant of expertRead that lets each branch carry an evidence *weight*
// (so the mechanism hypotheses are probability-weighted by the data, not uniform).
function expertReadWeighted(sc) {
  const r = _expertRead(sc);
  // re-weight branches by their evidence weight if present
  const total = r.branches.reduce((a, b) => a + (sc.branches.find((x) => x.id === b.id)?.weight ?? 1), 0);
  r.branches = r.branches.map((b) => ({ ...b, probability: +((sc.branches.find((x) => x.id === b.id)?.weight ?? 1) / total).toFixed(3) }));
  r.branches.sort((a, b) => b.probability - a.probability);
  r.verdict = r.branches[0] ? `Most-likely mechanism: '${r.branches[0].outcome}' (p=${r.branches[0].probability}).` : "no branch";
  return r;
}

/**
 * Convenience: the human-readable report for a run, delegating to render.
 * @param {import('./types').Case} c
 * @param {Awaited<ReturnType<typeof run>>} verdict
 */
export async function report(c, verdict) {
  const { renderReport } = await import("./demo/render.js");
  return renderReport(c, verdict.observations ?? [], verdict, Boolean(verdict.agentTrace));
}

export default run;
