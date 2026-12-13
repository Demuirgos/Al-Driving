// Additions to the static city: time of day and reflections, clouds, parked cars, street trees,
// shopfronts with bilingual signs, green-tiled cornices and a minaret.

import { THREE, S, Builder, UNIT_BOX, CAR_COLORS, hash, shade, addMesh, material, cachedTexture, trs } from './core.js';
import { materials, staticCarTemplate } from './models.js';
import { buildingHeight, buildingBase, isShopTile } from './buildings.js';
import { groundAt, palmTree } from './terrain.js';
import { G, ZONE, roadInfo, edgeZ } from './worlddata.js';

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

export function buildClouds() {
    const tex = cachedTexture('cloud', 256, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        for (let k = 0; k < 26; k++) {
            const x = w * (0.18 + 0.64 * Math.random()), y = h * (0.45 + 0.25 * (Math.random() - 0.5));
            const r = 18 + Math.random() * 30;
            const grad = g.createRadialGradient(x, y, 0, x, y, r);
            grad.addColorStop(0, 'rgba(255,255,255,0.55)');
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = grad;
            g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        }
    });
    const mat = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true, opacity: 0.9 });
    const group = new THREE.Group();
    for (let k = 0; k < 16; k++) {
        const s = new THREE.Sprite(mat);
        const a = hash(k, 11) * Math.PI * 2, d = 700 + hash(k, 12) * 700;
        s.position.set(Math.cos(a) * d, 220 + hash(k, 13) * 260, Math.sin(a) * d);
        const sc = 380 + hash(k, 14) * 420;
        s.scale.set(sc, sc * 0.42, 1);
        s.renderOrder = -99;
        group.add(s);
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

/** Is (x, z) on a street or its pavement (within `margin` of it)? */
function onStreet(x, z, margin) {
    const r = roadInfo(x, z);
    return r.d <= margin && (r.edge ? r.edge.zone === ZONE.city : true);
}

// ---------------------------------------------------------------- parked cars

/**
 * Parked cars of every built region, drawn as instances: the full model within NEAR metres of the
 * driver, a simple box car further away (a busy city region parks several hundred cars).
 */
const NEAR = 75, DETAIL_MAX = 200, SIMPLE_MAX = 6000;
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
    body.box(0, 0.62, 0, 4.1, 0.62, 1.72, '#ffffff');
    body.box(-0.25, 1.43, 0, 1.95, 0.1, 1.46, '#ffffff');
    dark.box(-0.25, 1.17, 0, 2.2, 0.42, 1.55, '#2a333c');
    for (const [x, z] of [[1.3, 0.78], [1.3, -0.78], [-1.3, 0.78], [-1.3, -0.78]]) dark.box(x, 0.33, z, 0.66, 0.66, 0.24, '#1b1b1d');
    const simple = [inst(body.build(), M.paint, SIMPLE_MAX, true, true), inst(dark.build(), M.trim, SIMPLE_MAX, false, true)];
    PARK.meshes = { detail, simple };
    return PARK.meshes;
}

/** Adds a region's parked cars (when it has been built in full). */
export function registerParked(key, R) {
    const list = R.parked.map(([x, y, ang, color]) => ({
        x, y, m: trs(x, groundAt(x, y), y, -ang),
        c: new THREE.Color(CAR_COLORS[color % CAR_COLORS.length]), v: Math.min(2, Math.floor(hash(x, y) * 2.4))
    }));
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

const TRUNK = new THREE.CylinderGeometry(0.11, 0.17, 1, 7).translate(0, 0.5, 0);
const BLOB = new THREE.IcosahedronGeometry(1, 1);
const FRUIT = new THREE.OctahedronGeometry(1, 0);

/** Orange trees and ficus along town pavements, palms down the boulevards' central reservations. */
export function buildStreetTrees(R) {
    const trees = new Builder(), pits = new Builder();
    for (const e of R.edges) {
        if (e.zone !== ZONE.city) continue;
        const { ax, ay, bx, by, school, cw: cwS, len, dx, dy, rx, ry } = e;
        const bA = G.N.get(e.A)?.box ?? G.boxHalf, bB = G.N.get(e.B)?.box ?? G.boxHalf;
        if (e.median > 0) {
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
                trees.add(TRUNK, trs(x, gy, z, 0, 1, h, 1), '#6e5640');
                const r = orange ? 1.3 + hash(z, x) * 0.4 : 1.7 + hash(z, x) * 0.6;
                const leaf = orange ? '#3f7a34' : '#4f8a3c';
                trees.add(BLOB, trs(x, gy + h + r * 0.55, z, hash(x) * 3, r, r * 0.8, r), leaf);
                trees.add(BLOB, trs(x + 0.4, gy + h + r * 0.95, z - 0.2, hash(z) * 3, r * 0.7, r * 0.6, r * 0.7), shade(leaf, 0.05));
                if (orange) for (let k = 0; k < 6; k++) {
                    const a = k * 1.05 + hash(x, k), y2 = gy + h + r * (0.3 + 0.5 * hash(z, k));
                    trees.add(FRUIT, trs(x + Math.cos(a) * r * 0.92, y2, z + Math.sin(a) * r * 0.92, 0, 0.1, 0.1, 0.1), '#f08a1c');
                }
            }
        }
    }
    if (pits.count) addMesh(pits.build(), material('pits', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), { receive: true });
    if (trees.count) addMesh(trees.build(), material('streetTrees', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true })), { cast: true, receive: true });
}

