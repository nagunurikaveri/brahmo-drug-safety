-- ============================================================
-- BRAHMO Drug Safety Engine — Supabase Schema
-- Run this FIRST, then run seed.sql
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------
-- TABLE 1: drugs
-- ----------------------------------------
CREATE TABLE IF NOT EXISTS drugs (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  generic_name            TEXT NOT NULL UNIQUE,
  generic_name_normalized TEXT NOT NULL,
  drug_class              TEXT NOT NULL,
  renal_dosing            JSONB NOT NULL DEFAULT '{}',
  created_at              TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_drugs_normalized ON drugs (generic_name_normalized);
CREATE INDEX IF NOT EXISTS idx_drugs_class      ON drugs (drug_class);

-- ----------------------------------------
-- TABLE 2: drug_interactions
-- ----------------------------------------
CREATE TABLE IF NOT EXISTS drug_interactions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  drug_a_id       UUID NOT NULL REFERENCES drugs(id) ON DELETE CASCADE,
  drug_b_id       UUID NOT NULL REFERENCES drugs(id) ON DELETE CASCADE,
  severity        TEXT NOT NULL CHECK (severity IN ('CONTRAINDICATED','SEVERE','MODERATE','MINOR')),
  mechanism       TEXT NOT NULL,
  clinical_effect TEXT NOT NULL,
  management      TEXT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT no_self_interaction CHECK (drug_a_id <> drug_b_id)
);

CREATE INDEX IF NOT EXISTS idx_ddi_drug_a ON drug_interactions (drug_a_id);
CREATE INDEX IF NOT EXISTS idx_ddi_drug_b ON drug_interactions (drug_b_id);

-- ----------------------------------------
-- TABLE 3: allergy_cross_reactivity
-- ----------------------------------------
CREATE TABLE IF NOT EXISTS allergy_cross_reactivity (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  allergy_class         TEXT NOT NULL,
  reacts_with_class     TEXT NOT NULL,
  cross_reactivity_pct  NUMERIC(5,2) NOT NULL,
  clinical_guidance     TEXT NOT NULL,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (allergy_class, reacts_with_class)
);

CREATE INDEX IF NOT EXISTS idx_acr_class ON allergy_cross_reactivity (allergy_class);

-- ----------------------------------------
-- TABLE 4: patients (for persistent demo data)
-- ----------------------------------------
CREATE TABLE IF NOT EXISTS patients (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name             TEXT NOT NULL,
  age              INT NOT NULL,
  sex              CHAR(1) NOT NULL CHECK (sex IN ('M','F')),
  conditions       TEXT[] DEFAULT '{}',
  medications      TEXT[] DEFAULT '{}',
  med_normalized   TEXT[] DEFAULT '{}',
  allergies        TEXT[] DEFAULT '{}',
  allergy_classes  TEXT[] DEFAULT '{}',
  labs             JSONB DEFAULT '{}',
  vitals           JSONB DEFAULT '{}',
  demo_tag         TEXT,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------
-- VIEW: Bidirectional DDI lookup
-- Allows querying "drug A interacts with drug B" in EITHER order
-- ----------------------------------------
CREATE OR REPLACE VIEW drug_interactions_bidirectional AS
  -- Forward direction
  SELECT
    di.id,
    da.generic_name_normalized AS drug_a_norm,
    db.generic_name_normalized AS drug_b_norm,
    da.generic_name AS drug_a_name,
    db.generic_name AS drug_b_name,
    di.severity, di.mechanism, di.clinical_effect, di.management
  FROM drug_interactions di
  JOIN drugs da ON da.id = di.drug_a_id
  JOIN drugs db ON db.id = di.drug_b_id
UNION ALL
  -- Reverse direction (same data, swapped positions)
  SELECT
    di.id,
    db.generic_name_normalized AS drug_a_norm,
    da.generic_name_normalized AS drug_b_norm,
    db.generic_name AS drug_a_name,
    da.generic_name AS drug_b_name,
    di.severity, di.mechanism, di.clinical_effect, di.management
  FROM drug_interactions di
  JOIN drugs da ON da.id = di.drug_a_id
  JOIN drugs db ON db.id = di.drug_b_id;
