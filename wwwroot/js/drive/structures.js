// What carries a road where the ground does not, and what it crosses: rivers with their quays, arched bridges, the raised
// expressway, country roads passing over the motorway, and tunnels (City.Shape.cs lays them out). The land under and over
// them is shaped in terrain.js. Built near and far from the same pieces, with the trimmings left out far away.

import { THREE, Builder, hash, addMesh, material, nightMaterial, canvasTexture, PALETTE } from './core.js';
import { G, ZONE, ST, FEATURE, PORTAL_S, WATER_Z, OVER, cellInfo, edgeAt, edgeZ, nodeAt, isTunnel, isUp } from './worlddata.js';
import { landAt } from './terrain.js';
import { palmTree, treeMaterial } from './plants.js';

const CONCRETE = '#c3beb2', CONCRETE_DARK = '#a39e93', SOFFIT = '#8d897f', STONE = '#d3bd94', STONE_LIGHT = '#e2cfa8', STONE_DARK = '#b39c74', IRON = '#3d5a52';
const QUAY = 15.2;          // the quay wall, metres from the middle of the street on the quay
const SLAB = 1.1;           // thickness of a deck
const CLEAR = 5.3;          // height of a tunnel

/** Places and directions along an edge. */
const frameOf = e => ({
    at: (s, l, y) => [e.ax + e.dx * s + e.rx * l, y, e.ay + e.dy * s + e.ry * l],
    side: k => [e.rx * k, 0, e.ry * k], along: k => [e.dx * k, 0, e.dy * k], yaw: -Math.atan2(e.dy, e.dx)
});
const steps = (a, b, d) => { const n = Math.max(1, Math.ceil((b - a) / d)); return Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n); };

export function buildStructures(R, lod) {
    const solid = new Builder(), metal = new Builder(), water = new Builder(), lights = new Builder(), lining = new Builder(), trees = new Builder();
    for (const e of R.edges) {
        if (e.st === ST.bridge) bridge(solid, metal, e, lod);
        else if (e.st === ST.viaduct) viaduct(solid, e, lod);
        else if (isTunnel(e)) tunnel(solid, lining, lights, e, lod);
    }
    for (const n of R.nodes) if (n.cross && n.zv > n.zh) overpass(solid, metal, n, lod);
    for (let cj = R.j0; cj < R.j0 + G.RS; cj++)
        for (let ci = R.i0; ci < R.i0 + G.RS; ci++)
            if (cellInfo(ci, cj)?.f === FEATURE.river) river(solid, water, trees, ci, cj, lod);
    const add = (b, key, make, opts) => { if (b.count) addMesh(b.build(), material(key, make), opts); };
    add(solid, 'concrete', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), { cast: !lod, receive: true });
    add(metal, 'metal', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 }), { cast: !lod, receive: true });
    add(lining, 'lining', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, emissive: '#fff1d8', emissiveIntensity: 0.1 }), { cast: true, receive: true });
    add(lights, 'tunnelLights', () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), {});
    if (trees.count) addMesh(trees.build(), treeMaterial(), { cast: !lod, receive: true });
    if (water.count) addMesh(water.build(), waterMaterial(), { receive: true });
}

// ---------------------------------------------------------------- river

function waterMaterial() {
    return nightMaterial('water', () => new THREE.MeshStandardMaterial({
        color: '#3f7d86', roughness: 0.16, metalness: 0.1, normalScale: new THREE.Vector2(0.5, 0.5),
        normalMap: canvasTexture(256, 256, (g, w, h) => {
            // Ripples: a few waves of whole periods, so the texture repeats without a seam.
            const im = g.createImageData(w, h), W = [[3, 1, 1], [-2, 5, 0.8], [7, -3, 0.45], [5, 9, 0.35], [-11, 6, 0.22], [13, 12, 0.16]];
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                let dx = 0, dy = 0;
                W.forEach(([a, b, k], q) => { const c = Math.cos((a * x / w + b * y / h) * 2 * Math.PI + q * 1.7) * k; dx += c * a; dy += c * b; });
                const i = (y * w + x) * 4;
                im.data[i] = 128 + dx * 5; im.data[i + 1] = 128 + dy * 5; im.data[i + 2] = 235; im.data[i + 3] = 255;
            }
            g.putImageData(im, 0, 0);
        }, { repeat: true, srgb: false })
    }), (m, night) => { m.color.set('#3f7d86').lerp(new THREE.Color('#101c26'), night * 0.85); });
}

