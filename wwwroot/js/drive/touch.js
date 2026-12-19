// Phone and tablet controls for the live drive (both the 3D and the 2D renderer).
//
// Steering comes from one of three places, picked by the player and remembered on the device:
//   wheel   – an on-screen wheel turned by dragging it round (default);
//   tilt    – the phone itself, held sideways and turned like a steering wheel;
//   buttons – the ◀ ▶ buttons (digital, as on a keyboard).
// The pedals are analog: the higher the finger sits on a pedal, the harder it is pressed.
// All of it ends up as the same analog axes a gamepad gives (steer -1..1, gas and brake 0..1).
//
// In portrait the drive is covered by an invitation to turn the phone sideways; where the browser allows it,
// its button goes full screen and locks the screen in landscape.

const MODES = ['wheel', 'tilt', 'buttons'];
const MODE_KEY = 'eldriving.steerMode';
const PORTRAIT_KEY = 'eldriving.portraitOk';
const WHEEL_LOCK = 2.4;           // radians the on-screen wheel turns for full lock (about 135°)
const TILT_LOCK = 38 * Math.PI / 180;   // phone roll for full lock
const TILT_DEAD = 2.5 * Math.PI / 180;
const D2R = Math.PI / 180;

let T = null;

const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } }
};

/**
 * Starts listening. KEY maps the data-key names of the buttons to the simulation's key bits; onPress is called on
 * every touch (to unlock audio). The listeners sit on the document, so the controls may come and go with the page.
 */
export function initTouch(KEY, onPress) {
    disposeTouch();
    T = {
        root: null, KEY, onPress: onPress ?? (() => { }), off: [],
        mode: MODES.includes(store.get(MODE_KEY)) ? store.get(MODE_KEY) : 'wheel',
        pointers: new Map(), keys: 0, tap: 0,
        wheel: { id: null, prev: 0, angle: 0 },
        pedal: { gas: 0, brake: 0 },
        tilt: { roll: 0, zero: 0, live: false, listening: false, needPermission: false },
        portraitOk: store.get(PORTRAIT_KEY) === '1',
        portraitMq: matchMedia('(orientation: portrait)'),
        coarseMq: matchMedia('(pointer: coarse)'),
        weLocked: false, toastTimer: 0
    };
    const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); T.off.push(() => el.removeEventListener(type, fn, opts)); };
    on(document, 'pointerdown', onDown, { passive: false });
    on(document, 'pointermove', onMove, { passive: false });
    on(document, 'pointerup', onUp);
    on(document, 'pointercancel', onUp);
    on(document, 'click', onClick);
    on(document, 'contextmenu', e => { if (e.target instanceof Element && e.target.closest('.touch-controls')) e.preventDefault(); });
    on(T.portraitMq, 'change', syncPortrait);
    on(document, 'fullscreenchange', syncPortrait);
    if (T.mode === 'tilt') startTilt();
    findRoot();
}

export function disposeTouch() {
    if (!T) return;
    for (const off of T.off) off();
    stopTilt();
    if (T.weLocked) leaveFullscreen();
    clearTimeout(T.toastTimer);
    T = null;
}

/** True while the "turn your phone" card covers the road: the drive waits. */
export function touchHold() {
    return !!T?.root && T.root.hasAttribute('data-rotate') && T.root.offsetParent !== null;
}

// ---------------------------------------------------------------- pointers

const inControls = e => e.target instanceof Element ? e.target.closest('.touch-controls') : null;

function onDown(e) {
    // A touch anywhere but in the drawer (or on its button) folds the drawer away.
    if (T.root?.hasAttribute('data-more') && !(e.target instanceof Element && e.target.closest('.touch-more, [data-touch="more"]'))) setMore(false);
    const root = inControls(e);
    if (!root) return;
    if (root !== T.root) findRoot();
    T.onPress();
    // iOS asks for permission to read the tilt, and only from a tap: the first touch on the controls asks for it.
    if (T.mode === 'tilt' && T.tilt.needPermission) askTilt();
    const t = e.target;
    const wheel = t.closest('[data-touch="wheel"]'), pedal = t.closest('[data-pedal]'), key = t.closest('[data-key]');
    let p = null;
    if (wheel && T.wheel.id === null) {
        T.wheel.id = e.pointerId;
        T.wheel.prev = wheelAngle(wheel, e).a;
        wheel.classList.add('held');
        p = { kind: 'wheel', el: wheel };
    } else if (pedal) {
        p = { kind: 'pedal', el: pedal, which: pedal.dataset.pedal };
        pedal.classList.add('pressed');
        setPedal(p, e);
        navigator.vibrate?.(6);
    } else if (key && T.KEY[key.dataset.key]) {
        p = { kind: 'key', el: key, bit: T.KEY[key.dataset.key] };
        key.classList.add('pressed');
        T.keys |= p.bit;
        T.tap |= p.bit;   // a tap shorter than a frame still reaches the simulation
    }
    if (!p) return;
    e.preventDefault();
    T.pointers.set(e.pointerId, p);
    try { p.el.setPointerCapture(e.pointerId); } catch { /* already gone */ }
}

