import { diffLines } from '@/core/diff';

interface DiffViewProps {
  oldContent: string;
  newContent: string;
  onApply: () => void;
  onDiscard: () => void;
  applying: boolean;
}

export function DiffView({ oldContent, newContent, onApply, onDiscard, applying }: DiffViewProps) {
  const lines = diffLines(oldContent, newContent);

  return (
    <div class="flex flex-col h-full">
      <div class="flex items-center justify-between px-3 py-2 border-b border-border bg-surface">
        <span class="text-sm font-serif text-ink">Review Merge</span>
        <div class="flex gap-2">
          <button
            onClick={onDiscard}
            disabled={applying}
            class="text-[11px] px-3 py-1 border border-border rounded-md hover:bg-ivory disabled:opacity-50 transition-colors text-ink-secondary"
          >
            Discard
          </button>
          <button
            onClick={onApply}
            disabled={applying}
            class="text-[11px] px-3 py-1 bg-accent text-surface rounded-md hover:bg-accent-hover disabled:opacity-50 transition-colors"
          >
            {applying ? 'Applying...' : 'Apply'}
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
        {lines.map((line, i) => (
          <div
            key={i}
            class={`px-2 py-0.5 whitespace-pre-wrap rounded-sm ${
              line.type === 'add'
                ? 'bg-sage-faint text-sage'
                : line.type === 'remove'
                ? 'bg-rose-faint text-rose line-through'
                : 'text-ink-secondary'
            }`}
          >
            <span class="select-none text-ink-muted mr-2">
              {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
            </span>
            {line.content || '\u00A0'}
          </div>
        ))}
      </div>
    </div>
  );
}
