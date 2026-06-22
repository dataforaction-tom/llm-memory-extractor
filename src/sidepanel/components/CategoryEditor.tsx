import { useState } from 'preact/hooks';
import type { Category } from '@/types';

interface CategoryEditorProps {
  category: Category;
  onChange: (updated: Category) => void;
  onDelete: (id: string) => void;
}

export function CategoryEditor({ category, onChange, onDelete }: CategoryEditorProps) {
  const [expanded, setExpanded] = useState(false);

  function updateField<K extends keyof Category>(field: K, value: Category[K]) {
    onChange({ ...category, [field]: value });
  }

  function updateHint(index: number, value: string) {
    const hints = [...category.extractionHints];
    hints[index] = value;
    updateField('extractionHints', hints);
  }

  function addHint() { updateField('extractionHints', [...category.extractionHints, '']); }
  function removeHint(i: number) { updateField('extractionHints', category.extractionHints.filter((_, idx) => idx !== i)); }

  function updateExample(index: number, value: string) {
    const examples = [...category.examples];
    examples[index] = value;
    updateField('examples', examples);
  }

  function addExample() { updateField('examples', [...category.examples, '']); }
  function removeExample(i: number) { updateField('examples', category.examples.filter((_, idx) => idx !== i)); }

  return (
    <div class="bg-surface rounded-md border border-border overflow-hidden">
      <div class="flex items-center gap-2 px-3 py-2.5 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <span class="text-ink-muted text-[10px]">{expanded ? '▼' : '▶'}</span>
        <input
          type="text"
          value={category.name}
          onInput={(e) => updateField('name', (e.target as HTMLInputElement).value)}
          onClick={(e) => e.stopPropagation()}
          class="flex-1 text-sm font-medium bg-transparent border-none focus:outline-none focus:ring-1 focus:ring-accent/30 rounded px-1 text-ink"
        />
        <label class="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={category.enabled}
            onChange={() => updateField('enabled', !category.enabled)}
            class="accent-accent"
          />
          <span class="text-[11px] text-ink-muted">On</span>
        </label>
      </div>

      {expanded && (
        <div class="px-3 pb-3 space-y-3 border-t border-border-light">
          <div class="pt-3">
            <label class="text-[11px] text-ink-muted block mb-1">Description</label>
            <textarea
              value={category.description}
              onInput={(e) => updateField('description', (e.target as HTMLTextAreaElement).value)}
              class="w-full text-sm bg-ivory border border-border rounded-md p-2.5 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent text-ink"
              rows={2}
            />
          </div>

          <div>
            <label class="text-[11px] text-ink-muted block mb-1">Extraction Hints</label>
            {category.extractionHints.map((hint, i) => (
              <div key={i} class="flex gap-1 mb-1.5">
                <input
                  type="text" value={hint}
                  onInput={(e) => updateHint(i, (e.target as HTMLInputElement).value)}
                  class="flex-1 text-sm bg-ivory border border-border rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent text-ink"
                />
                <button onClick={() => removeHint(i)} class="text-xs text-rose px-1.5 hover:bg-rose-faint rounded transition-colors">✕</button>
              </div>
            ))}
            <button onClick={addHint} class="text-xs text-accent hover:text-accent-hover font-medium transition-colors">+ Add hint</button>
          </div>

          <div>
            <label class="text-[11px] text-ink-muted block mb-1">Example Facts</label>
            {category.examples.map((ex, i) => (
              <div key={i} class="flex gap-1 mb-1.5">
                <input
                  type="text" value={ex}
                  onInput={(e) => updateExample(i, (e.target as HTMLInputElement).value)}
                  class="flex-1 text-sm bg-ivory border border-border rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent text-ink"
                />
                <button onClick={() => removeExample(i)} class="text-xs text-rose px-1.5 hover:bg-rose-faint rounded transition-colors">✕</button>
              </div>
            ))}
            <button onClick={addExample} class="text-xs text-accent hover:text-accent-hover font-medium transition-colors">+ Add example</button>
          </div>

          <button onClick={() => onDelete(category.id)} class="text-xs text-rose hover:text-rose font-medium">
            Delete category
          </button>
        </div>
      )}
    </div>
  );
}
