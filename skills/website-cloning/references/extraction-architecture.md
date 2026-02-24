# Extraction Architecture

Detailed breakdown of how each extractor works inside the Page Clone Brief engine.

## Core Design

All extractors run as `page.evaluate()` callbacks — self-contained JavaScript functions that execute inside the browser context (no Node.js APIs). This means they can run via Playwright standalone OR via the Playwright MCP `browser_run_code` tool.

The orchestrator runs all 21 extractors in parallel via `Promise.all()` for maximum speed.

## Design Token Extractors (14)

### EXTRACT_COLORS
Scans all visible elements' `computedStyle` for color properties (`color`, `backgroundColor`, `borderColor`, `outlineColor`). Deduplicates using CIE76 delta-E (threshold 3.0) in LCH color space. Outputs palette with frequency counts, confidence scores, and semantic color detection (primary, secondary, accent, success, warning, danger, info, muted). Also extracts CSS custom properties from all stylesheets.

**Confidence scoring**: Colors seen on 3+ elements get "high" confidence. 2 elements = "medium". 1 = "low".

### EXTRACT_TYPOGRAPHY
Iterates visible elements and captures `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`. Groups by font family and deduplicates sizes. Detects Google Fonts and Adobe Fonts by checking `<link>` tags and `@import` rules in stylesheets.

### EXTRACT_SPACING
Scans elements for `margin`, `padding`, and `gap` values. Detects whether the spacing scale follows a 4px or 8px grid system by analyzing the most common values.

### EXTRACT_BORDER_RADIUS
Captures all `borderRadius` values with the element context (tag name + class). Groups and counts occurrences.

### EXTRACT_BORDERS
Extracts `borderWidth`, `borderStyle`, and `borderColor` combinations from all elements with visible borders.

### EXTRACT_SHADOWS
Collects `boxShadow` values, deduplicates, and ranks by frequency. Captures the full shadow string for each unique pattern.

### EXTRACT_BUTTONS
Finds all `<button>`, `[role="button"]`, and `<a>` elements styled as buttons. Captures padding, font size, font weight, border radius, background color, text color, border, and dimensions. Attempts variant detection (primary, secondary, ghost, outline, destructive) based on styling patterns.

### EXTRACT_INPUTS
Finds all `<input>`, `<textarea>`, and `<select>` elements. Captures height, padding, border, border radius, font size, background color, and placeholder color.

### EXTRACT_LINKS
Captures `<a>` element styles including color, text decoration, font weight, and hover state (if detectable from CSS).

### EXTRACT_BADGES
Finds small pill-shaped elements (`<span>`, `<badge>`, elements with "badge/tag/chip/label/status" in class). Captures background color, text color, padding, border radius, font size, and font weight.

### EXTRACT_BREAKPOINTS
Parses all `<style>` tags and linked stylesheets for `@media` queries. Extracts `min-width` and `max-width` breakpoint values. Deduplicates and sorts.

### EXTRACT_ICONS
Detects icon systems by checking for:
- **Font Awesome**: `<i class="fa-*">` or `<svg data-icon>`
- **Material Icons**: `<span class="material-icons">`
- **Lucide**: `<svg class="lucide-*">`
- **Phosphor**: `<i class="ph-*">`
- **Heroicons**: SVGs with heroicon-specific paths
- **Custom SVGs**: Inline `<svg>` elements with common icon dimensions (16-32px)

### EXTRACT_LOGO
Finds logo by checking: `<a>` containing `<img>` near top of page, elements with "logo" in class/id/alt, `<header> img`, site favicons, and `og:image` meta tag. Returns URL, dimensions, alt text, and safe zone padding.

### EXTRACT_FRAMEWORKS
Detects frontend frameworks and libraries:
- **React**: `__REACT_DEVTOOLS_GLOBAL_HOOK__`, `_reactRootContainer`
- **Next.js**: `__NEXT_DATA__`, `_next` in script src
- **Vue**: `__VUE__`, `__vue_app__`
- **Angular**: `ng-version` attribute
- **Tailwind**: Utility class patterns (`flex`, `p-4`, `text-sm`)
- **Bootstrap**: `bootstrap` in stylesheet hrefs
- **MUI**: `MuiButton` class patterns

## Page Architecture Extractors (7)

### EXTRACT_PAGE_STRUCTURE
Identifies the overall page layout pattern by examining the top-level DOM structure. Detects:
- **Layout type**: `sidebar-header-main`, `header-main`, `full-width`, `centered`, `split`
- **Regions**: Maps each major section (sidebar, header, main, footer) with tag, role, position, dimensions, and whether it's sticky/fixed
- **Viewport**: Current viewport width and height

