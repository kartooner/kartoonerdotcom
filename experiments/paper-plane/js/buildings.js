// The city: building shapes, antennas, spawning, moving and hitting them.
import * as THREE from 'three';
import { state } from './state.js';
import { scene } from './scene.js';
import { shipBox } from './plane.js';
import { takeHit } from './damage.js';
import { barrierWalls, pushPastWalls } from './walls.js';
import { lanes, seededRandom, getRandomLane, wavePatterns, getWavePattern } from './waves.js';
import { DEBUG_ENABLED, debugMetrics } from './debug.js';

// Different building geometries (low-poly for performance)
export const boxGeometry = new THREE.BoxGeometry(2, 5, 2);
export const pyramidGeometry = new THREE.ConeGeometry(2, 5, 12, 4); // 12 radial segments, 4 height segments for better wireframe depth
export const cylinderGeometry = new THREE.CylinderGeometry(1.5, 1.5, 5, 8, 1); // 8 segments, low-poly

// Shared material for all building types. Kept dimmer than the plane's
// full-strength cyan wireframe so the player reads first; overlapping
// building lines add up, so this needs to sit well below the plane.
const BUILDING_OPACITY = 0.35;
const buildMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: BUILDING_OPACITY });

// InstancedMesh for each geometry type (max 20 instances each for better distribution)
const MAX_BUILDING_INSTANCES = 20;
export const boxInstancedMesh = new THREE.InstancedMesh(boxGeometry, buildMat, MAX_BUILDING_INSTANCES);
export const pyramidInstancedMesh = new THREE.InstancedMesh(pyramidGeometry, buildMat, MAX_BUILDING_INSTANCES);
export const cylinderInstancedMesh = new THREE.InstancedMesh(cylinderGeometry, buildMat, MAX_BUILDING_INSTANCES);

// Turn off frustum culling for the building meshes. three.js measures an
// InstancedMesh's bounds once, on the first render, and never again. Those
// bounds cover the starting positions far down the track, so later the
// whole mesh could be culled while its buildings were on screen. Every
// building of one shape went invisible but could still be hit. With only
// 20 instances per mesh, drawing them every frame costs next to nothing.
boxInstancedMesh.frustumCulled = false;
pyramidInstancedMesh.frustumCulled = false;
cylinderInstancedMesh.frustumCulled = false;

scene.add(boxInstancedMesh);
scene.add(pyramidInstancedMesh);
scene.add(cylinderInstancedMesh);

// Instance management - track each instance's state
export const buildings = []; // Array of building instance data
export const buildingInstances = {
    box: [],
    pyramid: [],
    cylinder: []
};

// Initialize instance pools
for (let i = 0; i < MAX_BUILDING_INSTANCES; i++) {
    buildingInstances.box.push({
        active: false,
        matrix: new THREE.Matrix4(),
        position: new THREE.Vector3(0, 0, -1000), // Start far off screen
        scale: new THREE.Vector3(1, 1, 1),
        rotation: new THREE.Euler(),
        height: 5,
        width: 1,
        originalY: 0,
        originalScale: { x: 1, y: 1, z: 1 },
        box: new THREE.Box3(),
        opacity: 1,
        nearMissCredited: false,
        geometry: 'box',
        rooftopDetail: null, // Reference to attached rooftop detail
    });
    buildingInstances.pyramid.push({
        active: false,
        matrix: new THREE.Matrix4(),
        position: new THREE.Vector3(0, 0, -1000), // Start far off screen
        scale: new THREE.Vector3(1, 1, 1),
        rotation: new THREE.Euler(),
        height: 5,
        width: 1,
        originalY: 0,
        originalScale: { x: 1, y: 1, z: 1 },
        box: new THREE.Box3(),
        opacity: 1,
        nearMissCredited: false,
        geometry: 'pyramid',
        rooftopDetail: null, // Reference to attached rooftop detail
    });
    buildingInstances.cylinder.push({
        active: false,
        matrix: new THREE.Matrix4(),
        position: new THREE.Vector3(0, 0, -1000), // Start far off screen
        scale: new THREE.Vector3(1, 1, 1),
        rotation: new THREE.Euler(),
        height: 5,
        width: 1,
        originalY: 0,
        originalScale: { x: 1, y: 1, z: 1 },
        box: new THREE.Box3(),
        opacity: 1,
        nearMissCredited: false,
        geometry: 'cylinder',
        rooftopDetail: null, // Reference to attached rooftop detail
    });
    // Also add to buildings array for compatibility
    buildings.push(buildingInstances.box[i]);
    buildings.push(buildingInstances.pyramid[i]);
    buildings.push(buildingInstances.cylinder[i]);

    // Initialize matrices to position instances off-screen
    const offScreenMatrix = new THREE.Matrix4();
    offScreenMatrix.setPosition(0, 0, -1000);
    boxInstancedMesh.setMatrixAt(i, offScreenMatrix);
    pyramidInstancedMesh.setMatrixAt(i, offScreenMatrix);
    cylinderInstancedMesh.setMatrixAt(i, offScreenMatrix);
}

