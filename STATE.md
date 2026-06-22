# LLM Memory Extractor — Project State

> Last updated: 2026-03-02 (post capture-sync/threshold/merge-prompt commit)

## Overview

Browser extension (Chrome + Firefox) that captures LLM conversations and extracts personal facts/preferences using AI. Local-first, BYOK (bring your own key), stores everything in IndexedDB.

**Version:** 0.1.0
**License:** MIT
**Branch:** `master` (clean, no uncommitted changes)
**Total source:** ~4,550 lines across 40 files in `src/`

## Architecture

```
manifest.json (MV3 base)
├── manifest.chrome.json   (side_panel override)
├── manifest.firefox.json  (sidebar_action + gecko settings)
│
├── src/background/
│   └── service-worker.ts       # Message router, extraction pipeline, capture state
│
├── src/content/
│   ├── capture.ts              # Content script: toggle, MutationObserver, message sending
│   └── toggle.ts + toggle.css  # Floating capture button (shadow DOM)
│
├── src/adapters/               # Site-specific DOM parsers
│   ├── base.ts                 # Registry + URL matching
│   ├── claude.ts               # claude.ai
│   ├── chatgpt.ts              # chatgpt.com / chat.openai.com
│   ├── gemini.ts               # gemini.google.com
│   ├── perplexity.ts           # perplexity.ai
│   ├── mistral-chat.ts         # chat.mistral.ai
│   └── grok.ts                 # grok.com
│
├── src/core/
│   ├── extraction.ts           # Prompt builder + response parser
│   ├── schema.ts               # 22 default categories, PII rules, schema CRUD
│   ├── merge.ts                # Document merge: narrative profile prompts + cross-category context
│   ├── deduplication.ts        # Jaccard similarity dedup
│   ├── pii-filter.ts           # Keyword + regex PII filtering
│   ├── markdown.ts             # Markdown export/import for facts
│   └── providers/
│       ├── index.ts            # Factory + retry wrapper (ProviderError, withRetry)
│       ├── ollama.ts           # Local Ollama (default)
│       ├── anthropic.ts        # Anthropic API
│       ├── openai.ts           # OpenAI API
│       ├── mistral.ts          # Mistral API
│       ├── google.ts           # Google Generative Language API
│       └── greenpt.ts          # GreenPT API
│
├── src/storage/
│   ├── db.ts                   # IndexedDB via idb (facts, conversations, schema stores)
│   └── export.ts               # JSON export/import + file download helper
│
├── src/sidepanel/              # Preact UI (side panel)
│   ├── App.tsx                 # 4-tab router (Dashboard, Facts, Schema, Settings)
│   ├── pages/
│   │   ├── Dashboard.tsx       # Stats + activity feed + capture state sync
│   │   ├── Facts.tsx           # Fact list with filtering, search, bulk actions
│   │   ├── SchemaEditor.tsx    # Category editor + PII rules
│   │   └── Settings.tsx        # Provider config + data management
│   └── components/
│       ├── FactCard.tsx
│       ├── CategoryEditor.tsx
│       └── ProviderConfig.tsx
│
├── src/types/                  # TypeScript interfaces
│   ├── facts.ts                # Fact, Message, CapturedConversation, ExtractedFact
│   ├── schema.ts               # Category, PIIRule, ExtractionSchema, StoredSchema
│   ├── providers.ts            # ChatMessage, LLMProvider, ProviderType, ProviderConfig
│   ├── adapters.ts             # SiteAdapter
│   └── index.ts                # Re-exports
│
└── src/utils/
    └── browser.ts              # Cross-browser API abstraction (Chrome/Firefox)
```

## Tech Stack

| Layer          | Technology                         |
|----------------|------------------------------------|
| UI framework   | Preact 10 + JSX                    |
| Styling        | Tailwind CSS 4                     |
| Build          | Vite 6 + @crxjs/vite-plugin       |
| Storage        | IndexedDB via `idb` library        |
| IDs            | `uuid` v13                         |
| Language       | TypeScript 5.9 (strict mode)       |
| Manifest       | MV3 (base + per-browser overrides) |

## Extraction Pipeline

1. User clicks floating toggle button on a supported LLM site
2. Content script watches for new messages via MutationObserver
3. On stop (or page unload), messages sent to service worker — **minimum 1 message** required (was 3)
4. Service worker stores conversation in IndexedDB
5. Loads user's extraction schema (22 categories by default)
6. Builds dynamic prompt from schema + formats conversation transcript
7. Sends to configured LLM provider (Ollama by default)
8. Parses JSON response (3 strategies: direct, code-block, brace extraction)
9. Deduplicates against existing facts (exact + Jaccard similarity >= 0.5)
10. Filters through PII rules (22 keyword + 7 regex rules)
11. Stores facts as `pending` in IndexedDB
12. Updates badge count

## Capture State Sync

