// Town streets of one region: road markings, kerbs and boulevard reservations, parks, street lamps,
// road signs and traffic lights. Everything is laid on the street's own slope.

import { THREE, S, NIGHT, Builder, UNIT_BOX, UP, LAMP_COLORS, hash, addMesh, material, nightMaterial, cachedTexture, LAYER, PALETTE, LEAF_COLORS } from './core.js';
import { G, ZONE, ST, PORTAL_S, incident, edgeAt, edgeZ, isTunnel, runsThrough, approachControl, inPoly, gridOutline } from './worlddata.js';
import { groundAt, landAt, meshZ } from './terrain.js';
import { toWorld } from './warp.js';
import { nearParked } from './world.js';
import { palmTree, broadTree, pineTree, cypressTree, bush, treeMaterial } from './plants.js';
import { cutaway } from './diorama.js';

/** Height of edge e's road under (x, z): the point is projected onto the edge. */
const alongZ = e => (x, z) => edgeZ(e, (x - e.ax) * e.dx + (z - e.ay) * e.dy);

/** How far from either node a street's kerbs and lines start: at the junction, or right at a node its road runs straight through. */
const ends = e => [e.A, e.B].map(k => { const n = G.N.get(k); return !n ? G.boxHalf : runsThrough(n) ? 0 : n.box; });
/** Calls fn for short pieces of a long stretch, so that what is laid on a street follows its slope. */
function pieces(s0, s1, fn, step = 6) { const n = Math.max(1, Math.ceil((s1 - s0) / step)); for (let k = 0; k < n; k++) fn(s0 + (s1 - s0) * k / n, s0 + (s1 - s0) * (k + 1) / n); }

