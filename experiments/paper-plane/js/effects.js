// Short-lived bits: crash debris, dust and coin sparkles.
import * as THREE from 'three';
import { isMobile, scene, camera } from './scene.js';
import { debrisMat, debrisGeometries } from './scenery.js';
import { pyramidGeometry, cylinderGeometry } from './buildings.js';

// --- 4.5. COLLISION DEBRIS (CHUNKS FROM STRUCTURES) ---
// Physics-based debris that spawns when hitting buildings/walls
// Reuses existing ground debris geometries for performance
export const collisionDebris = [];
const collisionDebrisPool = [];
const collisionDebrisCount = 15; // Reduced for 60fps on older devices

// Pre-create collision debris pool using existing debris geometries for performance
for (let i = 0; i < collisionDebrisCount; i++) {
    const geometry = debrisGeometries[Math.floor(Math.random() * debrisGeometries.length)];
    const chunk = new THREE.Mesh(geometry, debrisMat.clone());
    chunk.material.opacity = 0.8; // More visible than ground debris
    chunk.material.color.setHex(0x00ffff); // Cyan to match structures
    chunk.visible = false;
    chunk.position.set(0, 0, -1000);
    chunk.userData.velocity = new THREE.Vector3();
    chunk.userData.rotationVelocity = new THREE.Vector3();
    chunk.userData.active = false;
    // Scale set per-spawn for varied sizes

    scene.add(chunk);
    collisionDebrisPool.push(chunk);
}

// Pre-calculated fracture patterns for each structure type
// Better performance and more realistic breaking
const fracturePatterns = {
    box: {
        // Boxes break into 4-6 chunks based on impact location
        top: { chunks: 4, spread: 2 },      // Top impact
        bottom: { chunks: 3, spread: 1.5 }, // Bottom impact
        left: { chunks: 4, spread: 2 },     // Left side impact
        right: { chunks: 4, spread: 2 },    // Right side impact
        front: { chunks: 5, spread: 2.5 }   // Front impact (most chunks)
    },
    pyramid: {
        // Pyramids break at apex or base
        top: { chunks: 2, spread: 1.5 },    // Apex breaks off
        bottom: { chunks: 4, spread: 2 },   // Base shatters
        side: { chunks: 3, spread: 2 }      // Side impact
    },
    cylinder: {
        // Cylinders shatter into many pieces
        top: { chunks: 5, spread: 3 },      // Top ring breaks
        middle: { chunks: 6, spread: 3.5 }, // Middle shatters
        bottom: { chunks: 5, spread: 2.5 }  // Base breaks
    }
};

// --- 4.7. DUST PARTICLE SYSTEM (SPILLED POWDER EFFECT) ---
// Fine particles that spawn when debris hits ground - like spilled salt/powder
const dustParticles = [];
const dustParticlePool = [];
const dustParticlePoolSize = isMobile ? 10 : 20; // Pool of dust clouds
const dustParticlesPerCloud = isMobile ? 30 : 60; // Particles per dust cloud

// Pre-create dust particle clouds
for (let p = 0; p < dustParticlePoolSize; p++) {
    const dustGeom = new THREE.BufferGeometry();
    const dustPositions = new Float32Array(dustParticlesPerCloud * 3);

    dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));

    const dustCloud = new THREE.Points(dustGeom, new THREE.PointsMaterial({
        color: 0x00ffff,
        size: 0.08, // Very small - like powder
        transparent: true,
        opacity: 0.6,
        sizeAttenuation: true // Particles get smaller with distance
    }));

    dustCloud.visible = false;
    dustCloud.userData.active = false;
    dustCloud.userData.lifetime = 0;
    dustCloud.userData.maxLifetime = 60; // Fade over ~1 second (60 frames)
    dustCloud.userData.velocities = []; // Store velocity for each particle

    scene.add(dustCloud);
    dustParticlePool.push(dustCloud);
}

