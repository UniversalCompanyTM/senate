// Senate — world-model & simulation layer.
//
// The critique this answers: AI systems are weak at simulation — they write
// and edit code without ever *running* it to see the consequences, and they
// generate media without a feel for physical realism (gravity, pressure,
// motion, how voices actually work). A "world model" is the antidote: a
// compact physics + plausibility engine that (a) checks any candidate
// conclusion or generated artifact for violations of basic physical
// constraints, and (b) explores *possibility branches* with probabilities
// instead of committing to a single guess.

// ---- small numeric utilities ----------------------------------------------
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
function sd(a) {
  const m = mean(a);
  return Math.sqrt(a.length ? a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length : 0);
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * A physical constraint a world must satisfy.
 * @typedef {Object} Constraint
 * @property {string} id
 * @property {string} description
 * @property {(state:object)=>{ok:boolean, margin:number, detail:string}} check
 * @property {string} severity — "hard" (violation is fatal) | "soft"
 */

/**
 * A possibility branch: one candidate world / outcome with a weight.
 * @typedef {Object} Branch
 * @property {string} id
 * @property {string} label
 * @property {number} probability — 0..1
 * @property {object} state
 * @property {string} outcome
 */

/**
 * The world model. Owns constraints + a prior over branches.
 */
export class WorldModel {
  constructor({ constraints = [], prior = {}, gravity = 9.81, pressureScale = 1 } = {}) {
    this.constraints = constraints;
    this.prior = prior; // branchId -> base rate
    this.gravity = gravity;
    this.pressureScale = pressureScale;
  }

  /**
   * Check a single state against every constraint.
   * @returns {Array<{constraint: Constraint, ok: boolean, margin: number, detail: string, severity: string}>}
   */
  checkState(state) {
    return this.constraints.map(c => {
      const r = c.check(state);
      return { constraint: c, ok: r.ok, margin: r.margin, detail: r.detail, severity: c.severity ?? "soft" };
    });
  }

  /**
   * Score a branch: prior probability damped by hard-constraint violations.
   * @param {Branch} b
   */
  scoreBranch(b) {
    const res = this.checkState(b.state ?? {});
    const hardViol = res.filter(r => !r.ok && r.severity === "hard");
    const softViol = res.filter(r => !r.ok && r.severity === "soft");
    const damping = Math.exp(-hardViol.length * 2.0 - softViol.length * 0.5);
    const p = clamp01((this.prior[b.id] ?? 0.5) * damping);
    return { ...b, probability: +p.toFixed(3), violations: res.filter(r => !r.ok) };
  }

  /**
   * Normalize a set of scored branches into a probability distribution.
   * @param {Branch[]} branches
   */
  distribute(branches) {
    const scored = branches.map(b => this.scoreBranch(b));
    const total = scored.reduce((a, b) => a + b.probability, 0) || 1;
    for (const b of scored) b.probability = +(b.probability / total).toFixed(3);
    return scored.sort((a, b) => b.probability - a.probability);
  }

  /**
   * Expected value of a quantity across the distribution (law of large numbers
   * over branches). This is the "process possibilities and probabilities"
   * primitive: instead of one guess, a probability-weighted expectation.
   * @param {Array<Branch & {probability:number}>} branches
   * @param {(b:Branch)=>number} value
   */
  expected(branches, value) {
    const total = branches.reduce((a, b) => a + b.probability, 0) || 1;
    return branches.reduce((a, b) => a + (b.probability / total) * value(b), 0);
  }
}

// ---- default physics constraints for the sensor-domain world -------------
export function sensorConstraints() {
  const C = (id, description, check, severity = "soft") => ({ id, description, check, severity });
  return [
    // Energy: temperature cannot climb with no heat source and flat pressure.
    C("energy-conservation", "temperature rise must be explained by a heat source or flow change",
      (s) => {
        const heat = (s.pressureDelta ?? 0) !== 0 || (s.flowDelta ?? 0) !== 0 || (s.vibrationDelta ?? 0) > 0;
        const tempRise = s.tempDelta ?? 0;
        return { ok: heat || Math.abs(tempRise) < 1, margin: Math.abs(tempRise) - 1, detail: `tempΔ=${tempRise.toFixed(2)} with heat-source evidence=${heat}` };
      }, "hard"),
    // Pressure bounds: pressure stays within a physical band.
    C("pressure-bounds", "pressure within [40,160] arbitrary units",
      (s) => ({ ok: (s.pressure ?? 100) >= 40 && (s.pressure ?? 100) <= 160, margin: 0, detail: `pressure=${s.pressure}` }), "soft"),
    // Temp bounds.
    C("temp-bounds", "temperature within [0,150]",
      (s) => ({ ok: (s.temp ?? 60) >= 0 && (s.temp ?? 60) <= 150, margin: 0, detail: `temp=${s.temp}` }), "soft"),
    // Vibration causality: vibration must not *precede* the heat it explains.
    C("causality-order", "vibration rise must not lag the temperature rise it claims to cause",
      (s) => ({ ok: (s.vibrationLag ?? 0) <= 0 || (s.vibrationDelta ?? 0) > 0, margin: 0, detail: `vibrationLag=${s.vibrationLag ?? 0}` }), "soft"),
  ];
}

// ---- physics sanity checks for *generated* artifacts (media / code) -------
// These are the "AI is bad at realism" checks: cheap, testable invariants
// that a generated image/video/audio/code candidate should satisfy.

export function artifactConstraints(domain = "generic") {
  const C = (id, description, check, severity = "soft") => ({ id, description, check, severity });
  if (domain === "audio") {
    // A "realistic human voice" candidate should have a plausible fundamental
    // frequency and a non-speech-like spectrogram entropy floor.
    return [
      C("f0-range", "fundamental frequency in 70-300 Hz (human voice range)",
        (s) => ({ ok: (s.f0 ?? 150) >= 70 && (s.f0 ?? 150) <= 300, margin: 0, detail: `f0=${s.f0}` }), "hard"),
      C("formant-plausibility", "formants F1/F2 within vocal-tract ranges",
        (s) => ({ ok: (s.f1 ?? 400) >= 150 && (s.f1 ?? 400) <= 1000 && (s.f2 ?? 1000) >= 500, margin: 0, detail: `f1=${s.f1}, f2=${s.f2}` }), "soft"),
      C("syllable-rate", "syllables/sec in 2-8 range (speaking, not TTS-stutter)",
        (s) => ({ ok: (s.sylPerSec ?? 3) >= 2 && (s.sylPerSec ?? 3) <= 8, margin: 0, detail: `sylPerSec=${s.sylPerSec}` }), "soft"),
    ];
  }
  if (domain === "physics") {
    return [
      C("energy-non-creation", "total energy is conserved (within tolerance)",
        (s) => ({ ok: Math.abs((s.energyAfter ?? 0) - (s.energyBefore ?? 0)) <= 0.02, margin: 0, detail: `E: ${s.energyBefore} → ${s.energyAfter}` }), "hard"),
      C("gravity-direction", "free-fall acceleration points -y with magnitude g",
        (s) => ({ ok: (s.gravityY ?? -9.81) < 0 && Math.abs((s.gravityY ?? 9.81) + 9.81) <= 0.5, margin: 0, detail: `gY=${s.gravityY}` }), "soft"),
      C("pressure-positive", "pressure is non-negative",
        (s) => ({ ok: (s.pressure ?? 1) >= 0, margin: 0, detail: `P=${s.pressure}` }), "hard"),
    ];
  }
  if (domain === "code") {
    // A code candidate must satisfy invariants the author *claims* it does.
    return [
      C("invariant-held", "the candidate passes the test suite the author claims it satisfies",
        (s) => ({ ok: s.passesClaimedTests !== false, margin: 0, detail: `passesClaimedTests=${s.passesClaimedTests ?? "unknown"}` }), "hard"),
      C("no-undefined-behavior", "no NaN / undefined / negative counts escape",
        (s) => ({ ok: !s.hasUndefinedBehavior, margin: 0, detail: `undefined=${s.hasUndefinedBehavior}` }), "soft"),
    ];
  }
  // generic
  return [
    C("plausible", "the artifact does not violate an obvious physical invariant",
      (s) => ({ ok: s.violatesInvariant !== true, margin: 0, detail: "" }), "hard"),
  ];
}

/**
 * Build a default world model for a domain.
 * @param {"sensor"|"audio"|"physics"|"code"} domain
 */
export function defaultWorldModel(domain = "sensor") {
  const constraints = domain === "sensor" ? sensorConstraints() : artifactConstraints(domain === "physics" ? "physics" : domain);
  return new WorldModel({ constraints });
}

export { mean, sd, clamp01 };
