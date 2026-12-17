// The 3D scene, the camera that follows the plane, the renderer and the pixel filter.
import * as THREE from 'three';

export const container = document.getElementById('footer-canvas');
export const isMobile = window.innerWidth < 768;
const isEdge = /Edg/.test(navigator.userAgent); // Detect Edge browser

export const scene = new THREE.Scene();
// Nearly black background - dark enough to see shadow but not pure black
export const bgColor = 0x000a0a; // Very dark teal (darker than menus, but shadow still visible)
scene.background = new THREE.Color(bgColor);
scene.fog = new THREE.Fog(bgColor, 60, 120); // Very aggressive fog - only see closest set clearly, next barely

// Adjust FOV and camera position based on device and orientation
const isPortrait = window.innerHeight > window.innerWidth;
const cameraFOV = isMobile ? (isPortrait ? 85 : 75) : 75; // Wider FOV (70→75) for better spatial awareness and full lateral view
const cameraZ = isMobile && isPortrait ? 10 : 8; // Pull back camera on portrait mobile

export const camera = new THREE.PerspectiveCamera(cameraFOV, container.clientWidth / container.clientHeight, 0.1, 400);
camera.position.set(0, 2.5, cameraZ);

// CAMERA FOLLOW: slide sideways with the plane so it never leaves the screen.
// The plane can fly to x = +/-8, but a narrow screen shows far less than that.
// The narrower the screen, the more the camera moves; if the whole road
// already fits, it stays still. The plane still drifts toward the edge as
// you steer, so it stays roughly under your finger.
const FLIGHT_EDGE_X = 8;
const PLANE_EDGE_MARGIN = 1.4; // Room for the wings, plus a little air
export function followPlane(planeX) {
    const depth = camera.position.z - 3.5; // The plane flies at z = 3.5
    const halfView = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth * camera.aspect;
    const follow = Math.max(0, 1 - Math.max(0, halfView - PLANE_EDGE_MARGIN) / FLIGHT_EDGE_X);
    camera.position.x = planeX * follow;
}

// Reduced motion (system setting): skip the hit shake and lightning flashes.
// The camera follow stays, because without it you can't see your plane.
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

export const renderer = new THREE.WebGLRenderer({
    antialias: false, // Disabled for crisp 80s aesthetic
    alpha: true,
    powerPreference: 'high-performance', // Request high-performance GPU
    precision: isEdge ? 'mediump' : 'highp', // Lower precision for Edge performance
    preserveDrawingBuffer: false, // Better mobile performance
    stencil: false, // Disable stencil buffer for mobile performance
    depth: true // Keep depth buffer for 3D rendering
});
renderer.setSize(container.clientWidth, container.clientHeight);
// Clamp pixel ratio - lower for Edge, max 2 for mobile
const maxPixelRatio = isEdge ? 1.5 : 2;
let basePixelRatio = Math.min(window.devicePixelRatio, maxPixelRatio);

// PIXEL FILTER (PS1 / A Short Hike style). Render the scene with big
// pixels and let CSS scale the canvas up without smoothing. Fewer pixels
// to draw, so it's cheaper than full resolution, not costlier.
// Levels: 0 Off, 1 Fine, 2 Chunky (default). Pixel size is in screen
// points so the look matches across devices; phones are small and held
// close, so they use smaller pixels. Chunky desktop is ~426x240 at 1280x720.
export const PIXEL_LEVEL_NAMES = ['off', 'fine', 'chunky'];
const PIXEL_SIZES = { desktop: [1, 2, 3], phone: [1, 1.5, 2] };
export let pixelLevel = 2; // Chunky by default
try {
    const saved = localStorage.getItem('paperPlanePixelFilter');
    if (saved === 'off') pixelLevel = 0;
    else if (saved === 'fine') pixelLevel = 1;
} catch (e) {}

function pixelFilterSize() {
    const isSmall = Math.min(container.clientWidth, container.clientHeight) < 500;
    return PIXEL_SIZES[isSmall ? 'phone' : 'desktop'][pixelLevel];
}

export function setPixelLevel(level) {
    pixelLevel = Math.max(0, Math.min(2, level));
    try { localStorage.setItem('paperPlanePixelFilter', PIXEL_LEVEL_NAMES[pixelLevel]); } catch (e) {}
    applyPixelRatio();
}

export function applyPixelRatio() {
    const ratio = pixelLevel > 0
        ? Math.min(basePixelRatio, 1 / pixelFilterSize())
        : basePixelRatio;
    renderer.setPixelRatio(ratio);
    document.body.classList.toggle('pixel-filter', pixelLevel > 0);
}
applyPixelRatio();
// Optimization: ensure efficient clearing
renderer.autoClear = true;
renderer.autoClearColor = true;
container.appendChild(renderer.domElement);

// Fits the camera and the canvas to the window
export function fitToWindow({ isPortrait, isPhone, isFullscreen, planeX }) {
    camera.fov = isPhone && isPortrait ? 85 : 75; // Wider on upright phones, to see more to the sides
    camera.position.z = isPhone && isPortrait ? 10 : 8;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    followPlane(planeX);
    renderer.setSize(container.clientWidth, container.clientHeight);

    // Fewer pixels in full screen, and in Edge, to keep it smooth
    const sharpest = isEdge ? (isFullscreen ? 1.25 : 1.5) : (isFullscreen ? 1.5 : 2);
    basePixelRatio = Math.min(window.devicePixelRatio, sharpest);
    applyPixelRatio();
}

// Reusable Vector3, Box3, and Color objects to avoid garbage collection
export const tempVec3_1 = new THREE.Vector3();
export const tempVec3_2 = new THREE.Vector3();
