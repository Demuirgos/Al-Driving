// Trees: clumps of leaves that are darker below and sunlit on top, arching palm fronds, layered pines.
// Everything goes into a region's shared builder, so shapes stay light.

import { THREE, hash, shade, toColor, trs, material } from './core.js';

/** The leaf and bark material of every tree. Two-sided: palm fronds are single sheets. */
export const treeMaterial = () => material('trees', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));

/** Adds a geometry tinted from `low` (undersides) to `high` (towards the sky). */
function addLeaf(b, geo, m, low, high) {
    const from = b.count;
    b.add(geo, m, low);
    const a = toColor(low), c = toColor(high);
    for (let k = from; k < b.count; k++) {
        const t = Math.max(0, Math.min(1, b.n[k * 3 + 1] * 0.6 + 0.45));
        b.c[k * 3] = a.r + (c.r - a.r) * t; b.c[k * 3 + 1] = a.g + (c.g - a.g) * t; b.c[k * 3 + 2] = a.b + (c.b - a.b) * t;
    }
}

/** Lumpy balls of foliage (80 triangles, shared corners so they shade softly). */
const CLUMPS = [0, 1, 2, 3].map(v => {
    const src = new THREE.IcosahedronGeometry(1, 1).attributes.position, seen = new Map(), pos = [], idx = [];
    for (let k = 0; k < src.count; k++) {
        const p = [src.getX(k), src.getY(k), src.getZ(k)], key = p.map(x => Math.round(x * 100)).join();
        let id = seen.get(key);
        if (id === undefined) {
            id = pos.length / 3;
            const r = 0.84 + 0.3 * hash(p[0] * 7 + v, p[1] * 7, p[2] * 7);
            pos.push(p[0] * r, p[1] * r, p[2] * r);
            seen.set(key, id);
        }
        idx.push(id);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
});
const clump = (b, k, x, y, z, rx, ry, rz, leaf, lift = 0.1) =>
    addLeaf(b, CLUMPS[k & 3], trs(x, y, z, hash(x, z, k) * 6.28, rx, ry, rz), shade(leaf, -0.1), shade(leaf, lift));

const TRUNK = new THREE.CylinderGeometry(0.62, 1, 1, 6, 1, true).translate(0, 0.5, 0);
const UP = new THREE.Vector3(0, 1, 0);
/** A tapering trunk or bough from p to q. */
function bough(b, p, q, r, color) {
    const a = new THREE.Vector3(...p), d = new THREE.Vector3(...q).sub(a), len = d.length();
    b.add(TRUNK, new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(r, len, r)), color);
}

// One palm frond along +X: rises, then droops; folded along its rib, tapering to the tip.
const FROND = (() => {
    const pos = [], idx = [], n = 4;
    for (let i = 0; i <= n; i++) {
        const t = i / n, x = 2.5 * t * (1 - 0.12 * t), y = 0.75 * t - 1.75 * t * t, w = 0.34 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.92)) + 0.02;
        pos.push(x, y - w * 0.55, -w, x, y, 0, x, y - w * 0.55, w);
    }
    for (let i = 0; i < n; i++) for (const j of [0, 1]) { const a = i * 3 + j; idx.push(a, a + 1, a + 4, a, a + 4, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
})();
const RINGS = (() => {
    // A palm trunk, 1 m tall: slim, flared at the foot, notched by old leaf bases.
    const pts = [new THREE.Vector2(0.3, 0), new THREE.Vector2(0.2, 0.05)];
    for (let k = 1; k < 5; k++) pts.push(new THREE.Vector2(k % 2 ? 0.185 : 0.155, 0.05 + k * 0.18));
    pts.push(new THREE.Vector2(0.17, 0.94), new THREE.Vector2(0.23, 1));
    return new THREE.LatheGeometry(pts, 7);
})();
const HEART = new THREE.SphereGeometry(0.28, 6, 4);

/** A date palm h metres tall, leaning a little. */
export function palmTree(b, x, y, z, h) {
    const lean = (hash(x, z, 3) - 0.5) * 0.12, yaw = hash(z, x) * 6.28;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, lean));
    b.add(RINGS, new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.1, z), q, new THREE.Vector3(1, h + 0.1, 1)), '#8a6f50');
    const top = new THREE.Vector3(0, h, 0).applyQuaternion(q).add(new THREE.Vector3(x, y, z));
    b.add(HEART, trs(top.x, top.y - 0.05, top.z, 0, 1, 1.1, 1), '#7a5f3c');
    const put = (k, n, pitch, size, low, high) => {
        const f = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, k / n * 6.283 + hash(x, z, k) * 0.35 + pitch, pitch + (hash(k, x) - 0.5) * 0.16, 'YXZ'));
        addLeaf(b, FROND, new THREE.Matrix4().compose(top, f, new THREE.Vector3(size, size, size)), low, high);
    };
    for (let k = 0; k < 8; k++) put(k, 8, 0.05, 1.05, '#3c6b2c', '#5f9440');
    for (let k = 0; k < 5; k++) put(k, 5, 0.62, 0.9, '#4b7d33', '#7cab52');
    for (let k = 0; k < 4; k++) put(k, 4, -0.6, 0.8, '#6d6a35', '#7f8a45');   // the older, hanging ones
}

