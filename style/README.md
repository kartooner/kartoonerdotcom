# kartooner.com style guide

Hidden page (`noindex`, not linked): <https://www.kartooner.com/style/>

| File | What it is |
| --- | --- |
| `index.html` | The visual guide. Uses the site's real CSS (`css/style.css`, `css/seasonal-themes.css`, `css/entry.css`, `about/styles.css`) and partials, so every example is the live system. Color values are read from the page at runtime |
| `design-system.md` | The same system in plain Markdown, for AI agents and quick reading. Principles, kit, components, page skeleton |
| `tokens.json` | Exact token values. Generated, don't edit |

## Keeping it in sync

The CSS is the source of truth.

1. Change tokens in `css/style.css` or `css/seasonal-themes.css`.
2. Run `npm run build:style`. It rewrites `tokens.json` and the token tables in `design-system.md`.
3. If you added or changed a reusable class, update the hand-drawn kit or components sections in both `design-system.md` and `index.html`.

`npm run check:style` fails when the generated parts are out of date. CI runs it on every push and pull request, and `tests/style.spec.ts` checks the page renders every token.
