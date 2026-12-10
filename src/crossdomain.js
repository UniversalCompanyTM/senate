// Senate — cross-domain expert CLI.
// Shows the SAME expert criteria applied to contexts NOT named in the request:
// business, geography, history, technology. (Plus the named chemistry/physics/
// biology/math via src/expert.js.)
//
//   node src/crossdomain.js

import { runAll } from "./demo/crossdomain2.js";

const out = runAll();
console.log("=".repeat(72));
console.log("  SENATE :: CROSS-DOMAIN EXPERT READING (same criteria, new contexts)");
console.log("  ground state → forward cause → sensitivity → probabilities → evidence");
console.log("=".repeat(72));

for (const [key, r] of Object.entries(out)) {
  console.log(`\n▌ ${key.toUpperCase()} :: ${r.name}`);
  console.log("-".repeat(72));
  console.log("GROUND STATE:", Object.keys(r.groundState.variables).length ? Object.entries(r.groundState.variables).slice(0, 6).map(([k, v]) => `${k}=${v}`).join(", ") : "{}");
  if (r.groundState.violated.length) console.log("  ⚠ constraint violated:", r.groundState.violated.map(v => v.detail).join("; "));
  else console.log("  ✓ all stated laws hold");
  console.log("\nSENSITIVITY (what would change it):");
  r.sensitivities.forEach((s) => console.log(s));
  console.log("\nPROBABILITY BRANCHES:");
  r.branches.forEach((b) => console.log(`  p=${b.probability}  ${b.outcome}`));
  console.log("\nEVIDENCE:");
  r.evidence.forEach((e) => console.log("  • " + e));
  console.log(`\nVERDICT: ${r.verdict}`);
}
