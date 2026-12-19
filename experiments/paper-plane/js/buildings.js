// The city: spawning, moving and hitting buildings. What they look like is in buildingshapes.js.
import * as THREE from 'three';
import { state } from './state.js';
import { scene } from './scene.js';
import { shipBox } from './plane.js';
import { takeHit, isUntouchable } from './damage.js';
import { barrierWalls, pushPastWalls } from './walls.js';
import { areCoinsAt } from './pickups.js';
import { isNearArch } from './arches.js';
import { SHAPES, pickShape } from './buildingshapes.js';
import { addRooftop, dropRooftop, moveRooftop } from './rooftops.js';
import { lanes, seededRandom, getRandomLane, wavePatterns, getWavePattern } from './waves.js';
import { DEBUG_ENABLED, debugMetrics } from './debug.js';

// Shared by every building. Kept dimmer than the plane's full-strength wireframe so the
// player reads first; overlapping building lines add up, so this sits well below the plane.
const buildMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.35 });
// Squat ones sit among the ground lines, so they get brighter lines and dark walls. Arches are bright too
const brightMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.55 });
const wallMat = new THREE.MeshBasicMaterial({ color: 0x000808 });

// Each shape is drawn in one go (an InstancedMesh), with room for this many at once
const PER_SHAPE = 14;
export const buildings = [];
const tempMatrix = new THREE.Matrix4();
const meshes = {};
for (const [type, shape] of Object.entries(SHAPES)) {
    const mesh = new THREE.InstancedMesh(shape.geometry, shape.bright ? brightMat : buildMat, shape.most || PER_SHAPE);
    // three.js measures an InstancedMesh once, where its buildings start out, and would then
    // hide all of them whenever that spot is off screen. They could still be hit.
    mesh.frustumCulled = false;
    scene.add(mesh);
    meshes[type] = mesh;
    if (shape.walls) {
        const wallMesh = new THREE.InstancedMesh(shape.walls, wallMat, shape.most || PER_SHAPE);
        wallMesh.instanceMatrix = mesh.instanceMatrix; // Always stands where the lines stand
        wallMesh.frustumCulled = false;
        scene.add(wallMesh);
    }
    for (let index = 0; index < (shape.most || PER_SHAPE); index++) {
        const b = {
            type, shape, index,
            active: false,
            position: new THREE.Vector3(0, 0, -1000),
            scale: new THREE.Vector3(0, 0, 0),
            originalScale: null, // Before the altitude scaling
            originalY: 0,
            height: 0,
            width: 1, // In lanes
            box: new THREE.Box3(),
            opacity: 1,
            nearMissCredited: false,
            rooftopDetail: null
        };
        buildings.push(b);
        syncBuilding(b);
    }
}

// Sends a building's place and size to its mesh
function syncBuilding(b) {
    tempMatrix.makeScale(b.scale.x, b.scale.y, b.scale.z).setPosition(b.position);
    meshes[b.type].setMatrixAt(b.index, tempMatrix);
    meshes[b.type].instanceMatrix.needsUpdate = true;
}

export const findFree = type => buildings.find(b => b.type === type && !b.active) || null;

// Scaled to zero and parked far back, ready to be used again
function retireBuilding(b) {
    b.active = false;
    b.position.z = -1000;
    b.scale.set(0, 0, 0);
    b.originalScale = null; // So the altitude scaling can't bring it back
    syncBuilding(b);
    dropRooftop(b);
}

/** Takes buildings away: all of them, or only those the test says yes to. */
export function clearBuildings(test = () => true) {
    buildings.forEach(b => {
        if (b.active && test(b)) retireBuilding(b);
    });
}

/** For the start of a calm stretch: only what's still hidden in the fog, so nothing vanishes in view. */
export const clearFarBuildings = () => clearBuildings(b => b.position.z < -120);

// Stands a building on the ground
export function standBuilding(b, { x, z, height, scaleX, scaleZ, width = 1, terrainScale = 1 }) {
    const scaleY = height / 5; // Shapes are drawn 5 tall
    b.active = true;
    b.height = height;
    b.width = width;
    b.originalScale = { x: scaleX, y: scaleY, z: scaleZ };
    b.originalY = height / 2; // and centered, so half of it goes below its middle
    b.scale.set(scaleX, scaleY, scaleZ).multiplyScalar(terrainScale);
    b.position.set(x, b.originalY * terrainScale, z);
    b.opacity = 1;
    b.nearMissCredited = false;
    syncBuilding(b);
    addRooftop(b);
}

