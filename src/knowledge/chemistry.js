// Senate — expert knowledge module: complexometric (EDTA) titration.
//
// A shallow model just does the algebra (total EDTA → excess → Zn → %).
// An *expert* first establishes the GROUND STATE of the reaction system:
//   1. What actually happens at the molecular level (M-EDTA complexes)
//   2. The conditional stability constant at the working pH (not the textbook
//      infinite-dilution value) — EDTA is a hexadentate acid H6Y, and only the
//      free Y4- form complexes strongly. So K_f' = K_f · α_Y, and α_Y depends
//      on pH. THIS is "what would change the reaction."
//   3. What the back-titration is *physically* doing (Measuring unreacted
//      EDTA by how much it complexes Mg2+ with a visible endpoint)
//   4. The indicator's role (Calmagite changes color when free metal appears)
//
// Then it computes — and, crucially, can say "here's what would happen under
// these conditions, and here's what would change it" (the counterfactuals).

// ---- first principles of EDTA complexometry --------------------------------

/**
 * EDTA is a hexadentate ligand: H6Y. It has 6 pKa values (approx):
 * pKa1..pKa6 ≈ 0.9, 1.6, 2.0, 2.67, 6.16, 10.26
 * The alpha function α_Y4- = fraction of EDTA in the free Y4- form at pH.
 * For a hexaprotic acid:
 *   α_Y4- ≈ Ka4*Ka5*Ka6 / (Ka4*Ka5*Ka6 + Ka5*Ka6*H + Ka6*H^2 + H^3 + H^4 ...)
 * In practice for pH 10 with a buffer, α_Y4- is ~0.35 (most EDTA is protonated).
 * The conditional formation constant:
 *   K_f' = K_f · α_Y4-
 * For Zn-EDTA: log K_f ≈ 16.5 → K_f ≈ 3e16. At pH 10, K_f' ≈ 3e16 * 0.35 ≈ 1e16.
 * Still huge → the complex is very stable → the endpoint is sharp.
 *
 * The expert insight: a student who only knows "EDTA + metal = complex" misses
 * that the *conditional* constant at pH 10 is what makes the reaction
 * quantitative. If pH dropped to 5, α_Y4- collapses and the reaction stops
 * being quantitative. THAT is "what would change the reaction."
 */

const PKA = [0.9, 1.6, 2.0, 2.67, 6.16, 10.26];
const LOG_KF_ZN_EDTA = 16.0;     // textbook infinite-dilution formation constant (log K_f ≈ 16.0)
const LOG_KF_MG_EDTA = 8.8;      // Mg-EDTA is much weaker than Zn-EDTA

/**
 * Fraction of EDTA in the free Y4- form at a given pH.
 * (hexaprotic acid alpha function)
 * @param {number} pH
 */
export function alphaY4(pH) {
  const H = Math.pow(10, -pH);
  // a0..a6 where a_i is the coefficient for H^(6-i) in the denominator
  // D = H^6 + Ka1*H^5 + Ka1*Ka2*H^4 + ... + Ka1*...*Ka6
  const K = PKA.map(p => Math.pow(10, -p));
  let D = Math.pow(H, 6);
  let term = 1;
  for (let i = 0; i < 6; i++) {
    term *= K[i];
    D += term * Math.pow(H, 5 - i);
  }
  const numerator = K[0] * K[1] * K[2] * K[3] * K[4] * K[5]; // Ka1..Ka6
  return numerator / D;
}

/**
 * The conditional formation constant log K_f' at pH.
 * @param {number} pH
 * @param {number} logKf — the infinite-dilution log K_f
 */
export function conditionalLogKf(pH, logKf = LOG_KF_ZN_EDTA) {
  const alpha = alphaY4(pH);
  return logKf + Math.log10(Math.max(alpha, 1e-12));
}

/**
 * Does the reaction stay quantitative at this pH? Rule of thumb: a complexometric
 * titration is quantitative when log K_f' > ~8 (a factor of 1e8 separation between
 * free and complexed metal). The expert knows the *threshold*, not just the answer.
 * @param {number} pH
 */
export function isQuantitative(pH, logKf = LOG_KF_ZN_EDTA) {
  return conditionalLogKf(pH, logKf) > 8;
}

// ---- the reaction system: simulate the back-titration landscape -----------

/**
 * Simulate the EDTA back-titration as an expert would reason about it.
 * This is "what would happen under these conditions, and what would change it."
 *
 * @param {object} scenario
 * @param {number} scenario.sampleMass — g of impure alloy
 * @param {number} scenario.flaskVolumeMl — total dilution volume
 * @param {number} scenario.aliquotMl — aliquot taken
 * @param {number} scenario.edtaMl — mL of EDTA added
 * @param {number} scenario.edtaM — M EDTA
 * @param {number} scenario.mgMl — mL of Mg2+ used in back-titration
 * @param {number} scenario.mgM — M Mg2+
 * @param {number} scenario.pH — working pH (default 10)
 * @param {number} scenario.molarMassZn — g/mol Zn
 * @returns {object} ground state + computed result + counterfactuals
 */
