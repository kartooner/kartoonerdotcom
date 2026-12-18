// Boop! The main file: draws the board, handles your input, and runs each turn.
// The rules and physics live in sim.js; props.js, blockshader.js and sketch.js do the drawing.
import * as THREE from 'three';
import RAPIER from 'rapier';
import { Sim, predict, W, H, DT, LAUNCHER, LAUNCH_EDGE, LAP, MULTISHOT_AT, aimRange, ballFuse, isStage, arcShots, VINE_DEBRIS_STEPS } from './sim.js';
import { makeBlockMesh, makeHillMesh, makeNetMesh, tierFor, JELLO, NEUTRAL, TIERS } from './blockshader.js';
import { makeSketch, SHAPE, setSketchInk, forgetSketch, makeFieldMaterial, sketchMats } from './sketch.js';
import { makeAudio } from './audio.js';
import { THEMES, COLORS } from './theme.js';
import { THING_TIPS } from './zones.js';
import { makeLabel as labelMesh, drawLabel } from './labels.js';
import { makeBallView, shapeBall } from './balls.js';
import { makeCrumbs, flakeGeometry } from './crumbs.js';
import { applySeason, seasonGreeting } from './season.js';
import { makeWater, makeJarMaterial, blockShape, blockSolid, groundSolid } from './water.js';
import { makeLeafPiles } from './leaves.js';
import { makeProps } from './props.js';
import './buddy.js';               // the mascot's blinks and glances

// Every file stamps its build as it loads, and they all have to match. Right after an update a
// cache can hand out a mix of old and new files, so we reload once, and if it's still mixed we
// say so (with a Reload button) instead of running a game that half works.
const BUILD = '1.7-93';
let pendingBuild = null, lastUpdateCheck = 0;   // see checkForUpdate
const MODULES = 14;
const stamps = globalThis.boopBuilds || [];
if (document.documentElement.dataset.build !== BUILD || stamps.length !== MODULES || stamps.some((b) => b !== BUILD)) {
    let tried = false;
    try { tried = sessionStorage.getItem('boop-reload') === BUILD; sessionStorage.setItem('boop-reload', BUILD); } catch { /* storage blocked */ }
    if (!tried) location.reload();
    else globalThis.boopUpdating?.();
    throw new Error('Boop: files out of step after an update');
}
globalThis.boopReady = true;   // tells the watchdog in index.html the game started

let theme = THEMES.light;
const makeLabel = (text, color = theme.text, style) => labelMesh(text, color, style);
const bounced = new Set();      // balls that hit something since the last frame
const fadingBalls = [];         // balls whose shot just ended, shrinking away
const bobbing = [];             // balls left floating in the golf pool
const fuseGrey = new THREE.Color();
let hudKey = '';
function buildBallView(handle) {
    const v = makeBallView(outlineMat, ballMat.clone());   // own fill colour: it greys on its own timer
    scene.add(v.group);
    ballViews.set(handle, v);
    return v;
}

const MAX_SETTLE_STEPS = 360;        // tumbling blocks get up to 3s to come to rest
const DESCEND_TIME = 0.9;

const $ = (id) => document.getElementById(id);
const hud = {
    depth: $('hud-depth'), shots: $('hud-shots'), volley: $('hud-volley'), par: $('hud-par'), parBox: $('hud-par-box'), parLabel: document.querySelector('#hud-par-box span'), shotsLabel: document.querySelector('.stat-main span'), progress: $('progress-fill'),
};

// ---------- three.js setup ----------

// Some browsers can't hand out WebGL (hardware acceleration off, GPU blocked, too many tabs using it).
// Try once more without antialiasing; if that fails too, say so plainly instead of a blank screen.
function makeRenderer() {
    // No multisampling: every shape smooths its own edges in its shader, so it changes almost
    // nothing on screen (0.007% of pixels), and saves a lot of GPU memory traffic on every frame.
    try { return new THREE.WebGLRenderer({ antialias: false }); } catch { /* falls through to the message below */ }
    globalThis.boopNoWebGL?.();
    throw new Error('Boop: no WebGL');
}
const renderer = makeRenderer();
const PERF = /[?&]perf=1/.test(location.search);              // test link: see drawScene
const PERF_DPR = Number(new URLSearchParams(location.search).get('dpr')) || 0;
// Resolution steps down if frames run slow (the hand-drawn block shader runs on every pixel).
const PIXEL_RATIOS = [2, 1.5, 1].filter((r) => r <= Math.max(1, window.devicePixelRatio));
let pixelStep = 0;
renderer.setPixelRatio(PIXEL_RATIOS[0]);
if (PERF_DPR) renderer.setPixelRatio(PERF_DPR);

$('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
// A holiday season (if it's one) recolours things before anything is built.
const seasonLook = applySeason({ THEMES, TIERS, JELLO, COLORS });
const crumbs = makeCrumbs(scene, seasonLook);
const leafPiles = seasonLook?.leaves ? makeLeafPiles(scene, seasonLook, -H) : null;   // fall leaves / winter snow on a block
const camera = new THREE.OrthographicCamera(0, W, 0, -H, -10, 10);
// Water: once in a while from depth 25 a zone has a jar (small or big); pop it and it tips over
// and the water runs down over the blocks and pools on the floor, where balls slosh through it.
// The golf stage's pool is the same water, kept still. A surprise, like the bonus stages: it's
// not in What's new or How to play. ?water=often puts a jar up high in the first zone and about
// every other zone, for trying it out.
const WATER_MODE = (() => { try { return new URLSearchParams(location.search).get('water'); } catch { return null; } })();
const WATER = { light: [0x559fc6, 0x3b7fa8], dark: [0x3d9ad6, 0x24618d] };    // fill, and deeper down
const GLASS = { light: 0xeef7fa, dark: 0x9db6c1 };
const jarMats = new Set();          // one per jar on the board (each has its own size and wobble)
const water = makeWater(scene, renderer);
const waterShapes = new Map();      // block id → its shape, for the water to flow round
const jarIds = new Set();
let waterTop = null;                // where the pool's surface is, for leaves to float on
let golfPool = null;                // the golf stage's water, when the sim is filling it: { id, ground, rects }

function fitCamera() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    // Big screens (iPads, large monitors): the menus, top bar, buttons and Boop's bubbles scale
    // up with the screen (CSS reads --ui), so they don't sit phone-sized in the middle of it.
    // Phones stay at 1; an 11" iPad upright is about 1.3, a 13" one 1.5.
    const ui = Math.max(1, Math.min(1.5, Math.min(w / 430, h / 900)));
    document.documentElement.style.setProperty('--ui', ui.toFixed(3));
    // Bottom: room for the menu and theme glyphs. They sit above the home indicator
    // (safe-area inset), so on a notched iPhone they need more than a flat 44px.
    const probe = $('safe-probe');
    const inset = probe ? probe.offsetHeight : 0;
    const pad = 0.25, bottomPx = Math.max(44 * ui, Math.max(2, inset - 10) + 44 * ui);
    // A phone on its side is short: give the side HUD a narrower column so it fits too.
    const hudW = (h < 520 ? 140 : 160) * ui, hudGap = h < 520 ? 16 : 20;      // the side column sits close to the board
    // Wide screens (a tablet or laptop sideways): the board is limited by height, so put
    // the HUD in a column beside it and give the board the full height.
    const wideScale = (h - 16 - bottomPx) / (H + pad * 2);
    const wideBoard = (W + 0.16) * wideScale;
    const wide = w > h * 1.05 && (w - wideBoard) / 2 >= hudW + hudGap + 16;
    document.body.classList.toggle('wide', wide);
    // Otherwise the field sits just below the HUD, using the HUD's real height.
    const hudEl = $('hud');
    const topPx = wide ? 16 : (hudEl ? hudEl.getBoundingClientRect().bottom : 60) + 10;
    const scale = Math.min(w / (W + pad * 2), (h - topPx - bottomPx) / (H + pad * 2));   // px per cell
    const vw = w / scale, vh = h / scale;
    const top = pad + topPx / scale;            // view top, in cells above the field's top edge
    camera.left = W / 2 - vw / 2; camera.right = W / 2 + vw / 2;
    camera.top = top; camera.bottom = top - vh;
    camera.updateProjectionMatrix();
    // The HUD and the links under the field line up with the field's frame, edge to edge.
    const boardPx = (W + 0.16) * scale;
    const boardLeft = (w - boardPx) / 2;
    const root = document.documentElement.style;
    root.setProperty('--board-w', `${boardPx}px`);
    root.setProperty('--board-left', `${boardLeft}px`);
    root.setProperty('--board-top', `${topPx + pad * scale}px`);
    root.setProperty('--hud-left', `${boardLeft - hudW - hudGap}px`);
    root.setProperty('--hud-w', `${hudW}px`);
    // A narrow board gets smaller labels in the top bar.
    document.body.classList.toggle('narrow-board', boardPx < 260);
}
// Re-fit when the screen changes. On iPhone the resize events arrive before Safari has
// settled on the new size, so we fit a few more times as it settles and undo any zoom.
let refitTimers = [];
function refit() {
    fitCamera();
    checkSideways();
    refitTimers.forEach(clearTimeout);
    refitTimers = [120, 350, 800].map((ms) => setTimeout(() => { fitCamera(); checkSideways(); }, ms));
}
// A phone turned on its side: too short to play. Pause (so turning back finds Continue) and
// show the "upright" panel. Tablets and desktops play fine in landscape.
const touchOnly = window.matchMedia('(pointer: coarse)');
// The phone's Reduce Motion setting: no screen shake, and the gold block's sheen and star stay still.
const calmMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function phoneSideways() { return touchOnly.matches && window.innerWidth > window.innerHeight && window.innerHeight < 500; }
// With Tilt on, someone tipping the phone about will swing past sideways now and then (the
// browser turns the page; a website can't stop it). A quick swing doesn't count: only staying
// sideways for a moment pauses, and then the panel says how to tilt freely.
let sidewaysSince = 0;
function checkSideways() {
    const side = phoneSideways();
    const panel = $('rotate');
    const tilting = typeof tiltOn !== 'undefined' && tiltOn;
    if (side && tilting) {
        sidewaysSince ||= performance.now();
        if (performance.now() - sidewaysSince < 1500) { setTimeout(checkSideways, 1600 - (performance.now() - sidewaysSince)); return; }
    } else sidewaysSince = 0;
    $('rotate-tilt').hidden = !tilting;
    if (side && panel.hidden && document.body.classList.contains('playing')) showScreen('menu', false);
    panel.hidden = !side;
}
function resetZoom() {
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    const content = meta.getAttribute('content');
    meta.setAttribute('content', content + ', minimum-scale=1');   // a change makes Safari re-apply it
    setTimeout(() => meta.setAttribute('content', content), 50);
}
window.addEventListener('resize', refit);
window.addEventListener('orientationchange', () => { resetZoom(); refit(); });
window.visualViewport?.addEventListener('resize', refit);
// iOS ignores user-scalable=no for pinches; stop them here so the board can't be zoomed.
document.addEventListener('gesturestart', (e) => e.preventDefault());
fitCamera();

const mat = (color, opts = {}) => new THREE.MeshBasicMaterial({ color, ...opts });
const unitSquare = new THREE.PlaneGeometry(1, 1);
const unitCircle = new THREE.CircleGeometry(1, 32);
unitSquare.userData.keep = unitCircle.userData.keep = true;   // shared: never freed

// Take something off the board for good, freeing its GPU memory too (shared pieces are marked
// keep and stay). Skipping this leaks a little with every block, which adds up on long runs.
function discard(obj) {
    obj.parent?.remove(obj);
    forgetSketch(obj);
    obj.traverse((o) => {
        if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
        const m = o.material;
        if (m && !m.userData.keep) { m.map?.dispose(); m.dispose(); }
    });
}
const lineMat = mat(0);         // marks on the field
const outlineMat = mat(0);      // edges on blocks, props and balls
const ballMat = mat(0);
outlineMat.userData.keep = ballMat.userData.keep = lineMat.userData.keep = true;
const fieldMat = makeFieldMaterial(H);   // field colour plus faint crayon hatching low down

const fieldMesh = new THREE.Mesh(unitSquare, fieldMat);
fieldMesh.scale.set(W, H, 1);
fieldMesh.position.set(W / 2, -H / 2, -1);
// The field's shader (paper colour plus crayon hatching, with noise for every pixel) only changes
// when the zone's tint, the theme or the screen does, so it's drawn once into a picture at the
// screen's own pixel density, and the board shows that picture. Same look, a fraction of the work.
// The picture reaches a little past the field, so the hand-drawn frame goes in it too, and still
// water (the golf pool, a jar's pool) once it's settled (see drawScene).
const fieldScene = new THREE.Scene();
fieldScene.add(fieldMesh);
const BAKE_PAD = 0.35;
const fieldCam = new THREE.OrthographicCamera(-BAKE_PAD, W + BAKE_PAD, BAKE_PAD, -H - BAKE_PAD, -10, 10);
const fieldRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
fieldRT.texture.colorSpace = THREE.SRGBColorSpace;
const fieldShow = new THREE.Mesh(unitSquare, new THREE.MeshBasicMaterial({ map: fieldRT.texture }));
fieldShow.scale.set(W + BAKE_PAD * 2, H + BAKE_PAD * 2, 1);
fieldShow.position.set(W / 2, -H / 2, -1);
fieldShow.material.userData.keep = true;
scene.add(fieldShow);
let fieldKey = '';
const fieldBuf = new THREE.Vector2(), bakeClear = new THREE.Color();
// Returns whether the water went into the picture (then it isn't drawn live this frame).
function bakeField() {
    const u = fieldMat.uniforms;
    renderer.getDrawingBufferSize(fieldBuf);
    const pxPerCell = fieldBuf.y / (camera.top - camera.bottom);
    const w = Math.max(1, Math.round((W + BAKE_PAD * 2) * pxPerCell)), h = Math.max(1, Math.round((H + BAKE_PAD * 2) * pxPerCell));
    // Balls draw before the water, so one under it shows through tinted (the golf pool): the
    // water goes in only with no ball about.
    // While a zone slides in, the water moves with it every frame: drawn live, not redrawn into the picture each time.
    const wm = water.mesh, wet = water.still() && phase !== 'descend' && !sim?.s.balls.length && !fadingBalls.length && !bobbing.length;
    const key = `${u.uField.value.getHex()}|${u.uHatch.value.getHex()}|${u.uStrength.value}|${u.uBonus.value}|${w}x${h}|${theme.paper}|${boardFrame.material.uniforms.uInk.value.getHex()}`
        + (wet ? `|w${water.version()}|${wm.position.x},${wm.position.y},${wm.scale.x},${wm.scale.y}` : '');
    if (key === fieldKey) return wet;
    fieldKey = key;
    if (fieldRT.width !== w || fieldRT.height !== h) fieldRT.setSize(w, h);
    const was = renderer.getRenderTarget(), clearWas = renderer.getClearColor(bakeClear).getHex(), alphaWas = renderer.getClearAlpha();
    renderer.setRenderTarget(fieldRT);
    renderer.setClearColor(theme.paper, 1);   // past the field's edge it's the page, like the screen behind
    renderer.clear();
    fieldScene.add(boardFrame);
    if (wet) fieldScene.add(wm);
    renderer.render(fieldScene, fieldCam);
    scene.add(boardFrame);
    if (wet) scene.add(wm);
    renderer.setRenderTarget(was);
    renderer.setClearColor(clearWas, alphaWas);
    return wet;
}

// A hand-drawn frame around the playfield, so it reads as a board someone sketched.
const boardFrame = makeSketch({ kind: SHAPE.BOX, size: [W / 2 + 0.05, H / 2 + 0.05], round: 0.06, edge: 0.09,
    filled: false, role: 'line', wob: 0.8, margin: 0.25, seed: 7 });
boardFrame.position.set(W / 2, -H / 2, -0.5);
boardFrame.renderOrder = 0;
scene.add(boardFrame);


// Launcher along the top. Drag it to move it anywhere between the walls.
const launcher = new THREE.Group();
const launcherBody = makeSketch({ kind: SHAPE.CIRCLE, size: [0.34], role: 'line', inkFill: true, wob: 0.6, seed: 3 });
const barrelPivot = new THREE.Group();
const barrel = makeSketch({ kind: SHAPE.BOX, size: [0.31, 0.1], round: 0.04, role: 'line', inkFill: true, wob: 0.35, seed: 5, margin: 0.12 });
barrel.position.x = 0.31;
barrelPivot.add(barrel);
launcher.add(launcherBody, barrelPivot);
launcher.position.set(LAUNCHER.x, LAUNCHER.y, 0.5);
barrelPivot.rotation.z = -2.2;
scene.add(launcher);


// Aim guide: dots along the predicted path. Where the game expects the ball to
// hit something, that dot is bigger and in the accent colour.
const MAX_DOTS = 260;
const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.055, 10), mat(0xffffff, { transparent: true, opacity: 0.85 }), MAX_DOTS);
dots.count = 0;
dots.frustumCulled = false;   // instances move every aim; the cached bounds would hide them
for (let i = 0; i < MAX_DOTS; i++) dots.setColorAt(i, new THREE.Color(0));   // colour buffer must exist before first draw
scene.add(dots);
// Last shot: three faint dashes from the launcher along the angle you last fired, shown while
// aiming, so "a little left of last time" is easy. Hidden when you're aiming right along it.
const lastShot = new THREE.Group();
const lastShotMat = mat(0xffffff, { transparent: true, opacity: 0.4 });
for (let i = 0; i < 3; i++) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.06), lastShotMat);
    dash.position.x = 0.62 + i * 0.27;
    lastShot.add(dash);
}
lastShot.position.set(LAUNCHER.x, LAUNCHER.y, 0.44);
lastShot.visible = false;
scene.add(lastShot);
let lastShotAngle = null, lastShotX = null;
// While you move the launcher, a sketchy rail with ticks shows along the top, with ‹ › arrows
// beside it. They're drawn white on little canvases and tinted to the theme.
function sketchTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    let seed = 7;
    const jit = (a) => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * a; };
    // A hand-drawn stroke: two slightly different passes along the same points.
    const stroke = (pts, width) => {
        for (let pass = 0; pass < 2; pass++) {
            g.lineWidth = width * (pass ? 0.7 : 1);
            g.beginPath();
            pts.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, x + jit(width * 0.6), y + jit(width * 0.6)));
            g.stroke();
        }
    };
    draw(stroke, jit);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}
const railW = W - 2 * LAUNCH_EDGE;
const railMat = mat(0xffffff, { transparent: true, opacity: 0.55, depthWrite: false,
    map: sketchTexture(1024, 64, (stroke) => {
        const y = 32, x0 = 12, x1 = 1012;
        const pts = []; for (let i = 0; i <= 16; i++) pts.push([x0 + (x1 - x0) * i / 16, y]);
        stroke(pts, 4);
        for (let i = 0; i <= 8; i++) {
            const x = x0 + (x1 - x0) * i / 8, tall = i % 4 === 0;
            stroke([[x, y - (tall ? 22 : 12)], [x, y + (tall ? 22 : 12)]], tall ? 5 : 3.5);
        }
    }) });
const rail = new THREE.Mesh(new THREE.PlaneGeometry(railW + 0.12, 0.5), railMat);
rail.position.set(W / 2, LAUNCHER.y, 0.42);
rail.visible = false;
scene.add(rail);
const arrowMat = mat(0xffffff, { transparent: true, depthWrite: false,
    map: sketchTexture(128, 128, (stroke) => { stroke([[40, 16], [92, 64], [40, 112]], 16); }) });
