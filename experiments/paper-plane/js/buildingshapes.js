// What each building looks like, and which parts of it you can hit.
// Every shape is drawn 5 units tall, standing on y 0, then stretched to its real height.
import * as THREE from 'three';
import { line, loop, block, drum, fromLines as shapeFromLines } from './linekit.js';

const TALL = 5;

const fromLines = lines => shapeFromLines(lines, TALL / 2);

// Factory roof: a row of teeth, each one straight up on the left and sloping down to the right
function sawtooth(halfX, halfZ, bottom, top, teeth) {
    const lines = [];
    const width = halfX * 2 / teeth;
    for (let i = 0; i < teeth; i++) {
        const left = -halfX + i * width;
        for (const z of [-halfZ, halfZ]) {
            lines.push(line([left, bottom, z], [left, top, z]), line([left, top, z], [left + width, bottom, z]));
        }
        lines.push(line([left, top, -halfZ], [left, top, halfZ]), line([left, bottom, -halfZ], [left, bottom, halfZ]));
    }
    return lines;
}

// A steel mast that narrows to a point, with crossed braces up each side
function lattice(low, high, levels) {
    const lines = [];
    const corners = level => {
        const r = low + (high - low) * level / levels;
        const y = TALL * level / levels;
        return [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]];
    };
    for (let i = 0; i < levels; i++) {
        const below = corners(i);
        const above = corners(i + 1);
        lines.push(...loop(above));
        below.forEach((p, side) => lines.push(line(p, above[side]), line(p, above[(side + 1) % 4])));
    }
    return lines;
}

// --- HIT AREAS ---
// One solid part. `x` is its middle, and `topHalf` is its width at the top if it narrows.
const solid = (half, halfZ, bottom, top, { x = 0, topHalf = half } = {}) => ({ x, half, halfZ, bottom, top, topHalf });

// Plain dark walls, just inside the lines
function walls(halfX, halfZ, top) {
    return new THREE.BoxGeometry(halfX * 1.98, top, halfZ * 1.98).translate(0, (top - TALL) / 2, 0);
}

// --- ARCHES ---
// Both are made of upright strips: { left, right, bottom, top }. The hit areas are the same strips,
// so the opening you see is the opening you get.
const ARCH_REACH = 3.2; // From the middle to the outside of a leg
const ARCH_DEPTH = 0.7; // Half of it, front to back

// One smooth curve over another
function curvedArch() {
    const springs = 1.5; // Where the legs end and the curve begins
    const curve = (half, top) => x => Math.abs(x) >= half ? 0 : springs + (top - springs) * Math.sqrt(1 - (x / half) ** 2);
    const inner = curve(2.4, 3.5);
    const outer = x => Math.max(springs, curve(ARCH_REACH, TALL)(x));
    const edges = [-3.2, -2.9, -2.4, -2.1, -1.6, -0.8, 0, 0.8, 1.6, 2.1, 2.4, 2.9, 3.2];
    const lines = [];
    for (const z of [-ARCH_DEPTH, ARCH_DEPTH]) {
        edges.slice(1).forEach((x, i) => {
            const last = edges[i];
            lines.push(line([last, outer(last), z], [x, outer(x), z]));
            if (Math.abs(last) <= 2.4 && Math.abs(x) <= 2.4) {
                lines.push(line([last, inner(last) || springs, z], [x, inner(x) || springs, z]));
            }
        });
        for (const x of [-3.2, -2.4, 2.4, 3.2]) lines.push(line([x, 0, z], [x, springs, z]));
        for (const side of [-1, 1]) lines.push(line([side * 2.4, 0, z], [side * 3.2, 0, z]));
        // The joints between the stones
        for (const x of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4]) lines.push(line([x, inner(x) || springs, z], [x * 1.22, outer(x * 1.22), z]));
    }
    for (const x of edges) lines.push(line([x, outer(x), -ARCH_DEPTH], [x, outer(x), ARCH_DEPTH]));
    const strips = edges.slice(1).map((right, i) => {
        const left = edges[i];
        const isLeg = Math.abs(left + right) / 2 > 2.4;
        return {
            left, right,
            bottom: isLeg ? 0 : Math.min(inner(left) || springs, inner(right) || springs) + 0.15,
            top: Math.max(outer(left), outer(right))
        };
    });
    return { lines, strips };
}

