// ============================================================
// BRAHMO Drug Safety Engine — Core Types
// ============================================================

export interface Drug {
  id: string;
  generic_name: string;
  generic_name_normalized: string;
  drug_class: string;
  renal_dosing: RenalDosing;
}

export interface RenalDosing {
  contraindicated_below?: number;
  avoid_below?: number;
  avoid_in_ckd?: boolean;
  reduce_below?: number;
  reduce_30_60?: boolean;
  reduce_50_below?: number;
  caution_below?: number;
  adjust_below?: number;
  once_daily_below?: number;
  dose_15_30?: string;
  reduce_15_30?: string;
  reduce_15_49?: boolean;
  note?: string;
}

export interface DrugInteraction {
  id: string;
  drug_a_name: string;
  drug_b_name: string;
  drug_a_norm: string;
  drug_b_norm: string;
  severity: 'CONTRAINDICATED' | 'SEVERE' | 'MODERATE' | 'MINOR';
  mechanism: string;
  clinical_effect: string;
  management: string;
}

export interface AllergyCrossReactivity {
  allergy_class: string;
  reacts_with_class: string;
  cross_reactivity_pct: number;
  clinical_guidance: string;
}

export interface Patient {
  id: string;
  name: string;
  age: number;
  sex: 'M' | 'F';
  conditions: string[];
  medications: string[];        // display names
  med_normalized: string[];     // normalized drug ids
  allergies: string[];          // display strings
  allergy_classes: string[];    // normalized class names
  labs: Record<string, number | string>;
  vitals?: Record<string, number | string>;
  demo_tag?: string;
}

// ---- Safety Alert types ----

export type AlertSeverity =
  | 'HARD_BLOCK'    // importance 10 — non-overridable
  | 'SEVERE'
  | 'HIGH'
  | 'MODERATE'
  | 'MINOR'
  | 'INFO';

export type AlertType = 'ddi' | 'allergy' | 'cross_reactivity' | 'renal' | 'unknown_drug' | 'info';

export interface SafetyAlert {
  type: AlertType;
  severity: AlertSeverity;
  importance: number;           // 0-10 for prioritisation
  title: string;
  detail: string;
  management?: string;
  isExistingCombo?: boolean;    // flags DDIs already in patient's current meds
}

export interface CHA2DS2VAScResult {
  score: number;
  components: string[];
  annualStrokeRisk: number;     // percentage
  anticoagulationRecommended: boolean;
}

export interface EGFRResult {
  value: number;                // mL/min/1.73m²
  stage: 'normal' | 'mild' | 'moderate' | 'severe' | 'failure';
  label: string;
}

export interface SafetyEngineResult {
  checkedDrug: Drug | null;
  checkedDrugRaw: string;
  newDrugAlerts: SafetyAlert[];       // alerts for the proposed new drug
  existingComboAlerts: SafetyAlert[]; // DDIs already present in patient's meds
  egfr: EGFRResult | null;
  cha2ds2vasc: CHA2DS2VAScResult | null;
  constraintText: string;             // injected into Claude system prompt
  processingMs: number;
}

export interface ClaudeResponse {
  text: string;
  mode: 'generic' | 'enhanced';
  systemPrompt?: string;
}