const MEDIAN_BACK = 4;   // City.MedianBack
const paintMat = () => material('cityPaint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));

export function buildMarkings(R) {
    const cw = G.cwHalf;
    const white = PALETTE.paint, Y = 0.03;
    const mk = new Builder(), stopText = new Builder(), schoolText = new Builder(), kerb = new Builder(), lawn = new Builder();
    const busText = new Builder(), bikeSign = new Builder();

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
        const from = [mk.mark(), stopText.mark(), schoolText.mark(), kerb.mark(), lawn.mark(), busText.mark(), bikeSign.mark()];
        const { ax, ay, oneWay, school, cw: cwS, len, dx, dy, half: rh } = e;
        const nA = G.N.get(e.A), nB = G.N.get(e.B);
        const [bhA, bhB] = ends(e), bare = e.st === ST.viaduct || isTunnel(e);
        const med = e.median;
        const rx = -dy, ry = dx;
        const P = (s, l) => [ax + dx * s + rx * l, ay + dy * s + ry * l];
        const local = (cx, cy, ang, u, v) => [cx + u * Math.cos(ang) - v * Math.sin(ang), cy + u * Math.sin(ang) + v * Math.cos(ang)];
        const segs = cwS >= 0 ? [[bhA + 1, cwS - cw - 0.8], [cwS + cw + 0.8, len - bhB - 1]] : [[bhA + 1, len - bhB - 1]];

        if (oneWay === 0 && med > 0) {
            // Boulevard: a raised, planted central reservation and a dashed line between each pair of lanes.
            // (At a junction of a grown town the island stops further back: the roads may meet at a slant. City.MedianBack.)
            const back = n => n?.org ? MEDIAN_BACK : 0.5;
            const s0 = bhA && bhA + back(nA), s1 = len - (bhB && bhB + back(nB)), ang = -Math.atan2(dy, dx), t = 0.15;
            // (On the expressway there is a concrete barrier instead, in a tunnel a bare kerb.)
            if (e.rail === 2) pieces(s0, s1, (a, b) => {
                // A tram line down the middle: a paved track bed at road level between two low kerbs (rails in rail.js).
                for (const sgn of [-1, 1]) {
                    const [kx, kz] = P((a + b) / 2, sgn * (med - 0.12));
                    kerb.box(kx, 0.1, kz, b - a, 0.2, 0.24, PALETTE.kerb, ang);
                }
                lawn.flat([P(a, -med + 0.24), P(b, -med + 0.24), P(b, med - 0.24), P(a, med - 0.24)], 0.12, '#b3ada1');
            });
            else if (e.st !== ST.viaduct) pieces(s0, s1, (a, b) => {
                const [cx, cz] = P((a + b) / 2, 0);
                kerb.box(cx, 0.09, cz, b - a, 0.18, 2 * med, PALETTE.kerb, ang);
                if (bare) return;
                const u = Math.max(a, s0 + t), v = Math.min(b, s1 - t);
                lawn.flat([P(u, -med + t), P(v, -med + t), P(v, med - t), P(u, med - t)], 0.185, PALETTE.grass);
            });
            for (const sgn of [-1, 1]) {
                const l = sgn * (med + 3.5);
                if (e.reserved === 1) {
                    // A bus lane outside: a wide solid line, broken over the last 20 m so that drivers can move in to turn right.
                    const near = sgn > 0 ? len - bhB - 20 : bhA + 20;
                    for (const [a, b] of segs) for (let s = a; s < b; s += 2) {
                        const t = Math.min(s + 2, b), broken = sgn > 0 ? t > near : s < near;
                        if (!broken || Math.floor(s / 2) % 2 === 0) mk.line(...P(s, l), ...P(t, l), 0.3, Y, white);
                    }
                    for (let s = bhA + 14; s < len - bhB - 10; s += 36) {
                        if (cwS >= 0 && Math.abs(s - cwS) < 6) continue;
                        const [bx, by] = P(s, sgn * e.laneOff);
                        decal(busText, bx, by, dx * sgn, dy * sgn, 1.3, 1.6);
                    }
                    continue;
                }
                for (const [a, b] of segs) for (let s = a; s < b; s += 9) mk.line(...P(s, l), ...P(Math.min(s + 4, b), l), 0.15, Y, white);
                // Without a pavement, a line along the edge.
                if (bare) pieces(bhA, len - bhB, (a, b) => mk.line(...P(a, sgn * (rh - 0.4)), ...P(b, sgn * (rh - 0.4)), 0.15, Y, white));
            }
        } else if (oneWay === 0) {
            for (const [s0, s1] of segs)
                for (let s = s0; s < s1; s += 6) mk.line(...P(s, 0), ...P(Math.min(s + 3, s1), 0), 0.15, Y, white);
        } else {
            if (e.reserved === 2) {
                // A cycle lane along the right-hand kerb: a solid line, broken towards the junction, and bicycle symbols.
                const l = oneWay * 2.0, near = oneWay > 0 ? len - bhB - 15 : bhA + 15;
                for (const [a, b] of segs) for (let s = a; s < b; s += 1.5) {
                    const t = Math.min(s + 1.5, b), broken = oneWay > 0 ? t > near : s < near;
                    if (!broken || Math.floor(s / 1.5) % 2 === 0) mk.line(...P(s, l), ...P(t, l), 0.15, Y, white);
                }
                for (let s = bhA + 12; s < len - bhB - 8; s += 28) {
                    if (cwS >= 0 && Math.abs(s - cwS) < 5) continue;
                    const [bx, by] = P(s, oneWay * 2.78);
                    decal(bikeSign, bx, by, dx * oneWay, dy * oneWay, 0.6, 0.75);
                }
            }
            const ang = Math.atan2(dy * oneWay, dx * oneWay);
            for (let s = bhA + 10; s < len - bhB - 6; s += 22) {
                if (cwS >= 0 && Math.abs(s - cwS) < 5) continue;
                const [cx, cy] = P(s, 0);
                const L = (u, v) => local(cx, cy, ang, u, v);
                mk.tri(L(2.2, 0), L(0.4, -1.1), L(0.4, 1.1), Y, white);
                mk.flat([L(0.4, -0.35), L(-2.2, -0.35), L(-2.2, 0.35), L(0.4, 0.35)], Y, white);
            }
            // Solid edge lines make a one-way street read as one.
            for (const l of [-rh + 0.35, rh - 0.35]) pieces(bhA + 1, len - bhB - 1, (a, b) => mk.line(...P(a, l), ...P(b, l), 0.12, Y, white));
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
            const ctrl = node.ring ? 'yield' : approachControl(node, e.horiz, e);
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
        [mk, stopText, schoolText, kerb, lawn, busText, bikeSign].forEach((b, k) => b.drape(from[k], z));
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
    if (busText.count) addMesh(busText.build(), textMat('busText', 'BUS', '#f2f2ee', 256, 200, 'bold 150px Arial Narrow, Arial'), { receive: true, layer: LAYER.text });
    if (bikeSign.count) addMesh(bikeSign.build(), material('bikeSign', () => new THREE.MeshStandardMaterial({
        roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.4, map: cachedTexture('bikeSign', 128, 160, drawBike)
    })), { receive: true, layer: LAYER.text });
    if (schoolText.count) addMesh(schoolText.build(), textMat('schoolText', '30', '#ffd84a', 128, 200, 'bold 150px Arial Narrow, Arial'), { receive: true, layer: LAYER.text });
}

const kerbMat = () => material('kerb', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

export function buildKerbs(R) {
    const k = new Builder();
    const KH = 0.15, KW = 0.25;
    const plain = PALETTE.kerb;
    const piece = (x0, z0, x1, z1, color) => {
        // Top and both sides; nobody sees the ends.
        const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L * KW / 2, nz = (x1 - x0) / L * KW / 2;
        k.quad([x0 - nx, KH, z0 - nz], [x1 - nx, KH, z1 - nz], [x1 + nx, KH, z1 + nz], [x0 + nx, KH, z0 + nz], [0, 1, 0], color);
        for (const s of [1, -1]) k.quad([x0 + nx * s, -0.05, z0 + nz * s], [x1 + nx * s, -0.05, z1 + nz * s], [x1 + nx * s, KH, z1 + nz * s], [x0 + nx * s, KH, z0 + nz * s], [nx * s * 8, 0, nz * s * 8], color);
    };
    for (const e of R.edges) {
        if (e.zone !== ZONE.city || e.st === ST.viaduct || isTunnel(e)) continue;
        const from = k.mark();
        const { ax, ay, dx, dy, len } = e;
        const rx = -dy, ry = dx, rh = e.half;
        const [b0, b1] = ends(e), s0 = b0, s1 = len - b1;
        for (const side of [-1, 1]) {
            const off = side * (rh + KW / 2);
            const at = s => [ax + dx * s + rx * off, ay + dy * s + ry * off];
            // Red-and-white painted kerb near junctions (no stopping), plain stone in between.
            const paintLen = Math.min(8, (s1 - s0) / 3), p0 = b0 ? paintLen : 0, p1 = b1 ? paintLen : 0;
            let flip = false;
            for (let s = s0; s < s0 + p0; s += 1, flip = !flip) piece(...at(s), ...at(Math.min(s + 1, s0 + p0)), flip ? '#f1f1f1' : '#c0392b');
            pieces(s0 + p0, s1 - p1, (a, b) => piece(...at(a), ...at(b), plain));
            flip = false;
            for (let s = s1 - p1; s < s1; s += 1, flip = !flip) piece(...at(s), ...at(Math.min(s + 1, s1)), flip ? '#f1f1f1' : '#c0392b');
        }
        k.drape(from, alongZ(e));
    }
    for (const n of R.nodes) {
        if (n.zone !== ZONE.city || runsThrough(n)) continue;
        const from = k.mark();
        const dirs = incident(n).map(e => e.A === n.id ? [e.dx, e.dy] : [-e.dx, -e.dy]);
        if (n.ring) {
            // Kerb round the outside of the ring, open where the streets come in.
            const Rr = n.rOut + KW / 2;
            const steps = 48;
            for (let i = 0; i < steps; i++) {
                const a0 = i / steps * Math.PI * 2, a1 = (i + 1) / steps * Math.PI * 2, am = (a0 + a1) / 2;
                const px = Math.cos(am) * Rr, py = Math.sin(am) * Rr;
                if (dirs.some(([dx, dy]) => px * dx + py * dy > 0 && Math.abs(px * dy - py * dx) < G.roadHalf + 0.6)) continue;
                piece(n.x + Math.cos(a0) * Rr, n.y + Math.sin(a0) * Rr, n.x + Math.cos(a1) * Rr, n.y + Math.sin(a1) * Rr, plain);
            }
        } else if (n.hull) {
            // A junction of a grown town: kerbs along its outline, open where the roads come in.
            const h = n.hull, arms = incident(n).map(e => e.A === n.id ? [e.dx, e.dy] : [-e.dx, -e.dy]);
            for (let q = 0; q < h.length; q += 2) {
                const ax = h[q], ay = h[q + 1], bx = h[(q + 2) % h.length], by = h[(q + 3) % h.length], mx = (ax + bx) / 2 - n.x, my = (ay + by) / 2 - n.y;
                if (arms.some(([ux, uy]) => Math.hypot(mx - ux * n.box, my - uy * n.box) < 0.6)) continue;
                const L = Math.hypot(bx - ax, by - ay);
                if (L < 0.3) continue;
                const ox = (by - ay) / L * KW / 2, oy = -(bx - ax) / L * KW / 2;   // outwards: the outline runs counter-clockwise
                piece(ax + ox, ay + oy, bx + ox, by + oy, plain);
            }
        } else {
            // Kerbs along the outline (narrowed where a road comes in narrower than the box), open where the roads come in.
            const h = gridOutline(n);
            for (let q = 0; q < h.length; q++) {
                const p = h[q], r = h[(q + 1) % h.length];
                if (p.mouth && r.mouth && p.mouth[0] === r.mouth[0] && p.mouth[1] === r.mouth[1]) continue;
                const L = Math.hypot(r[0] - p[0], r[1] - p[1]);
                if (L < 0.3) continue;
                const ux = (r[0] - p[0]) / L, uy = (r[1] - p[1]) / L;
                // Lengthened by a kerb's width where it carries on a street's kerb or meets another at a corner,
                // so that the corners close; not along a slant, which would reach into the road.
                const ext = m => !m || Math.abs(ux * m[0] + uy * m[1]) > 0.99 ? KW : 0;
                const a = ext(p.mouth), b = ext(r.mouth);
                const ox = uy * KW / 2, oy = -ux * KW / 2;   // outwards: the outline runs counter-clockwise
                piece(p[0] - ux * a + ox, p[1] - uy * a + oy, r[0] + ux * b + ox, r[1] + uy * b + oy, plain);
            }
        }
        k.lift(from, n.z);
    }
    if (k.count) addMesh(k.build(), kerbMat(), { receive: true });
}

// ---------------------------------------------------------------- parks

const FOUNTAIN = new THREE.CylinderGeometry(2.4, 2.6, 0.6, 20);
const POOL = new THREE.CylinderGeometry(2.0, 2.0, 0.08, 20);

const POND = new THREE.CylinderGeometry(1, 1.04, 1, 28), POND_WATER = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
const PAVILION_ROOF = new THREE.ConeGeometry(4.3, 1.9, 4).rotateY(Math.PI / 4);
const LAWN = ['#86a35c', '#82a058', '#8aa660', '#7f9d57'];

/** Town parks, from a small square to a hill of twelve blocks: lawns, paths, a hedge, trees, and a fountain or a pond. */
export function buildParks(R) {
    const bld = new Builder(), green = new Builder(), trees = new Builder(), paths = new Builder();
    const scaled = (x, y, z, sx, sy, sz) => new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);
    for (const b of R.buildings) {
        const [x, y, w, h, hill, kind, openSides] = b;
        if (kind !== 1) continue;
        const big = w * h > 6000, cx = x + w / 2, cz = y + h / 2;
        // A tunnel runs along one side of a hill park: its cutting is no lawn.
        const side = openSides & 1 ? x : openSides & 2 ? x + w : NaN;
        const cut = (px, pz, r) => {
            if (!(Math.abs(px - side) < 12 + r)) return false;
            const e = edgeAt(Math.round(side / G.block), Math.floor(pz / G.block), 1);
            return !!e && isTunnel(e) && (e.st === ST.tunnelA ? pz - e.ay : e.by - pz) < PORTAL_S + r;
        };
        // The lawn is laid square by square on the grid of the ground under it, so that it follows every fold.
        const lines = (a, b) => { const out = [a]; for (let q = Math.floor(a / 4) * 4 + 4; q < b; q += 4) if (q - a > 0.05 && b - q > 0.05) out.push(q); out.push(b); return out; };
        const xs = lines(x, x + w), zs = lines(y, y + h), g0 = green.mark();
        for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
            const u0 = xs[i], u1 = xs[i + 1], v0 = zs[j], v1 = zs[j + 1], c = LAWN[Math.floor(hash(Math.floor(u0 / 4), Math.floor(v0 / 4), 4) * LAWN.length)];
            if (cut((u0 + u1) / 2, (v0 + v1) / 2, 0)) continue;
            green.tri([u0, v0], [u0, v1], [u1, v0], 0.03, c); green.tri([u1, v0], [u0, v1], [u1, v1], 0.03, c);
        }
        green.drape(g0, meshZ);
        // Paths: a ring round the fountain, the pond or the hill, and a way in from every side.
        const p0 = paths.mark(), walks = [];
        const path = (pts, pw) => {
            for (let k = 0; k + 1 < pts.length; k++) {
                const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2));
                const nx = -(bz - az) / L * pw / 2, nz = (bx - ax) / L * pw / 2, P = (t, o) => [ax + (bx - ax) * t + nx * o, az + (bz - az) * t + nz * o];
                walks.push([ax, az, bx, bz]);
                for (let q = 0; q < n; q++) {
                    if (cut(...P(q / n, 0), 2)) continue;
                    for (const o of [-1, 0]) paths.flat([P(q / n, o), P((q + 1) / n, o), P((q + 1) / n, o + 1), P(q / n, o + 1)], 0.06, '#d9c391');
                }
            }
        };
        const gates = [[cx, y, 0, 1], [cx, y + h, 0, -1]];
        if (!(openSides & 1)) gates.push([x, cz, 1, 0]);
        if (!(openSides & 2)) gates.push([x + w, cz, -1, 0]);
        const rx = big ? w * 0.28 : 6, rz = big ? h * 0.28 : 6, ring = [];
        for (let k = 0; k <= 32; k++) { const a = k / 32 * Math.PI * 2; ring.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); }
        path(ring, 2.4);
        for (const [gx, gz, dx, dz] of gates) path([[gx, gz], [dx ? cx - dx * rx : gx, dz ? cz - dz * rz : gz]], 2.4);
        if (big && hill > 0) path([[cx - rx, cz], [cx, cz]], 2);
        paths.drape(p0, meshZ);
        const nearPath = (px, pz, d) => walks.some(([ax, az, bx, bz]) => {
            const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz || 1)));
            return Math.hypot(px - ax - vx * t, pz - az - vz * t) < d;
        });
        // Low hedge in short lengths, open at the gates.
        const t = 0.5, H = 0.7, hc = '#4f7d3c';
        const hedge = (x0, z0, x1, z1) => {
            const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3));
            for (let k = 0; k < n; k++) {
                const px = x0 + (x1 - x0) * (k + 0.5) / n, pz = z0 + (z1 - z0) * (k + 0.5) / n;
                if (gates.some(q => Math.hypot(q[0] - px, q[1] - pz) < 3) || cut(px, pz, 0)) continue;
                bld.box(px, landAt(px, pz) + H / 2 - 0.15, pz, L / n + 0.02, H + 0.3, t, hc, -Math.atan2(z1 - z0, x1 - x0));
            }
        };
        hedge(x, y + t / 2, x + w, y + t / 2); hedge(x, y + h - t / 2, x + w, y + h - t / 2);
        if (!(openSides & 1)) hedge(x + t / 2, y, x + t / 2, y + h);
        if (!(openSides & 2)) hedge(x + w - t / 2, y, x + w - t / 2, y + h);
        const pond = big && !hill, pr = pond ? Math.min(rx, rz) - 5 : 3.4;
        for (let i = 0, n = Math.min(110, Math.round(14 + Math.max(0, w * h - 2500) / 130)); i < n; i++) {
            const tx = x + (0.05 + 0.9 * hash(x, y, i, 1)) * w, tz = y + (0.05 + 0.9 * hash(x, y, i, 2)) * h;
            if (nearPath(tx, tz, 2.6) || Math.hypot(tx - cx, tz - cz) < pr + 2 || cut(tx, tz, 3)) continue;
            const gy = landAt(tx, tz), q = hash(tx, tz, 7);
            if (i % 4 === 0) palmTree(trees, tx, gy, tz, 6 + hash(tx, tz) * 4);
            else if (hill > 5 && q < 0.45) (q < 0.3 ? pineTree : cypressTree)(trees, tx, gy, tz);
            else if (q > 0.85) bush(trees, tx, gy + 0.4, tz, 0.9 + q * 0.5, '#5f8a44');
            else { const r = 2 + hash(tz, tx) * 1.4; broadTree(trees, tx, gy, tz, r * 1.05, r, LEAF_COLORS[Math.floor(hash(tx, tz, 2) * 3)], '#7a5a3a'); }
        }
        // Benches along the ring, looking inwards.
        for (let k = 2; k < 32; k += big ? 4 : 8) {
            const a = Math.atan2(ring[k][1] - cz, ring[k][0] - cx), ux = Math.cos(a), uz = Math.sin(a), bx = ring[k][0] + ux * 2, bz = ring[k][1] + uz * 2;
            if (cut(bx, bz, 2)) continue;
            const m = bld.mark(), gy = landAt(bx, bz);
            bld.box(bx, gy + 0.45, bz, 0.5, 0.08, 1.8, '#8a5f3c', -a); bld.box(bx + ux * 0.25, gy + 0.75, bz + uz * 0.25, 0.08, 0.5, 1.8, '#8a5f3c', -a);
            bld.box(bx, gy + 0.15, bz, 0.4, 0.55, 1.4, '#6f6a60', -a);
            bld.pin(m, bx, bz);
        }
        const gy = landAt(cx, cz);
        if (pond) {
            let top = gy;
            for (let k = 0; k < 16; k++) top = Math.max(top, landAt(cx + Math.cos(k * 0.3927) * pr, cz + Math.sin(k * 0.3927) * pr));
            bld.add(POND, scaled(cx, top - 1.6, cz, pr, 4, pr), '#d9c9a8');
            bld.add(POND_WATER, scaled(cx, top + 0.42, cz, pr - 0.7, 1, pr - 0.7), '#4b97ad');
            bld.add(FOUNTAIN, scaled(cx, top + 0.6, cz, 1, 1, 1), '#e9dcc0');
        } else if (hill > 5) {
            // A white pavilion with a green roof on top of the hill.
            const m = bld.mark();
            bld.box(cx, gy, cz, 6.4, 0.7, 6.4, '#e3d3b4');
            for (const u of [-2.4, 2.4]) for (const v of [-2.4, 2.4]) bld.box(cx + u, gy + 1.9, cz + v, 0.4, 3.2, 0.4, '#f4ece0');
            bld.box(cx, gy + 3.6, cz, 5.8, 0.35, 5.8, '#f4ece0');
            bld.add(PAVILION_ROOF, scaled(cx, gy + 4.7, cz, 1, 1, 1), '#2e7d5b');
            bld.pin(m, cx, cz);
        } else {
            bld.add(FOUNTAIN, scaled(cx, gy + 0.3, cz, 1, 1, 1), '#d9c9a8');
            bld.add(POOL, scaled(cx, gy + 0.6, cz, 1, 1, 1), '#3d9ad1');
        }
    }
    grownParks(R, bld, trees);
    if (bld.count) addMesh(bld.build(), material('parkSolid', () => cutaway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))), { cast: true, receive: true });
    if (green.count) addMesh(green.build(), material('parkLawn', lawnMat), { receive: true, layer: LAYER.green });
    if (paths.count) addMesh(paths.build(), material('parkPath', lawnMat), { receive: true, layer: LAYER.paint });
    if (trees.count) addMesh(trees.build(), treeMaterial(), { cast: true, receive: true });
}

