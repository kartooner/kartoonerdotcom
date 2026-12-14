// The pen: notes drawn over the board for a tip, in crayon, like marking up a sheet of paper.
// A new thing on the board gets circled; Boop's first tip draws an arrow to the launcher. While
// a mark is up, everything else dims a little, so the thing it's about stands out.
//
// One SVG over the board: the dimming (a sheet with a hole where the thing is), then the line,
// gone over twice like a crayon. All in screen pixels; the caller says where things are each
// frame (they move: blocks fall, windmills turn, the launcher can be dragged).

const DRAW_MS = 700;          // how long a circle takes to draw (an arrow's a little quicker)
// How far along the line the pen is over time: not steady, like a hand.
const HAND = [
    { offset: 0, strokeDashoffset: 1, easing: 'ease-in' },
    { offset: 0.18, strokeDashoffset: 0.9 },
    { offset: 0.5, strokeDashoffset: 0.45, easing: 'ease-out' },
    { offset: 0.72, strokeDashoffset: 0.22, easing: 'ease-in' },
    { offset: 1, strokeDashoffset: 0 },
];
const FADE_MS = 300;          // matches the tip bubble's fade
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const pathOf = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
// A crayon doesn't run smooth: each point nudged a fraction of a pixel, the same way every frame.
const rough = (pts, seed, amt) => pts.map(([x, y], i) => [x + Math.sin(i * 12.9898 + seed) * amt, y + Math.sin(i * 78.233 + seed * 1.7) * amt]);

export function makePen(svg, calm) {
    const [sheet, ink, pass] = svg.querySelectorAll('path');
    let mark = null, hideTimer = 0, drawn = false;   // (svg's first path is the dimming, then the line twice)

    // A loop round an ellipse (centre, radii, turn), a little lopsided, opening out as it goes so
    // the end overshoots the start instead of closing neatly. u0..u1: how far round (1 = once).
    function loop(m, g, u1, grow, shift = 0) {
        const pts = [], n = Math.ceil(90 * u1), ca = Math.cos(g.a), sa = Math.sin(g.a);
        for (let i = 0; i <= n; i++) {
            const u = i / n * u1, t = m.start + shift + u * TAU;
            const k = 0.97 + grow * u + 0.06 * Math.sin(2 * t + m.ph1) + 0.035 * Math.sin(3 * t + m.ph2);
            const x = g.rx * k * Math.cos(t), y = g.ry * k * Math.sin(t);
            pts.push([g.x + x * ca - y * sa, g.y + x * sa + y * ca]);
        }
        return pts;
    }
    // A bowed line from one point to another, with a two-stroke head at the end.
    function arrow(m, g, off = 0) {
        const dx = g.to.x - g.from.x, dy = g.to.y - g.from.y, len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len, bow = m.bow * len;
        const at = (u) => {
            const b = 4 * u * (1 - u) * bow + Math.sin(u * TAU + m.ph1) * 1.2 + off;
            return [g.from.x + dx * u + nx * b, g.from.y + dy * u + ny * b];
        };
        const pts = [];
        for (let i = 0; i <= 40; i++) pts.push(at(i / 40));
        const [ex, ey] = pts[40], [px, py] = at(0.9);
        const d = Math.atan2(ey - py, ex - px), head = Math.min(g.head, len * 0.35);
        const wing = (s) => [ex - Math.cos(d + s) * head, ey - Math.sin(d + s) * head];
        return pathOf(rough(pts, m.ph2 + off, 0.8)) + pathOf([wing(0.5 + m.tilt), [ex, ey], wing(-0.5 + m.tilt)]);
    }

    return {
        get kind() { return mark?.kind ?? null; },
        // kind: 'circle' or 'arrow'. Nothing shows until the first place().
        show(kind) {
            clearTimeout(hideTimer);
            mark = { kind, start: rnd(-2.3, -1.8), ph1: rnd(0, TAU), ph2: rnd(0, TAU), bow: rnd(0.1, 0.16) * (Math.random() < 0.5 ? -1 : 1), tilt: rnd(-0.08, 0.08) };
            drawn = false;
            svg.classList.remove('fading', 'lit');
            svg.setAttribute('hidden', '');
        },
        hide() {
            if (!mark) return;
            mark = null;
            svg.classList.add('fading');
            svg.classList.remove('lit');
            hideTimer = setTimeout(() => { svg.setAttribute('hidden', ''); }, FADE_MS);
        },
        // g, for a circle: { x, y, rx, ry, a } (a: the ellipse's turn, radians, clockwise on screen).
        // For an arrow: { from, to, head, hole: { x, y, r } }. width: the line's, in px.
        place(g, width) {
            if (!mark) return;
            const vw = window.innerWidth, vh = window.innerHeight;
            let hole;
            if (mark.kind === 'circle') {
                ink.setAttribute('d', pathOf(rough(loop(mark, g, 1.12, 0.08), mark.ph2, 0.6)));
                pass.setAttribute('d', pathOf(rough(loop(mark, { ...g, rx: g.rx * 1.04, ry: g.ry * 0.97 }, 0.95, 0.05, 0.4), mark.ph1, 1)));
                hole = loop(mark, g, 1, 0);
            } else {
                ink.setAttribute('d', arrow(mark, g));
                pass.setAttribute('d', arrow(mark, g, 2.2));
                hole = loop(mark, { x: g.hole.x, y: g.hole.y, rx: g.hole.r, ry: g.hole.r, a: 0 }, 1, 0);
            }
            sheet.setAttribute('d', `M0 0H${vw}V${vh}H0Z` + pathOf(hole) + 'Z');
            ink.style.strokeWidth = `${width}px`;
            pass.style.strokeWidth = `${width * 0.6}px`;
            if (drawn) return;
            // First time placed: draw the line on (all at once with Reduce Motion), and dim the rest.
            drawn = true;
            svg.removeAttribute('hidden');   // (an SVG has no .hidden property)
            // Drawn like a hand does it: the pen lands and gets going, sweeps round, slows on the
            // far side, then flicks out the end. The second, lighter go follows a beat behind.
            const ms = mark.kind === 'arrow' ? DRAW_MS * 0.8 : DRAW_MS;
            for (const [el, delay, k] of [[ink, 0, 1], [pass, 120, 0.85]]) {
                el.getAnimations().forEach((a) => a.cancel());
                if (!calm.matches) el.animate(HAND, { duration: ms * k, delay, fill: 'both' });
            }
            requestAnimationFrame(() => { if (mark) svg.classList.add('lit'); });
        },
    };
}
