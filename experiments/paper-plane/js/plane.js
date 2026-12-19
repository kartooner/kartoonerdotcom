// The paper plane: its shapes, its shadow, and how it glides and banks.
import * as THREE from 'three';
import { state } from './state.js';
import { scene, followPlane, tempVec3_1, tempVec3_2 } from './scene.js';
import { t1, t2 } from './scenery.js';

// --- 1. THE PAPER AIRPLANE (FACING FORWARD) ---
export const shipGroup = new THREE.Group();
const originalPlaneColor = 0x008080; // Teal, until you pick another plane in the hangar
export const paperMat = new THREE.MeshStandardMaterial({
    color: originalPlaneColor,
    side: THREE.DoubleSide,
    metalness: 0.75,  // More reflective
    roughness: 0.35,  // Smoother for better reflections
    envMapIntensity: 1.2  // Enhance environment reflections
});
// Plane outline is white so it reads against the cyan buildings and terrain.
// It still flashes red on a hit (see collisionFlash).
export const PLANE_OUTLINE_COLOR = 0xffffff;
export const wireMat = new THREE.MeshBasicMaterial({ color: PLANE_OUTLINE_COLOR, wireframe: true });

// Each plane in the hangar has its own color
export function setPlaneColor(color) {
    paperMat.color.set(color);
}

// Plane type tracking
let currentPlaneType = 'dart';
let planeStats = {
    dart: { smoothing: 0.10, barrelRollSpeed: 0.025, shadowSize: 0.7, hitSize: 0.5 },    // Compact, small shadow
    glider: { smoothing: 0.15, barrelRollSpeed: 0.020, shadowSize: 1.0, hitSize: 0.6 },  // Large wingspan, bigger shadow
    stunt: { smoothing: 0.08, barrelRollSpeed: 0.035, shadowSize: 0.8, hitSize: 0.4 }    // Medium size
};

// Create different plane geometries
function createDartGeometry() {
    const geom = new THREE.BufferGeometry();
    // Simple triangle fan paper airplane (adapted from classic origami dart)
    const vertices = new Float32Array([
        // 0: Nose (sharp point)
        0.0,  0.0, -0.85,

        // 1: Left wing tip (back, angled down)
        -0.70, -0.08, 0.45,

        // 2: Left body edge (back, center fold)
        -0.12, 0.05, 0.45,

        // 3: Center back (tail, slightly raised for fold)
        0.0, 0.10, 0.50,

        // 4: Right body edge (back, center fold)
        0.12, 0.05, 0.45,

        // 5: Right wing tip (back, angled down)
        0.70, -0.08, 0.45,
    ]);

    // Triangle fan from nose (vertex 0)
    const indices = [
        0, 2, 1,  // Left wing
        0, 3, 2,  // Left center body
        0, 4, 3,  // Right center body
        0, 5, 4,  // Right wing
    ];

    geom.setIndex(indices);
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geom.computeVertexNormals();
    return geom;
}

function createGliderGeometry() {
    const geom = new THREE.BufferGeometry();
    // Wide glider - paper airplane with broad wings
    const vertices = new Float32Array([
        // Nose
        0.0,  0.0, -0.75,      // 0: Blunt nose

        // Center body (shorter body, longer wings)
        0.0,  0.03, -0.40,     // 1: Body front top
        0.0,  0.03,  0.45,     // 2: Body back top
        0.0, -0.05, -0.25,     // 3: Body front bottom
        0.0, -0.05,  0.40,     // 4: Body back bottom

        // Left wing (very wide for gliding)
        -0.85,  0.0, -0.20,    // 5: Left wing front point
        -0.95,  0.0,  0.45,    // 6: Left wing back point

        // Right wing (very wide for gliding)
        0.85,  0.0, -0.20,     // 7: Right wing front point
        0.95,  0.0,  0.45,     // 8: Right wing back point
    ]);

    const indices = [
        // Left wing top
        0, 1, 5,    // Nose to body to wing
        1, 2, 6,    // Body to back
        1, 6, 5,    // Wing triangle

        // Right wing top
        0, 7, 1,    // Nose to wing to body
        1, 7, 2,    // Body to back
        2, 7, 8,    // Wing triangle

        // Left wing bottom
        0, 5, 3,    // Nose underside
        3, 5, 6,    // Wing underside
        3, 6, 4,    // Body underside

        // Right wing bottom
        0, 3, 7,    // Nose underside
        3, 4, 7,    // Body underside
        4, 8, 7,    // Wing underside

        // Tail closure
        2, 6, 8,    // Top back
        4, 6, 8,    // Bottom back
    ];

    geom.setIndex(indices);
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geom.computeVertexNormals();
    return geom;
}

