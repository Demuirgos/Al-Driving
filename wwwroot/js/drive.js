// ElDriving live-drive renderer: input + 3D drawing (three.js, WebGL).
// All simulation and evaluation happens in .NET (WebAssembly); this module only
// collects keys, asks .NET for the next frame and draws it.
//
// World mapping: simulation (x, y) with y pointing "down" on the map becomes
// three.js (x, height, y). A simulation heading angle a becomes rotation.y = -a,
// so every model is built facing +X with its right-hand side on +Z.

import { THREE, NIGHT, setState, KEY, hash, roundRect, canvasTexture, clearMaterials } from './drive/core.js';
import { PLAYER_VEHICLES } from './drive/models.js';
import { makeCockpit, renderMirror, updateCluster } from './drive/cockpit.js';
import { initActors, makeVehicle, setLamps, poseVehicle, clipCabin, updateVehicles, updatePeds, beginFrame, endFrame } from './drive/actors.js';
import { buildEnvironment, buildClouds, updateParked, resetParked } from './drive/world.js';
import { resetStaticCars } from './drive/models.js';
import { groundAt, groundBelow, landBelow } from './drive/terrain.js';
import { readFrame } from './drive/frame.js';
import { setWarp, toWorld, bendFrame, traceLine } from './drive/warp.js';
import { skyAt, applyDaylight, buildNightSky } from './drive/daylight.js';
import { updateDamage, resetDamage, updateBeams, initBeams, resetBeams } from './drive/damage.js';
import { initParkingTarget, updateParkingTarget, resetParkingTarget } from './drive/parking.js';
import { initRail, updateRail } from './drive/rail.js';
import { updateRoadside } from './drive/roadside.js';
import { G, ZONE, ST, FEATURE, initWorld, cellInfo, isTunnel } from './drive/worlddata.js';
import { initStreamer, streamTick, allLights, placeName, disposeRegions } from './drive/stream.js';
import { setLight, resetLamps, updateLampLights } from './drive/streets.js';
import { audioStart, audioStop, audioUpdate, toggleMute } from './drive/audio.js';
import { readWeather, updateWeather, resetWeather, WX } from './drive/weather.js';
import { initRoadFx, updateRoadFx, resetRoadFx } from './drive/roadfx.js';
import { actionForCode } from './drive/keybindings.js';
import { drawRouteOverview, overviewKey } from './drive/overview.js';
import { initTouch, disposeTouch, touchAxes, touchHold, minimapSlot } from './drive/touch.js';
import { pollWheel, reloadWheel } from './drive/wheel.js';
import { CUT, LOOK } from './drive/diorama.js';
import { vrSupported as xrSupported, enterVr as xrEnter, exitVr, vrActive, vrCamera, vrLook, placeRig, recentreVr, updateVrPanel, vrPads } from './drive/xr.js';

const CAMERA_MODES = ['cockpit', 'chase', 'top']; // first-person by default
// The trip watches the car from above at an angle, like a diorama; C still goes to the chase view and the seat.
const ISO_MODES = ['iso', 'chase', 'cockpit'];

let S = null;
let fallback = null;

// ---------------------------------------------------------------- public API

/** opts.view: 'iso' for the trip's diorama view. */
export async function start(canvas, dotnet, worldJson, opts = {}) {
    stop();
    let renderer;
    try {
        // ?force2d tries the 2D fallback without turning WebGL off.
        if (new URLSearchParams(location.search).has('force2d')) throw new Error('2D renderer requested');
        const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })
            ?? canvas.getContext('webgl2');
        if (!context) throw new Error('WebGL 2 is unavailable');
        renderer = new THREE.WebGLRenderer({ canvas, context });
    } catch (err) {
        console.warn('WebGL 2 unavailable, using the 2D renderer.', err);
        fallback = await import('./drive2d.js');
        // The flat map draws the plan itself: no bends to steer.
        setWarp(null);
        dotnet.invokeMethod('FlattenWorld');
        showFallbackNotice(canvas);
        return fallback.start(canvas, dotnet, worldJson);
    }
    fallback = null;
    const world = initWorld(JSON.parse(worldJson));
    setWarp(G.warp);
    S = {
        canvas, dotnet, world, renderer,
        keys: 0, touch: 0, paused: false, last: performance.now(), frame: null, fullMapCanvas: null,
        showMap: true, camMode: 0, pad: 0, padLook: 0, axes: { steer: 0, gas: 0, brake: 0, clutch: -1, gear: -99 }, padPrev: 0, frameNo: 0,
        cam: { yaw: 0, init: false, pos: new THREE.Vector3(), lean: 0 },
        textures: [], tod: skyAt(G.hour),
        look: { yaw: 0, pitch: 0, lastMove: 0 }, lookKeys: 0, mirrorTick: 0,
        modes: opts.view === 'iso' ? ISO_MODES : CAMERA_MODES,
        // pan: how far the camera has been dragged off the car (metres on the ground); moved: when, last.
        iso: { turn: 0.25, yaw: 0.25 * Math.PI * 2, zoom: 1, shake: 0, pan: new THREE.Vector2(), moved: 0, home: false, drag: new Map() }
    };
    setState(S);
    LOOK.on = opts.view === 'iso';
    // Development aid: ?debug3d exposes the renderer state so a test can park the camera anywhere.
    if (new URLSearchParams(location.search).has('debug3d')) { window.__eldrive = S; S.groundAt = groundBelow; S.toWorld = toWorld; }
    setupRenderer();
    initActors();
    buildWorld();
    createMinimap();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('click', onCanvasClick);
    document.addEventListener('mousemove', onMouseMove);
    for (const [type, fn] of ISO_INPUT) canvas.addEventListener(type, fn, { passive: false });
    initTouch(KEY, audioStart);
    reloadWheel();
    // three.js runs the loop: on the screen's frames, or the headset's while it is on.
    renderer.setAnimationLoop(loop);
}

export function stop() {
    document.querySelector('.drive-3d-notice')?.remove();
    if (fallback) { fallback.stop(); fallback = null; }
    if (!S) return;
    exitVr();
    audioStop();
    disposeTouch();
    S.renderer.setAnimationLoop(null);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    S.canvas.removeEventListener('click', onCanvasClick);
    document.removeEventListener('mousemove', onMouseMove);
    for (const [type, fn] of ISO_INPUT) S.canvas.removeEventListener(type, fn, { passive: false });
    LOOK.on = false;
    CUT.uOn.value = 0;
    if (document.pointerLockElement === S.canvas) document.exitPointerLock();
    S.minimap?.remove();
    disposeRegions();
    S.scene.traverse(o => {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m?.dispose();
    });
    for (const t of S.textures) t.dispose();
    clearMaterials();
    resetLamps();
    resetParked();
    resetStaticCars();
    resetDamage();
    resetWeather();
    resetRoadFx();
    resetBeams();
    resetParkingTarget();
    S.renderer.dispose();
    S = null;
    setState(null);
}

export function setPaused(p) {
    if (fallback) return fallback.setPaused(p);
    if (!S) return;
    S.paused = p;
    S.keys = 0; S.touch = 0; S.lookKeys = 0;
    if (p && document.pointerLockElement === S.canvas) document.exitPointerLock();
    S.last = performance.now();
}

export function toggleMap() {
    if (fallback) return fallback.toggleMap();
    if (S) S.showMap = !S.showMap;
}

export function setFullMapCanvas(canvas) {
    if (fallback) return fallback.setFullMapCanvas(canvas);
    if (S) S.fullMapCanvas = canvas;
}

export function toggleCamera() {
    if (fallback) return fallback.toggleCamera();
    if (!S || vrActive()) return;   // in a headset the driver stays in the seat
    S.camMode = (S.camMode + 1) % S.modes.length;
    S.cam.init = false;
    if (S.modes[S.camMode] !== 'cockpit' && document.pointerLockElement === S.canvas) document.exitPointerLock();
}

/** The car is suddenly somewhere else (the next scene of the guided drive): look from there at once, nothing glides over. */
/** glide: the car is about where it was (the trip moves from its cruise into the situation): the camera follows it there. */
export function cut(glide = false) {
    if (fallback) return fallback.cut();
    if (!S) return;
    S.keys = 0; S.touch = 0; S.tap = 0; S.lookKeys = 0;
    S.look.yaw = S.look.pitch = 0;
    if (glide && S.modes[S.camMode] === 'iso') { S.cutTo = true; S.iso.home = true; return; }
    S.iso.pan.set(0, 0);
    S.cam.init = false; S.cam.z = undefined;
    S.last = performance.now();
    S.cutTo = true;   // the first frame there builds the land around the car before it is shown
}

/** The trip's view: the camera shakes (a crash), turns a quarter round the car (+1 / -1), or zooms (factor). */
export function shake(strength = 1) { if (S) S.iso.shake = Math.max(S.iso.shake, strength); }
export function turnView(step) { if (S) S.iso.turn += step * 0.25; }
export function zoomView(factor) { if (S) S.iso.zoom = Math.min(2.2, Math.max(0.45, S.iso.zoom * factor)); }
/** The trip's view glides back over the car after the camera was dragged away. */
export function follow() { if (S) S.iso.home = true; }

/** Whether a VR headset can show the drive (the 3D view only). */
export async function vrSupported() {
    return !fallback && !!S && await xrSupported();
}

