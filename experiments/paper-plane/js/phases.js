// Picks what comes next: buildings, walls, rings, coins or a breather.
import { state } from './state.js';
import { walls, barrierWalls } from './walls.js';
import { rings, windGusts, coins } from './pickups.js';
import { isRooftopRunDue, isRooftopRunDone, startRooftopRun } from './rooftoprun.js';
import { isWallRunDue, isWallRunDone, startWallRun } from './wallrun.js';

// Phase system for balancing building dodging and ring collection
// Smart phase configuration with intensity-based balancing
const phaseConfig = {
    buildings: {
        intensity: 'high',
        duration: [30000, 60000], // 30-60 seconds - CORE MECHANIC - CAN CHAIN 2-3x for 60-180s runs
        canFollowItself: true, // BUILDINGS CAN STACK - 2-3 phases in a row for extended gameplay
        description: 'Dodge buildings - main risk/reward gameplay'
    },
    walls: {
        intensity: 'high',
        duration: [15000, 22000], // 15-22 seconds - Quick change of pace
        canFollowItself: false,
        description: 'Navigate high/low walls'
    },
    rings: {
        intensity: 'low',
        duration: [10000, 15000], // 10-15 seconds - Quick collection moment
        canFollowItself: false,
        description: 'Collect rings - peaceful'
    },
    coins: {
        intensity: 'low',
        duration: [12000, 18000], // 12-18 seconds - Quick collection
        canFollowItself: false,
        description: 'Collect scattered coins'
    },
    rings_and_coins: {
        intensity: 'low',
        duration: [15000, 20000], // 15-20 seconds - Combined point gain!
        canFollowItself: false,
        description: 'Collect both rings AND coins - maximum points!'
    },
    bonus: {
        intensity: 'medium',
        duration: [15000, 22000], // 15-22 seconds - Special moment
        canFollowItself: false,
        description: 'Coin run + wind gusts'
    },
    breather: {
        intensity: 'calm',
        duration: [12000, 18000], // 12-18 seconds - Quick rest
        canFollowItself: false,
        description: 'Just flying - minimal obstacles'
    },
    mixed: {
        intensity: 'medium',
        duration: [20000, 30000], // 20-30 seconds - Light buildings + coins (ALWAYS shorter than pure buildings)
        canFollowItself: false,
        description: 'Light buildings + coins'
    },
    rooftops: {
        intensity: 'medium',
        duration: [10000, 14000], // and until the last row is laid (rooftoprun.js)
        canFollowItself: false,
        description: 'Low buildings packed close, coins just above the roofs'
    },
    wallrun: {
        intensity: 'high',
        duration: [8000, 12000], // and until the last wall is up (wallrun.js)
        canFollowItself: false,
        description: 'Pink walls one after another, each laid out a different way'
    },
    boss_gauntlet: {
        intensity: 'extreme',
        duration: [60000, 90000], // 60-90 seconds - NEARLY UNSUSTAINABLE gauntlet
        canFollowItself: false,
        description: 'BOSS GAUNTLET - Relentless buildings barrage, nearly unsustainable'
    }
};
let phaseLastSeen = {
    buildings: -Infinity,
    walls: -Infinity,
    rings: -Infinity,
    coins: -Infinity,
    rings_and_coins: -Infinity,
    bonus: -Infinity,
    breather: -Infinity,
    mixed: -Infinity,
    rooftops: -Infinity,
    wallrun: -Infinity,
    boss_gauntlet: -Infinity
};