const arrowGeo = new THREE.PlaneGeometry(0.46, 0.46);
const arrowR = new THREE.Mesh(arrowGeo, arrowMat), arrowL = new THREE.Mesh(arrowGeo, arrowMat);
arrowL.rotation.z = Math.PI;
for (const a of [arrowL, arrowR]) { a.position.set(0, LAUNCHER.y, 0.46); a.visible = false; scene.add(a); }
// The ‹ › arrows show by themselves until you've moved the launcher once.
const MOVED_KEY = 'boop-launcher-moved';
let launcherMoved = (() => { try { return localStorage.getItem(MOVED_KEY) === '1'; } catch { return true; } })();
function markLauncherMoved() {
    if (launcherMoved) return;
    launcherMoved = true;
    try { localStorage.setItem(MOVED_KEY, '1'); } catch { /* storage blocked */ }
}
let moveMode = false;    // the launcher's picked up: the next drag slides it

// Where the launcher is in the sim (the guide and the shot start there).
const launchAt = () => sim ? sim.launcher() : LAUNCHER;
function moveLauncherView(frameDt) {
    const x = launchAt().x;
    const dx = x - launcher.position.x;
    if (Math.abs(dx) > 0.002) {
        launcher.position.x += dx * (1 - Math.exp(-frameDt * 30));
        animating = true;
    } else launcher.position.x = x;
    lastShot.position.x = launcher.position.x;
    // The rail (and arrows) stay up from pickup until the launcher's set down, drag included.
    const moving = moveMode || !!grabbing || (aiming && !!touchDown?.fromMove);
    const showArrows = phase === 'aim' && !paused() && (moving || (!launcherMoved && runStarted && !buddyTalking));
    if (rail.visible !== moving || arrowL.visible !== showArrows) animating = true;
    rail.visible = moving;
    arrowL.visible = arrowR.visible = showArrows;
    if (showArrows) {
        // Same gap on both sides. An arrow goes away once the launcher can't go any further
        // that way (or the arrow would sit over the wall).
        const L = launcher.position.x, x = launchAt().x, off = 0.7, half = 0.23;
        arrowL.position.x = L - off; arrowR.position.x = L + off;
        arrowL.visible = x > LAUNCH_EDGE + 0.02 && L - off - half > 0.02;
        arrowR.visible = x < W - LAUNCH_EDGE - 0.02 && L + off + half < W - 0.02;
        arrowMat.opacity = moving ? 0.95 : 0.6;
    }
}


// ---------- view of the sim ----------

let sim;
const blockViews = new Map();   // id → view
const ballViews = new Map();    // body handle → { group, inner, ... }
const pickupViews = new Map();  // id → group
const booms = [];               // bomb bursts on screen: an expanding ring each
const propViews = new Map();    // id → { group, rotor?, body? }
const fadingProps = [];
const floaters = [];            // "+1" labels drifting up
let zoneOffset = 0;             // visual slide used when a new zone comes up


function buildBlockView(b) {
    const group = new THREE.Group();
    const mesh = makeBlockMesh(b.cells, b.jello, (b.id * 7.31) % 50);
    mesh.material.uniforms.uInk.value.setHex(theme.edge);
    mesh.renderOrder = 1;
    group.add(mesh);
    // Put the number on the cell closest to the block's centre.
    let best = b.cells[0], bestD = Infinity;
    for (const c of b.cells) { const d = c[0] ** 2 + c[1] ** 2 + c[1] * 0.01; if (d < bestD - 1e-9) { bestD = d; best = c; } }
    mesh.material.uniforms.uLabel.value.set(best[0], best[1]);
    const label = makeLabel(b.neutral || b.tower ? '' : String(b.hp));
    label.userData.cell = best;
    label.position.z = 0.2;
    label.renderOrder = 2;
    label.visible = !b.neutral && !b.tower;              // tower blocks (a bonus stage) have no number
    group.add(label);
    if (b.neutral) {
        mesh.material.uniforms.uNeutral.value = 1;
        mesh.material.uniforms.uFill.value.setHex(NEUTRAL[themeName()]);
    }
    if (b.jar) {
        // A jar (one square, or a big one of four): drawn in place of the block, number on the water.
        jarIds.add(b.id);
        mesh.visible = false;
        const size = b.cells.length === 4 ? 2 : 1;
        const mat = makeJarMaterial();
        mat.uniforms.uSize.value = size;
        mat.uniforms.uSeed.value = (b.id * 7.31) % 50;
        tintJar(mat, themeName());
        jarMats.add(mat);
        const jar = new THREE.Mesh(new THREE.PlaneGeometry(1.15 * size, 1.15 * size), mat);
        jar.position.z = 0.1;
        jar.renderOrder = 1;
        jar.userData.jarMat = mat;
        jar.userData.size = size;
        group.add(jar);
        label.userData.cell = [0, -0.2 * size];
    }
    let star = null;
    if (b.gold) {
        // A gold block gets a little white star in its top corner that twinkles.
        const [cx, cy] = b.cells.reduce((m, c) => (c[1] > m[1] || (c[1] === m[1] && c[0] > m[0]) ? c : m));
        mesh.material.uniforms.uGold.value = 1;
        star = new THREE.Mesh(starGeo, starMat);
        star.position.set(cx + 0.27, cy + 0.27, 0.25);
        star.renderOrder = 3;
        group.add(star);
    }
    let bomb = null;
    if (b.bomb) {
        // A bomb hanging on a vine: drawn like any bomb, in place of the block.
        mesh.visible = false;
        bomb = makeBombParts(b.id);
        group.add(bomb.group);
    }
    // Each block draws in a slab of layers of its own (the block, then its number, jar, star or
    // bomb parts, in their usual order), so a block in front covers everything of the one behind
    // it, its number included. Jelly blocks are the bottom slabs: they're see-through, and read
    // right behind a solid block. Everything stays between the water (0.5) and the crumbs,
    // leaves and props drawn over the blocks (2 and up).
    const layer = 1 + (b.jello ? 0 : 0.4) + (b.id % 400) * 0.001;
    group.traverse((o) => { if (o.isMesh) o.renderOrder = layer + (o.renderOrder || 0) * 0.0001; });
    scene.add(group);
    const v = { group, mesh, label, nailWob: {}, hp: -1, punch: 0, jello: b.jello, neutral: b.neutral, bomb, star, big: b.cells.length >= 5 || (b.jar && b.cells.length === 4), trail: [], cells: b.cells, jar: b.jar };
    if (b.jar) v.jarMesh = group.children.find((o) => o.userData.jarMat);
    blockViews.set(b.id, v);
    return v;
}

// A gold block (pop it for a bonus stage): shaded like metal in the block shader, with a twinkling star.
const GOLD = { fill: 0xf0ad1f, pattern: -1, text: '#2b2622' };
const starGeo = flakeGeometry(), starMat = new THREE.MeshBasicMaterial({ color: 0xfffbea });
starGeo.userData.keep = starMat.userData.keep = true;
// Nails hold a block in place (the block shader draws them). White ones tilt and lift as they
// wear down, jolt when hit, and pop out. Grey ones, on single squares, never come out.
const NAIL = 0xf7f3ea, NAIL_FIXED = 0x8f8982;
const nailAt = new THREE.Vector3();
function updateNails(v, b, frameDt) {
    const u = v.mesh.material.uniforms;
    const nails = b.nails ?? [];
    u.uNails.value = nails.length;
    const live = new Set();
    nails.forEach((n, i) => {
        live.add(n.id);
        if (!v.nailSeen?.has(n.id)) (v.nailSeen ??= new Map()).set(n.id, [n.x, n.y]);
        u.uNailFill.value[i].setHex(n.hp < 0 ? NAIL_FIXED : NAIL);
        // Nearly out: a crack across the head on its second-to-last hit, two on its last.
        u.uNailCrack.value[i] = n.hp === 1 && n.hp0 >= 2 ? 2 : n.hp === 2 && n.hp0 >= 4 ? 1 : 0;
        const worn = n.hp < 0 ? 0 : 1 - n.hp / n.hp0;
        const wobT = (v.nailWob[n.id] = (v.nailWob[n.id] ?? 9) + frameDt);
        const jolt = wobT < 0.5 ? Math.exp(-wobT * 14) * Math.sin(wobT * 60) * 0.06 : 0;
        const side = n.id === 0 ? -1 : 1;
        // In the mesh's own space (the group's scale is the hit squash, applied on top).
        u.uNail.value[i].set(n.x * b.scale + side * worn * 0.03, n.y * b.scale + worn * 0.04 + jolt, worn, side * worn * 0.5);
    });
    for (const [id, [x, y]] of v.nailSeen ?? []) {
        if (live.has(id)) continue;
        // Popped: a little spray of steel and ink from where it was.
        v.group.updateMatrixWorld();
        v.group.localToWorld(nailAt.set(x * b.scale, y * b.scale, 0));
        crumbs.spray([[nailAt.x, nailAt.y]], [0xb7b0a6, theme.edge, NAIL]);
        v.nailSeen.delete(id);
        delete v.nailWob[id];      // its wobble timer would otherwise stay frozen and keep the board redrawing
    }
}

function updateBlockView(v, b, frameDt) {
    if (v.star) {   // twinkles whenever the board is drawn (still with Reduce Motion: 2.0 is between sheen sweeps)
        if (!calmMotion.matches) idleMotion = true;
        const t = calmMotion.matches ? 2 : performance.now() / 1000;
        v.mesh.material.uniforms.uTime.value = t % 1000; v.star.scale.setScalar(calmMotion.matches ? 1 : 1 + 0.25 * Math.sin(t * 5)); v.star.rotation.z = t * 0.6;
    }
    if (v.bomb) { animateBomb(v.bomb, b.lit, frameDt, v.group); idleMotion = true; }   // its spark flickers
    const u = v.mesh.material.uniforms;
    let nailMoving = false;
    for (const id in v.nailWob) if (v.nailWob[id] < 0.5) { nailMoving = true; break; }
    if (v.wobbleT < 0.8 || v.punch > 0.01 || v.pokeAmt > 0.01 || v.trail?.some((pt) => pt[2] > 0)
        || nailMoving || (v.hp !== b.hp && !b.neutral)) animating = true;   // grey blocks have no number to change
    updateNails(v, b, frameDt);
    // A new number means redrawing its texture; with several balls hammering one block that's
    // many a second, so it's redrawn at most every 50 ms (the latest number always shows).
    const now = performance.now();
    if (v.hp !== b.hp && !b.neutral && (v.hp === -1 || now - (v.labelAt ?? 0) > 50)) {
        if (v.hp !== -1) v.punch = 1;
        v.labelAt = now;
        v.hp = b.hp;
        const look = b.jello ? JELLO : b.gold ? GOLD : b.jar ? { fill: WATER[themeName()][0], pattern: -1, text: '#2b2622' } : tierFor(b.tower ? b.hp : b.hp / (sim.s.tierScale || 1));   // tower blocks: their number is just a colour
        v.label.userData.color = look.text;
        drawLabel(v.label, String(b.hp));
        if (!b.jello) { u.uFill.value.setHex(look.fill); u.uPattern.value = look.pattern; }
    }
    const k = b.scale;
    u.uK.value = k;
    const [lx, ly] = v.label.userData.cell;
    v.label.position.set(lx * k, ly * k, 0.2);
    v.label.scale.setScalar(Math.max(0.62, k * 0.92) * (v.big ? 1.35 : 1));   // big blocks get bigger numbers
    v.punch = Math.max(0, v.punch - frameDt * (v.jello ? 3 : 8));
    v.wobbleT = (v.wobbleT ?? Infinity) + frameDt;
    if (v.jello) {
        // Jello wobbles hard each time a ball goes in or out, and keeps jiggling the whole
        // time a ball is inside, bulging around it. The ball's direction sets the squash axis.
        const inside = sim.s.balls.find((ball) => ball.jello.includes(b.id));
        v.pokeAmt = Math.max(0, Math.min(1, (v.pokeAmt ?? 0) + (inside ? 8 : -5) * frameDt));
        if (inside) {
            const bp = sim.world.getRigidBody(inside.body).translation();
            const k = b.scale;
            const lx = (bp.x - v.group.position.x) / k, ly = (bp.y - v.group.position.y) / k;
            u.uPoke.value.set(lx, ly, v.pokeAmt);
            // Leave a tunnel behind the ball: a new point every short step.
            const lastPt = v.trail[v.trail.length - 1];
            if (!lastPt || Math.hypot(lastPt[0] - lx, lastPt[1] - ly) > 0.1) {
                v.trail.push([lx, ly, 1]);
                if (v.trail.length > 10) v.trail.shift();
            }
        } else {
            u.uPoke.value.z = v.pokeAmt;
        }
        // The tunnel closes up over about two seconds.
        for (const pt of v.trail) pt[2] = Math.max(0, pt[2] - frameDt * 0.5);
        u.uTrail.value.forEach((vec, i) => { const pt = v.trail[i]; vec.set(pt ? pt[0] : 0, pt ? pt[1] : 0, pt ? pt[2] : 0); });
        const t = v.wobbleT;
        const kick = t < 0.7 ? Math.sin(t * 38) * Math.exp(-t * 6) * 0.13 : 0;
        const hum = Math.sin(performance.now() / 1000 * 34) * 0.07 * v.pokeAmt;
        const w = kick + hum;
        const across = Math.abs(Math.cos(v.wobbleDir ?? 0)) > 0.7 ? 1 : -1;   // sideways hit squashes the other way
        v.group.scale.set(1 + w * across, 1 - w * across, 1);
        u.uWobble.value = w;
    } else {
        // Every bounce off a block gives it a quick squash-and-recover wobble on screen,
        // on top of the small physical knock; a hit that takes a point off also pops a little.
        const w = v.wobbleT < 0.35 ? Math.sin(v.wobbleT * 55) * Math.exp(-v.wobbleT * 11) * 0.06 : 0;
        const k = 1 + 0.06 * v.punch;
        v.group.scale.set(k * (1 + w), k * (1 - w), 1);
    }
}

// Props (windmills, mushrooms, vines, hoops...) and +1 rings draw just above every block (blocks
// take 1.0-1.8, see buildBlockView), keeping their own order among their parts: a mushroom growing
// off a block shows its whole stalk, and a ring a block slides over stays on top, label and all.
// Still under crumbs (4) and floaters (5).
const PROP_LAYER = 1.85;
function liftOverBlocks(obj) {
    obj.traverse((o) => { if (o.isMesh || o.isLine) o.renderOrder = PROP_LAYER + (o.renderOrder || 1) * 0.02; });
}
const PICKUP_INK = 0x2b2622;
function buildPickupView(pk) {
    const group = new THREE.Group();
    // Hand-drawn like the blocks: a white token with a wobbly crayon edge, dark ink in both themes
    // (the dark theme's light ink would vanish on the white), so it reads over blocks, water and
    // field alike.
    const token = makeSketch({ kind: SHAPE.CIRCLE, size: [0.27], edge: 0.05, wob: 0.9, fill: 0xffffff, role: 'edge', seed: pk.id * 3.1, margin: 0.12 });
    const label = makeLabel('+1', PICKUP_INK, 'hand');
    group.userData.label = label;
    label.scale.setScalar(0.46);
    label.position.z = 0.1;
    group.add(token, label);
    liftOverBlocks(group);
    scene.add(group);
    pickupViews.set(pk.id, group);
    return group;
}

const GOLF_RIPPLE = { light: 0xffffff, dark: 0xd6eaf2 };    // rings on the water: white foam
// A ring spreading out on the water from (x, y): a circle seen side-on, so it's flat. It passes
// behind a floating ball and round in front of it. delay: seconds before it starts.
function waterRing(x, y, r, dur, delay = 0, r0 = 0.2) {
    if (golfPool) return;                                // the still golf pool: no rings
    r = Math.min(r, x - 0.08, W - x - 0.08);            // never past the walls
    if (r <= r0) return;
    const ring = makeSketch({ kind: SHAPE.RING, size: [1], ring: 0.16, edge: 0.035, role: 'line', fill: GOLF_RIPPLE[themeName()], wob: 0.7, seed: (x * 13 + delay * 50 + r * 7) | 0, margin: 0.12 });
    ring.position.set(x, y, 0.46);                       // on top of the water, wrapping round a floating ball
    ring.scale.setScalar(0.001);
    scene.add(ring);
    booms.push({ ring, r, r0, t: -delay, dur, flat: true });
}
const rippleT = new Map();       // floating ball → time since its last ring
const propArt = makeProps({
    get theme() { return theme; }, themeName: () => themeName(), makeLabel, drawLabel, outlineMat, crumbs, leafPiles, seasonLook,
});
const { buildVineLink, makeBombParts, GOLF_WATER } = propArt;
const animateBomb = (...a) => { if (propArt.animateBomb(...a)) animating = true; };
function buildPropView(pr) {
    const v = propArt.buildPropView(pr);
    liftOverBlocks(v.group);
    scene.add(v.group);
    propViews.set(pr.id, v);
    if (water && pr.kind === 'golf' && pr.water) {
        // The golf pool is the same water, kept still: no flowing, no ripples, just a small splash
        // when a ball drops in. The hill and ledges are solid for the droplets.
        v.water.visible = false;
        golfPool = { id: pr.id, top: -H + pr.water, ground: groundSolid(pr.outline), rects: pr.rects };
        water.setPool(-H + pr.water);
    }
    return v;
}

function syncVine(v, pr) {
    const live = new Set();
    const draw = (l, fade) => {
        live.add(l.body);
        let g = v.links.get(l.body);
        if (!g) { g = buildVineLink(v.group, pr.id * 7 + l.lid, pr.len); liftOverBlocks(g); v.links.set(l.body, g); }
        const body = sim.world.getRigidBody(l.body);
        const p = body.translation();
        // Keep drawing only while a link visibly moves (a vine tied to a nailed block can
        // carry a tiny leftover velocity while the world is paused for aiming).
        const y = p.y + zoneOffset, a = body.rotation();
        if (Math.abs(g.position.x - p.x) + Math.abs(g.position.y - y) + Math.abs(g.rotation.z - a) > 0.002) animating = true;
        g.position.set(p.x, y, 0.04);
        g.rotation.z = a;
        if (fade != null && g.userData.fade !== fade) { animating = true; g.userData.fade = fade; g.traverse((o) => { if (o.material?.uniforms?.uAlpha) o.material.uniforms.uAlpha.value = fade; }); }
    };
    for (const l of pr.links) draw(l);
    for (const d of pr.debris) draw(d, Math.min(1, 3 * (1 - d.t / VINE_DEBRIS_STEPS)));
    for (const [h, g] of v.links) if (!live.has(h)) { discard(g); v.links.delete(h); }
}

// Quick pops (a peg lighting, a bumper hit) and slides (pachinko pocket labels): view only.
const pops = [], slides = [];
function popScale(obj, base, amt, dur, delay = 0) {
    if (!obj) return;
    for (let i = pops.length - 1; i >= 0; i--) if (pops[i].obj === obj) pops.splice(i, 1);
    if (calmMotion.matches) { obj.scale.setScalar(base); return; }
    pops.push({ obj, base, amt, dur, t: -delay });
}
function addFloater(text, x, y, size = 0.62) {
    const m = makeLabel(text, theme.text, 'hand');
    m.scale.set(size * m.userData.aspect, size, 1);
    const half = Math.min(W / 2, size * m.userData.aspect * 0.5 + 0.15);   // keep long text inside the field
    x = Math.min(W - half, Math.max(half, x));
    m.position.set(x, y, 0.8);
    m.material.opacity = 1;
    m.material.depthWrite = false;   // never block see-through things (jello) behind it
    m.renderOrder = 5;
    scene.add(m);
    floaters.push({ m, t: 0 });
}


