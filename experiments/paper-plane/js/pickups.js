// Rings, coins, shields and wind gusts.
import * as THREE from 'three';
import { state } from './state.js';
import { scene, camera } from './scene.js';
import { music } from './sound.js';
import { spawnCoinSparkles } from './effects.js';
import { difficultyMetrics } from './difficulty.js';
import { walls, barrierWalls } from './walls.js';
import { buildings } from './buildings.js';
import { isMagnetOn, coinMagnetRadius, chargeShield } from './upgrades.js';
import { earnCoins, earnRing } from './wallet.js';

// --- 6. BONUS RINGS (RARE) - OBJECT POOLING ---
export const rings = [];
const ringPool = []; // Pre-created rings for reuse
// Simplified ring geometry for better performance
export const ringGeometry = new THREE.TorusGeometry(3, 0.3, 6, 12);
export const ringMat = new THREE.MeshBasicMaterial({
    color: 0x00ff00,
    wireframe: true,
    transparent: true,
    opacity: 0.6
});
export const fuchsiaRingMat = new THREE.MeshBasicMaterial({
    color: 0xff00ff,
    wireframe: true,
    transparent: true,
    opacity: 0.7
});

const caughtRingMat = new THREE.MeshBasicMaterial({ color: 0xffff00, wireframe: true, transparent: true, opacity: 0.8 });

// Pre-create ring pool (6 rings - enough for 2 sets of 3)
for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(ringGeometry, ringMat);
    ring.rotation.x = 0;
    ring.rotation.y = 0;
    ring.userData.collected = false;
    ring.userData.originalScale = { x: 1, y: 1, z: 1 }; // Store for parallax
    ring.visible = false;
    ring.position.z = -1000; // Off screen
    scene.add(ring);
    ringPool.push(ring);
}

// Get ring from pool instead of creating new one
export function getRingFromPool() {
    const ring = ringPool.find(r => !r.visible);
    if (ring) {
        ring.visible = true;
        ring.userData.collected = false;
        ring.userData.collectTime = 0;
        ring.userData.missTracked = false; // Reset for difficulty tracking
        return ring;
    }
    return null;
}

// --- SHIELD PICKUPS (GREEN CAPSULES) ---
export const shieldPickups = [];
const shieldPickupPool = [];
const capsuleGeometry = new THREE.CapsuleGeometry(0.5, 1.5, 4, 8);
const capsuleMat = new THREE.MeshBasicMaterial({
    color: 0x00ff00,
    wireframe: true,
    transparent: true,
    opacity: 0.7
});

// Pre-create shield pickup pool (3 pickups)
for (let i = 0; i < 3; i++) {
    const pickup = new THREE.Mesh(capsuleGeometry, capsuleMat);
    pickup.scale.set(2, 2, 2); // Make shields 2x larger for better visibility
    pickup.userData.originalScale = { x: 2, y: 2, z: 2 }; // Store for parallax
    pickup.userData.collected = false;
    pickup.visible = false;
    pickup.position.z = -1000;
    scene.add(pickup);
    shieldPickupPool.push(pickup);
}

// Get shield pickup from pool
function getShieldPickupFromPool() {
    const pickup = shieldPickupPool.find(p => !p.visible);
    if (pickup) {
        pickup.visible = true;
        pickup.userData.collected = false;
        return pickup;
    }
    return null;
}

// --- WIND GUSTS (SPEED BOOSTS) ---
export const windGusts = [];
const windGustPool = [];

// Create wind gust visual - @ symbol / snail shell spiral pattern
function createWindGustGeometry() {
    const group = new THREE.Group();
    const gustColor = 0xbbbbbb; // Off-grey

    // Create 3 staggered circular lines (@ symbol / snail shell pattern)
    for (let i = 0; i < 3; i++) {
        const radius = 2.0 + (i * 0.4);
        const ringGeom = new THREE.TorusGeometry(radius, 0.12, 4, 20);
        const ringMat = new THREE.MeshBasicMaterial({
            color: gustColor,
            wireframe: true,
            transparent: true,
            opacity: 0.65 - (i * 0.1)
        });
        const ring = new THREE.Mesh(ringGeom, ringMat);
        // Offset each ring slightly to create spiral/@ effect
        ring.position.z = i * 0.3;
        ring.userData.rotationOffset = i * 0.3;
        group.add(ring);
    }

    group.userData.animationTime = 0;
    return group;
}

