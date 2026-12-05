/**
 * Erik's signature draws itself: once when it scrolls into view, and again
 * each time it's hovered or tapped. The strokes and their timing live in the SVG's
 * #sig-ink mask; the CSS is in about/styles.css. Nothing happens with
 * reduced motion, so the signature simply shows.
 */
(function () {
    'use strict';

    var sig = document.querySelector('svg.signature');
    if (!sig || !sig.querySelector('#sig-ink')) return;
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var strokes = sig.querySelectorAll('#sig-ink path');
    var last = strokes[strokes.length - 1];

    function draw() {
        sig.classList.remove('is-drawing');
        void sig.getBoundingClientRect(); // restart the animation
        sig.classList.remove('is-waiting');
        sig.classList.add('is-drawing');
    }

    // Done: drop the mask so the full traced ink shows, edges and all
    last.addEventListener('animationend', function () {
        sig.classList.remove('is-drawing');
    });

    // Hidden until it's on screen, so the first draw is seen
    sig.classList.add('is-waiting');
    var seen = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) {
            seen.disconnect();
            draw();
        }
    }, { rootMargin: '0px 0px -15% 0px', threshold: 1 });
    seen.observe(sig);

    function replay() {
        if (!sig.classList.contains('is-waiting') && !sig.classList.contains('is-drawing')) draw();
    }

    // Hover on desktop; a tap on phones, where hover doesn't repeat
    sig.addEventListener('mouseenter', replay);
    sig.addEventListener('click', replay);
})();
