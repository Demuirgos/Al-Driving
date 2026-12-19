// Virtual reality (WebXR): the drive seen through a headset from the driver's seat.
//
// The headset's own pose moves the view, so looking into a mirror or over a shoulder is just that: the head's
// direction goes to the examiner as the look angles (the mouse and the J / L / 1 / 2 / 3 keys do it on a screen).
// The view is fixed to the car, never to the head: the seat carries the driver, the horizon does not swing about.
//
// What the page shows round the road (the next manoeuvre, the examiner's remarks, the pause) is read from the page
// itself, already in the driver's language, and painted on a small panel over the dashboard.

import { THREE, S, roundRect } from './core.js';

// A camera looks down -Z with +X on its right; a car faces +X with +Z on its right.
const TO_CAR = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3();

let X = null;

export async function vrSupported() {
    try { return !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { return false; }
}

/** True while the headset shows the drive. */
export const vrActive = () => !!X && !!S?.renderer.xr.isPresenting;

/** The camera the headset is drawn from (three.js puts the head's pose into it, relative to the seat). */
export const vrCamera = () => X.cam;

/** Starts the headset (needs a click or a key: browsers ask for one). onLeave runs when it stops, however it stops. */
export async function enterVr(onLeave) {
    if (X || !S || !navigator.xr) return false;
    let session;
    try {
        session = await navigator.xr.requestSession('immersive-vr');
    } catch (error) {
        console.warn('The headset could not be started.', error);
        return false;
    }
    const r = S.renderer, rig = new THREE.Group();
    rig.matrixAutoUpdate = false;
    const cam = new THREE.PerspectiveCamera(70, 1, 0.05, S.camera.far);
    rig.add(cam);
    const panel = makePanel();
    rig.add(panel.mesh);
    S.scene.add(rig);
    X = { session, rig, cam, panel, centre: new THREE.Matrix4(), frames: 0, wantCentre: true, onLeave };
    session.addEventListener('end', leave);
    r.xr.enabled = true;
    // Seated: the head where it was when the headset started is the driver's eye.
    r.xr.setReferenceSpaceType('local');
    r.xr.setFoveation(1);
    try {
        await r.xr.setSession(session);
    } catch (error) {
        console.warn('The headset could not show the drive.', error);
        session.end().catch(() => { });
        leave();
        return false;
    }
    return true;
}

export function exitVr() {
    if (!X) return;
    const s = X.session;
    leave();
    s.end().catch(() => { /* already over */ });
}

function leave() {
    if (!X) return;
    const { rig, panel, onLeave } = X;
    X = null;
    rig.removeFromParent();
    panel.mesh.geometry.dispose(); panel.mesh.material.dispose(); panel.tex.dispose();
    if (S) S.renderer.xr.enabled = false;
    onLeave?.();
}

/** Takes where the head is now, and the way it faces, as the seat's straight ahead. */
export function recentreVr() { if (X) X.wantCentre = true; }

/**
 * Where the head looks, in the car's frame (yaw positive to the right, pitch upwards, radians), from the pose of the
 * last frame drawn; null outside the headset.
 */
export function vrLook() {
    if (!vrActive()) return null;
    const c = X.cam;
    // The first frames come before any pose: centre once the head has been seen.
    if (++X.frames > 2 && X.wantCentre) {
        X.wantCentre = false;
        tmpV.set(0, 0, -1).applyQuaternion(c.quaternion);
        const yaw = Math.atan2(-tmpV.x, -tmpV.z);
        X.centre.makeRotationY(-yaw).multiply(tmpM.makeTranslation(-c.position.x, -c.position.y, -c.position.z));
    }
    const f = tmpV.set(0, 0, -1).applyQuaternion(c.quaternion).transformDirection(X.centre);
    return { yaw: Math.atan2(f.x, -f.z), pitch: Math.asin(Math.max(-1, Math.min(1, f.y))) };
}

/** Puts the seat (the head's origin) at `eye` in the car whose matrix is M. */
export function placeRig(M, eye) {
    X.rig.matrix.copy(M).multiply(tmpM.makeTranslation(eye[0], eye[1], eye[2])).multiply(TO_CAR).multiply(X.centre);
    X.rig.matrixWorldNeedsUpdate = true;
    // The panel stays over the dashboard however the head was when the view was centred.
    X.panel.mesh.matrix.copy(tmpM.copy(X.centre).invert()).multiply(X.panel.place);
    X.panel.mesh.matrixWorldNeedsUpdate = true;
}

// ---------------------------------------------------------------- the panel over the dashboard

const PW = 1024, PH = 300;

function makePanel() {
    const canvas = document.createElement('canvas');
    canvas.width = PW; canvas.height = PH;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    // Drawn over everything (the dashboard included) so that it never sinks into the car.
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56 * PH / PW), mat);
    mesh.renderOrder = 999;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    // A little right of the driver and below the line of sight, tipped back to face the eye.
    const at = new THREE.Vector3(0.2, -0.2, -0.82);
    const place = new THREE.Matrix4().lookAt(at, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).setPosition(at);
    return { mesh, canvas, ctx: canvas.getContext('2d'), tex, place, key: null, at: 0 };
}

