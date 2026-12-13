// Town streets of one region: road markings, kerbs and boulevard reservations, parks, street lamps,
// road signs and traffic lights. Everything is laid on the street's own slope.

import { THREE, S, Builder, UNIT_BOX, UP, LAMP_COLORS, hash, addMesh, material, nightMaterial, cachedTexture, LAYER } from './core.js';
import { G, ZONE, incident, edgeZ, approachControl } from './worlddata.js';
import { groundAt } from './terrain.js';
import { nearParked } from './world.js';

/** Height of edge e's road under (x, z): the point is projected onto the edge. */
const alongZ = e => (x, z) => edgeZ(e, (x - e.ax) * e.dx + (z - e.ay) * e.dy);

const paintMat = () => material('cityPaint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));

export function buildMarkings(R) {
    const cw = G.cwHalf;
    const white = '#f2f2ee', Y = 0.03;
    const mk = new Builder(), stopText = new Builder(), schoolText = new Builder(), kerb = new Builder(), lawn = new Builder();

    // Decal lying on the road, readable by a driver travelling along (dx, dz).
    const decal = (b, cx, cz, dx, dz, halfW, halfL) => {
        const rx = -dz, rz = dx;
        b.quad(
            [cx - rx * halfW - dx * halfL, Y + 0.004, cz - rz * halfW - dz * halfL],
            [cx + rx * halfW - dx * halfL, Y + 0.004, cz + rz * halfW - dz * halfL],
            [cx + rx * halfW + dx * halfL, Y + 0.004, cz + rz * halfW + dz * halfL],
            [cx - rx * halfW + dx * halfL, Y + 0.004, cz - rz * halfW + dz * halfL],
            [0, 1, 0], '#ffffff', [[0, 0], [1, 0], [1, 1], [0, 1]]);
    };

    for (const e of R.edges) {
        if (e.zone !== ZONE.city) continue;
        const from = [mk.mark(), stopText.mark(), schoolText.mark(), kerb.mark(), lawn.mark()];
        const { ax, ay, oneWay, school, cw: cwS, len, dx, dy, half: rh } = e;
        const nA = G.N.get(e.A), nB = G.N.get(e.B);
        const bhA = nA?.box ?? G.boxHalf, bhB = nB?.box ?? G.boxHalf;
        const med = e.median;
        const rx = -dy, ry = dx;
        const P = (s, l) => [ax + dx * s + rx * l, ay + dy * s + ry * l];
        const local = (cx, cy, ang, u, v) => [cx + u * Math.cos(ang) - v * Math.sin(ang), cy + u * Math.sin(ang) + v * Math.cos(ang)];
        const segs = cwS >= 0 ? [[bhA + 1, cwS - cw - 0.8], [cwS + cw + 0.8, len - bhB - 1]] : [[bhA + 1, len - bhB - 1]];

        if (oneWay === 0 && med > 0) {
            // Boulevard: a raised, planted central reservation and a dashed line between each pair of lanes.
            const s0 = bhA + 0.5, s1 = len - bhB - 0.5, m = (s0 + s1) / 2, ang = -Math.atan2(dy, dx);
            const [cx, cz] = P(m, 0);
            kerb.box(cx, 0.09, cz, s1 - s0, 0.18, 2 * med, '#bdb6aa', ang);
            const [p0x, p0z] = P(s0 + 0.15, -med + 0.15), [p1x, p1z] = P(s1 - 0.15, -med + 0.15), [p2x, p2z] = P(s1 - 0.15, med - 0.15), [p3x, p3z] = P(s0 + 0.15, med - 0.15);
            lawn.flat([[p0x, p0z], [p1x, p1z], [p2x, p2z], [p3x, p3z]], 0.185, '#6f9a4c');
            for (const sgn of [-1, 1]) {
                const l = sgn * (med + 3.5);
                for (const [a, b] of segs) for (let s = a; s < b; s += 9) mk.line(...P(s, l), ...P(Math.min(s + 4, b), l), 0.15, Y, white);
            }
        } else if (oneWay === 0) {
            for (const [s0, s1] of segs)
                for (let s = s0; s < s1; s += 6) mk.line(...P(s, 0), ...P(Math.min(s + 3, s1), 0), 0.15, Y, white);
        } else {
            const ang = Math.atan2(dy * oneWay, dx * oneWay);
            for (let s = bhA + 10; s < len - bhB - 6; s += 22) {
                if (cwS >= 0 && Math.abs(s - cwS) < 5) continue;
                const [cx, cy] = P(s, 0);
                const L = (u, v) => local(cx, cy, ang, u, v);
                mk.tri(L(2.2, 0), L(0.4, -1.1), L(0.4, 1.1), Y, white);
                mk.flat([L(0.4, -0.35), L(-2.2, -0.35), L(-2.2, 0.35), L(0.4, 0.35)], Y, white);
            }
            // Solid edge lines make a one-way street read as one.
            mk.line(...P(bhA + 1, -rh + 0.35), ...P(len - bhB - 1, -rh + 0.35), 0.12, Y, white);
            mk.line(...P(bhA + 1, rh - 0.35), ...P(len - bhB - 1, rh - 0.35), 0.12, Y, white);
        }

        if (cwS >= 0)
            for (let l = -rh + 0.35; l < rh - 0.2; l += 0.9) {
                if (med > 0 && Math.abs(l + 0.25) < med + 0.2) continue;
                const [cx, cy] = P(cwS, l + 0.25);
                mk.line(cx - dx * cw, cy - dy * cw, cx + dx * cw, cy + dy * cw, 0.5, Y, white);
            }

        if (school)
            for (const [s, sgn] of [[len * 0.25, 1], [len * 0.75, -1]]) {
                const [cx, cy] = P(s, sgn * (med > 0 ? e.laneOff : 1.75));
                decal(schoolText, cx, cy, dx * sgn, dy * sgn, 0.9, 1.5);
            }

        for (const sgn of [1, -1]) {
            if (!(oneWay === 0 || oneWay === sgn)) continue;
            const node = sgn > 0 ? nB : nA;
            if (!node) continue;
            const bh = node.box;
            const ctrl = node.ring ? 'yield' : approachControl(node, e.horiz);
            const sLine = sgn > 0 ? len - bh - 0.6 : bh + 0.6;
            const l0 = oneWay !== 0 ? -rh : med, l1 = rh;
            const [x0, y0] = P(sLine, sgn * l0), [x1, y1] = P(sLine, sgn * l1);
            const laneL = sgn * (oneWay !== 0 ? 0 : med > 0 ? e.laneOff : 1.75);
            if (ctrl === 'stop' || ctrl === 'light') {
                mk.line(x0, y0, x1, y1, ctrl === 'stop' ? 0.5 : 0.3, Y, white);
                if (ctrl === 'stop') {
                    const [sx, sy] = P(sgn > 0 ? len - bh - 3.4 : bh + 3.4, laneL);
                    decal(stopText, sx, sy, dx * sgn, dy * sgn, 1.3, 1.1);
                }
            } else if (ctrl === 'yield') {
                const L = Math.hypot(x1 - x0, y1 - y0);
                for (let k = 0; k < L; k += 1.1) {
                    const t0 = k / L, t1 = Math.min(1, (k + 0.6) / L);
                    mk.line(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1, 0.4, Y, white);
                }
                // Painted triangle, point towards the approaching driver.
                const [tx, ty] = P(sgn > 0 ? len - bh - 3.8 : bh + 3.8, laneL);
                const ang = Math.atan2(dy * sgn, dx * sgn);
                const A = local(tx, ty, ang, -1.4, 0), B = local(tx, ty, ang, 1.0, -0.95), C = local(tx, ty, ang, 1.0, 0.95);
                mk.line(...A, ...B, 0.22, Y, white); mk.line(...B, ...C, 0.22, Y, white); mk.line(...C, ...A, 0.22, Y, white);
            }
        }
        const z = alongZ(e);
        [mk, stopText, schoolText, kerb, lawn].forEach((b, k) => b.drape(from[k], z));
    }

    if (mk.count) addMesh(mk.build(), paintMat(), { receive: true, layer: LAYER.paint });
    if (kerb.count) addMesh(kerb.build(), kerbMat(), { receive: true });
    if (lawn.count) addMesh(lawn.build(), material('lawn', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), { receive: true });
    const textMat = (key, text, color, w, h, font) => material(key, () => new THREE.MeshStandardMaterial({
        roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.4,
        map: cachedTexture(key, w, h, (g) => {
            g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(text, w / 2, h / 2 + 4);
        })
    }));
    if (stopText.count) addMesh(stopText.build(), textMat('stopText', 'STOP', '#f2f2ee', 256, 160, 'bold 110px Arial Narrow, Arial'), { receive: true, layer: LAYER.text });
    if (schoolText.count) addMesh(schoolText.build(), textMat('schoolText', '30', '#ffd84a', 128, 200, 'bold 150px Arial Narrow, Arial'), { receive: true, layer: LAYER.text });
}

const kerbMat = () => material('kerb', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

export function buildKerbs(R) {
    const k = new Builder();
    const KH = 0.15, KW = 0.25;
    const plain = '#b3ada3';
    const piece = (x0, z0, x1, z1, color) => {
        const L = Math.hypot(x1 - x0, z1 - z0);
        k.box((x0 + x1) / 2, KH / 2, (z0 + z1) / 2, L, KH, KW, color, -Math.atan2(z1 - z0, x1 - x0));
    };
    for (const e of R.edges) {
        if (e.zone !== ZONE.city) continue;
        const from = k.mark();
        const { ax, ay, dx, dy, len } = e;
        const rx = -dy, ry = dx, rh = e.half;
        const s0 = G.N.get(e.A)?.box ?? G.boxHalf, s1 = len - (G.N.get(e.B)?.box ?? G.boxHalf);
        for (const side of [-1, 1]) {
            const off = side * (rh + KW / 2);
            const at = s => [ax + dx * s + rx * off, ay + dy * s + ry * off];
            // Red-and-white painted kerb near junctions (no stopping), plain stone in between.
            const paintLen = Math.min(8, (s1 - s0) / 3);
            let flip = false;
            for (let s = s0; s < s0 + paintLen; s += 1, flip = !flip) piece(...at(s), ...at(Math.min(s + 1, s0 + paintLen)), flip ? '#f1f1f1' : '#c0392b');
            piece(...at(s0 + paintLen), ...at(s1 - paintLen), plain);
            flip = false;
            for (let s = s1 - paintLen; s < s1; s += 1, flip = !flip) piece(...at(s), ...at(Math.min(s + 1, s1)), flip ? '#f1f1f1' : '#c0392b');
        }
        k.drape(from, alongZ(e));
    }
    for (const n of R.nodes) {
        if (n.zone !== ZONE.city) continue;
        const from = k.mark();
        const dirs = incident(n).map(e => e.A === n.id ? [e.dx, e.dy] : [-e.dx, -e.dy]);
        if (n.ring) {
            // Kerb round the outside of the ring, open where the streets come in.
            const Rr = G.ringOut + KW / 2;
            const steps = 48;
            for (let i = 0; i < steps; i++) {
                const a0 = i / steps * Math.PI * 2, a1 = (i + 1) / steps * Math.PI * 2, am = (a0 + a1) / 2;
                const px = Math.cos(am) * Rr, py = Math.sin(am) * Rr;
                if (dirs.some(([dx, dy]) => px * dx + py * dy > 0 && Math.abs(px * dy - py * dx) < G.roadHalf + 0.6)) continue;
                piece(n.x + Math.cos(a0) * Rr, n.y + Math.sin(a0) * Rr, n.x + Math.cos(a1) * Rr, n.y + Math.sin(a1) * Rr, plain);
            }
        } else {
            const bh = n.box, o = bh + KW / 2;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (dirs.some(([ex, ey]) => Math.round(ex) === dx && Math.round(ey) === dy)) continue;
                const cx = n.x + dx * o, cy = n.y + dy * o;
                piece(cx - dy * (bh + KW), cy - dx * (bh + KW), cx + dy * (bh + KW), cy + dx * (bh + KW), plain);
            }
        }
        k.lift(from, n.z);
    }
    if (k.count) addMesh(k.build(), kerbMat(), { receive: true });
}

// ---------------------------------------------------------------- parks

const TRUNK = new THREE.CylinderGeometry(0.16, 0.24, 1, 7).translate(0, 0.5, 0);
const CROWN = new THREE.IcosahedronGeometry(1, 0);
const FROND = new THREE.BoxGeometry(2.6, 0.06, 0.55).translate(1.3, 0, 0);
const FOUNTAIN = new THREE.CylinderGeometry(2.4, 2.6, 0.6, 20);
const POOL = new THREE.CylinderGeometry(2.0, 2.0, 0.08, 20);

function palm(b, x, y, z, h) {
    const lean = (hash(x, z, 3) - 0.5) * 0.18;
    b.add(TRUNK, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, lean)), new THREE.Vector3(1, h, 1)), '#8a6a45');
    const top = new THREE.Vector3(x - lean * h, y + h, z + lean * h);
    for (let k = 0; k < 8; k++) {
        const yaw = k / 8 * Math.PI * 2 + hash(x, z) * 2;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, -0.45, 'YXZ'));
        b.add(FROND, new THREE.Matrix4().compose(top, q, new THREE.Vector3(1, 1, 1)), k % 2 ? '#3f7d2c' : '#4f9136');
    }
}

