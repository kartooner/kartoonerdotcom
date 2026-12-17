// What you can buy at a checkpoint, and what each upgrade does.
import { state } from './state.js';
import { isMobile } from './scene.js';
import { uiControls } from './ui.js';
import { shipGroup, originalPlaneColor, paperMat, changePlaneShape } from './plane.js';

// Abilities system
export const abilities = {
    thrusters: {
        name: 'Add Thrusters',
        cost: 150,
        owned: false,
        description: 'Increases flight speed for faster travel'
    },
    randomColor: {
        name: 'Random Color',
        cost: 100,
        owned: false,
        description: 'Changes your plane to a random color'
    },
    changeShape: {
        name: 'Change Plane Shape',
        cost: 200,
        owned: false,
        description: 'Morphs your plane into a different primitive form'
    },
    smallPlane: {
        name: 'Small Plane',
        cost: 175,
        owned: false,
        description: 'Shrinks your plane for tighter maneuvers'
    },
    coinMagnet: {
        name: 'Coin Magnet',
        cost: 250,
        owned: false,
        description: 'Auto-collect nearby coins for 90 seconds'
    },
    barrelRollUpgrade: {
        name: 'Barrel Roll',
        cost: 400,
        owned: false,
        description: 'Double-tap to roll'
    },
    increaseDifficulty: {
        name: 'Increase Difficulty',
        cost: 500,
        owned: false,
        description: 'More buildings spawn, fewer rings appear'
    },
    invincibility: {
        name: 'Invincibility',
        cost: 250,
        owned: false,
        description: 'Become invincible for 2 minutes - flash yellow like Mario'
    },
    shields: {
        name: 'Shields',
        cost: 200,
        owned: false,
        description: 'Adds 2-hit shield protection - collect green capsules to restore'
    }
};

// Invincibility system
export let invincibilityActive = false;
let invincibilityEndTime = 0;
let invincibilityPulsePhase = 0;

// Coin magnet timer system (time-limited ability)
export let coinMagnetActive = false;
let coinMagnetEndTime = 0;
export const coinMagnetRadius = 5.0; // Auto-collect coins within this radius

export function purchaseAbility(abilityKey) {
    const ability = abilities[abilityKey];

    // Cosmetic upgrades (color/shape/size) can be purchased multiple times
    const isCosmetic = abilityKey === 'randomColor' || abilityKey === 'changeShape' || abilityKey === 'smallPlane';

    // First checkpoint is free, subsequent checkpoints cost points
    const isFree = state.isFirstCheckpoint && !ability.owned;
    const canPurchase = isFree || (state.score >= ability.cost && (isCosmetic || !ability.owned));

    if (canPurchase) {
        if (!isFree) {
            state.score -= ability.cost;
        }

        // Mark as owned (cosmetic upgrades stay purchasable via the isCosmetic check above)
        ability.owned = true;

        // Disable first checkpoint bonus after first upgrade
        if (state.isFirstCheckpoint) {
            state.isFirstCheckpoint = false;
        }

        // Apply ability effect
        applyAbilityEffect(abilityKey);

        // Track upgrade for potential loss (risk/reward) - but not cosmetics multiple times
        if (!isCosmetic || !state.activeUpgrades.includes(abilityKey)) {
            state.activeUpgrades.push(abilityKey);
        }

    }
    return canPurchase;
}