// Pre-create wind gust pool (5 gusts - needed for bonus phases with 2-3 gusts)
for (let i = 0; i < 5; i++) {
    const gust = createWindGustGeometry();
    gust.userData.collected = false;
    gust.userData.originalScale = { x: 1, y: 1, z: 1 };
    gust.visible = false;
    gust.position.z = -1000;
    scene.add(gust);
    windGustPool.push(gust);
}

// Get wind gust from pool
export function getWindGustFromPool() {
    const gust = windGustPool.find(g => !g.visible);
    if (gust) {
        gust.visible = true;
        gust.userData.collected = false;
        gust.userData.collectTime = 0;
        return gust;
    }
    return null;
}

// Spawn shield pickup if conditions are met
export function trySpawnShieldPickup({ miles }) {
    // Once you've bought a shield, a capsule turns up every so often after it runs out
    if (state.hasShield && state.shieldSeconds <= 0 && miles >= state.nextCapsuleMile && shieldPickups.length === 0 && !state.bossActive) {
        state.nextCapsuleMile = miles + 8 + Math.random() * 4; // Missed it? There'll be another
        const pickup = getShieldPickupFromPool();
        if (pickup) {
            pickup.position.set(
                (Math.random() - 0.5) * 10,
                Math.random() * 3 + 2,
                -220 // Further ahead for better visibility
            );
            shieldPickups.push(pickup);
        }
    }
}

// --- 6.5. COINS (COLLECTIBLES) - OBJECT POOLING ---
export const coins = [];
const coinPool = []; // Pre-created coins for reuse
// Spinning yellow coins that face the camera
const coinGeometry = new THREE.CylinderGeometry(0.5, 0.5, 0.1, 8); // Thin cylinder (slightly 3D)
const coinMat = new THREE.MeshBasicMaterial({
    color: 0xffff00,
    wireframe: true,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide
});

// Pre-create reusable rotation objects to prevent garbage collection hitching
const coinXRotQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
const coinSpinQuat = new THREE.Quaternion();
const coinLookAtQuat = new THREE.Quaternion();
const coinZAxis = new THREE.Vector3(0, 0, 1);

// Pre-create coin pool (enough for a coins phase plus a few lines of coins)
for (let i = 0; i < 50; i++) {
    const coin = new THREE.Mesh(coinGeometry, coinMat.clone());
    coin.userData.collected = false;
    coin.userData.spinSpeed = 0.05; // Rotation speed
    coin.userData.spinAngle = 0; // Track total spin rotation
    coin.userData.originalScale = { x: 1, y: 1, z: 1 }; // Store for parallax
    coin.visible = false;
    coin.position.z = -1000; // Off screen
    scene.add(coin);
    coinPool.push(coin);
}

// Get coin from pool instead of creating new one
export function getCoinFromPool() {
    const coin = coinPool.find(c => !c.visible);
    if (coin) {
        coin.visible = true;
        coin.userData.collected = false;
        return coin;
    }
    return null;
}

// --- SPATIAL OVERLAP PREVENTION ---
// Universal function to check if a position is clear of all other game objects
// Prevents "monster spawns" where multiple objects overlap (rings + buildings + coins + wind)
export function isPositionClear(x, y, z, minDistance = 6) {
    // Check against buildings
    for (const building of buildings) {
        if (!building.active) continue;
        // Measured from the nearest part of it. Tall ones used to count from their middle,
        // so things could end up inside them near the ground.
        const reach = building.shape.reach || 0;
        const right = building.position.x + reach + (building.width - 1) * 4;
        const dx = Math.max(building.position.x - reach - x, 0, x - right);
        const dy = Math.max(0, y - building.position.y * 2);
        const dz = building.position.z - z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < minDistance * minDistance) {
            return false; // Too close to building
        }
    }

    // Check against rings
    for (const ring of rings) {
        if (!ring.visible) continue;
        const dx = ring.position.x - x;
        const dy = ring.position.y - y;
        const dz = ring.position.z - z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < minDistance * minDistance) {
            return false; // Too close to ring
        }
    }

    // Check against coins
    for (const coin of coins) {
        if (!coin.visible) continue;
        const dx = coin.position.x - x;
        const dy = coin.position.y - y;
        const dz = coin.position.z - z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < minDistance * minDistance) {
            return false; // Too close to coin
        }
    }

    // Check against wind gusts
    for (const gust of windGusts) {
        if (!gust.visible) continue;
        const dx = gust.position.x - x;
        const dy = gust.position.y - y;
        const dz = gust.position.z - z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < minDistance * minDistance) {
            return false; // Too close to wind gust
        }
    }

    // Check against walls
    for (const wall of walls) {
        if (!wall.visible) continue;
        const dx = wall.position.x - x;
        const dy = wall.position.y - y;
        const dz = wall.position.z - z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < minDistance * minDistance) {
            return false; // Too close to wall
        }
    }

    // Check against barrier walls
    for (const barrier of barrierWalls) {
        // Barriers span the whole road, so only the distance ahead matters
        if (barrier.visible && Math.abs(barrier.position.z - z) < minDistance) {
            return false; // Too close to barrier
        }
    }

    return true; // Position is clear
}