/** The parks of a grown town: the ground is grass already (see groundColor); trees round the edge and in clumps, a fountain. */
function grownParks(R, bld, trees) {
    for (const pts of R.parks ?? []) {
        let cx = 0, cz = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
        for (let k = 0; k < pts.length; k += 2) { cx += pts[k]; cz += pts[k + 1]; x0 = Math.min(x0, pts[k]); z0 = Math.min(z0, pts[k + 1]); x1 = Math.max(x1, pts[k]); z1 = Math.max(z1, pts[k + 1]); }
        cx /= pts.length / 2; cz /= pts.length / 2;
        const area = (x1 - x0) * (z1 - z0), fountain = area > 900 && inPoly(pts, cx, cz);
        if (fountain) {
            const gy = landAt(cx, cz);
            bld.add(FOUNTAIN, new THREE.Matrix4().setPosition(cx, gy + 0.3, cz), '#d9c9a8');
            bld.add(POOL, new THREE.Matrix4().setPosition(cx, gy + 0.6, cz), '#3d9ad1');
        }
        for (let x = x0 + 3; x < x1; x += 7) for (let z = z0 + 3; z < z1; z += 7) {
            const px = x + (hash(x, z, 1) - 0.5) * 5, pz = z + (hash(z, x, 2) - 0.5) * 5, r = hash(px, pz, 3);
            if (r < 0.45 || !inPoly(pts, px, pz) || fountain && Math.hypot(px - cx, pz - cz) < 9) continue;
            const y = landAt(px, pz);
            if (r < 0.6) palmTree(trees, px, y, pz, 7 + hash(px) * 4);
            else if (r < 0.8) broadTree(trees, px, y, pz, 2.6 + hash(pz), 2.4 + hash(px, 1) * 1.2, LEAF_COLORS[Math.floor(hash(px, pz, 5) * LEAF_COLORS.length)]);
            else if (r < 0.9) cypressTree(trees, px, y, pz);
            else bush(trees, px, y + 0.5, pz, 1.1, '#5f8a45', true);
        }
    }
}

