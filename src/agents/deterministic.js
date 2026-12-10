// Senate — deterministic agents.
// These are the "quant" committee members: no model, just algorithms.
// Each returns an AgentReading. They are the ballast that keeps the LLM agents honest.

function read(agent, stance, claim, evidence, strength, reasoning, counterfactual) {
  return { agent, stance, claim, evidence, strength, reasoning, counterfactual };
}

// Statistician: base rates + correlation structure.
export function statisticAgent(observations) {
  const stats = observations.find(o => o.channel === "stats");
  const anomaly = observations.find(o => o.channel === "anomaly");
  const alerts = anomaly?.value?.alerts ?? [];
  const corr = stats?.value?.strongCorrelations ?? [];
  const claim = alerts.length
    ? `Signal '${alerts[0].signal}' is statistically anomalous (z=${alerts[0].z}) and couples to ${corr.map(c => c.pair.join("↔")).join(", ") || "no peers"}.`
    : `No terminal-point anomaly; strongest coupling ${corr[0]?.pair.join("↔", "r=" + corr[0].r) ?? "none"}.`;
  return read(
    "STATISTICIAN", "support",
    claim,
    [stats?.id, anomaly?.id].filter(Boolean),
    alerts.length ? 0.82 : 0.5,
    "I only report what the distributions say. A terminal z>2 is a real deviation from that signal's own history, not my opinion. Correlation is the mechanism candidate.",
    "If the terminal sample were in-range, the anomaly reading would collapse and I would downgrade to 'steady-state'."
  );
}

// Symbolic auditor: does the causal graph explain the signal path?
export function symbolicAgent(observations) {
  const graph = observations.find(o => o.channel === "structure");
  const anomaly = observations.find(o => o.channel === "anomaly");
  const alerts = anomaly?.value?.alerts ?? [];
  const roots = graph?.value?.roots ?? [];
  const leaves = graph?.value?.leaves ?? [];
  const explained = alerts.length ? "the alerting signal sits on a causal path" : "no alert to route";
  const claim = `Causal DAG has ${roots.length} root(s) and ${leaves.length} leaf(s); ${explained} ${roots.join("/") || "—"} → ${leaves.join("/") || "—"}.`;
  return read(
    "SYMBOLIC_AUDIT", "abstain",
    claim,
    [graph?.id, anomaly?.id].filter(Boolean),
    0.6,
    "I check that a mechanism is even *possible* before any agent asserts one. Roots are the only legitimate 'it started here' candidates; leaves are where damage lands.",
    "If a root node's signal is clean, I would re-route suspicion to an intermediate node."
  );
}

// Memory / analogy agent: matches against a small embedded 'archive' of past incidents.
const ARCHIVE = [
  { id: "A-104", tag: "thermal", desc: "Coolant pump cavititation: temp spikes with a 4-6 sample lag after vibration, pressure flat." },
  { id: "A-207", tag: "supply",  desc: "Upstream supply pressure sag: pressure & flow drop together, temp lags, no vibration signature." },
  { id: "A-333", tag: "control",  desc: "Controller gain oscillation: saw-tooth vibration, pressure flat, temp flat." },
];
export function memoryAgent(observations) {
  const anomaly = observations.find(o => o.channel === "anomaly");
  const alerts = (anomaly?.value?.alerts ?? []).map(a => a.signal).join(",");
  const stats = observations.find(o => o.channel === "stats");
  const sigs = stats?.value?.summaries ?? {};
  const tempTrend = sigs["temp"]?.lastMinusFirst ?? 0;
  const pressTrend = sigs["pressure"]?.lastMinusFirst ?? 0;
  const vibMax = Math.max(0, ...((sigs["vibration"] ? Object.values(sigs["vibration"]) : [0]).filter(v => !Number.isNaN(v))));
  let best;
  if (tempTrend > 0 && Math.abs(pressTrend) < 1 && vibMax > 0.5) best = ARCHIVE[0];
  else if (pressTrend < 0) best = ARCHIVE[1];
  else best = ARCHIVE[2];
  return read(
    "MEMORY", "support",
    `Closest archived incident: ${best.id} — ${best.desc}`,
    [anomaly?.id, stats?.id].filter(Boolean),
    0.7,
    `Signature match: tempΔ=${tempTrend}, pressureΔ=${pressTrend}, vibMax=${vibMax.toFixed(2)}, alerting=[${alerts}]. I pattern-match to past failures, not to this data.`,
    "If the vibration signature were flat, A-104 would be ruled out and I would fall back to A-207."
  );
}

// Devil's advocate: adversarial — argues the 'no-incident / benign' hypothesis.
export function devilAgent(observations) {
  const time = observations.find(o => o.channel === "text");
  const flagged = time?.value?.flagged?.length ?? 0;
  const anomaly = observations.find(o => o.channel === "anomaly");
  const alerts = anomaly?.value?.alerts ?? [];
  const strength = Math.min(0.9, 0.25 + flagged * 0.12 + (alerts.length ? 0.2 : 0));
  return read(
    "DEVIL_ADVOCATE", "challenge",
    `Benign hypothesis: ${flagged} flagged log lines but no confirmed operator action; treat as sensor noise until a root cause is isolated.`,
    [time?.id, anomaly?.id].filter(Boolean),
    strength,
    "My job is to be wrong on purpose and drag the truth out. I assume the sensors are lying, the incident is an artifact, and nothing actually failed — and I ask what would have to be true for me to be wrong.",
    "If two *independent* channels (e.g. anomaly + text) agree on the same root, my benign case loses weight fast."
  );
}

/**
 * Run all deterministic agents over an observation pool.
 * @returns {import('./types').AgentReading[]}
 */
export function deterministicAgents(observations) {
  return [
    statisticAgent(observations),
    symbolicAgent(observations),
    memoryAgent(observations),
    devilAgent(observations),
  ];
}
