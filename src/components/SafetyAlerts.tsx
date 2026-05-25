import type { SafetyAlert } from '@/lib/types';

const SEV_CLASSES: Record<string, string> = {
  HARD_BLOCK: 'bg-red-50 border-red-200',
  SEVERE:     'bg-orange-50 border-orange-200',
  HIGH:       'bg-orange-50 border-orange-200',
  MODERATE:   'bg-amber-50 border-amber-200',
  MINOR:      'bg-blue-50 border-blue-200',
  INFO:       'bg-blue-50 border-blue-200',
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

export function AlertCard({ alert }: { alert: SafetyAlert }) {
  const cls   = SEV_CLASSES[alert.severity] ?? SEV_CLASSES.INFO;
  const badge = SEV_BADGE[alert.severity]  ?? SEV_BADGE.INFO;
  const icon  = SEV_ICON[alert.severity]   ?? 'ℹ️';

  return (
    <div className={`border rounded-lg p-3 mb-2 ${cls}`}>
      <div className="flex items-start gap-2 mb-1">
        <span className={`text-xs font-semibold px-2 py-0.5 rounded ${badge} whitespace-nowrap mt-0.5`}>
          {icon} {alert.severity.replace('_', ' ')}
        </span>
        <span className="font-semibold text-sm">{alert.title}</span>
        {alert.isExistingCombo && (
          <span className="ml-auto text-xs bg-gray-200 text-gray-700 px-2 py-0.5 rounded whitespace-nowrap">existing</span>
        )}
      </div>
      <p className="text-xs leading-relaxed">{alert.detail}</p>
      {alert.management && (
        <p className="text-xs mt-1 font-medium">→ {alert.management}</p>
      )}
    </div>
  );
}
