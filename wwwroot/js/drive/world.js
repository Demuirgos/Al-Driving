// Additions to the static city: time of day and reflections, clouds, parked cars, street trees,
// and the minarets.

import { THREE, S, Builder, CAR_COLORS, hash, shade, addMesh, material, cachedTexture, trs, LEAF_COLORS } from './core.js';
import { materials, staticCarTemplate, addDistantCar } from './models.js';
import { buildingHeight, buildingBase } from './buildings.js';
import { groundAt } from './terrain.js';
import { palmTree, broadTree, treeMaterial } from './plants.js';
import { G, ZONE, ST, edgeZ } from './worlddata.js';
import { toWorld, angleToWorld } from './warp.js';

// ---------------------------------------------------------------- reflections

// (The sky through the day lives in daylight.js; these were the fixed looks before the clock.)
const PRESETS = [
    { name: 'morning', top: '#3f86d8', mid: '#a6c9ec', bottom: '#ecd9be', sun: '#ffdcaa', sunI: 3.0, hemiSky: '#eceef0', hemiGround: '#b4966e', hemiI: 1.0, off: [85, 75, -35], exposure: 0.98, fog: [170, 1000] },
    { name: 'noon', top: '#2f7ad6', mid: '#98c3ee', bottom: '#e6dccb', sun: '#fff2dc', sunI: 3.3, hemiSky: '#eceef0', hemiGround: '#b4966e', hemiI: 1.0, off: [45, 140, 35], exposure: 0.95, fog: [200, 1100] },
    { name: 'evening', top: '#35609e', mid: '#c9a98e', bottom: '#f0b47c', sun: '#ffab5e', sunI: 2.9, hemiSky: '#e6d6d0', hemiGround: '#a07a58', hemiI: 0.85, off: [-110, 34, 45], exposure: 1.05, fog: [150, 950] },
    { name: 'sunday', top: '#5b8fcf', mid: '#bccfe0', bottom: '#e9e1d4', sun: '#fff0d6', sunI: 2.6, hemiSky: '#eef0f2', hemiGround: '#b0987a', hemiI: 1.1, off: [70, 95, -50], exposure: 1.0, fog: [140, 900] }
];

export function timeOfDay(tod) { return PRESETS[((tod % PRESETS.length) + PRESETS.length) % PRESETS.length]; }

/** Image-based lighting from the sky dome, so paint and glass reflect the sky. Rebuilt as the hour moves on. */
export function buildEnvironment(dome) {
    const night = S.tod.night ?? 0;
    const pmrem = new THREE.PMREMGenerator(S.renderer);
    const env = new THREE.Scene();
    const sky = new THREE.Mesh(dome.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
    env.add(sky);
    // A warm ground disc so reflections show the street below the horizon.
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1700, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#8d806f').lerp(new THREE.Color('#14161c'), night) }));
    ground.position.y = -40;
    env.add(ground);
    // A bright sun spot gives glossy paint a highlight.
    const sun = new THREE.Mesh(new THREE.SphereGeometry(80, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(S.tod.sun).multiplyScalar(6 * (1 - 0.85 * night)) }));
    const o = new THREE.Vector3(...S.tod.off).normalize().multiplyScalar(1500);
    sun.position.copy(o);
    env.add(sun);
    const rt = pmrem.fromScene(env, 0.02, 1, 3000);
    const old = S.envTexture;
    S.scene.environment = rt.texture;
    S.envTexture = rt.texture;
    S.textures.push(rt.texture);
    if (old) { old.dispose(); S.textures.splice(S.textures.indexOf(old), 1); }
    pmrem.dispose();
    ground.geometry.dispose(); sun.geometry.dispose();
    ground.material.dispose(); sun.material.dispose(); sky.material.dispose();
}