// Two towers with a walkway between them
function gateway() {
    const strips = [
        { left: -ARCH_REACH, right: -2.2, bottom: 0, top: TALL },
        { left: -2.2, right: 2.2, bottom: 3.4, top: 4.3 },
        { left: 2.2, right: ARCH_REACH, bottom: 0, top: TALL }
    ];
    const lines = [...block(-2.7, 0.5, ARCH_DEPTH, 0, TALL, 5), ...block(2.7, 0.5, ARCH_DEPTH, 0, TALL, 5), ...block(0, 2.2, ARCH_DEPTH * 0.7, 3.4, 4.3)];
    // Windows along the walkway
    for (const x of [-1.5, -0.75, 0, 0.75, 1.5]) {
        for (const z of [-ARCH_DEPTH * 0.7, ARCH_DEPTH * 0.7]) lines.push(line([x, 3.4, z], [x, 4.3, z]));
    }
    return { lines, strips };
}

function archShape({ lines, strips }) {
    return {
        geometry: fromLines(lines),
        hits: strips.map(({ left, right, bottom, top }) => solid((right - left) / 2, ARCH_DEPTH, bottom, top, { x: (left + right) / 2 })),
        reach: ARCH_REACH, height: [4.3, 4.3], girth: [1, 1], weight: 0, bright: true, most: 3, breaksLike: 'box'
    };
}

