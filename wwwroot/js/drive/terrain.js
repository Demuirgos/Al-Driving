// The land the roads run over, one region at a time: a heightfield tile (paved where a town stands,
// fields, mountain and motorway verges elsewhere), every road with its real width and slope
// (roundabouts, bends, single-lane passages, motorway lanes), markings and safety barriers out of
// town, and what grows and stands in the fields.
//
// Heights mirror the simulation (City.EdgeZ / City.HeightAt), so cars, signs and the camera sit
// on the same road surface that the .NET side drives on. Tiles far from the driver are built
// coarse (LOD): a 16 m grid, the asphalt alone.

import { THREE, S, Builder, hash, shade, addMesh, material, facet, trs, LAYER, PALETTE } from './core.js';
import { toPlan } from './warp.js';
import { palmTree, oliveTree, pineTree, eucalyptusTree, cypressTree, plantFar, bush, pricklyPear, tuft, treeMaterial } from './plants.js';
import { house, houseKit, addHouses, ruralStyle, turnOf, turned } from './buildings.js';
import {
    G, ZONE, ST, FEATURE, PORTAL_S, cellInfo, cellZone, urbanAt, placeAt, WARD, incident, edgeAt, edgeZ, halfAt, hasNarrow, baseZ, roadInfo, surfaceInfo, runsThrough, isTunnel, approachControl, gridOutline,
    TOLL, tollHalfAt
} from './worlddata.js';

export { ZONE, roadInfo, edgeZ, halfAt };

const CORNER_CUT = 6;       // City.CornerCut: gravel at the corners of country junctions
const BEND_R = 11;          // City.BendRadius
const bendR = n => n.br || BEND_R;   // a bend of a grown town has its own

/** The drawn carriageway narrows over two metres into a single-lane section. */
function visHalf(e, s) {
    if (e.toll >= 0) return tollHalfAt(e, s);
    if (!hasNarrow(e) || e.works) return e.half;
    if (s >= e.n0 && s <= e.n1) return G.narrowHalf;
    const d = s < e.n0 ? e.n0 - s : s - e.n1;
    return d >= 2 ? e.half : G.narrowHalf + (e.half - G.narrowHalf) * d / 2;
}

// ---------------------------------------------------------------- noise

function h2(i, j) {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(G.seed + 7, 982451653)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
const fbm = (x, y) => vnoise(x / 95, y / 95) * 0.58 + vnoise(x / 38, y / 38) * 0.29 + vnoise(x / 14, y / 14) * 0.13;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

const AMP = [0, 7.5, 24, 3.5];
const cellAmp = (ci, cj) => {
    const c = cellInfo(ci, cj);
    if (!c) return AMP[ZONE.rural];
    if (c.f === FEATURE.river) return 1.2;
    return c.u > 0 ? 0 : AMP[c.z] ?? 0;
};
const cellTown = (ci, cj) => (cellInfo(ci, cj)?.u ?? 0) >= 2 ? 1 : 0;

/** Bilinear blend of a per-block value between block centres, so things fade in rather than step. */
function blendCells(x, y, f) {
    const fx = x / G.block - 0.5, fy = y / G.block - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    return (f(i, j) * (1 - tx) + f(i + 1, j) * tx) * (1 - ty) + (f(i, j + 1) * (1 - tx) + f(i + 1, j + 1) * tx) * ty;
}

function naturalZ(x, y) {
    // Steep ground (the flank of a range) gets ridges and gullies instead of a smooth ramp.
    const gx = baseZ(x + 6, y) - baseZ(x - 6, y), gy = baseZ(x, y + 6) - baseZ(x, y - 6);
    const steep = Math.min(1.4, Math.hypot(gx, gy) / 12);
    const ridge = (1 - Math.abs(vnoise(x / 34 + 3, y / 34 - 5))) * 2 - 1;
    return baseZ(x, y) + blendCells(x, y, cellAmp) * fbm(x, y) + steep * 16 * ridge;
}

/**
 * Ground height off the road: in a town the pavement follows the streets and settles to the block's
 * own level between them; elsewhere the natural land, with the road benches cut in.
 */
function terrainZ(x, y, r) {
    const town = smooth((blendCells(x, y, cellTown) - 0.2) / 0.6);
    let townZ = 0, landZ = 0;
    if (town > 0) townZ = r.z - 0.06 + (baseZ(x, y) - r.z) * smooth(r.d / 12);
    if (town < 1) {
        const natural = naturalZ(x, y);
        if (r.d > 60) landZ = natural;
        else {
            const w = cellZone(x, y) === ZONE.mountain ? 10 : 18;
            landZ = r.z - 0.1 + (natural - (r.z - 0.1)) * smooth(r.d / w);
        }
    }
    return shaped(x, y, r, landZ + (townZ - landZ) * town, town);
}

const BED = -0.8;           // of a river; its water stands at WATER_Z
/** What a river, a hill park, a tunnel's cutting and a low viaduct make of the land. */
function shaped(x, y, r, z, town) {
    const B = G.block, ci = Math.floor(x / B), c = cellInfo(ci, Math.floor(y / B));
    if (c?.f === FEATURE.river) {
        // Quay walls in town, long green banks outside.
        const d = Math.min(x - ci * B, (ci + 1) * B - x), wide = 4 + 13 * (1 - town) * (1 + 0.25 * vnoise(x / 60, y / 23));
        return z + (BED - z) * smooth((d - 12) / wide);
    }
    if (c?.f === FEATURE.park) {
        if (c.hill > 0) z += smooth(r.d / 29) * (c.hill + Math.min(1, c.hill / 9) * 1.4 * vnoise(x / 19, y / 19));
        const e = edgeAt(Math.round(x / B), Math.floor(y / B), 1);
        if (e && isTunnel(e)) {
            const s = e.st === ST.tunnelA ? y - e.ay : e.by - y, over = Math.abs(x - e.ax) - e.half;
            if (s < PORTAL_S && over <= 0) return z;
            z = Math.min(z, edgeZ(e, y - e.ay) + 7.4 * smooth((s - 10) / 18) + 0.35 * Math.max(0, s - PORTAL_S) + 0.6 * Math.max(0, over));
        }
        return z;
    }
    // Never through the deck of the expressway, where that is still low.
    const e = edgeAt(Math.floor(x / B), Math.round(y / B), 0);
    if (e?.st === ST.viaduct) z = Math.min(z, edgeZ(e, x - e.ax) - 0.3 + 0.5 * Math.max(0, Math.abs(y - e.ay) - e.half - 1));
    return z;
}

/**
 * Height of whatever is underfoot at (x, y): the road (or pavement) where there is one, the land elsewhere.
 * Where two roads cross at different heights: the one along x (alongX true) or y (false), else the lower one.
 */
export function groundAt(x, y, alongX) {
    if (!G.N.size) return 0;
    const r = surfaceInfo(x, y, alongX);
    return r.d <= 0 ? r.z : landAt(x, y);
}

/** Height of the land itself: under the bridges, over the tunnels. */
export function landAt(x, y) {
    const r = roadInfo(x, y);
    return r.d <= 0 ? r.z : terrainZ(x, y, r);
}

const STEP = 4;             // grid of a near tile, metres
/** Height of the ground as it is drawn in town: straight between the points of the grid. What is laid flat on a slope uses this. */
export function meshZ(x, y) {
    const i = Math.floor(x / STEP), j = Math.floor(y / STEP), u = x / STEP - i, v = y / STEP - j;
    const b = gridZ(i + 1, j), d = gridZ(i, j + 1);
    if (u + v <= 1) { const a = gridZ(i, j); return a + (b - a) * u + (d - a) * v; }
    const q = gridZ(i + 1, j + 1);
    return q + (d - q) * (1 - u) + (b - q) * (1 - v);
}
const gridCache = new Map();
function gridZ(i, j) {
    const k = i * 1048576 + j;
    let z = gridCache.get(k);
    if (z === undefined) {
        if (gridCache.size > 20000) gridCache.clear();
        gridCache.set(k, z = landAt(i * STEP, j * STEP));
    }
    return z;
}

/** Where the land is cut open for a tunnel's portal (its head wall closes the gap again: see structures.js). */
function inPortal(x, y) {
    const e = edgeAt(Math.round(x / G.block), Math.floor(y / G.block), 1);
    if (!e || !isTunnel(e) || Math.abs(x - e.ax) > 12) return false;
    const s = e.st === ST.tunnelA ? y - e.ay : e.by - y;
    return s > PORTAL_S - 4 && s < PORTAL_S;
}

/** The same for a point of the world as it is seen (see warp.js). */
export function groundBelow(X, Y, alongX) { const [x, y] = toPlan(X, Y); return groundAt(x, y, alongX); }
export function landBelow(X, Y) { const [x, y] = toPlan(X, Y); return landAt(x, y); }

// ---------------------------------------------------------------- terrain tiles

// The fields: uneven plots round scattered centres, each with its own crop.
const PLOT = 37;
const CROPS = [
    { key: 'grove', soil: '#b5976a', p: 0.3 }, { key: 'wheat', soil: '#cbb06a', p: 0.22 }, { key: 'green', soil: '#86994f', p: 0.15 },
    { key: 'ploughed', soil: '#9c7652', p: 0.12 }, { key: 'pasture', soil: '#97a05f', p: 0.13 }, { key: 'fallow', soil: '#bfa977', p: 0.08 }
];
const plotCentre = (i, j) => [(i + 0.5 + (h2(i * 3 + 1, j) - 0.5) * 0.8) * PLOT, (j + 0.5 + (h2(i, j * 3 + 2) - 0.5) * 0.8) * PLOT];
/** The plot under (x, y): its indices, and how far its border is. */
function plotAt(x, y) {
    const ci = Math.floor(x / PLOT), cj = Math.floor(y / PLOT);
    let d1 = 1e9, d2 = 1e9, i1 = 0, j1 = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const [px, py] = plotCentre(i, j), d = Math.hypot(px - x, py - y);
        if (d < d1) { d2 = d1; d1 = d; i1 = i; j1 = j; } else if (d < d2) d2 = d;
    }
    return { i: i1, j: j1, edge: (d2 - d1) / 2 };
}
function cropOf(i, j) {
    let r = h2(i + 91, j - 37);
    for (const c of CROPS) if ((r -= c.p) < 0) return c;
    return CROPS[0];
}
const tmpC = new THREE.Color();

