// The simulation thinks on a plan: a tidy grid of blocks. The world on screen is that plan bent, so streets curve
// and meet at odd angles. This mirrors Simulation/Warp.cs: the two must agree to the millimetre.
//
// Everything that stands still is built on the plan and bent once, vertex by vertex (bendGroup). What moves is placed
// in the world frame by frame (bendFrame), so cars and people keep their shape.

import { THREE } from './core.js';

const K1 = 1 / 190, K2 = 1 / 85, K3 = 1 / 330, K4 = 1 / 640, Q = 0.9;
let A = 0, B = 0, C = 0, P1 = 0, P2 = 0, P3 = 0, P4 = 0, P5 = 0, P6 = 0;

/** Parameters from .NET (WorldDto.Warp); none: the plan as it is. */
export function setWarp(p) { [A, B, C, P1, P2, P3, P4, P5, P6] = p?.length === 9 ? p : [0, 0, 0, 0, 0, 0, 0, 0, 0]; }

const shiftX = (x, y) => A * Math.sin(y * K1 + P1 + Q * Math.sin(x * K3)) + B * Math.sin(y * K2 + P2) + C * Math.sin(y * K4 + P5);
const shiftY = (x, y) => A * Math.sin(x * K1 + P3 + Q * Math.sin(y * K3)) + B * Math.sin(x * K2 + P4) - C * Math.sin(x * K4 + P6);

/** From the plan to the world. */
export const toWorld = (x, y) => [x + shiftX(x, y), y + shiftY(x, y)];

/** From the world back to the plan. */
export function toPlan(X, Y) {
    let x = X, y = Y;
    for (let k = 0; k < 50; k++) {
        const nx = X - shiftX(x, y), ny = Y - shiftY(x, y), d = Math.abs(nx - x) + Math.abs(ny - y);
        x = nx; y = ny;
        if (d < 1e-6) break;
    }
    return [x, y];
}

const J = [1, 0, 0, 1];
/** dX/dx, dX/dy, dY/dx, dY/dy at a point of the plan (a shared array: read it at once). */
function slopes(x, y) {
    const cx = A * Math.cos(y * K1 + P1 + Q * Math.sin(x * K3)), cy = A * Math.cos(x * K1 + P3 + Q * Math.sin(y * K3));
    J[0] = 1 + cx * Q * K3 * Math.cos(x * K3); J[1] = cx * K1 + B * K2 * Math.cos(y * K2 + P2) + C * K4 * Math.cos(y * K4 + P5);
    J[2] = cy * K1 + B * K2 * Math.cos(x * K2 + P4) - C * K4 * Math.cos(x * K4 + P6); J[3] = 1 + cy * Q * K3 * Math.cos(y * K3);
    return J;
}

/** World heading of something that faces `ang` on the plan. */
export function angleToWorld(x, y, ang) {
    const j = slopes(x, y), c = Math.cos(ang), s = Math.sin(ang);
    return Math.atan2(j[2] * c + j[3] * s, j[0] * c + j[1] * s);
}
/** How far the ground as a whole is turned at a point: for things that stand on it and keep their shape. */
export function swing(x, y) { const j = slopes(x, y); return Math.atan2(j[2] - j[1], j[0] + j[3]); }

// ---------------------------------------------------------------- what stands still

const BATCH = 8000;

/**
 * Bends every mesh of a freshly built region. Long edges are cut first (so a wall or a kerb follows the curve), always in the
 * middle, so neighbours stay joined. Vertices with a `pin` (a plan point, see Builder.pin) turn with that point as one rigid piece.
 */
