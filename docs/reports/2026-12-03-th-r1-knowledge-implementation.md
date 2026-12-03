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
| A5 DEV runtime | Deployment metadata points to `develop` commit `68894dca48579d0997608b5c7c4ab577f02aeb8e`, Alembic `creature_semantics_20260912`. Local and public health/readiness endpoints returned successfully. PM2 has API, frontend, and raffle scheduler online; the Knowledge worker is temporarily stopped so it cannot claim the new job type using its older code. Configured email and sync workers are absent. No active Knowledge jobs were present before the replay preview. |

The recovery candidate has not been deployed. The existing deployer requires a clean branch whose local `HEAD` exactly matches `origin/<branch>`. The candidate branch is local-only, while remote integration is explicitly a separate checkpoint. Do not bypass the deploy guard or push to manufacture eligibility. No migration or deployment was performed. The Knowledge worker was stopped only for this bounded replay preparation; no other PM2 process was changed.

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

The existing element catalog and association tables are reused; no schema migration or independent ingestion pipeline was added. The preview API distinguishes immunity, and the Cyclopedia preview displays all normalized modifiers rather than truncating to seven.

**Signed values remain unnormalized.** A limited TibiaWiki template-page fetch returned HTTP 403, so signed `DmgMod` semantics were not externally verified. Negative values are preserved in raw documents and marked unsupported; no damage meaning is inferred for them.

### Replay safety refinement

A rollback-only preview of the existing full `creature_renormalize` path showed it would also rewrite unrelated state: 3 Creatures' armor/experience/HP/speed, 3 canonical entities' status/visibility/search weight, 2,195 Creature sync timestamps, and 2,195 mapping metadata records. Those writes were rolled back. The broad job type will not be used for this modifier repair.

Added the durable `creature_modifiers_renormalize` job type. It loads only stored TibiaWiki documents, requires the stable external ID to resolve to the exact canonical mapping and legacy bridge, then reuses the same parser and damage-association helper. It updates modifier relations and their source-state mapping metadata only, increments Creature `data_version` only when canonical modifier relations change, and emits the existing domain event. It does not rewrite other Creature fields, entity visibility/status, Loot, Hunt Zone relationships, sync timestamps, or search metadata. The focused worker test verifies those invariants and repeat-run idempotency.

### Validation

- Creature adapter/normalization and browser API tests: **70 passed**.
- After adding the isolated durable replay path, the Creature adapter and browser API regression files: **71 passed**.
- Full backend suite from the repository root: **702 passed, 28 skipped**.
- Frontend `npm run check`: passed; zero lint errors, 41 existing lint warnings, and six existing brand-system migration warnings.
- Frontend production build: passed; existing large-chunk warnings remain.
- `git diff --check`: passed.
- Stored-document parser dry run: completed against read-only transactions; no provider network requests or durable writes.
- Full-normalizer exact-mapping preview: **2,202** primary bridge-matched documents selected, with **7 no-ops, 709 unchanged, and 1,486 updated**. It predicted 9 element catalog rows, 1,716 weakness rows, and 4,931 resistance rows, then rolled back. The six unmapped documents and one secondary external mapping that does not match the bridge's stable external ID were excluded.
- A second preview exercised the new durable worker job inside one rollback-only outer transaction. It exceeded the 900-second limit after 627 succeeded, 396 partially succeeded, and 1,179 remained pending; the outer transaction rolled back. A fresh DEV query confirmed zero element/weakness/resistance rows, zero new `creature_modifiers_renormalize` jobs, and zero active jobs. This preview is not counted as a persistent replay.
- The dedicated job's focused regression test passed, including preserved unrelated fields and a repeated job that left `data_version` unchanged.

## Data changes and current blockers

No persistent DEV data repair, migrations, deployments, or pushes have been made. A protected custom-format DEV backup was created at `/forge/tibiahub-backups/deployments/th-r1-creature-modifiers-20261203T192146Z.dump` (119,309,333 bytes, mode 0600) and its archive listing was verified with PostgreSQL 18 tools. The system PostgreSQL 16 `pg_restore` could not read the newer archive format; this was a tool-version mismatch, not a backup error. The Knowledge worker remains stopped until the candidate worker finishes the scoped replay.

Next, run the new modifier-only durable jobs in bounded batches against the 2,202 exact bridge-matched documents, verify job outcomes and association counts, repeat a canary for idempotency, and confirm the API projection. Restart only the existing Knowledge worker after the candidate replay queue is terminal. Then proceed through Location mapping, Quest ingestion/projection, Hunt Zone recommendations, media binding, relationship projection, and bounded operational queue repair without creating competing pipelines.