// Set instance counts (how many instances to render)
boxInstancedMesh.count = MAX_BUILDING_INSTANCES;
pyramidInstancedMesh.count = MAX_BUILDING_INSTANCES;
cylinderInstancedMesh.count = MAX_BUILDING_INSTANCES;

// Mark instance matrices as needing update
boxInstancedMesh.instanceMatrix.needsUpdate = true;
pyramidInstancedMesh.instanceMatrix.needsUpdate = true;
cylinderInstancedMesh.instanceMatrix.needsUpdate = true;

// --- 6.5. BUILDING DETAILS (OPTIONS A & B) ---
// OPTION A: Rooftop antennas and structures
// OPTION B: Window grids on building faces
export const rooftopDetails = [];
const rooftopDetailPool = [];

// Create material for rooftop details (brighter cyan for visibility)
const rooftopMat = new THREE.MeshBasicMaterial({
    color: 0x00ffff,
    wireframe: true,
    transparent: true,
    opacity: 0.6
});

// Antenna geometry - thin vertical cylinder
const antennaGeometry = new THREE.CylinderGeometry(0.05, 0.05, 2, 4); // Very thin, 2 units tall

// Small rooftop structure geometry (HVAC boxes, etc)
const rooftopBoxGeometry = new THREE.BoxGeometry(0.4, 0.3, 0.4);

// Pre-create rooftop detail pool (60 total - one per building max)
for (let i = 0; i < 60; i++) {
    const detailType = Math.random();
    let detail;

    if (detailType < 0.6) {
        // 60% chance: Antenna
        detail = new THREE.Mesh(antennaGeometry, rooftopMat.clone());
        detail.userData.type = 'antenna';
    } else {
        // 40% chance: Rooftop box
        detail = new THREE.Mesh(rooftopBoxGeometry, rooftopMat.clone());
        detail.userData.type = 'rooftopBox';
    }

    detail.visible = false;
    detail.position.set(0, 0, -1000);
    detail.userData.active = false;
    detail.userData.parentBuilding = null; // Reference to building this detail belongs to

    scene.add(detail);
    rooftopDetailPool.push(detail);
}

// Function to attach rooftop detail to a building
function attachRooftopDetail(building) {
    // A recycled building can still hold its previous detail if it was
    // reused before the cleanup pass ran. Release it first, or it stays
    // visible in the world and never returns to the pool.
    if (building.rooftopDetail) {
        const old = building.rooftopDetail;
        old.visible = false;
        old.userData.active = false;
        old.userData.parentBuilding = null;
        old.position.set(0, 0, -1000);
        const idx = rooftopDetails.indexOf(old);
        if (idx > -1) rooftopDetails.splice(idx, 1);
        building.rooftopDetail = null;
    }

    // Don't add details to pyramids (they have peaked tops already)
    if (building.geometry === 'pyramid') return null;

    // 70% chance to add a rooftop detail
    if (Math.random() > 0.7) return null;

    const detail = rooftopDetailPool.find(d => !d.userData.active);
    if (!detail) return null;

    detail.userData.active = true;
    detail.userData.parentBuilding = building;
    detail.visible = true;
    rooftopDetails.push(detail);

    return detail;
}