function createStuntGeometry() {
    const geom = new THREE.BufferGeometry();
    // Stunt plane - swept-back narrow wings for aerobatics
    const vertices = new Float32Array([
        // Nose
        0.0,  0.0, -0.70,      // 0: Pointed nose

        // Center body (longer body for stability)
        0.0,  0.05, -0.50,     // 1: Body front top
        0.0,  0.05,  0.55,     // 2: Body back top
        0.0, -0.08, -0.35,     // 3: Body front bottom
        0.0, -0.08,  0.50,     // 4: Body back bottom

        // Left wing (narrow, swept back)
        -0.45, 0.0,  0.05,     // 5: Left wing front point
        -0.55, 0.0,  0.55,     // 6: Left wing back point

        // Right wing (narrow, swept back)
        0.45,  0.0,  0.05,     // 7: Right wing front point
        0.55,  0.0,  0.55,     // 8: Right wing back point
    ]);

    const indices = [
        // Left wing top
        0, 1, 5,    // Nose to body to wing
        1, 2, 6,    // Body to back
        1, 6, 5,    // Wing triangle

        // Right wing top
        0, 7, 1,    // Nose to wing to body
        1, 7, 2,    // Body to back
        2, 7, 8,    // Wing triangle

        // Left wing bottom
        0, 5, 3,    // Nose underside
        3, 5, 6,    // Wing underside
        3, 6, 4,    // Body underside

        // Right wing bottom
        0, 3, 7,    // Nose underside
        3, 4, 7,    // Body underside
        4, 8, 7,    // Wing underside

        // Tail closure
        2, 6, 8,    // Top back
        4, 6, 8,    // Bottom back
    ];

    geom.setIndex(indices);
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geom.computeVertexNormals();
    return geom;
}

// Start with Dart
const airplaneGeom = createDartGeometry();
export const mainMesh = new THREE.Mesh(airplaneGeom, paperMat);
export const wireMesh = new THREE.Mesh(airplaneGeom, wireMat);
wireMesh.scale.set(1.04, 1.04, 1.04);

// Add subtle shadow
const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide
});
export const shadowMesh = new THREE.Mesh(airplaneGeom, shadowMat);
shadowMesh.position.y = -0.05;

shipGroup.add(shadowMesh, mainMesh, wireMesh);
scene.add(shipGroup);

// Function to swap plane geometry
export function changePlaneShape(type) {
    let newGeom;
    if (type === 'glider') {
        newGeom = createGliderGeometry();
    } else if (type === 'stunt') {
        newGeom = createStuntGeometry();
    } else {
        newGeom = createDartGeometry();
    }

    mainMesh.geometry.dispose();
    wireMesh.geometry.dispose();
    shadowMesh.geometry.dispose();
    mainMesh.geometry = newGeom;
    wireMesh.geometry = newGeom;
    shadowMesh.geometry = newGeom;
    currentPlaneType = type;
}

// Light sitting behind the plane to light up the tail
const engineLight = new THREE.PointLight(0x00ffff, 12, 12);
scene.add(engineLight);
scene.add(new THREE.AmbientLight(0xffffff, 0.5));

// --- GROUND SHADOW (CHEAP BLOB) ---
// Simple circular shadow for depth perception
const groundShadowGeom = new THREE.CircleGeometry(0.8, 16);
const groundShadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.7, // Increased from 0.4 to make shadow more visible on brighter background
    depthWrite: false // Prevent z-fighting with terrain
});
const groundShadow = new THREE.Mesh(groundShadowGeom, groundShadowMat);
groundShadow.rotation.x = -Math.PI / 2; // Lay flat on ground
groundShadow.position.y = 0.05; // Slightly above terrain to prevent z-fighting
scene.add(groundShadow);
export const shipBox = new THREE.Box3();

// Eases the plane toward where you are steering
export function glidePlane({ deltaTime, totalSpeedMultiplier }) {
    // Controls with momentum (varies by plane type)
    // Speed-adaptive smoothing: increase smoothing at high speeds to reduce jittery movement
    const baseSmoothing = planeStats[currentPlaneType].smoothing;
    const currentSpeedRatio = totalSpeedMultiplier; // Includes boost effects
    // At 2x speed (boost), use 40% more smoothing for smoother control
    const adaptiveSmoothing = Math.min(baseSmoothing * (1.0 + (currentSpeedRatio - 1.0) * 0.4), 0.25);
    // On slow frames, catch up so steering doesn't turn sluggish when a phone drops frames
    const frameSteps = Math.max(1, deltaTime);
    const steer = 1 - Math.pow(1 - adaptiveSmoothing, frameSteps);
    state.curX += (state.targetX - state.curX) * steer;
    state.curY += (state.targetY - state.curY) * steer;
    followPlane(state.curX);
    return { frameSteps };
}

