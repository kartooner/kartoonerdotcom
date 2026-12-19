// High and low walls, and the big walls with holes to fly through.
import * as THREE from 'three';
import { state } from './state.js';
import { scene, tempVec3_1, tempVec3_2 } from './scene.js';
import { shipBox } from './plane.js';
import { takeHit, isUntouchable } from './damage.js';
import { clearFarBuildings } from './buildings.js';
import { gates } from './checkpoint.js';
import { areCoinsNear, layCoinLine } from './pickups.js';

// --- 5. HIGH WALLS & LOW WALLS (VERTICAL MOVEMENT) - OBJECT POOLING ---
export const walls = [];
const wallPool = []; // Pre-created walls for reuse
const wallMat = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true, transparent: true, opacity: 0.5 });

// High wall: long horizontal rectangle at top (y=8-10)
// Extended width to 60 to hide edge attachment points past camera view
const highWallGeometry = new THREE.BoxGeometry(60, 1.5, 0.8); // Wide, thin, shallow

// Low wall: long horizontal rectangle at ground level (y=0-2)
// Extended width to 60 to hide edge attachment points past camera view
const lowWallGeometry = new THREE.BoxGeometry(60, 1.5, 0.8);

// Pre-create wall pool (16 walls total - mix of high and low, increased for more frequent spawning)
for (let i = 0; i < 16; i++) {
    const isHigh = i < 8;
    const wall = new THREE.Mesh(
        isHigh ? highWallGeometry : lowWallGeometry,
        wallMat
    );
    wall.userData.type = isHigh ? 'high' : 'low';
    wall.userData.box = new THREE.Box3();
    wall.userData.originalScale = { x: 1, y: 1, z: 1 }; // Store for parallax
    wall.visible = false;
    wall.position.z = -1000; // Off screen
    scene.add(wall);
    wallPool.push(wall);
}

// Get wall from pool instead of creating new one
export function getWallFromPool(type, zPos, yOverride = null) {
    const wall = wallPool.find(w => !w.visible && w.userData.type === type);
    if (wall) {
        wall.visible = true;
        // Use yOverride if provided (for anti-camping), otherwise use default heights
        // Low walls are at y=0.75 (bottom at ground level) to prevent camping lowest position
        const yPos = yOverride !== null ? yOverride : (type === 'high' ? 5 : 0.75);
        wall.position.set(0, yPos, zPos);
        wall.userData.originalY = yPos; // Store original Y for parallax scaling
        return wall;
    }
    return null;
}

/** For the start of a set piece: high and low bars still hidden in the fog go away. */
export function clearFarBars() {
    for (let i = walls.length - 1; i >= 0; i--) {
        if (walls[i].position.z >= -120) continue;
        walls[i].visible = false;
        walls[i].position.z = -1000;
        walls.splice(i, 1);
    }
}

// --- BARRIER WALLS (STAR FOX STYLE - FULL COVERAGE WITH GAPS) ---
export const barrierWalls = [];
const barrierWallPool = []; // Pool of barrier segments
const barrierMat = new THREE.MeshBasicMaterial({
    color: 0xff0088,
    wireframe: true,
    transparent: true,
    opacity: 0.6
});

// Each wall is built from flat pieces that leave two holes: one on the left side
// and one on the right, each low or high. Pieces are a 1x1x1 box, scaled to fit.
const barrierPieceGeometry = new THREE.BoxGeometry(1, 1, 1);
// Faint fill, so the solid parts look solid and the holes look open
const barrierFillMat = new THREE.MeshBasicMaterial({
    color: 0xff0088,
    transparent: true,
    opacity: 0.18,
    depthWrite: false
});
// Holes are outlined in the same green as the rings: green means fly here
const holeFrameMat = new THREE.MeshBasicMaterial({ color: 0x00ff00 });

const BARRIER_HALF_WIDTH = 25; // Runs well past the road so you can't go around
const BARRIER_TOP = 8;         // The plane tops out at 5.5
const BARRIER_DEPTH = 0.8;
const HOLE_WIDTH = 4;          // One lane wide
const HOLE_HEIGHT = 3.25;      // Low holes span y 0-3.25, high holes y 3.25-6.5
const HOLE_LANES_LEFT = [-8, -4];
const HOLE_LANES_RIGHT = [4, 8];