function roundTree(b, x, y, z, r) {
    b.add(TRUNK, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(1.2, r * 1.1, 1.2)), '#7a5a3a');
    b.add(CROWN, new THREE.Matrix4().compose(new THREE.Vector3(x, y + r * 1.1 + r * 0.8, z), new THREE.Quaternion(), new THREE.Vector3(r, r * 0.9, r)), '#4e8a3a');
}

/** Town parks: a lawn laid on the ground, a hedge round it, trees and a fountain. */
export function buildParks(R) {
    const bld = new Builder(), green = new Builder(), trees = new Builder();
    for (const b of R.buildings) {
        const [x, y, w, h, , kind] = b;
        if (kind !== 1) continue;
        // Lawn in 6 m squares so it follows the slope.
        const nx = Math.max(1, Math.round(w / 6)), nz = Math.max(1, Math.round(h / 6));
        const from = green.mark();
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            const u0 = x + w * i / nx, u1 = x + w * (i + 1) / nx, v0 = y + h * j / nz, v1 = y + h * (j + 1) / nz;
            green.flat([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], 0.03, '#7aa35c', 0);
        }
        green.drape(from, groundAt);
        // Low hedge in short lengths.
        const t = 0.5, H = 0.7, hc = '#4f7d3c';
        const hedge = (x0, z0, x1, z1) => {
            const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 6));
            for (let k = 0; k < n; k++) {
                const cx = x0 + (x1 - x0) * (k + 0.5) / n, cz = z0 + (z1 - z0) * (k + 0.5) / n;
                bld.box(cx, groundAt(cx, cz) + H / 2 - 0.15, cz, L / n + 0.02, H + 0.3, t, hc, -Math.atan2(z1 - z0, x1 - x0));
            }
        };
        hedge(x, y + t / 2, x + w, y + t / 2); hedge(x, y + h - t / 2, x + w, y + h - t / 2);
        hedge(x + t / 2, y, x + t / 2, y + h); hedge(x + w - t / 2, y, x + w - t / 2, y + h);
        for (let i = 0; i < 14; i++) {
            const tx = x + (0.12 + 0.76 * hash(x, y, i, 1)) * w, tz = y + (0.12 + 0.76 * hash(x, y, i, 2)) * h;
            const gy = groundAt(tx, tz);
            if (i % 3 === 0) palm(trees, tx, gy, tz, 6 + hash(tx, tz) * 4);
            else roundTree(trees, tx, gy, tz, 2 + hash(tz, tx) * 1.6);
        }
        // A fountain in the middle.
        const fx = x + w / 2, fz = y + h / 2, fy = groundAt(fx, fz);
        bld.add(FOUNTAIN, new THREE.Matrix4().makeTranslation(fx, fy + 0.3, fz), '#d9c9a8');
        bld.add(POOL, new THREE.Matrix4().makeTranslation(fx, fy + 0.6, fz), '#3d9ad1');
    }
    if (bld.count) addMesh(bld.build(), material('parkSolid', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })), { cast: true, receive: true });
    if (green.count) addMesh(green.build(), material('parkLawn', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })), { receive: true, layer: LAYER.green });
    if (trees.count) addMesh(trees.build(), material('parkTrees', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true })), { cast: true, receive: true });
}

