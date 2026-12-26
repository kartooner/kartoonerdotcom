#!/usr/bin/env node

/**
 * Image Markup Builder for kartooner.com
 * For every local .jpg/.jpeg/.png <img> in the site's pages:
 *   - adds width/height from the original file, so the browser reserves the
 *     right shape before the image arrives (no layout jump)
 *   - wraps it in <picture> with the .webp files from optimize-images.js as a
 *     srcset, keeping the original as the fallback. The browser picks the
 *     smallest file that's sharp at the size shown: a sizes="" on the <img>
 *     says how wide it shows, otherwise it's taken as the full viewport width
 *
 * Pictures this script made are rebuilt on every run, so new sizes reach pages
 * that were already built; hand-written <picture> elements are left alone.
 * Run after optimize-images.js (npm run build does both).
 *
 * Usage: node scripts/build-images.js
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { VARIANT_WIDTHS, variantPath } = require('./optimize-images');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'backups', 'scripts', 'partials', 'playwright-report', 'test-results', '.git']);

// Site pages share the main stylesheet; experiments and tools have their own setups
function findPages(dir) {
    let pages = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!SKIP_DIRS.has(entry.name)) pages = pages.concat(findPages(full));
        } else if (entry.name.endsWith('.html') && fs.readFileSync(full, 'utf8').includes('/css/style.css')) {
            pages.push(full);
        }
    }
    return pages;
}

function resolveSrc(src, page) {
    if (/^(https?:)?\/\//.test(src) || src.startsWith('data:')) return null;
    const clean = src.split(/[?#]/)[0];
    return clean.startsWith('/') ? path.join(ROOT, clean) : path.join(path.dirname(page), clean);
}

const sizeCache = new Map();
async function sizeOf(file) {
    if (!sizeCache.has(file)) {
        const { width, height } = await sharp(file).metadata();
        sizeCache.set(file, { width, height });
    }
    return sizeCache.get(file);
}

// Every .webp made for this image, widest last, as srcset candidates
async function webpSrcset(src, file) {
    const webpFile = file.replace(/\.(jpe?g|png)$/i, '.webp');
    const webpSrc = src.replace(/\.(jpe?g|png)(?=$|[?#])/i, '.webp');
    const candidates = VARIANT_WIDTHS
        .filter(width => fs.existsSync(variantPath(webpFile, width)))
        .map(width => `${variantPath(webpSrc, width)} ${width}w`);
    const { width } = await sizeOf(webpFile);
    return candidates.concat(`${webpSrc} ${width}w`).join(', ');
}

// The <picture> wrapper this script writes, so a re-run can rebuild it
const BUILT_PICTURE = /<picture><source srcset="[^"]*" type="image\/webp"(?: sizes="[^"]*")?>(<img\b[^>]*>)<\/picture>/g;

function insideOpenPicture(html, index) {
    return html.lastIndexOf('<picture', index) > html.lastIndexOf('</picture>', index);
}

async function buildPage(page) {
    const before = fs.readFileSync(page, 'utf8');
    const original = before.replace(BUILT_PICTURE, '$1');
    const tags = [...original.matchAll(/<img\b[^>]*>/g)];
    let html = '';
    let last = 0;
    let changed = 0;

    for (const match of tags) {
        let tag = match[0];
        const src = (tag.match(/\ssrc="([^"]+)"/) || [])[1];
        // .webp files get sizes too (journal images are .webp); only .jpg/.png get a <picture>
        const file = src && /\.(jpe?g|png|webp)$/i.test(src.split(/[?#]/)[0]) ? resolveSrc(src, page) : null;
        const isWebp = file && /\.webp$/i.test(file);

        html += original.slice(last, match.index);
        last = match.index + tag.length;

        if (!file || !fs.existsSync(file)) {
            html += tag;
            continue;
        }

        const unchanged = tag;

        if (!/\swidth="/.test(tag) && !/\sheight="/.test(tag)) {
            const { width, height } = await sizeOf(file);
            tag = tag.replace(/\s*\/?>$/, ` width="${width}" height="${height}"$&`);
        }

        if (!isWebp && !insideOpenPicture(original, match.index) && fs.existsSync(file.replace(/\.(jpe?g|png)$/i, '.webp'))) {
            // Without a sizes="" on the <img>, assume it shows no wider than its width
            // attribute or the screen, so a 64px icon doesn't fetch a full-screen file
            const shownWidth = (tag.match(/\swidth="(\d+)"/) || [])[1];
            const fallbackSizes = shownWidth ? `(max-width: ${shownWidth}px) 100vw, ${shownWidth}px` : '100vw';
            const sizes = (tag.match(/\ssizes="([^"]+)"/) || [])[1] || fallbackSizes;
            tag = `<picture><source srcset="${await webpSrcset(src, file)}" type="image/webp" sizes="${sizes}">${tag}</picture>`;
        }

        if (tag !== unchanged) changed++;
        html += tag;
    }
    html += original.slice(last);

    if (html === before) return 0;
    fs.writeFileSync(page, html, 'utf8');
    return changed;
}

async function build() {
    let total = 0;
    for (const page of findPages(ROOT)) {
        const changed = await buildPage(page);
        if (changed) {
            total += changed;
            console.log(`   ${path.relative(ROOT, page)} (${changed} image${changed === 1 ? '' : 's'})`);
        }
    }
    console.log(`🖼️  Updated ${total} image tag${total === 1 ? '' : 's'}`);
}

build().catch(error => {
    console.error('❌ Image markup build failed:', error.message);
    process.exit(1);
});