/** Puts the drive in the headset, from the driver's seat. Must come from a click or a key press. */
export async function enterVr() {
    if (fallback || !S || vrActive()) return false;
    if (document.pointerLockElement === S.canvas) document.exitPointerLock();
    S.camMode = Math.max(0, S.modes.indexOf('cockpit'));
    S.cam.init = false;
    return xrEnter(() => { if (S) { S.size = null; S.look.yaw = S.look.pitch = 0; } });
}

/** Tells the player why they see the 2D map instead of the 3D driver's seat. */
function showFallbackNotice(canvas) {
    const n = document.createElement('div');
    n.className = 'drive-3d-notice';
    n.style.cssText = 'position:absolute;left:50%;bottom:18px;transform:translateX(-50%);max-width:min(640px,90vw);' +
        'background:rgba(10,14,18,.9);color:#e8eef0;padding:.6rem 1rem;border-radius:14px;border:1px solid rgba(94,230,184,.35);font-size:.9rem;line-height:1.35;z-index:5;';
    n.innerHTML = '<b>3D view unavailable — showing the 2D map.</b> This browser could not start WebGL 2. ' +
        'If graphics acceleration is disabled, turn on <i>Use graphics acceleration when available</i> in your browser settings, restart the browser, and start a new drive.';
    n.addEventListener('click', () => n.remove());
    canvas.insertAdjacentElement('afterend', n);
}

// ---------------------------------------------------------------- input

function onKeyDown(e) {
    if (!S) return;
    audioStart();
    if (onQuestionButton(e)) return;
    if (S.fullMapCanvas && e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        S.dotnet.invokeMethodAsync('CloseFullMap');
        return;
    }
    if (S.fullMapCanvas && overviewKey(S.fullMapCanvas, e)) return;
    const k = actionForCode(e.code);
    if (S.fullMapCanvas && k) { e.preventDefault(); return; }
    if (k === 'pause') { if (!e.repeat) S.dotnet.invokeMethodAsync('TogglePause'); e.preventDefault(); return; }
    if (k === 'map') { if (!e.repeat) toggleMap(); e.preventDefault(); return; }
    if (k === 'mute') { if (!e.repeat) S.muteNote = { muted: toggleMute(), until: performance.now() + 1500 }; e.preventDefault(); return; }
    if (k === 'camera') { if (!e.repeat) toggleCamera(); e.preventDefault(); return; }
    if (k === 'recentre') { recentreVr(); e.preventDefault(); return; }
    if (k === 'lookL') { S.lookKeys |= 1; e.preventDefault(); return; }
    if (k === 'lookR') { S.lookKeys |= 2; e.preventDefault(); return; }
    if (k in MIRROR_BIT) { S.lookKeys |= MIRROR_BIT[k]; e.preventDefault(); return; }
    if (!k) return;
    S.keys |= KEY[k];
    S.tap = (S.tap ?? 0) | KEY[k]; // a tap shorter than a frame still reaches the simulation
    e.preventDefault();
}
/** While a question is on screen (guided drive), Space and the arrows belong to the button that has the focus. */
const onQuestionButton = e => !!S.frame?.fz && e.target instanceof HTMLElement && e.target.closest('.guided-panel') !== null
    && actionForCode(e.code) !== 'pause';
function onKeyUp(e) {
    if (!S) return;
    if (onQuestionButton(e)) return;
    const k = actionForCode(e.code);
    if (k === 'lookL') S.lookKeys &= ~1;
    if (k === 'lookR') S.lookKeys &= ~2;
    if (k in MIRROR_BIT) { S.lookKeys &= ~MIRROR_BIT[k]; e.preventDefault(); return; }
    if (k && KEY[k]) { S.keys &= ~KEY[k]; e.preventDefault(); }
}
function onBlur() { if (S) { S.keys = 0; S.touch = 0; S.lookKeys = 0; } }

// First-person mouse look: click the view to capture the mouse, Esc to release.
function onCanvasClick() {
    if (!S || S.paused || S.frame?.fz || vrActive() || S.modes[S.camMode] !== 'cockpit' || document.pointerLockElement === S.canvas) return;
    try { const r = S.canvas.requestPointerLock(); r?.catch?.(() => { }); } catch { /* not supported */ }
}
function onMouseMove(e) {
    if (!S || document.pointerLockElement !== S.canvas) return;
    const L = S.look;
    L.yaw = Math.max(-1.9, Math.min(1.9, L.yaw + e.movementX * 0.0024));
    L.pitch = Math.max(-0.55, Math.min(0.4, L.pitch - e.movementY * 0.0024));
    L.lastMove = performance.now();
}

// ---------------------------------------------------------------- the diorama's camera, by hand
// Drag to move the view over the map, right-drag (or Shift-drag) to turn it round, the wheel or two fingers to zoom,
// a double click (or tap) to come back over the car.

const ISO_ELEV = 0.93;   // how steeply the diorama camera looks down (radians)
const isoOn = () => !!S && !fallback && S.modes[S.camMode] === 'iso' && !vrActive();

function onIsoDown(e) {
    if (!isoOn() || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2)) return;
    const I = S.iso, now = performance.now();
    // A second click or tap in the same spot, quickly: back over the car.
    const L = I.lastDown;
    if (L && now - L.t < 320 && Math.hypot(e.clientX - L.x, e.clientY - L.y) < 12) { I.home = true; I.lastDown = null; e.preventDefault(); return; }
    I.lastDown = { t: now, x: e.clientX, y: e.clientY };
    I.drag.set(e.pointerId, { x: e.clientX, y: e.clientY, turn: e.button === 2 || e.shiftKey });
    try { S.canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    S.canvas.classList.add('dragging');
    S.canvas.focus({ preventScroll: true });   // the keys still go to the trip
    I.home = false;
    e.preventDefault();
}
function onIsoMove(e) {
    const I = S?.iso, p = I?.drag.get(e.pointerId);
    if (!p || !isoOn()) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, h = S.canvas.clientHeight || 1;
    if (!dx && !dy) return;
    if (I.drag.size >= 2) {
        // Two fingers: apart zooms in, together zooms out; both moving one way pan the view.
        const [a, b] = I.drag.values(), before = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        const after = Math.hypot(a.x - b.x, a.y - b.y);
        if (before > 24 && after > 24) zoomView(before / after);
        panBy(dx / 2, dy / 2, h);
    } else {
        p.x = e.clientX; p.y = e.clientY;
        if (p.turn) {
            const d = dx / (S.canvas.clientWidth || 1) * 0.6;   // turns: across the whole view, a bit more than a half
            I.turn += d; I.yaw += d * Math.PI * 2;
        } else panBy(dx, dy, h);
    }
    I.moved = performance.now();
    I.lastDown = null;
    e.preventDefault();
}
function onIsoUp(e) {
    const I = S?.iso;
    if (!I?.drag.delete(e.pointerId)) return;
    try { S.canvas.releasePointerCapture(e.pointerId); } catch { /* released already */ }
    if (!I.drag.size) S.canvas.classList.remove('dragging');
}
function onIsoWheel(e) {
    if (!isoOn()) return;
    e.preventDefault();
    zoomView(Math.exp(Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 33 : 1))) * 0.0018));
}
const onIsoMenu = e => { if (isoOn()) e.preventDefault(); };   // the right button turns the view
const ISO_INPUT = [['pointerdown', onIsoDown], ['pointermove', onIsoMove], ['pointerup', onIsoUp], ['pointercancel', onIsoUp],
    ['wheel', onIsoWheel], ['contextmenu', onIsoMenu]];

/** Moves the view by a drag of (dx, dy) pixels: the ground under the pointer follows it. */
function panBy(dx, dy, h) {
    const I = S.iso, wpp = 2 * (S.cam.isoDist ?? 150) * Math.tan(S.camera.fov * Math.PI / 360) / h;
    const sy = Math.sin(I.yaw), cy = Math.cos(I.yaw), k = 1 / Math.sin(ISO_ELEV);
    // On the ground, the view's right is (sin, -cos) of the yaw and "up the picture" is (-cos, -sin); depth is foreshortened.
    I.pan.x += (-sy * dx - cy * dy * k) * wpp;
    I.pan.y += (cy * dx - sy * dy * k) * wpp;
    // Never so far that the car is out of reach (nor the land, which is only built round the car).
    const lim = 140 * Math.max(1, I.zoom);
    if (I.pan.length() > lim) I.pan.setLength(lim);
}

// ---------------------------------------------------------------- loop

function loop(now) {
    if (!S) return;
    const dt = Math.min(0.1, (now - S.last) / 1000);
    adaptResolution(now - S.last, now);
    S.last = now;
    pollGamepad(dt);
    // Phone controls: the wheel or tilt and the pedals, unless a gamepad is already giving them.
    const ta = touchAxes(dt);
    S.touch = ta.keys;
    S.tap = (S.tap ?? 0) | ta.tap;
    if (!S.axes.steer) S.axes.steer = ta.steer;
    S.axes.gas = Math.max(S.axes.gas, ta.gas);
    S.axes.brake = Math.max(S.axes.brake, ta.brake);
    if (!S.paused && !touchHold()) {
        try {
            const bytes = S.dotnet.invokeMethod('Tick', dt, S.keys | S.touch | S.pad | (S.tap ?? 0) | lookBits(), S.axes.steer, S.axes.gas, S.axes.brake, lookYaw(), lookPitch(),
                S.axes.clutch, S.axes.gear);
            S.tap = 0;
            if (bytes) S.frame = readFrame(bytes);
        } catch (err) {
            console.error(err);
        }
    }
    if (S) {
        resize();
        // A question is on screen: give the mouse back, so that it can be answered (and take the headset off: it is
        // answered on the page).
        if (S.frame?.fz && document.pointerLockElement === S.canvas) document.exitPointerLock();
        if (S.frame?.fz && vrActive()) exitVr();
        if (S.frame) render(S.frame, now / 1000, S.paused ? 0 : dt);
    }
}

