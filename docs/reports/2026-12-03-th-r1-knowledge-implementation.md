# TH-R1 Knowledge Implementation Checkpoint

**Assessment date:** 2026-12-03
**Candidate:** `/forge/tibiahub-cp02-integration`, branch `cp02/recovery-integration`
**Status:** CP-02 integrated locally; controlled DEV deployment review pending

## CP-02 recovery integration update — 2026-12-11

The isolated `cp02/recovery-integration` branch now unifies the protected regression checkpoint (`a499712`), the TH-R0 recovery candidate (`5abdd92`), and the previously uncommitted Location publication unit. The merge reconciliation is recorded in `5bc9aa1`; publication-aware spatial knowledge is recorded in `8ff4a03`. The original dirty worktrees, backup archives, CP03 checkout, active services, and active DEV database were not modified.

Semantic reconciliation preserved exact Creature damage percentages and their known/unknown/uncertain source states, distinct behavior/strategy/notes prose, one-to-one repeated-loot occurrence matching, provider/storage normalization, and extracted English, Spanish, and Brazilian Portuguese resources. The legacy monolithic translation object was not restored. Map translation validation now reads all three extracted locale resources, including interpolation and parity checks. The Hunt Planner null-minimum-level fix remains unchanged; missing minimum level is not treated as automatic ineligibility.

The Location unit includes `location_publication_20261203`, shared publication queries, NPC/Location normalization, exact `nearby` graph relationships, Hunt Zone projection, publication-aware APIs, map/spatial services, and Assistant entity/tool filtering. Alembic reports one head with the new revision directly after `creature_semantics_20260912`; static SQL generation for that single step succeeds. No migration was executed against DEV. A full-chain offline SQL render remains unsuitable because the older `knowledge_2a1_20260723` migration contains JSONB bulk inserts that SQLAlchemy cannot literal-render; this does not affect the new step's ancestry or static rendering.

Validation on the integrated worktree uses the existing compatible Python 3.12 environment and a worktree-local `npm ci`. Focused Creature/provider/sync coverage passed (128 tests), focused Location/NPC/spatial/map/Assistant coverage passed (91 tests), and the formerly environment-coupled subprocess tests now use the active Python interpreter. The full backend suite passes with **712 passed, 28 skipped, and 36 warnings**. Frontend TypeScript, lint (zero errors and 41 existing warnings), localization parity (**2,844 keys in each locale**), all registered checks, boosted navigation (seven destinations and both Home bindings), Cyclopedia/map/Assistant guards, and an isolated Vite production build pass. npm reports five moderate dependency advisories and the build retains its existing large-chunk warning; neither was hidden or auto-fixed.

The Assistant's deterministic local paths, tool execution, entity materialization, provider failure handling, publication filtering, and request lifecycle are covered by executable tests. The configured runtime uses the external OpenAI Responses provider rather than a local model process. No end-to-end provider turn was claimed: there is no isolated canonical database copy, while the configured database is the active DEV instance and was kept outside this recovery candidate's acceptance run. Representative provider-backed verification therefore requires an isolated canonical database copy or the controlled DEV deployment checkpoint.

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

The canary also exposed source records with all nine exact `DmgMod` parameters set to `0%` (for example, Rampaging Beer Elemental). The stored source explicitly says `0%`; the platform currently projects that as immunity. This is source-observed but not independently cross-verified, so these all-zero profiles remain suspicious review candidates rather than inferred or corrected values.

### Validation

- Creature adapter/normalization and browser API tests: **70 passed**.
- After adding the isolated durable replay path, the Creature adapter and browser API regression files: **71 passed**.
- Full backend suite from the repository root after the replay-path change: **703 passed, 28 skipped**.
- Frontend `npm run check`: passed; zero lint errors, 41 existing lint warnings, and six existing brand-system migration warnings.
- Frontend production build: passed; existing large-chunk warnings remain.
- `git diff --check`: passed.
- Stored-document parser dry run: completed against read-only transactions; no provider network requests or durable writes.
- Full-normalizer exact-mapping preview: **2,202** primary bridge-matched documents selected, with **7 no-ops, 709 unchanged, and 1,486 updated**. It predicted 9 element catalog rows, 1,716 weakness rows, and 4,931 resistance rows, then rolled back. The six unmapped documents and one secondary external mapping that does not match the bridge's stable external ID were excluded.
- A second preview exercised the new durable worker job inside one rollback-only outer transaction. It exceeded the 900-second limit after 627 succeeded, 396 partially succeeded, and 1,179 remained pending; the outer transaction rolled back. A fresh DEV query confirmed zero element/weakness/resistance rows, zero new `creature_modifiers_renormalize` jobs, and zero active jobs. This preview is not counted as a persistent replay.
- The dedicated job's focused regression test passed, including preserved unrelated fields and a repeated job that left `data_version` unchanged.