function groundColor(x, y, z, slope, rd, col) {
    const c0 = cellInfo(Math.floor(x / G.block), Math.floor(y / G.block)), place = placeAt(x, y);
    const zone = place ? cellZone(x, y) : c0 ? c0.z : ZONE.rural, u = place ? urbanAt(x, y) : c0 ? c0.u : 0;
    // Each facet a little lighter or darker than the next.
    const n = vnoise(x / 41, y / 41) * 0.02 + (h2(Math.round(x * 3), Math.round(y * 3)) - 0.5) * 0.045;
    let c;
    if (c0?.f === FEATURE.river && z < 6.6) {
        c = col.set(u >= 2 ? '#8d866c' : PALETTE.grass);
        if (z < 3.4) c.lerp(tmpC.set('#a3946b'), Math.min(1, (3.4 - z) / 0.9));      // a strip of sand and gravel by the water
    } else if ((c0?.f === FEATURE.park || place?.w === WARD.park) && rd > 4) {
        c = col.set(PALETTE.grass);
    } else if (place?.w === WARD.villas && rd > 3) {
        c = col.set(PALETTE.grass);                                     // the lawns of the villas
        if (vnoise(x / 9, y / 9) > 0.45) c.lerp(tmpC.set(PALETTE.sand), 0.4);
    } else if (u === 1) {
        c = col.set(PALETTE.sand);                                      // beaten earth between village houses
        if (vnoise(x / 12, y / 12) > 0.35) c.lerp(tmpC.set(PALETTE.grass), 0.35);
    } else if (u >= 2) {
        c = col.set(PALETTE.pave);                                 // paving (LOD tiles; near tiles use the floor mesh)
    } else if (zone === ZONE.mountain) {
        c = col.set('#b0785a');                                      // red earth
        const scrub = vnoise(x / 30 + 9, y / 30) > 0.15 && slope < 0.55;
        if (scrub) c.lerp(tmpC.set(PALETTE.grass), 0.65);
        if (slope > 0.5) c.lerp(tmpC.set('#857565'), Math.min(1, (slope - 0.5) * 2.5)); // bare rock on steep ground
        if (z > 95) c.lerp(tmpC.set('#a49a8c'), Math.min(0.6, (z - 95) / 60));
    } else if (zone === ZONE.rural) {
        // Patchwork of plots, a dry fringe along the roads; bare rock where it is steep.
        const p = plotAt(x, y);
        c = col.set(cropOf(p.i, p.j).soil);
        if (p.edge < 1.6) c.lerp(tmpC.set('#8d8a55'), 0.6);
        if (slope > 0.3) c.lerp(tmpC.set('#a08a6a'), Math.min(1, (slope - 0.3) * 3));
        if (rd < 7) c.lerp(tmpC.set(PALETTE.dry), 1 - rd / 7);
    } else if (zone === ZONE.motorway) {
        c = col.set(PALETTE.dry);
        if (vnoise(x / 25, y / 25) > 0.3) c.lerp(tmpC.set(PALETTE.grass), 0.6);
    } else {
        c = col.set(PALETTE.pave);
    }
    return c.offsetHSL(0, 0, n);
}

/**
 * The ground of one region: a grid (4 m near, 16 m for LOD) whose town blocks become a separate
 * paved mesh, with a skirt hanging from its rim to hide the seam against a coarser neighbour.
 * Yields between rows so the build can be spread over several frames.
 */
export function* buildTerrainTile(R, lod) {
    const step = lod ? 16 : STEP, n = Math.round(R.size / step), W = n + 3;
    if (!lod) gridCache.clear();
    const H = new Float32Array(W * W), RD = new Float32Array(W * W), PX = new Float32Array(W * W), PY = new Float32Array(W * W);
    const town = (x, y) => urbanAt(x - 1, y - 1) >= 2 || urbanAt(x + 1, y - 1) >= 2 || urbanAt(x - 1, y + 1) >= 2 || urbanAt(x + 1, y + 1) >= 2;
    for (let j = -1; j <= n + 1; j++) {
        for (let i = -1; i <= n + 1; i++) {
            let x = R.x0 + i * step, y = R.y0 + j * step;
            const k = (j + 1) * W + i + 1;
            let r = roadInfo(x, y);
            // In open country the corners are scattered, so the facets do not line up in rows.
            if (i > 0 && j > 0 && i < n && j < n && r.d > 4 + step * 0.3 && !town(x, y)) {
                const gi = Math.round(x / step), gj = Math.round(y / step);
                x += (h2(gi, gj + 5000) - 0.5) * step * 0.62; y += (h2(gi + 5000, gj) - 0.5) * step * 0.62;
                r = roadInfo(x, y);
            }
            PX[k] = x; PY[k] = y;
            RD[k] = r.d;
            H[k] = r.d <= 0 && urbanAt(x, y) >= 2 ? r.z - 0.06 : terrainZ(x, y, r);
        }
        if ((j & 7) === 7) yield;
    }
    const V = (n + 1) * (n + 1), skirtV = 4 * (n + 1);
    const pos = new Float32Array((V + skirtV) * 3), nor = new Float32Array((V + skirtV) * 3);
    const col = new Float32Array((V + skirtV) * 3);
    const c = new THREE.Color(), v3 = new THREE.Vector3();
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const k = j * (n + 1) + i, h = (j + 1) * W + i + 1;
        const x = PX[h], y = PY[h];
        const gx = (H[h + 1] - H[h - 1]) / (2 * step), gy = (H[h + W] - H[h - W]) / (2 * step);
        v3.set(-gx, 1, -gy).normalize();
        pos[k * 3] = x; pos[k * 3 + 1] = H[h]; pos[k * 3 + 2] = y;
        nor[k * 3] = v3.x; nor[k * 3 + 1] = v3.y; nor[k * 3 + 2] = v3.z;
        groundColor(x, y, H[h], Math.hypot(gx, gy), RD[h], c);
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    yield;
    // Skirt: a copy of the rim, four metres lower.
    const rim = [];
    for (let i = 0; i <= n; i++) rim.push(i);                              // north, west to east
    for (let j = 1; j <= n; j++) rim.push(j * (n + 1) + n);                // east, north to south
    for (let i = n - 1; i >= 0; i--) rim.push(n * (n + 1) + i);            // south, east to west
    for (let j = n - 1; j >= 1; j--) rim.push(j * (n + 1));                // west, south to north
    rim.forEach((k, q) => {
        const d = V + q;
        pos[d * 3] = pos[k * 3]; pos[d * 3 + 1] = pos[k * 3 + 1] - 4; pos[d * 3 + 2] = pos[k * 3 + 2];
        nor[d * 3] = nor[k * 3]; nor[d * 3 + 1] = nor[k * 3 + 1]; nor[d * 3 + 2] = nor[k * 3 + 2];
        col[d * 3] = col[k * 3]; col[d * 3 + 1] = col[k * 3 + 1]; col[d * 3 + 2] = col[k * 3 + 2];
    });
    const land = [], floor = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1;
        const mx = R.x0 + (i + 0.5) * step, my = R.y0 + (j + 0.5) * step;
        if (!lod && inPortal(mx, my)) continue;
        let paved = !lod && urbanAt(mx, my) >= 2;
        if (paved && cellInfo(Math.floor(mx / G.block), Math.floor(my / G.block)).f === FEATURE.river) { const u = mx - Math.floor(mx / G.block) * G.block; paved = u < 12 || u > G.block - 12; }
        if (!paved && h2(i + R.i0 * 99, j + R.j0 * 99) < 0.5) land.push(a, e, b, a, d, e);
        else (paved ? floor : land).push(a, d, b, b, d, e);
    }
    for (let q = 0; q < rim.length; q++) {
        const a = rim[q], b = rim[(q + 1) % rim.length], a2 = V + q, b2 = V + (q + 1) % rim.length;
        land.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2);                // both faces
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(land);
    g.computeBoundingSphere();
    addMesh(g, material('land', () => facet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))),
        { receive: true, layer: LAYER.plain });
    if (floor.length) {
        const f = new THREE.BufferGeometry();
        f.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); f.setAttribute('normal', new THREE.BufferAttribute(nor.slice(), 3));
        f.setIndex(floor);
        f.computeBoundingSphere();
        addMesh(f, material('floor', () => new THREE.MeshStandardMaterial({ color: PALETTE.pave, roughness: 0.95 })),
            { receive: true, layer: LAYER.floor });
    }
}