function onMove(e) {
    const p = T.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    if (p.kind === 'pedal') setPedal(p, e);
    else if (p.kind === 'wheel') {
        const w = T.wheel, { a, d: dist, r } = wheelAngle(p.el, e);
        // Close to the hub the angle jumps about: follow the finger only while it is on the wheel itself.
        if (dist > r * 0.24) {
            let d = a - w.prev;
            if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
            w.angle = Math.max(-WHEEL_LOCK, Math.min(WHEEL_LOCK, w.angle + d));
        }
        w.prev = a;
    }
}

function onUp(e) {
    const p = T.pointers.get(e.pointerId);
    if (!p) return;
    T.pointers.delete(e.pointerId);
    p.el.classList.remove('pressed', 'held');
    if (p.kind === 'wheel') T.wheel.id = null;
    else if (p.kind === 'pedal') { T.pedal[p.which] = 0; p.el.style.setProperty('--depth', '0'); }
    else if (p.kind === 'key') {
        // Another finger may still hold the same key.
        if (![...T.pointers.values()].some(o => o.bit === p.bit)) T.keys &= ~p.bit;
        // A switch flicked from the drawer: the drawer has done its job.
        if (p.el.closest('.touch-more')) setMore(false);
    }
}

function setMore(open) {
    const root = T.root;
    if (!root) return;
    root.toggleAttribute('data-more', open);
    root.querySelector('[data-touch="more"]')?.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function wheelAngle(el, e) {
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    return { a: Math.atan2(dy, dx), d: Math.hypot(dx, dy), r: r.width / 2 };
}

function setPedal(p, e) {
    const r = p.el.getBoundingClientRect();
    // The bottom of the pedal is a light touch; the top, floored.
    const v = Math.max(0.3, Math.min(1, 0.3 + 0.7 * (r.bottom - e.clientY) / r.height));
    T.pedal[p.which] = v;
    p.el.style.setProperty('--depth', v.toFixed(3));
}

function onClick(e) {
    if (!inControls(e)) return;
    const b = e.target.closest('[data-touch]');
    switch (b?.dataset.touch) {
        case 'more': setMore(!T.root?.hasAttribute('data-more')); break;
        case 'mode': setMode(MODES[(MODES.indexOf(T.mode) + 1) % MODES.length], true); break;
        case 'recentre': T.tilt.zero = T.tilt.roll; flash(); break;
        case 'landscape': goLandscape(); break;
        case 'portrait': T.portraitOk = true; store.set(PORTRAIT_KEY, '1'); syncPortrait(); break;
        case 'fullscreen': if (document.fullscreenElement) leaveFullscreen(); else goLandscape(); break;
    }
}

/** The controls were (re-)rendered by the page: give them the current state. */
function findRoot() {
    const root = document.querySelector('.touch-controls');
    T.root = root;
    if (!root) return;
    root.dataset.steer = T.mode;
    const canFs = !!document.documentElement.requestFullscreen;
    root.toggleAttribute('data-can-fs', canFs);
    root.toggleAttribute('data-can-lock', canFs && !!screen.orientation?.lock);
    syncPortrait();
}

/**
 * Called every frame: what the touch controls ask for. steer/gas/brake are analog (steer 0 means "use the keys",
 * i.e. the arrow buttons); keys are the buttons held, tap those pressed since the last frame.
 */
export function touchAxes(dt) {
    const out = { steer: 0, gas: 0, brake: 0, keys: 0, tap: 0 };
    if (!T) return out;
    if (!T.root?.isConnected) findRoot();
    out.keys = T.keys; out.tap = T.tap; T.tap = 0;
    out.gas = T.pedal.gas; out.brake = T.pedal.brake;
    const root = T.root;
    if (!root || root.offsetParent === null) return out;   // hidden: not this device, or not the learner's turn
    if (T.mode === 'wheel') {
        const w = T.wheel;
        // Let go, the wheel spins back to the centre as a real one does when the car rolls on.
        if (w.id === null && w.angle !== 0) {
            const back = 7 * dt;
            w.angle = Math.abs(w.angle) <= back ? 0 : w.angle - Math.sign(w.angle) * back;
        }
        const x = w.angle / WHEEL_LOCK;
        out.steer = Math.sign(x) * Math.abs(x) ** 1.25;
        if (w.shown !== w.angle) {
            w.shown = w.angle;
            const el = root.querySelector('[data-touch="wheel"]');
            el?.querySelector('svg')?.style.setProperty('transform', `rotate(${w.angle.toFixed(4)}rad)`);
            el?.setAttribute('aria-valuenow', Math.round(out.steer * 100));
        }
    } else if (T.mode === 'tilt' && T.tilt.live) {
        const r = T.tilt.roll - T.tilt.zero;
        const m = Math.max(0, Math.abs(r) - TILT_DEAD) / (TILT_LOCK - TILT_DEAD);
        out.steer = Math.sign(r) * Math.min(1, m) ** 1.3;
        root.style.setProperty('--tilt', out.steer.toFixed(3));
    }
    return out;
}

/** Where the minimap goes on a touch screen, so that it stays clear of the controls (canvas pixels). */
export function minimapSlot(W, H, dpr) {
    if (W > H) {
        // Landscape: top left, under the street name (the place name goes inside it); wheel and pedals keep the bottom.
        const size = Math.min(118 * dpr, H * 0.3, W * 0.2);
        return { size, ox: (safeLeft() + 8) * dpr, oy: 74 * dpr, labelInside: true };
    }
    const size = Math.min(140 * dpr, W * 0.34, H * 0.22);
    return { size, ox: W - size - 16 * dpr, oy: H - size - 310 * dpr };
}

// ---------------------------------------------------------------- modes

function setMode(mode, announce) {
    T.mode = mode;
    if (T.root) T.root.dataset.steer = mode;
    store.set(MODE_KEY, mode);
    T.wheel.angle = 0; T.wheel.shown = undefined;
    if (mode === 'tilt') startTilt(); else stopTilt();
    if (announce) flash();
}

function flash(extra) {
    const t = T.root?.querySelector('.steer-toast');
    if (!t) return;
    t.dataset.show = extra ?? T.mode;
    clearTimeout(T.toastTimer);
    T.toastTimer = setTimeout(() => { if (t) delete t.dataset.show; }, 2200);
}

// ---------------------------------------------------------------- tilt

function onOrientation(e) {
    if (!T || e.beta == null || e.gamma == null) return;
    // The world's "up" in the phone's own axes (x right, y to the top edge), from the W3C Z-X'-Y'' angles…
    const b = e.beta * D2R, g = e.gamma * D2R;
    const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b);
    // …then in the axes of the screen as it is shown, turned with the phone.
    const th = (screen.orientation?.angle ?? window.orientation ?? 0) * D2R;
    const right = ux * Math.cos(th) - uy * Math.sin(th);
    const up = ux * Math.sin(th) + uy * Math.cos(th);
    // Lying flat, the roll means nothing: keep the last one.
    if (Math.hypot(right, up) < 0.22) return;
    const roll = Math.atan2(-right, up);
    const tl = T.tilt;
    if (!tl.live) { tl.roll = roll; tl.live = true; } else {
        let d = roll - tl.roll;
        if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
        tl.roll += d * 0.45;   // a little smoothing against the sensor's jitter
    }
    tl.seen = performance.now();
}

