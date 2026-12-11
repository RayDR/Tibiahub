# TH-R0 Project Recovery and Unified Baseline

**Assessment date:** 2026-12-02
**Candidate:** `recovery/th-r0-candidate` at `f45c813c90de6ec8ed97bceca9f024fdc3e05a4f`
**Outcome:** `READY_WITH_KNOWN_LIMITATIONS` — suitable for owner review, not production deployment

## A. Executive summary

An isolated recovery candidate was established from verified `origin/develop`. Creature hardening, local work, dependency remediations, and a normal history-preserving merge of `origin/master` were retained without changing the original checkout. Merge commit `d0bdbd9` has parents `f6d35ac` and `6bf20e7`. The merge had 182 conflicts: 173 shared paths retained later `develop` implementations; nine obsolete page removals stayed removed because current routes replace or redirect them. Master-side announcement filters are present in the merged API/UI; compatible author eager loading was retained while newer guild authorization and private-event protections remain intact. The candidate passes the complete backend suite (699 passed, 28 skipped), frontend quality checks, and frontend production build. PostgreSQL integration passed (28 tests on a disposable local cluster) before the merge; no Alembic or database-schema files changed in the merge. The Alembic graph has one head. The backend support floor is Python 3.11 because the selected Pillow 13 release requires it.

The candidate is not release-ready. Production's application source is not provably immutable because PM2 uses the mutable repository checkout, the checkout is dirty, and the active backend runtime symlink identifies a Python environment rather than a source snapshot. The deployed process list is missing the configured email and sync workers. A private disposable PostgreSQL cluster validated integration and migration paths, but no managed DEV-like backup/restore rehearsal has been performed. The new Python 3.11 minimum has not been tested locally because that interpreter is unavailable; the complete local suite ran on Python 3.12.

The candidate remains isolated from the original checkout. The merge is local only; no push, deployment, or production data operation occurred. This report and the roadmap entry in `docs/PRODUCT_BACKLOG.md` are the authoritative TH-R0 record.

## B. Initial repository and runtime state

### Repository and preserved work

| Resource | Observed state |
|---|---|
| Original checkout | `/forge/tibiahub`, branch `feat/creature-detail-semantic-sections`, HEAD `1d679fc0356b447af40250b5181c647c8d302dc2`; dirty before and after this work |
| Recovery candidate | `/forge/tibiahub-recovery-candidate`, branch `recovery/th-r0-candidate`, based on `f45c813c90de6ec8ed97bceca9f024fdc3e05a4f`; recovery commit `f6d35ac`, merge commit `d0bdbd9` |
| Remote `develop` | `f45c813c90de6ec8ed97bceca9f024fdc3e05a4f` |
| Remote `master` | `6bf20e7c461c5e0f14fd2e6e29240b294ba23b1a`; `develop` has 513 exclusive commits and `master` has 3 exclusive commits |
| Other worktrees | `/forge/tibiahub-wt-popular-fix` at `574df1135421b81b5bafa8599a3c0a562ad15519`; `/tmp/tibiahub-assistant-runtime-hardening` is marked prunable because its target is absent |
| Stashes | Preserved: `eaf8355ba622b2bbef610f594470d7021dba5b28` and `24c09d2a2e68e8f1b8531a055a64c21b886961c3` |

The original checkout still has 13 modified tracked files and 3 untracked files, including `backend/app/services/loot_occurrence_matching.py` and two Nginx backup files. The backups were not copied. The tracked changes and helper were copied into the candidate and retained there. No original user changes, branches, worktrees, or stashes were discarded.

### Runtime and deployment

- Deployment metadata and `/forge/tibiahub/backend/runtime-current` identify runtime commit `68894dca48579d0997608b5c7c4ab577f02aeb8e`; the reported database revision is `creature_semantics_20260912`.
- The PM2 application working directories point into `/forge/tibiahub`. Its current source checkout is dirty at `1d679fc...`, so the runtime symlink alone does not establish which application source is loaded.
- The observed PM2 set includes API, frontend, raffle scheduler, and Knowledge worker. The deployment's `ecosystem.config.js` also defines email and sync workers, but those two were absent from the observed process set.
- The project has a guarded deploy/rollback CLI and snapshot-based database rollback documentation. A documented `deploy dry-run` was attempted from the dirty candidate and stopped at the clean-working-tree guard. It did not deploy or reach migration/service steps. It touched the shared zero-byte `/forge/tibiahub-backups/deployments/.deploy.lock`; no other new deployment evidence files were observed.