// ---------------------------------------------------------------- street lamps

const POLE = new THREE.CylinderGeometry(0.07, 0.1, 1, 6).translate(0, 0.5, 0);

/** The pool of light a street lamp throws on the road: a soft disc, added on top by night. */
export function lightPoolMaterial() {
    return nightMaterial('lamp-pool', () => new THREE.MeshBasicMaterial({
        map: cachedTexture('lamp-pool', 128, 128, (g, w, h) => {
            const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
            grd.addColorStop(0, 'rgba(255,214,150,1)'); grd.addColorStop(0.45, 'rgba(255,200,130,0.45)'); grd.addColorStop(1, 'rgba(255,190,120,0)');
            g.fillStyle = grd; g.fillRect(0, 0, w, h);
        }),
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true
    }), (m, night) => { m.opacity = 0.9 * Math.max(0, night - 0.25) / 0.75; m.visible = night > 0.25; });
}

/** Lamp heads: plain by day, glowing sodium-white by night. */
export function lampHeadMaterial() {
    return nightMaterial('lamp-heads', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: '#ffd9a0' }),
        (m, night) => { m.emissiveIntensity = night * 3.2; });
}

/** Adds a light pool centred at (x, z), radius r, laid on the ground. */
export function addPool(pools, x, z, r) {
    const from = pools.mark();
    pools.quad([x - r, 0, z - r], [x + r, 0, z - r], [x + r, 0, z + r], [x - r, 0, z + r], [0, 1, 0], '#ffffff', [[0, 0], [1, 0], [1, 1], [0, 1]]);
    pools.drape(from, (px, pz) => groundAt(px, pz) + 0.06);
}