### Persistent DEV replay

After the protected backup, the new job type processed the 2,202 exact bridge-matched source documents in 12 batches of at most 200. The 25-document non-baseline canary was repeated as a separate idempotency check. Across 2,202 unique documents, **1,253 jobs succeeded and 949 partially succeeded; none failed or were cancelled**. The partial state reflects source documents marked partial; all attempts have null error codes, and the active queue is empty. The durable job table contains 2,227 rows because it also records the 25 repeated canary jobs.

Persisted coverage now contains **9 elements, 1,716 weakness rows, and 4,931 resistance rows** (6,647 total, matching the exact non-baseline candidates). The 25-document canary produced 31 weakness and 118 resistance rows; its repeat left associations, mapping metadata, and `data_version` unchanged. The candidate API preview function returned the expected modifiers for Zoralurk and Ghazbaran, including exact 0% immunity values. No provider network request was used.

## CP-02 — Increment 2: Location identity and publication safety

### Implementation

The Location adapter now extracts title-matched lead prose, `Infobox Geography` fields, map-file references, and exact named `near` references. It preserves `Mapper Coords` as provider text rather than treating it as coordinate evidence. Partial provider pages may establish an internal canonical identity, but the Location bridge remains unpublished until required semantic evidence is available.

Identity resolution searches exact names and aliases across all canonical place types (`location`, `area`, and `town`) and rejects collisions instead of creating duplicates or guessing. This reuses existing Quest-reference identities such as Feyrist and preserves provider mappings on replay. A symmetric `nearby` relationship is recorded only for unique exact targets.

Public Location APIs, graph relationships, map/spatial projections, NPC references, Hunt Zone and Item projections, and assistant lookup paths now apply the shared publication contract. Incomplete identity-only bridges and their relationship edges are withheld; canonical map-backed place entities without a legacy bridge remain eligible when their canonical status and visibility are public. No coordinates or areas are inferred.

### Validation

- Focused Location, publication, media, graph, API, assistant, quest, and spatial regressions: **118 passed**.
- Full backend suite: **709 passed, 28 skipped**.
- Python `compileall` for the changed map, spatial, publication-service, and migration modules: passed.
- `git diff --check`: passed.
- The new migration was applied to an isolated PostgreSQL 16.15/PostGIS database from the base revision. A matching identity-only probe row was marked incomplete and internal, while a near-match control row remained unchanged. Downgrade restored the matched row's previous public visibility and removed migration metadata; re-upgrade passed. The isolated database was then stopped and removed.

### Data and operating boundary

No DEV or production migration, Location replay, catalog continuation, worker operation, deployment, configuration change, commit, push, or remote Git-reference change occurred in this increment. The source checkout at `/forge/tibiahub` was not modified; the implementation remains uncommitted in `/forge/tibiahub-recovery-candidate`. Before any DEV write, verify the exact target and the migration's identity-only selection criteria against a protected backup, capture before-counts, and retain a tested rollback path.

## Data changes and current blockers

The bounded modifier repair is persisted in verified DEV only. The protected pre-repair custom-format backup is `/forge/tibiahub-backups/deployments/th-r1-creature-modifiers-20261203T192146Z.dump` (119,309,333 bytes, mode 0600); its archive listing was verified with PostgreSQL 18 tools. The system PostgreSQL 16 `pg_restore` could not read the newer archive format; this was a tool-version mismatch, not a backup error.

Only the existing TibiaHub Knowledge worker was stopped during the replay and then restarted; PM2 now reports it online, and the replay queue is terminal. API, frontend, and raffle scheduler were not restarted. The restarted worker still runs the older deployed source and cannot process a future `creature_modifiers_renormalize` job until candidate code is deployed. The candidate API/frontend changes are also not deployed. No production database, migration, deployment configuration, remote Git reference, or push was modified.

The candidate is committed locally on `recovery/th-r0-candidate` at `9b3d32ac596831e97fdcb3d8ee0699165467e56c`; it has not been pushed. Deployment remains blocked by the deployer's local/remote branch-equality guard and the separate remote-integration checkpoint. Next proceed through Location mapping, Quest ingestion/projection, Hunt Zone recommendations, media binding, relationship projection, and bounded operational queue repair without creating competing pipelines.
