// ElDriving live-drive renderer: input + 3D drawing (three.js, WebGL).
// All simulation and evaluation happens in .NET (WebAssembly); this module only
// collects keys, asks .NET for the next frame and draws it.
//
// World mapping: simulation (x, y) with y pointing "down" on the map becomes
// three.js (x, height, y). A simulation heading angle a becomes rotation.y = -a,
// so every model is built facing +X with its right-hand side on +Z.

import { THREE, setState, KEY, UP, UNIT_BOX, Builder, roundRect, canvasTexture, clearMaterials } from './drive/core.js';
import { carGeom, loft } from './drive/models.js';
import { initActors, makeVehicle, setLamps, poseVehicle, clipCabin, updateVehicles, updatePeds, beginFrame, endFrame } from './drive/actors.js';
import { buildEnvironment, buildClouds, updateParked, resetParked } from './drive/world.js';
import { resetStaticCars } from './drive/models.js';
import { groundAt } from './drive/terrain.js';
import { skyAt, applyDaylight, buildNightSky } from './drive/daylight.js';
import { updateDamage, resetDamage, updateBeams, initBeams, resetBeams } from './drive/damage.js';
import { initParkingTarget, updateParkingTarget, resetParkingTarget } from './drive/parking.js';
import { G, ZONE, initWorld, cellInfo } from './drive/worlddata.js';
import { initStreamer, streamTick, allLights, placeName, disposeRegions } from './drive/stream.js';
import { setLight, resetLamps } from './drive/streets.js';
import { audioStart, audioStop, audioUpdate, toggleMute } from './drive/audio.js';
import { readWeather, updateWeather, resetWeather, WX } from './drive/weather.js';
import { actionForCode } from './drive/keybindings.js';
import { drawRouteOverview } from './drive/overview.js';

const CAMERA_MODES = ['cockpit', 'chase', 'top']; // first-person by default

let S = null;
let fallback = null;

// ---------------------------------------------------------------- public API

export async function start(canvas, dotnet, worldJson) {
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
        showFallbackNotice(canvas);
        return fallback.start(canvas, dotnet, worldJson);
    }
    fallback = null;
    const world = initWorld(JSON.parse(worldJson));
    S = {
        canvas, dotnet, world, renderer,
        keys: 0, touch: 0, paused: false, last: performance.now(), frame: null, fullMapCanvas: null,
        raf: 0, showMap: true, camMode: 0, pad: 0, padPrev: 0, frameNo: 0,
        cam: { yaw: 0, init: false, pos: new THREE.Vector3(), lean: 0 },
        textures: [], tod: skyAt(G.hour),
        look: { yaw: 0, pitch: 0, lastMove: 0 }, lookKeys: 0, mirrorTick: 0
    };
    setState(S);
    // Development aid: ?debug3d exposes the renderer state so a test can park the camera anywhere.
    if (new URLSearchParams(location.search).has('debug3d')) { window.__eldrive = S; S.groundAt = groundAt; }
    setupRenderer();
    initActors();
    buildWorld();
    createMinimap();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('click', onCanvasClick);
    document.addEventListener('mousemove', onMouseMove);
    bindTouch();
    S.raf = requestAnimationFrame(loop);
}

