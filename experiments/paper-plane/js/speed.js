// How fast you are flying.
import { state } from './state.js';
import { isMobile } from './scene.js';
import { warmupDuration } from './difficulty.js';

// How fast you are going, and how far that takes you
export function updateSpeed({ timestamp, deltaTime }) {
    // Warm-up phase - cap speed for first 60-90 seconds (hidden)
    const timeSinceStart = timestamp - state.gameStartTime;
    const inWarmup = timeSinceStart < warmupDuration;

    // Smooth transition out of warmup over 2 seconds (instead of instant jump)
    const transitionDuration = 2000; // 2 seconds
    const transitionStart = warmupDuration;
    const transitionEnd = warmupDuration + transitionDuration;

    let warmupSpeedCap;
    if (timeSinceStart < transitionStart) {
        warmupSpeedCap = 0.75; // Still in warmup
    } else if (timeSinceStart < transitionEnd) {
        // Smooth interpolation from 0.75 to 1.0
        const transitionProgress = (timeSinceStart - transitionStart) / transitionDuration;
        warmupSpeedCap = 0.75 + (0.25 * transitionProgress);
    } else {
        warmupSpeedCap = 1.0; // Full speed
    }

    // Speed boost effect (includes near-miss boost and ring boost) with deltaTime
    const speedBoostMultiplier = state.speedBoostActive ? 2.5 : 1.0;
    const totalSpeedMultiplier = speedBoostMultiplier + state.nearMissBoost + state.ringBoost;

    // Apply difficulty scalar and warm-up cap to base speed (hidden systems)
    const adjustedBaseSpeed = state.baseSpeed * state.difficultyScalar * warmupSpeedCap
        * (state.assistedMode ? 0.85 : 1) * (state.fastLane ? 1.25 : 1);
    let speed = adjustedBaseSpeed * totalSpeedMultiplier * deltaTime;

    // Enforce minimum forward speed (prevent game from stopping)
    const minSpeed = (isMobile ? 0.2 : 0.3) * deltaTime;
    speed = Math.max(speed, minSpeed);

    // Decay near-miss boost over time (frame-rate independent)
    if (state.nearMissBoost > 0) {
        state.nearMissBoost -= 0.01 * deltaTime; // Smooth decay
        if (state.nearMissBoost < 0) state.nearMissBoost = 0;
    }

    // Decay ring boost over time (frame-rate independent)
    if (state.ringBoost > 0) {
        state.ringBoost -= 0.008 * deltaTime; // Slightly slower decay than near-miss
        if (state.ringBoost < 0) state.ringBoost = 0;
    }

    // Update distance and calculate miles/level FIRST (needed for building logic)
    // Mobile gets faster progression (feels slower on iOS)
    const speedMultiplier = isMobile ? 120 : 50;
    state.distance += speed * speedMultiplier;
    const miles = state.distance / 5280;
    const newLevel = Math.floor(miles / 20) + 1; // Levels every 20 miles
    const levelDifficulty = Math.max(1, Math.min(newLevel, 5)); // Start at 1, cap at 5
    return { inWarmup, totalSpeedMultiplier, speed, miles, newLevel, levelDifficulty };
}