function applyAbilityEffect(abilityKey) {
    switch(abilityKey) {
        case 'thrusters':
            state.baseSpeed = isMobile ? 0.825 : 1.0;
            break;
        case 'randomColor':
            // 8 colors - NEVER includes original teal (0x008080)
            const colors = [
                0xff0000,  // Red
                0x00ff00,  // Green
                0x0000ff,  // Blue
                0xffff00,  // Yellow
                0xff00ff,  // Magenta
                0x00ffff,  // Cyan
                0xff8800,  // Orange
                0xff1493   // Deep Pink
            ];
            const randomColor = colors[Math.floor(Math.random() * colors.length)];
            paperMat.color.setHex(randomColor);
            break;
        case 'changeShape':
            // Change to random plane shape
            const planeTypes = ['dart', 'glider', 'stunt'];
            const randomType = planeTypes[Math.floor(Math.random() * planeTypes.length)];
            changePlaneShape(randomType);
            break;
        case 'smallPlane':
            // Scale plane to 0.65x size (smaller for tighter maneuvers)
            shipGroup.scale.set(0.65, 0.65, 0.65);
            break;
        case 'coinMagnet':
            coinMagnetActive = true;
            coinMagnetEndTime = Date.now() + 90000; // 90 seconds
            break;
        case 'barrelRollUpgrade':
            // Barrel roll is now enabled (already exists in code)
            break;
        case 'increaseDifficulty':
            // Increase difficulty (handled in spawn logic)
            break;
        case 'invincibility':
            invincibilityActive = true;
            invincibilityEndTime = Date.now() + 120000; // 2 minutes (120 seconds)
            invincibilityPulsePhase = 0;
            break;
        case 'shields':
            state.shieldActive = true;
            state.shieldHits = 0;
            uiControls.updateShieldBar(state.shieldActive, state.shieldHits);
            break;
    }
}

export function removeUpgrade(abilityKey) {
    if (!abilities[abilityKey]) return;

    // Revert the upgrade effect
    switch(abilityKey) {
        case 'thrusters':
            state.baseSpeed = isMobile ? 0.33 : 0.48; // Revert to base speed
            break;
        case 'randomColor':
            paperMat.color.setHex(originalPlaneColor); // Revert to original teal
            break;
        case 'changeShape':
            changePlaneShape('dart'); // Revert to dart shape
            break;
        case 'smallPlane':
            // Restore normal plane size
            shipGroup.scale.set(1.0, 1.0, 1.0);
            break;
        case 'coinMagnet':
            coinMagnetActive = false;
            coinMagnetEndTime = 0;
            break;
        case 'barrelRollUpgrade':
            // Can't really disable barrel roll mid-animation,
            // but we can mark it as not owned
            break;
        case 'increaseDifficulty':
            // Difficulty changes are applied during spawn,
            // so just marking as not owned will revert it
            break;
        case 'invincibility':
            invincibilityActive = false;
            invincibilityEndTime = 0;
            paperMat.color.setHex(originalPlaneColor); // Revert to original teal
            break;
        case 'shields':
            state.shieldActive = false;
            state.shieldHits = 0;
            uiControls.updateShieldBar(state.shieldActive, state.shieldHits);
            break;
    }

    // Mark ability as not owned
    abilities[abilityKey].owned = false;

    // Remove from active upgrades
    const index = state.activeUpgrades.indexOf(abilityKey);
    if (index > -1) {
        state.activeUpgrades.splice(index, 1);
    }

    // Update flag

    // Show message
    state.crashMessage = `UPGRADE LOST: ${abilities[abilityKey].name.toUpperCase()}`;
    state.crashMessageTimer = 90;
}

export function updateTimedUpgrades() {
    // Invincibility pulsating yellow effect (like Mario)
    if (invincibilityActive) {
        // Check if invincibility expired
        if (Date.now() >= invincibilityEndTime) {
            invincibilityActive = false;
            paperMat.color.setHex(originalPlaneColor); // Revert to original teal
        } else {
            // Pulsate between yellow and original color
            invincibilityPulsePhase += 0.15; // Speed of pulsing
            const pulseValue = Math.sin(invincibilityPulsePhase) * 0.5 + 0.5; // 0 to 1

            // Blend between teal (0x008080) and yellow (0xffff00)
            const tealR = 0x00, tealG = 0x80, tealB = 0x80;
            const yellowR = 0xff, yellowG = 0xff, yellowB = 0x00;

            const r = Math.floor(tealR + (yellowR - tealR) * pulseValue);
            const g = Math.floor(tealG + (yellowG - tealG) * pulseValue);
            const b = Math.floor(tealB + (yellowB - tealB) * pulseValue);

            paperMat.color.setRGB(r / 255, g / 255, b / 255);
        }
    }

    // Check if coin magnet expired
    if (coinMagnetActive && Date.now() >= coinMagnetEndTime) {
        coinMagnetActive = false;
        abilities.coinMagnet.owned = false;
        state.crashMessage = 'COIN MAGNET EXPIRED';
        state.crashMessageTimer = 60;
    }
}
