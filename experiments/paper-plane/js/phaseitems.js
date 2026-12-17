// Sets out the rings, coins and buildings for each calm or bonus phase.
import * as THREE from 'three';
import { state } from './state.js';
import { scene } from './scene.js';
import { walls } from './walls.js';
import { buildings } from './buildings.js';
import {
    rings, ringGeometry, ringMat, fuchsiaRingMat, windGusts, getWindGustFromPool, coins,
    getCoinFromPool, isPositionClear
} from './pickups.js';

function layOutCoins() {
    // COINS PHASE - Spawn scattered coins
    if (state.currentPhase === 'coins' && !state.coinsSpawnedThisPhase && !state.bossActive) {
        const coinCount = Math.floor(Math.random() * 7) + 12; // 12-18 coins

        for (let i = 0; i < coinCount; i++) {
            const coin = getCoinFromPool();
            if (coin) {
                const lanes = [-8, -4, 0, 4, 8]; // Full width lanes (was -3, -1.5, 0, 1.5, 3)
                const lane = lanes[Math.floor(Math.random() * lanes.length)];
                const yPos = 1 + Math.random() * 5; // Various heights
                const zSpacing = 300 / coinCount; // Spread over distance

                coin.position.set(lane, yPos, -250 - (i * zSpacing));
                coins.push(coin);
            }
        }

        // Clear buildings during coin phase
        buildings.forEach(b => {
            b.position.z = -500;
            b.visible = false;
        });

        state.coinsSpawnedThisPhase = true;
    }
}

function layOutRingsAndCoins() {
    // RINGS + COINS PHASE - Maximum point gain combo!
    if (state.currentPhase === 'rings_and_coins' && !state.ringsAndCoinsSpawnedThisPhase && !state.bossActive) {
        // Spawn 3-4 rings
        const ringCount = Math.floor(Math.random() * 2) + 3; // 3-4 rings
        for (let i = 0; i < ringCount; i++) {
            const isFuchsia = Math.random() < 0.1;
            const material = isFuchsia ? fuchsiaRingMat : ringMat;
            const ring = new THREE.Mesh(ringGeometry, material);

            const ringX = (Math.random() - 0.5) * 16;
            const ringY = Math.random() * 3 + 1.5;
            const ringZ = -250 - (i * 60); // Spread rings out

            if (isPositionClear(ringX, ringY, ringZ, 6)) {
                ring.position.set(ringX, ringY, ringZ);
                ring.rotation.x = 0;
                ring.rotation.y = 0;
                ring.userData.collected = false;
                ring.userData.missTracked = false;
                ring.userData.points = isFuchsia ? 50 : 25;
                ring.userData.originalScale = { x: 1, y: 1, z: 1 };
                scene.add(ring);
                rings.push(ring);
            }
        }

        // Spawn 8-12 coins scattered between rings
        const coinCount = Math.floor(Math.random() * 5) + 8; // 8-12 coins
        for (let i = 0; i < coinCount; i++) {
            const coin = getCoinFromPool();
            if (coin) {
                const lanes = [-8, -4, 0, 4, 8];
                const lane = lanes[Math.floor(Math.random() * lanes.length)];
                const yPos = 1 + Math.random() * 5;
                const zSpacing = 250 / coinCount;

                coin.position.set(lane, yPos, -200 - (i * zSpacing));
                coins.push(coin);
            }
        }

        // Clear buildings during rings+coins phase
        buildings.forEach(b => {
            b.position.z = -500;
            b.visible = false;
        });

        state.ringsAndCoinsSpawnedThisPhase = true;
    }
}

function layOutBonusRun() {
    // BONUS PHASE - Coin run + wind gusts combo
    if (state.currentPhase === 'bonus' && !state.bonusSpawnedThisPhase && !state.bossActive) {
        // 6-8 coins in a line
        const coinCount = Math.floor(Math.random() * 3) + 6;
        const startZ = -250;
        const spacing = 18;

        for (let i = 0; i < coinCount; i++) {
            const coin = getCoinFromPool();
            if (coin) {
                const lanes = [-6, -3, 0, 3, 6]; // Wider spread (was -2, 0, 2)
                const lane = lanes[Math.floor(Math.random() * lanes.length)];
                coin.position.set(lane, 2 + Math.random() * 2, startZ - (i * spacing));
                coins.push(coin);
            }
        }

        // 2-3 wind gusts between coins
        const gustCount = Math.floor(Math.random() * 2) + 2;
        for (let i = 0; i < gustCount; i++) {
            const gust = getWindGustFromPool();
            if (gust) {
                const gustZ = startZ - (coinCount * spacing * 0.3 * (i + 1));
                gust.position.set(0, 3, gustZ);
                gust.visible = true;
                windGusts.push(gust);
            }
        }

        // Clear buildings during bonus phase
        buildings.forEach(b => {
            b.position.z = -500;
            b.visible = false;
        });

        state.bonusSpawnedThisPhase = true;
    }
}

