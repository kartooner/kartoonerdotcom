---
name: kartooner-design
description: Build or change any visual part of kartooner.com (a section, component, card, divider, color, spacing, layout tweak) so it matches the site's design system and hand-drawn style. Use for any UI or CSS change on this site, however small.
---

# Design work on kartooner.com

The design system is in `style/design-system.md`. Read it before writing UI. Exact values are in `style/tokens.json`. The CSS (`css/style.css`, `css/seasonal-themes.css`) is the source of truth.

## Before you write anything

1. Read `style/design-system.md`, at least Principles, Tokens and Hand-drawn kit.
2. Find the nearest existing example on the site and reuse its classes. The Components table in the design system lists them.
3. Ask the owner when the direction is unclear. Changes are meant to be simple tweaks, not redesigns.

## Rules

- **Tokens only.** Colors from `var(--…)` tokens or `rgba(var(--accent-rgb), a)`. Spacing from `--space-*`. Type from `--text-*`. No hex values in new CSS unless it's a new token in `css/style.css`.
- **Kit first.** Dividers: `.hand-rule`. Card or tile edges: `.sketch-frame`. Callouts: `.sketch-fill`. Labels: `.sketch-chip`.
- **Text stays crisp.** The `#sketch-outline` filter goes on a `::before` or `::after`, never on an element that has text.
- **Flat.** No cards in cards, no stacked shadows. No crisp shadow or border on an edge that's drawn rough.
- **Type carries hierarchy.** Headings use Cartridge Rough (the default for `h1` to `h6`); body and UI use Manrope. Sentence case.
- **Every theme.** It must work in dark, light and every season. Seasons override color tokens, so tokens make this automatic.
- **Accessible.** AA contrast, visible focus (never remove the outline), 44px touch targets, motion only behind `prefers-reduced-motion: no-preference`, decorative SVG marked `aria-hidden="true" focusable="false"`.
- **Page-only CSS** goes in the page's `<style>` block. Once two pages need it, move it to `css/style.css` and document it (see the kartooner-style-sync skill).

## Check it

```bash
npm run check:pages -- /changed-page/ --seasons=,christmas --widths=1280,390
```

Look at every screenshot it prints, in both themes and at both widths, and fix anything that overflows, clips or loses contrast. It exits 1 on overflow, console errors or missing files.

If you changed tokens or kit classes, follow the kartooner-style-sync skill too.
