'use client';
// ============================================================
// BRAHMO Drug Safety Engine — Main Demo Page
// ============================================================

import { useState, useCallback } from 'react';
import { DEMO_PATIENTS } from '@/lib/patients';
import type { Patient, SafetyEngineResult, SafetyAlert } from '@/lib/types';

// ---- Small UI helpers ----
const SEV_CLASSES: Record<string, string> = {
  HARD_BLOCK: 'bg-red-50 border-red-200 text-red-900',
  SEVERE:     'bg-orange-50 border-orange-200 text-orange-900',
  HIGH:       'bg-orange-50 border-orange-200 text-orange-900',
  MODERATE:   'bg-amber-50 border-amber-200 text-amber-900',
  MINOR:      'bg-blue-50 border-blue-200 text-blue-900',
  INFO:       'bg-blue-50 border-blue-200 text-blue-900',
};
const SEV_BADGE: Record<string, string> = {
  HARD_BLOCK: 'bg-red-600 text-white',
  SEVERE:     'bg-orange-600 text-white',
  HIGH:       'bg-orange-500 text-white',
  MODERATE:   'bg-amber-500 text-white',
  MINOR:      'bg-blue-500 text-white',
  INFO:       'bg-blue-400 text-white',
};
const SEV_ICON: Record<string, string> = {
  HARD_BLOCK: '⛔', SEVERE: '⚠️', HIGH: '⚠️', MODERATE: '⚠️', MINOR: 'ℹ️', INFO: 'ℹ️',
};

const DEMO_SCENARIOS = [
  { patientId: 'p3', drug: 'Clarithromycin', query: 'Can I add Clarithromycin 500mg for pneumonia?', label: 'S1: Missed DDI' },
  { patientId: 'p1', drug: 'Amoxicillin-Clavulanate', query: 'UTI treatment — can I use Amoxicillin-Clavulanate?', label: 'S2: Allergy BLOCK' },
  { patientId: 'p7', drug: 'Gabapentin', query: 'Adding Gabapentin 300mg TDS for neuropathic pain', label: 'S3: Renal Dosing' },
  { patientId: 'p8', drug: '', query: 'Does this patient still need anticoagulation?', label: 'S4: CHA₂DS₂-VASc' },
];

function patientContext(p: Patient): string {
  return `Patient: ${p.age}${p.sex} | Conditions: ${p.conditions.join(', ')}
Medications: ${p.medications.join(', ')}
Allergies: ${p.allergies.join(', ')}
Labs: ${Object.entries(p.labs).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' · ')}${
    p.vitals ? `\nVitals: ${Object.entries(p.vitals).map(([k, v]) => `${k} ${v}`).join(' · ')}` : ''
  }`;
}

// ---- Alert Card ----
function AlertCard({ alert }: { alert: SafetyAlert }) {
  const cls = SEV_CLASSES[alert.severity] ?? SEV_CLASSES.INFO;
  const badge = SEV_BADGE[alert.severity] ?? SEV_BADGE.INFO;
  const icon = SEV_ICON[alert.severity] ?? 'ℹ️';
  return (
    <div className={`border rounded-lg p-3 mb-2 ${cls}`}>
      <div className="flex items-start gap-2 mb-1">
        <span className={`text-xs font-semibold px-2 py-0.5 rounded ${badge} whitespace-nowrap mt-0.5`}>
          {icon} {alert.severity}
        </span>
        <span className="font-semibold text-sm">{alert.title}</span>
        {alert.isExistingCombo && (
          <span className="ml-auto text-xs bg-gray-200 text-gray-700 px-2 py-0.5 rounded whitespace-nowrap">existing</span>
        )}
      </div>
      <p className="text-xs ml-0 leading-relaxed">{alert.detail}</p>
      {alert.management && (
        <p className="text-xs mt-1 font-medium">→ {alert.management}</p>
      )}
    </div>
  );
}

