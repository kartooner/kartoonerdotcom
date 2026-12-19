// Paper Airplane. Start here: this file starts a run and calls every other part once per frame.
// The shared numbers are in state.js. The tune is in song.js.
import { state, maxHealth, maxLives } from './state.js';
import { isMobile, scene, camera, renderer, fitToWindow } from './scene.js';
import { music } from './sound.js';
import { initUI, updateUI, uiControls } from './ui.js';
import { shipGroup, PLANE_OUTLINE_COLOR, wireMat, shadowMesh, glidePlane, posePlane } from './plane.js';
import { terrainMat, scrollScenery, twinkleStars, updateLevel } from './scenery.js';
import { collisionDebris, updateCollisionDebris, updateDust, updateSparkles } from './effects.js';
import { updateDifficultyScalar } from './difficulty.js';
import { cancelRespawn, updateGracePeriod, updateCrashFlash } from './damage.js';
import {
    walls, barrierWalls, FIRST_WALL_MILE, spawnWalls, updateWalls, updateBarrierWalls
} from './walls.js';
import { clearBuildings, updateBuildings } from './buildings.js';
import { updateTrees } from './trees.js';
import { spawnArches, FIRST_ARCH_MILE } from './arches.js';
import {
    rings, coins, shieldPickups, windGusts, trySpawnShieldPickup, updateRings, updateShieldPickups, updateWindGusts, updateCoins,
    spawnCoinTrail, FIRST_TRAIL_MILE, spawnWindGusts, spawnWallPhaseRings
} from './pickups.js';
import { advancePhase, startSetPiece } from './phases.js';
import { updateRooftopRun, FIRST_ROOFTOP_MILE } from './rooftoprun.js';
import { updateWallRun, FIRST_WALL_RUN_MILE } from './wallrun.js';
import { gates, approachCheckpoint, updateGates } from './checkpoint.js';
import { purchaseAbility, clearUpgrades, updateTimedUpgrades } from './upgrades.js';
import { bankWallet } from './wallet.js';
import { nextGoal, refreshHangar } from './hangar.js';
import { updateForcefield } from './forcefield.js';
import { rollWeather, updateWeather, resetWeather } from './weather.js';
import { updateBossFight, maybeStartBoss, resetBosses } from './boss.js';
import { steerWithKeys } from './controls.js';
import { trackFrame, drawDebugOverlay } from './debug.js';
import { updateSpeed } from './speed.js';
import { warmUp } from './warmup.js';
import { watchForCamping } from './camping.js';
import { spawnPhaseItems } from './phaseitems.js';

// Reset game state and start new run (for RETRY button)
function startRun() {
    cancelRespawn();
    resetBosses();
    resetWeather();
    music.restart();
    bankWallet(); // Whatever the last run was still carrying
    clearUpgrades();
    // Reset core game state
    state.coinsSaved = 0;
    state.ringStreak = 0;
    state.nextTrailMile = FIRST_TRAIL_MILE;
    state.nextArchMile = FIRST_ARCH_MILE;
    state.nextRooftopMile = FIRST_ROOFTOP_MILE;
    state.nextWallRunMile = FIRST_WALL_RUN_MILE;
    state.distance = 0;
    state.time = 0;
    state.currentHealth = maxHealth;
    state.currentLives = maxLives;
    state.checkpointHistory = [];
    state.currentLevel = 1;
    state.nextCheckpoint = 25; // First checkpoint at 25 miles
    state.checkpointCalled = 0;
    state.nextWallMile = FIRST_WALL_MILE;
    state.isFirstCheckpoint = true;

    // Reset difficulty and timing
    state.difficultyScalar = 1.0;
    state.gameStartTime = 0;
    state.phaseStartTime = Date.now();
    lastFrameTime = null;

    // Reset phase system for fresh start
    state.currentPhase = 'buildings'; // Start immediately with buildings
    state.phaseDuration = 5000; // 5 seconds to get oriented
    state.phaseHistory = [];
    state.totalPhasesCompleted = 0;
    // Reset phase spawn flags
    state.ringsSpawnedThisPhase = false;
    state.wallsSpawnedThisPhase = false;
    state.coinsSpawnedThisPhase = false;
    state.ringsAndCoinsSpawnedThisPhase = false;
    state.mixedSpawnedThisPhase = false;
    state.bonusSpawnedThisPhase = false;
    state.breatherSetup = false;
    state.setPieceStarted = false;

    // Reset player position and movement
    shipGroup.position.x = 0;
    shipGroup.position.y = 0;
    state.curX = 0;
    state.curY = 0;
    state.targetX = 0;
    state.targetY = 2.5;
    state.prevX = 0;
    state.prevY = 2.5;
    state.velocityX = 0;
    state.velocityY = 0;

    // Start with a moment of safety
    state.gracePeriodActive = true; // Start with grace period
    state.gracePeriodEndTime = Date.now() + 3000; // 3 seconds to get oriented
    state.speedBoostActive = false;

    // Reset boost effects
    state.nearMissBoost = 0;
    state.ringBoost = 0;

    // Reset camping detection
    state.campingDetected = false;
    state.campingTimer = 0;
    state.lastCampCheckPosition = { x: 0, y: 0 };
    state.playerLane = 2;
    state.lastPlayerLane = 2;
    state.timeInSameLane = 0;
    state.antiCampingActive = false;

    // Clear all game objects
    clearBuildings();
    // Hidden means free to use again. (Rings and walls used to be taken out of the scene
    // here, so every Retry left fewer of them.)
    [walls, barrierWalls, rings, coins, shieldPickups, windGusts].forEach(list => {
        list.forEach(item => {
            item.visible = false;
            item.position.z = -1000;
            item.userData.collected = false;
        });
        list.length = 0;
    });
    gates.forEach(g => scene.remove(g));
    gates.length = 0;

    // Clear debris chunks
    collisionDebris.forEach(chunk => {
        chunk.visible = false;
        chunk.userData.active = false;
        chunk.position.set(0, 0, -1000);
    });
    collisionDebris.length = 0;

    // Update UI
    uiControls.updateHealthBar(state.currentHealth);
    uiControls.updateShieldBar(0);

    // Clear messages
    state.crashMessage = '';
    state.crashMessageTimer = 0;
    state.levelUpMessage = '';
    state.levelUpMessageTimer = 0;

    // Restart game - NOT paused
    state.isPaused = false;
    state.animationRunning = true;
    state.checkpointActive = false;
    animate();
}