// As a new zone slides in, its resting blocks drop the last bit into place with a
// small bounce, so you can see they're loose before the first shot. Visual only.
const DROP_FROM = 1.6;
function dropIn() {
    if (phase !== 'descend') return 0;
    const u = Math.min(1, Math.max(0, (descendT - 0.35) / (DESCEND_TIME - 0.35)));
    // ease-out bounce
    const n = 7.5625, d = 2.75;
    let e;
    if (u < 1 / d) e = n * u * u;
    else if (u < 2 / d) { const t = u - 1.5 / d; e = n * t * t + 0.75; }
    else if (u < 2.5 / d) { const t = u - 2.25 / d; e = n * t * t + 0.9375; }
    else { const t = u - 2.625 / d; e = n * t * t + 0.984375; }
    return DROP_FROM * (1 - e);
}

function syncView(frameDt) {
    const s = sim.s;
    moveLauncherView(frameDt);
    for (const [id, v] of blockViews) {
        if (!s.blocks[id]) { v.group.traverse((o) => o.userData.jarMat && jarMats.delete(o.userData.jarMat)); discard(v.group); blockViews.delete(id); }
    }
    for (const id in s.blocks) {
        const b = s.blocks[id];
        const v = blockViews.get(b.id) ?? buildBlockView(b);
        updateBlockView(v, b, frameDt);
        const body = sim.world.getRigidBody(b.body);
        const p = body.translation();
        v.group.position.set(p.x, p.y + zoneOffset + (b.loose && !b.hung ? dropIn() : 0), b.loose ? 0.05 : 0);
        v.group.rotation.z = body.rotation();
    }

    // A ball afloat in the golf water sends out a ring every half second while it bobs.
    for (const b of s.balls) {
        if (!b.floating) continue;
        leafPiles?.part(sim.world.getRigidBody(b.body).translation().x, 0.55);      // leaves drift aside round it
        const t = (rippleT.get(b.body) ?? 0.3) + frameDt;
        if (t < 0.38) { rippleT.set(b.body, t); continue; }
        rippleT.set(b.body, 0);
        const p = sim.world.getRigidBody(b.body).translation();
        waterRing(p.x, p.y + zoneOffset - 0.09, 0.42, 0.9);       // foam round the ball, just below the water's top line, sized to it
    }
    if (rippleT.size > 8) rippleT.clear();
    if (leafPiles) {
        if (s.balls.length) leafPiles.stir(s.balls.map((b) => {
            const rb = sim.world.getRigidBody(b.body), t = rb.translation(), v = rb.linvel();
            return { x: t.x, y: t.y + zoneOffset, vx: v.x, vy: v.y };
        }));
        leafPiles.update(frameDt, blockViews);
        if (leafPiles.active()) animating = true;
    }
    for (const [id, g] of pickupViews) {
        if (!s.pickups[id]) { discard(g); pickupViews.delete(id); }
    }
    for (const id in s.pickups) {
        const pk = s.pickups[id];
        const g = pickupViews.get(pk.id) ?? buildPickupView(pk);
        g.position.set(pk.x, pk.y + zoneOffset, 0.3);
    }

    for (const [id, v] of propViews) {
        if (s.props[id]) continue;
        propViews.delete(id);
        if (v.water) leafPiles?.setWater(null);           // the golf stage is over: leaves sink back to the floor
        if (golfPool?.id === id) { golfPool = null; water.drain(); water.setOffset(0); }
        // A fallen mushroom fades out; anything else (a cleared zone) just goes.
        if (v.falling) fadingProps.push({ v, t: 0 });
        else discard(v.group);
    }
    for (let i = fadingProps.length - 1; i >= 0; i--) {
        const f = fadingProps[i];
        f.t += frameDt;
        const a = Math.max(0, 1 - f.t / 0.35);
        f.v.group.traverse((o) => { if (o.material?.uniforms?.uAlpha) o.material.uniforms.uAlpha.value = a; });
        if (a <= 0) { discard(f.v.group); fadingProps.splice(i, 1); }
    }
    for (const id in s.props) {
        const pr = s.props[id];
        const v = propViews.get(pr.id) ?? buildPropView(pr);
        if (v.vine) { syncVine(v, pr); continue; }
        if (v.body == null) v.group.position.y = pr.y + zoneOffset;   // a mushroom follows its body (below)
        if (v.bomb) { animateBomb(v.bomb, pr.lit, frameDt, v.group); idleMotion = true; }   // its spark flickers
        if (v.swishT != null) {
            // A swish: the net drops and stretches with the ball, sways, and springs back.
            v.swishT += frameDt;
            const k = Math.min(1, v.swishT / 0.6), ease = Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k * 0.6);
            const sy = 1 + 0.55 * Math.max(0, ease);
            v.net.scale.y = sy;                              // stretched from its top, where it hangs from the rim
            v.net.rotation.z = calmMotion.matches ? 0 : 0.18 * Math.sin(k * 14) * (1 - k);
            animating = true;
            if (k >= 1) { v.swishT = null; v.net.scale.y = 1; v.net.rotation.z = 0; }
        }
        // Keep drawing while a windmill or mushroom is visibly moving. We check how far it moved,
        // not its speed: the world pauses while you aim, and a frozen mid-spin speed would keep
        // the board from ever going idle.
        if (v.rotor) {
            const a = sim.world.getRigidBody(pr.rotor).rotation();
            if (Math.abs(v.rotor.rotation.z - a) > 0.002) animating = true;
            v.rotor.rotation.z = a;
        }
        if (v.body != null) {
            const body = sim.world.getRigidBody(v.body);
            const p = body.translation(), a = body.rotation(), y = p.y + zoneOffset;
            if (Math.abs(v.group.position.x - p.x) + Math.abs(v.group.position.y - y) + Math.abs(v.group.rotation.z - a) > 0.002) animating = true;
            v.group.position.set(p.x, y, 0.05);
            v.group.rotation.z = a;
            v.falling = pr.falling > 0;
            if (v.falling) animating = true;
        }
    }

    const live = new Set();
    for (const ball of s.balls) {
        live.add(ball.body);
        const v = ballViews.get(ball.body) ?? buildBallView(ball.body);
        const body = sim.world.getRigidBody(ball.body);
        const p = body.translation(), vel = body.linvel();
        if (bounced.has(ball.body)) {
            // The push of the bounce is the change in velocity; squash along it.
            const dx = vel.x - v.prev.x, dy = vel.y - v.prev.y;
            if (Math.hypot(dx, dy) > 1) { v.squashT = 0; v.normal = Math.atan2(dy, dx); }
        }
        if (ball.floating) v.floating = true;
        // The fuse: a ball greys as it goes without hitting a block, and brightens again on a hit.
        const fuse = ballFuse(ball), k = fuse * fuse * (3 - 2 * fuse);
        v.fill.material.color.setHex(theme.ball).lerp(fuseGrey.setHex(theme.guideEnd), k);
        v.prev.x = vel.x; v.prev.y = vel.y;
        const prev = (phase === 'play' || phase === 'settle') ? prevBallPos.get(ball.body) : null;
        if (prev) v.group.position.set(prev[0] + (p.x - prev[0]) * stepAlpha, prev[1] + (p.y - prev[1]) * stepAlpha, 0.4);
        else v.group.position.set(p.x, p.y, 0.4);
        shapeBall(v, vel, frameDt);
    }
    bounced.clear();
    // A ball whose shot is over shrinks and fades where it is, rather than blinking out.
    for (const [h, v] of ballViews) {
        if (live.has(h)) continue;
        ballViews.delete(h);
        // A ball that landed in the still golf pool stays, bobbing, till the stage is over.
        if (v.floating && golfPool) { bobbing.push({ group: v.group, x: v.group.position.x, t: Math.random() * 6 }); continue; }
        v.group.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; } });
        fadingBalls.push({ group: v.group, t: 0 });
    }
    for (let i = bobbing.length - 1; i >= 0; i--) {
        const b = bobbing[i];
        if (!golfPool) {                                     // stage over: off they go, like any finished ball
            b.group.traverse((o) => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; } });
            fadingBalls.push({ group: b.group, t: 0 });
            bobbing.splice(i, 1);
            continue;
        }
        b.t += frameDt;
        b.group.position.set(b.x, golfPool.top + Math.sin(b.t * 1.6) * 0.03 + zoneOffset, 0.4);
        b.group.rotation.z = Math.sin(b.t * 1.1) * 0.08;
    }
    // A gentle bob: like a gold block's twinkle, it keeps the board drawing ten times a second
    // while you aim, not every frame (the ball stays till the stage is over).
    if (bobbing.length && !calmMotion.matches) idleMotion = true;
    for (let i = fadingBalls.length - 1; i >= 0; i--) {
        const f = fadingBalls[i];
        f.t += frameDt;
        const k = Math.max(0, 1 - f.t / 0.3);
        f.group.scale.setScalar(k);
        f.group.traverse((o) => { if (o.material) o.material.opacity = k; });
        if (k <= 0) { discard(f.group); fadingBalls.splice(i, 1); }
    }


    for (let i = booms.length - 1; i >= 0; i--) {
        const b = booms[i];
        b.t += frameDt;
        const k = Math.max(0, Math.min(1, b.t / (b.dur ?? 0.4))), ease = 1 - (1 - k) ** 3;
        const r0 = b.r0 ?? 0.3, sc = r0 + (b.r - r0) * ease;
        b.ring.scale.set(sc, b.flat ? sc * 0.22 : sc, 1);           // a ripple is a ring seen side-on: flat
        b.ring.material.uniforms.uAlpha.value = b.t < 0 ? 0 : 1 - k;
        if (k >= 1) { discard(b.ring); booms.splice(i, 1); }
    }
    if (floaters.length || fadingBalls.length || fadingProps.length || booms.length || pops.length || slides.length) animating = true;
    for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        p.t += frameDt;
        const k = Math.min(1, Math.max(0, p.t) / p.dur);
        p.obj.scale.setScalar(p.base * (1 + p.amt * Math.sin(Math.PI * k) * (1 - k * 0.3)));
        if (k >= 1) { p.obj.scale.setScalar(p.base); pops.splice(i, 1); }
    }
    for (let i = slides.length - 1; i >= 0; i--) {
        const sl = slides[i];
        sl.t += frameDt;
        const k = Math.min(1, sl.t / 0.45), e = 1 - (1 - k) ** 3;
        sl.obj.position.x = sl.from + (sl.to - sl.from) * e;
        if (k >= 1) slides.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i];
        f.t += frameDt;
        f.m.position.y += frameDt * 0.9;
        f.m.material.opacity = Math.max(0, 1 - f.t / 0.9);
        if (f.t > 0.9) { discard(f.m); floaters.splice(i, 1); }
    }

    // Only touch the page when a number actually changed (each change costs a layout).
    const used = s.zoneShots ?? 0;
    const done = s.zoneHp0 ? Math.max(0, Math.min(1, 1 - sim.hpLeft() / s.zoneHp0)) : 0;
    const key = `${s.relaxed ? 'R' : ''}${s.depth}|${s.supply}|${s.volley}|${used}|${s.par}|${done.toFixed(3)}|${s.bonus?.shots ?? ''}`;
    if (key !== hudKey) {
        hudKey = key;
        hud.depth.textContent = s.depth;
        hud.shots.textContent = s.relaxed ? '∞' : s.supply;      // Relaxed: shots never run out
        hud.shotsLabel.textContent = s.relaxed ? 'Shots' : 'Shots left';
        hud.parBox.classList.toggle('relaxed', !!s.relaxed);   // and there's no par
        // Balls per shot: said for a couple of zones after each upgrade (Boop announces it too), then it's quiet.
        const justUpgraded = Object.keys(MULTISHOT_AT).some((d) => s.depth >= +d && s.depth < +d + 2);
        hud.volley.textContent = s.volley > 1 && justUpgraded && !s.bonus ? `${s.volley} balls per shot` : '';
        // A bonus stage swaps par for its free shots.
        hud.parLabel.textContent = s.bonus ? 'Bonus · free shots' : 'Par';
        hud.par.textContent = s.bonus ? (s.bonus.kind === 'pachinko' ? (s.bonus.shots ? `${s.bonus.shots} ${s.bonus.shots === 1 ? 'drop' : 'drops'}` : 'dropped') : `${s.bonus.shots} left`) : `${used}/${s.par ?? '-'}`;
        hud.parBox.classList.toggle('over', !s.bonus && used > (s.par ?? Infinity));
        hud.parBox.classList.toggle('bonus', !!s.bonus);
        const bar = `scaleX(${done})`;
        if (hud.progress.style.transform !== bar) hud.progress.style.transform = bar;   // only when it changes
    }
}

function consumeEvents() {
    for (const e of sim.events) {
        playSound(e);
        if (e.t === 'gain') addFloater(`+${e.n}`, e.x, e.y + 0.3);
        else if (e.t === 'nailpop') stopFor(0.03);
        else if (e.t === 'gold') { addFloater('Bonus stage next!', e.x, e.y + 0.4); crumbs.spray([[e.x, e.y], [e.x - 0.3, e.y], [e.x + 0.3, e.y]], [0xf4c542, 0xffe9a0, theme.edge]); }
        else if (e.t === 'vinesnap') crumbs.spray([[e.x, e.y], [e.x, e.y - 0.1]], [COLORS.vine, COLORS.leaf, theme.edge]);
        else if (e.t === 'nailhit') {
            const v = blockViews.get(e.id);
            if (v) v.nailWob[e.nail] = 0;
        } else if (e.t === 'stretch') {
            // Last few blocks: hits count double. The floater says so, every time.
            addFloater('Hits ×2', W / 2, -2.6);
        } else if (e.t === 'boom') {
            leafPiles?.blast(e.x, e.y, e.r);
            // A bomb: a crayon ring rushes out to its reach, and the board jolts.
            const ring = makeSketch({ kind: SHAPE.RING, size: [1], ring: 0.07, edge: 0, role: 'line', inkFill: true, wob: 0.9, seed: (e.x * 13 + e.y * 7) | 0, margin: 0.12 });
            ring.position.set(e.x, e.y, 0.7);
            ring.renderOrder = 5;
            scene.add(ring);
            booms.push({ ring, r: e.r, t: 0 });
            crumbs.spray([[e.x, e.y], [e.x - 0.3, e.y], [e.x + 0.3, e.y], [e.x, e.y + 0.3]], [0xf4a640, 0x4a4350, theme.edge]);
            if (!calmMotion.matches) shake = Math.min(0.2, shake + 0.14);
            stopFor(0.06);
        } else if (e.t === 'pop' && e.popped) {
            const v = blockViews.get(e.id);
            // A streak: from the third block popped in one turn, a little "×3", "×4"...
            if (phase === 'play' && ++turnPops >= 3) addFloater(`×${turnPops}`, e.x, e.y + 0.45, Math.min(1.15, 0.85 + 0.05 * (turnPops - 3)));
            if (v?.big) stopFor(0.045);            // a big block going is worth a beat
            if (water && jarIds.has(e.id)) { tipJar(v, e); jarIds.delete(e.id); }
            if (v && !v.jar) {
                const u = v.mesh.material.uniforms;
                crumbs.burst(v.cells, e.x, e.y, v.group.rotation.z, u.uK.value, v.jello ? JELLO.fill : u.uFill.value, theme.edge);
            }
        }
        if (leafPiles && (e.t === 'jolt' || e.t === 'hit' || e.t === 'snap' || e.t === 'pop' || (e.t === 'contact' && e.with === 'block'))) leafPiles.knock(e.id);
        if (e.t === 'sunk') addFloater(e.n >= 8 ? 'Hole in one!' : 'In the hole!', e.x, e.y + 2.9, 0.75);
        // Pachinko: a touched peg lights up with a pop; a bumper pops; a whole row lit flashes
        // (and pays a shot); after a drop the pockets' payouts slide along.
        if (e.t === 'peglit' || e.t === 'bump' || e.t === 'rowlit' || e.t === 'pockets') {
            const pv = propViews.get(e.id), pr = sim.s.props[e.id];
            if (pv?.pegs && pr) {
                if (e.t === 'peglit') { propArt.lightPegView(pv.pegs[e.pid]); popScale(pv.pegs[e.pid], 1.5, 0.7, 0.25); }
                else if (e.t === 'bump') popScale(pv.bumpers[e.bid], 1, 0.35, 0.3);
                else if (e.t === 'rowlit') {
                    pr.rows.forEach((r, i) => { if (r === e.row) popScale(pv.pegs[i], 1.5, 0.9, 0.45, (pr.pegs[i][0] / W) * 0.25); });
                    addFloater('Row lit!', W / 2, e.y + 1.1, 0.7);
                } else {
                    pv.pocketLabels(true);
                    for (const l of pv.labels) if (l.userData.slideFrom != null) slides.push({ obj: l, from: l.userData.slideFrom, to: l.position.x, t: 0 });
                }
            }
        }
        if (e.t === 'swish') {
            addFloater('Swish!', e.x, e.y + 1.4);
            const hv = propViews.get(e.id);
            if (hv) hv.swishT = 0;                // the net stretches and sways as the ball goes through
        }
        if (e.t === 'splash') {
            // Into the water: a few drops, and ripples spreading out along the surface.
            crumbs.spray([[e.x, e.y], [e.x - 0.15, e.y], [e.x + 0.15, e.y]], [GOLF_WATER[themeName()], 0xffffff, GOLF_WATER[themeName()]]);
            leafPiles?.ripple(e.x, 1.4);
            for (const [delay, r] of [[0, 0.45], [0.12, 0.62], [0.24, 0.8]]) waterRing(e.x, e.y - 0.09, r, 0.8, delay);
        }
        if (e.t === 'contact') {
            bounced.add(e.ball);
            if (e.with === 'block') { const v = blockViews.get(e.id); if (v) v.wobbleT = 0; }
        } else if (e.t === 'bombtap') {
            // First hit on a bomb: a jolt and a flare of the spark, so you know it counted.
            const v = propViews.get(e.id);
            if (v?.bomb) v.bomb.tapT = 0;
            const bv = e.block ? blockViews.get(e.id) : null;
            if (bv?.bomb) bv.bomb.tapT = 0;
        } else if (e.t === 'jolt') {
            const v = blockViews.get(e.id);
            if (v) { v.wobbleT = 0; v.wobbleDir = e.dir; }
        } else if (e.t === 'jelly') {
            const v = blockViews.get(e.id);
            if (v && !(v.wobbleT < 0.12)) { v.wobbleT = 0; v.wobbleDir = e.dir; }   // one wobble per cell crossing, not a flicker
        } else if (e.t === 'smash' && !calmMotion.matches) shake = Math.min(0.16, shake + e.speed * 0.015);

    }
    sim.events.length = 0;
}

// ---------- sound ----------
// What makes a sound (see audio.js). Walls, grey blocks, windmills and buttons stay silent.
const audio = makeAudio();
function playSound(e) {
    if (e.t === 'hit') audio.hit(e.id);
    else if (e.t === 'vinehit') audio.hit('v' + e.id);
    else if (e.t === 'pop' && e.popped) audio.pop();
    else if (e.t === 'nailpop') audio.tink();
    else if (e.t === 'gain' && phase === 'play') audio.ring();
    else if (e.t === 'gold') audio.clear();
    else if (e.t === 'sunk') audio.clear();
    else if (e.t === 'splash') audio.plop();
    else if (e.t === 'jelly') audio.jelly();
    else if (e.t === 'vinesnap') audio.snap();
    else if (e.t === 'boom') audio.boom();
    else if (e.t === 'bomblit') audio.fizz();
    else if (e.t === 'bombtap') audio.tink();
    else if (e.t === 'bump') audio.tink();
    else if (e.t === 'rowlit') audio.ring();
    else if (e.t === 'contact' && e.with === 'prop' && sim.s.props[e.id]?.kind === 'mushroom') audio.boing();
}

