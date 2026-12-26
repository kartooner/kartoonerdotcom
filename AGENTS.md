# Agent notes for kartooner.com

**Start with [`HOW-IT-WORKS.md`](HOW-IT-WORKS.md)**: the whole picture in one page. This file has the rules and the map of every doc.

A static site served by GitHub Pages. Plain HTML, CSS and a little JavaScript; Node scripts bake partials and build the journal.

## What's in the repo

Read [`SITEMAP.md`](SITEMAP.md) for the sitemap, navigation and folder map. Short version: the main site pages follow the design system; the games, `/coded`, `/frameworks/viking` and the experiments keep their own looks. The games in `games/boop/`, `games/paper-plane/`, `games/slime-game/` and `games/floaties/` are minified builds from a private repo: never edit them here. Journal entries in `entry/` are generated from `stories/`.

## Before writing any UI

Read [`style/design-system.md`](style/design-system.md). It has the principles, tokens, hand-drawn kit, components and a page skeleton. Exact token values are in [`style/tokens.json`](style/tokens.json). The visual version is at `/style` (private, not linked).

- Write copy in the site's voice ("Voice and tone" in the design system, and the `erik-voice` skill): start with why, don't over-explain, plain first person, sentence case.
- Use tokens (`var(--accent-color)`, `var(--space-3)`, ...), never hard-coded colors or sizes.
- Reuse the hand-drawn kit (`.hand-rule`, `.sketch-frame`, `.sketch-fill`, `.sketch-chip`) before writing new decoration.
- Everything must work in dark, light and each season (`?theme=christmas` etc.) and at 390px wide.
- If you add something reusable, put it in `css/style.css` and document it in `style/design-system.md` and `style/index.html`.
- If you change a token in the CSS, run `npm run build:style`. `npm run check:style` fails when the guide is out of date.

## Using other AI tools

The same rules reach every tool:

| Tool | What it reads |
| --- | --- |
| Claude Code | `CLAUDE.md` (imports `HOW-IT-WORKS.md`, this file and `docs/CLAUDE.md`) and the skills in `.claude/skills/` |
| Gemini CLI | `GEMINI.md` (imports `HOW-IT-WORKS.md`, this file and `docs/CLAUDE.md`). The skills are Gemini commands in `.gemini/commands/`: `/kartooner-design`, `/kartooner-new-page`, `/kartooner-style-sync`, `/kartooner-design-review`, `/kartooner-ship`, `/erik-voice` |
| Codex, Cursor, Copilot and other agents | This file. Point them at a skill file by path when the task matches |
| Local models and chat UIs | [`docs/ai-context.md`](docs/ai-context.md): the overview, this file, the sitemap, the design system and every skill in one file, overview first. Attach or paste it, plus [`style/tokens.json`](style/tokens.json) for exact values. About 10k tokens; with a small window, the first sections (overview and rules) carry the essentials |

When you change this file, the design system or a skill, run `npm run build:ai-context`. CI fails if `docs/ai-context.md` is stale.

## Skills

Claude Code loads these from [`.claude/skills/`](.claude/skills/) in this repo. Other agents can read them as plain instructions.

| Skill | Use it to |
| --- | --- |
| [`kartooner-design`](.claude/skills/kartooner-design/SKILL.md) | Make any UI or CSS change in the site's style |
| [`kartooner-new-page`](.claude/skills/kartooner-new-page/SKILL.md) | Add a new page or section |
| [`kartooner-style-sync`](.claude/skills/kartooner-style-sync/SKILL.md) | Keep `/style` and the design system in step with the CSS |
| [`kartooner-design-review`](.claude/skills/kartooner-design-review/SKILL.md) | Review a page or change against the design system |
| [`kartooner-ship`](.claude/skills/kartooner-ship/SKILL.md) | Commit, open a PR, merge and confirm the deploy |
| [`erik-voice`](.claude/skills/erik-voice/SKILL.md) | Write anything in Erik's voice: docs, pages, journal entries, game text. Its source is the private `kartooner/erik-voice` repo; copy changes from there |

## Build

- `npm run build:partials` bakes `partials/` (nav, theme toggle, footer, GoatCounter) into every page. GoatCounter goes into every public page without a placeholder; never paste the tag by hand. Edit the partial, then run it.
- `npm run build` builds the journal from `/stories`.
- `npm run build:style` regenerates `style/tokens.json` and the token tables; `npm run check:style` fails if they're stale (CI runs it).
- `npm run check:pages -- <paths> --seasons=,christmas --widths=1280,390` screenshots pages straight from the repo in each theme, season and width, and flags overflow, console errors and missing files. No server needed.
- `npm test` runs the Playwright tests (they start `npm run serve` on port 8000).

## Docs map

Every Markdown file in the repo, and what it's for:

| File | What it covers |
| --- | --- |
| [`SITEMAP.md`](SITEMAP.md) | Every page and folder: what it is, how people reach it, whether it follows the design system |
| [`HOW-IT-WORKS.md`](HOW-IT-WORKS.md) | Read first: the whole picture in one page (site, pages, design system, AI setup, checks, shipping) |
| [`AGENTS.md`](AGENTS.md) | This file. Start here |
| [`CLAUDE.md`](CLAUDE.md) | Loads `HOW-IT-WORKS.md`, this file and `docs/CLAUDE.md` for Claude Code |
| [`GEMINI.md`](GEMINI.md) | Loads `HOW-IT-WORKS.md`, this file and `docs/CLAUDE.md` for Gemini CLI |
| [`docs/ai-context.md`](docs/ai-context.md) | Generated one-file bundle for local models and chat UIs |
| [`docs/CLAUDE.md`](docs/CLAUDE.md) | Working rules: local server on port 8000, sentence case, update build scripts when the nav changes |
| [`style/design-system.md`](style/design-system.md) | The design system: principles, tokens, hand-drawn kit, components, page skeleton |
| [`style/README.md`](style/README.md) | What's in `/style` and how it stays in sync |
| [`.claude/skills/*/SKILL.md`](.claude/skills/) | Skills for design, new pages, style sync, review and shipping (see above). Mirrored as Gemini commands in [`.gemini/commands/`](.gemini/commands/) |
| [`docs/readme.md`](docs/readme.md) | The project readme (GitHub shows it on the repo page) |
| [`docs/IMAGE-OPTIMIZATION.md`](docs/IMAGE-OPTIMIZATION.md) | How images are resized and served, `npm run build:images` |
| [`JOURNAL.md`](JOURNAL.md) | The journal CMS: story format, build, feeds |
| [`stories/README.md`](stories/README.md) | Story file format for `/stories` |
| [`assets/images/books/README.md`](assets/images/books/README.md) | Cover images for /recommended-books |
| [`games/plooka/style/README.md`](games/plooka/style/README.md) | Plooka's own style guide (a separate system from the site's) |
| [`experiments/lgdesigner/guide.md`](experiments/lgdesigner/guide.md) | LangGraph Designer guide |
| [`experiments/timesync-demo/conversations.md`](experiments/timesync-demo/conversations.md) | TimeSync demo conversation flows |
| [`.claude/about-redesign-summary.md`](.claude/about-redesign-summary.md), [`.claude/typography-hierarchy-update.md`](.claude/typography-hierarchy-update.md) | Older notes from past About page work. History, not current rules: the design system wins where they differ |