/** One block of a river: the water, and in town the quays (a walk, a wall and a parapet on either side). */
function river(b, water, trees, ci, cj, lod) {
    const B = G.block, x0 = ci * B, y0 = cj * B, town = cellInfo(ci, cj).u >= 2, u = 24;
    const wx0 = x0 + 13, wx1 = x0 + B - 13;
    for (let k = 0; k < 4; k++) {
        const z0 = y0 + B * k / 4, z1 = y0 + B * (k + 1) / 4;
        water.quad([wx0, WATER_Z, z0], [wx1, WATER_Z, z0], [wx1, WATER_Z, z1], [wx0, WATER_Z, z1], [0, 1, 0], '#ffffff',
            [[wx0 / u, z0 / u], [wx1 / u, z0 / u], [wx1 / u, z1 / u], [wx0 / u, z1 / u]]);
    }
    if (!town) return;
    const bridgeHalf = j => { const e = edgeAt(ci, j, 0); return e ? e.half + e.shoulder : 0; };
    const b0 = bridgeHalf(cj), b1 = bridgeHalf(cj + 1), mid = y0 + (b0 + B - b1) / 2, long = B - b0 - b1;
    for (const side of [1, -1]) {
        const X = d => side > 0 ? x0 + d : x0 + B - d, top = nodeAt(side > 0 ? ci : ci + 1, cj)?.z ?? 7;
        b.quad([X(11.6), top - 0.03, y0], [X(QUAY), top - 0.03, y0], [X(QUAY), top - 0.03, y0 + B], [X(11.6), top - 0.03, y0 + B], [0, 1, 0], PALETTE.pave);
        b.quad([X(QUAY), top - 0.03, y0], [X(QUAY), top - 0.03, y0 + B], [X(QUAY), -1, y0 + B], [X(QUAY), -1, y0], [side, 0, 0], STONE_DARK);
        // A band of damp stone above the water; the parapet, open where a bridge comes in.
        b.box(X(QUAY), WATER_Z + 0.3, y0 + B / 2, 0.12, 0.9, B, '#7f7358');
        b.box(X(QUAY), top - 0.28, y0 + B / 2, 0.5, 0.3, B, STONE);
        b.box(X(QUAY - 0.25), top + 0.4, mid, 0.42, 0.85, long, STONE);
        b.box(X(QUAY - 0.25), top + 0.87, mid, 0.56, 0.12, long, STONE_LIGHT);
        // Where the quay ends the wall turns back into the bank.
        for (const [dj, yy] of [[-1, y0], [1, y0 + B]]) if ((cellInfo(ci, cj + dj)?.u ?? 0) < 2) b.box(X(13.4), top - 3.4, yy, 4, 8.6, 0.8, STONE_DARK);
        if (lod) continue;
        for (let s = b0 + 8; s < B - b1 - 5; s += 9) palmTree(trees, X(12.7), top, y0 + s, 6 + hash(ci, cj, s) * 3);
        if (hash(ci, cj, side + 5) < 0.5) boat(b, X(QUAY + 2.2), y0 + 14 + 40 * hash(cj, ci, side), hash(ci, cj, 3) * 0.3);
    }
}

