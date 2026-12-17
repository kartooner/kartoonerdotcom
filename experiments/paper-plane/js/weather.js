// Snow, neon storms and the aurora.
import * as THREE from 'three';
import { state } from './state.js';
import { isMobile, scene, bgColor, reducedMotion } from './scene.js';

// --- WEATHER -------------------------------------------------------------
// Rolls at each checkpoint. Snow and storm are one particle system each (one draw
// call, a few hundred points moved per frame); aurora is two ribbons in the sky.
// Each has a small, announced effect on play.
const WEATHER = {
    clear:  { name: 'CLEAR SKIES', tip: '' },
    snow:   { name: 'SNOWFALL',    tip: 'LOW VISIBILITY' },
    storm:  { name: 'NEON STORM',  tip: 'CROSSWINDS' },
    aurora: { name: 'AURORA',      tip: 'RINGS x2' },
};
const isHolidaySeason = () => {
    const n = new Date(), m = n.getMonth(), d = n.getDate();
    return (m === 11 && d >= 20) || (m === 0 && d <= 1); // Dec 20 - Jan 1: always snow
};
const weather = { type: 'clear', next: 'clear', level: 0, windDir: 1, windTimer: 4, wind: 0, flash: 0, flashTimer: 6 };
const WX = { minX: -22, maxX: 22, minY: -1, maxY: 14, minZ: -110, maxZ: 8 };
const wxRand = (a, b) => a + Math.random() * (b - a);
const BG_BASE = new THREE.Color(bgColor), BG_FLASH = new THREE.Color(0x2a2050);

// Snow: soft points that drift down and past you
const SNOW_COUNT = isMobile ? 260 : 520;
const snowPos = new Float32Array(SNOW_COUNT * 3), snowSeed = new Float32Array(SNOW_COUNT);
for (let i = 0; i < SNOW_COUNT; i++) {
    snowPos[i * 3] = wxRand(WX.minX, WX.maxX); snowPos[i * 3 + 1] = wxRand(WX.minY, WX.maxY); snowPos[i * 3 + 2] = wxRand(WX.minZ, WX.maxZ);
    snowSeed[i] = Math.random() * 6.283;
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3).setUsage(THREE.DynamicDrawUsage));
const snowMat = new THREE.PointsMaterial({ color: 0xdff8ff, size: isMobile ? 0.2 : 0.15, transparent: true, opacity: 0, depthWrite: false });
const snowPoints = new THREE.Points(snowGeo, snowMat);
snowPoints.frustumCulled = false; snowPoints.visible = false;
scene.add(snowPoints);

// Neon storm: slanted cyan/magenta rain streaks (one LineSegments)
const RAIN_COUNT = isMobile ? 160 : 320;
const rainPos = new Float32Array(RAIN_COUNT * 6), rainCol = new Float32Array(RAIN_COUNT * 6);
const rainHead = new Float32Array(RAIN_COUNT * 3);
for (let i = 0; i < RAIN_COUNT; i++) {
    rainHead[i * 3] = wxRand(WX.minX, WX.maxX); rainHead[i * 3 + 1] = wxRand(WX.minY, WX.maxY + 6); rainHead[i * 3 + 2] = wxRand(WX.minZ, WX.maxZ);
    const c = new THREE.Color(Math.random() < 0.7 ? 0x00f0ff : 0xff3df2);
    for (let k = 0; k < 2; k++) { rainCol[i * 6 + k * 3] = c.r; rainCol[i * 6 + k * 3 + 1] = c.g; rainCol[i * 6 + k * 3 + 2] = c.b; }
}
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
rainGeo.setAttribute('color', new THREE.BufferAttribute(rainCol, 3));
const rainMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
const rainLines = new THREE.LineSegments(rainGeo, rainMat);
rainLines.frustumCulled = false; rainLines.visible = false;
scene.add(rainLines);

