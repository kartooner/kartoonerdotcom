// The Sky Leviathan.
import * as THREE from 'three';
import { state, maxHealth } from './state.js';
import { scene } from './scene.js';
import { uiControls } from './ui.js';
import { takeHit } from './damage.js';
import { walls, barrierWalls } from './walls.js';
import {
    boxInstancedMesh, pyramidInstancedMesh, cylinderInstancedMesh, buildings, buildingInstances,
    updateRooftopDetail, updateInstanceMatrix
} from './buildings.js';
import { rings, shieldPickups, windGusts, coins } from './pickups.js';
import { gates } from './checkpoint.js';

// --- BOSS: SKY LEVIATHAN ----------------------------------------------------
// A giant wireframe creature far off in the distance, glowing through the fog. The
// path is cleared (nothing else spawns) and it drops hazards onto it that come at you
// with the world. It also sheds energy orbs: fly through one and your plane fires a
// homing pulse back at it. That's how anyone beats it.
// Alternates with the building gauntlet every 100 miles from mile 150.
let nextBossMile = 150, bossEncounters = 0;
const BOSS_Z = -125, BOSS_Y = 16, BOSS_MAX_TIME = 75; // seconds before it gives up
const ORB_DAMAGE = 14;
export const leviathan = { phase: 'off', t: 0, hp: 100, maxHp: 100, attackTimer: 0, attackIdx: 0, hitFlash: 0, group: null, outcome: null };
const bossWire = new THREE.MeshBasicMaterial({ color: 0xff2bd6, wireframe: true, transparent: true, opacity: 0.95, fog: false });
const bossCoreMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 1, fog: false });

(function buildLeviathan() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(1, 1), bossWire);
    body.scale.set(3.2, 1.2, 7);
    g.add(body);
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), bossWire);
    head.scale.set(1.7, 1, 2.4); head.position.z = 7.5;
    g.add(head);
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -3, 15, 0.5, 2, 0, 0, 4, 0, 0, -3, 9, 0, -5, 15, 0.5, 2]), 3));
    const wings = [];
    for (const side of [1, -1]) {
        const pivot = new THREE.Group();
        pivot.position.x = 2.4 * side;
        const w = new THREE.Mesh(wingGeo, bossWire);
        w.scale.x = side;
        pivot.add(w); g.add(pivot); wings.push(pivot);
    }
    const tail = [];
    for (let i = 0; i < 3; i++) {
        const s = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), bossWire);
        s.scale.set(1.3 - i * 0.3, 0.7 - i * 0.15, 2.2 - i * 0.4);
        s.position.z = -8 - i * 3;
        g.add(s); tail.push(s);
    }
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 0), bossCoreMat);
    core.position.set(0, -0.6, 3.5);
    g.add(core);
    g.scale.setScalar(2.2); // big, because it's far away
    g.visible = false;
    scene.add(g);
    leviathan.group = g; leviathan.wings = wings; leviathan.tail = tail; leviathan.core = core;
})();

// Everything it drops. Hazards and orbs fly out of it, settle into place on the path,
// then come at you with the world. They ignore fog so you can watch them fall.
const drops = [];
const sporeGeo = new THREE.IcosahedronGeometry(0.7, 0);
const SPORE_MAX = 40;
const sporeMesh = new THREE.InstancedMesh(sporeGeo, new THREE.MeshBasicMaterial({ color: 0xff7a1a, wireframe: true, fog: false }), SPORE_MAX);
sporeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
sporeMesh.frustumCulled = false; sporeMesh.count = 0;
scene.add(sporeMesh);
const dropDummy = new THREE.Object3D();
const makePool = (n, geo, color, opacity = 0.9) => Array.from({ length: n }, () => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, fog: false }));
    m.visible = false; scene.add(m); return m;
});
const pylonPool = makePool(8, new THREE.BoxGeometry(0.7, 7, 0.7), 0xff2bd6, 0.75);  // full-height pillars
const fencePool = makePool(3, new THREE.BoxGeometry(26, 0.45, 0.45), 0xff2bd6, 0.9); // full-width bars
const orbPool = makePool(4, new THREE.IcosahedronGeometry(0.75, 1), 0x00ffe1, 0.95); // energy you catch
const pulsePool = makePool(4, new THREE.IcosahedronGeometry(0.4, 0), 0x00ffe1, 1);   // fired back at it
const pulses = [];

