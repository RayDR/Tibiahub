# CP02-G6A — Reliability and Operational Stabilization

Date: 2026-12-13
Status: VALIDATED — READY FOR PUBLICATION
Branch: fix/cp02-reliability
Base: 02bde2afb5f3e10ed4ad5c79c5db607cff30fcc8

## Objective

Improve backend responsiveness, database efficiency,
external provider resilience, and safe assistant
diagnostics without changing public API contracts
or modifying persistent domain data.

## Implemented changes

1. Materialize only requested popular items.
2. Batch depth-one Knowledge Graph relationships.
3. Batch creature, legacy loot, and spawn retrieval.
4. Batch canonical and legacy media resolution.
5. Move synchronous item handlers out of the async event loop.
6. Preserve HTTP error semantics and isolate provider circuits.
7. Add safe OpenAI error classification and assistant diagnostics.

## Database query benchmark

| Operation | Original | Optimized |
|---|---:|---:|
| Facets | 2 | 2 |
| Browse 5 | 30 | 7 |
| Browse 12 | 77 | 7 |
| Browse 24 | 141 | 7 |
| Popular 5 | 72 | 8 |
| Popular 12 | 170 | 8 |
| Popular 24 | 339 | 8 |
| Trending 5 | 29 | 8 |
| Trending 12 | 70 | 10 |
| Trending 24 | 154 | 10 |
| Search Plate 24 | 157 | 7 |
| Total | 1241 | 82 |

Total SQL query reduction: 93.39%.

Functional payload parity: 11/11.
SQL query regressions: 0.
Persistent database writes: none.

## Concurrency benchmark

Three controlled ASGI iterations per version,
using read-only PostgreSQL transactions.

| Metric | Original | Reliability |
|---|---:|---:|
| Median Popular 24 latency (ms) | 3210.08 | 1385.06 |
| Median Browse 24 latency (ms) | 3278.32 | 147.01 |
| Median maximum loop lag (ms) | 3180.63 | 164.92 |
| Median lightweight probe count | 4 | 33 |
| Successful primary HTTP requests | 6/6 | 6/6 |

Median maximum event loop lag reduction: 94.81%.

The measurements are controlled samples,
not production throughput or capacity guarantees.

The original event loop blocked probe scheduling,
so individual probe response times alone do not
represent the original application stall.

## Automated validation

- Full backend suite: 753 passed, 28 skipped, 36 warnings.
- Isolated PostgreSQL suite: 28 passed, 3 warnings.
- Combined passed tests: 781.
- Batch semantic regression: PASS.
- Item media batch regression: PASS.
- Provider resilience regression: PASS.
- Assistant reliability regression: PASS.
- Git whitespace validation: PASS.

The PostgreSQL integration instance was isolated
through a private Unix socket with TCP disabled.
The temporary instance was stopped successfully.

## Known limitations

- OpenAI model metadata request returns HTTP 403.
- The response contains no recognized structured error.
- Invalid credentials, billing issues, model access,
  and network intermediaries remain unconfirmed causes.
- Live assistant generation has not been validated.
- Live TibiaData character verification remains unconfirmed.
- Provider circuit state remains process-local.
- Full deployed HTTP smoke testing remains pending.
- Popular item materialization retains measurable CPU cost.

## Explicitly out of scope

- Database migrations.
- Data synchronization and normalization replays.
- Character ownership transfer policy.
- Frontend redesign.
- Cyclopedia navigation and World Explorer stabilization.
- CP03 integration.
- Changes to infrastructure or unrelated services.
- Paid AI generation.

## Deployment acceptance criteria

- Published candidate matches validated local commit.
- Existing deployment backup and rollback gates pass.
- Database schema remains unchanged.
- All expected PM2 services are online.
- Worker heartbeats and API readiness are healthy.
- Public item endpoints return successful responses.
- No new database pool or application failure pattern.
- External provider limitations remain explicitly tracked.

## Next phases

- Complete controlled Reliability deployment.
- CP02-G6B: functional navigation and World Explorer.
- CP02-G6C: character ownership lifecycle.
- G7: controlled knowledge integrity and replay.
- G8: selective synchronization and media coverage.
- G9: assistant availability and grounded functionality.
- CP03: visual and UX integration.
