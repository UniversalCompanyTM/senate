# SENATE
**S**ynthetic **E**nsemble of **N**euro-symbolic **A**gents that **T**ry to **E**xplain.

SENATE is a multi-agent *perception & diagnosis* engine. Instead of one model
guessing, a **committee of six specialized agents** — two LLM "pattern-seekers"
plus four deterministic quant agents — ingests heterogeneous incident data,
projects it into a shared observation pool, **debriefs each other in structured
rounds**, and produces a decision with:

- **calibrated confidence** derived from observed committee stability, not a
  softmax number,
- **provenance**: every claim in the report is bound to specific observations
  and the agents that made it,
- **counterfactual sensitivity**: how the decision would move if key signals
  were perturbed,
- a fully **auditable deliberation transcript**.

## Architecture

```
Case (series, logs, graph, timeline)
   │
   ▼
perception/channels.js ── time | text | structure | stats | anomaly
   │                        (5 channels → Observation pool)
   ▼
agents/ ── deterministic.js  STATISTICIAN · SYMBOLIC_AUDIT · MEMORY · DEVIL_ADVOCATE
         └── llm.js          PATTERN_SEEKER · ROOT_CAUSE_TRACER · CHAIR  (live LLM)
   │
   ▼
protocol/deliberate.js ── round 0: independent readings
                         round N: structured critiques & engagements
                         final:  chair motion + calibrated vote
   │
   ▼
protocol/counterfactual.js ── perturb inputs, re-vote, measure delta
   │
   ▼
Verdict + transcript + provenance  ──►  demo/render.js (human report)
```

Each agent has a *different view of the data on purpose* — the devil's advocate
is entitled only to text/time/anomaly evidence; the statistician only to
distributional evidence; and so on. That asymmetry is what makes the committee
argue instead of parrot.

## Run it

```bash
node src/main.js --offline      # deterministic committee, no model calls
node src/mockllm.js            # start local mock LLM (OpenAI-compatible)
node src/main.js --live-mock   # full committee against the mock LLM
```

For a real model:

```bash
export OPENAI_API_KEY=...       # any OpenAI-compatible endpoint
export OPENAI_BASE_URL=...      # optional
export OPENAI_MODEL=...        # optional
node src/main.js
```

The demo case (`src/demo/case.js`) is a simulated reactor thermal excursion
with a *hidden truth* — coolant pump cavitation. The agents must discover it
from evidence; the early supply-side pressure dip is a deliberate red herring
to test the devil's advocate.

## Why it's not just an LLM wrapper

1. **Heterogeneous perception.** The perception layer projects time-series,
   logs, and a causal DAG into one typed observation pool. No single model
   sees that union.
2. **Genuine disagreement.** The devil's advocate is *algorithmically* wired
   to argue the benign hypothesis and must be voted down by independent
   evidence. The chair's confidence is the observed stability of the
   committee under perturbation — not a model's self-reported number.
3. **Provenance as a first-class artifact.** `out/verdict.json` carries the
   full chain: case → observations → per-agent readings → critique rounds →
   chair motion → counterfactuals → votes.
