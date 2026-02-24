# Cloning Workflow

Step-by-step guide for using Page Clone Brief data to rebuild a website page.

## Phase 1: Design System Setup

### Extract Tokens to Tailwind/CSS

From `designTokens.colors.palette`, create CSS custom properties:

```css
:root {
  --color-primary: #2563eb;
  --color-secondary: #64748b;
  /* Map each palette entry */
}
```

From `designTokens.typography`, configure font families and scale:

```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700');

:root {
  --font-sans: 'Inter', system-ui, sans-serif;
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  /* Map each size from typography.sizes */
}
```

From `designTokens.spacing`, set up spacing scale. If `gridSystem` is "4px", use multiples of 0.25rem.

From `designTokens.borderRadius`, `borders`, `shadows` — add to theme config.

### Tailwind Config Approach

If using Tailwind, map tokens directly to `tailwind.config.js`:

```js
module.exports = {
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#2563eb', /* from palette */ },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        DEFAULT: '0.5rem', // from designTokens.borderRadius
      },
      boxShadow: {
        DEFAULT: '0 1px 3px rgba(0,0,0,0.1)', // from designTokens.shadows
      },
    },
  },
}
```

## Phase 2: Layout Shell

### Build the Page Skeleton

Use `pageStructure.layoutType` to determine the overall layout:

| Layout Type | Structure |
|-------------|-----------|
| `sidebar-header-main` | Fixed sidebar + top header + scrollable main |
| `header-main` | Top header + full-width main |
| `full-width` | Single column, no chrome |
| `centered` | Centered container with max-width |
| `split` | Two-panel layout |

Use `pageStructure.regions` for dimensions:

```jsx
<div className="flex h-screen">
  {/* Sidebar: width from regions[sidebar].width */}
  <aside className="w-64 border-r flex-shrink-0">
    {/* Navigation goes here */}
  </aside>

  <div className="flex-1 flex flex-col">
    {/* Header: height from regions[header].height */}
    <header className="h-16 border-b flex items-center px-4">
      {/* Header items go here */}
    </header>

    {/* Main: scrollable */}
    <main className="flex-1 overflow-auto p-6">
      {/* Page content */}
    </main>
  </div>
</div>
```

### Apply Layout CSS

Use `layoutCSS` entries to match the original flex/grid properties. Each entry contains the exact `display`, `flexDirection`, `gap`, `alignItems`, `justifyContent` values.

## Phase 3: Navigation

### Sidebar Navigation

Use `navigation.sidebar` array. Each item has:
- `label` — display text
- `icon` — icon class or SVG identifier
- `href` — link target
- `active` — boolean for current page
- `badge` — optional count/text badge
- `children` — nested sub-items (recursive)

```jsx
{navigation.sidebar.map(item => (
  <NavItem
    key={item.href}
    label={item.label}
    icon={item.icon}
    href={item.href}
    active={item.active}
    badge={item.badge}
  >
    {item.children?.map(child => (
      <NavItem key={child.href} {...child} nested />
    ))}
  </NavItem>
))}
```

### Header Navigation

Use `navigation.header` for top nav items, user menu, and action buttons.

### Breadcrumbs and Tabs

Use `navigation.breadcrumbs` and `navigation.tabs` for sub-navigation within pages.

## Phase 4: Components

### Build from Component Catalog

Use `components.catalog` to know what to build. Each entry lists:
- `type` — component kind (table, card, form, modal, tabs, etc.)
- `count` — how many instances found
- `location` — CSS selector hint
- `properties` — sample styling/content

### Style with Design Tokens

Use `components.buttons` for button variants:

```jsx
// Map each button variant from the brief
const buttonVariants = {
  primary: 'bg-primary text-white rounded-lg px-4 py-2',
  secondary: 'bg-secondary text-white rounded-lg px-4 py-2',
  ghost: 'bg-transparent text-primary hover:bg-primary/10 rounded-lg px-4 py-2',
}
```

Use `components.inputs` for form field styling. Use `components.badges` for status badges.

## Phase 5: Content Population

### Text Content

Use `content.headings` for page titles and section headers.
Use `content.buttonLabels` for all interactive element text.
Use `content.placeholders` for form input placeholder text.

### Images and Icons

Use `content.images` for image sources and alt text.
Use `meta.iconSystem` to install the correct icon library.
Map icon references from `navigation.sidebar[].icon` to the detected icon system.

### Badge Variants

Use `content.badgeTexts` to populate status badges with real values and their associated colors from `dataSchemas.tables[].badgeVariants`.

## Phase 6: Data Tables

### Build Table Schema

Use `dataSchemas.tables[]` for each table:

```jsx
const columns = table.headers.map(header => ({
  accessorKey: header.key || header.text.toLowerCase().replace(/\s+/g, '_'),
  header: header.text,
  type: header.inferredType, // string, number, date, currency, badge, email, etc.
  sortable: header.sortable,
}))
```

### Populate with Sample Data

Use `table.sampleRows` (first 3 rows) as mock data for development.

### Add Table Features

Use `table.features` to know which features to implement:
- `search` — add search input above table
- `filter` — add faceted filter controls
- `pagination` — add pagination controls
- `bulkSelect` — add checkbox column
- `sort` — add sort indicators to column headers

## Phase 7: Responsive Behavior

### Apply Viewport States

Use `responsive.desktop`, `responsive.tablet`, `responsive.mobile` to implement breakpoint behavior:

```jsx
// Example: sidebar hidden on mobile
<aside className="hidden md:block w-64">
  {/* Sidebar */}
</aside>

// Example: grid changes from 3 to 1 column
<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
  {/* Cards */}
</div>
```

Each viewport state records:
- `sidebarVisible` — whether sidebar shows
- `mainContentWidth` — main area width
- `hiddenElements` — elements not visible at this breakpoint
- `gridColumns` — grid column counts at this breakpoint

### Test at 3 Breakpoints

Verify the clone matches at:
1. **Desktop**: 1920px wide
2. **Tablet**: 768px wide
3. **Mobile**: 390px wide

## Quick Reference: Brief Field → Build Step

| Brief Field | Build Step |
|-------------|-----------|
| `designTokens.colors` | CSS variables / Tailwind colors |
| `designTokens.typography` | Font imports + size scale |
| `designTokens.spacing` | Spacing scale (4px/8px grid) |
| `designTokens.borderRadius` | Border radius tokens |
| `designTokens.shadows` | Shadow utilities |
| `brand.logo` | Logo component |
| `pageStructure` | Layout skeleton |
| `layoutCSS` | Flex/grid properties |
| `navigation.sidebar` | Sidebar nav component |
| `navigation.header` | Header component |
| `navigation.tabs` | Tab navigation |
| `components.buttons` | Button variants |
| `components.inputs` | Form field styles |
| `components.catalog` | Component checklist |
| `content.headings` | Page titles |
| `content.images` | Image assets |
| `dataSchemas.tables` | Table columns + sample data |
| `responsive` | Breakpoint behavior |
| `meta.frameworks` | Tech stack reference |
| `meta.iconSystem` | Icon library to install |
