// The world around you: mountains, flying stars, rocks on the ground, and the night sky.
import * as THREE from 'three';
import { state } from './state.js';
import { scene } from './scene.js';
import { abilities } from './upgrades.js';

// --- 2. MOUNTAIN VALLEY (RANDOMIZED EACH LOAD) ---
// Optimized segments for consistent performance across all platforms
const terrainSegments = 25;
const terrainGeom = new THREE.PlaneGeometry(100, 120, terrainSegments, terrainSegments);
const pos = terrainGeom.attributes.position;

// Random terrain parameters for variety (dynamic based on level)
const freqX = Math.random() * 0.3 + 0.3;   // 0.3 to 0.6
const freqY = Math.random() * 0.2 + 0.15;  // 0.15 to 0.35
let currentAmplitude = Math.random() * 4 + 5;   // 5 to 9 (changes with level)
const offset = Math.random() * 100;        // Random phase offset
let lastTerrainLevel = 1; // Track when we last updated terrain

// Function to smoothly update terrain based on level
function updateTerrainForLevel(level) {
    // Every 3 levels, mountains get less tall (more flat terrain)
    let targetAmplitude;
    if (level <= 2) {
        targetAmplitude = Math.random() * 4 + 5; // 5-9
    } else if (level <= 5) {
        targetAmplitude = Math.random() * 3 + 3; // 3-6
    } else if (level <= 8) {
        targetAmplitude = Math.random() * 2 + 2; // 2-4
    } else {
        targetAmplitude = Math.random() * 2 + 1; // 1-3
    }

    currentAmplitude = targetAmplitude;

    // Update terrain geometry
    for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let h = (Math.abs(x) > 8) ? Math.abs(Math.sin(x * freqX + offset) * Math.cos(y * freqY)) * currentAmplitude : 0;
        pos.setZ(i, h);
    }
    pos.needsUpdate = true;
}

// Initial terrain setup
for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let h = (Math.abs(x) > 8) ? Math.abs(Math.sin(x * freqX + offset) * Math.cos(y * freqY)) * currentAmplitude : 0;
    pos.setZ(i, h);
}
export const terrainMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.25 });
export const t1 = new THREE.Mesh(terrainGeom, terrainMat);
export const t2 = t1.clone();
t2.position.z = -120;
t1.rotation.x = t2.rotation.x = -Math.PI / 2;
scene.add(t1, t2);

// --- 3. ANIMATED PARTICLES (STARS) ---
// Optimized for consistent performance across all platforms
const particleCount = 200;
const particleGeom = new THREE.BufferGeometry();
const particlePositions = new Float32Array(particleCount * 3);
const particleVelocities = [];

for(let i=0; i<particleCount; i++) {
    const i3 = i * 3;
    particlePositions[i3] = (Math.random()-0.5)*250;     // x
    particlePositions[i3+1] = (Math.random()-0.5)*250;   // y
    particlePositions[i3+2] = (Math.random()-0.5)*250;   // z

    // Store velocity for each particle
    particleVelocities.push({
        z: Math.random() * 0.3 + 0.2,  // Forward movement
        x: (Math.random()-0.5) * 0.05   // Slight lateral drift
    });
}
particleGeom.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
const particles = new THREE.Points(particleGeom, new THREE.PointsMaterial({
    color: 0x00ffff,
    size: 0.2,
    transparent: true,
    opacity: 0.8
}));
scene.add(particles);

// --- 4. GROUND DEBRIS (ROCKS & SMALL OBJECTS) ---
// Small decorative debris on the terrain for visual interest
const debris = [];
const debrisCount = 25; // Optimized for consistent performance
export const debrisMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: 0.3 });
export const debrisGeometries = [
    new THREE.BoxGeometry(0.3, 0.3, 0.3),           // Small cube
    new THREE.ConeGeometry(0.2, 0.4, 3),            // Tiny pyramid
    new THREE.SphereGeometry(0.2, 4, 3),            // Low-poly sphere
    new THREE.CylinderGeometry(0.15, 0.15, 0.4, 4)  // Tiny cylinder
];

for (let i = 0; i < debrisCount; i++) {
    const geometry = debrisGeometries[Math.floor(Math.random() * debrisGeometries.length)];
    const rock = new THREE.Mesh(geometry, debrisMat.clone());

    // Random position across terrain
    rock.position.x = (Math.random() - 0.5) * 80; // Spread across terrain width
    rock.position.y = 0.2; // Just above terrain
    rock.position.z = (Math.random() - 0.5) * 200; // Spread along depth

    // Random rotation and scale for variety
    rock.rotation.set(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
    );
    const scale = Math.random() * 0.5 + 0.5; // 0.5 to 1.0
    rock.scale.set(scale, scale, scale);

    rock.userData.baseZ = rock.position.z; // Store original z position
    rock.userData.rotationSpeed = (Math.random() - 0.5) * 0.02; // Slow rotation

    scene.add(rock);
    debris.push(rock);
}

// --- 5. DISTANT BACKGROUND STARS ---
// Distant stars for atmospheric depth - what you're flying towards
const distantStars = [];
const starCount = 100; // Optimized for 60fps on older devices

