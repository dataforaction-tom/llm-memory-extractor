import type { DocumentHistoryEntry } from '@/types';

interface VersionHistoryProps {
  history: DocumentHistoryEntry[];
  currentVersion: number;
  onRestore: (index: number) => void;
  onClose: () => void;
}

export function VersionHistory({ history, currentVersion, onRestore, onClose }: VersionHistoryProps) {
  if (history.length === 0) {
    return (
      <div class="p-4">
        <div class="flex items-center justify-between mb-3">
          <span class="text-sm font-serif text-ink">Version History</span>
          <button onClick={onClose} class="text-[11px] text-ink-muted hover:text-ink-secondary transition-colors">Close</button>
        </div>
        <p class="text-sm text-ink-muted">No previous versions.</p>
      </div>
    );
  }

  return (
    <div class="p-4">
      <div class="flex items-center justify-between mb-3">
        <span class="text-sm font-serif text-ink">Version History</span>
        <button onClick={onClose} class="text-[11px] text-ink-muted hover:text-ink-secondary transition-colors">Close</button>
      </div>
      <div class="space-y-1.5">
        <div class="text-[11px] px-3 py-2 bg-accent-light border border-border rounded-md text-accent font-medium">
          v{currentVersion} (current)
        </div>
        {[...history].reverse().map((entry, i) => {
          const actualIndex = history.length - 1 - i;
          return (
            <div key={actualIndex} class="flex items-center justify-between px-3 py-2 bg-surface border border-border rounded-md">
              <div class="flex items-center gap-2">
                <span class="text-[11px] font-medium text-ink">v{entry.version}</span>
                <span class="text-[11px] text-ink-muted">
                  {new Date(entry.timestamp).toLocaleString()}
                </span>
                <span class={`text-[10px] px-1.5 py-0.5 rounded ${
                  entry.source === 'merge' ? 'bg-accent-light text-accent' : 'bg-ivory text-ink-secondary'
                }`}>
                  {entry.source === 'merge' ? 'merge' : 'edit'}
                </span>
              </div>
              <button
                onClick={() => onRestore(actualIndex)}
                class="text-[11px] text-accent hover:text-accent-hover font-medium transition-colors"
              >
                Restore
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
