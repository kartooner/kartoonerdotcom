// The Settings screen: pixel filter, sound and Assisted Mode.
import { state } from './state.js';
import {
    scene, camera, renderer, PIXEL_LEVEL_NAMES, pixelLevel, setPixelLevel
} from './scene.js';
import { music } from './sound.js';
import { leviathan, endBossFight } from './boss.js';

// --- SETTINGS SCREEN ---
export const settingsOverlay = document.getElementById('settings-overlay');
const pixelFilterSlider = document.getElementById('pixel-filter-slider');
const pixelFilterValue = document.getElementById('pixel-filter-value');
let settingsOpener = null;

function syncPixelFilterSlider() {
    const name = PIXEL_LEVEL_NAMES[pixelLevel];
    pixelFilterSlider.value = String(pixelLevel);
    pixelFilterSlider.setAttribute('aria-valuetext', name);
    pixelFilterValue.textContent = name[0].toUpperCase() + name.slice(1);
}

function openSettings(e) {
    settingsOpener = e && e.currentTarget;
    syncPixelFilterSlider();
    settingsOverlay.hidden = false;
    pixelFilterSlider.focus();
}

export function closeSettings() {
    settingsOverlay.hidden = true;
    // Wait for the menu underneath to be usable again (see ui.js), then go back to it
    if (settingsOpener) queueMicrotask(() => settingsOpener.focus());
}

document.querySelectorAll('.settings-open').forEach(btn => btn.addEventListener('click', openSettings));
document.getElementById('settings-back').addEventListener('click', closeSettings);
pixelFilterSlider.addEventListener('input', () => {
    setPixelLevel(parseInt(pixelFilterSlider.value, 10) || 0);
    syncPixelFilterSlider();
    renderer.render(scene, camera);
});

// All sound on or off, remembered for next time. Any future sound effects must obey this too.
const soundToggle = document.getElementById('sound-toggle');
let soundOn = true;
try { soundOn = localStorage.getItem('paperPlaneSound') !== 'off'; } catch (e) {}
function syncSoundToggle() {
    music.setEnabled(soundOn);
    soundToggle.setAttribute('aria-checked', String(soundOn));
    soundToggle.textContent = soundOn ? 'On' : 'Off';
}
soundToggle.addEventListener('click', () => {
    soundOn = !soundOn;
    try { localStorage.setItem('paperPlaneSound', soundOn ? 'on' : 'off'); } catch (e) {}
    syncSoundToggle();
});
syncSoundToggle();

// Assisted Mode toggle (takes effect immediately, even mid-run from the pause menu)
const assistedToggle = document.getElementById('assisted-toggle');
function syncAssistedToggle() {
    assistedToggle.setAttribute('aria-checked', String(state.assistedMode));
    assistedToggle.textContent = state.assistedMode ? 'On' : 'Off';
}
assistedToggle.addEventListener('click', () => {
    state.assistedMode = !state.assistedMode;
    try { localStorage.setItem('paperPlaneAssisted', state.assistedMode ? 'on' : 'off'); } catch (e) {}
    if (state.assistedMode && leviathan.phase !== 'off') endBossFight(null); // no bosses in Assisted Mode
    if (state.assistedMode && state.currentPhase === 'boss_gauntlet') state.phaseDuration = 0;
    syncAssistedToggle();
});
syncAssistedToggle();
