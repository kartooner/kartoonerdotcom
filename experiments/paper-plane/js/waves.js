// Where buildings go: the lanes, the hand-made patterns and the random ones.
import { state } from './state.js';

// --- 6. VARIED BUILDINGS (INSTANCED) - GPU OPTIMIZED ---
// Lane-based system for building placement (5 lanes)
export const lanes = [-8, -4, 0, 4, 8]; // 5 lanes across the playing field

// Seeded random number generator for procedural patterns
let gameSeed = Date.now(); // Unique seed per game session
export function seededRandom() {
    // Simple mulberry32 algorithm
    gameSeed = (gameSeed + 0x6D2B79F5) | 0;
    let t = Math.imul(gameSeed ^ (gameSeed >>> 15), 1 | gameSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Helper to get random lane position
export function getRandomLane(occupiedLanes = []) {
    const availableLanes = lanes.filter(lane => !occupiedLanes.includes(lane));
    if (availableLanes.length === 0) return lanes[Math.floor(seededRandom() * lanes.length)];
    return availableLanes[Math.floor(seededRandom() * availableLanes.length)];
}

// Algorithmic cluster generator - creates random dense patterns
// Generates grid-based patterns from overhead view:
// BBNNN  (row 1 at Z offset 0)
// NNNBN  (row 2 at Z offset -5)
// BNBNB  (row 3 at Z offset -10)
// Where B=building, N=gap (no building)
function generateProceduralWave(miles) {
    const positions = [];
    const lanes = 5; // 5 lanes (columns)

    // Determine cluster parameters based on difficulty
    let rows, density, rowSpacing;
    if (miles < 50) {
        rows = 3 + Math.floor(seededRandom() * 2); // 3-4 rows
        density = 0.30; // 30% chance per cell
        rowSpacing = 8; // 8 units between rows
    } else if (miles < 150) {
        rows = 4 + Math.floor(seededRandom() * 2); // 4-5 rows
        density = 0.40; // 40% chance per cell
        rowSpacing = 6; // 6 units between rows
    } else if (miles < 300) {
        rows = 5 + Math.floor(seededRandom() * 2); // 5-6 rows
        density = 0.50; // 50% chance per cell
        rowSpacing = 5; // 5 units between rows
    } else {
        rows = 6 + Math.floor(seededRandom() * 3); // 6-8 rows
        density = 0.60; // 60% chance per cell
        rowSpacing = 4; // 4 units between rows - super dense!
    }

    // Generate cluster grid (overhead view)
    for (let row = 0; row < rows; row++) {
        const zOffset = row * -rowSpacing; // Each row pushed back in Z

        // Ensure at least one gap per row (don't block all 5 lanes)
        const forcedGapLane = Math.floor(seededRandom() * lanes);

        for (let lane = 0; lane < lanes; lane++) {
            // Skip forced gap
            if (lane === forcedGapLane) continue;

            // Random chance to place building
            if (seededRandom() < density) {
                // Occasional wide building (2 lanes)
                const isWide = seededRandom() < 0.15 && lane < 3; // 15% chance, only lanes 0-3
                positions.push({
                    lane: lane,
                    offset: zOffset,
                    width: isWide ? 2 : 1
                });

                // Skip next lane if wide building
                if (isWide) lane++;
            }
        }
    }

    // Ensure at least 2 buildings in cluster
    if (positions.length < 2) {
        positions.push({ lane: Math.floor(seededRandom() * 5), offset: 0, width: 1 });
        positions.push({ lane: Math.floor(seededRandom() * 5), offset: -rowSpacing, width: 1 });
    }

    return positions;
}

// Helper function to determine which lane the player is in
export function getPlayerLane(xPosition) {
    // Find closest lane to player position
    let closestLane = 0;
    let minDistance = Math.abs(xPosition - lanes[0]);

    for (let i = 1; i < lanes.length; i++) {
        const distance = Math.abs(xPosition - lanes[i]);
        if (distance < minDistance) {
            minDistance = distance;
            closestLane = i;
        }
    }

    return closestLane;
}

// Define building wave patterns
export const wavePatterns = {
    breather: {
        buildings: 0,
        getPositions: () => [] // No buildings, just a breather
    },
    antiCamping: {
        buildings: 1,
        getPositions: () => [{ lane: state.playerLane, offset: 0 }] // Spawn directly in player's lane
    },
    single: {
        buildings: 1,
        getPositions: () => [{ lane: Math.floor(seededRandom() * 5), offset: 0, width: 1 }]
    },
    double: {
        buildings: 2,
        getPositions: () => {
            const lane1 = Math.floor(seededRandom() * 5);
            let lane2 = Math.floor(seededRandom() * 5);
            while (lane2 === lane1) lane2 = Math.floor(seededRandom() * 5);
            return [
                { lane: lane1, offset: 0, width: 1 },
                { lane: lane2, offset: -20, width: 1 } // Quick follow-up (was -30)
            ];
        }
    },
    // EARLY GAME DENSE PATTERNS - multiple buildings at same Z position
    double_simultaneous: {
        buildings: 2,
        getPositions: () => {
            // 2 buildings at SAME depth forcing left/right dodge
            const lane1 = Math.floor(seededRandom() * 2); // Lane 0 or 1 (left side)
            const lane2 = 3 + Math.floor(seededRandom() * 2); // Lane 3 or 4 (right side)
            return [
                { lane: lane1, offset: 0, width: 1 },
                { lane: lane2, offset: 0, width: 1 } // SAME Z - forces center navigation
            ];
        }
    },
    triple_simultaneous: {
        buildings: 3,
        getPositions: () => {
            // 3 buildings at same depth - leaves 2 lanes open
            const allLanes = [0, 1, 2, 3, 4];
            const shuffled = allLanes.sort(() => 0.5 - seededRandom());
            const selectedLanes = shuffled.slice(0, 3);
            return selectedLanes.map(lane => ({
                lane,
                offset: 0, // ALL at same Z position
                width: 1
            }));
        }
    },
    quad_simultaneous: {
        buildings: 4,
        getPositions: () => {
            // 4 buildings at same depth - leaves 1 lane open
            const openLane = Math.floor(seededRandom() * 5);
            const positions = [];
            for (let i = 0; i < 5; i++) {
                if (i !== openLane) {
                    positions.push({ lane: i, offset: 0, width: 1 });
                }
            }
            return positions;
        }
    },
    triple: {
        buildings: 3,
        getPositions: () => {
            // Pick 3 random lanes, leave 2 open
            const allLanes = [0, 1, 2, 3, 4];
            const shuffled = allLanes.sort(() => 0.5 - seededRandom());
            return shuffled.slice(0, 3).map((lane, i) => ({
                lane,
                offset: i * -25, // Tighter spacing (was -40)
                width: 1
            }));
        }
    },
    gentle_wall: {
        buildings: 3,
        getPositions: () => {
            // Block only 3 lanes, leave 2 lanes CLEARLY open (adjacent for visibility)
            const openStart = Math.floor(seededRandom() * 4); // 0-3
            const positions = [];
            for (let i = 0; i < 5; i++) {
                // Skip two adjacent lanes
                if (i !== openStart && i !== openStart + 1) {
                    positions.push({ lane: i, offset: 0, width: 1 });
                }
            }
            return positions;
        }
    },
    wall: {
        buildings: 4,
        getPositions: () => {
            // Always leave 1 lane CLEARLY open in center or edges
            const openLaneOptions = [0, 2, 4]; // Left, Center, or Right (more visible)
            const openLane = openLaneOptions[Math.floor(seededRandom() * openLaneOptions.length)];
            const positions = [];
            for (let i = 0; i < 5; i++) {
                if (i !== openLane) {
                    positions.push({ lane: i, offset: 0, width: 1 });
                }
            }
            return positions;
        }
    },
    staircase: {
        buildings: 3,
        getPositions: () => {
            // Staircase pattern forcing serpentine movement
            const direction = seededRandom() < 0.5 ? 1 : -1;
            const startLane = direction > 0 ? 0 : 4;
            const positions = [];
            for (let i = 0; i < 3; i++) {
                positions.push({
                    lane: startLane + (i * direction),
                    offset: i * -25, // Tighter spacing (was -40)
                    width: 1
                });
            }
            return positions;
        }
    },
    procedural: {
        buildings: -1, // Variable
        getPositions: (currentMiles = 0) => generateProceduralWave(currentMiles) // Use new procedural system
    },
    // Wide building patterns - appear at higher levels
    wide_single: {
        buildings: 1,
        getPositions: () => {
            // Single wide building (2 lanes), leaving 3 lanes open
            const startLane = Math.floor(seededRandom() * 4); // 0-3 (can't start at 4)
            return [{ lane: startLane, offset: 0, width: 2 }];
        }
    },
    wide_gap_regular: {
        buildings: 2,
        getPositions: () => {
            // Wide building (2 lanes), gap, regular building
            const wideStart = Math.floor(seededRandom() * 2); // 0 or 1 (lanes 0-1 or 1-2)
            const regularLanes = wideStart === 0 ? [3, 4] : [4]; // Pick from remaining lanes
            const regularLane = regularLanes[Math.floor(seededRandom() * regularLanes.length)];
            return [
                { lane: wideStart, offset: 0, width: 2 },
                { lane: regularLane, offset: -50, width: 1 }
            ];
        }
    },
    wide_sandwich: {
        buildings: 3,
        getPositions: () => {
            // Regular, wide (2 lanes), regular - creates tight corridor
            return [
                { lane: 0, offset: 0, width: 1 },
                { lane: 1, offset: -45, width: 2 },
                { lane: 4, offset: -90, width: 1 }
            ];
        }
    },
    double_wide: {
        buildings: 2,
        getPositions: () => {
            // Two wide buildings with gap - challenging but fair
            return [
                { lane: 0, offset: 0, width: 2 },
                { lane: 3, offset: -60, width: 2 }
            ];
        }
    },
    // CLUSTER PATTERNS - Dense groups that feel like random obstacles
    cluster_left: {
        buildings: 3,
        getPositions: () => {
            // Tight cluster on left side (lanes 0-2)
            return [
                { lane: 0, offset: 0, width: 1 },
                { lane: 1, offset: -8, width: 1 },
                { lane: 2, offset: -5, width: 1 }
            ];
        }
    },
    cluster_right: {
        buildings: 3,
        getPositions: () => {
            // Tight cluster on right side (lanes 2-4)
            return [
                { lane: 2, offset: 0, width: 1 },
                { lane: 3, offset: -8, width: 1 },
                { lane: 4, offset: -5, width: 1 }
            ];
        }
    },
    cluster_center: {
        buildings: 4,
        getPositions: () => {
            // Dense center cluster (lanes 1-3)
            return [
                { lane: 1, offset: 0, width: 1 },
                { lane: 2, offset: -5, width: 1 },
                { lane: 2, offset: -12, width: 1 },
                { lane: 3, offset: -8, width: 1 }
            ];
        }
    },
    cluster_scattered: {
        buildings: 5,
        getPositions: () => {
            // Scattered dense cluster across all lanes
            const lanes = [0, 1, 2, 3, 4];
            const shuffled = lanes.sort(() => 0.5 - seededRandom());
            return [
                { lane: shuffled[0], offset: 0, width: 1 },
                { lane: shuffled[1], offset: -6, width: 1 },
                { lane: shuffled[2], offset: -10, width: 1 },
                { lane: shuffled[3], offset: -4, width: 1 },
                { lane: shuffled[4], offset: -15, width: 1 }
            ];
        }
    },
    cluster_dense: {
        buildings: 6,
        getPositions: () => {
            // Super dense cluster - weaving required
            return [
                { lane: 0, offset: 0, width: 1 },
                { lane: 1, offset: -5, width: 1 },
                { lane: 4, offset: -3, width: 1 },
                { lane: 2, offset: -10, width: 1 },
                { lane: 3, offset: -7, width: 1 },
                { lane: 1, offset: -15, width: 1 }
            ];
        }
    },
    // MIXED GEOMETRY PATTERNS - Variety with different building types
    mixed_cone_box: {
        buildings: 2,
        getPositions: () => {
            // Box on one side, pyramid/cone on the other - b(r)xxxb(c)
            const boxLane = Math.floor(seededRandom() * 2); // 0 or 1 (left side)
            const coneLane = 3 + Math.floor(seededRandom() * 2); // 3 or 4 (right side)
            return [
                { lane: boxLane, offset: 0, width: 1, type: 'box' },
                { lane: coneLane, offset: 0, width: 1, type: 'pyramid' }
            ];
        }
    },
    mixed_cone_gap_box: {
        buildings: 2,
        getPositions: () => {
            // Box, gap, pyramid - b(r)xxb(c)x or similar
            const lanes = [0, 1, 2, 3, 4];
            const shuffled = lanes.sort(() => 0.5 - seededRandom());
            return [
                { lane: shuffled[0], offset: 0, width: 1, type: 'box' },
                { lane: shuffled[1], offset: 0, width: 1, type: 'pyramid' }
            ];
        }
    },
    cone_solo: {
        buildings: 1,
        getPositions: () => {
            // Just a pyramid - b(c)xxxx
            return [{ lane: Math.floor(seededRandom() * 5), offset: 0, width: 1, type: 'pyramid' }];
        }
    },
    cylinder_solo: {
        buildings: 1,
        getPositions: () => {
            // Just a cylinder for variety
            return [{ lane: Math.floor(seededRandom() * 5), offset: 0, width: 1, type: 'cylinder' }];
        }
    },
    mixed_variety: {
        buildings: 3,
        getPositions: () => {
            // Mix of all three types
            const types = ['box', 'pyramid', 'cylinder'];
            const lanes = [0, 1, 2, 3, 4];
            const shuffled = lanes.sort(() => 0.5 - seededRandom());
            return [
                { lane: shuffled[0], offset: 0, width: 1, type: types[0] },
                { lane: shuffled[1], offset: 0, width: 1, type: types[1] },
                { lane: shuffled[2], offset: 0, width: 1, type: types[2] }
            ];
        }
    },
    mixed_cylinders: {
        buildings: 2,
        getPositions: () => {
            // Two cylinders spread out
            const lane1 = Math.floor(seededRandom() * 2); // Left side
            const lane2 = 3 + Math.floor(seededRandom() * 2); // Right side
            return [
                { lane: lane1, offset: 0, width: 1, type: 'cylinder' },
                { lane: lane2, offset: 0, width: 1, type: 'cylinder' }
            ];
        }
    }
};

// Get wave pattern based on level
export function getWavePattern(level) {
    const rand = seededRandom(); // Use seeded random for consistency

    // Use procedural generation for most patterns
    // Keep some classic patterns for variety
    if (level <= 2) {
        // Early levels: CLUSTER PATTERNS that feel like random dense obstacles
        // Mix clusters with simultaneous patterns for variety
        if (rand < 0.12) return 'cluster_left';         // 12% left cluster
        if (rand < 0.24) return 'cluster_right';        // 12% right cluster
        if (rand < 0.35) return 'cluster_center';       // 11% center cluster
        if (rand < 0.45) return 'cluster_scattered';    // 10% scattered cluster
        if (rand < 0.53) return 'double_simultaneous';  // 8% two simultaneous
        if (rand < 0.61) return 'triple_simultaneous';  // 8% three simultaneous
        if (rand < 0.68) return 'quad_simultaneous';    // 7% four simultaneous
        if (rand < 0.74) return 'wide_single';          // 6% wide single
        if (rand < 0.80) return 'mixed_cone_box';       // 6% cone + box
        if (rand < 0.85) return 'cone_solo';            // 5% solo cone
        if (rand < 0.90) return 'cylinder_solo';        // 5% solo cylinder
        if (rand < 0.95) return 'mixed_variety';        // 5% mixed types
        return 'wide_gap_regular'; // 5% wide + gap
    } else if (level <= 5) {
        // Mid levels: Mix clusters with classic patterns
        if (rand < 0.05) return 'breather';         // 5% breather
        if (rand < 0.14) return 'cluster_left';     // 9% left cluster
        if (rand < 0.23) return 'cluster_right';    // 9% right cluster
        if (rand < 0.32) return 'cluster_center';   // 9% center cluster
        if (rand < 0.41) return 'wall';             // 9% wall
        if (rand < 0.50) return 'staircase';        // 9% staircase
        if (rand < 0.58) return 'wide_single';      // 8% wide single
        if (rand < 0.66) return 'wide_gap_regular'; // 8% wide + gap
        if (rand < 0.73) return 'mixed_cone_box';   // 7% cone + box
        if (rand < 0.79) return 'mixed_variety';    // 6% mixed types
        if (rand < 0.84) return 'cone_solo';        // 5% solo cone
        if (rand < 0.89) return 'mixed_cylinders';  // 5% cylinders
        return 'procedural'; // 11% procedural
    } else {
        // Late levels: Dense clusters + procedural chaos + geometry variety
        if (rand < 0.05) return 'breather';         // 5% breather
        if (rand < 0.13) return 'cluster_dense';    // 8% super dense cluster
        if (rand < 0.21) return 'cluster_scattered'; // 8% scattered cluster
        if (rand < 0.28) return 'cluster_center';   // 7% center cluster
        if (rand < 0.35) return 'wall';             // 7% wall
        if (rand < 0.41) return 'wide_single';      // 6% wide single
        if (rand < 0.47) return 'wide_gap_regular'; // 6% wide + gap
        if (rand < 0.52) return 'wide_sandwich';    // 5% wide sandwich
        if (rand < 0.56) return 'double_wide';      // 4% double wide
        if (rand < 0.62) return 'mixed_variety';    // 6% mixed types
        if (rand < 0.67) return 'mixed_cone_box';   // 5% cone + box
        if (rand < 0.72) return 'mixed_cylinders';  // 5% cylinders
        if (rand < 0.76) return 'cone_solo';        // 4% solo cone
        return 'procedural'; // 24% procedural
    }
}
