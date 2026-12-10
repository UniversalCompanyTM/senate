// Senate — perception layer.
// Projects a heterogeneous Case into a flat list of typed Observations.
// Each channel is a pure function: (case.payload) -> Observation[].
// Channels are deliberately "dumb but diverse": time, text, structure, stats, anomaly.
// The point is not that any one channel is smart — it's that the *union* of their
// observations is something no single model could see on its own.

let obsCounter = 0;
function obs(o, provenance) {
  obsCounter += 1;
  return {
    id: `obs-${String(obsCounter).padStart(4, "0")}`,
    channel: o.channel,
    kind: o.kind,
    summary: o.summary,
    value: o.value ?? null,
    confidence: o.confidence ?? 0.9,
    provenance,
  };
}

/** Reset observation ids (used so runs are reproducible within a process). */
export function resetObservationCounter() { obsCounter = 0; }

// ---- time channel: pull timestamps, compute cadence & drift ----------------
function timeChannel(payload) {
  const ts = (payload.timeline ?? []).map(t => t.t).filter((t) => typeof t === "number");
  if (ts.length < 2) return [];
  const diffs = [];
  for (let i = 1; i < ts.length; i++) diffs.push(ts[i] - ts[i - 1]);
  const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  const variance = diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / diffs.length;
  const std = Math.sqrt(variance);
  const drift = ts[ts.length - 1] - ts[0];
  return [
    obs({ channel: "time", kind: "scalar", summary: `observation window spans ${drift} units across ${ts.length} samples; mean cadence ${mean.toFixed(2)}`, value: { samples: ts.length, meanCadence: mean, cadenceStd: std, drift }, confidence: 0.99 }, "payload.timeline"),
  ];
}

// ---- text channel: extract log lines, sentiment of "severity" tokens -------
function textChannel(payload) {
  const logs = payload.logs ?? [];
  if (logs.length === 0) return [];
  const sev = { WARN: 0, ERROR: 1, CRIT: 2 };
  let score = 0, count = 0;
  const byLevel = {};
  for (const l of logs) {
    const m = (l.msg ?? "").match(/(?:INFO|WARN|ERROR|CRIT)/) ? true : false;
    const level = m ? (l.msg.match(/\b(INFO|WARN|ERROR|CRIT)\b/)[1]) : "INFO";
    byLevel[level] = (byLevel[level] ?? 0) + 1;
    score += sev[level] ?? 0; count += 1;
  }
  const dominant = Object.entries(byLevel).sort((a, b) => b[1] - a[1])[0];
  const ratio = count ? (score / count) : 0;
  const interesting = logs.filter(l => /\b(error|fail|drop|spike|leak|overheat|reject|timeout)\b/i.test(l.msg));
  return [
    obs({ channel: "text", kind: "text", summary: `${count} log lines; dominant level ${dominant[0]} (${dominant[1]}); ${interesting.length} flagged high-signal lines`, value: { byLevel, flagged: interesting.slice(0, 5).map(l => l.msg), severityIndex: ratio }, confidence: 0.9 }, "payload.logs"),
  ];
}

// ---- structure channel: topology / dependency edges ------------------------
function structureChannel(payload) {
  const graph = payload.graph ?? null;
  if (!graph) return [];
  const indeg = {};
  for (const n of graph.nodes) indeg[n.id] = 0;
  for (const e of graph.edges) indeg[e.to] = (indeg[e.to] ?? 0) + 1;
  const roots = graph.nodes.filter(n => (indeg[n.id] ?? 0) === 0).map(n => n.id);
  const hasOut = new Set(graph.edges.map(e => e.from));
  const leaves = graph.nodes.filter(n => !hasOut.has(n.id)).map(n => n.id);
  return [
    obs({ channel: "structure", kind: "graph", summary: `topology with ${graph.nodes.length} nodes, ${graph.edges.length} edges; ${roots.length} roots, ${leaves.length} leaves`, value: { nodes: graph.nodes.length, edges: graph.edges.length, roots, leaves, adjacency: graph.edges }, confidence: 0.98 }, "payload.graph"),
  ];
}

// ---- stats channel: per-signal summary + correlations -----------------------
function statsChannel(payload) {
  const series = payload.series ?? {};
  const keys = Object.keys(series);
  const summaries = {};
  for (const k of keys) {
    const v = series[k];
    const m = v.reduce((a, b) => a + b, 0) / (v.length || 1);
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length || 1));
    const trend = v.length > 1 ? v[v.length - 1] - v[0] : 0;
    summaries[k] = { mean: +m.toFixed(4), std: +sd.toFixed(4), min: Math.min(...v), max: Math.max(...v), lastMinusFirst: +trend.toFixed(4) };
  }
  // pairwise correlation across the shared index
  const pairs = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = series[keys[i]], b = series[keys[j]];
    const n = Math.min(a.length, b.length);
    if (n < 3) continue;
    const ma = a.slice(0, n).reduce((x, y) => x + y, 0) / n, mb = b.slice(0, n).reduce((x, y) => x + y, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let k = 0; k < n; k++) { const x = a[k] - ma, y = b[k] - mb; num += x * y; da += x * x; db += y * y; }
    const r = num / (Math.sqrt(da * db) || 1);
    if (Math.abs(r) > 0.5) pairs.push({ pair: [keys[i], keys[j]], r: +r.toFixed(3) });
  }
  return [
    obs({ channel: "stats", kind: "scalar", summary: `${keys.length} signal series summarized; ${pairs.length} strong correlations (|r|>0.5)`, value: { summaries, strongCorrelations: pairs.slice(0, 8) }, confidence: 0.95 }, "payload.series"),
  ];
}

// ---- anomaly channel: point-in-time deviations from own history -----------
function anomalyChannel(payload) {
  const series = payload.series ?? {};
  const alerts = [];
  for (const [k, v] of Object.entries(series)) {
    if (v.length < 4) continue;
    const m = v.slice(0, -1).reduce((a, b) => a + b, 0) / (v.length - 1);
    const sd = Math.sqrt(v.slice(0, -1).reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) || 1;
    const last = v[v.length - 1];
    const z = (last - m) / sd;
    if (Math.abs(z) > 2) alerts.push({ signal: k, z: +z.toFixed(2), last });
  }
  return [
    obs({ channel: "anomaly", kind: "scalar", summary: alerts.length ? `deviation alert on: ${alerts.map(a => `${a.signal}(z=${a.z})`).join(", ")}` : "no terminal-point z-score exceedance (|z|>2)", value: { alerts }, confidence: 0.9 }, "payload.series"),
  ];
}

export const CHANNELS = [timeChannel, textChannel, structureChannel, statsChannel, anomalyChannel];

/**
 * Run every channel over a case and return the merged observation pool.
 * @param {import('./types').Case} c
 * @returns {import('./types').Observation[]}
 */
export function perceive(c) {
  resetObservationCounter();
  const out = [];
  for (const ch of CHANNELS) out.push(...ch(c.payload));
  return out;
}
