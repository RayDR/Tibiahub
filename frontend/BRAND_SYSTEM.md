# TibiaHub Brand System

TibiaHub Brand System v1 is the product-level visual contract for TibiaHub.

This document sits above `DESIGN_SYSTEM.md`. The design system defines how UI is implemented; this document defines what TibiaHub is allowed to look and feel like.

## Authority

Visual decisions follow this order:

1. `BRAND_SYSTEM.md` — product identity and visual direction.
2. `DESIGN_SYSTEM.md` — reusable UI contracts and semantic implementation rules.
3. Theme tokens in `src/styles/themes.css`.
4. Shared primitives in `src/components/ui`.
5. Feature and page composition.
6. Legacy code.

A feature must not introduce a visual convention that conflicts with a higher level in this hierarchy.

## Brand position

TibiaHub is a modern companion platform for Tibia. It may reference the game's world through fantasy, exploration, cartography, creatures, loot, quests, and guild activity, but it must remain visually identifiable as TibiaHub rather than imitate the Tibia client.

The product should feel:

- knowledgeable rather than decorative,
- adventurous rather than theatrical,
- game-native rather than game-client imitation,
- dense enough for expert users but readable,
- modern in interaction patterns,
- restrained in animation and visual effects.

## Canonical identity vs. themes

The TibiaHub brand and user-selectable themes are separate concepts.

The canonical TibiaHub identity is represented by the `tibia-stone` theme and by the official logo, typography, icon language, spacing, shapes, motion, and composition rules in this document. `tibia-stone` is also the current default appearance and root palette. The legacy stored theme value `default` migrates to `tibia-stone`; it is not a separate current theme.

Other themes (`medieval`, `midnight-arcana`, `blood-moon`, `high-contrast`) are skins. They may alter semantic token values, but they must not redefine component geometry, iconography, typography hierarchy, interaction patterns, or the TibiaHub logo.

Marketing material, documentation screenshots, Open Graph imagery, app-store-style imagery, and official TibiaHub announcements use the canonical identity unless a specific themed example is being demonstrated.

## Logo

Source: TibiaHub Themes v4.3.0, `docs/BRAND_LOGO.md` (Product Owner direction of 2026-12-15: route "TH libre" with banner). The direction may still be refined; it is not a legal approval.

The TibiaHub brand is the **TH monogram**. The former quartered crest is retired as a logo.

- **Base mark** — TH with the rule and the gem above it. Every other piece derives from it.
- **Logo** — the banner (estandarte): the rule and gem on top, the banner hanging from them, only the TH inside.
- **The logo is canonical and identical in every theme.** No theme recolours, swaps, or restyles it.

### Pieces in the product

| Piece | File (served path) | Use | Minimum size |
| --- | --- | --- | --- |
| Navigation lockup | `/assets/brand/tibiahub-lockup-nav.svg` | Base mark + "TibiaHub" (Tibia gold, Hub silver). Primary navigation from 640 px | 28 px tall |
| Base mark | `/assets/brand/tibiahub-mark.svg` | Navigation below 640 px; footer top strip; anywhere the wordmark does not fit | 24 px tall |
| Banner logo (estandarte) | `/assets/brand/tibiahub-banner.svg` | Full logo: footer "about" block; covers, press. Never in the navbar | 48 px tall |
| Favicon | `/favicon.ico` (16/32/48), `/assets/brand/favicon-32.png` | Browser tab. At 16 px only the TH remains (the rule drops) | 16 px |
| App icon | `/assets/brand/tibiahub-app-icon-180.png` (Apple touch), `-192.png`, `-512.png`, `-maskable-512.png` | Apple touch icon (180, in `index.html`); 192, 512 and maskable 512 in `/site.webmanifest` (maskable with `purpose: "maskable"`, 80 % safe zone). The manifest is metadata only: no service worker, offline cache or install behaviour | — |
| Social image | `/assets/brand/tibiahub-social-1200x630.png` | Default Open Graph image, declared as 1200×630. Contains no translatable text | — |

The banner lockup, the flat mark and the monochrome (`currentColor`) versions stay in the v4.3.0 package (design source, not published) and are added to the product only when a surface needs them. Monochrome versions are used inline or as a `mask`, never as `<img>`.

### Rules