// Buildings keep clear of coins, and leave room to line up with an arch and fly out of it
const isSpotTaken = (x, z, width) => areCoinsAt(x, z, width) || isNearArch(x, z, width);

const between = ([low, high], random) => low + random() * (high - low);

// How big this one turns out
function sizeFor(type, width, random) {
    const { height, girth } = SHAPES[type];
    const baseScale = between(girth, random);
    return {
        width,
        height: between(height, random),
        scaleX: width > 1 ? baseScale * 2.2 : baseScale, // Wide ones span two lanes
        scaleZ: between(girth, random)
    };
}

/** A tower right in your lane, for when you sit still too long. */
export function spawnTowerInLane(lane) {
    const b = findFree('box');
    if (b && !isSpotTaken(lanes[lane], -200, 1)) standBuilding(b, { x: lanes[lane], z: -200, height: 10, scaleX: 1, scaleZ: 1 });
}

// Fill b.box with the hit area of one part of a building. It follows the shape you see, then
// shrinks by the same amount everywhere so near misses feel fair. atY is the height being
// tested (the ship's underside); parts that narrow use their width there.
const HIT_FORGIVENESS = 0.8; // 80% of the visible width
const HIT_TOP_MARGIN = 0.2;  // Skimming the roof doesn't count
function setHitBox(b, part, atY) {
    const ground = b.position.y - 2.5 * b.scale.y;
    const bottom = ground + part.bottom * b.scale.y;
    const top = ground + part.top * b.scale.y;
    const climb = (Math.min(Math.max(atY, bottom), top) - bottom) / (top - bottom);
    const narrowing = 1 + (part.topHalf / part.half - 1) * climb;
    const halfX = part.half * narrowing * b.scale.x * HIT_FORGIVENESS;
    const halfZ = part.halfZ * narrowing * b.scale.z * HIT_FORGIVENESS;
    const x = b.position.x + part.x * b.scale.x;
    b.box.min.set(x - halfX, bottom, b.position.z - halfZ);
    b.box.max.set(x + halfX, top - HIT_TOP_MARGIN, b.position.z + halfZ);
}

// Check if building position has minimum X separation from other buildings
function hasMinimumSeparation(xPos, zPos, buildingWidth, excludeBuilding = null) {
    const minXSeparation = 3; // Minimum horizontal distance between building edges
    const laneSpacing = 4;

    for (let i = 0; i < buildings.length; i++) {
        const other = buildings[i];
        if (other === excludeBuilding || !other.active) continue;

        // Calculate building bounds accounting for scale and width
        const otherWidth = other.width || 1;
        const otherScaleX = other.scale.x;
        const thisScaleX = buildingWidth * 1.5; // Approximate scale (will be set properly later)

        // Calculate X extents (accounting for geometry size and scale)
        const thisHalfWidth = (buildingWidth * laneSpacing / 2) + (thisScaleX * 1);
        const otherHalfWidth = (otherWidth * laneSpacing / 2) + (otherScaleX * 1);

        const thisMinX = xPos - thisHalfWidth;
        const thisMaxX = xPos + thisHalfWidth;
        const otherMinX = other.position.x - otherHalfWidth;
        const otherMaxX = other.position.x + otherHalfWidth;

        // Check if X ranges overlap or are too close
        const xOverlap = thisMaxX + minXSeparation > otherMinX && thisMinX - minXSeparation < otherMaxX;

        // Only check separation if Z positions are close (within spawn proximity)
        const zDist = Math.abs(other.position.z - zPos);
        if (xOverlap && zDist < 50) {
            return false;
        }
    }
    return true;
}

// Wave tracking
let currentWave = null;
let currentWavePositions = null; // Cache wave positions
let waveProgress = 0;
let nextWaveDistance = -200;

// A few to look at behind the start screen
for (let i = 0; i < 15; i++) {
    const type = pickShape(Math.random);
    const b = findFree(type);
    const z = -250 - (i * 50);
    if (!b) continue;
    for (let attempt = 0; attempt < 8; attempt++) {
        const x = getRandomLane();
        if (!hasMinimumSeparation(x, z, 1, b)) continue;
        standBuilding(b, { x, z, ...sizeFor(type, 1, Math.random) });
        break;
    }
}

