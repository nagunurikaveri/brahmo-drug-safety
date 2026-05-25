interface Props {
  genericResponse: string;
  enhancedResponse: string;
  loading: boolean;
}

export function ResponseComparison({ genericResponse, enhancedResponse, loading }: Props) {
  if (!genericResponse && !enhancedResponse && !loading) return null;

  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="bg-gray-50 border-b border-gray-200 px-4 py-2 flex items-center gap-2">
          <span>🤖</span>
          <span className="font-medium text-sm">Generic AI</span>
          <span className="text-xs text-gray-400">(no safety constraints)</span>
        </div>
        <div className={`p-4 text-sm leading-relaxed whitespace-pre-wrap ${loading ? 'text-gray-400 italic' : 'text-gray-800'}`}>
          {loading ? 'Generating response...' : genericResponse || '—'}
        </div>
      </div>

      <div className="bg-white border-2 border-blue-400 rounded-xl overflow-hidden">
        <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex items-center gap-2">
          <span>🛡️</span>
          <span className="font-medium text-sm text-blue-900">Safety-Enhanced AI</span>
          <span className="text-xs text-blue-500">(deterministic constraints applied)</span>
        </div>
        <div className={`p-4 text-sm leading-relaxed whitespace-pre-wrap ${loading ? 'text-gray-400 italic' : 'text-gray-800'}`}>
          {loading ? 'Generating response...' : enhancedResponse || '—'}
        </div>
      </div>
    </div>
  );
}
