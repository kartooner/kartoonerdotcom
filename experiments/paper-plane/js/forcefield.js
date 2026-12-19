// The shield you can see. Most of the time it's one thin line around the plane.
// Smash into something and the whole forcefield shows for a moment.
import * as THREE from 'three';
import { state } from './state.js';
import { scene, reducedMotion } from './scene.js';
import { shipGroup } from './plane.js';

const FIELD_COLOR = 0x00ff88; // Green, like the capsules that charge it
const FLICKER_SECONDS = 5; // Warns you this long before it's gone
const SIDES = 8;

// The line: a flat octagon, just wider than the wings
const corners = Array.from({ length: SIDES }, (_, i) => {
    const angle = (i + 0.5) / SIDES * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * 1.05, Math.sin(angle) * 0.42, 0);
});
const lineMat = new THREE.LineBasicMaterial({ color: FIELD_COLOR, transparent: true });
const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(corners), lineMat);

// The forcefield, only there while something is bouncing off it
const burstMat = new THREE.MeshBasicMaterial({ color: FIELD_COLOR, wireframe: true, transparent: true, depthWrite: false });
const burst = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), burstMat);

const field = new THREE.Group();
field.add(line, burst);
field.visible = false;
scene.add(field);

let flash = 0;

/** Something just bounced off. */
export function flashForcefield() {
    flash = 1;
}

export function updateForcefield({ deltaTime }) {
    field.visible = state.shieldSeconds > 0;
    if (!field.visible) return;
    flash = Math.max(0, flash - 0.06 * deltaTime); // Gone in about a quarter of a second

    field.position.copy(shipGroup.position);
    field.rotation.z = shipGroup.rotation.z; // Banks with the plane
    field.scale.setScalar(shipGroup.scale.x);
    burst.visible = flash > 0;
    burst.scale.setScalar(1.2 - flash * 0.2);
    burstMat.opacity = flash * 0.5;

    // Two blinks a second at the end. With reduced motion it just goes dim.
    const ending = state.shieldSeconds < FLICKER_SECONDS;
    const isDim = ending && (reducedMotion.matches || (state.shieldSeconds * 2) % 1 < 0.5);
    lineMat.opacity = isDim ? 0.2 : 0.7;
}