// Sound: a switch in Settings (and the M key). Off until turned on; the choice is remembered.
// A remembered "on" waits for the first tap of the visit to start (browsers need a tap first).
const SOUND_KEY = 'boop-sound';
const soundSwitch = $('sound-switch');
function readSoundPick() { try { return localStorage.getItem(SOUND_KEY); } catch { return null; } }
function setSound(on) {
    audio.set(on);
    audio.setActive(document.body.classList.contains('playing'));
    try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ }
    showSoundState();
}
function showSoundState() {
    const on = audio.on || readSoundPick() === 'on';
    soundSwitch.setAttribute('aria-checked', String(on));
}
soundSwitch.addEventListener('click', () => setSound(!(audio.on || readSoundPick() === 'on')));
if (readSoundPick() === 'on') {
    const wake = () => { audio.set(true); audio.setActive(document.body.classList.contains('playing')); };
    document.addEventListener('pointerdown', wake, { once: true });
    document.addEventListener('keydown', wake, { once: true });
}
showSoundState();

// Tilt (a switch in Settings, on phones): tip the phone and the water runs to the low side and
// gathers there, like real water, all the way round (upside down too, with the phone's rotation
// lock on). Only the water: balls, blocks and the aiming guide don't feel it (that would change
// your shots). It starts off. Turning it on asks the browser for the phone's motion: iPhones show
// a question (Allow), most others just say yes. Off with Reduce Motion.
//
// "Down" comes from the motion sensor's gravity, across the face of the screen, so it works at any
// angle. (iPhones report it the other way round from everyone else, hence the flip.)
const TILT_KEY = 'boop-tilt';
const Motion = typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null;
const tiltAsks = typeof Motion?.requestPermission === 'function';
const flipsGravity = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const tiltSwitch = $('tilt-switch');
let tiltOn = false, tiltTarget = 0, tilt = 0;
function onMotion(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null) return;
    const s = flipsGravity ? -1 : 1, x = g.x * s, y = g.y * s;
    if (Math.hypot(x, y) < 2.5) return;                  // lying flat: no clear "down" on the screen, keep the last
    const turn = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180;   // the page turned with the phone
    const t = Math.atan2(-x, y) - turn;                  // 0 upright, + the right side lower, ±π upside down
    if (Number.isFinite(t)) tiltTarget = t;
}
function setTilt(on) {
    tiltOn = on;
    try { localStorage.setItem(TILT_KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ }
    if (on) window.addEventListener('devicemotion', onMotion);
    else { window.removeEventListener('devicemotion', onMotion); tiltTarget = 0; }
    tiltSwitch.setAttribute('aria-checked', String(on));
}
const askTilt = () => Motion.requestPermission().then((r) => setTilt(r === 'granted')).catch(() => setTilt(false));
if (Motion && window.matchMedia('(pointer: coarse)').matches) {
    $('tilt-setting').hidden = false;
    const pick = (() => { try { return localStorage.getItem(TILT_KEY); } catch { return null; } })();
    if (pick === 'on') {
        // Remembered on. An iPhone only answers from inside a tap, so it checks on the first one
        // (it doesn't ask again once allowed).
        if (!tiltAsks) setTilt(true);
        else { tiltSwitch.setAttribute('aria-checked', 'true'); document.addEventListener('click', askTilt, { once: true }); }
    }
    tiltSwitch.addEventListener('click', () => {
        if (tiltOn) setTilt(false);
        else if (!tiltAsks) setTilt(true);
        else askTilt();
    });
}

// Relaxed mode (a switch in Settings): simpler zones, smaller numbers, endless shots. It keeps
// its own saved run, so you can hand the game to a kid and get your run back with one switch.
// Relaxed runs don't count toward your best depth.
const RELAXED_KEY = 'boop-relaxed';
let relaxed = (() => { try { return localStorage.getItem(RELAXED_KEY) === 'on'; } catch { return false; } })();
const relaxedSwitch = $('relaxed-switch');
function showRelaxedState() { relaxedSwitch.setAttribute('aria-checked', String(relaxed)); }
function setRelaxed(on) {
    if (on === relaxed) return;
    if (runStarted && phase === 'aim') saveRun();   // between turns: keep it exactly (otherwise the last turn's save stands)
    relaxed = on;
    try { localStorage.setItem(RELAXED_KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ }
    restart(loadRun());                              // the other mode's run, or a fresh one
    showRelaxedState();
    $('btn-settings-play').textContent = playLabel();
}
relaxedSwitch.addEventListener('click', () => setRelaxed(!relaxed));
showRelaxedState();

// ---------- aim guide ----------

const tmpMatrix = new THREE.Matrix4();
const dotInk = new THREE.Color(), dotFade = new THREE.Color(), dotHit = new THREE.Color(), dotColor = new THREE.Color();
const dotPos = [];
let guideAngle = null;

// The shot always fires at the angle the guide on screen was drawn for, even if the
// guide is a frame behind your finger.
let guideCost = 0;
let guideChangedAt = 0;          // when the guide last moved (a finger held still stops redrawing)
let lastContacts = [];
let lastGuideAt = -Infinity;
let guideX = null;
function drawGuide(angle) {
    if (angle === guideAngle && launchAt().x === guideX) return;
    // The guide is the priciest thing we do (it plays the shot ahead on a copy of the world),
    // so we space updates by what it costs here: nearly every frame on a fast phone, about 30
    // a second on a slow one. When you stop moving, it catches up exactly.
    const now = performance.now();
    if (now - lastGuideAt < Math.min(33, guideCost * 3)) return;
    lastGuideAt = now;
    const t0 = now;
    guideAngle = angle;
    guideChangedAt = now;
    guideX = launchAt().x;
    // On the slow, floaty bonus stages the guide shows the whole arc, up to the first thing it hits.
    const arcs = arcShots(sim.s.bonus?.kind);
    const result = arcs ? predict(sim, angle, 1, 600) : predict(sim, angle);
    // Stop the guide at the bottom of the field, where the ball leaves.
    const cut = result.path.findIndex(([, y]) => y < -H);
    const path = cut > 0 ? result.path.slice(0, cut) : result.path;
    const contacts = result.contacts.filter((c) => c.y >= -H);
    lastContacts = contacts;
    let n = 0, carry = 0;
    const gap = 0.26;
    for (let i = 1; i < path.length && n < MAX_DOTS; i++) {
        const [x0, y0] = path[i - 1], [x1, y1] = path[i];
        const seg = Math.hypot(x1 - x0, y1 - y0);
        let t = gap - carry;
        while (t <= seg && n < MAX_DOTS) {
            const f = t / seg;
            const x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
            dotPos[n] = [x, y];
            tmpMatrix.makeTranslation(x, y, 0.45);
            dots.setMatrixAt(n++, tmpMatrix);
            t += gap;
        }
        carry = seg - (t - gap);
    }
    dots.count = n;
    // The last third of the line fades out instead of stopping dead.
    for (let i = 0; i < n; i++) {
        // Solid ink near the launcher, tapering to grey toward the end.
        const f = Math.min(1, Math.max(0, (i / n - 0.2) / 0.7));
        dots.setColorAt(i, dotColor.copy(dotInk).lerp(dotFade, f * f * (3 - 2 * f)));
    }
    // Hit points: the dot nearest each contact moves onto it, grows and changes colour.
    for (const c of contacts) {
        let best = -1, bestD = Infinity;
        for (let i = 0; i < n; i++) {
            const d = Math.hypot(dotPos[i][0] - c.x, dotPos[i][1] - c.y);
            if (d < bestD) { bestD = d; best = i; }
        }
        if (best < 0) continue;
        tmpMatrix.makeScale(1.9, 1.9, 1).setPosition(c.x, c.y, 0.46);
        dots.setMatrixAt(best, tmpMatrix);
        dots.setColorAt(best, dotHit);
    }
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    lastShot.visible = lastShotAngle != null && lastShotX === launchAt().x && Math.abs(angle - lastShotAngle) > 0.02;
    guideCost = guideCost * 0.7 + (performance.now() - t0) * 0.3;
}

// The guide draws faint while the aim is moving and inks in once you hold steady, so you can
// feel when it's settled.
const GUIDE_FAINT = 0.38, GUIDE_FULL = 0.9, STEADY_AFTER = 0.12;
let steadyFor = 0, inkAngle = null, inkX = null, guideInked = false;
function inkGuide(dt) {
    const a = aimTarget, x = launchAt().x;
    if (inkAngle === null || Math.abs(a - inkAngle) > 0.0015 || Math.abs(x - inkX) > 0.002 || grabbing) steadyFor = 0;
    else steadyFor += dt;
    inkAngle = a; inkX = x;
    const want = steadyFor > STEADY_AFTER ? GUIDE_FULL : GUIDE_FAINT;
    const op = dots.material.opacity;
    guideInked = Math.abs(op - want) <= 0.005 && want !== GUIDE_FAINT;
    if (Math.abs(op - want) > 0.005) {
        dots.material.opacity = op + (want - op) * (1 - Math.exp(-dt * 14));
        animating = true;
    } else dots.material.opacity = want;
}
function hideGuide() {
    steadyFor = 0; inkAngle = null;
    dots.material.opacity = GUIDE_FAINT;
    guideAngle = null;
    dots.count = 0;
    lastShot.visible = false;
}

// ---------- input ----------

let phase = 'loading';  // aim | play | settle | cleared | descend | over
let aiming = false;
let aimAngle = -2.2;      // what the barrel and guide show (smoothed)
let aimTarget = -2.2;     // where the finger points
let aimCancel = false;
let runStarted = false;   // a shot has been fired this run (the start screen then offers Continue)
const finePointer = window.matchMedia('(pointer: fine)').matches;

// Keyboard aiming: ← → turn the launcher (hold Shift for fine aim), Space or Enter fires.
let keyAim = false;       // the guide is up with no finger or mouse button down (keyboard, or after a tap)
let keyTurn = 0;          // -1 left, 1 right, 0 still
let keyFine = false;
const KEY_TURN = 0.9, KEY_TURN_FINE = 0.15;   // radians per second
function startKeyAim() {          // the guide comes up where the aim already is
    if (keyAim) return;
    keyAim = true; aiming = false; aimTarget = aimAngle; hideNote();
}
function keyboardAim(dt) {
    if (!keyTurn) return;
    aimTarget = clampAim(aimTarget + keyTurn * (keyFine ? KEY_TURN_FINE : KEY_TURN) * dt);
}
// Steadier aiming: the shown angle eases toward the finger and snaps to small
// steps, so tiny twitches don't make the guide jump around.
const AIM_EASE = 18;           // higher = follows the finger faster
const AIM_STEP = 0.0006;       // about 0.03°: fine enough that a slow turn glides rather than steps
const shownAngle = () => Math.round(aimAngle / AIM_STEP) * AIM_STEP;
// Near a wall the aim stops short of flat, so you never fire straight into it. How far it
// turns each way depends on where the launcher is (aimRange in sim.js).
const clampAim = (a) => { const r = aimRange(launchAt().x); return Math.min(r.max, Math.max(r.min, a)); };

// Touch aiming: the launcher points at your finger and follows it, and lifting fires. A quick
// tap only aims, so a stray touch never costs a shot. Changed your mind? Slide off the board
// and let go there.
const TAP_MS = 150;              // shorter than this, without moving, is a tap: aim only
const TAP_PX = 10;
let touchDown = null;            // { x, y, t } where and when the finger landed
// Touch aiming: the first touch aims at the finger; after that, sliding fine-tunes from there.
// It works the same as it always did, the launcher following the finger, except that a really
// slow slide turns the aim a bit less (about two thirds), for the last little nudge.
// The speed is smoothed over the last few touch events (one event's speed is mostly noise, and
// flipping between fine and full on it made the aim lurch).
const FINE_GAIN = 0.65;
const FINE_SLOW = 0.03, FINE_FAST = 0.12;   // finger speed (px per ms): at or below slow, a bit finer; at or above fast, as before
const SPEED_SMOOTH_MS = 60;
const offBoard = (ev) => {
    const r = renderer.domElement.getBoundingClientRect();
    return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
};

// With a mouse, aim by pointing: the launcher turns toward the cursor and a click fires.
// (Touch and pen keep drag-anywhere.) Right-click or Esc puts the guide away.
let mouseAim = false, mouseDown = false;
let mouseDownAt = null;     // where a mouse press started, and whether it was on the launcher
// Hold to fast-forward: while balls bounce, holding a finger, the mouse or Space runs the game
// faster (same physics, more steps per frame). Handy when a ball loops near the ceiling.
// Letting go puts it back to normal, and that press never turns into an aim.
const FAST = 3;
let fastPointer = null, fastKey = false;
const holdToFast = () => phase === 'play' || phase === 'settle';
const fastForward = () => (fastPointer !== null || fastKey) && holdToFast() && !paused();
function toScreen(x, y) {
    const v = new THREE.Vector3(x, y, 0).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
}
function fromScreen(x, y) {
    const r = renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height * 2 - 1), 0).unproject(camera);
    return { x: v.x, y: v.y };
}
// Pointing right next to the launcher, a tiny move swings the aim a long way (and trackpads
// are less exact than a mouse): inside this distance, the aim holds where it was.
const NEAR_LAUNCHER = 1.1;
function angleToward(ev, hold = aimTarget) {
    const p = fromScreen(ev.clientX, ev.clientY);
    const L = launchAt();
    if (Math.hypot(p.x - L.x, p.y - L.y) < NEAR_LAUNCHER) return clampAim(hold);
    let a = Math.atan2(p.y - L.y, p.x - L.x);
    if (a > 0) a = a > Math.PI / 2 ? -Math.PI : 0;     // pointing above the launcher: nearest side
    return clampAim(a);
}
// Moving the launcher. Dragging down from it still aims (people pull their guide out of it).
// To move it, either tap it to pick it up and then drag anywhere (with a mouse: click, move,
// click), or press on it and slide sideways along the top.
const GRAB_PX = 30;              // at least this far from its centre counts as on the launcher
const LAUNCHER_TAP_MS = 400;
let grabbing = null;             // { id, x0, l0 } while the launcher is being slid
function onLauncher(ev) {
    const L = launchAt();
    const c = toScreen(L.x, L.y), e = toScreen(L.x + 0.55, L.y);
    return Math.hypot(ev.clientX - c.x, ev.clientY - c.y) < Math.max(GRAB_PX, Math.abs(e.x - c.x));
}
function startGrab(ev, from = ev) {
    grabbing = { id: ev.pointerId, x0: fromScreen(from.clientX, from.clientY).x, l0: launchAt().x };
    keyAim = true; aiming = false; mouseAim = false; mouseDown = false;   // keyAim keeps the guide drawn
    canvas.setPointerCapture?.(ev.pointerId);
    canvas.style.cursor = 'grabbing';
    hideNote();
}
function moveGrab(ev) {
    sim.moveLauncher(grabbing.l0 + fromScreen(ev.clientX, ev.clientY).x - grabbing.x0);
    if (Math.abs(launchAt().x - grabbing.l0) > 0.05) markLauncherMoved();
}
function endGrab() {
    grabbing = null;
    moveMode = false;
    canvas.style.cursor = '';
    if (runStarted) saveRun();
}
function pickUpLauncher() {
    moveMode = true;
    keyAim = true; aiming = false; mouseAim = false; mouseDown = false;
    hideNote();
}
// A drag that started on the launcher: sideways along the top moves it, anything else aims.
function launcherDragIsMove(ev, start) {
    const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
    return Math.abs(dy) < Math.abs(dx) * 0.6;
}

function cancelAim() {
    aiming = false; aimCancel = true; mouseAim = false; mouseDown = false; keyAim = false; keyTurn = 0; moveMode = false;
    hideGuide();
}

const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('role', 'application');
canvas.setAttribute('aria-label', 'Game board. Point to aim and click, or touch where to aim and let go, to fire. Tap the launcher, then drag, to move it. Left and right arrows aim, Alt with the arrows moves the launcher, Space fires, Escape cancels or pauses. Hold while balls fly to speed up.');
// A trackpad pinch (ctrl + wheel) or a stray scroll over the board shouldn't zoom or move the
// page under the cursor mid-aim.
canvas.addEventListener('wheel', (ev) => { ev.preventDefault(); }, { passive: false });
canvas.addEventListener('contextmenu', (ev) => { ev.preventDefault(); if (phase === 'aim') cancelAim(); });
canvas.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && !mouseDown) { mouseAim = false; hideGuide(); } });
canvas.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;   // right-click is handled by contextmenu (cancel)
    // Picked up, with a mouse: this click puts it down where it is.
    if (moveMode && ev.pointerType === 'mouse' && phase === 'aim' && !paused()) { startGrab(ev); return; }
    if (ev.pointerType === 'mouse') {
        if (holdToFast()) { fastPointer = ev.pointerId; canvas.setPointerCapture(ev.pointerId); return; }
        if (phase !== 'aim') return;
        mouseDownAt = { x: ev.clientX, y: ev.clientY, onL: onLauncher(ev), moved: false };
        keyAim = false;
        mouseDown = true;
        mouseAim = true;
        canvas.setPointerCapture(ev.pointerId);   // let go off the board and it still counts (as a cancel)
        aimTarget = aimAngle = angleToward(ev);   // click without moving: fire where you point
        hideNote();
        return;
    }
    canvas.setPointerCapture(ev.pointerId);
    if (holdToFast()) { fastPointer = ev.pointerId; return; }
    if (phase === 'aim') {
        keyAim = false;
        aiming = true;
        aimCancel = false;
        // Picked up: a slide moves it; a touch that doesn't slide is an ordinary aim (decided
        // when the finger moves or lifts, so the guide doesn't jump to the finger meanwhile).
        const fromMove = moveMode;
        moveMode = false;
        touchDown = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, moved: false, onL: !fromMove && onLauncher(ev), fromMove };
        if (fromMove) keyAim = true;              // keep the guide as it is until we know
        else aimTarget = aimAngle = angleToward(ev);   // aim right at the finger, straight away
        touchDown.abs = aimTarget; touchDown.lx = ev.clientX; touchDown.ly = ev.clientY; touchDown.lt = ev.timeStamp;
        hideNote();                             // read it already; don't let it cover the guide
        return;
    }
});
canvas.addEventListener('pointermove', (ev) => {
    if (grabbing) { if (ev.pointerId === grabbing.id) moveGrab(ev); return; }
    if (ev.pointerType === 'mouse') {
        if (phase !== 'aim' || paused() || buddyTalking) return;
        // Picked up with a click: it follows the pointer until the next click.
        if (moveMode) { sim.moveLauncher(fromScreen(ev.clientX, ev.clientY).x); markLauncherMoved(); return; }
        if (mouseDownAt && !mouseDownAt.moved && Math.hypot(ev.clientX - mouseDownAt.x, ev.clientY - mouseDownAt.y) > TAP_PX) {
            mouseDownAt.moved = true;
            if (mouseDownAt.onL && launcherDragIsMove(ev, mouseDownAt)) { startGrab(ev, { clientX: mouseDownAt.x, clientY: mouseDownAt.y }); moveGrab(ev); return; }
        }
        canvas.style.cursor = onLauncher(ev) ? 'pointer' : '';
        if (!mouseAim) { keyAim = false; aimAngle = angleToward(ev); }
        mouseAim = true;
        aimTarget = angleToward(ev);
        return;
    }
    if (aiming) updateAim(ev);
});
canvas.addEventListener('pointerup', (ev) => {
    if (grabbing) { if (ev.pointerId === grabbing.id) endGrab(); return; }
    if (ev.pointerId === fastPointer) { fastPointer = null; return; }    // a hold, not a shot
    if (ev.pointerType === 'mouse') {
        if (!mouseDown) return;
        mouseDown = false;
        const at = mouseDownAt; mouseDownAt = null;
        if (phase !== 'aim' || !mouseAim) return;
        if (at?.onL && !at.moved) { pickUpLauncher(); return; }    // a click on the launcher picks it up
        // Pointing beside the board is a real aim (sharp corner shots need it), so a click
        // anywhere on the page fires. Only letting go outside the window cancels.
        if (ev.clientX < 0 || ev.clientY < 0 || ev.clientX > window.innerWidth || ev.clientY > window.innerHeight) { cancelAim(); return; }
        const drawn = guideAngle ?? shownAngle();
        hideGuide();
        fire(drawn);
        return;
    }
    if (!aiming) return;
    aiming = false;
    if (touchDown?.onL && !touchDown.moved && ev.timeStamp - touchDown.t < LAUNCHER_TAP_MS && phase === 'aim') { pickUpLauncher(); return; }
    if (touchDown?.fromMove && phase === 'aim') { keyAim = false; aimTarget = aimAngle = angleToward(ev); guideAngle = null; }   // picked up, then a plain touch: aim there
    if (aimCancel || phase !== 'aim') { hideGuide(); return; }
    // A quick tap: the aim and guide stay where you tapped, nothing fires.
    if (touchDown && !touchDown.moved && ev.timeStamp - touchDown.t < TAP_MS) { keyAim = true; return; }   // (keeps the guide drawn)
    const drawn = guideAngle ?? shownAngle();   // the angle the guide on screen was drawn for
    hideGuide();
    fire(drawn);
});