export function buildStreetFurniture(R) {
    // Street lamps every ~28 m, alternating sides; double lamps on the boulevards' reservation.
    const b = new Builder(), heads = new Builder(), pools = new Builder();
    for (const e of R.edges) {
        if (e.zone !== ZONE.city) continue;
        const { ax, ay, len, dx, dy, cw: cwS, half: rh } = e;
        const rx = -dy, ry = dx;
        const sA = G.N.get(e.A)?.box ?? G.boxHalf, sB = G.N.get(e.B)?.box ?? G.boxHalf;
        let side = 1;
        for (let s = sA + 14; s < len - sB - 10; s += 28, side = -side) {
            if (cwS >= 0 && Math.abs(s - cwS) < 6) continue;
            if (e.median > 0) {
                const x = ax + dx * s, z = ay + dy * s, gy = edgeZ(e, s) + 0.18;
                b.add(POLE, new THREE.Matrix4().compose(new THREE.Vector3(x, gy, z), new THREE.Quaternion(), new THREE.Vector3(1.2, 8, 1.2)), '#3b3f45');
                for (const sd of [-1, 1]) {
                    const ang = -Math.atan2(ry * sd, rx * sd);
                    b.box(x + rx * sd * 0.9, gy + 8, z + ry * sd * 0.9, 1.8, 0.08, 0.08, '#3b3f45', ang);
                    heads.box(x + rx * sd * 1.7, gy + 7.92, z + ry * sd * 1.7, 0.6, 0.14, 0.3, '#f4efe0', ang);
                    addPool(pools, x + rx * sd * 3.2, z + ry * sd * 3.2, 10);
                }
                continue;
            }
            const off = side * (rh + 0.6);
            const x = ax + dx * s + rx * off, z = ay + dy * s + ry * off;
            if (nearParked(R, x, z, 2.6)) continue;
            const gy = groundAt(x, z);
            b.add(POLE, new THREE.Matrix4().compose(new THREE.Vector3(x, gy, z), new THREE.Quaternion(), new THREE.Vector3(1, 6, 1)), '#3b3f45');
            const ang = -Math.atan2(-ry * side, -rx * side);
            b.box(x - rx * side * 0.7, gy + 6, z - ry * side * 0.7, 1.4, 0.08, 0.08, '#3b3f45', ang);
            heads.box(x - rx * side * 1.3, gy + 5.92, z - ry * side * 1.3, 0.55, 0.14, 0.28, '#f4efe0', ang);
            addPool(pools, x - rx * side * 2.6, z - ry * side * 2.6, 9);
        }
    }
    if (b.count) addMesh(b.build(), material('lamps', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 })), { cast: true });
    if (heads.count) addMesh(heads.build(), lampHeadMaterial());
    if (pools.count) addMesh(pools.build(), lightPoolMaterial(), { layer: LAYER.text }).userData.noSplit = true;
}

