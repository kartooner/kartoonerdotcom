// The site's shared script: a theme fallback, image fade-ins and the Konami code.
// Plain and readable on purpose; it's small enough that minifying saves little.
(function () {
  "use strict";

  // Theme management - the inline script in each page's <head> applies this
  // before first paint; this keeps pages without it working
  const htmlElement = document.documentElement;
  // Check for saved preference first, then system preference, then default to dark
  let savedTheme = null;
  try {
    savedTheme = localStorage.getItem("theme");
  } catch (e) {}
  if (!savedTheme) {
    // Detect system preference
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    savedTheme = prefersDark ? "dark" : "light";
  }
  htmlElement.setAttribute("data-theme", savedTheme);

  // Enhanced Progressive Image Loader
  // Shows a skeleton while each image loads, then fades it in. WebP comes from
  // <picture> markup (scripts/build-images.js), so there's no probing for .webp
  // files and every image downloads once.
  class EnhancedProgressiveImageLoader {
    constructor() {
      this.selector =
        'img[src*=".jpg"], img[src*=".jpeg"], img[src*=".png"], img[src*=".JPG"]';
      this.addSkeletonStyles();
      this.init();
    }

    addSkeletonStyles() {
      if (document.querySelector("#enhanced-progressive-styles")) return;

      const style = document.createElement("style");
      style.id = "enhanced-progressive-styles";
      style.textContent = `
            .image-skeleton {
                position: relative;
                overflow: hidden;
                background: linear-gradient(90deg, var(--skeleton-bg, #f0f0f0) 25%, var(--skeleton-shimmer, #e0e0e0) 50%, var(--skeleton-bg, #f0f0f0) 75%);
                background-size: 200% 100%;
                animation: skeleton-shimmer 1.5s infinite;
                border-radius: 4px;
            }

            [data-theme="dark"] .image-skeleton {
                --skeleton-bg: rgba(255,255,255,0.1);
                --skeleton-shimmer: rgba(255,255,255,0.15);
            }

            @keyframes skeleton-shimmer {
                0% { background-position: -200% 0; }
                100% { background-position: 200% 0; }
            }

            .progressive-img {
                transition: opacity 0.3s ease;
                opacity: 0;
            }

            .progressive-img.loaded {
                opacity: 1;
            }

            .progressive-img.error {
                opacity: 1;
                filter: grayscale(1) brightness(0.8);
            }
        `;
      document.head.appendChild(style);
    }

    enhanceImage(img) {
      // Opt out with data-no-progressive (e.g. the About avatar, which has its own frame)
      if (img.hasAttribute("data-no-progressive")) return;
      if (!img.getAttribute("src") || img.classList.contains("progressive-img"))
        return;

      // Wrap the whole <picture> so its <source> stays with the image
      const picture =
        img.parentElement && img.parentElement.tagName === "PICTURE"
          ? img.parentElement
          : null;
      const target = picture || img;

      const wrapper = document.createElement("div");
      wrapper.style.position = "relative";
      wrapper.style.display = "inline-block";
      wrapper.style.width = img.style.width || "100%";
      wrapper.style.height = "auto";

      const skeleton = document.createElement("div");
      skeleton.className = "image-skeleton";
      skeleton.style.position = "absolute";
      skeleton.style.top = "0";
      skeleton.style.left = "0";
      skeleton.style.width = "100%";
      skeleton.style.height = "100%";
      skeleton.style.zIndex = "1";
      skeleton.style.pointerEvents = "none";

      target.parentNode.insertBefore(wrapper, target);
      wrapper.appendChild(target);
      wrapper.appendChild(skeleton);

      const removeSkeleton = (delay) =>
        setTimeout(() => {
          if (skeleton.parentNode) skeleton.remove();
        }, delay);

      const onLoad = () => {
        img.classList.add("loaded");
        removeSkeleton(300);
      };

      const onError = () => {
        // The WebP failed (e.g. not generated yet): drop it and fall back to the original
        if (picture && picture.querySelector("source")) {
          picture
            .querySelectorAll("source")
            .forEach((source) => source.remove());
          img.src = img.getAttribute("src");
          return;
        }

        img.classList.add("error");
        skeleton.style.background =
          "repeating-linear-gradient(45deg, rgba(255,0,0,0.1), rgba(255,0,0,0.1) 10px, transparent 10px, transparent 20px)";
        skeleton.style.animation = "none";
        removeSkeleton(1000);
      };

      // Already-loaded images (cached, or the eager cover) skip the fade
      if (img.complete && img.naturalWidth) {
        img.classList.add("progressive-img", "loaded");
        onLoad();
        return;
      }

      img.classList.add("progressive-img");
      img.addEventListener("load", onLoad);
      img.addEventListener("error", onError);
      if (img.complete) onError();
    }

    enhanceExistingImages() {
      const progressiveImages = document.querySelectorAll(
        "img[data-progressive]",
      );
      const allImages = document.querySelectorAll(this.selector);
      const imagesToProcess = new Set([...progressiveImages, ...allImages]);

      for (const img of imagesToProcess) {
        img.removeAttribute("data-progressive");

        // Skip small images (icons, sprites)
        if (img.width && img.width < 100 && img.height && img.height < 100) {
          continue;
        }

        if (
          !img.hasAttribute("loading") &&
          "loading" in HTMLImageElement.prototype
        ) {
          img.loading = "lazy";
        }

        this.enhanceImage(img);
      }
    }

    init() {
      if (!window.MutationObserver) return;

      const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType !== 1 || !node.querySelectorAll) return;
            node
              .querySelectorAll(this.selector)
              .forEach((img) => this.enhanceImage(img));
          });
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  // Konami Code Easter Egg
  function initKonamiCode() {
    const konamiCode = [
      "ArrowUp",
      "ArrowUp",
      "ArrowDown",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ArrowLeft",
      "ArrowRight",
      "KeyB",
      "KeyA",
    ];
    let userInput = [];
    let konamiModeActive = false;
    let lastKeyTime = 0;
    const MAX_KEY_DELAY = 3000; // 3 seconds between keypresses

    // sessionStorage throws when storage is blocked; the easter egg just won't persist then
    const session = {
      get(key) {
        try {
          return sessionStorage.getItem(key);
        } catch (e) {
          return null;
        }
      },
      set(key, value) {
        try {
          sessionStorage.setItem(key, value);
        } catch (e) {}
      },
      remove(key) {
        try {
          sessionStorage.removeItem(key);
        } catch (e) {}
      },
    };

    function enablePixelFont() {
      if (konamiModeActive) return;

      konamiModeActive = true;
      console.log("🎮 Konami Code activated! Switching to pixel font...");

      // Enable the Pixelify Sans font link
      const pixelifyLink = document.getElementById("pixelify-font");
      if (pixelifyLink) {
        pixelifyLink.disabled = false;
      }

      // Add CSS to override all fonts with Pixelify Sans
      const konamiStyle = document.createElement("style");
      konamiStyle.id = "konami-pixel-style";
      konamiStyle.innerHTML = `
            *, *::before, *::after {
                font-family: "Pixelify Sans", monospace !important;
            }

            /* Ensure headings still use pixel font but maintain hierarchy */
            h1, h2, h3, h4, h5, h6 {
                font-family: "Pixelify Sans", monospace !important;
                font-weight: 700 !important;
            }

            /* Maintain readability */
            body {
                font-family: "Pixelify Sans", monospace !important;
                font-weight: 400 !important;
            }
        `;
      document.head.appendChild(konamiStyle);

      // Store the state in sessionStorage to persist across navigation but reset on full reload
      session.set("konamiActive", "true");

      // Visual feedback
      document.body.style.transition = "font-family 0.3s ease";

      // Fun console message
      console.log(
        "🕹️ Welcome to retro mode! Reload the page to return to normal fonts.",
      );
    }

    function restorePixelFontOnPageLoad() {
      // Check if Konami mode should be active
      const konamiState = session.get("konamiActive");

      if (konamiState === "true") {
        // Check if this is a page refresh vs navigation
        const navigation = performance.getEntriesByType("navigation")[0];

        if (navigation && navigation.type === "reload") {
          // This is a page refresh - clear the state and don't activate
          session.remove("konamiActive");
          console.log("🕹️ Page refreshed - Konami mode reset");
          return;
        }

        // This is navigation between pages - restore the pixel font
        enablePixelFont();
        console.log("🎮 Konami mode restored on page navigation");
      }
    }

    function handleKeyPress(event) {
      // Only track actual key presses, not other events
      if (!event.code) return;

      const currentTime = Date.now();

      // Check if too much time has passed since the last key
      if (lastKeyTime > 0 && currentTime - lastKeyTime > MAX_KEY_DELAY) {
        // Reset the sequence if user paused too long
        userInput = [];
        console.log("🎮 Konami sequence reset due to timeout");
      }

      // Only accept keys that are part of the konami code to prevent noise
      const validKeys = [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "KeyB",
        "KeyA",
      ];
      if (!validKeys.includes(event.code)) {
        return;
      }

      userInput.push(event.code);
      lastKeyTime = currentTime;

      // Keep only the last 10 key presses
      if (userInput.length > konamiCode.length) {
        userInput.shift();
      }

      // Give user feedback on progress (optional - can be removed if too noisy)
      if (userInput.length > 0 && userInput.length < konamiCode.length) {
        const isCorrectSoFar = userInput.every(
          (key, index) => key === konamiCode[index],
        );
        if (!isCorrectSoFar) {
          // Reset if sequence is wrong
          userInput = [event.code];
          console.log("🎮 Wrong sequence, starting over...");
        } else {
          console.log(
            `🎮 Konami progress: ${userInput.length}/${konamiCode.length}`,
          );
        }
      }

      // Check if the sequence matches
      if (userInput.length === konamiCode.length) {
        const isMatch = userInput.every(
          (key, index) => key === konamiCode[index],
        );
        if (isMatch) {
          enablePixelFont();
          userInput = []; // Reset the sequence
          lastKeyTime = 0;
        }
      }
    }

    // Initialize mobile support
    function initMobileKonami() {
      // Look for text input areas where users might type the konami code
      const textInputs = document.querySelectorAll(
        'input[type="text"], input[type="email"], textarea',
      );

      textInputs.forEach((input) => {
        input.addEventListener("input", function () {
          const value = this.value.toLowerCase();
          // Check for various text representations of the Konami code
          const konamiTexts = [
            "upupdowndownleftrightleftrightba",
            "up up down down left right left right b a",
            "konami",
            "↑↑↓↓←→←→ba",
          ];

          if (konamiTexts.some((text) => value.includes(text))) {
            enablePixelFont();
            // Clear the input to be sneaky about it
            setTimeout(() => {
              this.value = this.value.replace(
                /upupdowndownleftrightleftrightba|up up down down left right left right b a|konami|↑↑↓↓←→←→ba/gi,
                "",
              );
            }, 100);
          }
        });
      });
    }

    // Touch-friendly mobile detection for any element
    function initTouchKonami() {
      let touchSequence = [];
      const maxTouchPoints = 10;

      // Simplified touch sequence: tap corners in order (top-left, top-right, bottom-left, bottom-right, center)
      document.addEventListener(
        "touchstart",
        function (e) {
          if (konamiModeActive) return;

          const touch = e.touches[0];
          const windowWidth = window.innerWidth;
          const windowHeight = window.innerHeight;

          let position = "";

          // Determine touch position
          if (touch.clientY < windowHeight / 3) {
            if (touch.clientX < windowWidth / 2)
              position = "tl"; // top-left
            else position = "tr"; // top-right
          } else if (touch.clientY > (windowHeight * 2) / 3) {
            if (touch.clientX < windowWidth / 2)
              position = "bl"; // bottom-left
            else position = "br"; // bottom-right
          } else {
            if (
              touch.clientX > windowWidth / 3 &&
              touch.clientX < (windowWidth * 2) / 3
            ) {
              position = "c"; // center
            }
          }

          if (position) {
            touchSequence.push(position);
            if (touchSequence.length > 5) touchSequence.shift();

            // Check for pattern: tl, tr, bl, br, c (simple mobile konami)
            if (
              touchSequence.length === 5 &&
              touchSequence[0] === "tl" &&
              touchSequence[1] === "tr" &&
              touchSequence[2] === "bl" &&
              touchSequence[3] === "br" &&
              touchSequence[4] === "c"
            ) {
              enablePixelFont();
              touchSequence = [];
            }
          }
        },
        { passive: true },
      );
    }

    // Listen for keydown events (desktop)
    document.addEventListener("keydown", handleKeyPress);

    // Initialize mobile support
    initMobileKonami();
    initTouchKonami();

    // Check on page load if Konami mode should be restored
    restorePixelFontOnPageLoad();

    console.log("🎮 Konami Code listener initialized.");
    console.log("Desktop: Try ↑↑↓↓←→←→BA");
    console.log(
      'Mobile: Type "konami" in any text field, or tap corners: top-left → top-right → bottom-left → bottom-right → center',
    );
  }

  // Main initialization function
  function initializeApp() {
    new EnhancedProgressiveImageLoader().enhanceExistingImages();
    initKonamiCode();
  }

  // Initialize everything when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeApp);
  } else {
    initializeApp();
  }
})();
