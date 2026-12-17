// UI Module - All DOM and UI-related code
// Handles menus, overlays, HUD updates, and button interactions

let gameStarted = false;
let isPaused = false;

// Track previous orientation for auto-pause
let previousOrientation = window.innerHeight > window.innerWidth ? 'portrait' : 'landscape';

// Track last dimensions for resize optimization
let lastWidth = window.innerWidth;
let lastHeight = window.innerHeight;

// Last updated values for change detection (optimization)
let lastHighScore = null;
let lastHealth = null;
let lastShieldState = null;
let lastShieldHits = null;
let lastDistMiles = null;
let lastMessage = '';

/** What the rest of the game can do to the screen: hearts, shield, menus. Ready after initUI(). */
export let uiControls = null;

/**
 * Initialize UI - Set up all DOM elements and event listeners
 * @param {Object} callbacks - Callbacks from game.js
 */
export function initUI(callbacks) {
    const {
        onStartRun,
        onPlayClick,
        onPauseClick,
        onMenuChange,
        getRunStats,
        onCheckpointSkip,
        onAbilityPurchase,
        onResize,
        getAnimationRunning
    } = callbacks;

    // DOM element references
    const scoreUI = document.getElementById('score-text');
    const highScoreUI = document.getElementById('high-score');
    const healthBarUI = document.getElementById('health-bar');
    const shieldBarUI = document.getElementById('shield-bar');
    const scoreBonusUI = document.getElementById('score-bonus');
    const centerMessageUI = document.getElementById('center-message');

    // Overlay elements
    const playOverlay = document.getElementById('play-overlay');
    const pauseButton = document.getElementById('pause-button');
    const playButton = document.getElementById('play-button');
    const howToPlayButton = document.getElementById('how-to-play-button');
    const instructionsOverlay = document.getElementById('instructions-overlay');
    const closeInstructionsX = document.getElementById('close-instructions-x');
    const checkpointOverlay = document.getElementById('checkpoint-overlay');
    const pauseOverlay = document.getElementById('pause-overlay');
    const pauseTitle = document.getElementById('pause-title');
    const pauseButtons = document.getElementById('pause-buttons');
    const pauseConfirm = document.getElementById('pause-confirm');
    const pauseQuestion = document.getElementById('pause-question');
    const confirmKeep = document.getElementById('confirm-keep');
    const confirmEnd = document.getElementById('confirm-end');
    const resumeButton = document.getElementById('resume-button');
    const pauseRetryButton = document.getElementById('pause-retry-button');
    const pauseQuitButton = document.getElementById('pause-quit-button');

    // Play button functionality
    playButton.addEventListener('click', (e) => {
        e.stopPropagation();

        // Reset pause state (in case we quit from a paused game)
        isPaused = false;

        // If starting fresh (after quit or initial load), reset the game
        if (!gameStarted) {
            onStartRun();
        }

        gameStarted = true;
        playOverlay.classList.add('hidden');
        pauseButton.style.display = 'block';
        // How to Play is only accessible from start screen
        onPlayClick();
    });

    // How to play button (from start screen)
    howToPlayButton.addEventListener('click', (e) => {
        e.stopPropagation();
        playOverlay.classList.add('hidden');
        instructionsOverlay.classList.add('active');
    });

    // Close instructions (only opened from the start screen)
    function closeInstructions() {
        instructionsOverlay.classList.remove('active');
        playOverlay.classList.remove('hidden');
    }
    closeInstructionsX.addEventListener('click', closeInstructions);

    // Pause and game over share a screen. Game over has no "Keep flying".
    let runIsOver = false;
    function showRunMenu(isGameOver) {
        const { distance, score, best, lives, toCheckpoint } = getRunStats();
        runIsOver = isGameOver;
        pauseTitle.textContent = isGameOver ? 'Game over' : 'Paused';
        document.getElementById('stat-distance').textContent = `${distance} mi`;
        document.getElementById('stat-best').textContent = `${best} mi`;
        document.getElementById('stat-score').textContent = score;
        document.getElementById('stat-lives').textContent = lives;
        document.getElementById('stat-lives-row').hidden = isGameOver;
        document.getElementById('stat-checkpoint').textContent = `${toCheckpoint} mi`;
        resumeButton.style.display = isGameOver ? 'none' : '';
        pauseRetryButton.textContent = isGameOver ? 'Fly again' : 'New run';
        pauseRetryButton.classList.toggle('primary', isGameOver);
        hideConfirm();
        pauseOverlay.classList.add('active');
    }

    function pauseGame() {
        if (!gameStarted || isPaused || !getAnimationRunning() || checkpointOverlay.classList.contains('active')) return;
        isPaused = true;
        onPauseClick(true);
        showRunMenu(false);
    }
    pauseButton.addEventListener('click', pauseGame);

    // Pause when you switch apps, take a call or change tabs
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) pauseGame();
    });

    resumeButton.addEventListener('click', () => {
        isPaused = false;
        pauseOverlay.classList.remove('active');
        onPauseClick(false);
    });

    function startNewRun() {
        pauseOverlay.classList.remove('active');
        isPaused = false;
        onPauseClick(false);
        // Start new run without going to menu (this handles animation restart)
        onStartRun();
    }

    function quitToStart() {
        pauseOverlay.classList.remove('active');
        playOverlay.classList.remove('hidden');
        gameStarted = false;
        isPaused = true; // Keep paused so game stays frozen in background
        pauseButton.style.display = 'none';
        onPauseClick(true);
    }

    // Ask first when a run is about to be lost. The safe choice is on top and has
    // focus. "End run" ignores taps for half a second, so a double tap can't hit it.
    let confirmAction = null;
    let confirmReadyAt = 0;
    let confirmOpener = null;
    function hideConfirm() {
        pauseConfirm.hidden = true;
        pauseButtons.hidden = false;
        confirmAction = null;
    }
    function askFirst(opener, action) {
        const { distance } = getRunStats();
        if (runIsOver || distance < 1) {
            action();
            return;
        }
        confirmOpener = opener;
        confirmAction = action;
        confirmReadyAt = Date.now() + 500;
        pauseQuestion.textContent = `End this run at ${distance} ${distance === 1 ? 'mile' : 'miles'}?`;
        pauseButtons.hidden = true;
        pauseConfirm.hidden = false;
        confirmKeep.focus();
    }
    function keepRun() {
        hideConfirm();
        confirmOpener.focus();
    }
    confirmKeep.addEventListener('click', () => {
        hideConfirm();
        resumeButton.click();
    });
    confirmEnd.addEventListener('click', () => {
        if (Date.now() < confirmReadyAt || !confirmAction) return;
        const action = confirmAction;
        hideConfirm();
        action();
    });
    pauseRetryButton.addEventListener('click', () => askFirst(pauseRetryButton, startNewRun));
    pauseQuitButton.addEventListener('click', () => askFirst(pauseQuitButton, quitToStart));

    // Only the menu on top can be reached by keyboard or screen reader, and opening
    // a menu moves focus into it. Front to back:
    const hasClass = name => el => el.classList.contains(name);
    const menus = [
        { el: document.getElementById('settings-overlay'), isOpen: el => !el.hidden, focus: () => null }, // game.js sets focus
        { el: instructionsOverlay, isOpen: hasClass('active'), focus: () => closeInstructionsX },
        { el: pauseOverlay, isOpen: hasClass('active'), focus: () => runIsOver ? pauseRetryButton : resumeButton },
        { el: checkpointOverlay, isOpen: hasClass('active'), focus: () => checkpointOverlay.querySelector('button:not(:disabled)') },
        { el: playOverlay, isOpen: el => !el.classList.contains('hidden'), focus: () => playButton }
    ];
    const hud = document.getElementById('hud');
    let topMenu = menus[4];
    let menuReadyAt = 0;
    function syncMenus() {
        const top = menus.find(m => m.isOpen(m.el)) || null;
        menus.forEach(m => { m.el.inert = m !== top; });
        hud.inert = !!top;
        document.body.classList.toggle('on-start-screen', !!top && top.el === playOverlay);
        if (top === topMenu) return;
        const cameFrom = topMenu;
        topMenu = top;
        menuReadyAt = Date.now() + 400;
        onMenuChange(top && top.el.id);
        if (top && cameFrom !== menus[0]) { // Settings puts focus back itself
            const target = cameFrom === menus[1] ? howToPlayButton : top.focus();
            if (target) target.focus();
        }
    }
    const menuWatcher = new MutationObserver(syncMenus);
    menus.forEach(m => menuWatcher.observe(m.el, { attributes: true, attributeFilter: ['class', 'hidden'] }));
    syncMenus();

    // Checkpoints and game over can pop up mid-tap. Ignore taps for a moment so a
    // steering finger doesn't buy an upgrade or skip the screen.
    [checkpointOverlay, pauseOverlay].forEach(el => el.addEventListener('click', e => {
        const isSurprise = el === checkpointOverlay || runIsOver;
        if (isSurprise && Date.now() < menuReadyAt) {
            e.stopPropagation();
            e.preventDefault();
        }
    }, true));

    // Escape steps back out of How to play and the "End this run?" question
    window.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !topMenu) return;
        if (topMenu.el === instructionsOverlay) {
            closeInstructions();
            e.stopImmediatePropagation();
        } else if (topMenu.el === pauseOverlay && (runIsOver || !pauseConfirm.hidden)) {
            if (!runIsOver) keepRun();
            e.stopImmediatePropagation();
        }
    }, true);

    // Skip checkpoint button
    document.getElementById('skip-checkpoint').addEventListener('click', () => {
        closeCheckpointUI(onCheckpointSkip);
    });

    // Fullscreen functionality (desktop only)
    const fullscreenHintStart = document.getElementById('fullscreen-hint');
    const gameContainer = document.getElementById('game-container');
    let isFullscreen = false;

    // Check if Fullscreen API is supported
    const fullscreenSupported = document.fullscreenEnabled ||
                                document.webkitFullscreenEnabled ||
                                document.mozFullScreenEnabled ||
                                document.msFullscreenEnabled;

    // Show fullscreen hints on desktop if supported
    if (fullscreenSupported && window.innerWidth >= 768) {
        fullscreenHintStart.style.display = 'block';
    }

    function toggleFullscreen() {
        const elem = gameContainer;

        if (!isFullscreen) {
            // Enter fullscreen
            if (elem.requestFullscreen) {
                elem.requestFullscreen();
            } else if (elem.webkitRequestFullscreen) {
                elem.webkitRequestFullscreen();
            } else if (elem.mozRequestFullScreen) {
                elem.mozRequestFullScreen();
            } else if (elem.msRequestFullscreen) {
                elem.msRequestFullscreen();
            }
            isFullscreen = true;
            showFeedbackMessage('Full screen on');
        } else {
            // Exit fullscreen
            if (document.exitFullscreen) {
                document.exitFullscreen();
            } else if (document.webkitExitFullscreen) {
                document.webkitExitFullscreen();
            } else if (document.mozCancelFullScreen) {
                document.mozCancelFullScreen();
            } else if (document.msExitFullscreen) {
                document.msExitFullscreen();
            }
            isFullscreen = false;
            showFeedbackMessage('Full screen off');
        }

        // Trigger resize logic after toggle
        setTimeout(() => {
            onResize(window.innerHeight > window.innerWidth, window.innerWidth < 768);
        }, 100);
    }

    // Listen for fullscreen change events (to sync state if user exits with ESC)
    document.addEventListener('fullscreenchange', () => {
        isFullscreen = !!document.fullscreenElement;
        // Trigger resize to apply full screen optimizations
        setTimeout(() => {
            onResize(window.innerHeight > window.innerWidth, window.innerWidth < 768);
        }, 100);
    });
    document.addEventListener('webkitfullscreenchange', () => {
        isFullscreen = !!document.webkitFullscreenElement;
        setTimeout(() => {
            onResize(window.innerHeight > window.innerWidth, window.innerWidth < 768);
        }, 100);
    });
    document.addEventListener('mozfullscreenchange', () => {
        isFullscreen = !!document.mozFullScreenElement;
        setTimeout(() => {
            onResize(window.innerHeight > window.innerWidth, window.innerWidth < 768);
        }, 100);
    });
    document.addEventListener('msfullscreenchange', () => {
        isFullscreen = !!document.msFullscreenElement;
        setTimeout(() => {
            onResize(window.innerHeight > window.innerWidth, window.innerWidth < 768);
        }, 100);
    });

    // Show brief feedback message
    function showFeedbackMessage(message) {
        centerMessageUI.innerText = message;
        centerMessageUI.style.opacity = '1';
        setTimeout(() => {
            centerMessageUI.style.opacity = '0';
        }, 1000);
    }

    // Resize handler with dimension change detection
    window.addEventListener('resize', () => {
        const currentWidth = window.innerWidth;
        const currentHeight = window.innerHeight;

        // Skip if dimensions haven't actually changed
        if (currentWidth === lastWidth && currentHeight === lastHeight) {
            return;
        }

        lastWidth = currentWidth;
        lastHeight = currentHeight;

        const isPortraitNow = currentHeight > currentWidth;
        const isMobileNow = currentWidth < 768;
        const currentOrientation = isPortraitNow ? 'portrait' : 'landscape';

        // Auto-pause on orientation change (mobile only)
        if (isMobileNow && currentOrientation !== previousOrientation) pauseGame();
        previousOrientation = currentOrientation;

        onResize(isPortraitNow, isMobileNow);
    });

    uiControls = {
        updateHealthBar: (currentHealth, maxHealth) => {
            // Only update if changed
            if (lastHealth === currentHealth) return;
            lastHealth = currentHealth;

            const hearts = [];
            for (let i = 0; i < maxHealth; i++) {
                if (i < currentHealth) {
                    hearts.push('♥');
                } else {
                    hearts.push('♡');
                }
            }
            healthBarUI.innerText = hearts.join(' ');
            healthBarUI.setAttribute('aria-label', `${currentHealth} of ${maxHealth} hearts`);
        },

        updateShieldBar: (shieldActive, shieldHits) => {
            // Only update if changed
            if (lastShieldState === shieldActive && lastShieldHits === shieldHits) return;
            lastShieldState = shieldActive;
            lastShieldHits = shieldHits;

            if (!shieldActive) {
                shieldBarUI.hidden = true;
            } else {
                const hitsLeft = 2 - shieldHits;
                shieldBarUI.hidden = false;
                shieldBarUI.innerText = `Shield ${hitsLeft}`;
            }
        },

        showCheckpointUI: (state, abilities) => {
            showCheckpointUI(state, abilities, onAbilityPurchase);
        },

        closeCheckpointUI: () => {
            closeCheckpointUI();
        },

        showGameOver: () => showRunMenu(true),

        toggleFullscreen: () => {
            if (fullscreenSupported) {
                toggleFullscreen();
            }
        },

        getGameState: () => ({
            gameStarted,
            isPaused
        }),

        elements: {
            scoreUI,
            highScoreUI,
            scoreBonusUI,
            centerMessageUI,
            pauseButton
        }
    };
}

