// Senate — deliberation protocol.
// A multi-round committee: readings -> critiques -> revisions -> motion + calibrated vote.
// Every utterance is logged with its citations. This transcript is what makes the
// final verdict *auditable* rather than a black box.

import { deterministicAgents } from "../agents/deterministic.js";
import { patternSeekerAgent, rootCauseTracerAgent, chairAgent } from "../agents/llm.js";
import { llmAvailable } from "../llm.js";
import { selfAudit, sensorAuditSpecs } from "../agents/selfaudit.js";

const AGENT_ORDER = ["PATTERN_SEEKER", "ROOT_CAUSE_TRACER", "STATISTICIAN", "SYMBOLIC_AUDIT", "MEMORY", "DEVIL_ADVOCATE"];

function digest(observations) {
  return observations.map(o => `[${o.id}] (${o.channel}/${o.kind}) ${o.summary} — conf ${o.confidence}`).join("\n");
}

function citeFor(agent, observations) {
  // Each agent is "entitled" to a subset of the pool — this models genuine perspective.
  const map = {
    PATTERN_SEEKER: observations.map(o => o.id),
    ROOT_CAUSE_TRACER: observations.map(o => o.id),
    STATISTICIAN: observations.filter(o => ["stats", "anomaly", "time"].includes(o.channel)).map(o => o.id),
    SYMBOLIC_AUDIT: observations.filter(o => ["structure", "anomaly"].includes(o.channel)).map(o => o.id),
    MEMORY: observations.filter(o => ["stats", "anomaly", "text"].includes(o.channel)).map(o => o.id),
    DEVIL_ADVOCATE: observations.filter(o => ["text", "anomaly", "time"].includes(o.channel)).map(o => o.id),
  };
  return map[agent] ?? [];
}

/**
 * Run the full committee.
 * @param {import('../types').Case} c
 * @param {import('../types').Observation[]} observations
 * @param {{rounds?: number}} opts
 * @returns {Promise<import('../types').Verdict & {readings: import('../types').AgentReading[]}>}
 */
export async function deliberate(c, observations, opts = {}) {
  const rounds = opts.rounds ?? 2;
  const ctx = digest(observations);
  const ids = observations.map(o => o.id);
  const transcript = [];
  const readings = [];
  const llmOn = llmAvailable();

  // ---- round 0: independent readings --------------------------------------
  transcript.push({ speaker: "CHAIR", round: 0, kind: "note", text: "Committee convenes. Each member states an independent reading; no cross-talk yet." });

  if (llmOn) {
    const llmReadings = await Promise.all([
      patternSeekerAgent(observations, ctx, ids),
      rootCauseTracerAgent(observations, ctx, ids),
    ]);
    for (const r of llmReadings) readings.push(r);
  }
  readings.push(...deterministicAgents(observations));

  for (const r of readings) {
    transcript.push({ speaker: r.agent, round: 0, kind: "reading", text: `[${r.stance}] ${r.claim} (strength ${r.strength.toFixed(2)}) — ${r.reasoning}`, cites: r.evidence });
  }

  // ---- critique rounds: each agent reacts to the readings of others ------
  const roster = llmOn ? AGENT_ORDER : AGENT_ORDER.filter(a => a !== "PATTERN_SEEKER" && a !== "ROOT_CAUSE_TRACER");
  for (let round = 1; round <= rounds; round++) {
    const others = readings.filter(r => r.stance !== "abstain").slice(0, 6);
    const challenge = others.filter(r => r.stance === "challenge").length;
    for (const agent of roster) {
      if (agent === "DEVIL_ADVOCATE") {
        // devil re-argues; deterministic recompute with more evidence
        const r = deterministicAgents(observations).find(x => x.agent === "DEVIL_ADVOCATE");
        transcript.push({ speaker: agent, round, kind: "critique", text: r.reasoning, cites: r.evidence });
        continue;
      }
      const my = readings.find(x => x.agent === agent);
      const target = others.find(o => o.agent !== agent && o.stance !== my.stance) ?? others[0];
      const note = !target ? `${my.stance} unchanged; no dissenting view to engage.`
        : `Engaging ${target.agent}: their stance is '${target.stance}'. I ${target.stance === "support" ? "probe the evidence load — " + my.evidence.join(", ") : "note the dissent and hold " + my.stance}. ${target.claim}`;
      transcript.push({ speaker: agent, round, kind: "critique", text: note, cites: [...(my.evidence ?? []), ...target.evidence] });
    }
    const net = readings.filter(r => r.stance === "support").length - readings.filter(r => r.stance === "challenge").length;
    transcript.push({ speaker: "CHAIR", round, kind: "note", text: `Round ${round} complete. Net committee lean: ${net >= 0 ? "support" : "challenge"} (${net} net across ${readings.length} members). ${challenge > 0 ? `${challenge} active dissent(s) on record.` : "No active dissent."}` });
  }

  // ---- final: chair synthesis + counterfactuals + calibrated vote ---------
  const chair = llmOn
    ? await chairAgent(transcript.map(t => `[${t.round}][${t.speaker}] ${t.text}`).join("\n"), readings, ctx, ids)
    : fallbackChair(readings);
  transcript.push({ speaker: "CHAIR", round: rounds + 1, kind: "motion", text: chair.motion, cites: ids });
  transcript.push({ speaker: "CHAIR", round: rounds + 1, kind: "vote", text: `Final votes: ${JSON.stringify(chair.votes)} — calibrated confidence ${chair.calibratedConfidence}` });

  // ---- self-audit: the committee does NOT take its own conclusion at face value.
  // Run the audit specs (execution checks, world-model constraints, possibility
  // distributions, stress tests) and let the results gate the final confidence.
  const audits = runSelfAudits(c, readings);
  for (const a of audits) {
    transcript.push({ speaker: "SELF_AUDIT", round: rounds + 2, kind: "note", text: `[${a.passed ? "PASS" : "FAIL"}] ${a.claim} — ${a.findings.join(" | ")}`, cites: ids });
  }
  const auditAllPass = audits.every(a => a.passed);
  const avgAuditConf = audits.length ? audits.reduce((x, a) => x + a.confidence, 0) / audits.length : 1;
  // the final confidence is the *weaker* of the chair's confidence and the audit gate
  const gatedConfidence = Math.min(chair.calibratedConfidence, auditAllPass ? avgAuditConf : avgAuditConf * 0.5);

  // ---- build verdict with provenance -------------------------------------
  const provenance = buildProvenance(readings, observations);
  const verdict = {
    decision: chair.motion,
    narrative: buildNarrative(readings, chair, transcript),
    calibratedConfidence: +gatedConfidence.toFixed(2),
    provenance,
    counterfactuals: chair.counterfactuals ?? {},
    transcript,
    readings,
    audits,
    _chair: chair,
    _auditGated: !auditAllPass || gatedConfidence < chair.calibratedConfidence,
  };
  return verdict;
}

