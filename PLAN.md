# Plan — Open Knowledge Format (OKF) export & import

> Last updated: 2026-06-22
> Status: Implemented — lint + 10 tests + Chrome build green. Remaining: manual in-browser verify (T5).

## Objective

Make the extension a two-way citizen of Google Cloud's **Open Knowledge Format (OKF v0.1)**:

1. **Export** all confirmed memory (category documents, the About Me profile, and per-category fact sets) as a single conformant OKF bundle (`.zip`).
2. **Import** an OKF bundle back into the extension *additively* (merged through existing dedup), so a profile exported here — or produced by any other OKF tool — can seed memory.

This serves the project's core values: portability, no vendor lock-in, working in the open, and data integrity. It is low-effort here because the content layer (narrative markdown documents + per-fact markdown) already exists; OKF only adds the *envelope* (YAML frontmatter, bundle layout, cross-links).

## What OKF is (so future sessions don't re-research)

- An OKF **bundle** is a **directory of markdown files**, one concept per file; the file path is the concept's identity.
- Each file = **YAML frontmatter** + **markdown body**.
- Frontmatter: `type` is the **only required** field. Recommended: `title`, `description`, `resource`, `tags` (array), `timestamp` (ISO 8601).
- Files **cross-link** via relative markdown links (`[label](/path/to/file.md)`) → forms a knowledge graph.
- Optional `index.md` (hierarchical navigation) and `log.md` (chronological change history).
- No SDK, no runtime, no required compression. Spec fits on one page.
- Spec/reference: https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf

## Approach

### Bundle layout we will emit

```
memory-bundle/
├── index.md                  # type: Profile Index — links to aboutme, every category & fact set
├── aboutme.md                # type: Profile — the pinned About Me MemoryDocument
├── categories/
│   ├── index.md              # type: Index — links each category doc
│   ├── <categoryId>.md       # type: Memory Category — MemoryDocument.content
│   └── ...
├── facts/
│   ├── index.md              # type: Index — links each fact set
│   ├── <categoryId>.md       # type: Fact Set — factsToMarkdown() output
│   └── ...
└── log.md                    # type: Log — flattened DocumentHistoryEntry[] across documents
```

### Frontmatter field mapping

| OKF field   | Source                                                        |
|-------------|--------------------------------------------------------------|
| `type`      | `"Profile Index"` / `"Profile"` / `"Memory Category"` / `"Fact Set"` / `"Index"` / `"Log"` |
| `title`     | `Category.name` / `MemoryDocument.title`                      |
| `description`| `Category.description`                                       |
| `tags`      | `[categoryId, ...distinct sourcePlatforms]`                  |
| `timestamp` | `updatedAt` / `createdAt` → ISO 8601                          |
| body        | existing markdown (unchanged); per-fact `confidence`/`source` stay inline |

Cross-links: each `facts/<cat>.md` links to `categories/<cat>.md`; `aboutme.md` and both `index.md` files link to every category. Links use OKF's relative `/path.md` convention.

### New dependency (approved)

- **`fflate`** (~8KB, zero transitive deps) for zip create (`zipSync`) and read (`unzipSync`).
- Add to `dependencies` in package.json. This is the only new dependency; flagged and approved by user on 2026-06-22.

### Import semantics

- Accept a `.zip` (or a single `.md` for convenience). Walk entries, split frontmatter from body, route by `type`:
  - `Memory Category` / `Profile` → upsert a `MemoryDocument` via existing document plumbing (preserve/extend version history).
  - `Fact Set` → reuse existing `markdownToFacts()`; use frontmatter `tags[0]` as `categoryId` and `timestamp` to fill `createdAt` (fields the current parser drops).
- **Additive, not destructive.** Unlike `importFromJSON` (clear-then-replace), OKF import runs new facts through the existing dedup (exact + Jaccard) and merges documents. Importing a partial bundle must never wipe existing memory.
- `index.md` / `log.md` are ignored on import (navigation/history artifacts, not source of truth).

### Frontmatter parsing

- No new dependency. A ~25-line splitter: detect leading `---\n ... \n---\n`, parse simple `key: value` and `key: [a, b]` lines. OKF frontmatter is intentionally minimal, so a full YAML parser is overkill. Reject/skip files with malformed frontmatter rather than throwing the whole import.

## Files

| File | Change |
|------|--------|
| `src/core/okf.ts` | **New.** `buildOkfBundle(): Promise<Map<path,string>>`, `parseOkfBundle(files): {documents, facts}`, frontmatter encode/decode helpers. Pure, no DB/zip — testable. |
| `src/storage/okf-export.ts` | **New.** Pulls from DB (`getAllFacts`, `getAllDocuments`, `loadSchema`), calls `buildOkfBundle`, `zipSync` → `downloadFile(zip, 'memory-okf-bundle.zip', 'application/zip')`. |
| `src/storage/okf-import.ts` | **New.** `unzipSync` → `parseOkfBundle` → additive merge (`saveDocument`, dedup + `addFact`). |
| `src/sidepanel/pages/Settings.tsx` | Add "Export OKF bundle" + "Import OKF bundle" buttons in the existing data-management section, beside the current Markdown/JSON controls. |
| `package.json` | Add `fflate`. |
| `src/core/okf.test.ts` | **New.** Round-trip + frontmatter unit tests (see Verification). |
| `STATE.md` | Update once shipped. |

## Tasks

- [x] T0 — Unblock build. (Already green in working tree; `npm run lint` passes.)
- [x] T1 — `src/core/okf.ts`: frontmatter encode/decode + `buildOkfBundle`/`parseOkfBundle` (pure).
- [x] T2 — Vitest added; `src/core/okf.test.ts` — 10 tests (frontmatter, bundle structure, round trip). Passing.
- [x] T3 — `src/storage/okf-export.ts` + "Export OKF bundle" button; `fflate` added.
- [x] T4 — `src/storage/okf-import.ts` (additive merge through dedup) + "Import OKF bundle" button.
- [ ] T5 — **(user)** Manual verify in Chrome: load `dist-chrome/`, export bundle, unzip to confirm shape, re-import into a fresh profile, confirm facts land in review queue and docs restore.

## Decisions Made

| Decision | Rationale | Date |
|----------|-----------|------|
| Do OKF export **and** import (full feature) | User chose "Plan first, full feature" | 2026-06-22 |
| Ship bundles as `.zip` via `fflate` | Matches how OKF is meant to be shipped; cleanest UX; user approved the dep | 2026-06-22 |
| Import is **additive/dedup**, never clear-then-replace | OKF is a multi-file bundle; partial imports must not wipe memory | 2026-06-22 |
| Hand-rolled frontmatter parser, no YAML dep | OKF frontmatter is intentionally minimal; avoids a dependency | 2026-06-22 |
| Keep existing JSON/Markdown export untouched | OKF is additive; JSON stays the full-fidelity backup format | 2026-06-22 |

## Open Questions (resolved)

- [x] **Test runner:** Vitest, approved 2026-06-22. Standalone `vitest.config.ts` (avoids the crxjs plugin).
- [x] `resource` frontmatter — left empty for v1 (no canonical per-concept URL).
- [x] `aboutme.md` — separate `type: Profile` file (cleaner type semantics), confirmed.

## Out of Scope (this pass)

- Direct push to Google Cloud Knowledge Catalog / any network upload — export produces a local file only.
- Live OKF graph visualizer (Google ships a static HTML one; bundle is compatible with it already).
- Manifest gap (Perplexity/Grok) and other STATE.md issues — tracked separately, not part of OKF work.