- **Fixed brand colours** (also the base of the Thais theme from v4.3.0): gold gradient `#FFF4B8 → #F8D35C → #DC9E26 → #9C5E14`, flat gold `#F8D35C`; letter outline `#2A1806`; silver ("Hub") `#FFFFFF → #E4E8EE → #B5BCC6 → #7A828E`; banner cloth `#3A1418 → #16080A` with a gold fillet.
- **Light backgrounds:** the full-colour logo works unchanged (the dark letter outline carries the contrast). For one-ink print, use the monochrome versions.
- **Clear space:** at least twice the gem's height around any piece.
- **Do not** stretch, squash, rotate, add outer shadows, change the typeface, separate the rule and gem from the TH in the mark, or put the rule and gem inside the banner. Always size by height with automatic width.
- **Navigation** uses the navigation lockup, not the banner: the banner is vertical and its TH becomes tiny at nav height.
- The monogram and the name are never translated; the surrounding site text stays in EN/ES/PT-BR.
- The logo is decorative imagery with an accessible name: `alt="TibiaHub"` or an equivalent accessible label on its link.

### Provenance and legal status

- **Artwork:** original work created for TibiaHub (AI-assisted, with Claude) in the TibiaHub Themes v4.3.0 package. Every shipped piece is generated from source in that package: `assets/source/brand.py`, `brand_kit.py` and `outline.py` produce the SVGs, and the PNG/ICO files are renders of those SVGs (favicons from the flat mark, app icons and the social image from their SVG sources). No third-party artwork, stock imagery or game assets are used. The v4.3.0 package manifest wrongly attributed the raster icons and social image to the retired crest generator and Cinzel Bold; that metadata is corrected in *TibiaHub Themes v4.3.0 · Addendum 1* (2026-12-16), with the original package unchanged.
- **Typeface:** the letters are Grenze Bold, licensed under the SIL Open Font License 1.1 (licence text in the package at `assets/source/OFL-grenze.txt`). The glyphs are converted to outlines; the font itself is not installed, bundled or distributed by the product.
- **Distance from the game's identity:** the mark evokes the fantasy register (bevelled gold on dark) without reproducing the "TIBIA" lettering, the dragon, the frame or the green gem of CipSoft's logo.
- **Legal status:** the logo has **not** received legal clearance. Its stylistic proximity to the game is pending review against the CipSoft Fansite Programme. TibiaHub is an independent fan project: it is not affiliated with, endorsed by, or approved by CipSoft, and no TibiaHub material may state or imply official endorsement or Fansite Programme approval.

## Typography

TibiaHub uses two roles:

- **Inter** — application body text, controls, data, labels, navigation, tables, forms, and dense information.
- **Cinzel** — product-level headings and selected fantasy-flavored titles only.

Rules:

- Do not use decorative or pixel fonts for application UI.
- Do not use Cinzel for dense data, buttons, tables, inputs, badges, or long paragraphs.
- Use the existing semantic type scale from `design-system.css`.
- Monospace is reserved for coordinates, IDs, numeric/stat data where alignment or technical meaning benefits from it.

## Color

Application code never owns colors. Colors come from semantic tokens.

Feature code must use semantic roles such as:

- `surface`, `surface-raised`, `surface-hover`,
- `text-content-primary`, `text-content-secondary`, `text-content-muted`,
- `primary`, `success`, `warning`, `danger`, `info`, `accent`,
- `border-line`, `border-line-strong`.

Literal colors and Tailwind palette utilities remain forbidden.

The canonical brand palette is `tibia-stone`. Other themes must remain complete semantic substitutions and may not introduce feature-specific color contracts.

## Shape and elevation

The existing shared radius and elevation tokens are authoritative.

Guidance:

- Small controls and badges: `radius-sm` / `radius-md`.
- Standard cards, search results, list items, menus: `radius-lg`.
- Large panels and feature containers: `radius-xl` when visually justified.
- `radius-2xl` is reserved for major presentation surfaces; it is not the default card radius.
- Pill shapes are reserved for badges, chips, segmented status labels, and compact selectors.

Avoid deeply layered card-within-card-within-card composition. Prefer borders, spacing, dividers, and typography hierarchy before adding additional elevated surfaces.

## Iconography

TibiaHub uses two icon classes:

1. **Interface icons** — Lucide is the canonical UI icon library.
2. **Domain icons** — bespoke TibiaHub SVG components may be used for creatures, categories, loot, quests, locations, vocations, map concepts, and other game-domain concepts where a generic UI icon is insufficient.

Font Awesome is considered migration debt. Existing uses may remain temporarily, but new UI work must not introduce new Font Awesome dependencies. Cyclopedia domain icons should migrate to TibiaHub-owned SVG components over time.

