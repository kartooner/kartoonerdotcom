// Arches: fly under, over or around them, just for fun. There are a few coins in the opening.
// What they look like is in buildingshapes.js. Moving and hitting them works like any building.
import { state } from './state.js';
import { SHAPES } from './buildingshapes.js';
import { buildings, clearBuildings, findFree, standBuilding } from './buildings.js';
import { areCoinsNear, layCoinLine } from './pickups.js';
import { pushPastWalls } from './walls.js';

export const FIRST_ARCH_MILE = 3;
const ARCH_START = -210;   // Far ahead, past the fog
const ARCH_CLEARANCE = 35; // Open ground in front and behind, to line up and fly out
const ARCH_COINS = 3;
const COIN_HEIGHT = 1.9;   // The middle of the opening

/** Would something standing here be in the way of an arch? */
export function isNearArch(x, z, width = 1) {
    return buildings.some(b => b.active && b.shape.reach
        && Math.abs(b.position.z - z) < ARCH_CLEARANCE
        && Math.abs(b.position.x - x) < b.shape.reach + width * 2 + 1);
}

/** One every few miles, in between the buildings. */
export function spawnArches({ miles }) {
    const isFlying = state.currentPhase === 'buildings' || state.currentPhase === 'mixed';
    if (!isFlying || state.bossActive || miles < state.nextArchMile || state.nextCheckpoint - miles < 1) return;
    // Well clear of any wall's open space, because whatever ends up inside it is taken away
    const isByWall = [ARCH_START - 12, ARCH_START + 12].some(z => pushPastWalls(z) !== z);
    if (isByWall || areCoinsNear(ARCH_START)) return; // Try again next frame

    const arch = findFree(Math.random() < 0.5 ? 'arch' : 'gateway');
    if (!arch) return;
    const x = [-4, 0, 4][Math.floor(Math.random() * 3)];
    const { reach, height } = SHAPES[arch.type];
    clearBuildings(b => Math.abs(b.position.z - ARCH_START) < ARCH_CLEARANCE
        && Math.abs(b.position.x - x) < reach + b.width * 2 + 1); // Too far off to see them go
    standBuilding(arch, { x, z: ARCH_START, height: height[0], scaleX: 1, scaleZ: 1 });
    layCoinLine(x, COIN_HEIGHT, ARCH_START + 5, { count: ARCH_COINS });
    state.nextArchMile = miles + 4 + Math.random() * 3;
}