export function* bendGroup(group, maxEdge) {
    if (!A && !B) return;
    const m4 = new THREE.Matrix4(), turn = new THREE.Matrix4();
    for (const o of [...group.children]) {
        if (o.isInstancedMesh) {
            const pins = o.userData.pins;
            for (let k = 0; k < o.count; k++) {
                o.getMatrixAt(k, m4);
                const e = m4.elements, [px, py] = pins ? pins[k] : [e[12], e[14]], a = swing(px, py), [X, Y] = toWorld(px, py);
                turn.makeRotationY(-a).setPosition(X, 0, Y);
                e[12] -= px; e[14] -= py;
                o.setMatrixAt(k, m4.premultiply(turn));
            }
            o.instanceMatrix.needsUpdate = true;
            o.boundingSphere = null;
            continue;
        }
        if (!o.isMesh) continue;
        const g = o.geometry;
        if (g.index) { cutLongEdges(g, maxEdge); yield; }
        const pos = g.attributes.position.array, nor = g.attributes.normal?.array, pin = g.attributes.pin?.array;
        let lx = NaN, ly = NaN, c = 1, s = 0, X = 0, Y = 0;
        for (let k = 0, n = pos.length / 3; k < n; k++) {
            const i = k * 3, x = pos[i], y = pos[i + 2];
            if (pin && pin[k * 2] === pin[k * 2]) {
                const px = pin[k * 2], py = pin[k * 2 + 1];
                if (px !== lx || py !== ly) { const a = swing(px, py); c = Math.cos(a); s = Math.sin(a); [X, Y] = toWorld(px, py); lx = px; ly = py; }
                pos[i] = X + (x - px) * c - (y - py) * s; pos[i + 2] = Y + (x - px) * s + (y - py) * c;
                if (nor) { const nx = nor[i], ny = nor[i + 2]; nor[i] = nx * c - ny * s; nor[i + 2] = nx * s + ny * c; }
            } else {
                pos[i] = x + shiftX(x, y); pos[i + 2] = y + shiftY(x, y);
                // Normals follow the inverse transpose, so a wall keeps facing square to itself.
                if (nor && (nor[i] || nor[i + 2])) {
                    const j = slopes(x, y), nx = nor[i], ny = nor[i + 2], h = Math.hypot(nx, ny);
                    const ux = j[3] * nx - j[2] * ny, uy = j[0] * ny - j[1] * nx, f = h / Math.hypot(ux, uy);
                    nor[i] = ux * f; nor[i + 2] = uy * f;
                }
            }
            if ((k + 1) % BATCH === 0) yield;
        }
        g.attributes.position.needsUpdate = true;
        g.deleteAttribute('pin');
        g.computeBoundingSphere();
        yield;
    }
}

/** Splits triangles until no edge is longer than `max` on the ground plan. New vertices are shared along the cut edge. */
function cutLongEdges(g, max) {
    const pos = g.attributes.position.array, idx = g.index.array, M2 = max * max, pin = g.attributes.pin?.array;
    const long = (a, b, p) => { const dx = p[a * 3] - p[b * 3], dz = p[a * 3 + 2] - p[b * 3 + 2]; return dx * dx + dz * dz; };
    const pinned = a => pin && pin[a * 2] === pin[a * 2];
    const bad = [];
    for (let t = 0; t < idx.length; t += 3)
        if (!pinned(idx[t]) && (long(idx[t], idx[t + 1], pos) > M2 || long(idx[t + 1], idx[t + 2], pos) > M2 || long(idx[t + 2], idx[t], pos) > M2)) bad.push(t);
    if (!bad.length) return;
    const names = Object.keys(g.attributes), data = {};
    // Room for the new vertices: grown as needed.
    let count = pos.length / 3, room = count + bad.length * 4;
    const grow = (src, size) => { const a = new Float32Array(size); a.set(src); return a; };
    for (const n of names) data[n] = grow(g.attributes[n].array, room * g.attributes[n].itemSize);
    const mids = new Map();
    const mid = (a, b) => {
        const key = a < b ? a * 4194304 + b : b * 4194304 + a;
        let m = mids.get(key);
        if (m !== undefined) return m;
        if (count === room) { room *= 2; for (const n of names) data[n] = grow(data[n], room * g.attributes[n].itemSize); }
        m = count++;
        for (const n of names) { const z = g.attributes[n].itemSize, d = data[n]; for (let q = 0; q < z; q++) d[m * z + q] = (d[a * z + q] + d[b * z + q]) / 2; }
        mids.set(key, m);
        return m;
    };
    const out = [];
    for (let t = 0, k = 0; t < idx.length; t += 3) if (bad[k] === t) k++; else out.push(idx[t], idx[t + 1], idx[t + 2]);
    const stack = bad.map(t => [idx[t], idx[t + 1], idx[t + 2]]);
    while (stack.length) {
        const [a, b, c] = stack.pop(), P = data.position, ab = long(a, b, P), bc = long(b, c, P), ca = long(c, a, P), w = Math.max(ab, bc, ca);
        if (w <= M2) { out.push(a, b, c); continue; }
        if (w === ab) { const m = mid(a, b); stack.push([a, m, c], [m, b, c]); }
        else if (w === bc) { const m = mid(b, c); stack.push([b, m, a], [m, c, a]); }
        else { const m = mid(c, a); stack.push([c, m, b], [m, a, b]); }
    }
    for (const n of names) g.setAttribute(n, new THREE.BufferAttribute(data[n].slice(0, count * g.attributes[n].itemSize), g.attributes[n].itemSize));
    g.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1));
}

