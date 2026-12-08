# MediFlow Accessibility Compliance (WCAG 2.1 AA)

MediFlow is engineered to meet **WCAG 2.1 Level AA** guidelines across desktop, tablet, and narrow mobile viewports (tested down to `320px`).

## Implemented Accessibility Controls

### 1. Semantic Structure & Landmarks
- **Skip Link**: `<a href="#main-content" className="skip-link">Skip to main content</a>` appears visibly on keyboard focus at the top of every page.
- **Landmarks**: Explicit `<aside>`, `<header>`, `<nav aria-label="...">`, `<main id="main-content" tabIndex={-1}>`, `<section aria-label="...">`, `<article>`, and `<footer>` regions.
- **Heading Hierarchy**: Strictly one `<h1>` per page, followed sequentially by `<h2>` section headings and `<h3>` card/chart headings without skipped levels.

### 2. Non-Color-Only State Signaling (WCAG 1.4.1)
Every risk tier, demand trend, expiry action, and approval status pairs semantic color with a distinct icon **and** explicit text label:
- **Critical** (`#B91C1C`): Octagon alert icon + `"Critical"`
- **High** (`#B45309`): Triangle warning icon + `"High"`
- **Medium** (`#1D4ED8`): Info circle icon + `"Medium"`
- **Low** (`#15803D`): Check circle icon + `"Low"`

### 3. Color Contrast (WCAG 1.4.3)
All primary text, semantic badges, links, and button labels meet or exceed **4.5:1** contrast on `#FFFFFF` / `#F7F8FA`:
- Primary ink `#0F172A` on `#FFFFFF`: **17.8:1**
- Secondary ink `#334155` on `#FFFFFF`: **10.3:1**
- Muted metadata `#526071` on `#FFFFFF`: **6.4:1**
- Primary accent `#FFFFFF` on `#0F5C5C`: **7.8:1**
- Critical `#B91C1C` on `#FFFFFF`: **6.4:1**
- High `#B45309` on `#FFFFFF`: **5.0:1**
- Medium `#1D4ED8` on `#FFFFFF`: **6.7:1**
- Low `#15803D` on `#FFFFFF`: **5.1:1**

### 4. Accessible Data Visualizations (WCAG 1.1.1)
Every Recharts visualization (`ForecastChart` and `FacilityStockChart`) provides:
- `role="img"` with a descriptive dynamic `aria-label`
- Plain-language summary text describing the key metrics, trend, and projected stockout date
- **Toggleable HTML `<table>` alternative** (`View data table` / `View chart` button with `aria-pressed`) containing proper `<caption>` and `<th scope="col">` headers

### 5. Keyboard Navigation, Tables & Forms (WCAG 2.1.1, 2.4.7, 3.3.1)
- Visible high-contrast `:focus-visible` outlines (`2px solid #0F5C5C`, `2px` offset) across all interactive controls.
- Sortable tables use semantic `<th scope="col" aria-sort="ascending|descending|none">` wrapping keyboard-operable `<button>` triggers.
- Every input, textarea, and select is paired with an explicit `<label htmlFor={id}>` (`useId()`).
- Inline validation errors link to their inputs via `aria-describedby` and `aria-invalid`, announced with `role="alert"`.

### 6. Modals, Focus Traps & Live Regions (WCAG 2.1.2, 4.1.3)
- `ConfirmDialog` and `AIExplanationDrawer` implement `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and `useFocusTrap` (traps `Tab` / `Shift+Tab`, closes on `Escape`, and restores focus to the triggering element on close).
- On-demand AI loading states and results announce politely via `aria-live="polite"`.
- Error banners use `role="alert"`.

### 7. Motion & Responsive Reflow (WCAG 1.4.10, 2.3.3)
- Global `@media (prefers-reduced-motion: reduce)` rule disables transitions, animations, and smooth scrolling.
- Recharts animations are disabled (`isAnimationActive={false}`) for instant legibility and reduced motion safety.
- Responsive layouts adapt cleanly down to `320px` width; horizontal table containers scroll independently without causing viewport overflow, and the sticky top bar remains `56px` tall (`<15%` mobile height).
