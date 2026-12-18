// Weather in the 3D view: rain streaks and blowing sand around the camera, an overcast sky, fog that
// closes in to the simulation's visibility, wet asphalt that shines, and lightning in a thunderstorm.
// The simulation decides the weather (frame field `w`); this only shows it.

import { THREE, S, existingMaterial } from './core.js';

/** The weather now, from the last frame: read by daylight.js (sky) and audio.js (rain, thunder). */
export const WX = { standing: 0, sand: 0, kind: 0, rain: 0, fog: 0, dust: 0, wind: 0, wet: 0, vis: 3000, flashAt: -1, windA: 0, flash: 0, newFlash: false };

const RAIN_N = 4200, DUST_N = 2600;
const BOX = 36, TOP = 26, BELOW = 8;   // particles live in a box around the camera, metres
let rain = null, dust = null, lastFlashSeen = -1;

const OVERCAST = new THREE.Color('#8d939b'), SAND = new THREE.Color('#c79a63'), DARK = new THREE.Color('#1b1f26');

/** Reads the frame's weather array. */
export function readWeather(w) {
    if (!w || w.length < 10) return;
    WX.kind = w[0]; WX.rain = w[1]; WX.fog = w[2]; WX.dust = w[3]; WX.wind = w[4]; WX.wet = w[5]; WX.vis = w[6];
    WX.windA = w[8]; WX.standing = w[10] ?? 0; WX.sand = w[11] ?? 0;
    WX.newFlash = false;
    if (w[7] >= 0 && w[7] !== lastFlashSeen) {
        // A flash only counts if it is fresh (not one replayed after a pause or a reload).
        if (lastFlashSeen !== -1 || w[9] - w[7] < 1) { WX.newFlash = true; WX.flashT = 0; }
        lastFlashSeen = w[7];
    }
}

/** How grey the sky is, 0..1. */
export function overcast() { return Math.min(1, WX.rain * 1.1 + WX.fog * 0.9 + WX.dust * 0.95); }

/**
 * The sky at an hour as the weather changes it (called by applyDaylight on the keyframed sky).
 * Greys and dims the sky, sun and fog; the fog closes in to the visibility.
 */
export function weatherSky(T) {
    const oc = overcast();
    if (oc > 0.01 || WX.vis < 2500) {
        const tint = (WX.dust > WX.rain + WX.fog ? SAND : OVERCAST).clone().lerp(DARK, T.night * 0.85);
        // Rain clouds leave a little colour in the sky; fog and sand none at all.
        const k = Math.min(1, oc * (WX.rain > WX.fog + WX.dust ? 0.85 : 1.15));
        for (const c of ['top', 'mid', 'bottom']) T[c].lerp(tint, k);
        T.sun.lerp(tint, oc * 0.6);
        T.sunI *= 1 - 0.88 * oc;
        T.hemiI *= 1 - 0.38 * oc;
        T.exposure *= 1 - 0.06 * oc * (1 - T.night);
        const vis = Math.max(30, WX.vis);
        T.fog = [Math.min(T.fog[0], vis * 0.03), Math.min(T.fog[1], vis + 10)];
    }
    T.weatherKey = Math.round(oc * 40) + Math.round(Math.min(WX.vis, 2500) / 60) * 100;
    return T;
}