/** A blue wooden fishing boat, as in every Moroccan port. */
function boat(b, x, y, turn) {
    const L = 3, W = 0.95, H = 0.75, c = Math.cos(turn), s = Math.sin(turn), y0 = WATER_Z - 0.2, m = b.mark();
    const P = (u, v, h) => [x + v * c - u * s, y0 + h, y + u * c + v * s];
    const rim = [[-L, 0.75], [-L * 0.3, 1], [L * 0.45, 0.85], [L, 0]], up = u => H + (u > 0 ? 0.25 * u / L : 0);
    for (const k of [1, -1]) for (let q = 0; q + 1 < rim.length; q++) {
        const [u0, w0] = rim[q], [u1, w1] = rim[q + 1], a = w0 * W * k, d = w1 * W * k, n = [c * k, 0.2, s * k];
        b.quad(P(u0, a * 0.7, 0), P(u1, d * 0.7, 0), P(u1, d, up(u1)), P(u0, a, up(u0)), n, '#2c6fb0');
        b.quad(P(u0, a * 1.03, up(u0) - 0.1), P(u1, d * 1.03, up(u1) - 0.1), P(u1, d * 1.03, up(u1) + 0.05), P(u0, a * 1.03, up(u0) + 0.05), n, '#f1ede2');
        b.quad(P(u0, 0, 0.35), P(u1, 0, 0.35), P(u1, d * 0.9, 0.35), P(u0, a * 0.9, 0.35), [0, 1, 0], '#8b6a45');
    }
    b.quad(P(-L, -0.5 * W, 0), P(-L, 0.5 * W, 0), P(-L, 0.75 * W, H), P(-L, -0.75 * W, H), [s, 0, -c], '#2c6fb0');
    b.box(...P(-0.8, 0, 0.55), 1.4, 0.08, 0.35, '#c9a36b', -turn);
    b.pin(m, x, y);
}

// ---------------------------------------------------------------- bridges

/** A bridge on three arches, with stone posts and iron railings. */
function bridge(b, metal, e, lod) {
    const { at, side, along, yaw } = frameOf(e), W = e.half + e.shoulder, s0 = QUAY - 0.6, s1 = e.len - s0;
    const Z = s => edgeZ(e, s), span = (s1 - s0) / 3, n = lod ? 4 : 8, town = e.zone === ZONE.city, s11 = e.len - 11.5;
    if (e.shoulder > 0) for (const k of [1, -1])
        b.quad(at(11.5, k * e.half, Z(0) - 0.04), at(s11, k * e.half, Z(0) - 0.04), at(s11, k * W, Z(0) - 0.04), at(11.5, k * W, Z(0) - 0.04), [0, 1, 0], town ? PALETTE.pave : PALETTE.sand);
    const spring = WATER_Z + 0.9;
    for (let a = 0; a < 3; a++) {
        const c = s0 + span * (a + 0.5), r = span / 2 - 0.9, crown = Z(c) - SLAB;
        const soffit = s => { const t = Math.min(1, Math.abs(s - c) / r); return spring + (crown - spring) * Math.sqrt(1 - t * t); };
        const ss = [c - span / 2, ...Array.from({ length: n + 1 }, (_, k) => c - r * Math.cos(Math.PI * k / n)), c + span / 2];
        for (let k = 0; k + 1 < ss.length; k++) {
            const p = ss[k], q = ss[k + 1], pier = k === 0 || k === ss.length - 2, zp = pier ? -1 : soffit(p), zq = pier ? -1 : soffit(q);
            for (const f of [1, -1]) {
                b.quad(at(p, f * W, zp), at(q, f * W, zq), at(q, f * W, Z(q) - 0.02), at(p, f * W, Z(p) - 0.02), side(f), STONE);
                const o = f * (W + 0.06);
                if (!pier && !lod) b.quad(at(p, o, zp), at(q, o, zq), at(q, o, zq + 0.45), at(p, o, zp + 0.45), side(f), STONE_LIGHT);
            }
            if (!pier) b.quad(at(p, -W, zp), at(q, -W, zq), at(q, W, zq), at(p, W, zp), [0, -1, 0], STONE_DARK);
        }
        // The faces of the piers under the springing of the arches, and cutwaters.
        for (const f of [1, -1]) { const s = c + f * r; b.quad(at(s, -W, -1), at(s, W, -1), at(s, W, spring), at(s, -W, spring), along(-f), STONE_DARK); }
        if (a) for (const f of [1, -1]) for (const k of [1, -1]) {
            const s = c - span / 2, tip = f * (W + 1.5), t = s + 0.9 * k;
            b.quad(at(t, f * W, -1), at(s, tip, -1), at(s, tip, spring + 1), at(t, f * W, spring + 1), along(k), STONE);
        }
    }
    for (const f of [1, -1]) {
        const l = f * (W - 0.2), p0 = 12, p1 = e.len - 12, m = e.len / 2, z = Z(m);
        b.box(...at(m, l, z + (lod ? 0.45 : 0.15)), p1 - p0, lod ? 1.0 : 0.4, 0.4, STONE, yaw);
        if (lod) continue;
        for (const s of steps(p0, p1, 6)) { b.box(...at(s, l, z + 0.5), 0.55, 1.2, 0.5, STONE, yaw); b.box(...at(s, l, z + 1.13), 0.7, 0.12, 0.64, STONE_LIGHT, yaw); }
        for (const h of [0.6, 0.95]) metal.box(...at(m, l, z + h), p1 - p0, 0.07, 0.07, IRON, yaw);
        for (const s of steps(p0, p1, 1)) metal.box(...at(s, l, z + 0.64), 0.04, 0.66, 0.04, IRON, yaw);
    }
}