/**
 * Build the default audit spec set for the case and run it.
 * @param {import('../types').Case} c
 * @param {import('../types').AgentReading[]} readings
 */
function runSelfAudits(c, readings) {
  const s = c.payload.series ?? {};
  const last = (arr) => arr[arr.length - 1];
  const first = (arr) => arr[0];
  const delta = (k) => (s[k]?.length ? last(s[k]) - first(s[k]) : 0);
  const specs = sensorAuditSpecs({
    temp: last(s.temp) ?? 60,
    pressure: last(s.pressure) ?? 100,
    flow: last(s.flow) ?? 50,
  });
  return specs.map(sp => selfAudit({ ...sp, claim: sp.claim }));
}

/** Deterministic chair used when the LLM branch is off (offline or no key). */
function fallbackChair(readings) {
  const support = readings.filter(r => r.stance === "support").length;
  const chal = readings.filter(r => r.stance === "challenge").length;
  const conf = Math.max(0.35, Math.min(0.92, 0.5 + (support - chal) * 0.08 - (readings.find(r => r.agent === "DEVIL_ADVOCATE")?.strength ?? 0) * 0.25));
  const top = [...readings].sort((a, b) => b.strength - a.strength)[0];
  return {
    motion: `Chair (offline fallback): net stance ${support} support / ${chal} challenge. Decision: ${support >= chal ? "treat the leading mechanism (" + top.claim + ") as confirmed and open a targeted intervention" : "hold; the benign/noise hypothesis has not been ruled out"}.`,
    calibratedConfidence: +conf.toFixed(2),
    counterfactuals: {
      if_signal_flatened: "decision weakens materially — the anomaly is load-bearing",
      if_pressure_dropped: "decision shifts toward an upstream supply hypothesis",
      if_vibration_removed: "thermal/mechanical hypothesis loses support",
    },
    votes: Object.fromEntries(readings.map(r => [r.agent, r.stance])),
    _offline: true,
  };
}

function buildProvenance(readings, observations) {
  const byClaim = {};
  for (const r of readings) {
    const key = r.claim;
    byClaim[key] = byClaim[key] ?? { claim: key, evidence: new Set(), agents: new Set(), support: 0, n: 0 };
    for (const id of r.evidence ?? []) byClaim[key].evidence.add(id);
    byClaim[key].agents.add(r.agent);
    byClaim[key].support += r.stance === "support" ? r.strength : r.stance === "challenge" ? -r.strength : 0;
    byClaim[key].n += 1;
  }
  const out = Object.values(byClaim).map(p => ({
    claim: p.claim,
    evidence: [...p.evidence],
    agents: [...p.agents],
    support: +((p.support / p.n) * 100).toFixed(1) / 100,
  }));
  return out.sort((a, b) => b.support - a.support).slice(0, 12);
}

function buildNarrative(readings, chair, transcript) {
  const top = [...readings].sort((a, b) => b.strength - a.strength)[0];
  const dissent = readings.filter(r => r.stance === "challenge");
  const parts = [];
  parts.push(`The committee converged on: ${top.claim}`);
  parts.push(`Key reasoning (strongest member ${top.agent}): ${top.reasoning}`);
  if (dissent.length) parts.push(`Dissent on record from ${dissent.map(d => d.agent).join(", ")}. Their counterfactual: ${dissent[0].counterfactual}`);
  parts.push(`Calibrated confidence: ${chair.calibratedConfidence}. Chair's counterfactual map: ${JSON.stringify(chair.counterfactuals ?? {})}`);
  parts.push(`The decision is load-bearing on: ${transcript.filter(t => t.kind === "vote").map(t => t.text).join(" | ")}`);
  return parts.join("\n\n");
}

export { AGENT_ORDER };
