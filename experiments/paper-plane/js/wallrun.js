// The pink wall run: one wall after another, each laid out a different way, and no buildings.
// It comes every so many miles from mile 100, like the rooftop run; phases.js starts it.
import { state } from './state.js';
import { clearFarBuildings } from './buildings.js';
import { layCoinLine } from './pickups.js';
import { addWall, buildWall, clearFarBars, hole, LOW, HIGH } from './walls.js';
import { nextBossAt } from './boss.js';

export const FIRST_WALL_RUN_MILE = 100;
const SPACING = [40, 60];   // Miles from one run to the next
const WALL_START = -250;    // Far ahead, past the fog
const CHECKPOINT_ROOM = 6;  // Miles. Stops in time to leave the checkpoint alone
const BOSS_ROOM = 12;       // Miles. Never runs into a boss fight
const MIDDLE = [1.4, 4.6];  // A hole in the middle, between low and high
const NARROW = { width: 2.8, bottom: 1.8, top: 4.2 };

const pick = list => list[Math.floor(Math.random() * list.length)];
const between = ([low, high]) => low + Math.random() * (high - low);
const side = () => pick([-1, 1]);
const pickOrder = ([a, b]) => Math.random() < 0.5 ? [a, b] : [b, a]; // The coins go in the first

// Each layout is one or more walls. gap: seconds of flying since the wall before it.
// coins: how many lead into the first hole (each wall picks its own), if any. bonus: the narrow hole's coins.
const LAYOUTS = {
    // One hole, anywhere across
    one: () => [{ gap: 2.2, holes: [hole(pick([-6, -3, 0, 3, 6]), ...pick([LOW, HIGH, MIDDLE]))], coins: 3 }],
    // The usual: one on the left, one on the right
    two: () => [{ gap: 2.2, holes: pickOrder([hole(pick([-8, -4]), ...pick([LOW, HIGH])), hole(pick([4, 8]), ...pick([LOW, HIGH]))]), coins: 3 }],
    // Up, then down (or down, then up), in the same spot
    highLow: () => {
        const x = pick([-4, 0, 4]);
        const [first, second] = pick([[HIGH, LOW], [LOW, HIGH]]);
        return [{ gap: 2.2, holes: [hole(x, ...first)], coins: 1 }, { gap: 1.4, holes: [hole(x, ...second)], coins: 1 }];
    },
    // Side to side, three times
    zigzag: () => {
        const start = side();
        return [0, 1, 2].map(i => ({ gap: i === 0 ? 2.2 : 1.5, holes: [hole(start * (i % 2 ? -5 : 5), ...MIDDLE)], coins: 1 }));
    },
    // A narrow hole full of coins, or a normal one on the other side
    narrow: () => {
        const at = side();
        return [{ gap: 2.2, holes: [hole(at * 4, NARROW.bottom, NARROW.top, NARROW.width), hole(-at * 6, ...pick([LOW, HIGH]))], bonus: true }];
    }
};
// Starts easy, saves the narrow one for last
const ORDER = [['one'], ['two'], ['highLow', 'zigzag'], ['two', 'one'], ['zigzag', 'highLow'], ['narrow']];

let queue = [];
let sinceLast = 0; // Units flown since the last wall went up

/** Is it time for one? It needs room before the next checkpoint and the next boss. */
export function isWallRunDue(miles) {
    return miles >= state.nextWallRunMile && state.nextCheckpoint - miles >= CHECKPOINT_ROOM + 6
        && (state.assistedMode || nextBossAt() - miles >= BOSS_ROOM);
}

export const isWallRunDone = () => queue.length === 0;

/** Sets the run going. Called once, as the phase starts. */
export function startWallRun(miles) {
    state.nextWallRunMile = miles + between(SPACING);
    clearFarBuildings();
    clearFarBars();
    queue = ORDER.flatMap(options => LAYOUTS[pick(options)]());
    sinceLast = Infinity; // The first wall goes up right away
}

/** Puts up the next wall once you've flown far enough past the last one. */
export function updateWallRun({ speed, deltaTime, miles }) {
    if (queue.length === 0) return;
    if (state.currentPhase !== 'wallrun' || state.bossActive || state.nextCheckpoint - miles < CHECKPOINT_ROOM) {
        queue = [];
        return;
    }
    const unitsPerSecond = speed / deltaTime * 60;
    sinceLast += speed;
    if (sinceLast < queue[0].gap * unitsPerSecond) return;
    const wall = queue[0];
    const parts = buildWall(WALL_START, wall.holes);
    if (parts.length === 0) return; // Out of pieces: try again next frame
    queue.shift();
    sinceLast = 0;
    addWall(WALL_START, unitsPerSecond, parts);
    const frames = parts.filter(part => part.userData.type === 'hole_frame');
    if (wall.bonus) {
        const narrow = frames.find(f => f.userData.originalScale.x < 1);
        layCoinLine(narrow.position.x, narrow.position.y, WALL_START + 12, { count: 6, gap: 3 });
    } else if (wall.coins) {
        // Frames come after the solid pieces, in the order the holes were given
        layCoinLine(frames[0].position.x, frames[0].position.y, WALL_START + 8, { count: wall.coins });
    }
}
