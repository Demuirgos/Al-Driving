// The endless world as the renderers see it: regions streamed from .NET on demand, merged into
// one road graph (nodes, edges and block landscapes keyed by grid position), and dropped again
// once the driver is far away. No three.js here: the 2D fallback renderer uses this module too.
//
// Grid: node (i, j) sits at (i * block, j * block); a region is RS x RS blocks; ids follow
// City.NodeId / City.EdgeIdOf on the .NET side.

export const ZONE = { city: 0, rural: 1, mountain: 2, motorway: 3 };

/** The merged world. N: node id -> node, E: edge id -> edge, cells: block key -> { z: zone, u: settlement }. */
export const G = {
    N: new Map(), E: new Map(), cells: new Map(),
    block: 72, RS: 8, ringIn: 5, ringOut: 11, narrowHalf: 1.9, boxHalf: 3.5, roadHalf: 3.5, cwHalf: 1.6, sidewalk: 3,
    seed: 1, tod: 0, taxiColor: 0, signSvgs: {}, startX: 0, startY: 0,
    playerLength: 4.55, playerWidth: 1.8, playerCarModel: 0
};

export function initWorld(w) {
    G.N.clear(); G.E.clear(); G.cells.clear();
    G.block = w.block ?? 72; G.RS = w.regionSize ?? 8;
    G.ringIn = w.ringIn ?? 5; G.ringOut = w.ringOut ?? 11; G.narrowHalf = w.narrowHalf ?? 1.9;
    G.boxHalf = w.boxHalf ?? 3.5; G.roadHalf = w.roadHalf ?? 3.5; G.cwHalf = w.cwHalf ?? 1.6; G.sidewalk = w.sidewalk ?? 3;
    G.seed = ((w.seed ?? 1) % 1000 + 1000) % 1000; G.tod = w.tod ?? 0; G.hour = w.hour ?? [8, 13, 18, 9.5, 22.5][G.tod] ?? 13; G.taxiColor = w.taxiColor ?? 0;
    G.signSvgs = w.signSvgs ?? {}; G.startX = w.startX ?? 0; G.startY = w.startY ?? 0;
    G.playerLength = w.playerLength ?? 4.55; G.playerWidth = w.playerWidth ?? 1.8; G.playerCarModel = w.playerCarModel ?? 0;
    return G;
}

export const regionSize = () => G.RS * G.block;
export const regionKey = (ri, rj) => `${ri},${rj}`;
export const regionOf = (x, y) => [Math.floor(x / regionSize()), Math.floor(y / regionSize())];

export const nodeId = (i, j) => ((j + 16384) << 15) | (i + 16384);
export const edgeIdOf = (i, j, d) => nodeId(i, j) * 2 + d;
export const nodeAt = (i, j) => G.N.get(nodeId(i, j));
export const edgeAt = (i, j, d) => G.E.get(edgeIdOf(i, j, d));
const cellKey = (ci, cj) => (cj + 16384) * 65536 + (ci + 16384);
export const cellInfo = (ci, cj) => G.cells.get(cellKey(ci, cj));

/** Landscape of the block under (x, y): 0 town, 1 countryside, 2 mountain, 3 motorway. */
export function cellZone(x, y) {
    const c = G.cells.get(cellKey(Math.floor(x / G.block), Math.floor(y / G.block)));
    return c ? c.z : ZONE.rural;
}

/** Settlement class of the block under (x, y), 0 outside town (1 village .. 4 big city). */
export function urbanAt(x, y) {
    const c = G.cells.get(cellKey(Math.floor(x / G.block), Math.floor(y / G.block)));
    return c ? c.u : 0;
}