export function stop() {
    document.querySelector('.drive-3d-notice')?.remove();
    if (fallback) { fallback.stop(); fallback = null; }
    if (!S) return;
    audioStop();
    cancelAnimationFrame(S.raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    S.canvas.removeEventListener('click', onCanvasClick);
    document.removeEventListener('mousemove', onMouseMove);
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
    if (!S) return;
    S.camMode = (S.camMode + 1) % CAMERA_MODES.length;
    S.cam.init = false;
    if (CAMERA_MODES[S.camMode] !== 'cockpit' && document.pointerLockElement === S.canvas) document.exitPointerLock();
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
    if (S.fullMapCanvas && e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        S.dotnet.invokeMethodAsync('CloseFullMap');
        return;
    }
    const k = actionForCode(e.code);
    if (S.fullMapCanvas && k) { e.preventDefault(); return; }
    if (k === 'pause') { if (!e.repeat) S.dotnet.invokeMethodAsync('TogglePause'); e.preventDefault(); return; }
    if (k === 'map') { if (!e.repeat) toggleMap(); e.preventDefault(); return; }
    if (k === 'mute') { if (!e.repeat) S.muteNote = { muted: toggleMute(), until: performance.now() + 1500 }; e.preventDefault(); return; }
    if (k === 'camera') { if (!e.repeat) toggleCamera(); e.preventDefault(); return; }
    if (k === 'lookL') { S.lookKeys |= 1; e.preventDefault(); return; }
    if (k === 'lookR') { S.lookKeys |= 2; e.preventDefault(); return; }
    if (!k) return;
    S.keys |= KEY[k];
    S.tap = (S.tap ?? 0) | KEY[k]; // a tap shorter than a frame still reaches the simulation
    e.preventDefault();
}
function onKeyUp(e) {
    if (!S) return;
    const k = actionForCode(e.code);
    if (k === 'lookL') S.lookKeys &= ~1;
    if (k === 'lookR') S.lookKeys &= ~2;
    if (k) { S.keys &= ~KEY[k]; e.preventDefault(); }
}
function onBlur() { if (S) { S.keys = 0; S.touch = 0; S.lookKeys = 0; } }

// First-person mouse look: click the view to capture the mouse, Esc to release.
function onCanvasClick() {
    if (!S || S.paused || CAMERA_MODES[S.camMode] !== 'cockpit' || document.pointerLockElement === S.canvas) return;
    try { const r = S.canvas.requestPointerLock(); r?.catch?.(() => { }); } catch { /* not supported */ }
}
function onMouseMove(e) {
    if (!S || document.pointerLockElement !== S.canvas) return;
    const L = S.look;
    L.yaw = Math.max(-1.9, Math.min(1.9, L.yaw + e.movementX * 0.0024));
    L.pitch = Math.max(-0.55, Math.min(0.4, L.pitch - e.movementY * 0.0024));
    L.lastMove = performance.now();
}

function bindTouch() {
    document.querySelectorAll('[data-key]').forEach(el => {
        const bit = KEY[el.dataset.key];
        const down = e => { if (!S) return; S.touch |= bit; el.classList.add('pressed'); e.preventDefault(); };
        const up = e => { if (!S) return; S.touch &= ~bit; el.classList.remove('pressed'); e.preventDefault(); };
        el.addEventListener('pointerdown', down);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointerleave', up);
        el.addEventListener('pointercancel', up);
    });
}

// ---------------------------------------------------------------- loop

function loop(now) {
    if (!S) return;
    const dt = Math.min(0.05, (now - S.last) / 1000);
    adaptResolution(now - S.last, now);
    S.last = now;
    pollGamepad(dt);
    if (!S.paused) {
        try {
            const json = S.dotnet.invokeMethod('Tick', dt, S.keys | S.touch | S.pad | (S.tap ?? 0) | lookBits());
            S.tap = 0;
            if (json) S.frame = JSON.parse(json);
        } catch (err) {
            console.error(err);
        }
    }
    if (S) {
        resize();
        if (S.frame) render(S.frame, now / 1000, S.paused ? 0 : dt);
        S.raf = requestAnimationFrame(loop);
    }
}

/** Where the driver is looking, for the examiner: head turned left / right, and whether the view is the driver's seat. */
function lookBits() {
    if (CAMERA_MODES[S.camMode] !== 'cockpit') return 0;
    const y = S.look.yaw;
    return KEY.cockpit | (y < -0.5 ? KEY.lookL : 0) | (y > 0.5 ? KEY.lookR : 0);
}

/**
 * Standard-mapping gamepad: left stick steers, RT accelerates, LT brakes / reverses, A handbrake,
 * B horn, LB / RB indicators, Y seat belt, right stick looks around, View camera, Menu pause.
 */
function pollGamepad(dt) {
    S.pad = 0;
    const pads = navigator.getGamepads?.() ?? [];
    const gp = [...pads].find(p => p && p.connected && p.mapping === 'standard') ?? [...pads].find(p => p && p.connected);
    if (!gp) return;
    const b = i => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.25);
    const ax = i => { const v = gp.axes[i] ?? 0; return Math.abs(v) < 0.18 ? 0 : v; };
    let k = 0;
    if (ax(0) < -0.3 || b(14)) k |= KEY.left;
    if (ax(0) > 0.3 || b(15)) k |= KEY.right;
    if (b(7) || b(12)) k |= KEY.up;
    if (b(6) || b(13)) k |= KEY.down;
    if (b(0)) k |= KEY.brake;
    if (b(1)) k |= KEY.horn;
    if (b(4)) k |= KEY.sigL;
    if (b(5)) k |= KEY.sigR;
    if (b(3)) k |= KEY.belt;
    if (b(2)) k |= KEY.lights;
    S.pad = k;
    // Edge-triggered buttons.
    const edges = (b(8) ? 1 : 0) | (b(9) ? 2 : 0);
    const pressed = edges & ~S.padPrev;
    S.padPrev = edges;
    if (pressed & 1) toggleCamera();
    if (pressed & 2) S.dotnet.invokeMethodAsync('TogglePause');
    if (k || pressed) audioStart();
    // Right stick: look around in the driver's seat.
    const lx = ax(2), ly = ax(3);
    if (lx || ly) {
        const L = S.look;
        L.yaw = Math.max(-1.9, Math.min(1.9, L.yaw + lx * dt * 2.6));
        L.pitch = Math.max(-0.55, Math.min(0.4, L.pitch - ly * dt * 1.6));
        L.lastMove = performance.now();
    }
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
    if (now - P.at < 3000) return;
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
    if (w === 0 || h === 0) return;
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
    routeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(400 * 6), 3));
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
    S.cockpit = makeCockpit(G.playerLength, G.playerWidth);
    S.player.group.add(S.cockpit.group);
    initBeams();
    initParkingTarget();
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
    const cx = 0, cz = 0, haze = new THREE.Color(S.tod.bottom);
    const seed = G.seed % 997;
    S.ridges = new THREE.Group();
    S.scene.add(S.ridges);
    const ridge = (d, base, amp, color, fade, phase) => {
        const N = 360, pos = [], col = [], idx = [];
        const c = new THREE.Color(color).lerp(haze, fade), cTop = c.clone().lerp(haze, 0.25), cLow = c.clone().lerp(haze, 0.5);
        for (let i = 0; i <= N; i++) {
            const a = i / N * Math.PI * 2;
            const n = Math.sin(a * 3 + phase) * 0.35 + Math.sin(a * 7 + phase * 2.3) * 0.25 + Math.sin(a * 17 + phase * 1.7) * 0.12 + Math.sin(a * 41 + phase) * 0.05;
            const hgt = Math.max(4, base + amp * (0.5 + n));
            const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
            pos.push(x, -8, z, x, hgt, z);
            col.push(cLow.r, cLow.g, cLow.b, cTop.r, cTop.g, cTop.b);
            if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
        m.renderOrder = -90;
        m.frustumCulled = false;
        S.ridges.add(m);
    };
    ridge(1500, 40, 150, '#8f7a6a', 0.62, seed * 0.37);   // far, bluish-grey Atlas foothills
    ridge(1150, 8, 55, '#b08a62', 0.45, seed * 0.91 + 2); // near, ochre hills
}

// ---------------------------------------------------------------- vehicles & pedestrians

// ---------------------------------------------------------------- per-frame rendering