/** Whether the view is the driver's seat: only then does the examiner judge where the driver looks (from the look angles). */
function lookBits() {
    return S.modes[S.camMode] === 'cockpit' ? KEY.cockpit : 0;
}
const lookYaw = () => S.modes[S.camMode] === 'cockpit' ? S.look.yaw : 0;
const lookPitch = () => S.modes[S.camMode] === 'cockpit' ? S.look.pitch : 0;

/** Mirror keys (bits of S.lookKeys) and where the eyes go for each: yaw right-positive, pitch up-positive. */
const MIRROR_BIT = { mirrorL: 4, mirror: 8, mirrorR: 16 };
const MIRROR_LOOK = { 4: [-0.78, -0.18], 8: [0.5, 0.12], 16: [1.1, -0.12] };

/** Buttons that act once per press (bits of S.padPrev). */
const EDGE = { camera: 1, pause: 2, map: 4, mute: 8, recentre: 16 };

/** A stick: a small movement near the centre steers finely, the full travel gives full lock. */
function stickSteer(x) {
    const dead = 0.08, push = Math.max(0, (Math.abs(x) - dead) / (1 - dead));
    return Math.sign(x) * Math.min(1, push) ** 1.6;
}

/**
 * The controllers, every frame: a steering wheel set (see wheel.js), a gamepad, and a VR headset's hand controllers.
 *
 * Standard-mapping gamepad: left stick steers, RT accelerates, LT brakes (all three as far as they are moved),
 * A handbrake (rear brake on a motorcycle), B horn, X lights, Y seat belt, LB / RB indicators, D-pad up / down changes
 * gear, left stick click clutch, right stick click retarder, right stick looks around, View camera, Menu pause.
 *
 * Hand controllers (without a wheel): left stick steers, right trigger accelerates, left trigger brakes, X / Y
 * indicators, A / B change up / down, left grip handbrake, right grip clutch, left stick click horn, right stick
 * click recentres the view.
 */
function pollGamepad(dt) {
    S.pad = 0; S.padLook = 0;
    const A = S.axes;
    A.steer = A.gas = A.brake = 0; A.clutch = -1; A.gear = -99;
    let k = 0, edges = 0;

    const wheel = pollWheel();
    if (wheel) {
        A.steer = wheel.steer; A.gas = wheel.gas; A.brake = wheel.brake;
        if (wheel.clutch !== null) A.clutch = wheel.clutch;
        if (wheel.gear !== null) A.gear = wheel.gear;
        for (const a of wheel.actions) {
            if (KEY[a]) k |= KEY[a];
            else if (a === 'lookL') S.padLook |= 1;
            else if (a === 'lookR') S.padLook |= 2;
            else if (a in MIRROR_BIT) S.padLook |= MIRROR_BIT[a];
            else edges |= EDGE[a] ?? 0;
        }
    }

    // A gamepad (not one of the wheel set's devices: a wheel may call itself a standard gamepad).
    const pads = [...(navigator.getGamepads?.() ?? [])].filter(p => p && p.connected && !wheel?.pads.has(p.id));
    const gp = pads.find(p => p.mapping === 'standard') ?? (wheel ? null : pads[0]);
    if (gp) {
        const b = i => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.25);
        const ax = i => { const v = gp.axes[i] ?? 0; return Math.abs(v) < 0.18 ? 0 : v; };
        const pull = i => { const v = gp.buttons[i]?.value ?? 0; return v < 0.05 ? 0 : Math.min(1, v); };
        if (!A.steer) A.steer = stickSteer(gp.axes[0] ?? 0);
        A.gas = Math.max(A.gas, pull(7)); A.brake = Math.max(A.brake, pull(6));
        if (b(14)) k |= KEY.left;
        if (b(15)) k |= KEY.right;
        if (b(12)) k |= KEY.shiftUp;
        if (b(13)) k |= KEY.shiftDown;
        if (b(10)) k |= KEY.clutch;
        if (b(11)) k |= KEY.retarder;
        if (b(0)) k |= KEY.brake;
        if (b(1)) k |= KEY.horn;
        if (b(4)) k |= KEY.sigL;
        if (b(5)) k |= KEY.sigR;
        if (b(3)) k |= KEY.belt;
        if (b(2)) k |= KEY.lights;
        if (b(8)) edges |= EDGE.camera;
        if (b(9)) edges |= EDGE.pause;
        // Right stick: look around in the driver's seat.
        const lx = ax(2), ly = ax(3);
        if (lx || ly) {
            const L = S.look;
            L.yaw = Math.max(-1.9, Math.min(1.9, L.yaw + lx * dt * 2.6));
            L.pitch = Math.max(-0.55, Math.min(0.4, L.pitch - ly * dt * 1.6));
            L.lastMove = performance.now();
        }
    }

    // A headset's hand controllers (xr-standard: 0 trigger, 1 grip, 3 stick click, 4 A / X, 5 B / Y; axes 2, 3 the stick).
    for (const { hand, gp: h } of vrPads()) {
        const on = i => !!h.buttons[i]?.pressed, val = i => h.buttons[i]?.value ?? 0;
        if (hand === 'left') {
            if (!A.steer) A.steer = stickSteer(h.axes[2] ?? 0);
            A.brake = Math.max(A.brake, val(0) < 0.05 ? 0 : val(0));
            if (on(4)) k |= KEY.sigL;
            if (on(5)) k |= KEY.sigR;
            if (on(1)) k |= KEY.brake;
            if (on(3)) k |= KEY.horn;
        } else if (hand === 'right') {
            A.gas = Math.max(A.gas, val(0) < 0.05 ? 0 : val(0));
            if (on(4)) k |= KEY.shiftUp;
            if (on(5)) k |= KEY.shiftDown;
            if (on(1)) k |= KEY.clutch;
            if (on(3)) edges |= EDGE.recentre;
        }
    }

    S.pad = k;
    const pressed = edges & ~S.padPrev;
    S.padPrev = edges;
    if (pressed & EDGE.camera) toggleCamera();
    if (pressed & EDGE.pause) S.dotnet.invokeMethodAsync('TogglePause');
    if (pressed & EDGE.map) toggleMap();
    if (pressed & EDGE.mute) S.muteNote = { muted: toggleMute(), until: performance.now() + 1500 };
    if (pressed & EDGE.recentre) recentreVr();
    if (k || pressed || A.gas) audioStart();
}

/**
 * Keeps the frame rate up on modest GPUs: when frames keep running long, render fewer pixels
 * (down to 0.7 of the screen's); when there is time to spare again, step back up. Changes are
 * at least three seconds apart (each one reallocates the drawing buffers).
 */
function adaptResolution(frameMs, now) {
    if (!S.renderer || S.paused || !(frameMs > 0)) return;
    const P = S.perf ??= { ema: 16.7, max: Math.min(window.devicePixelRatio || 1, 1.75), at: now };
    P.pr ??= P.max;
    P.ema += (Math.min(frameMs, 60) - P.ema) * 0.05;
    // The headset sets its own resolution (three.js refuses a change while it shows the drive).
    if (now - P.at < 3000 || S.renderer.xr.isPresenting) return;
    let pr = P.pr;
    if (P.ema > 25 && pr > 0.7) pr = Math.max(0.7, pr - 0.15);
    else if (P.ema < 17.5 && pr < P.max) pr = Math.min(P.max, pr + 0.1);
    if (pr !== P.pr) {
        P.pr = pr; P.at = now;
        S.renderer.setPixelRatio(pr);
        S.size = null;   // resize() re-applies the drawing-buffer size
    }
}

function resize() {
    const c = S.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    if (w === 0 || h === 0 || S.renderer.xr.isPresenting) return;
    if (S.size?.w !== w || S.size?.h !== h) {
        S.size = { w, h };
        S.renderer.setSize(w, h, false);
        S.camera.aspect = w / h;
        S.camera.updateProjectionMatrix();
        const dpr = window.devicePixelRatio || 1;
        S.minimap.width = Math.round(w * dpr);
        S.minimap.height = Math.round(h * dpr);
    }
}

// ---------------------------------------------------------------- scene setup

function setupRenderer() {
    const r = S.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping; // keeps hues and saturation (ACES washed the city out)
    const T = S.tod;
    r.toneMappingExposure = T.exposure;
    r.shadowMap.enabled = true;
    r.localClippingEnabled = true; // hides the inside of the player's own body in first person
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false; // updated once per frame, then shared by the mirror view

    const scene = new THREE.Scene();
    const horizon = new THREE.Color(T.bottom).clone();
    scene.background = horizon;
    scene.fog = new THREE.Fog(horizon, T.fog[0], T.fog[1]);
    S.scene = scene;

    S.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2500);

    S.hemi = new THREE.HemisphereLight(T.hemiSky, T.hemiGround, T.hemiI);
    scene.add(S.hemi);
    const sun = new THREE.DirectionalLight(T.sun, T.sunI);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 260;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    S.sun = sun;
}

