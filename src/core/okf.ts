import type { Fact, Category } from '@/types';
import type { MemoryDocument } from '@/types/documents';
import { factsToMarkdown, markdownToFacts } from './markdown';

// ---------------------------------------------------------------------------
// Open Knowledge Format (OKF v0.1) — export & import
//
// OKF (Google Cloud) represents knowledge as a *directory of markdown files*,
// one concept per file, each with YAML frontmatter + a markdown body, cross-
// linked via relative links. Spec:
//   https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf
//
// This module is intentionally pure: it converts between in-memory facts /
// documents and a `Map<path, fileContent>`. The DB and zip glue live in
// `src/storage/okf-export.ts` and `okf-import.ts` so this file stays testable
// without mocking chrome/IndexedDB.
//
// Round-trip contract: the bodies we emit for category docs and fact sets are
// byte-for-byte the existing `doc.content` / `factsToMarkdown()` output. All
// OKF cross-links live in the `index.md` files, never in concept bodies, so a
// bundle parses back through `markdownToFacts()` cleanly. OKF is a *sharing*
// format and is lossy by design (it drops fact ids, status, evidence, PII
// flags); JSON export remains the full-fidelity backup.
// ---------------------------------------------------------------------------

// Mirrors ABOUTME_ID in `src/core/aboutme.ts`. Duplicated here (not imported)
// to keep this module free of DB/LLM dependencies.
const ABOUTME_ID = '_aboutme';

export interface OkfFrontmatter {
  type: string; // the only required OKF field
  title?: string;
  description?: string;
  resource?: string;
  tags?: string[];
  timestamp?: string; // ISO 8601
}

export interface OkfBundleInput {
  /** Confirmed facts only — the caller is responsible for filtering. */
  facts: Fact[];
  categories: Category[];
  /** All memory documents, including the `_aboutme` profile doc if present. */
  documents: MemoryDocument[];
}

export interface ParsedOkfDocument {
  categoryId: string;
  title: string;
  content: string;
  type: string;
  timestamp?: string;
}

export interface ParsedOkfBundle {
  documents: ParsedOkfDocument[];
  facts: Partial<Fact>[];
}

// ---------------------------------------------------------------------------
// Frontmatter encode / decode
// ---------------------------------------------------------------------------

/**
 * Encodes a YAML scalar by always double-quoting. JSON string syntax is a
 * subset of YAML double-quoted-scalar syntax, so `JSON.stringify` gives us
 * correct escaping for arbitrary content (colons, quotes, newlines escaped).
 */
function yamlScalar(value: string): string {
  return JSON.stringify(value);
}

/** Decodes a scalar, stripping double or single quotes if present. */
function parseScalar(raw: string): string {
  const text = raw.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1);
  }
  return text;
}

/**
 * Parses a `[a, b, c]` flow array. Tags here are category ids and platform
 * names (no embedded commas), so a naive comma split is sufficient.
 */
function parseArray(raw: string): string[] {
  let inner = raw.trim();
  if (inner.startsWith('[')) inner = inner.slice(1);
  if (inner.endsWith(']')) inner = inner.slice(0, -1);
  if (!inner.trim()) return [];
  return inner
    .split(',')
    .map((part) => parseScalar(part))
    .filter((part) => part.length > 0);
}

export function encodeFrontmatter(fm: OkfFrontmatter): string {
  const lines: string[] = ['---', `type: ${yamlScalar(fm.type)}`];
  if (fm.title !== undefined) lines.push(`title: ${yamlScalar(fm.title)}`);
  if (fm.description) lines.push(`description: ${yamlScalar(fm.description)}`);
  if (fm.resource) lines.push(`resource: ${yamlScalar(fm.resource)}`);
  if (fm.tags && fm.tags.length > 0) {
    lines.push(`tags: [${fm.tags.map(yamlScalar).join(', ')}]`);
  }
  if (fm.timestamp) lines.push(`timestamp: ${fm.timestamp}`);
  lines.push('---');
  return lines.join('\n');
}

/**
 * Splits leading `--- ... ---` frontmatter from the markdown body. Files with
 * no (or malformed) frontmatter come back as `{ type: 'Unknown' }` + full text
 * so the importer can skip them rather than throwing.
 */