// ---------------------------------------------------------------- roads

/** s values along an edge from s0 to s1, at most `step` apart, through the narrow-section corners. */
function stations(e, s0, s1, step) {
    const out = new Set();
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    for (let k = 0; k <= n; k++) out.add(s0 + (s1 - s0) * k / n);
    if (hasNarrow(e)) for (const s of [e.n0 - 2, e.n0, e.n1, e.n1 + 2]) if (s > s0 && s < s1) out.add(s);
    // Where the grade starts and ends (the junction boxes are level).
    const a = G.N.get(e.A), b = G.N.get(e.B);
    if (a && b) for (const s of [a.box, e.len - b.box]) if (s > s0 && s < s1) out.add(s);
    return [...out].sort((p, q) => p - q);
}

/** Strip along an edge between lateral offsets l0(s) and l1(s), following the road's height. */
function strip(b, e, s0, s1, l0, l1, y, color, { step = 4 } = {}) {
    if (s1 - s0 < 0.05) return;
    const ss = stations(e, s0, s1, step);
    const L0 = typeof l0 === 'function' ? l0 : () => l0, L1 = typeof l1 === 'function' ? l1 : () => l1;
    const P = (s, l) => [e.ax + e.dx * s + e.rx * l, edgeZ(e, s) + y, e.ay + e.dy * s + e.ry * l];
    for (let k = 0; k + 1 < ss.length; k++) {
        const sa = ss[k], sb = ss[k + 1];
        b.quad(P(sa, L0(sa)), P(sb, L0(sb)), P(sb, L1(sb)), P(sa, L1(sa)), [0, 1, 0], color);
    }
}

/** Flat ring sector (annulus) at height y. */
function sector(b, cx, cz, r0, r1, a0, a1, y, color, seg = 0.12) {
    const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / seg));
    for (let k = 0; k < n; k++) {
        const t0 = a0 + (a1 - a0) * k / n, t1 = a0 + (a1 - a0) * (k + 1) / n;
        const pts = [[cx + Math.cos(t0) * r0, y, cz + Math.sin(t0) * r0], [cx + Math.cos(t1) * r0, y, cz + Math.sin(t1) * r0],
            [cx + Math.cos(t1) * r1, y, cz + Math.sin(t1) * r1], [cx + Math.cos(t0) * r1, y, cz + Math.sin(t0) * r1]];
        b.quad(...pts, [0, 1, 0], color);
    }
}

function polygon(b, pts, y, color) {
    for (let k = 1; k + 1 < pts.length; k++) {
        const tri = [pts[0], pts[k], pts[k + 1]].map(p => [p[0], y, p[1]]);
        b.quad(tri[0], tri[1], tri[2], tri[2], [0, 1, 0], color);
    }
}

/** Where a road's asphalt starts and ends: at the junction box, overlapping a roundabout's ring, or right at a node without a junction. */
export function edgeEnds(e) {
    const a = G.N.get(e.A), b = G.N.get(e.B);
    const end = n => !n ? G.boxHalf : runsThrough(n) ? 0 : n.ring ? n.rOut - 1.4 : n.box;
    return [end(a), e.len - end(b)];
}

/** The quarter circle a bend follows, as centre and start/end angles (shorter way round). */
function bendArc(n) {
    const out = [];
    for (const e of incident(n)) {
        const sgn = e.A === n.id ? 1 : -1;
        out.push([n.x + e.dx * sgn * n.box, n.y + e.dy * sgn * n.box]);
    }
    if (out.length < 2) return null;
    const a0 = Math.atan2(out[0][1] - n.bcy, out[0][0] - n.bcx), a1 = Math.atan2(out[1][1] - n.bcy, out[1][0] - n.bcx);
    let d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return { a0, a1: a0 + d };
}

const SHOULDER = { [ZONE.rural]: PALETTE.sand, [ZONE.mountain]: '#c79a78', [ZONE.motorway]: PALETTE.sand };
const AS = PALETTE.asphalt;

const asphaltMat = () => material('asphalt', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));

/** Coarse roads for a distant region: the carriageway, junctions and rings only. */
export function buildRoadsLod(R) {
    const asphalt = new Builder(), Y = 0.25;
    for (const e of R.edges) {
        const [s0, s1] = edgeEnds(e);
        strip(asphalt, e, s0, s1, -e.half, e.half, Y, AS, { step: 16 });
    }
    for (const n of R.nodes) {
        if (runsThrough(n)) continue;
        if (n.ring) { sector(asphalt, n.x, n.y, n.rIn, n.rOut, 0, Math.PI * 2, n.z + Y, AS, 0.5); continue; }
        if (n.bend) {
            const arc = bendArc(n);
            if (!arc) continue;
            const half = Math.max(...incident(n).map(e => e.half));
            sector(asphalt, n.bcx, n.bcy, bendR(n) - half, bendR(n) + half, arc.a0, arc.a1, n.z + Y, AS, 0.4);
            continue;
        }
        polygon(asphalt, junctionOutline(n, 0), n.z + Y, AS);
    }
    if (asphalt.count) addMesh(asphalt.build(), asphaltMat(), { receive: true, layer: LAYER.road });
}

/** The paved area of a junction, grown by `out`: a box on the grid narrowed to the roads that come in, the outline round the road ends in a grown town. */
function junctionOutline(n, out) {
    if (!n.hull) {
        if (!out) return gridOutline(n);
        const b = n.box + out; return [[n.x - b, n.y - b], [n.x + b, n.y - b], [n.x + b, n.y + b], [n.x - b, n.y + b]];
    }
    const pts = [];
    for (let k = 0; k < n.hull.length; k += 2) {
        const x = n.hull[k], y = n.hull[k + 1], d = Math.hypot(x - n.x, y - n.y) || 1;
        pts.push([x + (x - n.x) / d * out, y + (y - n.y) / d * out]);
    }
    return pts;
}

export function* buildRoads(R) {
    const asphalt = new Builder(), verge = new Builder(), paint = new Builder(), stone = new Builder(), metal = new Builder(), green = new Builder();
    const Y = 0.02;
    let k = 0;
    for (const e of R.edges) {
        const [s0, s1] = edgeEnds(e);
        const country = e.zone !== ZONE.city;
        strip(asphalt, e, s0, s1, s => -visHalf(e, s), s => visHalf(e, s), Y, AS);
        if (country) {
            const vc = SHOULDER[e.zone] ?? SHOULDER[ZONE.rural];
            const sh = s => halfAt(e, s) < e.half ? 0 : e.shoulder;
            strip(verge, e, s0, s1, s => visHalf(e, s), s => visHalf(e, s) + sh(s), 0.012, vc);
            strip(verge, e, s0, s1, s => -visHalf(e, s) - sh(s), s => -visHalf(e, s), 0.012, vc);
            countryMarkings(paint, e, s0, s1);
            barriers(e, s0, s1, stone, metal);
        }
        if (e.works) roadWorks(e, stone, metal);
        if ((++k & 15) === 0) yield;
    }

    for (const n of R.nodes) {
        if (runsThrough(n)) continue;
        const zone = n.zone, country = zone !== ZONE.city;
        const edges = incident(n);
        const sh = country ? Math.max(...edges.map(e => e.zone === ZONE.city ? 0 : e.shoulder), 0) : 0;
        const vc = SHOULDER[zone] ?? SHOULDER[ZONE.rural];
        if (n.ring) {
            sector(asphalt, n.x, n.y, n.rIn, n.rOut, 0, Math.PI * 2, n.z + Y, AS);
            if (country) sector(verge, n.x, n.y, n.rOut, n.rOut + sh, 0, Math.PI * 2, n.z + 0.012, vc);
            roundaboutIsland(n, stone, green);
            continue;
        }
        if (n.bend) {
            const arc = bendArc(n);
            if (!arc) continue;
            const half = Math.max(...edges.map(e => e.half));
            sector(asphalt, n.bcx, n.bcy, bendR(n) - half, bendR(n) + half, arc.a0, arc.a1, n.z + Y, AS);
            if (country) {
                sector(verge, n.bcx, n.bcy, bendR(n) + half, bendR(n) + half + sh, arc.a0, arc.a1, n.z + 0.012, vc);
                sector(verge, n.bcx, n.bcy, Math.max(0.5, bendR(n) - half - sh), bendR(n) - half, arc.a0, arc.a1, n.z + 0.012, vc);
                bendMarkings(paint, n, arc, half, edges[0]);
                bendRail(n, arc, half + sh + 0.4, metal);
            }
            continue;
        }
        if (n.hull) {
            polygon(asphalt, junctionOutline(n, 0), n.z + Y, AS);
            if (country) polygon(verge, junctionOutline(n, sh), n.z + 0.012, vc);
            continue;
        }
        const b = n.box;
        polygon(asphalt, gridOutline(n), n.z + Y, AS);
        if (country) {
            const B = b + (n.deg >= 3 ? CORNER_CUT : sh), c = n.deg >= 3 ? b : B;
            polygon(verge, [[n.x + B, n.y - c], [n.x + B, n.y + c], [n.x + c, n.y + B], [n.x - c, n.y + B],
                [n.x - B, n.y + c], [n.x - B, n.y - c], [n.x - c, n.y - B], [n.x + c, n.y - B]], n.z + 0.012, vc);
        }
    }
    approachLines(paint, R);
    yield;

    if (verge.count) addMesh(verge.build(), material('verge', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), { receive: true, layer: LAYER.floor });
    if (asphalt.count) addMesh(asphalt.build(), asphaltMat(), { receive: true, layer: LAYER.road });
    if (paint.count) addMesh(paint.build(), material('roadPaint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), { receive: true, layer: LAYER.paint });
    if (stone.count) addMesh(stone.build(), material('stone', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })), { cast: true, receive: true });
    if (metal.count) addMesh(metal.build(), material('metal', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 })), { cast: true, receive: true });
    if (green.count) addMesh(green.build(), treeMaterial(), { cast: true, receive: true });
}