// ---------------------------------------------------------------- what moves

/** Numbers per vehicle and per pedestrian in a frame (see updateVehicles and updatePeds). */
export const VEH_STRIDE = 15, PED_STRIDE = 10;

/** Bends rows of numbers whose first values are x, y (and a heading at index `ang`). */
function rows(src, stride, ang, from = 0) {
    const out = src.slice();
    for (let i = from; i + stride <= out.length; i += stride) {
        const x = src[i], y = src[i + 1];
        [out[i], out[i + 1]] = toWorld(x, y);
        if (ang >= 0) out[i + ang] = angleToWorld(x, y, src[i + ang]);
    }
    return out;
}

/** A frame of the simulation as it is seen: the same numbers, with every place and heading in the world. Kept with the frame. */
let laid = { key: '', pts: null };
export function bendFrame(f) {
    if (f.seen) return f.seen;
    const g = f.seen = { ...f, seen: undefined };
    g.p = rows(f.p, f.p.length, 2);
    g.v = rows(f.v, VEH_STRIDE, 2);
    g.ped = rows(f.ped, PED_STRIDE, 4);
    if (f.mk?.length === 3) g.mk = rows(f.mk, 3, -1);
    if (f.pk?.length >= 6) { const r = rows(f.pk.slice(1), f.pk.length - 1, 2); g.pk = [f.pk[0], ...r]; }
    if (f.sp) { g.sp = f.sp.slice(); for (let i = 0; i + 6 < f.sp.length; i += 7) { [g.sp[i + 1], g.sp[i + 2]] = toWorld(f.sp[i + 1], f.sp[i + 2]); g.sp[i + 5] = angleToWorld(f.sp[i + 1], f.sp[i + 2], f.sp[i + 5]); } }
    if (f.pd?.length) {
        g.pd = f.pd.slice();
        for (let i = 0; i < f.pd.length; i += 6 + f.pd[i + 5] * 3) { [g.pd[i], g.pd[i + 1]] = toWorld(f.pd[i], f.pd[i + 1]); g.pd[i + 2] = angleToWorld(f.pd[i], f.pd[i + 1], f.pd[i + 2]); }
    }
    if (f.d?.length) g.d = toWorld(f.d[0], f.d[1]);
    // The route: long legs in short pieces, so the ribbon follows the curves.
    if (f.r?.length) {
        const r = [], tail = f.r.slice(2).join();
        if (tail !== laid.key) laid = { key: tail, pts: null };
        for (let i = 0; i + 1 < f.r.length; i += 2) {
            // Past the first leg the route stays put from frame to frame.
            if (i === 4 && laid.pts) { for (const v of laid.pts) r.push(v); break; }
            if (i === 4) laid.from = r.length;
            const x = f.r[i], y = f.r[i + 1];
            if (i) {
                const px = f.r[i - 2], py = f.r[i - 1], m = Math.ceil(Math.hypot(x - px, y - py) / 6);
                for (let q = 1; q < m; q++) r.push(...toWorld(px + (x - px) * q / m, py + (y - py) * q / m));
            }
            r.push(...toWorld(x, y));
        }
        if (!laid.pts && f.r.length > 4) laid.pts = r.slice(laid.from);
        g.r = r;
    }
    return g;
}

/** Draws the plan line (x0, y0)-(x1, y1) on a map canvas as it runs in the world. Call between beginPath and stroke. */
export function traceLine(ctx, x0, y0, x1, y1, X, Y, move = true) {
    const n = A ? Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 24)) : 1;
    for (let k = move ? 0 : 1; k <= n; k++) {
        const [x, y] = toWorld(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n);
        if (k) ctx.lineTo(X(x), Y(y)); else ctx.moveTo(X(x), Y(y));
    }
}
