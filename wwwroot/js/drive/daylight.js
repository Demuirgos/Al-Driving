// The sky, sun and moon through the day: colours, light and exposure follow the drive's clock
// (frame field `h`, hours 0..24). Night lights everything that glows: see NIGHT in core.js.

import { THREE, S, NIGHT, hash, applyNight } from './core.js';
import { weatherSky } from './weather.js';

// Keyframes by hour. Between them every colour and number is blended.
const NIGHT_KEY = {
    top: '#04070e', mid: '#0a111f', bottom: '#151c2a', sun: '#8ea6d2', sunI: 0.32, hemiSky: '#34405c', hemiGround: '#1c1814', hemiI: 0.34,
    exposure: 1.3, fog: [70, 620], night: 1
};
const KEYS = [
    { h: 0, ...NIGHT_KEY },
    { h: 5.2, ...NIGHT_KEY },
    { h: 6.3, top: '#34528a', mid: '#c39488', bottom: '#f0ac78', sun: '#ffa868', sunI: 1.5, hemiSky: '#b6a6b2', hemiGround: '#6a5440', hemiI: 0.62, exposure: 1.12, fog: [110, 780], night: 0.4 },
    { h: 8, top: '#3f86d8', mid: '#a6c9ec', bottom: '#ecd9be', sun: '#ffdcaa', sunI: 3.0, hemiSky: '#eceef0', hemiGround: '#b4966e', hemiI: 1.0, exposure: 0.98, fog: [170, 1000], night: 0 },
    { h: 13, top: '#2f7ad6', mid: '#98c3ee', bottom: '#e6dccb', sun: '#fff2dc', sunI: 3.3, hemiSky: '#eceef0', hemiGround: '#b4966e', hemiI: 1.0, exposure: 0.95, fog: [200, 1100], night: 0 },
    { h: 17.6, top: '#35609e', mid: '#c9a98e', bottom: '#f0b47c', sun: '#ffab5e', sunI: 2.9, hemiSky: '#e6d6d0', hemiGround: '#a07a58', hemiI: 0.85, exposure: 1.05, fog: [150, 950], night: 0 },
    { h: 19.2, top: '#1b2a50', mid: '#77586e', bottom: '#dc845a', sun: '#ff8648', sunI: 1.0, hemiSky: '#8a7c95', hemiGround: '#4a3a30', hemiI: 0.52, exposure: 1.15, fog: [110, 760], night: 0.55 },
    { h: 20.4, ...NIGHT_KEY },
    { h: 24, ...NIGHT_KEY }
];
for (const k of KEYS) for (const c of ['top', 'mid', 'bottom', 'sun', 'hemiSky', 'hemiGround']) k[c] = new THREE.Color(k[c]);

const SUNRISE = 5.7, SUNSET = 19.9;