Domain SVG rules:

- `currentColor` by default so semantic colors and themes remain compatible,
- consistent optical size and stroke weight,
- no literal palette values,
- accessible labels belong to the consuming component when the icon conveys meaning,
- decorative icons remain `aria-hidden`.

## Game media

Creature, NPC, item, outfit, boss, and related in-game media are content, not decorative UI chrome.

Rules:

- Preserve original pixel art and GIF animation where available.
- Never blur or stretch sprites to fill arbitrary containers.
- Use `object-contain` for sprite media.
- Prefer compact content-driven containers over large empty image cards.
- Do not apply filters that materially alter game art.
- Hover scaling must be subtle and must not cause layout shifts or crop sprites.
- Missing media must use a deliberate fallback state, never a broken image icon.

## Cyclopedia composition

Cyclopedia is a primary TibiaHub product surface and defines several official patterns.

### Result cards

Result cards should prioritize the entity itself rather than decorative framing.

For compact entities such as NPCs and items:

- sprite/GIF,
- primary name,
- one or two high-value metadata fields,
- optional compact status or category indicators,
- no oversized empty media panel.

For creatures and bosses, larger cards are acceptable when meaningful combat information is visible, but media height must remain proportional to the content.

### Search and filters

- Search, tab selection, and filters use shared controls.
- Active filters remain visible and reversible.
- Mobile layouts must not require horizontal page scrolling.
- Infinite loading or pagination must preserve search context and scroll restoration when supported by the feature.

### Detail pages

Entity detail pages should follow:

1. identity/header,
2. essential stats or metadata,
3. relationships/actions,
4. maps/locations where relevant,
5. supporting source/provenance information when appropriate.

## Maps and coordinates

Map UI should use TibiaHub surfaces and controls around the actual map rather than decorate the map itself.

Coordinates are technical/game data and may use the mono font.

Map markers, paths, labels, and overlays must use semantic/theme-safe tokens where technically possible.

## Navigation and shells

`AppShell`, workspace shells, and shared navigation contracts remain authoritative.

- Primary navigation must remain recognizable across all themes.
- Theme changes do not change navigation information architecture.
- Mobile bottom navigation must preserve minimum touch targets and avoid truncated ambiguity.
- Product logo placement is stable; themes never substitute the logo.

## Motion

Motion communicates state and hierarchy; it is not ambient decoration.

Allowed examples:

- subtle card entrance,
- hover/focus transitions,
- dropdown/dialog transitions,
- tab selection,
- sprite/GIF content animation supplied by game media.

Avoid continuous decorative glow, parallax, pulsing borders, or animation that competes with game media.

`prefers-reduced-motion` remains authoritative.

## Product surfaces

The following product families share the same TibiaHub identity:

- Home,
- Cyclopedia,
- Planner and maps,
- Guild workspace,
- Raffles and events,
- Profile/authentication,
- Admin and operational tools.

Admin may be denser than public/product surfaces, but it is not a separate brand.

## Official asset classes

The brand asset library will be organized around:

- logo / wordmark / compact mark,
- favicon and app icon,
- domain SVG icons,
- separators and patterns,
- background textures/illustrations,
- social/OG templates,
- announcement/banner templates,
- documentation examples.

Generated assets must have a documented role. Assets that exist only because they look decorative are not part of the canonical library.

## Implementation rules

New feature work must:

1. use shared primitives before page-specific styling,
2. use semantic tokens only,
3. use Lucide for generic UI icons,
4. use TibiaHub SVG components for domain-specific concepts,
5. preserve game sprites/GIFs as content,
6. follow shared responsive contracts,
7. keep English and Spanish visible strings translated,
8. pass the brand, design-system, appearance, i18n, layout, TypeScript, and production-build checks.

## Migration policy

Legacy visuals are migrated incrementally. A migration should improve consistency without rewriting working functionality unnecessarily.

When touching an existing feature, prefer moving it toward this contract rather than copying its legacy local styling into new code.

The existence of a legacy pattern is not justification for repeating it.

## Definition of done for visual work

A visual change is complete only when:

- it matches this brand system,
- it consumes shared tokens/primitives,
- it behaves correctly across supported themes,
- responsive behavior is verified,
- keyboard/focus behavior remains valid,
- reduced motion is respected,
- game media has correct sizing/fallback behavior,
- automated brand/design-system checks pass.