function dashes(b, e, s0, s1, l, w, on, off, color) {
    for (let s = s0; s < s1; s += on + off) strip(b, e, s, Math.min(s + on, s1), l - w / 2, l + w / 2, 0.035, color, { step: 6 });
}

/** Lines are left out where the road is a single lane. */
function aroundNarrow(e, s0, s1, fn) {
    if (!hasNarrow(e)) return fn(s0, s1);
    if (e.n0 - 3 > s0) fn(s0, Math.min(s1, e.n0 - 3));
    if (e.n1 + 3 < s1) fn(Math.max(s0, e.n1 + 3), s1);
}

function countryMarkings(b, e, s0, s1) {
    const white = PALETTE.paint;
    const a = s0 + 0.8, z = s1 - 0.8;
    if (e.zone === ZONE.motorway) {
        // A toll plaza paints its own lines between the tapers (roadside.js).
        const runs = e.toll >= 0 ? [[a, Math.min(z, e.toll - TOLL.taper)], [Math.max(a, e.toll + TOLL.taper), z]] : [[a, z]];
        for (const [p, q] of runs) {
            if (q - p < 1) continue;
            for (const sgn of [-1, 1]) {
                dashes(b, e, p, q, sgn * 4.1, 0.15, 4, 10, white);                     // lane divider
                strip(b, e, p, q, sgn * 0.75 - 0.1, sgn * 0.75 + 0.1, 0.035, white, { step: 8 });   // next to the barrier
                strip(b, e, p, q, sgn * 7.6 - 0.12, sgn * 7.6 + 0.12, 0.035, white, { step: 8 });   // hard shoulder line
            }
        }
        return;
    }
    aroundNarrow(e, a, z, (p, q) => {
        if (e.oneWay === 0) {
            if (e.noOv) strip(b, e, p, q, -0.08, 0.08, 0.035, white, { step: 6 });
            else dashes(b, e, p, q, 0, 0.13, 3, 9, white);
        }
        for (const sgn of [-1, 1]) strip(b, e, p, q, sgn * (e.half - 0.3) - 0.07, sgn * (e.half - 0.3) + 0.07, 0.035, white, { step: 6 });
    });
}

function bendMarkings(b, n, arc, half, e) {
    const white = PALETTE.paint;
    const y = n.z + 0.035;
    if (e && e.oneWay === 0) sector(b, n.bcx, n.bcy, bendR(n) - 0.08, bendR(n) + 0.08, arc.a0, arc.a1, y, white);
    for (const r of [bendR(n) - half + 0.3, bendR(n) + half - 0.3]) sector(b, n.bcx, n.bcy, r - 0.07, r + 0.07, arc.a0, arc.a1, y, white);
}

const CONE = new THREE.ConeGeometry(0.2, 0.72, 8).translate(0, 0.36, 0);
const CONE_BAND = new THREE.CylinderGeometry(0.12, 0.15, 0.13, 8).translate(0, 0.42, 0);
const CONE_FOOT = new THREE.BoxGeometry(0.42, 0.05, 0.42).translate(0, 0.025, 0);
const SPOIL = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);

/**
 * Road works: one lane shut by a line of cones (tapering in from the edge of the road), red-and-white boards across
 * each end, and behind them the trench and its heap of spoil. The open lane runs at e.nlat (City.RoadWorks).
 */
function roadWorks(e, stone, metal) {
    const cs = e.nlat < 0 ? 1 : -1;                         // the side shut
    const edgeL = cs * (e.half - 0.35), line = e.nlat + cs * (G.narrowHalf + 0.2);
    const yaw = -Math.atan2(e.dy, e.dx);
    const at = (s, l) => [e.ax + e.dx * s + e.rx * l, e.ay + e.dy * s + e.ry * l];
    const cone = (s, l) => {
        const [x, y] = at(s, l), z = edgeZ(e, s);
        metal.add(CONE_FOOT, trs(x, z, y), '#2b2b2b');
        metal.add(CONE, trs(x, z, y), '#ff6a13');
        metal.add(CONE_BAND, trs(x, z, y), '#f4f4f4');
    };
    const n0 = e.n0, n1 = e.n1, taper = 14;
    for (let s = n0 - taper; s < n0; s += 2) cone(s, edgeL + (line - edgeL) * (s - n0 + taper) / taper);
    for (let s = n0; s <= n1; s += 3) cone(s, line);
    for (let s = n1 + 2; s <= n1 + 6; s += 2) cone(s, line + (edgeL - line) * (s - n1) / 6);
    // Boards across the shut lane, on two posts.
    const w = Math.abs(edgeL - line), mid = (edgeL + line) / 2;
    for (const s of [n0 + 0.6, n1 - 0.6]) {
        const z = edgeZ(e, s), stripes = Math.max(2, Math.round(w / 0.5));
        for (let k = 0; k < stripes; k++) {
            const l = line + (edgeL - line) * (k + 0.5) / stripes, [x, y] = at(s, l);
            metal.box(x, z + 0.95, y, 0.06, 0.28, w / stripes, k % 2 ? '#f4f4f4' : '#d0322b', yaw);
        }
        for (const l of [line + (edgeL - line) * 0.12, line + (edgeL - line) * 0.88]) { const [x, y] = at(s, l); metal.box(x, z + 0.5, y, 0.07, 1.0, 0.07, '#9aa0a6', yaw); }
        // An amber lamp on the board facing the traffic.
        const [lx, ly] = at(s, line + (edgeL - line) * 0.5);
        metal.box(lx, z + 1.18, ly, 0.16, 0.18, 0.16, '#ffb300', yaw);
    }
    // The trench and its heap.
    if (n1 - n0 > 8) {
        const [x, y] = at((n0 + n1) / 2, mid), z = edgeZ(e, (n0 + n1) / 2);
        stone.box(x, z + 0.03, y, n1 - n0 - 4, 0.06, Math.max(0.8, w - 0.9), '#6e5136', yaw);
        const [hx, hy] = at(n0 + (n1 - n0) * 0.7, mid);
        stone.add(SPOIL, trs(hx, edgeZ(e, n0 + (n1 - n0) * 0.7), hy, yaw, 2.2, 0.7, Math.max(0.6, w / 2 - 0.4)), '#9a7a55');
    }
}

