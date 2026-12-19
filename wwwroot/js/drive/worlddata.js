// The endless world as the renderers see it: regions streamed from .NET on demand, merged into
// one road graph (nodes, edges and block landscapes keyed by grid position), and dropped again
// once the driver is far away. No three.js here: the 2D fallback renderer uses this module too.
//
// Grid: node (i, j) sits at (i * block, j * block); a region is RS x RS blocks; ids follow
// City.NodeId / City.EdgeIdOf on the .NET side.

import { readRegion } from './frame.js';
export const ZONE = { city: 0, rural: 1, mountain: 2, motorway: 3 };
/** What carries a road (Structure in City.Shape.cs): the ground, a bridge, the raised expressway, or a tunnel with its way in at A or at B. */
export const ST = { none: 0, bridge: 1, viaduct: 2, tunnelA: 3, tunnelB: 4 };
/** What fills a block other than buildings (CellFeature). */
export const FEATURE = { none: 0, park: 1, river: 2 };
/** What fills a block of a grown town (StreetNet.Ward). */
export const WARD = { land: 0, medina: 1, centre: 2, flats: 3, villas: 4, suburb: 5, works: 6, park: 7, river: 8 };
export const PORTAL_S = 28, WATER_Z = 2;   // City.PortalS; City.QuayZ - City.WaterDrop

/** The merged world. N: node id -> node, E: edge id -> edge, cells: block key -> { z: zone, u: settlement, f: feature, hill },
 *  map: region key -> what the full map shows of it (overview.js). */
export const G = {
    N: new Map(), E: new Map(), cells: new Map(), map: new Map(), org: new Map(), places: new Map(), placeCells: new Map(),
    block: 72, RS: 8, ringIn: 4.5, ringOut: 13, narrowHalf: 1.9, boxHalf: 3.5, roadHalf: 3.5, cwHalf: 1.6, sidewalk: 3,
    seed: 1, tod: 0, taxiColor: 0, signSvgs: {}, startX: 0, startY: 0,
    playerLength: 4.55, playerWidth: 1.8, playerCarModel: 0, playerGearbox: 0
};

export function initWorld(w) {
    G.N.clear(); G.E.clear(); G.cells.clear(); G.map.clear(); G.org.clear(); G.places.clear(); G.placeCells.clear();
    G.block = w.block ?? 72; G.RS = w.regionSize ?? 8;
    G.ringIn = w.ringIn ?? 4.5; G.ringOut = w.ringOut ?? 13; G.narrowHalf = w.narrowHalf ?? 1.9;
    G.boxHalf = w.boxHalf ?? 3.5; G.roadHalf = w.roadHalf ?? 3.5; G.cwHalf = w.cwHalf ?? 1.6; G.sidewalk = w.sidewalk ?? 3;
    G.seed = ((w.seed ?? 1) % 1000 + 1000) % 1000; G.tod = w.tod ?? 0; G.hour = w.hour ?? [8, 13, 18, 9.5, 22.5][G.tod] ?? 13; G.taxiColor = w.taxiColor ?? 0;
    G.signSvgs = w.signSvgs ?? {}; G.startX = w.startX ?? 0; G.startY = w.startY ?? 0;
    G.warp = w.warp ?? null;
    G.playerLength = w.playerLength ?? 4.55; G.playerWidth = w.playerWidth ?? 1.8; G.playerCarModel = w.playerCarModel ?? 0; G.playerGearbox = w.playerGearbox ?? 0;
    return G;
}

export const regionSize = () => G.RS * G.block;
export const regionKey = (ri, rj) => `${ri},${rj}`;
export const regionOf = (x, y) => [Math.floor(x / regionSize()), Math.floor(y / regionSize())];

export const nodeId = (i, j) => ((j + 8192) << 15) | (i + 8192);
export const edgeIdOf = (i, j, d) => nodeId(i, j) * 2 + d;
export const nodeAt = (i, j) => G.N.get(nodeId(i, j));
export const edgeAt = (i, j, d) => G.E.get(edgeIdOf(i, j, d));
const cellKey = (ci, cj) => (cj + 16384) * 65536 + (ci + 16384);
export const cellInfo = (ci, cj) => G.cells.get(cellKey(ci, cj));

/** Landscape of the block under (x, y): 0 town, 1 countryside, 2 mountain, 3 motorway. In a grown town, the fields round it are countryside. */
export function cellZone(x, y) {
    const p = placeAt(x, y);
    if (p) return p.w === WARD.land || p.w === WARD.river ? ZONE.rural : ZONE.city;
    const c = G.cells.get(cellKey(Math.floor(x / G.block), Math.floor(y / G.block)));
    return c ? c.z : ZONE.rural;
}

