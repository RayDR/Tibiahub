# CP03-01 Finalization Checkpoint

**Status:** finalized on `cp03/integration`. This closes the presentation and localization foundation checkpoint only; CP03-02 has not started.

## Revisions and ownership

- Presentation integration code: `45582e04fa4ee19dbf1eadaa25a47d93736015ba` (`fix(ui): keep DataValue model exports separate`), following implementation commit `e017e973b33003fdd9131c69af24c79ee31d674b`.
- Standalone localization checkpoint: `ecc05e95409c0114c7d9fcfecbc3622ca2887037` on `cp03/i18n-foundation-v2`.
- Original localization checkpoint `e5ac8bf4e3ddb0af0ce97a5e0c1c6fac2df615f0` on `cp03/i18n-foundation` is preserved.
- `cp03/integration` already contains the localization implementation through `6281145` and `b641ff5`; the clean standalone changes are equivalent and were not duplicated onto that history.
- The standalone branch is based on the CP-02 checkpoint `cd7168c`, then retains the original extraction commit and adds the corrected localization delta. It excludes `DataValue`, `ProvenancePanel`, the showcase, and their `foundation`/ThemePlayground-specific resources.

## Finalized changes

- EN/ES locale resources and keys are preserved; PT-BR is independently maintained rather than generated from Spanish.
- Locale detection normalizes Portuguese variants to `pt-BR`; selection persists across reloads, updates the document language, and is available in `LanguageSwitcher`.
- Locale maintenance is read-only. Validation checks key parity, interpolation, duplicate JSON keys, and invalid or empty values. Language regression tests cover detection, persistence, reload, translations, and `<html lang>`.
- `DataValue` distinguishes known, zero, explicit verified-none, missing-at-source, not-yet-recovered, conflicting, not-applicable, loading, error, and neutral unavailable. `null`, `undefined`, and empty arrays do not imply missing-at-source; zero and `false` remain valid. Missing-at-source and verified-none require evidence, and conflicting state requires at least two conflicting values.
- `ProvenancePanel` formats observed dates by locale, rejects unsafe links, and displays confidence `0`.
- The existing appearance behavior is retained. The isolated state showcase is local-only and is not a product route.
- No backend API or schema changes were made. Consumers that want to distinguish verified absence from unknown data must supply explicit evidence; CP03-01 does not invent that evidence.

## CP-02 integration

Starting from the CP-02 checkpoint `cd7168c`, use the standalone branch and preserve its order:

```sh
git fetch origin
git switch <cp02-work-branch>
git cherry-pick e5ac8bf4e3ddb0af0ce97a5e0c1c6fac2df615f0 ecc05e95409c0114c7d9fcfecbc3622ca2887037
```

If the original `e5ac8bf` extraction commit is already present, cherry-pick only `ecc05e9`. Do not cherry-pick the presentation commits or copy their foundation-specific resources as part of this localization integration.

## Validation and build

- `npm run check` — passed on the final implementation source. Typecheck, language integration, data-presentation, appearance persistence, localization parity, and existing design/layout checks all passed.
- `npm run test:data-presentation` and `npm run test:language-integration` — passed; both are included in `npm run check`.
- `git diff --check` — passed for committed changes.
- Production build command: `npm --prefix frontend run build -- --outDir /tmp/tibiahub-cp03-final-dist-45582e0`.
- Build provenance: Node `v24.21.0`, npm `11.19.0`, `frontend/package-lock.json` (unchanged), integration source `45582e0`.
- The isolated output contains the production `index.html` and assets; it does not contain `state-showcase.html` or the `StateShowcase` component. It was not written to the checkout's `frontend/dist`.
- Existing warnings remain: 41 ESLint warnings and 6 brand-system icon-migration warnings. Vite also reports the existing large-chunk warning (main JS about 2.16 MB); no unrelated cleanup was included.

## Visual evidence

The actual full-page captures use 1440×900 desktop and 390×844 mobile browser viewports. Raster dimensions are 1430×1375 for desktop and 380×2367 for mobile. The PT-BR capture was verified with `document.documentElement.lang === "pt-BR"`. The temporary Vite and screenshot services were loopback-bound and stopped afterward.

| Theme / viewport | Evidence |
|---|---|
| Tibia Stone — desktop | [tibia-stone-desktop.png](../visual-evidence/cp03-01/tibia-stone-desktop.png) |
| Medieval — desktop | [medieval-desktop.png](../visual-evidence/cp03-01/medieval-desktop.png) |
| Midnight Arcana — desktop | [midnight-arcana-desktop.png](../visual-evidence/cp03-01/midnight-arcana-desktop.png) |
| Blood Moon — desktop | [blood-moon-desktop.png](../visual-evidence/cp03-01/blood-moon-desktop.png) |
| High Contrast — desktop | [high-contrast-desktop.png](../visual-evidence/cp03-01/high-contrast-desktop.png) |
| Tibia Stone — mobile | [tibia-stone-mobile.png](../visual-evidence/cp03-01/tibia-stone-mobile.png) |
| Medieval — mobile | [medieval-mobile.png](../visual-evidence/cp03-01/medieval-mobile.png) |
| PT-BR — desktop | [pt-br-localized.png](../visual-evidence/cp03-01/pt-br-localized.png) |

The showcase captures demonstrate known values, zero/false, explicit none, unavailable and missing-source states, conflicts, loading, errors, and provenance including confidence zero.

## Remaining limitations and boundaries

- PT-BR received a broad static-resource review and automated parity/interpolation checks, not native-speaker certification. Native-speaker linguistic review remains open.
- Future production call sites must map actual source/API evidence into explicit `DataValue` states; this checkpoint adds no provider facts or backend contract.
- Deferred product decisions remain deferred. No shell redesign, Session Plan changes, CP03-02 work, CP-02 implementation, PostgreSQL, PM2, or public deployment changes were made.
