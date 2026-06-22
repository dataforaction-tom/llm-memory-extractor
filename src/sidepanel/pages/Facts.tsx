import { useState, useEffect } from 'preact/hooks';
import { getAllFacts, updateFact, deleteFact } from '@/storage/db';
import { FactCard } from '../components/FactCard';
import type { Fact } from '@/types';

export function Facts() {
  const [facts, setFacts] = useState<Fact[]>([]);
  const [filter, setFilter] = useState({ status: 'all', category: 'all', search: '' });
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);

  useEffect(() => { loadFacts(); }, []);

  async function loadFacts() {
    const allFacts = await getAllFacts();
    setFacts(allFacts.sort((a, b) => b.createdAt - a.createdAt));
  }

  const filteredFacts = facts.filter(f => {
    if (filter.status !== 'all' && f.status !== filter.status) return false;
    if (filter.category !== 'all' && f.categoryId !== filter.category) return false;
    if (filter.search) {
      const s = filter.search.toLowerCase();
      return f.key.toLowerCase().includes(s) || JSON.stringify(f.value).toLowerCase().includes(s);
    }
    return true;
  });

  const categories = [...new Set(facts.map(f => f.categoryId))].sort();
  const pendingCount = facts.filter(f => f.status === 'pending').length;

  async function handleConfirm(id: string) {
    await updateFact(id, { status: 'confirmed', updatedAt: Date.now() });
    await loadFacts();
    setMergeNotice('Fact confirmed — go to Docs tab to merge');
    setTimeout(() => setMergeNotice(null), 4000);
  }

  async function handleReject(id: string) {
    await updateFact(id, { status: 'rejected', updatedAt: Date.now() });
    await loadFacts();
  }

  async function handleDelete(id: string) {
    await deleteFact(id);
    await loadFacts();
  }

  async function confirmAll() {
    const pending = facts.filter(f => f.status === 'pending');
    for (const f of pending) {
      await updateFact(f.id, { status: 'confirmed', updatedAt: Date.now() });
    }
    await loadFacts();
    setMergeNotice(`${pending.length} facts confirmed — go to Docs tab to merge`);
    setTimeout(() => setMergeNotice(null), 4000);
  }

  return (
    <div class="p-4 space-y-3">
      <input
        type="text"
        placeholder="Search facts..."
        value={filter.search}
        onInput={(e) => setFilter({ ...filter, search: (e.target as HTMLInputElement).value })}
        class="w-full px-3 py-2 text-sm bg-surface border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent placeholder:text-ink-muted"
      />

      {mergeNotice && (
        <div class="px-3 py-2 bg-sage-faint border border-sage-light rounded-md text-xs text-sage">
          {mergeNotice}
        </div>
      )}

      <div class="flex gap-2">
        <select
          value={filter.status}
          onChange={(e) => setFilter({ ...filter, status: (e.target as HTMLSelectElement).value })}
          class="text-xs px-2 py-1.5 bg-surface border border-border rounded-md text-ink-secondary"
        >
          <option value="all">All status</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="rejected">Rejected</option>
        </select>
        <select
          value={filter.category}
          onChange={(e) => setFilter({ ...filter, category: (e.target as HTMLSelectElement).value })}
          class="text-xs px-2 py-1.5 bg-surface border border-border rounded-md text-ink-secondary"
        >
          <option value="all">All categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {pendingCount > 0 && (
        <div class="flex items-center justify-between bg-ochre-faint border border-ochre-light rounded-md px-3 py-2">
          <span class="text-xs text-ochre font-medium">{pendingCount} pending review</span>
          <button onClick={confirmAll} class="text-xs px-3 py-1 bg-accent text-surface rounded-md hover:bg-accent-hover transition-colors">
            Confirm All
          </button>
        </div>
      )}

      <div class="space-y-2">
        {filteredFacts.length === 0 ? (
          <div class="text-center py-12">
            <p class="text-sm text-ink-muted">No facts found</p>
            <p class="text-xs text-ink-muted mt-1">Capture a conversation to start building your memory</p>
          </div>
        ) : (
          filteredFacts.map(fact => (
            <FactCard key={fact.id} fact={fact} onConfirm={handleConfirm} onReject={handleReject} onDelete={handleDelete} />
          ))
        )}
      </div>
    </div>
  );
}