/** The look of the sky at an hour, in the shape the scene setup reads (S.tod). */
export function skyAt(hour) {
    const h = ((hour % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = b.h > a.h ? (h - a.h) / (b.h - a.h) : 0;
    const mix = (x, y) => x + (y - x) * t;
    const col = c => a[c].clone().lerp(b[c], t);
    const o = {
        hour: h, top: col('top'), mid: col('mid'), bottom: col('bottom'), sun: col('sun'), hemiSky: col('hemiSky'), hemiGround: col('hemiGround'),
        sunI: mix(a.sunI, b.sunI), hemiI: mix(a.hemiI, b.hemiI), exposure: mix(a.exposure, b.exposure),
        fog: [mix(a.fog[0], b.fog[0]), mix(a.fog[1], b.fog[1])], night: mix(a.night, b.night)
    };
    // The sun rises in the east (+x), climbs to the south and sets in the west; at night the moon lights the scene.
    if (h > SUNRISE && h < SUNSET) {
        const f = (h - SUNRISE) / (SUNSET - SUNRISE);
        o.off = [Math.cos(Math.PI * f) * 140, 22 + 128 * Math.sin(Math.PI * f), 30 - 70 * Math.sin(Math.PI * f)];
        o.moon = false;
    } else {
        o.off = [-60, 120, 55];
        o.moon = true;
    }
    return o;
}

/** Recolours the sky dome's vertex gradient. */
export function paintSky(dome, T) {
    const geo = dome.geometry, pos = geo.attributes.position;
    let col = geo.attributes.color;
    if (!col) { col = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3); geo.setAttribute('color', col); }
    const c = new THREE.Color(), R = geo.parameters?.radius ?? 1800;
    // A glow low in the sky towards the sun at dawn and dusk.
    const sd = new THREE.Vector3(...T.off).normalize();
    const glow = T.moon ? 0 : Math.max(0, 1 - sd.y * 2.2) * (1 - T.night * 0.6);
    const v = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
        const t = pos.getY(k) / R;
        if (t > 0.12) c.copy(T.mid).lerp(T.top, Math.min(1, (t - 0.12) / 0.6));
        else c.copy(T.bottom).lerp(T.mid, Math.max(0, t / 0.12));
        if (glow > 0) {
            v.fromBufferAttribute(pos, k).normalize();
            const d = Math.max(0, v.dot(sd));
            c.lerp(T.sun, glow * Math.pow(d, 6) * 0.6 * (1 - Math.min(1, Math.max(0, t) * 2.5)));
        }
        col.setXYZ(k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
}

/** Stars and the moon, hung on the sky dome (so they follow the camera). Fade in with the night. */
export function buildNightSky(dome) {
    const N = 900, p = new Float32Array(N * 3), cl = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) {
        const a = hash(k, 1) * Math.PI * 2, y = 0.08 + Math.pow(hash(k, 2), 0.7) * 0.92;
        const r = Math.sqrt(1 - y * y) * 1700;
        p[k * 3] = Math.cos(a) * r; p[k * 3 + 1] = y * 1700; p[k * 3 + 2] = Math.sin(a) * r;
        const b = 0.45 + hash(k, 3) * 0.55, warm = hash(k, 4);
        cl[k * 3] = b * (warm > 0.8 ? 1 : 0.85); cl[k * 3 + 1] = b * 0.9; cl[k * 3 + 2] = b * (warm > 0.8 ? 0.75 : 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    stars.renderOrder = -99;
    stars.frustumCulled = false;
    dome.add(stars);

    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const grad = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,245,1)'); grad.addColorStop(0.28, 'rgba(240,244,255,1)');
    grad.addColorStop(0.34, 'rgba(180,200,255,0.25)'); grad.addColorStop(1, 'rgba(160,180,255,0)');
    x.fillStyle = grad; x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    S.textures.push(tex);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    moon.scale.set(150, 150, 1);
    moon.position.set(-60, 120, 55).normalize().multiplyScalar(1650);
    moon.renderOrder = -98;
    dome.add(moon);
    S.stars = stars; S.moon = moon;
}

const tint = new THREE.Color(), WHITE = new THREE.Color('#ffffff'), NIGHT_TINT = new THREE.Color('#27314a');

/**
 * Applies the hour to the scene: lights, fog, exposure; the sky gradient, hills and clouds now and then.
 * Returns true when the reflections should be rebuilt (every couple of game hours).
 */
export function applyDaylight(hour, force = false) {
    const T = weatherSky(skyAt(hour));
    S.tod = T;
    NIGHT.value = T.night;
    const r = S.renderer, sc = S.scene;
    r.toneMappingExposure = T.exposure;
    sc.background.copy(T.bottom);
    sc.fog.color.copy(T.bottom);
    sc.fog.near = T.fog[0]; sc.fog.far = T.fog[1];
    S.hemi.color.copy(T.hemiSky); S.hemi.groundColor.copy(T.hemiGround); S.hemi.intensity = T.hemiI;
    S.sun.color.copy(T.sun); S.sun.intensity = T.sunI;
    S.scene.environmentIntensity = 0.65 * (1 - 0.75 * T.night);

    const changed = force || S.skyHour === undefined || Math.abs(hourDiff(S.skyHour, T.hour)) > 0.03 || S.skyWeather !== T.weatherKey;
    if (changed) {
        S.skyHour = T.hour;
        S.skyWeather = T.weatherKey;
        paintSky(S.sky, T);
        tint.copy(WHITE).lerp(NIGHT_TINT, T.night);
        // The hills were coloured against the first sky: pull them towards the present one.
        S.ridges?.children.forEach(m => m.material.color.copy(tint));
        if (S.clouds) for (const s of S.clouds.children) { s.material.color.copy(tint).lerp(T.sun, 0.25 * (1 - T.night)).lerp(T.mid, Math.min(1, (T.weatherKey % 100) / 40) * 0.6); s.material.opacity = Math.min(1, 0.9 - 0.55 * T.night + 0.3 * (T.weatherKey % 100) / 40); }
        // Clouds hide the stars and the moon.
        const clear = 1 - Math.min(1, (T.weatherKey % 100) / 40);
        if (S.stars) S.stars.material.opacity = Math.max(0, (T.night - 0.45) / 0.55) * clear;
        if (S.moon) S.moon.material.opacity = (T.moon ? Math.max(0, (T.night - 0.3) / 0.7) : 0) * clear;
        applyNight(T.night);
    }
    const envDue = force || S.envHour === undefined || Math.abs(hourDiff(S.envHour, T.hour)) > 1.5;
    if (envDue) S.envHour = T.hour;
    return envDue;
}

function hourDiff(a, b) { let d = b - a; if (d > 12) d -= 24; if (d < -12) d += 24; return d; }