The floating icon and sidebar toggle now stay in sync bidirectionally:
- **Sidebar → floating icon:** Sidebar sends `SET_CAPTURE_STATE` to content script (existing)
- **Floating icon → sidebar:** Content script sends `TOGGLE_CAPTURE` to service worker, which broadcasts `CAPTURE_STATE_CHANGED` to all extension pages
- **On sidebar mount:** Dashboard queries active tab via `GET_CAPTURE_STATE` to initialize toggle state

## Supported Sites

| Site            | Adapter       | In content_scripts manifest |
|-----------------|---------------|-----------------------------|
| Claude          | claude.ts     | Yes                         |
| ChatGPT         | chatgpt.ts    | Yes                         |
| Gemini          | gemini.ts     | Yes                         |
| Perplexity      | perplexity.ts | **No** (missing from manifest) |
| Mistral Le Chat | mistral-chat.ts | Yes                       |
| Grok            | grok.ts       | **No** (missing from manifest) |

## LLM Providers

| Provider   | Auth        | Default Model |
|------------|-------------|---------------|
| Ollama     | None (local)| llama3        |
| Anthropic  | API key     | —             |
| OpenAI     | API key     | —             |
| Mistral    | API key     | —             |
| Google     | API key     | —             |
| GreenPT    | API key     | —             |

## Build & CI

- **Build:** `npm run build:chrome` / `npm run build:firefox` (outputs to `dist-chrome/` / `dist-firefox/`)
- **Dev:** `npm run dev` (Vite HMR)
- **Lint:** `npm run lint` (tsc --noEmit)
- **CI:** GitHub Actions on push/PR to master — install, type-check, build both targets, report bundle size

## Known Issues

### TypeScript Error
```
src/sidepanel/components/ProviderConfig.tsx(23,3): error TS2322:
  Type '{}' is not assignable to type 'Record<string, string>'.
```
The `lint` script and CI type-check will fail due to this error.

### Missing Content Script Matches
Perplexity (`perplexity.ai`) and Grok (`grok.com`) have adapters but are **not listed** in `manifest.json` `content_scripts.matches`. The content script won't be injected on those sites, so capture won't work there.

### Missing `ollama-rules.json` in Root
The manifest references `ollama-rules.json` at the root, but the actual file is at `public/ollama-rules.json`. The build copies it to `dist-chrome/ollama-rules.json` correctly, so this works in production but could confuse developers.

### Tests (minimal)
Vitest is now configured (`vitest.config.ts`, `npm test`). Coverage is currently limited to the OKF round-trip (`src/core/okf.test.ts`); the rest of the codebase still has no tests.

### No CLAUDE.md
No `CLAUDE.md` file exists for AI-assisted development context.

## Document Merge / Profile Building

The merge system (`src/core/merge.ts`) takes confirmed facts and merges them into per-category markdown documents via LLM:
- **Narrative prompts:** LLM is instructed to write coherent prose profiles, not flat bullet lists
- **Temporal context:** Fact dates are included so the LLM can note evolution over time
- **Cross-category context:** When merging a category, summaries (first 300 chars) of other category documents are provided so the LLM can make connections
- **History:** Documents maintain a version history (max 20 entries) for rollback

## What Works

- Full extraction pipeline (capture -> LLM -> parse -> deduplicate -> PII filter -> store)
- Single-message conversation capture (minimum threshold: 1 message)
- Bidirectional capture state sync between floating icon and sidebar toggle
- Narrative profile building with cross-category context
- 6 LLM provider integrations with retry logic
- 6 site adapters (4 actually wired into manifest)
- Side panel UI with 4 tabs (Dashboard, Facts, Schema, Settings)
- Configurable extraction schema with 22 default categories
- PII protection (29 rules: 22 keyword + 7 regex)
- Fact deduplication (exact + fuzzy via Jaccard similarity)
- Markdown and JSON export/import
- OKF (Open Knowledge Format) export/import — `src/core/okf.ts` (pure) + `src/storage/okf-export.ts`/`okf-import.ts` (zip via fflate). Export = confirmed facts + category docs + About Me as a cross-linked markdown bundle; import is additive (deduped, facts land as `pending`). Covered by `src/core/okf.test.ts` (Vitest, `npm test`).
- Cross-browser support (Chrome + Firefox)
- Ollama CORS handling via declarativeNetRequest rules
- Activity log (in-memory ring buffer for debugging)
- Badge notifications for new facts

## What's Missing / Not Yet Done

- Tests (no framework, no test files)
- Perplexity and Grok content script injection (manifest gap)
- Chrome Web Store / Firefox Add-ons publishing
- The TS error in ProviderConfig.tsx needs fixing
- No error boundary in the Preact UI
- No offline/sync strategy beyond local IndexedDB
- No conversation history UI (conversations are stored but not browsable)
- No fact editing UI (facts can be confirmed/rejected but values can't be edited inline)