// Function to update rooftop detail position/visibility
export function updateRooftopDetail(detail, building) {
    if (!detail || !detail.userData.active) return;

    // Position detail on top of building
    detail.position.x = building.position.x;
    detail.position.z = building.position.z;

    // Calculate top of building
    // Building position.y is the center (already includes terrainScale)
    // Building geometry is 5 units tall, so half-height is 2.5
    // Scaled half-height is: 2.5 * building.scale.y
    const buildingTop = building.position.y + (2.5 * building.scale.y);

    if (detail.userData.type === 'antenna') {
        // Antenna is 2 units tall (centered at origin, so -1 to +1)
        // Position bottom of antenna at building top
        detail.position.y = buildingTop + 1; // Center at top + 1 unit (half of 2 unit height)
        // Scale X/Z with building for width consistency, but keep Y at 1.0 for proper height
        detail.scale.set(building.scale.x, 1.0, building.scale.z);
    } else {
        // Rooftop box is 0.3 units tall (centered at origin, so -0.15 to +0.15)
        // Position bottom of box at building top
        detail.position.y = buildingTop + 0.15; // Center at top + 0.15 units (half of 0.3 unit height)
        // Scale X/Z with building for width consistency, but keep Y at 1.0 for proper height
        detail.scale.set(building.scale.x, 1.0, building.scale.z);
    }

    // Match building opacity for fade out
    if (building.opacity < 1) {
        detail.material.opacity = building.opacity * buildMat.opacity;
    } else {
        detail.material.opacity = buildMat.opacity; // Match the building
    }

    // Hide detail if building is inactive or far offscreen
    // CRITICAL: Buildings move to z=-120 when hit, cleanup immediately
    if (!building.active) {
        detail.visible = false;
        detail.userData.active = false;
        detail.userData.parentBuilding = null;
        detail.position.set(0, 0, -1000);

        // Remove from active array
        const idx = rooftopDetails.indexOf(detail);
        if (idx > -1) rooftopDetails.splice(idx, 1);
    }
}

// Building hit areas. Each one follows the shape the player sees, then
// shrinks by the same amount for every shape so near misses feel fair.
// Half-widths at scale 1, from the geometries above: box 2 wide, cylinder
// radius 1.5, cone base radius 2 narrowing to a point.
const BUILDING_HIT_FORGIVENESS = 0.8; // Hit area is 80% of the visible width
const BUILDING_HIT_TOP_MARGIN = 0.2;  // Skimming the roof doesn't count

// Fill b.box with the building's hit area. atY is the height being tested
// (the ship's underside); cones use their width there.
function setBuildingHitBox(b, atY, forgiveness = BUILDING_HIT_FORGIVENESS) {
    const bottom = b.position.y - 2.5 * b.scale.y;
    const top = b.position.y + 2.5 * b.scale.y;
    let half;
    if (b.geometry === 'pyramid') {
        const y = Math.min(Math.max(atY, bottom), top);
        half = 2 * (top - y) / (top - bottom); // 2 at the base, 0 at the tip
    } else {
        half = b.geometry === 'cylinder' ? 1.5 : 1;
    }
    const halfX = half * b.scale.x * forgiveness;
    const halfZ = half * b.scale.z * forgiveness;
    b.box.min.set(b.position.x - halfX, bottom, b.position.z - halfZ);
    b.box.max.set(b.position.x + halfX, top - BUILDING_HIT_TOP_MARGIN, b.position.z + halfZ);
}

// Reusable quaternion for matrix updates (prevents garbage collection)
const _tempQuaternion = new THREE.Quaternion();

// Helper to update instance matrix (optimized to reuse quaternion)
export function updateInstanceMatrix(instance, mesh, index) {
    _tempQuaternion.setFromEuler(instance.rotation);
    instance.matrix.compose(instance.position, _tempQuaternion, instance.scale);
    mesh.setMatrixAt(index, instance.matrix);

    // Set flag based on mesh type (batch updates per frame)
    if (mesh === boxInstancedMesh) boxMatricesNeedUpdate = true;
    else if (mesh === pyramidInstancedMesh) pyramidMatricesNeedUpdate = true;
    else if (mesh === cylinderInstancedMesh) cylinderMatricesNeedUpdate = true;
}

// Flags to track if matrices need updating this frame
let boxMatricesNeedUpdate = false;
let pyramidMatricesNeedUpdate = false;
let cylinderMatricesNeedUpdate = false;

// Helper to get available instance of specific type
export function getAvailableInstance(type) {
    const instances = buildingInstances[type];
    for (let i = 0; i < instances.length; i++) {
        if (!instances[i].active) {
            return { instance: instances[i], index: i };
        }
    }
    return null;
}

