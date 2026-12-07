# CP03-02 Responsive Application Shell Handoff

**Status:** implementation checkpoint `e731fec40061fe166d64ee5962f5cee40a93d401` on `cp03/integration`, based on `67e6a8cf4b0a6dd66d87a8fe097f15d93ba2eebc`. This checkpoint does not start CP03-03.

## Delivered

- Reorganized primary navigation to Home, Cyclopedia, Map, Hunts, and Character (Me on mobile). Secondary destinations are under More; assistant navigation targets the existing Home assistant section, and guild/admin links remain behind their existing authentication/authorization boundaries.
- Added responsive compact global search access, retained the existing keyboard shortcut, and kept guest appearance settings accessible. Signed-in users find appearance controls within the account dialog.
- Added visitor mode without logging out. Only verified characters remain selectable; pending ownership claims are displayed as status, not offered as active characters. Visitor mode exposes no active character ID and gates character-scoped quest progress, account activity, and saved-character hunt history. Hunt plans remain browser-session data in visitor mode.
- Added entity-name breadcrumb reporting from already-loaded Item, Quest, NPC, Hunt Zone, and Location detail state; no additional entity requests were introduced. Creature detail continues to show its generic context label because CP-02 retains ownership of `CreatureDetailPage.tsx` until the CP03-03 handoff.
- Added EN, ES, and PT-BR shell labels, a bounded/scrollable account dialog, and regression assertions for navigation, guest appearance access, verified ownership, and visitor progress boundaries.

## Validation

- `npm run check` — passed, including typecheck, lint, localization parity, design/layout, data-presentation, and existing feature checks.
- `npm run typecheck`, `npm run check:nav-compact`, and `git diff --check` — passed on the final source.
- Isolated production build — passed with `npm run build -- --outDir /tmp/tibiahub-cp03-shell-release-build`. Build output was removed afterward and the served `frontend/dist` was not changed.
- Browser smoke check used a loopback-only Vite server and 390×844, 1024×768, and 1440×900 viewports. Mobile showed the five intended destinations; the More menu, guest appearance popover, and Hunt Planner navigation worked. The temporary server was stopped.
- The browser's local API returned a 500 while loading Hunt recommendations and also logged an invalid-URL resource error. The shell rendered, but live recommendations and authenticated-only account interactions could not be fully accepted. No authentication boundary was bypassed.

Existing warnings were not expanded into unrelated cleanup: full lint reported 42 warnings (including Fast Refresh and hook-dependency warnings), brand validation reported six existing icon-migration warnings, and Vite reported the existing large-main-chunk and external-output-directory warnings.

## Ownership and integration boundaries

- CP-02 retains `CreatureDetailPage.tsx`, Creature/Boss semantic contracts, backend Knowledge normalization, relevant API corrections, and Knowledge ingestion/reconciliation.
- No CP-02 worktree, backend source, PostgreSQL, PM2, public deployment, or Session Plan was modified. The optional `AbortSignal` added to `profileApi.claims` only cancels the existing GET request.
- CP03-03 must wait for the formal CP-02 handoff of the Creature detail page and semantic contracts. No visual redesign or deferred product decision was applied here.

## Open review and product inputs

- The full Claude R1–R9 review was not present in the shared handoff; all nine remain unresolved. No recommendations or closures are inferred.
- The individual E1–E12 evidence records and F01–F06 feature definitions were not present in the shared CP03 files. Their statuses, owners, and source evidence remain unverified and require the source register before pilot approval.
- Quick Tools remains a Product Owner scope decision. Black Market remains conditional under TH-R7 and gated by legal, safety, and CipSoft compliance review.
- Before pilot, verify authenticated and visitor boundaries, responsive and keyboard behavior, locale/theme persistence, and applicable privacy, accessibility, and linguistic review gates.
- CP-01/CP-02 must determine whether the absent email and synchronization PM2 workers are required and compatible; avoid starting legacy workers that could compete with the canonical Knowledge worker.
- Versioned frontend deployment remains due no later than CP-05: exact-commit build, release-specific artifact directory, hashes/provenance, controlled release pointer, and rollback without rebuilding, using the existing deployment mechanism.
