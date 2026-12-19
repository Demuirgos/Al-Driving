// Plays the lesson dioramas. One WebGL canvas is shared by the whole page: it moves to the scene that is most in view,
// while the others show their picture (rendered from the same scenes by tools/render-illustrations.mjs).

import { THREE, Stage, setSignArt, clamp, smooth } from './stage.js';
import { SCENES } from './index.js';

const FOV = 26, VIEWS = ['orbit', 'follow', 'top'];
const mounts = new Map();          // element -> mount
let R = null;                      // renderer, canvas and environment, made when first needed
let active = null, raf = 0, last = 0, watcher = null, closing = 0;

// ---------------------------------------------------------------- renderer

function renderer() {
    if (R) return R;
    const canvas = document.createElement('canvas');
    const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    // A soft studio sky for reflections on paint and glass.
    const sky = new THREE.Scene(), dome = new THREE.SphereGeometry(10, 24, 16), col = [], p = dome.attributes.position;
    const low = new THREE.Color('#b59c78'), mid = new THREE.Color('#e9eef0'), top = new THREE.Color('#6fa3d8'), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) / 10; c.copy(mid).lerp(u < 0 ? low : top, smooth(Math.abs(u) * 1.6)); col.push(c.r, c.g, c.b); }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    sky.add(new THREE.Mesh(dome, m));
    const pmrem = new THREE.PMREMGenerator(gl), target = pmrem.fromScene(sky, 0.02, 0.1, 50);
    pmrem.dispose(); dome.dispose(); m.dispose();
    R = { canvas, gl, target, env: target.texture, camera: new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 400) };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); close(); });
    return R;
}

function close() {
    cancelAnimationFrame(raf); raf = 0;
    if (active) leave(active);
    if (!R) return;
    R.target.dispose(); R.gl.dispose(); R.gl.forceContextLoss();
    R.canvas.remove(); R = null;
}

/** The stage of a scene. learner: the licence category, which sets the vehicle the learner drives. */
function stage(id, learner = 'B') {
    const [options, make] = SCENES[id];
    const st = new Stage({ ...options, learner });
    make(st);
    return st;
}
const build = (id, learner) => stage(id, learner).finish(renderer().env);

// ---------------------------------------------------------------- camera

const eye = new THREE.Vector3(), look = new THREE.Vector3();

/** Frames the whole slab from a direction (azimuth from the south, elevation), whatever the shape of the window. */
function frame(st, cam, az, el, zoom, aspect) {
    const X = st.w / 2, Z = st.d / 2, tv = Math.tan(FOV * Math.PI / 360), th = tv * aspect;
    const f = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
    const r = [Math.cos(az), 0, -Math.sin(az)], u = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)];
    const pts = [];
    for (const x of [-X, X]) for (const z of [-Z, Z]) for (const y of [-2, st.y(x, z) + (z < 0 ? st.view.top ?? 3.5 : 0.5)]) pts.push([x, y, z]);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let D = 60, dy = 0, dx = 0;
    for (let k = 0; k < 6; k++) {
        D = Math.max(...pts.map(p => dot(p, f) + Math.max(Math.abs(dot(p, r) - dx) / th, Math.abs(dot(p, u) - dy) / tv))) * 1.02;
        const ys = pts.map(p => (dot(p, u) - dy) / (D - dot(p, f))), xs = pts.map(p => (dot(p, r) - dx) / (D - dot(p, f)));
        dy += (Math.max(...ys) + Math.min(...ys)) / 2 * D * 0.9; dx += (Math.max(...xs) + Math.min(...xs)) / 2 * D * 0.9;
    }
    D /= zoom;
    look.set(r[0] * dx + u[0] * dy, u[1] * dy, r[2] * dx + u[2] * dy);
    eye.set(look.x + f[0] * D, look.y + f[1] * D, look.z + f[2] * D);
    cam.position.copy(eye); cam.up.set(0, 1, 0); cam.lookAt(look);
}

function aim(M, dt) {
    const { camera: cam } = R, st = M.stage, v = M.view, aspect = cam.aspect;
    if (v === 'follow' && st.hero) {
        const h = st.hero, c = Math.cos(h.a), s = Math.sin(h.a), back = h.L > 5 ? 15 : 10.5, y = st.y(h.x, h.z);
        eye.set(h.x - c * back, y + 5.2, h.z - s * back); look.set(h.x + c * 9, y + 0.4, h.z + s * 9);
        const k = M.chase ? 1 - Math.exp(-dt * 5) : 1;
        (M.chase ??= { eye: new THREE.Vector3(), look: new THREE.Vector3() }).eye.lerp(eye, k); M.chase.look.lerp(look, k);
        cam.position.copy(M.chase.eye); cam.up.set(0, 1, 0); cam.lookAt(M.chase.look);
    } else {
        M.chase = null;
        const sway = M.playing && !M.dragged ? Math.sin(M.clock * 0.35) * 0.05 : 0;
        if (v === 'top') frame(st, cam, 0, 1.5, 1, aspect);
        else frame(st, cam, st.view.az + M.az + sway, clamp(st.view.el + M.tilt, 0.15, 1.5), st.view.zoom, aspect);
    }
    cam.updateProjectionMatrix();
}