/** The lawns of a distant region: the terrain there is too coarse to show their outline. */
export function buildParksLod(R) {
    const green = new Builder();
    for (const [x, y, w, h, , kind] of R.buildings) {
        if (kind !== 1) continue;
        const nx = Math.ceil(w / 12), nz = Math.ceil(h / 12), X = i => x + w * i / nx, Z = j => y + h * j / nz;
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) green.flat([[X(i), Z(j)], [X(i + 1), Z(j)], [X(i + 1), Z(j + 1)], [X(i), Z(j + 1)]], 0.3, LAWN[0]);
    }
    if (!green.count) return;
    green.drape(0, landAt);
    addMesh(green.build(), material('parkLawn', lawnMat), { receive: true, layer: LAYER.green });
}
const lawnMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });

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
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12
    }), (m, night) => { m.opacity = 0.32 * Math.max(0, night - 0.25) / 0.75; m.visible = night > 0.25; });
}

/** Lamp heads: plain by day, glowing sodium-white by night. */
export function lampHeadMaterial() {
    return nightMaterial('lamp-heads', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: '#ffd9a0' }),
        (m, night) => { m.emissiveIntensity = night * 3.2; });
}

/** Adds a light pool centred at (x, z), radius r, laid on the ground. Cut into squares, so it follows a slope or a curve. */
export function addPool(pools, x, z, r, ground = groundAt) {
    const from = pools.mark(), n = 4, at = k => 2 * r * k / n - r;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x0 = x + at(i), x1 = x + at(i + 1), z0 = z + at(j), z1 = z + at(j + 1);
        pools.quad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1], [0, 1, 0], '#ffffff', [[i / n, j / n], [(i + 1) / n, j / n], [(i + 1) / n, (j + 1) / n], [i / n, (j + 1) / n]]);
    }
    pools.drape(from, (px, pz) => ground(px, pz) + 0.07);
}

