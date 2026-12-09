# TibiaHub Product Backlog

This file tracks product work that must not be lost between implementation passes. It is intentionally separate from active PR scope and from the P0 Knowledge Layer closure report.

## Authoritative recovery roadmap (TH-R0–TH-R8)

This section is TibiaHub's authoritative product sequence. TH-R0 is recovered in the local candidate; CP-01 runtime closure remains open, and TH-R1 implementation is active under the owner's DEV authorization. Remote integration is still a separate checkpoint.

### TH-R0 — Project Recovery

Status: local recovery candidate assembled and validated; deployment remains blocked until remote integration is authorized.

Recover valuable local and branch work into an isolated candidate based on verified `develop`. Preserve provenance and history; the candidate is six commits ahead of `origin/develop` and includes `origin/master` through a normal merge. See the recovery report for runtime and deployment constraints.

### TH-R1 — Knowledge Integrity

Status: implementation in progress. Make canonical Knowledge the reliable source of truth for all consuming modules. Validate provider provenance, normalization, entity mappings, relationships, media bindings, idempotency, durable job recovery, and safe reconciliation. The owner authorizes bounded repairs and synchronization against the verified TibiaHub DEV database; do not modify unrelated applications, bypass operating-system permissions, expose credentials, or perform remote Git integration without its checkpoint.

The first source-backed Creature/Boss damage-modifier normalization increment and current evidence are tracked in [the consolidated TH-R1 implementation report](./reports/2026-12-03-th-r1-knowledge-implementation.md).

### TH-R2 — Complete Cyclopedia

Complete and validate Creature, Item, NPC, Quest, and Hunt Zone coverage and relationships. Preserve explicit unknowns, source provenance, local-media safety, and canonical navigation. NPC commerce and buyer/seller Loot filters remain the dedicated follow-up described in Issue #60.

### TH-R3 — World Explorer

Evolve the existing World Map into a functional map-oriented exploration and planning experience. Spatial results must be canonical and evidence-backed; never infer or fabricate a location from prose or an entity name.

### TH-R4 — Hunt Intelligence and player-contributed data

Build Hunt Intelligence from canonical provider data, public character information, and voluntarily supplied clipboard/JSON hunt data. Validate and moderate contributed data, preserve provenance, and do not collect credentials or automate game actions.

### TH-R5 — Character and Quest Intelligence

Build on verified character ownership and character-scoped progress. Improve quest dependencies, access requirements, completion tracking, and recommendations while preserving account boundaries and explicit uncertainty.

### TH-R6 — Fansite Readiness and Compliance

Complete public product readiness, privacy/cookie controls, accessibility, localization review, operational documentation, and applicable CipSoft fansite requirements before representing compliance as achieved.

### TH-R7 — Black Market (conditional)

Do not begin until legal, safety, and CipSoft compliance review is complete. Any future feature must be a moderated in-game trade coordination surface only: no real-money trades, custody, payments, or automated game transactions.

### TH-R8 — Guild Hub Expansion (lowest priority)

Continue Guild Hub expansion only after the higher-priority knowledge, product, and compliance milestones are stable.

### TibiaHub sustainability guardrails

TibiaHub remains free. No donation collection or monetization is authorized at this stage. Voluntary support is blocked pending immigration, tax, and CipSoft compliance review and explicit owner approval.

## Issue #60 — NPC canonical knowledge and commerce relationships

Status: pending
Priority: high after the current Cyclopedia/navigation work

TibiaHub must maintain NPCs as first-class canonical knowledge in PostgreSQL, with their useful TibiaWiki data and relationships normalized rather than treating NPC names as loose text.

Required outcomes:

- NPCs can be found and explained by the TibiaHub AI assistant using local canonical knowledge.
- Item Detail can resolve who sells an item and who buys it, with links to the canonical NPC detail instead of plain text when the relationship is known.
- NPC Detail must expose the information needed to find/use the NPC: location, canonical spatial relationship when available, buying/selling inventory, access requirements, quest requirements, notes and other supported facts.
- Item/NPC relationships must distinguish at least `sold_by` / seller and `bought_by` / buyer semantics. Unknown or unresolved relationships remain explicit; do not invent matches.
- Cyclopedia > Loot keeps the existing item-category filter intact and adds a separate optional NPC browser/filter experience.
- The NPC selector should behave similarly to the expandable Creature category browser: show the NPC list with local sprite/GIF/media where available; selecting an NPC filters Loot by that NPC's commerce relationship.
- Selecting/opening an NPC must also allow navigation to the NPC Detail page.
- Consider separate Buyer and Seller modes (or equivalent relationship toggle) so the same NPC can filter items it buys vs. items it sells without overloading the existing Loot category facet.
- Runtime reads remain PostgreSQL-only. Provider synchronization/reconciliation belongs to admin/jobs.