/** A broad street or park tree: trunk, a fork and a crown of clumps of radius r. */
export function broadTree(b, x, y, z, h, r, leaf, bark = '#6e5640') {
    const a = hash(x, z, 1) * 6.28, c = Math.cos(a), s = Math.sin(a), top = y + h;
    b.add(TRUNK, trs(x, y, z, a, 0.15, h + r * 0.2, 0.15), bark);
    bough(b, [x, top - 0.25, z], [x + c * r * 0.5, top + r * 0.45, z + s * r * 0.5], 0.08, bark);
    bough(b, [x, top - 0.1, z], [x - c * r * 0.45, top + r * 0.4, z - s * r * 0.45], 0.07, bark);
    clump(b, 0, x, top + r * 0.72, z, r * 0.8, r * 0.72, r * 0.8, leaf, 0.12);
    for (let k = 0; k < 3; k++) {
        const t = a + k * Math.PI * 2 / 3 + (hash(x, k) - 0.5) * 0.6, d = r * 0.52, q = r * (0.56 + 0.14 * hash(z, k));
        clump(b, k + 1, x + Math.cos(t) * d, top + r * (0.34 + 0.22 * hash(k, x, z)), z + Math.sin(t) * d, q, q * 0.82, q, leaf);
    }
}

/** An old olive: a twisted trunk forking low, silvery crowns. */
export function oliveTree(b, x, y, z) {
    const s = 0.8 + hash(x, z) * 0.5, a = hash(z, x) * 6.28, c = Math.cos(a), q = Math.sin(a), leaf = hash(x, z, 4) < 0.5 ? '#7f8c63' : '#73825a', bark = '#6b5d4c';
    bough(b, [x, y - 0.1, z], [x + c * 0.12 * s, y + 0.85 * s, z + q * 0.12 * s], 0.27 * s, bark);
    bough(b, [x + c * 0.1 * s, y + 0.7 * s, z + q * 0.1 * s], [x + c * 0.95 * s, y + 1.9 * s, z + q * 0.95 * s], 0.15 * s, bark);
    bough(b, [x + c * 0.1 * s, y + 0.7 * s, z + q * 0.1 * s], [x - c * 0.7 * s, y + 1.9 * s, z - q * 0.7 * s], 0.15 * s, bark);
    clump(b, 0, x + c * 0.85 * s, y + 2.15 * s, z + q * 0.85 * s, 1.1 * s, 0.85 * s, 1.1 * s, leaf, 0.13);
    clump(b, 1, x - c * 0.75 * s, y + 2.2 * s, z - q * 0.75 * s, 1.15 * s, 0.9 * s, 1.15 * s, leaf, 0.13);
    clump(b, 2, x - q * 0.3 * s, y + 2.65 * s, z + c * 0.3 * s, 1.0 * s, 0.7 * s, 1.0 * s, shade(leaf, 0.03), 0.15);
}

// A skirt of pine branches: ragged hem, hollow underneath.
const SKIRT = (() => {
    const pos = [0, 1, 0], idx = [], n = 12;
    for (let k = 0; k < n; k++) { const a = k / n * 6.283, r = k % 2 ? 0.78 : 1.04; pos.push(Math.cos(a) * r, k % 2 ? 0.1 : -0.04, Math.sin(a) * r); }
    for (let k = 0; k < n; k++) idx.push(0, 1 + (k + 1) % n, 1 + k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
})();

/** A cedar or pine: four ragged skirts of branches, each smaller than the one below. */
export function pineTree(b, x, y, z) {
    const s = 0.8 + hash(x, z) * 0.7, leaf = hash(x, z, 5) < 0.5 ? '#3d5c38' : '#48673c';
    b.add(TRUNK, trs(x, y - 0.3, z, 0, 0.24 * s, 5.2 * s, 0.24 * s), '#5d4632');
    for (let k = 0; k < 4; k++) {
        const r = [2.1, 1.75, 1.35, 0.9][k] * s;
        addLeaf(b, SKIRT, trs(x, y + (1.35 + k * 1.2) * s, z, hash(x, k) * 6.28, r, (2.1 - k * 0.12) * s, r), shade(leaf, -0.09 + k * 0.015), shade(leaf, 0.08 + k * 0.02));
    }
}

/** A tall roadside eucalyptus: pale bare trunk, loose crowns high up. */
export function eucalyptusTree(b, x, y, z) {
    const s = 0.9 + hash(x, z) * 0.5, a = hash(x, z, 2) * 6.28, c = Math.cos(a), q = Math.sin(a), bark = '#cdbfa8', leaf = '#74906a';
    bough(b, [x, y - 0.1, z], [x + c * 0.3, y + 7.2 * s, z + q * 0.3], 0.27 * s, bark);
    bough(b, [x + c * 0.15, y + 4 * s, z + q * 0.15], [x + c * 1.5 * s, y + 6.6 * s, z + q * 1.5 * s], 0.13 * s, bark);
    bough(b, [x + c * 0.2, y + 5 * s, z + q * 0.2], [x - c * 1.2 * s, y + 7.2 * s, z - q * 1.2 * s], 0.12 * s, bark);
    clump(b, 0, x + c * 1.45 * s, y + 6.9 * s, z + q * 1.45 * s, 1.15 * s, 1.05 * s, 1.15 * s, leaf);
    clump(b, 1, x - c * 1.25 * s, y + 7.4 * s, z - q * 1.25 * s, 1.2 * s, 1.1 * s, 1.2 * s, leaf);
    clump(b, 2, x - q * 0.9 * s, y + 8.5 * s, z + c * 0.9 * s, 1.15 * s, 1.15 * s, 1.15 * s, leaf);
    clump(b, 3, x + q * 0.7 * s, y + 8.2 * s, z - c * 0.7 * s, 1.1 * s, 1.05 * s, 1.1 * s, leaf);
    clump(b, 4, x + c * 0.4 * s, y + 9.7 * s, z + q * 0.4 * s, 1.05 * s, 1.15 * s, 1.05 * s, shade(leaf, 0.03), 0.13);
}
