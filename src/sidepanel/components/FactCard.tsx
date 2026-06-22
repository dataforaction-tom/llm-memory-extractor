import type { Fact } from '@/types';

interface FactCardProps {
  fact: Fact;
  onConfirm: (id: string) => void;
  onReject: (id: string) => void;
  onDelete: (id: string) => void;
}

export function FactCard({ fact, onConfirm, onReject, onDelete }: FactCardProps) {
  const valueText = (fact.value.text as string)
    || (fact.value.items as string[] | undefined)?.join(', ')
    || Object.entries(fact.value).map(([k, v]) => `${k}: ${v}`).join(', ');

  const statusColor = fact.status === 'confirmed' ? 'bg-sage'
    : fact.status === 'pending' ? 'bg-ochre' : 'bg-ink-muted';

  const confidenceColor = fact.confidence >= 0.8 ? 'bg-sage'
    : fact.confidence >= 0.5 ? 'bg-ochre' : 'bg-rose';

  return (
    <div class="bg-surface rounded-md border border-border p-3 space-y-2">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-medium text-accent">
          {fact.categoryId}
        </span>
        <div class="flex items-center gap-1.5">
          {fact.piiWarning && (
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-rose-light text-rose font-medium">PII</span>
          )}
          <span class={`inline-block w-1.5 h-1.5 rounded-full ${statusColor}`} title={fact.status} />
          <span class="text-[11px] text-ink-muted">{fact.status}</span>
        </div>
      </div>

      <div>
        <p class="text-sm font-medium text-ink leading-snug">{fact.key.replace(/_/g, ' ')}</p>
        <p class="text-sm text-ink-secondary mt-0.5">{valueText}</p>
      </div>

      <div class="flex items-center gap-2">
        <div class="flex-1 h-1 bg-border-light rounded-full overflow-hidden">
          <div class={`h-full ${confidenceColor} rounded-full`} style={{ width: `${fact.confidence * 100}%` }} />
        </div>
        <span class="text-[11px] text-ink-muted">{(fact.confidence * 100).toFixed(0)}%</span>
      </div>

      {fact.evidenceQuote && (
        <p class="text-xs text-ink-muted italic leading-relaxed truncate">"{fact.evidenceQuote}"</p>
      )}

      {fact.status === 'pending' && (
        <div class="flex gap-2 pt-1">
          <button onClick={() => onConfirm(fact.id)} class="flex-1 text-xs py-1.5 text-sage font-medium rounded-md hover:bg-sage-faint transition-colors">
            Confirm
          </button>
          <button onClick={() => onReject(fact.id)} class="flex-1 text-xs py-1.5 text-rose font-medium rounded-md hover:bg-rose-faint transition-colors">
            Reject
          </button>
          <button onClick={() => onDelete(fact.id)} class="text-xs py-1.5 px-2 text-ink-muted rounded-md hover:bg-ivory transition-colors">
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