// Smart phase selection algorithm
function selectNextPhase(milesFlown = 0) {
    const lastPhase = state.phaseHistory[state.phaseHistory.length - 1] || 'none';
    const lastIntensity = lastPhase !== 'none' ? phaseConfig[lastPhase].intensity : 'medium';

    // Calculate weights for each phase
    let weights = {};

    for (let phaseName in phaseConfig) {
        const config = phaseConfig[phaseName];
        let weight = 100; // Base weight

        // RULE 1: Can't follow itself
        if (!config.canFollowItself && lastPhase === phaseName) {
            weight = 0;
            continue;
        }

        // RULE 2: Can't be in recent history (last 3 phases)
        // EXCEPTION: Buildings can chain 2-3 times, so skip this check for buildings
        if (phaseName !== 'buildings' && state.phaseHistory.slice(-3).includes(phaseName)) {
            weight *= 0.1; // Drastically reduce weight
        }

        // RULE 3: HEAVILY FAVOR BUILDINGS - Core gameplay is building dodging!
        // Buildings should be ~75% of gameplay, with frequent point-gain phases
        if (phaseName === 'buildings') {
            weight *= 5.0; // MASSIVELY favor buildings phase

            // Allow buildings to chain many times
            let consecutiveBuildings = 1;
            for (let i = state.phaseHistory.length - 1; i >= 0 && state.phaseHistory[i] === 'buildings'; i--) {
                consecutiveBuildings++;
            }

            // Encourage long chains of building phases (5-8 phases = 300-480s)
            if (consecutiveBuildings < 8) {
                weight *= 1.5; // Keep building phases going
            } else {
                weight *= 0.5; // After 8 phases, allow variety
            }
        } else if (phaseName === 'mixed') {
            weight *= 2.0; // Mixed has buildings too, so boost it
        } else if (phaseName === 'rings') {
            // BOOSTED: Rings for frequent point gain opportunities
            weight *= 0.6; // More frequent than before (was 0.5)
        } else if (phaseName === 'coins') {
            // BOOSTED: Coins for frequent point gain (was 0.15 as "other")
            weight *= 0.4; // Much more frequent than before!
        } else if (phaseName === 'rings_and_coins') {
            // NEW: Combined rings+coins for MAXIMUM point gain!
            weight *= 0.5; // Balanced between rings and coins frequency
        } else {
            // Other phases (walls, breathers, etc.) remain rare
            weight *= 0.15; // Other phases are rare bonus content
        }

        // Further reduce calm/low intensity phases
        if (config.intensity === 'calm' || config.intensity === 'low') {
            weight *= 0.3; // Make breathers/calm phases rare
        }

        // RULE 4: Time since last seen
        // Phases not seen recently get boosted weight
        const timeSinceLastSeen = state.totalPhasesCompleted - phaseLastSeen[phaseName];
        if (timeSinceLastSeen > 5) {
            weight *= 2.0; // Haven't seen in a while
        } else if (timeSinceLastSeen > 3) {
            weight *= 1.5;
        }

        // RULE 5: Bonus stages should be rare (10% base chance)
        if (phaseName === 'bonus') {
            weight *= 0.15; // Make rare but possible
        }

        // RULE 6: Breathers every 3-4 phases
        if (phaseName === 'breather') {
            const phasesSinceLastBreather = state.phaseHistory.slice().reverse()
                .findIndex(p => p === 'breather');

            if (phasesSinceLastBreather >= 3 || phasesSinceLastBreather === -1) {
                weight *= 3.0; // It's been a while, encourage breather
            } else if (phasesSinceLastBreather < 2) {
                weight *= 0.2; // Too soon for another breather
            }
        }

        // RULE 7: First phase after initial breather MUST be buildings
        // This ensures players get core gameplay immediately after orientation
        const isFirstRealPhase = state.phaseHistory.length === 0 ||
                                (state.phaseHistory.length === 1 && state.phaseHistory[0] === 'breather');
        if (isFirstRealPhase) {
            if (phaseName === 'buildings') {
                weight *= 1000; // Virtually guarantee buildings as first phase
            } else if (phaseName !== 'breather') {
                weight *= 0.01; // Eliminate other phases
            }
        }

        // RULE 8: Early game adjustments (first 50 miles)
        if (milesFlown < 50) {
            if (phaseName === 'walls') weight *= 0.5; // Fewer walls early
            if (phaseName === 'breather') weight *= 0.3; // Fewer breathers early (already had initial one)
            if (phaseName === 'bonus') weight *= 0.5; // Fewer bonus stages early
        }

        // RULE 9: Late game variety (150+ miles)
        if (milesFlown >= 150) {
            if (phaseName === 'mixed') weight *= 2.0; // More variety late
            if (phaseName === 'bonus') weight *= 1.5; // More bonus stages late
        }

        // RULE 10: Boss Gauntlet triggers at specific milestones (replaces old rotating boss)
        // Trigger at 150 miles, then every 150 miles (300, 450, 600...)
        // Boss gauntlet is EXTREME - nearly unsustainable density, constant dodging
        // Boss encounters (Sky Leviathan / gauntlet) are scheduled by maybeStartBoss()
        // every 100 miles from 150, so never pick the gauntlet at random here.
        if (phaseName === 'boss_gauntlet') weight = 0;
        // The rooftop and wall runs come by the mile instead (setPieceIfDue)
        if (phaseName === 'rooftops' || phaseName === 'wallrun') weight = 0;

        // RULE 11: Intensity balancing for "extreme" phases (boss gauntlet)
        if (lastIntensity === 'extreme') {
            if (config.intensity === 'calm' || config.intensity === 'low') {
                weight *= 5.0; // Strongly prefer calm after extreme intensity
            } else if (config.intensity === 'high' || config.intensity === 'extreme') {
                weight *= 0.05; // Avoid back-to-back extreme/high
            }
        }

        // RULE 12: First 15 miles ONLY breathers and buildings
        // This creates a focused onboarding experience where players learn the core dodging mechanic
        // Rings, coins, wind, walls, and mixed phases are introduced AFTER mile 15
        if (milesFlown < 15) {
            if (phaseName !== 'breather' && phaseName !== 'buildings') {
                weight = 0; // Eliminate all non-core phases in first 15 miles
            }
        }

        weights[phaseName] = Math.max(weight, 0);
    }

    // Weighted random selection
    const totalWeight = Object.values(weights).reduce((sum, w) => sum + w, 0);
    let random = Math.random() * totalWeight;

    for (let phaseName in weights) {
        random -= weights[phaseName];
        if (random <= 0) {
            // Update tracking
            state.phaseHistory.push(phaseName);
            if (state.phaseHistory.length > 5) state.phaseHistory.shift(); // Keep last 5
            phaseLastSeen[phaseName] = state.totalPhasesCompleted;
            state.totalPhasesCompleted++;

            // Set duration (extend buildings phase for late game to create relentless feeling)
            const config = phaseConfig[phaseName];
            let minDuration = config.duration[0];
            let maxDuration = config.duration[1];

            // PHASE DURATION SCALING: Buildings phase duration increases with miles
            if (phaseName === 'buildings' && milesFlown >= 500) {
                minDuration = 240000; // 4 minutes minimum - MARATHON GAUNTLET
                maxDuration = 420000; // 7 minutes maximum - 6-8 phases worth!
            } else if (phaseName === 'buildings' && milesFlown >= 400) {
                minDuration = 180000; // 3 minutes minimum
                maxDuration = 300000; // 5 minutes maximum
            } else if (phaseName === 'buildings' && milesFlown >= 300) {
                minDuration = 120000; // 2 minutes minimum
                maxDuration = 180000; // 3 minutes maximum
            } else if (phaseName === 'buildings' && milesFlown >= 100) {
                minDuration = 45000; // 45 seconds minimum
                maxDuration = 90000; // 90 seconds maximum
            } else if (phaseName === 'buildings' && milesFlown >= 50) {
                minDuration = 40000; // 40 seconds minimum
                maxDuration = 75000; // 75 seconds maximum
            } else if (phaseName === 'buildings' && milesFlown < 20) {
                // EARLY GAME ONBOARDING: Long first buildings phase to teach dodging
                minDuration = 60000; // 1 minute minimum
                maxDuration = 120000; // 2 minutes maximum - establish "this is the game"
            }

            // Shorten breathers at ultra-late game - make relief brief
            if ((phaseName === 'breather' || phaseName === 'rings') && milesFlown >= 400) {
                minDuration = 8000; // 8 seconds (reduced from default)
                maxDuration = 12000; // 12 seconds - brief relief before back to hell
            }

            const duration = minDuration + Math.random() * (maxDuration - minDuration);

            return { phase: phaseName, duration: duration };
        }
    }

    // Fallback (shouldn't happen)
    return { phase: 'buildings', duration: 20000 };
}