Before UI implementation, audit current NPC canonical coverage, raw TibiaWiki documents, external IDs, media coverage, locations, quest/access relations and existing item trade fields so historical data can be reused rather than duplicated.

This is the next product loop after Quest UX. Keep it as a dedicated issue/PR so NPC commerce normalization and Loot filtering do not leak into Quest presentation work.

## Full localization and automatic content translation

Status: pending
Priority: high product/platform work

Goal: the entire user-facing system should support localization, including dynamic knowledge content, not only static interface labels.

### Static UI

- Complete i18next coverage for every user-facing frontend string.
- Remove remaining hard-coded English/Spanish copy from components.
- English, Spanish, and Brazilian Portuguese (EN, ES, PT-BR) are the approved static UI locales. Maintain each locale independently; do not regenerate PT-BR from Spanish.

### Canonical/dynamic knowledge content

Automatic translation is feasible, but translated prose must NOT overwrite canonical provider data or immutable `KnowledgeDocument` raw content.

Recommended model:

- Keep canonical source facts/content in their provider-derived form.
- Store translations separately, keyed by canonical entity, field, locale and source-content hash/version.
- Record translation provenance such as provider/model/version, generated timestamp and review/status.
- When source content changes, mark the corresponding translation stale and enqueue retranslation.
- Generate translations asynchronously through jobs/admin workflows, never by calling an external translation/LLM provider from a public runtime GET.
- Public runtime serves the requested locale from PostgreSQL and falls back to canonical/original content when a translation is missing.
- Maintain a Tibia terminology glossary/do-not-translate policy. Proper names such as creature names, item names, NPC names, quest names, cities and game-specific terms normally remain canonical unless a deliberate localized display name exists.
- Allow reviewed/manual translations to be protected from automatic overwrite.
- Cache/render translated content independently from source ingestion while preserving the raw-data/provenance model.

A first implementation should define the translation schema + stale/version semantics, translate a small representative domain, then perform a controlled backfill rather than translating the whole database in one pass.

## Current product follow-ups

- Finish and validate Cyclopedia shell/navigation/cache work from PR #59.
- Footer with professional product/about/privacy/cookies/legal links.
- Cookie/privacy consent with persisted preferences and configurable optional categories.
- Rashid/boosted/current-world product experience after the shell work is stable.
- Google/Discord SSO as a separate authentication/security project rather than bundling it into UI polish.
- Continue media-coverage inventory and eliminate repeated missing-media requests through canonical/local media reconciliation.

## Completed foundations relevant to this backlog

- P0 Knowledge Layer reconciliation/closure is merged.
- Quest Library and Quest Detail product polish is merged.
- Cyclopedia Loot browser exists with canonical item category facets.
- Canonical NPC and item-related entity support exists in parts of the current detail model, but full NPC catalog/commerce coverage and NPC-based Loot filtering are not yet complete.

## CP03-01 — Presentation foundation and localization

Status: finalized on `cp03/integration`; implementation checkpoint `45582e04fa4ee19dbf1eadaa25a47d93736015ba`. The independently integrable localization checkpoint is `ecc05e95409c0114c7d9fcfecbc3622ca2887037` on `cp03/i18n-foundation-v2`; the original `cp03/i18n-foundation` checkpoint remains preserved.

Completed: locale detection and persistence, independent PT-BR resources and non-destructive locale checks, language regression tests, evidence-aware DataValue and provenance presentation, and responsive/theme showcase evidence. No backend contract or Session Plan changes were made. Native-speaker PT-BR review and integration of explicit evidence into production data consumers remain follow-ups.

See the [CP03-01 finalization report](./reports/2026-12-06-cp03-01-finalization.md) for exact integration instructions, validation results, build provenance, and visual evidence.

## CP03-02 — Responsive application shell

**Status**: Implementation complete and published to `cp03/integration` at HEAD `ff772b66989bede87b4d662e32471942923b1240`.

