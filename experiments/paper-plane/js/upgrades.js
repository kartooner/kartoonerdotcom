// What you can buy at a checkpoint, and what each upgrade does.
// Everything here lasts for this run at most. Things you keep are in hangar.js.
import { state, maxLives } from './state.js';
import { isMobile } from './scene.js';
import { uiControls } from './ui.js';
import { shipGroup } from './plane.js';

const NORMAL_SPEED = isMobile ? 0.33 : 0.48;
const THRUSTER_SPEED = isMobile ? 0.825 : 1.0;
const MAGNET_SECONDS = 90;
const SHIELD_SECONDS = 30;
const CAPSULE_SECONDS = 10;
const HEAD_START_STREAK = 4;

export const coinMagnetRadius = 5.0; // Pulls in coins this close
export const isMagnetOn = () => state.magnetSeconds > 0;

// Each checkpoint offers one of each size: small, power and big.
// owned: you have it right now, so it isn't offered again until it runs out.
export const abilities = {
    extraHeart: {
        name: 'Extra heart', size: 'small', cost: 10,
        description: '+1 heart',
        start() {
            state.currentHealth++;
            uiControls.updateHealthBar(state.currentHealth);
        }
    },
    ringHeadStart: {
        name: 'Ring bonus', size: 'small', cost: 12,
        description: 'Your next ring pays 7 coins',
        isOwned: () => state.ringStreak >= HEAD_START_STREAK,
        start() { state.ringStreak = HEAD_START_STREAK; }
    },
    fastLane: {
        name: 'Double coins', size: 'small', cost: 10,
        description: 'But you fly faster',
        isOwned: () => state.fastLane,
        start() { state.fastLane = true; },
        stop() { state.fastLane = false; }
    },
    shield: {
        name: 'Shield', size: 'power', cost: 30,
        description: `Smash anything for ${SHIELD_SECONDS} sec`,
        isOwned: () => state.shieldSeconds > 0,
        start() {
            state.hasShield = true; // Capsules only turn up once you've bought one
            state.shieldSeconds = SHIELD_SECONDS;
        },
        stop() {
            state.hasShield = false;
            state.shieldSeconds = 0;
        }
    },
    coinMagnet: {
        name: 'Coin magnet', size: 'power', cost: 25,
        description: `Pulls in coins for ${MAGNET_SECONDS} sec`,
        isOwned: isMagnetOn,
        start() { state.magnetSeconds = MAGNET_SECONDS; },
        stop() { state.magnetSeconds = 0; }
    },
    smallPlane: {
        name: 'Small plane', size: 'power', cost: 25,
        description: 'Harder to hit',
        isOwned: () => shipGroup.scale.x < 1,
        start() { shipGroup.scale.setScalar(0.65); },
        stop() { shipGroup.scale.setScalar(1); }
    },
    barrelRoll: {
        name: 'Barrel roll', size: 'power', cost: 30,
        description: 'Double-tap to dodge',
        isOwned: () => state.canBarrelRoll,
        start() { state.canBarrelRoll = true; },
        stop() { state.canBarrelRoll = false; }
    },
    thrusters: {
        name: 'Thrusters', size: 'power', cost: 25,
        description: 'Fly twice as fast',
        isOwned: () => state.baseSpeed > NORMAL_SPEED,
        start() { state.baseSpeed = THRUSTER_SPEED; },
        stop() { state.baseSpeed = NORMAL_SPEED; }
    },
    extraLife: {
        name: 'Extra life', size: 'big', cost: 60,
        description: '+1 life',
        isOwned: () => state.currentLives > maxLives,
        start() { state.currentLives++; }
    },
    coinInsurance: {
        name: 'Coin insurance', size: 'big', cost: 35,
        description: 'Lose a life, keep coins',
        isOwned: () => state.coinsInsured,
        start() { state.coinsInsured = true; },
        stop() { state.coinsInsured = false; }
    }
};

/** Caught a green capsule: a little more shield. */
export function chargeShield() {
    state.shieldSeconds += CAPSULE_SECONDS;
    state.crashMessage = `SHIELD +${CAPSULE_SECONDS} SECONDS`;
    state.crashMessageTimer = 60;
}

const isOwned = key => !!abilities[key].isOwned && abilities[key].isOwned();

// Assisted Mode never takes lives or coins, so there's nothing to insure
const isUseful = key => !(state.assistedMode && abilities[key].size === 'big');

/** Three things to pick from. The first checkpoint is a gift, so it's the three easiest to like. */
export function pickOffers() {
    if (state.isFirstCheckpoint) return ['extraHeart', 'shield', 'coinMagnet'];
    const pick = keys => keys[Math.floor(Math.random() * keys.length)];
    const open = Object.keys(abilities).filter(key => !isOwned(key) && isUseful(key));
    const offers = ['small', 'power', 'big'].map(size => pick(open.filter(key => abilities[key].size === size)));
    return offers.filter(Boolean);
}

export const priceOf = key => state.isFirstCheckpoint ? 0 : abilities[key].cost;

/** Returns false when you can't afford it. */
export function purchaseAbility(key) {
    const price = priceOf(key);
    if (state.wallet < price || isOwned(key)) return false;
    state.wallet -= price;
    state.isFirstCheckpoint = false;
    abilities[key].start();
    return true;
}

/** Back to a plain plane. */
export function clearUpgrades() {
    Object.values(abilities).forEach(ability => ability.stop && ability.stop());
}

// Counted in flying time, so they don't run out while the game is paused
export function updateTimedUpgrades({ deltaTime, miles }) {
    const seconds = deltaTime / 60;
    if (state.magnetSeconds > 0) {
        state.magnetSeconds -= seconds;
        if (state.magnetSeconds <= 0) sayRanOut('COIN MAGNET');
    }
    if (state.shieldSeconds > 0) {
        state.shieldSeconds -= seconds;
        if (state.shieldSeconds <= 0) {
            state.shieldSeconds = 0;
            state.nextCapsuleMile = miles + 8 + Math.random() * 4;
            sayRanOut('SHIELD');
            // It can run out halfway through a building
            state.gracePeriodActive = true;
            state.gracePeriodEndTime = Date.now() + 1000;
        }
    }
    uiControls.updateShieldBar(Math.ceil(state.shieldSeconds));
}

function sayRanOut(what) {
    state.crashMessage = `${what} RAN OUT`;
    state.crashMessageTimer = 60;
}