function closeCheckpointUI() {
    // Close the UI overlay
    uiControls.closeCheckpointUI();

    state.checkpointActive = false;
    rollWeather(state.distance / 5280); // weather can change at each checkpoint

    // Activate 3-second grace period when exiting upgrade screen
    state.gracePeriodActive = true;
    state.gracePeriodEndTime = Date.now() + 3000;

    state.isPaused = false;
    const uiState = uiControls.getGameState();
    if (uiState.gameStarted) {
        animate();
    }
}

// Set initial colors once
renderer.setClearColor(0x000000, 1);
terrainMat.color.setHex(0x00ffff);
wireMat.color.setHex(PLANE_OUTLINE_COLOR);

// UI Initialization
initUI({
    onStartRun: startRun,
    onPlayClick: () => {
        music.setState('playing'); // Right on the tap: browsers won't start sound otherwise
        state.phaseStartTime = Date.now();
        uiControls.updateHealthBar(state.currentHealth);
        if (!state.animationRunning) {
            animate();
        }
    },
    onPauseClick: (paused) => {
        state.isPaused = paused;
        music.setState(paused ? 'stopped' : 'playing');
        if (!paused) {
            const uiState = uiControls.getGameState();
            if (uiState.gameStarted) {
                animate();
            }
        }
    },
    // Quiet on menus, muffled while picking an upgrade, full while flying
    onMenuChange: (openMenu) => {
        music.setState(!openMenu ? 'playing' : openMenu === 'checkpoint-overlay' ? 'muffled' : 'stopped');
    },
    getRunStats: () => ({
        distance: Math.floor(state.distance / 5280),
        coins: state.wallet,
        coinsSaved: state.coinsSaved,
        nextGoal: nextGoal(),
        best: state.highScore,
        lives: state.currentLives,
        toCheckpoint: Math.max(0, Math.ceil(state.nextCheckpoint - state.distance / 5280))
    }),
    onQuit: () => {
        bankWallet();
        refreshHangar();
    },
    onCheckpointSkip: () => {
        closeCheckpointUI();
    },
    onAbilityPurchase: (abilityKey) => {
        if (purchaseAbility(abilityKey)) closeCheckpointUI();
    },
    onResize: (isPortraitNow, isMobileNow) => {
        const isFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
        fitToWindow({ isPortrait: isPortraitNow, isPhone: isMobileNow, isFullscreen, planeX: state.curX });
        shadowMesh.visible = !isFullscreen; // One less thing to draw at full size

        const uiState = uiControls.getGameState();
        // Re-render on resize if paused (including start screen background)
        if (!state.animationRunning || uiState.isPaused) {
            renderer.render(scene, camera);
        }
    },
    getAnimationRunning: () => state.animationRunning
});

let lastFrameTime = 0;

// Only ever one frame waiting. Retry calls animate() twice, which used to
// leave two loops running and draw everything twice.
let frameRequest = 0;
function requestNextFrame() {
    cancelAnimationFrame(frameRequest);
    frameRequest = requestAnimationFrame(animate);
}

function countDownMessages() {
    // Message timers
    if (state.crashMessageTimer > 0) state.crashMessageTimer--;
    if (state.levelUpMessageTimer > 0) state.levelUpMessageTimer--;

    // Bonus fade timer
    if (state.bonusFadeTimer > 0) {
        state.bonusFadeTimer--;
    }
}

