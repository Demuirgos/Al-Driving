// Modelling toolkit: smooth body shells whose windows, lamps and panel gaps are laid on the surface itself
// (so nothing floats or sinks), lofts, tubes, limbs, and the parts list a vehicle is assembled from.

import { THREE, Builder, UNIT_BOX, toColor } from './core.js';

export const I = new THREE.Matrix4();
export const at = (x, y, z, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Smooth curve through [x, y] control points (Catmull-Rom), clamped at the ends. */
export function curve(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    const n = pts.length;
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, p1 = pts[i][1], p2 = pts[i + 1][1];
    // Tangents from the neighbours' true spacing, so uneven control points do not overshoot.
    const m1 = i > 0 ? (p2 - pts[i - 1][1]) / (pts[i + 1][0] - pts[i - 1][0]) * h : p2 - p1;
    const m2 = i < n - 2 ? (pts[i + 2][1] - p1) / (pts[i + 2][0] - pts[i][0]) * h : p2 - p1;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2;
}
export function linear(pts, x) {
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
    return indexed(pos, idx);
}

/** A loft from [x, bottom, top, half-width] control points, smoothed between them and rounded off at both ends. */
export function pod(pts, { n = 2.6, M = 14, N = 12, tumble = 0 } = {}) {
    const a = pts[0][0], b = pts[pts.length - 1][0], st = [];
    const col = k => pts.map(p => [p[0], p[k]]);
    for (let i = 0; i <= N; i++) {
        const x = a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * i / N));
        st.push({ x, yb: curve(col(1), x), yt: curve(col(2), x), hw: curve(col(3), x), tumble });
    }
    return loft(st, { n, M });
}

/** Elliptical rings [y, rx, rz, x offset] stacked upwards: torsos, robes, skirts. folds ripples the cloth. */
export function column(rings, { M = 14, folds = 0 } = {}) {
    const pos = [], idx = [];
    for (const [y, rx, rz, ox = 0, f = 0] of rings)
        for (let j = 0; j < M; j++) {
            const t = j / M * Math.PI * 2, k = 1 + f * Math.cos(t * folds);
            pos.push(ox + Math.cos(t) * rx * k, y, Math.sin(t) * rz * k);
        }
    for (let i = 0; i < rings.length - 1; i++)
        for (let j = 0; j < M; j++) {
            const a = i * M + j, b = a + M, c = i * M + (j + 1) % M, d = c + M;
            idx.push(a, b, c, b, d, c);
        }
    for (const [k, up] of [[0, false], [rings.length - 1, true]]) {
        const base = pos.length / 3;
        pos.push(rings[k][3] ?? 0, rings[k][0], 0);
        for (let j = 0; j < M; j++) {
            const r0 = k * M + j, r1 = k * M + (j + 1) % M;
            if (up) idx.push(base, r1, r0); else idx.push(base, r0, r1);
        }
    }
    return indexed(pos, idx);
}