function render(f, t, dt) {
    const [px, py, pa, pspeed] = f.p;
    const steer = f.p[7] ?? 0;
    const frameNo = ++S.frameNo;
    readWeather(f.w);
    if (f.h !== undefined && applyDaylight(f.h)) buildEnvironment(S.sky);
    updateWeather(dt, t);
    beginFrame();
    updateVehicles(f.v, t, dt, frameNo);
    updatePeds(f.ped, dt, frameNo);

    // Player: front wheels follow the steering; the body sits on the slope.
    const pz = f.p[8] ?? 0, ppitch = f.p[9] ?? 0;
    // The body pitches and rolls on its springs (seen from outside; from the seat the horizon does the moving).
    const inSeat = CAMERA_MODES[S.camMode] === 'cockpit';
    S.pAcc = [f.p[11], f.p[12]];
    poseVehicle(S.player, px, py, pa, pspeed, dt, steer, pz, ppitch, f.p[11] ?? 0, f.p[12] ?? 0, !inSeat);
    const plights = f.p[18] === 1, disabled = f.p[20] === 1;
    const pflags = (f.p[4] < 0 ? 8 : 0) | (f.p[4] > 0 ? 16 : 0) | (f.p[5] ? 4 : 0) | (plights ? 32 : 0) | (disabled ? 2 : 0);
    setLamps(S.player, pflags, t);
    updateDamage(f, t, dt);
    endFrame();
    updateBeams(plights);
    updateParkingTarget(f.pk, t);

    // Build what comes into range, drop what is left behind.
    // (?debug3d: a test can stream somewhere else by setting S.debugAt = [x, y].)
    if (S.debugAt) streamTick(S.debugAt[0], S.debugAt[1], 30, true);
    else streamTick(px, py, 6);

    // Traffic lights
    const state = new Map();
    for (let i = 0; i < f.l.length; i += 3) state.set(f.l[i], [f.l[i + 1], f.l[i + 2]]);
    for (const L of allLights()) {
        const st = state.get(L.node);
        setLight(L, st ? st[L.horizontal ? 0 : 1] : -1);
    }
    updateParked(px, py);

    updateRoute(f.r);
    const [dx, dy] = f.d;
    // The marker's ground is known once its region has streamed in: look again now and then.
    if (S.dest.x !== dx || S.dest.y !== dy || frameNo % 30 === 0) { S.dest.x = dx; S.dest.y = dy; S.dest.ground = groundAt(dx, dy); }
    S.dest.group.position.set(dx, S.dest.ground, dy);
    S.dest.beam.material.opacity = 0.16 + 0.08 * Math.sin(t * 3);
    S.dest.ring.scale.setScalar(1 + 0.12 * Math.sin(t * 4));
    S.dest.label.position.y = 9 + Math.sin(t * 2) * 0.5;

    updateCamera(px, py, pa, pspeed, dt, f.p[7] ?? 0, pz);
    if (S.debugCam) { const d = S.debugCam; S.camera.position.set(d[0], d[1], d[2]); S.camera.lookAt(d[3], d[4], d[5]); }

    // Keep the shadow map centred just ahead of the player.
    const ax = px + Math.cos(pa) * 25, az = py + Math.sin(pa) * 25;
    const [ox, oy, oz] = S.tod.off;
    S.sun.position.set(ax + ox, oy + pz, az + oz);
    S.sun.target.position.set(ax, pz, az);
    S.sun.target.updateMatrixWorld();
    S.sky.position.copy(S.camera.position);
    S.ridges.position.set(S.camera.position.x, S.camera.position.y - 12, S.camera.position.z);
    S.clouds?.position.set(S.camera.position.x, 0, S.camera.position.z);

    S.renderer.shadowMap.needsUpdate = true;
    if (CAMERA_MODES[S.camMode] === 'cockpit') {
        renderMirror();
        updateCluster(f, t);
    }
    S.renderer.render(S.scene, S.camera);
    audioUpdate(dt, t, { x: px, y: py, a: pa, speed: pspeed, signal: f.p[4], keys: S.paused ? 0 : (S.keys | S.touch | S.pad),
        rpm: f.p[13], gear: f.p[14], slip: f.p[15], throttle: f.p[16], weather: WX, inside: CAMERA_MODES[S.camMode] === 'cockpit' },
        S.actors.vehicles, pa + (CAMERA_MODES[S.camMode] === 'cockpit' ? S.look.yaw : 0), S.paused);
    drawMinimap(f);
    drawRouteOverview(S.fullMapCanvas, f);
    drawHint();
    drawMuteNote();
}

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
    for (const p of fine) { p.push(groundAt(p[0], p[1])); pts.push(p); }
    let n = 0;
    const W = 0.55, Y = 0.07;
    for (let k = 0; k + 1 < pts.length && n < 390; k++) {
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

const tmpEye = new THREE.Vector3(), tmpDir = new THREE.Vector3();
function updateCamera(px, py, pa, pspeed, dt, steer, pz = 0) {
    const cam = S.camera, c = S.cam;
    const mode = CAMERA_MODES[S.camMode];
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
    if (mode === 'chase') {
        const back = 7.5 + spd * 0.08, height = 3.1 + spd * 0.03;
        const fx = Math.cos(c.yaw), fz = Math.sin(c.yaw);
        c.z = c.z === undefined || dt >= 1 ? pz : c.z + (pz - c.z) * (1 - Math.exp(-dt * 6));
        const target = new THREE.Vector3(px - fx * back, c.z + height, py - fz * back);
        if (dt >= 1) c.pos.copy(target); else c.pos.lerp(target, 1 - Math.exp(-dt * 10));
        cam.position.copy(c.pos);
        cam.lookAt(px + fx * 6, pz + 1.1, py + fz * 6);
        fov = 60 + spd * 0.4;
    } else if (inCar) {
        updateLook(dt);
        const L = S.look;
        // Head sways a little with acceleration and braking.
        // (and sideways in bends: the body leans out, so does the head).
        if (dt > 0 && dt < 1) {
            const accel = S.pAcc?.[0] ?? (pspeed - c.speed) / dt, lat = S.pAcc?.[1] ?? 0;
            c.surge += (Math.max(-8, Math.min(6, accel)) * -0.007 - c.surge) * (1 - Math.exp(-dt * 6));
            c.sway = (c.sway ?? 0) + (Math.max(-8, Math.min(8, lat)) * -0.006 - (c.sway ?? 0)) * (1 - Math.exp(-dt * 5));
        }
        c.speed = pspeed;
        // Morocco drives on the right: the driver sits on the left (-Z side of the car).
        // Leaning slightly towards where you look, as a real driver checking a junction would.
        // The eye and gaze are in the car's frame, so the view tilts with the car on a slope.
        const ex = -0.35 + c.surge + Math.abs(L.yaw) * 0.04, ez = -0.36 + Math.sin(L.yaw) * 0.09 + (c.sway ?? 0), ey = 1.2;
        const M = S.player.group.matrix;
        cam.position.copy(tmpEye.set(ex, ey, ez).applyMatrix4(M));
        // Eyes lead into a turn a little, as a driver looks where the car is going.
        c.lean += (steer * 0.25 * Math.min(1, Math.abs(pspeed) / 4) - c.lean) * (1 - Math.exp(-dt * 4));
        const a = L.yaw + c.lean, p = L.pitch - 0.05;
        tmpDir.set(Math.cos(a) * Math.cos(p), Math.sin(p), Math.sin(a) * Math.cos(p)).transformDirection(M);
        cam.lookAt(cam.position.x + tmpDir.x, cam.position.y + tmpDir.y, cam.position.z + tmpDir.z);
        fov = 60 + spd * 0.15;
        // Steering wheel: about 150 degrees each way at full lock.
        S.cockpit.wheelSpin.rotation.z = -(steer / 0.6) * 2.6;
    } else {
        cam.up.set(Math.cos(c.yaw), 0, Math.sin(c.yaw));
        cam.position.set(px + Math.cos(c.yaw) * 6, pz + 58, py + Math.sin(c.yaw) * 6);
        cam.lookAt(px + Math.cos(c.yaw) * 6, pz, py + Math.sin(c.yaw) * 6);
        fov = 50;
    }
    const P = S.player;
    if (P.roof) P.roof.visible = !inCar;
    clipCabin(P, inCar);
    if (P.roofSign) P.roofSign.visible = !inCar;
    S.cockpit.group.visible = inCar;
    const near = inCar ? 0.05 : 0.3;
    if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4 + 0.05); cam.updateProjectionMatrix(); }
}

