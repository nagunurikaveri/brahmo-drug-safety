// ============================================================
// BRAHMO Drug Safety Engine — Core Safety Checks
//
// ALL checks are deterministic database lookups.
// NO AI inference in this module.
// Runs in ~10-50ms, before any LLM call.
// ============================================================

import { createClient } from '@supabase/supabase-js';
import { calcEGFR, calcCHA2DS2VASc } from './calculators';
import type {
  Drug, DrugInteraction, AllergyCrossReactivity,
  Patient, SafetyAlert, AlertSeverity,
  SafetyEngineResult, EGFRResult, CHA2DS2VAScResult,
} from './types';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// ============================================================
// In-memory cache — loaded once per server cold start
// Adding a new drug to DB picks it up on next restart (or cache TTL)
// ============================================================
let _drugCache: Drug[] | null = null;
let _ddiCache: DrugInteraction[] | null = null;
let _allergyCache: AllergyCrossReactivity[] | null = null;
let _cacheLoadedAt: number = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

async function getCache() {
  const now = Date.now();
  if (_drugCache && (now - _cacheLoadedAt) < CACHE_TTL_MS) {
    return { drugs: _drugCache, ddis: _ddiCache!, allergies: _allergyCache! };
  }

  const [drugsRes, ddisRes, allergyRes] = await Promise.all([
    supabase.from('drugs').select('*'),
    supabase.from('drug_interactions_bidirectional').select('*'),
    supabase.from('allergy_cross_reactivity').select('*'),
  ]);

  if (drugsRes.error) throw new Error(`Drug cache load failed: ${drugsRes.error.message}`);
  if (ddisRes.error)  throw new Error(`DDI cache load failed: ${ddisRes.error.message}`);

  _drugCache = drugsRes.data as Drug[];
  _ddiCache  = ddisRes.data as DrugInteraction[];
  _allergyCache = (allergyRes.data ?? []) as AllergyCrossReactivity[];
  _cacheLoadedAt = now;

  console.log(`[SafetyEngine] Cache loaded: ${_drugCache.length} drugs, ${_ddiCache.length} DDI pairs`);
  return { drugs: _drugCache, ddis: _ddiCache, allergies: _allergyCache };
}

// ============================================================
// Drug lookup — fuzzy match by normalized name or drug class
// ============================================================
function findDrug(nameRaw: string, drugs: Drug[]): Drug | null {
  const n = normalizeName(nameRaw);
  return (
    drugs.find(d => d.generic_name_normalized === n) ??
    drugs.find(d => d.generic_name.toLowerCase().includes(nameRaw.toLowerCase())) ??
    null
  );
}

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

function severityToImportance(sev: AlertSeverity): number {
  const map: Record<AlertSeverity, number> = {
    HARD_BLOCK: 10,
    SEVERE:      8,
    HIGH:        7,
    MODERATE:    5,
    MINOR:       3,
    INFO:        1,
  };
  return map[sev] ?? 0;
}

// ============================================================
// CHECK 1: Drug-Drug Interactions
// ============================================================
export async function checkDrugInteractions(
  newDrugName: string,
  currentMedNormalized: string[],
  drugs: Drug[],
  ddis: DrugInteraction[]
): Promise<SafetyAlert[]> {
  const newDrug = findDrug(newDrugName, drugs);
  if (!newDrug) {
    return [{
      type: 'unknown_drug',
      severity: 'INFO',
      importance: 1,
      title: `Drug not found: "${newDrugName}"`,
      detail: 'This drug is not in the safety database. Interaction check skipped — verify manually.',
      management: 'Check drug name spelling, or add drug to the database.',
    }];
  }

  const alerts: SafetyAlert[] = [];

  for (const medNorm of currentMedNormalized) {
    const ddi = ddis.find(
      d => d.drug_a_norm === newDrug.generic_name_normalized && d.drug_b_norm === medNorm
    );
    if (!ddi) continue;

    const severity: AlertSeverity =
      ddi.severity === 'CONTRAINDICATED' || ddi.severity === 'SEVERE' ? 'SEVERE' : ddi.severity as AlertSeverity;

    alerts.push({
      type: 'ddi',
      severity,
      importance: severityToImportance(severity),
      title: `DDI: ${ddi.drug_a_name} + ${ddi.drug_b_name}`,
      detail: `${ddi.mechanism} → ${ddi.clinical_effect}`,
      management: ddi.management,
    });
  }

  return alerts.sort((a, b) => b.importance - a.importance);
}

