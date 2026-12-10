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

## The public API

One call composes every layer in the order that makes the result trustworthy:

```js
import { run } from "./src/senate.js";
import { buildCase } from "./src/demo/case.js";

const verdict = await run(buildCase(), {
  rounds: 2,          // committee critique rounds
  agentic: true,      // the research loop: agent plans & runs its own experiments
  expert: true,       // grade the verdict through the domain's own laws
  counterfactual: true,
});
// verdict → decision, calibratedConfidence, provenance, counterfactuals,
//          transcript, audits, agentTrace, expertReport, observations
```

`run` is the single entry point; the layers below are the parts it composes.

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
node src/main.js --offline           # deterministic committee, no model calls
node src/main.js --offline --agentic # + the research loop: agent plans & runs its own experiments
node src/mockllm.js                 # start local mock LLM (OpenAI-compatible)
node src/main.js --live-mock         # full committee against the mock LLM
node src/main.js --live-mock --agentic
```

For a real model:

```bash
export OPENAI_API_KEY=...       # any OpenAI-compatible endpoint
export OPENAI_BASE_URL=...      # optional
export OPENAI_MODEL=...        # optional
node src/main.js --agentic
```

### The agentic research loop

`--agentic` turns the committee into a **research agent**. Given a question, a
*planner* (LLM when available, heuristic otherwise) looks at the current
evidence and decides either **stop** or **run an experiment**. Experiments are
typed:

- `reprobe` — re-examine a specific signal and emit a fresh observation
- `counterfactual` — simulate a perturbation and measure the decision delta
- `log-window` — scan for operator actions to test the benign/noise case
- `topology-expand` — widen the causal neighborhood around a suspect node

The loop runs until the planner is confident, the budget is spent, or the
devil's-advocate strength decays below threshold. The whole trace is rendered
in the report and serialized in `out/verdict.json` as `verdict.agentTrace`.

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

## The expert layer: reasoning FROM THE WORLD FORWARD

The deepest critique of current AI: it pattern-matches the *algebra* of a
problem and answers backward from the expected result. A genuine expert — the
Aristotle/Newton/Einstein move — first establishes the **ground state** of the
system (the laws, the forces, the equilibria), reasons **forward** ("this is
what would happen under these conditions"), identifies the **levers**
("what would change it"), and attaches **evidence** so the claim is checkable.

SENATE implements that move in two tiers:

**Tier 1 — Domain experts** (`src/knowledge/`): pre-built, physics-grounded
modules for the domains you named.

| Domain | Module | What it encodes |
|---|---|---|
| Chemistry | `chemistry.js` | EDTA complexometry: the α_Y4- fraction at pH, the *conditional* stability constant, back-titration physics |
| Physics | `physics.js` | Newtonian free-fall + collision: energy & momentum conservation, drag, restitution |
| Biology | `biology.js` | Logistic population dynamics: carrying capacity, predation, equilibria |
| Math | `math.js` | Taylor-series analysis: convergence, singularities, remainder bounds |

Run the chemistry expert on the titration problem you posed:

```bash
node src/expert.js --demo
```

It opens with the **ground state** — *"At pH 10, only 35% of EDTA is in the
free Y4- form; the conditional log K_f' = 16.05, so the reaction is
quantitative"* — computes the evidence trail, gives **36.82% Zn**, and closes
with the **expert's signature**: what would change it (pH collapsing α_Y, the
copper-in-brass confound, pipetting error propagation).

**Tier 2 — The generic engine** (`src/expertEngine.js`): the *same* criteria,
domain-agnostic. You describe any system as a `Scenario` (variables + a
response function + candidate branches + constraints) and the engine returns a
ground-state reading, a forward trace, a **sensitivity analysis** (which
variable is the high-lever), a **probability distribution** over the branches,
and the evidence trail. This is what lets the criteria transfer to contexts
you *didn't* name:

```bash
node src/crossdomain.js
```

applies the identical expert move to **business** (firm pricing, elasticity),
**geography** (watershed flood discharge, the runoff coefficient as the
lever), **history** (population after a mortality transition), and
**technology** (energy efficiency & the Jevons rebound). The engine finds the
high-lever variable in each — the runoff coefficient in geography, the demand
elasticity in technology — and says so, with the evidence.

To add a new domain, drop a module in `src/knowledge/`, register it in
`src/knowledge/index.js`, and it joins the committee automatically. Or, for a
quick custom context, write a `Scenario` and call `expertRead()` — no
registration needed.

The sharpest critique of modern AI systems: they *write and edit code without
ever running it*, they *generate media that treats the world as fantasy*
(forgetting gravity, pressure, energy conservation), and they *can't make
realistic voices*. SENATE answers this with a **world-model + self-audit**
layer:

- **`src/worldmodel.js`** — a compact physics & plausibility engine. It owns
  *constraints* (energy non-creation, gravity direction, pressure/temp
  bounds, audio formant ranges) and a *prior over possibility branches*.
  `WorldModel.distribute()` turns a set of candidate worlds into a
  probability distribution; `WorldModel.expected()` computes the
  probability-weighted expectation instead of one guess.
- **`src/verify.js`** — the "run it and see" harness. `verify()` executes a
  candidate's *claimed* values and reports mismatches. `simulate()` explores
  N random branches through a transition and reports the most-likely outcome
  + distribution. `stressTest()` re-runs a check N times to measure
  reproducibility.
- **`src/agents/selfaudit.js`** — the committee *does not trust itself*.
  Before the final verdict is accepted, every major claim is run through an
  audit spec: execution check, world-model check, possibility distribution,
  and optional stress test. The final confidence is **gated** by the audit —
  if the audit fails, the confidence is *lowered*, not the model's raw guess.
- **`src/demo/crossdomain.js`** — showcases the same engine across three
  domains where AI is known to be weak:
  - **audio** — checks a "realistic voice" candidate against f0 / formant /
    syllable-rate constraints,
  - **physics** — checks a simulated free-fall against energy conservation
    and gravity direction,
  - **code** — checks a generated patch against the test suite the author
    *claims* it satisfies (by actually running the check).

The demo intentionally *fails* the physics audit (energy not conserved) to
show the world-model catching a "fantasy world" — and *passes* the audio and
code audits to show the same engine validating realistic artifacts.