// Aurora: two wavy ribbons high in the sky, unaffected by fog
const auroraRibbons = [];
for (let r = 0; r < 2; r++) {
    const geo = new THREE.PlaneGeometry(320, 10, 32, 1);
    const cols = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < geo.attributes.position.count; i++) {
        const x = geo.attributes.position.getX(i), top = geo.attributes.position.getY(i) > 0;
        const c = new THREE.Color().setHSL(0.38 + 0.12 * Math.sin(x * 0.02 + r), 1, top ? 0.08 : 0.5);
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.userData.baseY = Float32Array.from({ length: geo.attributes.position.count }, (_, i) => geo.attributes.position.getY(i));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    }));
    mesh.position.set(0, 36 + r * 10, -170 - r * 30);
    mesh.rotation.x = 0.25;
    mesh.visible = false; mesh.frustumCulled = false;
    scene.add(mesh);
    auroraRibbons.push(mesh);
}

export function rollWeather(milesNow) {
    if (isHolidaySeason()) { setWeather('snow'); return; }
    if (milesNow < 50) { setWeather('clear'); return; } // weather is a mid-game thing (from the 2nd checkpoint)
    const pool = ['clear', 'clear', 'snow', 'storm', 'storm', 'aurora'].filter(t => t !== weather.next);
    setWeather(pool[Math.floor(Math.random() * pool.length)]);
}
function setWeather(type, immediate = false) {
    weather.next = type;
    if (immediate) { weather.type = type; weather.level = type === 'clear' ? 0 : 1; announceWeather(); }
}
function announceWeather() {
    const w = WEATHER[weather.type];
    if (weather.type === 'clear') return;
    const effects = !state.assistedMode && state.distance / 5280 >= 50;
    state.levelUpMessage = w.tip && (effects || weather.type === 'aurora') ? `${w.name} - ${w.tip}` : w.name;
    state.levelUpMessageTimer = 150;
}
// Multiplier the ring code uses for points
export const weatherRingBonus = () => (weather.type === 'aurora' && weather.level > 0.5 ? 2 : 1);