// Function to spawn dust cloud when debris hits ground
function spawnDustCloud(x, y, z, velocityX, velocityZ) {
    const dustCloud = dustParticlePool.find(d => !d.userData.active);
    if (!dustCloud) return; // Pool exhausted

    const positions = dustCloud.geometry.attributes.position.array;
    dustCloud.userData.velocities = [];

    // Spawn particles in a spreading pattern (like spilled powder)
    for (let i = 0; i < dustParticlesPerCloud; i++) {
        const i3 = i * 3;

        // Small initial spread around impact point
        const angle = (i / dustParticlesPerCloud) * Math.PI * 2;
        const radius = Math.random() * 0.5; // Start clustered

        positions[i3] = x + Math.cos(angle) * radius;     // x
        positions[i3 + 1] = y + Math.random() * 0.1;      // y (just above ground)
        positions[i3 + 2] = z + Math.sin(angle) * radius; // z

        // Particle velocities: spread forward and sideways like powder
        const spreadAngle = angle + (Math.random() - 0.5) * 0.5;
        const spreadSpeed = 0.15 + Math.random() * 0.25; // 0.15-0.4

        dustCloud.userData.velocities.push({
            x: Math.cos(spreadAngle) * spreadSpeed + velocityX * 0.3, // Inherit some debris velocity
            y: 0, // Stays on ground
            z: Math.sin(spreadAngle) * spreadSpeed + velocityZ * 0.5  // More forward bias
        });
    }

    dustCloud.geometry.attributes.position.needsUpdate = true;
    dustCloud.visible = true;
    dustCloud.userData.active = true;
    dustCloud.userData.lifetime = 0;
    dustCloud.material.opacity = 0.6; // Reset opacity

    dustParticles.push(dustCloud);
}

// Function to spawn debris chunks from a collision point
// Uses pre-calculated fracture patterns based on impact location
export function spawnCollisionDebris(structureX, structureY, structureZ, shipX, shipY, structureObj = null) {
    // Determine structure type for realistic break pattern
    const isPyramid = structureObj && (structureObj.geometry === pyramidGeometry);
    const isCylinder = structureObj && (structureObj.geometry === cylinderGeometry);
    const isWall = !structureObj; // Walls don't pass structure object

    // Calculate impact location relative to structure
    const relX = shipX - structureX;
    const relY = shipY - structureY;

    // Determine fracture zone based on impact location
    let fractureZone;
    if (isPyramid) {
        // Pyramids: top vs bottom vs side
        if (relY > 1) fractureZone = fracturePatterns.pyramid.top;
        else if (Math.abs(relX) > 1) fractureZone = fracturePatterns.pyramid.side;
        else fractureZone = fracturePatterns.pyramid.bottom;
    } else if (isCylinder) {
        // Cylinders: top vs middle vs bottom
        if (relY > 1.5) fractureZone = fracturePatterns.cylinder.top;
        else if (relY < -1) fractureZone = fracturePatterns.cylinder.bottom;
        else fractureZone = fracturePatterns.cylinder.middle;
    } else {
        // Boxes/Walls: determine side hit
        if (Math.abs(relY) > Math.abs(relX)) {
            fractureZone = relY > 0 ? fracturePatterns.box.top : fracturePatterns.box.bottom;
        } else {
            fractureZone = relX > 0 ? fracturePatterns.box.right : fracturePatterns.box.left;
        }
    }

    const chunkCount = fractureZone.chunks;
    const spreadFactor = fractureZone.spread;

    for (let i = 0; i < chunkCount; i++) {
        // Find available chunk from pool
        const chunk = collisionDebrisPool.find(c => !c.userData.active);
        if (!chunk) break; // No more available chunks

        // Activate and position chunk at collision point
        chunk.userData.active = true;
        chunk.visible = true;
        chunk.userData.onGround = false;
        chunk.userData.lifetime = 0;

        // Set debris color based on structure type
        if (isWall) {
            chunk.material.color.setHex(0xff00ff); // Purple for walls
        } else {
            chunk.material.color.setHex(0x00ffff); // Cyan for buildings
        }

        // Varied chunk sizes (mix of small and large)
        const sizeType = Math.random();
        let scale;
        if (sizeType < 0.3) {
            scale = Math.random() * 0.8 + 0.5; // Small (0.5-1.3) - 30%
        } else if (sizeType < 0.7) {
            scale = Math.random() * 1.0 + 1.3; // Medium (1.3-2.3) - 40%
        } else {
            scale = Math.random() * 1.5 + 2.3; // Large (2.3-3.8) - 30%
        }
        chunk.scale.set(scale, scale, scale);

        // FORWARD-FOCUSED SPRAY: debris spills onto landscape ahead, minimal sideways
        const chunkOffset = (i / chunkCount) - 0.5; // -0.5 to 0.5 for spreading chunks

        // Spawn position: mostly forward with slight fracture-based offset
        const spawnX = structureX + (chunkOffset * spreadFactor); // Spread based on fracture zone
        const spawnY = structureY + 0.5 + Math.random() * 1; // Start slightly elevated (lower spawn)
        const spawnZ = structureZ - 15 - Math.random() * 25; // 15-40 units AHEAD

        // Velocity: DRAMATIC FORWARD spray with DOWNWARD arc (always falls to ground)
        const forwardVel = 0.8 + Math.random() * 0.8; // 0.8-1.6 (very fast forward!)
        const sidewaysVel = chunkOffset * 0.15; // Minimal sideways (fracture spread only)
        const upwardVel = -0.1 - Math.random() * 0.15; // Slight upward arc (0.1-0.25), then gravity pulls down

        chunk.position.set(spawnX, spawnY, spawnZ);
        chunk.userData.velocity.set(sidewaysVel, upwardVel, forwardVel);

        // DRAMATIC tumbling based on chunk size and structure type
        const baseSpin = 3.0 / scale; // Smaller chunks spin MUCH faster
        let spinIntensity;
        if (isPyramid) spinIntensity = 1.8; // Very dramatic
        else if (isCylinder) spinIntensity = 2.2; // Extremely dramatic
        else spinIntensity = 1.5; // Dramatic

        const finalSpin = baseSpin * spinIntensity;

        // Multi-axis tumbling - exaggerated for visual impact
        chunk.userData.rotationVelocity.set(
            (Math.random() - 0.5) * finalSpin * 1.5, // X-axis tumble
            (Math.random() - 0.5) * finalSpin * 1.8, // Y-axis spin (fastest)
            (Math.random() - 0.5) * finalSpin * 1.2  // Z-axis roll
        );

        // Erratic wobble for realism
        chunk.userData.wobblePhase = Math.random() * Math.PI * 2;
        chunk.userData.wobbleSpeed = 0.1 + Math.random() * 0.15; // Faster wobble

        // VARIETY: Each chunk gets unique physics characteristics
        chunk.userData.frictionFactor = 0.92 + Math.random() * 0.04; // 0.92-0.96 (varied friction)
        chunk.userData.rotationDecay = 0.91 + Math.random() * 0.04; // 0.91-0.95 (varied spin slowdown)
        chunk.userData.wobbleIntensity = 0.5 + Math.random() * 1.0; // 0.5-1.5 (varied wobble strength)
        chunk.userData.skidPattern = Math.floor(Math.random() * 3); // 0-2 (different skid behaviors)

        // Random initial rotation
        chunk.rotation.set(
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2
        );

        collisionDebris.push(chunk);
    }
}