/**
 * Update UI elements based on game state (throttled)
 * Call this on value changes or at ~10fps
 * @param {Object} state - Current game state
 */
export function updateUI(state) {
    const {
        highScore,
        distMiles,
        crashMessage,
        crashMessageTimer,
        levelUpMessage,
        levelUpMessageTimer,
        bonusFadeTimer,
        elements
    } = state;

    // Update high score (only if changed)
    if (lastHighScore !== highScore) {
        lastHighScore = highScore;
        elements.highScoreUI.innerText = `BEST: ${highScore}mi`;
    }

    // Update miles (only if changed)
    if (lastDistMiles !== distMiles) {
        lastDistMiles = distMiles;
        elements.scoreUI.innerText = `${distMiles} mi`;
    }

    // Update center message
    const message = crashMessageTimer > 0 ? crashMessage : levelUpMessageTimer > 0 ? levelUpMessage : '';
    if (message !== lastMessage) {
        lastMessage = message;
        if (message) {
            elements.centerMessageUI.innerText = message;
            document.getElementById('game-status').textContent = message;
        }
        elements.centerMessageUI.style.opacity = message ? '1' : '0';
    }

    // Update bonus fade
    if (bonusFadeTimer === 0) {
        elements.scoreBonusUI.style.opacity = '0';
    }
}

