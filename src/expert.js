// Senate — expert CLI.
// Answers a domain question (chemistry, physics, ...) like an expert would:
// establishes the ground state, computes, and says what would change it.
//
//   node src/expert.js --demo        # runs the built-in titration example
//   node src/expert.js "your question"

import { expertSimulate, listDomains } from "./simulate.js";

const args = process.argv.slice(2);
const demo = args.includes("--demo");
const question = args.filter((a) => !a.startsWith("--")).join(" ");

function printExpert(out, title) {
  console.log("=".repeat(72));
  console.log("  SENATE :: " + title);
  console.log("=".repeat(72));
  console.log(out.answer);
  console.log("\nRegistered expert domains:", Object.values(out.available).map((a) => a.name).join(" · "));
}

if (demo || !question) {
  // The built-in expert demo: the exact titration problem.
  const input = {
    sampleMass: 1.25,
    flaskVolumeMl: 250.0,
    aliquotMl: 25.0,
    edtaMl: 35.0,
    edtaM: 0.025,
    mgMl: 11.4,
    mgM: 0.015,
    pH: 10,
    molarMassZn: 65.38,
  };
  const out = expertSimulate(
    "A 1.250 g sample of impure brass (zinc) is dissolved, diluted to 250.0 mL; a 25.00 mL aliquot buffered to pH 10 is treated with 35.00 mL of 0.02500 M EDTA; excess EDTA back-titrated with 11.40 mL of 0.01500 M Mg2+ (Calmagite). Calculate %Zn.",
    input,
    "chemistry"
  );
  printExpert(out, "CHEMISTRY EXPERT — EDTA back-titration of brass");
} else {
  const out = expertSimulate(question, {}, null);
  printExpert(out, `${out.name ?? out.domain} EXPERT`);
}