// ---------------------------------------------------------------- the raised expressway

function viaduct(b, e, lod) {
    const { at, side, along, yaw } = frameOf(e), W = e.half + 0.45, A = G.N.get(e.A), E = G.N.get(e.B), Z = s => edgeZ(e, s);
    // From junction to junction; where it goes on, right to the node.
    const open = n => n && (n.cross || isUp(n)), s0 = open(A) ? 0 : A?.box ?? 0, s1 = e.len - (open(E) ? 0 : E?.box ?? 0);
    const ground = s => Math.min(...[W, 0, -W].map(l => { const [x, , y] = at(s, l, 0); return landAt(x, y); }));
    const ss = steps(s0, s1, lod ? 12 : 6), g = ss.map(ground), low = ss.map((s, k) => Z(s) - SLAB - g[k] < 1.7);
    const walled = k => k >= 0 && k + 1 < ss.length && (low[k] || low[k + 1]);
    for (let k = 0; k + 1 < ss.length; k++) {
        const p = ss[k], q = ss[k + 1], zp = Z(p), zq = Z(q);
        b.quad(at(p, -W, zp - SLAB), at(q, -W, zq - SLAB), at(q, W, zq - SLAB), at(p, W, zp - SLAB), [0, -1, 0], SOFFIT);
        for (const f of [1, -1]) {
            const face = (l0, h0, l1, h1, n, c) => b.quad(at(p, f * l0, zp + h0), at(q, f * l0, zq + h0), at(q, f * l1, zq + h1), at(p, f * l1, zp + h1), n, c);
            face(W, -SLAB, W, 0.95, side(f), CONCRETE);
            face(W, 0.95, e.half + 0.12, 0.95, [0, 1, 0], '#d4cfc3');
            face(e.half + 0.12, 0.95, e.half - 0.12, 0, side(-f), CONCRETE);
            if (!lod) {
                face(W + 0.05, -0.25, W + 0.05, 0.1, side(f), '#2f6f73');       // a coloured band along the edge of the deck
                face(0.32, 0, 0.12, 0.85, side(f), '#cfcac0');                  // the barrier between the two directions
            }
            // The ramps run on a wall, as far as a pier would be no more than a stump.
            if (walled(k)) b.quad(at(p, f * (W - 0.02), g[k] - 1), at(q, f * (W - 0.02), g[k + 1] - 1), at(q, f * (W - 0.02), zq - SLAB), at(p, f * (W - 0.02), zp - SLAB), side(f), CONCRETE_DARK);
        }
        if (!lod) b.quad(at(p, -0.12, zp + 0.85), at(q, -0.12, zq + 0.85), at(q, 0.12, zq + 0.85), at(p, 0.12, zp + 0.85), [0, 1, 0], '#d8d3c8');
        // Where the wall ends.
        if (walled(k)) for (const [v, go, n] of [[k, k > 0 && !walled(k - 1), -1], [k + 1, k + 2 < ss.length && !walled(k + 1), 1]])
            if (go) b.quad(at(ss[v], -W, g[v] - 1), at(ss[v], W, g[v] - 1), at(ss[v], W, Z(ss[v]) - SLAB), at(ss[v], -W, Z(ss[v]) - SLAB), along(n), CONCRETE_DARK);
    }
    for (const s of [15, 36, 57]) {
        const gz = ground(s), top = Z(s) - SLAB;
        if (top - gz < 1.7) continue;
        // Two columns under a cross beam.
        b.box(...at(s, 0, top - 0.45), 1.5, 0.9, 2 * W - 2.4, CONCRETE_DARK, yaw);
        for (const l of [-4.6, 4.6]) { b.box(...at(s, l, (gz - 1 + top) / 2), 1.2, top - gz + 1, 1.5, CONCRETE, yaw); if (!lod) b.box(...at(s, l, gz + 0.2), 1.8, 0.7, 2.1, CONCRETE_DARK, yaw); }
    }
}