const nearMissDistance = 2.5; // How close counts as "near miss"
const nearMissDistSq = nearMissDistance * nearMissDistance; // Pre-calculate for performance

const FULL_VIEW = 24; // Most buildings a fresh view starts with

// Phases where no new buildings appear
const BUILDING_FREE_PHASES = ['wallrun', 'rings', 'rings_and_coins', 'coins', 'bonus', 'breather', 'breather_before_rings', 'breather_after_rings', 'walls'];
const GAUNTLET_PATTERNS = ['cluster_dense', 'cluster_scattered', 'cluster_center', 'quad_simultaneous', 'wall', 'procedural', 'triple_simultaneous', 'double_wide', 'wide_sandwich'];

// One step of the city: fill the view, then move every building
export function updateBuildings(frame) {
    fillViewWithBuildings(frame);
    buildings.forEach(b => updateBuilding(b, frame));
}

// When few buildings are left (the start of a run, or after a calm stretch), spawn a whole view of them
function fillViewWithBuildings({ timestamp, miles, levelDifficulty }) {
    const canSpawn = state.currentPhase === 'buildings' || state.currentPhase === 'mixed';
    const settledIn = timestamp - state.gameStartTime > 2000; // Two free seconds at the start
    if (!canSpawn || state.bossActive || !settledIn) return;

    let standing = buildings.filter(b => b.active).length;
    if (standing >= (state.assistedMode ? 6 : 10)) return;

    let pushedBack = 0; // Rows skip over the clear space around a wall
    for (let waveNum = 0; waveNum < 8; waveNum++) {
        const positions = wavePatterns[getWavePattern(levelDifficulty)].getPositions(Math.floor(miles));
        const wantedZ = -120 - (waveNum * 35) - pushedBack;
        const baseZ = pushPastWalls(wantedZ);
        pushedBack += wantedZ - baseZ;

        for (const position of positions) {
            const x = lanes[position.lane];
            const z = baseZ + (position.offset || 0);
            const width = position.width || 1;
            if (standing >= FULL_VIEW || isSpotTaken(x, z, width)) continue;
            const type = position.type || pickShape(seededRandom, { wide: width > 1 });
            const b = findFree(type);
            if (!b) continue;
            standBuilding(b, { x, z, ...sizeFor(type, width, seededRandom) });
            standing++;
        }
    }
}

function updateBuilding(b, frame) {
    if (!b.active) return;

    // Keep the space around walls clear. Walls appear past the fog, so nothing vanishes in view.
    if (barrierWalls.length && b.position.z < 0 && pushPastWalls(b.position.z) !== b.position.z) {
        retireBuilding(b);
        return;
    }

    // In the calm phases, buildings too far off to see go away; the rest pass by naturally
    if (BUILDING_FREE_PHASES.includes(state.currentPhase) && b.position.z < -150) {
        retireBuilding(b);
        return;
    }

    moveBuilding(b, frame);

    // Passed the camera: the next wave can use it
    if (b.position.z > 20) recycleBuilding(b, frame);
    else checkBuildingHit(b);
}

function moveBuilding(b, { speed, terrainScale }) {
    b.position.z += speed;
    // Scale with altitude, and keep it standing on the ground
    b.scale.copy(b.originalScale).multiplyScalar(terrainScale);
    b.position.y = b.originalY * terrainScale;
    // Fade between z 10 and 20, as it passes the camera
    b.opacity = 1 - Math.max(0, Math.min((b.position.z - 10) / 10, 1));
    syncBuilding(b);
    moveRooftop(b);
}

// Its job is done, and the next one in the wave takes over, usually as another shape
function recycleBuilding(b, frame) {
    retireBuilding(b);
    const canSpawn = state.currentPhase === 'buildings' || state.currentPhase === 'mixed' || state.currentPhase === 'boss_gauntlet';
    const boosting = state.speedBoostActive || state.nearMissBoost > 0 || state.ringBoost > 0; // New waves mid-boost would be unfair
    const waveDone = currentWave === null || waveProgress >= currentWave.buildings;
    if (!state.bossActive && canSpawn && !boosting && waveDone) startNextWave(frame);
    // A wave left over from the last stretch of buildings stops here, so none land in a rooftop or wall run
    if (!canSpawn) return;
    if (!currentWavePositions || currentWavePositions.length === 0 || currentWave.buildings === 0) return;

    const position = currentWavePositions[waveProgress % currentWavePositions.length];
    const type = position.type || pickShape(seededRandom, { wide: position.width > 1 });
    const next = findFree(type);
    if (next) placeFromWave(next, position, frame);
}