// ============================================================
// CHECK 2: Allergy Conflicts (direct + cross-reactivity)
// ============================================================
export function checkAllergyConflicts(
  newDrugName: string,
  patientAllergyClasses: string[],
  drugs: Drug[],
  crossReactivity: AllergyCrossReactivity[]
): SafetyAlert[] {
  const newDrug = findDrug(newDrugName, drugs);
  if (!newDrug) return [];

  const alerts: SafetyAlert[] = [];

  for (const allergyClass of patientAllergyClasses) {
    const allergNorm = normalizeName(allergyClass);

    // Direct class match — HARD BLOCK
    if (normalizeName(newDrug.drug_class) === allergNorm || newDrug.generic_name_normalized === allergNorm) {
      alerts.push({
        type: 'allergy',
        severity: 'HARD_BLOCK',
        importance: 10,
        title: `ALLERGY BLOCK: ${newDrug.generic_name} — patient allergic to ${allergyClass}`,
        detail: `${newDrug.generic_name} is a ${newDrug.drug_class} — direct class match with documented allergy.`,
        management: 'ABSOLUTE CONTRAINDICATION. Do not prescribe. Choose alternative drug class.',
      });
      continue;
    }

    // Cross-reactivity lookup
    const cr = crossReactivity.find(
      r => normalizeName(r.allergy_class) === allergNorm &&
           normalizeName(r.reacts_with_class) === normalizeName(newDrug.drug_class)
    );
    if (!cr) continue;

    if (cr.cross_reactivity_pct >= 50) {
      alerts.push({
        type: 'cross_reactivity',
        severity: 'SEVERE',
        importance: 8,
        title: `Cross-reactivity: ${newDrug.generic_name} / ${allergyClass} allergy (${cr.cross_reactivity_pct}%)`,
        detail: cr.clinical_guidance,
        management: `Avoid — high cross-reactivity rate. ${cr.clinical_guidance}`,
      });
    } else if (cr.cross_reactivity_pct >= 1) {
      alerts.push({
        type: 'cross_reactivity',
        severity: 'MODERATE',
        importance: 5,
        title: `Cross-reactivity: ${newDrug.generic_name} / ${allergyClass} allergy (${cr.cross_reactivity_pct}%)`,
        detail: cr.clinical_guidance,
        management: cr.clinical_guidance,
      });
    } else if (cr.cross_reactivity_pct > 0) {
      alerts.push({
        type: 'cross_reactivity',
        severity: 'INFO',
        importance: 2,
        title: `Low cross-reactivity: ${newDrug.generic_name} (<${cr.cross_reactivity_pct}% with ${allergyClass} allergy)`,
        detail: cr.clinical_guidance,
        management: cr.clinical_guidance,
      });
    }
  }

  return alerts.sort((a, b) => b.importance - a.importance);
}

