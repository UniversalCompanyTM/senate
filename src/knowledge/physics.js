// Senate — expert knowledge module: classical mechanics (Newtonian).
//
// The user's critique, verbatim: "AI thinks the world is fantasy... it has forces
// like gravity, pressure, motion." This module makes the world *real*: it
// integrates motion under Newton's laws and reports the physically-grounded
// outcome, not a guess. It simulates free-fall + collision under conservation
// of energy & momentum — the "forces like gravity" you named.

const G = 9.81; // m/s^2

/**
 * Simulate an idealized free-fall + inelastic-ish collision.
 * Expert reasoning: energy conserved (mgh -> 1/2 m v^2), momentum conserved in
 * the collision. The *counterfactual* is what changes it: drag, restitution.
 *
 * @param {object} s
 * @param {number} s.mass — kg (falling body)
 * @param {number} s.height — m (drop height)
 * @param {number} [s.dragCoeff=0] — linear drag coefficient (N·s/m)
 * @param {number} [s.restitution=0.5] — coefficient of restitution (0=plastic,1=elastic)
 * @returns {{groundState:object, result:object, counterfactuals:string[], evidence:string[]}}
 */
export function simulateDrop(s) {
  const mass = s.mass ?? 1;
  const height = s.height ?? 10;
  const drag = s.dragCoeff ?? 0;
  const rest = s.restitution ?? 0.5;

  // Ground state: what the system obeys
  const groundState = {
    law: "Newton's 2nd law m·a = F_gravity − F_drag, with F_gravity = m·g",
    energy: drag === 0 ? "conserved (m·g·h = ½·m·v²)" : "dissipated into heat via drag",
    momentum: "conserved in the collision (internal forces only)",
    g: G,
  };

  // Compute: impact velocity (no drag: v = sqrt(2gh); with linear drag: v_t terminal-ish)
  let vImpact;
  if (drag === 0) {
    vImpact = Math.sqrt(2 * G * height);
  } else {
    // linear drag terminal velocity v_t = mg/k; falling from rest:
    // v = v_t * tanh(g·t/v_t) and h = v_t·t − (v_t²/g)·ln(cosh(g·t/v_t))
    // solve t numerically, then v
    const vt = (mass * G) / drag;
    let lo = 0, hi = 1000;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      const hMid = vt * mid - (vt * vt / G) * Math.log(Math.cosh((G * mid) / vt));
      if (hMid < height) lo = mid; else hi = mid;
    }
    const t = (lo + hi) / 2;
    vImpact = vt * Math.tanh((G * t) / vt);
  }
  const vBounce = rest * vImpact; // restitution
  const reHeight = Math.max(0, (vBounce ** 2) / (2 * G));

  // Counterfactuals: what changes it
  const counterfactuals = [];
  counterfactuals.push(
    `Restitution ${rest}: ${rest === 1 ? "elastic — the ball returns to full height" : rest === 0 ? "perfectly inelastic — no bounce, energy lost to deformation/heat" : `partial — rebound height ≈ ${reHeight.toFixed(2)} m`}. This is THE parameter that 'alters the reaction' of the collision.`
  );
  if (drag > 0) {
    counterfactuals.push(
      `Linear drag k=${drag}: terminal velocity v_t = m·g/k = ${((mass * G) / drag).toFixed(2)} m/s; the body never exceeds this, and impact speed is capped. No drag → free-fall v = √(2gh) = ${Math.sqrt(2 * G * height).toFixed(2)} m/s.`
    );
  } else {
    counterfactuals.push(
      `No drag assumed: impact speed v = √(2gh) = ${vImpact.toFixed(3)} m/s. If air drag were present, this would be LOWER (energy dissipated), so the true speed is ≤ this.`
    );
  }
  counterfactuals.push(
    `Gravity: if this were on the Moon (g ≈ 1.62), impact speed would be √(1.62/9.81) ≈ 0.405× the Earth value — ${ (vImpact * 0.405).toFixed(2) } m/s. 'Forces like gravity' are what make the world not fantasy.`
  );

  return {
    groundState,
    result: {
      vImpactMS: +vImpact.toFixed(3),
      vBounceMS: +vBounce.toFixed(3),
      reHeightM: +reHeight.toFixed(3),
      kineticAtImpactJ: +(0.5 * mass * vImpact ** 2).toFixed(3),
    },
    counterfactuals,
    evidence: [
      `m = ${mass} kg, h = ${height} m, g = ${G} m/s², drag = ${drag}, restitution = ${rest}`,
      drag === 0
        ? `v = √(2·g·h) = √(2·${G}·${height}) = ${vImpact.toFixed(3)} m/s`
        : `with linear drag, v_t = m·g/k = ${((mass * G) / drag).toFixed(2)} m/s; impact v = ${vImpact.toFixed(3)} m/s`,
      `KE at impact = ½·m·v² = ${(0.5 * mass * vImpact ** 2).toFixed(3)} J`,
      `rebound v = e·v = ${rest}·${vImpact.toFixed(3)} = ${vBounce.toFixed(3)} m/s → rebound height ${reHeight.toFixed(3)} m`,
    ],
  };
}

export function answer(s) {
  const r = simulateDrop(s);
  const L = [];
  L.push("Ground state (what the world obeys):");
  L.push(`  • ${r.groundState.law}`);
  L.push(`  • Energy: ${r.groundState.energy}; Momentum: ${r.groundState.momentum}; g = ${r.groundState.g}`);
  L.push("");
  L.push("What happens (the evidence):");
  r.evidence.forEach((e) => L.push("  • " + e));
  L.push("");
  L.push(`RESULT: impact at ${r.result.vImpactMS} m/s (KE ${r.result.kineticAtImpactJ} J); bounces back to ${r.result.reHeightM} m.`);
  L.push("");
  L.push("What would change it (the expert's signature):");
  r.counterfactuals.forEach((c) => L.push("  • " + c));
  return L.join("\n");
}

export { G };
