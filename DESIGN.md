# EcoReport — Design System (`DESIGN.md`)

## Visual World
**Premium Environmental Platform** — calm, editorial, high-trust environmental technology combining natural authority with civic transparency. Forest Green anchors the brand, Warm Ivory breathes across reading and data surfaces, Sage Green softens secondary highlights, Charcoal carries crisp legibility, and Muted Gold guides primary attention.

## Typography
- **Display & Headings (`--font-display`)**: `Playfair Display` (weights 500, 600, 700, italic 500/600) — editorial serif authority for the brand wordmark, cinematic hero headline, section titles, KPI numerals on the homepage, and page headings.
- **Body & Interface (`--font-body`)**: `DM Sans` (weights 400, 500, 600, 700) — clean humanist sans for navigation, forms, tables, map controls, metadata, and dashboard data.
- **Numeric Alignment**: `font-variant-numeric: tabular-nums` (`.tabular-nums`) on every counter, report ID, GPS coordinate, date, and percentage.
- **Wrapping & Measure**: `text-wrap: balance` on headings (`h1–h3`), `text-wrap: pretty` and `max-width: 65ch` on prose paragraphs.

## Palette
- **Primary**: Forest Green `#163B2B` (`--forest`), Deep `#0E281D` (`--forest-deep`), Hover `#1D4B37` (`--forest-mid`)
- **Secondary**: Sage Green `#A8B89A` (`--sage`), Soft `#E9EDE3` (`--sage-soft`), Border `#CFD7C5` (`--sage-line`)
- **Background & Surfaces**: Warm Ivory `#F6F2E8` (`--ivory`), Elevated Cream `#FCF9F2` (`--surface`), Muted Sand `#EFEAE0` (`--surface-muted`), Warm Hairline `#DFD9CA` (`--line`)
- **Text**: Charcoal `#202B25` (`--ink`), Muted `#4D5B53` (`--muted`, WCAG AA ≥ 5.5:1 on Warm Ivory and cream surfaces)
- **Accent**: Muted Gold `#B49A60` (`--gold`), Accessible Gold Text `#7D6430` (`--gold-ink`, WCAG AA on light ivory), Soft Gold `#F3ECE0` (`--gold-soft`)
- **Semantic Status** (always paired with explicit icon + text label):
  - Pending: `#8F6520`
  - In Progress: `#2C5F6E`
  - Resolved: `#163B2B` / `#1E5C40`

## Layout & Navigation
- **Navigation Bar**: Single horizontal bar (`76px` desktop, `64px` mobile), transparent over the Home hero and transitioning smoothly to solid Warm Ivory (`rgba(246, 242, 232, 0.96)` + hairline border + subtle blur) on scroll or on all inner views.
  - Left: Refined EcoReport mark + `Playfair Display` wordmark.
  - Center: Minimal links (`Home`, `Overview`, `Reports`, `Issue Map`, admin-only `Analytics`, `Notifications`, `About`).
  - Right: Auth/profile controls + prominent `Report an Issue` CTA button.
  - Mobile: Animated slide-down drawer via Framer Motion with Escape dismissal and `>= 44px` touch targets.
- **Home**: Full-bleed cinematic hero → hairline-divided Impact section → asymmetric editorial Recent Reports → 3-step Reporting Process with field photography → Forest Green Urban Resilience spotlight → deep Forest Green footer.
- **Inner Views**: Focused, data-clear layouts on Warm Ivory (`max-width: 1240px` for standard pages, `1300px` for the India Issue Map) with zero vertical sidebar.

## Motion
- Root wrapped in `<MotionConfig reducedMotion="user">`.
- Subtle hero Ken Burns scale (`1 → 1.05`), smooth nav scroll transition, purposeful page transitions (`0.22s`), tactile button/card hovers, lightweight scroll reveals (`viewport={{ once: true, amount: 0.1 }}`), and animated modal/drawer transitions using `cubic-bezier(0.16, 1, 0.3, 1)`.
