// Senate — expert knowledge module: population dynamics (biology/ecology).
// The "Aristotle" of the biosphere: reason from the *model* (logistic growth,
// carrying capacity, predator-prey), not just a number. Expert signature:
// "here's the equilibrium, and here's what would shift it."

/**
 * Logistic growth: dN/dt = r·N·(1 − N/K).
 * Expert reasoning: there is a stable equilibrium at K (carrying capacity);
 * the population always relaxes toward it. Counterfactuals: r (growth rate),
 * K (resources), a catastrophe (instant N drop), a new predator.
 *
 * @param {object} s
 * @param {number} s.N0 — initial population
 * @param {number} s.r — intrinsic growth rate (1/yr)
 * @param {number} s.K — carrying capacity
 * @param {number} [s.t=10] — years to simulate
 * @param {number} [s.predatorRate=0] — constant predation mortality (1/yr)
 */
export function simulatePopulation(s) {
  const N0 = s.N0 ?? 100;
  const r = s.r ?? 0.5;
  const K = s.K ?? 1000;
  const t = s.t ?? 10;
  const pred = s.predatorRate ?? 0;

  // Ground state: the model and its equilibria
  // dN/dt = r N (1 − N/K) − pred·N = N·(r(1−N/K) − pred)
  // Equilibrium (besides N=0): N* = K·(1 − pred/r)  [if pred < r]
  const Nstar = pred < r ? K * (1 - pred / r) : 0;
  const groundState = {
    model: "Logistic growth with constant predation: dN/dt = r·N·(1−N/K) − pred·N",
    equilibria: `N* = ${Nstar.toFixed(1)} (stable if pred < r, else extinction)`,
    regime: pred >= r ? "predation exceeds intrinsic growth → population declines to 0" : "stable coexistence at N*",
  };

  // Integrate (Euler, dt=0.01)
  const dt = 0.01;
  let N = N0;
  const traj = [[0, N]];
  for (let i = 1; i <= Math.round(t / dt); i++) {
    const dNdt = r * N * (1 - N / K) - pred * N;
    N += dNdt * dt;
    traj.push([i * dt, N]);
  }
  const Nend = traj[traj.length - 1][1];
  const crossedK = traj.some((p) => p[1] > K);

  // Counterfactuals
  const counterfactuals = [];
  counterfactuals.push(
    pred > 0
      ? `Predation pred=${pred}: lowers the equilibrium to N*=${Nstar.toFixed(1)} (from ${K}). If pred ≥ r (${r}), the population CANNOT sustain itself → extinction. This is the 'what would change it' parameter.`
      : `No predation: the population relaxes to carrying capacity K=${K}. Any new predator (pred>0) would push N* down.`
  );
  counterfactuals.push(
    `Resources (K): if habitat doubled to K=${2 * K}, N* would shift up; if it halved, N* drops to ${ (pred < r ? K*0.5*(1-pred/r) : 0).toFixed(1) }. Carrying capacity is the lever experts watch.`
  );
  counterfactuals.push(
    `Catastrophe: an instantaneous 80% die-off (N→0.2·N) is absorbed by the logistic model because r·N is still positive below K — the population rebounds toward N*. This is why N* is 'stable'.`
  );

  return {
    groundState,
    result: { N0, Nend: +Nend.toFixed(3), Nstar: +Nstar.toFixed(3), years: t, overshootK: crossedK },
    counterfactuals,
    evidence: [
      `N0=${N0}, r=${r}, K=${K}, pred=${pred}, simulate ${t} yr`,
      `equilibrium N* = K(1 − pred/r) = ${Nstar.toFixed(1)}`,
      `after ${t} yr: N = ${Nend.toFixed(3)} ${Math.abs(Nend - Nstar) < K * 0.05 ? "(≈ N*, converged)" : "(still relaxing)"}`,
    ],
  };
}

export function answer(s) {
  const r = simulatePopulation(s);
  const L = [];
  L.push("Ground state (the model & its equilibria):");
  L.push(`  • ${r.groundState.model}`);
  L.push(`  • ${r.groundState.equilibria} — ${r.groundState.regime}`);
  L.push("");
  L.push("What happens (the evidence):");
  r.evidence.forEach((e) => L.push("  • " + e));
  L.push("");
  L.push(`RESULT: population → ${r.result.Nend} after ${r.result.years} yr (equilibrium N* = ${r.result.Nstar}).`);
  L.push("");
  L.push("What would shift it (the expert's signature):");
  r.counterfactuals.forEach((c) => L.push("  • " + c));
  return L.join("\n");
}