// ============================================================
// CHECK 3: Renal Dosing
// ============================================================
export function checkRenalDosing(
  newDrugName: string,
  egfr: number,
  drugs: Drug[]
): SafetyAlert[] {
  const newDrug = findDrug(newDrugName, drugs);
  if (!newDrug) return [];

  const r = newDrug.renal_dosing;
  const alerts: SafetyAlert[] = [];

  if (r.contraindicated_below && egfr < r.contraindicated_below) {
    alerts.push({
      type: 'renal',
      severity: 'HARD_BLOCK',
      importance: 9,
      title: `${newDrug.generic_name} CONTRAINDICATED — eGFR ${egfr} (threshold <${r.contraindicated_below})`,
      detail: r.note ?? `This drug is contraindicated when eGFR is below ${r.contraindicated_below} mL/min.`,
      management: 'Do not prescribe. Choose a renally-safe alternative.',
    });
  } else if (r.avoid_below && egfr < r.avoid_below) {
    alerts.push({
      type: 'renal',
      severity: 'SEVERE',
      importance: 8,
      title: `${newDrug.generic_name} — AVOID at eGFR ${egfr} (threshold <${r.avoid_below})`,
      detail: r.note ?? `Should be avoided when eGFR is below ${r.avoid_below}.`,
      management: 'Avoid use. Select alternative drug.',
    });
  } else if (r.avoid_in_ckd && egfr < 60) {
    alerts.push({
      type: 'renal',
      severity: 'SEVERE',
      importance: 7,
      title: `${newDrug.generic_name} (NSAID) — AVOID in CKD (eGFR ${egfr})`,
      detail: 'NSAIDs cause afferent arteriolar vasoconstriction, reducing GFR further. Risk of acute kidney injury.',
      management: 'Use Paracetamol for analgesia. Avoid all NSAIDs in CKD.',
    });
  } else if (r.reduce_30_60 && egfr < 60) {
    const doseSuggestion = (egfr < 30 && r.dose_15_30) ? ` Recommended: ${r.dose_15_30}.` : '';
    alerts.push({
      type: 'renal',
      severity: egfr < 30 ? 'HIGH' : 'MODERATE',
      importance: egfr < 30 ? 7 : 5,
      title: `${newDrug.generic_name} — dose reduction required (eGFR ${egfr})`,
      detail: r.note ?? `This drug is renally cleared and requires dose adjustment at eGFR <60.${doseSuggestion}`,
      management: doseSuggestion || `Reduce dose according to eGFR. Consult renal dosing guidelines.`,
    });
  } else if (r.reduce_below && egfr < r.reduce_below) {
    alerts.push({
      type: 'renal',
      severity: 'MODERATE',
      importance: 5,
      title: `${newDrug.generic_name} — dose reduction required (eGFR ${egfr} < ${r.reduce_below})`,
      detail: r.note ?? `Dose reduction required when eGFR is below ${r.reduce_below}.`,
      management: 'Reduce dose. Monitor renal function.',
    });
  } else if (r.reduce_50_below && egfr < r.reduce_50_below) {
    alerts.push({
      type: 'renal',
      severity: 'MODERATE',
      importance: 5,
      title: `${newDrug.generic_name} — 50% dose reduction at eGFR ${egfr}`,
      detail: r.note ?? `Reduce dose by 50% when eGFR is below ${r.reduce_50_below}.`,
      management: '50% dose reduction required.',
    });
  } else if (r.caution_below && egfr < r.caution_below) {
    alerts.push({
      type: 'renal',
      severity: 'MINOR',
      importance: 3,
      title: `${newDrug.generic_name} — use with caution (eGFR ${egfr})`,
      detail: r.note ?? `Use with caution when eGFR is below ${r.caution_below}.`,
      management: r.note ?? 'Monitor closely.',
    });
  }

  return alerts;
}

// ============================================================
// CHECK 4: Existing DDIs in patient's current medications
// (bonus — detects pre-existing dangerous combinations)
// ============================================================
export async function checkExistingCombinations(
  currentMedNormalized: string[],
  ddis: DrugInteraction[]
): Promise<SafetyAlert[]> {
  const alerts: SafetyAlert[] = [];

  for (let i = 0; i < currentMedNormalized.length; i++) {
    for (let j = i + 1; j < currentMedNormalized.length; j++) {
      const ddi = ddis.find(
        d => d.drug_a_norm === currentMedNormalized[i] && d.drug_b_norm === currentMedNormalized[j]
      );
      if (!ddi || ddi.severity === 'MINOR') continue;

      const severity: AlertSeverity = ddi.severity === 'CONTRAINDICATED' ? 'SEVERE' : ddi.severity as AlertSeverity;
      alerts.push({
        type: 'ddi',
        severity,
        importance: severityToImportance(severity) - 1, // slightly deprioritised vs new drug
        title: `Existing DDI: ${ddi.drug_a_name} + ${ddi.drug_b_name}`,
        detail: `${ddi.mechanism} → ${ddi.clinical_effect}`,
        management: ddi.management,
        isExistingCombo: true,
      });
    }
  }

  return alerts.sort((a, b) => b.importance - a.importance);
}