// Green outline, sized to fit one hole
function createHoleFrame() {
    const frame = new THREE.Group();
    const bar = 0.2;
    [
        [0, HOLE_HEIGHT / 2, HOLE_WIDTH, bar], [0, -HOLE_HEIGHT / 2, HOLE_WIDTH, bar],
        [-HOLE_WIDTH / 2, 0, bar, HOLE_HEIGHT], [HOLE_WIDTH / 2, 0, bar, HOLE_HEIGHT]
    ].forEach(([x, y, w, h]) => {
        const edge = new THREE.Mesh(barrierPieceGeometry, holeFrameMat);
        edge.position.set(x, y, BARRIER_DEPTH / 2 + 0.1); // Just in front, so pink never covers it
        edge.scale.set(w, h, 0.1);
        frame.add(edge);
    });
    return frame;
}

// A wall uses up to 9 solid pieces and 2 or 3 hole frames. Room for 6 walls at once (a wall run, wallrun.js).
// Frames are in the same list as the pieces so they move and clear together,
// but they never count as a hit.
const holeFramePool = [];
function addToBarrierPool(object, pool, type) {
    object.userData.type = type;
    object.userData.box = new THREE.Box3();
    object.visible = false;
    object.position.z = -1000;
    scene.add(object);
    pool.push(object);
}
for (let i = 0; i < 54; i++) {
    const piece = new THREE.Mesh(barrierPieceGeometry, barrierMat);
    piece.add(new THREE.Mesh(barrierPieceGeometry, barrierFillMat));
    addToBarrierPool(piece, barrierWallPool, 'barrier_segment');
}
for (let i = 0; i < 18; i++) addToBarrierPool(createHoleFrame(), holeFramePool, 'hole_frame');

function takeBarrierPart(pool, x, y, z, width, height, depth) {
    const part = pool.find(p => !p.visible);
    part.visible = true;
    part.position.set(x, y, z);
    part.userData.originalX = x;
    part.userData.originalY = y;
    part.userData.originalScale = { x: width, y: height, z: depth };
    part.scale.set(width, height, depth);
    return part;
}

/** A hole: its middle across (x), and its bottom and top. Standard holes are a lane wide. */
export const hole = (x, bottom, top, width = HOLE_WIDTH) => ({ x, bottom, top, width });
export const LOW = [0, HOLE_HEIGHT];
export const HIGH = [HOLE_HEIGHT, HOLE_HEIGHT * 2];

// Builds one wall across the whole road, open only at the holes. It's cut into upright
// columns wherever a hole starts or ends, and each column is solid except for its holes.
// Returns its parts, or nothing if the pool can't cover a full wall.
export function buildWall(zPos, holes) {
    const edges = [...new Set([-BARRIER_HALF_WIDTH, BARRIER_HALF_WIDTH,
        ...holes.flatMap(h => [h.x - h.width / 2, h.x + h.width / 2])])].sort((a, b) => a - b);
    const columns = edges.slice(1).map((right, i) => {
        const left = edges[i];
        const open = holes.filter(h => h.x - h.width / 2 <= left && h.x + h.width / 2 >= right).sort((a, b) => a.bottom - b.bottom);
        const solid = [];
        let bottom = 0;
        for (const h of open) {
            if (h.bottom > bottom) solid.push([bottom, h.bottom]);
            bottom = Math.max(bottom, h.top);
        }
        if (bottom < BARRIER_TOP) solid.push([bottom, BARRIER_TOP]);
        return { left, right, solid };
    });
    const pieceCount = columns.reduce((n, c) => n + c.solid.length, 0);
    const free = pool => pool.reduce((n, p) => n + (p.visible ? 0 : 1), 0);
    if (free(barrierWallPool) < pieceCount || free(holeFramePool) < holes.length) return [];

    const parts = [];
    for (const { left, right, solid } of columns) {
        for (const [bottom, top] of solid) {
            parts.push(takeBarrierPart(barrierWallPool, (left + right) / 2, (bottom + top) / 2, zPos, right - left, top - bottom, BARRIER_DEPTH));
        }
    }
    for (const h of holes) {
        // The outline is drawn for a standard hole, so it's stretched to fit this one
        parts.push(takeBarrierPart(holeFramePool, h.x, (h.bottom + h.top) / 2, zPos, h.width / HOLE_WIDTH, (h.top - h.bottom) / HOLE_HEIGHT, 1));
    }
    return parts;
}

// The usual wall: one hole on the left and one on the right, each low or high
function spawnBarrierWithHoles(zPos) {
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const side = lanes => hole(pick(lanes), ...(Math.random() < 0.5 ? LOW : HIGH));
    return buildWall(zPos, [side(HOLE_LANES_LEFT), side(HOLE_LANES_RIGHT)]);
}