// Bar at the top of the screen: its health
const bossBar = document.createElement('div');
bossBar.id = 'boss-bar';
bossBar.hidden = true;
bossBar.setAttribute('role', 'img');
bossBar.setAttribute('aria-label', 'Sky Leviathan health');
bossBar.innerHTML = '<i></i>';
document.getElementById('hud').appendChild(bossBar);
const bossBarFill = bossBar.querySelector('i');

// Clear the path: nothing else ahead of you, and nothing new spawns while it's here
function clearArenaForBoss() {
    buildings.forEach(b => {
        if (!b.active || b.position.z > -5) return; // anything alongside passes by naturally
        const mesh = b.geometry === 'box' ? boxInstancedMesh : b.geometry === 'pyramid' ? pyramidInstancedMesh : cylinderInstancedMesh;
        b.active = false; b.position.z = -500; b.scale.set(0, 0, 0);
        updateInstanceMatrix(b, mesh, buildingInstances[b.geometry].indexOf(b));
        if (b.rooftopDetail) { updateRooftopDetail(b.rooftopDetail, b); b.rooftopDetail = null; }
    });
    const clearAhead = (list) => {
        for (let i = list.length - 1; i >= 0; i--) {
            const o = list[i];
            if (o.position.z > -5) continue;
            o.visible = false; o.position.z = -1000;
            if (o.userData) o.userData.collected = false;
            list.splice(i, 1);
        }
    };
    clearAhead(walls); clearAhead(barrierWalls); clearAhead(coins); clearAhead(rings);
    clearAhead(shieldPickups); clearAhead(windGusts);
}

function startBossEncounter() {
    bossEncounters++;
    nextBossMile += 100;
    if (bossEncounters % 2 === 0) {
        // Every other one is the building gauntlet
        state.currentPhase = 'boss_gauntlet';
        state.phaseDuration = 30000;
        state.phaseStartTime = Date.now();
        state.levelUpMessage = 'BOSS GAUNTLET!';
        state.levelUpMessageTimer = 120;
        return;
    }
    state.bossActive = true;
    clearArenaForBoss();
    const L = leviathan;
    L.phase = 'enter'; L.t = 0; L.outcome = null;
    L.maxHp = 100 + (bossEncounters - 1) * 20; L.hp = L.maxHp; // a bit tougher each time
    L.attackTimer = 1.5; L.attackIdx = 0; L.hitFlash = 0;
    L.group.position.set(0, 34, BOSS_Z - 60);
    L.group.visible = true;
    bossBarFill.style.width = '100%';
    bossBar.hidden = false;
    state.levelUpMessage = 'SKY LEVIATHAN - CATCH ITS ENERGY';
    state.levelUpMessageTimer = 180;
}

function freeDrop(d) {
    d.alive = false;
    if (d.mesh) d.mesh.visible = false;
}

export function endBossFight(outcome) {
    const L = leviathan;
    state.bossActive = false;
    L.phase = 'off';
    L.group.visible = false;
    bossBar.hidden = true;
    drops.forEach(freeDrop); drops.length = 0; sporeMesh.count = 0;
    pulses.forEach(p => { p.mesh.visible = false; }); pulses.length = 0;
    if (outcome) {
        const bonus = outcome === 'defeated' ? 1000 : 300;
        state.score += bonus;
        if (outcome === 'defeated' && state.currentHealth > 0 && state.currentHealth < maxHealth) { state.currentHealth++; uiControls.updateHealthBar(state.currentHealth, maxHealth); }
        state.levelUpMessage = outcome === 'defeated' ? `LEVIATHAN DEFEATED +${bonus}` : `IT FLEW OFF +${bonus}`;
        state.levelUpMessageTimer = 160;
    }
    // A short calm after the fight
    state.currentPhase = 'breather';
    state.phaseDuration = 8000;
    state.phaseStartTime = Date.now();
    state.breatherSetup = false;
}

// Spawn one drop. kind: 'spore' | 'pylon' | 'fence' | 'orb'
function addDrop(kind, x, y, extra = {}) {
    let mesh = null;
    if (kind === 'pylon') mesh = pylonPool.find(m => !m.visible);
    else if (kind === 'fence') mesh = fencePool.find(m => !m.visible);
    else if (kind === 'orb') mesh = orbPool.find(m => !m.visible);
    else if (drops.filter(d => d.kind === 'spore').length >= SPORE_MAX) return;
    if (kind !== 'spore' && !mesh) return;
    const g = leviathan.group.position;
    const d = { kind, alive: true, mesh, x, y, sx: g.x, sy: g.y - 2, z: g.z + 6, age: 0, spin: Math.random() * 6, ...extra };
    if (mesh) { mesh.visible = true; mesh.position.set(d.sx, d.sy, d.z); }
    drops.push(d);
}

