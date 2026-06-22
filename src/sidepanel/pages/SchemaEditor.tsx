import { useState, useEffect, useCallback } from 'preact/hooks';
import { loadSchema, saveSchema, resetSchema, getDefaultSchema } from '@/core/schema';
import { CategoryEditor } from '../components/CategoryEditor';
import type { ExtractionSchema, Category, PIIRule } from '@/types';
import { v4 as uuid } from 'uuid';

export function SchemaEditor() {
  const [schema, setSchema] = useState<ExtractionSchema | null>(null);
  const [saveStatus, setSaveStatus] = useState<string>('');

  useEffect(() => {
    loadSchema().then(s => setSchema(s));
  }, []);

  // Auto-save with debounce
  const debouncedSave = useCallback(
    debounce(async (s: ExtractionSchema) => {
      await saveSchema(s);
      setSaveStatus('Saved');
      setTimeout(() => setSaveStatus(''), 2000);
    }, 1000),
    []
  );

  function updateSchema(updated: ExtractionSchema) {
    setSchema(updated);
    debouncedSave(updated);
  }

  function updateCategory(updated: Category) {
    if (!schema) return;
    updateSchema({
      ...schema,
      categories: schema.categories.map(c => c.id === updated.id ? updated : c),
    });
  }

  function deleteCategory(id: string) {
    if (!schema) return;
    updateSchema({ ...schema, categories: schema.categories.filter(c => c.id !== id) });
  }

  function addCategory() {
    if (!schema) return;
    const newCat: Category = {
      id: `custom_${Date.now()}`,
      name: 'New Category',
      description: '',
      extractionHints: [],
      examples: [],
      enabled: true,
    };
    updateSchema({ ...schema, categories: [...schema.categories, newCat] });
  }

  // Global rules
  function updateGlobalRule(index: number, value: string) {
    if (!schema) return;
    const rules = [...schema.globalRules];
    rules[index] = value;
    updateSchema({ ...schema, globalRules: rules });
  }
  function addGlobalRule() {
    if (!schema) return;
    updateSchema({ ...schema, globalRules: [...schema.globalRules, ''] });
  }
  function removeGlobalRule(i: number) {
    if (!schema) return;
    updateSchema({ ...schema, globalRules: schema.globalRules.filter((_, idx) => idx !== i) });
  }

  // PII rules
  function updatePIIRule(index: number, updated: PIIRule) {
    if (!schema) return;
    const rules = [...schema.piiRules];
    rules[index] = updated;
    updateSchema({ ...schema, piiRules: rules });
  }
  function addPIIRule() {
    if (!schema) return;
    const rule: PIIRule = { id: uuid(), type: 'keyword', pattern: '', description: '', enabled: true };
    updateSchema({ ...schema, piiRules: [...schema.piiRules, rule] });
  }
  function removePIIRule(i: number) {
    if (!schema) return;
    updateSchema({ ...schema, piiRules: schema.piiRules.filter((_, idx) => idx !== i) });
  }

  // Import/export
  function exportSchema() {
    if (!schema) return;
    const json = JSON.stringify(schema, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'extraction-schema.json'; a.click();
    URL.revokeObjectURL(url);
  }

  function importSchema() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      try {
        const imported = JSON.parse(text) as ExtractionSchema;
        updateSchema(imported);
      } catch { alert('Invalid schema file'); }
    };
    input.click();
  }

  async function handleReset() {
    if (confirm('Reset schema to defaults? This cannot be undone.')) {
      await resetSchema();
      const fresh = await loadSchema();
      setSchema(fresh);
    }
  }

  if (!schema) return <div class="p-4 text-sm text-ink-muted">Loading...</div>;

  return (
    <div class="p-4 space-y-6">
      {saveStatus && <div class="text-[11px] text-sage text-center font-medium">{saveStatus}</div>}

      {/* Categories */}
      <section>
        <h3 class="text-sm font-serif text-ink mb-3">Categories</h3>
        <div class="space-y-2">
          {schema.categories.map(cat => (
            <CategoryEditor key={cat.id} category={cat} onChange={updateCategory} onDelete={deleteCategory} />
          ))}
        </div>
        <button onClick={addCategory} class="mt-3 text-xs text-accent hover:text-accent-hover font-medium transition-colors">+ Add Category</button>
      </section>

      {/* Global rules */}
      <section>
        <h3 class="text-sm font-serif text-ink mb-3">Global Rules</h3>
        {schema.globalRules.map((rule, i) => (
          <div key={i} class="flex gap-1 mb-1.5">
            <input type="text" value={rule} onInput={(e) => updateGlobalRule(i, (e.target as HTMLInputElement).value)}
              class="flex-1 text-sm bg-surface border border-border rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent text-ink" />
            <button onClick={() => removeGlobalRule(i)} class="text-xs text-rose px-1.5 hover:bg-rose-faint rounded transition-colors">✕</button>
          </div>
        ))}
        <button onClick={addGlobalRule} class="text-xs text-accent hover:text-accent-hover font-medium transition-colors">+ Add rule</button>
      </section>

      {/* PII rules */}
      <section>
        <h3 class="text-sm font-serif text-ink mb-3">PII Rules</h3>
        {schema.piiRules.map((rule, i) => (
          <div key={rule.id} class="flex gap-1.5 mb-1.5 items-center">
            <select value={rule.type} onChange={(e) => updatePIIRule(i, { ...rule, type: (e.target as HTMLSelectElement).value as 'keyword' | 'regex' })}
              class="text-xs bg-surface border border-border rounded-md px-1.5 py-1.5 text-ink-secondary">
              <option value="keyword">Keyword</option>
              <option value="regex">Regex</option>
            </select>
            <input type="text" value={rule.pattern} placeholder="Pattern"
              onInput={(e) => updatePIIRule(i, { ...rule, pattern: (e.target as HTMLInputElement).value })}
              class="flex-1 text-sm bg-surface border border-border rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent text-ink placeholder:text-ink-muted" />
            <label class="flex items-center">
              <input type="checkbox" checked={rule.enabled}
                onChange={() => updatePIIRule(i, { ...rule, enabled: !rule.enabled })}
                class="accent-accent" />
            </label>
            <button onClick={() => removePIIRule(i)} class="text-xs text-rose px-1.5 hover:bg-rose-faint rounded transition-colors">✕</button>
          </div>
        ))}
        <button onClick={addPIIRule} class="text-xs text-accent hover:text-accent-hover font-medium transition-colors">+ Add PII rule</button>
      </section>

      {/* Footer actions */}
      <div class="flex gap-2 flex-wrap">
        <button onClick={exportSchema} class="text-xs px-3 py-1.5 border border-border rounded-md hover:bg-ivory transition-colors text-ink-secondary">Export Schema</button>
        <button onClick={importSchema} class="text-xs px-3 py-1.5 border border-border rounded-md hover:bg-ivory transition-colors text-ink-secondary">Import Schema</button>
        <button onClick={handleReset} class="text-xs px-3 py-1.5 border border-rose-light text-rose rounded-md hover:bg-rose-faint transition-colors">Reset to Defaults</button>
      </div>
    </div>
  );
}

// Simple debounce utility
function debounce<T extends (...args: any[]) => any>(fn: T, ms: number) {
  let timer: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