// Banking, bobbing, shadow and hit box
export function posePlane({ frameSteps }) {
    // Boundary camping detection removed - players are now hard-constrained to viewport
    // X: -8 to +8 (lane boundaries), Y: 0.5 to 5.5
    // No need to spawn anti-camping obstacles at boundaries

    // Calculate velocity for physics-based banking
    state.velocityX = (state.curX - state.prevX) / frameSteps;
    state.velocityY = (state.curY - state.prevY) / frameSteps;
    state.prevX = state.curX;
    state.prevY = state.curY;

    // Natural bobbing motion
    const bobY = Math.sin(state.time * 0.6) * 0.1;

    // Add lateral drift based on velocity (sway effect)
    const swayX = Math.sin(state.time * 1.2 + state.velocityX * 10) * Math.abs(state.velocityX) * 0.8;
    const swayY = Math.cos(state.time * 0.8) * 0.05;

    shipGroup.position.set(state.curX + swayX, state.curY + bobY + swayY, 3.5);

    // Update ground shadow position, scale, and opacity based on altitude
    groundShadow.position.x = state.curX + swayX;
    groundShadow.position.z = 3.5;
    // Scale: proportional to plane type, smaller when higher, larger when lower (altitude range: 0.5 to 5.5)
    const baseShadowSize = planeStats[currentPlaneType].shadowSize;
    const altitudeScale = 1.5 - ((state.curY - 0.5) * 0.2); // Shrinks as plane goes up
    const shadowScale = baseShadowSize * altitudeScale;
    groundShadow.scale.set(shadowScale, shadowScale, 1);
    // Opacity: fade out when higher (max 0.7 at ground level, min 0.3 at max altitude) - darker for visibility
    groundShadowMat.opacity = Math.max(0.3, 0.7 - ((state.curY - 0.5) * 0.08));

    // Terrain altitude scaling - bidirectional parallax effect for game feel
    // Fly UP: terrain scales down (appears further away)
    // Fly DOWN: terrain scales up (appears closer/larger)
    const altitudeOffset = state.curY - 2.5; // Distance from default height (can be + or -)
    const terrainScale = 1 - (altitudeOffset * 0.04); // 4% scale change per unit
    // Scale X (width) and Z (height), keep Y at 1.0 (length along flight path after rotation)
    t1.scale.set(terrainScale, 1, terrainScale);
    t2.scale.set(terrainScale, 1, terrainScale);

    // Enhanced banking based on velocity (more arc/sway)
    let rollAngle = -state.velocityX * 8; // Roll based on horizontal velocity
    const pitchAngle = state.velocityY * 3 + (bobY * 0.1); // Pitch based on vertical velocity
    const yawSway = Math.sin(state.velocityX * 15) * Math.abs(state.velocityX) * 0.3; // Subtle yaw sway

    // BARREL ROLL ANIMATION (Star Fox style, optimized)
    if (state.barrelRollActive) {
        state.barrelRollProgress += planeStats[currentPlaneType].barrelRollSpeed;
        // Simplified easing calculation for better performance
        const t = state.barrelRollProgress;
        const easeProgress = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
        rollAngle = 6.283185307179586 * easeProgress; // PI * 2 pre-calculated

        if (state.barrelRollProgress >= 1) {
            state.barrelRollActive = false;
            state.barrelRollProgress = 0;
        }
    }

    shipGroup.rotation.z = rollAngle;
    shipGroup.rotation.x = pitchAngle;
    shipGroup.rotation.y = yawSway;

    // Light follow
    engineLight.position.set(state.curX, state.curY, 5);
    engineLight.intensity = 10 + Math.random()*3;

    // Collision logic with varied buildings (simplified)
    // FIXED: Use fixed-size collision box to prevent ghost hits from rotation
    // Previous bug: setFromObject() created expanded AABB when plane was rotated
    // Now: Create consistent collision box based on plane type, ignoring rotation
    const planeHalfSize = planeStats[currentPlaneType].hitSize * shipGroup.scale.x; // Small plane really is harder to hit
    tempVec3_1.set(planeHalfSize, planeHalfSize * 0.4, planeHalfSize * 1.2); // Elongated box (plane shape)
    tempVec3_2.set(state.curX, state.curY, 3.5); // Center at plane position
    shipBox.setFromCenterAndSize(tempVec3_2, tempVec3_1);
    return { terrainScale };
}
