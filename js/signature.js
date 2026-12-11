/**
 * For fun: my signature draws itself, once when it scrolls into view, and again
 * each time it's hovered or tapped. The strokes and their timing live in the SVG's
 * #sig-ink mask; the CSS is in about/styles.css (and inline on the Plooka
 * feedback page, which keeps its own styles). Nothing happens with
 * reduced motion, so the signature simply shows.
 */
(function () {
    'use strict';

    // The signature is whichever SVG holds the #sig-ink stroke mask
    // (/about, the Plooka feedback page, /style, the operating manual)
    var mask = document.getElementById('sig-ink');
    var sig = mask && mask.closest('svg');
    if (!sig) return;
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
    function start() {
        if (!sig.classList.contains('is-waiting')) return;
        seen.disconnect();
        window.removeEventListener('scroll', atEnd);
        draw();
    }

    var seen = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) start();
    }, { rootMargin: '0px 0px -15% 0px', threshold: 1 });
    seen.observe(sig);

    // A signature at the very end of a page (the operating manual) can't
    // scroll up past that bottom 15%, so it would never draw. Once the page
    // can't scroll any further and it's fully in view, draw it anyway.
    function atEnd() {
        var box = sig.getBoundingClientRect();
        var bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        if (bottom && box.top >= 0 && box.bottom <= window.innerHeight) start();
    }
    window.addEventListener('scroll', atEnd, { passive: true });
    atEnd();

    function replay() {
        if (!sig.classList.contains('is-waiting') && !sig.classList.contains('is-drawing')) draw();
    }

    // Hover on desktop; a tap on phones, where hover doesn't repeat
    sig.addEventListener('mouseenter', replay);
    sig.addEventListener('click', replay);
})();
