#!/usr/bin/env node

/**
 * Screenshots pages straight from the repo (no server needed) in each theme,
 * season and width, and reports horizontal overflow, console errors and
 * missing files. Use it to check design changes before committing.
 *
 * Usage:
 *   node scripts/check-pages.js [paths...] [--themes=dark,light] [--seasons=,christmas]
 *                               [--widths=1280,390] [--out=dir] [--full]
 *
 * Examples:
 *   npm run check:pages -- / /about/ --seasons=,christmas,summer
 *   npm run check:pages -- /games/ --widths=390 --full
 *
 * Seasons use the site's own ?theme= preview. An empty season ("") means no
 * season: it forces ?theme=none so the date doesn't pick one.
 * Prints one line per shot and exits 1 if any shot has a problem.
 */

const fs = require('fs');
const path = require('path');
// The project's Playwright (npm ci), or a global one if dependencies aren't installed
let chromium;
try { ({ chromium } = require('@playwright/test')); } catch (e) { ({ chromium } = require('playwright')); }

const ROOT = path.join(__dirname, '..');
const TYPES = {
    '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
    '.otf': 'font/otf', '.md': 'text/markdown', '.xml': 'application/xml', '.txt': 'text/plain'
};

function args() {
    const opts = { paths: [], themes: ['dark', 'light'], seasons: [''], widths: [1280, 390], out: path.join(ROOT, 'test-results', 'pages'), full: false };
    for (const a of process.argv.slice(2)) {
        const [k, v = ''] = a.replace(/^--/, '').split('=');
        if (!a.startsWith('--')) opts.paths.push(a);
        else if (k === 'themes') opts.themes = v.split(',').filter(Boolean);
        else if (k === 'seasons') opts.seasons = v.split(',');
        else if (k === 'widths') opts.widths = v.split(',').map(Number);
        else if (k === 'out') opts.out = path.resolve(v);
        else if (k === 'full') opts.full = true;
    }
    if (!opts.paths.length) opts.paths = ['/'];
    return opts;
}

// Map a URL path to a file the way the live site does (clean URLs, folder index)
function fileFor(pathname) {
    let p = decodeURIComponent(pathname);
    if (p.endsWith('/')) p += 'index.html';
    let f = path.join(ROOT, p);
    if (!path.extname(f) && fs.existsSync(path.join(f, 'index.html'))) f = path.join(f, 'index.html');
    if (!path.extname(f) && fs.existsSync(f + '.html')) f += '.html';
    return f;
}

(async () => {
    const o = args();
    fs.mkdirSync(o.out, { recursive: true });
    // No browser for this Playwright version? Use CHROMIUM_PATH (or a preinstalled
    // Chromium at /opt/pw-browsers/chromium), else say how to install one.
    let browser;
    try {
        browser = await chromium.launch();
    } catch (e) {
        const fallback = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium';
        if (!fs.existsSync(fallback)) {
            console.error('No Chromium for Playwright. Run: npx playwright install chromium (or set CHROMIUM_PATH).');
            process.exit(1);
        }
        browser = await chromium.launch({ executablePath: fallback });
    }
    let problems = 0;

    for (const pagePath of o.paths) {
        for (const theme of o.themes) {
            for (const season of o.seasons) {
                for (const width of o.widths) {
                    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, hasTouch: width < 600 });
                    const page = await context.newPage();
                    const issues = [];
                    page.on('pageerror', e => issues.push(`error: ${e.message}`));
                    // Failed loads show up as "missing" below; off-site requests are blocked on purpose
                    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) issues.push(`console: ${m.text()}`); });
                    await page.addInitScript(t => { try { localStorage.setItem('theme', t); } catch (e) {} }, theme);
                    await page.route('http://site.test/**', route => {
                        const f = fileFor(new URL(route.request().url()).pathname);
                        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
                            route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
                        } else {
                            issues.push(`missing: ${new URL(route.request().url()).pathname}`);
                            route.fulfill({ status: 404, body: '' });
                        }
                    });
                    // Anything off-site (analytics, fonts CDNs, feeds) is skipped
                    await page.route(url => !url.href.startsWith('http://site.test/'), route => route.abort());

                    const query = `?theme=${season || 'none'}`;
                    await page.goto(`http://site.test${pagePath}${query}`);
                    await page.waitForTimeout(800);
                    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
                    if (overflow > 0) issues.push(`overflows by ${overflow}px`);

                    const name = `${pagePath.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home'}-${theme}${season ? '-' + season : ''}-${width}.png`;
                    await page.screenshot({ path: path.join(o.out, name), fullPage: o.full });
                    console.log(`${issues.length ? 'PROBLEM' : 'ok     '} ${path.join(o.out, name)}${issues.length ? '\n        ' + issues.join('\n        ') : ''}`);
                    if (issues.length) problems++;
                    await context.close();
                }
            }
        }
    }
    await browser.close();
    process.exit(problems ? 1 : 0);
})();