/** Barrier, guardrails and the parapets of single-lane passages. */
function barriers(e, s0, s1, stone, metal) {
    const post = (x, y, z, h) => metal.box(x, z + h / 2, y, 0.12, h, 0.12, '#8c9197');
    // l: the rail's offset from the centreline, or a function of s (round a toll plaza).
    const railAt = (sa, sb, l) => {
        const L = typeof l === 'function' ? l : () => l;
        const P = (s, yy) => [e.ax + e.dx * s + e.rx * L(s), edgeZ(e, s) + yy, e.ay + e.dy * s + e.ry * L(s)];
        const nrm = [e.rx * Math.sign(L(sa)), 0, e.ry * Math.sign(L(sa))];
        const ss = stations(e, sa, sb, typeof l === 'function' ? 3 : 8);
        for (let k = 0; k + 1 < ss.length; k++) {
            const a = ss[k], b = ss[k + 1];
            metal.quad(P(a, 0.55), P(b, 0.55), P(b, 0.87), P(a, 0.87), nrm, '#c3c8cd');
            metal.quad(P(a, 0.55), P(b, 0.55), P(b, 0.87), P(a, 0.87), nrm.map(v => -v), '#9aa0a6');
        }
        for (let s = sa; s <= sb + 0.01; s += 4) post(e.ax + e.dx * s + e.rx * L(s), e.ay + e.dy * s + e.ry * L(s), edgeZ(e, s), 0.85);
    };
    if (e.zone === ZONE.motorway) {
        // Concrete median and guardrails on both sides.
        for (let s = s0 + 0.5; s < s1 - 0.5; s += 6) {
            const sb = Math.min(s + 6, s1 - 0.5), m = (s + sb) / 2;
            const x = e.ax + e.dx * m, y = e.ay + e.dy * m, z = (edgeZ(e, s) + edgeZ(e, sb)) / 2;
            stone.box(x, z + 0.42, y, sb - s, 0.84, 0.5, '#c9c6bf', -Math.atan2(e.dy, e.dx));
            stone.box(x, z + 0.12, y, sb - s, 0.24, 0.8, '#bdb9b1', -Math.atan2(e.dy, e.dx));
        }
        for (const sgn of [-1, 1]) railAt(s0 + 1, s1 - 1, e.toll >= 0 ? s => sgn * (visHalf(e, s) + 0.5) : sgn * (e.half + 0.5));
        return;
    }
    if (hasNarrow(e) && !e.works) {
        // Stone parapets: the road squeezes over an old bridge / between rock walls.
        for (const sgn of [-1, 1]) {
            const l = sgn * (G.narrowHalf + 0.35);
            for (let s = e.n0 - 1; s < e.n1 + 1; s += 2) {
                const m = s + 1, x = e.ax + e.dx * m + e.rx * l, y = e.ay + e.dy * m + e.ry * l;
                stone.box(x, edgeZ(e, m) + 0.35, y, 2.02, 1.1, 0.5, (Math.floor(s / 2) % 2) ? '#a8977f' : '#9d8c75', -Math.atan2(e.dy, e.dx));
            }
            // Red-and-white marker posts at each end.
            for (const s of [e.n0 - 1.2, e.n1 + 1.2]) {
                const x = e.ax + e.dx * s + e.rx * l, y = e.ay + e.dy * s + e.ry * l, z = edgeZ(e, s);
                metal.box(x, z + 0.6, y, 0.2, 1.2, 0.2, '#f2f2f2');
                metal.box(x, z + 1.05, y, 0.21, 0.25, 0.21, '#c0392b');
            }
        }
    }
    if (e.zone !== ZONE.mountain) return;
    // Guardrail on the side where the land falls away.
    for (const sgn of [-1, 1]) {
        const l = sgn * (e.half + e.shoulder + 0.3);
        let runStart = -1;
        const flush = (end) => { if (runStart >= 0 && end - runStart > 3) railAt(runStart, end, l); runStart = -1; };
        for (let s = s0; s <= s1; s += 4) {
            const inNarrow = hasNarrow(e) && s > e.n0 - 2.5 && s < e.n1 + 2.5;
            const px = e.ax + e.dx * s + e.rx * (l + sgn * 9), py = e.ay + e.dy * s + e.ry * (l + sgn * 9);
            const drop = edgeZ(e, s) - terrainZ(px, py, roadInfo(px, py));
            if (!inNarrow && drop > 2.2) { if (runStart < 0) runStart = s; }
            else flush(s - 4);
        }
        flush(Math.min(s1, s0 + Math.floor((s1 - s0) / 4) * 4));
    }
}

function bendRail(n, arc, r, metal) {
    // r: distance of the rail outside the centre line of the bend.
    if (n.zone !== ZONE.mountain) return;
    // The outside of a mountain hairpin gets a guardrail.
    const steps = 10;
    for (let k = 0; k < steps; k++) {
        const t0 = arc.a0 + (arc.a1 - arc.a0) * k / steps, t1 = arc.a0 + (arc.a1 - arc.a0) * (k + 1) / steps;
        const ax = n.bcx + Math.cos(t0) * (bendR(n) + r), az = n.bcy + Math.sin(t0) * (bendR(n) + r);
        const bx = n.bcx + Math.cos(t1) * (bendR(n) + r), bz = n.bcy + Math.sin(t1) * (bendR(n) + r);
        const nrm = [Math.cos(t0), 0, Math.sin(t0)];
        metal.quad([ax, n.z + 0.55, az], [bx, n.z + 0.55, bz], [bx, n.z + 0.87, bz], [ax, n.z + 0.87, az], nrm, '#c3c8cd');
        metal.quad([ax, n.z + 0.55, az], [bx, n.z + 0.55, bz], [bx, n.z + 0.87, bz], [ax, n.z + 0.87, az], nrm.map(v => -v), '#9aa0a6');
        metal.box(ax, n.z + 0.42, az, 0.12, 0.85, 0.12, '#8c9197');
        // Chevron boards on the outside of the bend.
        if (k % 3 === 1) {
            const m = (t0 + t1) / 2, cx = n.bcx + Math.cos(m) * (bendR(n) + r + 0.25), cz = n.bcy + Math.sin(m) * (bendR(n) + r + 0.25);
            const yaw = -m + Math.PI / 2;
            metal.box(cx, n.z + 1.3, cz, 0.9, 0.6, 0.05, '#e8e8e8', yaw);
            metal.box(cx, n.z + 1.3, cz, 0.5, 0.35, 0.06, '#c0392b', yaw);
            metal.box(cx, n.z + 0.5, cz, 0.08, 1.0, 0.08, '#8c9197');
        }
    }
}

const RING_KERB = new THREE.CylinderGeometry(1, 1.02, 0.22, 40, 1, true);
const RING_LAWN = new THREE.CylinderGeometry(1, 1, 0.2, 40);

function roundaboutIsland(n, stone, green) {
    // Raised kerb, a lawn and a few palms around a small fountain or a monument.
    const y = n.z, r = n.rIn, big = r > G.ringIn + 2, k = big ? r / G.ringIn * 0.6 : 1;
    stone.add(RING_KERB, trs(n.x, y + 0.11, n.y, 0, r, 1, r), PALETTE.kerb);
    stone.add(RING_LAWN, trs(n.x, y + 0.1, n.y, 0, r - 0.05, 1, r - 0.05), PALETTE.grass);
    // Painted kerb stones (red and white) at the ring edge.
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const xx = n.x + Math.cos(a) * (r + 0.08), zz = n.y + Math.sin(a) * (r + 0.08);
        stone.box(xx, y + 0.12, zz, 0.12, 0.24, 1.25, Math.round(a / (Math.PI / 12)) % 2 ? '#f0f0f0' : '#c0392b', -a);
    }
    if (hash(n.x, n.y) < 0.5) {
        stone.add(new THREE.CylinderGeometry(1.8, 2.0, 0.6, 24), trs(n.x, y + 0.5 * k, n.y, 0, k, k, k), '#e3d3b4');
        stone.add(new THREE.CylinderGeometry(1.5, 1.5, 0.08, 24), trs(n.x, y + 0.82 * k, n.y, 0, k, 1, k), '#3d9ad1');
        stone.add(new THREE.CylinderGeometry(0.25, 0.35, 1.4, 10), trs(n.x, y + 1.3 * k, n.y, 0, k, k, k), '#e3d3b4');
    } else {
        // A big clay pot, the region's emblem.
        stone.add(new THREE.SphereGeometry(1.1, 16, 12), trs(n.x, y + 1.25 * k, n.y, 0, k, 1.2 * k, k), '#b8673d');
        stone.add(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 16), trs(n.x, y + 2.5 * k, n.y, 0, k, k, k), '#b8673d');
        stone.add(new THREE.CylinderGeometry(1.2, 1.4, 0.4, 20), trs(n.x, y + 0.4 * k, n.y, 0, k, k, k), '#d9c9a8');
    }
    // Palms round the edge: a large island has a ring of them.
    const palms = big ? 10 : 4;
    for (let i = 0; i < palms; i++) {
        const a = i * Math.PI * 2 / palms + 0.6, rr = r - (big ? 2.4 : 1.6);
        palmTree(green, n.x + Math.cos(a) * rr, y + 0.2, n.y + Math.sin(a) * rr, 5.5 + hash(n.x, i) * 2);
    }
}

/** Stop and give-way lines where a country road meets a junction or a roundabout. */
function approachLines(b, R) {
    const white = PALETTE.paint;
    for (const e of R.edges) {
        if (e.zone === ZONE.city) continue;
        for (const end of [e.A, e.B]) {
            const n = G.N.get(end);
            if (!n || !n.used || runsThrough(n) || n.zone === ZONE.city && !n.ring) continue;
            const atB = end === e.B;
            if (!(e.oneWay === 0 || (e.oneWay === 1) === atB)) continue;
            const ctrl = n.ring ? 'yield' : approachControl(n, e.horiz, e);
            if (ctrl !== 'stop' && ctrl !== 'yield') continue;
            const [s0, s1] = edgeEnds(e);
            const s = atB ? (n.ring ? e.len - n.rOut - 0.4 : s1 - 0.6) : (n.ring ? n.rOut + 0.4 : s0 + 0.6);
            const sgn = atB ? 1 : -1;  // right-hand half of the road, seen by the approaching driver
            const l0 = e.oneWay !== 0 ? -e.half : 0, l1 = e.half - 0.15;
            const lo = Math.min(sgn * l0, sgn * l1), hi = Math.max(sgn * l0, sgn * l1);
            if (ctrl === 'stop') strip(b, e, s - 0.25, s + 0.25, lo, hi, 0.04, white, { step: 1 });
            else for (let l = lo; l < hi; l += 1.1) strip(b, e, s - 0.2, s + 0.2, l, Math.min(l + 0.6, hi), 0.04, white, { step: 1 });
        }
    }
}