/** Settlement class of the block under (x, y), 0 outside town (1 village .. 4 big city): 2 and up is paved over.
 *  In a grown town it goes by what fills the block: the old town, the centre, flats and works are paved; villas and houses have gardens. */
export function urbanAt(x, y) {
    const c = G.cells.get(cellKey(Math.floor(x / G.block), Math.floor(y / G.block)));
    const p = placeAt(x, y);
    if (p) switch (p.w) {
        case WARD.medina: case WARD.centre: case WARD.flats: case WARD.works: return Math.max(2, c?.u ?? 2);
        case WARD.villas: case WARD.suburb: return 1;
        default: return 0;
    }
    return c ? c.u : 0;
}

// ---------------------------------------------------------------- grown towns: roads at any angle, blocks of any shape

const ORG_CELL = 24;   // City.OrgCell
const orgKey = (ci, cj) => (cj + 1e6) * 4e6 + (ci + 1e6);
/** Puts something in each index cell its box [x0, y0, x1, y1] touches. */
function file(index, box, list, item) {
    const c = index === G.org ? ORG_CELL : G.block;
    for (let cj = Math.floor(box[1] / c); cj <= Math.floor(box[3] / c); cj++)
        for (let ci = Math.floor(box[0] / c); ci <= Math.floor(box[2] / c); ci++) {
            const k = orgKey(ci, cj);
            let cell = index.get(k);
            if (!cell) index.set(k, cell = { ci, cj, n: [], e: [], p: [] });
            if (!cell[list].includes(item)) cell[list].push(item);
        }
}
const orgCell = (x, y) => G.org.get(orgKey(Math.floor(x / ORG_CELL), Math.floor(y / ORG_CELL)));

/** The block of a grown town under (x, y), if any: { w: what fills it (WARD), pts: its outline [x, y, ...] }. */
export function placeAt(x, y) {
    if (G.places.size === 0) return null;
    const cell = G.placeCells.get(orgKey(Math.floor(x / G.block), Math.floor(y / G.block)));
    if (!cell) return null;
    for (const p of cell.p) if (x >= p.box[0] && x <= p.box[2] && y >= p.box[1] && y <= p.box[3] && inPoly(p.pts, x, y)) return p;
    return null;
}

/** (x, y) lies inside the outline [x, y, ...]. */
export function inPoly(pts, x, y) {
    let inside = false;
    for (let k = 0, m = pts.length - 2; k < pts.length; m = k, k += 2) {
        const yi = pts[k + 1], yj = pts[m + 1];
        if ((yi > y) !== (yj > y) && x < (pts[m] - pts[k]) * (y - yi) / (yj - yi) + pts[k]) inside = !inside;
    }
    return inside;
}

/** The roads leaving a node, each as the edge and the way out along it. */
export const armsOf = n => incident(n).map(e => e.A === n.id ? { e, ux: e.dx, uy: e.dy } : { e, ux: -e.dx, uy: -e.dy });

