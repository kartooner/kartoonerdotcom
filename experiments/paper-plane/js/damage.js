// What happens when you hit something: shields, hearts, lives, and the moment of safety after.
import * as THREE from 'three';
import { state, maxShieldHits, maxHealth } from './state.js';
import { reducedMotion, renderer } from './scene.js';
import { music } from './sound.js';
import { uiControls } from './ui.js';
import { shipGroup, PLANE_OUTLINE_COLOR, wireMat, mainMesh, wireMesh, shadowMesh } from './plane.js';
import { terrainMat } from './scenery.js';
import { spawnCollisionDebris } from './effects.js';
import { difficultyMetrics } from './difficulty.js';
import { invincibilityActive } from './upgrades.js';

// Every crash goes through here, whatever you hit: a shield takes it first, then a heart,
// then a life. x, y, z is where the pieces fly from; building is only for building crashes.
export function takeHit({ x, y, z, building = null }) {
    if (state.gracePeriodActive) return;
    spawnCollisionDebris(x, y, z, state.curX, state.curY, building);
    music.effect('hit');
    if (invincibilityActive) {
        showCrashMessage('INVINCIBLE!', 40);
        return;
    }

    state.collisionFlash = 0.5;
    trackCollision(performance.now());
    activateGracePeriod();

    if (state.shieldActive && state.shieldHits < maxShieldHits) {
        state.shieldHits++;
        state.shieldActive = state.shieldHits < maxShieldHits;
        uiControls.updateShieldBar(state.shieldActive, state.shieldHits);
        showCrashMessage(state.shieldActive ? `SHIELD HIT ${state.shieldHits}/${maxShieldHits}` : 'SHIELD DOWN!');
        return;
    }

    if (state.currentHealth > 0) {
        state.currentHealth--;
        uiControls.updateHealthBar(state.currentHealth, maxHealth);
        showCrashMessage(`HIT! ${state.currentHealth}♥`);
    }
    if (state.currentHealth === 0) handleDeath();
}

function showCrashMessage(text, frames = 50) {
    state.crashMessage = text;
    state.crashMessageTimer = frames;
}

// Brief invulnerability after a hit, so one crash can't cost several hearts
function activateGracePeriod() {
    state.gracePeriodActive = true;
    state.gracePeriodEndTime = Date.now() + (state.assistedMode ? 1500 : 500); // 0.5s grace (1.5s in Assisted Mode)
}

// Record a hit for the hidden difficulty system
function trackCollision(timestamp) {
    difficultyMetrics.collisions.push({ time: timestamp, happened: true });
    difficultyMetrics.lastHitTime = timestamp;
}

let respawnTimer = 0;
// For a new run: a respawn still waiting from the last one would empty your hearts
export function cancelRespawn() {
    clearTimeout(respawnTimer);
}

// Death and respawn handler
function handleDeath() {
    if (state.assistedMode) {
        // Assisted Mode: no lives lost, no game over. Hearts refill and you keep flying.
        state.currentHealth = maxHealth;
        uiControls.updateHealthBar(state.currentHealth, maxHealth);
        state.crashMessage = 'KEEP FLYING!';
        state.crashMessageTimer = 90;
        state.gracePeriodActive = true;
        state.gracePeriodEndTime = Date.now() + 3000;
        return;
    }
    // Lose a life
    state.currentLives--;

    if (state.currentLives > 0) {
        // Still have lives - respawn at CURRENT position (don't center plane!)
        state.crashMessage = `LIFE LOST! ${state.currentLives} REMAINING`;
        state.crashMessageTimer = 120; // Show for 2 seconds

        // Safe until you respawn, so one crash can't take two lives
        state.gracePeriodActive = true;
        state.gracePeriodEndTime = Date.now() + 1100;
        respawnTimer = setTimeout(() => {
            // No hearts on respawn - must reach checkpoint to refill
            state.currentHealth = 0;
            uiControls.updateHealthBar(state.currentHealth, maxHealth);

            // DON'T reset position - keep player where they were
            // (removed centering to prevent jarring teleport)

            // Activate grace period to give player time to reach checkpoint
            state.gracePeriodActive = true;
            state.gracePeriodEndTime = Date.now() + 5000; // 5 seconds grace period

            state.crashMessage = `NO HEARTS! ${Math.max(0, Math.ceil(state.nextCheckpoint - state.distance / 5280))} MI TO REFILL`;
            state.crashMessageTimer = 90;
        }, 1000); // 1 second delay
    } else {
        // Game Over - no lives left
        triggerGameOver();
    }
}

function triggerGameOver() {
    // Stop the game completely
    state.animationRunning = false;
    state.isPaused = true;

    // Show Game Over overlay with stats after a brief delay
    setTimeout(() => {
        uiControls.showGameOver();
    }, 500);
}

const tempColor = new THREE.Color();

export function updateGracePeriod() {
    // Check grace period expiration
    if (state.gracePeriodActive && Date.now() >= state.gracePeriodEndTime) {
        state.gracePeriodActive = false;
    }

    // Grace period visual effect: pulse and transparency
    // Only change material.transparent when state changes to avoid shader recompilation
    if (state.gracePeriodActive !== state.previousGracePeriodActive) {
        if (state.gracePeriodActive) {
            mainMesh.material.transparent = true;
            wireMesh.material.transparent = true;
        } else {
            mainMesh.material.transparent = false;
            mainMesh.material.opacity = 1.0;
            wireMesh.material.opacity = 1.0;
            shadowMesh.material.opacity = 0.3;
        }
        state.previousGracePeriodActive = state.gracePeriodActive;
    }

    // Update opacity for pulse effect (only when grace period is active)
    if (state.gracePeriodActive) {
        const pulse = Math.sin(state.time * 10) * 0.3 + 0.7;
        mainMesh.material.opacity = pulse;
        wireMesh.material.opacity = pulse;
        shadowMesh.material.opacity = pulse * 0.3;
    }
}

export function updateCrashFlash() {
    // Collision Glitch FX (RED) - only during collision
    if (state.collisionFlash > 0) {
        state.collisionFlash -= 0.05;
        if (state.collisionFlash <= 0) {
            // Collision ended - reset to normal
            renderer.setClearColor(0x000000, 1);
            terrainMat.color.setHex(0x00ffff);
            wireMat.color.setHex(PLANE_OUTLINE_COLOR);
        } else {
            // Still flashing - use reusable color object
            tempColor.setRGB(state.collisionFlash * 0.4, 0, 0);
            renderer.setClearColor(tempColor, 1);
            terrainMat.color.setHex(0xff0033);
            wireMat.color.setHex(0xff0033);
            if (!reducedMotion.matches) shipGroup.position.x += (Math.random() - 0.5) * state.collisionFlash * 0.3;
        }
    }
}