export function updateRings({ timestamp, deltaTime, speed, terrainScale }) {
    // Ring collection logic - optimized backwards loop
    for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];

        // Always move ring forward
        ring.position.z += speed;
        // Apply altitude parallax scaling to rings (multiply with original scale)
        if (ring.userData.originalScale) {
            ring.scale.set(
                ring.userData.originalScale.x * terrainScale,
                ring.userData.originalScale.y * terrainScale,
                ring.userData.originalScale.z * terrainScale
            );
        }

        if (!ring.userData.collected) {
            ring.rotation.z += 0.02 * deltaTime; // Spin effect

            // Check if plane flies through ring - optimized with squared distance
            const zDiff = Math.abs(ring.position.z - 3.5);
            if (zDiff < 2) {
                const dx = ring.position.x - state.curX;
                const dy = ring.position.y - state.curY;
                const distSq = dx * dx + dy * dy;
                const ringRadiusSq = 3 * 3; // 9

                if (distSq < ringRadiusSq) {
                    ring.userData.collected = true;
                    music.effect('ring');
                    ring.userData.collectTime = Date.now(); // Track when collected
                    earnRing(ring.material === fuchsiaRingMat);

                    // Track ring hit for difficulty system (hidden)
                    difficultyMetrics.ringAttempts.push({time: timestamp, success: true});

                    ring.material = caughtRingMat; // Flash yellow

                    // Apply ring boost - temporary speed boost!
                    state.ringBoost = Math.max(state.ringBoost, 0.5); // 0.5x speed multiplier
                }
            }
        }

        // Return to pool if too far OR collected for >100ms
        if (ring.position.z > 20 || (ring.userData.collected && Date.now() - ring.userData.collectTime > 100)) {
            // Track ring miss for difficulty system (hidden) - only if not collected
            if (!ring.userData.collected && !ring.userData.missTracked) {
                difficultyMetrics.ringAttempts.push({time: timestamp, success: false});
                ring.userData.missTracked = true; // Track only once
            }

            ring.visible = false;
            ring.position.z = -1000;
            ring.material = ringMat; // Reset to green
            rings.splice(i, 1);
        }
    }
}

export function updateShieldPickups({ deltaTime, speed, terrainScale }) {
    // Shield pickup collection logic
    for (let i = shieldPickups.length - 1; i >= 0; i--) {
        const pickup = shieldPickups[i];

        // Move pickup forward
        pickup.position.z += speed;
        // Apply altitude parallax scaling to shield pickups (multiply with original scale)
        if (pickup.userData.originalScale) {
            pickup.scale.set(
                pickup.userData.originalScale.x * terrainScale,
                pickup.userData.originalScale.y * terrainScale,
                pickup.userData.originalScale.z * terrainScale
            );
        }

        if (!pickup.userData.collected) {
            // Rotate pickup for visual effect
            pickup.rotation.y += 0.03 * deltaTime;
            pickup.rotation.x += 0.02 * deltaTime;

            // Check if plane collects pickup
            const dx = pickup.position.x - state.curX;
            const dy = pickup.position.y - state.curY;
            const dz = pickup.position.z - 3.5;
            const distSq = dx * dx + dy * dy + dz * dz;
            const collectRadiusSq = 2 * 2;

            if (distSq < collectRadiusSq) {
                pickup.userData.collected = true;
                chargeShield();
            }
        }

        // Return to pool if too far or collected
        if (pickup.position.z > 20 || pickup.userData.collected) {
            pickup.visible = false;
            pickup.position.z = -1000;
            shieldPickups.splice(i, 1);
        }
    }
}

