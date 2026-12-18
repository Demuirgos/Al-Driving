// What the road does to the traffic and the traffic to the road: puddles and sand drifts on the asphalt, spray
// behind wheels on a wet road, splashes, dust plumes, tyre smoke and the black marks of a skid.
// The simulation decides where the patches lie and how full they are (frame fields `sp` and `w`); grip is its business.

import { THREE, S, NIGHT, canvasTexture } from './core.js';
import { groundBelow as groundAt } from './terrain.js';
import { WX } from './weather.js';

const MAX = 1500, MARKS = 500, RANGE = 75, REBUILD = 45;
let F = null;

const VERT = `
attribute float size; attribute vec4 tint; varying vec4 vTint; uniform float uScale;
void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vTint = tint;
    // Fades out right in front of the eye, where one particle would fill the view.
    vTint.a *= smoothstep(0.6, 3.0, -mv.z);
    gl_PointSize = min(size * uScale / max(0.1, -mv.z), 400.0);
    gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying vec4 vTint; uniform sampler2D map;
void main() {
    float a = texture2D(map, gl_PointCoord).a * vTint.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vTint.rgb, a);
    #include <colorspace_fragment>
}`;

export function initRoadFx() {
    const blob = canvasTexture(128, 128, (g, w, h) => {
        // An irregular pool: soft lobes around a solid middle.
        for (let i = 0; i < 26; i++) {
            const a = i / 26 * Math.PI * 2, r = 30 + 9 * Math.sin(a * 3 + 1) + 6 * Math.sin(a * 7);
            const x = w / 2 + Math.cos(a) * r * 0.75, y = h / 2 + Math.sin(a) * r * 0.75;
            const gr = g.createRadialGradient(x, y, 0, x, y, 24);
            gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gr; g.fillRect(0, 0, w, h);
        }
    });
    const puff = canvasTexture(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const decal = (material, order) => {
        Object.assign(material, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 });
        const m = new THREE.Mesh(new THREE.BufferGeometry(), material);
        m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = order;
        S.scene.add(m);
        return m;
    };
    const water = decal(new THREE.MeshStandardMaterial({ map: blob, vertexColors: true, roughness: 0.06, metalness: 0.25, envMapIntensity: 1.6 }), 1);
    const sand = decal(new THREE.MeshStandardMaterial({ map: blob, vertexColors: true, roughness: 1 }), 1);

    const marks = decal(new THREE.MeshBasicMaterial({ color: '#0c0c0d', opacity: 0.5 }), 1);
    marks.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MARKS * 18), 3).setUsage(THREE.DynamicDrawUsage));
    marks.geometry.setDrawRange(0, 0);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { map: { value: puff }, uScale: { value: 600 } }
    }));
    pts.frustumCulled = false; pts.renderOrder = 6;
    S.scene.add(pts);
    F = { water, sand, marks, markN: 0, markTotal: 0, tracks: null, pts, live: [], patches: [], age: 0, debt: new Map() };
}

/** Forget everything (the scene disposes of its own geometries and materials). */
export function resetRoadFx() { F = null; }

const depthOf = p => p.kind === 1 ? (WX.standing ?? 0) : Math.max(WX.sand ?? 0, p.base) * (1 - 0.8 * WX.wet);

/** Lays the patches on the ground: one quad each, tilted with the road, as opaque as the patch is deep. */
function layPatches() {
    for (const kind of [1, 2]) {
        const pos = [], nor = [], uv = [], col = [], idx = [];
        for (const p of F.patches) {
            if (p.kind !== kind) continue;
            const depth = depthOf(p);
            if (depth < 0.03) continue;
            // The soft edge of the picture lies outside the ellipse the wheels feel. Puddles shrink as they dry.
            const grow = 1.25 * (kind === 1 ? 0.55 + 0.45 * depth : 1), c = Math.cos(p.ang), s = Math.sin(p.ang), n = pos.length / 3;
            for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                const x = p.x + (c * i * p.a - s * j * p.b) * grow, y = p.y + (s * i * p.a + c * j * p.b) * grow;
                pos.push(x, groundAt(x, y) + 0.045, y); nor.push(0, 1, 0); uv.push((i + 1) / 2, (j + 1) / 2);
                if (kind === 1) col.push(0.11, 0.13, 0.155, Math.min(0.85, 0.3 + depth * 0.6));
                else col.push(0.6, 0.43, 0.24, Math.min(0.85, depth * 1.1));
            }
            idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
        }
        const g = (kind === 1 ? F.water : F.sand).geometry;
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
        g.setIndex(idx);
        (kind === 1 ? F.water : F.sand).visible = idx.length > 0;
    }
}