for (let i = 0; i < starCount; i++) {
    // Subtle mix of colors - cyan, white, light blue, pink (rare)
    const rand = Math.random();
    let starColor;
    if (rand < 0.50) {
        starColor = 0x00ffff; // Cyan (50%)
    } else if (rand < 0.85) {
        starColor = 0xffffff; // White (35%)
    } else if (rand < 0.95) {
        starColor = 0x88ccff; // Light blue (10%)
    } else {
        starColor = 0xffaacc; // Pink (5% - rare)
    }

    const starMat = new THREE.MeshBasicMaterial({
        color: starColor,
        transparent: true,
        opacity: 0.8, // Brighter base
        fog: false // Prevent fog from hiding stars
    });

    // Tiny period-sized stars
    const starSize = Math.random() * 0.08 + 0.08; // 0.08 to 0.16 - period sized
    const starGeometry = new THREE.SphereGeometry(starSize, 6, 4);
    const star = new THREE.Mesh(starGeometry, starMat);

    // Position far ahead in the distance (what you're flying towards)
    // Only in top half of viewport to avoid clipping through landscape
    star.position.x = (Math.random() - 0.5) * 600; // Very wide spread
    star.position.y = Math.random() * 80 + 50; // Top half only (y: 50 to 130)
    star.position.z = -Math.random() * 180 - 20; // Far ahead (z: -20 to -200)

    // Twinkling effect
    star.userData.baseOpacity = Math.random() * 0.3 + 0.5; // 0.5 to 0.8
    star.userData.twinkleSpeed = Math.random() * 0.02 + 0.01;
    star.userData.twinkleOffset = Math.random() * Math.PI * 2;

    scene.add(star);
    distantStars.push(star);
}

export function scrollScenery({ deltaTime, speed }) {
    // Terrain treadmill (simplified - no fade to prevent flashing)
    [t1, t2].forEach(t => {
        t.position.z += speed;
        if (t.position.z >= 120) {
            t.position.z -= 240;
        }
    });

    // Animate particles (stars flying toward camera) - optimized with deltaTime
    const positions = particleGeom.attributes.position.array;
    for(let i=0; i<particleCount; i++) {
        const i3 = i * 3;
        const vel = particleVelocities[i];
        positions[i3] += vel.x * deltaTime;      // x drift
        positions[i3+2] += vel.z * deltaTime;    // z movement (toward camera)

        // Reset particle if it goes past camera (staggered to prevent flash)
        if(positions[i3+2] > 15) {
            const rand = Math.random();
            positions[i3] = (rand - 0.5) * 250;
            positions[i3+1] = (Math.random() - 0.5) * 250;
            positions[i3+2] = -125 - (rand * 20);
        }
    }
    particleGeom.attributes.position.needsUpdate = true;

    // Warp lines effect when speed boost/thrusters active
    const warpFactor = (state.speedBoostActive || abilities.thrusters.isOwned()) ? 4.0 : 1.0;
    particles.scale.z = warpFactor;

    // Animate ground debris (scroll with terrain)
    debris.forEach(rock => {
        rock.position.z += speed;
        rock.rotation.y += rock.userData.rotationSpeed * deltaTime; // Slow rotation

        // Reset debris when it passes camera
        if (rock.position.z > 20) {
            rock.position.z = rock.userData.baseZ - 200;
            rock.position.x = (Math.random() - 0.5) * 80;
        }
    });
}

export function twinkleStars() {
    // Animate distant stars (twinkling effect + subtle altitude brightness)
    distantStars.forEach(star => {
        const twinkle = Math.sin(state.time * star.userData.twinkleSpeed + star.userData.twinkleOffset);
        const baseOpacity = star.userData.baseOpacity || 0.8;

        // Subtle altitude effect: stars get slightly brighter when climbing
        // curY ranges roughly 0.5 to 8, normalize to subtle 0.85-1.1 multiplier
        const altitudeFactor = 0.85 + ((state.curY - 0.5) / 7.5) * 0.25; // 0.85 to 1.1 - subtle

        star.material.opacity = (baseOpacity + (twinkle * 0.2)) * altitudeFactor;
    });
}

export function updateLevel({ newLevel }) {
    // Level progression (every 100 miles)
    if (newLevel > state.currentLevel) {
        state.currentLevel = newLevel;
        state.levelUpMessage = `LEVEL ${state.currentLevel}`;
        state.levelUpMessageTimer = 90; // Show for 1.5 seconds

        // Update terrain every 3 levels during breather phases (to avoid visual glitches)
        const isInBreatherPhase = state.currentPhase === 'breather_before_rings' ||
                                 state.currentPhase === 'breather_after_rings' ||
                                 state.currentPhase === 'rings' ||
                                 state.currentPhase === 'walls';

        if (state.currentLevel % 3 === 0 && state.currentLevel !== lastTerrainLevel && isInBreatherPhase) {
            updateTerrainForLevel(state.currentLevel);
            lastTerrainLevel = state.currentLevel;
        }
    }
}