function startNextWave({ miles, levelDifficulty, inWarmup }) {
    let patternName;
    if (state.antiCampingActive) {
        // You've been sitting in one lane: this one comes right at you
        patternName = 'antiCamping';
        state.antiCampingActive = false;
        state.timeInSameLane = 0;
    } else if (state.currentPhase === 'boss_gauntlet') {
        patternName = GAUNTLET_PATTERNS[Math.floor(seededRandom() * GAUNTLET_PATTERNS.length)];
    } else {
        patternName = getWavePattern(levelDifficulty);
    }
    currentWave = wavePatterns[patternName];
    currentWavePositions = currentWave.getPositions(Math.floor(miles));
    waveProgress = 0;

    // Space between waves: tight early on so the start isn't empty, wider once things are fast
    const gap = state.currentPhase === 'boss_gauntlet' ? 8 : miles < 10 ? 6 : miles < 20 ? 8 : miles < 50 ? 14 : 20;
    const easing = (1 / state.difficultyScalar) * (inWarmup ? 1.1 : 1.0);
    nextWaveDistance = pushPastWalls(-150 - (gap * easing));
}

// Puts a building at its spot in the wave, if there's room for it
function placeFromWave(b, position, { terrainScale }) {
    const width = position.width || 1;
    const wantedZ = nextWaveDistance + position.offset;
    const x = findFreeLane(b, position.lane, wantedZ, width);
    waveProgress++;
    if (x === null) return;
    const z = spaceOutInLane(b, x, wantedZ, width);
    if (isSpotTaken(x, z, width)) return;
    standBuilding(b, { x, z, terrainScale, ...sizeFor(b.type, width, seededRandom) });
}

// Its own lane first, then up to seven random ones
function findFreeLane(b, lane, z, width) {
    for (let attempt = 0; attempt < 8; attempt++) {
        const x = lanes[attempt === 0 ? lane : Math.floor(seededRandom() * lanes.length)];
        if (hasMinimumSeparation(x, z, width, b) && !isSpotTaken(x, z, width)) return x;
    }
    return null;
}

// Moves the spot back until nothing in the same lane is closer than 15 units
function spaceOutInLane(b, x, z, width) {
    const laneSpacing = 4, minGap = 15;
    const right = x + (width - 1) * laneSpacing;
    for (const other of buildings) {
        if (other === b || !other.active) continue;
        const otherRight = other.position.x + ((other.width || 1) - 1) * laneSpacing;
        const overlaps = right >= other.position.x - 0.5 && x <= otherRight + 0.5;
        if (overlaps && Math.abs(other.position.z - z) < minGap) z = other.position.z - minGap;
    }
    return z;
}

function checkBuildingHit(b) {
    // Only fully visible buildings right around the plane (which sits at z 3.5)
    if (b.opacity < 1 || b.position.z < -15) return;
    const dx = b.position.x - state.curX;
    const dy = b.position.y - state.curY;
    const dz = b.position.z - 3.5;
    if (Math.abs(dx) > 8) return;
    if (DEBUG_ENABLED) debugMetrics.performance.collisionChecks++;

    const isHit = b.shape.hits.some(part => {
        setHitBox(b, part, shipBox.min.y);
        return shipBox.intersectsBox(b.box);
    });
    if (!isHit) {
        // A near miss gives a short speed boost, once per building. Passing over a squat one
        // only counts if you skim the roof.
        const isClose = b.shape.squat
            ? Math.abs(dx) < 1.5 && shipBox.min.y - (b.position.y + 2.5 * b.scale.y) < 0.4
            : dx * dx + dy * dy < nearMissDistSq;
        if (!b.nearMissCredited && Math.abs(dz) < 3 && isClose) {
            state.nearMissBoost = Math.max(state.nearMissBoost, 0.3);
            b.nearMissCredited = true;
        }
        return;
    }
    if (isUntouchable()) return;

    takeHit({ x: b.position.x, y: b.position.y, z: b.position.z, building: b });
    retireBuilding(b);
}