/** Depth of water and sand under a point. */
function under(x, y) {
    let water = 0, sand = 0;
    for (const p of F.patches) {
        const dx = x - p.x, dy = y - p.y;
        if (dx * dx + dy * dy > 40) continue;
        const c = Math.cos(p.ang), s = Math.sin(p.ang);
        if (((dx * c + dy * s) / p.a) ** 2 + ((dy * c - dx * s) / p.b) ** 2 > 1) continue;
        if (p.kind === 1) water = Math.max(water, depthOf(p)); else sand = Math.max(sand, depthOf(p));
    }
    return { water, sand };
}

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
function puffAt(x, y, z, vx, vy, vz, life, size, grow, color, alpha, fall) {
    if (F.live.length >= MAX) return;
    F.live.push({ x, y, z, vx, vy, vz, t: 0, life, size, grow, color, alpha, fall });
}

/** Whole particles out of a rate per second, keeping the remainder for the next frame. */
function count(key, rate, dt) {
    const v = (F.debt.get(key) ?? 0) + rate * dt, n = Math.floor(v);
    F.debt.set(key, v - n);
    return Math.min(n, 14);
}

function stir(v, dt) {
    const sp = Math.abs(v.speed);
    if (sp < 3) return;
    const { water, sand } = under(v.x, v.y), c = Math.cos(v.ang), s = Math.sin(v.ang);
    const big = v.L > 6 ? 2 : v.W < 1 ? 0.45 : 1, half = v.W < 1 ? 0 : v.W * 0.4, back = -v.L * 0.32;
    const at = side => [v.x + c * back - s * half * side, v.y + s * back + c * half * side];
    const day = 1 - 0.75 * NIGHT.value;
    // Spray: a fine mist thrown up behind the wheels, growing with the square of the speed.
    const mist = WX.wet > 0.25 ? WX.wet * Math.min(1, ((sp - 3) / 22) ** 2) * (0.5 + 0.5 * Math.min(1, WX.rain * 2)) : 0;
    for (let n = count(v.id + 's', 150 * mist * big, dt); n > 0; n--) {
        const side = n % 2 ? 1 : -1, [x, y] = at(side), k = 0.35 + Math.random() * 0.35;
        puffAt(x + rnd(0.2), y + rnd(0.2), v.z + 0.15, c * sp * k - s * side * 0.8 + rnd(0.7), s * sp * k + c * side * 0.8 + rnd(0.7), 0.8 + Math.random() * 1.6,
            0.5 + Math.random() * 0.5, 0.35 * big, 2.6 * big, [0.66 * day, 0.7 * day, 0.75 * day], 0.13, 2.5);
    }
    // Splash: sheets of water thrown sideways out of a puddle.
    for (let n = count(v.id + 'w', water > 0.15 ? 260 * water * Math.min(1, sp / 14) * big : 0, dt); n > 0; n--) {
        const side = n % 2 ? 1 : -1, [x, y] = at(side), out = (1.5 + Math.random() * 2.5) * Math.min(1.4, sp / 10);
        puffAt(x + rnd(0.2), y + rnd(0.2), v.z + 0.1, c * sp * 0.5 - s * side * out, s * sp * 0.5 + c * side * out, 1 + Math.random() * 2.4 * Math.min(1, sp / 12),
            0.6, 0.16, 0.9, [0.72 * day, 0.77 * day, 0.82 * day], 0.4, 9.8);
    }
    // Dust: a plume that hangs in the air and drifts with the wind.
    const dusty = Math.max(sand, (WX.sand ?? 0) * 0.35) * (1 - WX.wet) * Math.min(1, sp / 12);
    for (let n = count(v.id + 'd', dusty > 0.04 ? 85 * dusty * big : 0, dt); n > 0; n--) {
        const [x, y] = at(n % 2 ? 1 : -1);
        puffAt(x + rnd(0.3), y + rnd(0.3), v.z + 0.15, c * sp * 0.25 + rnd(0.8), s * sp * 0.25 + rnd(0.8), 0.5 + Math.random() * 0.9,
            1.2 + Math.random() * 1.4, 0.5 * big, 1.9, [0.68 * day, 0.52 * day, 0.33 * day], 0.2, -0.1);
    }
}

