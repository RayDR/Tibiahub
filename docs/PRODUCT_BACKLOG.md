# TibiaHub Product Backlog

This file tracks product work that must not be lost between implementation passes. It is intentionally separate from active PR scope and from the P0 Knowledge Layer closure report.

## Authoritative recovery roadmap (TH-R0–TH-R8)

This section is TibiaHub's authoritative product sequence. TH-R0 and the CP-02 recovery streams are unified on the local `cp02/recovery-integration` candidate. Controlled DEV review, migration rehearsal against a disposable PostgreSQL database, and remote integration remain separate checkpoints.

### TH-R0 — Project Recovery

Status: local recovery candidate assembled, reconciled, and validated; deployment remains blocked until controlled DEV review and remote integration are authorized.

Recovered work now includes the protected Hunt Planner/boosted-navigation fixes, Creature semantic and damage-modifier normalization, repeated-loot matching, synchronization hardening, extracted `en`/`es`/`pt-BR` resources, Assistant runtime hardening, Cyclopedia regression recovery, and publication-aware spatial knowledge. The original dirty worktrees and recovery backup remain preserved. See the recovery report for runtime and deployment constraints.

### TH-R1 — Knowledge Integrity

Status: integrated candidate validated locally; DEV migration/replay and public HTTP verification remain pending. Make canonical Knowledge the reliable source of truth for all consuming modules. Validate provider provenance, normalization, entity mappings, relationships, media bindings, idempotency, durable job recovery, and safe reconciliation. Do not run the Location publication migration or synchronization against DEV until a protected backup, worker-version check, migration dry run, and explicit deployment checkpoint are complete.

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
- Maintain English (`en`), Spanish (`es`), and Brazilian Portuguese (`pt-BR`) as the three approved static UI locales, with independent translation resources and key parity.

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

- Rehearse `location_publication_20261203` upgrade/downgrade against a disposable PostgreSQL/PostGIS database, then review the identity-only selection counts before any DEV migration.
- Deploy the matching Knowledge worker before enqueueing `creature_modifiers_renormalize`; keep legacy creature sync entrypoints as enqueue/compatibility wrappers rather than competing writers.
- Verify the Hunt Planner public HTTP endpoint and boosted Creature/Boss links after controlled DEV deployment.
- Run publication-aware Location/NPC normalization and remaining canonical relationship recovery only through bounded, observable jobs after deployment.
- Execute representative end-to-end Assistant model turns only against an isolated copy of canonical knowledge or after controlled DEV deployment; unit/tool coverage is not a substitute for provider runtime evidence.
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