// Helper: Check if all phase items collected
function allPhaseItemsCollected() {
    // Safety check: arrays might not be initialized yet
    if (typeof rings === 'undefined' || typeof walls === 'undefined' ||
        typeof coins === 'undefined' || typeof windGusts === 'undefined') {
        return false; // Not ready for phase transitions yet
    }

    switch(state.currentPhase) {
        case 'rings':
            return state.ringsSpawnedThisPhase && rings.length === 0;
        case 'walls':
            return state.wallsSpawnedThisPhase && walls.length === 0;
        case 'coins':
            return state.coinsSpawnedThisPhase && coins.length === 0;
        case 'bonus':
            return state.bonusSpawnedThisPhase && coins.length === 0 && windGusts.length === 0;
        case 'mixed':
            // For mixed phase, just check if coins are collected (time-based for buildings)
            return state.mixedSpawnedThisPhase && coins.length === 0;
        case 'breather':
            return state.breatherSetup; // Time-based only
        case 'buildings':
            return true; // Time-based with wave spawning
        case 'rooftops':
        case 'wallrun':
            return state.setPieceStarted && SET_PIECES[state.currentPhase].isDone();
        default:
            return true;
    }
}

export function advancePhase({ miles }) {
    // Phase system: Smart phase selection with intensity balancing
    const currentTime = Date.now();
    const timeIsUp = currentTime - state.phaseStartTime >= state.phaseDuration && allPhaseItemsCollected();
    // A set piece that's due cuts a long stretch of buildings short, so it comes close to its mile
    const isSetPieceWaiting = dueSetPiece(miles) && currentTime - state.phaseStartTime > 10000
        && (state.currentPhase === 'buildings' || state.currentPhase === 'mixed');
    const phaseComplete = (timeIsUp || isSetPieceWaiting)
        && barrierWalls.length === 0; // Let a wall go by first, so the next phase can't crowd it

    if (phaseComplete && !state.bossActive) {
        // Select next phase using smart algorithm (pass current miles for difficulty adjustments)
        const nextPhaseData = setPieceIfDue(miles) || selectNextPhase(Math.floor(miles));

        state.currentPhase = nextPhaseData.phase;
        state.phaseDuration = nextPhaseData.duration;
        state.phaseStartTime = currentTime;

        // Reset all phase flags
        state.ringsSpawnedThisPhase = false;
        state.wallsSpawnedThisPhase = false;
        state.coinsSpawnedThisPhase = false;
        state.ringsAndCoinsSpawnedThisPhase = false;
        state.mixedSpawnedThisPhase = false;
        state.bonusSpawnedThisPhase = false;
        state.breatherSetup = false;
        state.setPieceStarted = false;
    }
}