// --- COIN SPARKLE PARTICLES ---
const sparkles = [];
const sparkleGeometry = new THREE.PlaneGeometry(0.2, 0.2);
const sparkleMat = new THREE.MeshBasicMaterial({
    color: 0xffff00,
    transparent: true,
    opacity: 1,
    side: THREE.DoubleSide
});

// Spawn sparkle particles at coin collection
export function spawnCoinSparkles(x, y, z) {
    const particleCount = 6; // 6 sparkle particles
    for (let i = 0; i < particleCount; i++) {
        const sparkle = new THREE.Mesh(sparkleGeometry, sparkleMat.clone());
        sparkle.position.set(x, y, z);

        // Random velocity for each particle
        sparkle.userData.velocity = {
            x: (Math.random() - 0.5) * 0.15,
            y: Math.random() * 0.15 + 0.05,
            z: (Math.random() - 0.5) * 0.15
        };
        sparkle.userData.life = 30; // Frames to live
        sparkle.userData.maxLife = 30;

        scene.add(sparkle);
        sparkles.push(sparkle);
    }
}

export function updateCollisionDebris({ deltaTime }) {
    // Update collision debris with physics (iterate backwards to safely remove)
    for (let i = collisionDebris.length - 1; i >= 0; i--) {
        const chunk = collisionDebris[i];
        chunk.userData.lifetime++;

        if (!chunk.userData.onGround) {
            // AIRBORNE PHASE: Apply physics until chunk hits ground
            // Apply velocity with deltaTime for frame-rate independence
            chunk.position.x += chunk.userData.velocity.x * deltaTime;
            chunk.position.y += chunk.userData.velocity.y * deltaTime;
            chunk.position.z += chunk.userData.velocity.z * deltaTime;

            // Strong downward pull (like magnetism to ground) - frame-rate independent
            chunk.userData.velocity.y -= 0.025 * deltaTime;

            // Dynamic tumbling with wobble (erratic realistic spin)
            chunk.userData.wobblePhase += chunk.userData.wobbleSpeed * deltaTime;
            const wobbleX = Math.sin(chunk.userData.wobblePhase) * 0.02 * deltaTime;
            const wobbleY = Math.cos(chunk.userData.wobblePhase * 1.3) * 0.02 * deltaTime;
            const wobbleZ = Math.sin(chunk.userData.wobblePhase * 0.7) * 0.02 * deltaTime;

            // Apply multi-axis rotation with wobble for realistic tumbling
            chunk.rotation.x += (chunk.userData.rotationVelocity.x + wobbleX) * deltaTime;
            chunk.rotation.y += (chunk.userData.rotationVelocity.y + wobbleY) * deltaTime;
            chunk.rotation.z += (chunk.userData.rotationVelocity.z + wobbleZ) * deltaTime;

            // Air resistance - slight slowdown of rotation while airborne
            chunk.userData.rotationVelocity.multiplyScalar(Math.pow(0.995, deltaTime));

            // Check if chunk hit the ground
            if (chunk.position.y <= 0.3) {
                chunk.userData.onGround = true;
                chunk.position.y = 0.3; // Lock to ground level
                chunk.userData.lifetime = 0; // Reset lifetime for ground phase

                // Skid on impact - NO bouncing, debris stays on ground
                chunk.userData.velocity.x *= 0.4; // Some sideways retained
                chunk.userData.velocity.z *= 0.75; // Keep MOST forward momentum (skidding)
                chunk.userData.velocity.y = 0; // LOCK to ground, no bounce

                // Ground impact intensifies rotation (dramatic tumbling)
                chunk.userData.rotationVelocity.multiplyScalar(0.7);

                // Spawn dust cloud on impact (like spilled powder)
                spawnDustCloud(
                    chunk.position.x,
                    chunk.position.y,
                    chunk.position.z,
                    chunk.userData.velocity.x,
                    chunk.userData.velocity.z
                );
            }
        } else {
            // GROUND PHASE: Dramatic skidding and tumbling on landscape (no bouncing)

            // Apply velocities (no Y movement - stays on ground) - frame-rate independent
            chunk.position.x += chunk.userData.velocity.x * deltaTime;
            chunk.position.z += chunk.userData.velocity.z * deltaTime;
            chunk.position.y = 0.3; // FORCE to ground level (no bouncing)

            // VARIED tumbling based on chunk's unique characteristics
            chunk.userData.wobblePhase += chunk.userData.wobbleSpeed * 0.7 * deltaTime;
            const wobbleBase = 0.03 * chunk.userData.wobbleIntensity; // Unique wobble strength

            // Different skid patterns create variety
            let groundWobbleX, groundWobbleY, groundWobbleZ;
            if (chunk.userData.skidPattern === 0) {
                // Rolling pattern - smooth roll
                groundWobbleX = Math.sin(chunk.userData.wobblePhase) * wobbleBase;
                groundWobbleY = Math.cos(chunk.userData.wobblePhase * 2.0) * wobbleBase * 1.5;
                groundWobbleZ = Math.sin(chunk.userData.wobblePhase * 0.5) * wobbleBase * 0.8;
            } else if (chunk.userData.skidPattern === 1) {
                // Tumbling pattern - erratic tumble
                groundWobbleX = Math.cos(chunk.userData.wobblePhase * 1.3) * wobbleBase * 1.8;
                groundWobbleY = Math.sin(chunk.userData.wobblePhase * 1.7) * wobbleBase * 1.2;
                groundWobbleZ = Math.cos(chunk.userData.wobblePhase * 0.9) * wobbleBase * 1.5;
            } else {
                // Skidding pattern - mostly forward roll with slight wobble
                groundWobbleX = Math.sin(chunk.userData.wobblePhase * 2.5) * wobbleBase * 0.6;
                groundWobbleY = Math.cos(chunk.userData.wobblePhase * 3.0) * wobbleBase * 2.0;
                groundWobbleZ = Math.sin(chunk.userData.wobblePhase * 0.3) * wobbleBase * 0.4;
            }

            // Enhanced ground tumbling with variety - frame-rate independent
            chunk.rotation.x += (chunk.userData.rotationVelocity.x + groundWobbleX) * deltaTime;
            chunk.rotation.y += (chunk.userData.rotationVelocity.y + groundWobbleY) * deltaTime;
            chunk.rotation.z += (chunk.userData.rotationVelocity.z + groundWobbleZ) * deltaTime;

            // VARIED friction and rotation decay per chunk (unique behavior) - frame-rate independent
            chunk.userData.velocity.x *= Math.pow(chunk.userData.frictionFactor, deltaTime);
            chunk.userData.velocity.z *= Math.pow(chunk.userData.frictionFactor, deltaTime);
            chunk.userData.rotationVelocity.multiplyScalar(Math.pow(chunk.userData.rotationDecay, deltaTime));

            // Realistic breakage: pieces get smaller as they skid/tumble (hitting ground) - frame-rate independent
            const currentScale = chunk.scale.x;
            const shrinkRate = Math.pow(0.988, deltaTime); // Faster shrinking (more dramatic)
            const newScale = currentScale * shrinkRate;
            chunk.scale.set(newScale, newScale, newScale);
        }

        // Immediate cleanup when player passes debris (z > 5 means debris is behind/at camera)
        // Also remove if too far off screen or too small
        if (chunk.position.z > 5 || Math.abs(chunk.position.x) > 80 || chunk.scale.x < 0.3) {
            chunk.userData.active = false;
            chunk.visible = false;
            chunk.position.set(0, 0, -1000);
            chunk.material.opacity = 0.8; // Reset for next use
            collisionDebris.splice(i, 1);
        }
    }
}