// ---------------------------------------------------------------- vegetation, farms, villages

const BLOB = new THREE.IcosahedronGeometry(1, 0);

function rock(b, x, z, k = 1) {
    const y = groundAt(x, z), s = (0.5 + hash(x, z) * 1.4) * k;
    b.add(BLOB, trs(x, y + s * 0.3, z, hash(x, z, 2) * 6, s * 1.3, s * 0.8, s), hash(z, x) < 0.5 ? '#8f7f71' : '#9a7462');
}

/** In a river, or too near the water for a tree. */
function inWater(x, z) {
    const ci = Math.floor(x / G.block);
    return cellInfo(ci, Math.floor(z / G.block))?.f === FEATURE.river && Math.min(x - ci * G.block, (ci + 1) * G.block - x) > 18;
}

function clearOf(R, x, z, d, buildings) {
    const r = roadInfo(x, z);
    if (r.d < d || surfaceInfo(x, z).d < d || inWater(x, z)) return false;
    for (const s of R.signs) if (Math.abs(s.x - x) < 3 && Math.abs(s.y - z) < 3) return false;
    for (const [bx, by, bw, bh] of buildings) if (x > bx - 4 && x < bx + bw + 4 && z > by - 4 && z < by + bh + 4) return false;
    return true;
}

/** One plot: a grove in rows at the plot's own angle, bales on the stubble, a few lone trees; a hedge here and there. */
function plantPlot(R, trees, farm, i, j, bld) {
    const [cx, cz] = plotCentre(i, j), crop = cropOf(i, j).key, r = h2(i + 7, j + 11), a = h2(i + 3, j - 8) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    const ok = (x, z, d) => cellZone(x, z) === ZONE.rural && urbanAt(x, z) < 1 && clearOf(R, x, z, d, bld);
    const mine = (x, z, e) => { const p = plotAt(x, z); return p.i === i && p.j === j && p.edge > e; };
    if (crop === 'grove') {
        const citrus = r < 0.25, gap = citrus ? 5.2 : 7.6;
        for (let u = -30; u <= 30; u += gap) for (let v = -30; v <= 30; v += gap) {
            const x = cx + c * u - s * v + (hash(u, v, i) - 0.5) * 1.8, z = cz + s * u + c * v + (hash(v, u, j) - 0.5) * 1.8;
            if (!mine(x, z, 2) || hash(x, z, 8) < 0.12 || !ok(x, z, 4)) continue;
            if (citrus) bush(trees, x, groundAt(x, z) + 0.9, z, 1.35 + hash(x, z) * 0.4, '#56803f', true);
            else oliveTree(trees, x, groundAt(x, z), z);
        }
    } else if (crop === 'wheat' && r < 0.6) {
        for (let k = 0; k < 5; k++) {
            const x = cx + (hash(i, j, k, 1) - 0.5) * 34, z = cz + (hash(j, i, k, 2) - 0.5) * 34;
            if (mine(x, z, 3) && ok(x, z, 5)) farm.add(BALE, trs(x, groundAt(x, z) + 0.6, z, hash(x, z) * 3), '#d3b566');
        }
    } else if (crop !== 'wheat') {
        for (let k = 0; k < 2; k++) {
            const x = cx + (hash(i, j, k, 3) - 0.5) * 30, z = cz + (hash(j, i, k, 4) - 0.5) * 30, q = hash(x, z, 3);
            if (q < 0.5 && mine(x, z, 2) && ok(x, z, 5)) (q < 0.16 ? eucalyptusTree : q < 0.22 ? palmLone : oliveTree)(trees, x, groundAt(x, z), z);
        }
    }
}
const palmLone = (b, x, y, z) => palmTree(b, x, y, z, 6 + hash(x, z) * 4);
const BALE = new THREE.CylinderGeometry(0.75, 0.75, 1.3, 9).rotateZ(Math.PI / 2);

/** Hedges of bushes and prickly pear between the plots, grass and stones along the verges. */
function undergrowth(R, trees, rocks, x0, z0, zone, bld) {
    const B = G.block, N = 15, w = B / N;
    for (let q = 0; q < N * N; q++) {
        const x = x0 + ((q % N) + hash(q, x0, z0, 1)) * w, z = z0 + (Math.floor(q / N) + hash(q, z0, x0, 2)) * w, r = hash(x, z, 6);
        if (urbanAt(x, z) >= 2) continue;
        const d = surfaceInfo(x, z).d;
        if (d < 1.2 || inWater(x, z)) continue;
        if (d < 13 && r < 0.45) { tuft(trees, x, groundAt(x, z), z, 0.3 + r * 0.8, zone === ZONE.mountain ? '#8f9460' : '#a8a05c'); continue; }
        if (zone === ZONE.rural) {
            const p = plotAt(x, z);
            // Whole borders are hedged or bare, not every other metre of each.
            if (p.edge > 2.2 || d < 3 || h2(p.i * 5 + Math.round(x / 30), p.j * 5 + Math.round(z / 30)) < 0.4 || !clearOf(R, x, z, 3, bld)) continue;
            const y = groundAt(x, z), pear = h2(p.i + 400, p.j) < 0.3;
            if (pear) pricklyPear(trees, x, y, z); else if (r < 0.06) cypressTree(trees, x, y, z); else bush(trees, x, y + 0.35, z, 0.7 + r * 0.9, r < 0.6 ? '#6f8a4a' : '#7d8650');
        } else if (r > 0.9 && d > 3) bush(trees, x, groundAt(x, z) + 0.25, z, 0.5 + hash(z, x) * 0.7, zone === ZONE.mountain ? '#748052' : '#8a9058');
    }
}

/** Wooden poles and sagging wires along one side of the country roads. */
function powerLine(b, R) {
    for (const e of R.edges) {
        if (e.zone !== ZONE.rural || e.median > 0 || e.st !== ST.none || [e.A, e.B].some(k => G.N.get(k)?.cross)) continue;
        const line = e.horiz ? G.N.get(e.A).j : G.N.get(e.A).i;
        if (hash(line, e.horiz ? 1 : 2, 14) < 0.45) continue;
        const side = hash(line, 15) < 0.5 ? 1 : -1, l = side * (e.half + e.shoulder + 4.2), tops = [];
        for (const s of [e.len * 0.25, e.len * 0.75]) {
            const x = e.ax + e.dx * s + e.rx * l, z = e.ay + e.dy * s + e.ry * l, y = groundAt(x, z), ang = -Math.atan2(e.dy, e.dx);
            b.box(x, y + 3.6, z, 0.2, 8, 0.2, '#7a6450', ang); b.box(x, y + 7.1, z, 0.12, 0.12, 1.7, '#6b5644', ang);
            tops.push([x, y + 7.2, z]);
        }
        const next = [tops[0], tops[1]], step = [e.dx * e.len / 2, e.dy * e.len / 2];
        // From pole to pole, and on to where the next stretch of road has its first one.
        const last = [tops[1][0] + step[0], 0, tops[1][2] + step[1]];
        last[1] = groundAt(last[0], last[2]) + 7.2;
        for (const [p, q] of [[next[0], next[1]], [next[1], last]]) for (const o of [-0.7, 0.7]) {
            let [px, py, pz] = [p[0] + e.rx * o, p[1], p[2] + e.ry * o];
            for (let k = 1; k <= 4; k++) {
                const u = k / 4, x = p[0] + (q[0] - p[0]) * u + e.rx * o, y = p[1] + (q[1] - p[1]) * u - 1.1 * 4 * u * (1 - u), z = p[2] + (q[2] - p[2]) * u + e.ry * o;
                for (const f of [1, -1]) b.quad([px, py - 0.02, pz], [x, y - 0.02, z], [x, y + 0.02, z], [px, py + 0.02, pz], [e.rx * f, 0, e.ry * f], '#3a3a3a');
                [px, py, pz] = [x, y, z];
            }
        }
    }
}