// A wall is one job: pick a hole and fly through. So buildings keep clear of it, with
// room to line up in front and time to recover behind before the next ones arrive.
// Set in seconds, so it still feels the same when the plane is faster.
const WALL_LINE_UP_SECONDS = 1.5;
const WALL_RECOVER_SECONDS = 2.5;
const WALL_START = -250; // Far ahead, past the fog
export const FIRST_WALL_MILE = 5; // Learn to dodge buildings first

/** Puts a wall in the road, with room around it kept clear of buildings. Returns its parts. */
export function addWall(zPos, unitsPerSecond, parts = spawnBarrierWithHoles(zPos)) {
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    parts.forEach(part => {
        part.userData.clearFront = clamp(unitsPerSecond * WALL_LINE_UP_SECONDS, 40, 80);
        part.userData.clearBehind = clamp(unitsPerSecond * WALL_RECOVER_SECONDS, 60, 130);
    });
    barrierWalls.push(...parts);
    return parts;
}

// If z is in a wall's clear space, returns the first spot behind it. Otherwise returns z.
export function pushPastWalls(z) {
    for (const part of barrierWalls) {
        if (part.userData.type !== 'hole_frame') continue; // Solid pieces can be knocked out, frames stay
        const end = part.position.z - part.userData.clearBehind;
        if (z < part.position.z + part.userData.clearFront && z > end) return pushPastWalls(end - 1);
    }
    return z;
}

// Hit area for one piece. It matches what you see, so there are no gaps where two
// pieces meet. It's still forgiving: the plane's own hit box is much smaller than
// its wings (see shipBox).
function setBarrierHitBox(barrier) {
    tempVec3_1.copy(barrier.scale);
    barrier.userData.box.setFromCenterAndSize(barrier.position, tempVec3_1);
}

export function spawnWalls({ deltaTime, speed, miles }) {
    // High/Low Wall update and collision logic
    // Only spawn walls during the 'walls' phase (and not during boss)
    if (state.currentPhase === 'walls' && !state.wallsSpawnedThisPhase && !state.bossActive) {
        // Clear any old walls first to prevent overlap
        walls.forEach(w => {
            w.visible = false;
            w.position.z = -1000;
        });
        walls.length = 0; // Clear the array

        // Clear barrier walls too
        barrierWalls.forEach(b => {
            b.visible = false;
            b.position.z = -1000;
        });
        barrierWalls.length = 0;

        // Half the time, walls with holes. Otherwise the single high and low bars.
        const spawnBarrier = Math.random() < 0.5;

        if (spawnBarrier) {
            // Spawn 2-3 barrier walls with gaps (Star Fox style)
            const barrierCount = Math.floor(Math.random() * 2) + 2; // 2-3 barriers
            for (let i = 0; i < barrierCount; i++) {
                const zPos = -180 - (i * 90); // Space them out
                addWall(zPos, speed / deltaTime * 60);
            }
        } else {
            // Spawn normal 3-5 wall "sets" - sometimes single, sometimes both high+low
            const wallSetCount = Math.floor(Math.random() * 3) + 3; // 3-5 sets
            let lastWasBoth = false; // Track if last wall was a high+low pair to prevent stacking

            for (let i = 0; i < wallSetCount; i++) {
                const zPos = -200 - (i * 90); // Wider spacing to prevent overlap (increased from 70)

                // Prevent consecutive high+low pairs (impossible to clear)
                // Only allow bothWalls if the last set was NOT bothWalls
                const canBeBoth = !lastWasBoth && Math.random() < 0.15; // Reduced from 25% to 15%

                if (canBeBoth) {
                    // Spawn BOTH high and low from pool - player must stay centered
                    // Ensure gap is large enough by adjusting high wall position slightly higher
                    const highWall = getWallFromPool('high', zPos, 5.3); // Slightly higher (was 5)
                    const lowWall = getWallFromPool('low', zPos);
                    if (highWall) walls.push(highWall);
                    if (lowWall) walls.push(lowWall);
                    lastWasBoth = true; // Mark that we spawned both
                } else {
                    // Spawn single wall from pool (50/50 high or low)
                    const wallType = Math.random() < 0.5 ? 'high' : 'low';
                    const wall = getWallFromPool(wallType, zPos);
                    if (wall) walls.push(wall);
                    lastWasBoth = false; // Reset the flag
                }
            }
        }

        // Clear all buildings during wall phase
        clearFarBuildings();

        state.wallsSpawnedThisPhase = true;
    }

    // Walls with holes turn up all through a run, one at a time, every few miles
    if ((state.currentPhase === 'buildings' || state.currentPhase === 'mixed') && !state.bossActive && miles >= state.nextWallMile
        && barrierWalls.length === 0 && gates.length === 0 && !areCoinsNear(WALL_START) && state.nextCheckpoint - miles > 2) {
        addWall(WALL_START, speed / deltaTime * 60);
        // A line of coins leads into one of the holes
        const holes = barrierWalls.filter(part => part.userData.type === 'hole_frame');
        const hole = holes[Math.floor(Math.random() * holes.length)];
        if (hole) layCoinLine(hole.position.x, hole.position.y, WALL_START + 8);
        state.nextWallMile = miles + 2 + Math.random() * 1.5;
    }
}