## C. Architecture and feature inventory

| Area | Candidate assessment |
|---|---|
| Backend and persistence | FastAPI/SQLAlchemy with PostgreSQL and PostGIS support; runtime reads are intended to use local canonical data. Clean-install, migration, and PostgreSQL integration coverage now passes in a private disposable PostgreSQL 16/PostGIS cluster; backup/restore remains unverified. |
| Alembic | 31 revisions, unique identifiers, one head: `creature_semantics_20260912`. The deployed revision reported by metadata matches that head. |
| Canonical Knowledge | Provider adapters, raw documents, normalized entities, mappings, relationships, and durable ingestion workers exist. The creature semantic/media hardening is recovered and covered by tests. Production data integrity was not rewritten or independently revalidated here. |
| Synchronization | Durable sync jobs, phases, retries, safe error categories, and worker leases exist. Current PM2 lacks the configured sync worker. The full-sync phase plan now treats canonical Knowledge as the creature writer; a stale image-canary test was aligned to the current non-image `items` phase. |
| Media | Local media storage, provider/host validation, canonical bindings, and regression coverage exist. No production media synchronization was run. |
| Cyclopedia | Creature, Item, NPC, Quest, and Hunt Zone surfaces and static behavior checks exist. NPC commerce coverage and NPC-based buyer/seller Loot filtering remain incomplete (Issue #60). |
| World Explorer | A spatial Tibia map with canonical navigation, layers, and selection exists. The candidate's local responsive design stacks the sidebar, map, and inspector on narrow screens; it removes the former overlay header/close behavior and no longer imports the old overlay stylesheet. Static checks pass, but this UX change has not had a browser/device smoke test and needs owner review. |
| Hunt Intelligence | Hunt Planner proposals, previews, character-scoped restore, and retention behavior have static checks. Voluntary player-supplied clipboard/JSON data remains future product work. |
| Character and Quest | Character ownership and character-scoped progression foundations exist. The character-progress branch is patch-equivalent to `develop`; broader quest-intelligence completeness is not established by this recovery. |
| Localization | English/Spanish UI key parity is 2,841 keys each. Dynamic content localization remains a separate draft PR (#92), not integrated or enabled. |
| Guild Hub | Guild administration, events, raffles, and workspaces exist. Cross-guild tests run in the backend suite. Announcement date/author filtering was selectively recovered from master. |
| Authentication and authorization | Login and guild-scoping tests pass. Login database failures now log exception types rather than raw exception details. This is not a full per-route authorization or rate-limit audit. |
| Fansite readiness and Black Market | Privacy, compliance, and public readiness remain incomplete. Black Market is not authorized for implementation until review; monetization is not enabled. |

The existing creature hardening report at `docs/reports/2026-09-14-creature-semantic-media-hardening.md` records a previous 2,192-creature dry run and rollback. Those historical results were not rerun in this recovery and must not be interpreted as a new database operation.

## D. Branch reconciliation matrix

| Branch/source | Purpose and evidence | Candidate disposition |
|---|---|---|
| `develop` (`f45c813...`) | Expected baseline; current remote tip verified | Used as candidate HEAD. |
| `master` (`6bf20e7...`) | Three master-only commits; the July 25 feature commit bundles PostgreSQL/Knowledge platform work, UI changes, and guild announcement filtering | Merged with normal two-parent commit `d0bdbd9`. Of 182 conflicts, 173 shared paths retained later `develop` implementations; nine obsolete page removals were preserved where current routes replace or redirect them. Announcement type/author/date filtering and safe author eager-loading are present; newer authorization, ownership, and worker configuration remain intact. |
| `fix/creature-semantic-media-hardening` (`1d679fc...`) | Creature semantic normalization, media/source hardening, tests, and prior report | Recovered into candidate commit `f6d35ac`. Preserved provenance; no cherry-pick or production data repair. |
| Dirty original checkout | Local creature hardening, loot occurrence matching, backend/frontend changes and tests | Tracked work and `loot_occurrence_matching.py` copied to candidate. Two untracked Nginx backups were intentionally excluded and remain in the original checkout. |
| `fix/mobile-map-overlays` (`f45c813...`) | Mobile map overlays | Same tip as `develop`; no separate merge needed. The candidate's local `TibiaMapPage`/layout changes replace that overlay behavior with a stacked narrow-screen layout. This is preserved local work, but needs owner/browser review before calling mobile parity complete. |
| `feature/character-scoped-progress` (`9c4e870...`) | Character-scoped progress | `git log --cherry` showed no patch-unique commits compared with `develop`; no duplicate changes imported. |
| `fix/cyclopedia-loot-visuals` (`652533e...`) | Loot/Cyclopedia visual adjustments | Current Cyclopedia and canonical media/layout behavior supersede much of the older approach. No bulk cherry-pick; any remaining distinct visual request needs a focused review. |
| `fix/quest-card-compact-grid` (`24f4df8...`) | Compact quest-card grid | Current shared grid/layout contract is the candidate source of truth; old branch not merged. |
| `fix/hunt-planner-preview-surface` (`0ed55c7...`) | Hunt Planner preview surface | Current preview and character-scoped refresh behavior are covered by existing checks; no bulk merge. |
| `experiment/cyclopedia-grid-2-4-6-8` (`e7ef3d5...`) | Experimental responsive grid | Superseded by current Cyclopedia grid/layout rules; not merged. |
| `feat/content-auto-translation` / PR #92 (`dd20cd1...`) | Durable content-localization foundation | Preserved, not integrated. PR remains open and draft; CI failures and lack of isolated PostgreSQL migration testing are blockers. No paid provider calls were made. |

PR #92 contains separate localization records, source hashes/provenance, durable idempotent jobs, review/approval/lock states, an admin review UI, and an OpenAI adapter. Configuration defaults for localization, auto-enqueue, and the worker are false; admin endpoints depend on `get_current_admin_user`. These are useful design foundations, but a draft branch with failing CI is not a validated release.

PR #92's recorded CI failures:

- Backend: `test_hunt_search_snapshot_expires_after_one_week` failed with `sqlalchemy.orm.exc.ObjectDeletedError`; the run reported 1 failed, 669 passed, and 28 skipped.
- Frontend: `npm run check` stopped at TypeScript errors: unused `Gauge`, `ThemeId`, `Weight`, `topPreviewCards`, `lootTrendingPreviewCards`, `BookOpen`, and `Clock3`, plus a nullable `related_tasks` incompatibility.

The candidate's current backend suite and frontend checks pass; PR #92 itself remains untouched.

## E. Recovered and changed files

### Added

- `backend/app/services/loot_occurrence_matching.py`
- `docs/reports/2026-09-14-creature-semantic-media-hardening.md` (recovered report)
- `docs/reports/2026-12-02-th-r0-recovery.md` (this report)

### Modified

- Backend services/models: creature TibiaWiki adapter, creature DTO and normalization, Knowledge bootstrap, bestiary source/storage, loot occurrence use, sync/external-sync behavior, auth logging, guild announcements.
- Backend tests: creature/Knowledge/provider/media, sync assistance and image canary, user activity/hunt search, stabilization, and auth security; added a regression test that provider exception details are not returned, stored, or logged by item sync.
- Backend security dependencies: PyJWT upgraded to 2.15.1 and Pillow to 13.0.0; Python support documentation now requires 3.11+, and backend CI tests Python 3.11 and 3.12. The deploy-safety dependency assertion tracks the new PyJWT pin.
- Frontend: NPC category/API typing, announcements filtering, Creature/Home/Map/detail surfaces, NPC/Loot styling, theme/preview components, i18n and shared styles.
- Frontend dependency manifest and lockfile: dependencies were upgraded to remove reported advisories; full and production-only npm audits now report zero vulnerabilities.
- Frontend static checks: brand, map selection, and phase 3D/4.3/4.4/4.5 assertions were aligned with current UI and CSS behavior.
- `docs/PRODUCT_BACKLOG.md`: added the authoritative TH-R0–TH-R8 roadmap and sustainability/compliance constraints while preserving existing issue details.

No tracked source files were removed. The baseline mobile overlay stylesheet remains in the tree but is no longer imported; the candidate's active narrow-screen rules are in `frontend/src/styles/map-workspace.css`.

## F. Database and migration validation

- `alembic heads` reports only `creature_semantics_20260912`.
- Alembic history contains 31 revisions, with no duplicate revision IDs or broken chain observed.
- The backend test `tests/test_alembic_single_head.py` passes as part of the full suite.
- Read-only production metadata reported revision `creature_semantics_20260912`, matching the candidate head.
- The complete PostgreSQL integration module passed (28 tests) against a private, unprivileged PostgreSQL 16.15/PostGIS cluster created under `/tmp`; the disposable cluster was stopped and removed after the run.
- This validated empty-database installation and migration/backfill paths in the test module, but not a production backup/restore rehearsal or a managed DEV database.
- The database was not modified. No production migration, sync job, or repair ran.

## G. Security findings

### Addressed in the candidate

- Login failures now log category, status, duration, and exception class without raw database/provider exception text.
- Legacy external item/quest/creature sync failures return and persist generic messages; raw provider errors are no longer emitted by the changed error paths. A regression test covers provider error and exception responses.
- Sync-worker failure logging now records exception type rather than exception text/traceback.
- A read-only pattern screen across tracked candidate files and reachable local Git diffs found no matches for common AWS/GitHub/OpenAI token or private-key formats. It printed no secret values.

### Remaining risks and limitations

- `npm audit` and `npm audit --omit=dev` both report **0 vulnerabilities** after the candidate dependency upgrades.
- `pip-audit -r backend/requirements.txt` reports **no known vulnerabilities** after the PyJWT and Pillow upgrades.
- Pillow 13.0.0 requires Python 3.11+, so the backend minimum was raised from 3.10 to 3.11 in the README and CI matrix. Python 3.11 was unavailable locally; only Python 3.12 was used for local backend suite validation. The configured CI matrix must pass before claiming full support validation.
- `frontend/.env.production` is tracked and was identified by path, but its values were not printed or fully audited. The pattern screen is not a substitute for a dedicated secret scanner or owner review of environment-file intent.
- This was a focused review, not an exhaustive audit of every route, rate limit, or all exception logging in the repository. Avoid enabling new provider workers until a broader review and owner approval.
- Credentials were not rotated, and Git history was not rewritten.

### Validation side effects disclosed

During the initial dependency investigation, package-manager update commands were mistakenly run in the isolated candidate. Those exploratory changes were restored at that time, and the original checkout's dependency files remained unchanged. Later, the security dependency upgrades summarized above were deliberately applied and validated in the candidate.

An additional tooling deviation: ripgrep was used read-only during exploration despite the supplied instruction not to use it. Those searches did not change source or production state.

## H. Validation results

| Command | Result |
|---|---|
| `backend/venv/bin/python -m pytest backend/tests -q` (Python 3.12) | **699 passed, 28 skipped**, 36 warnings. Python 3.11 was unavailable locally. |
| Private PostgreSQL 16.15/PostGIS cluster: `TEST_DATABASE_URL=postgresql+psycopg2://.../tibiahub_test backend/venv/bin/pytest -q tests/test_postgres_integration.py` | **28 passed**, 3 warnings before merge. The merge changed no migration/schema files. Cluster was disposable and removed after the test. |
| `cd backend && PYTHONPATH=.. ./venv/bin/python -m pytest -q tests/test_provider_hardening.py` | **7 passed**, 1 warning. |
| `cd frontend && npm run check` | **Passed**: typecheck and all configured static checks; 0 lint errors, 41 lint warnings, and 6 existing brand-system migration warnings. |
| `cd frontend && npm run build` | **Passed**. Existing warning: large chunks over 500 kB. |
| `cd frontend && npm audit --audit-level=low && npm audit --omit=dev --audit-level=low` | **0 vulnerabilities** in both full and production dependency trees. |
| `backend/venv/bin/pip-audit -r backend/requirements.txt` | **No known vulnerabilities**. |
| `cd backend && ./venv/bin/alembic -c alembic.ini heads` | **Passed**: one head, `creature_semantics_20260912`. |
| `git diff --check` in candidate | **Passed**. |
| `bash scripts/tibiahub-ops.sh deploy dry-run` | **Stopped safely** at dirty-working-tree guard; no deploy, migration, or restart. The wrapper touched the shared zero-byte `.deploy.lock`. |
| Browser/Playwright smoke tests | Not run; no browser smoke suite was available in the validated command set. |

## I. Known remaining issues

1. Production application code cannot be tied to a clean immutable release; PM2 uses the mutable checkout.
2. The configured email and sync workers were absent from the observed PM2 process list.
3. PostgreSQL integration coverage is validated only against a local disposable cluster; a DEV-like backup/restore rehearsal remains outstanding.
4. Python 3.11 is the declared backend minimum but was not available for local validation; the CI matrix must complete successfully before release.
5. PR #92 is still draft with failing recorded CI and an untested migration; it must not be merged or enabled.
6. External sync logging has been hardened in the touched paths, but a repository-wide safe-logging and rate-limit review remains.
7. Cyclopedia NPC commerce, broader public readiness/compliance, player-contributed Hunt Intelligence, and the conditional Black Market are future work.
8. The deploy dry-run's dirty-tree refusal was expected while recovery changes were uncommitted; rerun preflight only from a clean reviewed branch.

## J. Candidate provenance and owner-run integration sequence

The candidate is an isolated worktree based on `origin/develop` at `f45c813c90de6ec8ed97bceca9f024fdc3e05a4f`. It contains recovery commit `f6d35ac` and history-preserving merge commit `d0bdbd9` with `origin/master` at `6bf20e7`. The merge has not been pushed or integrated into a remote branch. No production deploy, restart, or persistent production database write was performed.

Recommended owner sequence:

1. Review this report, the candidate diff, and preserved original work before selecting any changes for integration.
2. PostgreSQL integration tests passed on a private disposable cluster. Provide an isolated DEV-like database for backup/restore rehearsal, schema-drift comparison, and release-specific upgrade validation.
3. Confirm the Python 3.11/3.12 CI matrix and keep the dependency audits clean after any further changes.
4. Keep PR #92 draft. Review its migration and worker design against the candidate, correct the recorded test failures, validate on isolated PostgreSQL, and keep every localization flag disabled until separately approved. Do not make paid provider calls.
5. Reconcile production source/runtime and expected PM2 workers. Use guarded deployment only from a clean owner-approved branch after backup and rollback evidence are verified.
6. Run a read-only staged smoke/canary, then seek explicit owner authorization before any production migration, synchronization, restart, or deploy.

## K. Explicit safety record

| Action | Performed? |
|---|---|
| Persistent production database writes | **NO** |
| Production configuration changes | **NO** |
| Production service restarts | **NO** |
| Production deployment or migration | **NO** |
| Local candidate commits created | **YES** |
| Git pushes performed | **NO** |
| Local history-preserving merge of `origin/master` | **YES** |
| Remote `master` or `develop` updated | **NO** |
| Existing user changes preserved | **YES** |
| Existing branches and stashes preserved | **YES** |

## L. TH-R1 next steps

TH-R1 should begin with a clean evidence chain, not a bulk data rewrite:

1. Establish an isolated PostgreSQL copy and prove migrations, backup/restore, and schema compatibility.
2. Re-run the documented creature semantic/media dry run on a disposable snapshot; preserve explicit before/after evidence and verify rollback.
3. Audit canonical Knowledge provenance, mappings, relationships, source freshness, idempotency, and cross-provider conflicts.
4. Reconcile PM2 worker configuration with actual health and durable queue state without starting production jobs.
5. Obtain approval for dependency/security remediation and full safe-logging/rate-limit review.
6. Only after owner approval, stage a canary against a backed-up non-production database and review measurable data changes before considering production.