// ---------------------------------------------------------------- a country road over the motorway

function overpass(b, metal, n, lod) {
    const before = edgeAt(n.i, n.j - 1, 1), after = edgeAt(n.i, n.j, 1), e = after ?? before;
    if (!e) return;
    const W = e.half + e.shoulder + 0.5, z = n.zv, low = n.zh, L = OVER + 1;
    const box = (s, l, y, ss, sy, sl, c) => b.box(n.x + l, y, n.y + s, sl, sy, ss, c);
    box(0, 0, z - 0.06 - SLAB / 2, 2 * L, SLAB, 2 * W, SOFFIT);
    for (const f of [1, -1]) {
        box(0, f * W, z - SLAB / 2 + 0.2, 2 * L, SLAB + 0.5, 0.3, CONCRETE);
        // Abutments behind the verges of the motorway, with wings that hold the bank.
        box(f * (OVER - 1.5), 0, (low - 1.5 + z - SLAB) / 2, 5, z - SLAB - low + 1.5, 2 * W - 0.4, CONCRETE_DARK);
        for (const k of [1, -1]) box(f * (OVER + 1.5), k * (W - 0.2), (low - 1.5 + z) / 2 - 0.2, 9, z - low + 1.1, 0.5, CONCRETE_DARK);
        if (lod) continue;
        // Rails, on over the ends of the bank.
        const l = n.x + f * (e.half + e.shoulder + 0.25);
        for (const [q, k] of [[before, -1], [after, 1]]) {
            if (!q) continue;
            const Z = s => edgeZ(q, k > 0 ? s : q.len - s);
            for (let s = 0; s < 30; s += 6) {
                const y0 = n.y + k * s, y1 = n.y + k * (s + 6), z0 = Z(s), z1 = Z(s + 6);
                for (const h of [0.45, 0.85]) for (const g of [1, -1]) metal.quad([l, z0 + h, y0], [l, z1 + h, y1], [l, z1 + h + 0.22, y1], [l, z0 + h + 0.22, y0], [g, 0, 0], g > 0 ? '#c3c8cd' : '#9aa0a6');
                for (const v of [s, s + 3]) metal.box(l, Z(v) + 0.5, n.y + k * v, 0.12, 1.1, 0.12, '#8c9197');
            }
        }
    }
    // Slim columns in the middle of the motorway.
    box(0, 0, (low - 1 + z - SLAB) / 2, 0.7, z - SLAB - low + 1, 0.7, CONCRETE);
    box(0, 0, z - SLAB - 0.3, 2 * W - 1.5, 0.6, 1.0, CONCRETE_DARK);
}

