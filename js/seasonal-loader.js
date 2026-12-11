// For fun: picks the season from today's date (or ?theme= in the URL) and
// adds its touches: lights at Christmas, a pumpkin in fall, a disco ball for
// New Year.
(function () {
    'use strict';

    function loadSeasonalThemesCSS() {
        if (document.getElementById('seasonal-themes')) return;

        const link = document.createElement('link');
        link.id = 'seasonal-themes';
        link.rel = 'stylesheet';
        link.href = '/css/seasonal-themes.css';

        const mainStylesheet = document.querySelector('link[href*="style.css"]') || document.querySelector('link[rel="stylesheet"]');
        if (mainStylesheet) {
            mainStylesheet.parentNode.insertBefore(link, mainStylesheet.nextSibling);
        } else {
            document.head.appendChild(link);
        }
    }

    loadSeasonalThemesCSS();

    function isFallSeason() {
        const urlParams = new URLSearchParams(window.location.search);
        const themeParam = urlParams.get('theme');
        if (themeParam) return themeParam === 'halloween' || themeParam === 'fall';

        const now = new Date();
        const year = now.getFullYear();
        const startDate = new Date(year, 9, 1);
        const endDate = new Date(year, 10, 30);
        return now >= startDate && now <= endDate;
    }

    function isHalloweenPeriod() {
        const themeParam = new URLSearchParams(window.location.search).get('theme');
        if (themeParam) return themeParam === 'halloween';
        const now = new Date();
        const year = now.getFullYear();
        const startDate = new Date(year, 9, 20);
        const endDate = new Date(year, 9, 31);
        return now >= startDate && now <= endDate;
    }

    function updateHalloweenGreeting() {
        const updateGreeting = () => {
            const greetingSpan = document.querySelector('h1 span[lang="no"]');
            if (greetingSpan) {
                greetingSpan.textContent = 'Boo!';
                greetingSpan.setAttribute('lang', 'en');
            }

            const h1 = document.querySelector('h1');
            if (h1) {
                const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT, null, false);
                let node;
                while (node = walker.nextNode()) {
                    if (node.textContent.trim().startsWith(',')) {
                        node.textContent = node.textContent.replace(/^,\s*/, ' ');
                    }
                }
            }
        };

        // Lets the home page apply the greeting as soon as its heading is parsed
        window.applySeasonalGreeting = updateGreeting;

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', updateGreeting);
        } else {
            updateGreeting();
        }
    }

    function isChristmasSeason() {
        const urlParams = new URLSearchParams(window.location.search);
        const themeParam = urlParams.get('theme');
        if (themeParam) return themeParam === 'christmas';

        const now = new Date();
        const year = now.getFullYear();
        const startDate = new Date(year, 11, 1);
        const endDate = new Date(year, 11, 31);
        return now >= startDate && now <= endDate;
    }

    function updateChristmasGreeting() {
        const updateGreeting = () => {
            const greetingSpan = document.querySelector('h1 span[lang="no"]');
            if (greetingSpan) {
                greetingSpan.textContent = 'God Jul!';
                greetingSpan.setAttribute('lang', 'no');
            }

            const h1 = document.querySelector('h1');
            if (h1) {
                const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT, null, false);
                let node;
                while (node = walker.nextNode()) {
                    if (node.textContent.trim().startsWith(',')) {
                        node.textContent = node.textContent.replace(/^,\s*/, ' ');
                    }
                }
            }
        };

        // Lets the home page apply the greeting as soon as its heading is parsed
        window.applySeasonalGreeting = updateGreeting;

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', updateGreeting);
        } else {
            updateGreeting();
        }
    }

    // Draws a light string exactly `width` px wide. The rope repeats the original
    // hand-tuned arcs (uneven heights, at the original scale), so it spans any width
    // without stretching. A bulb hangs from each arc's midpoint and each joint.
    function buildLightsSvg(width) {
        const w = Math.max(320, width);
        const h = 84;
        const scale = 0.7;
        const seg = 200 * scale;
        const anchors = [60, 58, 55, 62, 52, 65].map((y) => y * scale);
        const controls = [35, 75, 40, 78, 38, 80].map((y) => y * scale);
        const colors = ['red', 'green', 'blue', 'white', 'gold'];
        const n = Math.ceil(w / seg);
        const points = [];
        let d = `M0,${anchors[0].toFixed(1)}`;
        for (let i = 0; i < n; i++) {
            const x0 = i * seg, x1 = x0 + seg;
            const y0 = anchors[i % anchors.length];
            const y1 = anchors[(i + 1) % anchors.length];
            const cy = controls[i % controls.length];
            d += ` Q${(x0 + seg / 2).toFixed(1)},${cy.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
            points.push([x0 + seg / 2, 0.25 * y0 + 0.5 * cy + 0.25 * y1]);
            if (x1 < w) points.push([x1, y1]);
        }
        const burnedOut = Math.floor(points.length * 0.62);
        let bulbs = '';
        points.forEach(([fx, fy], b) => {
            const tilt = (Math.sin(b * 2.7) * 12).toFixed(1);
            const t = `transform="rotate(${tilt} ${fx.toFixed(1)} ${fy.toFixed(1)})"`;
            const color = b === burnedOut ? 'out' : colors[b % colors.length];
            bulbs += `<rect class="light-fixture" x="${(fx - 2.5).toFixed(1)}" y="${(fy - 1).toFixed(1)}" width="5" height="6" rx="1" ${t}></rect>` +
                `<ellipse class="light bulb-${color}" cx="${fx.toFixed(1)}" cy="${(fy + 10).toFixed(1)}" rx="4" ry="6" ${t}></ellipse>` +
                `<ellipse class="glint${color === 'out' ? ' glint-out' : ''}" cx="${(fx - 1.4).toFixed(1)}" cy="${(fy + 8).toFixed(1)}" rx="1" ry="1.8" ${t}></ellipse>`;
        });
        const glow = '<defs><filter id="bulb-glow" x="-150%" y="-150%" width="400%" height="400%">' +
            '<feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
        return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMinYMid slice">${glow}<g><path class="lightrope" d="${d}"></path>${bulbs}</g></svg>`;
    }

    function addChristmasLights() {
        const addLights = () => {
            if (document.querySelector('.christmas-lights')) return;

            const lightsContainer = document.createElement('div');
            lightsContainer.className = 'christmas-lights';
            lightsContainer.setAttribute('aria-hidden', 'true');
            lightsContainer.innerHTML = buildLightsSvg(window.innerWidth);

            const themeToggle = document.getElementById('theme-toggle');
            if (themeToggle && themeToggle.nextSibling) {
                themeToggle.parentNode.insertBefore(lightsContainer, themeToggle.nextSibling);
            } else {
                document.body.insertBefore(lightsContainer, document.body.firstChild);
            }

            // Easter egg: click a bulb to switch it on steady (fixes the burned-out one too)
            lightsContainer.addEventListener('click', (event) => {
                const bulb = event.target.closest('.light');
                if (bulb) bulb.classList.toggle('is-on');
            });

            // Redraw to the container's real width so the string spans edge to edge
            let lastWidth = 0;
            const redraw = () => {
                const w = Math.round(lightsContainer.clientWidth);
                if (!w || w === lastWidth) return;
                lastWidth = w;
                lightsContainer.innerHTML = buildLightsSvg(w);
            };
            redraw();
            if ('ResizeObserver' in window) {
                new ResizeObserver(redraw).observe(lightsContainer);
            } else {
                window.addEventListener('resize', redraw);
            }
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', addLights);
        } else {
            addLights();
        }
    }

    function isNewYearSeason() {
        const urlParams = new URLSearchParams(window.location.search);
        const themeParam = urlParams.get('theme');
        if (themeParam) return themeParam === 'newyear';

        const now = new Date();
        const year = now.getFullYear();
        const startDate = new Date(year, 0, 1);
        const endDate = new Date(year, 0, 31);
        return now >= startDate && now <= endDate;
    }

    async function addDiscoBall() {
        const addBall = async () => {
            try {
                // three.js is ~155KB gzipped, so skip the ball when the visitor has Data Saver on
                if (navigator.connection && navigator.connection.saveData) return;
                if (document.querySelector('#discoBallCanvas')) return;

                // Served from the site (three.js r133, MIT), so no third-party request.
                // If it fails to load, the footer keeps its usual icon.
                const THREE = await import('/js/vendor/three-r133.min.js');

                const waitForFooter = () => {
                    return new Promise((resolve) => {
                        const checkFooter = () => {
                            const footerIcon = document.querySelector('.footer-icon');
                            if (footerIcon) {
                                resolve(footerIcon);
                            } else {
                                setTimeout(checkFooter, 100);
                            }
                        };
                        checkFooter();
                    });
                };

                const footerIcon = await waitForFooter();

                const canvasContainer = document.createElement('div');
                canvasContainer.id = 'discoBallContainer';
                canvasContainer.style.position = 'relative';
                canvasContainer.style.display = 'flex';
                canvasContainer.style.justifyContent = 'center';
                canvasContainer.style.alignItems = 'center';
                canvasContainer.setAttribute('aria-hidden', 'true');

                const isMobile = window.innerWidth <= 768;
                const canvasSize = isMobile ? 60 : 80;
                canvasContainer.style.width = canvasSize + 'px';
                canvasContainer.style.height = canvasSize + 'px';

                const canvas = document.createElement('canvas');
                canvas.id = 'discoBallCanvas';
                canvasContainer.appendChild(canvas);

                footerIcon.innerHTML = '';
                footerIcon.appendChild(canvasContainer);

                const renderer = new THREE.WebGLRenderer({
                    alpha: true,
                    antialias: true,
                    canvas: canvas
                });
                renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
                renderer.setSize(canvasSize, canvasSize);

                const scene = new THREE.Scene();
                const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
                camera.position.z = 2;

                // The CodePen matcap this used is gone (404), so paint one instead
                ((texture) => {
                    const discoBall = createDiscoBall(THREE, texture);
                    scene.add(discoBall);

                    let animationFrameId;
                    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

                    // A slight tilt so a still ball (reduced motion) still reads as a sphere of tiles
                    discoBall.rotation.set(0.35, 0.6, 0);

                    const animate = () => {
                        if (motionQuery.matches) {
                            renderer.render(scene, camera);
                            return;
                        }
                        animationFrameId = requestAnimationFrame(animate);
                        discoBall.rotation.y += 0.005;
                        discoBall.rotation.x += 0.002;
                        renderer.render(scene, camera);
                    };

                    motionQuery.addEventListener('change', (e) => {
                        if (e.matches) {
                            if (animationFrameId) cancelAnimationFrame(animationFrameId);
                        } else {
                            animate();
                        }
                    });

                    animate();
                })(createMatcapTexture(THREE));

                // A matcap is a picture of a lit sphere; each mirror tile samples it by
                // the way it faces, so bright spots read as glints as the ball turns
                function createMatcapTexture(THREE) {
                    const size = 256;
                    const paint = document.createElement('canvas');
                    paint.width = paint.height = size;
                    const ctx = paint.getContext('2d');

                    // Cool silver body: bright upper left falling off to deep steel
                    const body = ctx.createRadialGradient(size * 0.35, size * 0.3, size * 0.02, size * 0.5, size * 0.5, size * 0.5);
                    body.addColorStop(0, '#ffffff');
                    body.addColorStop(0.25, '#eef1f8');
                    body.addColorStop(0.55, '#aab1c4');
                    body.addColorStop(0.85, '#565c6e');
                    body.addColorStop(1, '#22252e');
                    ctx.fillStyle = body;
                    ctx.fillRect(0, 0, size, size);

                    // A few sparkles so tiles catch light at different angles
                    [[0.68, 0.32, 0.07], [0.3, 0.7, 0.05], [0.75, 0.72, 0.04]].forEach(([x, y, r]) => {
                        const glint = ctx.createRadialGradient(size * x, size * y, 0, size * x, size * y, size * r);
                        glint.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
                        glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
                        ctx.fillStyle = glint;
                        ctx.fillRect(0, 0, size, size);
                    });

                    const texture = new THREE.CanvasTexture(paint);
                    texture.encoding = THREE.sRGBEncoding;
                    return texture;
                }

                function createDiscoBall(THREE, texture) {
                    const dummy = new THREE.Object3D();
                    const mirrorMaterial = new THREE.MeshMatcapMaterial({ matcap: texture });

                    const geometryOriginal = new THREE.IcosahedronGeometry(0.5, 3);

                    // One mirror tile per distinct vertex. The geometry repeats shared
                    // corners, so drop duplicates; on a sphere the normal is the position.
                    const raw = geometryOriginal.attributes.position.array;
                    const seen = new Set();
                    const tiles = [];
                    for (let i = 0; i < raw.length; i += 3) {
                        const key = raw[i].toFixed(4) + ',' + raw[i + 1].toFixed(4) + ',' + raw[i + 2].toFixed(4);
                        if (seen.has(key)) continue;
                        seen.add(key);
                        tiles.push(raw[i], raw[i + 1], raw[i + 2]);
                    }

                    const mirrorSize = 0.11;
                    const mirrorGeometry = new THREE.PlaneGeometry(mirrorSize, mirrorSize);
                    const instancedMirrorMesh = new THREE.InstancedMesh(
                        mirrorGeometry,
                        mirrorMaterial,
                        tiles.length / 3
                    );

                    for (let i = 0; i < tiles.length; i += 3) {
                        // Face each tile straight out from the center
                        dummy.position.set(tiles[i], tiles[i + 1], tiles[i + 2]);
                        dummy.lookAt(tiles[i] * 2, tiles[i + 1] * 2, tiles[i + 2] * 2);
                        dummy.updateMatrix();
                        instancedMirrorMesh.setMatrixAt(i / 3, dummy.matrix);
                    }

                    const obj = new THREE.Group();
                    const ballInnerMaterial = new THREE.MeshBasicMaterial({ color: 0x1a1714 });
                    const innerMesh = new THREE.Mesh(geometryOriginal, ballInnerMaterial);
                    obj.add(innerMesh, instancedMirrorMesh);

                    return obj;
                }
            } catch (error) {
                console.error('Error creating disco ball:', error);
            }
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', addBall);
        } else {
            addBall();
        }
    }

    function isSpringSeason() {
        const urlParams = new URLSearchParams(window.location.search);
        const themeParam = urlParams.get('theme');
        if (themeParam) return themeParam === 'spring';

        const now = new Date();
        const year = now.getFullYear();
        const startDate = new Date(year, 2, 21);
        const endDate = new Date(year, 4, 31);
        return now >= startDate && now <= endDate;
    }

    function updateSpringGreeting() {
        const updateGreeting = () => {
            const greetingSpan = document.querySelector('h1 span[lang="no"]');
            if (greetingSpan) {
                greetingSpan.textContent = 'Bloom!';
                greetingSpan.setAttribute('lang', 'en');
            }

            const h1 = document.querySelector('h1');
            if (h1) {
                const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT, null, false);
                let node;
                while (node = walker.nextNode()) {
                    if (node.textContent.trim().startsWith(',')) {
                        node.textContent = node.textContent.replace(/^,\s*/, ' ');
                    }
                }
            }
        };

        // Lets the home page apply the greeting as soon as its heading is parsed
        window.applySeasonalGreeting = updateGreeting;

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', updateGreeting);
        } else {
            updateGreeting();
        }
    }

    function isSummerSeason() {
        const urlParams = new URLSearchParams(window.location.search);
        const themeParam = urlParams.get('theme');
        if (themeParam) return themeParam === 'summer';

        const now = new Date();
        const year = now.getFullYear();
        const startDate = new Date(year, 5, 1);
        const endDate = new Date(year, 7, 31);
        return now >= startDate && now <= endDate;
    }

    function updateSummerGreeting() {
        const updateGreeting = () => {
            const greetingSpan = document.querySelector('h1 span[lang="no"]');
            if (greetingSpan) {
                greetingSpan.textContent = 'Sunshine!';
                greetingSpan.setAttribute('lang', 'en');
            }

            const h1 = document.querySelector('h1');
            if (h1) {
                const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT, null, false);
                let node;
                while (node = walker.nextNode()) {
                    if (node.textContent.trim().startsWith(',')) {
                        node.textContent = node.textContent.replace(/^,\s*/, ' ');
                    }
                }
            }
        };

        // Lets the home page apply the greeting as soon as its heading is parsed
        window.applySeasonalGreeting = updateGreeting;

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', updateGreeting);
        } else {
            updateGreeting();
        }
    }

    if (isNewYearSeason()) {
        addDiscoBall();
        document.documentElement.dataset.newyear = 'true';
    } else if (isSpringSeason()) {
        document.documentElement.dataset.spring = 'true';
    } else if (isSummerSeason()) {
        document.documentElement.dataset.summer = 'true';
    } else if (isFallSeason()) {
        if (isHalloweenPeriod()) updateHalloweenGreeting();
        document.documentElement.dataset.fall = 'true';
        if (isHalloweenPeriod()) document.documentElement.dataset.halloween = 'true';
    } else if (isChristmasSeason()) {
        updateChristmasGreeting();
        addChristmasLights();
        document.documentElement.dataset.christmas = 'true';
    }
})();
