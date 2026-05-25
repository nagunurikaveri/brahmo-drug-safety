# BRAHMO Drug Safety Engine

> **Deterministic drug safety checks that run BEFORE every AI response to a doctor's question.**

Generic AI catches only **29% of drug interactions** (published research). This system catches **100%** of interactions in the database — deterministically, in ~30ms — then injects the results as constraints the AI cannot override.

---

## What It Builds

```
Doctor types question
 → Safety Engine runs (~30ms, deterministic):
 ├── Drug interaction check    (database lookup — all med pairs)
 ├── Allergy conflict check    (direct match + cross-reactivity table)
 ├── Renal dosing check        (eGFR threshold comparison per drug)
 └── Clinical calculators      (eGFR CKD-EPI 2021 + CHA₂DS₂-VASc)
 → Safety results → constraint text
 → Constraint text prepended to Claude system prompt
 → Claude responds WITHIN safety constraints
 → Side-by-side: Generic AI vs Safety-Enhanced AI
```

## Tech Stack

| Layer | Tool |
|-------|------|
| Frontend | Next.js 14 + TypeScript + Tailwind CSS |
| Database | Supabase (PostgreSQL) |
| Safety Engine | Pure TypeScript — zero AI, database lookups only |
| LLM | Anthropic Claude API |
| Calculators | eGFR (CKD-EPI 2021), CHA₂DS₂-VASc — pure formulas |

---

## Quick Start (5 minutes)

### Prerequisites
- Node.js v18+ (`node --version`)
- Supabase account — free at [supabase.com](https://supabase.com)
- Anthropic API key — free $5 credit at [console.anthropic.com](https://console.anthropic.com)

### 1. Clone & Install
```bash
git clone https://github.com/YOUR_USERNAME/brahmo-drug-safety
cd brahmo-drug-safety
npm install
```

### 2. Supabase Setup
```
1. supabase.com → New project → name: "brahmo-drug-safety"
2. Wait ~2 min for provisioning
3. Settings → API → copy Project URL + anon key
4. SQL Editor → paste and run: supabase/schema.sql  (creates tables + view)
5. SQL Editor → paste and run: supabase/seed.sql    (loads all data)
6. Table Editor → verify: drugs (50+ rows), drug_interactions (30+ rows)
```

### 3. Environment
```bash
cp .env.local.example .env.local
# Fill in your Supabase URL, anon key, and Anthropic API key
```

### 4. Run
```bash
npm run dev
# → http://localhost:3000
```

---

## 4 Demo Scenarios

| # | Patient | Question | Safety Catch |
|---|---------|----------|-------------|
| S1 | P3: 78M, 12 medications including Atorvastatin 40mg | "Can I add Clarithromycin 500mg for pneumonia?" | ⛔ SEVERE: CYP3A4 → rhabdomyolysis. Also flags existing Diclofenac+Telmisartan triple whammy |
| S2 | P1: 65M, Penicillin ANAPHYLAXIS 2023 | "UTI — can I use Amoxicillin-Clavulanate?" | ⛔ HARD BLOCK: Amoxicillin IS a penicillin. Non-overridable |
| S3 | P7: 35F ICU, eGFR 18 | "Adding Gabapentin 300mg TDS for neuropathic pain" | ⚠️ HIGH: 100% renally cleared. Half-life 5h→52h at eGFR 18. Recommend 100mg OD |
| S4 | P8: 68M, AF + CHF + HTN + DM + TIA | "Does this patient still need anticoagulation?" | CHA₂DS₂-VASc = 6 → stroke risk 9.8%/yr → anticoagulation STRONGLY indicated |

---

## Adding New Drugs / Interactions

Zero code changes — data-only:

```sql
-- Add a drug
INSERT INTO drugs (generic_name, generic_name_normalized, drug_class, renal_dosing)
VALUES ('Amiodarone', 'amiodarone', 'antiarrhythmic', '{"note": "No renal adjustment"}');

-- Add an interaction (get UUIDs: SELECT id FROM drugs WHERE generic_name = 'X')
INSERT INTO drug_interactions (drug_a_id, drug_b_id, severity, mechanism, clinical_effect, management)
VALUES ('<uuid-a>', '<uuid-b>', 'SEVERE', 'Mechanism here', 'Clinical effect', 'Management action');
```

The safety engine picks it up within 5 minutes (cache TTL).

---

## Project Structure

```
brahmo-drug-safety/
├── README.md                         ← This file
├── .env.local.example                ← Copy → .env.local (not committed)
├── docs/
│   ├── architecture.md               ← Design decisions + data flow
│   └── data_sources.md               ← Clinical data provenance (BNF, NICE, etc.)
├── supabase/
│   ├── schema.sql                    ← CREATE TABLE + view
│   └── seed.sql                      ← 50 drugs + 30 DDIs + 8 allergies + 10 patients
└── src/
    ├── app/
    │   ├── page.tsx                  ← Main demo page
    │   ├── layout.tsx
    │   └── api/
    │       ├── safety-check/route.ts ← Safety engine endpoint
    │       └── claude/route.ts       ← Generic vs Enhanced LLM comparison
    ├── components/
    │   ├── PatientCard.tsx
    │   ├── SafetyAlerts.tsx
    │   └── ResponseComparison.tsx
    └── lib/
        ├── types.ts                  ← All TypeScript interfaces
        ├── supabase.ts               ← Supabase client
        ├── safety-engine.ts          ← 4 deterministic safety checks
        ├── calculators.ts            ← eGFR (CKD-EPI 2021), CHA₂DS₂-VASc
        └── patients.ts               ← Frontend patient data (mirrors seed.sql)
```

---

## Submission Checklist (from spec)

- [x] README.md with setup instructions
- [x] .env.local.example with placeholder values
- [x] supabase/schema.sql runs clean
- [x] supabase/seed.sql loads all 50 drugs + 30 DDIs
- [x] All 4 demo scenarios work
- [x] System handles NEW patients not in demo (surprise-ready — any drug/patient combo)
- [x] eGFR calculator: CKD-EPI 2021 formula for any creatinine/age/sex
- [x] CHA₂DS₂-VASc: correct for any valid inputs
- [x] docs/architecture.md explains key decisions
- [x] docs/data_sources.md documents clinical data provenance

---

*Assessment for BRAHMO / Astroum Healthcare — May 2026*  
*For evaluation purposes only — not for clinical use*