// Attack patterns (positions are where they settle on the path)
function dropSporeRow() {
    // A full-width row at your height with one gap: find the gap, or go over/under it
    const rowY = Math.max(0.8, Math.min(5.2, state.curY));
    const lanes = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
    const gap = Math.floor(Math.random() * (lanes.length - 1));
    lanes.forEach((x, i) => { if (i !== gap && i !== gap + 1) addDrop('spore', x, rowY); });
}
function dropPylons() {
    // 2-3 full-height pillars on lanes near you: dodge sideways
    const near = Math.max(-6, Math.min(6, Math.round(state.curX / 2) * 2));
    const picks = [near, near + (Math.random() < 0.5 ? -4 : 4)];
    if (Math.random() < 0.5) picks.push(near + (picks[1] > near ? -6 : 6));
    picks.filter(x => x >= -8 && x <= 8).forEach(x => addDrop('pylon', x, 3.5));
}
function dropFence() {
    // A full-width bar: fly over a low one, under a high one
    addDrop('fence', 0, Math.random() < 0.5 ? 1.3 : 4.6);
}
function dropOrb() {
    // Somewhere you can reach, away from where hazards just went
    addDrop('orb', Math.max(-7, Math.min(7, state.curX + (Math.random() - 0.5) * 8)), 1.5 + Math.random() * 3);
}

function firePulse() {
    const m = pulsePool.find(x => !x.visible);
    if (!m) return;
    m.visible = true; m.position.set(state.curX, state.curY, 3.5);
    pulses.push({ mesh: m, t: 0, x0: state.curX, y0: state.curY });
}

function damageBoss(amount, big) {
    const L = leviathan;
    if (L.phase !== 'fight') return;
    L.hp = Math.max(0, L.hp - amount);
    L.hitFlash = big ? 1 : Math.max(L.hitFlash, 0.4);
    if (L.hp <= 0) { L.phase = 'leave'; L.t = 0; L.outcome = 'defeated'; }
}

