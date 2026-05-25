// ============================================================
// POST /api/safety-check
// Runs deterministic safety engine BEFORE any LLM call
// ============================================================

import { NextRequest, NextResponse } from 'next/server';
import { runSafetyEngine } from '@/lib/safety-engine';
import type { Patient } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const { proposedDrug, patient }: { proposedDrug: string; patient: Patient } = await req.json();

    if (!proposedDrug || !patient) {
      return NextResponse.json({ error: 'proposedDrug and patient are required' }, { status: 400 });
    }

    const result = await runSafetyEngine(proposedDrug, patient);

    return NextResponse.json(result);
  } catch (err) {
    console.error('[/api/safety-check]', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