// ---------------------------------------------------------------- playback

const calm = () => document.documentElement.dataset.reducedMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;

function tick(now) {
    raf = requestAnimationFrame(tick);
    const M = active;
    if (!M?.stage) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!M.playing && !M.dirty) return;
    if (M.playing) { M.t = (M.t + dt) % M.stage.T; M.clock += dt; }
    draw(M, dt);
}

function draw(M, dt = 0) {
    M.dirty = false;
    M.stage.update(M.t);
    aim(M, dt);
    R.gl.render(M.stage.scene, R.camera);
    // A short dip in brightness hides the cut where the loop starts over.
    const T = M.stage.T, edge = M.playing ? Math.min(M.t, T - M.t) / 0.35 : 1;
    R.canvas.style.opacity = edge < 1 ? (0.25 + 0.75 * smooth(edge)).toFixed(2) : '1';
    if (M.seek && !M.seeking) M.seek.value = Math.round(M.t / T * 1000);
}

function resize(M) {
    const w = M.host.clientWidth, h = M.host.clientHeight;
    if (!R || !w || !h) return;
    R.gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    R.gl.setSize(w, h, false);
    R.camera.aspect = w / h;
    M.dirty = true;
}

function setPlaying(M, on) { M.playing = on; M.dirty = true; M.el.dataset.playing = on; }

function enter(M) {
    try {
        renderer();
        M.stage = build(M.id, M.learner);
    } catch (error) {
        console.error(`The 3D scene "${M.id}" could not be shown; its picture stays.`, error);
        M.el.dataset.state = 'failed'; M.failed = true;
        return;
    }
    active = M;
    M.t ??= M.stage.still;
    if (!M.stage.hero && M.view === 'follow') M.view = 'orbit';
    M.el.dataset.hero = !!M.stage.hero; M.el.dataset.view = M.view;
    M.host.append(R.canvas);
    M.resizer = new ResizeObserver(() => resize(M));
    M.resizer.observe(M.host);
    resize(M);
    setPlaying(M, M.wants ?? !calm());
    const stage = M.stage;
    Promise.all(stage.signs).then(() => { if (M.stage === stage) { M.dirty = true; M.el.dataset.state = 'live'; } });
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(tick);
}

function leave(M) {
    M.el.dataset.state = 'poster';
    M.resizer?.disconnect();
    M.stage?.dispose(); M.stage = null; M.chase = null;
    if (active === M) active = null;
}

/** Gives the canvas to the mounted scene that is most in view. */
function choose() {
    let best = null;
    for (const M of mounts.values()) if (!M.failed && M.ratio > 0.35 && (!best || M.ratio > best.ratio + (best === active ? 0.15 : 0))) best = M;
    if (active && active.ratio > 0.35 && best && best.ratio < active.ratio + 0.15) best = active;
    if (best === active) return;
    if (active) leave(active);
    if (best) enter(best);
}

// ---------------------------------------------------------------- mounting

/** Hands over the artwork of the road signs: { code: svg markup }. */
export function init(signs) { setSignArt(signs); }
export const ids = () => Object.keys(SCENES);

/** Whether the learner of a licence category drives something else than the car in a scene (it then has pictures of its own). */
export function swaps(id, learner) { const st = stage(id, learner), swapped = st.swapped; st.dispose(); return swapped; }

