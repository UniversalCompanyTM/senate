// Senate — agentic data-request loop.
// The committee as a *research agent*: given a question, it plans what evidence to
// gather, runs perception + counterfactuals, then *iterates* — requesting more data
// and simulating more "what-ifs" — until it's confident or the budget is spent.
//
// A "request" is not just a free-form fetch: it is a typed *experiment*
// (which channel to re-probe, which perturbation to run, which counterfactual to test).
// This is what makes the agent genuinely *agentic* rather than a static pipeline.

import { perceive } from "../perception/channels.js";
import { deterministicAgents } from "../agents/deterministic.js";
import { llmAvailable, chat } from "../llm.js";
import { counterfactualSuite } from "./counterfactual.js";

let extraObsCounter = 100;
function freshObs(o, prov) {
  extraObsCounter += 1;
  return { id: `obs-${String(extraObsCounter).padStart(4, "0")}`, ...o, provenance: prov ?? "agentic" };
}

const jsonSafe = (raw, fb) => {
  try {
    const t = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    const m = t.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : t);
  } catch { return fb; }
};

/**
 * One experiment the agent can request.
 * @typedef {Object} Request
 * @property {string} kind  — "reprobe" | "counterfactual" | "log-window" | "topology-expand"
 * @property {string} target — which channel / signal / counterfactual key
 * @property {string} why    — one-line rationale
 * @property {(payload:any)=>any} apply? — for reprobe: mutate payload; for counterfactual: a label
 */

/**
 * The planner. LLM when available, heuristic otherwise.
 * @returns {Promise<{requests: Request[], rationale: string, done: boolean, confidence: number}>}
 */
export async function planNext(question, observations, readings, verdict, budget, step) {
  const used = step;
  const remaining = Math.max(0, budget - used);
  const support = readings.filter(r => r.stance === "support").length;
  const chal = readings.filter(r => r.stance === "challenge").length;
  const net = support - chal;
  const devStrength = readings.find(r => r.agent === "DEVIL_ADVOCATE")?.strength ?? 0;

  if (llmAvailable()) {
    const sys = "You are the research planner for a diagnostic committee. Given the current evidence, decide: is the decision confident enough to stop (done=true), or which *next experiment* would most reduce uncertainty? Respond ONLY with JSON: {\"done\":true|false,\"confidence\":0.0,\"rationale\":\"one line\",\"requests\":[{\"kind\":\"reprobe|counterfactual|log-window|topology-expand\",\"target\":\"...\",\"why\":\"...\"}]}. Choose at most 2 requests.";
    const user = `QUESTION: ${question}\nSTEP ${used}/${budget} (remaining ${remaining})\nOBSERVATIONS:\n${observations.map(o => `[${o.id}] ${o.summary}`).join("\n")}\nCURRENT READINGS:\n${JSON.stringify(readings.map(r => ({ agent: r.agent, stance: r.stance, strength: r.strength, claim: r.claim })), null, 2)}\nCURRENT DECISION: ${verdict.decision}\nNET STANCE: ${net}. Devil strength: ${devStrength.toFixed(2)}.`;
    try {
      const raw = await chat({ system: sys, user, temperature: 0.2, maxTokens: 600 });
      const p = jsonSafe(raw, { done: remaining === 0, confidence: 0.5, rationale: "planner fallback", requests: [] });
      p.requests = (p.requests ?? []).slice(0, 2);
      p.done = Boolean(p.done) || remaining === 0;
      // safety net: never loop past the budget
      if (used >= budget) p.done = true;
      return p;
    } catch (e) {
      return { done: remaining === 0, confidence: verdict.calibratedConfidence, rationale: `planner error (${e.message}); using heuristic`, requests: heuristicRequests(net, devStrength, remaining) };
    }
  }

  // heuristic planner
  const heur = heuristicRequests(net, devStrength, remaining);
  const done = (net >= 2 && devStrength < 0.55 && used >= 2) || remaining === 0 || used >= budget;
  return { done, confidence: Math.min(0.95, 0.5 + net * 0.08 - devStrength * 0.2), rationale: `heuristic: net=${net}, devil=${devStrength.toFixed(2)}, step=${used}/${budget}`, requests: done ? [] : heur };
}

