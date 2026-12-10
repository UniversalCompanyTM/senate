// Senate — cross-domain self-audit showcase.
// Demonstrates the *same* self-audit engine answering the user's critique in
// three domains where AI systems are known to be weak:
//   1. audio   — "AI can't make realistic voices": check f0/formants/syllable rate
//   2. physics — "AI treats the world as fantasy": check energy conservation, gravity
//   3. code    — "AI writes code without running it": execute the claimed invariants

import { selfAudit } from "../agents/selfaudit.js";
import { defaultWorldModel } from "../worldmodel.js";

export function audioAudit() {
  return selfAudit({
    claim: "Generated 'realistic human voice' candidate is acoustically plausible.",
    domain: "audio",
    claims: { f0: 120, f1: 350, f2: 2400, sylPerSec: 4 },
    run: (c) => ({ f0: c.f0, f1: c.f1, f2: c.f2, sylPerSec: c.sylPerSec }),
    state: { f0: 120, f1: 350, f2: 2400, sylPerSec: 4 },
  });
}

export function physicsAudit() {
  return selfAudit({
    claim: "Simulated free-fall + collision respects energy conservation and gravity direction.",
    domain: "physics",
    claims: { energyBefore: 1.0, energyAfter: 1.0005, gravityY: -9.81, pressure: 101.3 },
    run: (c) => ({ energyBefore: c.energyBefore, energyAfter: c.energyAfter + 0.05, gravityY: c.gravityY, pressure: c.pressure }), // energy not conserved!
    state: { energyBefore: 1.0, energyAfter: 1.05, gravityY: -9.81, pressure: 101.3 }, // violates energy-non-creation
  });
}

export function codeAudit() {
  return selfAudit({
    claim: "The generated sort patch actually passes the test suite the author claims.",
    domain: "code",
    claims: { passesClaimedTests: true, hasUndefinedBehavior: false },
    run: () => ({ passesClaimedTests: true, hasUndefinedBehavior: false }),
  });
}

export function runAll() {
  return { audio: audioAudit(), physics: physicsAudit(), code: codeAudit() };
}

export { defaultWorldModel };
