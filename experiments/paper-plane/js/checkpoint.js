// The checkpoint gate, and the rings that lead up to it.
import * as THREE from 'three';
import { state, maxHealth } from './state.js';
import { scene } from './scene.js';
import { uiControls } from './ui.js';
import { walls, barrierWalls } from './walls.js';
import { buildings } from './buildings.js';
import { rings, ringMat, fuchsiaRingMat, getRingFromPool, isPositionClear } from './pickups.js';
import { abilities } from './upgrades.js';

// --- CHECKPOINT GATE ---
export const gates = [];
const gateMaterial = new THREE.MeshBasicMaterial({ color: 0xffff00, wireframe: true, transparent: true, opacity: 0.6 });

function createCheckpointGate() {
    // Simple torus ring gate (optimized for Edge)
    const simpleGateGeometry = new THREE.TorusGeometry(8, 0.4, 6, 12);
    const gate = new THREE.Mesh(simpleGateGeometry, gateMaterial);

    gate.position.set(0, 4, -200);
    gate.userData.passed = false;
    scene.add(gate);
    gates.push(gate);

    // CLEAR ZONE: Remove all obstacles near checkpoint gate for safe approach
    buildings.forEach(b => {
        // Clear buildings in front of gate (-250 to -150)
        if (b.position.z < -150 && b.position.z > -250) {
            b.position.z = -500;
            b.active = false;
            b.scale.set(0, 0, 0);
        }
    });
    // Clear walls in gate approach zone
    for (let i = walls.length - 1; i >= 0; i--) {
        if (walls[i].position.z < -150 && walls[i].position.z > -250) {
            walls[i].visible = false;
            walls[i].position.z = -1000;
            walls.splice(i, 1);
        }
    }
    // Clear barriers in gate approach zone
    for (let i = barrierWalls.length - 1; i >= 0; i--) {
        if (barrierWalls[i].position.z < -150 && barrierWalls[i].position.z > -250) {
            barrierWalls[i].visible = false;
            barrierWalls[i].position.z = -1000;
            barrierWalls.splice(i, 1);
        }
    }

    return gate;
}

// Checkpoint UI functions
function showCheckpointUI(milesReached) {
    state.checkpointActive = true;
    state.isPaused = true;

    // Track checkpoint in history for regression (keep last 3)
    state.checkpointHistory.push(Math.floor(milesReached));
    if (state.checkpointHistory.length > 3) {
        state.checkpointHistory.shift(); // Remove oldest
    }

    // Replenish health at checkpoint
    state.currentHealth = maxHealth;
    uiControls.updateHealthBar(state.currentHealth, maxHealth);

    // Call UI module to show checkpoint overlay
    uiControls.showCheckpointUI({
        score: state.score,
        isFirstCheckpoint: state.isFirstCheckpoint
    }, abilities);
}

export function approachCheckpoint({ miles }) {
    // Ring spawning before checkpoints - spawn 5 miles before each checkpoint (not during boss)
    const milesUntilCheckpoint = state.nextCheckpoint - miles;
    // Say it once, when it's close enough to matter, and not on top of another message
    if (milesUntilCheckpoint <= 5 && milesUntilCheckpoint > 1 && state.checkpointCalled !== state.nextCheckpoint
        && state.crashMessageTimer <= 0 && state.levelUpMessageTimer <= 0 && !state.bossActive) {
        state.checkpointCalled = state.nextCheckpoint;
        state.levelUpMessage = `CHECKPOINT IN ${Math.ceil(milesUntilCheckpoint)} MI`;
        state.levelUpMessageTimer = 90;
    }
    if (milesUntilCheckpoint <= 5 && milesUntilCheckpoint > 0 && !state.ringsSpawnedForCheckpoint && rings.length === 0 && !state.bossActive) {
        // During building phases: only 1 ring. Other phases: 2-3 rings
        const isBuildingPhase = state.currentPhase === 'buildings' || state.currentPhase === 'boss_gauntlet';
        const ringCount = isBuildingPhase ? 1 : (Math.floor(Math.random() * 2) + 2); // 1 ring for buildings, 2-3 for others

        for (let i = 0; i < ringCount; i++) {
            // 10% chance for rare fuchsia ring (50 bonus)
            const isFuchsia = Math.random() < 0.1;
            const ring = getRingFromPool();

            if (ring) {
                ring.material = isFuchsia ? fuchsiaRingMat : ringMat;

                const ringX = (Math.random() - 0.5) * 16; // Full width -8 to +8 (was * 8 = -4 to +4)
                const ringY = Math.random() * 3 + 1.5; // Full height 1.5 to 4.5 (was 2 to 4)
                const ringZ = -150 - (i * 50);

                // Only spawn if position is clear
                if (isPositionClear(ringX, ringY, ringZ, 6)) {
                    ring.position.set(ringX, ringY, ringZ);
                    ring.userData.points = isFuchsia ? 50 : 25;
                    rings.push(ring);
                }
            }
        }

        // Clear all buildings and walls during ring collection
        buildings.forEach(b => {
            b.position.z = -500;
            b.visible = false;
        });
        // Return all active walls to pool
        walls.forEach(w => {
            w.visible = false;
            w.position.z = -1000;
        });
        walls.length = 0; // Clear walls array

        state.ringsSpawnedForCheckpoint = true;
    }

    // Checkpoint system - spawn gate at checkpoint
    if (miles >= state.nextCheckpoint && gates.length === 0 && !state.checkpointActive && !state.bossActive) {
        createCheckpointGate();
    }
}

export function updateGates({ deltaTime, speed, miles }) {
    // Update gates - optimized backwards loop
    for (let i = gates.length - 1; i >= 0; i--) {
        const gate = gates[i];
        gate.position.z += speed;
        gate.rotation.z += 0.01 * deltaTime; // Slow rotation

        // Check if player passed through gate
        if (Math.abs(gate.position.z - 3.5) < 3 && !gate.userData.passed) {
            gate.userData.passed = true;
            showCheckpointUI(Math.floor(miles));

            // Consistent checkpoint distances every 25 miles
            const checkpointDistance = 25;
            state.nextCheckpoint += checkpointDistance;
            state.ringsSpawnedForCheckpoint = false; // Reset for next checkpoint

            // Activate 3-second grace period
            state.gracePeriodActive = true;
            state.gracePeriodEndTime = Date.now() + 3000;
        }

        // Remove gate if too far
        if (gate.position.z > 20) {
            scene.remove(gate);
            gates.splice(i, 1);
        }
    }
}
