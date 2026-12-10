// Senate — LLM agents.
// The two "pattern-seeker" members of the committee that actually use a language model.
// They reason over the observation pool and return AgentReadings.
// Each agent has a *different prompt persona* on purpose — the committee only works
// if its members genuinely see the data differently.

import { llmAvailable, chat, cfg } from "../llm.js";

function jsonSafe(raw, fallback) {
  try {
    const t = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    const m = t.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : t);
  } catch { return fallback; }
}

function readingSchema(agent, fallbackClaim) {
  return {
    stance: "support",
    claim: fallbackClaim,
    evidence: [],
    strength: 0.5,
    reasoning: "model unavailable or unparseable; using fallback",
    counterfactual: "no counterfactual produced",
  };
}

async function llmReading(agent, persona, fallbackClaim, contextBlock, evidenceIds) {
  const sys = `${persona}\nYou are one member of a diagnostic committee. Respond ONLY with JSON matching:\n{"stance":"support|challenge|abstain","claim":"one-sentence strongest conclusion","evidence":["obs-id",...],"strength":0.0,"reasoning":"2-4 sentences of how you reached it","counterfactual":"if X, I would say Y"}. Cite only evidence ids from the provided list.`;
  const user = `OBSERVATION POOL:\n${contextBlock}\n\nALLOWED EVIDENCE IDS: ${evidenceIds.join(", ") || "(none)"}\n\nProduce your reading now.`;
  if (!llmAvailable()) {
    const r = jsonSafe("", readingSchema(agent, fallbackClaim));
    return { agent, ...r, evidence: r.evidence?.filter(id => evidenceIds.includes(id)) ?? [] };
  }
  try {
    const raw = await chat({ system: sys, user, temperature: 0.4, maxTokens: 600 });
    const r = jsonSafe(raw, readingSchema(agent, fallbackClaim));
    return { agent, ...r, evidence: (r.evidence ?? []).filter(id => evidenceIds.includes(id)) };
  } catch (e) {
    const r = readingSchema(agent, fallbackClaim);
    return { agent, ...r, evidence: [], reasoning: `${r.reasoning} (model error: ${e.message})` };
  }
}

/**
 * The "generalist pattern-seeker": free to look at everything.
 */
export async function patternSeekerAgent(observations, contextBlock, evidenceIds) {
  return llmReading(
    "PATTERN_SEEKER",
    "You are a generalist pattern-seeker. You look at the whole observation pool and search for the single most consequential pattern, even a cross-modal one. You are constructive, not contrarian.",
    "Cross-modal pattern: the anomaly is real and the leading mechanism candidate is consistent across at least two independent channels.",
    contextBlock, evidenceIds
  );
}

/**
 * The "root-cause tracer": follows the data backwards toward the earliest, cheapest
 * point that could explain the downstream symptoms.
 */
export async function rootCauseTracerAgent(observations, contextBlock, evidenceIds) {
  return llmReading(
    "ROOT_CAUSE_TRACER",
    "You are a root-cause tracer. You work backward from symptoms to the earliest node in the causal chain that plausibly explains them. You prefer the shallowest, cheapest, most testable cause. You distrust 'the system is just noisy' as an answer.",
    "The most testable root cause is an upstream node whose perturbation would produce the observed downstream signature with minimal moving parts.",
    contextBlock, evidenceIds
  );
}

/**
 * The CHAIR: synthesizes the full transcript into a motion + calibrated vote.
 */
export async function chairAgent(transcript, readings, contextBlock, evidenceIds) {
  const sys = "You are the CHAIR of a diagnostic committee. Synthesize the transcript and readings into a final motion. Respond ONLY with JSON: {\"motion\":\"one-paragraph decision + confidence\",\"calibratedConfidence\":0.0,\"counterfactuals\":{\"if_signal_flatened\":\"...\",\"if_pressure_dropped\":\"...\",\"if_vibration_removed\":\"...\"},\"votes\":{\"PATTERN_SEEKER\":\"support|challenge|abstain\",\"ROOT_CAUSE_TRACER\":\"...\",\"STATISTICIAN\":\"...\",\"SYMBOLIC_AUDIT\":\"...\",\"MEMORY\":\"...\",\"DEVIL_ADVOCATE\":\"...\"}}.";
  const user = `CONTEXT:\n${contextBlock}\n\nREADINGS:\n${JSON.stringify(readings, null, 2)}\n\nTRANSCRIPT:\n${transcript}\n\nDeliver the chair's synthesis now.`;
  if (!llmAvailable()) {
    // Fallback chair: deterministic majority + devil's-advocate discount.
    const support = readings.filter(r => r.stance === "support").length;
    const chal = readings.filter(r => r.stance === "challenge").length;
    const conf = Math.max(0.35, Math.min(0.92, 0.5 + (support - chal) * 0.08 - (readings.find(r => r.agent === "DEVIL_ADVOCATE")?.strength ?? 0) * 0.25));
    return {
      motion: `Chair (offline fallback): the committee's net stance is ${support} support / ${chal} challenge. Decision: ${support >= chal ? "treat the leading mechanism as the confirmed root cause and open a targeted intervention" : "hold; the benign/noise hypothesis has not been ruled out"}.`,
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
  try {
    const raw = await chat({ system: sys, user, temperature: 0.2, maxTokens: 900 });
    const parsed = jsonSafe(raw, { motion: "chair model unparseable", calibratedConfidence: 0.5, counterfactuals: {}, votes: {} });
    return { ...parsed, votes: parsed.votes ?? {} };
  } catch (e) {
    return {
      motion: `Chair: model error (${e.message}); no synthesis. Committee raw stances: ${readings.map(r => `${r.agent}=${r.stance}`).join(", ")}.`,
      calibratedConfidence: 0.4,
      counterfactuals: {},
      votes: Object.fromEntries(readings.map(r => [r.agent, r.stance])),
      _offline: true,
    };
  }
}

export { cfg };
