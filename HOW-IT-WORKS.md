# How the design system works

One idea: **the CSS is the truth, and everything else is either generated from it or checked against it.** That's what keeps the site, the style guide and the AI docs saying the same thing.

```
css/style.css + css/seasonal-themes.css      ← you change things here
        │
        ├─ npm run build:style ──→ style/tokens.json            (exact values)
        │                          style/design-system.md       (token tables)
        │
        ├─ /style page ───────────→ reads the live CSS           (what you look at)
        │
        └─ npm run build:ai-context ─→ docs/ai-context.md        (one file for any AI)
```

## The pieces

| Piece | For | What it is |
| --- | --- | --- |
| `css/style.css`, `css/seasonal-themes.css` | Everyone | The source of truth: tokens (colors, type, space), the hand-drawn kit, every style |
| [`/style`](style/index.html) | You | The visual guide. Hidden from search and not linked. Built on the real CSS, so it can't show something the site doesn't do |
| [`style/design-system.md`](style/design-system.md) | You and AI | The rules in words: principles, the hand-drawn kit, components, how to build a page. Token tables are generated |
| [`style/tokens.json`](style/tokens.json) | AI and scripts | Every token value, generated |
| [`AGENTS.md`](AGENTS.md) | Any AI | The front door: rules, which tool reads what, docs map |
| [`SITEMAP.md`](SITEMAP.md) | You and AI | Every page and folder, how they're linked, which follow the design system |
| [`CLAUDE.md`](CLAUDE.md), [`GEMINI.md`](GEMINI.md) | Claude Code, Gemini CLI | Both just load `AGENTS.md` (and `docs/CLAUDE.md`) |
| [`.claude/skills/`](.claude/skills/) | Claude Code | Step-by-step recipes: design, new page, style sync, review, ship |
| [`.gemini/commands/`](.gemini/commands/) | Gemini CLI | The same five skills as Gemini commands |
| [`docs/ai-context.md`](docs/ai-context.md) | Local models, chat UIs | Everything above in one file to attach or paste. Generated |

## The checks

| Command | What it catches | Runs in CI |
| --- | --- | --- |
| `npm run check:style` | Token values in the guide don't match the CSS | Yes |
| `npm run check:ai-context` | The one-file AI context is out of date | Yes |
| `npm test` | Pages, including `/style`, are broken | Yes |
| `npm run check:pages -- <paths>` | Screenshots each theme, season and width; flags overflow and errors | No, run it while working |

## Common tasks

| You want to | Do this |
| --- | --- |
| Change a color, size or spacing | Edit the token in `css/style.css`, run `npm run build:style` |
| Add a reusable style | Add the class to `css/style.css`, describe it in `design-system.md` and show it on `/style`, then `npm run build:ai-context` |
| Build a new page | Ask your AI to use the `kartooner-new-page` skill, or follow "Building a new page" in `design-system.md` |
| Have an AI review a change | `kartooner-design-review` skill (Claude) or `/kartooner-design-review` (Gemini) |
| Use a local model | Give it `docs/ai-context.md` and `style/tokens.json` |
| Add a new skill | Add `.claude/skills/<name>/SKILL.md`, copy a `.gemini/commands/*.toml` for it, list it in `AGENTS.md`, add it to `scripts/build-ai-context.js`, run `npm run build:ai-context` |

If a generated file is ever wrong, don't fix the file. Fix its source and rebuild.
