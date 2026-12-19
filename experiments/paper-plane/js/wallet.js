// Coins: what you earn, what you risk, and what you keep.
// The wallet is what you're carrying this run. Spend it at checkpoints, or hold on:
// it goes into the bank when the run ends, and the bank buys things in the hangar.
// Lose a life and half the wallet is gone.
import { state } from './state.js';
import { uiControls } from './ui.js';
import { spawnCoinSparkles } from './effects.js';
import { weatherRingBonus } from './weather.js';

// What a ring pays: 3 for the first, one more for each ring in a row, up to 8
const FIRST_RING_PAYS = 3;
const BEST_RING_PAYS = 8;

const BANK_KEY = 'paperPlaneBank';
const CARRIED_KEY = 'paperPlaneCarried';

// Storage can throw (private browsing); coins then last until you close the page
function load(key) {
    try { return parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { return 0; }
}
function save(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (e) {}
}

/** Coins saved up for the hangar. */
export let bank = load(BANK_KEY);

// Closed the game in the middle of a run? Those coins are still yours.
const leftOver = load(CARRIED_KEY);
if (leftOver > 0) {
    bank += leftOver;
    save(BANK_KEY, bank);
    save(CARRIED_KEY, 0);
}
document.addEventListener('visibilitychange', () => save(CARRIED_KEY, document.hidden ? state.wallet : 0));

// The total shows up under the miles for a moment, then gets out of the way
function showWallet() {
    const { scoreBonusUI } = uiControls.elements;
    scoreBonusUI.innerText = coinCount(state.wallet);
    scoreBonusUI.style.opacity = '1';
    state.bonusFadeTimer = 90;
}

export const coinCount = n => `${n} ${n === 1 ? 'coin' : 'coins'}`;

/** Adds coins to the wallet and returns how many (Fast lane pays double). */
export function earnCoins(amount) {
    const earned = amount * (state.fastLane ? 2 : 1);
    state.wallet += earned;
    showWallet();
    return earned;
}

/** Flew through a ring. Rings in a row pay more each time, until you crash. */
export function earnRing(isRare) {
    state.ringStreak++;
    const pays = Math.min(FIRST_RING_PAYS + state.ringStreak - 1, BEST_RING_PAYS);
    const earned = earnCoins(pays * (isRare ? 2 : 1) * weatherRingBonus()); // aurora doubles
    if (state.ringStreak > 1) {
        state.levelUpMessage = `${state.ringStreak} RINGS IN A ROW +${earned}`;
        state.levelUpMessageTimer = 60;
    }
}

export function endRingStreak() {
    state.ringStreak = 0;
}

/** Lost a life: half the wallet falls out, unless it's insured. Returns what to say about it. */
export function dropCoins() {
    if (state.wallet === 0) return '';
    if (state.coinsInsured) {
        state.coinsInsured = false;
        return 'COINS SAFE!';
    }
    const dropped = Math.ceil(state.wallet / 2);
    state.wallet -= dropped;
    spawnCoinSparkles(state.curX, state.curY, 3.5);
    showWallet();
    return `DROPPED ${coinCount(dropped).toUpperCase()}`;
}

/** The run is over, so everything you're still carrying is yours to keep. */
export function bankWallet() {
    state.coinsSaved = state.wallet;
    if (state.wallet === 0) return;
    bank += state.wallet;
    state.wallet = 0;
    save(BANK_KEY, bank);
}

/** Pays from the bank. Returns false when there isn't enough. */
export function spendFromBank(cost) {
    if (bank < cost) return false;
    bank -= cost;
    save(BANK_KEY, bank);
    return true;
}
