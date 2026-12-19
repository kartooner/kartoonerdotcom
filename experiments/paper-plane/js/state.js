// Everything about the current run that more than one part of the game changes.
// Read it and set it as state.wallet, state.distance and so on.

export const state = {
    // Game state
    // Storage can throw (private browsing, blocked site data); the game should still load
    highScore: 0,
    currentLevel: 1,
    crashMessage: '',
    crashMessageTimer: 0,
    levelUpMessage: '',
    levelUpMessageTimer: 0,

    // Coins (wallet.js)
    wallet: 0, // What you're carrying this run
    coinsSaved: 0, // What the last run added to the bank
    ringStreak: 0, // Rings in a row since you last crashed
    fastLane: false, // Faster, and coins count double
    coinsInsured: false, // The next lost life won't cost any
    nextTrailMile: 2, // Where the next line of coins shows up (FIRST_TRAIL_MILE)
    nextArchMile: 3, // and the next arch (FIRST_ARCH_MILE)
    nextRooftopMile: 15, // and the next rooftop run (FIRST_ROOFTOP_MILE)
    nextWallRunMile: 100, // and the next pink wall run (FIRST_WALL_RUN_MILE)
    bonusFadeTimer: 0, // Timer for fading bonus display

    // Checkpoint system
    nextCheckpoint: 25, // First checkpoint at 25 miles (gives clean 10-mile onboarding)
    checkpointActive: false,
    checkpointCalled: 0, // The checkpoint already announced
    ringsSpawnedForCheckpoint: false, // Track if rings spawned before this checkpoint
    isFirstCheckpoint: true, // The first upgrade is free

    // Grace period and shield mechanics
    gracePeriodActive: false,
    gracePeriodEndTime: 0,
    previousGracePeriodActive: false, // Track state changes to avoid unnecessary material updates
    shieldSeconds: 0, // Smashes through anything while it lasts
    hasShield: false, // Bought one this run, so capsules turn up
    nextCapsuleMile: 0,

    // Health system
    currentHealth: 4,

    // Lives system (3 lives per run)
    currentLives: 3,
    bossActive: false, // A fight is on, so nothing else spawns
    checkpointHistory: [], // Track last 3 checkpoints for regression

    // Anti-camping detection (prevent staying in one spot)
    campingDetected: false,
    campingTimer: 0,
    lastCampCheckPosition: { x: 0, y: 0 },

    // Hidden dynamic difficulty system (completely invisible to player)
    difficultyScalar: 1.0, // Starting scalar (0.85-1.15 range)
    gameStartTime: 0, // Track when game actually starts

    // Upgrades
    magnetSeconds: 0,
    canBarrelRoll: false,

    // Sitting in one lane
    playerLane: 2, // Center lane (0-4)
    lastPlayerLane: 2,
    timeInSameLane: 0,
    antiCampingActive: false,
    nextWallMile: 5, // Set from FIRST_WALL_MILE (walls.js) at the start of a run

    // Phase tracking
    // NOTE: For future seeding feature - seeded runs should ALWAYS follow:
    // 1. Short breather (5s) for orientation
    // 2. Dense buildings phase for immediate engagement
    // This pattern is now enforced for all runs via RULE 7 in selectNextPhase()
    currentPhase: 'buildings', // Start immediately with buildings - core gameplay!
    phaseStartTime: 0,
    phaseDuration: 60000, // Initial 60-second buildings phase - plenty of dodging!
    phaseHistory: [], // Last 5 phases
    totalPhasesCompleted: 0,

    // Phase spawn flags
    ringsSpawnedThisPhase: false,
    wallsSpawnedThisPhase: false,
    coinsSpawnedThisPhase: false,
    ringsAndCoinsSpawnedThisPhase: false,
    mixedSpawnedThisPhase: false,
    bonusSpawnedThisPhase: false,
    breatherSetup: false,
    setPieceStarted: false, // The rooftop or wall run has been set going

    // Assisted Mode (in Settings): no game over, gentler pace, no bosses, weather is
    // just scenery. For younger pilots or a relaxed, endless flight.
    assistedMode: false,

    // Where you steer (target) and where the plane is (cur)
    targetX: 0,
    targetY: 2.5,
    curX: 0,
    curY: 2.5,
    velocityX: 0,
    velocityY: 0,
    prevX: 0,
    prevY: 2.5,

    // Barrel roll easter egg
    barrelRollActive: false,
    barrelRollProgress: 0,

    // Speed boost
    speedBoostActive: false,

    // Speed and distance
    baseSpeed: window.innerWidth < 768 ? 0.33 : 0.48,
    distance: 0,
    time: 0,
    collisionFlash: 0,

    // Near-miss speed boost
    nearMissBoost: 0, // Multiplier that decays over time

    // Ring boost - temporary speed boost when flying through rings
    ringBoost: 0, // Multiplier that decays over time

    animationRunning: false,
    isPaused: false,
};

try { state.highScore = parseInt(localStorage.getItem('paperPlaneHighScore') || '0', 10) || 0; } catch (e) {}
export const maxHealth = 4;
export const maxLives = 3;
try { state.assistedMode = localStorage.getItem('paperPlaneAssisted') === 'on'; } catch (e) {}