// Helper to create building data (returns type and properties)
function createBuildingData() {
    const buildingType = Math.random();
    const heightVariation = Math.random();
    let type, height;

    // Determine building type (shape)
    if (buildingType < 0.3) {
        type = 'box';
    } else if (buildingType < 0.65) {
        type = 'pyramid';
    } else {
        type = 'cylinder';
    }

    // DRAMATIC HEIGHT VARIETY - creates visual rhythm and gameplay variety
    if (heightVariation < 0.15) {
        // Very Short (15%) - easy to fly over
        height = Math.random() * 2 + 2; // 2-4 units
    } else if (heightVariation < 0.45) {
        // Short-Medium (30%) - standard obstacles
        height = Math.random() * 3 + 5; // 5-8 units
    } else if (heightVariation < 0.75) {
        // Medium-Tall (30%) - requires attention
        height = Math.random() * 4 + 9; // 9-13 units
    } else if (heightVariation < 0.95) {
        // Very Tall (20%) - dramatic landmarks
        height = Math.random() * 4 + 14; // 14-18 units
    } else {
        // Extreme Tall (5%) - skyscrapers!
        height = Math.random() * 6 + 18; // 18-24 units
    }

    return { type, height };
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

// Initialize with some buildings - spawn across different types
for(let i=0; i<15; i++) {
    const buildingData = createBuildingData();
    const available = getAvailableInstance(buildingData.type);

    if (!available) continue; // Skip if no instance available

    const instance = available.instance;
    const index = available.index;

    // Use lane-based positioning with separation checking
    let lanePosition;
    let validPosition = false;
    const zPos = -250 - (i*50); // Spawn further ahead for better visibility
    const buildingWidth = 1;

    // Try up to 8 times to find valid position
    for (let attempt = 0; attempt < 8; attempt++) {
        lanePosition = getRandomLane();
        if (hasMinimumSeparation(lanePosition, zPos, buildingWidth, instance)) {
            validPosition = true;
            break;
        }
    }

    // Skip spawn if no valid position found
    if (!validPosition) {
        continue;
    }

    // Set instance properties
    instance.active = true;
    instance.height = buildingData.height;
    instance.width = buildingWidth;

    // Random scale for variety
    const scaleX = Math.random() * 0.8 + 0.6;
    const scaleY = buildingData.height / 5;
    const scaleZ = Math.random() * 0.8 + 0.6;
    instance.scale.set(scaleX, scaleY, scaleZ);
    instance.originalScale = { x: scaleX, y: scaleY, z: scaleZ };

    // All geometries are centered (including cones), so position at height/2 for ground level
    const baseY = buildingData.height / 2;
    instance.position.set(lanePosition, baseY, zPos);
    instance.originalY = baseY;
    instance.opacity = 1;
    instance.nearMissCredited = false;

    // Update instance matrix
    const mesh = buildingData.type === 'box' ? boxInstancedMesh :
                 buildingData.type === 'pyramid' ? pyramidInstancedMesh :
                 cylinderInstancedMesh;
    updateInstanceMatrix(instance, mesh, index);
}
const nearMissDistance = 2.5; // How close counts as "near miss"
const nearMissDistSq = nearMissDistance * nearMissDistance; // Pre-calculate for performance

// Phases where no new buildings appear
const BUILDING_FREE_PHASES = ['rings', 'rings_and_coins', 'coins', 'breather_before_rings', 'breather_after_rings', 'walls'];
const GAUNTLET_PATTERNS = ['cluster_dense', 'cluster_scattered', 'cluster_center', 'quad_simultaneous', 'wall', 'procedural', 'triple_simultaneous', 'double_wide', 'wide_sandwich'];

// One step of the city: fill the view, move every building, then send the changes to the GPU
export function updateBuildings(frame) {
    fillViewWithBuildings(frame);
    buildings.forEach(b => updateBuilding(b, frame));
    flushBuildingMatrices();
}

const meshFor = (type) => type === 'box' ? boxInstancedMesh :
    type === 'pyramid' ? pyramidInstancedMesh : cylinderInstancedMesh;

function syncBuilding(b) {
    updateInstanceMatrix(b, meshFor(b.geometry), buildingInstances[b.geometry].indexOf(b));
}

function dropRooftop(b) {
    if (!b.rooftopDetail) return;
    b.rooftopDetail.visible = false;
    b.rooftopDetail.userData.active = false;
    b.rooftopDetail.position.set(0, 0, -1000);
    b.rooftopDetail = null;
}

// Scaled to zero and parked far back, ready to be used again
function retireBuilding(b, z = -500) {
    b.active = false;
    b.position.z = z;
    b.scale.set(0, 0, 0);
    b.originalScale = null; // So the altitude scaling can't bring it back
    syncBuilding(b);
    dropRooftop(b);
}

// When few buildings are left (the start of a run, or after a calm stretch), spawn a whole view of them
function fillViewWithBuildings({ timestamp, miles, levelDifficulty }) {
    const canSpawn = state.currentPhase === 'buildings' || state.currentPhase === 'mixed';
    const settledIn = timestamp - state.gameStartTime > 2000; // Two free seconds at the start
    if (!canSpawn || state.bossActive || !settledIn) return;

    let activeCount = 0;
    for (let i = 0; i < buildings.length; i++) {
        if (buildings[i].active) activeCount++;
    }
    if (activeCount >= (state.assistedMode ? 6 : 10)) return;

    let pushedBack = 0; // Rows skip over the clear space around a wall
    for (let waveNum = 0; waveNum < 8; waveNum++) {
        const positions = wavePatterns[getWavePattern(levelDifficulty)].getPositions(Math.floor(miles));
        const wantedZ = -120 - (waveNum * 35) - pushedBack;
        const baseZ = pushPastWalls(wantedZ);
        pushedBack += wantedZ - baseZ;

        for (const position of positions) {
            const type = position.type || 'box';
            const available = getAvailableInstance(type);
            if (!available) continue;

            const b = available.instance;
            const height = Math.random() * 6 + 5; // 5-11 units, like createBuildingData
            const scaleY = height / 5; // Base geometry is 5 units
            b.active = true;
            b.position.set(lanes[position.lane], height / 2, baseZ + (position.offset || 0));
            b.scale.set(0.8, scaleY, 0.8);
            b.originalScale = { x: 0.8, y: scaleY, z: 0.8 };
            b.originalY = height / 2;
            b.opacity = 1;
            b.nearMissCredited = false;
            b.width = position.width || 1;
            b.height = height;
            b.geometry = type;
            syncBuilding(b);
            b.rooftopDetail = attachRooftopDetail(b);
        }
    }
}

function updateBuilding(b, frame) {
    if (!b.active) {
        // Otherwise its antenna would be left hanging in the air
        if (b.rooftopDetail) {
            updateRooftopDetail(b.rooftopDetail, b);
            b.rooftopDetail = null;
        }
        return;
    }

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

    if (b.position.z > 30) {
        retireBuilding(b);
        b.opacity = 0;
        return;
    }
    // Passed the camera: send it back out as part of the next wave
    if (b.position.z > 20 && !recycleBuilding(b, frame)) return;

    checkBuildingHit(b);
}

function moveBuilding(b, { speed, terrainScale }) {
    b.position.z += speed;
    // Scale with altitude, and keep it standing on the ground
    if (b.originalScale) {
        b.scale.set(
            b.originalScale.x * terrainScale,
            b.originalScale.y * terrainScale,
            b.originalScale.z * terrainScale
        );
    }
    if (b.originalY !== undefined) b.position.y = b.originalY * terrainScale;
    syncBuilding(b);
    if (b.rooftopDetail) updateRooftopDetail(b.rooftopDetail, b);

    // Fade between z 10 and 20, as it passes the camera
    b.opacity = 1 - Math.max(0, Math.min((b.position.z - 10) / 10, 1));
}

// Returns true when this same building is back in play
function recycleBuilding(b, frame) {
    const canSpawn = state.currentPhase === 'buildings' || state.currentPhase === 'mixed' || state.currentPhase === 'boss_gauntlet';
    const boosting = state.speedBoostActive || state.nearMissBoost > 0 || state.ringBoost > 0; // New waves mid-boost would be unfair
    const waveDone = currentWave === null || waveProgress >= currentWave.buildings;
    if (!state.bossActive && canSpawn && !boosting && waveDone) startNextWave(frame);

    if (!currentWavePositions || currentWavePositions.length === 0 || currentWave.buildings === 0) {
        retireBuilding(b, -400);
        return false;
    }

    const position = currentWavePositions[waveProgress % currentWavePositions.length];
    const data = position.type ? { type: position.type, height: Math.random() * 6 + 5 } : createBuildingData();

    if (data.type === b.geometry) return placeFromWave(b, position, data, frame);

    // Another shape is needed, so a building of that shape takes its place
    b.active = false;
    syncBuilding(b);
    const available = getAvailableInstance(data.type);
    if (available) placeFromWave(available.instance, position, data, frame);
    return false;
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

// Puts a building at its spot in the wave. Returns false when there's no room for it.
function placeFromWave(b, position, data, { terrainScale }) {
    b.active = true;
    b.height = data.height;
    b.width = position.width || 1;

    const baseScale = seededRandom() * 0.4 + 0.6;
    const scaleX = b.width > 1 ? baseScale * 2.2 : baseScale; // Wide ones span two lanes
    const scaleY = data.height / 5;
    const scaleZ = seededRandom() * 0.8 + 0.6;
    b.scale.set(scaleX, scaleY, scaleZ);
    b.originalScale = { x: scaleX, y: scaleY, z: scaleZ };

    const wantedZ = nextWaveDistance + position.offset;
    const x = findFreeLane(b, position.lane, wantedZ);
    waveProgress++;
    if (x === null) {
        b.position.z = -500;
        b.active = false;
        syncBuilding(b);
        return false;
    }

    b.originalY = data.height / 2; // Shapes are centered, so half the height stands on the ground
    b.position.set(x, b.originalY * terrainScale, spaceOutInLane(b, x, wantedZ));
    b.opacity = 1;
    b.nearMissCredited = false;
    syncBuilding(b);
    return true;
}

// Its own lane first, then up to seven random ones
function findFreeLane(b, lane, z) {
    for (let attempt = 0; attempt < 8; attempt++) {
        const x = lanes[attempt === 0 ? lane : Math.floor(seededRandom() * lanes.length)];
        if (hasMinimumSeparation(x, z, b.width, b)) return x;
    }
    return null;
}

// Moves the spot back until nothing in the same lane is closer than 15 units
function spaceOutInLane(b, x, z) {
    const laneSpacing = 4, minGap = 15;
    const right = x + (b.width - 1) * laneSpacing;
    for (const other of buildings) {
        if (other === b || !other.active) continue;
        const otherRight = other.position.x + ((other.width || 1) - 1) * laneSpacing;
        const overlaps = right >= other.position.x - 0.5 && x <= otherRight + 0.5;
        if (overlaps && Math.abs(other.position.z - z) < minGap) z = other.position.z - minGap;
    }
    return z;
}

function checkBuildingHit(b) {
    // Only solid, fully visible buildings right around the plane (which sits at z 3.5)
    if (!b.originalScale || b.opacity < 1 || b.scale.x < 0.01 || b.scale.y < 0.01 || b.scale.z < 0.01) return;
    if (b.position.z > 10 || b.position.z < -15) return;
    const dx = b.position.x - state.curX;
    const dy = b.position.y - state.curY;
    const dz = b.position.z - 3.5;
    if (dx * dx + dy * dy + dz * dz > 256) return; // More than 16 units away

    setBuildingHitBox(b, shipBox.min.y);
    if (DEBUG_ENABLED) debugMetrics.performance.collisionChecks++;

    if (!shipBox.intersectsBox(b.box)) {
        // A near miss gives a short speed boost, once per building
        if (!b.nearMissCredited && Math.abs(dz) < 3 && dx * dx + dy * dy < nearMissDistSq) {
            state.nearMissBoost = Math.max(state.nearMissBoost, 0.3);
            b.nearMissCredited = true;
        }
        return;
    }
    if (state.gracePeriodActive) return;

    takeHit({ x: b.position.x, y: b.position.y, z: b.position.z, building: b });
    b.position.z = -120;
    b.active = false;
    syncBuilding(b);
    dropRooftop(b);
}

// Sends all the moved buildings to the GPU once per frame
function flushBuildingMatrices() {
    if (boxMatricesNeedUpdate) {
        boxInstancedMesh.instanceMatrix.needsUpdate = true;
        boxMatricesNeedUpdate = false;
    }
    if (pyramidMatricesNeedUpdate) {
        pyramidInstancedMesh.instanceMatrix.needsUpdate = true;
        pyramidMatricesNeedUpdate = false;
    }
    if (cylinderMatricesNeedUpdate) {
        cylinderInstancedMesh.instanceMatrix.needsUpdate = true;
        cylinderMatricesNeedUpdate = false;
    }
}