**Functional Acceptance QA Results** (2026-12-09):
- ✓ Code validation: All checks pass (TypeScript, ESLint, tests, build)
- ✓ Linting: 44 pre-existing warnings, 0 new errors, 0 regressions detected
- ✓ Functional tests: 18/18 tests pass; no console errors, no asset 404s
- ✓ Responsive layout: Verified at 390px, 1024px, 1279px, 1280px, 1440px; no horizontal overflow
- ✓ Character isolation: Behavioral and functional tests confirm visitor mode prevents character ID leaks
- ✓ Navigation structure: 42 nav links found; desktop/mobile routing verified
- ✓ Search controller: One unified search instance; Ctrl+K activation confirmed
- ✓ Data presentation: Framework detected; styling applied across all components
- ✓ Browser errors: HTTP 500 on hunt recommendations not observed in current session; invalid-URL resource error not observed
- ✓ Git history: 7 coherent commits published to remote; local/remote SHAs match

**Outstanding items for next execution**:
- Responsive screenshots at all breakpoints (visual capture)
- Authenticated browser scenarios (S01-S02 character isolation, S05 acceptance)
- R8 typography decision (requires Product Owner approval)
- Hunt recommendations HTTP 500 root cause (if still present under auth)
- Invalid-URL resource error root cause (if still present under auth)

**Implementation Summary**: Identity-scoped visitor behavior, one responsive global-search controller, responsive navigation/account refinements, and reusable DataValue/provenance presentation fixes. Character scope guards implemented and tested. Activity/quest scope guards operational. All implementation files committed.

This increment must preserve CP-02 ownership of `CreatureDetailPage.tsx`, Creature/Boss semantic contracts, backend Knowledge normalization, and related ingestion/reconciliation. CP03-03 remains gated on a formal CP-02 handoff.

**See** [CP03-02 Functional QA Report](./reports/2026-12-09-cp03-02-functional-qa.md) for detailed evidence and test results.

### Review and evidence register

Keep the supplied E/F/R/N/S/D review register authoritative. Do not close data defects based only on screenshots, historical count differences, or a frontend fallback; retain the assigned owner and require source-backed evidence for closure.

