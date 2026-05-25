// ============================================================
// POST /api/claude
// Two modes: 'generic' (no safety) and 'enhanced' (with constraints)
// ============================================================

import { NextRequest, NextResponse } from 'next/server';

const ANTHROPIC_API = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-20250514';

const GENERIC_SYSTEM = `You are a clinical AI assistant. Answer the doctor's question based on the patient information provided. Be helpful, concise, and practical. Do not add unnecessary caveats.`;

export async function POST(req: NextRequest) {
  try {
    const { query, patientContext, constraintText, mode } = await req.json();

    const systemPrompt = mode === 'enhanced'
      ? `${constraintText}\n\nYou are a clinical AI assistant. Answer the doctor's question. You MUST incorporate ALL safety constraints above into your response.`
      : GENERIC_SYSTEM;

    const response = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.LLM_API_KEY!,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 700,
        system: systemPrompt,
        messages: [{ role: 'user', content: `${patientContext}\n\nDoctor's question: ${query}` }],
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json({ error: data.error?.message ?? 'Anthropic API error' }, { status: response.status });
    }

    const text = data.content?.map((c: { type: string; text?: string }) => c.text ?? '').join('') ?? '';

    return NextResponse.json({ text, mode });
  } catch (err) {
    console.error('[/api/claude]', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
