// Senate — demo case: a thermal runaway on a simulated power-plant sensor rig.
// The "truth" is hidden from the agents: they must discover it from evidence.
//   TRUE ROOT CAUSE: coolant pump cavitation (mechanical) -> vibration up ->
//   heat transfer degrades -> temperature climbs -> pressure stays flat.
// The data is noisy and includes a red-herring supply-side log to test the devil's advocate.

function rng(seed = 1337) { let s = seed; return () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; }; }

export function buildCase() {
  const r = rng(20261210);
  const N = 48;
  const noise = () => (r() - 0.5) * 0.4;
  const series = {
    // temp: flat then climbs in the last third (the actual symptom)
    temp: Array.from({ length: N }, (_, i) => 60 + (i > N * 0.6 ? (i - N * 0.6) * 1.4 : 0) + noise()),
    // vibration: flat until the same transition, then a saw-tooth rise (mechanical)
    vibration: Array.from({ length: N }, (_, i) => (i > N * 0.55 ? (i - N * 0.55) * 0.5 : 0) + noise()),
    // pressure: a deliberate early dip (red herring) but recovers — supply-side scare
    pressure: Array.from({ length: N }, (_, i) => 100 + (i > 5 && i < 9 ? -12 : 0) + noise()),
    // flow: tracks pressure's red-herring dip
    flow: Array.from({ length: N }, (_, i) => 50 + (i > 5 && i < 9 ? -8 : 0) + noise()),
  };
  const timeline = Array.from({ length: N }, (_, i) => ({ t: i * 5, temp: series.temp[i] }));
  const logs = [
    { ts: timeline[4].t, msg: "INFO supply upstream pressure nominal" },
    { ts: timeline[6].t, msg: "WARN upstream supply pressure dip -12 detected" },
    { ts: timeline[7].t, msg: "WARN supply-side transient, auto-recover in 2s" },
    { ts: timeline[8].t, msg: "INFO supply pressure back to nominal" },
    { ts: timeline[28].t, msg: "WARN vibration threshold breach on pump #2" },
    { ts: timeline[30].t, msg: "ERROR thermal exchange efficiency dropping" },
    { ts: timeline[31].t, msg: "ERROR coolant loop flow deviation from model" },
    { ts: timeline[42].t, msg: "CRIT temperature excursion on reactor block B" },
    { ts: timeline[44].t, msg: "WARN controller gain oscillation observed (gain hunting)" },
  ];
  const graph = {
    nodes: [
      { id: "supply" }, { id: "pump" }, { id: "thermal" }, { id: "flow" }, { id: "sensor" },
    ],
    edges: [
      { from: "supply", to: "flow" },
      { from: "pump", to: "thermal" },
      { from: "pump", to: "flow" },
      { from: "flow", to: "sensor" },
      { from: "thermal", to: "sensor" },
    ],
  };
  return {
    id: "INC-2026-1187",
    label: "Reactor block B — temperature excursion, 02:14 UTC",
    payload: { series, timeline, logs, graph },
    _hidden_truth: "Coolant pump cavitation (mechanical): vibration rises, heat transfer degrades, temp climbs, pressure flat. The early supply dip is a red herring.",
  };
}
