// Senate — shared type definitions (JSDoc, no build step).

/**
 * The raw, heterogeneous input that the perception layer ingests.
 * A "case" is everything the world hands us: signals, text, structure, time.
 * @typedef {Object} Case
 * @property {string} id
 * @property {string} label
 * @property {Record<string, any>} payload — untyped, any modality mix
 */

/**
 * A single observation extracted from a case by a perception channel.
 * Observations are the atoms of evidence. Everything downstream is cited back to one.
 * @typedef {Object} Observation
 * @property {string} id            — stable id, e.g. "obs-0001"
 * @property {string} channel       — which perception channel produced it
 * @property {string} kind          — coarse type: "scalar" | "series" | "text" | "graph" | "event"
 * @property {string} summary       — one-line human-readable digest
 * @property {any} value           — structured value
 * @property {number} confidence   — 0..1, how trustworthy this channel thinks it is
 * @property {string} provenance  — pointer into Case.payload
 */

/**
 * An agent's private "read" on the case. This is what the agent saw and how it
 * interpreted it, before the committee speaks.
 * @typedef {Object} AgentReading
 * @property {string} agent        — agent key
 * @property {string} stance      — "support" | "challenge" | "abstain"
 * @property {string} claim       — the single most important thing the agent believes
 * @property {string[]} evidence — observation ids that back the claim
 * @property {number} strength    — 0..1 self-reported conviction
 * @property {string} reasoning   — free text: how the agent got here
 * @property {string} counterfactual — "if X were different, I would say Y"
 */

/**
 * A single utterance in the deliberation log.
 * @typedef {Object} Utterance
 * @property {string} speaker      — agent key or "CHAIR"
 * @property {number} round
 * @property {string} kind        — "reading" | "critique" | "revision" | "motion" | "vote" | "note"
 * @property {string} text
 * @property {string[]} cites     — observation ids cited in this utterance
 */

/**
 * A provenance record: one claim in the final report, bound to its evidence trail.
 * @typedef {Object} Provenance
 * @property {string} claim
 * @property {string[]} evidence — observation ids
 * @property {string[]} agents   — which agents made this claim
 * @property {number} support     — 0..1 committee backing
 */

/**
 * The terminal deliverable.
 * @typedef {Object} Verdict
 * @property {string} decision
 * @property {string} narrative
 * @property {number} calibratedConfidence — 0..1
 * @property {Provenance[]} provenance
 * @property {Object} counterfactuals — sensitivity of the decision to input perturbations
 * @property {Utterance[]} transcript
 */

export {};
