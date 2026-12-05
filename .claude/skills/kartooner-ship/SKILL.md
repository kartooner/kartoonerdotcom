---
name: kartooner-ship
description: Commit, open a pull request, merge and confirm the deploy of a kartooner.com change. Use when the owner says to push, open a PR, merge or check that a change is live on kartooner.com.
---

# Ship a change to kartooner.com

The site deploys from `main` with GitHub Pages ("pages build and deployment").

## Before committing

```bash
npm run check:style                # style guide matches the CSS
npm run build:partials && git status   # baking partials must change nothing you didn't mean to change
npm run check:pages -- <changed paths> --seasons=,christmas --widths=1280,390
```

## Commit and pull request

1. Work on a branch made from the latest `main`. Fetch `main` first so you don't branch from a stale copy.
2. Write a plain commit message: what changed and where.
3. Open the pull request. Describe the change in a short bulleted list.
4. **Merge only when the owner says so** ("merge it"). Squash-merge.

## After merging

1. Wait for the "pages build and deployment" run on the merge commit to finish with success.
2. Confirm the live files carry the change:
   ```bash
   curl -s https://www.kartooner.com/css/style.css | grep -c "<a string from the change>"
   ```
3. Tell the owner it's live. CSS is cached for up to 10 minutes and loads without a version parameter, so a hard refresh may be needed to see it.

The Playwright tests run on every push. A newer push cancels an older run, so a cancelled run isn't a failure.
