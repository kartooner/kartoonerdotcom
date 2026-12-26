# kartooner.com design system

The rules, tokens and building blocks for kartooner.com. Use it to build any new page or section so it looks and works like the rest of the site.

It covers the main site pages. The games, `/coded`, `/frameworks/viking` and the experiments keep their own looks; [`SITEMAP.md`](../SITEMAP.md) says which is which.

- **People:** the visual version is at [/style](https://www.kartooner.com/style/). It isn't linked from the site and isn't indexed.
- **AI agents:** this file is the reference. Read it before writing UI for this repo. Exact token values are in [`tokens.json`](tokens.json).
- **Source of truth:** the CSS. The token tables below and `tokens.json` are generated from `css/style.css` and `css/seasonal-themes.css` by `npm run build:style`. `npm run check:style` fails if they're out of date. Change the CSS, then rebuild. Never edit the generated parts by hand.

## Principles

1. **Hand-made, not polished.** The site should feel like Plooka, and like how Erik works: rough sketches early, real over polished. Warm paper, dark ink, one accent, lines a little uneven on purpose. Nothing shiny. Lines, frames and fills look drawn with a pen; text stays crisp, only the decoration is rough.
2. **Type over decoration.** Hierarchy comes from size, weight and the two typefaces, not from boxes, shadows or icons.
3. **Flat.** No cards inside cards. Separate sections with space and drawn rules, not nested containers.
4. **Restrained color.** Neutrals carry the page. The accent marks what matters: headings, current state, links on hover, one callout.
5. **Every theme, every season.** Everything must work in dark and light and in each seasonal theme. Use tokens, never hard-coded colors.
6. **Accessible by default.** WCAG AA contrast, visible focus, 44px touch targets, reduced motion respected, decoration hidden from screen readers.
7. **Simple tweaks.** Reuse the kit below before inventing something new. If something new is needed, add it to the kit and to this file.

## Voice and tone

Everything on the site sounds like one person talking.

- **Start with why.** Lead with the reason, then the thing: "When I started doing AI intent-first design, I felt behind. So I made Viking," not "Viking is a council of seven design skills."
- **Don't over-explain.** Say enough to make someone curious and let the next page do the rest. A teaser gets one paragraph and one clear next step; the details live where they belong (Projects introduces Viking, /frameworks/viking explains it).
- **Plain and first person.** "So I made Viking," not "Viking empowers designers."
- **Short.** One idea a sentence. Cut the warm-up.
- **Specific over general.** Say what's actually there: "a demo reel and a campaign I narrated," not "a collection of voice-over work, character voices and narration samples."
- **A little dry, never salesy.** Small jokes are fine ("Ain't happening"). Skip clichés: "labor of love," "explore the world of," "elevate," "seamless," stacked questions like "Have a project? Want to collaborate?"
- **Durable.** Avoid counts and lists that go stale ("See more games," not "See all five games").
- **Sentence case** for headings, nav, buttons and labels. Proper names keep their capitals (Plooka!, Paper Airplane, United Way).
- **True.** Don't credit or promise what isn't there.
- **Notes in the source** are for whoever opens view-source. Keep them short and start with what the thing is for: "For speed:", "For accessibility:", "For themes:", "For the drawn look:". Say why, not what. Now and then a fun one ("Still reading?") with a true bit of trivia.

## Logo mark

The kartooner crest is the site's logo mark: a gold helm over a four-part shield, Erik's mark since the mid-2000s. The quarters are red, purple, blue and green, each with one of Erik's own pen drawings: pencil for drawing, smiley for staying positive, question mark for accepting some ambiguity, inkwell to go with the pencil.

| | |
| --- | --- |
| Files | `assets/images/kartooner-crest.png` (transparent, 857×725, 2× for sharp screens) and `.webp`. Serve both in a `<picture>`. Sticker version with a white die-cut border: `kartooner-crest-sticker.png` |
| Where | Beside the home intro, as the end seal on /thanks, above the 404, and as the footer icon on every page (the fall pumpkin and New Year disco ball take its place in season) |
| As is | Full-color art. It carries its own ink outline. Don't recolor, redraw, frame, shadow or filter it. It doesn't change with theme or season, and it sits straight on the page background |
| Size | 140px wide at the smallest; below that the quarters blur. The one exception is the footer, where it's a small sign-off at 64px (56px on phones) from `kartooner-crest-160w`. Too detailed for a favicon until there's a simplified version |
| Alt text | Describe it where it stands alone. Use `alt=""` where the text next to it already says what it is |

## Tokens

All tokens are CSS custom properties. Reference them with `var(--token)`.

The hand-drawn inks. Only `--rule-accent` changes with the season, because it follows the accent:

| Token | Use |
| --- | --- |
| `--sketch-ink` | Neutral pen line for frames (`.sketch-frame`) and outlines |
| `--rule-ink` | Fainter line for dividers (`.hand-rule`), mobile menu rows and row separators |
| `--rule-nav` | The line under the nav |
| `--rule-footer` | The footer's top edge |
| `--rule-accent` | Section breaks on the home page: the accent at 35% |
| `--hand-rule-a`, `--hand-rule-b` | The two drawn-line shapes, as SVG masks. Color them with `background` |
| `--hand-rule-v` | A drawn line running down, for vertical timelines (the Viking council on phones). Tile it on a 6px-wide element: `mask: var(--hand-rule-v) 0 0 / 6px 160px repeat-y` |

For tints of the accent, use `rgba(var(--accent-rgb), <alpha>)`. Common alphas: 0.07 fills, 0.12 chips, 0.3 to 0.45 lines.

<!-- tokens:start (generated by npm run build:style, do not edit by hand) -->

### Color

Set on `<html data-theme="dark|light">`. Dark is the default. Seasons override these (below).

| Token | Dark | Light |
| --- | --- | --- |
| `--bg-color` | `#191970` | `#F5FBFF` |
| `--text-color` | `#ffffff` | `#2d3748` |
| `--accent-color` | `#64ffda` | `#0052a3` |
| `--accent-rgb` | `100, 255, 218` | `0, 82, 163` |
| `--secondary-color` | `#b8c4f5` | `#4a5568` |
| `--tertiary-color` | `#4a4e65` | `#cbd5e0` |
| `--skills-color` | `#d1d8e0` | `#2d3748` |
| `--letterboxd-green` | `#00e054` | `#008f36` |
| `--heading-color` | `#f0f2ff` | `#1a202c` |
| `--error-color` | `#ff8a80` | `#b71c1c` |
| `--experience-text-color` | `#c4d0e0` | `#4a5568` |
| `--light-gray` | `#d1d5db` | `#374151` |
| `--sketch-ink` | `rgba(255, 255, 255, 0.28)` | `rgba(0, 0, 0, 0.3)` |
| `--rule-ink` | `rgba(255, 255, 255, 0.16)` | `rgba(0, 0, 0, 0.16)` |
| `--rule-nav` | `rgba(255, 255, 255, 0.14)` | `rgba(0, 0, 0, 0.12)` |
| `--rule-footer` | `rgba(255, 255, 255, 0.14)` | `rgba(0, 0, 0, 0.18)` |
| `--rule-accent` | `rgba(var(--accent-rgb), 0.35)` | `rgba(var(--accent-rgb), 0.35)` |

### Seasons

Set by `js/seasonal-loader.js` as `<html data-<season>="true">` (preview any season with `?theme=fall|halloween|christmas|newyear|spring|summer`). Each season replaces the color tokens above; the hand-drawn ink tokens carry over.

| Season | Light accent | Light background | Dark accent | Dark background |
| --- | --- | --- | --- | --- |
| Fall (Oct 1 to Nov 30, Halloween Oct 20 to 31) | `#bf4a1a` | `#fff5e6` | `#ff6f3c` | `#1a0a2e` |
| Christmas (Dec 1 to 31) | `#b54d4d` | `#faf7f2` | `#e18181` | `#2b2d31` |
| New Year (Jan 1 to 31) | `#956d09` | `#fffdf7` | `#D4AF37` | `#1a1714` |
| Spring (Mar 21 to May 31) | `#357a38` | `#f7fef5` | `#7dd87d` | `#1a2e1f` |
| Summer (Jun 1 to Aug 31) | `#c34500` | `#fffbf5` | `#ffb347` | `#1a2233` |

### Type

| Token | Value |
| --- | --- |
| `--font-main` | `"Manrope", sans-serif` |
| `--font-secondary` | `"Cartridge Rough", sans-serif` |
| `--font-display` | `"Cartridge Regular", sans-serif` |
| `--text-xs` | `clamp(0.8rem, 0.77rem + 0.15vw, 0.875rem)` |
| `--text-sm` | `clamp(0.875rem, 0.84rem + 0.17vw, 0.938rem)` |
| `--text-base` | `clamp(1rem, 0.96rem + 0.2vw, 1.125rem)` |
| `--text-lg` | `clamp(1.125rem, 1.05rem + 0.37vw, 1.35rem)` |
| `--text-xl` | `clamp(1.266rem, 1.15rem + 0.58vw, 1.62rem)` |
| `--text-2xl` | `clamp(1.563rem, 1.4rem + 0.82vw, 1.953rem)` |
| `--text-3xl` | `clamp(1.953rem, 1.7rem + 1.27vw, 2.441rem)` |
| `--text-4xl` | `clamp(2.441rem, 2.05rem + 1.96vw, 3.052rem)` |
| `--text-5xl` | `clamp(2.986rem, 2.45rem + 2.68vw, 3.815rem)` |
| `--text-6xl` | `clamp(3.583rem, 2.88rem + 3.52vw, 4.587rem)` |
| `--text-7xl` | `clamp(4.209rem, 3.25rem + 4.8vw, 5.516rem)` |
| `--leading-tight` | `1.25` |
| `--leading-snug` | `1.375` |
| `--leading-normal` | `1.5` |
| `--leading-relaxed` | `1.625` |
| `--leading-loose` | `1.75` |

### Space (8px grid)

| Token | Value |
| --- | --- |
| `--space-1` | `0.5rem` |
| `--space-2` | `1rem` |
| `--space-3` | `1.5rem` |
| `--space-4` | `2rem` |
| `--space-5` | `2.5rem` |
| `--space-6` | `3rem` |
| `--space-7` | `3.5rem` |
| `--space-8` | `4rem` |
| `--space-10` | `5rem` |
| `--space-12` | `6rem` |

<!-- tokens:end -->

### Typefaces

| Font | Token | Use |
| --- | --- | --- |
| Manrope | `--font-main` | Body copy, UI labels, buttons, card titles |
| Cartridge Rough | `--font-secondary` | Headings `h1` to `h6` (the default for all headings) |
| Cartridge Regular | `--font-display` | Rare display use |

Headings use `font-weight: 500`. Every paragraph, list item, excerpt and card description uses `--leading-relaxed` (1.625), at every size and width, so text keeps one rhythm across pages. Don't set a literal line height on prose. `--leading-normal` is for tables, code and UI controls; headings use 1.1 to 1.3. Use sentence case for headings and UI labels.

## Hand-drawn kit

Reusable classes in `css/style.css`. They need the `#sketch-outline` SVG filter on the page, which the footer partial provides.

| Class | What it does | Use for |
| --- | --- | --- |
| `.hand-rule` | A drawn horizontal line, 6px tall, in `--rule-ink`. Add `.is-b` for the second stroke and `.is-flip` to mirror it. Recolor with `--hand-rule-color` | Rarely (see Dividers). Alternate A and B so lines don't repeat |
| `.sketch-frame` | A 2px pen frame drawn over the element's edge in `--sketch-ink`. On a link or button it turns accent on hover. Override `--sketch-line` to recolor | Cards, image tiles |
| `.sketch-fill` | A rough tinted fill, padded `--space-3` by `--space-4` | Callouts, summaries, asides |
| `.sketch-chip` | A small rough pill: text color on an accent-tinted fill, drawn accent edge. Accent text on the tint falls under AA, so the text stays `--text-color` | Labels, statuses, counts |
| `.sketch-button` | A pill with a pen outline, 44px tall. Accent on hover. Add `.is-primary` for a filled accent pill | Every button and button-like link. `.is-primary` only for the one main action on a page, like a form's submit |
| `.sketch-ticks` | Three short accent pen strokes, 32px: the motion lines that flick out when you boop a drawing in Plooka, drawn still. Put it on an empty `div` with `aria-hidden="true"` | A break between big side-by-side sections where space alone isn't enough. On /projects, and as an opener above the first line of /about |
| `.sketch-underline` | A pen stroke in the accent color under a short phrase, with a lighter second pass, like Plooka's circled outline. Put it on a `strong`; it keeps the text's weight and doesn't wrap. Plain underline in high contrast | The one word or short phrase in a section that matters most. Once per section at most: "I default to trust." on home |
| `.sketch-ps` | One quiet line for something Erik wants people to see right now: a small icon (36px, rounded, optional) with an accent pen line around it, a bold lead-in and a link to that thing's own page. Text-sm | Under the home intro, promoting one thing at a time: a game (Plooka! today), Viking, a new journal post ("**Just posted.** <a>Title</a>", with a crop of its image or no icon). Swap the icon, lead-in and link; don't stack two. When there's nothing worth sharing, add `hidden` to the `<p>` and the bio ends cleanly. Link to the project's page, not a store, and keep it still: no badges, no motion |
| `.sketch-band` | A soft accent tint behind one section, the full width of the window, with the footer's wobbly edge on top and bottom. A little stronger on dark paper | Grouping one section without boxing it. Once per page at most: the home skills row, the book on /about and Design tools on /projects today |
| `.sketch-shadow` | Wraps an image and draws a band of short diagonal pen strokes under it, like the shading in the Plooka art | A figure or object that should stand on the page instead of floating (Arcade Erik on /about) |
| `.sketch-texture` | One of Erik's sketchbook drawings, oversized and faint (10%, 12% on dark paper) in `--text-color`, in the bottom-right corner of the page, half over the footer. It bleeds into the footer, so the page keeps its usual gap above it. Set `--texture`, `--texture-ratio` and `--texture-h` on `<main>` | Texture and personality, readable but not content. One per page: the popcorn pals on home, the rat on /contact, the knight on /projects, the taco truck on /voice-acting, the blob family on /games, the wireframes on /recommended-books, the trophy on /thanks, the ghost on 404 (About and Journal have their own versions). A drawing can also hold real content at full strength: on About a little guy holds up the Currently reading cover, his fingers in front of it If the page ends in a full row of content, add `padding-bottom: calc(var(--texture-h) / 2)` to `<main>` so the drawing clears it (as on /recommended-books) |

```html
<hr class="hand-rule">
<hr class="hand-rule is-b">

<a class="sketch-frame" href="/somewhere">…</a>

<p class="sketch-fill">The short version: …</p>

<span class="sketch-chip">New</span>

<div class="sketch-ticks" aria-hidden="true"></div>

<strong class="sketch-underline">I default to trust.</strong>

<p class="sketch-ps"><span class="sketch-ps-icon"><img src="/assets/images/plooka-icon-96.webp" alt="" width="96" height="96"></span>
  <span><strong>Psst, I made a game.</strong> <a href="/games/plooka/">Plooka!</a> is out now on iPhone and iPad.</span></p>

<div class="skills-row sketch-band">…</div>

<!-- last child of <main>; the page sets --texture, --texture-ratio, --texture-h on <main> -->
<div class="sketch-texture" aria-hidden="true"></div>

<a class="sketch-button" href="/games">See more games</a>
<button class="sketch-button is-primary" type="submit">Send message</button>

<div class="sketch-shadow"><img src="…" alt="…"></div>
```

### Dividers

Use as few as you can. Space and type do the separating: no line under a heading, between rows of a list, or between sections of a page. A line stays only where it frames the page (nav, footer), draws a structure (the Viking council), gives a drawing a horizon (the line behind the About arcade, which also closes the bio), or splits a card's picture from its text. Where two big sections need more than space, use `.sketch-ticks`, not a line. To group one section, use `.sketch-band`, not a box.

Every drawn line on the site is the same 6px stroke (`--hand-rule-a` or `--hand-rule-b`) in a different ink. Alternate the two strokes so lines next to each other don't repeat. For new work, use `.hand-rule` and recolor it with `--hand-rule-color`. For a vertical line, such as the Viking council on phones, tile `--hand-rule-v` down a 6px-wide element.

| Where | Ink |
| --- | --- |
| `.hand-rule`: new work | `--rule-ink` |
| `.hand-rule.is-b`: the second stroke. `.is-flip` mirrors either | `--rule-ink` |
| Under the nav, every page. Hidden where the doodle lines or Christmas lights sit right below it | `--rule-nav` |
| Inside a game card, between picture and text. Turns accent on hover | `--sketch-line` |
| Between rows of the mobile menu | `--rule-ink` |
| Top edge of the footer, every page. Fill and line share one wobbly path | `--rule-footer`, `--footer-edge-line` |

```html
<hr class="hand-rule">
<hr class="hand-rule is-b" style="--hand-rule-color: var(--rule-accent)">
```

### One-off recipe

How it works, if you need a one-off: put the decoration on a `::before` pseudo-element and apply `filter: url(#sketch-outline)` to it, never to the element itself, so the text stays sharp. For a fill behind content, give the element `position: relative; isolation: isolate` and the pseudo-element `z-index: -1`.

```css
.my-box { position: relative; isolation: isolate; }
.my-box::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    background: rgba(var(--accent-rgb), 0.07);
    border: 2px solid var(--sketch-ink);
    border-radius: inherit;
    filter: url(#sketch-outline);
    pointer-events: none;
}
```

Other drawn pieces already on the site:

| Piece | Where | Notes |
| --- | --- | --- |
| Wavy current-page underline | Desktop nav, `.nav-links a.current::after` | An SVG squiggle per theme and season |
| Pen ring | About avatar, `.headshot-sketch` in `about/styles.css` | Plooka's circled outline: an accent line plus a lighter second pass at 45%, filters `pen-a/b/c`. Boils on hover unless reduced motion |
| Footer edge | Top of the footer, `--footer-edge-line` and `--footer-edge-fill` | The tinted fill and its pen line share one wobbly path, drawn with masks (no filter) so theme switches stay fast |

Don't:

- Put the filter on anything with text in it.
- Use a filter on large, constantly repainting areas (it slows theme switches).
- Combine a rough frame with a crisp `box-shadow` or crisp border on the same edge.
- Animate the sketch filters except for an intentional hover moment, and always behind `prefers-reduced-motion: no-preference`.

## Components

### Page hierarchy

Every main page reads in the same order. Don't skip a level or invent a new one.

| Level | Looks like | Class |
| --- | --- | --- |
| Page header | Centered title in the accent color (Cartridge, the `h1` size), then one short intro line in `--skills-color` | `.page-header` (a `<header>` holding the `h1` and one `p`) |
| Section heading | Small, bold, accent, letter-spaced. No line under it: the space above sets it off | `.section-heading` on the `h2` |
| Item title | A book, game, project or post name. `--text-color`, weight 500, Cartridge. Not `--heading-color`: the seasons tint it, and titles stay dark | Set by the component (`.experiment-card h2`, `.project-title`, ...) |
| Body | `--text-color`, Manrope | Global |
| Label and meta | Small, `--skills-color`, sentence case. Never all-caps | `.experiment-tag`, `.entry-meta`, `.sketch-chip` |

The home page intro and About bio open with a larger line in Cartridge (`.bio-highlight`, `.about-intro .intro-text`). It uses `--text-color`, not the accent or heading color: it's the start of the story, not a heading.


| Component | Class or file | Notes |
| --- | --- | --- |
| Page container | `.container` (wide), `.container-narrow` (forms, reading) | |
| Page header | `.page-header` | Every main page except Home and About, which open with their own intro |
| Section heading | `.section-heading` | /thanks, /voice-acting, /privacy, journal entries. /about styles its `h2`s the same way; Home and /projects use the same size and color. /projects puts `.sketch-ticks` between its two sections |
| Buttons | `.sketch-button`, `.sketch-button.is-primary` | /projects, /contact, 404, journal entries ("View all posts") |
| Navigation | `partials/navigation.html` | Baked into each page. Current page gets `.current` (desktop squiggle, mobile accent text). Up to 750px wide, the Menu button is a full-width padded button with a light fill and a rough pen edge, and the theme toggle sits below it on the right (beside the close button when the menu is open) |
| Theme toggle | `partials/theme-toggle.html`, `.theme-toggle` | Fixed top right, saves to `localStorage.theme` |
| Footer | `partials/footer.html` | Drawn top edge. Carries the `#sketch-outline` filter and the crest (or the seasonal icon in its place) |
| Cards | `.experiment-card` (/games), `.book-card` (/recommended-books), in `css/style.css` | Both use `.sketch-frame`. Picture on top, then the text. Game cards draw a line between the two and carry a tag; book covers sit on a light panel, and the card lifts a little on hover because it opens a larger view. The page sets the grid |
| Work card | `.page-home .experience-grid .experience` | Home page only. Rough outline in accent at 45% |
| Callout | `.sketch-fill` | /privacy |
| Links | Global `a` styles | Underlined. Hover gets accent color and a soft tint, except on `.sketch-frame` cards, which don't move. External links get a hand-drawn new-tab glyph (masked, so it takes the link color) and "(opens in new tab)" |
| Focus | Global | Accent outline with an offset. Never remove it |

### Chips and labels

| Class | Where |
| --- | --- |
| `.sketch-chip` | Kit chip. Use it for new labels and statuses |
| `.status-badge` | Current job on the home page |
| `.experience-chip` | Icon beside each job on the home page |
| `.tag` (`css/entry.css`) | Journal entries. A `.sketch-chip` sized up to tap. Links to `/journal?tag=` |
| `.category-tag` (`about/styles.css`) | Medium articles on /about |
| `.experiment-tag` | Label on a game card. Plain text, no chip, sentence case ("Three.js game") |
| `.theme-toggle` | Every page. Rough outline in `--sketch-ink`, accent on hover |

## Flourishes

The small extras: seasonal touches and easter eggs. They keep their own art and colors, aren't part of the kit, and all respect reduced motion. See them on `/style` by picking a season, which reloads the page with `?theme=`.

| Flourish | What and where | When |
| --- | --- | --- |
| Doodle lines | Three floating strokes under the nav on the home page and 404 (`.doodle-lines`). Each season recolors them | Always, except Christmas (the lights take their place). Still with reduced motion |
| Christmas lights | A string of bulbs across the top of every page, drawn by `js/seasonal-loader.js`. Click a bulb to switch it on steady, the burned-out one too | December |
| Disco ball | A spinning mirror ball in place of the footer icon (three.js, served from `js/vendor/`) | January. Holds still with reduced motion; skipped with Data Saver on |
| Pumpkin | Pixel pumpkin in place of the footer icon | Fall (October and November) |
| Crest | The logo mark, as the footer icon the rest of the year (`kartooner-crest-160w`) | Spring, summer and no season |
| Arcade Erik | The kid at the arcade cabinet, closing the bio on /about (`.erik-arcade`), standing on a `.sketch-shadow` | Always |
| Signature | Erik's signature, traced from pen on paper, signs off the bio on /about and the note on the Plooka feedback page. It draws itself in the order Erik signs (the L of the E, its middle, its top, then R, I, K and the dot) once when it scrolls into view, and again on hover or tap. Strokes and timing live in its `#sig-ink` mask; `js/signature.js` runs it | Always. Shows fully drawn with reduced motion |
| Darkwing Duck | Peeks up from the bottom edge of /contact (bottom right, or bottom center on phones) for a few seconds, then hides | Every 5 to 15 seconds on /contact. Off with reduced motion |
| Konami code | Switches the whole site to a pixel font (`css/pixelify.css`, in `js/app.js`). On a phone, type "konami" in a text field | Any time |
| Seasonal greeting | The home page's "Hei Der" becomes "God Jul!" at Christmas and "Boo!" around Halloween | December, and October 20 to 31 |

## Building a new page

1. Copy the skeleton below into `<section>/index.html`. Clean URLs work, so `/section/index.html` is served at `/section`.
2. Write page-specific CSS in the page's `<style>` block, using tokens and kit classes. Move anything reused by two or more pages into `css/style.css` and add it to this file.
3. If the page belongs in the main nav, add it to `partials/navigation.html` with a `data-nav` value.
4. Run `npm run build:partials`. It bakes the nav, theme toggle and footer into every page between `<!-- partial:name -->` markers, and adds the GoatCounter tag before `</body>` on public pages.
5. If you changed tokens in the CSS, run `npm run build:style`.
6. Check it in dark and light, in a season and at 390px wide:
   ```bash
   npm run check:pages -- /section/ --seasons=,christmas --widths=1280,390 --full
   ```

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script>
        /* Apply the saved (or system) theme before first paint to avoid a flash */
        (function () {
            var theme;
            try { theme = localStorage.getItem('theme'); } catch (e) {}
            if (theme !== 'light' && theme !== 'dark') {
                theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            }
            document.documentElement.setAttribute('data-theme', theme);
        })();
    </script>
    <title>Page title - Erik Sagen</title>
    <meta name="description" content="One plain sentence about the page.">
    <link rel="preload" href="/assets/fonts/Manrope-latin.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="stylesheet" href="/css/style.css">
    <link rel="stylesheet" id="seasonal-themes" href="/css/seasonal-themes.css">
    <script src="/js/seasonal-loader.js"></script>
    <style>
        /* Page-only styles. Tokens and kit classes first. */
    </style>
</head>
<body>
    <a href="#main-content" class="skip-link">Skip to main content</a>
    <div id="navigation-placeholder"></div>
    <div id="theme-toggle-placeholder"></div>

    <div class="container">
        <main id="main-content" class="animate-fade-in animate-main" tabindex="-1">
            <header class="page-header">
                <h1>Page title</h1>
                <p>One short intro line.</p>
            </header>

            <section>
                <h2 class="section-heading">Section</h2>
                <p>…</p>
            </section>
        </main>
    </div>

    <div id="footer-placeholder"></div>
    <script src="/js/navigation-loader.js"></script>
    <script src="/js/theme-toggle-loader.js"></script>
    <script src="/js/footer-loader.js"></script>
    <script src="/js/app.js"></script>
    <script data-goatcounter="https://kartooner.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
</body>
</html>
```

The placeholder divs work as they are (the loader scripts fetch the partials), and `npm run build:partials` replaces them with the baked markup.

## Files

| Path | What's in it |
| --- | --- |
| `css/style.css` | Tokens, base type, links, nav, footer, home page, hand-drawn kit |
| `css/seasonal-themes.css` | Season color overrides and decorations |
| `css/entry.css` | Journal entry pages: tags, related posts, contents box |
| `about/styles.css` | About page, including the pen ring |
| `partials/` | Navigation, theme toggle, footer (with the sketch filter), GoatCounter |
| `js/seasonal-loader.js` | Picks the season by date or `?theme=`, adds lights and greetings |
| `js/theme-toggle-loader.js` | Theme toggle behavior (saves `localStorage.theme`) |
| `js/navigation-loader.js` | Nav fallback loader and the mobile menu |
| `js/app.js` | Shared behavior, including progressive image loading (opt out with `data-no-progressive`) |
| `scripts/build-partials.js` | Bakes partials into pages |
| `scripts/build-style-tokens.js` | Generates `style/tokens.json` and the token tables here |
| `scripts/check-pages.js` | Screenshots pages in each theme, season and width, and flags overflow and errors |
| `.claude/skills/` | Agent skills for design, new pages, style sync, review and shipping |
| `scripts/journal-cms.js` | Journal entries from `/stories` |
| `style/` | This guide: `index.html` (visual), `design-system.md` (this file), `tokens.json` |

## Accessibility checklist

- Text meets WCAG AA (4.5:1, or 3:1 for large text) in dark, light and every season. Test the accent against the background.
- Every interactive element has a visible focus style and a 44px minimum target.
- Decorative SVGs and pseudo-elements carry no content. Mark inline decorative SVG `aria-hidden="true" focusable="false"`.
- Motion only behind `prefers-reduced-motion: no-preference`.
- External links say they open in a new tab (the global styles handle the icon and text).
