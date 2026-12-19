// The hangar: planes you buy once and keep. Paid for from the bank (wallet.js).
import { scene, camera, renderer } from './scene.js';
import { changePlaneShape, setPlaneColor } from './plane.js';
import { bank, coinCount, spendFromBank } from './wallet.js';

// Cheapest first. The first one is free. How each one flies is in plane.js.
const PLANES = [
    { key: 'dart', name: 'Dart', price: 0, color: '#008080', note: 'Balanced', outline: 'M50 5 90 90 58 84 50 92 42 84 10 90Z' },
    { key: 'glider', name: 'Glider', price: 100, color: '#ffd000', note: 'Turns fast', outline: 'M50 12 92 45 98 88 50 84 2 88 8 45Z' },
    { key: 'stunt', name: 'Stunt plane', price: 200, color: '#ff3ea5', note: 'Hard to hit', outline: 'M50 8 72 55 78 92 50 86 22 92 28 55Z' }
];

const HANGAR_KEY = 'paperPlaneHangar';
const owned = new Set([PLANES[0].key]);
let flying = PLANES[0];
try {
    const saved = JSON.parse(localStorage.getItem(HANGAR_KEY)) || {};
    (saved.owned || []).forEach(key => owned.add(key));
    flying = PLANES.find(plane => plane.key === saved.flying && owned.has(plane.key)) || flying;
} catch (e) {}

function saveHangar() {
    try { localStorage.setItem(HANGAR_KEY, JSON.stringify({ owned: [...owned], flying: flying.key })); } catch (e) {}
}

function rollOut() {
    changePlaneShape(flying.key);
    setPlaneColor(flying.color);
}

/** What to save for next, in a few words. Shown at the end of a run. */
export function nextGoal() {
    const next = PLANES.find(plane => !owned.has(plane.key));
    if (!next) return 'You own every plane in the hangar.';
    const short = next.price - bank;
    if (short <= 0) return `You can get the ${next.name} now.`;
    return `${short} more ${short === 1 ? 'coin' : 'coins'} for the ${next.name}.`;
}

// --- HANGAR SCREEN ---
export const hangarOverlay = document.getElementById('hangar-overlay');
const balance = document.getElementById('hangar-balance');
const startButton = document.getElementById('hangar-button');
let opener = null;

const cards = PLANES.map(plane => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'ability-card hangar-item';
    card.innerHTML = `
        <svg viewBox="0 0 100 100" aria-hidden="true"><path fill="${plane.color}" d="${plane.outline}"/><path d="M50 10V86"/></svg>
        <span class="ability-name">${plane.name}</span>
        <span class="ability-description">${plane.note}</span>
        <span class="ability-cost"></span>`;
    card.addEventListener('click', () => choose(plane));
    document.getElementById('hangar-planes').appendChild(card);
    return { card, plane };
});

// Flies it, and pays for it first if it isn't yours yet
function choose(plane) {
    if (!owned.has(plane.key)) {
        if (!spendFromBank(plane.price)) return;
        owned.add(plane.key);
    }
    flying = plane;
    saveHangar();
    rollOut();
    renderer.render(scene, camera); // The plane waiting behind the start screen
    drawHangar();
}

function drawHangar() {
    balance.textContent = `You have ${coinCount(bank)}`;
    startButton.textContent = bank > 0 ? `Hangar: ${coinCount(bank)}` : 'Hangar';
    for (const { card, plane } of cards) {
        const isYours = owned.has(plane.key);
        card.disabled = !isYours && bank < plane.price;
        card.setAttribute('aria-pressed', String(plane === flying));
        card.querySelector('.ability-cost').textContent = plane === flying ? 'Selected'
            : isYours ? 'Owned'
            : coinCount(plane.price);
    }
}

export function closeHangar() {
    hangarOverlay.hidden = true;
    // Wait for the menu underneath to be usable again (see ui.js), then go back to it
    if (opener) queueMicrotask(() => opener.focus());
}

document.querySelectorAll('.hangar-open').forEach(button => button.addEventListener('click', e => {
    opener = e.currentTarget;
    drawHangar();
    hangarOverlay.hidden = false;
    hangarOverlay.scrollTop = 0;
    document.getElementById('hangar-back').focus({ preventScroll: true });
}));
document.getElementById('hangar-back').addEventListener('click', closeHangar);

/** Coins may have moved since the start screen was last up. */
export const refreshHangar = drawHangar;

rollOut();
drawHangar();
