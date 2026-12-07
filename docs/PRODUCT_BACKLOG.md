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
- Start with English and Spanish as fully supported languages; architecture should allow additional locales later.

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

Status: implementation checkpoint `e731fec40061fe166d64ee5962f5cee40a93d401` on `cp03/integration`; full frontend checks, isolated production build, and desktop/tablet/mobile shell smoke checks passed. This increment consolidates primary navigation, mobile destinations, secondary navigation, account appearance controls, visitor mode, verified-character selection, and entity-name breadcrumb support. `CreatureDetailPage.tsx` and Creature/Boss semantic contracts remain under CP-02 ownership until the formal CP03-03 handoff.

### Review and evidence register

The referenced review/source register was not included in the accessible CP03 handoff. Do not infer closed findings or assign implementation changes from missing source text.

| ID | Status | Owner | Evidence |
| --- | --- | --- | --- |
| R1–R9 | Unresolved; source recommendations unavailable | Product Owner to provide review | No full Claude R1–R9 review text is present in the shared CP03 files. |
| E1 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E2 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E3 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E4 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E5 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E6 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E7 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E8 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E9 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E10 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E11 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| E12 | Unverified; source detail unavailable | Product Owner to assign | The referenced E1–E12 definitions and evidence are not present in the shared CP03 files. |
| F01–F06 | Definitions and acceptance evidence pending | Product Owner to provide source register | The referenced feature definitions are not present in the shared CP03 files; no behavior is inferred from the IDs. |

### Pilot gates and product decisions

- Keep CP03-03 blocked from modifying `CreatureDetailPage.tsx` or Creature/Boss semantic contracts until CP-02 formally hands them off.
- Review R1–R9 and load the source-backed E1–E12/F01–F06 registers before marking their findings closed or approving pilot readiness.
- Quick Tools scope and acceptance criteria remain a Product Owner decision; this shell increment does not add Quick Tools behavior.
- Black Market remains conditional under TH-R7 and must not start before legal, safety, and CipSoft compliance review and explicit owner approval.
- Before pilot, verify authenticated and visitor boundaries, responsive navigation and keyboard operation, locale/theme persistence, and completion of the applicable privacy, accessibility, and linguistic review gates.

### Operational dependencies

- CP-01/CP-02 must verify whether the absent email and synchronization PM2 workers are expected, compatible, and required. Distinguish the legacy synchronization worker from the canonical Knowledge worker and prevent competing writers; do not start historical workers blindly.
- Versioned frontend deployment remains an infrastructure requirement no later than CP-05: build from an exact commit into a release-specific directory, record artifact hashes/provenance, publish through a controlled release pointer, and support rollback without rebuilding. Do not add a second deployment framework.

See the [CP03-02 responsive shell handoff](./reports/2026-12-07-cp03-02-responsive-shell.md) for implementation details, validation, and remaining limitations.