let turnTime = 0;
const LONG_TURN = 10;   // seconds: a turn this long gets Boop's tip about holding to speed up
function fire(angle) {
    worldSettling = false;
    turnTime = 0;
    turnPops = 0;
    autoSpeed = 1;
    mouseAim = false;
    moveMode = false;
    sim.fire(angle);
    lastShotAngle = angle;
    lastShotX = launchAt().x;
    lastShot.rotation.z = angle;
    audio.shot();
    runStarted = true;
    phase = 'play';
    hideNote();
}
canvas.addEventListener('pointercancel', () => { if (grabbing) endGrab(); aiming = false; fastPointer = null; hideGuide(); });
canvas.addEventListener('lostpointercapture', (ev) => { if (ev.pointerId === fastPointer) fastPointer = null; });
window.addEventListener('blur', () => { fastPointer = null; fastKey = false; });

function updateAim(ev) {
    if (!touchDown.moved && Math.hypot(ev.clientX - touchDown.x, ev.clientY - touchDown.y) > TAP_PX) {
        touchDown.moved = true;
        // Picked up and slid: move it.
        if (touchDown.fromMove) { startGrab(ev, { clientX: touchDown.x, clientY: touchDown.y }); moveGrab(ev); return; }
        // Started on the launcher and went sideways along the top: that's a move, not an aim.
        if (touchDown.onL && launcherDragIsMove(ev, touchDown)) { startGrab(ev, { clientX: touchDown.x, clientY: touchDown.y }); moveGrab(ev); return; }
    }
    if (touchDown.fromMove && !touchDown.moved) return;   // picked up: not decided yet
    // Off the board: put the guide away; letting go here doesn't fire. Back on: aiming again.
    if (offBoard(ev)) { if (!aimCancel) { aimCancel = true; hideGuide(); } return; }
    aimCancel = false;
    // Fine-tune: turn by how far the finger's direction from the launcher moved, scaled by its speed.
    const abs = angleToward(ev, touchDown.abs ?? aimTarget);
    const dt = Math.max(1, ev.timeStamp - (touchDown.lt ?? ev.timeStamp));
    const inst = Math.hypot(ev.clientX - (touchDown.lx ?? ev.clientX), ev.clientY - (touchDown.ly ?? ev.clientY)) / dt;
    const speed = touchDown.v = (touchDown.v ?? inst) + (inst - (touchDown.v ?? inst)) * (1 - Math.exp(-dt / SPEED_SMOOTH_MS));
    const k = Math.min(1, Math.max(0, (speed - FINE_SLOW) / (FINE_FAST - FINE_SLOW)));
    const gain = FINE_GAIN + (1 - FINE_GAIN) * k * k * (3 - 2 * k);
    aimTarget = clampAim(aimTarget + (abs - (touchDown.abs ?? abs)) * gain);
    touchDown.abs = abs; touchDown.lx = ev.clientX; touchDown.ly = ev.clientY; touchDown.lt = ev.timeStamp;
}

function easeAim(frameDt) {
    aimTarget = clampAim(aimTarget);       // the launcher may have moved since the last aim
    aimAngle += (aimTarget - aimAngle) * (1 - Math.exp(-frameDt * AIM_EASE));
    barrelPivot.rotation.z = shownAngle();
}

// ---------- callouts ----------
// A zone's one-line note points at the thing it's about, instead of covering the top.

const note = $('note'), buddy = $('buddy');
let noteShown = false;
function noteTargetPoint() {
    const t = sim.s.noteTarget;
    if (t?.kind === 'open') return { x: W / 2, y: -3.9, r: 0, buddy: true };   // Buddy, centred (placeNote puts him under his bubble)
    if (!t || t.kind === 'launcher') return { x: launcher.position.x, y: LAUNCHER.y, r: 0.45 };
    if (t.kind === 'block' && sim.s.blocks[t.id]) {
        const p = sim.world.getRigidBody(sim.s.blocks[t.id].body).translation();
        return { x: p.x, y: p.y, r: 0.7 };
    }
    if (t.kind === 'pickup' && sim.s.pickups[t.id]) {
        const pk = sim.s.pickups[t.id];
        return { x: pk.x, y: pk.y, r: 0.35 };
    }
    if (t.kind === 'prop' && sim.s.props[t.id]) {
        const pr = sim.s.props[t.id];
        if (pr.kind === 'vine') {
            // The middle of the vine (or what's left of it).
            const l = pr.links[Math.floor(pr.links.length / 2)];
            if (!l) return null;
            const p = sim.world.getRigidBody(l.body).translation();
            return { x: p.x, y: p.y, r: 0.4 };
        }
        if (pr.kind === 'bomb') return { x: pr.x, y: pr.y, r: 0.55 };
        if (pr.kind !== 'mushroom') return { x: pr.x, y: pr.y, r: 0.95 };
        // The cap's middle, out along the way the mushroom points.
        const body = sim.world.getRigidBody(pr.body), p = body.translation(), a = body.rotation();
        return { x: p.x - Math.sin(a) * 0.45, y: p.y + Math.cos(a) * 0.45, r: 0.5 };
    }
    return null;
}
const uiScale = () => parseFloat(document.documentElement.style.getPropertyValue('--ui')) || 1;
function placeNote() {
    const t = noteTargetPoint();
    if (!t) { hideNote(); return; }
    const c = toScreen(t.x, t.y);
    const edge = toScreen(t.x + t.r, t.y);
    // A tip about the whole board is said by the block buddy, standing under the bubble.
    const rPx = t.buddy ? 23 * uiScale() : Math.abs(edge.x - c.x);
    buddy.toggleAttribute('hidden', !t.buddy);   // an SVG has no .hidden property
    const w = note.offsetWidth, h = note.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight, gutter = 16, gap = 12;
    const left = Math.min(vw - gutter - w, Math.max(gutter, c.x - w / 2));
    let top, below = false;
    if (t.buddy) {
        // Buddy's tips: the bubble near the top of the board, and Buddy standing right below it.
        // (Below the top bar, so it never covers your shots or depth; beside the board on wide screens.)
        top = document.body.classList.contains('wide') ? Math.max(gutter, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--board-top')) + 8 || gutter)
            : $('hud').getBoundingClientRect().bottom + 10;
        buddy.style.left = `${c.x}px`;
        buddy.style.top = `${top + h + gap + rPx}px`;
    } else {
        const hudBottom = document.body.classList.contains('wide') ? 8   // HUD is beside the board, not above
            : $('hud').getBoundingClientRect().bottom + 6;
        below = c.y - rPx - gap - h < hudBottom;   // above the thing when it fits, otherwise below
        top = below ? c.y + rPx + gap : c.y - rPx - gap - h;
    }
    note.style.left = `${left}px`;
    note.style.top = `${top}px`;
    note.style.setProperty('--arrow-x', `${Math.min(w - 18, Math.max(18, c.x - left))}px`);
    note.classList.toggle('below', below);
}
// Tips fade away rather than blink off.
const FADE_MS = 300;
let noteTimer = 0, fadeTimer = 0;
// Buddy's tips are a short pause you acknowledge: the board dims and a "Got it" button closes
// it (it wakes up after a beat, so a tap already on its way can't skip him). Tips that point
// at a thing are lighter: they go away when you start aiming.
const shade = $('tipshade');
let buddyTalking = false;
const ACK_DELAY_MS = 900;
function showNote(text) {
    clearTimeout(noteTimer); clearTimeout(fadeTimer);
    note.textContent = text;
    note.hidden = false;
    note.classList.remove('fading'); buddy.classList.remove('fading');
    noteShown = true;
    buddyTalking = !!noteTargetPoint()?.buddy;
    note.classList.toggle('ack', buddyTalking);
    if (buddyTalking) {
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'ack-btn';
        ok.textContent = 'Got it';
        ok.disabled = true;
        ok.addEventListener('click', () => { hideNote(); canvas.focus({ preventScroll: true }); });
        note.appendChild(ok);
        shade.hidden = false;
        shade.classList.remove('fading');
        noteTimer = setTimeout(() => { ok.disabled = false; ok.focus({ preventScroll: true }); }, ACK_DELAY_MS);
    }
    placeNote();
}

// ---------- tips ----------
// Each tip shows once per device, one at a time. Some point at a new thing on the board (a
// windmill, a jelly block); others are Buddy explaining the basics. They queue up and wait
// for a quiet moment at the start of a turn.
const tipQueue = [];
function showTip(tip) {
    sim.s.noteTarget = tip.target ?? { kind: 'open' };
    showNote(tip.text);
    if (tip.key) {
        writeTips({ ...readTips(), [tip.key]: true });
        sim.s.seen = { ...sim.s.seen, [tip.key]: true };
    }
}
const tipDue = (tip) => !tip.key || !readTips()[tip.key];
const targetLives = (t) => !t || t.kind === 'open' || t.kind === 'launcher'
    || (t.kind === 'block' && sim.s.blocks[t.id]) || (t.kind === 'prop' && sim.s.props[t.id]) || (t.kind === 'pickup' && sim.s.pickups[t.id]);
function nextTip() {
    if (noteShown || phase !== 'aim' || paused()) return;
    while (tipQueue.length) {
        const tip = tipQueue.shift();
        if (!tipDue(tip)) continue;
        if (!targetLives(tip.target)) continue;     // gone already; it'll be introduced next time one shows up
        showTip(tip);
        return;
    }
}
function tourTip(key, text, { now = false, stay = false, first = false } = {}) {
    const tip = { key, text, stay };
    if (!tipDue(tip) || tipQueue.some((t) => t.key === key)) return;
    // Things on the board get introduced first; a tour tip only jumps in when none are waiting.
    // (The very basics, launching and hits, always go first.)
    if (now && !noteShown && (first || !tipQueue.some((t) => t.target && tipDue(t)))) showTip(tip);
    else tipQueue.push(tip);
}
// A new zone: introduce, in order, each kind of thing in it that hasn't been explained yet,
// pointing at the first one. They go ahead of anything else waiting.
function queueZoneTips() {
    const s = sim.s, tips = [];
    if (s.note) tips.push({ key: null, text: s.note, target: s.noteTarget ?? { kind: 'launcher' } });   // an upgrade
    // No tips about new things in Relaxed mode (they're kept for the regular game), or on the
    // surprise stages (they explain themselves in their own note).
    if (s.relaxed || isStage(s.bonus?.kind)) { tipQueue.unshift(...tips); return; }
    const blocks = Object.values(s.blocks), props = Object.values(s.props), pickups = Object.values(s.pickups);
    const add = (key, target) => { if (target && tipDue({ key }) && !tipQueue.some((t) => t.key === key)) tips.push({ key, text: THING_TIPS[key], target }); };
    const block = (f) => { const b = blocks.find(f); return b && { kind: 'block', id: b.id }; };
    const prop = (k) => { const p = props.find((x) => x.kind === k); return p && { kind: 'prop', id: p.id }; };
    add('ring', pickups[0] && { kind: 'pickup', id: pickups[0].id });
    add('single', block((b) => b.cells.length === 1 && !b.neutral && !b.jello && !b.loose));
    add('resting', block((b) => b.loose && !b.hung));
    add('jelly', block((b) => b.jello));
    add('grey', block((b) => b.neutral && !b.bomb));
    add('cup', block((b) => b.cup));
    add('windmill', prop('windmill'));
    add('mushroom', prop('mushroom'));
    add('vine', prop('vine'));
    add('bomb', prop('bomb'));
    add('seesaw', block((b) => b.seesaw && !b.loose));
    add('hangbomb', block((b) => b.bomb && b.hung != null));
    add('gold', block((b) => b.gold));
    add('jar', block((b) => b.jar));
    if (privateTab && s.depth >= 2 && tipDue({ key: 'private' })) {
        tips.unshift({ key: 'private', text: "Hey, are you in a private window? Nice dig so far, but I can't save it if you leave." });
    }
    tipQueue.unshift(...tips);
}
function hideNote() {
    clearTimeout(noteTimer);
    if (!noteShown) return;
    noteShown = false;
    buddyTalking = false;
    note.classList.add('fading'); buddy.classList.add('fading'); shade.classList.add('fading');
    fadeTimer = setTimeout(() => { note.hidden = true; buddy.setAttribute('hidden', ''); shade.hidden = true; }, FADE_MS);
}

// ---------- turn flow ----------

let acc = 0, settleSteps = 0, descendT = 0, shake = 0;
let autoSpeed = 1, hitStop = 0, lastStopAt = -Infinity, turnPops = 0;
const AUTO_AFTER = 4, AUTO_FAST = 1.8;      // seconds into a turn; how much faster the last balls go
function stopFor(sec) {                    // a hit stop, but never twice in quick succession (chains)
    const now = performance.now();
    if (now - lastStopAt < 250) return;
    lastStopAt = now;
    hitStop = Math.max(hitStop, sec);
}
// Ball positions before the latest step, so drawing can glide between steps.
const prevBallPos = new Map();
let stepAlpha = 1;


function readBest() { try { return Number(localStorage.getItem('boop-best-depth')) || 0; } catch { return 0; } }
function writeBest(d) { try { localStorage.setItem('boop-best-depth', String(d)); } catch { /* storage blocked */ } }

// Boop on the web is the free dig: 10 zones, a fair taste. Clearing the 10th ends the run with a
// cheer and a short pitch for Plooka!, the paid game, which keeps going (bombs from 15, bonus
// stages from 25, floods past 41).
const FREE_DEPTH = 10;
function overMode(free) {
    $('over').classList.toggle('free-end', free);
    $('over-title').textContent = free ? 'You made it!' : 'Out of shots';
    $('btn-again').textContent = free ? 'Start a new dig' : 'Play again';
    $('btn-again').classList.toggle('btn-primary', !free);
}
function freeEnd() {
    const d = sim.s.depth, before = readBest(), best = TEST_STAGE ? before : Math.max(before, d);
    if (!TEST_STAGE) writeBest(best);
    clearSave();
    audio.clear();
    phase = 'over';
    overMode(true);
    $('over-result').textContent = 'You dug through the whole free dig.';
    showStats($('over-stats'), runStats().slice(0, 2));
    $('over-best').textContent = '';
    $('over-say').textContent = 'All 10 zones! You\'re a natural.';
    showScreen('over');
}

function gameOver() {
    overMode(false);
    const d = sim.s.depth, before = readBest(), best = TEST_STAGE ? before : Math.max(before, d);
    if (!TEST_STAGE) writeBest(best);
    clearSave();
    audio.over();
    phase = 'over';
    $('over-result').textContent = `You reached depth ${d}.`;
    // How the run went: blocks popped, and zones cleared under par if any.
    showStats($('over-stats'), runStats().slice(0, 2));
    const isNew = d > before && before > 0;
    $('over-best').textContent = isNew ? `New best! (was ${before})` : `Best depth: ${best}`;
    $('over-best').classList.toggle('new', isNew);
    // Buddy has a kind word, whatever happened.
    const cheers = [
        "So close. I bet you go deeper next time.",
        'Nice run. Shake it off and go again?',
        "Those blocks won't know what hit them next time.",
        'Good digging. One more go?',
        "Every run teaches you something. Today I learned blocks are sneaky.",
    ];
    $('over-say').textContent = isNew ? 'A new best? I knew you had it in you.' : cheers[Math.floor(Math.random() * cheers.length)];
    showScreen('over');
}

// The last block popped: no waiting for the balls to finish. A short beat for the
// crayon bits, then the next zone comes up.
const CLEAR_BEAT = 0.5;
let clearT = 0;
function zoneCleared() {
    sim.endShots();
    clearT = 0;
    phase = 'cleared';
}

// A little pennant as the zone slides in: when you pass your best depth, at a few milestones,
// and at the start of each lap past 80. Nothing to tap. (The best depth is only saved at game
// over, so "New best!" shows once per run. Relaxed runs just get the milestones.)
const DEPTH_MARKS = new Set([25, 40, 50, 80]);
function depthMark(d) {
    if (d === FREE_DEPTH) return 'Last zone of the free dig!';
    const best = relaxed ? 0 : readBest();
    if (d > LAP && (d - 1) % LAP === 0) return `Lap ${(d - 1) / LAP + 1}!`;
    if (best >= 5 && d === best + 1) return 'New best!';
    if (best >= 5 && d === best) return 'Tied your best!';     // one more zone and it's a new best
    if (DEPTH_MARKS.has(d) || (d > LAP && d % 40 === 0)) return `Depth ${d}!`;
    return null;
}

const banner = $('banner');
let bannerTimer = 0;
function showBanner(text) {
    clearTimeout(bannerTimer);
    $('banner-text').textContent = text;
    banner.hidden = true; void banner.offsetWidth; banner.hidden = false;     // restart the fade
    bannerTimer = setTimeout(() => { banner.hidden = true; }, 2700);
}

const TIDY_EVERY = 5;           // zones between tidy-ups (see tidyUp)
function startZone() {
    // The free dig ends once depth 10 is cleared (and skips the stage that would follow it).
    if (sim.s.depth >= FREE_DEPTH && !TEST_STAGE) { freeEnd(); return; }
    if (runStarted) audio.clear();
    sim.genZone();
    if (water) { water.drain(); addJar(); }
    tintField();
    // Just out of a bonus stage: what it paid, on the pennant, where it's hard to miss (a
    // floater over the board went by while eyes were still on the last ball).
    let paid = null;
    if (sim.s.bonusPaid != null) {
        if (sim.s.bonusPaid > 0) paid = `+${sim.s.bonusPaid} ${sim.s.bonusPaid === 1 ? 'shot' : 'shots'}!`;
        else addFloater('Bonus over', W / 2, -2.2);
        sim.s.bonusPaid = null;
    }
    const mark = paid ?? (sim.s.bonus ? null : depthMark(sim.s.depth));
    if (mark) showBanner(mark);
    leafPiles?.seed(sim.s.blocks, sim.s.depth);
    if (sim.s.depth % TIDY_EVERY === 0) tidyUp();
    zoneOffset = -H;
    descendT = 0;
    phase = 'descend';
}

// The jar: rare, and not before depth 25, so it stays a nice surprise (with
// ?water=often: the first zone, then about every other zone). Small ones take over a single
// square; big ones (four squares) go in an open spot.
function addJar() {
    if (sim.s.bonus) return;
    if (WATER_MODE === 'often' ? sim.s.depth > 1 && Math.random() < 0.5 : sim.s.depth < 25 || Math.random() > 0.15) return;
    placeJar(Math.random() < 0.35);
}
function placeJar(big) {
    const testing = WATER_MODE === 'often';        // trying it out: up high, so the water has the whole board to run down
    if (!big && !testing) {
        const singles = Object.values(sim.s.blocks).filter((b) => b.cells.length === 1 && !b.neutral && !b.jello && !b.gold && !b.bomb && !b.tower && !b.cup && !b.seesaw);
        if (singles.length) { singles[Math.floor(Math.random() * singles.length)].jar = true; return; }
    }
    // An open spot, with a square of room all round it.
    {
        const n = big ? 2 : 1;
        const taken = new Set();
        const mark = (x, y, r = 1) => { for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) taken.add(`${Math.floor(x) + dx},${Math.floor(-y) + dy}`); };
        for (const id in sim.s.blocks) {
            const b = sim.s.blocks[id], p = sim.world.getRigidBody(b.body).translation();
            for (const [cx, cy] of b.cells) mark(p.x + cx, p.y + cy, 0);
        }
        for (const id in sim.s.pickups) mark(sim.s.pickups[id].x, sim.s.pickups[id].y, 0);
        for (const id in sim.s.props) {
            const pr = sim.s.props[id];
            if (pr.x || pr.y) mark(pr.x, pr.y, 2);
            for (const l of pr.links ?? []) { const t = sim.world.getRigidBody(l.body).translation(); mark(t.x, t.y, 0); }   // a vine, link by link
        }
        const open = [];
        for (let c = 0; c <= W - n; c++) for (let r = testing ? 2 : 4; r <= 13 - n; r++) {
            let free = true;
            for (let dc = -1; dc <= n && free; dc++) for (let dr = -1; dr <= n && free; dr++) if (taken.has(`${c + dc},${r + dr}`)) free = false;
            if (free) open.push([c, r]);
        }
        if (!open.length) { if (big) placeJar(false); return; }   // no room for a big one: a small one, then
        const top = Math.min(...open.map(([, r]) => r));
        const pick = testing ? open.filter(([, r]) => r <= top + 1) : open;
        const [c, r] = pick[Math.floor(Math.random() * pick.length)];
        const b = sim.addBlock(big ? [[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]] : [[c, r]], big ? 5 : 2);
        b.jar = true;
        sim.s.zoneHp0 += b.hp;
    }
}
// Props (windmills, mushrooms, vines, bombs, hoops, pegs...), for the water: whatever their shape,
// a drop inside one, or touching it, goes out to its surface, and a moving prop (a spinning
// windmill) carries the water along.
// Each prop piece is asked about its own shape directly (Rapier's collider.projectPoint), not
// through the world's lookup index: that index only catches up with changes on the next physics
// step, and asking it in between (a jar popping mid-shot) could fail outright and break the
// physics. The pieces are gathered fresh each frame, after the physics has stepped, so none of
// them can be gone by the time a drop asks.
const atPoint = { x: 0, y: 0 };
const PROP_BIT = 64;                         // G.PROP in sim.js
const pieceReach = new Map();                // collider handle → how far its shape reaches from its centre
const propPieces = [];                       // this frame's: { c, x, y, reach }
function shapeReach(sh) {
    if (sh.radius != null && sh.halfHeight != null) return sh.halfHeight + sh.radius;   // capsule
    if (sh.radius != null) return sh.radius;
    if (sh.halfExtents) return Math.hypot(sh.halfExtents.x, sh.halfExtents.y);
    if (sh.vertices) { let r = 0; for (let k = 0; k < sh.vertices.length; k += 2) r = Math.max(r, Math.hypot(sh.vertices[k], sh.vertices[k + 1])); return r; }
    return 30;                               // unknown: always ask
}
function gatherPropPieces() {
    propPieces.length = 0;
    const owner = sim.s.owner;
    for (const h in owner) {
        const t = owner[h]?.t;
        if (t === 'block' || t === 'ball' || t === 'pocket' || t === 'pickup') continue;
        const c = sim.world.getCollider(+h);
        if (!c || c.isSensor() || !((c.collisionGroups() >>> 16) & PROP_BIT)) continue;
        let reach = pieceReach.get(+h);
        if (reach == null) { reach = shapeReach(c.shape); pieceReach.set(+h, reach); }
        const p = c.translation();
        if (Number.isFinite(p.x) && Number.isFinite(p.y)) propPieces.push({ c, x: p.x, y: p.y, reach });
    }
    if (pieceReach.size > 2000) pieceReach.clear();
}
// A drop far from every prop can't reach one for a few steps, so it skips asking (a drop moves
// at most about 0.1 a step; a spinning prop's tip a little more). Saves most of the lookups.
const propSkip = new Uint8Array(512);
// If a lookup fails anyway, the water stops checking props for the rest of the run rather than
// taking the game down.
let propLookupBroken = false;
const ON_BOARD = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x > -2 && x < W + 2 && y < 2 && y > -H - 2;
function propSolid(x, y, i = -1) {
    if (propLookupBroken || !propPieces.length || !ON_BOARD(x, y)) return null;
    if (i >= 0 && propSkip[i] > 0) { propSkip[i]--; return null; }
    atPoint.x = x; atPoint.y = y;
    let best = null, bestD = Infinity, gap = Infinity;
    try {
        for (const pc of propPieces) {
            const dc = Math.hypot(x - pc.x, y - pc.y) - pc.reach;     // how far outside its reach the drop is
            if (dc > 0.06) { if (dc < gap) gap = dc; continue; }
            const pr = pc.c.projectPoint(atPoint, false);
            if (!pr) continue;
            const d = pr.isInside ? -1 : Math.hypot(x - pr.point.x, y - pr.point.y);
            if (d < bestD) { bestD = d; best = { pc, point: pr.point, isInside: pr.isInside }; }
        }
    } catch (err) { propLookupBroken = true; console.warn('Water: prop lookup failed, ignoring props from now on', err); return null; }
    if (!best) { if (i >= 0) propSkip[i] = Math.min(20, Math.max(0, Math.floor(gap / 0.16))); return null; }
    const px = best.point.x, py = best.point.y, dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
    const body = best.pc.c.parent();
    if (!best.isInside && d > 0.04) {
        // Near a prop that's standing still but not touching: skip a few steps. A moving one (a
        // windmill, a swinging bomb) gets checked every step.
        if (i >= 0 && (!body || body.isFixed())) propSkip[i] = Math.min(20, Math.floor((d - 0.04) / 0.16));
        return null;
    }
    if (d < 1e-6) return null;
    const sg = best.isInside ? -1 : 1, nx = (dx / d) * sg, ny = (dy / d) * sg;   // out of the prop
    const out = { x: px + nx * 0.04, y: py + ny * 0.04, slide: null, vx: 0, vy: 0 };
    if (body && !body.isFixed()) {
        const t = body.translation(), v = body.linvel(), w = body.angvel();
        const vx = v.x - w * (out.y - t.y), vy = v.y + w * (out.x - t.x);
        if (vx * vx + vy * vy > 0.25) { out.vx = vx; out.vy = vy; }
    }
    return out;
}
// The golf stage's ledges, for the water: [[x, y, hx, hy], ...]. A drop inside one goes out the top.
function rectSolid(rects, x, y) {
    for (const [cx, cy, hx, hy] of rects) {
        if (Math.abs(x - cx) < hx && Math.abs(y - cy) < hy) return { x, y: cy + hy + 0.03, slide: null };
    }
    return null;
}
// A jar that's been popped doesn't vanish: it tips over toward the middle of the board and the
// water pours out of its mouth, the level inside dropping, then the empty jar shrinks away.
const tipping = [];
function tipJar(v, e) {
    const big = v?.cells.length === 4, n = big ? 260 : 130;
    const mesh = v?.jarMesh;
    if (!mesh) { water.spill(e.x, e.y, n, big ? 1.2 : 0.6); return; }
    scene.attach(mesh);                                  // out of the block (it's going), staying where it is
    const a0 = mesh.rotation.z;
    tipping.push({ mesh, mat: mesh.userData.jarMat, size: mesh.userData.size, n, a0, to: a0 + (e.x < W / 2 ? -1.9 : 1.9), t: 0, pour: null, gone: 0 });
}
function updateTipping(dt) {
    for (let i = tipping.length - 1; i >= 0; i--) {
        const j = tipping[i], m = j.mesh, u = j.mat.uniforms;
        j.t += dt;
        const k = Math.min(1, j.t / 0.45), a = j.a0 + (j.to - j.a0) * (1 - (1 - k) ** 3);
        m.rotation.z = a; u.uAngle.value = a - tilt;
        const r = 0.5 * j.size, mx = m.position.x - r * Math.sin(a), my = m.position.y + r * Math.cos(a);   // its mouth
        if (!j.pour && Math.abs(a - j.a0) > 1) j.pour = water.spill(mx, my, j.n, 0.2 * j.size, j.size > 1 ? 3 : 2, -Math.sin(a) * 3, Math.cos(a) * 3 - 0.5, 0.09);
        if (j.pour) { j.pour.x = mx; j.pour.y = my; u.uLeft.value = j.pour.left / j.n; }
        if (j.pour && j.pour.left <= 0) {
            j.gone += dt;
            m.scale.setScalar(Math.max(0, 1 - j.gone / 0.35));
            if (j.gone >= 0.35) { jarMats.delete(j.mat); discard(m); tipping.splice(i, 1); }
        }
        animating = true;
    }
}
function tintJar(mat, name) {
    const u = mat.uniforms;
    u.uInk.value.setHex(theme.edge); u.uGlass.value.setHex(GLASS[name]);
    u.uWater.value.setHex(WATER[name][0]); u.uDeep.value.setHex(WATER[name][1]);
}
// The water, each frame: flow round the blocks where they are now.
function updateWater(dt) {
    const blocks = [];
    let moved = false;
    for (const id in sim.s.blocks) {
        const b = sim.s.blocks[id];
        if (b.jello) continue;                      // water runs through jelly, same as balls
        let sh = waterShapes.get(b.id);
        if (!sh) waterShapes.set(b.id, (sh = blockShape(b)));
        const body = sim.world.getRigidBody(b.body), p = body.translation(), v = body.linvel();
        sh.x = p.x; sh.y = p.y; sh.a = body.rotation(); sh.k = b.scale;
        sh.vx = v.x; sh.vy = v.y; sh.w = body.angvel();
        if (v.x * v.x + v.y * v.y > 0.1 || Math.abs(sh.w) > 0.3) moved = true;
        blocks.push(sh);
    }
    // A prop moving (a windmill turning, a bomb swinging) stirs a still pool too.
    if (!moved) for (const id in sim.s.props) {
        for (const h of sim.s.props[id].bodies ?? []) {
            const rb = sim.world.getRigidBody(h);
            if (!rb || rb.isFixed()) continue;
            const v = rb.linvel();
            if (v.x * v.x + v.y * v.y > 0.01 || Math.abs(rb.angvel()) > 0.05) { moved = true; break; }
        }
        if (moved) break;
    }
    if (waterShapes.size > blocks.length + 20) for (const id of waterShapes.keys()) if (!sim.s.blocks[id]) waterShapes.delete(id);
    const balls = sim.s.balls.map((b) => {
        const rb = sim.world.getRigidBody(b.body), t = rb.translation(), v = rb.linvel();
        return { id: b.body, x: t.x, y: t.y, vx: v.x, vy: v.y };
    });
    const onBlocks = blockSolid(blocks);
    const anyProps = Object.keys(sim.s.props).length > 0;
    if (anyProps && water.active()) gatherPropPieces(); else propPieces.length = 0;
    let solid = anyProps ? (x, y, i) => onBlocks(x, y) ?? propSolid(x, y, i) : onBlocks;
    if (golfPool) {
        // The golf stage: the hill and the ledges are solid too.
        const { ground, rects } = golfPool;
        solid = (x, y, i) => onBlocks(x, y) ?? ground(x, y) ?? rectSolid(rects, x, y) ?? propSolid(x, y, i);
        water.setOffset(zoneOffset);
    }
    updateTipping(dt);
    // Tilt eases toward the phone's lean (slowly, so the water rolls over rather than rushing), and
    // settles back level with Reduce Motion.
    const lean = tiltOn && !calmMotion.matches ? tiltTarget : 0;
    const turnBy = ((lean - tilt + Math.PI * 3) % (Math.PI * 2)) - Math.PI;   // the short way round
    tilt += turnBy * Math.min(1, dt * 1.8);
    if (!Number.isFinite(tilt)) tilt = 0;           // a bad reading never sticks: back to level
    if (tilt > Math.PI) tilt -= Math.PI * 2; else if (tilt < -Math.PI) tilt += Math.PI * 2;
    water.setTilt(tilt);
    water.update(dt, solid, balls, moved || Math.abs(turnBy) > 0.01);
    if (water.moving()) animating = true;
    const now = performance.now() / 1000 % 1000;
    for (const m of jarMats) m.uniforms.uTime.value = now;
    for (const v of blockViews.values()) if (v.jarMesh) v.jarMesh.userData.jarMat.uniforms.uAngle.value = v.group.rotation.z - tilt;   // its water stays level if the block swings (or the phone tips)
    // Leaves on the floor float up on the pool as it fills (and sink back when it drains). The
    // golf stage sets its own (round its hill).
    if (!leafPiles || golfPool) return;
    const top = water.active() ? water.surface() : null;
    if ((top == null) !== (waterTop == null) || (top != null && Math.abs(top - waterTop) > 0.05)) { leafPiles.setWater(top, null, water.surfaceAt, water.flowAt); waterTop = top; }
}

