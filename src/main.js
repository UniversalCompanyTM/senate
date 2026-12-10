// Senate — entrypoint.
// Wire: build case -> perceive -> deliberate -> counterfactual suite -> report.
// With --agentic: the committee becomes a research agent that plans and executes
// its own evidence-gathering experiments before convening.

import { buildCase } from "./demo/case.js";
import { perceive } from "./perception/channels.js";
import { deliberate } from "./protocol/deliberate.js";
import { counterfactualSuite } from "./protocol/counterfactual.js";
import { agenticDiagnose } from "./protocol/agentic.js";
import { renderReport } from "./demo/render.js";
import { runAll as crossDomain } from "./demo/crossdomain.js";
import { llmAvailable } from "./llm.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function main() {
  const offline = process.argv.includes("--offline");
  const agentic = process.argv.includes("--agentic");
  const c = buildCase();
  const question = "What is the root cause of the temperature excursion on reactor block B, and can the early supply-side pressure dip explain it?";

  console.log("SENATE :: convening committee on", c.label, "\n");
  console.log("  LLM agents:", llmAvailable() && !offline ? "ENABLED (live model)" : "OFFLINE (deterministic fallback)");
  console.log("  Mode:", agentic ? "AGENTIC (research loop + committee)" : "BATCH (committee only)");

  let observations, verdict;
  if (agentic) {
    verdict = await agenticDiagnose(question, c, { budget: 4, rounds: 2 });
    observations = verdict._observations ?? [];
  } else {
    observations = perceive(c);
    verdict = await deliberate(c, observations, { rounds: 2 });
  }

  // attach the deterministic counterfactual suite to the verdict
  const suite = counterfactualSuite(c);
  verdict.counterfactuals = {
    ...verdict.counterfactuals,
    _simulated: suite.map(s => `${s.label}: decision=${s.decision}, confidence ${s.delta >= 0 ? "+" : ""}${s.delta}%`),
  };

  const report = renderReport(c, observations, verdict, agentic);
  console.log(report);

  if (agentic) console.log(renderAgenticTrace(verdict.agentTrace));

  // cross-domain self-audit showcase — the "AI is bad at realism / simulation" layer
  const xd = crossDomain();
  console.log(renderCrossDomain(xd));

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

function renderCrossDomain(xd) {
  const L = ["▌ CROSS-DOMAIN SELF-AUDIT (answering 'AI is bad at realism / simulation')", "-".repeat(72)];
  for (const [domain, a] of Object.entries(xd)) {
    L.push(`  ${domain.toUpperCase()} :: ${a.claim}`);
    L.push(`    [${a.passed ? "PASS" : "FAIL"}] conf ${a.confidence}`);
    for (const f of a.findings) L.push(`      • ${f}`);
  }
  L.push("-".repeat(72));
  return L.join("\n");
}

if (process.argv[1] && /main\.js$/.test(process.argv[1])) main();
