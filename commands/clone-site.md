---
name: clone-site
description: Extract a full Page Clone Brief from any website URL. Produces design tokens, layout architecture, component catalog, navigation, content map, table schemas, and responsive behavior.
arguments:
  - name: url
    description: The website URL to extract from
    required: true
  - name: options
    description: "Optional flags: --storage-state auth.json --screenshots --headed"
    required: false
---

# /clone-site Command

Extract a comprehensive Page Clone Brief from any website.

## Execution

Run the extraction script with the provided URL and options:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/extract-design-tokens.js" URL OPTIONS
```

### For public pages:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/extract-design-tokens.js" "URL"
```

### For authenticated pages:

First check if an `auth.json` storage state file exists. If not, guide the user to create one:

```bash
npx playwright open --save-storage=auth.json ORIGIN_URL
```

Then extract:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/extract-design-tokens.js" "URL" --storage-state auth.json
```

### With screenshots:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/extract-design-tokens.js" "URL" --screenshots
```

## After Extraction

1. Read the output JSON file (path is printed in the CLI output)
2. Present a summary of what was found to the user
3. Ask what they want to do with the data:
   - Build a clone from scratch
   - Extract just the design tokens
   - Analyze the design system
   - Compare with their current project

## Alternative: Playwright MCP

If the user has the Playwright MCP server connected and wants interactive extraction:

1. Use `browser_navigate` to go to the URL
2. Help the user log in via `browser_snapshot` + `browser_click` + `browser_type`
3. Once on the target page, read the extraction functions from `${CLAUDE_PLUGIN_ROOT}/scripts/extract-design-tokens.js`
4. Run extraction functions via `browser_evaluate` or `browser_run_code`
5. Present results

## Output

Produces a `page-clone-brief-v1` JSON file with:
- **designTokens**: Colors, typography, spacing, borders, shadows, breakpoints
- **brand**: Logo and favicons
- **pageStructure**: Layout type and regions
- **layoutCSS**: Flex/grid container properties
- **responsive**: Desktop/tablet/mobile layout states
- **components**: Buttons, inputs, links, badges, and full component catalog
- **content**: Headings, labels, images, placeholders, badge variants
- **navigation**: Sidebar, header, breadcrumbs, tabs
- **dataSchemas**: Table column types, sample rows, features
- **meta**: Frameworks and icon systems detected
