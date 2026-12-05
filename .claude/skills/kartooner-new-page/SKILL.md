---
name: kartooner-new-page
description: Create a new page or section on kartooner.com (for example /now, /uses, a project page) from the site's page skeleton, with the shared nav, theme toggle and footer baked in. Use when adding any new HTML page to the site.
---

# Add a page to kartooner.com

1. **Skeleton.** Copy the page skeleton from "Building a new page" in `style/design-system.md` into `<slug>/index.html`. The site uses clean URLs, so it's served at `/<slug>`. Fill in `<title>` ("Page - Erik Sagen"), the meta description, and Open Graph tags if the page will be shared (copy them from `privacy/index.html`).
2. **Content and style.** Follow the kartooner-design skill. Use `.container` for wide pages and `.container-narrow` for reading or forms. Page-only CSS goes in the page's `<style>` block.
3. **Nav (only if it belongs in the main menu).** Add `<a href="/<slug>" data-nav="<slug>">Label</a>` to `partials/navigation.html`. Ask the owner first: the menu is short on purpose.
4. **Bake the partials.**
   ```bash
   npm run build:partials
   ```
   It replaces the placeholder divs with the nav, theme toggle and footer (which carries the `#sketch-outline` filter), and refreshes every other page. Run `git status` afterwards: only your page, plus every page if you changed a partial, should change.
5. **Hidden page?** Add `<meta name="robots" content="noindex, nofollow">` and don't link it.
6. **Check.**
   ```bash
   npm run check:pages -- /<slug>/ --seasons=,christmas --widths=1280,390 --full
   ```
   Look at every screenshot.
7. **Sitemap.** Add the page to `SITEMAP.md` (where it's linked from, design system or own), then run `npm run build:ai-context`.
8. **Test.** Add a short block to `tests/example.spec.ts` (title, `h1`, skip link) like the other pages have.