/** Faceted clouds: heaps of cut lumps on a flat base, white on top and blue-grey below. */
export function buildClouds() {
    const puff = new THREE.IcosahedronGeometry(1, 1), top = new THREE.Color('#ffffff'), belly = new THREE.Color('#c3cfdc');
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.9, toneMapped: false });
    const group = new THREE.Group(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Color();
    for (let k = 0; k < 18; k++) {
        const pos = [], col = [], n = 5 + Math.floor(hash(k, 15) * 4);
        for (let q = 0; q < n; q++) {
            const u = (q + 0.5) / n * 2 - 1, r = (0.3 + 0.28 * hash(k, q, 1)) * (1 - u * u * 0.6), x = u * 1.05, y = r * 0.35, z = (hash(k, q, 2) - 0.5) * 0.5, p = puff.attributes.position, tri = [];
            for (let i = 0; i < p.count; i++) {
                v.fromBufferAttribute(p, i);
                const j = r * (0.85 + 0.3 * hash(v.x * 5 + k, v.y * 5 + q, v.z * 5));
                tri.push(x + v.x * j, Math.max(0, y + v.y * j * 0.8), z + v.z * j);
                if (i % 3 < 2) continue;
                const t = tri.splice(0);
                a.set(t[3] - t[0], t[4] - t[1], t[5] - t[2]); b.set(t[6] - t[0], t[7] - t[1], t[8] - t[2]); a.cross(b);
                if (a.lengthSq() < 1e-9) continue;
                a.normalize();
                c.copy(belly).lerp(top, Math.min(1, Math.max(0, 0.45 + a.y * 0.6 + a.x * 0.15)));
                pos.push(...t);
                for (let m = 0; m < 3; m++) col.push(c.r, c.g, c.b);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const m = new THREE.Mesh(g, mat), w = hash(k, 11) * Math.PI * 2, d = 750 + hash(k, 12) * 700, s = 110 + hash(k, 14) * 130;
        m.position.set(Math.cos(w) * d, 190 + hash(k, 13) * 260, Math.sin(w) * d);
        m.scale.set(s, s * 0.62, s); m.rotation.y = -w + Math.PI / 2 + (hash(k, 16) - 0.5);
        m.renderOrder = -99;
        group.add(m);
    }
    S.scene.add(group);
    S.clouds = group;
}

// ---------------------------------------------------------------- spatial helpers

/** Grid lookup of a region's parked cars, so lamps and trees are not planted through them. */
function parkedGrid(R) {
    if (R.parkedGrid) return R.parkedGrid;
    const grid = new Map(), C = 10;
    for (const p of R.parked) {
        const k = `${Math.floor(p[0] / C)},${Math.floor(p[1] / C)}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(p);
    }
    R.parkedGrid = { grid, C };
    return R.parkedGrid;
}

export function nearParked(R, x, z, r) {
    const { grid, C } = parkedGrid(R);
    const gx = Math.floor(x / C), gz = Math.floor(z / C);
    for (let i = gx - 1; i <= gx + 1; i++)
        for (let j = gz - 1; j <= gz + 1; j++)
            for (const p of grid.get(`${i},${j}`) ?? [])
                if (Math.hypot(p[0] - x, p[1] - z) < r) return true;
    return false;
}

function nearSign(R, x, z, r) {
    for (const s of R.signs) if (Math.abs(s.x - x) < r && Math.abs(s.y - z) < r) return true;
    return false;
}

// ---------------------------------------------------------------- parked cars

/**
 * Parked cars of every built region, drawn as instances: the full model within NEAR metres of the
 * driver, a simple box car further away (a busy city region parks several hundred cars).
 */
const NEAR = 48, DETAIL_MAX = 200, SIMPLE_MAX = 6000;
const PARK = { lists: new Map(), meshes: null, at: null, dirty: true };

function parkedMeshes() {
    if (PARK.meshes) return PARK.meshes;
    const M = materials();
    const lit = material('carLit', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
    const inst = (geo, mat, n, paint, cast) => {
        const im = new THREE.InstancedMesh(geo, mat, n);
        im.count = 0; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
        im.userData.shared = true; im.userData.paint = paint;
        if (paint) im.setColorAt(0, new THREE.Color('#ffffff'));
        S.scene.add(im);
        return im;
    };
    const detail = [0, 1, 2].map(v => {
        const t = staticCarTemplate(v);
        return [['paint', M.paint], ['glass', M.glass], ['trim', M.trim], ['lit', lit]]
            .filter(([k]) => t[k]).map(([k, mat]) => inst(t[k], mat, DETAIL_MAX, k === 'paint', k !== 'glass'));
    });
    const body = new Builder(), dark = new Builder();
    addDistantCar(body, dark, 4.2, 1.75);
    const simple = [inst(body.build(), M.paint, SIMPLE_MAX, true, true), inst(dark.build(), M.trim, SIMPLE_MAX, false, true)];
    PARK.meshes = { detail, simple };
    return PARK.meshes;
}

/** Adds a region's parked cars (when it has been built in full). */
export function registerParked(key, R) {
    const list = R.parked.map(([x, y, ang, color]) => {
        const [X, Y] = toWorld(x, y);
        return {
            x: X, y: Y, m: trs(X, groundAt(x, y), Y, -angleToWorld(x, y, ang)),
            c: new THREE.Color(CAR_COLORS[color % CAR_COLORS.length]), v: Math.min(2, Math.floor(hash(x, y) * 2.4))
        };
    });
    PARK.lists.set(key, list);
    PARK.dirty = true;
}

/** Hides (or shows again) the parked instance at (x, y): a damaged car is drawn on its own instead. */
export function hideParked(x, y, hidden) {
    for (const list of PARK.lists.values())
        for (const p of list)
            if (Math.abs(p.x - x) < 0.3 && Math.abs(p.y - y) < 0.3) { p.hidden = hidden; PARK.dirty = true; return; }
}

export function unregisterParked(key) {
    if (PARK.lists.delete(key)) PARK.dirty = true;
}

export function resetParked() { PARK.lists.clear(); PARK.meshes = null; PARK.at = null; PARK.dirty = true; }

/** Re-sorts the parked cars into near (full model) and far (box) instances as the driver moves. */
export function updateParked(px, py) {
    if (!PARK.dirty && PARK.at && Math.hypot(px - PARK.at[0], py - PARK.at[1]) < 10) return;
    PARK.dirty = false; PARK.at = [px, py];
    const { detail, simple } = parkedMeshes();
    const nd = [0, 0, 0];
    let ns = 0;
    for (const list of PARK.lists.values())
        for (const p of list) {
            if (p.hidden) continue;
            if (Math.hypot(p.x - px, p.y - py) < NEAR && nd[p.v] < DETAIL_MAX) {
                const k = nd[p.v]++;
                for (const im of detail[p.v]) { im.setMatrixAt(k, p.m); if (im.userData.paint) im.setColorAt(k, p.c); }
            } else if (ns < SIMPLE_MAX) {
                for (const im of simple) { im.setMatrixAt(ns, p.m); if (im.userData.paint) im.setColorAt(ns, p.c); }
                ns++;
            }
        }
    const done = (im, n) => {
        im.count = n;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
    };
    detail.forEach((ims, v) => ims.forEach(im => done(im, nd[v])));
    simple.forEach(im => done(im, ns));
}

// ---------------------------------------------------------------- street trees

const FRUIT = new THREE.OctahedronGeometry(1, 0);

/** Orange trees and ficus along town pavements, palms down the boulevards' central reservations. */
export function buildStreetTrees(R) {
    const trees = new Builder(), pits = new Builder();
    for (const e of R.edges) {
        if (e.zone !== ZONE.city || e.st !== ST.none) continue;
        const { ax, ay, bx, by, school, cw: cwS, len, dx, dy, rx, ry } = e;
        const bA = G.N.get(e.A)?.box ?? G.boxHalf, bB = G.N.get(e.B)?.box ?? G.boxHalf;
        if (e.median > 0 && e.rail !== 2) {
            for (let s = bA + 8; s < len - bB - 6; s += 13) {
                if (cwS >= 0 && Math.abs(s - cwS) < 5) continue;
                const x = ax + dx * s, z = ay + dy * s;
                palmTree(trees, x, edgeZ(e, s) + 0.18, z, 7 + hash(x, z) * 3);
            }
        }
        if (hash(ax, ay, bx, by) < 0.25) continue;     // some streets have no trees
        const off = e.half + 0.85;
        const orange = hash(ax, by) < 0.5;              // bitter-orange trees or ficus
        for (const side of [-1, 1]) {
            for (let s = bA + 9 + hash(ax, ay, side) * 5; s < len - bB - 8; s += 10 + hash(s, side) * 4) {
                if (cwS >= 0 && Math.abs(s - cwS) < 6) continue;
                const x = ax + dx * s + rx * side * off, z = ay + dy * s + ry * side * off;
                if (nearParked(R, x, z, 3.2) || nearSign(R, x, z, 2.2)) continue;
                if ((Math.round(s / 14) + side) % 2 === 0 && !school) continue; // keep it sparse
                const gy = groundAt(x, z);
                pits.box(x, gy + 0.03, z, 1.1, 0.06, 1.1, '#6b5a48');
                pits.box(x, gy + 0.05, z, 0.9, 0.06, 0.9, '#4b3b2c');
                const h = 2.2 + hash(x, z) * 1.1;
                const r = orange ? 1.3 + hash(z, x) * 0.4 : 1.7 + hash(z, x) * 0.6;
                broadTree(trees, x, gy, z, h, r, orange ? LEAF_COLORS[2] : LEAF_COLORS[Math.floor(hash(x, z, 6) * 2)]);
                if (orange) for (let k = 0; k < 9; k++) {
                    const a = k * 0.7 + hash(x, k), y2 = gy + h + r * (0.15 + 0.5 * hash(z, k));
                    trees.add(FRUIT, trs(x + Math.cos(a) * r * 0.97, y2, z + Math.sin(a) * r * 0.97, 0, 0.09, 0.09, 0.09), '#f08a1c');
                }
            }
        }
    }
    if (pits.count) addMesh(pits.build(), material('pits', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), { receive: true });
    if (trees.count) addMesh(trees.build(), treeMaterial(), { cast: true, receive: true });
}

// ---------------------------------------------------------------- minaret

export function buildMinaret(R) {
    // One mosque per town region with enough buildings, on the big building nearest the region's centre.
    const town = R.buildings.filter(b => b[5] === 0);
    if (town.length < 25 || hash(R.ri, R.rj, 17) > 0.7) return;
    const cx = R.x0 + R.size / 2, cz = R.y0 + R.size / 2;
    let best = null, bd = 1e9;
    for (const b of town) {
        if (b[5] !== 0 || b[2] < 8 || b[3] < 8) continue;
        const d = Math.hypot(b[0] + b[2] / 2 - cx, b[1] + b[3] / 2 - cz);
        if (d < bd) { bd = d; best = b; }
    }
    if (!best) return;
    const [x, y, w, h] = best;
    const base = buildingBase(best), mx = x + w / 2, mz = y + h / 2;
    const b = new Builder();
    const s = 4.2, H = buildingHeight(best) + 18;
    const wall = '#e7cfa8', trim = '#1f6b4a';
    b.box(mx, base + H / 2, mz, s, H, s, wall);
    // Decorative blind arches (darker panels) on each face, and tile bands.
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        b.box(mx + nx * (s / 2 + 0.02), base + H - 6.7, mz + nz * (s / 2 + 0.02), nx ? 0.05 : s * 0.55, 6.7, nz ? 0.05 : s * 0.55, '#c9a277');
        b.box(mx + nx * (s / 2 + 0.02), base + H - 14, mz + nz * (s / 2 + 0.02), nx ? 0.05 : 0.5, 1.4, nz ? 0.05 : 0.5, '#5a4632');
    }
    b.box(mx, base + H - 0.6, mz, s + 0.2, 0.9, s + 0.2, trim);
    b.box(mx, base + H + 0.3, mz, s + 0.5, 0.25, s + 0.5, wall);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]])
        b.box(mx + ox * (s / 2), base + H + 0.75, mz + oz * (s / 2), 0.5, 0.7, 0.5, wall);  // merlons
    // Lantern, its green pyramid roof and the golden finial with three balls.
    b.box(mx, base + H + 2.2, mz, s * 0.45, 3.2, s * 0.45, wall);
    b.box(mx, base + H + 3.95, mz, s * 0.5, 0.3, s * 0.5, trim);
    b.add(new THREE.ConeGeometry(s * 0.36, 1.4, 4).rotateY(Math.PI / 4), trs(mx, base + H + 4.8, mz), trim);
    for (const [k, r] of [[0, 0.32], [1, 0.25], [2, 0.18]])
        b.add(new THREE.SphereGeometry(r, 10, 8), trs(mx, base + H + 5.8 + k * 0.62, mz), '#e0b030');
    b.box(mx, base + H + 6.9, mz, 0.06, 1.8, 0.06, '#e0b030');
    addMesh(b.build(), material('minaret', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), { cast: true, receive: true });
}