export function updateWindGusts({ deltaTime, speed }) {
    // Wind gust collection and animation logic
    for (let i = windGusts.length - 1; i >= 0; i--) {
        const gust = windGusts[i];

        // Move gust forward
        gust.position.z += speed;

        if (!gust.userData.collected) {
            // Animate wind gust - @ symbol unfurling away from camera
            gust.userData.animationTime += 0.03 * deltaTime;
            gust.children.forEach((ring, idx) => {
                // Rotate each ring at different speeds for spiral effect
                const rotationSpeed = 0.025 + (idx * 0.01);
                ring.rotation.z += rotationSpeed * deltaTime;

                // Expanding/unfurling effect - rings expand outward and fade
                const unfurlPhase = (gust.userData.animationTime + (idx * 0.5)) % 3;
                const expansion = 0.8 + (unfurlPhase * 0.15); // Gradually expand
                ring.scale.set(expansion, expansion, 1);

                // Fade as they unfurl outward
                ring.material.opacity = Math.max(0.2, 0.65 - (unfurlPhase * 0.15) - (idx * 0.1));
            });

            // Check if plane flies through gust
            const dx = gust.position.x - state.curX;
            const dy = gust.position.y - state.curY;
            const dz = gust.position.z - 3.5;
            const distSq = dx * dx + dy * dy + dz * dz;
            const collectRadiusSq = 3 * 3;

            if (distSq < collectRadiusSq) {
                gust.userData.collected = true;
                music.effect('wind');
                gust.userData.collectTime = Date.now();

                // WIND BOOST - zoom ahead!
                state.ringBoost = Math.max(state.ringBoost, 1.5); // Strong speed boost!

                state.crashMessage = 'WIND BOOST!';
                state.crashMessageTimer = 45;
            }
        }

        // Return to pool if too far or collected
        if (gust.position.z > 20 || (gust.userData.collected && Date.now() - gust.userData.collectTime > 150)) {
            gust.visible = false;
            gust.position.z = -1000;
            gust.userData.animationTime = 0;
            windGusts.splice(i, 1);
        }
    }
}

export function updateCoins({ deltaTime, speed, terrainScale }) {
    // Coin collection logic - optimized backwards loop
    for (let i = coins.length - 1; i >= 0; i--) {
        const coin = coins[i];

        // Move coin forward with world
        coin.position.z += speed;
        // Apply altitude parallax scaling to coins (multiply with original scale)
        if (coin.userData.originalScale) {
            coin.scale.set(
                coin.userData.originalScale.x * terrainScale,
                coin.userData.originalScale.y * terrainScale,
                coin.userData.originalScale.z * terrainScale
            );
        }

        if (!coin.userData.collected) {
            // Increment spin angle
            coin.userData.spinAngle += coin.userData.spinSpeed * deltaTime;

            // Face the camera (billboard effect)
            coin.lookAt(camera.position);

            // Reuse quaternions to prevent garbage collection
            coinLookAtQuat.copy(coin.quaternion);
            coinSpinQuat.setFromAxisAngle(coinZAxis, coin.userData.spinAngle);

            // Combine: lookAt * xRot * spinRot (reusing pre-created objects)
            coin.quaternion.copy(coinLookAtQuat).multiply(coinXRotQuat).multiply(coinSpinQuat);

            // Sheen effect - pulse opacity based on spin angle
            const sheenValue = Math.abs(Math.sin(coin.userData.spinAngle * 2)); // Rotation-based pulse
            coin.material.opacity = 0.6 + (sheenValue * 0.3); // Pulse between 0.6 and 0.9

            // Check if plane collects coin - simple distance check
            // Coin magnet increases collection radius
            const dx = coin.position.x - state.curX;
            const dy = coin.position.y - state.curY;
            const dz = coin.position.z - 3.5;
            const distSq = dx * dx + dy * dy + dz * dz;
            const baseRadiusSq = 1.5 * 1.5; // Normal collection radius
            const magnetRadiusSq = isMagnetOn() ? (coinMagnetRadius * coinMagnetRadius) : baseRadiusSq;

            if (distSq < magnetRadiusSq) {
                coin.userData.collected = true;
                music.effect('coin');
                earnCoins(1);

                // Spawn sparkle particles at coin position
                spawnCoinSparkles(coin.position.x, coin.position.y, coin.position.z);
            }
        }

        // Return to pool if too far past camera or collected
        if (coin.position.z > 15 || coin.userData.collected) {
            coin.visible = false;
            coin.position.z = -1000;
            coin.userData.collected = false;
            coin.userData.spinAngle = 0; // Reset spin for next use
            coins.splice(i, 1);
        }
    }
}

// --- LINES OF COINS ---
const COINS_PER_LINE = 5;
const COIN_GAP = 5;
const TRAIL_START = -230;
export const FIRST_TRAIL_MILE = 2;

// Coins in a row, from z away into the distance. Returns false when one didn't fit.
export function layCoinLine(x, y, z, { driftX = 0, driftY = 0, count = COINS_PER_LINE, gap = COIN_GAP } = {}) {
    for (let i = 0; i < count; i++) {
        const coin = getCoinFromPool();
        if (!coin) return;
        coin.position.set(x + driftX * i, y + driftY * i, z - i * gap);
        coins.push(coin);
    }
}