/** Notes where a lamp of the region being built shines from (plan coordinates): see updateLampLights. */
export function noteLamp(x, y, z) {
    const [X, Z] = toWorld(x, z);
    (S.target.userData.lamps ??= []).push([X, y, Z]);
}

export function buildStreetFurniture(R) {
    const b = new Builder(), heads = new Builder(), pools = new Builder();
    /** A lamp standing at (x, z) on ground gy, with an arm over the road for each direction. */
    const lamp = (x, gy, z, h, arm, dirs, r, ground) => {
        const mb = b.mark(), mh = heads.mark(), thick = h / 6.6;
        b.add(POLE, new THREE.Matrix4().compose(new THREE.Vector3(x, gy, z), new THREE.Quaternion(), new THREE.Vector3(thick, h, thick)), '#3b3f45');
        for (const [dx, dz] of dirs) {
            const ang = -Math.atan2(dz, dx);
            b.box(x + dx * arm / 2, gy + h, z + dz * arm / 2, arm, 0.08, 0.08, '#3b3f45', ang);
            heads.box(x + dx * (arm - 0.1), gy + h - 0.08, z + dz * (arm - 0.1), 0.6, 0.14, 0.3, '#f4efe0', ang);
            addPool(pools, x + dx * (arm + 1.4), z + dz * (arm + 1.4), r, ground);
            noteLamp(x + dx * arm, gy + h - 0.4, z + dz * arm);
        }
        b.pin(mb, x, z); heads.pin(mh, x, z);
    };
    const homes = R.buildings.filter(q => q[5] === 3);
    for (const e of R.edges) {
        const { ax, ay, len, dx, dy, cw: cwS, half: rh } = e, rx = -dy, ry = dx;
        const sA = G.N.get(e.A)?.box ?? G.boxHalf, sB = G.N.get(e.B)?.box ?? G.boxHalf;
        if (isTunnel(e)) continue;
        const own = e.st === ST.none ? undefined : alongZ(e);      // on a bridge the light falls on the deck, not into the river
        if (e.zone === ZONE.city) {
            // In town every ~24 m, on alternating sides; double lamps on the boulevards' reservation.
            const room = len - sA - sB - 16, n = Math.max(1, Math.round(room / 24));
            for (let k = 0; k <= n; k++) {
                let s = sA + 8 + room * k / n;
                if (cwS >= 0 && Math.abs(s - cwS) < 4) s = cwS + (s < cwS ? -4 : 4);
                if (e.median > 0 && e.rail !== 2) {
                    lamp(ax + dx * s, edgeZ(e, s) + 0.18, ay + dy * s, 8, 1.8, [[rx, ry], [-rx, -ry]], own ? 8 : 13, own);
                    continue;
                }
                const side = k % 2 ? -1 : 1, off = side * (rh + 0.6);
                // A parked car may overhang the kerb: step along to the gap beside it.
                const t = [0, 1.5, -1.5, 3, -3].find(d => !nearParked(R, ax + dx * (s + d) + rx * off, ay + dy * (s + d) + ry * off, 1.5));
                const at = s + (t ?? 0), o = t === undefined ? side * (rh + 1.4) : off;
                const x = ax + dx * at + rx * o, z = ay + dy * at + ry * o;
                lamp(x, own ? edgeZ(e, at) : groundAt(x, z), z, 6, 1.4, [[-rx * side, -ry * side]], own ? 5 : 12, own);
            }
        } else if (e.zone === ZONE.rural && homes.length && e.n0 < 0) {
            // Out of town only where people live: along the road through a village.
            for (let s = sA + 12; s < len - sB - 8; s += 30) {
                const x = ax + dx * s + rx * (rh + 1.3), z = ay + dy * s + ry * (rh + 1.3);
                if (!homes.some(q => Math.hypot(q[0] + q[2] / 2 - x, q[1] + q[3] / 2 - z) < 34) || homes.some(q => x > q[0] - 1 && x < q[0] + q[2] + 1 && z > q[1] - 1 && z < q[1] + q[3] + 1)) continue;
                lamp(x, groundAt(x, z), z, 6, 1.4, [[-rx, -ry]], 12);
            }
        }
    }
    // Every roundabout is lit, between its arms.
    for (const n of R.nodes) {
        if (!n.ring) continue;
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const c = Math.SQRT1_2, x = n.x + sx * c * (n.rOut + 1.6), z = n.y + sz * c * (n.rOut + 1.6);
            lamp(x, groundAt(x, z), z, 7.5, 2, [[-sx * c, -sz * c]], 13);
        }
    }
    if (b.count) addMesh(b.build(), material('lamps', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 })), { cast: true });
    if (heads.count) addMesh(heads.build(), lampHeadMaterial());
    if (pools.count) addMesh(pools.build(), lightPoolMaterial(), { layer: LAYER.text });
}