function indexed(pos, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

// ---------------------------------------------------------------- body shells

// The two axes (0 x, 1 y, 2 z) spanning each face of the box; their cross product points outwards.
const FACES = {
    front: { axis: 0, s: 1, a: 1, b: 2 }, back: { axis: 0, s: -1, a: 2, b: 1 },
    top: { axis: 1, s: 1, a: 2, b: 0 }, under: { axis: 1, s: -1, a: 0, b: 2 },
    right: { axis: 2, s: 1, a: 0, b: 1 }, left: { axis: 2, s: -1, a: 1, b: 0 }
};

/**
 * A box of half-size h with rounded edges (radius r), bent into shape by map(x, y, z) -> [x, y, z].
 * cuts adds sample positions along x, y and z where the shape needs them (wheel arches, creases).
 * coarse: a single facet round each edge, for shapes seen from afar.
 * Anything can then be laid on the bent surface by its position on a face: see patch().
 */
export class Hull {
    constructor(h, r, map, cuts = [[], [], []], inv = null, coarse = false) {
        this.h = h; this.r = r; this.map = map; this.inv = inv;
        this.s = h.map((H, k) => {
            const e = Math.min(r, H * 0.95), list = [-H, -H + e, ...cuts[k].filter(x => Math.abs(x) < H - e - 1e-4), H - e, H];
            if (!coarse) list.push(-H + 0.586 * e, H - 0.586 * e);
            return list.sort((p, q) => p - q);
        });
    }

    /** Point of the bent surface for a point on the plain box. */
    point(p) {
        const q = [0, 0, 0], d = [0, 0, 0];
        let len = 0;
        for (let k = 0; k < 3; k++) {
            const m = this.h[k] - Math.min(this.r, this.h[k] * 0.95);
            q[k] = clamp(p[k], -m, m); d[k] = p[k] - q[k]; len += d[k] * d[k];
        }
        len = Math.sqrt(len) || 1;
        return this.map(q[0] + d[0] / len * this.r, q[1] + d[1] / len * this.r, q[2] + d[2] / len * this.r);
    }

    /** Position (a, b) on a face, running on round the edge onto the next face when it goes past it. */
    onFace(face, a, b) {
        const F = FACES[face], p = [0, 0, 0];
        p[F.axis] = F.s * this.h[F.axis]; p[F.a] = a; p[F.b] = b;
        for (const k of [F.a, F.b]) {
            const over = Math.abs(p[k]) - this.h[k];
            if (over > 0) { p[k] = Math.sign(p[k]) * this.h[k]; p[F.axis] -= F.s * over; }
        }
        return this.point(p);
    }

    /** Geometry of the given faces, sharing their edges so the shading runs round the corners. */
    shell(faces = ['front', 'back', 'top', 'left', 'right']) {
        const pos = [], idx = [], seen = new Map();
        for (const face of faces) {
            const F = FACES[face], A = this.s[F.a], B = this.s[F.b], ids = [];
            for (const a of A) for (const b of B) {
                const p = [0, 0, 0];
                p[F.axis] = F.s * this.h[F.axis]; p[F.a] = a; p[F.b] = b;
                const key = p.map(x => Math.round(x * 1e5)).join();
                let id = seen.get(key);
                if (id === undefined) { id = pos.length / 3; pos.push(...this.point(p)); seen.set(key, id); }
                ids.push(id);
            }
            const n = B.length;
            for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < n - 1; j++) {
                const p = ids[i * n + j], q = ids[(i + 1) * n + j], r = ids[(i + 1) * n + j + 1], s = ids[i * n + j + 1];
                idx.push(p, q, r, p, r, s);
            }
        }
        return indexed(pos, idx);
    }

    /**
     * Surface point and outward normal at human coordinates: (x, y) on the sides, (z, y) on the front and back,
     * (x, z) on the top. With an inverse map they are real metres, otherwise box coordinates.
     */
    spot(face, h, v) {
        const F = FACES[face], end = face === 'front' || face === 'back';
        let a, b;
        if (face === 'top' || face === 'under') [a, b] = face === 'top' ? [v, h] : [h, v];
        else {
            const [H, Y] = this.inv ? this.inv(face, h, v) : [h, v];
            [a, b] = end ? (face === 'front' ? [Y, H] : [H, Y]) : (face === 'right' ? [H, Y] : [Y, H]);
        }
        void F;
        const e = 0.004, p = this.onFace(face, a, b);
        const p1 = this.onFace(face, a + e, b), p0 = this.onFace(face, a - e, b), q1 = this.onFace(face, a, b + e), q0 = this.onFace(face, a, b - e);
        const n = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
            .cross(new THREE.Vector3(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2])).normalize();
        return { p, n };
    }

    /** A sheet on the surface, `lift` metres proud of it: f(s, t) gives its points for s, t in 0..1. */
    sheet(face, ss, ts, f, lift = 0.006) {
        const pos = [], nor = [], idx = [], S = ss.length, T = ts.length;
        const spots = [];
        for (const t of ts) for (const s of ss) spots.push(this.spot(face, ...f(s, t)));
        for (const { p, n } of spots) { pos.push(p[0] + n.x * lift, p[1] + n.y * lift, p[2] + n.z * lift); nor.push(n.x, n.y, n.z); }
        // Which way round the sheet runs, from its middle cell.
        const V = k => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
        const m = (T >> 1) * S - (T > 1 && (T >> 1) === T ? S : 0) + Math.max(0, (S >> 1) - 1), mid = Math.min(m, (T - 2) * S + S - 2);
        const flip = V(mid + 1).sub(V(mid)).cross(V(mid + S).sub(V(mid))).dot(spots[mid].n) < 0;
        const tri = (a, b, c) => flip ? idx.push(a, c, b) : idx.push(a, b, c);
        for (let j = 0; j < T - 1; j++) for (let i = 0; i < S - 1; i++) {
            const a = j * S + i;
            tri(a, a + 1, a + S + 1); tri(a, a + S + 1, a + S);
        }
        // A thin edge down to the body, so a raised part does not show daylight under it.
        if (lift >= 0.009) {
            const rim = [];
            for (let i = 0; i < S; i++) rim.push(i);
            for (let j = 1; j < T; j++) rim.push(j * S + S - 1);
            for (let i = S - 2; i >= 0; i--) rim.push((T - 1) * S + i);
            for (let j = T - 2; j > 0; j--) rim.push(j * S);
            const base = pos.length / 3, d = lift + 0.006;
            for (const k of rim) { pos.push(pos[k * 3] - nor[k * 3] * d, pos[k * 3 + 1] - nor[k * 3 + 1] * d, pos[k * 3 + 2] - nor[k * 3 + 2] * d); nor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]); }
            for (let k = 0; k < rim.length; k++) {
                const l = (k + 1) % rim.length;
                tri(rim[k], base + k, base + l); tri(rim[k], base + l, rim[l]);
            }
        }
        return { pos, nor, idx };
    }

    /**
     * A four-cornered panel on the surface (corners in order round it, human coordinates). round: corner
     * radius as a share of its height; n, m: how finely it follows the surface.
     */
    patch(face, c, { lift = 0.006, round = 0, n = 6, m = 3 } = {}) {
        const ts = [], ss = [];
        for (let i = 0; i <= n; i++) ss.push(i / n);
        if (round) ts.push(0, round * 0.3, round);
        for (let i = round ? 1 : 0; i <= (round ? m - 1 : m); i++) { const t = i / m; if (!round || (t > round + 0.03 && t < 1 - round - 0.03)) ts.push(t); }
        if (round) ts.push(1 - round, 1 - round * 0.3, 1);
        const w = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) || 1, H = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]);
        const k = round * H / w;
        return this.sheet(face, ss, ts, (s, t) => {
            if (round) {
                const d = Math.min(t, 1 - t) / round, inset = d < 1 ? k * (1 - Math.sqrt(1 - (1 - d) ** 2)) : 0;
                s = inset + s * (1 - 2 * inset);
            }
            const x0 = lerp(c[0][0], c[3][0], t), y0 = lerp(c[0][1], c[3][1], t), x1 = lerp(c[1][0], c[2][0], t), y1 = lerp(c[1][1], c[2][1], t);
            return [lerp(x0, x1, s), lerp(y0, y1, s)];
        }, lift);
    }

    /** A panel gap or trim strip of width w along a polyline on the surface. */
    strip(face, pts, w, lift = 0.0035, n = 5) {
        const out = [];
        for (let k = 0; k < pts.length - 1; k++) {
            const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], L = Math.hypot(x1 - x0, y1 - y0) || 1;
            const nx = -(y1 - y0) / L * w / 2, ny = (x1 - x0) / L * w / 2;
            out.push(this.patch(face, [[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], { lift, n, m: 1 }));
        }
        return out;
    }
}