// ---------------------------------------------------------------- static world

function buildWorld() {
    buildSkyAndHills();
    buildClouds();
    buildNightSky(S.sky);
    applyDaylight(G.hour, true);
    buildEnvironment(S.sky);

    // The land, roads and towns come region by region around the driver; the nearest ones now.
    initStreamer(S.dotnet);
    streamTick(G.startX, G.startY, 0, true);

    // Dynamic: route ribbon and destination marker.
    const routeGeo = new THREE.BufferGeometry();
    routeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(ROUTE_VERTS * 3), 3));
    S.route = new THREE.Mesh(routeGeo, new THREE.MeshBasicMaterial({ color: '#3d8bff', transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
    S.route.frustumCulled = false;
    S.route.renderOrder = 2;
    S.scene.add(S.route);

    const dest = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 36, 32, 1, true),
        new THREE.MeshBasicMaterial({ color: '#2ee67a', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.y = 18;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.2, 40),
        new THREE.MeshBasicMaterial({ color: '#2ee67a', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
    const flagTex = canvasTexture(128, 128, (g, w, h) => {
        g.fillStyle = '#12b76a'; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 84px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('B', 64, 70);
    });
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: flagTex, depthTest: false, fog: false }));
    label.scale.set(4, 4, 1); label.position.y = 9; label.renderOrder = 5;
    dest.add(beam, ring, label);
    S.scene.add(dest);
    S.dest = { group: dest, beam, ring, label };

    S.player = makeVehicle(0, 0, G.playerLength, G.playerWidth, 0, true, G.playerCarModel);
    S.special = PLAYER_VEHICLES[G.playerCarModel] ?? null;
    S.cockpit = makeCockpit(G.playerCarModel, G.playerLength, G.playerWidth, G.playerGearbox);
    S.player.group.add(S.cockpit.group);
    initBeams();
    initRoadFx();
    initParkingTarget();
    S.mark = makeMark();
    // The diorama rings the car it follows in mint, as the lesson scenes ring "you". Drawn over the road whatever its
    // camber (anything else that close to the car is either a passing road user or cut away).
    const you = new THREE.Mesh(new THREE.RingGeometry(2.75, 3.05, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#4df0b4', transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, toneMapped: false, fog: false }));
    you.scale.setScalar(Math.max(1, (G.playerLength / 2 + 0.6) / 2.75));
    you.renderOrder = 3;
    you.visible = false;
    S.scene.add(you);
    S.youRing = you;
    S.scene.add(S.mark);
    initRail();
}


function buildSkyAndHills() {
    // Sky dome with a vertical gradient.
    const sky = new THREE.SphereGeometry(1800, 32, 16); // coloured by applyDaylight
    const dome = new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -100; // before the ground layers
    S.scene.add(dome);
    S.sky = dome;

    // Distant hills: two ridgelines fading into the haze (aerial perspective baked into the colours).
    // They travel with the camera, so the horizon is always framed however far the drive goes.
    const haze = new THREE.Color(S.tod.bottom);
    const seed = G.seed % 997;
    S.ridges = new THREE.Group();
    S.scene.add(S.ridges);
    // Faceted ranges: a few uneven rows of peaks and spurs, each face lit from one side.
    const ridge = (d, base, amp, color, fade, phase) => {
        const N = 150, ROWS = 4, pos = [], col = [], P = [], c = new THREE.Color(), rock = new THREE.Color(color);
        const a = new THREE.Vector3(), b = new THREE.Vector3(), lit = new THREE.Vector3(-0.5, 0.75, 0.4).normalize();
        for (let r = 0; r <= ROWS; r++) {
            const row = [];
            for (let i = 0; i < N; i++) {
                const jig = (hash(i, r, phase) - 0.5) * (r && r < ROWS ? 0.8 : 0.3), w = (i + jig + (r % 2) * 0.5) / N * Math.PI * 2;
                const n = Math.sin(w * 3 + phase) * 0.35 + Math.sin(w * 7 + phase * 2.3) * 0.25 + Math.sin(w * 17 + phase * 1.7) * 0.14 + (hash(i, 7, phase) - 0.5) * 0.22;
                const top = Math.max(6, base + amp * (0.5 + n)), k = r / ROWS, rad = d + (k - 1) * amp * 1.6 + (hash(i, r, 3) - 0.5) * amp * 0.5 * (r < ROWS ? 1 : 0.3);
                row.push(new THREE.Vector3(Math.cos(w) * rad, r ? -8 + (top + 8) * Math.pow(k, 1.25) * (r < ROWS ? 0.8 + 0.35 * hash(i, r, 5) : 1) : -8, Math.sin(w) * rad));
            }
            P.push(row);
        }
        const face = (p, q, s) => {
            a.copy(q).sub(p); b.copy(s).sub(p); a.cross(b).normalize();
            if (a.x * p.x + a.z * p.z > 0) a.negate();
            const h = (p.y + q.y + s.y) / 3 / (base + amp), sun = 0.72 + 0.5 * Math.max(-0.3, a.dot(lit));
            c.copy(rock).multiplyScalar(sun).lerp(haze, Math.min(0.95, fade + 0.3 * Math.max(0, 1 - h * 1.6)));
            for (const v of [p, q, s]) { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
        };
        for (let r = 0; r < ROWS; r++) for (let i = 0; i < N; i++) {
            const j = (i + 1) % N, [A, B] = [P[r], P[r + 1]];
            if (r % 2) { face(A[i], A[j], B[j]); face(A[i], B[j], B[i]); } else { face(A[i], A[j], B[i]); face(A[j], B[j], B[i]); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
        m.renderOrder = -90;
        m.frustumCulled = false;
        S.ridges.add(m);
    };
    ridge(1600, 60, 190, '#8f7a6a', 0.5, seed * 0.37);   // far, bluish-grey Atlas foothills
    ridge(1250, 8, 75, '#a98a66', 0.35, seed * 0.91 + 2); // near, ochre hills
}

// ---------------------------------------------------------------- vehicles & pedestrians

// ---------------------------------------------------------------- per-frame rendering

/** The arrow over the road user a question is about. */
function makeMark() {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.8, 20), new THREE.MeshBasicMaterial({ color: '#ffd23f', fog: false }));
    cone.rotation.x = Math.PI;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.8, 40),
        new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
    g.add(cone, ring);
    g.visible = false;
    g.userData = { cone, ring };
    return g;
}
function updateMark(mk, t) {
    const g = S.mark;
    g.visible = mk?.length === 3;
    if (!g.visible) return;
    g.position.set(mk[0], groundBelow(mk[0], mk[1]), mk[1]);
    // Far away it grows a little, so that it stays easy to find.
    const s = Math.max(1, Math.min(3, S.camera.position.distanceTo(g.position) / 28));
    g.userData.cone.scale.setScalar(s);
    g.userData.cone.position.y = mk[2] + 0.5 * s + 0.15 * Math.sin(t * 4);
    g.userData.ring.scale.setScalar(1 + 0.08 * Math.sin(t * 4));
}

function render(plan, t, dt) {
    // Streaming and the road graph work on the plan; what is seen is placed in the world (see warp.js).
    const f = bendFrame(plan), [gx, gy] = plan.p;
    S.bent = f;   // (the camera frames the marked road user where it is seen)
    const [px, py, pa, pspeed] = f.p;
    const still = !!f.fz, look = dt;   // the world stands still behind a question; looking around still works
    if (still) dt = 0;
    if (S.cutTo) { S.cutTo = false; streamTick(gx, gy, 0, true); }
    const steer = f.p[7] ?? 0;
    const frameNo = ++S.frameNo;
    // Something over the car: a hill, or a road on a viaduct.
    S.roofed = Math.max(landBelow(px, py), groundBelow(px, py, true), groundBelow(px, py, false)) > (f.p[8] ?? 0) + 3;
    readWeather(f.w);
    if (f.h !== undefined && applyDaylight(f.h)) buildEnvironment(S.sky);
    updateWeather(dt, t);
    beginFrame();
    updateVehicles(f.v, t, dt, frameNo);
    updatePeds(f.ped, dt, frameNo);

    // Player: front wheels follow the steering; the body sits on the slope.
    // Over a speed bump the body rises and pitches on its springs (Simulation.RideBumps): not smoothed like the slope.
    const heave = f.p[36] ?? 0, jolt = f.p[37] ?? 0;
    const pz = (f.p[8] ?? 0) + heave, ppitch = (f.p[9] ?? 0) + jolt;
    if (S.player.pitch !== undefined) S.player.pitch += jolt - (S.player.jolt ?? 0);
    S.player.jolt = jolt;
    // The body pitches and rolls on its springs (seen from outside; from the seat the horizon does the moving).
    const inSeat = S.modes[S.camMode] === 'cockpit';
    S.pAcc = [f.p[11], f.p[12]];
    if (S.player.bike) S.player.lean = f.p[21] ?? 0;
    poseVehicle(S.player, px, py, pa, pspeed, dt, steer, pz, ppitch, f.p[11] ?? 0, f.p[12] ?? 0, !inSeat);
    const plights = f.p[18] >= 1, pbeam = f.p[18] === 2, disabled = f.p[20] === 1, phazard = f.p[29] === 1;
    const pflags = (f.p[4] < 0 ? 8 : 0) | (f.p[4] > 0 ? 16 : 0) | (f.p[5] ? 4 : 0) | (plights ? 32 : 0) | (disabled || phazard ? 2 : 0);
    setLamps(S.player, pflags, t);
    updateTriangle(f.p);
    updateDamage(f, t, dt);
    updateRoadFx(f, { x: px, y: py, z: pz, ang: pa, speed: pspeed, slip: f.p[15] ?? 0, L: G.playerLength, W: G.playerWidth }, S.actors.vehicles, dt);
    endFrame();
    updateBeams(plights, pbeam);
    updateLampLights(px + 10 * Math.cos(pa), py + 10 * Math.sin(pa));
    updateParkingTarget(f.pk, t);
    updateMark(f.mk, t);
    updateRail(plan.rw, t);
    updateRoadside(plan.rs, t);

    // Build what comes into range, drop what is left behind.
    // (?debug3d: a test can stream somewhere else by setting S.debugAt = [x, y].)
    if (S.debugAt) streamTick(S.debugAt[0], S.debugAt[1], 30, true);
    else streamTick(gx, gy, (S.perf?.ema ?? 0) > 24 ? 3 : 6);   // less at a time when frames run long

    // Traffic lights
    const state = new Map();
    for (let i = 0; i < f.l.length; i += 3) state.set(f.l[i], [f.l[i + 1], f.l[i + 2]]);
    for (const L of allLights()) {
        const st = state.get(L.node);
        const c = st ? st[L.horizontal ? 0 : 1] : -1;
        setLight(L, c === 3 ? (t % 1 < 0.5 ? 1 : -1) : c);   // 3: flashing amber, an officer directs the traffic
    }
    updateParked(px, py);

    // The ribbon is laid again when the route changes, when the car has moved on a little, and now and then (the ground streams in).
    const R0 = S.routeLaid;
    if (!R0 || plan.r.length !== R0.n || Math.hypot(px - R0.x, py - R0.y) > 4 || t - R0.t > 2 || plan.r[2] !== R0.a || plan.r[3] !== R0.b) {
        S.routeLaid = { n: plan.r.length, x: px, y: py, t, a: plan.r[2], b: plan.r[3] };
        updateRoute(f.r);
    }
    S.dest.group.visible = f.d.length > 0;   // a practice lap has no destination
    const [dx, dy] = f.d.length ? f.d : [px, py];
    // The marker's ground is known once its region has streamed in: look again now and then.
    if (S.dest.x !== dx || S.dest.y !== dy || frameNo % 30 === 0) { S.dest.x = dx; S.dest.y = dy; S.dest.ground = groundBelow(dx, dy); }
    S.dest.group.position.set(dx, S.dest.ground, dy);
    S.dest.beam.material.opacity = 0.16 + 0.08 * Math.sin(t * 3);
    S.dest.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 4));
    S.dest.label.position.y = 9 + Math.sin(t * 2) * 0.5;

    updateCamera(px, py, pa, pspeed, look, f.p[7] ?? 0, pz);
    if (S.debugCam) { const d = S.debugCam; S.camera.position.set(d[0], d[1], d[2]); S.camera.lookAt(d[3], d[4], d[5]); }

    // Keep the shadow map centred just ahead of the player (in the diorama, on the middle of the view, and as wide as it).
    const isoLook = S.modes[S.camMode] === 'iso' ? S.cam.isoLook : null;
    const ax = isoLook ? isoLook.x : px + Math.cos(pa) * 25, az = isoLook ? isoLook.z : py + Math.sin(pa) * 25;
    const reach = isoLook ? Math.round(Math.min(170, Math.max(75, S.cam.isoDist * 0.55)) / 5) * 5 : 75, sc = S.sun.shadow.camera;
    if (sc.right !== reach) { sc.left = sc.bottom = -reach; sc.right = sc.top = reach; sc.far = 260 + reach; sc.updateProjectionMatrix(); }
    const [ox, oy, oz] = S.tod.off;
    S.sun.position.set(ax + ox, oy + pz, az + oz);
    S.sun.target.position.set(ax, pz, az);
    S.sun.target.updateMatrixWorld();
    S.sky.position.copy(S.camera.position);
    S.ridges.position.set(S.camera.position.x, S.camera.position.y - 12, S.camera.position.z);
    S.clouds?.position.set(S.camera.position.x, 0, S.camera.position.z);

    // When frames run long the shadows are drawn every other one.
    S.renderer.shadowMap.needsUpdate = (S.perf?.ema ?? 0) < 24 || frameNo % 2 === 0;
    if (S.modes[S.camMode] === 'cockpit') {
        renderMirror();
        updateCluster(f, t);
        drawNavScreen(f, gx, gy);
    }
    updateVrPanel(performance.now());
    S.renderer.render(S.scene, vrActive() ? vrCamera() : S.camera);
    audioUpdate(dt, t, { x: px, y: py, a: pa, speed: pspeed, signal: f.p[4], keys: S.paused ? 0 : (S.keys | S.touch | S.pad),
        enginePitch: S.special?.pitch, sand: f.p[23], flags: f.p[24], braking: f.p[5] === 1, rpm: f.p[13], gear: f.p[14], slip: f.p[15], throttle: f.p[16], weather: WX, inside: inSeat && !S.special?.bike },
        S.actors.vehicles, pa + (S.modes[S.camMode] === 'cockpit' ? S.look.yaw : 0), S.paused || still);
    drawMinimap(f, gx, gy);
    drawRouteOverview(S.fullMapCanvas, plan, S.dotnet);
    drawHint();
    drawMuteNote();
}

const ROUTE_VERTS = 2400;
function updateRoute(r) {
    const geo = S.route.geometry, arr = geo.attributes.position.array;
    const pts = [];
    for (let i = 0; i + 1 < r.length; i += 2) {
        const p = [r[i], r[i + 1]];
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.5) pts.push(p);
    }
    // Cut long legs into short pieces so the ribbon follows hills and ramps.
    const fine = [];
    for (let k = 0; k < pts.length; k++) {
        if (k > 0) {
            const [ax, az] = pts[k - 1], [bx, bz] = pts[k];
            const L = Math.hypot(bx - ax, bz - az), m = Math.floor(L / 6);
            for (let q = 1; q < m; q++) fine.push([ax + (bx - ax) * q / m, az + (bz - az) * q / m]);
        }
        fine.push(pts[k]);
    }
    pts.length = 0;
    // (Where roads cross at different heights, the one the route follows.)
    fine.forEach((p, k) => {
        const q = fine[k + 1] ?? p, o = fine[k - 1] ?? p;
        p.push(groundBelow(p[0], p[1], Math.abs(q[0] - o[0]) > Math.abs(q[1] - o[1]))); pts.push(p);
    });
    let n = 0;
    const W = 0.55, Y = 0.07;
    for (let k = 0; k + 1 < pts.length && n < ROUTE_VERTS - 6; k++) {
        const [x0, z0, y0] = pts[k], [x1, z1, y1] = pts[k + 1];
        const L = Math.hypot(x1 - x0, z1 - z0);
        const nx = -(z1 - z0) / L * W, nz = (x1 - x0) / L * W;
        // Extend each segment by its half-width so corners overlap instead of leaving gaps.
        const ex = (x1 - x0) / L * W, ez = (z1 - z0) / L * W;
        const a = [x0 - ex, z0 - ez], b = [x1 + (k + 2 < pts.length ? ex : 0), z1 + (k + 2 < pts.length ? ez : 0)];
        const quad = [[a[0] - nx, a[1] - nz], [b[0] - nx, b[1] - nz], [b[0] + nx, b[1] + nz], [a[0] - nx, a[1] - nz], [b[0] + nx, b[1] + nz], [a[0] + nx, a[1] + nz]];
        const hy = [y0, y1, y1, y0, y1, y0];
        quad.forEach(([x, z], q) => { arr[n * 3] = x; arr[n * 3 + 1] = hy[q] + Y; arr[n * 3 + 2] = z; n++; });
    }
    geo.attributes.position.needsUpdate = true;
    geo.setDrawRange(0, n);
}

