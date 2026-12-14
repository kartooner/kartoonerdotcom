---
name: kartooner-style-sync
description: Keep kartooner.com's style guide (/style, style/design-system.md, style/tokens.json) exactly in step with the CSS. Use after changing any token, color, season, type or spacing value, or adding, changing or removing a reusable class in css/style.css.
---

# Keep the style guide in sync

The CSS is the source of truth. The guide must match it exactly.

| Part | How it stays in sync |
| --- | --- |
| `style/tokens.json` | Generated |
| Token tables in `style/design-system.md` (between `<!-- tokens:start -->` and `<!-- tokens:end -->`) | Generated |
| Colors, type and space on `/style` | Read live from the CSS and `tokens.json` |
| Principles, kit, components, files (in both `design-system.md` and `style/index.html`) | **By hand** |

## Steps

1. **Regenerate.**
   ```bash
   npm run build:style
   ```
2. **Hand-written parts.** If you added, renamed or removed a reusable class or file, update both:
   - `style/design-system.md`: Hand-drawn kit, Components and Files tables.
   - `style/index.html`: the matching section, with a live example that uses the real class (never a copy of its CSS).

   Keep the wording the same in both.
3. **New color token?** Add a one-line use to the `USE` map in the script at the bottom of `style/index.html`.
4. **Verify.**
   ```bash
   npm run check:style
   npx playwright test tests/style.spec.ts --project=chromium --trace off
   npm run check:pages -- /style/ --seasons=,christmas --widths=1280,390 --full
   ```
   `check:style` also runs in CI and fails the build if the generated parts are stale.
5. **One-file AI context.** If you changed `AGENTS.md`, `style/design-system.md` or a skill, run `npm run build:ai-context` (CI checks it too).
6. **New skill?** Add it to `.claude/skills/`, mirror it as a `.gemini/commands/<name>.toml` (copy an existing one), list it in `AGENTS.md`, and add it to `SOURCES` in `scripts/build-ai-context.js`.

Never edit `tokens.json` or the generated tables by hand.
