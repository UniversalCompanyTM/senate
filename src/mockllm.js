// Senate — local mock LLM server (OpenAI-compatible chat/completions).
// Lets the LIVE committee branch be exercised in any sandbox with no external key.
// It reads the agent's persona from the system prompt and returns *plausible* JSON
// so the LLM code paths (parsing, citation filtering, chair synthesis) are real.

import http from "node:http";

const port = Number(process.env.PORT || 8791);

function respond(res, body) {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

// A deterministic "model" that pattern-matches on the persona + context.
function mockCompletion(reqBody) {
  const sys = reqBody?.messages?.find(m => m.role === "system")?.content ?? "";
  const user = reqBody?.messages?.find(m => m.role === "user")?.content ?? "";
  const evidence = (user.match(/ALLOWED EVIDENCE IDS: (.*)/)?.[1] ?? "").split(",").filter(Boolean);

  if (sys.includes("research planner")) {
    return JSON.stringify({
      done: false,
      confidence: 0.7,
      rationale: "devil's-advocate still strong and net stance weak — two more experiments before the committee convenes",
      requests: [
        { kind: "log-window", target: "operator-actions", why: "test the benign/noise case: are there operator actions that explain the transient?" },
        { kind: "counterfactual", target: "if_vibration_removed", why: "stress the mechanical cause: if vibration disappears, does the pump hypothesis break?" },
      ],
    });
  }

  if (sys.includes("CHAIR")) {
    return JSON.stringify({
      motion: "The committee confirms a genuine thermal excursion. The leading root cause is the upstream pump: vibration signature and thermal coupling agree, while the early supply-side pressure dip self-recovered and does not explain the sustained temperature climb. Open a targeted mechanical intervention on the pump; the supply dip is a red herring.",
      calibratedConfidence: 0.83,
      counterfactuals: {
        if_signal_flatened: "the thermal anomaly would vanish, so the decision would collapse — confirms the anomaly is load-bearing",
        if_pressure_dropped: "a sustained pressure drop (not the transient we saw) would shift suspicion to a supply-side fault",
        if_vibration_removed: "removing the vibration signature would break the mechanical-cause chain and weaken the pump hypothesis",
      },
      votes: {
        PATTERN_SEEKER: "support", ROOT_CAUSE_TRACER: "support", STATISTICIAN: "support",
        SYMBOLIC_AUDIT: "abstain", MEMORY: "support", DEVIL_ADVOCATE: "challenge",
      },
    });
  }

  if (sys.includes("generalist pattern-seeker")) {
    return JSON.stringify({
      stance: "support",
      claim: "Sustained temperature climb co-occurs with a rising vibration signature and flat pressure — a cross-modal mechanical (pump) mechanism, not a supply event.",
      evidence: evidence.slice(0, 3),
      strength: 0.85,
      reasoning: "The temp series is flat until a sharp late climb; vibration rises on the same transition while pressure recovers from a brief early dip. Two independent channels agree on the timing.",
      counterfactual: "If the vibration signature were absent, I would drop the mechanical cause and re-examine the supply transient.",
    });
  }

  if (sys.includes("root-cause tracer")) {
    return JSON.stringify({
      stance: "support",
      claim: "The shallowest testable root cause is the pump node: its vibration is the earliest divergent signal and it feeds both thermal and flow in the DAG.",
      evidence: evidence.slice(0, 3),
      strength: 0.8,
      reasoning: "Tracing backward from the temp excursion, vibration is the earliest divergent signal and it causally upstreams the thermal node. The supply dip is earlier but transient and recovered, so it cannot sustain the climb.",
      counterfactual: "If the supply dip had not recovered, I would re-route suspicion to a sustained supply fault instead of the pump.",
    });
  }

  return JSON.stringify({ stance: "abstain", claim: "no LLM reading", evidence: [], strength: 0.2, reasoning: "unrecognized persona", counterfactual: "n/a" });
}

const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    // OpenAI-compatible endpoints mount at /v1/chat/completions; accept bare /chat/completions too.
    const isCompletions = /\/(v\d+\/)?chat\/completions$/.test(req.url) || req.url === "/chat/completions";
    if (isCompletions && req.method === "POST") {
      const body = JSON.parse(raw || "{}");
      const content = mockCompletion(body);
      return respond(res, {
        id: "mock-1", object: "chat.completion", model: body?.model ?? "mock",
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      });
    }
    res.statusCode = 404;
    respond(res, { error: "not found" });
  });
});

server.listen(port, () => console.log(`SENATE mock LLM server on :${port}`));