const AXIS_X = new THREE.Vector3(1, 0, 0);
const tmpEye = new THREE.Vector3(), tmpDir = new THREE.Vector3();
function updateCamera(px, py, pa, pspeed, dt, steer, pz = 0) {
    const cam = S.camera, c = S.cam;
    const mode = S.modes[S.camMode];
    if (!c.init) { c.yaw = pa; c.init = true; c.speed = pspeed; c.surge = 0; dt = 1; }
    // Chase-cam heading follows the car smoothly.
    let d = pa - c.yaw;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    c.yaw += d * (1 - Math.exp(-dt * 5));

    const spd = Math.min(Math.abs(pspeed), 22);
    const inCar = mode === 'cockpit';
    let fov;
    cam.up.set(0, 1, 0);
    CUT.uOn.value = mode === 'iso' ? 1 : 0;
    S.youRing.visible = mode === 'iso';
    if (mode === 'iso') S.youRing.position.set(px, pz + 0.22, py);
    if (mode === 'iso') {
        // A diorama: far away with a long lens, so that the view is nearly isometric; the angle stays put whichever
        // way the car turns (turnView swings it round a quarter at a time), and the camera glides after the car.
        const I = S.iso, elev = ISO_ELEV;
        let dy = I.turn * Math.PI * 2 - I.yaw;
        I.yaw += dy * (dt >= 1 ? 1 : 1 - Math.exp(-dt * 4));
        c.z = c.z === undefined || dt >= 1 ? pz : c.z + (pz - c.z) * (1 - Math.exp(-dt * 3));
        const target = tmpEye.set(px + Math.cos(pa) * Math.min(spd, 14) * 0.5, c.z, py + Math.sin(pa) * Math.min(spd, 14) * 0.5);
        // Behind a question, both the car and the road user it is about are in the picture.
        const mk = S.bent?.fz ? S.bent.mk : null;
        let fit = 1;
        if (mk?.length === 3 && Math.hypot(mk[0] - px, mk[1] - py) < 70) {
            target.set((px + mk[0]) / 2, c.z, (py + mk[1]) / 2);
            // Far apart, the two would not both fit above the panel: step back until they do.
            fit = Math.min(2, Math.max(1, Math.hypot(mk[0] - px, mk[1] - py) / 20));
        }
        I.fit = (I.fit ?? 1) + (fit - (I.fit ?? 1)) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * 3));
        const dist = 150 * I.zoom * I.fit;
        if (dt >= 1 || !c.isoAt) c.isoAt = target.clone(); else c.isoAt.lerp(target, 1 - Math.exp(-dt * 3.5));
        // Behind a question (the world stands still) the car moves up the picture, clear of the panel at the bottom.
        I.lift = (I.lift ?? 0) + ((S.frame?.fz ? 1 : 0) - (I.lift ?? 0)) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * 3));
        const back = dist * 0.11 * I.lift;
        // Dragged off the car, the view stays put while the world stands still behind a question (to look round the
        // scene); on the road it drifts back over the car a few seconds after the last drag. A new question brings it back.
        const fz = !!S.frame?.fz;
        if (fz && !I.wasFz) I.home = true;
        I.wasFz = fz;
        if (!I.drag.size && (I.home || (!fz && performance.now() - I.moved > 5000)) && (I.pan.x || I.pan.y)) {
            I.pan.multiplyScalar(dt >= 1 ? 0 : Math.exp(-dt * 3.5));
            if (I.pan.lengthSq() < 0.04) I.pan.set(0, 0);
        }
        if (!I.pan.x && !I.pan.y) I.home = false;
        const at = tmpDir.set(c.isoAt.x + I.pan.x + Math.cos(I.yaw) * back, c.isoAt.y, c.isoAt.z + I.pan.y + Math.sin(I.yaw) * back);
        // A crash shakes the picture, dying away.
        const sh = I.shake > 0.01 ? I.shake * Math.sin(performance.now() * 0.06) * 1.6 : 0;
        I.shake *= Math.exp(-(dt > 0 && dt < 1 ? dt : 0.016) * 3);
        cam.position.set(at.x + Math.cos(I.yaw) * Math.cos(elev) * dist + sh, at.y + Math.sin(elev) * dist, at.z + Math.sin(I.yaw) * Math.cos(elev) * dist - sh);
        cam.lookAt(at.x + sh * 0.3, at.y, at.z);
        fov = 22;
        c.isoDist = dist;
        (c.isoLook ??= new THREE.Vector3()).copy(at);
        // Whatever stands between the camera and the car is cut away (diorama.js); and round the road user a question is
        // about, or round the middle of the view when it has been dragged off the car.
        CUT.uCam.value.copy(cam.position);
        CUT.uA.value.set(px, pz + 0.5, py);
        if (S.mark.visible) CUT.uB.value.copy(S.mark.position).y += 0.5;
        else if (I.pan.lengthSq() > 9) CUT.uB.value.set(at.x, groundBelow(at.x, at.z) + 0.5, at.z);
        else CUT.uB.value.copy(CUT.uA.value);
    } else if (mode === 'chase') {
        // Further back and higher for a long vehicle, closer for a motorcycle.
        const extra = S.special ? G.playerLength - 4.6 : 0;
        const back = 7.5 + spd * 0.08 + extra * 0.9, height = 3.1 + spd * 0.03 + Math.max(0, extra) * 0.5;
        const fx = Math.cos(c.yaw), fz = Math.sin(c.yaw);
        c.z = c.z === undefined || dt >= 1 ? pz : c.z + (pz - c.z) * (1 - Math.exp(-dt * 6));
        const target = new THREE.Vector3(px - fx * back, c.z + height, py - fz * back);
        if (dt >= 1) c.pos.copy(target); else c.pos.lerp(target, 1 - Math.exp(-dt * 10));
        cam.position.copy(c.pos);
        cam.lookAt(px + fx * 6, pz + 1.1, py + fz * 6);
        fov = 60 + spd * 0.4;
    } else if (inCar) {
        const L = S.look;
        // In a headset the head itself looks round (pitch measured from the usual gaze, as the mirror angles are).
        const vr = vrLook();
        if (vr) { L.yaw = vr.yaw; L.pitch = vr.pitch - (S.cockpit.gaze ?? -0.05); } else updateLook(dt);
        // Head sways a little with acceleration and braking.
        // (and sideways in bends: the body leans out, so does the head).
        // Not in a headset: a view that moves without the head turns the stomach.
        if (vr) c.surge = c.sway = 0;
        else if (dt > 0 && dt < 1) {
            const accel = S.pAcc?.[0] ?? (pspeed - c.speed) / dt, lat = S.pAcc?.[1] ?? 0;
            c.surge += (Math.max(-8, Math.min(6, accel)) * -0.007 - c.surge) * (1 - Math.exp(-dt * 6));
            c.sway = (c.sway ?? 0) + (Math.max(-8, Math.min(8, lat)) * -0.006 - (c.sway ?? 0)) * (1 - Math.exp(-dt * 5));
        }
        c.speed = pspeed;
        // Morocco drives on the right: the driver sits on the left (-Z side of the car).
        // Leaning slightly towards where you look, as a real driver checking a junction would.
        // The eye and gaze are in the car's frame, so the view tilts with the car on a slope.
        const [eyeX, eyeY, eyeZ] = S.cockpit.eye;
        const ex = eyeX + c.surge + Math.abs(L.yaw) * 0.04, ez = eyeZ + Math.sin(L.yaw) * 0.09 + (c.sway ?? 0), ey = eyeY;
        const M = S.player.group.matrix;
        // On a motorcycle the rider, the handlebars and (partly) the horizon lean with the machine.
        const bank = S.special?.bike && !vr ? S.player.br : 0;
        // ABS shudders through the pedal and the seat.
        if ((f24() & 1) && Math.abs(pspeed) > 2 && !vr) { c.shake = (c.shake ?? 0) + 1; } else c.shake = 0;
        const judder = c.shake ? Math.sin(c.shake * 2.1) * 0.004 : 0;
        S.cockpit.group.rotation.x = bank;
        cam.position.copy(tmpEye.set(ex, ey + judder, ez).applyAxisAngle(AXIS_X, bank).applyMatrix4(M));
        // Eyes lead into a turn a little, as a driver looks where the car is going.
        c.lean += (steer * 0.25 * Math.min(1, Math.abs(pspeed) / 4) - c.lean) * (1 - Math.exp(-dt * 4));
        const a = L.yaw + c.lean, p = L.pitch + (S.cockpit.gaze ?? -0.05);
        tmpDir.set(Math.cos(a) * Math.cos(p), Math.sin(p), Math.sin(a) * Math.cos(p)).transformDirection(M);
        cam.lookAt(cam.position.x + tmpDir.x, cam.position.y + tmpDir.y, cam.position.z + tmpDir.z);
        if (bank) cam.rotateZ(-bank * 0.5 * Math.cos(a));
        fov = 60 + spd * 0.15;
        S.cockpit.steer(steer);
        if (vr) placeRig(M, S.cockpit.eye);
    } else {
        cam.up.set(Math.cos(c.yaw), 0, Math.sin(c.yaw));
        cam.position.set(px + Math.cos(c.yaw) * 6, pz + 58, py + Math.sin(c.yaw) * 6);
        cam.lookAt(px + Math.cos(c.yaw) * 6, pz, py + Math.sin(c.yaw) * 6);
        fov = 50;
    }
    const P = S.player;
    if (P.roof) P.roof.visible = !inCar;
    if (P.hideBody) P.body.visible = !inCar;
    clipCabin(P, inCar);
    if (P.roofSign) P.roofSign.visible = !inCar;
    S.cockpit.group.visible = inCar;
    // Seen from above, whatever is over the car (a hill, the expressway) is cut away.
    // (from the diorama view too: under a hill or a viaduct, all that is between the camera and the car is cut away)
    const near = inCar ? 0.05 : mode === 'top' && S.roofed ? 54 : mode === 'iso' ? (S.roofed ? c.isoDist - 14 : 2) : 0.3;
    if (mode === 'iso') {
        // The haze starts round the car, not at the camera far above it; thick fog still hides what lies beyond.
        const [f0, f1] = S.tod.fog;
        S.scene.fog.near = c.isoDist * 0.85 + f0;
        S.scene.fog.far = c.isoDist + Math.max(f1, 120);
    }
    if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4 + 0.05); cam.updateProjectionMatrix(); }
}

