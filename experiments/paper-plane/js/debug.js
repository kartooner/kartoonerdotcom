// The F3 screen with frame rate and other numbers.
import { state } from './state.js';
import { walls } from './walls.js';
import { buildings } from './buildings.js';
import { rings } from './pickups.js';

// Debug mode via F3 key (Minecraft-style)
export let DEBUG_ENABLED = false; // Toggle with F3 key

export let debugMetrics = {
    fps: 0,
    frameCount: 0,
    lastFrameTime: performance.now(),
    avgFrameTime: 0,
    minFps: Infinity,
    maxFps: 0,
    difficultyScalar: 1.0,
    performance: {
        renderTime: 0,
        collisionChecks: 0,
        activeObjects: 0,
        pooledObjects: 0
    }
};

// Debug overlay (Minecraft-style F3 debug screen) - Press F3 to toggle
let debugOverlay = null;
function createDebugOverlay() {
    if (debugOverlay) {
        return; // Already created
    }
    debugOverlay = document.createElement('div');
    debugOverlay.id = 'debug-overlay';
    debugOverlay.style.position = 'fixed';
    debugOverlay.style.bottom = '10px';
    debugOverlay.style.left = '10px';
    debugOverlay.style.background = 'rgba(0, 0, 0, 0.9)';
    debugOverlay.style.color = '#ffffff';
    debugOverlay.style.fontFamily = "'Courier New', monospace";
    debugOverlay.style.fontSize = '12px';
    debugOverlay.style.padding = '10px';
    debugOverlay.style.lineHeight = '1.6';
    debugOverlay.style.zIndex = '999999';
    debugOverlay.style.pointerEvents = 'none';
    debugOverlay.style.border = '2px solid rgba(255, 255, 255, 0.5)';
    debugOverlay.style.display = 'none';
    debugOverlay.style.minWidth = '200px';
    debugOverlay.innerHTML = 'Debug overlay created...';
    // Append to game container instead of body to avoid CSS hiding
    const gameContainer = document.getElementById('game-container');
    if (gameContainer) {
        gameContainer.appendChild(debugOverlay);
    } else {
        document.body.appendChild(debugOverlay);
    }
}

export function toggleDebugOverlay() {
    createDebugOverlay();
    DEBUG_ENABLED = !DEBUG_ENABLED;

    if (DEBUG_ENABLED) {
        debugOverlay.style.display = 'block';
        debugOverlay.style.visibility = 'visible';
        debugOverlay.style.opacity = '1';
    } else {
        debugOverlay.style.display = 'none';
    }
}

// Numbers for the F3 screen
export function trackFrame({ timestamp }) {
    // Debug metrics tracking (internal only)
    if (DEBUG_ENABLED) {
        const frameDelta = timestamp - debugMetrics.lastFrameTime;
        debugMetrics.frameCount++;
        debugMetrics.fps = 1000 / frameDelta;
        debugMetrics.minFps = Math.min(debugMetrics.minFps, debugMetrics.fps);
        debugMetrics.maxFps = Math.max(debugMetrics.maxFps, debugMetrics.fps);
        debugMetrics.avgFrameTime = (debugMetrics.avgFrameTime * 0.9) + (frameDelta * 0.1);
        debugMetrics.lastFrameTime = timestamp;
        debugMetrics.performance.activeObjects =
            buildings.filter(b => b.visible).length +
            walls.filter(w => w.visible).length +
            rings.filter(r => r.visible).length;
        debugMetrics.performance.collisionChecks = 0; // Reset per frame
    }
}

export function drawDebugOverlay({ speed, miles }) {
    // Update debug overlay at end of frame (all variables now defined)
    if (DEBUG_ENABLED && debugOverlay) {
        const fpsColor = debugMetrics.fps >= 60 ? '#00ff00' : debugMetrics.fps >= 30 ? '#ffff00' : '#ff0000';
        debugOverlay.innerHTML = `
            <div style="font-weight: bold; margin-bottom: 4px;">DEBUG INFO</div>
            <div style="color: ${fpsColor}">FPS: ${debugMetrics.fps.toFixed(1)}</div>
            <div>Frame Time: ${debugMetrics.avgFrameTime.toFixed(2)}ms</div>
            <div style="margin-top: 4px;">Position: X${state.curX.toFixed(1)} Y${state.curY.toFixed(1)} Z3.5</div>
            <div>Speed: ${(speed * 60).toFixed(1)} u/s</div>
            <div>Miles: ${miles.toFixed(2)}</div>
            <div style="margin-top: 4px;">Phase: ${state.currentPhase}</div>
            <div>Difficulty: ${(state.difficultyScalar * 100).toFixed(0)}%</div>
            <div style="margin-top: 4px;">Active Objects: ${debugMetrics.performance.activeObjects}</div>
            <div>Collision Checks: ${debugMetrics.performance.collisionChecks}/frame</div>
        `;
    }
}