export function updateBossFight(deltaTime, speed) {
    const L = leviathan;
    if (L.phase === 'off') return;
    const sec = deltaTime / 60;
    L.t += sec;
    const g = L.group;
    const flap = Math.sin(state.time * 6) * 0.35;
    L.wings[0].rotation.z = flap; L.wings[1].rotation.z = -flap;
    L.tail.forEach((s, i) => { s.position.x = Math.sin(state.time * 4 - i * 0.8) * (0.6 + i * 0.5); });
    L.hitFlash = Math.max(0, L.hitFlash - sec * 3);
    bossCoreMat.color.setHex(L.hitFlash > 0.3 ? 0xffffff : 0xffaa00);
    bossWire.color.setHex(L.hitFlash > 0.6 ? 0xffffff : 0xff2bd6);
    L.core.scale.setScalar(1 + Math.sin(state.time * 10) * 0.12 + L.hitFlash * 0.5);

    if (L.phase === 'enter') {
        const u = Math.min(1, L.t / 3.5);
        g.position.z = BOSS_Z - 60 * (1 - u);
        g.position.y = BOSS_Y + 18 * (1 - u);
        if (u >= 1) { L.phase = 'fight'; L.t = 0; }
    } else if (L.phase === 'fight') {
        g.position.x = Math.sin(L.t * 0.4) * 6;
        g.position.y = BOSS_Y + Math.sin(L.t * 1.1) * 1.2;
        g.rotation.z = Math.cos(L.t * 0.4) * -0.12;
        // Pattern: hazards with an energy orb after most of them; faster when it's hurt
        const hurt = 1 - L.hp / L.maxHp;
        L.attackTimer -= sec;
        if (L.attackTimer <= 0) {
            const seq = ['row', 'orb', 'pylons', 'orb', 'fence', 'row', 'orb', 'pylons', 'fence', 'orb'];
            const a = seq[L.attackIdx++ % seq.length];
            if (a === 'row') dropSporeRow(); else if (a === 'pylons') dropPylons(); else if (a === 'fence') dropFence(); else dropOrb();
            L.attackTimer = Math.max(1.2, 2.1 - hurt * 0.7 - bossEncounters * 0.03);
        }
        if (L.phase === 'fight' && L.t >= BOSS_MAX_TIME) { L.phase = 'leave'; L.t = 0; L.outcome = 'survived'; }
        bossBarFill.style.width = (L.hp / L.maxHp) * 100 + '%';
    } else if (L.phase === 'leave') {
        g.position.y += 0.3 * deltaTime;
        g.position.z -= 1.2 * deltaTime;
        if (L.outcome === 'defeated') g.rotation.z += 0.04 * deltaTime; // tumbles away
        bossBarFill.style.width = (L.hp / L.maxHp) * 100 + '%';
        if (L.t > 2.5) { endBossFight(L.outcome); return; }
    }

    // Drops: fly out of it and settle (first ~50 frames), then ride the world toward you
    let n = 0;
    for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.age += deltaTime;
        d.z += speed + 0.25 * deltaTime;
        const settle = Math.max(0, 1 - d.age / 50), ease = settle * settle;
        const px = d.x + (d.sx - d.x) * ease, py = d.y + (d.sy - d.y) * ease;
        const near = Math.abs(d.z - 3.5) < 0.9;
        if (d.kind === 'spore') {
            if (near && Math.hypot(px - state.curX, py - state.curY) < 0.85) { takeHit({ x: px, y: py, z: d.z }); drops.splice(i, 1); continue; }
            d.spin += 0.08 * deltaTime;
            dropDummy.position.set(px, py, d.z); dropDummy.rotation.set(d.spin, d.spin * 0.7, 0); dropDummy.updateMatrix();
            if (n < SPORE_MAX) sporeMesh.setMatrixAt(n++, dropDummy.matrix);
        } else {
            d.mesh.position.set(d.kind === 'fence' ? 0 : px, d.kind === 'pylon' ? py * (1 - ease) + d.sy * ease : py, d.z);
            if (d.kind === 'orb') { d.spin += 0.05 * deltaTime; d.mesh.rotation.set(d.spin, d.spin, 0); d.mesh.scale.setScalar(1 + Math.sin(state.time * 12) * 0.15); }
            if (near) {
                const hit = d.kind === 'pylon' ? Math.abs(px - state.curX) < 0.8
                    : d.kind === 'fence' ? Math.abs(py - state.curY) < 0.6
                    : Math.hypot(px - state.curX, py - state.curY) < 1.4;
                if (hit) {
                    if (d.kind === 'orb') { firePulse(); state.levelUpMessage = 'ENERGY CAUGHT!'; state.levelUpMessageTimer = 40; }
                    else takeHit({ x: px, y: py, z: d.z });
                    freeDrop(d); drops.splice(i, 1); continue;
                }
            }
        }
        if (d.z > 14) { freeDrop(d); drops.splice(i, 1); }
    }
    sporeMesh.count = n;
    sporeMesh.instanceMatrix.needsUpdate = true;

    // Homing pulses: arc from your plane to its core
    for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        p.t += sec / 0.8;
        const cx = g.position.x, cy = g.position.y - 1.3, cz = g.position.z + 7.7;
        const u = Math.min(1, p.t);
        p.mesh.position.set(p.x0 + (cx - p.x0) * u, p.y0 + (cy - p.y0) * u + Math.sin(u * Math.PI) * 6, 3.5 + (cz - 3.5) * u);
        if (u >= 1) {
            p.mesh.visible = false; pulses.splice(i, 1);
            damageBoss(ORB_DAMAGE, true);
            state.score += 50;
            state.levelUpMessage = leviathan.phase === 'leave' ? state.levelUpMessage : 'DIRECT HIT!';
            state.levelUpMessageTimer = 50;
        }
    }
}

// Start a fight when due (not right before a checkpoint, never during one; never in Assisted Mode)
export function maybeStartBoss(milesNow) {
    if (state.assistedMode || state.bossActive || state.checkpointActive || gates.length > 0) return;
    if (milesNow >= nextBossMile && state.nextCheckpoint - milesNow > 6) startBossEncounter();
}

export function resetBosses() {
    if (leviathan.phase !== 'off') endBossFight(null);
    state.bossActive = false;
    nextBossMile = 150; bossEncounters = 0;
}