/**
 * The lamps around the driver really light walls, cars and people; further away their pools on the road have to do.
 * A lamp fades in as it comes nearer than the first one left out, so none of them ever pops on.
 */
const LAMP_LIGHTS = 5;
export function updateLampLights(x, z) {
    const night = NIGHT.value, on = night > 0.25;
    if (!S.lampLights) {
        if (!on) return;
        S.lampLights = Array.from({ length: LAMP_LIGHTS }, () => new THREE.SpotLight('#ffcf98', 0, 26, 1.12, 1, 1.4));
        for (const l of S.lampLights) S.scene.add(l, l.target);
    }
    for (const l of S.lampLights) l.visible = on;
    if (!on) return;
    const near = [];   // [distance, lamp], nearest first, one more than there are lights
    for (const reg of S.regions.values())
        for (const p of reg.group.userData.lamps ?? []) {
            const d = Math.hypot(p[0] - x, p[2] - z);
            if (d > 70 || near.length > LAMP_LIGHTS && d >= near[LAMP_LIGHTS][0]) continue;
            let k = near.length;
            while (k > 0 && near[k - 1][0] > d) k--;
            near.splice(k, 0, [d, p]);
            near.length = Math.min(near.length, LAMP_LIGHTS + 1);
        }
    const edge = near[LAMP_LIGHTS]?.[0] ?? 70;
    S.lampLights.forEach((l, k) => {
        const q = near[k];
        l.intensity = q ? 7 * (night - 0.25) / 0.75 * Math.min(1, (1 - q[0] / edge) * 3) : 0;
        if (q) { l.position.set(...q[1]); l.target.position.set(q[1][0], q[1][1] - 5, q[1][2]); }
    });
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
        const gy = groundAt(s.x, s.y, Math.abs(Math.cos(s.r)) > 0.5);
        poles.add(SIGN_POLE, new THREE.Matrix4().compose(new THREE.Vector3(s.x, gy - 0.3, s.y), new THREE.Quaternion(), new THREE.Vector3(1, 2.6 + big / 2, 1)), '#8d939a');
        const cellUv = A.index.get(s.c);
        if (!cellUv) continue;
        const f0 = front.mark(), b0 = back.mark();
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
        front.pin(f0, s.x, s.y); back.pin(b0, s.x, s.y);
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
        im.userData.pins = lights.flatMap(L => [L.at, L.at, L.at]);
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
    const H = 2.6, gy = groundAt(s.x, s.y, Math.abs(Math.cos(s.r)) > 0.5), m0 = bodies.mark();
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
    bodies.pin(m0, s.x, s.y);
    return { node: s.n, at: [s.x, s.y], horizontal: Math.abs(Math.cos(s.r)) > 0.5, lamps };
}

/** The bicycle painted in cycle lanes, seen from the driver's seat (the top of the picture is the far end). */
function drawBike(g) {
    g.strokeStyle = '#f2f2ee'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
    // Lying on the road and read along it: the wheels one behind the other.
    const wheel = (y) => { g.beginPath(); g.ellipse(64, y, 30, 24, 0, 0, Math.PI * 2); g.stroke(); };
    wheel(120); wheel(40);
    g.beginPath();
    g.moveTo(64, 120); g.lineTo(64, 80); g.lineTo(64, 40);   // frame
    g.moveTo(64, 80); g.lineTo(40, 64);                       // seat tube
    g.moveTo(30, 60); g.lineTo(50, 60);                       // saddle
    g.moveTo(64, 40); g.lineTo(70, 22); g.moveTo(54, 22); g.lineTo(86, 22);   // fork and handlebar
    g.stroke();
}