// ---------------------------------------------------------------- signs and traffic lights

const SIGN_POLE = new THREE.CylinderGeometry(0.045, 0.045, 1, 6).translate(0, 0.5, 0);
const LIGHT_POLE = new THREE.CylinderGeometry(0.07, 0.08, 1, 8).translate(0, 0.5, 0);
const PLATE = new THREE.PlaneGeometry(1, 1);
const LAMP_GEOMETRY = new THREE.CircleGeometry(0.12, 16);
// Lamps are unlit discs, bright when on. Every lamp of a region is one instanced mesh.
const LAMP_ON = LAMP_COLORS.map(c => new THREE.Color(c).multiplyScalar(1.5));
const LAMP_OFF = new THREE.Color('#1d1d1f');
const lampMat = () => material('lamp', () => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));

/** Switches a traffic light's lamps: c = 0 green, 1 amber, 2 red, -1 dark (out of range of the simulation). */
export function setLight(L, c) {
    if (L.c === c) return;
    L.c = c;
    for (let k = 0; k < 3; k++) L.mesh.setColorAt(L.base + k, k === c ? LAMP_ON[k] : LAMP_OFF);
    L.mesh.instanceColor.needsUpdate = true;
}

// ---------------------------------------------------------------- sign atlas

let atlas = null;
/** Every sign face in one texture (drawn from the SVGs as they load), so a region's plates are two meshes. */
function signAtlas() {
    if (atlas && atlas.tex.image) return atlas;
    const codes = Object.keys(G.signSvgs ?? {}).sort();
    const grid = Math.max(1, Math.ceil(Math.sqrt(codes.length))), cell = Math.min(128, Math.floor(2048 / grid)), size = grid * cell;
    const tex = cachedTexture('signAtlas', size, size, g => g.clearRect(0, 0, size, size));
    const ctx = tex.image.getContext('2d');
    const index = new Map();
    codes.forEach((code, i) => {
        const cx = i % grid, cy = Math.floor(i / grid);
        index.set(code, { u0: cx / grid, u1: (cx + 1) / grid, v0: 1 - (cy + 1) / grid, v1: 1 - cy / grid });
        const img = new Image();
        img.onload = () => { ctx.drawImage(img, cx * cell + 3, cy * cell + 3, cell - 6, cell - 6); tex.needsUpdate = true; };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${G.signSvgs[code]}</svg>`);
    });
    atlas = { tex, index, inset: 3 / cell / grid };
    return atlas;
}
export function resetLamps() { atlas = null; }

/** Road signs (two meshes for the whole region) and traffic lights; returns the lights, for the renderer to switch. */
export function buildSigns(R) {
    const poles = new Builder(), lightBodies = new Builder(), front = new Builder(), back = new Builder();
    const A = signAtlas();
    const lights = [];

    for (const s of R.signs) {
        // The sign faces drivers travelling along angle s.r: its front normal points back along -dir.
        const yaw = Math.atan2(-Math.cos(s.r), -Math.sin(s.r));
        if (s.c === 'light') { lights.push(buildTrafficLight(s, yaw, poles, lightBodies)); continue; }
        const big = s.c === 'stop' || s.c === 'yield' ? 1.0 : 0.9;
        const gy = groundAt(s.x, s.y);
        poles.add(SIGN_POLE, new THREE.Matrix4().compose(new THREE.Vector3(s.x, gy - 0.3, s.y), new THREE.Quaternion(), new THREE.Vector3(1, 2.6 + big / 2, 1)), '#8d939a');
        const cellUv = A.index.get(s.c);
        if (!cellUv) continue;
        const nx = Math.sin(yaw), nz = Math.cos(yaw);
        const size = new THREE.Vector3(big, big, 1);
        const remap = (b, from) => {
            for (let k = from * 2; k < b.uv.length; k += 2) {
                b.uv[k] = cellUv.u0 + b.uv[k] * (cellUv.u1 - cellUv.u0);
                b.uv[k + 1] = cellUv.v0 + b.uv[k + 1] * (cellUv.v1 - cellUv.v0);
            }
        };
        let m = front.mark();
        front.add(PLATE, new THREE.Matrix4().compose(new THREE.Vector3(s.x + nx * 0.06, gy + 2.3, s.y + nz * 0.06), new THREE.Quaternion().setFromAxisAngle(UP, yaw), size), '#ffffff', null);
        remap(front, m);
        m = back.mark();
        back.add(PLATE, new THREE.Matrix4().compose(new THREE.Vector3(s.x + nx * 0.05, gy + 2.3, s.y + nz * 0.05), new THREE.Quaternion().setFromAxisAngle(UP, yaw + Math.PI), size), '#4a4f55', null);
        remap(back, m);
    }

    if (front.count) {
        addMesh(front.build(), material('signFront', () => new THREE.MeshStandardMaterial({ map: A.tex, vertexColors: true, alphaTest: 0.5, roughness: 0.5, emissive: '#ffffff', emissiveMap: A.tex, emissiveIntensity: 0.25 })), { cast: true });
        addMesh(back.build(), material('signBack', () => new THREE.MeshStandardMaterial({ map: A.tex, vertexColors: true, alphaTest: 0.5, roughness: 0.7 })));
    }
    if (poles.count) addMesh(poles.build(), material('signPoles', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 })), { cast: true });
    if (lightBodies.count) addMesh(lightBodies.build(), material('lightBodies', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), { cast: true });
    if (lights.length) {
        const im = new THREE.InstancedMesh(LAMP_GEOMETRY, lampMat(), lights.length * 3);
        im.userData.shared = true;
        lights.forEach((L, i) => {
            L.mesh = im; L.base = i * 3; L.c = -2;
            L.lamps.forEach((mat, k) => im.setMatrixAt(i * 3 + k, mat));
            delete L.lamps;
            setLight(L, -1);
        });
        (S.target ?? S.scene).add(im);
    }
    return lights;
}

function buildTrafficLight(s, yaw, poles, bodies) {
    const H = 2.6, gy = groundAt(s.x, s.y);
    poles.add(LIGHT_POLE, new THREE.Matrix4().compose(new THREE.Vector3(s.x, gy - 0.3, s.y), new THREE.Quaternion(), new THREE.Vector3(1, H + 0.3, 1)), '#2d3136');
    // Housing and visors; the three lamps (bottom green, amber, top red) are instances placed in front.
    const frame = new THREE.Matrix4().compose(new THREE.Vector3(s.x, gy + H, s.y), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(1, 1, 1));
    const local = (x, y, z) => new THREE.Matrix4().multiplyMatrices(frame, new THREE.Matrix4().makeTranslation(x, y, z));
    bodies.add(UNIT_BOX, local(0, 0.58, 0).multiply(new THREE.Matrix4().makeScale(0.42, 1.15, 0.3)), '#1b1d20');
    const lamps = [];
    for (let k = 0; k < 3; k++) {
        bodies.add(UNIT_BOX, local(0, 0.36 + k * 0.35, 0.22).multiply(new THREE.Matrix4().makeScale(0.32, 0.03, 0.16)), '#1b1d20');
        lamps.push(local(0, 0.22 + k * 0.35, 0.155));
    }
    return { node: s.n, horizontal: Math.abs(Math.cos(s.r)) > 0.5, lamps };
}
