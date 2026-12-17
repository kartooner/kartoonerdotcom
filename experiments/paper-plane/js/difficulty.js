// Quietly eases the speed up or down depending on how the run is going.
import { state, maxHealth } from './state.js';
import { DEBUG_ENABLED, debugMetrics } from './debug.js';

export const warmupDuration = 75000; // 75 seconds warm-up (60-90s range)
const difficultyWindow = 25000; // 25 second rolling window for metrics

// Rolling window for difficulty metrics
export const difficultyMetrics = {
    collisions: [], // {time, happened}
    ringAttempts: [], // {time, success}
    healthSamples: [], // {time, health}
    lastHitTime: 0
};

// Update difficulty scalar based on player performance (hidden system)
let lastMetricsCleanup = 0;
export function updateDifficultyScalar(currentTime) {
    const windowStart = currentTime - difficultyWindow;

    // Clean old metrics only once per second (performance optimization)
    if (currentTime - lastMetricsCleanup > 1000) {
        difficultyMetrics.collisions = difficultyMetrics.collisions.filter(m => m.time > windowStart);
        difficultyMetrics.ringAttempts = difficultyMetrics.ringAttempts.filter(m => m.time > windowStart);
        difficultyMetrics.healthSamples = difficultyMetrics.healthSamples.filter(m => m.time > windowStart);
        lastMetricsCleanup = currentTime;
    }

    // Sample current health periodically
    if (difficultyMetrics.healthSamples.length === 0 ||
        currentTime - difficultyMetrics.healthSamples[difficultyMetrics.healthSamples.length - 1].time > 1000) {
        difficultyMetrics.healthSamples.push({time: currentTime, health: state.currentHealth});
    }

    // Calculate performance factors - count without allocating new arrays
    let collisionCount = 0;
    for (let i = 0; i < difficultyMetrics.collisions.length; i++) {
        if (difficultyMetrics.collisions[i].happened && difficultyMetrics.collisions[i].time > windowStart) {
            collisionCount++;
        }
    }

    const timeSinceLastHit = difficultyMetrics.lastHitTime === 0 ? difficultyWindow :
                             Math.min(currentTime - difficultyMetrics.lastHitTime, difficultyWindow);

    let ringTotal = 0;
    let ringHits = 0;
    for (let i = 0; i < difficultyMetrics.ringAttempts.length; i++) {
        if (difficultyMetrics.ringAttempts[i].time > windowStart) {
            ringTotal++;
            if (difficultyMetrics.ringAttempts[i].success) ringHits++;
        }
    }
    const ringHitRate = ringTotal > 0 ? ringHits / ringTotal : 0.5;

    let healthSum = 0;
    let healthCount = 0;
    for (let i = 0; i < difficultyMetrics.healthSamples.length; i++) {
        if (difficultyMetrics.healthSamples[i].time > windowStart) {
            healthSum += difficultyMetrics.healthSamples[i].health;
            healthCount++;
        }
    }
    const avgHealth = healthCount > 0 ? healthSum / healthCount : maxHealth;

    // Calculate target scalar
    let targetScalar = 1.0;

    // Collision penalty - ease down quickly after damage
    if (collisionCount > 0) {
        targetScalar -= collisionCount * 0.04; // -4% per collision in window
    }

    // Time without hits - ramp up slowly with clean play
    if (timeSinceLastHit > 10000) { // 10+ seconds clean
        const cleanBonus = Math.min((timeSinceLastHit - 10000) / 15000, 1.0); // Max bonus after 25s clean
        targetScalar += cleanBonus * 0.08; // Up to +8% for sustained clean play
    }

    // Ring accuracy - reward good play
    if (ringTotal >= 3) { // Need at least 3 attempts
        targetScalar += (ringHitRate - 0.5) * 0.12; // -6% to +6% based on accuracy
    }

    // Health state - lower difficulty when struggling
    const healthRatio = avgHealth / maxHealth;
    if (healthRatio < 0.5) {
        targetScalar -= (0.5 - healthRatio) * 0.2; // Up to -10% when low health
    }

    // Clamp to tight range
    targetScalar = Math.max(0.85, Math.min(1.15, targetScalar));

    // Smooth transition - lerp toward target (slow changes)
    const lerpSpeed = targetScalar < state.difficultyScalar ? 0.15 : 0.03; // Faster easing down, slower ramping up
    state.difficultyScalar += (targetScalar - state.difficultyScalar) * lerpSpeed;

    // Update debug metrics if enabled
    if (DEBUG_ENABLED) {
        debugMetrics.difficultyScalar = state.difficultyScalar;
    }
}