// --- THE BUILDINGS ---
// height: shortest and tallest. girth: how much the width varies. weight: how often it's picked.
// squat: low enough to fly over. walls: dark inside, so the ground lines don't show through
// and hide it; only the squat ones need that. bright: stronger lines, to stand out from the ground.
// reach: how far it sticks out each side, for the ones wider than a lane. most: how many at once (the low ones
// need more, for the rooftop run). wide: can also be stretched over two lanes.
// roof: can have an antenna or a box on top. breaksLike: how it falls apart (effects.js).
export const SHAPES = {
    // The three originals
    box: {
        geometry: new THREE.BoxGeometry(2, TALL, 2),
        hits: [solid(1, 1, 0, TALL)],
        height: [5, 20], girth: [0.6, 1], weight: 3, wide: true, roof: true, breaksLike: 'box'
    },
    pyramid: {
        geometry: new THREE.ConeGeometry(2, TALL, 12, 4),
        hits: [solid(2, 2, 0, TALL, { topHalf: 0 })],
        height: [5, 16], girth: [0.6, 1], weight: 1, breaksLike: 'pyramid'
    },
    cylinder: {
        geometry: new THREE.CylinderGeometry(1.5, 1.5, TALL, 8, 1),
        hits: [solid(1.5, 1.5, 0, TALL)],
        height: [5, 18], girth: [0.6, 1], weight: 1, roof: true, breaksLike: 'cylinder'
    },

    // Tall ones
    skyscraper: {
        geometry: fromLines([...block(0, 1.3, 1.3, 0, 2.2, 5), ...block(0, 0.9, 0.9, 2.2, 3.8, 4), ...block(0, 0.5, 0.5, 3.8, 4.6, 2), ...drum(0, 0.05, 0, 4.6, TALL, 4)]),
        hits: [solid(1.3, 1.3, 0, 2.2), solid(0.9, 0.9, 2.2, 3.8), solid(0.5, 0.5, 3.8, 4.6)],
        height: [12, 24], girth: [0.8, 1.1], weight: 2, breaksLike: 'box'
    },
    twinTowers: {
        geometry: fromLines([...block(-1.3, 0.42, 0.6, 0, TALL, 10), ...block(1.3, 0.42, 0.6, 0, TALL, 10), ...block(0, 0.88, 0.25, 3.6, 3.9)]),
        hits: [solid(0.42, 0.6, 0, TALL, { x: -1.3 }), solid(0.42, 0.6, 0, TALL, { x: 1.3 }), solid(0.88, 0.25, 3.6, 3.9)],
        height: [11, 16], girth: [0.95, 1.05], weight: 1, breaksLike: 'box'
    },
    radioMast: {
        geometry: fromLines([...lattice(0.7, 0.08, 7)]),
        hits: [solid(0.7, 0.7, 0, TALL, { topHalf: 0.08 })],
        height: [9, 16], girth: [0.9, 1.2], weight: 1, breaksLike: 'pyramid'
    },
    waterTower: {
        geometry: fromLines([
            ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => line([x * 0.8, 0, z * 0.8], [x * 0.6, 2.7, z * 0.6])),
            ...loop([[-0.7, 1.35, -0.7], [0.7, 1.35, -0.7], [0.7, 1.35, 0.7], [-0.7, 1.35, 0.7]]),
            ...drum(0, 1.15, 1.15, 2.7, 4.2), ...drum(0, 1.15, 0, 4.2, TALL)
        ]),
        hits: [solid(0.8, 0.8, 0, 2.7), solid(1.15, 1.15, 2.7, 4.2), solid(1.15, 1.15, 4.2, TALL, { topHalf: 0 })],
        height: [5, 8], girth: [0.9, 1.1], weight: 2, breaksLike: 'cylinder'
    },

    // Squat ones
    warehouse: {
        geometry: fromLines([...block(0, 1.4, 1.4, 0, 3), ...sawtooth(1.4, 1.4, 3, TALL, 3)]),
        walls: walls(1.4, 1.4, 3),
        hits: [solid(1.4, 1.4, 0, 4.4)],
        height: [2, 2.9], girth: [0.8, 1.1], weight: 2, squat: true, bright: true, wide: true, most: 26, breaksLike: 'box'
    },
    powerStation: {
        geometry: fromLines([...block(0, 1.4, 1, 0, 2.4, 2), ...drum(-0.7, 0.38, 0.26, 2.4, TALL, 6), ...drum(0.45, 0.38, 0.26, 2.4, TALL, 6)]),
        walls: walls(1.4, 1, 2.4),
        hits: [solid(1.4, 1, 0, 2.4), solid(0.38, 0.38, 2.4, TALL, { x: -0.7 }), solid(0.38, 0.38, 2.4, TALL, { x: 0.45 })],
        height: [2.4, 2.9], girth: [0.8, 1.1], weight: 1, squat: true, bright: true, wide: true, most: 16, breaksLike: 'cylinder'
    },
    tanks: {
        geometry: fromLines([...drum(-0.75, 0.65, 0.65, 0, 3.8), ...drum(-0.75, 0.65, 0.2, 3.8, TALL), ...drum(0.75, 0.65, 0.65, 0, 3.8), ...drum(0.75, 0.65, 0.2, 3.8, TALL)]),
        walls: walls(1.25, 0.5, 3.8),
        hits: [solid(1.4, 0.65, 0, 4.4)],
        height: [1.7, 2.6], girth: [0.8, 1.1], weight: 1, squat: true, bright: true, most: 20, breaksLike: 'cylinder'
    },
    garage: {
        geometry: fromLines([
            ...block(0, 1.3, 1.1, 0, 3.9), ...block(-0.65, 0.28, 0.4, 3.9, TALL), ...block(0.55, 0.28, 0.4, 3.9, TALL),
            // Two roller doors on the front
            ...[-0.62, 0.62].flatMap(x => [2.8, 1.9, 1].map(y => line([x - 0.45, y, 1.1], [x + 0.45, y, 1.1]))
                .concat([line([x - 0.45, 0, 1.1], [x - 0.45, 2.8, 1.1]), line([x + 0.45, 0, 1.1], [x + 0.45, 2.8, 1.1])]))
        ]),
        walls: walls(1.3, 1.1, 3.9),
        hits: [solid(1.3, 1.1, 0, 3.9), solid(0.28, 0.4, 3.9, TALL, { x: -0.65 }), solid(0.28, 0.4, 3.9, TALL, { x: 0.55 })],
        height: [1.6, 2.5], girth: [0.8, 1.1], weight: 2, squat: true, bright: true, wide: true, most: 18, breaksLike: 'box'
    },

    // Placed by arches.js, not picked at random
    arch: archShape(curvedArch()),
    gateway: archShape(gateway())
};

// Picks by weight, and never the same shape twice in a row
let lastPicked = null;
export function pickShape(random, { wide = false } = {}) {
    const options = Object.keys(SHAPES).filter(name => name !== lastPicked && (!wide || SHAPES[name].wide));
    let roll = random() * options.reduce((sum, name) => sum + SHAPES[name].weight, 0);
    lastPicked = options.find(name => (roll -= SHAPES[name].weight) < 0) || options[0];
    return lastPicked;
}