function layOutBreather() {
    // BREATHER PHASE - Just flying with minimal obstacles
    if (state.currentPhase === 'breather' && !state.breatherSetup && !state.bossActive) {
        // Spawn 1-2 optional rings far apart
        if (Math.random() < 0.5) {
            const ring1 = new THREE.Mesh(ringGeometry, ringMat);
            ring1.position.set((Math.random() - 0.5) * 16, Math.random() * 3 + 1.5, -180); // Full width (was * 8)
            ring1.rotation.x = 0;
            ring1.rotation.y = 0;
            ring1.userData.collected = false;
            ring1.userData.points = 25;
            ring1.userData.originalScale = { x: 1, y: 1, z: 1 };
            scene.add(ring1);
            rings.push(ring1);

            if (Math.random() < 0.3) {
                const ring2 = new THREE.Mesh(ringGeometry, ringMat);
                ring2.position.set((Math.random() - 0.5) * 16, Math.random() * 3 + 1.5, -280); // Full width (was * 8)
                ring2.rotation.x = 0;
                ring2.rotation.y = 0;
                ring2.userData.collected = false;
                ring2.userData.points = 25;
                ring2.userData.originalScale = { x: 1, y: 1, z: 1 };
                scene.add(ring2);
                rings.push(ring2);
            }
        }

        // Clear ALL obstacles for breather (buildings, walls, coins)
        buildings.forEach(b => {
            b.position.z = -500;
            b.visible = false;
        });

        // Clear walls
        walls.forEach(w => {
            w.visible = false;
            w.position.z = -1000;
        });
        walls.length = 0;

        // Clear coins
        coins.forEach(c => {
            c.visible = false;
            c.position.z = -1000;
        });
        coins.length = 0;

        state.breatherSetup = true;
    }
}

function layOutMixed() {
    // MIXED PHASE - Light buildings + scattered coins
    if (state.currentPhase === 'mixed' && !state.mixedSpawnedThisPhase && !state.bossActive) {
        // Spawn 6-8 coins scattered
        const coinCount = Math.floor(Math.random() * 3) + 6;
        for (let i = 0; i < coinCount; i++) {
            const coin = getCoinFromPool();
            if (coin) {
                const lanes = [-8, -4, 0, 4, 8]; // Full width lanes (was -3, -1.5, 0, 1.5, 3)
                const lane = lanes[Math.floor(Math.random() * lanes.length)];
                const yPos = 1 + Math.random() * 4;
                const coinZ = -220 - (i * 30);

                // CRITICAL: Check for overlaps since buildings also spawn in this phase
                if (isPositionClear(lane, yPos, coinZ, 5)) {
                    coin.position.set(lane, yPos, coinZ);
                    coins.push(coin);
                }
            }
        }

        // Buildings will spawn normally through wave system but at reduced density
        // The phase flag prevents too many from spawning
        state.mixedSpawnedThisPhase = true;
    }
}

function layOutRings() {
    // RINGS PHASE - Spawn rings (ONLY ONCE per phase, not during boss)
    if (state.currentPhase === 'rings' && !state.ringsSpawnedThisPhase && !state.bossActive) {
        // SHORT ring runs: 3-5 rings for better rewards
        const ringCount = Math.floor(Math.random() * 3) + 3; // 3-5 rings

        for (let i = 0; i < ringCount; i++) {
            // 10% chance for rare fuchsia ring (50 bonus)
            const isFuchsia = Math.random() < 0.1;
            const material = isFuchsia ? fuchsiaRingMat : ringMat;
            const ring = new THREE.Mesh(ringGeometry, material);

            const ringX = (Math.random() - 0.5) * 16; // Full width -8 to +8 (was * 8 = -4 to +4)
            const ringY = Math.random() * 3 + 1.5; // Full height 1.5 to 4.5 (was 2 to 4)
            const ringZ = -250 - (i * 50);

            // Check for overlaps before spawning
            if (isPositionClear(ringX, ringY, ringZ, 6)) {
                ring.position.set(ringX, ringY, ringZ);
                ring.rotation.x = 0;
                ring.rotation.y = 0;
                ring.userData.collected = false;
                ring.userData.missTracked = false; // For difficulty tracking
                ring.userData.points = isFuchsia ? 50 : 25; // Track points for each ring
                ring.userData.originalScale = { x: 1, y: 1, z: 1 }; // Store for parallax
                scene.add(ring);
                rings.push(ring);
            }
        }

        // Clear all buildings to create a building-free corridor
        buildings.forEach(b => {
            b.position.z = -500; // Move far back
            b.visible = false;
        });

        state.ringsSpawnedThisPhase = true; // Mark rings as spawned for this phase
    }
}

// Each calm or bonus phase sets out its things once, when it starts
export function spawnPhaseItems() {
    layOutCoins();
    layOutRingsAndCoins();
    layOutBonusRun();
    layOutBreather();
    layOutMixed();
    layOutRings();
}
