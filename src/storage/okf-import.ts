import { unzipSync, strFromU8 } from 'fflate';
import { v4 as uuid } from 'uuid';
import type { ExtractedFact } from '@/types';
import type { MemoryDocument } from '@/types/documents';
import { parseOkfBundle, type ParsedOkfDocument } from '@/core/okf';
import { deduplicateFacts } from '@/core/deduplication';
import {
  getAllFacts,
  addFact,
  getDocumentByCategory,
  saveDocument,
} from './db';

// Storage glue for OKF import. Unlike the JSON restore (clear-then-replace),
// this is ADDITIVE: facts run through the existing dedup, and documents preserve
// any prior content in their version history. Importing a partial bundle never
// wipes existing memory.

const MAX_HISTORY = 20;

export interface OkfImportResult {
  factsAdded: number;
  factsSkipped: number;
  documentsImported: number;
}

export async function importOkfBundle(zipData: Uint8Array): Promise<OkfImportResult> {
  // 1. Unzip → Map<path, markdown>
  const unzipped = unzipSync(zipData);
  const files = new Map<string, string>();
  for (const [path, bytes] of Object.entries(unzipped)) {
    if (path.toLowerCase().endsWith('.md')) {
      files.set(path, strFromU8(bytes));
    }
  }

  const { documents, facts } = parseOkfBundle(files);

  // 2. Documents — additive, preserving prior content in history.
  let documentsImported = 0;
  for (const doc of documents) {
    if (!doc.content.trim()) continue;
    await importDocument(doc);
    documentsImported += 1;
  }

  // 3. Facts — through the same dedup the extraction pipeline uses.
  const extracted: ExtractedFact[] = facts
    .filter((fact) => fact.key && fact.value && fact.categoryId)
    .map((fact) => ({
      key: fact.key as string,
      value: fact.value as Record<string, unknown>,
      categoryId: fact.categoryId as string,
      confidence: fact.confidence ?? 1.0,
      evidenceQuote: '',
    }));

  const existing = await getAllFacts();
  const deduped = deduplicateFacts(extracted, existing);

  const now = Date.now();
  for (const fact of deduped) {
    await addFact({
      id: uuid(),
      key: fact.key,
      value: fact.value,
      categoryId: fact.categoryId,
      confidence: fact.confidence,
      // Imported facts enter the review queue like every other fact, so the
      // user vets third-party data before it joins their confirmed profile.
      status: 'pending',
      evidenceQuote: fact.evidenceQuote,
      sourceConversation: 'okf-import',
      sourcePlatform: 'okf-import',
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    factsAdded: deduped.length,
    factsSkipped: extracted.length - deduped.length,
    documentsImported,
  };
}

async function importDocument(parsed: ParsedOkfDocument): Promise<void> {
  const existing = await getDocumentByCategory(parsed.categoryId);
  const now = Date.now();

  if (existing) {
    const history = [
      ...existing.history,
      {
        content: existing.content,
        version: existing.version,
        timestamp: existing.updatedAt,
        source: 'manual-edit' as const,
      },
    ].slice(-MAX_HISTORY);

    await saveDocument({
      ...existing,
      title: parsed.title || existing.title,
      content: parsed.content,
      version: existing.version + 1,
      history,
      updatedAt: now,
    });
    return;
  }

  const fresh: MemoryDocument = {
    id: parsed.categoryId,
    categoryId: parsed.categoryId,
    title: parsed.title || parsed.categoryId,
    content: parsed.content,
    version: 1,
    history: [],
    updatedAt: now,
    syncedAt: null,
  };
  await saveDocument(fresh);
}