export const areCoinsNear = z => coins.some(coin => Math.abs(coin.position.z - z) < 45);

// Is there a coin where this building would stand?
export function areCoinsAt(x, z, width) {
    const right = x + (width - 1) * 4;
    return coins.some(coin => Math.abs(coin.position.z - z) < 4 && coin.position.x > x - 2.5 && coin.position.x < right + 2.5);
}

// A line of coins every few miles, between the buildings. Each one drifts a little,
// so it's worth steering for.
export function spawnCoinTrail({ miles }) {
    const isFlying = state.currentPhase === 'buildings' || state.currentPhase === 'mixed';
    if (!isFlying || state.bossActive || miles < state.nextTrailMile || state.nextCheckpoint - miles < 1) return;
    const lane = [-8, -4, 0, 4, 8][Math.floor(Math.random() * 5)];
    const startY = 1.2 + Math.random() * 3;
    const length = (COINS_PER_LINE - 1) * COIN_GAP;
    for (let z = TRAIL_START; z >= TRAIL_START - length; z -= COIN_GAP) {
        if (!isPositionClear(lane, startY, z, 5) || areCoinsAt(lane, z, 1)) return; // Try again next frame
    }
    const driftX = (lane > 0 ? -1 : lane < 0 ? 1 : Math.random() < 0.5 ? 1 : -1) * Math.random() * 0.6;
    const driftY = (startY > 2.7 ? -1 : 1) * Math.random() * 0.3;
    layCoinLine(lane, startY, TRAIL_START, { driftX, driftY });
    state.nextTrailMile = miles + 1.5 + Math.random() * 1.5;
}

export function spawnWindGusts({ miles }) {
    // Try to spawn wind gusts during breather/ring moments (rare) OR buildings (very rare)
    // RESTRICTION: No wind gusts before mile 15 (early game onboarding)
    const isBreatherMoment = state.currentPhase === 'rings' ||
        state.currentPhase === 'breather' ||
        state.currentPhase === 'breather_before_rings' ||
        state.currentPhase === 'breather_after_rings';

    const isHighIntensityPhase = state.currentPhase === 'buildings' || state.currentPhase === 'walls';

    // Breather moments: 0.3% chance, High intensity (buildings/walls): 0.05% chance (rare bonus)
    const windGustChance = isBreatherMoment ? 0.003 : (isHighIntensityPhase ? 0.0005 : 0);

    // Only spawn wind gusts after mile 15 AND if chance triggers
    if (miles >= 15 && windGusts.length === 0 && !state.bossActive && Math.random() < windGustChance) {
        // Breather: sometimes 2-3 gusts, High intensity: always just 1 (rare bonus)
        const gustCount = isBreatherMoment && Math.random() < 0.3 ? (Math.floor(Math.random() * 2) + 2) : 1;

        for (let i = 0; i < gustCount; i++) {
            const gust = getWindGustFromPool();
            if (gust) {
                // Spawn in safe lane, mid-height, spaced apart
                const gustX = (Math.random() - 0.5) * 6;
                const gustY = Math.random() * 2 + 2.5;
                const gustZ = -120 - (i * 60);

                // Only spawn if position is clear
                if (isPositionClear(gustX, gustY, gustZ, 6)) {
                    gust.position.set(gustX, gustY, gustZ);
                    windGusts.push(gust);
                }
            }
        }
    }
}

export function spawnWallPhaseRings({ miles }) {
    // Rare ring spawn during WALL phase only (not buildings) - bonus reward
    // RESTRICTION: No rings before mile 15 (early game onboarding)
    const isWallPhase = state.currentPhase === 'walls';
    if (miles >= 15 && isWallPhase && rings.length === 0 && !state.bossActive && Math.random() < 0.004) {
        // Very rare: single ring as bonus during walls
        const ring = getRingFromPool();
        if (ring) {
            // 10% chance for rare fuchsia ring
            const isFuchsia = Math.random() < 0.1;
            ring.material = isFuchsia ? fuchsiaRingMat : ringMat;

            const ringX = (Math.random() - 0.5) * 8;
            const ringY = Math.random() * 2 + 2;
            const ringZ = -200;

            // Only spawn if position is clear
            if (isPositionClear(ringX, ringY, ringZ, 6)) {
                ring.position.set(ringX, ringY, ringZ);
                rings.push(ring);
            }
        }
    }
}