export function parseFrontmatter(text: string): {
  frontmatter: OkfFrontmatter;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) {
    return { frontmatter: { type: 'Unknown' }, body: text };
  }

  const [, block, body] = match;
  const fm: OkfFrontmatter = { type: 'Unknown' };

  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const colon = line.indexOf(':');
    if (colon === -1) continue;

    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();

    switch (key) {
      case 'type':
        fm.type = parseScalar(value);
        break;
      case 'title':
        fm.title = parseScalar(value);
        break;
      case 'description':
        fm.description = parseScalar(value);
        break;
      case 'resource':
        fm.resource = parseScalar(value);
        break;
      case 'timestamp':
        fm.timestamp = parseScalar(value);
        break;
      case 'tags':
        fm.tags = parseArray(value);
        break;
    }
  }

  return { frontmatter: fm, body };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toIso(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

/** Filesystem-safe slug for a category id used as a filename. */
function slug(categoryId: string): string {
  return categoryId.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';
}

function humanize(categoryId: string): string {
  return categoryId
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function distinctPlatforms(facts: Fact[]): string[] {
  const seen = new Set<string>();
  for (const fact of facts) {
    if (fact.sourcePlatform) seen.add(fact.sourcePlatform);
  }
  return [...seen];
}

function latestTimestamp(facts: Fact[]): number {
  return facts.reduce((max, fact) => Math.max(max, fact.createdAt ?? 0), 0);
}

function withFrontmatter(fm: OkfFrontmatter, body: string): string {
  return `${encodeFrontmatter(fm)}\n\n${body.trim()}\n`;
}

/** Strips directory + `.md` to recover a category id when no `tags` are present. */
function categoryIdFromPath(path: string): string {
  const base = path.split('/').pop() ?? path;
  return base.replace(/\.md$/i, '');
}

// ---------------------------------------------------------------------------
// Export: in-memory data → OKF bundle (Map<path, content>)
// ---------------------------------------------------------------------------

export function buildOkfBundle(input: OkfBundleInput): Map<string, string> {
  const { facts, categories, documents } = input;
  const files = new Map<string, string>();
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  const aboutme = documents.find((doc) => doc.categoryId === ABOUTME_ID);
  const categoryDocs = documents.filter(
    (doc) => doc.categoryId !== ABOUTME_ID && doc.content.trim(),
  );

  // categoryId → markdown body (existing per-category fact rendering)
  const factMarkdowns = factsToMarkdown(facts, categories);

  // --- Category profile documents ---
  for (const doc of categoryDocs) {
    const category = categoryById.get(doc.categoryId);
    const fm: OkfFrontmatter = {
      type: 'Memory Category',
      title: doc.title || category?.name || humanize(doc.categoryId),
      description: category?.description,
      tags: [doc.categoryId],
      timestamp: toIso(doc.updatedAt),
    };
    files.set(`categories/${slug(doc.categoryId)}.md`, withFrontmatter(fm, doc.content));
  }

  // --- Fact sets (one per category that has facts) ---
  for (const [categoryId, markdown] of Object.entries(factMarkdowns)) {
    const category = categoryById.get(categoryId);
    const categoryFacts = facts.filter((fact) => fact.categoryId === categoryId);
    const fm: OkfFrontmatter = {
      type: 'Fact Set',
      title: category?.name ?? humanize(categoryId),
      description: category?.description,
      tags: [categoryId, ...distinctPlatforms(categoryFacts)],
      timestamp: toIso(latestTimestamp(categoryFacts) || Date.now()),
    };
    files.set(`facts/${slug(categoryId)}.md`, withFrontmatter(fm, markdown));
  }

  // --- About Me profile ---
  if (aboutme && aboutme.content.trim()) {
    const fm: OkfFrontmatter = {
      type: 'Profile',
      title: aboutme.title || 'About Me',
      description: 'Narrative profile synthesised from all memory categories.',
      timestamp: toIso(aboutme.updatedAt),
    };
    files.set('aboutme.md', withFrontmatter(fm, aboutme.content));
  }

  // --- Index files (where all cross-links live) ---
  files.set(
    'categories/index.md',
    buildIndex('Memory Categories', 'Index', categoryDocs.map((doc) => ({
      title: categoryById.get(doc.categoryId)?.name || doc.title || humanize(doc.categoryId),
      href: `/categories/${slug(doc.categoryId)}.md`,
    }))),
  );

  files.set(
    'facts/index.md',
    buildIndex('Fact Sets', 'Index', Object.keys(factMarkdowns).map((categoryId) => ({
      title: categoryById.get(categoryId)?.name ?? humanize(categoryId),
      href: `/facts/${slug(categoryId)}.md`,
    }))),
  );

  const rootLinks: Array<{ title: string; href: string }> = [];
  if (files.has('aboutme.md')) rootLinks.push({ title: 'About Me', href: '/aboutme.md' });
  if (categoryDocs.length > 0) {
    rootLinks.push({ title: 'Memory Categories', href: '/categories/index.md' });
  }
  if (Object.keys(factMarkdowns).length > 0) {
    rootLinks.push({ title: 'Fact Sets', href: '/facts/index.md' });
  }
  files.set('index.md', buildIndex('Memory Bundle', 'Profile Index', rootLinks));

  // --- Change log (flattened document history) ---
  const log = buildLog(documents, categoryById);
  if (log) files.set('log.md', log);

  return files;
}

function buildIndex(
  title: string,
  type: string,
  links: Array<{ title: string; href: string }>,
): string {
  const fm: OkfFrontmatter = { type, title, timestamp: toIso(Date.now()) };
  const lines = links.map((link) => `- [${link.title}](${link.href})`);
  const body = `# ${title}\n\n${lines.join('\n')}`;
  return withFrontmatter(fm, body);
}

function buildLog(
  documents: MemoryDocument[],
  categoryById: Map<string, Category>,
): string | null {
  const entries: Array<{ timestamp: number; line: string }> = [];
  for (const doc of documents) {
    const name = categoryById.get(doc.categoryId)?.name || doc.title || doc.categoryId;
    for (const history of doc.history) {
      entries.push({
        timestamp: history.timestamp,
        line: `- ${toIso(history.timestamp)} — **${name}** v${history.version} (${history.source})`,
      });
    }
  }
  if (entries.length === 0) return null;

  entries.sort((a, b) => b.timestamp - a.timestamp);
  const fm: OkfFrontmatter = { type: 'Log', title: 'Change Log', timestamp: toIso(Date.now()) };
  const body = `# Change Log\n\n${entries.map((entry) => entry.line).join('\n')}`;
  return withFrontmatter(fm, body);
}

// ---------------------------------------------------------------------------
// Import: OKF bundle (Map<path, content>) → documents + facts
// ---------------------------------------------------------------------------

export function parseOkfBundle(files: Map<string, string>): ParsedOkfBundle {
  const documents: ParsedOkfDocument[] = [];
  const facts: Partial<Fact>[] = [];

  for (const [path, raw] of files) {
    if (!path.toLowerCase().endsWith('.md')) continue;

    const base = (path.split('/').pop() ?? path).toLowerCase();
    // Navigation / history artifacts are regenerated on export — skip on import.
    if (base === 'index.md' || base === 'log.md') continue;

    const { frontmatter, body } = parseFrontmatter(raw);

    if (frontmatter.type === 'Memory Category' || frontmatter.type === 'Profile') {
      const categoryId =
        frontmatter.type === 'Profile'
          ? ABOUTME_ID
          : frontmatter.tags?.[0] ?? categoryIdFromPath(path);
      documents.push({
        categoryId,
        title: frontmatter.title ?? '',
        content: body.trim(),
        type: frontmatter.type,
        timestamp: frontmatter.timestamp,
      });
    } else if (frontmatter.type === 'Fact Set') {
      const categoryId = frontmatter.tags?.[0] ?? categoryIdFromPath(path);
      const parsed = markdownToFacts(body, categoryId);

      const createdAt = frontmatter.timestamp ? Date.parse(frontmatter.timestamp) : NaN;
      if (!Number.isNaN(createdAt)) {
        for (const fact of parsed) fact.createdAt = createdAt;
      }
      facts.push(...parsed);
    }
    // Unknown / Index / Log types are ignored.
  }

  return { documents, facts };
}
