import { describe, it, expect } from 'vitest';
import type { Fact, Category } from '@/types';
import type { MemoryDocument } from '@/types/documents';
import {
  buildOkfBundle,
  parseOkfBundle,
  encodeFrontmatter,
  parseFrontmatter,
} from './okf';

// --- Fixtures ---------------------------------------------------------------

function makeFact(overrides: Partial<Fact>): Fact {
  return {
    id: 'fact-id',
    key: 'key',
    value: { text: 'value' },
    categoryId: 'work',
    confidence: 0.9,
    status: 'confirmed',
    evidenceQuote: 'because they said so',
    sourceConversation: 'conv-1',
    sourcePlatform: 'claude',
    createdAt: Date.parse('2026-05-01T10:00:00.000Z'),
    updatedAt: Date.parse('2026-05-01T10:00:00.000Z'),
    ...overrides,
  };
}

const categories: Category[] = [
  { id: 'work', name: 'Work', description: 'Career and job', examples: [], enabled: true, extractionHints: [] },
  { id: 'preferences', name: 'Preferences', description: 'Likes and dislikes', examples: [], enabled: true, extractionHints: [] },
];

const facts: Fact[] = [
  makeFact({ id: 'f1', key: 'job', value: { role: 'Engineer', company: 'Acme' }, categoryId: 'work' }),
  makeFact({ id: 'f2', key: 'theme', value: { text: 'Prefers dark mode' }, categoryId: 'preferences', sourcePlatform: 'chatgpt' }),
];

const documents: MemoryDocument[] = [
  {
    id: 'work',
    categoryId: 'work',
    title: 'Work',
    content: '# Work\n\nA software engineer at Acme who values clean architecture.',
    version: 2,
    history: [
      { content: 'old', version: 1, timestamp: Date.parse('2026-04-01T00:00:00.000Z'), source: 'merge' },
    ],
    updatedAt: Date.parse('2026-05-02T00:00:00.000Z'),
    syncedAt: null,
  },
  {
    id: '_aboutme',
    categoryId: '_aboutme',
    title: 'About Me',
    content: '# About Me\n\nAn engineer who prefers dark mode.',
    version: 1,
    history: [],
    updatedAt: Date.parse('2026-05-03T00:00:00.000Z'),
    syncedAt: null,
  },
];

// --- Frontmatter ------------------------------------------------------------

describe('frontmatter encode/decode', () => {
  it('round-trips fields including tricky scalars', () => {
    const fm = {
      type: 'Fact Set',
      title: 'Work: the "real" story',
      description: 'Notes with: a colon and a # hash',
      tags: ['work', 'claude'],
      timestamp: '2026-05-01T10:00:00.000Z',
    };
    const text = `${encodeFrontmatter(fm)}\n\nbody here`;
    const { frontmatter, body } = parseFrontmatter(text);

    expect(frontmatter.type).toBe('Fact Set');
    expect(frontmatter.title).toBe('Work: the "real" story');
    expect(frontmatter.description).toBe('Notes with: a colon and a # hash');
    expect(frontmatter.tags).toEqual(['work', 'claude']);
    expect(frontmatter.timestamp).toBe('2026-05-01T10:00:00.000Z');
    expect(body.trim()).toBe('body here');
  });

  it('treats a file with no frontmatter as Unknown without throwing', () => {
    const { frontmatter, body } = parseFrontmatter('# Just markdown\n\nno frontmatter');
    expect(frontmatter.type).toBe('Unknown');
    expect(body).toContain('Just markdown');
  });
});

// --- Bundle structure -------------------------------------------------------

describe('buildOkfBundle', () => {
  const bundle = buildOkfBundle({ facts, categories, documents });

  it('emits the expected concept and index files', () => {
    expect([...bundle.keys()].sort()).toEqual(
      [
        'aboutme.md',
        'categories/index.md',
        'categories/work.md',
        'facts/index.md',
        'facts/preferences.md',
        'facts/work.md',
        'index.md',
        'log.md',
      ].sort(),
    );
  });

  it('assigns correct OKF types via frontmatter', () => {
    expect(parseFrontmatter(bundle.get('categories/work.md')!).frontmatter.type).toBe('Memory Category');
    expect(parseFrontmatter(bundle.get('facts/work.md')!).frontmatter.type).toBe('Fact Set');
    expect(parseFrontmatter(bundle.get('aboutme.md')!).frontmatter.type).toBe('Profile');
    expect(parseFrontmatter(bundle.get('index.md')!).frontmatter.type).toBe('Profile Index');
  });

  it('keeps the category doc body byte-for-byte (cross-links live in index files)', () => {
    const { body } = parseFrontmatter(bundle.get('categories/work.md')!);
    expect(body.trim()).toBe(documents[0].content.trim());
  });

  it('tags fact sets with category id and source platform', () => {
    const { frontmatter } = parseFrontmatter(bundle.get('facts/preferences.md')!);
    expect(frontmatter.tags).toContain('preferences');
    expect(frontmatter.tags).toContain('chatgpt');
  });
});

// --- Round trip -------------------------------------------------------------

describe('export → import round trip', () => {
  const bundle = buildOkfBundle({ facts, categories, documents });
  const parsed = parseOkfBundle(bundle);

  it('recovers the category and aboutme documents', () => {
    const work = parsed.documents.find((doc) => doc.categoryId === 'work');
    const aboutme = parsed.documents.find((doc) => doc.categoryId === '_aboutme');
    expect(work?.content).toBe(documents[0].content.trim());
    expect(work?.type).toBe('Memory Category');
    expect(aboutme?.type).toBe('Profile');
    expect(aboutme?.content).toContain('prefers dark mode');
  });

  it('recovers facts with key, value, category and confidence', () => {
    const theme = parsed.facts.find((fact) => fact.key === 'theme');
    expect(theme?.categoryId).toBe('preferences');
    expect(theme?.value).toEqual({ text: 'Prefers dark mode' });
    expect(theme?.confidence).toBe(0.9);

    const job = parsed.facts.find((fact) => fact.key === 'job');
    expect(job?.categoryId).toBe('work');
    expect(job?.value).toEqual({ role: 'Engineer', company: 'Acme' });
  });

  it('fills createdAt from the fact-set timestamp', () => {
    const theme = parsed.facts.find((fact) => fact.key === 'theme');
    expect(typeof theme?.createdAt).toBe('number');
    expect(Number.isNaN(theme?.createdAt)).toBe(false);
  });

  it('ignores index.md and log.md on import', () => {
    // Only real concepts come back — no phantom docs/facts from nav files.
    expect(parsed.documents).toHaveLength(2);
  });
});