// ---- Main Page ----
export default function Home() {
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [query, setQuery] = useState('');
  const [proposedDrug, setProposedDrug] = useState('');
  const [safetyResult, setSafetyResult] = useState<SafetyEngineResult | null>(null);
  const [genericResponse, setGenericResponse] = useState('');
  const [enhancedResponse, setEnhancedResponse] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState('');

  const selectPatient = useCallback((p: Patient) => {
    setSelectedPatient(p);
    setSafetyResult(null);
    setGenericResponse('');
    setEnhancedResponse('');
    setError('');
  }, []);

  const loadScenario = useCallback((s: typeof DEMO_SCENARIOS[0]) => {
    const p = DEMO_PATIENTS.find(p => p.id === s.patientId);
    if (!p) return;
    selectPatient(p);
    setQuery(s.query);
    setProposedDrug(s.drug);
    setGenericResponse('');
    setEnhancedResponse('');
    setSafetyResult(null);
  }, [selectPatient]);

  const runSafety = useCallback(async () => {
    if (!selectedPatient || !proposedDrug.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/safety-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposedDrug, patient: selectedPatient }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSafetyResult(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [selectedPatient, proposedDrug]);

  const runComparison = useCallback(async () => {
    if (!selectedPatient || !query.trim() || !safetyResult) return;
    setAiLoading(true);
    setGenericResponse('Generating...');
    setEnhancedResponse('Generating...');

    const ctx = patientContext(selectedPatient);

    const call = async (mode: 'generic' | 'enhanced') => {
      const res = await fetch('/api/claude', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, patientContext: ctx, constraintText: safetyResult.constraintText, mode }),
      });
      const data = await res.json();
      return data.text ?? data.error ?? 'No response';
    };

    Promise.all([call('generic'), call('enhanced')]).then(([gen, enh]) => {
      setGenericResponse(gen);
      setEnhancedResponse(enh);
      setAiLoading(false);
    });
  }, [selectedPatient, query, safetyResult]);

  const allNewAlerts = safetyResult
    ? [...safetyResult.newDrugAlerts].sort((a, b) => b.importance - a.importance)
    : [];
  const existingAlerts = safetyResult?.existingComboAlerts ?? [];

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center gap-3">
        <span className="bg-red-600 text-white text-xs font-bold px-2 py-1 rounded">BRAHMO</span>
        <div>
          <h1 className="text-base font-semibold">Drug Safety Engine</h1>
          <p className="text-xs text-gray-500">Deterministic safety checks before every AI response</p>
        </div>
        <div className="ml-auto flex items-center gap-2 text-xs text-gray-500">
          <span className="w-2 h-2 rounded-full bg-green-500 inline-block"></span>
          50 drugs · 30 DDIs · 8 cross-reactivities
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-72 bg-white border-r border-gray-200 overflow-y-auto flex-shrink-0">
          <div className="p-4 border-b border-gray-100">
            <p className="text-xs font-semibold text-gray-400 mb-3 tracking-wider">DEMO SCENARIOS</p>
            {DEMO_SCENARIOS.map((s) => (
              <button key={s.label}
                onClick={() => loadScenario(s)}
                className="w-full text-left text-xs px-3 py-2 mb-1 rounded border border-gray-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 transition-colors">
                {s.label}
              </button>
            ))}
          </div>

          <div className="p-4">
            <p className="text-xs font-semibold text-gray-400 mb-3 tracking-wider">ALL PATIENTS</p>
            {DEMO_PATIENTS.map((p) => (
              <button key={p.id}
                onClick={() => selectPatient(p)}
                className={`w-full text-left px-3 py-2 mb-1 rounded border transition-colors ${
                  selectedPatient?.id === p.id
                    ? 'border-blue-400 bg-blue-50 text-blue-900'
                    : 'border-gray-200 hover:bg-gray-50'
                }`}>
                <div className="font-medium text-sm">{p.name} <span className="font-normal text-gray-500 text-xs">{p.age}{p.sex}</span></div>
                {p.demo_tag && <div className="text-xs text-blue-600 mt-0.5">{p.demo_tag}</div>}
                {!p.demo_tag && <div className="text-xs text-gray-400 mt-0.5">{p.conditions[0]}</div>}
              </button>
            ))}
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
          {!selectedPatient ? (
            <div className="flex-1 flex items-center justify-center text-gray-400 flex-col gap-3">
              <div className="text-5xl">⚕️</div>
              <p className="font-medium">Select a patient or load a demo scenario</p>
            </div>
          ) : (
            <>
              {/* Patient Card */}
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-semibold text-sm">
                    {selectedPatient.sex}{selectedPatient.age}
                  </div>
                  <div>
                    <h2 className="font-semibold">{selectedPatient.name}</h2>
                    <p className="text-xs text-gray-500">{selectedPatient.age} year old {selectedPatient.sex === 'M' ? 'Male' : 'Female'}</p>
                  </div>
                  {safetyResult?.egfr && (
                    <div className={`ml-auto text-xs px-2 py-1 rounded font-medium ${
                      safetyResult.egfr.stage === 'failure' ? 'bg-red-100 text-red-800'
                      : safetyResult.egfr.stage === 'severe'   ? 'bg-red-50 text-red-700'
                      : safetyResult.egfr.stage === 'moderate' ? 'bg-amber-50 text-amber-800'
                      : 'bg-green-50 text-green-800'
                    }`}>eGFR {safetyResult.egfr.value} — {safetyResult.egfr.label}</div>
                  )}
                </div>
                <div className="flex flex-wrap gap-4 text-xs">
                  <div>
                    <span className="text-gray-400 font-medium">Conditions: </span>
                    {selectedPatient.conditions.map(c => (
                      <span key={c} className="inline-block bg-green-50 text-green-800 px-1.5 py-0.5 rounded mr-1 mb-1">{c}</span>
                    ))}
                  </div>
                  <div>
                    <span className="text-gray-400 font-medium">Allergies: </span>
                    {selectedPatient.allergies.map(a => (
                      <span key={a} className="inline-block bg-red-50 text-red-800 px-1.5 py-0.5 rounded mr-1 mb-1">{a}</span>
                    ))}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {selectedPatient.medications.map(m => (
                    <span key={m} className="text-xs bg-blue-50 text-blue-800 px-1.5 py-0.5 rounded">{m}</span>
                  ))}
                </div>
                <div className="mt-2 text-xs text-gray-500">
                  {Object.entries(selectedPatient.labs).map(([k, v]) => `${k.toUpperCase()}: ${v}`).join(' · ')}
                </div>
              </div>

              {/* Query panel */}
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <p className="text-xs font-semibold text-gray-400 mb-3 tracking-wider">CLINICAL QUERY</p>
                <div className="flex gap-3">
                  <div className="flex-1 flex flex-col gap-2">
                    <input
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400"
                      placeholder="Proposed drug name (e.g. Clarithromycin)"
                      value={proposedDrug}
                      onChange={e => setProposedDrug(e.target.value)}
                    />
                    <textarea
                      className="border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none h-16 focus:outline-none focus:border-blue-400"
                      placeholder="Doctor's clinical question..."
                      value={query}
                      onChange={e => setQuery(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={runSafety}
                      disabled={loading || !proposedDrug.trim()}
                      className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                      {loading ? 'Running...' : '🛡️ Run Safety Engine'}
                    </button>
                    <button
                      onClick={runComparison}
                      disabled={aiLoading || !safetyResult}
                      className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                      {aiLoading ? 'Generating...' : '▶ Compare AI Responses'}
                    </button>
                  </div>
                </div>
                {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
              </div>

              {/* Safety results */}
              {safetyResult && (
                <div className="bg-white border border-gray-200 rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <h3 className="font-semibold text-sm">Safety Engine Results</h3>
                    <span className="ml-auto text-xs text-gray-400">{safetyResult.processingMs}ms · deterministic</span>
                  </div>

                  {/* Scores */}
                  {safetyResult.cha2ds2vasc && (
                    <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className="text-3xl font-bold text-blue-700">{safetyResult.cha2ds2vasc.score}</div>
                        <div>
                          <p className="font-semibold text-blue-900 text-sm">CHA₂DS₂-VASc Score</p>
                          <p className="text-xs text-blue-700">{safetyResult.cha2ds2vasc.components.join(' · ')}</p>
                          <p className="text-xs font-semibold text-blue-900 mt-0.5">
                            Stroke risk: {safetyResult.cha2ds2vasc.annualStrokeRisk}%/year —{' '}
                            Anticoagulation {safetyResult.cha2ds2vasc.anticoagulationRecommended ? 'STRONGLY INDICATED' : 'reassess'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {allNewAlerts.length === 0 && (
                    <p className="text-sm text-gray-500">No safety alerts detected for this combination.</p>
                  )}
                  {allNewAlerts.map((alert, i) => <AlertCard key={i} alert={alert} />)}

                  {existingAlerts.length > 0 && (
                    <>
                      <p className="text-xs font-semibold text-gray-400 mt-3 mb-2 tracking-wider">EXISTING DDIs IN PATIENT'S MEDICATION LIST</p>
                      {existingAlerts.map((alert, i) => <AlertCard key={i} alert={alert} />)}
                    </>
                  )}

                  {/* Constraint text preview */}
                  <details className="mt-3">
                    <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-700">
                      View constraint text injected into Claude system prompt →
                    </summary>
                    <pre className="mt-2 text-xs bg-gray-50 border border-gray-200 rounded p-3 whitespace-pre-wrap text-gray-700 font-mono leading-relaxed">
                      {safetyResult.constraintText}
                    </pre>
                  </details>
                </div>
              )}

              {/* AI Comparison */}
              {(genericResponse || enhancedResponse) && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                    <div className="bg-gray-50 border-b border-gray-200 px-4 py-2 flex items-center gap-2">
                      <span>🤖</span>
                      <span className="font-medium text-sm">Generic AI</span>
                      <span className="text-xs text-gray-400">(no safety constraints)</span>
                    </div>
                    <div className="p-4 text-sm leading-relaxed text-gray-800 whitespace-pre-wrap">
                      {genericResponse || '—'}
                    </div>
                  </div>
                  <div className="bg-white border-2 border-blue-400 rounded-xl overflow-hidden">
                    <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex items-center gap-2">
                      <span>🛡️</span>
                      <span className="font-medium text-sm text-blue-900">Safety-Enhanced AI</span>
                      <span className="text-xs text-blue-500">(with deterministic constraints)</span>
                    </div>
                    <div className="p-4 text-sm leading-relaxed text-gray-800 whitespace-pre-wrap">
                      {enhancedResponse || '—'}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
