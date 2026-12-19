// Touch, mouse and keyboard.
import { state } from './state.js';
import { container, isMobile } from './scene.js';
import { uiControls } from './ui.js';
import { settingsOverlay, closeSettings } from './settings.js';
import { hangarOverlay, closeHangar } from './hangar.js';
import { toggleDebugOverlay } from './debug.js';

const gameContainer = document.getElementById('game-container');

// Prevent pinch zoom on mobile
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('gesturechange', e => e.preventDefault());
document.addEventListener('gestureend', e => e.preventDefault());

// Prevent double-tap zoom (but allow barrel roll in game area)
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
    const now = (new Date()).getTime();
    if (now - lastTouchEnd <= 300 && !gameContainer.contains(e.target)) {
        e.preventDefault();
    }
    lastTouchEnd = now;
}, false);
let isInteracting = false;
let lastTapTime = 0;

// Keyboard controls
const keys = { left: false, right: false, up: false, down: false };

const handleMove = (x, y) => {
    const rect = container.getBoundingClientRect();
    // Constrain to lane boundaries (-8 to +8) for both mobile and desktop
    // This prevents escaping outside viewport to avoid obstacles
    state.targetX = (((x - rect.left) / rect.width) * 2 - 1) * 8;
    state.targetY = 2.5 + (-((y - rect.top) / rect.height) * 2 + 1) * (isMobile ? 2.5 : 3);
};

const startInteraction = (x, y) => {
    isInteracting = true;
    handleMove(x, y);
};

const endInteraction = () => {
    isInteracting = false;
};

// Mouse events
container.addEventListener('mousedown', e => startInteraction(e.clientX, e.clientY));
container.addEventListener('mousemove', e => { if(isInteracting) handleMove(e.clientX, e.clientY); });
window.addEventListener('mouseup', endInteraction);

// Touch events with better mobile support
container.addEventListener('touchstart', e => {
    e.preventDefault();
    startInteraction(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: false });

container.addEventListener('touchmove', e => {
    e.preventDefault();
    if(isInteracting) handleMove(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: false });

container.addEventListener('touchend', e => {
    e.preventDefault();
    endInteraction();
}, { passive: false });

// KEYBOARD CONTROLS (Arrow keys + WASD)
window.addEventListener('keydown', e => {
    // Let buttons, links and sliders use their own keys (Space presses a button)
    if (e.key !== 'Escape' && e.target.closest && e.target.closest('button, a, input')) return;
    if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') keys.left = true;
    if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') keys.right = true;
    if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') keys.up = true;
    if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') keys.down = true;
    if (e.key === ' ') {
        e.preventDefault();
        state.speedBoostActive = true;
    }
    if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        uiControls.toggleFullscreen();
    }
    // ESC to pause/unpause
    if (e.key === 'Escape') {
        e.preventDefault();
        if (!settingsOverlay.hidden) {
            closeSettings(); // Back out of Settings first
        } else if (!hangarOverlay.hidden) {
            closeHangar();
        } else if (state.isPaused && !state.checkpointActive) {
            // Resume if already paused
            document.getElementById('resume-button').click();
        } else if (state.animationRunning && !state.checkpointActive) {
            // Trigger pause menu
            document.getElementById('pause-button').click();
        }
    }
    // F3 for debug overlay (Minecraft-style)
    if (e.key === 'F3' || e.code === 'F3') {
        e.preventDefault();
        toggleDebugOverlay();
    }
});

window.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') keys.left = false;
    if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') keys.right = false;
    if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') keys.up = false;
    if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') keys.down = false;
    if (e.key === ' ') state.speedBoostActive = false;
});

// Fullscreen change handler - pause game when exiting fullscreen
const handleFullscreenChange = () => {
    const isFullscreen = !!(document.fullscreenElement ||
                           document.webkitFullscreenElement ||
                           document.mozFullScreenElement ||
                           document.msFullscreenElement);

    // If we just exited fullscreen and game is running, pause it
    if (!isFullscreen && state.animationRunning && !state.isPaused && !state.checkpointActive) {
        document.getElementById('pause-button').click();
    }
};

// Listen for all fullscreen change events (cross-browser)
document.addEventListener('fullscreenchange', handleFullscreenChange);
document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
document.addEventListener('mozfullscreenchange', handleFullscreenChange);
document.addEventListener('MSFullscreenChange', handleFullscreenChange);

// BARREL ROLL - Double click/tap (requires upgrade)
const ROLL_REST_MS = 2000; // You're safe while rolling, so you can't roll nonstop
let nextRollAt = 0;
const triggerBarrelRoll = () => {
    if (!state.barrelRollActive && state.canBarrelRoll && Date.now() >= nextRollAt) {
        nextRollAt = Date.now() + ROLL_REST_MS;
        state.barrelRollActive = true;
        state.barrelRollProgress = 0;
    }
};

// Mouse: double click for a barrel roll (if upgraded)
let lastClickTime = 0;
container.addEventListener('click', e => {
    const currentTime = new Date().getTime();
    const clickGap = currentTime - lastClickTime;

    if (clickGap < 300 && clickGap > 0) {
        // Double click - barrel roll
        e.preventDefault();
        triggerBarrelRoll();
    }
    lastClickTime = currentTime;
});

// Touch: double tap for a barrel roll (if upgraded)
container.addEventListener('touchstart', e => {
    const currentTime = new Date().getTime();
    const tapGap = currentTime - lastTapTime;

    if (tapGap < 300 && tapGap > 0) {
        // Double tap - barrel roll
        e.preventDefault();
        triggerBarrelRoll();
    }
    lastTapTime = currentTime;
});

export function steerWithKeys({ deltaTime }) {
    // Keyboard controls with deltaTime for smooth frame-rate independent movement
    // Reduced speed for less finicky, more controlled movement
    const keyboardSpeed = 0.3 * deltaTime;
    if (keys.left) state.targetX -= keyboardSpeed;
    if (keys.right) state.targetX += keyboardSpeed;
    if (keys.up) state.targetY += keyboardSpeed * 0.67;
    if (keys.down) state.targetY -= keyboardSpeed * 0.67;

    // Clamp targets to viewport bounds (match lane boundaries)
    state.targetX = Math.max(-8, Math.min(8, state.targetX));
    state.targetY = Math.max(0.5, Math.min(5.5, state.targetY));
}