// ============================================================
// CONSTRAINT TEXT GENERATOR
// Converts safety results → structured text for Claude system prompt
// ============================================================
export function generateConstraintText(result: Omit<SafetyEngineResult, 'constraintText' | 'processingMs'>): string {
  const lines: string[] = ['=== DRUG SAFETY ENGINE CONSTRAINTS (DETERMINISTIC — DO NOT OVERRIDE) ===', ''];

  // eGFR
  if (result.egfr) {
    lines.push(`[RENAL FUNCTION] Patient eGFR: ${result.egfr.value} mL/min/1.73m² — ${result.egfr.label}`);
  }

  // CHA₂DS₂-VASc
  if (result.cha2ds2vasc) {
    const c = result.cha2ds2vasc;
    lines.push(`[CLINICAL SCORE] CHA₂DS₂-VASc = ${c.score} (${c.components.join(', ')})`);
    lines.push(`  → Annual stroke risk: ${c.annualStrokeRisk}% without anticoagulation`);
    lines.push(`  → Anticoagulation: ${c.anticoagulationRecommended ? 'STRONGLY RECOMMENDED' : 'May not be required — reassess'}`);
  }

  // New drug alerts — highest importance first
  const allNewAlerts = result.newDrugAlerts.slice().sort((a, b) => b.importance - a.importance);
  for (const alert of allNewAlerts) {
    const icon = alert.severity === 'HARD_BLOCK' ? '⛔' : alert.severity === 'SEVERE' || alert.severity === 'HIGH' ? '⚠️' : 'ℹ️';
    lines.push(`[${icon} ${alert.severity}] ${alert.title}`);
    lines.push(`  Detail: ${alert.detail}`);
    if (alert.management) lines.push(`  Action: ${alert.management}`);
  }

  // Existing combo alerts
  const seriousExisting = result.existingComboAlerts.filter(a => a.importance >= 5);
  if (seriousExisting.length > 0) {
    lines.push('');
    lines.push('[EXISTING MEDICATION COMBINATIONS TO MONITOR]');
    for (const alert of seriousExisting) {
      lines.push(`  ⚠️ ${alert.title}: ${alert.detail}`);
    }
  }

  lines.push('');
  lines.push('You MUST acknowledge all ⛔ HARD BLOCK items. Never suggest a HARD_BLOCK drug.');
  lines.push('Incorporate ⚠️ warnings into your clinical recommendation.');
  lines.push('=== END SAFETY CONSTRAINTS ===');

  return lines.join('\n');
}

// ============================================================
// MAIN ENTRY POINT — runs all 4 checks in parallel
// ============================================================
export async function runSafetyEngine(
  proposedDrug: string,
  patient: Patient
): Promise<SafetyEngineResult> {
  const start = Date.now();
  const { drugs, ddis, allergies } = await getCache();

  // Resolve eGFR
  let egfr: EGFRResult | null = null;
  if (patient.labs.egfr) {
    const v = Number(patient.labs.egfr);
    egfr = calcEGFR(Number(patient.labs.cr ?? 1), patient.age, patient.sex);
    egfr = { ...egfr, value: v }; // prefer stored value if available
  } else if (patient.labs.cr) {
    egfr = calcEGFR(Number(patient.labs.cr), patient.age, patient.sex);
  }

  // CHA₂DS₂-VASc — only compute if patient has AF or query suggests it
  let cha2ds2vasc: CHA2DS2VAScResult | null = null;
  const hasAF = patient.conditions.some(c => c.toLowerCase().includes('fibrillation') || c.toLowerCase().includes(' af'));
  if (hasAF) {
    cha2ds2vasc = calcCHA2DS2VASc(patient);
  }

  const checkedDrug = findDrug(proposedDrug, drugs);

  // Run all checks in parallel
  const [ddiAlerts, allergyAlerts, existingAlerts] = await Promise.all([
    checkDrugInteractions(proposedDrug, patient.med_normalized, drugs, ddis),
    Promise.resolve(checkAllergyConflicts(proposedDrug, patient.allergy_classes, drugs, allergies)),
    checkExistingCombinations(patient.med_normalized, ddis),
  ]);

  const renalAlerts = egfr
    ? checkRenalDosing(proposedDrug, egfr.value, drugs)
    : [];

  // Deduplicate and merge: allergy first, then DDI, then renal
  const newDrugAlerts = [...allergyAlerts, ...ddiAlerts, ...renalAlerts]
    .sort((a, b) => b.importance - a.importance);

  const partial = { checkedDrug, checkedDrugRaw: proposedDrug, newDrugAlerts, existingComboAlerts: existingAlerts, egfr, cha2ds2vasc };
  const constraintText = generateConstraintText(partial);

  return {
    ...partial,
    constraintText,
    processingMs: Date.now() - start,
  };
}