function updateLook(dt) {
    const L = S.look;
    const glance = (S.lookKeys & 1 ? -1.35 : 0) + (S.lookKeys & 2 ? 1.35 : 0);
    const locked = document.pointerLockElement === S.canvas;
    if (S.lookKeys) {
        L.yaw += (glance - L.yaw) * (1 - Math.exp(-dt * 9));
    } else if (!locked || performance.now() - L.lastMove > 1200) {
        // Eyes drift back to the road when you stop looking around.
        const k = Math.exp(-dt * 2.8);
        L.yaw *= k; L.pitch *= k;
    }
}

// ---------------------------------------------------------------- first-person cockpit

/** Interior seen from the driver's seat, in car-local coordinates (forward +X, right +Z, up +Y).
 *  Pillars, headliner and mirrors follow the exterior body (carGeom), so inside and outside line up. */
function makeCockpit(L, W) {
    const G = carGeom(L, W, false);
    const group = new THREE.Group();
    const b = new Builder();       // soft-touch plastics, fabric
    const gl = new Builder();      // glossy and chrome details
    const dash = '#2a2c30', dashTop = '#232427', liner = '#c9c3b8', pillar = '#b7b1a6', fabric = '#4a4d53', carpet = '#1e1f22';
    const chrome = '#c9ccd1', piano = '#0e0f11';
    const M4 = (x, y, z, q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1)) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, s);
    const beam = (bld, p0, p1, t, color, depth = t) => {
        const v0 = new THREE.Vector3(...p0), v1 = new THREE.Vector3(...p1);
        const dir = v1.clone().sub(v0), len = dir.length();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
        bld.add(UNIT_BOX, M4(...v0.add(v1).multiplyScalar(0.5).toArray(), q, new THREE.Vector3(len, t, depth)), color);
    };
    // A lofted part, its cross-sections centred on z = zc.
    const part = (bld, stations, color, zc = 0, opts = { n: 4 }) => bld.add(loft(stations, opts), M4(0, 0, zc), color);
    // An upright lofted part (seat backs): built along X, then stood up and leaned back by `lean`.
    const upright = (bld, stations, x, y, z, lean, color) =>
        bld.add(loft(stations, { n: 4 }), M4(x, y, z, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2 + lean)), color);

    const zIn = G.hw(0) - 0.07;          // inside face of the doors at the belt
    const zRoof = zIn * 0.8;             // inside of the roof rail (the glass leans in)
    const yRoof = G.roof - 0.05;
    const drv = -0.36;                   // driver's centre line

    // Dashboard: a rounded slab from the windscreen base back towards the driver, lower knee roll beneath.
    const dashSt = [];
    for (let i = 0; i <= 10; i++) {
        const x = 0.52 + (G.x1 + 0.01 - 0.52) * i / 10;
        const yt = 0.93 + 0.05 * Math.sin(Math.min(1, (x - 0.52) / 0.3) * Math.PI / 2) - Math.max(0, x - 0.95) * 0.1;
        dashSt.push({ x, yb: 0.62, yt, hw: zIn + 0.02, tumble: 0.04 });
    }
    part(b, dashSt, dash, 0, { n: 6 });
    part(b, [0.5, 0.56, 0.66, 0.8].map(x => ({ x, yb: 0.985, yt: 0.99, hw: zIn - 0.05 })), dashTop, 0, { n: 8 }); // darker top skin (cuts windscreen glare)
    part(b, [0.36, 0.4, 0.5, 0.56].map((x, i) => ({ x, yb: 0.5, yt: [0.8, 0.85, 0.87, 0.87][i], hw: zIn + 0.02 })), dash, 0, { n: 4 });
    // Passenger side of the dash reaches back further.
    part(b, [0.4, 0.43, 0.52, 0.56].map((x, i) => ({ x, yb: 0.84, yt: [0.89, 0.92, 0.94, 0.94][i], hw: 0.43 })), dash, 0.42, { n: 5 });
    gl.box(0.41, 0.87, 0.42, 0.012, 0.02, 0.8, '#5c5f66');                          // trim strip

    // Instrument binnacle over the dials.
    part(b, [0.41, 0.44, 0.55, 0.66].map((x, i) => ({ x, yb: 1.0, yt: [1.035, 1.055, 1.065, 1.06][i], hw: [0.19, 0.21, 0.22, 0.22][i], tumble: 0.2 })), dashTop, drv, { n: 3 });
    for (const s of [-1, 1]) beam(b, [0.42, 0.9, drv + s * 0.205], [0.42, 1.03, drv + s * 0.205], 0.035, dashTop, 0.03);

    // Centre stack: screen/radio, vents and climate knobs, angled towards the driver.
    const stack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.25);
    b.add(UNIT_BOX, M4(0.5, 0.75, 0.02, stack, new THREE.Vector3(0.12, 0.3, 0.3)), dash);
    gl.add(UNIT_BOX, M4(0.442, 0.82, 0.02, stack, new THREE.Vector3(0.012, 0.11, 0.2)), piano);              // screen
    for (const z of [-0.07, 0.11]) gl.add(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 14).rotateZ(Math.PI / 2), M4(0.43, 0.7, z), chrome);
    // Air vents: centre pair and one at each end of the dash.
    const vent = (x, y, z, w) => {
        gl.box(x, y, z, 0.012, 0.07, w + 0.02, chrome);
        b.box(x - 0.002, y, z, 0.014, 0.06, w, '#0c0c0e');
        for (let k = -1; k <= 1; k++) gl.box(x - 0.01, y + k * 0.018, z, 0.01, 0.006, w - 0.01, '#3a3c40');
    };
    vent(0.425, 0.9, -0.06, 0.08); vent(0.425, 0.9, 0.1, 0.08);
    vent(0.52, 0.91, zIn - 0.1, 0.1); vent(0.52, 0.91, -zIn + 0.1, 0.1);

    // Centre console, gear lever and handbrake.
    part(b, [-0.55, -0.5, 0.3, 0.42, 0.46].map((x, i) => ({ x, yb: 0.32, yt: [0.6, 0.64, 0.64, 0.66, 0.66][i], hw: 0.11 })), dash, 0.02, { n: 5 });
    b.box(0.18, 0.645, 0.02, 0.14, 0.01, 0.1, '#111214');                           // gear gaiter
    beam(b, [0.18, 0.64, 0.02], [0.15, 0.8, 0.02], 0.022, '#18191b');
    gl.add(new THREE.SphereGeometry(0.035, 14, 10), M4(0.148, 0.82, 0.02), '#202124');
    beam(b, [-0.05, 0.655, 0.02], [-0.3, 0.71, 0.02], 0.045, '#18191b', 0.05);      // handbrake

    // Floor and seats.
    b.box(-0.3, 0.32, 0, 2.5, 0.02, 2 * zIn, carpet);
    const seat = (z) => {
        part(b, [-0.62, -0.58, -0.2, -0.06, -0.02].map((x, i) => ({ x, yb: 0.36, yt: [0.53, 0.57, 0.6, 0.6, 0.56][i], hw: 0.25 })), fabric, z, { n: 4 });
        upright(b, [0, 0.05, 0.5, 0.62, 0.66].map((x, i) => ({ x, yb: -0.07, yt: 0.07, hw: [0.25, 0.26, 0.24, 0.22, 0.2][i] })), -0.62, 0.56, z, 0.2, fabric);
        upright(b, [0, 0.03, 0.2, 0.23].map(x => ({ x, yb: -0.05, yt: 0.05, hw: 0.13 })), -0.77, 1.24, z, 0.12, fabric);   // headrest
    };
    seat(0.36);                                                                     // passenger seat (the driver's own is behind the camera)
    part(b, [-1.4, -1.36, -0.98, -0.94].map((x, i) => ({ x, yb: 0.36, yt: [0.5, 0.56, 0.56, 0.52][i], hw: zIn - 0.05 })), fabric, 0, { n: 4 });  // rear bench
    upright(b, [0, 0.05, 0.5, 0.56].map(x => ({ x, yb: -0.07, yt: 0.07, hw: zIn - 0.08 })), -1.38, 0.55, 0, 0.3, fabric);
    b.box(-1.62, G.belt - 0.02, 0, 0.5, 0.02, 2 * zIn - 0.1, '#28292c');           // parcel shelf

    // Door cards: panel, armrest, pull handle, speaker, window sill; chrome lever.
    for (const s of [-1, 1]) {
        const z = s * (zIn + 0.01);
        b.box(-0.25, 0.66, z, 2.3, 0.62, 0.05, '#34373c');
        b.box(-0.25, 0.86, z - s * 0.035, 2.3, 0.05, 0.03, '#5a5d63');
        part(b, [-0.5, -0.45, 0.25, 0.3].map(x => ({ x, yb: 0.74, yt: 0.8, hw: 0.04 })), '#4a4d53', s * (zIn - 0.04), { n: 4 });  // armrest
        part(b, [0.0, 0.03, 0.42, 0.46].map(x => ({ x, yb: G.belt - 0.04, yt: G.belt + 0.005, hw: 0.06 })), dash, s * (zIn - 0.02), { n: 5 }); // sill
        gl.add(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 18).rotateX(Math.PI / 2), M4(0.35, 0.52, z - s * 0.03), '#17181a');
        gl.box(0.3, 0.88, z - s * 0.03, 0.09, 0.025, 0.012, chrome);
    }

    // Pillars and headliner, following the body.
    const xb = (G.r0 + G.r1) / 2 - 0.08;
    for (const s of [-1, 1]) {
        beam(b, [G.x1 - 0.02, G.belt - 0.01, s * (zIn - 0.02)], [G.r1 - 0.02, yRoof, s * (zRoof - 0.01)], 0.075, pillar, 0.06);           // A
        beam(b, [xb, G.belt, s * zIn], [xb - 0.03, yRoof, s * zRoof], 0.11, pillar, 0.05);                                                // B
        beam(b, [G.x0 + 0.04, G.belt, s * zIn], [G.r0, yRoof, s * zRoof], 0.16, pillar, 0.06);                                            // C
        beam(b, [G.r1, yRoof - 0.005, s * (zRoof - 0.01)], [G.r0 - 0.02, yRoof - 0.005, s * (zRoof - 0.01)], 0.04, liner, 0.05);           // roof rail
        gl.box(xb + 0.06, yRoof - 0.05, s * (zRoof - 0.03), 0.12, 0.03, 0.03, '#8d8a84');                                                // grab handle
        // Sun visor, folded up.
        part(b, [G.r1 - 0.22, G.r1 - 0.2, G.r1 - 0.04, G.r1 - 0.02].map(x => ({ x, yb: yRoof - 0.045, yt: yRoof - 0.02, hw: 0.24 })), liner, s * 0.34, { n: 4 });
    }
    // Headliner and the header rail above the windscreen.
    part(b, [G.r0 - 0.04, G.r0, G.r1, G.r1 + 0.03].map(x => ({ x, yb: yRoof - 0.005, yt: yRoof + 0.03, hw: zRoof })), liner, 0, { n: 6 });
    beam(b, [G.r1 - 0.01, yRoof - 0.02, -zRoof], [G.r1 - 0.01, yRoof - 0.02, zRoof], 0.05, liner, 0.07);

    // Rear-view mirror on the header rail.
    // Rear-view mirror, on a stalk glued to the top of the windscreen.
    const wsX = y => G.x1 + (G.r1 - G.x1) * (y - G.belt) / (G.roof - G.belt);   // windscreen inner face at height y
    const mx = wsX(1.33) - 0.09, my = 1.27;
    gl.box(wsX(1.33) - 0.01, 1.33, 0.02, 0.03, 0.06, 0.07, '#1b1c1e');
    beam(gl, [wsX(1.33) - 0.02, 1.32, 0.02], [mx + 0.01, my + 0.02, 0.02], 0.018, '#1b1c1e');
    const mDir = new THREE.Vector3(-0.9, -0.1, -0.42).normalize();                // faces the driver
    const mQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(-1, 0, 0), mDir);
    gl.add(UNIT_BOX, M4(mx, my, 0.02, mQ, new THREE.Vector3(0.035, 0.065, 0.23)), '#1b1c1e');
    // Door mirrors, where the exterior ones are (that part of the body is hidden from the seat).
    for (const s of [-1, 1]) {
        gl.box(G.x1 - 0.12, G.belt + 0.07, s * (G.hw(G.x1) + 0.09), 0.16, 0.11, 0.17, '#f4f4f1');
        gl.box(G.x1 - 0.06, G.belt + 0.02, s * (G.hw(G.x1) + 0.02), 0.12, 0.03, 0.07, '#f4f4f1');
    }

    const shell = new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
    const shine = new THREE.Mesh(gl.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 }));
    group.add(shell, shine);

    // Steering wheel: mounted facing the driver, spun by the steering input.
    const n = new THREE.Vector3(-0.86, 0.51, 0).normalize();
    const up = new THREE.Vector3(0.51, 0.86, 0).normalize();
    const mount = new THREE.Group();
    mount.position.set(0.24, 0.95, drv);
    mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, n), up, n));
    const spin = new THREE.Group();
    const wb = new Builder();
    const leather = '#1b1c1f';
    // Rim: thicker at the hand grips (built from a thin torus plus grip sleeves).
    wb.add(new THREE.TorusGeometry(0.185, 0.023, 12, 56), new THREE.Matrix4(), leather);
    for (const a of [Math.PI * 0.12, Math.PI * 0.88]) {
        const ry = new THREE.Matrix4().makeRotationZ(a);
        wb.add(new THREE.TorusGeometry(0.185, 0.027, 12, 14, 0.7).rotateZ(-0.35), ry, leather);
    }
    // Three spokes and the hub (airbag cover) with a badge.
    const spoke = (a, len) => {
        const g = new THREE.CapsuleGeometry(0.02, len, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 0.55).translate(len / 2 + 0.06, 0, -0.012);
        wb.add(g, new THREE.Matrix4().makeRotationZ(a), '#2a2c30');
    };
    spoke(-0.12, 0.1); spoke(Math.PI + 0.12, 0.1); spoke(-Math.PI / 2, 0.09);
    wb.add(new THREE.CylinderGeometry(0.075, 0.085, 0.06, 24).rotateX(Math.PI / 2).scale(1.15, 0.95, 1), M4(0, -0.008, -0.005), '#161719');
    wb.add(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 16).rotateX(Math.PI / 2), M4(0, -0.008, 0.026), '#8a8d92');
    wb.box(0, 0.185, 0.004, 0.028, 0.03, 0.052, '#c8102e');                         // top marker, shows the wheel turning
    spin.add(new THREE.Mesh(wb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })));
    mount.add(spin);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.3, 14), new THREE.MeshStandardMaterial({ color: dashTop, roughness: 0.8 }));
    column.position.set(0, 0, -0.17); column.rotation.x = Math.PI / 2;
    mount.add(column);
    // Indicator and wiper stalks.
    for (const s of [-1, 1]) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.15, 8), column.material);
        stalk.position.set(s * 0.1, 0.0, -0.09); stalk.rotation.z = s * Math.PI / 2 - s * 0.2;
        mount.add(stalk);
    }
    group.add(mount);

    // Instrument cluster behind the wheel: a canvas redrawn when the speed changes.
    const clusterCanvas = document.createElement('canvas');
    clusterCanvas.width = 512; clusterCanvas.height = 192;
    const clusterTex = new THREE.CanvasTexture(clusterCanvas);
    clusterTex.colorSpace = THREE.SRGBColorSpace;
    S.textures.push(clusterTex);
    const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.13), new THREE.MeshBasicMaterial({ map: clusterTex, toneMapped: false }));
    cluster.position.set(0.45, 0.95, drv);
    cluster.quaternion.copy(mount.quaternion);
    group.add(cluster);

    // Mirrors show a live rear view (rendered to a texture, flipped like a real mirror).
    const rt = new THREE.WebGLRenderTarget(512, 140, { samples: 0 });
    const mirrorMat = new THREE.MeshBasicMaterial({ map: rt.texture });
    const mirrorGeo = (w, h) => {
        const g = new THREE.PlaneGeometry(w, h);
        const uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setX(k, 1 - uv.getX(k));
        return g;
    };
    const glass = [];
    const inner = new THREE.Mesh(mirrorGeo(0.21, 0.05), mirrorMat);
    inner.position.set(mx, my, 0.02).addScaledVector(mDir, 0.0185);
    inner.quaternion.copy(mQ).multiply(new THREE.Quaternion().setFromAxisAngle(UP, -Math.PI / 2));
    glass.push(inner);
    for (const s of [-1, 1]) {
        const g = new THREE.Mesh(mirrorGeo(0.15, 0.095), mirrorMat);
        g.position.set(G.x1 - 0.202, G.belt + 0.07, s * (G.hw(G.x1) + 0.09));
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-0.96, 0, -s * 0.28).normalize());
        glass.push(g);
    }
    group.add(...glass);

    const rearCam = new THREE.PerspectiveCamera(34, 512 / 140, 0.3, 260);
    group.visible = false;
    return { group, wheelSpin: spin, cluster: { canvas: clusterCanvas, ctx: clusterCanvas.getContext('2d'), tex: clusterTex, key: '' }, rt, glass, rearCam };
}