/** How far (x, y) lies outside the asphalt of a grown town's junction (0 or less: on it), or null when nowhere near (City.JunctionAt). */
export function junctionOff(n, x, y) {
    if (Math.hypot(x - n.x, y - n.y) > n.box * 1.5 + 12) return null;
    if (n.bend) {
        for (const a of armsOf(n)) if ((x - n.x) * a.ux + (y - n.y) * a.uy > n.box) return null;
        return Math.abs(Math.hypot(x - n.bcx, y - n.bcy) - n.br) - n.bhalf;
    }
    const h = n.hull;
    if (!h) return null;
    let off = -1e9;
    for (let k = 0; k < h.length; k += 2) {
        const ax = h[k], ay = h[k + 1], bx = h[(k + 2) % h.length], by = h[(k + 3) % h.length];
        const l = Math.hypot(bx - ax, by - ay) || 1e-9;
        off = Math.max(off, -((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / l);
    }
    return off;
}

/** Edges meeting at a node. */
/**
 * The paved outline of a junction on the grid, counter-clockwise: the square box, narrowed where a road comes
 * in narrower than the box. Beside a narrow road the corner is cut back to its edge (at 45° to a wide road
 * coming in next to it), and a side without a road runs straight from one road's edge to the next, so that a
 * boulevard that ends as a narrow street or a country road tapers instead of stopping square.
 * Each point carries `mouth`: the direction of the road whose end it is, if it is one.
 */
export function gridOutline(n) {
    const b = n.box, arms = incident(n);
    const half = (ux, uy) => {
        const e = arms.find(e => { const s = e.A === n.id ? 1 : -1; return Math.round(e.dx * s) === ux && Math.round(e.dy * s) === uy; });
        return e ? Math.min(b, e.half) : null;
    };
    const P = (x, y, mouth) => Object.assign([n.x + x, n.y + y], { mouth });
    // A road not drawn yet (in a region still loading) would look like a closed side: keep the plain square then.
    if (arms.length < (n.deg ?? 0)) return [P(b, -b), P(b, b), P(-b, b), P(-b, -b)];
    const hE = half(1, 0), hN = half(0, 1), hW = half(-1, 0), hS = half(0, -1);
    const pts = [];
    // Each corner between two sides: the ends of the roads on either side, or the box's own corner where there are none.
    const corner = (h1, p1, h2, p2, cx, cy) => {
        if (h1 === null && h2 === null) pts.push(P(cx, cy));
        if (h1 !== null) pts.push(p1(h1));
        if (h2 !== null) pts.push(p2(h2));
    };
    corner(hS, h => P(h, -b, [0, -1]), hE, h => P(b, -h, [1, 0]), b, -b);
    corner(hE, h => P(b, h, [1, 0]), hN, h => P(h, b, [0, 1]), b, b);
    corner(hN, h => P(-h, b, [0, 1]), hW, h => P(-b, h, [-1, 0]), -b, b);
    corner(hW, h => P(-b, -h, [-1, 0]), hS, h => P(-h, -b, [0, -1]), -b, -b);
    return pts.filter((p, k) => { const q = pts[(k + 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.01; });
}

export function incident(n) {
    if (n.edges) { const out = []; for (const id of n.edges) { const e = G.E.get(id); if (e) out.push(e); } return out; }
    const out = [];
    for (const e of [edgeAt(n.i, n.j, 0), edgeAt(n.i, n.j, 1), edgeAt(n.i - 1, n.j, 0), edgeAt(n.i, n.j - 1, 1)]) if (e) out.push(e);
    return out;
}

/**
 * Merges a region from .NET into the world and returns what this region owns and draws: the used
 * nodes and the edges starting in it, its buildings, signs and parked cars.
 */
export function ingestRegion(d) {
    const RS = G.RS, i0 = d.ri * RS, j0 = d.rj * RS;
    for (const r of d.nodes) {
        G.N.set(r[0], {
            id: r[0], x: r[1], y: r[2], ctrl: r[3], majorH: r[4] === 1, deg: r[5], z: r[6], box: r[7], ring: r[8] === 1,
            zone: r[9], i: r[10], j: r[11], bend: r[12] === 1, bcx: r[13], bcy: r[14], used: r[15] === 1, settlement: r[16],
            zh: r[17] ?? r[6], zv: r[18] ?? r[6], cross: r[19] === 1, buried: r[20] === 1,
            // A roundabout's size is its box: one lane of ring round an island (large ones out in the country).
            rOut: r[7], rIn: r[7] - (G.ringOut - G.ringIn)
        });
        if (r[21] === 1) {
            // A junction of a grown town, or a gate into one: its curve, the road through, its roads, its paved outline.
            const n = G.N.get(r[0]);
            let at = 22;
            n.org = true; n.br = r[at++]; n.bhalf = r[at++];
            n.main = r.slice(at + 1, at + 1 + r[at]); at += 1 + r[at];
            n.edges = r.slice(at + 1, at + 1 + r[at]); at += 1 + r[at];
            n.hull = r[at] ? r.slice(at + 1, at + 1 + 2 * r[at]) : null;
            const pad = n.bend ? n.br + n.bhalf + 4 : n.box * 1.5 + 12;
            file(G.org, [n.x - pad, n.y - pad, n.x + pad, n.y + pad], 'n', n.id);
        }
    }
    for (const r of d.edges) {
        if (G.E.has(r[0])) continue;
        const len = Math.hypot(r[5] - r[3], r[6] - r[4]);
        const dx = (r[5] - r[3]) / len, dy = (r[6] - r[4]) / len;
        G.E.set(r[0], {
            id: r[0], A: r[1], B: r[2], ax: r[3], ay: r[4], bx: r[5], by: r[6], oneWay: r[7], limit: r[8], school: r[9] === 1,
            cw: r[10], horiz: r[11] === 1, zone: r[12], half: r[13], laneOff: r[14], lanes: r[15], shoulder: r[16],
            noOv: r[17] === 1, n0: r[18], n1: r[19], prio: r[20], slip: r[21] === 1, median: r[22] ?? 0, st: r[23] ?? 0, rail: r[24] ?? 0, reserved: r[25] ?? 0,
            works: r[26] === 1, nlat: r[27] ?? 0,
            // a speed bump, a camera and the node whose traffic it watches, a toll plaza (-1 when none)
            bump: r[28] ?? -1, cam: r[29] ?? -1, camFrom: r[30] ?? -1, toll: r[31] ?? -1,
            len, dx, dy, rx: -dy, ry: dx
        });
        if (r[1] >= ORG_BASE || r[2] >= ORG_BASE) {
            const p = r[13] + r[16] + 2;
            file(G.org, [Math.min(r[3], r[5]) - p, Math.min(r[4], r[6]) - p, Math.max(r[3], r[5]) + p, Math.max(r[4], r[6]) + p], 'e', r[0]);
        }
    }
    for (const r of d.places ?? []) {
        const key = r[1] + ',' + r[2];
        if (G.places.has(key)) continue;
        const pts = r.slice(1);
        let box = [1e9, 1e9, -1e9, -1e9];
        for (let k = 0; k < pts.length; k += 2) box = [Math.min(box[0], pts[k]), Math.min(box[1], pts[k + 1]), Math.max(box[2], pts[k]), Math.max(box[3], pts[k + 1])];
        const p = { key, w: r[0], pts, box };
        G.places.set(key, p);
        file(G.placeCells, box, 'p', p);
    }
    const W = RS + 2;
    for (let cj = 0; cj < W; cj++)
        for (let ci = 0; ci < W; ci++) {
            const k = cj * W + ci;
            G.cells.set(cellKey(i0 - 1 + ci, j0 - 1 + cj), { z: d.cells[k] ?? ZONE.rural, u: d.urban[k] ?? 0, f: d.features?.[k] ?? 0, hill: d.hills?.[k] ?? 0 });
        }
    const own = n => n && n.i >= i0 && n.i < i0 + RS && n.j >= j0 && n.j < j0 + RS;
    const nodes = [], edges = [];
    for (const r of d.nodes) { const n = G.N.get(r[0]); if (n.used && own(n)) nodes.push(n); }
    for (const r of d.edges) { const e = G.E.get(r[0]); if (own(G.N.get(e.A))) edges.push(e); }
    const size = regionSize();
    return {
        ri: d.ri, rj: d.rj, key: regionKey(d.ri, d.rj), x0: d.ri * size, y0: d.rj * size, size, i0, j0,
        nodes, edges, buildings: d.buildings ?? [], signs: d.signs ?? [], parked: d.parked ?? [], lots: d.lots ?? [], name: d.name ?? '',
        parks: d.parks ?? []
    };
}

/** Forgets the road graph far from the driver (regions more than `keep` away from region (ri, rj)). */
export function pruneWorld(ri, rj, keep) {
    const RS = G.RS;
    const far = (i, j) => Math.max(Math.abs(Math.floor(i / RS) - ri), Math.abs(Math.floor(j / RS) - rj)) > keep;
    for (const [id, n] of G.N) if (far(n.i, n.j)) G.N.delete(id);
    for (const [id, e] of G.E) if (!G.N.has(e.A) && !G.N.has(e.B)) G.E.delete(id);
    for (const k of G.cells.keys()) {
        const ci = (k % 65536) - 16384, cj = Math.floor(k / 65536) - 16384;
        if (far(ci, cj)) G.cells.delete(k);
    }
    for (const [k, c] of G.org) if (far(Math.floor(c.ci * ORG_CELL / G.block), Math.floor(c.cj * ORG_CELL / G.block))) G.org.delete(k);
    for (const [k, p] of G.places) if (far(Math.floor(p.box[0] / G.block), Math.floor(p.box[1] / G.block))) G.places.delete(k);
    for (const [k, c] of G.placeCells) if (far(c.ci, c.cj)) G.placeCells.delete(k);
}

// ---------------------------------------------------------------- road geometry shared by both renderers

export const hasNarrow = e => e.n0 >= 0;
// Toll plazas across the motorway (City.Roadside.cs): the road widens to three booth lanes each way and narrows again.
export const TOLL = { half: 15.4, full: 12, taper: 28, islandHalf: 7, barrier: 2.5, lanes: 3, laneW: 3.2, islandW: 1.6 };
/** The middle of booth lane k, from the centreline (City.TollLaneLat). */
export const tollLaneLat = k => 0.55 + TOLL.islandW + TOLL.laneW / 2 + k * (TOLL.laneW + TOLL.islandW);
/** Half width of a toll edge at s: smoothly out to the plaza and back (City.TollHalfAt). */
export function tollHalfAt(e, s) {
    const d = Math.abs(s - e.toll);
    if (d <= TOLL.full) return TOLL.half;
    if (d >= TOLL.taper) return e.half;
    const t = (TOLL.taper - d) / (TOLL.taper - TOLL.full);
    return e.half + (TOLL.half - e.half) * t * t * (3 - 2 * t);
}
// Past road works the road keeps its width: cones shut one lane (see roadWorks in terrain.js).
export const halfAt = (e, s) => e.toll >= 0 ? tollHalfAt(e, s) : hasNarrow(e) && !e.works && s >= e.n0 && s <= e.n1 ? G.narrowHalf : e.half;

/** Height of the road at a node that runs along x, or of the one along y: they differ where one passes over the other. */
export const zOn = (n, horiz) => horiz ? n.zh : n.zv;
export const isTunnel = e => e.st === ST.tunnelA || e.st === ST.tunnelB;
/** A node in mid-air: the expressway passes, and no street meets it. */
export const isUp = n => !n.cross && n.zh !== n.z;
/** The roads run straight through this node, each at its own height: there is no junction to draw. */
export const runsThrough = n => n.cross || n.buried || isUp(n);

/** Height of an edge's road at distance s from A: level in the junction boxes, an eased grade between (City.EdgeZ). */
export function edgeZ(e, s) {
    const a = G.N.get(e.A), b = G.N.get(e.B);
    if (!a || !b) { const n = a ?? b; return n ? zOn(n, e.horiz) : 0; }
    const za = zOn(a, e.horiz), zb = zOn(b, e.horiz);
    if (za === zb) return za;
    const s0 = a.box, s1 = e.len - b.box;
    const t = Math.min(1, Math.max(0, (s - s0) / (s1 - s0)));
    return za + (zb - za) * (t + (t * t * (3 - 2 * t) - t) * GRADE_EASE);
}
const GRADE_EASE = 0.4;   // City.GradeEase
const ORG_BASE = 2 ** 30;   // City.OrgNodeBase

/** The stretch of an edge, from A, that lies on the ground (empty for a viaduct): the land is shaped to it there. */
function onGround(e, s) {
    switch (e.st) {
        case ST.bridge: return s <= 12 || s >= e.len - 12;
        case ST.viaduct: return false;
        case ST.tunnelA: return s < PORTAL_S;
        case ST.tunnelB: return s > e.len - PORTAL_S;
    }
    // The upper road of a crossing comes in on a bank, and leaves it for the deck.
    if (s < OVER) { const n = G.N.get(e.A); if (n?.cross && zOn(n, e.horiz) > zOn(n, !e.horiz)) return false; }
    if (s > e.len - OVER) { const n = G.N.get(e.B); if (n?.cross && zOn(n, e.horiz) > zOn(n, !e.horiz)) return false; }
    return true;
}
/** How far from the middle of a crossing the upper road leaves the ground. */
export const OVER = 16;

/** Height of node (i, j), or of a loaded neighbour when the node itself is not loaded. */
export function nodeZ(i, j) {
    let n = nodeAt(i, j);
    if (n) return n.z;
    for (const [di, dj] of [[-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1], [1, 1]]) if ((n = nodeAt(i + di, j + dj))) return n.z;
    return 0;
}

/** Bilinear interpolation of the node heights (City.HeightAt off the road). */
export function baseZ(x, y) {
    const fx = x / G.block, fy = y / G.block;
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const z0 = nodeZ(i, j) * (1 - tx) + nodeZ(i + 1, j) * tx;
    const z1 = nodeZ(i, j + 1) * (1 - tx) + nodeZ(i + 1, j + 1) * tx;
    return z0 * (1 - ty) + z1 * ty;
}

/**
 * Nearest road at (x, y) that lies on the ground: how far beyond its corridor (carriageway plus pavement or verge, 0 = on it),
 * the road's height there, and the edge and distance along it. Bridges, viaducts and tunnels do not count: the land goes its
 * own way under or over them.
 */
export const roadInfo = (x, y) => nearRoad(x, y, true);

/** The same for every road. Where two cross at different heights: the one along x (alongX true) or y (false), else the lower one. */
export const surfaceInfo = (x, y, alongX) => nearRoad(x, y, false, alongX);

function nearRoad(x, y, ground, alongX) {
    let best = 1e9, bz = 0, onEdge = null, bs = 0;
    const fx = x / G.block, fy = y / G.block;
    const i = Math.round(fx), j = Math.round(fy), fi = Math.floor(fx), fj = Math.floor(fy);
    const o = orgCell(x, y);
    if (o) {
        // A grown town: junctions of any shape, roads at any angle.
        for (const id of o.n) {
            const m = G.N.get(id);
            if (!m || !m.used) continue;
            const d = junctionOff(m, x, y);
            if (d !== null && d < best) { best = d; bz = m.z; onEdge = null; }
        }
        for (const id of o.e) {
            const e = G.E.get(id);
            if (!e) continue;
            const px = x - e.ax, py = y - e.ay, s = px * e.dx + py * e.dy;
            if (s < 0 || s > e.len) continue;
            const a = G.N.get(e.A), b = G.N.get(e.B);
            if (a?.bend && s < a.box || b?.bend && s > e.len - b.box) continue;
            const d = Math.abs(px * e.rx + py * e.ry) - e.half - e.shoulder;
            if (d < best) { best = d; bz = edgeZ(e, s); onEdge = e; bs = s; }
        }
    }
    const n = nodeAt(i, j);
    if (n && n.used && !n.hull && !(ground && (n.buried || isUp(n)))) {
        const d = Math.max(Math.abs(x - n.x), Math.abs(y - n.y)) - n.box;
        const z = n.cross ? (ground || alongX === undefined ? Math.min(n.zh, n.zv) : zOn(n, alongX)) : n.zh;
        if (n.cross && d <= 0) return { d: 0, z, edge: null, s: 0 };
        if (d < best) { best = d; bz = z; }
    }
    for (const e of [edgeAt(fi, j, 0), edgeAt(i, fj, 1)]) {
        if (!e) continue;
        const px = x - e.ax, py = y - e.ay;
        const s = px * e.dx + py * e.dy;
        if (s < 0 || s > e.len || ground && !onGround(e, s)) continue;
        const lat = Math.abs(px * e.rx + py * e.ry);
        const h = halfAt(e, s);
        const d = lat - h - (h < e.half ? 0 : e.shoulder);
        if (ground && d > 0 && isTunnel(e)) continue;   // the cutting in front of a tunnel has banks of its own (see terrainZ)
        if (d < best) { best = d; bz = edgeZ(e, s); onEdge = e; bs = s; }
    }
    return { d: Math.max(0, best), z: bz, edge: onEdge, s: bs };
}

/** How traffic arriving along an axis (or, at a junction of a grown town, along edge e) is controlled at a node (mirrors City.ControlFor). */
export function approachControl(n, horizontal, e) {
    if (!n || n.deg <= 2) return 'free';
    const major = n.main && e ? n.main.includes(e.A === n.id ? e.B : e.A) : horizontal === n.majorH;
    switch (n.ctrl) {
        case 0: return 'right';
        case 1: return major ? 'major' : 'stop';
        case 2: return major ? 'major' : 'yield';
        case 3: return 'light';
    }
    return 'free';
}

// ---------------------------------------------------------------- fetching regions from .NET

/**
 * Keeps the region data around the driver: asks .NET for regions as they come into range (a few per
 * frame, nearest first) and forgets those left behind.
 */
export class RegionFetcher {
    constructor(dotnet) { this.dotnet = dotnet; this.data = new Map(); }

    /** Region data, fetching it now if needed (null if .NET has nothing for it). */
    get(ri, rj) {
        const key = regionKey(ri, rj);
        let R = this.data.get(key);
        if (R) return R;
        const bytes = this.dotnet.invokeMethod('Region', ri, rj);
        if (!bytes) return null;
        R = ingestRegion(readRegion(bytes));
        this.data.set(key, R);
        return R;
    }

    has(ri, rj) { return this.data.has(regionKey(ri, rj)); }

    /** Drops region data beyond `keep` regions of (ri, rj), and the road graph with it. */
    forget(ri, rj, keep) {
        let dropped = false;
        for (const [key, R] of this.data)
            if (Math.max(Math.abs(R.ri - ri), Math.abs(R.rj - rj)) > keep) { this.data.delete(key); dropped = true; }
        if (dropped) pruneWorld(ri, rj, keep + 1);
    }
}
