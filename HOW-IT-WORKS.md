# How kartooner.com works

Read this first. It's the whole picture in one page, for people and for any AI. Each section points to the file with the details.

## The site

kartooner.com is Erik Sagen's personal site: about, journal, voice acting, contact, games and a few projects. It's a **static site**: plain HTML, CSS and a little JavaScript, served by **GitHub Pages** from the `main` branch. There's no framework and no build server; small Node scripts prepare files before they're committed.

Every page and folder, and how people reach them: [`SITEMAP.md`](SITEMAP.md).

## How a page is put together

- **Each page is a folder** with an `index.html`, served at a clean URL (`about/index.html` is `/about`).
- **Shared parts** (nav, theme toggle, footer, and the GoatCounter visit counter) live in `partials/`. `npm run build:partials` bakes them into every page, between `<!-- partial:name -->` markers. The counter goes into every public page on its own; hidden (`noindex`) and unlisted pages skip it. Edit the partial, never the baked copy.
- **Styles** come from `css/style.css` (plus `css/seasonal-themes.css` for the seasons). Page-only styles sit in a `<style>` block on the page.
- **Themes:** dark and light, set on `<html data-theme>` and saved in the browser.
- **Seasons:** fall, Christmas, New Year, spring and summer, picked by date (or `?theme=`) by `js/seasonal-loader.js`. They swap the color tokens and add small touches like the Christmas lights.
- **Journal entries** are written as text files in `stories/` and turned into `entry/*.html` and the `/journal` index. Edit the story, not the generated HTML.
- **`npm run build`** does all the prep in one go: journal from `stories/`, partials, the Medium cache, image sizes and link previews, and the RSS feeds.

## The look: one design system

**The CSS is the truth.** Everything else is generated from it or checked against it, so the site, the guide and the AI docs always agree.

```
css/style.css + css/seasonal-themes.css      ← change things here
        │
        ├─ npm run build:style ──────→ style/tokens.json + token tables in style/design-system.md
        ├─ /style page ──────────────→ reads the live CSS (the visual guide)
        └─ npm run build:ai-context ─→ docs/ai-context.md (one file for any AI)
```

- **Hand-made feel:** drawn lines (`.hand-rule`), pen frames (`.sketch-frame`), rough fills (`.sketch-fill`) and chips (`.sketch-chip`). Text always stays crisp.
- **Tokens for everything:** colors, type and spacing are CSS variables, so every theme and season just works.
- **Scope:** the main site pages follow the system. The games, `/coded`, `/frameworks/viking` and the experiments keep their own looks.
- **The games** (`games/boop/`, `games/paper-plane/`, `games/slime-game/`, `games/floaties/`) are minified builds from the private `kartooner/games` repo, which opens a pull request here with each new build. Don't edit them here. They're all rights reserved; the rest of the site is MIT (`LICENSE`).

Details: [`style/design-system.md`](style/design-system.md). Visual version: `/style` (hidden, not linked).

## Working with AI

Every tool gets the same rules from the same files:

| Tool | Starts from |
| --- | --- |
| Claude Code | `CLAUDE.md`, which loads this file, `AGENTS.md` and `docs/CLAUDE.md`, plus the skills in `.claude/skills/` |
| Gemini CLI | `GEMINI.md` (same files), plus the same skills as commands in `.gemini/commands/` |
| Codex, Cursor, Copilot and others | `AGENTS.md` |
| Local models and chat UIs | `docs/ai-context.md`: everything in one file to attach or paste, plus `style/tokens.json` |

The six skills: **design** (any UI change), **new page**, **style sync** (keep the guide matching the CSS), **design review**, **ship** (PR, merge, check the deploy) and **Erik's voice** (how anything written should sound). Rules and the docs map: [`AGENTS.md`](AGENTS.md).

## Checks

| Command | What it catches | In CI |
| --- | --- | --- |
| `npm run check:style` | Guide and tokens don't match the CSS | Yes |
| `npm run check:ai-context` | `docs/ai-context.md` is out of date | Yes |
| `npm test` | Broken pages, including `/style` (Playwright) | Yes |
| `npm run check:pages -- <paths>` | Screenshots every theme, season and width; flags overflow and errors | No, run it while working |

## Shipping

Work on a branch, open a pull request, and merge when Erik says so. Merging to `main` deploys through GitHub Pages in a minute or two. CSS is cached for up to 10 minutes, so a hard refresh may be needed to see a change.

## Common tasks

| You want to | Do this |
| --- | --- |
| Change a color, size or spacing | Edit the token in `css/style.css`, run `npm run build:style` |
| Add a reusable style | Add the class to `css/style.css`, document it in `design-system.md` and on `/style`, run `npm run build:ai-context` |
| Add a page | `kartooner-new-page` skill, or "Building a new page" in `design-system.md`. Then add it to `SITEMAP.md` |
| Write a journal entry | Add a text file to `stories/` (format in `stories/README.md`), run `npm run build` |
| Change the nav or footer | Edit `partials/`, run `npm run build:partials` |
| Use a local model | Give it `docs/ai-context.md` and `style/tokens.json` |
| Add a skill | Add `.claude/skills/<name>/SKILL.md`, copy a `.gemini/commands/*.toml` for it, list it in `AGENTS.md`, add it to `scripts/build-ai-context.js`, run `npm run build:ai-context` |

If a generated file is wrong, don't fix the file. Fix its source and rebuild.
