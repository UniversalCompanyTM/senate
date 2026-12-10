// Senate — expert simulation engine.
//
// Ties the knowledge modules to SENATE's world-model. Given a user question in a
// domain, it (1) finds the expert module, (2) simulates the domain (ground state,
// result, counterfactuals, evidence), and (3) returns the expert narrative.
//
// This is the "AI that responds like an expert, not a mere of them" deliverable:
// it reasons FROM THE WORLD FORWARD — establishes the ground state first, then
// computes, then says what would change it.

import DOMAINS, { getDomain, listDomains } from "./knowledge/index.js";

/**
 * Detect which knowledge domain a question is about.
 * (Naive keyword routing — the real system would use the LLM planner.)
 * @param {string} question
 * @returns {string|null}
 */
export function detectDomain(question) {
  const q = question.toLowerCase();
  const routes = [
    ["chemistry", ["titration", "edta", "complexometric", "molar", "aliquot", "back-titrated", "pH", "mg2+", "zn2+", "calmagite", "molarity", "concentration"]],
    ["physics", ["velocity", "acceleration", "force", "energy", "newton", "free-fall", "collision", "momentum", "gravitational"]],
    ["biology", ["population", "growth", "enzyme", "kinase", "dna", "protein", "ecology", "logistic"]],
    ["math", ["prove", "integral", "derivative", "limit", "series", "eigen", "differential equation"]],
  ];
  for (const [key, kws] of routes) if (kws.some(k => q.includes(k))) return key;
  return null;
}

/**
 * Run an expert simulation.
 * @param {string} question — the user's question (free text)
 * @param {object} input   — the concrete scenario / numbers (e.g. the titration)
 * @param {string} [domain] — force a domain, or auto-detect
 * @returns {{domain:string|null, answer:string, simulation?:object, available:object}}
 */
export function expertSimulate(question, input, domain) {
  const d = domain ?? detectDomain(question);
  if (!d || !DOMAINS[d]) {
    return {
      domain: d,
      answer: `No expert module registered for '${d ?? "detected domain"}'. Available: ${Object.values(listDomains()).map(v => v.name).join(", ")}.`,
      available: listDomains(),
    };
  }
  const mod = getDomain(d);
  const simulation = mod.simulate ? mod.simulate(input) : null;
  const answer = mod.answer ? mod.answer(input) : (simulation ? JSON.stringify(simulation, null, 2) : "module has no answer()");
  return { domain: d, name: mod.name, answer, simulation, available: listDomains() };
}

export { DOMAINS, getDomain, listDomains };