/** Skid marks under the wheels that slide (both rear wheels of a car, the one line of a motorcycle), and tyre smoke. */
function skid(v, slip, dt) {
    const sliding = slip > 0.5 && Math.abs(v.speed) > 3 && WX.wet < 0.4;
    if (!sliding) { F.tracks = null; return; }
    const c = Math.cos(v.ang), s = Math.sin(v.ang), back = -v.L * 0.3;
    const sides = v.W < 1 ? [0] : [-1, 1], w = v.W < 1 ? 0.06 : v.L > 6 ? 0.16 : 0.1;
    const now = sides.map(k => [v.x + c * back - s * k * v.W * 0.42, v.y + s * back + c * k * v.W * 0.42]);
    if (F.tracks) {
        if (Math.hypot(now[0][0] - F.tracks[0][0], now[0][1] - F.tracks[0][1]) < 0.25) return;
        const arr = F.marks.geometry.attributes.position;
        now.forEach(([x1, y1], k) => {
            const [x0, y0] = F.tracks[k], L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L * w, ny = (x1 - x0) / L * w;
            const g0 = groundAt(x0, y0) + 0.042, g1 = groundAt(x1, y1) + 0.042;
            const q = [[x0 - nx, g0, y0 - ny], [x1 + nx, g1, y1 + ny], [x1 - nx, g1, y1 - ny], [x0 - nx, g0, y0 - ny], [x0 + nx, g0, y0 + ny], [x1 + nx, g1, y1 + ny]];
            q.forEach((p, i) => arr.setXYZ(F.markN * 6 + i, ...p));
            F.markN = (F.markN + 1) % MARKS; F.markTotal = Math.min(MARKS, F.markTotal + 1);
        });
        arr.needsUpdate = true;
        F.marks.geometry.setDrawRange(0, F.markTotal * 6);
    }
    F.tracks = now;
    const day = 1 - 0.75 * NIGHT.value;
    for (const [x, y] of now) puffAt(x, y, v.z + 0.1, rnd(0.5), rnd(0.5), 0.5, 1, 0.4, 1.6, [0.8 * day, 0.8 * day, 0.82 * day], 0.16 * slip, -0.2);
}

/** Per frame, after the vehicles have been placed. player: {x, y, z, ang, speed, slip, L, W}. */
export function updateRoadFx(f, player, vehicles, dt) {
    if (!F) return;
    if (f.sp) {
        F.patches = [];
        for (let i = 0; i + 6 < f.sp.length; i += 7)
            F.patches.push({ kind: f.sp[i], x: f.sp[i + 1], y: f.sp[i + 2], a: f.sp[i + 3], b: f.sp[i + 4], ang: f.sp[i + 5], base: f.sp[i + 6] });
        f.sp = null; F.age = 0;
    }
    // Laid again now and then: puddles fill and dry, and the ground is only known once its region has streamed in.
    if (F.age++ % REBUILD === 0) layPatches();

    if (dt > 0) {
        stir({ ...player, id: 'p' }, dt);
        skid(player, player.slip, dt);
        for (const [id, v] of vehicles)
            if ((v.x - player.x) ** 2 + (v.y - player.y) ** 2 < RANGE * RANGE)
                stir({ id, x: v.x, y: v.y, z: v.group.position.y, ang: v.ang, speed: v.speed, L: v.L, W: v.W }, dt);
        if (F.debt.size > 600) F.debt.clear();
    }

    const g = F.pts.geometry, pos = g.attributes.position, size = g.attributes.size, tint = g.attributes.tint;
    const wx = Math.cos(WX.windA) * WX.wind * 5, wy = Math.sin(WX.windA) * WX.wind * 5;
    let n = 0;
    for (const q of F.live) {
        q.t += dt;
        if (q.t >= q.life) continue;
        // Air slows the drops down and carries them with the wind.
        const k = Math.exp(-dt * 2.2);
        q.vx = wx + (q.vx - wx) * k; q.vy = wy + (q.vy - wy) * k; q.vz -= q.fall * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt;
        const fade = 1 - q.t / q.life;
        pos.setXYZ(n, q.x, q.z, q.y); size.setX(n, q.size); tint.setXYZW(n, q.color[0], q.color[1], q.color[2], q.alpha * fade * Math.min(1, q.t * 12));
        F.live[n++] = q;
    }
    F.live.length = n;
    g.setDrawRange(0, n);
    F.pts.visible = n > 0;
    if (n) pos.needsUpdate = size.needsUpdate = tint.needsUpdate = true;
    F.pts.material.uniforms.uScale.value = S.renderer.domElement.height / (2 * Math.tan(S.camera.fov * Math.PI / 360));
}