/**
 * Show checkpoint UI overlay
 * @param {Object} state - Game state at checkpoint
 * @param {Object} abilities - Available abilities
 * @param {Function} onPurchase - Callback when ability is purchased
 */
function showCheckpointUI(state, abilities, onPurchase) {
    const {
        score,
        isFirstCheckpoint
    } = state;

    const checkpointOverlay = document.getElementById('checkpoint-overlay');
    const checkpointTitle = document.getElementById('checkpoint-title');
    const checkpointSubtitle = document.getElementById('checkpoint-subtitle');
    const abilitiesContainer = document.getElementById('abilities-container');

    checkpointTitle.innerText = 'Checkpoint';
    checkpointSubtitle.innerText = isFirstCheckpoint
        ? 'Hearts refilled. Your first upgrade is free.'
        : `Hearts refilled. You have ${score} points to spend.`;

    abilitiesContainer.innerHTML = '';

    // First checkpoint: Always show Plane Color (free)
    // Subsequent checkpoints: Show 2 random abilities
    let selectedAbilities;
    if (isFirstCheckpoint) {
        selectedAbilities = ['randomColor'];
    } else {
        const abilityKeys = Object.keys(abilities);
        const shuffled = abilityKeys.sort(() => 0.5 - Math.random());
        selectedAbilities = shuffled.slice(0, 2);
    }

    // Check if player can afford at least one ability
    const canAffordAny = isFirstCheckpoint || selectedAbilities.some(key => {
        const isCosmetic = key === 'randomColor' || key === 'changeShape';
        return (isCosmetic || !abilities[key].owned) && score >= abilities[key].cost;
    });

    if (!canAffordAny && selectedAbilities.every(key => {
        const isCosmetic = key === 'randomColor' || key === 'changeShape';
        return abilities[key].owned && !isCosmetic;
    })) {
        // All non-cosmetic abilities owned and can't afford cosmetics
        return;
    }

    // Create ability cards
    selectedAbilities.forEach(key => {
        const ability = abilities[key];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'ability-card';

        const isCosmetic = key === 'randomColor' || key === 'changeShape';
        const canAfford = isFirstCheckpoint ? !ability.owned : (score >= ability.cost && (isCosmetic || !ability.owned));

        const owned = ability.owned && !isCosmetic;
        card.disabled = !canAfford || owned;
        const costText = owned ? 'You have this one'
            : isFirstCheckpoint ? 'Free'
            : canAfford ? `${ability.cost} points`
            : `${ability.cost} points. You need ${ability.cost - score} more`;

        card.innerHTML = `
            <span class="ability-name">${ability.name}</span>
            <span class="ability-description">${ability.description}</span>
            <span class="ability-cost">${costText}</span>
        `;

        if (canAfford) {
            card.addEventListener('click', () => onPurchase(key));
        }

        abilitiesContainer.appendChild(card);
    });

    checkpointOverlay.classList.add('active');
}

/**
 * Close checkpoint UI
 * @param {Function} onClose - Optional callback when closed
 */
function closeCheckpointUI(onClose) {
    const checkpointOverlay = document.getElementById('checkpoint-overlay');
    checkpointOverlay.classList.remove('active');
    if (onClose) {
        onClose();
    }
}
