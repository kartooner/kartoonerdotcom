// Notices when you sit still in one spot or lane.
import { state } from './state.js';
import { walls, getWallFromPool } from './walls.js';
import { lanes, getPlayerLane } from './waves.js';
import { boxInstancedMesh, updateInstanceMatrix, getAvailableInstance } from './buildings.js';

const campingDetectionThreshold = 480; // 8 seconds at 60fps (reduced from 15s for more aggressive anti-camping)
const campingPositionThreshold = 1.0; // Movement radius to count as "camping" (reduced from 1.5 for stricter detection)
let campingThreshold = 2000; // 2 seconds (reduced from 4s for more aggressive anti-camping)

// Sitting in one spot or lane too long brings a building right at you
export function watchForCamping() {
    // Position-based camping detection (hovering in one spot)
    const distFromLastCheck = Math.sqrt(
        Math.pow(state.curX - state.lastCampCheckPosition.x, 2) +
        Math.pow(state.curY - state.lastCampCheckPosition.y, 2)
    );

    if (distFromLastCheck < campingPositionThreshold) {
        state.campingTimer++;
        if (state.campingTimer > campingDetectionThreshold && !state.campingDetected && !state.bossActive) { // the boss keeps you moving
            state.campingDetected = true;

            // Spawn alternating wall pattern to force movement
            // Create 2 wall sets that alternate high/low to push player to move
            for (let i = 0; i < 2; i++) {
                const zPos = -150 - (i * 60);
                const wallType = i % 2 === 0 ? 'high' : 'low';
                const wall = getWallFromPool(wallType, zPos);
                if (wall) walls.push(wall);
            }
        }
    } else {
        // Player moved significantly - reset
        state.campingTimer = 0;
        state.campingDetected = false;
        state.lastCampCheckPosition.x = state.curX;
        state.lastCampCheckPosition.y = state.curY;
    }

    // Anti-camping detection (backend only, no message)
    state.playerLane = getPlayerLane(state.curX);
    if (state.playerLane === state.lastPlayerLane) {
        state.timeInSameLane += 16.67; // Approximate ms per frame (60fps)
        if (state.timeInSameLane > campingThreshold && !state.antiCampingActive && !state.bossActive) {
            state.antiCampingActive = true;

            // Spawn a super tall building directly in player's lane to prevent camping
            const antiCampAvailable = getAvailableInstance('box');
            if (antiCampAvailable) {
                const antiCampBuilding = antiCampAvailable.instance;
                const index = antiCampAvailable.index;

                antiCampBuilding.active = true;
                antiCampBuilding.geometry = 'box';
                antiCampBuilding.position.x = lanes[state.playerLane]; // Player's current lane
                antiCampBuilding.scale.set(1, 2, 1); // Double height: 5 * 2 = 10 units tall
                antiCampBuilding.height = 10;
                antiCampBuilding.width = 1;
                // Position at half the scaled height to keep grounded (geometry is 5 units, scaled by 2 = 10 units)
                const groundedY = (5 * 2) / 2; // 5 units base * 2 scale / 2 = 5
                antiCampBuilding.position.y = groundedY;
                antiCampBuilding.position.z = -200; // Spawn further ahead for better visibility
                antiCampBuilding.originalY = groundedY;
                antiCampBuilding.originalScale = { x: 1, y: 2, z: 1 };
                antiCampBuilding.opacity = 0.5;
                antiCampBuilding.nearMissCredited = false;

                updateInstanceMatrix(antiCampBuilding, boxInstancedMesh, index);
            }
        }
    } else {
        state.timeInSameLane = 0;
        state.antiCampingActive = false;
        state.lastPlayerLane = state.playerLane;
    }
}
