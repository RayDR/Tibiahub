# TH-R1 Knowledge Implementation Checkpoint

**Assessment date:** 2026-12-03  
**Candidate:** `/forge/tibiahub-recovery-candidate`, branch `recovery/th-r0-candidate`  
**Status:** CP-01 deployment open; CP-02 implementation active

## Owner authorization and operating boundary

The owner authorizes code/configuration changes, dependency work, DEV migrations, bounded data repairs, controlled synchronization, service operations, local commits, and validated deployment to TibiaHub DEV. TibiaHub DEV has no active customers or business-critical customer records. This authorizes work on the verified TibiaHub DEV resources only; do not modify unrelated applications or shared infrastructure, bypass OS permissions, expose credentials, force-push/rewrite remote history, enable monetization, or perform remote integration without its separate checkpoint.

The local candidate is the only implementation checkout. The original `/forge/tibiahub` checkout remains separate and dirty with preserved pre-existing changes.

## CP-01 — Project recovery

| Area | Current status |
|---|---|
| A1 baseline and ancestry | Complete locally. Recovery commit `f6d35ac`, normal two-parent `origin/master` merge `d0bdbd9`, and report commit `e95fb7d` remain in history. At the start of this implementation increment, `HEAD=e95fb7db924521b86a9f1395def683aa0da37976`, six commits ahead of `origin/develop`; `origin/master` is an ancestor. No newer `develop` implementation was intentionally reverted. |
| A2 dependencies | Candidate upgrades and audits are recorded in the recovery report. npm full/production audits and pip-audit were clean. Python 3.11 is declared but was not locally tested; Python 3.12 was tested. |
| A3 PostgreSQL | The DEV connection was verified as database `tibiahub`, role `tibiahub_app`, local PostgreSQL. Current DEV revision and sole Alembic head are `creature_semantics_20260912`. The 28 PostgreSQL integration tests passed on an isolated PostgreSQL 16.15/PostGIS cluster before the merge; no schema files changed in the merge. A managed DEV backup/restore rehearsal remains incomplete. |
| A4 localization PR #92 | Still open and draft at `dd20cd1e0cccdcc366baa0212c7a7ccb92678521`. Its recorded backend and frontend CI jobs failed. No paid provider calls or localization worker activation occurred; do not integrate it until its failures and migration are validated. |
| A5 DEV runtime | Deployment metadata points to `develop` commit `68894dca48579d0997608b5c7c4ab577f02aeb8e`, Alembic `creature_semantics_20260912`. Local and public health/readiness endpoints returned successfully. PM2 has API, frontend, raffle scheduler, and Knowledge worker online; configured email and sync workers are absent. No active Knowledge jobs were present in the status query. |

The recovery candidate has not been deployed. The existing deployer requires a clean branch whose local `HEAD` exactly matches `origin/<branch>`. The candidate branch is local-only, while remote integration is explicitly a separate checkpoint. Do not bypass the deploy guard or push to manufacture eligibility. No service restart, migration, or deployment was performed in this checkpoint.

## CP-02 — Increment 1: Creature/Boss damage modifiers

### Evidence and before-state

All measurements below were obtained from the verified DEV database on 2026-12-03. Latest TibiaWiki Creature documents were selected by provider document ID and retrieval time; their stored raw wikitext was parsed locally without provider requests.

| Measure | Before |
|---|---:|
| Latest stored Creature detail documents | 2,209 |
| Documents containing at least one `*DmgMod` parameter | 2,193 |
| Exactly mapped documents with a matching legacy bridge external ID | 2,202 |
| Unmapped latest documents left out of the replay scope | 6 |
| Mapped canonical entities / active-public entities | 2,202 / 2,192 |
| Existing `elements` rows | 0 |
| Existing `creature_weaknesses` rows | 0 |
| Existing `creature_resistances` rows | 0 |

Across the latest source documents, the parser identified 10,275 exact non-negative percentages, 9,356 uncertain values (question marks, inequalities, or approximate notation), 32 blank values, 2 explicit unknown values, and 64 signed values whose semantics are not verified. Exact per-element values were present for Physical, Fire, Earth, Energy, Ice, Holy, Death, Drown, and Life Drain. Among exactly mapped source documents, there were 6,647 exact non-baseline candidates (`<100%` or `>100%`) across those elements. These are replay candidates, not post-repair counts.

### Implementation

The TibiaWiki parser now recognizes only exact percentage tokens for normalization. It preserves source states separately: exact 0% is stored as immunity, values below 100% as resistance, values above 100% as weakness, and exact 100% clears an older deviation. An explicit `?` clears only that element's stale normalized relation; absent, blank, uncertain, unsupported, or malformed values do not overwrite known data. Raw source documents remain the evidence record, and modifier state is retained in mapping metadata.

The existing element catalog and association tables are reused; no schema migration or second ingestion path was added. The preview API distinguishes immunity, and the Cyclopedia preview displays all normalized modifiers rather than truncating to seven.

**Signed values remain unnormalized.** A limited TibiaWiki template-page fetch returned HTTP 403, so signed `DmgMod` semantics were not externally verified. Negative values are preserved in raw documents and marked unsupported; no damage meaning is inferred for them.

### Validation

- Creature adapter/normalization and browser API tests: **70 passed**.
- Full backend suite from the repository root: **702 passed, 28 skipped**.
- Frontend `npm run check`: passed; zero lint errors, 41 existing lint warnings, and six existing brand-system migration warnings.
- Frontend production build: passed; existing large-chunk warnings remain.
- `git diff --check`: passed.
- Stored-document parser dry run: completed against read-only transactions; no provider network requests or durable writes.
- Exact-mapping replay preview: **2,202** primary bridge-matched documents selected, with **7 no-ops, 709 unchanged, and 1,486 updated**. The preview transaction produced 9 element catalog rows, 1,716 weakness rows, and 4,931 resistance rows, then rolled back. The six unmapped documents and one secondary external mapping that does not match the bridge's stable external ID were excluded.

## Data changes and current blockers

No persistent DEV data changes, migrations, service restarts, deployments, or pushes have been made in this checkpoint. The rollback-only replay is not a committed repair; a post-rollback read still needs to confirm the persisted relation tables remain empty.

Next, review the existing durable replay-job path and confirm the post-rollback baseline. If the replay is bounded and limited to the intended mapped records, take a protected DEV backup, apply the stored-document replay, and verify persisted relation counts, API output, and repeat-run idempotency. Then proceed through Location mapping, Quest ingestion/projection, Hunt Zone recommendations, media binding, relationship projection, and bounded operational queue repair without creating competing pipelines.