/** Brings a figure to life: it holds a .scene3d-view (with its picture), and controls marked with data-act. learner: the licence category. */
export function mount(el, id, learner = 'B') {
    if (!SCENES[id]) { console.error(`There is no 3D scene called "${id}".`); return; }
    if (mounts.has(el)) unmount(el);
    clearTimeout(closing);
    const host = el.querySelector('.scene3d-view'), off = new AbortController(), on = { signal: off.signal };
    const M = { el, id, learner, host, off, ratio: 0, t: undefined, clock: 0, view: 'orbit', az: 0, tilt: 0, playing: false, seek: el.querySelector('[data-act="seek"]') };
    mounts.set(el, M);
    el.dataset.state = 'poster';
    el.addEventListener('click', e => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act || act === 'seek') return;
        if (active !== M) { for (const o of mounts.values()) o.ratio = o === M ? 1 : Math.min(o.ratio, 0.3); choose(); }
        if (!M.stage) return;
        if (act === 'play') { M.wants = !M.playing; setPlaying(M, M.wants); }
        else if (act === 'restart') { M.t = 0; M.wants = true; setPlaying(M, true); }
        else if (act === 'view') {
            const views = VIEWS.filter(v => v !== 'follow' || M.stage.hero);
            M.view = views[(views.indexOf(M.view) + 1) % views.length];
            M.az = M.tilt = 0; el.dataset.view = M.view; M.dirty = true;
        }
    }, on);
    if (M.seek) {
        M.seek.addEventListener('input', () => {
            if (!M.stage) return;
            M.seeking = true; M.wants = false; setPlaying(M, false);
            M.t = M.seek.value / 1000 * (M.stage.T - 0.01); M.dirty = true;
        }, on);
        M.seek.addEventListener('change', () => { M.seeking = false; }, on);
    }
    // Drag to walk round the diorama. With a mouse, sideways turns and up and down tilts.
    // With a finger (touch-action: pan-y), the gesture is read once it has moved a little: sideways turns the scene, even
    // inside a swipe deck; up or down is left to the page, which scrolls (and the browser then cancels the pointer).
    let drag = null;
    const turn = (dx, dy) => { if (M.view !== 'orbit') { M.view = 'orbit'; el.dataset.view = 'orbit'; } M.az -= dx; M.tilt = clamp(M.tilt + dy, -0.6, 0.85); M.dragged = true; M.dirty = true; };
    host.addEventListener('pointerdown', e => {
        if (e.button !== 0 || drag) return;
        const touch = e.pointerType !== 'mouse';
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: touch ? null : 'free' };
        if (!touch) host.setPointerCapture(e.pointerId);
    }, on);
    host.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.axis) {
            if (Math.hypot(dx, dy) < 8) return;
            if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; }   // a scroll: the page's
            drag.axis = 'x'; drag.x = e.clientX;
            try { host.setPointerCapture(e.pointerId); } catch { /* already gone */ }
            return;
        }
        if (drag.axis === 'x') turn(dx / Math.max(240, host.clientWidth) * Math.PI, 0);   // a sweep across the scene: half a turn
        else turn(dx * 0.007, dy * 0.005);
        drag.x = e.clientX; drag.y = e.clientY;
    }, on);
    for (const type of ['pointerup', 'pointercancel'])
        host.addEventListener(type, e => { if (drag?.id === e.pointerId) drag = null; }, on);
    host.addEventListener('dblclick', () => { M.az = M.tilt = 0; M.dragged = false; M.dirty = true; }, on);
    host.addEventListener('keydown', e => {
        const step = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (step) { turn(...step); e.preventDefault(); }
    }, on);
    watcher ??= new IntersectionObserver(entries => {
        for (const e of entries) { const m = mounts.get(e.target.closest('.scene3d')); if (m) m.ratio = e.intersectionRatio; }
        choose();
    }, { threshold: [0, 0.2, 0.36, 0.5, 0.65, 0.8, 1] });
    watcher.observe(host);
}

export function unmount(el) {
    const M = mounts.get(el);
    if (!M) return;
    watcher?.unobserve(M.host);
    M.off.abort(); mounts.delete(el);
    if (active === M) leave(M);
    choose();
    // Let go of the graphics card soon after the last scene has gone (but not between two lessons).
    clearTimeout(closing);
    if (!mounts.size) closing = setTimeout(() => { if (!mounts.size) close(); }, 1500);
}

// ---------------------------------------------------------------- pictures

/**
 * A still of a scene as a WebP data URL. clean: without words, ticks, arrows or zones (for covers and the exam).
 * t: seconds, or the scene's own still. learner: the licence category, which sets the learner's vehicle.
 */
export async function snapshot(id, w = 800, h = 450, { clean = false, t, quality = 0.82, view, learner } = {}) {
    renderer();
    if (active) leave(active);
    const st = build(id, learner), M = { stage: st, view: view ?? 'orbit', az: 0, tilt: 0, playing: false, clock: 0 };
    await Promise.all(st.signs);
    R.gl.setPixelRatio(1); R.gl.setSize(w * 2, h * 2, false);
    R.camera.aspect = w / h;
    st.overlay.visible = !clean;
    st.update(t ?? st.still);
    if (clean) for (const o of st.marks) o.visible = false;
    aim(M, 0);
    R.gl.render(st.scene, R.camera);
    // Drawn at twice the size, then halved for smooth edges.
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = w; c.height = h; g.imageSmoothingQuality = 'high';
    g.drawImage(R.canvas, 0, 0, w, h);
    st.dispose();
    return c.toDataURL('image/webp', quality);
}

// Lets tools/render-illustrations.mjs reach the module instance the app has set up.
window.elDrivingScenes = { ids, snapshot, swaps, init };
