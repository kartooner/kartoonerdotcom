// Draws shapes as clean lines. Each helper returns a list of lines, [from, to].
import * as THREE from 'three';

export const line = (a, b) => [a, b];
export const loop = points => points.map((p, i) => line(p, points[(i + 1) % points.length]));

// A box outline, with a line around it at every floor
export function block(x, halfX, halfZ, bottom, top, floors = 1) {
    const corners = y => [[x - halfX, y, -halfZ], [x + halfX, y, -halfZ], [x + halfX, y, halfZ], [x - halfX, y, halfZ]];
    const lines = corners(bottom).map((p, i) => line(p, corners(top)[i]));
    for (let i = 0; i <= floors; i++) lines.push(...loop(corners(bottom + (top - bottom) * i / floors)));
    return lines;
}

// A round tank, chimney or cone: wide as `low` at the bottom and `high` at the top
export function drum(x, low, high, bottom, top, sides = 8, z = 0) {
    const ring = (r, y) => Array.from({ length: sides }, (_, i) => {
        const angle = (i + 0.5) / sides * Math.PI * 2;
        return [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r];
    });
    const lines = ring(low, bottom).map((p, i) => line(p, ring(high, top)[i]));
    lines.push(...loop(ring(low, bottom)));
    if (high > 0) lines.push(...loop(ring(high, top)));
    return lines;
}

// Turns lines into a shape. Meshes are drawn as wireframe triangles. A triangle that goes there and back
// is a single line, which leaves out the diagonals you'd get across every flat wall.
// `middle` is the height that ends up at y 0.
export function fromLines(lines, middle = 0) {
    const geometry = new THREE.BufferGeometry();
    const points = lines.flat().map(([x, y, z]) => [x, y - middle, z]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    geometry.setIndex(lines.flatMap((_, i) => [i * 2, i * 2 + 1, i * 2]));
    return geometry;
}
