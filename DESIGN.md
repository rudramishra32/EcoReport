# EcoReport — Design System (`DESIGN.md`)

## Visual World
**Civic Environmental Registry** — crisp, calm, high-trust daylight editorial UI inspired by public conservation atlases and municipal transparency registries. Warm forest greens sit on quiet sage-tinted paper surfaces with disciplined whitespace and single-level hairline elevation.

## Typography
- **Display & Headings (`--font-display`)**: `Bricolage Grotesque` (weights 500, 600, 700, 800) — warm, crisp geometric grotesk with distinctive character for brand, hero headline, page titles, and section headings.
- **Body & Controls (`--font-body`)**: `Public Sans` (weights 400, 500, 600, 700) — purpose-built civic reading face for paragraphs, forms, tables, navigation, and metadata.
- **Numeric Alignment**: `font-variant-numeric: tabular-nums` (`.tabular-nums`) on every counter, ID, GPS coordinate, table numeric column, and percentage.
- **Wrapping & Measure**: `text-wrap: balance` on headings (`h1–h3`), `text-wrap: pretty` and `max-width: 65ch` on prose paragraphs.

## Palette (60-30-10)
- **Canvas (60%)**: `--paper: #f6f8f6` with a gentle atmospheric top gradient on the app shell.
- **Surfaces & Hairlines (30%)**: `--surface: #ffffff`, `--surface-muted: #f0f4f1`, `--line: #dfe7e1`, `--ink: #13221a`, `--muted: #4b6056` (WCAG AA ≥ 4.5:1 across light surfaces).
- **Accent & Semantic State (10%)**:
  - Primary Forest / Emerald: `--forest: #0f3a2b`, `--forest-deep: #09261c`, `--emerald: #166e4b`, `--emerald-soft: #e6f2ec`.
  - Status (always paired with explicit text label + icon, never hue alone):
    - Pending: `--gold: #b98114`
    - In Progress: `--blue: #2c698a`
    - Resolved: `--emerald: #166e4b`

## Layout & Navigation
- **Top Bar Contract**: Single sticky 68px row (`#ffffff` at 94% opacity + bottom hairline): Brand mark + wordmark (left), concise single-line text links (center; `Analytics` shown to admins only), primary auth/action controls (right).
- **Workspace Width**: Centered full-width single-column shell (`max-width: 1520px`, generous horizontal padding) with zero vertical sidebar menu.
- **Responsive Floors**: Single-column stacking at `<= 600px`, zero horizontal overflow down to `390px`, touch targets `>= 40px` (`44px` on mobile inputs/buttons).

## Elevation & Browser Surfaces
- Single-level hairline borders (`1px solid var(--line)`) on panels and cards; soft offset shadows reserved strictly for floating modals, tooltips, and toast notifications.
- No nested card-inside-card boxes, no decorative pulsing dots, no thick colored left accent bars, no uppercase eyebrow shouting.
- Custom palette-matched `::selection`, `caret-color`, `focus-visible` outlines, `text-underline-offset`, and subtle scrollbars.

## Motion
- Routine hover/press feedback settles in `120–200ms` with `cubic-bezier(0.16, 1, 0.3, 1)`.
- Respects `prefers-reduced-motion: reduce`.