export function updateWeather(deltaTime, speed) {
    const sec = deltaTime / 60;
    // Fade out the old weather, swap, fade in the new one (~2.5s each way)
    if (weather.next !== weather.type) {
        weather.level = Math.max(0, weather.level - sec * 0.4);
        if (weather.level === 0) { weather.type = weather.next; announceWeather(); }
    } else if (weather.type !== 'clear') {
        weather.level = Math.min(1, weather.level + sec * 0.4);
    }
    const L = weather.level, type = weather.type;
    // Weather only changes play from mile 50, and never in Assisted Mode (holiday snow
    // before then is just for looks)
    const effects = !state.assistedMode && state.distance / 5280 >= 50;

    // Snow: shorter visibility
    const snowL = type === 'snow' ? L : 0;
    const fogL = effects ? snowL : 0;
    scene.fog.near = 60 - 22 * fogL;
    scene.fog.far = 120 - 38 * fogL;
    snowPoints.visible = snowL > 0.01;
    if (snowPoints.visible) {
        snowMat.opacity = 0.85 * snowL;
        const t = state.time;
        for (let i = 0; i < SNOW_COUNT; i++) {
            const j = i * 3;
            snowPos[j] += Math.sin(t * 2 + snowSeed[i]) * 0.02 * deltaTime;
            snowPos[j + 1] -= (0.025 + (snowSeed[i] % 1) * 0.03) * deltaTime;
            snowPos[j + 2] += speed * 0.55; // drifts past slower than the ground: depth
            if (snowPos[j + 1] < WX.minY || snowPos[j + 2] > WX.maxZ) {
                snowPos[j] = wxRand(WX.minX, WX.maxX); snowPos[j + 1] = WX.maxY; snowPos[j + 2] = wxRand(WX.minZ, WX.maxZ - 20);
            }
        }
        snowGeo.attributes.position.needsUpdate = true;
    }

    // Storm: rain streaks, gusting crosswind, the odd lightning flash
    const stormL = type === 'storm' ? L : 0;
    rainLines.visible = stormL > 0.01;
    if (stormL > 0) {
        weather.windTimer -= sec;
        if (weather.windTimer <= 0) {
            weather.windDir = Math.random() < 0.5 ? -1 : 1;
            weather.windTimer = wxRand(5, 9);
            if (effects && state.crashMessageTimer <= 0 && state.levelUpMessageTimer <= 0) {
                state.levelUpMessage = weather.windDir < 0 ? 'WIND <<<' : 'WIND >>>';
                state.levelUpMessageTimer = 60;
            }
        }
        // Ease toward the gust direction; gentle enough to steer against
        weather.wind += (weather.windDir * stormL - weather.wind) * Math.min(1, 0.02 * deltaTime);
        if (effects) state.targetX = Math.max(-8, Math.min(8, state.targetX + weather.wind * 0.025 * deltaTime));
        weather.flashTimer -= sec;
        if (weather.flashTimer <= 0) { weather.flash = reducedMotion.matches ? 0 : 1; weather.flashTimer = wxRand(6, 12); }
    } else {
        weather.wind *= 0.9;
    }
    if (rainLines.visible) {
        rainMat.opacity = 0.75 * stormL;
        const vx = weather.wind * 0.12, vy = -0.9, vz = 0.35 + speed;
        for (let i = 0; i < RAIN_COUNT; i++) {
            const j = i * 3, k = i * 6;
            rainHead[j] += vx * deltaTime; rainHead[j + 1] += vy * deltaTime; rainHead[j + 2] += vz;
            if (rainHead[j + 1] < WX.minY || rainHead[j + 2] > WX.maxZ) {
                rainHead[j] = wxRand(WX.minX, WX.maxX); rainHead[j + 1] = WX.maxY + wxRand(0, 6); rainHead[j + 2] = wxRand(WX.minZ, WX.maxZ - 10);
            }
            rainPos[k] = rainHead[j]; rainPos[k + 1] = rainHead[j + 1]; rainPos[k + 2] = rainHead[j + 2];
            rainPos[k + 3] = rainHead[j] - vx * 2.2; rainPos[k + 4] = rainHead[j + 1] - vy * 1.4; rainPos[k + 5] = rainHead[j + 2] - 0.6;
        }
        rainGeo.attributes.position.needsUpdate = true;
    }
    // Lightning: brief purple flash of the sky and fog
    if (weather.flash > 0) {
        weather.flash = Math.max(0, weather.flash - sec * 4);
        const f = weather.flash > 0.75 ? 1 : weather.flash; // a sharp flash, then a quick fade
        scene.background.copy(BG_BASE).lerp(BG_FLASH, f * stormL);
        scene.fog.color.copy(scene.background);
    } else if (scene.fog.color.getHex() !== bgColor) {
        scene.background.copy(BG_BASE); scene.fog.color.copy(BG_BASE);
    }

    // Aurora: rings worth double while it's out
    const auroraL = type === 'aurora' ? L : 0;
    for (let r = 0; r < auroraRibbons.length; r++) {
        const m = auroraRibbons[r];
        m.visible = auroraL > 0.01;
        if (!m.visible) continue;
        m.material.opacity = 0.55 * auroraL;
        const pos = m.geometry.attributes.position, baseY = m.geometry.userData.baseY;
        for (let i = 0; i < pos.count; i++) pos.setY(i, baseY[i] + Math.sin(pos.getX(i) * 0.03 + state.time * 1.5 + r * 2) * 4);
        pos.needsUpdate = true;
    }
}

export function resetWeather() {
    weather.wind = 0; weather.flash = 0; weather.windTimer = 4; weather.flashTimer = 6;
    setWeather(isHolidaySeason() ? 'snow' : 'clear', true);
    if (weather.type === 'clear') { weather.level = 0; }
    scene.background.copy(BG_BASE); scene.fog.color.copy(BG_BASE);
}
