// Little trees along the ground. Only scenery: you can't hit them.
import * as THREE from 'three';
import { scene } from './scene.js';
import { line, drum, fromLines } from './linekit.js';

// Drawn 1 unit tall, standing on y 0
const trunk = line([0, 0, 0], [0, 0.3, 0]);
const pine = fromLines([trunk, ...drum(0, 0.34, 0, 0.2, 0.7, 5), ...drum(0, 0.24, 0, 0.5, 1, 5)]);
const roundTree = fromLines([trunk, ...drum(0, 0.14, 0.36, 0.3, 0.6, 6), ...drum(0, 0.36, 0.14, 0.6, 1, 6)]);

// Dimmer than the buildings, and a soft green, so they don't look like something to dodge
const treeMat = new THREE.MeshBasicMaterial({ color: 0x35c48f, wireframe: true, transparent: true, opacity: 0.28 });

const GROVES = 18;
const TREES_PER_GROVE = 3;
const TRACK = 160;                       // How far the groves stretch before they start over
const COLUMNS = [-9.6, -6, -2, 2, 6, 9.6]; // Between the lanes, where buildings don't stand
const TALLEST = 0.85;                    // The plane's lowest flight just brushes the tops

const meshes = [pine, roundTree].map(geometry => {
    const mesh = new THREE.InstancedMesh(geometry, treeMat, GROVES * TREES_PER_GROVE);
    mesh.frustumCulled = false; // See buildings.js
    scene.add(mesh);
    return mesh;
});

const groves = Array.from({ length: GROVES }, (_, i) => ({ z: 15 - i * TRACK / GROVES, trees: [] }));
groves.forEach(plant);

// One, two or three trees of the same kind, close together
function plant(grove) {
    const column = COLUMNS[Math.floor(Math.random() * COLUMNS.length)];
    const count = 1 + Math.floor(Math.random() * TREES_PER_GROVE);
    grove.kind = Math.random() < 0.6 ? 0 : 1;
    grove.trees = Array.from({ length: TREES_PER_GROVE }, (_, i) => ({
        x: column + (Math.random() - 0.5) * 0.9,
        z: (i - 1) * 1.3 + (Math.random() - 0.5) * 0.6,
        size: i < count ? TALLEST * (0.6 + Math.random() * 0.4) : 0
    }));
}

const tempMatrix = new THREE.Matrix4();

export function updateTrees({ speed, terrainScale }) {
    groves.forEach((grove, g) => {
        grove.z += speed;
        if (grove.z > 15) {
            grove.z -= TRACK;
            plant(grove);
        }
        grove.trees.forEach((tree, i) => {
            meshes.forEach((mesh, kind) => {
                const size = kind === grove.kind ? tree.size * terrainScale : 0;
                tempMatrix.makeScale(size, size, size).setPosition(tree.x, 0, grove.z + tree.z);
                mesh.setMatrixAt(g * TREES_PER_GROVE + i, tempMatrix);
            });
        });
    });
    meshes.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
}

updateTrees({ speed: 0, terrainScale: 1 }); // So they're already there behind the start screen