function makeRain() {
    const pos = new Float32Array(RAIN_N * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.LineBasicMaterial({ color: '#b9c6d4', transparent: true, opacity: 0.4, depthWrite: false, fog: false });
    const lines = new THREE.LineSegments(g, m);
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    // Drops at random places in the box, each with its own speed.
    const drops = new Float32Array(RAIN_N * 4);
    for (let i = 0; i < RAIN_N; i++) {
        drops[i * 4] = (Math.random() * 2 - 1) * BOX;
        drops[i * 4 + 1] = Math.random() * TOP;
        drops[i * 4 + 2] = (Math.random() * 2 - 1) * BOX;
        drops[i * 4 + 3] = 0.85 + Math.random() * 0.3;
    }
    return { lines, drops, pos };
}

function makeDust() {
    const pos = new Float32Array(DUST_N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    // A soft round grain, not a square.
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    const m = new THREE.PointsMaterial({ color: '#d2a46b', size: 0.16, map: tex, alphaTest: 0.02, transparent: true, opacity: 0.5, depthWrite: false, fog: true });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    const seeds = new Float32Array(DUST_N * 4);
    for (let i = 0; i < DUST_N; i++) {
        seeds[i * 4] = (Math.random() * 2 - 1) * BOX;
        seeds[i * 4 + 1] = Math.random() * 6;
        seeds[i * 4 + 2] = (Math.random() * 2 - 1) * BOX;
        seeds[i * 4 + 3] = Math.random() * 100;
    }
    return { pts, seeds, pos };
}

const wrap = (v, c) => { const d = v - c; return c + (((d + BOX) % (2 * BOX)) + 2 * BOX) % (2 * BOX) - BOX; };

/** Per frame: particles, wet asphalt and lightning. Call after applyDaylight. */
export function updateWeather(dt, t) {
    const cam = S.camera.position;
    // Wind in the scene's frame: sim (x, y) maps to three (x, z).
    const wx = Math.cos(WX.windA) * WX.wind, wz = Math.sin(WX.windA) * WX.wind;

    // ---- rain: world-fixed drops, so driving into them slants the streaks naturally
    if (WX.rain > 0.01) {
        if (!rain) { rain = makeRain(); S.scene.add(rain.lines); }
        rain.lines.visible = !S.roofed;      // not in a tunnel, nor under a bridge
        const n = Math.floor(RAIN_N * Math.min(1, WX.rain * 1.1));
        const fall = 9 + 5 * WX.rain, sx = wx * 7, sz = wz * 7;
        const { drops, pos } = rain;
        const len = 0.05 + 0.045 * WX.rain;
        for (let i = 0; i < n; i++) {
            const k = i * 4, sp = drops[k + 3];
            drops[k] += sx * sp * dt; drops[k + 2] += sz * sp * dt;
            // height is kept relative to the camera: from BELOW metres under it to TOP above that
            drops[k + 1] -= fall * sp * dt;
            if (drops[k + 1] < 0) drops[k + 1] += TOP;
            const x = wrap(drops[k], cam.x), z = wrap(drops[k + 2], cam.z);
            drops[k] = x; drops[k + 2] = z;
            const y = cam.y - BELOW + drops[k + 1];
            const j = i * 6;
            pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
            pos[j + 3] = x - sx * sp * len; pos[j + 4] = y + fall * sp * len; pos[j + 5] = z - sz * sp * len;
        }
        const g = rain.lines.geometry;
        g.setDrawRange(0, n * 2);
        g.attributes.position.needsUpdate = true;
        rain.lines.material.opacity = (0.22 + 0.3 * WX.rain) * (1 - 0.5 * (S.tod?.night ?? 0)) + 0.08;
    } else if (rain) rain.lines.visible = false;

    // ---- blowing sand: low, fast, swirling
    if (WX.dust > 0.01) {
        if (!dust) { dust = makeDust(); S.scene.add(dust.pts); }
        dust.pts.visible = !S.roofed;
        const n = Math.floor(DUST_N * Math.min(1, WX.dust * 1.2));
        const { seeds, pos } = dust;
        const sp = 6 + 10 * WX.wind;
        const ux = Math.cos(WX.windA), uz = Math.sin(WX.windA);
        for (let i = 0; i < n; i++) {
            const k = i * 4, ph = seeds[k + 3];
            seeds[k] += (ux * sp + Math.sin(t * 1.7 + ph) * 1.5) * dt;
            seeds[k + 2] += (uz * sp + Math.cos(t * 1.3 + ph) * 1.5) * dt;
            const x = wrap(seeds[k], cam.x), z = wrap(seeds[k + 2], cam.z);
            seeds[k] = x; seeds[k + 2] = z;
            const j = i * 3;
            pos[j] = x; pos[j + 1] = cam.y - 3.5 + seeds[k + 1] * (0.6 + 0.4 * Math.sin(t * 0.9 + ph)); pos[j + 2] = z;
        }
        dust.pts.geometry.setDrawRange(0, n);
        dust.pts.geometry.attributes.position.needsUpdate = true;
        dust.pts.material.opacity = 0.35 + 0.45 * WX.dust;
    } else if (dust) dust.pts.visible = false;

    // ---- wet asphalt: darker, and shiny enough to catch the sky and the lights
    const asphalt = existingMaterial('asphalt');
    if (asphalt) {
        const wet = WX.wet;
        if (asphalt.userData.wet === undefined || Math.abs(asphalt.userData.wet - wet) > 0.01) {
            asphalt.userData.wet = wet;
            asphalt.roughness = 0.95 - 0.62 * wet;
            asphalt.metalness = 0.1 * wet;
            asphalt.color.setScalar(1 - 0.4 * wet);
            asphalt.envMapIntensity = 1 + 1.5 * wet;
        }
    }

    // ---- lightning: two quick pulses of cold light over everything
    if (WX.newFlash) {
        WX.flash = 1; WX.flashT = 0; WX.newFlash = false;
        // Thunder follows after the light: the further the strike, the later and softer.
        const delay = 0.5 + Math.random() * 3;
        WX.thunderIn = delay; WX.thunderVol = 0.5 / (1 + delay * 0.6);
    }
    if (WX.flash > 0) {
        WX.flashT += dt;
        const ft = WX.flashT;
        const pulse = ft < 0.08 ? 1 : ft < 0.16 ? 0.2 : ft < 0.24 ? 0.85 : Math.max(0, 0.85 - (ft - 0.24) * 2.2);
        WX.flash = ft > 0.7 ? 0 : 1;
        const p = pulse * WX.flash;
        if (p > 0) {
            S.hemi.intensity += 2.6 * p;
            S.scene.background.lerp(new THREE.Color('#dfe6f5'), 0.7 * p);
            S.scene.fog.color.lerp(new THREE.Color('#c9d2e6'), 0.6 * p);
        }
    }
}

/** Forget the particles (the scene they lived in is gone). */
export function resetWeather() {
    for (const o of [rain?.lines, dust?.pts]) { if (!o) continue; o.parent?.remove(o); o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); }
    rain = dust = null;
    lastFlashSeen = -1;
    WX.flash = 0; WX.rain = WX.fog = WX.dust = WX.wet = WX.standing = WX.sand = 0; WX.vis = 3000;
}