// ---------------------------------------------------------------- shopfronts, cornices, minaret

const SHOPS = [
    ['Café', 'مقهى', '#7a3b1f'], ['Pharmacie', 'صيدلية', '#178a4a'], ['Boulangerie', 'مخبزة', '#b5651d'],
    ['Hanout', 'حانوت', '#c0392b'], ['Restaurant', 'مطعم', '#8e2f3c'], ['Librairie', 'مكتبة', '#1f5fae'],
    ['Téléboutique', 'هاتف عمومي', '#2c3e50'], ['Banque', 'بنك', '#0f4c75']
];

function signAtlas() {
    // 2 columns x 4 rows of 512 x 128 boards.
    return cachedTexture('shopSigns', 1024, 512, (g) => {
        SHOPS.forEach(([fr, ar, bg], i) => {
            const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
            g.fillStyle = bg; g.fillRect(x, y, 512, 128);
            g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, 500, 116);
            g.fillStyle = '#fff'; g.textBaseline = 'middle';
            g.font = 'bold 50px Georgia, serif'; g.textAlign = 'left'; g.fillText(fr, x + 24, y + 66);
            g.font = 'bold 54px "Segoe UI", Tahoma, Arial'; g.textAlign = 'right'; g.direction = 'rtl'; g.fillText(ar, x + 490, y + 62);
            g.direction = 'ltr';
            if (fr === 'Pharmacie') { g.fillStyle = '#5dff8a'; g.fillRect(x + 236, y + 40, 40, 48); }
        });
    });
}