export function updateWalls({ speed, terrainScale }) {
    // Optimized wall loop - iterate backwards to safely remove items
    for (let i = walls.length - 1; i >= 0; i--) {
        const wall = walls[i];
        wall.position.z += speed;
        // Apply altitude parallax scaling to walls (multiply with original scale)
        if (wall.userData.originalScale) {
            wall.scale.set(
                wall.userData.originalScale.x * terrainScale,
                wall.userData.originalScale.y * terrainScale,
                wall.userData.originalScale.z * terrainScale
            );
        }
        // Scale Y position to keep walls properly positioned
        if (wall.userData.originalY !== undefined) {
            wall.position.y = wall.userData.originalY * terrainScale;
        }

        // Return wall to pool when it passes the player
        if (wall.position.z > 20) {
            wall.visible = false;
            wall.position.z = -1000;
            walls.splice(i, 1);
            continue;
        }

        // Only check collision when wall is close (matched to building collision zone)
        // CRITICAL FIX: Tighter collision zone to prevent ghost hits from passed walls
        if (wall.position.z > -15 && wall.position.z < 5) {
            // Must be visible to collide
            if (!wall.visible) {
                continue;
            }

            // Broad-phase culling: distance check before expensive Box3 operations
            const dx = wall.position.x - state.curX;
            const dy = wall.position.y - state.curY;
            const dz = wall.position.z - 3.5;
            const distSq = dx * dx + dy * dy + dz * dz;
            const maxCollisionDistSq = 256; // 16 units (balanced to match buildings)

            // Skip if too far away for collision
            if (distSq > maxCollisionDistSq) {
                continue;
            }

            wall.userData.box.setFromObject(wall);

            // Forgiving hitbox - shrink by 15%
            wall.userData.box.getSize(tempVec3_1);
            wall.userData.box.getCenter(tempVec3_2);
            tempVec3_1.multiplyScalar(0.85);
            wall.userData.box.setFromCenterAndSize(tempVec3_2, tempVec3_1);

            if (shipBox.intersectsBox(wall.userData.box)) {
                if (!isUntouchable()) {
                    takeHit({ x: wall.position.x, y: wall.position.y, z: wall.position.z });
                    wall.visible = false;
                    wall.position.z = -1000;
                    walls.splice(i, 1);
                    break;
                }
            }
        }
    }
}

export function updateBarrierWalls({ speed, terrainScale }) {
    // Barrier wall update and collision (Star Fox style - full coverage with gaps)
    for (let i = barrierWalls.length - 1; i >= 0; i--) {
        const barrier = barrierWalls[i];
        barrier.position.z += speed;

        // Apply altitude parallax scaling
        if (barrier.userData.originalScale) {
            barrier.scale.set(
                barrier.userData.originalScale.x * terrainScale,
                barrier.userData.originalScale.y * terrainScale,
                barrier.userData.originalScale.z * terrainScale
            );
        }
        if (barrier.userData.originalY !== undefined) {
            barrier.position.x = barrier.userData.originalX * terrainScale; // Keeps the pieces joined
            barrier.position.y = barrier.userData.originalY * terrainScale;
        }

        // Return barrier to pool when it passes the player
        if (barrier.position.z > 20) {
            barrier.visible = false;
            barrier.position.z = -1000;
            barrierWalls.splice(i, 1);
            continue;
        }

        // Collision detection when barrier is close (matched to building collision zone)
        // CRITICAL FIX: Tighter collision zone to prevent ghost hits from passed barriers
        if (barrier.position.z > -15 && barrier.position.z < 5) {
            // Must be visible to collide, and the hole outlines are just a guide
            if (!barrier.visible || barrier.userData.type === 'hole_frame') {
                continue;
            }

            setBarrierHitBox(barrier);

            if (shipBox.intersectsBox(barrier.userData.box)) {
                if (!isUntouchable()) {
                    takeHit({ x: state.curX, y: state.curY, z: barrier.position.z });
                    barrier.visible = false;
                    barrier.position.z = -1000;
                    barrierWalls.splice(i, 1);
                    break;
                }
            }
        }
    }
}