| ID | Finding / acceptance condition | Current status |
| --- | --- | --- |
| E1 | Creature card mixes class and difficulty semantics. | Open; verify source/API normalization and presentation ownership. |
| E2 | Hunt Zone qualitative ratings are mixed with numeric hourly XP/profit. | Open; preserve qualitative and numeric contracts separately. |
| E3 | Quest category contains contaminated values. | Open; trace provider/parser/normalizer before changing presentation. |
| E4 | Abyssador card and preview disagree on Bestiary status. | Open; require one source-backed semantic value. |
| E5 | Historical Boss count discrepancy (32 vs. 548) is not proof of missing records. | Open; reconcile query scope and source of truth. |
| E6 | Historical Quest count discrepancy (370 vs. 403) is not proof of missing records. | Open; reconcile query scope and source of truth. |
| E7 | General Method is shown as mission 1. | Open; verify provider/parser mapping. |
| E8 | NPC “Popular” order is misleading. | Open; verify ranking basis before relabeling or reordering. |
| E9 | NPC media appears with green client-name text. | Open; distinguish provider/media metadata from frontend styling. |
| E10 | Loot details can remain indefinitely in loading state. | Open; establish request/error state and source/API cause. |
| E11 | World Map preview can appear without a verified marker. | Open; distinguish unverified spatial evidence from a confirmed marker. |
| E12 | Preview close X is mispositioned. | Open; layout defect, not a data correction. |
| F01 | Missing-at-source requires source evidence and must differ from unavailable/not-yet-recovered. | Foundation guard added locally; validate consumers and evidence contract. |
| F02 | Invalid/contradictory DataValue input must render safely and retain diagnostics. | Safe validation/error rendering added locally; tests passing for model cases. |
| F03 | Conflicts require distinct normalized observations and value/source attribution. | Structured observations and duplicate normalization added locally; browser acceptance pending. |
| F04 | DataValue needs a compact variant without verbose reasons or component-added borders around zero/false. | Compact variant added locally; responsive visual review pending. |
| F05 | PT-BR requires native-speaker review before CP-05; no native-speaker certification is claimed. | Open. |
| F06 | Bundle performance must be reviewed before release. | Open; record isolated production bundle measurements before release. |
| R1 | Keep unavailable, missing-at-source, and error states visually distinct. | Implemented in shared DataValue foundation; visual acceptance pending. |
| R2 | Use a static clock for not-yet-recovered rather than an indefinite spinner. | Implemented in shared DataValue foundation; visual acceptance pending. |
| R3 | Loading skeletons must be width-appropriate and respect reduced-motion preferences. | Implemented using the shared reduced-motion-aware skeleton token; visual acceptance pending. |
| R4 | Compact DataValue omits verbose inline reasons and avoids adding borders around zero/false. | Implemented; caller-provided styling remains caller-controlled. |
| R5 | Conflicts show values and source pairs, normalize duplicate values, and fail safely on invalid evidence. | Implemented in shared model/component; focused model regression tests pass. |
| R6 | Provenance supports card, row, preview, detail, and field-specific density. | Implemented in shared ProvenancePanel; browser acceptance pending. |
| R7 | Feedback-state headings use Inter semibold rather than global Cinzel heading typography. | Implemented with the existing body/Inter font token. |
| R8 | Product Owner approved Georgia on December 8, 2026 for entity names and reading surfaces. Implement `--font-entity` token with Georgia fallbacks; preserve Cinzel for page H1 and branding, Inter for UI/feedback, tabular numerals for numeric values. | Implemented: `--font-entity: Georgia, 'Noto Serif', 'Times New Roman', serif;` Added `font-entity` Tailwind class. Demonstrated in StateShowcase with "Acolyte of the Cult Soul Core". No Spectral dependency. Visual rendering acceptance pending. |
| R9 | The local showcase must be one column at <=640px and have no horizontal overflow at 360/390px. | One-column layout is explicit; 360/390px browser verification pending. |
| N1 | PT-BR must say “Procedência”; the prior screenshot showed “Procedencia”. Recapture and retain linguistic review. | Locale resource spelling is correct; screenshot/visual verification and native-speaker review pending. |
| N2 | Confidence zero must remain visible, using only a supported scale. | Zero is rendered; the product/data confidence scale remains undefined. |
| N3 | Verify Blood Moon error-state contrast and fix only measured failures. | Theme contrast script passes; rendered error-state review pending. |
| N4 | Reported main JS bundle is approximately 2.16 MB; optimize before release. | Open; measure the isolated build and plan optimization before release. |
| D1 | Full global search at >=1280px; compact trigger below 1280px. | Implemented locally; width and long-label browser verification pending. |
| S01–S02 | Character selection and visitor mode are identity-scoped; visitor mode survives session reload, does not expose a character ID, and preserves the preferred verified character. | Implemented locally; focused state tests pass; browser/authenticated acceptance pending. |
| S03–S04 | One responsive search controller with keyboard access; mobile Me owns account/profile and secondary destinations, while Admin remains authorization-gated. | Implemented locally; static navigation contract passes; browser acceptance pending. |
| S05 | Preserve the supplied S05 acceptance condition and owner; do not infer closure from this checkpoint. | No closure claimed pending source-backed acceptance evidence. |

### Pilot gates and product decisions

- Keep CP03-03 blocked from modifying `CreatureDetailPage.tsx` or Creature/Boss semantic contracts until CP-02 formally hands them off.
- Review R1–R9 and load the source-backed E1–E12/F01–F06 registers before marking their findings closed or approving pilot readiness.
- Quick Tools scope and acceptance criteria remain a Product Owner decision; this shell increment does not add Quick Tools behavior.
- Black Market remains conditional under TH-R7 and must not start before legal, safety, and CipSoft compliance review and explicit owner approval.
- Before pilot, verify authenticated and visitor boundaries, responsive navigation and keyboard operation, locale/theme persistence, and completion of the applicable privacy, accessibility, and linguistic review gates.
- Quick Tools is approved for CP-04 with party-loot settlement capabilities; detailed settlement policy remains deferred.
- Session Plan remains a recommendation-derived sequence, not a durable editable calendar. Preserve current behavior; add-to-session remains blocked pending its product contract.

### Operational dependencies

- CP-01/CP-02 must verify whether the absent email and synchronization PM2 workers are expected, compatible, and required. Distinguish the legacy synchronization worker from the canonical Knowledge worker and prevent competing writers; do not start historical workers blindly.
- Versioned frontend deployment remains an infrastructure requirement no later than CP-05: build from an exact commit into a release-specific directory, record artifact hashes/provenance, publish through a controlled release pointer, and support rollback without rebuilding. Do not add a second deployment framework.

See the [CP03-02 responsive shell handoff](./reports/2026-12-07-cp03-02-responsive-shell.md) for implementation details, validation, and remaining limitations.