export function* buildShopsAndRoofs(R) {
    let count = 0;
    const awn = new Builder(), boards = new Builder(), tiles = new Builder();
    const AWN = ['#c0392b', '#1f7a4d', '#e1b12c', '#2471a3', '#8e44ad', '#d35400'];
    for (const b of R.buildings) {
        const [x, y, w, h, , kind] = b;
        if (kind !== 0) continue;
        if ((++count & 15) === 0) yield;
        const H = buildingHeight(b), z0 = buildingBase(b);
        const ma = awn.mark(), mb = boards.mark(), mt = tiles.mark();
        const faces = [
            [x, y, x + w, y, 0, -1], [x + w, y, x + w, y + h, 1, 0],
            [x + w, y + h, x, y + h, 0, 1], [x, y + h, x, y, -1, 0]
        ];
        for (const [x0, z0, x1, z1, nx, nz] of faces) {
            const L = Math.hypot(x1 - x0, z1 - z0);
            const mx = (x0 + x1) / 2 + nx * 3.5, mz = (z0 + z1) / 2 + nz * 3.5;
            if (!onStreet(mx, mz, 0.5)) continue;
            const tx = (x1 - x0) / L, tz = (z1 - z0) / L;
            const yaw = Math.atan2(nx, nz);          // plane normal (0,0,1) rotated to (nx, 0, nz)
            const tiles4 = Math.max(1, Math.round(L / 4)), tw = L / tiles4;
            for (let k = 0; k < tiles4; k++) {
                if (!isShopTile(x0, z0, k)) continue;
                const cx = x0 + tx * tw * (k + 0.5), cz = z0 + tz * tw * (k + 0.5);
                const col = AWN[Math.floor(hash(cx, cz) * AWN.length)];
                // Sloping awning, striped: alternate colour bands.
                const depth = 1.3, y0 = 3.0, drop = 0.45, n = 6;
                // A sloping sheet in stripes (the material is two-sided).
                const up = [nx * drop, depth, nz * drop], L2 = Math.hypot(...up), nrm = up.map(v => v / L2);
                for (let s = 0; s < n; s++) {
                    const a0 = -tw * 0.42 + s * tw * 0.84 / n, a1 = a0 + tw * 0.84 / n;
                    const P = (a, d) => [cx + tx * a + nx * d, y0 - drop * d / depth, cz + tz * a + nz * d];
                    awn.quad(P(a0, 0), P(a1, 0), P(a1, depth), P(a0, depth), nrm, s % 2 ? '#f4f1ea' : col);
                }
                // Valance at the front edge.
                awn.add(UNIT_BOX, trs(cx + nx * depth, y0 - drop - 0.1, cz + nz * depth, Math.atan2(-tz, tx), tw * 0.84, 0.2, 0.03), col);
                // Sign board above the awning, from the atlas.
                const i = Math.floor(hash(cx, cz, 3) * SHOPS.length);
                const u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) * 0.25, v0 = v1 - 0.25;
                const bw = Math.min(tw * 0.8, 1.56), bh = bw / 4, by = 3.07 + bh / 2;
                const ox = nx * 0.06, oz = nz * 0.06;
                const hx = tx * bw / 2, hz = tz * bw / 2;
                boards.quad([cx - hx + ox, by - bh / 2, cz - hz + oz], [cx + hx + ox, by - bh / 2, cz + hz + oz],
                    [cx + hx + ox, by + bh / 2, cz + hz + oz], [cx - hx + ox, by + bh / 2, cz - hz + oz],
                    // Faces run clockwise round the block, so the tangent points to the viewer's left.
                    [nx, 0, nz], '#ffffff', [[u0 + 0.5, v0], [u0, v0], [u0, v1], [u0 + 0.5, v1]]);
            }
        }
        // Green glazed-tile cornice on some buildings.
        if (hash(x, y, 21) > 0.62) {
            const t = 0.55, yb = H + 0.75;
            const m = (cx, cz, sx, sz, rx, rz) => tiles.add(UNIT_BOX, new THREE.Matrix4().compose(new THREE.Vector3(cx, yb, cz),
                new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, 0.08, sz)), '#1f6b4a');
            m(x + w / 2, y - t / 2 + 0.1, w + 2 * t, t, -0.45, 0);
            m(x + w / 2, y + h + t / 2 - 0.1, w + 2 * t, t, 0.45, 0);
            m(x - t / 2 + 0.1, y + h / 2, t, h, 0, 0.45);
            m(x + w + t / 2 - 0.1, y + h / 2, t, h, 0, -0.45);
        }
        awn.lift(ma, z0); boards.lift(mb, z0); tiles.lift(mt, z0);
    }
    if (awn.count) addMesh(awn.build(), material('awning', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })), { cast: true, receive: true });
    if (tiles.count) addMesh(tiles.build(), material('tiles', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 })), { cast: true });
    if (boards.count) {
        const tex = signAtlas();
        addMesh(boards.build(), material('boards', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.15 })));
    }
    buildMinaret(R);
}

function buildMinaret(R) {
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
    const base = buildingBase(best) + buildingHeight(best), mx = x + w / 2, mz = y + h / 2;
    const b = new Builder();
    const s = 4.2, H = 24;
    const wall = '#e7cfa8', trim = '#1f6b4a';
    b.box(mx, base + H / 2, mz, s, H, s, wall);
    // Decorative blind arches (darker panels) on each face, and tile bands.
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        b.box(mx + nx * (s / 2 + 0.02), base + H * 0.72, mz + nz * (s / 2 + 0.02), nx ? 0.05 : s * 0.55, H * 0.28, nz ? 0.05 : s * 0.55, '#c9a277');
        b.box(mx + nx * (s / 2 + 0.02), base + H * 0.35, mz + nz * (s / 2 + 0.02), nx ? 0.05 : 0.5, 1.4, nz ? 0.05 : 0.5, '#5a4632');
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