/** The warning lights of the frame being drawn. */
const f24 = () => S.frame?.p[24] ?? 0;

function updateLook(dt) {
    const L = S.look, lk = S.lookKeys | S.padLook;   // the keyboard's look keys, and a wheel's buttons for them
    const glance = (lk & 1 ? -1.6 : 0) + (lk & 2 ? 1.6 : 0);
    const mirror = MIRROR_LOOK[lk & 4 || lk & 8 || lk & 16];
    const locked = document.pointerLockElement === S.canvas;
    if (mirror) {
        const k = 1 - Math.exp(-dt * 14);
        L.yaw += (mirror[0] - L.yaw) * k; L.pitch += (mirror[1] - L.pitch) * k;
    } else if (lk & 3) {
        L.yaw += (glance - L.yaw) * (1 - Math.exp(-dt * 9));
    } else if (!locked || performance.now() - L.lastMove > 1200) {
        // Eyes drift back to the road when you stop looking around.
        const k = Math.exp(-dt * 2.8);
        L.yaw *= k; L.pitch *= k;
    }
}

/** First-person hint at the bottom of the view until the player has used mouse look. */
function drawMuteNote() {
    const n = S.muteNote;
    if (!n || performance.now() > n.until) return;
    const ctx = S.mctx, dpr = window.devicePixelRatio || 1;
    const text = n.muted ? 'Sound off (N)' : 'Sound on (N)';
    ctx.font = `bold ${14 * dpr}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 28 * dpr, h = 32 * dpr;
    const x = (S.minimap.width - w) / 2, y = 18 * dpr;
    ctx.fillStyle = 'rgba(15, 23, 34, 0.8)';
    roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, S.minimap.width / 2, y + h / 2);
}

function drawHint() {
    if (S.modes[S.camMode] !== 'cockpit' || S.paused || vrActive()) return;
    if (document.pointerLockElement === S.canvas) { S.hintDone = true; return; }
    if (S.hintDone || !window.matchMedia?.('(pointer: fine)').matches) return;
    const ctx = S.mctx, dpr = window.devicePixelRatio || 1;
    const text = 'Click the view to look around with the mouse  ·  J / L look over your shoulder  ·  1 / 2 / 3 mirrors  ·  C camera';
    ctx.font = `${13 * dpr}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 28 * dpr, h = 30 * dpr;
    const x = (S.minimap.width - w) / 2, y = S.minimap.height - h - 18 * dpr;
    ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
    roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, S.minimap.width / 2, y + h / 2);
}