// ---------------------------------------------------------------- parts list

/** Collects geometry by material group, plus lamp anchor points and wheels. */
export class Parts {
    /** lite: panels laid on a hull follow it more coarsely and keep square corners. */
    constructor(lite = false) {
        this.lite = lite;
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
    /** A box with softened edges. */
    block(group, x, y, z, sx, sy, sz, color, r = 0.03, rz = 0, ry = 0) {
        const g = new Hull([sx / 2, sy / 2, sz / 2], Math.min(r, sx * 0.45, sy * 0.45, sz * 0.45), (a, b, c) => [a, b, c]);
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)), new THREE.Vector3(1, 1, 1));
        this.add(group, g.shell(['front', 'back', 'top', 'under', 'left', 'right']), m, color);
    }
    /** A round bar from p0 to p1, tapering from r0 to r1. */
    rod(group, p0, p1, r0, color, r1 = r0, seg = 8) {
        const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), d = b.clone().sub(a), len = d.length();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        this.add(group, new THREE.CylinderGeometry(r1, r0, len, seg), new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), color);
    }
    /** A bent tube through the given points. */
    tube(group, pts, r, color, n = 12, seg = 7) {
        const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal');
        this.add(group, new THREE.TubeGeometry(c, n, r, seg), I, color);
    }
    ball(group, p, r, color, sx = 1, sy = 1, sz = 1) { this.add(group, new THREE.SphereGeometry(r, 10, 8), at(...p, sx, sy, sz), color); }
    /** A limb bending at a joint: two tapered rods and the rounded elbow or knee between them. */
    limb(group, a, b, c, r, color, color2 = color) {
        this.rod(group, a, b, r, color, r * 0.82); this.rod(group, b, c, r * 0.82, color2, r * 0.62);
        this.ball(group, a, r, color); this.ball(group, b, r * 0.84, color2);
    }
    /** Raw triangles (a sheet from a Hull). uv: the lamp id of a lens. */
    raw(group, { pos, nor, idx }, color, uv = [0.02, 0.98]) {
        const b = this.groups[group], base = b.count, col = toColor(color);
        for (let k = 0; k < pos.length; k++) { b.p.push(pos[k]); b.n.push(nor[k]); }
        for (let k = 0; k < pos.length / 3; k++) { b.c.push(col.r, col.g, col.b); b.t.push(b.tag); b.uv.push(uv[0], uv[1]); }
        for (const i of idx) b.i.push(base + i);
    }
    /** A panel laid on a hull's surface. */
    patch(group, hull, face, corners, color, opts) { this.raw(group, hull.patch(face, corners, this.thin(opts)), color); }
    thin(o = {}) { return this.lite ? { ...o, round: 0, n: Math.ceil((o.n ?? 6) / 2), m: Math.min(2, o.m ?? 1) } : o; }
    strip(group, hull, face, pts, w, color, lift, n) { for (const s of hull.strip(face, pts, w, lift, n)) this.raw(group, s, color); }
    /** A lens laid on a hull's surface (ids as in lamp()). */
    lens(id, hull, face, corners, color, opts = {}) { this.raw('lamp', hull.patch(face, corners, this.thin({ lift: 0.012, round: 0.25, ...opts })), color, [id, 0]); }
    wheel(x, z, r, w, front = false, style = 0) { this.wheels.push({ x, z, r, w, front, style }); }
    /** A lamp lens: id 0 headlamp, 1 brake/tail, 2 left indicator, 3 right indicator, 4 and 5 the two siren lamps. */
    lamp(id, x, y, z, sx, sy, sz, color, ry = 0) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
        this.groups.lamp.add(UNIT_BOX, m, color, [id, 0]);
    }
    /** A round lamp facing along x (dir 1 forwards, -1 back). */
    bulb(id, x, y, z, r, color, dir = 1) {
        this.groups.lamp.add(new THREE.SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).rotateZ(-dir * Math.PI / 2), at(x, y, z), color, [id, 0]);
    }
}

/** Elbow or knee of a two-part limb from a to c, its parts l1 and l2 long, bending towards `dir`. */
export function bend(a, c, l1, l2, dir) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...c).sub(A), len = Math.min(d.length(), (l1 + l2) * 0.999);
    d.normalize();
    const k = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
    const n = new THREE.Vector3(...dir); n.addScaledVector(d, -n.dot(d)).normalize();
    return A.addScaledVector(d, k).addScaledVector(n, h).toArray();
}
