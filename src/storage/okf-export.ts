import { zipSync, strToU8 } from 'fflate';
import { buildOkfBundle } from '@/core/okf';
import { loadSchema } from '@/core/schema';
import { getAllFacts, getAllDocuments } from './db';

// Storage glue for OKF export: pulls confirmed memory from IndexedDB, builds an
// OKF bundle (Map<path, content>), zips it with fflate, and triggers download.

function downloadBinary(data: Uint8Array, filename: string, mimeType: string): void {
  const blob = new Blob([data as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function exportAsOkfBundle(): Promise<void> {
  const [facts, documents, schema] = await Promise.all([
    getAllFacts(),
    getAllDocuments(),
    loadSchema(),
  ]);

  const confirmed = facts.filter((fact) => fact.status === 'confirmed');
  const files = buildOkfBundle({
    facts: confirmed,
    categories: schema.categories,
    documents,
  });

  const zipInput: Record<string, Uint8Array> = {};
  for (const [path, content] of files) {
    zipInput[path] = strToU8(content);
  }

  const zipped = zipSync(zipInput, { level: 6 });
  downloadBinary(zipped, 'memory-okf-bundle.zip', 'application/zip');
}