// ---------------------------------------------------------------- navigation screen (cockpit)

/** The next turn on the route: its distance along the route and the angle turned (+ right, - left), or null. */
function nextTurn(r) {
    // Resample every 5 m so that curves made of many short legs read the same as sharp corners.
    const pts = [[r[0], r[1]]], at = [0];
    let run = 0, carry = 0;
    for (let i = 2; i + 1 < r.length; i += 2) {
        const ax = r[i - 2], ay = r[i - 1], len = Math.hypot(r[i] - ax, r[i + 1] - ay);
        for (let d = 5 - carry; d <= len; d += 5) { pts.push([ax + (r[i] - ax) * d / len, ay + (r[i + 1] - ay) * d / len]); at.push(run + d); }
        carry = (carry + len) % 5; run += len;
        if (run > 2000) break;
    }
    const dir = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
    const bend = k => { let d = dir(pts[k], pts[k + 3]) - dir(pts[k - 3], pts[k]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    for (let k = 3; k + 3 < pts.length; k++) {
        if (Math.abs(bend(k)) < 0.6) continue;
        // The corner is where the bend is sharpest; the whole turn is measured across it.
        let best = k;
        for (let j = k + 1; j < Math.min(k + 6, pts.length - 3); j++) if (Math.abs(bend(j)) > Math.abs(bend(best))) best = j;
        const a = Math.max(0, best - 5), b = Math.min(pts.length - 1, best + 5);
        let turn = dir(pts[best], pts[b]) - dir(pts[a], pts[best]);
        while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
        return { dist: at[best], turn };
    }
    return null;
}

const fmtDist = m => m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;

/** The centre screen: a heading-up map of the roads round the car with the route on it, the next turn and the clock. */
function drawNavScreen(f, gx, gy) {
    const N = S.cockpit?.nav;
    if (!N || (N.tick++ % 4) !== 0) return;
    const g = N.ctx, W = N.canvas.width, H = N.canvas.height, MW = 396;
    const [px, py, pa] = f.p;
    const route = f.r && f.r.length >= 4 ? f.r : null;
    N.mesh.material.color.setScalar(1 - 0.45 * NIGHT.value);

    // ---- map: heading up, the car low in the frame so more of the road ahead shows
    g.fillStyle = '#1d2329'; g.fillRect(0, 0, MW, H);
    const span = 320, sc = MW / span, cx = MW / 2, cy = H * 0.72;
    g.save();
    g.beginPath(); g.rect(0, 0, MW, H); g.clip();
    g.translate(cx, cy); g.rotate(-pa - Math.PI / 2); g.scale(sc, sc); g.translate(-px, -py);
    const id = v => v, reach = span * 0.9;
    const near = e => !(Math.max(e.ax, e.bx) < gx - reach || Math.min(e.ax, e.bx) > gx + reach || Math.max(e.ay, e.by) < gy - reach || Math.min(e.ay, e.by) > gy + reach);
    const roads = [...G.E.values()].filter(near);
    g.lineCap = 'round'; g.lineJoin = 'round';
    // Casing, then the road: motorways and main roads lighter and wider.
    for (const pass of [0, 1]) for (const e of roads) {
        const major = e.zone === ZONE.motorway || e.median > 0 || e.st === ST.viaduct;
        g.strokeStyle = pass ? (major ? '#7d8a96' : '#566370') : '#12171b';
        g.lineWidth = Math.max(2.2 / sc, e.half * 2) + (pass ? 0 : 3 / sc);
        g.setLineDash(pass && isTunnel(e) ? [6 / sc, 5 / sc] : []);
        g.beginPath(); traceLine(g, e.ax, e.ay, e.bx, e.by, id, id); g.stroke();
    }
    g.setLineDash([]);
    g.strokeStyle = '#566370'; g.lineWidth = 4;
    for (const n of G.N.values()) if (n.used && n.ring && Math.abs(n.x - gx) < reach && Math.abs(n.y - gy) < reach) { const [x, y] = toWorld(n.x, n.y); g.beginPath(); g.arc(x, y, n.rOut - 3, 0, Math.PI * 2); g.stroke(); }
    if (route) {
        for (const [c, w] of [['#0f3a63', 11 / sc], ['#4aa8ff', 7 / sc]]) {
            g.strokeStyle = c; g.lineWidth = w;
            g.beginPath(); g.moveTo(route[0], route[1]);
            for (let i = 2; i + 1 < route.length; i += 2) g.lineTo(route[i], route[i + 1]);
            g.stroke();
        }
    }
    if (f.d.length) {
        g.fillStyle = '#2ecc71'; g.strokeStyle = '#0d1f14'; g.lineWidth = 2 / sc;
        g.beginPath(); g.arc(f.d[0], f.d[1], 7 / sc, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.restore();
    // The car: an arrow pointing up the screen.
    g.fillStyle = '#ffffff'; g.strokeStyle = '#0f3a63'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx, cy - 16); g.lineTo(cx + 12, cy + 13); g.lineTo(cx, cy + 6); g.lineTo(cx - 12, cy + 13); g.closePath(); g.fill(); g.stroke();
    // North, and the name of the place.
    const nx = 30, ny = 30;   // north is world -y, as on the minimap
    g.fillStyle = 'rgba(18,23,27,0.85)'; g.beginPath(); g.arc(nx, ny, 19, 0, Math.PI * 2); g.fill();
    g.save(); g.translate(nx, ny); g.rotate(-pa - Math.PI / 2);
    g.fillStyle = '#e2483d'; g.beginPath(); g.moveTo(0, -14); g.lineTo(6, 0); g.lineTo(-6, 0); g.fill();
    g.fillStyle = '#c9d0d4'; g.beginPath(); g.moveTo(0, 14); g.lineTo(6, 0); g.lineTo(-6, 0); g.fill();
    g.restore();
    const place = placeName(gx, gy);
    if (place) {
        g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const w = Math.min(MW - 20, g.measureText(place).width + 28);
        g.fillStyle = 'rgba(18,23,27,0.85)'; roundRect(g, cx - w / 2, H - 42, w, 32, 8); g.fill();
        g.fillStyle = '#eef1f2'; g.fillText(place, cx, H - 26, MW - 40);
    }

    // ---- side panel: clock, next turn, distance left
    g.fillStyle = '#252c32'; g.fillRect(MW, 0, W - MW, H);
    g.fillStyle = '#3b454d'; g.fillRect(MW, 0, 2, H);
    const PX = MW + (W - MW) / 2, hour = f.h ?? G.hour ?? 12;
    const hh = Math.floor(hour) % 24, mm = Math.floor((hour % 1) * 60);
    g.fillStyle = '#c9d0d4'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, PX, 34);
    g.fillStyle = '#3b454d'; g.fillRect(MW + 18, 62, W - MW - 36, 2);
    let left = 0;
    if (route) for (let i = 2; i + 1 < route.length; i += 2) left += Math.hypot(route[i] - route[i - 2], route[i + 1] - route[i - 1]);
    const turn = route ? nextTurn(route) : null;
    if (turn && turn.dist < left - 15) {
        // An arrow bent the way of the turn: up the stem, then off at the turn's angle.
        const a = Math.max(-2.4, Math.min(2.4, turn.turn)), bx = PX, by = 150;
        g.strokeStyle = '#eef1f2'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round';
        const ex = bx + Math.sin(a) * 40, ey = by - Math.cos(a) * 40;
        g.beginPath(); g.moveTo(bx, by + 46); g.lineTo(bx, by); g.lineTo(ex, ey); g.stroke();
        g.fillStyle = '#eef1f2'; g.save(); g.translate(ex, ey); g.rotate(a);
        g.beginPath(); g.moveTo(0, -16); g.lineTo(15, 4); g.lineTo(-15, 4); g.fill(); g.restore();
        g.font = 'bold 34px Arial'; g.fillText(fmtDist(turn.dist), PX, 228);
    } else if (route) {
        g.strokeStyle = '#eef1f2'; g.lineWidth = 12; g.lineCap = 'round';
        g.beginPath(); g.moveTo(PX, 196); g.lineTo(PX, 112); g.stroke();
        g.fillStyle = '#eef1f2'; g.beginPath(); g.moveTo(PX, 92); g.lineTo(PX + 16, 114); g.lineTo(PX - 16, 114); g.fill();
        g.font = 'bold 34px Arial'; g.fillText(f.d.length ? fmtDist(left) : '', PX, 228);
    } else {
        g.fillStyle = '#7d8a96'; g.font = 'bold 22px Arial'; g.fillText('—', PX, 160);
    }
    if (route && f.d.length) {
        g.fillStyle = '#3b454d'; g.fillRect(MW + 18, 258, W - MW - 36, 2);
        g.fillStyle = '#2ecc71'; g.beginPath(); g.arc(MW + 34, 292, 8, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#c9d0d4'; g.font = 'bold 26px Arial'; g.textAlign = 'left';
        g.fillText(fmtDist(left), MW + 52, 293);
    }
    N.tex.needsUpdate = true;
}

// ---------------------------------------------------------------- minimap (2D overlay)

function createMinimap() {
    const c = document.createElement('canvas');
    c.className = 'drive-minimap';
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    S.canvas.insertAdjacentElement('afterend', c);
    S.minimap = c;
    S.mctx = c.getContext('2d');
}

const MAP_ZONE = ['rgba(210,196,170,0.22)', 'rgba(150,170,90,0.28)', 'rgba(160,105,80,0.38)', 'rgba(120,130,150,0.25)'];

/** Map centred on the car, north up, about 800 m across, with the name of the town you are in. */
function drawMinimap(f, gx, gy) {
    const ctx = S.mctx;
    const W = S.minimap.width, H = S.minimap.height, dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, W, H);
    if (!S.showMap) return;
    // On touch screens the map sits above the pedals and shrinks to leave the road visible.
    const touch = matchMedia('(pointer: coarse)').matches;
    const slot = touch ? minimapSlot(W, H, dpr) : null;
    const size = slot ? slot.size : Math.min(260 * dpr, W * 0.3), span = 800, sc = size / span;
    const ox = slot ? slot.ox : W - size - 16 * dpr, oy = slot ? slot.oy : H - size - 16 * dpr;
    const [px, py, pa] = f.p;
    const X = x => ox + size / 2 + (x - px) * sc, Y = y => oy + size / 2 + (y - py) * sc;
    ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
    roundRect(ctx, ox - 8 * dpr, oy - 8 * dpr, size + 16 * dpr, size + 16 * dpr, 10 * dpr); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
    // Landscape: town, fields, mountain, motorway; built-up blocks a little brighter.
    const B = G.block, half = span / 2;
    for (let cj = Math.floor((gy - half) / B) - 1; cj <= Math.floor((gy + half) / B) + 1; cj++)
        for (let ci = Math.floor((gx - half) / B) - 1; ci <= Math.floor((gx + half) / B) + 1; ci++) {
            const c = cellInfo(ci, cj);
            if (!c) continue;
            ctx.fillStyle = c.f === FEATURE.park ? 'rgba(96,160,84,0.75)' : c.u >= 2 || c.f === FEATURE.river ? 'rgba(225,212,190,0.34)' : MAP_ZONE[c.z] ?? MAP_ZONE[0];
            ctx.beginPath();
            [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], k) => { const [x, y] = toWorld((ci + u) * B, (cj + v) * B); k ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); });
            ctx.fill();
            if (c.f === FEATURE.river) {
                ctx.strokeStyle = '#4d97bd'; ctx.lineWidth = 42 * sc; ctx.lineCap = 'butt';
                ctx.beginPath(); traceLine(ctx, (ci + 0.5) * B, cj * B - 2, (ci + 0.5) * B, (cj + 1) * B + 2, X, Y); ctx.stroke();
            }
        }
    ctx.lineCap = 'round';
    const raised = [];
    for (const e of G.E.values()) {
        const r = half + 30;
        if (Math.max(e.ax, e.bx) < gx - r || Math.min(e.ax, e.bx) > gx + r || Math.max(e.ay, e.by) < gy - r || Math.min(e.ay, e.by) > gy + r) continue;
        if (e.st === ST.viaduct) { raised.push(e); continue; }
        ctx.setLineDash(isTunnel(e) ? [3 * dpr, 4 * dpr] : []);
        ctx.strokeStyle = e.zone === ZONE.motorway ? '#c9d2dc' : e.zone === ZONE.mountain ? '#c7a58a' : e.median > 0 ? '#aab4bf' : '#8b97a4';
        ctx.lineWidth = Math.max(1.2, e.half * 2 * sc);
        ctx.beginPath(); traceLine(ctx, e.ax, e.ay, e.bx, e.by, X, Y); ctx.stroke();
    }
    ctx.setLineDash([]);
    // The expressway lies over the streets: a dark edge shows where it passes above them.
    for (const [c, k] of [['#1c2733', 8], ['#f0b84a', 0]]) for (const e of raised) {
        ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.2, (e.half * 2 + k) * sc); ctx.lineCap = k ? 'butt' : 'round';
        ctx.beginPath(); traceLine(ctx, e.ax, e.ay, e.bx, e.by, X, Y); ctx.stroke();
    }
    ctx.strokeStyle = '#8b97a4'; ctx.lineWidth = Math.max(1.2, 4 * sc);
    for (const n of G.N.values()) if (n.used && n.ring && Math.abs(n.x - gx) < half && Math.abs(n.y - gy) < half) { const [x, y] = toWorld(n.x, n.y); ctx.beginPath(); ctx.arc(X(x), Y(y), (n.rOut - 3) * sc, 0, Math.PI * 2); ctx.stroke(); }
    if (f.r && f.r.length >= 4) {
        ctx.strokeStyle = '#409cff'; ctx.lineWidth = Math.max(2.5 * dpr, 6 * sc);
        ctx.beginPath(); ctx.moveTo(X(f.r[0]), Y(f.r[1]));
        for (let i = 2; i < f.r.length; i += 2) ctx.lineTo(X(f.r[i]), Y(f.r[i + 1]));
        ctx.stroke();
    }
    ctx.restore();
    // Destination: on the map, or pinned to its edge in the right direction.
    if (f.d.length) {
    const ddx = f.d[0] - px, ddy = f.d[1] - py, far = Math.max(Math.abs(ddx), Math.abs(ddy)) / (half - 12 / sc);
    const k = far > 1 ? 1 / far : 1;
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath(); ctx.arc(X(px + ddx * k), Y(py + ddy * k), 5 * dpr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.translate(X(px), Y(py)); ctx.rotate(pa);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c8102e'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(7 * dpr, 0); ctx.lineTo(-5 * dpr, -5 * dpr); ctx.lineTo(-2 * dpr, 0); ctx.lineTo(-5 * dpr, 5 * dpr); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    const name = placeName(gx, gy);
    if (name) {
        ctx.font = `bold ${12 * dpr}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
        const w = ctx.measureText(name).width + 16 * dpr;
        const ny = slot?.labelInside ? oy + 5 * dpr : oy - 31 * dpr;
        roundRect(ctx, ox - 8 * dpr, ny - 5 * dpr, w, 22 * dpr, 6 * dpr); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(name, ox, ny);
    }
}

/** The warning triangle the learner sets down behind a broken-down vehicle (frame player row 31..34). */
function updateTriangle(p) {
    const on = p[31] === 1;
    if (!on) { if (S.triangle) S.triangle.visible = false; return; }
    if (!S.triangle || S.triangle.parent !== S.scene) {
        const outer = new THREE.Shape([[-0.25, 0], [0.25, 0], [0, 0.44]].map(([x, y]) => new THREE.Vector2(x, y)));
        outer.holes.push(new THREE.Path([[-0.15, 0.05], [0.15, 0.05], [0, 0.31]].map(([x, y]) => new THREE.Vector2(x, y))));
        const geo = new THREE.ExtrudeGeometry(outer, { depth: 0.02, bevelEnabled: false });
        const red = new THREE.MeshStandardMaterial({ color: '#d42020', emissive: '#ff2a1a', emissiveIntensity: 0.35, roughness: 0.4 });
        const g = new THREE.Group();
        const face = new THREE.Mesh(geo, red); face.castShadow = true; face.position.y = 0.06; face.rotation.x = -0.12;
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.34), new THREE.MeshStandardMaterial({ color: '#2a2a2a' }));
        foot.position.y = 0.03;
        g.add(face, foot);
        S.scene.add(g);
        S.triangle = g;
    }
    const [x, y] = toWorld(p[32], p[33]);
    S.triangle.visible = true;
    S.triangle.position.set(x, groundAt(x, y) + 0.02, y);
    S.triangle.rotation.y = -p[34] + Math.PI / 2;
}
