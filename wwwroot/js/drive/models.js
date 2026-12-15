// Vehicle and pedestrian models, built from simple extruded profiles and merged into a handful of
// meshes per object. Wheels and limbs are animated through shared instanced meshes.

import { THREE, Builder, UNIT_BOX, CAR_COLORS, TAXI_COLORS, hash, shade, S, NIGHT } from './core.js';

// ---------------------------------------------------------------- materials

const M = {};
export function materials() {
    if (M.paint) return M;
    M.paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.12 });
    M.glass = new THREE.MeshPhysicalMaterial({ color: '#27323d', roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.6, specularIntensity: 1 });
    M.trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
    M.cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    M.brakeOff = new THREE.MeshStandardMaterial({ color: '#5e1010', roughness: 0.35 });
    M.brakeOn = new THREE.MeshStandardMaterial({ color: '#ff3030', emissive: '#ff1a1a', emissiveIntensity: 2.6 });
    M.indOff = new THREE.MeshStandardMaterial({ color: '#7a5214', roughness: 0.35 });
    M.indOn = new THREE.MeshStandardMaterial({ color: '#ffb000', emissive: '#ffa000', emissiveIntensity: 3.2 });
    M.sirenRed = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1010', emissiveIntensity: 4 });
    M.sirenBlue = new THREE.MeshStandardMaterial({ color: '#2f6bff', emissive: '#1f5bff', emissiveIntensity: 4 });
    M.sirenOff = new THREE.MeshStandardMaterial({ color: '#552222' });
    M.lit = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.4 });
    return M;
}

// ---------------------------------------------------------------- part helpers

const extrudeCache = new Map();
/** Profile in X (length) / Y (height), extruded across the width (Z), centred. Cached by key. */
function extrude(key, shapeFn, width, bevel = 0.05) {
    let g = extrudeCache.get(key);
    if (!g) {
        g = new THREE.ExtrudeGeometry(shapeFn(), {
            depth: Math.max(0.02, width - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel,
            bevelSize: bevel * 0.6, bevelSegments: 2, curveSegments: 10
        });
        g.translate(0, 0, -(width - 2 * bevel) / 2);
        g.deleteAttribute('uv');
        g.computeVertexNormals();
        extrudeCache.set(key, g);
    }
    return g;
}

/** A parts list collects geometry by material group, plus lamp anchor points and wheels. */
class Parts {
    constructor() {
        this.groups = { paint: new Builder(), glass: new Builder(), trim: new Builder(), roof: new Builder(), lit: new Builder(), cloth: new Builder(), lamp: new Builder() };
        this.lamps = { brake: [], indL: [], indR: [], siren: [] };
        this.wheels = [];
    }
    add(group, geo, m, color) { this.groups[group].add(geo, m, color); }
    box(group, x, y, z, sx, sy, sz, color, rz = 0, ry = 0) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(sx, sy, sz));
        this.groups[group].add(UNIT_BOX, m, color);
    }
    beam(group, p0, p1, t, color, tz = t) {
        const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
        const d = b.clone().sub(a), len = d.length();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
        this.groups[group].add(UNIT_BOX, new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(len, t, tz)), color);
    }
    corners(L, W, y, inset = 0.08) {
        this.lamps.indL.push([L / 2 - 0.03, y, -(W / 2 - inset)], [-L / 2 + 0.03, y, -(W / 2 - inset)]);
        this.lamps.indR.push([L / 2 - 0.03, y, W / 2 - inset], [-L / 2 + 0.03, y, W / 2 - inset]);
    }
    wheel(x, z, r, w, front = false) { this.wheels.push({ x, z, r, w, front }); }
    /** A lamp lens: id 0 headlamp, 1 brake/tail, 2 left indicator, 3 right indicator, 4 and 5 the two siren lamps. */
    lamp(id, x, y, z, sx, sy, sz, color, ry = 0) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
        this.groups.lamp.add(UNIT_BOX, m, color, [id, 0]);
    }
}

const I = new THREE.Matrix4();
const scaleY = k => new THREE.Matrix4().makeScale(1, k, 1);

// ---------------------------------------------------------------- cars

// Smooth curve through [x, y] control points (Catmull-Rom), clamped at the ends.
function curve(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    const n = pts.length;
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)][1], p1 = pts[i][1], p2 = pts[i + 1][1], p3 = pts[Math.min(n - 1, i + 2)][1];
    const t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
function linear(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++)
        if (x <= pts[i + 1][0]) return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
    return pts[pts.length - 1][1];
}

/**
 * Lofted solid along X: every station is a rounded-rectangle (superellipse) cross-section between heights
 * yb and yt, half-width hw, narrowing towards the top by `tumble`. Ends are capped. Smooth normals.
 */