const text = sel => document.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? '';

/** Copies what the page says around the road onto the panel (four times a second is plenty). */
export function updateVrPanel(now) {
    if (!vrActive()) return;
    const P = X.panel;
    if (now - P.at < 250) return;
    P.at = now;
    const lines = [];
    const paused = S.paused && text('.overlay-card h2');
    if (paused) lines.push({ t: paused, size: 64, bold: true, color: '#ffffff' });
    else {
        const kick = text('.hud-gps .gps-kicker'), say = text('.hud-gps .gps-text');
        if (say) lines.push({ t: kick, size: 26, color: '#9fb3c4' }, { t: say, size: 40, bold: true, color: '#ffffff' });
        for (const el of [...document.querySelectorAll('.hud-toasts .toast')].slice(-2)) {
            const sev = [...el.classList].find(c => c.startsWith('sev-'))?.slice(4);
            lines.push({ t: el.querySelector('.toast-title')?.textContent.trim() ?? '', size: 32, bold: true, color: SEVERITY[sev] ?? '#ffffff' });
            const d = el.querySelector('.toast-detail')?.textContent.trim();
            if (d) lines.push({ t: d, size: 26, color: '#d6dee6' });
        }
    }
    const key = JSON.stringify(lines);
    if (key === P.key) return;
    P.key = key;
    drawPanel(P, lines);
}

const SEVERITY = { pass: '#5ee6b8', info: '#9fd0ff', minor: '#ffc857', serious: '#ff8a5c', eliminatory: '#ff5a5a' };

function drawPanel(P, lines) {
    const g = P.ctx, pad = 26, rtl = document.documentElement.dir === 'rtl';
    g.clearRect(0, 0, PW, PH);
    P.mesh.visible = lines.some(l => l.t);
    if (!P.mesh.visible) return;
    g.fillStyle = 'rgba(12, 18, 24, 0.82)';
    roundRect(g, 0, 0, PW, PH, 28); g.fill();
    g.direction = rtl ? 'rtl' : 'ltr';
    g.textAlign = rtl ? 'right' : 'left';
    g.textBaseline = 'top';
    const x = rtl ? PW - pad : pad;
    let y = pad;
    for (const l of lines) {
        if (!l.t) continue;
        g.font = `${l.bold ? 'bold ' : ''}${l.size}px system-ui, sans-serif`;
        g.fillStyle = l.color;
        for (const row of wrap(g, l.t, PW - pad * 2)) {
            if (y + l.size > PH - pad / 2) break;
            g.fillText(row, x, y);
            y += l.size * 1.22;
        }
        y += 6;
    }
    P.tex.needsUpdate = true;
}

function wrap(g, s, width) {
    const rows = [];
    let row = '';
    for (const word of s.split(' ')) {
        const next = row ? row + ' ' + word : word;
        if (row && g.measureText(next).width > width) { rows.push(row); row = word; } else row = next;
    }
    if (row) rows.push(row);
    return rows;
}

// ---------------------------------------------------------------- hand controllers

/** The headset's hand controllers (xr-standard gamepads), with the hand each is in. */
export function vrPads() {
    if (!vrActive()) return [];
    return [...X.session.inputSources].filter(s => s.gamepad).map(s => ({ hand: s.handedness, gp: s.gamepad }));
}
