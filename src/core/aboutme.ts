import type { MemoryDocument, ProviderConfig, Category, Fact } from '@/types';
import { createProvider } from '@/core/providers/index';
import { getAllDocuments, getAllFacts, getDocument, saveDocument } from '@/storage/db';
import { loadSchema } from '@/core/schema';
import { storage } from '@/utils/browser';

export const ABOUTME_ID = '_aboutme';

const MAX_HISTORY = 20;

/** Render a fact's value as readable text for the prompt. */
function factValueText(fact: Fact): string {
  if (typeof fact.value.text === 'string') return fact.value.text;
  if (Array.isArray(fact.value.items)) return (fact.value.items as unknown[]).join(', ');
  return JSON.stringify(fact.value);
}

/**
 * Build the LLM prompt to generate an "About Me" profile.
 *
 * Draws on both the merged category documents and any confirmed facts that
 * haven't been merged into a document yet, so nothing the user has confirmed
 * is invisible to the profile.
 */
export function buildAboutMePrompt(
  docs: MemoryDocument[],
  categories: Category[],
  unmergedFacts: Fact[] = [],
): { system: string; user: string } {
  const system = `You are synthesizing a personal profile from category documents and known facts about one person.

Rules:
- Write in third person
- Be specific and substantive: include concrete details (names, tools, preferences, specifics), not just generalities
- Draw on BOTH the category documents and the additional facts provided
- Order categories by relevance and note connections between them
- Return ONLY markdown, no explanation

Output format:
## Profile Overview
A substantive paragraph (4-6 sentences) synthesizing who this person is across all categories, weaving in the most important specifics.

## Categories
For each category with information, create a ### heading with the category name, followed by a short paragraph (2-4 sentences) capturing the key specifics — not a single generic sentence.`;

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const docSections = docs
    .map((d) => {
      const name = categoryMap.get(d.categoryId) || d.title;
      return `### ${name}\n${d.content}`;
    })
    .join('\n\n');

  let user = docSections
    ? `Here are the current profile documents for this person:\n\n${docSections}`
    : `This person has no merged profile documents yet.`;

  if (unmergedFacts.length > 0) {
    const factsByCategory = new Map<string, Fact[]>();
    for (const fact of unmergedFacts) {
      const group = factsByCategory.get(fact.categoryId) ?? [];
      group.push(fact);
      factsByCategory.set(fact.categoryId, group);
    }

    const factSections = [...factsByCategory.entries()]
      .map(([categoryId, facts]) => {
        const name = categoryMap.get(categoryId) || categoryId;
        const lines = facts.map((f) => `- ${f.key}: ${factValueText(f)}`).join('\n');
        return `### ${name}\n${lines}`;
      })
      .join('\n\n');

    user += `\n\nAdditional confirmed facts about this person that are not yet captured in the documents above — incorporate these too:\n\n${factSections}`;
  }

  return { system, user };
}

/**
 * Generate (or regenerate) the "About Me" summary document.
 *
 * Loads all existing MemoryDocuments, filters to those with content
 * (excluding the aboutme doc itself), builds a prompt, calls the LLM,
 * and saves the result as a MemoryDocument with id '_aboutme'.
 *
 * Returns the saved document, or null if there are no docs with content.
 */
export async function generateAboutMe(): Promise<MemoryDocument | null> {
  // Load all documents, the schema, and all facts
  const [allDocs, schema, allFacts] = await Promise.all([
    getAllDocuments(),
    loadSchema(),
    getAllFacts(),
  ]);

  // Filter to docs with content, excluding the aboutme doc itself
  const contentDocs = allDocs.filter(
    (d) => d.categoryId !== ABOUTME_ID && d.content.trim(),
  );

  // Confirmed facts whose category has no document yet, so they still
  // contribute to the profile even before the category has been merged.
  const documentedCategories = new Set(contentDocs.map((d) => d.categoryId));
  const unmergedFacts = allFacts.filter(
    (f) => f.status === 'confirmed' && !documentedCategories.has(f.categoryId),
  );

  if (contentDocs.length === 0 && unmergedFacts.length === 0) {
    return null;
  }

  // Build the prompt
  const { system, user } = buildAboutMePrompt(contentDocs, schema.categories, unmergedFacts);

  // Call the configured LLM provider
  const config = await storage.get<ProviderConfig>('providerConfig');
  const provider = createProvider(config || { type: 'ollama' });
  const rawResponse = await provider.chat(
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    config?.model || 'llama3',
  );

  // Strip markdown code fences if the LLM wrapped its response
  const newContent = rawResponse
    .replace(/^```(?:markdown|md)?\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim();

  // Check if we're regenerating (existing aboutme doc)
  const existingDoc = await getDocument(ABOUTME_ID);

  const history = existingDoc ? [...existingDoc.history] : [];
  if (existingDoc && existingDoc.content) {
    history.push({
      content: existingDoc.content,
      version: existingDoc.version,
      timestamp: existingDoc.updatedAt || Date.now(),
      source: 'aboutme-generate',
    });
  }
  // Cap history
  while (history.length > MAX_HISTORY) {
    history.shift();
  }

  const doc: MemoryDocument = {
    id: ABOUTME_ID,
    categoryId: ABOUTME_ID,
    title: 'About Me',
    content: newContent,
    version: existingDoc ? existingDoc.version + 1 : 1,
    history,
    updatedAt: Date.now(),
    syncedAt: null,
  };

  await saveDocument(doc);
  return doc;
}
