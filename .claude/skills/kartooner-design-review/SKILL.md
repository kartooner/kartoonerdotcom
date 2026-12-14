---
name: kartooner-design-review
description: Review a kartooner.com page, component or diff against the design system and report what's off (hard-coded colors, missing hand-drawn treatment, filters on text, nested cards, contrast, focus, mobile overflow, theme or season breakage). Use when asked to review, audit or "check" the design of a page or change.
---

# Design review for kartooner.com

Report findings first. Fix only what the owner asks you to fix.

## 1. Read the rules

Read `style/design-system.md`: Principles, Hand-drawn kit, Components, Accessibility checklist.

## 2. Static checks on the changed files

```bash
# Hard-coded colors in page or site CSS (tokens are the rule; new tokens belong in css/style.css)
git diff --unified=0 -- '*.css' '*.html' | grep -E '^\+' | grep -Eo '#[0-9a-fA-F]{3,8}\b|rgba?\([0-9 ,.]+\)' | sort | uniq -c

# Filters applied to something other than a pseudo-element
grep -n "filter: *url(#sketch-outline)" <files> 
```

For each `filter: url(#sketch-outline)`, confirm it sits inside a `::before` or `::after` rule. Look for:
- Cards inside cards.
- A crisp `box-shadow` or `border` on an edge that's drawn rough.
- Removed focus outlines.
- Animation without a `prefers-reduced-motion` guard.

## 3. Visual checks

```bash
npm run check:pages -- <paths> --seasons=,christmas,summer --widths=1280,390 --full
```

Look at every screenshot. Check:
- **Hierarchy:** type carries it.
- **Rhythm:** spacing follows the 8px grid.
- **Edges:** drawn edges look drawn, not straight.
- **Clipping:** nothing clipped or overflowing on mobile.
- **Contrast:** the accent stays readable in every theme and season. Light-mode seasonal accents are the usual weak spot.

## 4. Report

One line per finding, most important first:

- **What's wrong:** the problem itself.
- **Where:** `file:line`.
- **What to do:** the fix, using the kit or tokens.

Say plainly when something looks fine. Don't pad the list.
