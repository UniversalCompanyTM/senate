// Senate — entrypoint.
// Wire: build case -> perceive -> deliberate -> counterfactual suite -> report.

import { buildCase } from "./demo/case.js";
import { perceive } from "./perception/channels.js";
import { deliberate } from "./protocol/deliberate.js";
import { counterfactualSuite } from "./protocol/counterfactual.js";
import { renderReport } from "./demo/render.js";
import { llmAvailable } from "./llm.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function main() {
  const offline = process.argv.includes("--offline");
  const c = buildCase();

  console.log("SENATE :: convening committee on", c.label, "\n");
  console.log("  LLM agents:", llmAvailable() && !offline ? "ENABLED (live model)" : "OFFLINE (deterministic fallback)");

  const observations = perceive(c);
  const verdict = await deliberate(c, observations, { rounds: 2 });

  // attach the deterministic counterfactual suite to the verdict
  const suite = counterfactualSuite(c);
  verdict.counterfactuals = {
    ...verdict.counterfactuals,
    _simulated: suite.map(s => `${s.label}: decision=${s.decision}, confidence ${s.delta >= 0 ? "+" : ""}${s.delta}%`),
  };

  const report = renderReport(c, observations, verdict);
  console.log(report);

  // machine-readable dump for inspection
  const outDir = path.join(here, "..", "out");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "verdict.json");
  fs.writeFileSync(outPath, JSON.stringify({ case: { id: c.id, label: c.label }, observations, verdict }, null, 2));
  console.log(`\n  → machine-readable verdict written to ${outPath}`);
  return verdict;
}

if (process.argv[1] && /main\.js$/.test(process.argv[1])) main();