function saveBest({ distMiles }) {
    // Save a new best as it happens, so it counts however the run ends.
    // (It used to save only when you hit a building.)
    if (distMiles > state.highScore) {
        state.highScore = distMiles;
        try { localStorage.setItem('paperPlaneHighScore', state.highScore.toString()); } catch (e) {}
    }
}

function animate(timestamp = performance.now()) {
    // Stop immediately if animation should not be running
    if (!state.animationRunning && state.isPaused) return;

    const uiState = uiControls.getGameState();
    if (!uiState.gameStarted && !state.animationRunning) return; // Don't start until play button clicked
    if (uiState.isPaused || state.isPaused) {
        state.animationRunning = false;
        return; // Stop animation loop when paused
    }

    // Initialize lastFrameTime and gameStartTime on first frame
    if (!state.animationRunning) {
        lastFrameTime = timestamp;
        state.gameStartTime = timestamp; // Track when game actually starts
    }
    state.animationRunning = true;

    // FPS LIMITER: Cap at 60fps on mobile only, allow higher refresh rates on desktop
    const elapsed = timestamp - lastFrameTime;

    // Mobile: skip extra frames on 120Hz screens to save battery. 10ms sits between
    // a 120Hz frame (8.3ms) and a 60Hz one (16.6ms). A 16.67 cutoff sat right on top
    // of 60Hz timing, so phones dropped every other frame and ran at 30-40fps.
    if (isMobile && elapsed < 10) {
        requestNextFrame(); // Too early, skip this frame
        return;
    }

    // Frame-rate independent animation
    // Mobile: 60fps on 60Hz and 120Hz screens, Desktop: runs at native refresh rate (90/120/144Hz)
    // deltaTime of 1.0 = 60fps baseline for physics calculations
    const deltaTime = Math.min(elapsed / 16.67, 2.0); // Allow up to 120fps on desktop
    lastFrameTime = timestamp;

    // Update difficulty scalar based on performance (hidden system)
    updateDifficultyScalar(timestamp);
    trackFrame({ timestamp });

    requestNextFrame();
    state.time += 0.01 * deltaTime;
    const { inWarmup, totalSpeedMultiplier, speed, miles, newLevel, levelDifficulty } = updateSpeed({ timestamp, deltaTime });
    steerWithKeys({ deltaTime });
    scrollScenery({ deltaTime, speed });
    updateCollisionDebris({ deltaTime });
    updateDust();
    updateTimedUpgrades({ deltaTime, miles });
    twinkleStars();
    const { frameSteps } = glidePlane({ deltaTime, totalSpeedMultiplier });
    watchForCamping();
    const { terrainScale } = posePlane({ frameSteps });
    updateForcefield({ deltaTime });
    updateTrees({ speed, terrainScale });

    updateBuildings({ timestamp, speed, miles, levelDifficulty, inWarmup, terrainScale });
    spawnWalls({ deltaTime, speed, miles });
    updateWalls({ speed, terrainScale });
    updateBarrierWalls({ speed, terrainScale });
    updateRings({ timestamp, deltaTime, speed, terrainScale });
    updateShieldPickups({ deltaTime, speed, terrainScale });
    updateWindGusts({ deltaTime, speed });
    updateCoins({ deltaTime, speed, terrainScale });
    spawnCoinTrail({ miles });
    spawnArches({ miles });
    updateRooftopRun({ speed, miles, terrainScale });
    updateWallRun({ speed, deltaTime, miles });
    updateLevel({ newLevel });

    trySpawnShieldPickup({ miles });
    spawnWindGusts({ miles });
    spawnWallPhaseRings({ miles });
    approachCheckpoint({ miles });
    updateGates({ deltaTime, speed, miles });

    // Weather and boss fights
    updateWeather(deltaTime, speed);
    maybeStartBoss(miles);
    music.fly(miles, state.bossActive || state.currentPhase === 'boss_gauntlet');
    updateBossFight(deltaTime, speed);
    advancePhase({ miles });
    spawnPhaseItems();
    startSetPiece({ miles });
    updateGracePeriod();
    updateSparkles({ speed });
    countDownMessages();
    updateCrashFlash();

    const distMiles = Math.floor(miles);
    saveBest({ distMiles });

    // Update UI (throttled - only on value changes)
    updateUI({
        highScore: state.highScore,
        distMiles,
        crashMessage: state.crashMessage,
        crashMessageTimer: state.crashMessageTimer,
        levelUpMessage: state.levelUpMessage,
        levelUpMessageTimer: state.levelUpMessageTimer,
        bonusFadeTimer: state.bonusFadeTimer,
        elements: uiControls.elements
    });
    drawDebugOverlay({ speed, miles });

    renderer.render(scene, camera);
}

warmUp();