function heuristicRequests(net, devStrength, remaining) {
  if (remaining === 0) return [];
  const out = [];
  if (devStrength > 0.5) out.push({ kind: "log-window", target: "operator-actions", why: "devil's-advocate is strong; fetch operator-action window to test the benign/noise case" });
  if (net <= 1) out.push({ kind: "counterfactual", target: "if_vibration_removed", why: "net stance weak; test whether removing vibration breaks the mechanical hypothesis" });
  if (out.length === 0) out.push({ kind: "topology-expand", target: "pump", why: "expand the causal neighborhood around the suspected root node" });
  return out;
}

/**
 * Execute a requested experiment against the case.
 * @param {import('../types').Case} c
 * @param {Request} req
 * @returns {Promise<{observation?: import('../types').Observation, counterfactual?: object, logNote?: string}>}
 */
export async function executeRequest(c, req, observations) {
  const obs = [...observations];
  switch (req.kind) {
    case "reprobe": {
      // re-run a targeted lens over the payload; emit a fresh observation
      const s = pickSeries(c.payload, req.target);
      const vals = Array.isArray(s) ? s : [];
      const m = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      const sd = Math.sqrt(vals.length ? vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length : 0) || 1;
      const last = vals[vals.length - 1];
      const z = last !== undefined ? (last - m) / sd : 0;
      return {
        observation: freshObs({ channel: "reprobe", kind: "scalar", summary: `re-probe '${req.target}': terminal z=${z.toFixed(2)} (mean ${m.toFixed(2)}, sd ${sd.toFixed(2)})`, value: { signal: req.target, z: +z.toFixed(2), mean: m, sd }, confidence: 0.85 }, `reprobe:${req.target}`),
        note: `re-probed ${req.target}`,
      };
    }
    case "counterfactual": {
      const suite = counterfactualSuite(c);
      const t = (req.target ?? "").toLowerCase();
      const hit = t.includes("vibration") ? suite.find(s => s.label.includes("vibration"))
        : t.includes("pressure") ? suite.find(s => s.label.includes("pressure"))
        : t.includes("temp") ? suite.find(s => s.label.includes("temp"))
        : suite[0];
      return { counterfactual: hit, note: `simulated '${hit.label}'` };
    }
    case "log-window": {
      const logs = c.payload.logs ?? [];
      const operator = logs.filter(l => /\b(operator|action|manual|reset|override)\b/i.test(l.msg));
      return { logNote: operator.length ? `found ${operator.length} operator-action log lines: ${operator.map(l => l.msg).join("; ")}` : "no operator-action log lines in the window — the benign/noise case has fewer counter-evidences", note: "log-window scan" };
    }
    case "topology-expand": {
      const g = c.payload.graph;
      const nbr = g ? g.edges.filter(e => e.from === req.target || e.to === req.target) : [];
      return { note: `topology around '${req.target}': ${nbr.length} edges — ${nbr.map(e => `${e.from}→${e.to}`).join(", ") || "isolated"}`, observation: null };
    }
    default:
      return { note: "unknown request kind" };
  }
}

function pickSeries(payload, target) {
  const s = payload.series ?? {};
  if (s[target]) return s[target];
  return s;
}

/**
 * The full agentic loop.
 * @param {string} question
 * @param {import('../types').Case} c
 * @param {{budget?: number, rounds?: number}} opts
 */
export async function agenticDiagnose(question, c, opts = {}) {
  const budget = opts.budget ?? 4;
  const rounds = opts.rounds ?? 2;
  const trace = [];
  let observations = perceive(c);
  let readings = deterministicAgents(observations);
  let verdict = { decision: "(pending committee)", calibratedConfidence: 0.5, counterfactuals: {}, transcript: [] };

  for (let step = 1; step <= budget; step++) {
    const plan = await planNext(question, observations, readings, verdict, budget, step);
    trace.push({ step, plan });
    if (plan.done || plan.requests.length === 0) break;

    for (const req of plan.requests) {
      const res = await executeRequest(c, req, observations);
      trace.push({ step, request: req, result: res });
      if (res.observation) observations = [...observations, res.observation];
      if (res.logNote) readings = readings.map(r => r.agent === "DEVIL_ADVOCATE" ? { ...r, strength: Math.max(0.1, r.strength - 0.15), claim: `${r.claim} [log-window: ${res.logNote}]` } : r);
    }
  }

  // final committee decision on the *augmented* observation pool
  const { deliberate } = await import("./deliberate.js");
  verdict = await deliberate(c, observations, { rounds });
  verdict.agentTrace = trace;
  verdict._observations = observations;
  return verdict;
}