/** Renders what the mirrors show. Every other frame is plenty and halves the cost. */
function renderMirror() {
    const C = S.cockpit;
    // Every third frame is plenty for a mirror; it sees only the near scene.
    if ((S.mirrorTick++ % 3) !== 0) return;
    const cam = C.rearCam, M = S.player.group.matrix;
    cam.position.copy(tmpEye.set(-0.6, 1.32, 0).applyMatrix4(M));
    const look = tmpDir.set(-20, 1.0, 0).applyMatrix4(M);
    cam.lookAt(look);
    for (const g of C.glass) g.visible = false;
    S.renderer.setRenderTarget(C.rt);
    S.renderer.render(S.scene, cam);
    S.renderer.setRenderTarget(null);
    for (const g of C.glass) g.visible = true;
}

function updateCluster(f, t) {
    const C = S.cockpit.cluster;
    const kmh = Math.round(Math.abs(f.p[3]) * 3.6);
    const blink = Math.floor(t * 2.5) % 2 === 0;
    const sig = f.p[4], belt = f.p[6] === 1, reverse = f.p[3] < -0.1, lights = f.p[18] === 1, harm = f.p[19] ?? 0;
    const key = `${kmh}|${blink && sig !== 0 ? sig : 0}|${belt}|${reverse}|${lights}|${harm > 0.3}`;
    if (key === C.key) return;
    C.key = key;
    const g = C.ctx, W = 512, H = 192;
    g.fillStyle = '#0d0f12'; g.fillRect(0, 0, W, H);
    // Speed dial, 0-160 km/h.
    const cx = 150, cy = 120, r = 82, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
    g.lineWidth = 6; g.strokeStyle = '#3a4048';
    g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
    g.strokeStyle = '#d0d6de'; g.lineWidth = 3;
    for (let v = 0; v <= 160; v += 20) {
        const a = a0 + (a1 - a0) * v / 160;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke();
    }
    const a = a0 + (a1 - a0) * Math.min(160, kmh) / 160;
    g.strokeStyle = '#ff5a36'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8)); g.stroke();
    g.fillStyle = '#ff5a36'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
    // Digital speed and gear.
    g.fillStyle = '#f2f4f7'; g.font = 'bold 72px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(kmh), 360, 92);
    g.fillStyle = '#8a94a3'; g.font = 'bold 24px Arial';
    g.fillText('km/h', 360, 140);
    g.fillStyle = reverse ? '#f2f4f7' : '#4a525d'; g.font = 'bold 30px Arial';
    g.fillText(reverse ? 'R' : 'D', 470, 92);
    // Tell-tales: indicators and seat belt.
    g.fillStyle = sig < 0 && blink ? '#33d17a' : '#24302a'; g.font = 'bold 36px Arial';
    g.fillText('◀', 268, 30);
    g.fillStyle = sig > 0 && blink ? '#33d17a' : '#24302a';
    g.fillText('▶', 452, 30);
    g.fillStyle = belt ? '#24302a' : '#ff3b30'; g.font = 'bold 22px Arial';
    g.fillText('BELT', 360, 30);
    // Dipped headlights (green lamp) and the engine warning after a heavy knock.
    g.fillStyle = lights ? '#33d17a' : '#24302a'; g.font = 'bold 30px Arial';
    g.fillText('≣D', 360, 176);
    g.fillStyle = harm > 0.3 ? '#ffb020' : '#2c2a24'; g.font = 'bold 22px Arial';
    g.fillText('ENGINE', 470, 176);
    C.tex.needsUpdate = true;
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
    if (CAMERA_MODES[S.camMode] !== 'cockpit' || S.paused) return;
    if (document.pointerLockElement === S.canvas) { S.hintDone = true; return; }
    if (S.hintDone || !window.matchMedia?.('(pointer: fine)').matches) return;
    const ctx = S.mctx, dpr = window.devicePixelRatio || 1;
    const text = 'Click the view to look around with the mouse  ·  J / L glance left / right  ·  C camera';
    ctx.font = `${13 * dpr}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width + 28 * dpr, h = 30 * dpr;
    const x = (S.minimap.width - w) / 2, y = S.minimap.height - h - 18 * dpr;
    ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
    roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, S.minimap.width / 2, y + h / 2);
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
function drawMinimap(f) {
    const ctx = S.mctx;
    const W = S.minimap.width, H = S.minimap.height, dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, W, H);
    if (!S.showMap) return;
    // On touch screens the map sits above the pedals and shrinks to leave the road visible.
    const touch = matchMedia('(pointer: coarse)').matches;
    const size = touch ? Math.min(150 * dpr, W * 0.3, H * 0.3) : Math.min(260 * dpr, W * 0.3), span = 800, sc = size / span;
    const ox = W - size - 16 * dpr, oy = H - size - (touch ? (H > W ? 150 : 100) : 16) * dpr; // portrait: above the row of switches
    const [px, py, pa] = f.p;
    const X = x => ox + size / 2 + (x - px) * sc, Y = y => oy + size / 2 + (y - py) * sc;
    ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
    roundRect(ctx, ox - 8 * dpr, oy - 8 * dpr, size + 16 * dpr, size + 16 * dpr, 10 * dpr); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
    // Landscape: town, fields, mountain, motorway; built-up blocks a little brighter.
    const B = G.block, half = span / 2;
    for (let cj = Math.floor((py - half) / B); cj <= Math.floor((py + half) / B); cj++)
        for (let ci = Math.floor((px - half) / B); ci <= Math.floor((px + half) / B); ci++) {
            const c = cellInfo(ci, cj);
            if (!c) continue;
            ctx.fillStyle = c.u >= 2 ? 'rgba(225,212,190,0.34)' : MAP_ZONE[c.z] ?? MAP_ZONE[0];
            ctx.fillRect(X(ci * B), Y(cj * B), B * sc + 0.5, B * sc + 0.5);
        }
    ctx.lineCap = 'round';
    for (const e of G.E.values()) {
        if (Math.max(e.ax, e.bx) < px - half || Math.min(e.ax, e.bx) > px + half || Math.max(e.ay, e.by) < py - half || Math.min(e.ay, e.by) > py + half) continue;
        ctx.strokeStyle = e.zone === ZONE.motorway ? '#c9d2dc' : e.zone === ZONE.mountain ? '#c7a58a' : e.median > 0 ? '#aab4bf' : '#8b97a4';
        ctx.lineWidth = Math.max(1.2, e.half * 2 * sc);
        ctx.beginPath(); ctx.moveTo(X(e.ax), Y(e.ay)); ctx.lineTo(X(e.bx), Y(e.by)); ctx.stroke();
    }
    ctx.strokeStyle = '#8b97a4'; ctx.lineWidth = Math.max(1.2, 4 * sc);
    for (const n of G.N.values()) if (n.used && n.ring && Math.abs(n.x - px) < half && Math.abs(n.y - py) < half) { ctx.beginPath(); ctx.arc(X(n.x), Y(n.y), 8 * sc, 0, Math.PI * 2); ctx.stroke(); }
    if (f.r && f.r.length >= 4) {
        ctx.strokeStyle = '#409cff'; ctx.lineWidth = Math.max(2.5 * dpr, 6 * sc);
        ctx.beginPath(); ctx.moveTo(X(f.r[0]), Y(f.r[1]));
        for (let i = 2; i < f.r.length; i += 2) ctx.lineTo(X(f.r[i]), Y(f.r[i + 1]));
        ctx.stroke();
    }
    ctx.restore();
    // Destination: on the map, or pinned to its edge in the right direction.
    const ddx = f.d[0] - px, ddy = f.d[1] - py, far = Math.max(Math.abs(ddx), Math.abs(ddy)) / (half - 12 / sc);
    const k = far > 1 ? 1 / far : 1;
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath(); ctx.arc(X(px + ddx * k), Y(py + ddy * k), 5 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(X(px), Y(py)); ctx.rotate(pa);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c8102e'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(7 * dpr, 0); ctx.lineTo(-5 * dpr, -5 * dpr); ctx.lineTo(-2 * dpr, 0); ctx.lineTo(-5 * dpr, 5 * dpr); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    const name = placeName(px, py);
    if (name) {
        ctx.font = `bold ${12 * dpr}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
        const w = ctx.measureText(name).width + 16 * dpr;
        roundRect(ctx, ox - 8 * dpr, oy - 36 * dpr, w, 22 * dpr, 6 * dpr); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(name, ox, oy - 31 * dpr);
    }
}