export function updateDust() {
    // Update dust particle clouds (iterate backwards to safely remove)
    for (let i = dustParticles.length - 1; i >= 0; i--) {
        const dustCloud = dustParticles[i];
        dustCloud.userData.lifetime++;

        const positions = dustCloud.geometry.attributes.position.array;

        // Animate each particle in the cloud
        for (let p = 0; p < dustParticlesPerCloud; p++) {
            const p3 = p * 3;
            const vel = dustCloud.userData.velocities[p];

            // Apply velocity to spread particles
            positions[p3] += vel.x;     // x
            positions[p3 + 2] += vel.z; // z (forward movement)

            // Friction - particles slow down as they spread
            vel.x *= 0.95;
            vel.z *= 0.95;
        }

        dustCloud.geometry.attributes.position.needsUpdate = true;

        // Fade out over lifetime
        const fadeProgress = dustCloud.userData.lifetime / dustCloud.userData.maxLifetime;
        dustCloud.material.opacity = 0.6 * (1 - fadeProgress); // Fade to 0

        // Remove when fully faded or passed by player
        if (dustCloud.userData.lifetime >= dustCloud.userData.maxLifetime ||
            positions[2] > 5) { // Check first particle's z position
            dustCloud.userData.active = false;
            dustCloud.visible = false;
            dustCloud.material.opacity = 0.6; // Reset
            dustParticles.splice(i, 1);
        }
    }
}

export function updateSparkles({ speed }) {
    // Update sparkle particles
    for (let i = sparkles.length - 1; i >= 0; i--) {
        const sparkle = sparkles[i];
        sparkle.userData.life--;

        // Move sparkle with velocity
        sparkle.position.x += sparkle.userData.velocity.x;
        sparkle.position.y += sparkle.userData.velocity.y;
        sparkle.position.z += sparkle.userData.velocity.z;

        // Move forward with world
        sparkle.position.z += speed;

        // Fade out based on life remaining
        const lifeRatio = sparkle.userData.life / sparkle.userData.maxLife;
        sparkle.material.opacity = lifeRatio;

        // Scale down as it fades
        const scale = 0.5 + (lifeRatio * 0.5);
        sparkle.scale.set(scale, scale, scale);

        // Billboard effect - always face camera
        sparkle.lookAt(camera.position);

        // Remove if life expired
        if (sparkle.userData.life <= 0) {
            scene.remove(sparkle);
            sparkles.splice(i, 1);
        }
    }
}
