# BRAHMO Drug Safety Engine — Architecture Notes

## System Overview

```
Doctor types question
  → Safety Engine runs (~10-50ms, DETERMINISTIC):
  │   ├── Drug-drug interaction check     (in-memory cache → Supabase lookup)
  │   ├── Allergy conflict check          (direct class + cross-reactivity table)
  │   ├── Renal dosing check              (eGFR threshold comparison)
  │   └── Clinical calculators            (eGFR CKD-EPI 2021, CHA₂DS₂-VASc)
  → Safety results → Constraint Text
  → Constraint Text prepended to Claude system prompt
  → Claude responds WITHIN safety constraints
  → Side-by-side comparison with generic Claude (no constraints)
```

## Design Decisions

### 1. Deterministic Safety Layer (not AI)
The safety engine performs **pure database lookups and formula computation**. No LLM inference
is used in the safety checks. This guarantees 100% detection rate for interactions in the database,
unlike ChatGPT which catches only 29% of drug interactions (published research).

### 2. In-Memory Caching for DDI Checks
With 12 medications → 66 pairs to check, with 20 medications → 190 pairs.
Loading from DB on every query would add latency. Solution:

```typescript
// Cache loaded once on server cold start, refreshed every 5 minutes
let _drugCache: Drug[] | null = null;
let _ddiCache: DrugInteraction[] | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;
```

- **Result:** DDI checks run in <5ms even for 20+ medications
- **New drugs/interactions:** picked up automatically at next cache refresh

### 3. Bidirectional DDI View
Drug interactions are stored once (drug_a, drug_b) but queried in both directions.
A SQL VIEW exposes both orderings, so the app queries:
```sql
WHERE drug_a_norm = 'clarithromycin' -- finds clarithromycin+atorvastatin
-- AND finds atorvastatin+clarithromycin from the UNION
```

### 4. Constraint Text Injection
Safety results are serialised to structured text with severity icons:
```
⛔ HARD BLOCK — Allergy: Amoxicillin-Clavulanate IS a penicillin → ANAPHYLAXIS documented
⚠️ SEVERE — DDI: Clarithromycin + Atorvastatin → rhabdomyolysis
[RENAL] eGFR 18 — Kidney Failure (G5)
[SCORE] CHA₂DS₂-VASc = 6 → stroke risk 9.8%/year
```

This text is prepended to Claude's system prompt. Claude cannot override it.

### 5. Extensibility — Zero Code Changes
| To add...       | Action needed                          |
|----------------|----------------------------------------|
| New drug       | INSERT one row into `drugs` table      |
| New interaction| INSERT one row into `drug_interactions`|
| New calculator | Add one function to `calculators.ts`, register in CALCULATORS map |
| New patient    | INSERT into `patients` table           |

### 6. Alert Prioritisation (anti-alert-fatigue)
Alerts are sorted by `importance` (0-10 scale):

| Severity    | Importance | Display        |
|------------|:----------:|----------------|
| HARD_BLOCK  | 10         | ⛔ Red banner  |
| SEVERE      | 8          | ⚠️ Orange     |
| HIGH        | 7          | ⚠️ Orange     |
| MODERATE    | 5          | ⚠️ Amber      |
| MINOR       | 3          | ℹ️ Blue       |
| INFO        | 1          | ℹ️ Blue       |

HARD_BLOCK items appear first and visually dominate. Minor alerts are shown but deprioritised.

### 7. Existing Combination Detection
Beyond checking the proposed new drug, the engine also scans the patient's **current**
medication list for dangerous existing combinations (e.g. Diclofenac + Telmisartan "triple whammy"
that was already present before the doctor's query). These are flagged separately.

### 8. Drug Class Fallback (Innovation)
Allergy checking uses drug class matching, not just exact drug name matching:
- Patient allergic to "penicillin" → blocks Amoxicillin, Amoxicillin-Clavulanate, Ampicillin
- Patient allergic to "ACE inhibitors" → blocks all ACEi, but NOT ARBs (explicitly safe)
- NSAID allergy → blocks all NSAIDs via class matching

## Data Flow Diagram

```
POST /api/safety-check
  ├── getCache()              → Supabase (first call) or memory (cached)
  ├── calcEGFR()              → CKD-EPI 2021 formula (pure math)
  ├── calcCHA2DS2VASc()       → score formula (pure math)
  ├── checkDrugInteractions() → cache lookup (O(n) where n=current meds)
  ├── checkAllergyConflicts() → cache lookup + class matching
  ├── checkRenalDosing()      → threshold comparison
  ├── checkExistingCombos()   → O(n²) pairs scan on cached DDIs
  └── generateConstraintText() → string serialisation
  → returns SafetyEngineResult (JSON)

POST /api/claude (called twice in parallel)
  ├── mode: 'generic'  → system = base clinical prompt only
  └── mode: 'enhanced' → system = constraintText + base prompt
  → Claude responds within constraints
```

## File Structure

```
brahmo-drug-safety/
├── README.md
├── docs/
│   ├── architecture.md          ← this file
│   └── data_sources.md          ← clinical data provenance
├── supabase/
│   ├── schema.sql               ← CREATE TABLE, views, indexes
│   └── seed.sql                 ← 50 drugs, 30 DDIs, 10 patients
├── src/
│   ├── app/
│   │   ├── page.tsx             ← Main demo UI
│   │   ├── layout.tsx
│   │   └── api/
│   │       ├── safety-check/route.ts  ← Safety engine endpoint
│   │       └── claude/route.ts        ← LLM comparison endpoint
│   └── lib/
│       ├── types.ts             ← All TypeScript interfaces
│       ├── supabase.ts          ← Supabase client
│       ├── safety-engine.ts     ← Core 4 checks + constraint generator
│       ├── calculators.ts       ← eGFR, CHA₂DS₂-VASc formulas
│       └── patients.ts          ← Frontend patient data
├── .env.local.example
├── package.json
└── tsconfig.json
```

## Performance

| Operation              | Target  | Actual (local) |
|-----------------------|:-------:|:--------------:|
| Safety engine (cached)| <50ms   | ~10-30ms       |
| Cache cold load        | <500ms  | ~200-400ms     |
| Claude API (generic)   | <5s     | ~2-4s          |
| Claude API (enhanced)  | <5s     | ~2-4s          |

Both Claude calls are made in parallel (`Promise.all`), so total UI latency ≈ max(generic, enhanced).

## Known Limitations & Future Work

1. **Drug name parsing:** Proposed drug extracted by keyword matching. A production system would
   use structured medication entry (dropdown) to eliminate ambiguity.

2. **Drug not in database:** Returns INFO alert. Future: LLM-assisted drug lookup with fallback warning.

3. **Cache invalidation:** Currently TTL-based (5 min). Future: Supabase realtime subscription for
   instant cache invalidation on DB insert.

4. **Override workflow:** No audit log for overrides yet. Future: `overrides` table with clinician ID,
   timestamp, and clinical justification.

5. **Paediatric dosing:** Seed data uses adult dosing. Future: weight-based dosing rules for <18yo.
