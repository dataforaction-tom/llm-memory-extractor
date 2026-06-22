import { describe, it, expect } from 'vitest';
import type { Fact, Category } from '@/types';
import type { MemoryDocument } from '@/types/documents';
import { buildAboutMePrompt } from './aboutme';

const categories: Category[] = [
  { id: 'work', name: 'Work', description: '', examples: [], enabled: true, extractionHints: [] },
  { id: 'hobbies', name: 'Hobbies', description: '', examples: [], enabled: true, extractionHints: [] },
];

function makeFact(overrides: Partial<Fact>): Fact {
  return {
    id: 'id',
    key: 'key',
    value: { text: 'value' },
    categoryId: 'hobbies',
    confidence: 1,
    status: 'confirmed',
    evidenceQuote: '',
    sourceConversation: 'c',
    sourcePlatform: 'claude',
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

const workDoc: MemoryDocument = {
  id: 'work',
  categoryId: 'work',
  title: 'Work',
  content: '# Work\n\nA software engineer.',
  version: 1,
  history: [],
  updatedAt: 1,
  syncedAt: null,
};

describe('buildAboutMePrompt', () => {
  it('folds unmerged confirmed facts in so un-merged categories still contribute', () => {
    const facts = [makeFact({ key: 'hobby', value: { text: 'rock climbing' }, categoryId: 'hobbies' })];
    const { user } = buildAboutMePrompt([workDoc], categories, facts);

    expect(user).toContain('A software engineer.'); // the document
    expect(user).toContain('Hobbies'); // the un-merged category name
    expect(user).toContain('rock climbing'); // the fact value
    expect(user).toContain('Additional confirmed facts');
  });

  it('works with facts only when there are no documents yet', () => {
    const facts = [makeFact({ key: 'hobby', value: { text: 'rock climbing' }, categoryId: 'hobbies' })];
    const { user } = buildAboutMePrompt([], categories, facts);

    expect(user).toContain('no merged profile documents yet');
    expect(user).toContain('rock climbing');
  });

  it('uses the looser, more substantive prompt', () => {
    const { system } = buildAboutMePrompt([workDoc], categories, []);
    expect(system).toContain('substantive');
    // No longer constrained to the old terse "1-2 sentence summary" wording.
    expect(system).not.toContain('1-2 sentence summary');
  });
});
