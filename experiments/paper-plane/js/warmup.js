// Gets the slow graphics work done behind the menu, so nothing stutters the first time it
// shows up in flight. Then the background fades in (see .scene-ready in menus.css).
import { scene, camera, renderer } from './scene.js';

/** Draws everything once, hidden things too, then shows the start screen's background. */
export function warmUp() {
    const changed = [];
    scene.traverse(object => {
        if (object.visible && !object.frustumCulled) return;
        changed.push([object, object.visible, object.frustumCulled]);
        object.visible = true;
        object.frustumCulled = false;
    });
    renderer.render(scene, camera);
    changed.forEach(([object, visible, frustumCulled]) => Object.assign(object, { visible, frustumCulled }));
    renderer.render(scene, camera);

    document.body.classList.add('scene-ready');
    const { button, label } = window.earlyTap || {};
    if (!button) return;
    if (button.textContent === 'Loading') button.textContent = label;
    button.click();
}