// Every few zones, as the next one slides in: tidy the physics bookkeeping, forget any sketch
// material no longer on screen, and let the renderer drop its cached draw lists.
function tidyUp() {
    sim.tidy();
    const live = new Set();
    scene.traverse((o) => { if (o.material) live.add(o.material); });
    for (let i = sketchMats.length - 1; i >= 0; i--) if (!live.has(sketchMats[i])) sketchMats.splice(i, 1);
    renderer.renderLists.dispose();
}

// The turn ends when the last ball is gone. If you have shots left you can aim right away,
// even while blocks are still tumbling (the guide keeps up). Only your very last shot waits
// for the board to settle, since a late tumble could still clear the zone.
let worldSettling = false;
function endTurn() {
    if (turnTime > LONG_TURN) tourTip('fast', finePointer
        ? 'Waiting on a long bounce? Hold the mouse button (or Space) while balls fly to speed things up.'
        : 'Waiting on a long bounce? Press and hold anywhere while balls fly to speed things up.');
    if (sim.cleared()) { startZone(); return; }
    settleSteps = 0;
    if (sim.s.bonus && sim.s.bonus.shots <= 0) { phase = 'settle'; return; }       // last bonus shot: let it finish, then move on
    if (sim.s.supply > 0 || sim.s.bonus) { worldSettling = true; readyToAim(); return; }
    phase = 'settle';
}

function readyToAim() {
    consumeEvents();
    if (sim.cleared()) { startZone(); return; }   // cleared (the last blocks may have tumbled out)
    if (sim.s.bonus && sim.s.bonus.shots <= 0) { startZone(); return; }   // the bonus stage is over: on to the next zone
    if (!sim.s.bonus && sim.s.supply <= 0) { gameOver(); return; }
    phase = 'aim';
    if (runStarted) saveRun();
    nextTip();
}

// ---------- saving ----------
// The run is saved in this browser at the start of every turn, with nothing in flight. Close
// the page mid-shot and you only lose that shot. Game over or New game clears it.
const SAVE_KEY = 'boop-save-v1', RELAXED_SAVE_KEY = 'boop-save-relaxed-v1';
// Test link: ?stage=golf (or pachinko, tower, hoops) jumps straight to that bonus stage. It
// has its own save and never touches your real run or best depth.
const TEST_STAGES = { pachinko: 25, tower: 30, golf: 35, hoops: 40 };
const TEST_STAGE = (() => { try { const k = new URLSearchParams(location.search).get('stage'); return TEST_STAGES[k] ? k : null; } catch { return null; } })();
const saveKey = () => (TEST_STAGE ? 'boop-save-test' : relaxed ? RELAXED_SAVE_KEY : SAVE_KEY);   // each mode keeps its own run
let fromSave = false;     // this run was picked back up from a save (start screen says Continue)

function toBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}
function fromBase64(text) {
    const bin = atob(text), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}
function saveRun() {
    // Only between turns. A save taken mid-shot would bring the balls back as if it were
    // your turn, and you could fire more on top of them.
    if (phase !== 'aim') return;
    try {
        const { world, s } = sim.save();
        localStorage.setItem(saveKey(), JSON.stringify({ depth: sim.s.depth, world: toBase64(world), s }));
    } catch { /* storage full or blocked: the game just isn't saved */ }
}
function clearSave() { try { localStorage.removeItem(saveKey()); } catch { /* storage blocked */ } }
function loadRun() {
    if (TEST_STAGE) return null;          // the test link always starts fresh at its stage
    try {
        const raw = localStorage.getItem(saveKey());
        if (!raw) return null;
        const data = JSON.parse(raw);
        return Sim.load(RAPIER, fromBase64(data.world), data.s);
    } catch {
        clearSave();      // unreadable (an older version, say): start fresh
        return null;
    }
}

// Tips about new things show once per device, not once per run: what's been explained
// is remembered here and handed to each new run. How to play can reset it.
const TIPS_KEY = 'boop-tips-seen';
function readTips() { try { return JSON.parse(localStorage.getItem(TIPS_KEY)) || {}; } catch { return {}; } }
function writeTips(seen) { try { localStorage.setItem(TIPS_KEY, JSON.stringify(seen)); } catch { /* storage blocked */ } }

function restart(saved = null) {
    if (sim) sim.free();
    for (const v of blockViews.values()) discard(v.group);
    for (const g of pickupViews.values()) discard(g);
    for (const v of propViews.values()) discard(v.group);
    for (const f of fadingProps) discard(f.v.group);
    for (const b of booms) discard(b.ring);
    booms.length = 0;
    fadingProps.length = 0;
    for (const v of ballViews.values()) discard(v.group);
    for (const f of fadingBalls) discard(f.group);
    fadingBalls.length = 0;
    for (const b of bobbing) discard(b.group);
    bobbing.length = 0;
    blockViews.clear(); pickupViews.clear(); propViews.clear(); ballViews.clear();
    crumbs.clear();
    pops.length = 0; slides.length = 0;
    leafPiles?.clear();
    leafPiles?.setWater(null);
    water?.clear(); waterShapes.clear(); jarIds.clear(); jarMats.clear(); waterTop = null; golfPool = null;
    for (const j of tipping) discard(j.mesh);
    tipping.length = 0;
    keyAim = false;
    if (saved) {
        sim = saved;
        // Trying water out (?water=often): a run picked back up gets a jar too (they're otherwise
        // only added as a new zone comes up).
        if (water && WATER_MODE === 'often' && !sim.s.bonus && !Object.values(sim.s.blocks).some((b) => b.jar)) {
            placeJar(false);
            const jar = Object.values(sim.s.blocks).find((b) => b.jar);
            if (jar && tipDue({ key: 'jar' })) tipQueue.unshift({ key: 'jar', text: THING_TIPS.jar, target: { kind: 'block', id: jar.id } });
        }
        tintField();
        leafPiles?.seed(sim.s.blocks, sim.s.depth);
        runStarted = true;
        fromSave = true;
        zoneOffset = 0;
        phase = 'aim';
        return;
    }
    clearSave();
    runStarted = false;
    fromSave = false;
    sim = Sim.create(RAPIER, (Math.random() * 2 ** 31) | 0);
    sim.s.relaxed = relaxed;
    lastShotAngle = null;
    sim.s.seen = readTips();
    if (TEST_STAGE && !relaxed) {
        // Straight to the stage: as if the depth before it was just cleared, with a deep run's launcher.
        sim.s.depth = TEST_STAGES[TEST_STAGE];
        sim.s.volley = 4;
        sim.s.supply = 30;
    }
    startZone();
}

