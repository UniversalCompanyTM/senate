// Senate — regression test suite (node:assert, no framework needed).
// Run: node src/test.js
//
// These are the tests I would have run *while building* instead of hitting
// the bugs by hand. Each one pins a known-correct value so a future edit that
// silently breaks chemistry / physics / math / the committee / the audit fails
// loudly.

import assert from "node:assert";
import * as chem from "./knowledge/chemistry.js";
import * as phys from "./knowledge/physics.js";
import * as bio from "./knowledge/biology.js";
import * as math from "./knowledge/math.js";
import { expertRead } from "./expertEngine.js";
import { WorldModel } from "./worldmodel.js";
import { deterministicAgents } from "./agents/deterministic.js";
import { buildCase } from "./demo/case.js";
import { perceive } from "./perception/channels.js";
import { run as senateRun } from "./senate.js";

const passed = [];
const failed = [];
const tests = [];
function t(name, fn) {
  tests.push({ name, fn });
}
async function runAllTests() {
  for (const { name, fn } of tests) {
    try { await fn(); passed.push(name); }
    catch (e) { failed.push({ name, e: e.message ?? String(e) }); }
  }
}

// ---- chemistry: the numbers that must be right ---------------------------
t("chemistry: α_Y4 at pH 10 ≈ 0.3546", () =>
  assert.ok(Math.abs(chem.alphaY4(10) - 0.3546) < 0.01, `got ${chem.alphaY4(10)}`));
t("chemistry: α_Y4 at pH 12 ≈ 0.98", () =>
  assert.ok(Math.abs(chem.alphaY4(12) - 0.98) < 0.03, `got ${chem.alphaY4(12)}`));
t("chemistry: conditional logKf at pH10 = 16.0 + log10(α)", () =>
  assert.ok(Math.abs(chem.conditionalLogKf(10) - (16.0 + Math.log10(chem.alphaY4(10)))) < 1e-9));
t("chemistry: titration gives 36.82% Zn", () => {
  const r = chem.simulateBackTitration({ sampleMass: 1.25, flaskVolumeMl: 250, aliquotMl: 25, edtaMl: 35, edtaM: 0.025, mgMl: 11.4, mgM: 0.015, pH: 10, molarMassZn: 65.38 });
  assert.ok(Math.abs(r.result.pctZn - 36.82) < 0.05, `got ${r.result.pctZn}`);
});

// ---- physics: conservation & limits ---------------------------------------
t("physics: no-drag impact v = √(2gh)", () => {
  const r = phys.simulateDrop({ mass: 1, height: 20 });
  assert.ok(Math.abs(r.result.vImpactMS - Math.sqrt(2 * 9.81 * 20)) < 1e-3, `got ${r.result.vImpactMS}`);
});
t("physics: elastic (e=1) returns to full height", () => {
  const r = phys.simulateDrop({ mass: 1, height: 20, restitution: 1 });
  assert.ok(Math.abs(r.result.reHeightM - 20) < 1e-3, `got ${r.result.reHeightM}`);
});
t("physics: plastic (e=0) no rebound", () => {
  const r = phys.simulateDrop({ mass: 1, height: 20, restitution: 0 });
  assert.strictEqual(r.result.vBounceMS, 0);
});

// ---- biology: logistic equilibrium ---------------------------------------
t("biology: N* = K(1 − pred/r)", () => {
  const r = bio.simulatePopulation({ N0: 100, r: 0.5, K: 1000, predatorRate: 0.2 });
  assert.ok(Math.abs(r.result.Nstar - 600) < 1, `got ${r.result.Nstar}`);
});
t("biology: pred ≥ r → extinction equilibrium", () => {
  const r = bio.simulatePopulation({ N0: 100, r: 0.5, K: 1000, predatorRate: 0.5 });
  assert.strictEqual(r.result.Nstar, 0);
});

// ---- math: Taylor coefficients -------------------------------------------
t("math: e^x at 0 = [1,1,1/2,1/6,1/24]", () => {
  const r = math.analyze({ fn: "e", x0: 0, order: 4 });
  const rounded = r.result.series.map((c) => Math.round(c * 1e6) / 1e6);
  assert.deepStrictEqual(rounded, [1, 1, 0.5, 0.166667, 0.041667]);
});
t("math: ln has finite radius of convergence (x0=1 → R=1)", () => {
  const r = math.analyze({ fn: "ln", x0: 1, order: 3 });
  assert.strictEqual(r.groundState.radiusOfConvergence, 1);
});

// ---- generic engine: the expert criteria transfer to any context ---------
t("engine: sensitivity flags the high-lever variable", () => {
  const r = expertRead({
    name: "linear", state: { a: 10, b: 1 }, response: (s) => s.a * 2 + s.b,
  });
  const aLine = r.sensitivities.find((s) => s.trim().startsWith("a:"));
  const bLine = r.sensitivities.find((s) => s.trim().startsWith("b:"));
  assert.ok(aLine.includes("HIGH-LEVER"), `a (2× weight) should be high-lever, got: ${aLine}`);
  assert.ok(bLine.includes("modest"), `b (1× weight) should be modest, got: ${bLine}`);
});
t("engine: uniform branches ranked by outcome value", () => {
  const r = expertRead({
    name: "rank", state: { x: 0 }, response: (s) => s.x,
    branches: [
      { id: "lo", label: "lo", outcome: "lo", mutate: (s) => { s.x = 1; return s; } },
      { id: "hi", label: "hi", outcome: "hi", mutate: (s) => { s.x = 9; return s; } },
    ],
  });
  assert.strictEqual(r.branches[0].label, "hi", `expected hi first, got ${r.branches[0].label}`);
});

// ---- committee: deterministic half reproduces a sane reading -------------
t("committee: deterministic agents produce a devils-advocate challenge", () => {
  const c = buildCase();
  const obs = perceive(c);
  const readings = deterministicAgents(obs);
  assert.ok(readings.some((r) => r.agent === "DEVIL_ADVOCATE" && r.stance === "challenge"));
});
t("committee: world-model flags a violated constraint", () => {
  const wm = new WorldModel({ constraints: [{ id: "x", description: "x>0", check: (s) => ({ ok: s.x > 0, margin: 0, detail: "x must be >0" }) }] });
  assert.strictEqual(wm.checkState({ x: -1 })[0].ok, false);
  assert.strictEqual(wm.checkState({ x: 1 })[0].ok, true);
});

// ---- orchestrator: the whole system composes and produces a verdict -------
t("senate.run: one call produces a fully-wired verdict", async () => {
  const c = buildCase();
  const v = await senateRun(c, { rounds: 1, expert: true, counterfactual: true });
  assert.ok(v.decision && v.decision.length > 10, "has a decision");
  assert.ok(Array.isArray(v.transcript) && v.transcript.length > 0, "has a transcript");
  assert.ok(Array.isArray(v.audits) && v.audits.length > 0, "has self-audits");
  assert.ok(v.counterfactuals && "_stability" in v.counterfactuals, "has counterfactual stability");
  assert.ok(v.expertReport && v.expertReport.branches.length === 3, "has expert mechanism branches");
  assert.ok(v.calibratedConfidence > 0 && v.calibratedConfidence <= 1, "confidence in [0,1]");
});

// ---- report ----------------------------------------------------------------
(async () => {
  await runAllTests();
  console.log(`SENATE test suite: ${passed.length} passed, ${failed.length} failed`);
  for (const f of failed) {
    console.log(`  ✗ ${f.name}\n     ${f.e}`);
    process.exitCode = 1;
  }
  if (!failed.length) console.log("  ✓ all green");
})();
