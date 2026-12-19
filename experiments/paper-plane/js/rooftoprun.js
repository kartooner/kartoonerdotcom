// The rooftop run: a stretch of low buildings packed close, with coins just above the roofs.
// Skim the roofs for the coins, or fly high over them and leave the coins.
// It comes every so many miles, like the arches; phases.js starts it.
import { state } from './state.js';
import { SHAPES } from './buildingshapes.js';
import { clearFarBuildings, findFree, standBuilding } from './buildings.js';
import { lanes } from './waves.js';
import { clearFarBars } from './walls.js';
import { areCoinsAt, coins, getCoinFromPool, getRingFromPool, ringMat, rings } from './pickups.js';

export const FIRST_ROOFTOP_MILE = 15;
const SPACING = [20, 30];       // Miles from one run to the next
const ROWS = [24, 32];          // How long a run is
const ROW_START = -210;         // Far ahead, past the fog
const ROW_GAP = 14;             // Front to back, so there are alleys between rows
const COIN_LIFT = 0.8;          // Above the very top of the roof
const RING_EVERY = 10;          // Rows. The ring sits in an open square, where a row would be
const RING_HEIGHT = 4.6;
const NEXT_TO_PATH = 0.85;      // Chance of a building beside the coins
const FAR_FROM_PATH = 0.35;     // Chance of one out at the sides
const CHECKPOINT_ROOM = 6;      // Miles. The checkpoint clears buildings 5 miles out

// The coins only go over flat roofs, so there's nothing sticking up to clip
const FLAT_ROOFS = ['warehouse', 'tanks'];
const SQUAT = Object.keys(SHAPES).filter(name => SHAPES[name].squat);

let rowsLeft = 0;
let lastRowZ = 0; // Where the last row is now
let row = 0;
let path = 2; // The lane the coins run over

const between = ([low, high]) => low + Math.random() * (high - low);
const pick = list => list[Math.floor(Math.random() * list.length)];

/** Is it time for one? There has to be room for it before the next checkpoint. */
export function isRooftopRunDue(miles) {
    return miles >= state.nextRooftopMile && state.nextCheckpoint - miles >= CHECKPOINT_ROOM + 3;
}

export const isRooftopRunDone = () => rowsLeft === 0;

/** Sets the run going. Called once, as the phase starts. */
export function startRooftopRun(miles) {
    state.nextRooftopMile = miles + between(SPACING);
    clearFarBuildings(); // Buildings in view glide past; the run starts behind them
    clearFarBars();
    rowsLeft = Math.round(between(ROWS));
    lastRowZ = ROW_START + ROW_GAP; // So the first row goes at ROW_START
    row = 0;
    path = 1 + Math.floor(Math.random() * 3);
}

/** Lays the next row whenever the last one has moved far enough. */
export function updateRooftopRun({ speed, miles, terrainScale }) {
    if (rowsLeft === 0) return;
    const isCut = state.currentPhase !== 'rooftops' || state.bossActive || state.nextCheckpoint - miles < CHECKPOINT_ROOM;
    if (isCut) {
        rowsLeft = 0;
        return;
    }
    lastRowZ += speed;
    if (lastRowZ < ROW_START + ROW_GAP) return;
    lastRowZ -= ROW_GAP; // Exactly one gap behind the last row
    row++;
    rowsLeft--;
    if (row % RING_EVERY === 0 && rowsLeft > 2) {
        hangRing(lanes[path]);
        return;
    }
    if (row % 3 === 0) path = Math.max(0, Math.min(4, path + pick([-1, 0, 1])));
    layRow(terrainScale);
}

function layRow(terrainScale) {
    const z = lastRowZ;
    lanes.forEach((x, lane) => {
        const fromPath = Math.abs(lane - path);
        const chance = fromPath === 0 ? 1 : fromPath === 1 ? NEXT_TO_PATH : FAR_FROM_PATH;
        if (Math.random() >= chance || areCoinsAt(x, z, 1)) return;
        const b = findFree(pick(fromPath === 0 ? FLAT_ROOFS : SQUAT)) || findFree(pick(FLAT_ROOFS));
        if (!b) return;
        const { height, girth } = b.shape;
        const tall = between(height);
        standBuilding(b, { x, z, height: tall, scaleX: between(girth), scaleZ: between(girth), terrainScale });
        // Coins over two rows in three, and only over a flat roof
        if (fromPath === 0 && row % 3 !== 0 && FLAT_ROOFS.includes(b.type)) layCoin(x, tall + COIN_LIFT, z);
    });
}

function layCoin(x, y, z) {
    const coin = getCoinFromPool();
    if (!coin) return;
    coin.position.set(x, y, z);
    coins.push(coin);
}

function hangRing(x) {
    const ring = getRingFromPool();
    if (!ring) return;
    ring.material = ringMat;
    ring.position.set(x, RING_HEIGHT, lastRowZ);
    rings.push(ring);
}