// Set pieces come every so many miles, after whatever was going on, instead of at random
const SET_PIECES = {
    rooftops: { isDue: isRooftopRunDue, isDone: isRooftopRunDone, start: startRooftopRun },
    wallrun: { isDue: isWallRunDue, isDone: isWallRunDone, start: startWallRun }
};
const dueSetPiece = miles => Object.keys(SET_PIECES).find(name => SET_PIECES[name].isDue(miles));

function setPieceIfDue(miles) {
    const lastPhase = state.phaseHistory[state.phaseHistory.length - 1];
    const name = dueSetPiece(miles);
    // Never right after the boss gauntlet or another set piece: there's a stretch of normal flying in between
    if (!name || lastPhase === 'boss_gauntlet' || SET_PIECES[lastPhase]) return null;
    state.phaseHistory.push(name);
    if (state.phaseHistory.length > 5) state.phaseHistory.shift();
    phaseLastSeen[name] = state.totalPhasesCompleted;
    state.totalPhasesCompleted++;
    const [low, high] = phaseConfig[name].duration;
    return { phase: name, duration: low + Math.random() * (high - low) };
}

/** Sets out a set piece once, as its phase starts. */
export function startSetPiece({ miles }) {
    const piece = SET_PIECES[state.currentPhase];
    if (!piece || state.setPieceStarted || state.bossActive) return;
    piece.start(miles);
    state.setPieceStarted = true;
}
