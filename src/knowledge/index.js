// Senate — knowledge registry.
// The "library of experts." Each domain module exposes a normalized interface:
//   - name
//   - simulate(input) -> { groundState, result, counterfactuals, evidence }
//   - answer(input)   -> a narrative the expert would actually say
//
// New domains (history, geography, business, technology, ...) register here and
// the rest of SENATE treats them uniformly: perceive -> deliberate -> simulate
// the domain -> audit -> report. The *reasoning criteria* are domain-agnostic
// (see the generic engine in src/expertEngine.js); these modules are just
// physics-grounded plug-ins of those criteria.

import * as chemistry from "./chemistry.js";
import * as physics from "./physics.js";
import * as biology from "./biology.js";
import * as math from "./math.js";

function normalize(name, mod, { sim, ans }) {
  return {
    name,
    simulate: sim,
    answer: ans ?? ((input) => JSON.stringify(sim(input), null, 2)),
    _mod: mod,
  };
}

const DOMAINS = {
  chemistry: normalize("Complexometric (EDTA) Titrations", chemistry, {
    sim: chemistry.simulateBackTitration,
    ans: chemistry.expertAnswer,
  }),
  physics: normalize("Classical Mechanics (Newtonian)", physics, {
    sim: physics.simulateDrop,
    ans: physics.answer,
  }),
  biology: normalize("Population Dynamics (Logistic)", biology, {
    sim: biology.simulatePopulation,
    ans: biology.answer,
  }),
  math: normalize("Analysis / Calculus (Taylor series)", math, {
    sim: math.analyze,
    ans: math.answer,
  }),
};

export function listDomains() {
  return Object.fromEntries(Object.entries(DOMAINS).map(([k, d]) => [k, { name: d.name }]));
}

export function getDomain(key) {
  const d = DOMAINS[key];
  if (!d) throw new Error(`no knowledge module for '${key}'; available: ${Object.keys(DOMAINS).join(", ")}`);
  return d;
}

export default DOMAINS;