export function loft(stations, { M = 28, n = 4.5 } = {}) {
    const pos = [], idx = [];
    for (const st of stations) {
        const cy = (st.yb + st.yt) / 2, hy = Math.max(0.001, (st.yt - st.yb) / 2);
        for (let j = 0; j < M; j++) {
            const th = j / M * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
            const ez = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), ey = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
            pos.push(st.x, cy + hy * ey, st.hw * ez * (1 - (st.tumble ?? 0) * Math.max(0, ey)));
        }
    }
    for (let i = 0; i < stations.length - 1; i++)
        for (let j = 0; j < M; j++) {
            const a = i * M + j, b = (i + 1) * M + j, c = i * M + (j + 1) % M, d = (i + 1) * M + (j + 1) % M;
            idx.push(a, b, c, b, d, c);
        }
    // Caps with their own vertices, so the ends keep a crisp edge.
    for (const [k, sign] of [[0, -1], [stations.length - 1, 1]]) {
        const base = pos.length / 3, st = stations[k];
        pos.push(st.x, (st.yb + st.yt) / 2, 0);
        for (let j = 0; j < M; j++) pos.push(pos[(k * M + j) * 3], pos[(k * M + j) * 3 + 1], pos[(k * M + j) * 3 + 2]);
        for (let j = 0; j < M; j++) {
            const r0 = base + 1 + j, r1 = base + 1 + (j + 1) % M;
            if (sign > 0) idx.push(base, r1, r0); else idx.push(base, r0, r1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

const loftCache = new Map();
function cachedLoft(key, make) {
    let g = loftCache.get(key);
    if (!g) { g = make(); loftCache.set(key, g); }
    return g;
}

/** Key dimensions of a saloon / hatchback, shared with the first-person cockpit. */
export function carGeom(L, W, hatch) {
    const x1 = L / 2 - 1.15;                          // windscreen base
    const x0 = hatch ? -L / 2 + 0.22 : -L / 2 + 0.95; // rear glass base
    const r1 = L * 0.05;                              // roof, front edge
    const r0 = hatch ? -L / 2 + 0.42 : -L * 0.2;      // roof, rear edge
    const xf = L * 0.3, xr = -L * 0.31;               // axles
    const belt = 0.98, roof = 1.45;
    const top = hatch
        ? [[-L / 2, 0.6], [-L / 2 + 0.05, 0.86], [-L / 2 + 0.2, 0.975], [x1, 0.965], [L / 2 - 0.5, 0.88], [L / 2 - 0.14, 0.8], [L / 2, 0.6]]
        : [[-L / 2, 0.62], [-L / 2 + 0.05, 0.86], [-L / 2 + 0.25, 0.95], [x0, 0.985], [x1, 0.965], [L / 2 - 0.5, 0.88], [L / 2 - 0.14, 0.8], [L / 2, 0.6]];
    const hw = x => {
        const k = Math.max(0, (Math.abs(x) - (L / 2 - 0.55)) / 0.55);
        return W / 2 * Math.sqrt(Math.max(0.3, 1 - 0.36 * k * k * k));
    };
    const roofLine = [[x0, belt], [r0, roof - 0.02], [r1, roof], [x1, belt - 0.02]];
    return { L, W, x0, x1, r0, r1, xf, xr, belt, roof, top, hw, roofLine, hatch, topAt: x => curve(top, x), roofAt: x => linear(roofLine, x) };
}

/** Saloon (0), hatchback (1) or a taller crossover (2). */
function addCar(P, L, W, paint, variant, { taxiSign = false } = {}) {
    const hatch = variant === 1 || taxiSign;
    const k = variant === 2 ? 1.08 : 1;
    const G = carGeom(L, W, hatch);
    const lift = scaleY(k);
    const R = 0.43, wcy = 0.34;
    const key = `${L}|${W}|${hatch}`;

    // Lower body, with wheel arches cut into its underside.
    P.add('paint', cachedLoft('body|' + key, () => {
        const N = 36, st = [];
        for (let i = 0; i <= N; i++) {
            const x = -L / 2 + L * (0.5 - 0.5 * Math.cos(Math.PI * i / N));
            let yb = linear([[-L / 2, 0.42], [-L / 2 + 0.3, 0.3], [L / 2 - 0.3, 0.3], [L / 2, 0.4]], x);
            for (const xa of [G.xf, G.xr]) {
                const dx = x - xa;
                if (Math.abs(dx) < R) yb = Math.max(yb, wcy + Math.sqrt(R * R - dx * dx));
            }
            st.push({ x, yb, yt: curve(G.top, x), hw: G.hw(x), tumble: 0.07 });
        }
        return loft(st, { n: 5, M: 20 });
    }), lift, paint);
    // Dark underbody: what you see inside the wheel arches.
    P.box('trim', 0, 0.42, 0, L - 0.5, 0.36, W - 0.42, '#151618');

    // Glasshouse: a narrower loft whose sides lean in (tumblehome).
    P.add('glass', cachedLoft('glass|' + key, () => {
        const N = 12, st = [];
        for (let i = 0; i <= N; i++) {
            const x = G.x0 + (G.x1 - G.x0) * i / N;
            const yt = linear(G.roofLine, x), yb = curve(G.top, x) - 0.03;
            st.push({ x, yb: Math.min(yb, yt - 0.005), yt, hw: G.hw(x) - 0.07, tumble: 0.2 });
        }
        return loft(st, { n: 7, M: 16 });
    }), lift, '#ffffff');

    // Roof panel and pillars: a separate group, hidden from the driver's own seat.
    P.add('roof', cachedLoft('roof|' + key, () => {
        const N = 8, st = [];
        for (let i = 0; i <= N; i++) {
            const x = G.r0 - 0.04 + (G.r1 - G.r0 + 0.1) * i / N;
            const y = linear(G.roofLine, Math.max(G.r0, Math.min(G.r1, x)));
            st.push({ x, yb: y - 0.07, yt: y + 0.025, hw: (G.hw(x) - 0.07) * 0.82 + 0.015, tumble: 0.05 });
        }
        return loft(st, { n: 4, M: 16 });
    }), lift, paint);
    const zb = x => G.hw(x) - 0.075, zt = x => (G.hw(x) - 0.07) * 0.8;
    const xb = (G.r0 + G.r1) / 2 - 0.08;
    for (const s of [-1, 1]) {
        P.beam('roof', [G.x1 + 0.02, G.belt * k, s * zb(G.x1)], [G.r1, G.roof * k, s * zt(G.r1)], 0.075, paint, 0.06);
        P.beam('roof', [xb, (G.belt + 0.01) * k, s * zb(xb)], [xb - 0.03, (G.roof - 0.01) * k, s * zt(xb)], 0.1, paint, 0.05);
        P.beam('roof', [G.x0 - 0.02, G.belt * k, s * zb(G.x0)], [G.r0, (G.roof - 0.02) * k, s * zt(G.r0)], hatch ? 0.16 : 0.11, paint, 0.06);
        P.box('roof', G.x1 - 0.12, (G.belt + 0.07) * k, s * (G.hw(G.x1) + 0.09), 0.16, 0.11, 0.17, paint);   // door mirrors
        // Window seal along the belt, door shut lines and handles.
        P.beam('trim', [G.x0, (G.belt + 0.005) * k, s * (zb(G.x0) + 0.03)], [G.x1, (G.belt - 0.01) * k, s * (zb(G.x1) + 0.03)], 0.025, '#202225', 0.03);
        for (const xs of [G.x1 - 0.12, xb, ...(hatch ? [] : [G.x0 + 0.12])])
            P.box('trim', xs, 0.64, s * (G.hw(xs) - 0.004), 0.012, 0.6, 0.012, '#2c2e31');
        for (const xh of [xb + 0.42, xb - 0.62]) P.box('trim', xh, 0.86 * k, s * (G.hw(xh) + 0.002), 0.18, 0.035, 0.02, shade(paint, -0.18));
    }
    // Bumpers (darker lower valances), grille, number plates, lights.
    const dark = '#1c1d20';
    P.box('trim', L / 2 - 0.1, 0.4, 0, 0.22, 0.16, W - 0.36, dark);
    P.box('trim', -L / 2 + 0.1, 0.42, 0, 0.22, 0.16, W - 0.36, dark);
    P.box('trim', L / 2 + 0.004, 0.62 * k, 0, 0.03, 0.12, W * 0.44, '#232528');
    P.box('trim', L / 2 + 0.015, 0.43, 0, 0.02, 0.11, 0.5, '#f4f4f0');
    P.box('trim', -L / 2 - 0.012, 0.55 * k, 0, 0.02, 0.11, 0.5, '#f4f4f0');
    for (const s of [-1, 1]) {
        // Headlamp units swept back into the wings, with a dark surround; indicators at their outer ends.
        P.box('trim', L / 2 - 0.09, 0.73 * k, s * (W / 2 - 0.36), 0.12, 0.14, 0.42, '#16181b', 0, s * 0.35);
        P.lamp(0, L / 2 - 0.05, 0.74 * k, s * (W / 2 - 0.37), 0.1, 0.1, 0.32, '#fff3d6', s * 0.35);
        P.lamp(s < 0 ? 2 : 3, L / 2 - 0.16, 0.73 * k, s * (W / 2 - 0.13), 0.12, 0.07, 0.1, '#ffb347', s * 0.6);
        // Side repeaters on the front wings.
        P.lamp(s < 0 ? 2 : 3, L / 2 - 0.72, 0.8 * k, s * (G.hw(L / 2 - 0.72) + 0.004), 0.08, 0.03, 0.02, '#ffb347');
        // Rear clusters: tail/brake lens wrapping round the corner, indicator above.
        const xr = -L / 2 + 0.02, zr = G.hw(-L / 2 + 0.1) - 0.2;
        P.box('trim', xr + 0.01, 0.79 * k, s * zr, 0.06, 0.2, 0.4, '#1a1416');
        P.lamp(1, xr - 0.012, 0.76 * k, s * zr, 0.04, 0.1, 0.36, '#ff2a2a');
        P.lamp(1, xr + 0.12, 0.76 * k, s * (zr + 0.17), 0.22, 0.1, 0.04, '#ff2a2a', s * -0.25);
        P.lamp(s < 0 ? 2 : 3, xr - 0.012, 0.86 * k, s * zr, 0.04, 0.05, 0.3, '#ffb347');
        // Sill line and, on the crossover, black arch cladding and roof rails.
        P.box('trim', 0, 0.37, s * (G.hw(0) - 0.04), L * 0.46, 0.08, 0.06, variant === 2 ? '#1d1e21' : shade(paint, -0.25));
        if (variant === 2) {
            for (const xa of [G.xf, G.xr]) P.add('trim', new THREE.TorusGeometry(R + 0.02, 0.045, 4, 10, Math.PI),
                new THREE.Matrix4().compose(new THREE.Vector3(xa, wcy, s * (G.hw(xa) - 0.03)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)), '#1d1e21');
            P.beam('roof', [G.r0 + 0.05, (G.roof + 0.04) * k, s * 0.5], [G.r1 - 0.05, (G.roof + 0.04) * k, s * 0.5], 0.035, '#2a2c30', 0.04);
        }
    }
    // Exhaust tailpipe and, on hatchbacks, a small spoiler over the tailgate.
    P.add('trim', new THREE.CylinderGeometry(0.035, 0.035, 0.18, 8).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(-L / 2 + 0.02, 0.27, -W * 0.28), '#3a3c40');
    if (hatch) P.box('roof', G.r0 - 0.02, (G.roof - 0.01) * k, 0, 0.2, 0.04, W * 0.78, paint);
    else P.box('trim', -L / 2 + 0.42, 0.97 * k, 0, 0.01, 0.01, W * 0.6, shade(paint, -0.2));   // boot-lid edge
    if (taxiSign) P.lamp(0, (G.r0 + G.r1) / 2, (G.roof + 0.11) * k, 0, 0.26, 0.17, 0.5, '#ffd34a');
    const wz = W / 2 - 0.19;
    P.wheel(G.xf, -wz, 0.33, 0.22, true); P.wheel(G.xf, wz, 0.33, 0.22, true);
    P.wheel(G.xr, -wz, 0.33, 0.22); P.wheel(G.xr, wz, 0.33, 0.22);
}

function addPickup(P, L, W, paint) {
    const side = new THREE.Shape();
    const rearCab = -L / 2 + 1.72, frontCab = L / 2 - 1.48;
    side.moveTo(-L / 2, 0.34);
    side.lineTo(L / 2, 0.34);
    side.lineTo(L / 2, 0.82);
    side.lineTo(L / 2 - 0.5, 0.98);
    side.lineTo(frontCab + 0.25, 0.98);
    side.lineTo(rearCab, 0.98);
    side.lineTo(-L / 2 + 0.15, 0.96);
    side.lineTo(-L / 2, 0.72);
    side.closePath();
    P.add('paint', extrude(`pickup|${L}|${W}`, () => side, W, 0.06), I, paint);

    P.box('roof', (rearCab + frontCab) / 2, 1.55, 0, frontCab - rearCab, 0.08, W * 0.78, paint);
    for (const s of [-1, 1]) {
        P.box('glass', (rearCab + frontCab) / 2, 1.27, s * (W / 2 + 0.01),
            frontCab - rearCab - 0.25, 0.38, 0.025, '#26323d');
        P.beam('roof', [rearCab, 0.96, s * (W / 2 - 0.08)], [rearCab, 1.54, s * W * 0.39], 0.08, paint);
        P.beam('roof', [frontCab, 0.98, s * (W / 2 - 0.08)], [frontCab + 0.3, 1.52, s * W * 0.39], 0.08, paint);
    }

    for (const s of [-1, 1]) {
        P.box('trim', -L * 0.27, 0.98, s * (W * 0.31), L * 0.37, 0.035, W * 0.28, '#202225');
        P.box('paint', -L * 0.27, 1.12, s * (W / 2 - 0.12), L * 0.4, 0.27, 0.11, paint);
        P.box('roof', frontCab + 0.08, 1.0, s * (W / 2 + 0.12), 0.18, 0.08, 0.22, paint);
        P.beam('roof', [frontCab + 0.58, 1.0, s * (W / 2 - 0.08)], [frontCab + 0.3, 1.5, s * W * 0.39], 0.07, paint);
        P.lamp(0, L / 2 - 0.08, 0.75, s * (W / 2 - 0.18), 0.1, 0.12, 0.18, '#fff3d6');
        P.lamp(1, -L / 2 + 0.05, 0.78, s * (W / 2 - 0.16), 0.05, 0.15, 0.18, '#ff2a2a');
        P.lamps.indL.push([L / 2 - 0.05, 0.77, -s * (W / 2 - 0.16)]);
        P.lamps.indR.push([L / 2 - 0.05, 0.77, s * (W / 2 - 0.16)]);
    }
    P.beam('roof', [frontCab + 0.3, 1.5, -W * 0.39], [frontCab + 0.3, 1.5, W * 0.39], 0.06, paint);
    P.box('trim', L / 2 + 0.01, 0.48, 0, 0.03, 0.13, W * 0.6, '#232528');
    const wz = W / 2 - 0.17, xf = L * 0.3, xr = -L * 0.31;
    P.wheel(xf, -wz, 0.39, 0.25, true); P.wheel(xf, wz, 0.39, 0.25, true);
    P.wheel(xr, -wz, 0.39, 0.25); P.wheel(xr, wz, 0.39, 0.25);
}

// ---------------------------------------------------------------- vans, trucks, buses

function vanBody(L, H) {
    const s = new THREE.Shape();
    const xr = -L * 0.3, xf = L * 0.3, ra = 0.43, cy = 0.36, by = 0.22;
    s.moveTo(-L / 2 + 0.15, by);
    s.lineTo(xr - ra, by); s.lineTo(xr - ra, cy); s.absarc(xr, cy, ra, Math.PI, 0, true); s.lineTo(xr + ra, by);
    s.lineTo(xf - ra, by); s.lineTo(xf - ra, cy); s.absarc(xf, cy, ra, Math.PI, 0, true); s.lineTo(xf + ra, by);
    s.lineTo(L / 2 - 0.15, by);
    s.quadraticCurveTo(L / 2, by, L / 2, 0.5);
    s.lineTo(L / 2, 0.95);
    s.lineTo(L / 2 - 0.55, 1.15);
    s.lineTo(L / 2 - 1.25, H - 0.05);
    s.quadraticCurveTo(L / 2 - 1.35, H, L / 2 - 1.5, H);
    s.lineTo(-L / 2 + 0.1, H);
    s.quadraticCurveTo(-L / 2, H, -L / 2, H - 0.1);
    s.lineTo(-L / 2, 0.4);
    s.quadraticCurveTo(-L / 2, by, -L / 2 + 0.15, by);
    return s;
}

function addVan(P, L, W, paint, { ambulance = false } = {}) {
    const H = ambulance ? 2.45 : 2.05;
    P.add('paint', extrude(`van|${L}|${W}|${H}`, () => vanBody(L, H), W, 0.06), I, paint);
    // Windscreen and cab side windows, a whisker proud of the body.
    const g = new THREE.Shape();
    g.moveTo(L / 2 - 1.55, 1.2); g.lineTo(L / 2 - 1.55, H - 0.25); g.lineTo(L / 2 - 1.3, H - 0.22); g.lineTo(L / 2 - 0.6, 1.2);
    P.add('glass', extrude(`vanglass|${L}|${W}|${H}`, () => g, W + 0.02, 0), new THREE.Matrix4().makeTranslation(0.012, 0, 0), '#ffffff');
    const dark = '#1c1d20';
    P.box('trim', L / 2 - 0.02, 0.38, 0, 0.16, 0.22, W - 0.02, dark);
    P.box('trim', -L / 2 + 0.02, 0.38, 0, 0.16, 0.22, W - 0.02, dark);
    P.box('trim', L / 2 + 0.07, 0.4, 0, 0.02, 0.11, 0.48, '#f4f4f0');
    for (const s of [-1, 1]) P.box('lit', L / 2 - 0.02, 0.8, s * (W / 2 - 0.3), 0.06, 0.14, 0.3, '#fff3d6');
    if (ambulance) {
        P.box('paint', 0, 1.05, 0, L + 0.02, 0.24, W + 0.02, '#d62c2c');
        P.box('paint', -L * 0.12, 1.75, 0, 0.9, 0.24, W + 0.02, '#d62c2c');
        P.box('paint', -L * 0.12, 1.75, 0, 0.24, 0.9, W + 0.02, '#d62c2c');
        P.box('trim', L / 2 - 1.6, H + 0.05, 0, 0.4, 0.1, W * 0.8, dark);
        P.lamps.siren.push([L / 2 - 1.6, H + 0.16, -0.35], [L / 2 - 1.6, H + 0.16, 0.35]);
    } else {
        P.box('trim', -L * 0.05, 1.0, W / 2 + 0.005, 0.02, 0.9, 0.02, '#8f9296');  // sliding-door line
    }
    P.lamps.brake.push([-L / 2 - 0.005, 0.95, -(W / 2 - 0.22)], [-L / 2 - 0.005, 0.95, W / 2 - 0.22]);
    P.corners(L, W, 0.8);
    P.wheel(L * 0.3, -(W / 2 - 0.18), 0.36, 0.24, true); P.wheel(L * 0.3, W / 2 - 0.18, 0.36, 0.24, true);
    P.wheel(-L * 0.3, -(W / 2 - 0.18), 0.36, 0.24); P.wheel(-L * 0.3, W / 2 - 0.18, 0.36, 0.24);
}

function addTruck(P, L, W, cab, cargo) {
    const cabShape = () => {
        const s = new THREE.Shape();
        s.moveTo(-1.0, 0.55); s.lineTo(1.0, 0.55); s.lineTo(1.0, 1.45); s.lineTo(0.72, 2.5);
        s.quadraticCurveTo(0.65, 2.62, 0.5, 2.62); s.lineTo(-1.0, 2.62); s.lineTo(-1.0, 0.55);
        return s;
    };
    const cx = L / 2 - 1.0;
    P.add('paint', extrude(`cab|${W}`, cabShape, W, 0.08), new THREE.Matrix4().makeTranslation(cx, 0, 0), cab);
    const ws = new THREE.Shape();
    ws.moveTo(0.99, 1.6); ws.lineTo(0.75, 2.45); ws.lineTo(0.68, 2.45); ws.lineTo(0.68, 1.6);
    P.add('glass', extrude(`cabglass|${W}`, () => ws, W * 0.92, 0), new THREE.Matrix4().makeTranslation(cx + 0.03, 0, 0), '#ffffff');
    for (const s of [-1, 1]) P.box('glass', cx + 0.15, 2.05, s * (W / 2 + 0.005), 0.8, 0.65, 0.02, '#ffffff');
    const len = L - 2.15;
    const box = () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(len, 0); s.lineTo(len, 2.55); s.lineTo(0, 2.55); s.lineTo(0, 0); return s; };
    P.add('paint', extrude(`cargo|${len}|${W}`, box, W, 0.05), new THREE.Matrix4().makeTranslation(-L / 2, 0.78, 0), cargo);
    P.box('trim', 0, 0.62, 0, L - 0.2, 0.25, W * 0.86, '#202124');
    P.box('trim', L / 2 + 0.02, 0.62, 0, 0.12, 0.25, W, '#2a2c30');
    P.box('trim', L / 2 + 0.07, 0.75, 0, 0.02, 0.11, 0.5, '#f4f4f0');
    for (const s of [-1, 1]) P.box('lit', L / 2 + 0.01, 0.95, s * (W / 2 - 0.3), 0.04, 0.16, 0.34, '#fff3d6');
    P.lamps.brake.push([-L / 2 - 0.005, 0.95, -(W / 2 - 0.25)], [-L / 2 - 0.005, 0.95, W / 2 - 0.25]);
    P.corners(L, W, 1.05);
    const r = 0.48, w = 0.3, z = W / 2 - 0.22;
    for (const s of [-1, 1]) {
        P.wheel(L / 2 - 1.05, s * z, r, w, true);
        P.wheel(-L / 2 + 1.35, s * z, r, w);
        if (L > 7) P.wheel(-L / 2 + 2.4, s * z, r, w);
    }
}

function addBus(P, L, W, livery) {
    const body = () => {
        const s = new THREE.Shape();
        const ra = 0.55, cy = 0.5, by = 0.32, xr = -L / 2 + 2.6, xf = L / 2 - 2.2;
        s.moveTo(-L / 2 + 0.2, by);
        s.lineTo(xr - ra, by); s.lineTo(xr - ra, cy); s.absarc(xr, cy, ra, Math.PI, 0, true); s.lineTo(xr + ra, by);
        s.lineTo(xf - ra, by); s.lineTo(xf - ra, cy); s.absarc(xf, cy, ra, Math.PI, 0, true); s.lineTo(xf + ra, by);
        s.lineTo(L / 2 - 0.15, by); s.quadraticCurveTo(L / 2, by, L / 2, 0.5);
        s.lineTo(L / 2, 2.8); s.quadraticCurveTo(L / 2, 3.08, L / 2 - 0.3, 3.08);
        s.lineTo(-L / 2 + 0.2, 3.08); s.quadraticCurveTo(-L / 2, 3.08, -L / 2, 2.85);
        s.lineTo(-L / 2, 0.5); s.quadraticCurveTo(-L / 2, by, -L / 2 + 0.2, by);
        return s;
    };
    P.add('paint', extrude(`bus|${L}|${W}`, body, W, 0.07), I, '#f2f1ec');
    P.box('paint', 0, 1.0, 0, L + 0.02, 0.32, W + 0.02, livery);
    P.box('paint', 0, 2.92, 0, L - 0.3, 0.1, W + 0.02, livery);
    P.box('glass', -0.3, 2.12, 0, L - 1.3, 1.0, W + 0.03, '#ffffff');
    P.box('glass', L / 2 + 0.01, 1.85, 0, 0.03, 1.55, W - 0.2, '#ffffff');
    // Window pillars.
    for (let x = -L / 2 + 1.1; x < L / 2 - 1.2; x += 1.45)
        P.box('paint', x, 2.12, 0, 0.1, 1.02, W + 0.05, '#f2f1ec');
    // Doors on the kerb side (right, +Z): front and middle.
    for (const x of [L / 2 - 1.0, -0.4]) P.box('glass', x, 1.55, W / 2 + 0.02, 1.1, 2.2, 0.02, '#ffffff');
    P.box('lit', L / 2 + 0.02, 2.82, 0, 0.03, 0.28, W * 0.7, '#ff9d2a');                // destination display
    P.box('trim', L / 2 + 0.02, 0.5, 0, 0.12, 0.3, W, '#2a2c30');
    for (const s of [-1, 1]) P.box('lit', L / 2 + 0.01, 0.75, s * (W / 2 - 0.35), 0.04, 0.16, 0.3, '#fff3d6');
    P.lamps.brake.push([-L / 2 - 0.005, 1.0, -(W / 2 - 0.25)], [-L / 2 - 0.005, 1.0, W / 2 - 0.25]);
    P.corners(L, W, 0.9);
    for (const s of [-1, 1]) {
        P.wheel(L / 2 - 2.2, s * (W / 2 - 0.25), 0.5, 0.32, true);
        P.wheel(-L / 2 + 2.6, s * (W / 2 - 0.25), 0.5, 0.32);
    }
}

function addScooter(P, L, W, paint, id) {
    const dark = '#1c1d20';
    P.box('paint', -0.18, 0.55, 0, 0.85, 0.34, 0.36, paint);
    P.box('trim', 0.18, 0.36, 0, 0.6, 0.06, 0.3, dark);
    P.box('paint', 0.47, 0.75, 0, 0.12, 0.62, 0.42, paint, -0.25);
    P.beam('trim', [0.66, 0.26, 0], [0.5, 1.02, 0], 0.05, '#555a60');
    P.box('trim', 0.5, 1.04, 0, 0.05, 0.05, 0.62, dark);
    P.box('trim', -0.22, 0.78, 0, 0.6, 0.1, 0.3, dark);
    P.box('lit', 0.55, 0.98, 0, 0.06, 0.1, 0.14, '#fff3d6');
    // Rider.
    const shirt = ['#2b4a73', '#7a2f2f', '#3b3b3b', '#4f6b3a', '#c9c2b4'][id % 5];
    const helmet = ['#e8e8e8', '#202020', '#c0392b', '#2471a3'][(id >> 2) % 4];
    P.box('cloth', -0.12, 1.14, 0, 0.26, 0.56, 0.38, shirt, -0.22);
    for (const s of [-1, 1]) {
        P.beam('cloth', [-0.2, 0.86, s * 0.12], [0.18, 0.88, s * 0.15], 0.15, '#2f3640');   // thighs
        P.beam('cloth', [0.18, 0.88, s * 0.15], [0.2, 0.42, s * 0.16], 0.13, '#2f3640');    // shins
        P.beam('cloth', [0.0, 1.36, s * 0.2], [0.46, 1.04, s * 0.27], 0.09, shirt);         // arms
    }
    P.add('cloth', new THREE.SphereGeometry(0.17, 12, 10), new THREE.Matrix4().makeTranslation(0.0, 1.55, 0), helmet);
    P.box('glass', 0.13, 1.55, 0, 0.04, 0.1, 0.22, '#ffffff');
    P.lamps.brake.push([-0.62, 0.62, 0]);
    P.lamps.indL.push([0.5, 1.04, -0.33], [-0.6, 0.66, -0.12]);
    P.lamps.indR.push([0.5, 1.04, 0.33], [-0.6, 0.66, 0.12]);
    P.wheel(0.62, 0, 0.25, 0.1, true);
    P.wheel(-0.62, 0, 0.25, 0.1);
}

function addTractor(P, L, W, id) {
    // A farm tractor (front at +X) with a small trailer of hay bales behind it.
    const body = ['#c0392b', '#2f7a3d', '#2471a3', '#d35400'][id % 4], dark = '#24262a';
    const tl = 2.9, tx = L / 2 - tl / 2;                     // tractor centre
    P.box('paint', tx + 0.55, 1.05, 0, 1.5, 0.75, 0.78, body);              // bonnet
    P.box('trim', tx + 1.32, 1.0, 0, 0.06, 0.55, 0.62, '#3a3d42');          // grille
    P.box('paint', tx - 0.45, 0.95, 0, 0.9, 0.6, 1.05, body);               // body under the seat
    P.box('trim', tx - 0.45, 1.35, 0, 0.45, 0.12, 0.5, dark);               // seat
    P.beam('trim', [tx + 1.0, 1.4, 0.22], [tx + 1.0, 2.0, 0.22], 0.08, '#555a60');   // exhaust
    // Safety frame (roll bar) and canopy.
    for (const s of [-1, 1]) P.beam('trim', [tx - 0.85, 0.9, s * 0.5], [tx - 0.85, 2.35, s * 0.5], 0.08, dark);
    P.box('paint', tx - 0.6, 2.38, 0, 0.9, 0.06, 1.15, body);
    // Driver.
    P.box('cloth', tx - 0.48, 1.68, 0, 0.3, 0.55, 0.42, ['#6b5a46', '#3b4f6b', '#7a3f2f'][id % 3]);
    P.add('cloth', new THREE.SphereGeometry(0.13, 10, 8), new THREE.Matrix4().makeTranslation(tx - 0.46, 2.08, 0), '#b07850');
    P.add('cloth', new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12), new THREE.Matrix4().makeTranslation(tx - 0.46, 2.2, 0), '#d8c9a3'); // straw hat
    P.add('cloth', new THREE.CylinderGeometry(0.1, 0.12, 0.12, 10), new THREE.Matrix4().makeTranslation(tx - 0.46, 2.26, 0), '#d8c9a3');
    P.beam('cloth', [tx - 0.4, 1.8, 0.2], [tx + 0.05, 1.55, 0.18], 0.08, '#6b5a46');
    P.beam('cloth', [tx - 0.4, 1.8, -0.2], [tx + 0.05, 1.55, -0.18], 0.08, '#6b5a46');
    P.box('trim', tx + 0.05, 1.55, 0, 0.05, 0.35, 0.35, dark);              // steering wheel
    // Mudguards over the big rear wheels.
    for (const s of [-1, 1]) P.box('paint', tx - 0.5, 1.45, s * (W / 2 - 0.3), 1.0, 0.08, 0.5, body);
    P.box('lit', tx + 1.34, 1.15, 0.25, 0.03, 0.12, 0.14, '#fff3d6');
    P.box('lit', tx + 1.34, 1.15, -0.25, 0.03, 0.12, 0.14, '#fff3d6');
    // Trailer.
    const rl = L - tl - 0.2, rx = -L / 2 + rl / 2;
    P.beam('trim', [rx + rl / 2, 0.7, 0], [tx - 1.2, 0.7, 0], 0.1, dark);
    P.box('trim', rx, 0.75, 0, rl, 0.12, W - 0.3, '#6b4f35');
    for (const s of [-1, 1]) P.box('trim', rx, 1.0, s * (W / 2 - 0.17), rl, 0.4, 0.06, '#7a5a3c');
    for (let k = 0; k < 2; k++) for (const s of [-1, 1]) P.box('cloth', rx - rl / 4 + k * rl / 2, 1.2, s * 0.42, rl * 0.45, 0.5, 0.75, '#d9b860');
    P.box('cloth', rx, 1.7, 0, rl * 0.6, 0.48, 0.75, '#cfae55');
    P.lamps.brake.push([-L / 2 - 0.005, 0.85, -(W / 2 - 0.25)], [-L / 2 - 0.005, 0.85, W / 2 - 0.25]);
    P.corners(L, W, 1.0);
    for (const s of [-1, 1]) {
        P.wheel(tx + 0.85, s * (W / 2 - 0.35), 0.42, 0.28, true);
        P.wheel(tx - 0.5, s * (W / 2 - 0.3), 0.74, 0.42);
        P.wheel(rx, s * (W / 2 - 0.2), 0.36, 0.2);
    }
}

function addCart(P, L, W, id) {
    // A donkey pulling a two-wheeled wooden cart, the driver sitting at the front of it.
    const coat = ['#7d7468', '#8a7a64', '#5f5a55'][id % 3], wood = '#8a6440', dark = '#3a3330';
    const dx = L / 2 - 0.75;                                      // donkey centre
    P.add('cloth', new THREE.CapsuleGeometry(0.28, 0.75, 4, 10).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(dx, 0.95, 0), coat);
    for (const [ox, oz] of [[0.35, 0.14], [0.35, -0.14], [-0.35, 0.14], [-0.35, -0.14]])
        P.beam('cloth', [dx + ox, 0.8, oz], [dx + ox, 0.05, oz], 0.09, coat);
    P.beam('cloth', [dx + 0.45, 1.05, 0], [dx + 0.72, 1.35, 0], 0.18, coat);             // neck
    P.box('cloth', dx + 0.85, 1.32, 0, 0.42, 0.2, 0.2, coat, -0.5);                       // head
    for (const s of [-1, 1]) P.beam('cloth', [dx + 0.72, 1.48, s * 0.06], [dx + 0.68, 1.75, s * 0.1], 0.05, coat); // ears
    P.box('cloth', dx + 0.05, 1.22, 0, 0.5, 0.06, 0.62, '#b03a2e');                      // saddle cloth
    // Shafts, cart box and load.
    const cx = -L / 2 + 1.05;
    for (const s of [-1, 1]) P.beam('trim', [cx + 0.6, 0.85, s * 0.55], [dx + 0.2, 0.95, s * 0.32], 0.06, wood);
    P.box('trim', cx, 0.85, 0, 1.9, 0.08, W - 0.2, wood);
    for (const s of [-1, 1]) P.box('trim', cx, 1.05, s * (W / 2 - 0.12), 1.9, 0.32, 0.05, shade(wood, -0.05));
    P.box('trim', cx - 0.95, 1.05, 0, 0.05, 0.32, W - 0.2, shade(wood, -0.05));
    const load = hash(id, 4);
    if (load < 0.5) for (let k = 0; k < 3; k++) P.add('cloth', new THREE.SphereGeometry(0.28, 8, 6), new THREE.Matrix4().makeTranslation(cx - 0.5 + k * 0.4, 1.12, (k % 2) * 0.2 - 0.1), '#e67e22');
    else P.box('cloth', cx - 0.3, 1.2, 0, 1.0, 0.45, 1.0, '#d9b860');
    // Driver in a djellaba.
    P.box('cloth', cx + 0.7, 1.35, 0, 0.36, 0.6, 0.45, ['#8a6f55', '#d8cfc0', '#6b6f75'][id % 3]);
    P.add('cloth', new THREE.SphereGeometry(0.12, 10, 8), new THREE.Matrix4().makeTranslation(cx + 0.72, 1.78, 0), '#b07850');
    P.add('cloth', new THREE.ConeGeometry(0.15, 0.25, 8), new THREE.Matrix4().makeTranslation(cx + 0.7, 1.92, 0), ['#8a6f55', '#d8cfc0', '#6b6f75'][id % 3]);
    P.lamps.brake.push([-L / 2 + 0.04, 1.0, 0]);
    P.wheel(cx, W / 2 - 0.05, 0.55, 0.08);
    P.wheel(cx, -(W / 2 - 0.05), 0.55, 0.08);
    void dark;
}

// ---------------------------------------------------------------- vehicle factory

/**
 * Builds the merged geometries for a vehicle. kind: 0 car, 1 truck, 2 ambulance, 3 broken-down truck,
 * 4 bus, 5 taxi, 6 scooter, 7 van, 8 tractor, 9 donkey cart, -1 the player's driving-school car.
 */
export function vehicleParts(kind, color, L, W, id = 0, model = 0) {
    const P = new Parts();
    const carColor = CAR_COLORS[((color % CAR_COLORS.length) + CAR_COLORS.length) % CAR_COLORS.length];
    switch (kind) {
        case -1:
            if (model === 3) addPickup(P, L, W, '#f4f4f1');
            else addCar(P, L, W, '#f4f4f1', model);
            break;
        case 0:
            if (model === 3) addPickup(P, L, W, carColor);
            else addCar(P, L, W, carColor, model);
            break;
        case 5: addCar(P, L, W, TAXI_COLORS[color % TAXI_COLORS.length], 1, { taxiSign: true }); break;
        case 7: addVan(P, L, W, ['#f2f2f0', '#d9dadc', '#3d5f8f', '#e9e4d6'][id % 4]); break;
        case 2: addVan(P, L, W, '#fbfbfb', { ambulance: true }); break;
        case 1: addTruck(P, L, W, ['#2e5c8a', '#a83232', '#e3e3e0', '#2f6e45'][id % 4], ['#e1e4e6', '#cfc6b4', '#3b6ea5'][id % 3]); break;
        case 3: addTruck(P, L, W, '#d97b29', '#9aa1a8'); break;
        case 4: addBus(P, L, W, ['#1f7a4d', '#c0392b', '#1f5fae'][id % 3]); break;
        case 6: addScooter(P, L, W, carColor, id); break;
        case 8: addTractor(P, L, W, id); break;
        case 9: addCart(P, L, W, id); break;
        default: addCar(P, L, W, carColor, 0);
    }
    // Lamp anchor points (vans, trucks, buses, two-wheelers...) become lenses of the shared lamp mesh.
    const small = kind === 6;
    for (const p of P.lamps.brake) P.lamp(1, ...p, 0.05, small ? 0.08 : 0.15, small ? 0.12 : 0.3, '#ff2a2a');
    for (const p of P.lamps.indL) P.lamp(2, ...p, 0.1, small ? 0.06 : 0.09, small ? 0.06 : 0.12, '#ffb347');
    for (const p of P.lamps.indR) P.lamp(3, ...p, 0.1, small ? 0.06 : 0.09, small ? 0.06 : 0.12, '#ffb347');
    P.lamps.siren.forEach((p, k) => P.lamp(4 + (k % 2), ...p, 0.3, 0.14, 0.5, k % 2 ? '#2f6bff' : '#ff2a2a'));
    if (P.groups.lit.count) appendBuilder(P.groups.lamp, P.groups.lit, I);   // other headlamps: id 0 (uv.x = 0.02)
    if (kind !== -1 && P.groups.roof.count) { appendBuilder(P.groups.paint, P.groups.roof, I); P.groups.roof = new Builder(); }
    if (P.groups.cloth.count) { appendBuilder(P.groups.trim, P.groups.cloth, I); P.groups.cloth = new Builder(); }
    const geos = {};
    for (const k of ['paint', 'glass', 'trim', 'roof']) geos[k] = P.groups[k].count ? P.groups[k].build() : null;
    geos.lamp = P.groups.lamp.count ? lampGeometry(P.groups.lamp) : null;
    return { geos, wheels: P.wheels };
}

/** Lamp lenses with their id as a vertex attribute, for the lamp material. */
function lampGeometry(b) {
    const g = b.build();
    const uv = g.attributes.uv, ids = new Float32Array(uv.count);
    for (let k = 0; k < uv.count; k++) ids[k] = Math.round(uv.getX(k));
    g.setAttribute('lampId', new THREE.Float32BufferAttribute(ids, 1));
    g.deleteAttribute('uv');
    return g;
}

const lampMats = new Map();
/**
 * Lamp material for one combination of lamps lit (brake, left, right, siren A, siren B). Every combination
 * shares one shader: each lens glows according to its id and the material's uniforms.
 */
export function lampMaterial(brake, left, right, sa, sb, lights = false) {
    const key = (brake ? 1 : 0) | (left ? 2 : 0) | (right ? 4 : 0) | (sa ? 8 : 0) | (sb ? 16 : 0) | (lights ? 32 : 0);
    let m = lampMats.get(key);
    if (m) return m;
    m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1 });
    const uLamp = { value: new THREE.Vector4(brake ? 1 : 0, left ? 1 : 0, right ? 1 : 0, sa ? 1 : 0) }, uSiren = { value: sb ? 1 : 0 }, uLights = { value: lights ? 1 : 0 };
    m.onBeforeCompile = sh => {
        sh.uniforms.uLamp = uLamp; sh.uniforms.uSiren = uSiren; sh.uniforms.uLights = uLights; sh.uniforms.uNight = NIGHT;
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float lampId;\nuniform vec4 uLamp;\nuniform float uSiren;\nuniform float uLights;\nuniform float uNight;\nvarying float vGlow;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                float lid = floor(lampId + 0.5);
                // Headlamps and tail lamps burn when the lights are on, brighter against the night.
                float head = mix(0.6 * (1.0 - 0.7 * uNight), 0.9 + 2.6 * uNight, uLights);
                vGlow = lid < 0.5 ? head : lid < 1.5 ? 0.12 + uLights * (0.4 + 0.7 * uNight) + uLamp.x * 2.6 : lid < 2.5 ? uLamp.y * 3.2 : lid < 3.5 ? uLamp.z * 3.2 : lid < 4.5 ? uLamp.w * 4.0 : uSiren * 4.0;`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vGlow;')
            .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.4, 1.0, clamp(vGlow, 0.0, 1.0));')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = vColor.rgb * vGlow;');
    };
    m.customProgramCacheKey = () => 'vehicle-lamp';
    lampMats.set(key, m);
    return m;
}

/** Same parts, appended into shared builders with a world transform (for static parked cars). */
export function addStaticCar(builders, matrix, L, W, color, variant) {
    const P = new Parts();
    addCar(P, L, W, CAR_COLORS[color % CAR_COLORS.length], variant);
    for (const k of ['paint', 'glass', 'trim', 'roof', 'lit', 'lamp']) {
        const src = P.groups[k];
        if (!src.count) continue;
        appendBuilder(builders[k === 'roof' ? 'paint' : k === 'lamp' ? 'trim' : k], src, matrix);
    }
    return P.wheels;
}

/**
 * Parked-car models, one per body variant, painted white so that each instance of an InstancedMesh
 * takes its own colour. Wheels are merged into the trim. Built once and shared by every region.
 */
const staticTemplates = new Map();
export function staticCarTemplate(variant) {
    let t = staticTemplates.get(variant);
    if (t) return t;
    const P = new Parts();
    addCar(P, 4.2, 1.75, '#ffffff', variant);
    const paint = new Builder(), trim = new Builder();
    appendBuilder(paint, P.groups.paint, I);
    if (P.groups.roof.count) appendBuilder(paint, P.groups.roof, I);
    appendBuilder(trim, P.groups.trim, I);
    if (P.groups.lamp.count) appendBuilder(trim, P.groups.lamp, I);
    const tyre = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12).rotateX(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.2, 0.2, 0.24, 8).rotateX(Math.PI / 2);
    for (const w of P.wheels) {
        trim.add(tyre, new THREE.Matrix4().makeTranslation(w.x, w.r, w.z), '#1b1b1d');
        trim.add(hub, new THREE.Matrix4().makeTranslation(w.x, w.r, w.z), '#a9adb3');
    }
    t = { paint: paint.build(), glass: P.groups.glass.build(), trim: trim.build(), lit: P.groups.lit.count ? P.groups.lit.build() : null };
    for (const g of Object.values(t)) if (g) g.userData.template = true;
    staticTemplates.set(variant, t);
    return t;
}
export function resetStaticCars() { staticTemplates.clear(); }

/** Appends one builder's triangles into another, transformed. */
export function appendBuilder(dst, src, matrix) {
    const base = dst.count;
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let k = 0; k < src.p.length; k += 3) {
        v.set(src.p[k], src.p[k + 1], src.p[k + 2]).applyMatrix4(matrix);
        dst.p.push(v.x, v.y, v.z);
        v.set(src.n[k], src.n[k + 1], src.n[k + 2]).applyMatrix3(nm).normalize();
        dst.n.push(v.x, v.y, v.z);
        dst.c.push(src.c[k], src.c[k + 1], src.c[k + 2]);
    }
    for (let k = 0; k < src.uv.length; k++) dst.uv.push(src.uv[k]);
    for (const i of src.i) dst.i.push(base + i);
}

// ---------------------------------------------------------------- wheels (instanced)

export function wheelGeometry() {
    const b = new Builder();
    const prof = [[0.62, -0.5], [0.86, -0.5], [0.96, -0.44], [1, -0.3], [1, 0.3], [0.96, 0.44], [0.86, 0.5], [0.62, 0.5]]
        .map(([r, y]) => new THREE.Vector2(r, y));
    const tyre = new THREE.LatheGeometry(prof, 18).rotateX(Math.PI / 2);
    const rim = new THREE.CylinderGeometry(0.62, 0.58, 0.96, 14).rotateX(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.2, 0.2, 1.1, 8).rotateX(Math.PI / 2);
    b.add(tyre, I, '#1b1b1d');
    b.add(rim, I, '#a9adb3');
    b.add(hub, I, '#6d7178');
    // Spokes so that rotation is visible.
    for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2;
        b.add(UNIT_BOX, new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a), new THREE.Vector3(0.5, 0.13, 1.06)), '#c9ccd1');
    }
    return b.build();
}

// ---------------------------------------------------------------- pedestrians

const SKIN = ['#c68a5e', '#b07850', '#d9a37a', '#8d5a3c', '#e0b48c'];
const HAIR = ['#2b1d14', '#3b2a1e', '#1a1410', '#6b4a2a', '#8a8a8a'];
const ROBE = ['#8a6f55', '#d8cfc0', '#6b6f75', '#a08060', '#efe9de', '#4f5b66', '#7a3f2f', '#3f5f4f'];
const SHIRT = ['#c0392b', '#2471a3', '#d4ac0d', '#7d3c98', '#17a589', '#ca6f1e', '#f2f2f2', '#34495e'];
const TROUSERS = ['#2f3a4f', '#3b3b3b', '#5a4a3a', '#1f2a44', '#6b6b6b'];
const SCARF = ['#7a2a3a', '#2a4a6a', '#e8e0d0', '#3a5a3a', '#5a3a6a', '#c08a5a', '#1f1f24'];

const pedCache = new Map();

/**
 * Body of a pedestrian (without legs and arms, which are instanced and animated).
 * outfit: 0 djellaba with hood, 1 shirt and jeans, 2 headscarf and long dress, 3 blouse and trousers,
 * 4 tracksuit and cap, 5 white djellaba and skullcap.
 */
export function pedestrianBody(outfit, id, child) {
    if (outfit === 6) return sheepBody(id);
    const pick = (arr, salt) => arr[Math.floor(hash(id, salt) * arr.length)];
    const skin = pick(SKIN, 1), hair = pick(HAIR, 2);
    const robe = outfit === 5 ? '#f1ede4' : pick(ROBE, 3), shirt = pick(SHIRT, 4), trousers = pick(TROUSERS, 5), scarf = pick(SCARF, 6);
    const key = `${outfit}|${skin}|${hair}|${robe}|${shirt}|${trousers}|${scarf}|${child}`;
    let entry = pedCache.get(key);
    if (entry) return entry;

    const b = new Builder();
    const at = (x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    const robed = outfit === 0 || outfit === 2 || outfit === 5;
    const top = robed ? (outfit === 2 ? scarf : robe) : shirt;
    // Torso (forward is +X, shoulders across Z).
    b.add(new THREE.CapsuleGeometry(0.16, 0.3, 4, 12), at(0, 1.21, 0, 0.72, 1, 1.32), outfit === 2 ? pick(ROBE, 7) : top);
    if (robed) b.add(new THREE.CylinderGeometry(0.2, 0.3, 1.0, 12), at(0, 0.62, 0, 0.82, 1, 1.12), outfit === 2 ? pick(ROBE, 7) : robe);
    else b.add(new THREE.CapsuleGeometry(0.1, 0.14, 4, 10).rotateX(Math.PI / 2), at(0, 0.93, 0, 1.1, 1, 1), trousers);
    // Neck and head.
    b.add(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 8), at(0, 1.5, 0), skin);
    b.add(new THREE.SphereGeometry(0.115, 12, 10), at(0.005, 1.62, 0, 1, 1.08, 0.95), skin);
    switch (outfit) {
        case 0: // djellaba hood hanging at the back
            b.add(new THREE.ConeGeometry(0.13, 0.34, 8).rotateZ(Math.PI), at(-0.14, 1.36, 0, 1, 1, 1.2), robe);
            b.add(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), at(-0.005, 1.64, 0, 1, 0.8, 1), hair);
            break;
        case 2: // headscarf
            b.add(new THREE.SphereGeometry(0.135, 12, 10), at(-0.03, 1.625, 0, 1, 1.1, 1), scarf);
            b.add(new THREE.CylinderGeometry(0.11, 0.21, 0.22, 12), at(-0.01, 1.46, 0), scarf);
            b.add(new THREE.SphereGeometry(0.075, 10, 8), at(0.07, 1.6, 0, 0.55, 1.1, 1), skin);
            break;
        case 3: // hair with a bun
            b.add(new THREE.SphereGeometry(0.122, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), at(-0.008, 1.63, 0), hair);
            b.add(new THREE.SphereGeometry(0.06, 8, 6), at(-0.12, 1.66, 0), hair);
            break;
        case 4: // cap
            b.add(new THREE.CylinderGeometry(0.122, 0.122, 0.08, 12), at(0, 1.7, 0), shirt);
            b.add(UNIT_BOX, at(0.12, 1.675, 0, 0.14, 0.02, 0.17), shirt);
            break;
        case 5: // skullcap and a short white beard
            b.add(new THREE.SphereGeometry(0.118, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), at(0, 1.665, 0, 1, 0.55, 1), '#f7f5ef');
            b.add(new THREE.SphereGeometry(0.07, 8, 6), at(0.08, 1.54, 0, 0.7, 1, 1.1), '#e8e6e0');
            break;
        default:
            b.add(new THREE.SphereGeometry(0.12, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), at(-0.005, 1.64, 0), hair);
    }
    if (child) b.add(UNIT_BOX, at(-0.17, 1.18, 0, 0.14, 0.32, 0.3), ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71'][id % 4]);
    entry = {
        geo: b.build(),
        legColor: robed ? '#3a2f28' : trousers,
        armColor: robed && outfit !== 2 ? robe : (outfit === 2 ? pick(ROBE, 7) : shirt),
        handColor: skin
    };
    pedCache.set(key, entry);
    return entry;
}

/** A sheep (facing +X), legs included: the flock is not animated limb by limb. */
function sheepBody(id) {
    const key = 'sheep|' + (id % 4);
    let entry = pedCache.get(key);
    if (entry) return entry;
    const b = new Builder();
    const wool = ['#ece6d8', '#e2dac8', '#f2eee4', '#d8cfbd'][id % 4], face = id % 3 === 0 ? '#2b2522' : '#e8dcc8';
    const at = (x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    b.add(new THREE.IcosahedronGeometry(0.42, 1), at(0, 0.66, 0, 1.35, 0.85, 0.9), wool);
    b.add(new THREE.IcosahedronGeometry(0.2, 1), at(0.5, 0.82, 0, 1.15, 0.9, 0.85), wool);
    b.add(new THREE.SphereGeometry(0.13, 10, 8), at(0.66, 0.78, 0, 1.3, 0.9, 0.8), face);
    for (const s of [-1, 1]) b.add(UNIT_BOX, at(0.6, 0.86, s * 0.12, 0.06, 0.04, 0.14), face);
    for (const [x, z] of [[0.28, 0.14], [0.28, -0.14], [-0.28, 0.14], [-0.28, -0.14]])
        b.add(new THREE.CylinderGeometry(0.035, 0.03, 0.42, 6), at(x, 0.21, z), '#3a302a');
    entry = { geo: b.build(), legColor: '#3a302a', armColor: wool, handColor: wool, animal: true };
    pedCache.set(key, entry);
    return entry;
}

// Limbs are white (tinted per instance) with dark shoes baked in.
export const LEG_GEO = (() => {
    const b = new Builder();
    b.add(new THREE.CapsuleGeometry(0.068, 0.66, 4, 8), new THREE.Matrix4().makeTranslation(0, -0.4, 0), '#ffffff');
    b.add(new THREE.CapsuleGeometry(0.05, 0.12, 3, 8).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(0.05, -0.82, 0), '#1e1e22');
    return b.build();
})();
export const ARM_GEO = new THREE.CapsuleGeometry(0.047, 0.5, 4, 8).translate(0, -0.3, 0);