function tick(frameDt) {
    if (phase === 'cleared') {
        clearT += frameDt;
        if (clearT >= CLEAR_BEAT) startZone();
        return;
    }
    if (phase === 'descend') {
        descendT += frameDt;
        const t = Math.min(1, descendT / DESCEND_TIME);
        zoneOffset = -H * (1 - t) ** 3;
        if (t >= 1) {
            zoneOffset = 0;
            // First time something new shows up, say what it does in one line.
            queueZoneTips();
            if (!sim.s.relaxed) writeTips({ ...readTips(), ...sim.s.seen });
            readyToAim();
        }
        return;
    }
    const settlingWhileAiming = phase === 'aim' && worldSettling;
    if (phase !== 'play' && phase !== 'settle' && !settlingWhileAiming) return;

    const s = sim.s;
    // Last balls: once only one or two are still bouncing a few seconds into the turn, the
    // game eases up to a bit faster by itself (holding still speeds it up more).
    const shots = s.shots;
    const trickle = phase === 'play' && turnTime > AUTO_AFTER && !(shots && shots.left > 0) && s.balls.length <= 2 && (shots?.fired ?? 0) >= 1;
    autoSpeed += ((trickle ? AUTO_FAST : 1) - autoSpeed) * (1 - Math.exp(-frameDt * 2));
    // Hit stop: a big pop, a bomb or a nail coming out holds everything for a blink.
    if (hitStop > 0 && !fastForward()) hitStop = Math.max(0, hitStop - frameDt);
    else acc += frameDt * (fastForward() ? FAST : autoSpeed);   // real time, unless you're holding to speed up
    if (phase === 'play') turnTime += frameDt;
    let n = 0;
    while (acc >= DT && n < 30) {
        acc -= DT; n++;
        prevBallPos.clear();
        for (const b of s.balls) { const t = sim.world.getRigidBody(b.body).translation(); prevBallPos.set(b.body, [t.x, t.y]); }
        sim.step();
        if (phase === 'play' && sim.cleared()) { zoneCleared(); break; }
        if (phase === 'play' && sim.turnDone()) { endTurn(); break; }
        if (phase === 'settle' && (sim.settled() || ++settleSteps > MAX_SETTLE_STEPS)) { readyToAim(); break; }
        if (phase === 'aim' && worldSettling) {
            if (sim.cleared()) { worldSettling = false; startZone(); break; }   // the last blocks tumbled out
            guideAngle = null;      // the board moved: the guide needs working out again
            if (sim.settled() || ++settleSteps > MAX_SETTLE_STEPS) { worldSettling = false; break; }
        }
    }
    if (n >= 30) acc = 0;   // tab was in the background; don't try to catch up
    // How far we are toward the next step: draw balls that far between their last two positions.
    // Without this, screens faster than the physics (90/120 Hz) show balls moving in uneven hops.
    stepAlpha = Math.min(1, acc / DT);
    consumeEvents();
}

let last = performance.now();
let slowFrames = 0, timedFrames = 0;
// The first few seconds after starting (or coming back to the tab) are always a bit rough:
// shaders compiling, the first zone building, the browser warming up. Frame timing isn't judged
// until that's over, or a slow start would lower the resolution and the frame rate for nothing.
let settleUntil = performance.now() + 3000;
const recentDt = [];
function watchFrameRate(rawDt) {
    // Learn the screen's own pace first (120, 60, or 30 in Low Power Mode), so a phone capped
    // at 30 isn't mistaken for a struggling one. If a quarter of the last 60 frames missed it,
    // drop the resolution a step.
    recentDt.push(rawDt); if (recentDt.length > 90) recentDt.shift();
    const pace = recentDt.length < 20 ? 1 / 60 : [...recentDt].sort((a, b) => a - b)[Math.floor(recentDt.length * 0.25)];
    timedFrames += 1;
    if (rawDt > pace * 1.6) slowFrames += 1;
    if (timedFrames < 60) return;
    if (slowFrames >= 15 && pixelStep < PIXEL_RATIOS.length - 1 && !PERF_DPR) {
        pixelStep += 1;
        renderer.setPixelRatio(PIXEL_RATIOS[pixelStep]);
        fitCamera();
    }
    slowFrames = 0;
    timedFrames = 0;
}
let lastRender = -Infinity, lastInput = 0, animating = false, idleMotion = false;

// Frame pacing: a steady rate feels smoother than a wandering one. We aim for 60; if this
// device can't hold it, we settle at 30 and try 60 again later. The physics has its own
// fixed clock, so game speed never changes.
let targetFps = 60, lastPaced = -Infinity, paceFrames = 0, paceMissed = 0, paceWork = 0, paceWindows = 0;
function pace(now, workMs) {
    const interval = 1000 / targetFps;
    paceFrames += 1;
    if (now - lastPaced > interval * 1.5) paceMissed += 1;       // this frame came late
    paceWork += workMs;
    lastPaced = now;
    if (paceFrames < 60) return;
    const missed = paceMissed / paceFrames, work = paceWork / paceFrames;
    if (targetFps === 60 && missed > 0.25) paceWindows = paceWindows > 0 ? paceWindows + 1 : 1;
    else if (targetFps === 30 && work < 6 && missed < 0.05) paceWindows = paceWindows < 0 ? paceWindows - 1 : -1;
    else paceWindows = 0;
    if (paceWindows >= 2) { targetFps = 30; paceWindows = 0; }          // two rough seconds: settle at 30
    if (paceWindows <= -4) { targetFps = 60; paceWindows = 0; }         // ~8 easy seconds: try 60 again
    paceFrames = paceMissed = paceWork = 0;
}
for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'resize']) {
    window.addEventListener(type, () => { lastInput = performance.now(); }, { passive: true, capture: true });
}
// Test link: ?perf=1 shows a small readout (draws a second, the game's JavaScript per frame,
// and how long each draw takes the GPU, timed by waiting for it to finish, so only in this mode).
// &dpr=2 holds the resolution there, so runs compare fairly.
const perf = { frames: 0, draws: 0, jsMs: 0, drawMs: 0, t0: performance.now(), last: null };
let perfEl = null;
const perfPx = new Uint8Array(4);
function drawScene() {
    const wet = bakeField();
    if (wet) water.mesh.visible = false;          // it's in the background picture
    if (!PERF) { renderer.render(scene, camera); if (wet) water.mesh.visible = true; return; }
    const t = performance.now();
    renderer.render(scene, camera);
    if (wet) water.mesh.visible = true;
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, perfPx);   // waits for the GPU to finish the frame
    perf.drawMs += performance.now() - t;
    perf.draws += 1;
}
function perfFrame(now, jsMs) {
    perf.frames += 1; perf.jsMs += jsMs;
    if (now - perf.t0 < 1000) return;
    const secs = (now - perf.t0) / 1000;
    perf.last = { drawsPerSec: +(perf.draws / secs).toFixed(1), jsMsPerFrame: +(perf.jsMs / Math.max(1, perf.frames)).toFixed(2),
        drawMs: +(perf.drawMs / Math.max(1, perf.draws)).toFixed(2), gpuMsPerSec: +(perf.drawMs / secs).toFixed(1),
        dpr: renderer.getPixelRatio(), targetFps, calls: renderer.info.render.calls, phase };
    perf.frames = perf.draws = perf.jsMs = perf.drawMs = 0; perf.t0 = now;
    if (!perfEl) { perfEl = document.createElement('pre'); perfEl.style.cssText = 'position:fixed;left:4px;bottom:44px;z-index:50;margin:0;padding:4px 6px;font:11px/1.3 ui-monospace,monospace;background:#000a;color:#fff;border-radius:4px;pointer-events:none'; document.body.appendChild(perfEl); }
    const l = perf.last;
    perfEl.textContent = `${l.drawsPerSec} draws/s · GPU ${l.drawMs} ms/draw (${l.gpuMsPerSec} ms/s)\nJS ${l.jsMsPerFrame} ms/frame · ${l.calls} calls · ${l.dpr}x · ${l.targetFps} fps`;
}
function frame(now) {
    // Skip screen refreshes that come sooner than the target rate.
    if (now - last < 1000 / targetFps - 2) { requestAnimationFrame(frame); return; }
    const workStart = performance.now();
    const rawDt = (now - last) / 1000;
    const frameDt = Math.min(0.12, rawDt);   // slow frames catch up instead of playing in slow motion
    last = now;
    if (!document.hidden && rawDt < 0.5 && now > settleUntil) watchFrameRate(rawDt);
    if (sim) {
        // Paused while the start screen or how-to is up: the board stays as it was.
        // (A new zone still slides into place, so the board behind the start screen is ready.)
        const dt = paused() && phase !== 'descend' ? 0 : frameDt;
        tick(dt);
        if (keyAim && phase === 'aim') keyboardAim(dt);
        if ((aiming || keyAim || mouseAim) && phase === 'aim') {
            easeAim(dt);
            if (keyAim || mouseAim || !aimCancel) { drawGuide(shownAngle()); inkGuide(dt); }
        }
        if (noteShown) placeNote();
        animating = false;          // set by syncView if anything on the board is still moving
        idleMotion = jarMats.size > 0 && !calmMotion.matches;   // ...and idleMotion if something on it gently moves by itself (a jar sloshing)
        syncView(dt);
        if (water) updateWater(dt);
        crumbs.update(dt);
    }
    // Short shake when a tumbling block lands hard.
    shake = Math.max(0, shake - frameDt * 0.6);
    camera.position.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0);
    // Don't redraw a picture that hasn't changed (it's mostly about battery). Every frame the moment
    // anything moves or you touch the board. While you think about a shot (or hold your finger
    // still), ten times a second if something gently moves by itself (a gold block's twinkle, a
    // bomb's spark, a jar sloshing), otherwise once a second just in case. Behind a menu, once a
    // second. Input, resizing and theme changes count as touching the board.
    const still = sim && paused() && phase !== 'descend';
    const holding = (aiming || keyAim) && now - guideChangedAt > 250 && guideInked;
    const idle = sim && !still && phase === 'aim' && (!(aiming || keyAim) || holding) && !worldSettling && !animating && shake === 0
        && now - lastInput > 400 && !crumbs.active();   // (while aiming the world only steps when worldSettling)
    const every = still ? 1000 : idle ? (idleMotion ? 100 : 1000) : 0;
    const jsMs = performance.now() - workStart;
    if (now - lastRender >= every) { drawScene(); lastRender = now; }
    if (PERF) perfFrame(now, jsMs);
    if (!document.hidden && rawDt < 0.5 && now > settleUntil) pace(now, performance.now() - workStart);
    requestAnimationFrame(frame);
}

// A shader compiles the first time something that uses it is drawn, and on a phone that freezes a
// frame or two (going into the golf stage was a visible stall). So once the start screen is up,
// one of every kind of shape the game can show is compiled ahead, in the background where the
// browser can, and kept: a shader stays compiled while something still uses it.
const warmKept = [];
function warmShaders() {
    try {
        const warm = new THREE.Scene();
        const shapes = [
            makeBlockMesh([[0, 0]], false, 1), makeBlockMesh([[0, 0]], true, 2),
            makeHillMesh([[0, -1], [1, -0.4], [2, -1]], [1, -0.5, 0.2, 0.1], { x0: 0, x1: 2, bottom: -2, top: 0, fill: 0x6fae6a, ink: 0x2b2622, holeColor: 0x2b2622 }),
            makeNetMesh(0.4, 0.22, 0.5, 0x2b2622),
            new THREE.Mesh(new THREE.PlaneGeometry(1, 1), makeJarMaterial()),
            // The golf flag's kind: a filled shape and an ink outline drawn as a line.
            new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, -0.3)])), new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, depthWrite: false })),
            new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.5, 0, 0), new THREE.Vector3(0, -0.3, 0)]), outlineMat),
        ];
        shapes.forEach((m, i) => { m.position.set(i, -2, 0); warm.add(m); warmKept.push(m); });
        const compile = (sc) => (renderer.compileAsync ? renderer.compileAsync(sc, camera) : renderer.compile(sc, camera));
        compile(warm);
        const shown = water.mesh.visible;          // the water's own shader too, though no pool is up yet
        water.mesh.visible = true;
        compile(scene);
        // ...and as it's drawn into the background picture once it settles (see bakeField).
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(fieldRT);
        fieldScene.add(water.mesh, boardFrame);
        renderer.compile(fieldScene, fieldCam);
        scene.add(water.mesh, boardFrame);
        renderer.setRenderTarget(was);
        water.mesh.visible = shown;
        water.warm();
    } catch (err) { console.warn('Boop: warming shaders failed (they compile when first drawn instead)', err); }
}

// ---------- light / dark ----------
// Follows the system setting until the player picks one; the pick is remembered.

const themeButton = $('theme-toggle');
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
function readThemePick() { try { return localStorage.getItem('boop-theme'); } catch { return null; } }
function writeThemePick(v) { try { localStorage.setItem('boop-theme', v); } catch { /* storage blocked */ } }