// ---------------------------------------------------------------- tunnels

function tunnel(b, lining, lights, e, lod) {
    const { at, side, yaw } = frameOf(e), atA = e.st === ST.tunnelA, W = e.half + 0.5;
    const S = u => atA ? u : e.len - u, Z = u => edgeZ(e, S(u));      // u: distance from the node outside
    const U0 = PORTAL_S - 4, HALF = 12.6;
    // The head wall: a block of concrete across the cutting, as high as the hill behind it.
    let top = Z(U0) + CLEAR + 1.4;
    for (let l = -12; l <= 12; l += 4) for (const u of [U0, PORTAL_S]) { const [x, , y] = at(S(u), l, 0); top = Math.max(top, landAt(x, y) + 0.5); }
    const m = S((U0 + PORTAL_S) / 2), zf = Z(U0), foot = Math.min(zf, Z(PORTAL_S)) - 1.5, deep = 4.5, roof = zf + CLEAR, wall = '#c9b48f', frame = '#efe6d2';
    for (const f of [1, -1]) b.box(...at(m, f * (W + HALF) / 2, (foot + top) / 2), deep, top - foot, HALF - W, wall, yaw);
    b.box(...at(m, 0, (roof + top) / 2), deep, top - roof, 2 * W, wall, yaw);
    b.box(...at(m, 0, top + 0.2), deep + 0.5, 0.4, 2 * HALF + 0.5, STONE_LIGHT, yaw);
    // A frame of pale stone round the mouth, and black and yellow on its edge.
    const face = S(U0 - 0.3);
    b.box(...at(face, 0, roof + 0.35), 0.3, 0.7, 2 * W + 1.4, frame, yaw);
    for (const f of [1, -1]) b.box(...at(face, f * (W + 0.35), (zf + roof) / 2), 0.3, CLEAR, 0.7, frame, yaw);
    if (lod) { b.box(...at(S(U0 + 1), 0, zf + CLEAR / 2), 0.4, CLEAR, 2 * W, '#26241f', yaw); return; }
    for (const f of [1, -1]) for (let k = 0; k < 6; k++) b.box(...at(S(U0 - 0.46), f * (W + 0.12), zf + 0.25 + k * 0.4), 0.06, 0.4, 0.24, k % 2 ? '#2a2a2a' : '#f0c330', yaw);
    // Inside: tiled walls with a dark foot, a flat ceiling, two rows of lamps, and a raised kerb on either side.
    for (let u = U0 + 0.2; u < e.len - 0.01; u += 6) {
        const v = Math.min(u + 6, e.len), p = S(u), q = S(v), zp = Z(u), zq = Z(v);
        lining.quad(at(p, -W, zp + CLEAR), at(q, -W, zq + CLEAR), at(q, W, zq + CLEAR), at(p, W, zp + CLEAR), [0, -1, 0], '#77736b');
        for (const f of [1, -1]) {
            const band = (h0, h1, c, l = W) => lining.quad(at(p, f * l, zp + h0), at(q, f * l, zq + h0), at(q, f * l, zq + h1), at(p, f * l, zp + h1), side(-f), c);
            band(-0.5, 1, '#8f8a7e'); band(1, 1.25, '#c8742f'); band(1.25, 3.4, '#ece5d3'); band(3.4, CLEAR, '#a8a296');
            lining.quad(at(p, f * e.half, zp + 0.16), at(q, f * e.half, zq + 0.16), at(q, f * W, zq + 0.16), at(p, f * W, zp + 0.16), [0, 1, 0], PALETTE.kerb);
            band(-0.1, 0.16, PALETTE.kerb, e.half);
            // More lamps near the mouth, where the eye comes in from the daylight.
            for (const t of u < PORTAL_S + 14 ? [0.2, 0.7] : [0.4]) lights.box(...at(p + (q - p) * t, f * 3.6, zp + (zq - zp) * t + CLEAR - 0.1), 1.5, 0.12, 0.4, '#fff3d6', yaw);
        }
    }
}
