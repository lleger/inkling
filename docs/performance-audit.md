# Performance Audit Notes

Last measured: 2026-05-31, production preview on `localhost:4173`.

## Baseline Measurements

| Path | Metric | Value | Notes |
| --- | ---: | ---: | --- |
| `/login` | LCP | 238ms | Excellent; previously had Google Fonts in critical path. |
| `/` empty home | LCP | 505ms | Render-delay dominated. |
| `/notes/:id` empty editor | LCP | 1,128ms | Main bottleneck; editor and shell dependencies on critical path. |
| Editor typing | INP | 94ms | Good on a small note; processing was 58ms. |
| All measured paths | CLS | 0.00 | No layout instability found. |

## Top Five Work Items

1. Split editor bundles by mode.
   `Editor.tsx` currently pulls Markdown, Rich Text, and Preview editor stacks together. The note route loads both rich text and markdown Lexical dependencies even for one mode.

2. Defer app-shell modals and heavy panels.
   `CommandPalette`, `MoveToFolderModal`, `FolderIconPickerModal`, and note detail/outline panels should load when opened, not during first app/editor render.

3. Optimize note metadata query payload.
   `listNotes()` currently selects full `content` even though `/api/notes` returns only metadata. This wastes D1 read bandwidth and Worker CPU/memory as note count and note size grow.

4. Avoid post-save refetch churn.
   The save mutation receives the updated note from `/api/notes/:id/ops`, but still invalidates/refetches `/api/notes` and sometimes `/api/notes/:id` immediately after save.

5. Fix dev PWA manifest response.
   `/manifest.webmanifest` returns `text/html` in dev, causing a manifest syntax console error. Production emits the manifest correctly, but dev should not hide real PWA issues behind noise.

## Target

Keep the most important interactions at or below 100ms where practical, especially editor typing, mode switching after code-splitting warmup, command palette open/search, and note navigation.

## Follow-up Measurements

Measured after the first optimization pass on the local dev server.

| Path / interaction | Metric | Value | Result |
| --- | ---: | ---: | --- |
| `/login?mode=signin` | LCP | 230ms | Stable. CLS was 0.01 from the auth page render. |
| `/` home | LCP | 321ms | Improved from 505ms. |
| `/notes/:id` split editor | LCP | 1,110ms | Still the main load bottleneck; default split/rich editor rendering still needs Lexical before meaningful content paints. |
| Editor typing | INP | 87ms | Meets the <=100ms interaction target. |
| Command palette open/search | INP | 72ms | Meets the <=100ms interaction target. |
| Autosave | Network | 1 POST | Save now patches cache from `/ops`; no immediate `/api/notes` or `/api/notes/:id` refetch followed the save. |
| Dev manifest | Response | 200 `application/manifest+json` | Fixed; no longer returns HTML. |

## Completed Changes

1. Removed Google Fonts from the critical path and self-hosted a subsetted Fraunces wordmark font.
2. Split editor implementations so Markdown, Rich Text, and split preview load through lazy chunks.
3. Deferred command palette, folder modals, note details, and outline drawer until opened.
4. Changed `/api/notes` to select only metadata columns while still allowing content search.
5. Made save cache writes authoritative and limited notes-list invalidation to the exact list query.
6. Served the PWA manifest as JSON in dev without enabling a dev service worker.
7. Replaced the inert editor suspense fallback with a lightweight editable markdown textarea so note content can be read and changed while the full editor chunks load.
8. Returned uncached 404s for obvious scanner paths (`/.env`, `*.php`, `/wp-*`, `/wordpress/*`) before they can be served as the SPA shell.

## Note Route Follow-up

The first code-splitting pass made the note route feel slower because the editor boundary could show while the rich-text chunk loaded. Follow-up changes prewarm the cached/default editor mode from the note route loader and from the app shell, so normal app navigation can fetch the editor before the suspense boundary needs it.

The rich-text editor's first-load chunk was also reduced by deferring non-critical editor chrome until idle:

| Chunk | Before | After |
| --- | ---: | ---: |
| `RichTextEditor` | 26.16KB / 10.04KB gzip | 10.51KB / 4.49KB gzip |

A second split moved non-essential Lexical plugins into an idle-loaded enhancement chunk. The first rich editor chunk now contains only the core composer/render path, node registration, markdown import/export, change handling, and scroll handling.

| Chunk | Before second split | After second split |
| --- | ---: | ---: |
| `RichTextEditor` | 10.51KB / 4.49KB gzip | 3.92KB / 1.91KB gzip |
| `RichTextEnhancements` | bundled into editor | 9.53KB / 4.05KB gzip |

Cold dev-server reload still reports about 1.14s LCP because Vite serves a long module graph in development; use production builds for final user-facing LCP decisions. Production first editor open after login measured 56ms INP with editor preloading active.

## Production Preview Measurements

Measured after the lightweight editor fallback and scanner-path 404 changes using `pnpm run build` + `pnpm run preview` on `localhost:4173`.

| Path / interaction | Metric | Value | Notes |
| --- | ---: | ---: | --- |
| Direct `/notes/:id` rich editor reload | LCP | 996ms | LCP element was editor text; TTFB was 2ms and render delay was 994ms. |
| Direct `/notes/:id` split editor reload | LCP | 1,007ms | TTFB was 2ms and render delay was 1,005ms. |
| Direct `/notes/:id` rich editor reload | Time to editable fallback | ~599ms | Lightweight textarea appeared before the rich editor finished loading. |
| Direct `/notes/:id` rich editor reload | Time to rich editor | ~900ms | Full rich editor became available after the fallback. |
| Direct `/notes/:id` rich editor reload | Time to rich enhancements | ~1,207ms | Non-critical editor plugins/chrome loaded after the core editor. |

The remaining note-route bottleneck is client render/JavaScript work, not Worker or network latency. The direct note LCP is now good by Core Web Vitals thresholds, and perceived editing starts earlier than LCP because the fallback editor is usable while rich text initializes.

Editor preloading now happens in four places:

1. App shell idle time when no note is active.
2. Note route loader for direct note loads.
3. Immediately before programmatic note navigation.
4. Hover/focus/touch on note cards and sidebar note rows.

## Remaining Work

1. Collect real-user RUM for `/notes/:id` after deploying these changes; prior Cloudflare RUM samples were sparse and mostly login traffic.
2. If cold mobile devices still feel slow, consider an architectural rich-editor delay: keep the lightweight markdown editor active until focus or explicit rich-mode interaction, then upgrade to Lexical.
3. If scanner traffic still appears in analytics after deploy, add Cloudflare WAF/custom rules at the zone edge so probes are rejected before Worker execution.
