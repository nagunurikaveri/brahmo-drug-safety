// ============================================================
// BRAHMO Drug Safety Engine — Clinical Calculators
// Deterministic computation — NO AI inference
// ============================================================

import type { Patient, CHA2DS2VAScResult, EGFRResult } from './types';

// ============================================================
// eGFR — CKD-EPI 2021 (race-free equation)
// Reference: Inker et al. NEJM 2021
// ============================================================
export function calcEGFR(creatinine: number, age: number, sex: 'M' | 'F'): EGFRResult {
  const isFemale = sex === 'F';
  const kappa  = isFemale ? 0.7  : 0.9;
  const alpha  = isFemale ? -0.241 : -0.302;
  const sexMult = isFemale ? 1.012 : 1.0;

  const ratio = creatinine / kappa;
  const egfr =
    142 *
    Math.pow(Math.min(ratio, 1), alpha) *
    Math.pow(Math.max(ratio, 1), -1.200) *
    Math.pow(0.9938, age) *
    sexMult;

  const value = Math.round(egfr * 10) / 10;

  let stage: EGFRResult['stage'];
  let label: string;
  if (value >= 90)      { stage = 'normal';   label = 'Normal'; }
  else if (value >= 60) { stage = 'mild';      label = 'Mild CKD (G2)'; }
  else if (value >= 30) { stage = 'moderate';  label = 'Moderate CKD (G3)'; }
  else if (value >= 15) { stage = 'severe';    label = 'Severe CKD (G4)'; }
  else                  { stage = 'failure';   label = 'Kidney Failure (G5)'; }

  return { value, stage, label };
}

// ============================================================
// CHA₂DS₂-VASc Score
// Reference: Lip et al. Chest 2010; ESC Guidelines 2020
// ============================================================
const STROKE_RISK_BY_SCORE: Record<number, number> = {
  0: 0,
  1: 1.3,
  2: 2.2,
  3: 3.2,
  4: 4.0,
  5: 6.7,
  6: 9.8,
  7: 9.6,
  8: 12.5,
  9: 15.2,
};

export function calcCHA2DS2VASc(patient: Patient): CHA2DS2VAScResult {
  let score = 0;
  const components: string[] = [];
  const condStr = patient.conditions.join(' ').toLowerCase();

  // C — Congestive Heart Failure / LV dysfunction
  if (condStr.includes('heart failure') || condStr.includes(' hf') || condStr.includes('hf ') ||
      condStr.includes('ef ') || condStr.includes('lvsd') || condStr.includes('cardiomyopathy')) {
    score += 1;
    components.push('C: HF/LV dysfunction (+1)');
  }

  // H — Hypertension
  if (condStr.includes('hypert') || condStr.includes(' htn') || condStr.includes('htn ')) {
    score += 1;
    components.push('H: Hypertension (+1)');
  }

  // A₂ — Age ≥75 (scores 2)
  if (patient.age >= 75) {
    score += 2;
    components.push('A₂: Age ≥75 (+2)');
  } else if (patient.age >= 65) {
    // A — Age 65–74 (scores 1, counted later under Sc)
    score += 1;
    components.push('A: Age 65–74 (+1)');
  }

  // D — Diabetes mellitus
  if (condStr.includes('diabet') || condStr.includes(' dm') || condStr.includes('dm ') || condStr.includes('t2d')) {
    score += 1;
    components.push('D: Diabetes (+1)');
  }

  // S₂ — Prior Stroke / TIA / Thromboembolism (scores 2)
  if (condStr.includes('stroke') || condStr.includes('tia') || condStr.includes('thromboembol')) {
    score += 2;
    components.push('S₂: Prior Stroke/TIA (+2)');
  }

  // V — Vascular disease (prior MI, peripheral artery disease, aortic plaque)
  if (condStr.includes('vascular') || condStr.includes(' mi') || condStr.includes('peripheral art') ||
      condStr.includes('pad') || condStr.includes('cad') || condStr.includes('coronary art')) {
    score += 1;
    components.push('V: Vascular disease (+1)');
  }

  // Sc — Sex category (female adds 1, but not if score would be 0 otherwise)
  if (patient.sex === 'F' && score > 0) {
    score += 1;
    components.push('Sc: Female sex (+1)');
  }

  const clampedScore = Math.min(score, 9);
  const annualStrokeRisk = STROKE_RISK_BY_SCORE[clampedScore] ?? 15.2;

  // Anticoagulation recommended: score ≥2 in males, ≥3 in females (per ESC 2020)
  const thresholdForSex = patient.sex === 'F' ? 3 : 2;
  const anticoagulationRecommended = score >= thresholdForSex;

  return { score: clampedScore, components, annualStrokeRisk, anticoagulationRecommended };
}

// ============================================================
// Calculator registry — extend by adding here, zero code change elsewhere
// ============================================================
export const CALCULATORS = {
  egfr: {
    name: 'eGFR (CKD-EPI 2021)',
    description: 'Estimates glomerular filtration rate from creatinine, age, sex',
    compute: (data: { creatinine: number; age: number; sex: 'M' | 'F' }) =>
      calcEGFR(data.creatinine, data.age, data.sex),
  },
  cha2ds2vasc: {
    name: 'CHA₂DS₂-VASc',
    description: 'Stroke risk score for atrial fibrillation',
    compute: (patient: Patient) => calcCHA2DS2VASc(patient),
  },
} as const;