// Digging down: the field darkens a step every 10 depths (11, 21, 31), like layers of earth.
// Subtle, and in both light and dark.
const FIELD_DEEP = { light: 0xe3cfab, dark: 0x0e0b09 };
const fieldColor = new THREE.Color(), deepColor = new THREE.Color();
function tintField() {
    const band = Math.min(3, Math.floor(((sim?.s.depth ?? 1) - 1) / 10));
    fieldColor.setHex(theme.field).lerp(deepColor.setHex(FIELD_DEEP[themeName()]), band * 0.14);
    fieldMat.uniforms.uField.value.copy(fieldColor);
    fieldMat.uniforms.uBonus.value = sim?.s.bonus ? 1 : 0;      // bonus stages get a crosshatch
}
function themeName() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
function applyTheme(name) {
    theme = THEMES[name];
    document.documentElement.dataset.theme = name;
    renderer.setClearColor(theme.paper);
    tintField();
    fieldMat.uniforms.uHatch.value.setHex(theme.line);
    fieldMat.uniforms.uStrength.value = name === 'dark' ? 0.08 : 0.12;   // light paper needs a touch more to show
    lineMat.color.setHex(theme.line);
    outlineMat.color.setHex(theme.edge);
    setSketchInk(theme.line, theme.edge);
    propArt.setTheme(name);
    water?.setColors(WATER[name][0], WATER[name][1], theme.edge);
    for (const m of jarMats) tintJar(m, name);
    ballMat.color.setHex(theme.ball);
    dotInk.setHex(theme.line);
    dotFade.setHex(theme.guideEnd);
    dotHit.setHex(theme.hit);
    lastShotMat.color.setHex(theme.line);
    railMat.color.setHex(theme.line);
    arrowMat.color.setHex(theme.line);
    JELLO.text = theme.jelloText;
    for (const v of blockViews.values()) {
        v.mesh.material.uniforms.uInk.value.setHex(theme.edge);
        if (v.bomb) propArt.tintBomb(v.bomb, name);
        else if (v.neutral) v.mesh.material.uniforms.uFill.value.setHex(NEUTRAL[name]);
        if (v.jello) { v.label.userData.color = theme.jelloText; drawLabel(v.label, String(v.hp)); }
    }
    for (const v of propViews.values()) propArt.retint(v, name);
    const next = name === 'dark' ? 'light' : 'dark';
    themeButton.setAttribute('aria-label', `Switch to ${next} mode`);
    showThemePick();
    guideAngle = null;   // redraw the guide in the new colours
}
const currentTheme = () => readThemePick() ?? (systemDark.matches ? 'dark' : 'light');
systemDark.addEventListener('change', () => { if (!readThemePick()) applyTheme(currentTheme()); });
const flipTheme = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    writeThemePick(next);
    applyTheme(next);
};
themeButton.addEventListener('click', flipTheme);
// Settings: Auto (follow the system), Light or Dark. The moon button on the board picks one too.
const themeSeg = [...document.querySelectorAll('#theme-seg button')];
function showThemePick() {
    const pick = readThemePick() ?? 'auto';
    for (const b of themeSeg) { const on = b.dataset.pick === pick; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
}
function pickTheme(pick) {
    if (pick === 'auto') { try { localStorage.removeItem('boop-theme'); } catch { /* storage blocked */ } }
    else writeThemePick(pick);
    applyTheme(currentTheme());
}
themeSeg.forEach((b, i) => {
    b.addEventListener('click', () => pickTheme(b.dataset.pick));
    b.addEventListener('keydown', (e) => {          // a radio group: arrows move the pick
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = themeSeg[(i + step + themeSeg.length) % themeSeg.length];
        pickTheme(next.dataset.pick); next.focus();
    });
});
showThemePick();
applyTheme(currentTheme());

// ---------- start screen ----------
// The first zone builds behind the start screen; Play just lifts the screen.

const menu = $('menu'), howto = $('howto'), over = $('over'), news = $('news'), settings = $('settings');
const TAGLINE = $('menu-tagline').textContent;
// ---------- what's new ----------
// One entry per release worth telling about, newest first (hotfixes get none). Returning
// players get a nudge once per entry. Keep `line` short (Boop says it) and give each item a
// picture or an ICON, a title and a sentence.
const ICON = {
    aim: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l12 7-5.5 1.5L9 17z"/><path d="M12.5 12.5l5 5"/></svg>',
    sound: '<svg viewBox="0 0 22 22"><path d="M3 8.5h3.5L11 4.5v13l-4.5-4H3z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14.5 8a4 4 0 0 1 0 6"/><path d="M17 5.5a7.5 7.5 0 0 1 0 11"/></g></svg>',
    fast: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l7 6-7 6z"/><path d="M13 6l7 6-7 6z"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8.5v6M9 11.5h6"/></svg>',
    summary: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 19V11M12 19V5M19 19v-5"/></svg>',
    awake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
    finger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13V6a1.5 1.5 0 0 1 3 0v5.5"/><path d="M13 11v-1a1.5 1.5 0 0 1 3 0v1.5"/><path d="M16 11.5a1.5 1.5 0 0 1 3 0v3a6.5 6.5 0 0 1-6.5 6.5h-.5a5.5 5.5 0 0 1-4.6-2.5L5 15.3a1.6 1.6 0 0 1 2.7-1.8L10 16"/><path d="M8 4.6a3.5 3.5 0 0 1 7 0" stroke-width="1.6"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2.4"/><path d="M18.00 12.00L21.00 12.00M16.24 16.24L18.36 18.36M12.00 18.00L12.00 21.00M7.76 16.24L5.64 18.36M6.00 12.00L3.00 12.00M7.76 7.76L5.64 5.64M12.00 6.00L12.00 3.00M16.24 7.76L18.36 5.64" stroke-width="3.6" stroke-linecap="butt"/></svg>',
    relax: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 12c-2-2.7-3.5-4-5.5-4a4 4 0 0 0 0 8c2 0 3.5-1.3 5.5-4s3.5-4 5.5-4a4 4 0 0 1 0 8c-2 0-3.5-1.3-5.5-4z"/></svg>',
    shapes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 4h7v7H6.5v6H3z"/><path d="M13 9h8v4h-4v7h-4z"/></svg>',
};
const WHATS_NEW = [
    {
        version: '1.7',
        line: 'New in 1.7: the free dig is 10 zones, start to finish.',
        items: [
            { icon: 'summary', title: 'A 10-zone dig', text: "Clear depth 10 and you've finished the free dig. Plooka! keeps going on iPhone and iPad, with bombs, bonus stages and more." },
        ],
    },
    {
        version: '1.5',
        line: 'New in 1.5: Relaxed mode, for a laid-back game or a little player.',
        items: [
            { icon: 'relax', title: 'Relaxed mode', text: 'Flip it on in Settings for easier zones, smaller numbers and shots that never run out. It keeps its own game, so yours stays right where you left it.' },
        ],
    },
    {
        version: '1.4',
        line: 'New in 1.4: move the launcher, and aim right where you touch.',
        items: [
            { icon: 'move', title: 'Move the launcher', text: 'Tap it and drag it along the top for a better angle. It stays where you leave it. On a keyboard, hold Alt (Option) and press ← or →.' },
            { icon: 'finger', title: 'Touch to aim', text: 'Touch where you want the ball to go, and the launcher points right at it. Slide to fine-tune, then let go. A quick tap just aims. Slide off the board if you change your mind.' },
            { icon: 'gear', title: 'Menu and Settings', text: 'The game pauses itself when you switch apps, and the menu button pauses it too. Sound moved into Settings.' },
        ],
    },
    {
        version: '1.2.3',
        line: 'New in 1.2.3: hold to speed up, a run summary and a home screen icon.',
        items: [
            { icon: 'fast', title: 'Hold to speed up', text: 'Ever had a ball stuck bouncing between a block and the ceiling? Same. Press and hold anywhere (or hold Space) and it goes three times as fast. Let go to slow it back down.' },
            { icon: 'summary', title: 'Run summary', text: "When your game ends, you'll see how many blocks you popped and how many zones you beat par on." },
            { icon: 'home', title: 'Add to Home Screen', text: "Boop has its own icon now and opens full screen. In Safari, tap Share, then Add to Home Screen. One catch: a game saved in Safari won't come with you." },
            { icon: 'awake', title: 'Screen stays on', text: "Your phone won't dim or lock in the middle of a long bounce. Small thing, but it bugged me." },
        ],
    },
    {
        version: '1.2',
        line: 'New in 1.2: vines, bombs and sound.',
        items: [
            { img: 'img/meet-vine.webp', title: 'Vines', text: "Look for garlands and hanging vines from depth 9. Snap one and whatever it's holding falls." },
            { img: 'img/meet-bomb.webp', title: 'Bombs', text: 'A rare treat from depth 15. Hit one twice to light it, then enjoy the show.' },
            { icon: 'sound', title: 'Sound', text: 'Soft little notes that build into a tune as your hits chain together. It starts off, so flip it on in Settings or press M.' },
            { icon: 'aim', title: 'Aiming', text: 'With a mouse or trackpad, just point and click. You can aim while blocks are still settling, too. Changed your mind? Slide off the board, right-click or press Esc.' },
            { icon: 'shapes', title: 'Fresher zones', text: 'More shapes that fit together and more loose blocks, so no two zones feel quite the same.' },
        ],
    },
];
const NEWS_KEY = 'boop-news-seen';
const NEWS_BUBBLE_MIN_H = 860;    // screen height (CSS px) with room for Boop's What's new line
const GREET_MIN_H = 620;          // a holiday greeting is one short line: it fits on most phones
function readNewsSeen() { try { return localStorage.getItem(NEWS_KEY); } catch { return null; } }
function markNewsSeen() { try { localStorage.setItem(NEWS_KEY, WHATS_NEW[0].version); } catch { /* storage blocked */ } }
// Someone who's played before (a best depth, tips seen, or a saved run) and hasn't seen the
// latest entry gets Boop's line, until they play or open the page.
function showNewsLine() {
    let played = readBest() > 0 || Object.keys(readTips()).length > 0;
    try { played = played || !!localStorage.getItem(SAVE_KEY) || !!localStorage.getItem(RELAXED_SAVE_KEY); } catch { /* storage blocked */ }
    const fresh = played && readNewsSeen() !== WHATS_NEW[0].version && (!runStarted || fromSave);   // not on a mid-run pause
    // The What's new link gets a dot until the latest has been seen (same words either way).
    const link = $('btn-news');
    link.innerHTML = fresh ? `<span class="new-dot" aria-hidden="true"></span>What's new` : "What's new";
    link.classList.toggle('fresh', fresh);
    // Where there's room (tablets, desktop), Boop says it too.
    const bubble = fresh && window.innerHeight >= NEWS_BUBBLE_MIN_H;
    // Around a holiday (see season.js), Boop says the greeting instead, on the start screen only.
    const greet = !bubble && !!seasonGreeting && (!runStarted || fromSave) && window.innerHeight >= GREET_MIN_H;
    // Back to a saved run (and nothing else to say): Boop says hi, so it's clear the run waited.
    const back = !bubble && !greet && runStarted && fromSave && window.innerHeight >= GREET_MIN_H;
    $('menu-say-text').textContent = bubble ? WHATS_NEW[0].line : greet ? seasonGreeting : back ? 'Welcome back! Your run is right where you left it.' : '';
    $('btn-news-say').hidden = !bubble;
    $('menu-say').hidden = !bubble && !greet && !back;
}
$('news-list').innerHTML = WHATS_NEW.map((r) => `<h3>Version ${r.version}</h3><ul class="meet">${r.items.map((it) =>
    `<li>${it.img ? `<img src="${it.img}" alt="" width="64" height="64">` : `<span class="icon" aria-hidden="true">${ICON[it.icon]}</span>`}<div><b>${it.title}</b><span class="say-more">${it.text}</span></div></li>`).join('')}</ul>`).join('');
if (!menu.hidden) { showNewsLine(); menuTagline(); }

// Private tabs throw away saved data when they close, so Boop mentions it once, after your
// first cleared zone. Browsers don't say they're private; Safari and Firefox give it away by
// refusing file storage. (Chrome's incognito slips through, but runs mostly survive there.)
async function isPrivateTab() {
    try { await navigator.storage?.getDirectory?.(); return false; }
    catch (e) { return /unknown transient reason|security error/i.test(String(e?.message ?? e)); }
}
let privateTab = false;
isPrivateTab().then((p) => { privateTab = p; });

// How the run's going, the good bits, as short "label: value" lines: your best par, a par streak,
// how often you've made par, blocks popped, best first. Game over shows the top two; the pause
// screen the top one (with your depth against your best), so they stay tidy.
function runStats() {
    const s = sim.s, lines = [];
    if ((s.bestUnder ?? 0) >= 1) lines.push(`Your best par: ${s.bestUnder} under`);
    if ((s.parStreak ?? 0) >= 3) lines.push(`Par streak: ${s.parStreak} zones`);
    else if ((s.bestStreak ?? 0) >= 3) lines.push(`Best par streak: ${s.bestStreak} zones`);
    if (s.parZones && s.madePar) lines.push(`Made par: ${Math.round((s.madePar / s.parZones) * 100)}% of zones`);
    if (s.popped) lines.push(`Blocks popped: ${s.popped}`);
    return lines;
}
function showStats(el, lines) {
    el.replaceChildren(...lines.map((t) => {     // one stat per line
        const span = document.createElement('span'); span.textContent = t;
        return span;
    }));
}
// The one line under the logo. New players: what the game is. Returning players already
// know that: their best depth. Mid-run: where you are.
function menuTagline() {
    const best = relaxed ? 0 : readBest();          // Relaxed runs don't count toward the best depth
    $('menu-mode').hidden = !relaxed;
    $('menu-tagline').textContent = runStarted ? (fromSave ? `Saved run · Depth ${sim.s.depth}` : `Paused · Depth ${sim.s.depth}`)
        : best > 0 ? `Best depth: ${best}` : relaxed ? 'Bounce balls, dig deeper.' : TAGLINE;   // short, with the Relaxed label under it
    $('menu-tagline').classList.toggle('state', runStarted);
    // Paused or picked back up: how it's going so far, and how it stacks up against your best.
    const lines = runStarted ? runStats().slice(0, 1) : [];
    if (runStarted && !relaxed && best > 0) lines.unshift(sim.s.depth > best ? 'Deeper than your best!' : `Best depth: ${best}`);
    showStats($('menu-stats'), lines);
}
// While you play, the screen stays on: a long bounce with no touching shouldn't let the
// phone dim or lock mid-shot. Paused, a screen up, or the tab hidden: the phone decides again.
let wakeLock = null, wantAwake = false;
async function keepAwake(on) {
    wantAwake = on;
    try {
        if (on && !wakeLock && navigator.wakeLock && !document.hidden) {
            const lock = await navigator.wakeLock.request('screen');
            lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
            if (wantAwake) wakeLock = lock; else lock.release();     // paused while it was asked for
        } else if (!on && wakeLock) {
            const lock = wakeLock; wakeLock = null;
            await lock.release();
        }
    } catch { /* not allowed (low battery, an older browser): the phone's own timer applies */ }
}
const paused = () => !menu.hidden || !howto.hidden || !over.hidden || !news.hidden || !settings.hidden;
function showScreen(which, moveFocus = true) {
    if (which && pendingBuild) setTimeout(applyUpdate, 0);   // a newer build is waiting: now's a good moment
    if (which) {                          // stop any aim in progress
        aiming = false; keyAim = false; keyTurn = 0;
        hideGuide();
    }
    menu.hidden = which !== 'menu';
    howto.hidden = which !== 'howto';
    over.hidden = which !== 'over';
    news.hidden = which !== 'news';
    settings.hidden = which !== 'settings';
    if (which) { grabbing = null; moveMode = false; }
    document.body.classList.toggle('howto-open', which === 'howto' || which === 'news' || which === 'settings');
    document.body.classList.toggle('playing', !which);
    keepAwake(!which);
    audio.setActive(!which || which === 'over');   // quiet while paused; the game-over notes still play
    if (which === 'menu') {
        // Mid-run, the start screen is the pause screen: Continue, or start over.
        menuTagline();
        $('btn-play').textContent = playLabel(true);
        $('btn-new').hidden = !runStarted;
        $('btn-menu-close').hidden = !runStarted || fromSave;   // only on the pause screen: close and keep playing
        showNewsLine();
        if (moveFocus) $('btn-play').focus();
    } else if (which === 'over') {
        if (moveFocus) $('btn-again').focus();
    } else if (which === 'news') {
        news.scrollTop = 0;
        $('btn-news-play').textContent = playLabel();
        $('btn-news-back').focus();
        markNewsSeen();
    } else if (which === 'settings') {
        settings.scrollTop = 0;
        $('btn-settings-play').textContent = playLabel();
        showSoundState();
        if (moveFocus) $('btn-settings-back').focus();
    } else if (which === 'howto') {
        howto.scrollTop = 0;
        $('btn-howto-play').textContent = playLabel();
        $('btn-howto-back').focus();
    }
}
// Settings, What's new and How to play open from the start/pause screen or from game over;
// Back returns there, and their big button plays on (or, after game over, plays again).
let backTo = 'menu';
// The big button's words: start, carry on (a saved run or a paused one: always Continue), or (after game over) go again.
const playLabel = (onMenu = false) => (!onMenu && backTo === 'over' ? 'Play again' : !runStarted ? 'Play' : 'Continue');
const openSub = (which) => { backTo = over.hidden ? 'menu' : 'over'; showScreen(which); };
const goBack = () => showScreen(backTo);
const subPlay = () => { if (backTo === 'over') { backTo = 'menu'; restart(); } play(); };
function play() {
    markNewsSeen();          // a new player's first game, or a returning one who's read the line: done
    showScreen(null);
    // First game ever: the buddy says how to launch, and stays until you start aiming.
    if (phase === 'aim' && !runStarted) {
        // Buddy's whole tour is two tips: this one, and one after your first shot.
        tourTip('intro', finePointer
            ? "Hi, I'm Boop! Point where you want to aim, then click to shoot. You can drag the launcher around, too."
            : "Hi, I'm Boop! Touch where you want to aim, then let go to shoot. You can drag the launcher around, too.", { now: true, stay: true, first: true });
        // Next in the tour, ahead of the things on the board: what nails mean.
        const basics = { key: 'basics', text: 'See the little nails? They hold blocks in place until you knock them out. And shots run out, so clear zones and grab +1 rings to get more.' };
        if (!relaxed && tipDue(basics) && !tipQueue.some((t) => t.key === 'basics')) tipQueue.unshift(basics);
    }
    nextTip();
    fromSave = false;      // from here on, the start screen is just the pause screen
    canvas.focus({ preventScroll: true });   // so the keyboard goes straight to aiming
}
$('btn-play').addEventListener('click', play);
$('btn-howto-play').addEventListener('click', subPlay);
$('btn-howto').addEventListener('click', () => openSub('howto'));
$('btn-tips-reset').addEventListener('click', () => {
    writeTips({});
    if (sim) sim.s.seen = {};
    $('tips-reset-done').hidden = false;
});
$('btn-howto-back').addEventListener('click', goBack);
$('btn-news').addEventListener('click', () => openSub('news'));
$('btn-over-news').addEventListener('click', () => openSub('news'));
$('btn-news-say').addEventListener('click', () => openSub('news'));
$('btn-news-back').addEventListener('click', goBack);
$('btn-news-play').addEventListener('click', subPlay);
$('btn-menu-close').addEventListener('click', play);
// Pause: Menu (under the board), Escape or P, or leaving the app or tab mid-run all bring up
// the start screen.
$('btn-open-menu').addEventListener('click', () => showScreen('menu'));
$('btn-settings').addEventListener('click', () => openSub('settings'));
$('btn-over-settings').addEventListener('click', () => openSub('settings'));
$('btn-settings-back').addEventListener('click', goBack);
$('btn-settings-play').addEventListener('click', subPlay);
$('btn-new').addEventListener('click', () => { restart(); play(); });
$('btn-again').addEventListener('click', () => { restart(); play(); });
$('btn-over-menu').addEventListener('click', () => { restart(); showScreen('menu'); });
const autoPause = () => { if (runStarted && document.body.classList.contains('playing')) showScreen('menu', false); };
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); else { checkForUpdate(); settleUntil = performance.now() + 2000; } });

// Updates. A Home Screen app never reloads by itself, so whenever the game comes back to the
// front we ask the server for the current build. If there's a newer one, we save and reload,
// but only on a menu between turns (never mid-shot). Each build is tried once, so a stale
// cache can't loop.
async function checkForUpdate() {
    if (Date.now() - lastUpdateCheck < 10000) return;   // at most every 10 s
    lastUpdateCheck = Date.now();
    try {
        const res = await fetch(`./?check=${Date.now()}`, { cache: 'no-store' });
        const m = res.ok && (await res.text()).match(/data-build="([^"]+)"/);
        if (!m || m[1] === BUILD) return;
        try { if (sessionStorage.getItem('boop-update-tried') === m[1]) return; } catch { /* storage blocked */ }
        pendingBuild = m[1];
        applyUpdate();
    } catch { /* offline: keep playing what we have */ }
}
function applyUpdate() {
    // Wait for a screen, and for a moment between turns (or the end of the run), so the
    // reload never lands mid-shot.
    if (!pendingBuild || !paused() || (phase !== 'aim' && phase !== 'over')) return;
    try { sessionStorage.setItem('boop-update-tried', pendingBuild); } catch { /* storage blocked */ }
    if (runStarted) saveRun();
    location.replace(`./?v=${encodeURIComponent(pendingBuild)}`);
}
window.addEventListener('blur', autoPause);

const AIM_KEYS = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1, A: -1, D: 1 };
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (!over.hidden) return;             // the run is over: nothing to pause or resume
        if (!paused() && phase === 'aim' && (aiming || keyAim || mouseDown || moveMode)) { cancelAim(); return; }   // first, put an aim (or a picked-up launcher) away
        if (!howto.hidden || !news.hidden || !settings.hidden) goBack();
        else if (!menu.hidden) play();
        else showScreen('menu');
        return;
    }
    // Alt (Option) + left/right slides the launcher along the top.
    if (e.altKey && !e.metaKey && !e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (paused() || buddyTalking || phase !== 'aim' || e.target.closest?.('button, a, input')) return;
        e.preventDefault();
        sim.moveLauncher(launchAt().x + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.05 : 0.25));
        markLauncherMoved();
        startKeyAim();
        return;
    }
    if (paused() || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.key === 'p' || e.key === 'P') && !e.target.closest?.('input')) { showScreen('menu'); return; }   // pause always works
    if ((e.key === 'm' || e.key === 'M') && !e.target.closest?.('input')) { setSound(!audio.on); return; }      // M: sound on/off
    if (buddyTalking) return;    // the buddy is talking: "Got it" first
    // Let buttons and links (pause, theme, Games) handle their own keys.
    if (e.target.closest?.('button, a, input')) return;
    keyFine = e.shiftKey;
    if (e.key in AIM_KEYS) {
        e.preventDefault();
        if (phase !== 'aim') return;
        startKeyAim();
        keyTurn = AIM_KEYS[e.key];
        return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (holdToFast()) { fastKey = true; return; }      // held while balls bounce: speed up
        if (e.repeat) return;
        if (phase !== 'aim') return;
        if (!keyAim) { startKeyAim(); return; }   // first press shows the guide
        const drawn = guideAngle ?? shownAngle();
        keyAim = false;
        keyTurn = 0;
        hideGuide();
        fire(drawn);
    }
});
document.addEventListener('keyup', (e) => {
    if (e.key === 'Alt' && runStarted && phase === 'aim') saveRun();
    if (e.key === ' ' || e.key === 'Enter') fastKey = false;
    keyFine = e.shiftKey;
    if (e.key in AIM_KEYS && AIM_KEYS[e.key] === keyTurn) keyTurn = 0;
});

await RAPIER.init();
await Promise.all([
    document.fonts.load('800 64px Manrope'),
    document.fonts.load("64px 'Cartridge Rough'"),   // for the +1 labels
]).catch(() => {});
fitCamera();   // the HUD's height is final once its font has loaded
restart(loadRun());
setTimeout(warmShaders, 400);    // once the start screen is up
showScreen('menu', false);
requestAnimationFrame(frame);
checkForUpdate();

// For automated checks.
window.__boop = {
    get sim() { return sim; },
    get water() { return water; },
    get phase() { return phase; },
    fire: (angle) => fire(angle),
    get aim() { return shownAngle(); },
    clearLeaves: () => leafPiles?.clear(),
    get pixelRatio() { return renderer.getPixelRatio(); },
    get soundOn() { return audio.on; },
    get targetFps() { return targetFps; },
    get perf() { return perf.last; },
    get guide() { return { angle: guideAngle, contacts: lastContacts, cost: guideCost }; },
    // Why the board isn't idling (each should be false/0 for it to drop to ~10 fps).
    get idleBlockers() { return { aiming, keyAim, worldSettling, animating, shake, crumbs: crumbs.active(), unsettled: !sim.settled() }; },
    // GPU objects alive and things in the scene, to catch anything left behind.
    get stats() { let n = 0; scene.traverse(() => { n++; }); return { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, sceneObjects: n, programs: renderer.info.programs.length, renders: renderer.info.render.frame, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, sketchMats: sketchMats.length }; },
    toScreen,       // so tests can aim with real pointer input
};
checkSideways();   // in case the page opens with the phone already on its side
