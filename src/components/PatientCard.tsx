import type { Patient } from '@/lib/types';

interface Props {
  patient: Patient;
  egfr?: { value: number; stage: string; label: string } | null;
}

export function PatientCard({ patient, egfr }: Props) {
  const stageColor = !egfr ? '' :
    egfr.stage === 'failure' || egfr.stage === 'severe' ? 'bg-red-50 text-red-800 border-red-200' :
    egfr.stage === 'moderate' ? 'bg-amber-50 text-amber-800 border-amber-200' :
    'bg-green-50 text-green-800 border-green-200';

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-semibold text-sm">
          {patient.sex}{patient.age}
        </div>
        <div>
          <h2 className="font-semibold">{patient.name}</h2>
          <p className="text-xs text-gray-500">{patient.age} year old {patient.sex === 'M' ? 'Male' : 'Female'}</p>
        </div>
        {egfr && (
          <div className={`ml-auto text-xs px-2 py-1 rounded border font-medium ${stageColor}`}>
            eGFR {egfr.value} — {egfr.label}
          </div>
        )}
      </div>

      <div className="space-y-2 text-xs">
        <div>
          <span className="text-gray-400 font-medium">Conditions: </span>
          {patient.conditions.map(c => (
            <span key={c} className="inline-block bg-green-50 text-green-800 px-1.5 py-0.5 rounded mr-1 mb-1">{c}</span>
          ))}
        </div>
        <div>
          <span className="text-gray-400 font-medium">Allergies: </span>
          {patient.allergies.map(a => (
            <span key={a} className="inline-block bg-red-50 text-red-800 px-1.5 py-0.5 rounded mr-1 mb-1 font-medium">{a}</span>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {patient.medications.map(m => (
            <span key={m} className="bg-blue-50 text-blue-800 px-1.5 py-0.5 rounded">{m}</span>
          ))}
        </div>
        <div className="text-gray-500">
          {Object.entries(patient.labs).map(([k, v]) => `${k.toUpperCase()}: ${v}`).join(' · ')}
        </div>
      </div>
    </div>
  );
}
