// Antennas and boxes on top of the plainer buildings.
import * as THREE from 'three';
import { scene } from './scene.js';

const DETAIL_COUNT = 60;
const ROOFTOP_CHANCE = 0.7;
const ROOFTOP_OPACITY = 0.35; // Match the buildings
const antennaGeometry = new THREE.CylinderGeometry(0.05, 0.05, 2, 4);
const roofBoxGeometry = new THREE.BoxGeometry(0.4, 0.3, 0.4);

const pool = Array.from({ length: DETAIL_COUNT }, () => {
    const isAntenna = Math.random() < 0.6;
    const detail = new THREE.Mesh(
        isAntenna ? antennaGeometry : roofBoxGeometry,
        new THREE.MeshBasicMaterial({ color: 0x00ffff, wireframe: true, transparent: true, opacity: ROOFTOP_OPACITY })
    );
    detail.userData.halfHeight = isAntenna ? 1 : 0.15;
    detail.visible = false; // Hidden means free to use
    scene.add(detail);
    return detail;
});

export function dropRooftop(b) {
    if (b.rooftopDetail) b.rooftopDetail.visible = false;
    b.rooftopDetail = null;
}

// Puts something on the roof most of the time, if this kind of building has room for it
export function addRooftop(b) {
    dropRooftop(b);
    if (!b.shape.roof || Math.random() > ROOFTOP_CHANCE) return;
    b.rooftopDetail = pool.find(detail => !detail.visible) || null;
    if (!b.rooftopDetail) return;
    b.rooftopDetail.visible = true;
    moveRooftop(b);
}

// Keeps it on top of its building, and fades it out with it
export function moveRooftop(b) {
    const detail = b.rooftopDetail;
    if (!detail) return;
    const roof = b.position.y + 2.5 * b.scale.y; // Buildings are drawn 5 tall around their middle
    detail.position.set(b.position.x, roof + detail.userData.halfHeight, b.position.z);
    detail.scale.set(b.scale.x, 1, b.scale.z);
    detail.material.opacity = b.opacity * ROOFTOP_OPACITY;
}
