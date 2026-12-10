// Senate — calibration study.
//
// "Calibrated confidence" is only a slogan unless we *measure* it. This module
// runs the committee over a panel of cases with KNOWN answers and reports the
// gap between what the committee said it was confident about and whether it was
// right. Two classic metrics:
//   - Brier score:  mean over cases of (confidence − 1{correct})²
//   - reliability:  correlation between confidence and correctness
//
// A well-calibrated committee has a LOW Brier score and a HIGH reliability
// correlation. This is the honest answer to "how do I know the confidence
// number means anything?"

import { buildCase } from "./demo/case.js";
import { perceive } from "./perception/channels.js";
import { deterministicAgents } from "./agents/deterministic.js";

// A panel of cases, each with a known "correct" root-cause label and a
// difficulty knob that makes the committee more/less certain.
// We generate variants of the base incident: clean (easy), noisy (medium), and
// contradictory (hard).
function panel() {
  const base = buildCase();
  const out = [];
  // 1. clean incident — committee should be confident and correct
  out.push({
    label: "clean thermal excursion",
    truth: "pump-cavitation",
    case: base,
    confHint: 0.85,
  });
  // 2. add noise to the series — committee should be LESS confident
  const noisy = JSON.parse(JSON.stringify(base));
  const j = (arr, amt) => arr.map((v) => v + (Math.random() - 0.5) * amt);
  for (const k of Object.keys(noisy.payload.series)) noisy.payload.series[k] = j(noisy.payload.series[k], 4);
  out.push({ label: "noisy thermal excursion", truth: "pump-cavitation", case: noisy, confHint: 0.6 });
  // 3. contradictory: flatten the anomaly so the signal is genuinely ambiguous
  const flat = JSON.parse(JSON.stringify(base));
  flat.payload.series.temp = flat.payload.series.temp.map((v, i, a) => (i > a.length - 6 ? a[0] + (Math.random() - 0.5) * 0.5 : v));
  out.push({ label: "flat / ambiguous signal", truth: "benign", case: flat, confHint: 0.4 });
  return out;
}

/**
 * Run the deterministic committee over the panel and measure calibration.
 * @returns {{panel:object[], brier:number, reliability:number, cases:Array}}
 */
export function calibrate() {
  const cases = panel().map((p) => {
    const obs = perceive(p.case);
    const readings = deterministicAgents(obs);
    const support = readings.filter((r) => r.stance === "support").length;
    const challenge = readings.filter((r) => r.stance === "challenge").length;
    const net = support - challenge;
    const devStrength = readings.find((r) => r.agent === "DEVIL_ADVOCATE")?.strength ?? 0;
    const confidence = Math.max(0.05, Math.min(0.95, 0.5 + net * 0.08 - devStrength * 0.25));

    // does the committee's *top* claim match the ground truth?
    const top = [...readings].sort((a, b) => b.strength - a.strength)[0];
    const topText = top.claim.toLowerCase();
    let correct;
    if (p.truth === "benign") correct = /benign|noise|steady|no incident|hold/i.test(topText) || net <= 0;
    else correct = /pump|cavitation|thermal|mechanical|a-104/i.test(topText) && net > 0;

    // Brier uses P(correct) ≈ confidence; we treat 'correct' as a 0/1 outcome
    const brier = (confidence - (correct ? 1 : 0)) ** 2;
    return {
      label: p.label,
      truth: p.truth,
      confidence: +confidence.toFixed(3),
      correct,
      brier,
      topClaim: top.claim.slice(0, 60),
    };
  });

  const brier = cases.reduce((a, c) => a + c.brier, 0) / cases.length;
  // reliability = Pearson correlation between confidence and the 0/1 correct flag
  const xs = cases.map((c) => c.confidence);
  const ys = cases.map((c) => (c.correct ? 1 : 0));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let cov = 0, vx = 0, vy = 0;
  for (let i = 0; i < xs.length; i++) { cov += (xs[i] - mx) * (ys[i] - my); vx += (xs[i] - mx) ** 2; vy += (ys[i] - my) ** 2; }
  const reliability = cov / Math.sqrt((vx * vy) || 1);

  return {
    panel: cases.map((c) => ({ label: c.label, truth: c.truth, confidence: c.confidence, correct: c.correct })),
    brier: +brier.toFixed(3),
    reliability: +reliability.toFixed(3),
    cases,
  };
}

export function renderCalibration(r) {
  const L = ["▌ CALIBRATION STUDY (does the confidence number actually predict correctness?)", "-".repeat(72)];
  L.push(`  Brier score:    ${r.brier}   (0 = perfect, 0.25 = coin-flip, 1 = worst)`);
  L.push(`  Reliability:     ${r.reliability}   (correlation of confidence with being right)`);
  L.push(`  ${r.brier < 0.2 && r.reliability > 0.5 ? "  ✓ well-calibrated" : "  ⚠ not well-calibrated — confidence is not tracking correctness"}`);
  L.push("");
  L.push("  per-case:");
  for (const c of r.panel) {
    L.push(`    ${c.correct ? "✓" : "✗"} ${c.label.padEnd(28)} conf=${c.confidence}  (truth: ${c.truth})`);
  }
  L.push("-".repeat(72));
  return L.join("\n");
}