/** Edges meeting at a node. */
export function incident(n) {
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
            zone: r[9], i: r[10], j: r[11], bend: r[12] === 1, bcx: r[13], bcy: r[14], used: r[15] === 1, settlement: r[16]
        });
    }
    for (const r of d.edges) {
        if (G.E.has(r[0])) continue;
        const len = Math.hypot(r[5] - r[3], r[6] - r[4]);
        const dx = (r[5] - r[3]) / len, dy = (r[6] - r[4]) / len;
        G.E.set(r[0], {
            id: r[0], A: r[1], B: r[2], ax: r[3], ay: r[4], bx: r[5], by: r[6], oneWay: r[7], limit: r[8], school: r[9] === 1,
            cw: r[10], horiz: r[11] === 1, zone: r[12], half: r[13], laneOff: r[14], lanes: r[15], shoulder: r[16],
            noOv: r[17] === 1, n0: r[18], n1: r[19], prio: r[20], slip: r[21] === 1, median: r[22] ?? 0,
            len, dx, dy, rx: -dy, ry: dx
        });
    }
    const W = RS + 2;
    for (let cj = 0; cj < W; cj++)
        for (let ci = 0; ci < W; ci++) {
            const k = cj * W + ci;
            G.cells.set(cellKey(i0 - 1 + ci, j0 - 1 + cj), { z: d.cells[k] ?? ZONE.rural, u: d.urban[k] ?? 0 });
        }
    const own = n => n && n.i >= i0 && n.i < i0 + RS && n.j >= j0 && n.j < j0 + RS;
    const nodes = [], edges = [];
    for (const r of d.nodes) { const n = G.N.get(r[0]); if (n.used && own(n)) nodes.push(n); }
    for (const r of d.edges) { const e = G.E.get(r[0]); if (own(G.N.get(e.A))) edges.push(e); }
    const size = regionSize();
    return {
        ri: d.ri, rj: d.rj, key: regionKey(d.ri, d.rj), x0: d.ri * size, y0: d.rj * size, size, i0, j0,
        nodes, edges, buildings: d.buildings ?? [], signs: d.signs ?? [], parked: d.parked ?? [], lots: d.lots ?? [], name: d.name ?? ''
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
}

// ---------------------------------------------------------------- road geometry shared by both renderers

export const hasNarrow = e => e.n0 >= 0;
export const halfAt = (e, s) => hasNarrow(e) && s >= e.n0 && s <= e.n1 ? G.narrowHalf : e.half;

/** Height of an edge's road at distance s from A: level in the junction boxes, a steady grade between (City.EdgeZ). */
export function edgeZ(e, s) {
    const a = G.N.get(e.A), b = G.N.get(e.B);
    if (!a || !b) return a?.z ?? b?.z ?? 0;
    if (a.z === b.z) return a.z;
    const s0 = a.box, s1 = e.len - b.box;
    const t = Math.min(1, Math.max(0, (s - s0) / (s1 - s0)));
    return a.z + (b.z - a.z) * t;
}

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
 * Nearest road at (x, y): how far beyond its corridor (carriageway plus pavement or verge, 0 = on it),
 * the road's height there, and the edge and distance along it.
 */
export function roadInfo(x, y) {
    let best = 1e9, bz = 0, onEdge = null, bs = 0;
    const fx = x / G.block, fy = y / G.block;
    const i = Math.round(fx), j = Math.round(fy), fi = Math.floor(fx), fj = Math.floor(fy);
    const n = nodeAt(i, j);
    if (n && n.used) {
        const d = Math.max(Math.abs(x - n.x), Math.abs(y - n.y)) - n.box;
        if (d < best) { best = d; bz = n.z; }
    }
    for (const e of [edgeAt(fi, j, 0), edgeAt(i, fj, 1)]) {
        if (!e) continue;
        const px = x - e.ax, py = y - e.ay;
        const s = px * e.dx + py * e.dy;
        if (s < 0 || s > e.len) continue;
        const lat = Math.abs(px * e.rx + py * e.ry);
        const h = halfAt(e, s);
        const d = lat - h - (h < e.half ? 0 : e.shoulder);
        if (d < best) { best = d; bz = edgeZ(e, s); onEdge = e; bs = s; }
    }
    return { d: Math.max(0, best), z: bz, edge: onEdge, s: bs };
}

/** How traffic arriving along an axis is controlled at a node (mirrors City.ControlFor). */
export function approachControl(n, horizontal) {
    if (!n || n.deg <= 2) return 'free';
    switch (n.ctrl) {
        case 0: return 'right';
        case 1: return horizontal === n.majorH ? 'major' : 'stop';
        case 2: return horizontal === n.majorH ? 'major' : 'yield';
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
        const json = this.dotnet.invokeMethod('Region', ri, rj);
        if (!json) return null;
        R = ingestRegion(JSON.parse(json));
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