export function simulateBackTitration(scenario) {
  const {
    sampleMass, flaskVolumeMl, aliquotMl,
    edtaMl, edtaM, mgMl, mgM,
    pH = 10, molarMassZn = 65.38,
  } = scenario;

  // 1. GROUND STATE: what is the reaction system at this pH?
  const quant = isQuantitative(pH);
  const logKfPrime = conditionalLogKf(pH);

  // 2. Compute: moles of EDTA that actually bound Zn (the "evidence")
  const molesEdtaTotal = (edtaMl / 1000) * edtaM;
  const molesEdtaExcess = (mgMl / 1000) * mgM; // 1:1 with Mg2+, so = unreacted EDTA
  const molesZnInAliquot = Math.max(0, molesEdtaTotal - molesEdtaExcess);

  // 3. Scale from aliquot to the whole flask
  const dilutionFactor = flaskVolumeMl / aliquotMl;
  const molesZnTotal = molesZnInAliquot * dilutionFactor;
  const massZn = molesZnTotal * molarMassZn;
  const pctZn = (massZn / sampleMass) * 100;

  // 4. COUNTERFACTUALS: "what would change the reaction / the answer"
  const counterfactuals = [];
  // (a) pH sensitivity — the expert's signature move
  if (!quant) {
    counterfactuals.push(
      `PH ${pH}: the conditional constant log K_f' = ${logKfPrime.toFixed(2)} is below the ~8 threshold — the EDTA-Zn reaction is NO LONGER quantitative at this pH. The endpoint would be sluggish and the computed %Zn unreliable. This is the #1 thing that 'alters the reaction.'`
    );
  }
  // (b) Mg selectivity — Mg-EDTA is far weaker, so back-titration with Mg only works
  //     if Mg really does NOT compete for the Zn-bound EDTA. Expert check:
  const logKfMgPrime = conditionalLogKf(pH, LOG_KF_MG_EDTA);
  if (logKfMgPrime < 6) {
    counterfactuals.push(
      `PH ${pH}: log K_f'(Mg-EDTA) = ${logKfMgPrime.toFixed(2)} — the Mg back-titration endpoint would be weak; a stronger back-titrant (or a higher pH for Mg) is advisable.`
    );
  }
  // (c) dilution error propagation
  counterfactuals.push(
    `The aliquot-to-flask factor is ${dilutionFactor}×: any error in the 25.00 mL aliquot or the 250.0 mL flask volume scales the answer linearly. A 1% pipetting error in the aliquot → ~1% error in %Zn.`
  );
  // (d) impurity assumption
  counterfactuals.push(
    `The result assumes ONLY zinc in the brass complexes with EDTA at pH 10. Copper (also in brass) also forms a Zn-like 1:1 complex with EDTA — so this % is '% metal that behaves like Zn', not strictly '% Zn'. An expert would note this.`
  );

  return {
    // ground state
    groundState: {
      pH,
      alphaY4: +alphaY4(pH).toFixed(4),
      logKfPrime: +logKfPrime.toFixed(2),
      quantitative: quant,
      note: quant
        ? `At pH ${pH}, EDTA is ${Math.round(alphaY4(pH) * 100)}% in the free Y4- form and the Zn-EDTA reaction is quantitative (log K_f' = ${logKfPrime.toFixed(2)} > 8). The back-titration endpoint with Calmagite will be sharp.`
        : `At pH ${pH}, only ${Math.round(alphaY4(pH) * 100)}% of EDTA is free Y4-; the reaction is not quantitative.`,
    },
    // the computed answer (what the shallow model would just hand you)
    result: {
      molesEdtaTotal: +molesEdtaTotal.toExponential(4),
      molesEdtaExcess: +molesEdtaExcess.toExponential(4),
      molesZnInAliquot: +molesZnInAliquot.toExponential(4),
      dilutionFactor,
      molesZnTotal: +molesZnTotal.toExponential(4),
      massZnG: +massZn.toFixed(4),
      pctZn: +pctZn.toFixed(2),
    },
    // the expert's signature: "what would change it"
    counterfactuals,
    // evidence trail (provenance)
    evidence: [
      `Moles EDTA total = ${edtaMl} mL × ${edtaM} M = ${molesEdtaTotal.toExponential(4)} mol`,
      `Moles excess EDTA = moles Mg2+ = ${mgMl} mL × ${mgM} M = ${molesEdtaExcess.toExponential(4)} mol`,
      `Moles Zn in aliquot = total − excess = ${molesZnInAliquot.toExponential(4)} mol`,
      `Scale to flask (÷aliquot × flask) = ×${dilutionFactor} → ${molesZnTotal.toExponential(4)} mol`,
      `Mass Zn = ${molesZnTotal.toExponential(4)} × ${molarMassZn} = ${massZn.toFixed(4)} g`,
      `%Zn = ${massZn.toFixed(4)} / ${sampleMass} × 100 = ${pctZn.toFixed(2)}%`,
    ],
  };
}

/**
 * The full expert answer: ground state + result + counterfactuals + evidence.
 * This is the "respond like an expert, not a mere of them" deliverable.
 * @returns {string} a narrative the expert would actually say
 */
export function expertAnswer(scenario) {
  const s = simulateBackTitration(scenario);
  const L = [];
  L.push("Ground state of the reaction system:");
  L.push(`  • Working pH ${s.groundState.pH}; free-Y4 fraction α_Y = ${s.groundState.alphaY4}; conditional log K_f'(Zn-EDTA) = ${s.groundState.logKfPrime}.`);
  L.push(`  • ${s.groundState.note}`);
  L.push("");
  L.push("What happens (the evidence, step by step):");
  s.evidence.forEach(e => L.push("  • " + e));
  L.push("");
  L.push(`RESULT: the brass is ${s.result.pctZn}% zinc by mass.`);
  L.push("");
  L.push("What would change the reaction / the answer (the expert's signature):");
  s.counterfactuals.forEach(c => L.push("  • " + c));
  return L.join("\n");
}

export { LOG_KF_ZN_EDTA, LOG_KF_MG_EDTA };