Uses heuristics like `<aside>`, `<nav>`, `[role="navigation"]`, `<header>`, `<main>`, and dimensional analysis (narrow left panels = sidebar).

### EXTRACT_COMPONENT_TREE
Catalogs all interactive UI components found on the page. Scans for 15 component types:
- **Tables**: `<table>`, `[role="grid"]`, elements with "table" in class
- **Cards**: Elements with "card" class, elevated containers with borders
- **Forms**: `<form>` elements with input children
- **Modals/Dialogs**: `[role="dialog"]`, elements with "modal/dialog" in class
- **Tabs**: `[role="tablist"]`, elements with "tab" class
- **Dropdowns**: `[role="menu"]`, elements with "dropdown" class
- **Search inputs**: `<input type="search">`, elements with "search" class
- **Stat cards**: Small containers with a number and label
- **Charts**: `<canvas>`, `<svg>` with chart-like dimensions, recharts/d3 containers
- **Avatars**: Small circular images, elements with "avatar" class
- **Toasts**: Elements with "toast/notification" class
- **Breadcrumbs**: `<nav>` with "breadcrumb" in class or aria-label
- **Pagination**: Elements with "pagination" class, page number links
- **Accordions**: `<details>`, elements with "accordion/collapse" class
- **Badges**: Cross-referenced with EXTRACT_BADGES for variant mapping

Each component entry includes: type, count, location (CSS selector), and sample properties.

### EXTRACT_CONTENT_MAP
Inventories all visible text and media content:
- **Headings**: All h1-h6 with text and level
- **Paragraphs**: Body text blocks
- **Button labels**: All clickable element text
- **Placeholder text**: Input placeholder attributes
- **Badge text**: Status/category labels
- **Images**: src, alt, dimensions, lazy-loading status
- **SVG icons**: Inline SVG snippets (truncated to save space)
- **Empty states**: Detected by "no results/data/items" text patterns

### EXTRACT_NAVIGATION
Maps the full navigation structure:
- **Sidebar items**: Label, icon (class or SVG), href, active state, badge text, nested children (recursive)
- **Header items**: Logo, nav links, action buttons, user menu
- **Breadcrumbs**: Ordered path segments with href
- **Tabs**: Label, active state, count badge, href
- **Footer links**: Grouped by column

Detects active states via `aria-current`, `.active` class, `data-state="active"`, and URL matching.

### EXTRACT_TABLE_SCHEMA
Analyzes data tables to extract:
- **Column headers**: Text, inferred data type, sortable indicator
- **Data types**: Inferred from header text first (name→string, date→date, amount→currency, status→badge, email→email, etc.), then refined by inspecting first 3 rows of actual cell content
- **Sample rows**: First 3 data rows (up to 5 columns)
- **Badge variants**: Status badge text and color mappings found in table cells
- **Features**: Detects search box, filter controls, pagination, bulk-select checkboxes, sort indicators

### EXTRACT_LAYOUT_CSS
Captures structural CSS properties from all layout containers (flex, grid, and block containers with multiple children). Properties captured:
- `display`, `flexDirection`, `flexWrap`, `justifyContent`, `alignItems`
- `gridTemplateColumns`, `gridTemplateRows`, `gap`
- `position`, `top`, `left`, `right`, `bottom`
- `overflow`, `zIndex`, `width`, `height`, `maxWidth`

Traverses up to 8 levels deep. Filters to containers that actually define layout (flex/grid, or block with 2+ children). Caps at 50 entries sorted by depth (shallowest first = most important).

### EXTRACT_VIEWPORT_STATE
Captures responsive layout behavior at 3 viewport widths:
- **Desktop**: 1920px
- **Tablet**: 768px
- **Mobile**: 390px

At each breakpoint, records: sidebar visibility, main content width, navigation state, hidden elements, grid column counts, and overall layout type. This requires the orchestrator to resize the viewport and re-extract, which only works in CLI mode (not single `page.evaluate`).

## Confidence and Deduplication

### Color Deduplication
Uses CIE76 delta-E distance in LCH color space. Colors within delta-E 3.0 of an existing palette entry are merged (the more frequent one wins). This prevents near-duplicate entries like `#2563EB` and `#2564EB`.

### Typography Deduplication
Font sizes within 0.5px of each other are merged. Font families are normalized (quotes stripped, generic families grouped).

### Component Confidence
Components detected by multiple signals (e.g., a `<table>` with both `role="grid"` AND "table" in class) get higher confidence than single-signal detections.