/** Groves and hedges, pine forest, roadside eucalyptus, farms and village houses of one region. */
export function* buildCountryside(R) {
    let trees = new Builder();
    const rocks = new Builder(), farm = new Builder(), K = houseKit();
    const bld = R.buildings.filter(b => b[5] === 2 || b[5] === 3);
    const sheds = R.buildings.filter(b => b[5] === 4);
    const B = G.block;
    const flush = all => {
        if (!trees.count || !all && trees.count < 45000) return;
        addMesh(trees.build(), treeMaterial(), { cast: true, receive: true });
        trees = new Builder();
    };
    for (let j = Math.floor(R.y0 / PLOT) - 1; j <= (R.y0 + R.size) / PLOT; j++) {
        for (let i = Math.floor(R.x0 / PLOT) - 1; i <= (R.x0 + R.size) / PLOT; i++) {
            const [x, z] = plotCentre(i, j);
            if (x < R.x0 || x >= R.x0 + R.size || z < R.y0 || z >= R.y0 + R.size || cellZone(x, z) !== ZONE.rural) continue;
            plantPlot(R, trees, farm, i, j, bld);
        }
        flush();
        yield;
    }
    for (let cj = R.j0; cj < R.j0 + G.RS; cj++) {
        for (let ci = R.i0; ci < R.i0 + G.RS; ci++) {
            const cell = cellInfo(ci, cj);
            if (!cell || cell.u >= 2) continue;
            const zone = cell.z, x0 = ci * B, y0 = cj * B;
            undergrowth(R, trees, rocks, x0, y0, zone, bld);
            if (zone === ZONE.mountain) {
                pines(R, trees, rocks, ci, cj, bld);
            } else if (zone === ZONE.motorway) {
                // Eucalyptus windbreaks a little off the carriageway.
                for (let k = 0; k < 10; k++) {
                    const x = x0 + hash(ci, cj, k, 3) * B, z = y0 + hash(cj, ci, k, 4) * B;
                    const d = roadInfo(x, z).d;
                    if (d > 5 && d < 22 && clearOf(R, x, z, 5, bld)) eucalyptusTree(trees, x, groundAt(x, z), z);
                }
            }
            flush();
            yield;
        }
    }
    for (const b of bld) (b[5] === 2 ? farmhouse : villageHouse)(K, farm, trees, b);
    for (const b of sheds) turned(turnOf(b), [farm], () => warehouse(farm, b));
    for (const b of R.buildings) if (b[5] === 6) garden(farm, trees, b);
    village(farm, R);
    powerLine(farm, R);
    addHouses(K);
    flush(true);
    if (rocks.count) addMesh(rocks.build(), material('rock', () => facet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))), { cast: true, receive: true });
    if (farm.count) addMesh(farm.build(), material('farm', () => facet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }))), { cast: true, receive: true });
}

/** The groves and forests of a distant region: the same trees in the same places, as simple shapes. */
export function* plantDistant(R) {
    const trees = new Builder(), bales = new Builder(), bld = R.buildings.filter(b => b[5] === 2 || b[5] === 3);
    const step = function* (f) { plantFar(true); try { f(); } finally { plantFar(false); } yield; };
    for (let j = Math.floor(R.y0 / PLOT) - 1; j <= (R.y0 + R.size) / PLOT; j++)
        yield* step(() => {
            for (let i = Math.floor(R.x0 / PLOT) - 1; i <= (R.x0 + R.size) / PLOT; i++) {
                const [x, z] = plotCentre(i, j);
                if (x >= R.x0 && x < R.x0 + R.size && z >= R.y0 && z < R.y0 + R.size && cellZone(x, z) === ZONE.rural) plantPlot(R, trees, bales, i, j, bld);
            }
        });
    for (let cj = R.j0; cj < R.j0 + G.RS; cj++)
        yield* step(() => {
            for (let ci = R.i0; ci < R.i0 + G.RS; ci++) {
                const cell = cellInfo(ci, cj);
                if (cell?.z === ZONE.mountain && cell.u < 2) pines(R, trees, null, ci, cj, bld);
            }
        });
    if (trees.count) addMesh(trees.build(), treeMaterial(), {});
}

/** The pine forest of one block, with its rocks (unless rocks is null). */
function pines(R, trees, rocks, ci, cj, bld) {
    const B = G.block, x0 = ci * B, y0 = cj * B;
    for (let u = 4; u < B; u += 7) for (let v = 4; v < B; v += 7) {
        const x = x0 + u + (hash(u, v, ci, 1) - 0.5) * 7, z = y0 + v + (hash(v, u, cj, 2) - 0.5) * 7;
        const dense = vnoise(x / 40, z / 40);
        const p = hash(x, z, 9);
        if (p < 0.25 + dense * 0.4 && clearOf(R, x, z, 3.5, bld)) pineTree(trees, x, groundAt(x, z), z);
        else if (rocks && p > 0.87 && clearOf(R, x, z, 2.5, bld)) rock(rocks, x, z, p > 0.97 && clearOf(R, x, z, 8, bld) ? 2.6 : 1);
    }
}

/** Distant farms and village houses as plain blocks. */
export function buildCountrysideLod(R, b) {
    for (const bd of R.buildings) {
        const [x, y, w, h, color, kind] = bd;
        if (kind === 4) { const z0 = footing(x, y, w, h); b.box(x + w / 2, z0 + 3.5, y + h / 2, w, 9, h, SHED[color % SHED.length], -(bd[7] ?? 0)); continue; }
        if (kind !== 2 && kind !== 3) continue;
        const z0 = footing(x, y, w, h), H = 3.4;
        b.box(x + w / 2, z0 + (H - 1) / 2, y + h / 2, kind === 2 ? w * 0.6 : w, H + 1, h, kind === 3 && hash(x, y) < 0.45 ? '#efe8dc' : PISE[color % PISE.length]);
    }
}

// Warehouses: weathered steel cladding and concrete.
const SHED = ['#d9d3c4', '#aebab8', '#cdbd9f', '#bfc3c0', '#c7a98c', '#94a8ad'];

/** A warehouse or workshop: ribbed walls on a concrete base, a real pitched roof, strip windows, roller doors under a canopy. */
function warehouse(b, bd) {
    const [x, y, w, h, color] = bd;
    const z0 = footing(x, y, w, h), wall = SHED[color % SHED.length], along = w >= h, L = along ? w : h, W = along ? h : w;
    const H = 5.8 + hash(x, y, 3) * 2.2, rise = Math.min(3.2, W * 0.085), roof = shade(wall, -0.16), rib = shade(wall, -0.08), base = '#a7a196';
    // u runs along the ridge, v across it.
    const P = (u, v, yy) => along ? [x + u, z0 + yy, y + v] : [x + v, z0 + yy, y + u], dir = (u, v) => along ? [u, 0, v] : [v, 0, u];
    const bx = (u, v, yy, su, sy, sv, c) => { const p = P(u, v, yy); b.box(p[0], p[1], p[2], along ? su : sv, sy, along ? sv : su, c); };
    // A rib: a folded strip of two faces meeting in an edge.
    const ribAt = (u, v, d) => {
        const p = P(u, v, 0), t = [d[2], 0, d[0]], at = (s, o, yy) => [p[0] + t[0] * s + d[0] * o, z0 + yy, p[2] + t[2] * s + d[2] * o];
        for (const s of [-0.16, 0.16]) b.quad(at(s, 0, 0.9), at(0, 0.14, 0.9), at(0, 0.14, H - 0.1), at(s, 0, H - 0.1), [d[0] + t[0] * s * 6, 0, d[2] + t[2] * s * 6], rib);
    };
    for (const [v, n] of [[0, -1], [W, 1]]) {
        b.quad(P(0, v, 0.9), P(L, v, 0.9), P(L, v, H), P(0, v, H), dir(0, n), wall);
        // Two pitches of the roof, with an eave and panels of rooflight.
        const e = v + n * 0.5, m = W / 2, k = rise / m, up = [dir(0, n * k)[0], 1, dir(0, n * k)[2]], yy = v => H + 0.05 + rise - Math.abs(v - m) * k;
        b.quad(P(-0.35, e, yy(e)), P(L + 0.35, e, yy(e)), P(L + 0.35, m, yy(m)), P(-0.35, m, yy(m)), up, roof);
        b.quad(P(-0.35, e, yy(e)), P(L + 0.35, e, yy(e)), P(L + 0.35, e, yy(e) - 0.3), P(-0.35, e, yy(e) - 0.3), dir(0, n), shade(roof, -0.08));
        for (let u = 5; u < L - 4; u += 9) { const p = m + (v - m) * 0.35, q = m + (v - m) * 0.75; b.quad(P(u, p, yy(p) + 0.06), P(u + 1.4, p, yy(p) + 0.06), P(u + 1.4, q, yy(q) + 0.06), P(u, q, yy(q) + 0.06), up, '#c9d3d2'); }
        for (let u = 0.15; u < L; u += 2.4) ribAt(u, v, dir(0, n));
        // High strip windows between the ribs, doors with a small canopy, a company board.
        for (let u = 1.35; u < L - 2; u += 4.8) bx(u, v + n * 0.03, H - 1.1, 2.0, 0.8, 0.08, '#5f7078');
        const doors = Math.max(1, Math.floor(L / 13));
        for (let k2 = 0; k2 < doors; k2++) {
            const u = (k2 + 0.5) * L / doors;
            bx(u, v + n * 0.06, 2.1, 4.3, 4.2, 0.2, '#8b9296');
            for (let q = 0; q < 6; q++) bx(u, v + n * 0.17, 0.45 + q * 0.68, 4.3, 0.06, 0.05, '#757c81');
            bx(u, v + n * 0.65, 4.45, 5.2, 0.14, 1.3, shade(roof, -0.05));
        }
        if (n < 0) bx(L * (0.25 + 0.1 * hash(x, y, 4)), v - 0.2, H - 1.15, Math.min(7, L * 0.35), 1.2, 0.14, ['#9c4238', '#3a648f', '#3f7357', '#c08a3a'][Math.floor(hash(x, y, 9) * 4)]);
    }
    for (const [u, n] of [[0, -1], [L, 1]]) {
        b.quad(P(u, 0, 0.9), P(u, W, 0.9), P(u, W, H), P(u, 0, H), dir(n, 0), shade(wall, -0.03));
        b.quad(P(u, 0, H), P(u, W, H), P(u, W / 2, H + rise), P(u, W / 2, H + rise), dir(n, 0), shade(wall, -0.03));
        for (let v = 0.3; v < W; v += 2.4) ribAt(u, v, dir(n, 0));
        bx(u + n * 0.06, W / 2, H - 0.2, 0.1, 1.3, 2.2, '#6a6f72');       // louvred vent in the gable
    }
    bx(L / 2, W / 2, 0.1, L + 0.16, 1.7, W + 0.16, base);
}

