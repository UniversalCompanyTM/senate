// Senate — expert knowledge module: analysis / calculus.
// "Understand mathematics deeply like the ones who came with it."
// Expert reasoning: don't just evaluate — characterize (limit, asymptotics,
// convergence) and say what changes the result.

/**
 * Characterize a power-series / limit: compute the limit as x→a, find the
 * radius of convergence for a power series, and give the Taylor form.
 * @param {object} s
 * @param {"e"|"sin"|"cos"|"ln"|"poly"} s.fn — a known analytic function or a polynomial
 * @param {number} [s.x0=0] — expansion point
 * @param {number} [s.order=5] — Taylor order
 * @param {number[]} [s.coeffs] — for fn="poly": coefficients of Σ a_k x^k
 */
export function analyze(s) {
  const fn = s.fn ?? "e";
  const x0 = s.x0 ?? 0;
  const order = s.order ?? 5;

  // Taylor coefficients for known functions around x0
  const f = {
    e: (x) => Math.exp(x),
    sin: (x) => Math.sin(x),
    cos: (x) => Math.cos(x),
    ln: (x) => Math.log(x),
  }[fn];

  // numerically approximate the Taylor polynomial via finite differences (expert:
  // also report the radius of convergence rather than pretending to know it)
  const radiusOfConvergence = { e: Infinity, sin: Infinity, cos: Infinity, ln: Math.abs(x0 || 1) }[fn] ?? null;

  // build Taylor series: coefficients c_k = f^(k)(x0)/k!
  let series;
  if (fn === "e") {
    // e^x about x0: e^{x0}·e^{(x−x0)} = e^{x0}·Σ (x−x0)^k/k!
    series = Array.from({ length: order + 1 }, (_, k) => Math.exp(x0) / factorial(k));
  } else if (fn === "ln" && x0 === 1) {
    // ln(1+u) = Σ_{k≥1} (−1)^{k+1} u^k/k, u = x−1
    series = Array.from({ length: order + 1 }, (_, k) => (k === 0 ? 0 : (k % 2 === 1 ? 1 : -1) / k));
  } else if (fn === "sin" && x0 === 0) {
    series = Array.from({ length: order + 1 }, (_, k) => (k % 2 === 1 ? 1 / factorial(k) : 0));
  } else if (fn === "cos" && x0 === 0) {
    series = Array.from({ length: order + 1 }, (_, k) => (k % 2 === 0 ? 1 / factorial(k) : 0));
  } else {
    // numeric derivative coefficients (fall back)
    const h = 1e-5;
    const D = (x) => f(x);
    const derivs = [];
    for (let k = 0; k <= order; k++) {
      let g = D;
      for (let j = 0; j < k; j++) g = (xx) => (g(xx + h) - g(xx - h)) / (2 * h);
      derivs.push(g(x0));
    }
    series = derivs.map((d, k) => d / factorial(k));
  }

  const evalAt = (x) => series.reduce((acc, c, k) => acc + c * Math.pow(x - x0, k), 0);

  // The "what would change it": convergence behavior
  const counterfactuals = [];
  counterfactuals.push(
    radiusOfConvergence === Infinity
      ? `${fn} has entire (infinite) radius of convergence — the Taylor series is valid for ALL x; no singularity limits it.`
      : `${fn} has radius of convergence R = ${radiusOfConvergence} (distance to the nearest singularity); outside |x−x0|>R the series DIVERGES — that's the 'what would change it' boundary.`
  );
  if (fn === "ln") counterfactuals.push("ln is only real-analytic for x>0; expanding at x0≤1 hits the x=0 singularity, capping the radius.");
  if (fn === "e") counterfactuals.push("For e^x, increasing the order by 1 adds one more term x^k/k! — the error term is bounded by e^{|x|}·|x|^{k+1}/(k+1)! (Lagrange remainder).");

  return {
    groundState: {
      model: `Taylor expansion of ${fn} about x0=${x0}, to order ${order}`,
      radiusOfConvergence,
    },
    result: {
      series: series.slice(0, order + 1).map((c) => +c.toFixed(6)),
      evalAt0: +evalAt(x0).toFixed(6),
      sample: +evalAt(x0 + 0.5).toFixed(6),
    },
    counterfactuals,
    evidence: [
      `Taylor coefficients c_k = f^(k)(x0)/k! → [${series.slice(0, Math.min(order + 1, 6)).map((c) => c.toExponential(2)).join(", ")}]`,
      `R = ${radiusOfConvergence}`,
    ],
  };
}

function factorial(n) {
  let x = 1;
  for (let i = 2; i <= n; i++) x *= i;
  return x;
}

export function answer(s) {
  const r = analyze(s);
  const L = [];
  L.push("Ground state (the analysis):");
  L.push(`  • ${r.groundState.model}`);
  L.push(`  • Radius of convergence R = ${r.groundState.radiusOfConvergence}`);
  L.push("");
  L.push("What happens (the series):");
  r.evidence.forEach((e) => L.push("  • " + e));
  L.push(`  • coefficients: [${r.result.series.join(", ")}]`);
  L.push("");
  L.push("What would change it (the expert's signature):");
  r.counterfactuals.forEach((c) => L.push("  • " + c));
  return L.join("\n");
}