function startTilt() {
    const tl = T.tilt;
    if (typeof DeviceOrientationEvent === 'undefined') { noTilt(); return; }
    if (typeof DeviceOrientationEvent.requestPermission === 'function' && !tl.granted) {
        tl.needPermission = true;
        return;   // asked on the next tap
    }
    listenTilt();
}

async function askTilt() {
    const tl = T.tilt;
    tl.needPermission = false;
    try {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { noTilt(); return; }
        tl.granted = true;
        listenTilt();
    } catch { noTilt(); }
}

function listenTilt() {
    const tl = T.tilt;
    if (tl.listening) return;
    tl.listening = true;
    tl.live = false;
    tl.zero = 0;
    window.addEventListener('deviceorientation', onOrientation);
    // A desktop browser has the event but no sensor: nothing ever arrives.
    clearTimeout(tl.check);
    tl.check = setTimeout(() => { if (T && T.mode === 'tilt' && !T.tilt.live) noTilt(); }, 1500);
}

function stopTilt() {
    const tl = T?.tilt;
    if (!tl) return;
    clearTimeout(tl.check);
    tl.needPermission = false;
    if (!tl.listening) return;
    tl.listening = false;
    tl.live = false;
    window.removeEventListener('deviceorientation', onOrientation);
}

function noTilt() {
    if (!T) return;
    setMode('wheel', false);
    flash('notilt');
}

// ---------------------------------------------------------------- landscape

async function goLandscape() {
    try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
            if (T) T.weLocked = true;   // ours to leave when the drive ends
        }
        if (screen.orientation?.lock) { await screen.orientation.lock('landscape'); if (T) T.weLocked = true; }
    } catch { /* not allowed here: the card keeps asking to turn the phone by hand */ }
    if (T) syncPortrait();
}

function leaveFullscreen() {
    try { screen.orientation?.unlock?.(); } catch { /* nothing locked */ }
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    if (T) T.weLocked = false;
}

function syncPortrait() {
    if (!T?.root) return;
    const ask = T.coarseMq.matches && T.portraitMq.matches && !T.portraitOk;
    T.root.toggleAttribute('data-rotate', ask);
    T.root.toggleAttribute('data-fs', !!document.fullscreenElement);
}

/** The left inset of the controls, notch included (their padding is max(14px, the safe area)). */
function safeLeft() {
    const v = T?.root ? parseFloat(getComputedStyle(T.root).paddingLeft) : NaN;
    return Number.isFinite(v) ? v : 14;
}