/**
 * The walled garden round a villa of a grown town: a low rendered wall with a gate on the street side, a few trees,
 * now and then a pool. The slab is square to its own street (local x along it, the street on the low-z side).
 */
function garden(b, trees, bd) {
    const [x, y, w, h, color] = bd, t = turnOf(bd) ?? { x: x + w / 2, z: y + h / 2, a: 0, c: 1, s: 0 };
    const at = (u, v) => [t.x + t.c * u - t.s * v, t.z + t.s * u + t.c * v];   // local (u, v) from the centre to the world
    const wall = ['#efe6d6', '#e9d9bd', '#f2efe8', '#dcc6a6', '#e7d2c0', '#f0e2c8'][color % 6], hw = w / 2, hh = h / 2, gate = (hash(x, y, 2) - 0.5) * w * 0.4;
    const seg = (u0, v0, u1, v1) => {
        const [ax, az] = at(u0, v0), [bx, bz] = at(u1, v1), L = Math.hypot(bx - ax, bz - az);
        if (L < 0.3) return;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, z0 = Math.min(groundAt(ax, az), groundAt(bx, bz));
        b.box(mx, z0 + 0.55, mz, L, 1.9, 0.3, wall, -Math.atan2(bz - az, bx - ax));
        b.box(mx, z0 + 1.53, mz, L + 0.1, 0.08, 0.42, shade(wall, -0.12), -Math.atan2(bz - az, bx - ax));
    };
    seg(-hw, -hh, gate - 1.6, -hh); seg(gate + 1.6, -hh, hw, -hh);            // the street side, with its gate
    seg(hw, -hh, hw, hh); seg(hw, hh, -hw, hh); seg(-hw, hh, -hw, -hh);
    for (const s of [-1, 1]) { const [px, pz] = at(gate + s * 1.75, -hh); b.box(px, groundAt(px, pz) + 1.05, pz, 0.5, 2.3, 0.5, shade(wall, -0.06)); }
    const [gx, gz] = at(gate, -hh); b.box(gx, groundAt(gx, gz) + 0.8, gz, 3.1, 1.5, 0.06, '#3f3a36', -t.a);   // wrought-iron gate
    // Trees along the back wall and by the gate; a pool behind the house.
    for (let k = 0; k < 3; k++) {
        const u = (hash(x, y, k, 11) - 0.5) * (w - 3), v = hh - 2.2 - hash(y, x, k, 12) * 2;
        const [px, pz] = at(u, v), r = hash(px, pz, 4);
        (r < 0.4 ? palmLone : r < 0.7 ? oliveTree : cypressTree)(trees, px, groundAt(px, pz), pz);
    }
    { const [px, pz] = at(gate + (hash(x, 3) < 0.5 ? -4 : 4), -hh + 2); bush(trees, px, groundAt(px, pz) + 0.6, pz, 1.2, '#5f8a45', true); }
    if (hash(x, y, 7) < 0.45 && h > 22) {
        const [px, pz] = at((hash(x, y, 8) - 0.5) * (w - 10), hh - 6.5);
        const z0 = groundAt(px, pz);
        b.box(px, z0 + 0.06, pz, 7.4, 0.16, 4.4, '#e9e4da', -t.a);
        b.box(px, z0 + 0.1, pz, 6.4, 0.16, 3.4, '#3fa3c9', -t.a);
    }
}

const PISE = ['#c4915f', '#b98457', '#cf9f6c', '#d7b48a', '#e9dcc6', '#c78b5a'];

/** Lowest ground under a footprint: the house is sunk into slopes so it never floats. */
export function footing(x, y, w, h) {
    let z = 1e9;
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y + h / 2]]) z = Math.min(z, groundAt(px, py));
    return z;
}

const HAY = new THREE.CylinderGeometry(1.6, 1.8, 1.8, 9);
const HAY_TOP = new THREE.ConeGeometry(1.75, 1.4, 9);

/** A pisé farm: the house, a walled yard with a lean-to, haystacks and a few trees. */
function farmhouse(K, b, trees, bd) {
    const [x, y, w, h, color] = bd;
    const z0 = footing(x, y, w, h), wall = PISE[color % PISE.length], seed = hash(x, y) * 900, yard = shade(wall, -0.03);
    house(K, ruralStyle(seed, wall), x, y, w * 0.6, h, hash(x, y, 2) < 0.35 ? 2 : 1, [true, true, true, true], seed, false);
    const cx = x + w * 0.6, t = 0.4, wh = 1.9;
    b.box(cx + w * 0.2, z0 + wh / 2 - 0.5, y + t / 2, w * 0.4, wh + 1, t, yard);
    b.box(cx + w * 0.2, z0 + wh / 2 - 0.5, y + h - t / 2, w * 0.4, wh + 1, t, yard);
    b.box(x + w - t / 2, z0 + wh / 2 - 0.5, y + h * 0.3, t, wh + 1, h * 0.6, yard);
    b.box(cx + w * 0.2, z0 + 2.3, y + h * 0.16, w * 0.42, 0.14, h * 0.32, '#8a6f4e');       // lean-to of poles and reeds
    for (const u of [0.04, 0.36]) b.box(cx + w * u, z0 + 1, y + h * 0.31, 0.16, 2.7, 0.16, '#6f5840');
    for (const [dx, dz, s] of [[4, 0.5, 1], [6.5, 0.85, 0.75]]) {
        const hx = x + w + dx, hy = y + h * dz, hz = groundAt(hx, hy);
        b.add(HAY, trs(hx, hz + 0.8 * s, hy, 0.4, s, s, s), '#cfae5c'); b.add(HAY_TOP, trs(hx, hz + 2.35 * s, hy, 0.4, s, s, s), '#bf9d4e');
    }
    palmTree(trees, x - 3, groundAt(x - 3, y + 2), y + 2, 6 + hash(x) * 3);
    oliveTree(trees, x + w * 0.3, groundAt(x + w * 0.3, y + h + 4), y + h + 4);
}

function villageHouse(K, b, trees, bd) {
    const [x, y, w, h, color] = bd, seed = hash(x, y, 1) * 900;
    const wall = hash(x, y) < 0.45 ? '#ece4d5' : PISE[(color + 2) % PISE.length];
    house(K, ruralStyle(seed, wall), x, y, w, h, hash(x, y, 5) < 0.4 ? 2 : 1, [true, true, true, true], seed, false);
    if (hash(y, x, 6) < 0.5) bush(trees, x - 1.5, groundAt(x - 1.5, y + 1) + 0.5, y + 1, 1.1, '#6f8a4a');
}

function village(b, R) {
    // A little square minaret above each village (one per region with enough houses).
    const houses = R.buildings.filter(h => h[5] === 3);
    if (houses.length < 6) return;
    const [x, y] = houses[Math.floor(hash(R.ri, R.rj, 3) * houses.length)];
    const mx = x + 2, my = y + 2, z0 = footing(mx - 1.5, my - 1.5, 3, 3);
    b.box(mx, z0 + 5.5, my, 2.6, 13, 2.6, '#e7dcc8');
    b.box(mx, z0 + 12.2, my, 2.9, 0.4, 2.9, '#2e7d5b');
    b.box(mx, z0 + 13.2, my, 1.3, 1.8, 1.3, '#e7dcc8');
    b.add(new THREE.ConeGeometry(0.95, 0.9, 4).rotateY(Math.PI / 4), trs(mx, z0 + 14.55, my), '#2e7d5b');
    for (let k = 0; k < 3; k++) b.add(new THREE.SphereGeometry(0.16 - k * 0.03, 8, 6), trs(mx, z0 + 15.2 + k * 0.32, my), '#e0b030');
}
