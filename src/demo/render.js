// Senate — render the Verdict as a human-readable "diagnostic report."
// This is the artifact a human operator actually reads. It is fully provenanced.

export function renderReport(c, observations, verdict, agentic = false) {
  const L = [];
  L.push("=".repeat(72));
  L.push("  SENATE  —  COMMITTEE DIAGNOSTIC REPORT");
  L.push("=".repeat(72));
  L.push(`CASE   : ${c.id} — ${c.label}`);
  L.push(`MODE   : ${verdict._chair?._offline ? "DETERMINISTIC (offline / LLM unavailable)" : "FULL (LLM committee)"}${agentic ? " + AGENTIC RESEARCH LOOP" : ""}`);
  L.push(`EVID.  : ${observations.length} observations across ${new Set(observations.map(o => o.channel)).size} channels`);
  L.push("");
  L.push("▌ DECISION");
  L.push("-".repeat(72));
  L.push(indent(verdict.decision));
  L.push("");
  L.push("▌ CALIBRATED CONFIDENCE");
  L.push("-".repeat(72));
  L.push(`  ${verdict.calibratedConfidence}  (gated by self-audit: chair said ${verdict._chair?.calibratedConfidence}, audit gate ${verdict._auditGated ? "LOWERED it" : "confirmed it"})`);
  L.push("");
  L.push("▌ SELF-AUDIT (the committee ran its own conclusions — it does not trust itself)");
  L.push("-".repeat(72));
  for (const a of verdict.audits ?? []) {
    L.push(`  [${a.passed ? "PASS" : "FAIL"}] ${a.claim}`);
    for (const f of a.findings) L.push(`       • ${f}`);
  }
  L.push("");
  L.push("▌ COUNTERFACTUAL SENSITIVITY (how the decision moves when the world changes)");
  L.push("-".repeat(72));
  for (const [k, v] of Object.entries(verdict.counterfactuals ?? {})) L.push(`  • ${k}: ${v}`);
  L.push("");
  L.push("▌ PROVENANCE — every claim bound to its evidence + the agents who made it");
  L.push("-".repeat(72));
  for (const p of verdict.provenance.slice(0, 8)) {
    L.push(`  [${p.support}] ${p.claim}`);
    L.push(`         ← evidence {${p.evidence.join(", ")}} from ${p.agents.join(", ")}`);
  }
  L.push("");
  L.push("▌ NARRATIVE SYNTHESIS");
  L.push("-".repeat(72));
  L.push(indent(verdict.narrative));
  L.push("");
  L.push("▌ DELIBERATION TRANSCRIPT (auditable chain of reasoning)");
  L.push("-".repeat(72));
  for (const t of verdict.transcript) L.push(`  ${t.kind.padEnd(8)} r${t.round}  ${t.speaker.padEnd(16)}  ${t.text.slice(0, 90)}${t.text.length > 90 ? "…" : ""}`);
  L.push("");
  L.push("=".repeat(72));
  return L.join("\n");
}

function indent(s, pad = "  ") {
  return String(s).split("\n").map(l => pad + l).join("\n");
}
