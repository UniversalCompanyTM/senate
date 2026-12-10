// Senate — entrypoint.
// Uses the single public API (Senate.run) that composes every layer:
// perceive -> committee -> agentic (optional) -> counterfactual -> expert.

import { run as senate } from "./senate.js";
import { buildCase } from "./demo/case.js";
import { renderReport } from "./demo/render.js";
import { llmAvailable } from "./llm.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function main() {
  const offline = process.argv.includes("--offline");
  let agentic = process.argv.includes("--agentic");
  let expert = process.argv.includes("--expert");
  let calibrate = process.argv.includes("--calibrate");
  const all = process.argv.includes("--all");
  // --all runs every layer at once
  if (all) { agentic = true; expert = true; calibrate = true; }
  const c = buildCase();
  const question =
    "What is the root cause of the temperature excursion on reactor block B, and can the early supply-side pressure dip explain it?";

  console.log("SENATE :: convening committee on", c.label, "\n");
  console.log("  LLM agents:", llmAvailable() && !offline ? "ENABLED (live model)" : "OFFLINE (deterministic fallback)");
  console.log("  Mode:", [agentic && "AGENTIC", expert && "EXPERT-GRADed", calibrate && "CALIBRATED", !agentic && !expert && !calibrate && "BATCH"].filter(Boolean).join(" + ") || "BATCH");

  // one call composes every layer
  const verdict = await senate(c, {
    rounds: 2,
    agentic,
    expert,
    calibrate,
    counterfactual: true,
    question,
  });

  const observations = verdict.observations ?? [];
  const report = renderReport(c, observations, verdict, agentic);
  console.log(report);

  if (verdict.agentTrace) console.log(renderAgenticTrace(verdict.agentTrace));
  if (verdict.expertReport) console.log(renderExpert(verdict.expertReport));
  if (verdict.calibration) {
    const { renderCalibration } = await import("./calibration.js");
    console.log(renderCalibration(verdict.calibration));
  }

  // machine-readable dump for inspection
  const outDir = path.join(here, "..", "out");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "verdict.json");
  fs.writeFileSync(outPath, JSON.stringify({ case: { id: c.id, label: c.label, question }, observations, verdict }, null, 2));
  console.log(`\n  → machine-readable verdict written to ${outPath}`);
  return verdict;
}

function renderAgenticTrace(trace) {
  const L = ["▌ AGENTIC RESEARCH TRACE (what the agent asked for and learned)", "-".repeat(72)];
  for (const entry of trace ?? []) {
    if (entry.plan) L.push(`  step ${entry.step} :: plan — ${entry.plan.rationale}${entry.plan.done ? " [done]" : ""}`);
    if (entry.request) {
      L.push(`  step ${entry.step} :: REQUEST  ${entry.request.kind}(${entry.request.target}) — ${entry.request.why}`);
      const r = entry.result ?? {};
      if (r.note) L.push(`             → ${r.note}`);
      if (r.counterfactual) L.push(`             → ${r.counterfactual.label}: ${r.counterfactual.decision}, Δconf ${r.counterfactual.delta >= 0 ? "+" : ""}${r.counterfactual.delta}%`);
      if (r.logNote) L.push(`             → ${r.logNote}`);
    }
  }
  L.push("-".repeat(72));
  return L.join("\n");
}

function renderExpert(er) {
  const L = ["▌ EXPERT GRADE (the verdict read through the domain's own laws)", "-".repeat(72)];
  L.push(`  domain ${er.domain}: ${er.report}`);
  if (er.sensitivities) for (const s of er.sensitivities) L.push("  " + s.trim());
  L.push(`  expert confidence: ${er.confidence}`);
  L.push("-".repeat(72));
  return L.join("\n");
}

if (process.argv[1] && /main\.js$/.test(process.argv[1])) main();
