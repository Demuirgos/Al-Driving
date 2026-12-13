// The land the roads run over, one region at a time: a heightfield tile (paved where a town stands,
// fields, mountain and motorway verges elsewhere), every road with its real width and slope
// (roundabouts, bends, single-lane passages, motorway lanes), markings and safety barriers out of
// town, and what grows and stands in the fields.
//
// Heights mirror the simulation (City.EdgeZ / City.HeightAt), so cars, signs and the camera sit
// on the same road surface that the .NET side drives on. Tiles far from the driver are built
// coarse (LOD): a 16 m grid, the asphalt alone.

import { THREE, S, Builder, hash, shade, addMesh, material, cachedTexture, trs, LAYER } from './core.js';
import {
    G, ZONE, cellInfo, cellZone, urbanAt, incident, edgeZ, halfAt, hasNarrow, baseZ, roadInfo, approachControl
} from './worlddata.js';

export { ZONE, roadInfo, edgeZ, halfAt };

const CORNER_CUT = 6;       // City.CornerCut: gravel at the corners of country junctions
const BEND_R = 11;          // City.BendRadius

/** The drawn carriageway narrows over two metres into a single-lane section. */
function visHalf(e, s) {
    if (!hasNarrow(e)) return e.half;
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

const AMP = [0, 3.2, 15, 1.4];
const cellAmp = (ci, cj) => {
    const c = cellInfo(ci, cj);
    if (!c) return AMP[ZONE.rural];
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
    return landZ + (townZ - landZ) * town;
}

/** Height of whatever is underfoot at (x, y): the road (or pavement) where there is one, the land elsewhere. */
export function groundAt(x, y) {
    if (!G.N.size) return 0;
    const r = roadInfo(x, y);
    if (r.d <= 0) return r.z;
    return terrainZ(x, y, r);
}

// ---------------------------------------------------------------- terrain tiles

const FIELD = ['#c8b06a', '#b89d5e', '#91a057', '#a3835a', '#c2ab7c', '#d1bd80', '#7f9150'];
const tmpC = new THREE.Color();

function groundColor(x, y, z, slope, rd, col) {
    const c0 = cellInfo(Math.floor(x / G.block), Math.floor(y / G.block));
    const zone = c0 ? c0.z : ZONE.rural, u = c0 ? c0.u : 0;
    const n = vnoise(x / 9, y / 9) * 0.035 + vnoise(x / 41, y / 41) * 0.04;
    let c;
    if (u === 1) {
        c = col.set('#c8b089');                                      // beaten earth between village houses
        if (vnoise(x / 12, y / 12) > 0.35) c.lerp(tmpC.set('#9a9a5c'), 0.35);
    } else if (u >= 2) {
        c = col.set(u === 4 ? '#d2cdc4' : '#d8d0c2');                // paving (LOD tiles; near tiles use the slab mesh)
    } else if (zone === ZONE.mountain) {
        c = col.set('#9a6a4e');                                      // red earth
        const scrub = vnoise(x / 30 + 9, y / 30) > 0.15 && slope < 0.55;
        if (scrub) c.lerp(tmpC.set('#6d7a45'), 0.65);
        if (slope > 0.5) c.lerp(tmpC.set('#857565'), Math.min(1, (slope - 0.5) * 2.5)); // bare rock on steep ground
        if (z > 95) c.lerp(tmpC.set('#a49a8c'), Math.min(0.6, (z - 95) / 60));
    } else if (zone === ZONE.rural) {
        // Patchwork of fields, a dry fringe along the roads.
        const fi = Math.floor((x + 13) / 27 + vnoise(x / 60, y / 60) * 0.6), fj = Math.floor((y + 7) / 19);
        c = col.set(FIELD[Math.floor(h2(fi, fj) * FIELD.length)]);
        const f = ((x + 13) / 27 + vnoise(x / 60, y / 60) * 0.6) % 1;
        if (Math.abs(f) < 0.04) c.lerp(tmpC.set('#7a6a48'), 0.5); // furrow between fields
        if (rd < 7) c.lerp(tmpC.set('#b9a679'), 1 - rd / 7);
    } else if (zone === ZONE.motorway) {
        c = col.set('#b5a57c');
        if (vnoise(x / 25, y / 25) > 0.3) c.lerp(tmpC.set('#8f9a5a'), 0.5);
    } else {
        c = col.set('#cbbfa8');
    }
    return c.offsetHSL(0, 0, n);
}

function grainTexture() {
    return cachedTexture('grain', 256, 256, (cx, w, h) => {
        cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, w, h);
        for (let k = 0; k < 9000; k++) {
            const v = 200 + Math.floor(Math.random() * 55);
            cx.fillStyle = `rgba(${v},${v - 6},${v - 14},0.6)`;
            cx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
        }
    }, { repeat: true });
}

export function slabTexture() {
    return cachedTexture('slab', 256, 256, (g, w, h) => {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = 3;
        for (let k = 0; k <= 4; k++) {
            g.beginPath(); g.moveTo(k * w / 4, 0); g.lineTo(k * w / 4, h); g.stroke();
            g.beginPath(); g.moveTo(0, k * h / 4); g.lineTo(w, k * h / 4); g.stroke();
        }
    }, { repeat: true });
}

/**
 * The ground of one region: a grid (4 m near, 16 m for LOD) whose town blocks become a separate
 * paved mesh, with a skirt hanging from its rim to hide the seam against a coarser neighbour.
 * Yields between rows so the build can be spread over several frames.
 */
export function* buildTerrainTile(R, lod) {
    const step = lod ? 16 : 4, n = Math.round(R.size / step), W = n + 3;
    const H = new Float32Array(W * W), RD = new Float32Array(W * W);
    for (let j = -1; j <= n + 1; j++) {
        for (let i = -1; i <= n + 1; i++) {
            const x = R.x0 + i * step, y = R.y0 + j * step, k = (j + 1) * W + i + 1;
            const r = roadInfo(x, y);
            RD[k] = r.d;
            H[k] = r.d <= 0 && urbanAt(x, y) >= 2 ? r.z - 0.06 : terrainZ(x, y, r);
        }
        if ((j & 7) === 7) yield;
    }
    const V = (n + 1) * (n + 1), skirtV = 4 * (n + 1);
    const pos = new Float32Array((V + skirtV) * 3), nor = new Float32Array((V + skirtV) * 3);
    const col = new Float32Array((V + skirtV) * 3), uv = new Float32Array((V + skirtV) * 2), uvF = new Float32Array((V + skirtV) * 2);
    const c = new THREE.Color(), v3 = new THREE.Vector3();
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const k = j * (n + 1) + i, h = (j + 1) * W + i + 1;
        const x = R.x0 + i * step, y = R.y0 + j * step;
        const gx = (H[h + 1] - H[h - 1]) / (2 * step), gy = (H[h + W] - H[h - W]) / (2 * step);
        v3.set(-gx, 1, -gy).normalize();
        pos[k * 3] = x; pos[k * 3 + 1] = H[h]; pos[k * 3 + 2] = y;
        nor[k * 3] = v3.x; nor[k * 3 + 1] = v3.y; nor[k * 3 + 2] = v3.z;
        groundColor(x, y, H[h], Math.hypot(gx, gy), RD[h], c);
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
        uv[k * 2] = x / 6; uv[k * 2 + 1] = y / 6;
        uvF[k * 2] = x / 2; uvF[k * 2 + 1] = y / 2;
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
        uv[d * 2] = uv[k * 2]; uv[d * 2 + 1] = uv[k * 2 + 1];
    });
    const land = [], floor = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1;
        const paved = !lod && urbanAt(R.x0 + (i + 0.5) * step, R.y0 + (j + 0.5) * step) >= 2;
        (paved ? floor : land).push(a, d, b, b, d, e);
    }
    for (let q = 0; q < rim.length; q++) {
        const a = rim[q], b = rim[(q + 1) % rim.length], a2 = V + q, b2 = V + (q + 1) % rim.length;
        land.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2);                // both faces
    }
    const P = new THREE.BufferAttribute(pos, 3), N = new THREE.BufferAttribute(nor, 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', P); g.setAttribute('normal', N);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(land);
    g.computeBoundingSphere();
    addMesh(g, material('land', () => new THREE.MeshStandardMaterial({ vertexColors: true, map: grainTexture(), roughness: 1 })),
        { receive: true, layer: LAYER.plain });
    if (floor.length) {
        const f = new THREE.BufferGeometry();
        f.setAttribute('position', P); f.setAttribute('normal', N);
        f.setAttribute('uv', new THREE.BufferAttribute(uvF, 2));
        f.setIndex(floor);
        f.computeBoundingSphere();
        addMesh(f, material('floor', () => new THREE.MeshStandardMaterial({ color: '#d8d0c2', map: slabTexture(), roughness: 0.95 })),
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
function strip(b, e, s0, s1, l0, l1, y, color, { step = 4, uv = 0 } = {}) {
    if (s1 - s0 < 0.05) return;
    const ss = stations(e, s0, s1, step);
    const L0 = typeof l0 === 'function' ? l0 : () => l0, L1 = typeof l1 === 'function' ? l1 : () => l1;
    const P = (s, l) => [e.ax + e.dx * s + e.rx * l, edgeZ(e, s) + y, e.ay + e.dy * s + e.ry * l];
    for (let k = 0; k + 1 < ss.length; k++) {
        const sa = ss[k], sb = ss[k + 1];
        const pts = [P(sa, L0(sa)), P(sb, L0(sb)), P(sb, L1(sb)), P(sa, L1(sa))];
        b.quad(...pts, [0, 1, 0], color, uv ? pts.map(q => [q[0] / uv, q[2] / uv]) : null);
    }
}

/** Flat ring sector (annulus) at height y. */
function sector(b, cx, cz, r0, r1, a0, a1, y, color, uv = 0, seg = 0.12) {
    const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / seg));
    for (let k = 0; k < n; k++) {
        const t0 = a0 + (a1 - a0) * k / n, t1 = a0 + (a1 - a0) * (k + 1) / n;
        const pts = [[cx + Math.cos(t0) * r0, y, cz + Math.sin(t0) * r0], [cx + Math.cos(t1) * r0, y, cz + Math.sin(t1) * r0],
            [cx + Math.cos(t1) * r1, y, cz + Math.sin(t1) * r1], [cx + Math.cos(t0) * r1, y, cz + Math.sin(t0) * r1]];
        b.quad(...pts, [0, 1, 0], color, uv ? pts.map(q => [q[0] / uv, q[2] / uv]) : null);
    }
}

function polygon(b, pts, y, color, uv = 0) {
    for (let k = 1; k + 1 < pts.length; k++) {
        const tri = [pts[0], pts[k], pts[k + 1]].map(p => [p[0], y, p[1]]);
        b.quad(tri[0], tri[1], tri[2], tri[2], [0, 1, 0], color, uv ? [...tri, tri[2]].map(q => [q[0] / uv, q[2] / uv]) : null);
    }
}

/** Where a road's asphalt starts and ends: at the junction box, or overlapping a roundabout's ring. */
export function edgeEnds(e) {
    const a = G.N.get(e.A), b = G.N.get(e.B);
    const ea = a ? (a.ring ? G.ringOut - 1.4 : a.box) : G.boxHalf, eb = b ? (b.ring ? G.ringOut - 1.4 : b.box) : G.boxHalf;
    return [ea, e.len - eb];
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

const SHOULDER = { [ZONE.rural]: '#a9926c', [ZONE.mountain]: '#93806b', [ZONE.motorway]: '#8f8c70' };
const AS = '#4c4f56';

function asphaltTexture() {
    return cachedTexture('asphalt', 512, 512, (g, w, h) => {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
        // Large soft blotches: worn and fresh tarmac.
        for (let k = 0; k < 60; k++) {
            const x = Math.random() * w, y = Math.random() * h, r = 30 + Math.random() * 90;
            const v = Math.random() < 0.5 ? '0,0,0' : '255,255,255';
            const gr = g.createRadialGradient(x, y, 0, x, y, r);
            gr.addColorStop(0, `rgba(${v},${0.04 + Math.random() * 0.06})`); gr.addColorStop(1, `rgba(${v},0)`);
            g.fillStyle = gr;
            for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }
        }
        for (let k = 0; k < 2; k++) {
            g.fillStyle = 'rgba(0,0,0,0.13)';
            g.fillRect(Math.random() * (w - 140), Math.random() * (h - 100), 60 + Math.random() * 80, 40 + Math.random() * 60);
        }
        for (let k = 0; k < 16000; k++) {
            const v = 150 + Math.floor(Math.random() * 105);
            g.fillStyle = `rgba(${v},${v},${v},0.55)`;
            g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
        }
        g.strokeStyle = 'rgba(0,0,0,0.32)'; g.lineWidth = 1.6; g.lineCap = 'round';
        for (let k = 0; k < 7; k++) {
            let x = Math.random() * w, y = Math.random() * h, a = Math.random() * Math.PI * 2;
            g.beginPath(); g.moveTo(x, y);
            for (let i = 0; i < 14; i++) { a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
            g.stroke();
        }
    }, { repeat: true });
}

const asphaltMat = () => material('asphalt', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: asphaltTexture() }));

/** Coarse roads for a distant region: the carriageway, junctions and rings only. */
export function buildRoadsLod(R) {
    const asphalt = new Builder(), Y = 0.25;
    for (const e of R.edges) {
        const [s0, s1] = edgeEnds(e);
        strip(asphalt, e, s0, s1, -e.half, e.half, Y, AS, { step: 16, uv: 14 });
    }
    for (const n of R.nodes) {
        if (n.ring) { sector(asphalt, n.x, n.y, G.ringIn, G.ringOut, 0, Math.PI * 2, n.z + Y, AS, 14, 0.5); continue; }
        if (n.bend) {
            const arc = bendArc(n);
            if (!arc) continue;
            const half = Math.max(...incident(n).map(e => e.half));
            sector(asphalt, n.bcx, n.bcy, BEND_R - half, BEND_R + half, arc.a0, arc.a1, n.z + Y, AS, 14, 0.4);
            continue;
        }
        const b = n.box;
        polygon(asphalt, [[n.x - b, n.y - b], [n.x + b, n.y - b], [n.x + b, n.y + b], [n.x - b, n.y + b]], n.z + Y, AS, 14);
    }
    if (asphalt.count) addMesh(asphalt.build(), asphaltMat(), { receive: true, layer: LAYER.road });
}

export function* buildRoads(R) {
    const asphalt = new Builder(), verge = new Builder(), paint = new Builder(), stone = new Builder(), metal = new Builder(), green = new Builder();
    const Y = 0.02;
    let k = 0;
    for (const e of R.edges) {
        const [s0, s1] = edgeEnds(e);
        const country = e.zone !== ZONE.city;
        strip(asphalt, e, s0, s1, s => -visHalf(e, s), s => visHalf(e, s), Y, AS, { uv: 14 });
        if (country) {
            const vc = SHOULDER[e.zone] ?? SHOULDER[ZONE.rural];
            const sh = s => halfAt(e, s) < e.half ? 0 : e.shoulder;
            strip(verge, e, s0, s1, s => visHalf(e, s), s => visHalf(e, s) + sh(s), 0.012, vc);
            strip(verge, e, s0, s1, s => -visHalf(e, s) - sh(s), s => -visHalf(e, s), 0.012, vc);
            countryMarkings(paint, e, s0, s1);
            barriers(e, s0, s1, stone, metal);
        }
        if ((++k & 15) === 0) yield;
    }

    for (const n of R.nodes) {
        const zone = n.zone, country = zone !== ZONE.city;
        const edges = incident(n);
        const sh = country ? Math.max(...edges.map(e => e.zone === ZONE.city ? 0 : e.shoulder), 0) : 0;
        const vc = SHOULDER[zone] ?? SHOULDER[ZONE.rural];
        if (n.ring) {
            sector(asphalt, n.x, n.y, G.ringIn, G.ringOut, 0, Math.PI * 2, n.z + Y, AS, 14);
            if (country) sector(verge, n.x, n.y, G.ringOut, G.ringOut + sh, 0, Math.PI * 2, n.z + 0.012, vc);
            roundaboutIsland(n, stone, green);
            continue;
        }
        if (n.bend) {
            const arc = bendArc(n);
            if (!arc) continue;
            const half = Math.max(...edges.map(e => e.half));
            sector(asphalt, n.bcx, n.bcy, BEND_R - half, BEND_R + half, arc.a0, arc.a1, n.z + Y, AS, 14);
            if (country) {
                sector(verge, n.bcx, n.bcy, BEND_R + half, BEND_R + half + sh, arc.a0, arc.a1, n.z + 0.012, vc);
                sector(verge, n.bcx, n.bcy, Math.max(0.5, BEND_R - half - sh), BEND_R - half, arc.a0, arc.a1, n.z + 0.012, vc);
                bendMarkings(paint, n, arc, half, edges[0]);
                bendRail(n, arc, half + sh + 0.4, metal);
            }
            continue;
        }
        const b = n.box;
        polygon(asphalt, [[n.x - b, n.y - b], [n.x + b, n.y - b], [n.x + b, n.y + b], [n.x - b, n.y + b]], n.z + Y, AS, 14);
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
    if (green.count) addMesh(green.build(), foliageMat(), { cast: true, receive: true });
}

const foliageMat = () => material('foliage', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true }));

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
    const white = '#f0f0ea';
    const a = s0 + 0.8, z = s1 - 0.8;
    if (e.zone === ZONE.motorway) {
        for (const sgn of [-1, 1]) {
            dashes(b, e, a, z, sgn * 4.1, 0.15, 4, 10, white);                     // lane divider
            strip(b, e, a, z, sgn * 0.75 - 0.1, sgn * 0.75 + 0.1, 0.035, white, { step: 8 });   // next to the barrier
            strip(b, e, a, z, sgn * 7.6 - 0.12, sgn * 7.6 + 0.12, 0.035, white, { step: 8 });   // hard shoulder line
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
    const white = '#f0f0ea';
    const y = n.z + 0.035;
    if (e && e.oneWay === 0) sector(b, n.bcx, n.bcy, BEND_R - 0.08, BEND_R + 0.08, arc.a0, arc.a1, y, white);
    for (const r of [BEND_R - half + 0.3, BEND_R + half - 0.3]) sector(b, n.bcx, n.bcy, r - 0.07, r + 0.07, arc.a0, arc.a1, y, white);
}

/** Barrier, guardrails and the parapets of single-lane passages. */
function barriers(e, s0, s1, stone, metal) {
    const post = (x, y, z, h) => metal.box(x, z + h / 2, y, 0.12, h, 0.12, '#8c9197');
    const railAt = (sa, sb, l) => {
        const P = (s, yy) => [e.ax + e.dx * s + e.rx * l, edgeZ(e, s) + yy, e.ay + e.dy * s + e.ry * l];
        const nrm = [e.rx * Math.sign(l), 0, e.ry * Math.sign(l)];
        const ss = stations(e, sa, sb, 8);
        for (let k = 0; k + 1 < ss.length; k++) {
            const a = ss[k], b = ss[k + 1];
            metal.quad(P(a, 0.55), P(b, 0.55), P(b, 0.87), P(a, 0.87), nrm, '#c3c8cd');
            metal.quad(P(a, 0.55), P(b, 0.55), P(b, 0.87), P(a, 0.87), nrm.map(v => -v), '#9aa0a6');
        }
        for (let s = sa; s <= sb + 0.01; s += 4) post(e.ax + e.dx * s + e.rx * l, e.ay + e.dy * s + e.ry * l, edgeZ(e, s), 0.85);
    };
    if (e.zone === ZONE.motorway) {
        // Concrete median and guardrails on both sides.
        for (let s = s0 + 0.5; s < s1 - 0.5; s += 6) {
            const sb = Math.min(s + 6, s1 - 0.5), m = (s + sb) / 2;
            const x = e.ax + e.dx * m, y = e.ay + e.dy * m, z = (edgeZ(e, s) + edgeZ(e, sb)) / 2;
            stone.box(x, z + 0.42, y, sb - s, 0.84, 0.5, '#c9c6bf', -Math.atan2(e.dy, e.dx));
            stone.box(x, z + 0.12, y, sb - s, 0.24, 0.8, '#bdb9b1', -Math.atan2(e.dy, e.dx));
        }
        for (const sgn of [-1, 1]) railAt(s0 + 1, s1 - 1, sgn * (e.half + 0.5));
        return;
    }
    if (hasNarrow(e)) {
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
        const ax = n.bcx + Math.cos(t0) * (BEND_R + r), az = n.bcy + Math.sin(t0) * (BEND_R + r);
        const bx = n.bcx + Math.cos(t1) * (BEND_R + r), bz = n.bcy + Math.sin(t1) * (BEND_R + r);
        const nrm = [Math.cos(t0), 0, Math.sin(t0)];
        metal.quad([ax, n.z + 0.55, az], [bx, n.z + 0.55, bz], [bx, n.z + 0.87, bz], [ax, n.z + 0.87, az], nrm, '#c3c8cd');
        metal.quad([ax, n.z + 0.55, az], [bx, n.z + 0.55, bz], [bx, n.z + 0.87, bz], [ax, n.z + 0.87, az], nrm.map(v => -v), '#9aa0a6');
        metal.box(ax, n.z + 0.42, az, 0.12, 0.85, 0.12, '#8c9197');
        // Chevron boards on the outside of the bend.
        if (k % 3 === 1) {
            const m = (t0 + t1) / 2, cx = n.bcx + Math.cos(m) * (BEND_R + r + 0.25), cz = n.bcy + Math.sin(m) * (BEND_R + r + 0.25);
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
    const y = n.z, r = G.ringIn;
    stone.add(RING_KERB, trs(n.x, y + 0.11, n.y, 0, r, 1, r), '#d8d4cc');
    stone.add(RING_LAWN, trs(n.x, y + 0.1, n.y, 0, r - 0.05, 1, r - 0.05), '#7da35a');
    // Painted kerb stones (red and white) at the ring edge.
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const xx = n.x + Math.cos(a) * (r + 0.08), zz = n.y + Math.sin(a) * (r + 0.08);
        stone.box(xx, y + 0.12, zz, 0.12, 0.24, 1.25, Math.round(a / (Math.PI / 12)) % 2 ? '#f0f0f0' : '#c0392b', -a);
    }
    if (hash(n.x, n.y) < 0.5) {
        stone.add(new THREE.CylinderGeometry(1.8, 2.0, 0.6, 24), trs(n.x, y + 0.5, n.y), '#e3d3b4');
        stone.add(new THREE.CylinderGeometry(1.5, 1.5, 0.08, 24), trs(n.x, y + 0.82, n.y), '#3d9ad1');
        stone.add(new THREE.CylinderGeometry(0.25, 0.35, 1.4, 10), trs(n.x, y + 1.3, n.y), '#e3d3b4');
    } else {
        // A big clay pot, the region's emblem.
        stone.add(new THREE.SphereGeometry(1.1, 16, 12), trs(n.x, y + 1.25, n.y, 0, 1, 1.2, 1), '#b8673d');
        stone.add(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 16), trs(n.x, y + 2.5, n.y), '#b8673d');
        stone.add(new THREE.CylinderGeometry(1.2, 1.4, 0.4, 20), trs(n.x, y + 0.4, n.y), '#d9c9a8');
    }
    for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + 0.6, rr = r - 1.6;
        palmTree(green, n.x + Math.cos(a) * rr, y + 0.2, n.y + Math.sin(a) * rr, 5.5 + hash(n.x, i) * 2);
    }
}

/** Stop and give-way lines where a country road meets a junction or a roundabout. */
function approachLines(b, R) {
    const white = '#f0f0ea';
    for (const e of R.edges) {
        if (e.zone === ZONE.city) continue;
        for (const end of [e.A, e.B]) {
            const n = G.N.get(end);
            if (!n || !n.used || n.zone === ZONE.city && !n.ring) continue;
            const atB = end === e.B;
            if (!(e.oneWay === 0 || (e.oneWay === 1) === atB)) continue;
            const ctrl = n.ring ? 'yield' : approachControl(n, e.horiz);
            if (ctrl !== 'stop' && ctrl !== 'yield') continue;
            const [s0, s1] = edgeEnds(e);
            const s = atB ? (n.ring ? e.len - G.ringOut - 0.4 : s1 - 0.6) : (n.ring ? G.ringOut + 0.4 : s0 + 0.6);
            const sgn = atB ? 1 : -1;  // right-hand half of the road, seen by the approaching driver
            const l0 = e.oneWay !== 0 ? -e.half : 0, l1 = e.half - 0.15;
            const lo = Math.min(sgn * l0, sgn * l1), hi = Math.max(sgn * l0, sgn * l1);
            if (ctrl === 'stop') strip(b, e, s - 0.25, s + 0.25, lo, hi, 0.04, white, { step: 1 });
            else for (let l = lo; l < hi; l += 1.1) strip(b, e, s - 0.2, s + 0.2, l, Math.min(l + 0.6, hi), 0.04, white, { step: 1 });
        }
    }
}

// ---------------------------------------------------------------- vegetation, farms, villages

const TRUNK = new THREE.CylinderGeometry(0.14, 0.22, 1, 6).translate(0, 0.5, 0);
const BLOB = new THREE.IcosahedronGeometry(1, 0);
const CONE = new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
const FROND = new THREE.BoxGeometry(2.4, 0.06, 0.5).translate(1.2, 0, 0);

export function palmTree(b, x, y, z, h) {
    b.add(TRUNK, trs(x, y, z, 0, 1, h, 1), '#8a6a45');
    for (let k = 0; k < 8; k++) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, k / 8 * Math.PI * 2 + hash(x, z), -0.45, 'YXZ'));
        b.add(FROND, new THREE.Matrix4().compose(new THREE.Vector3(x, y + h, z), q, new THREE.Vector3(1, 1, 1)), k % 2 ? '#3f7d2c' : '#4f9136');
    }
}

function olive(b, x, z) {
    const y = groundAt(x, z), s = 0.8 + hash(x, z) * 0.5;
    b.add(TRUNK, trs(x, y, z, hash(z, x) * 6, 1.3 * s, 1.5 * s, 1.3 * s), '#6b5a46');
    const leaf = hash(x, z, 4) < 0.5 ? '#7c8a5c' : '#6f7f55';
    b.add(BLOB, trs(x, y + 2.0 * s, z, hash(x) * 6, 1.9 * s, 1.1 * s, 1.8 * s), leaf);
    b.add(BLOB, trs(x + 0.6 * s, y + 2.5 * s, z - 0.4 * s, hash(z) * 6, 1.2 * s, 0.8 * s, 1.2 * s), shade(leaf, 0.04));
}

function pine(b, x, z) {
    const y = groundAt(x, z), s = 0.8 + hash(x, z) * 0.7;
    b.add(TRUNK, trs(x, y - 0.3, z, 0, 1.2 * s, 2.6 * s, 1.2 * s), '#5d4632');
    const c = hash(x, z, 5) < 0.5 ? '#3d5a35' : '#46633a';
    b.add(CONE, trs(x, y + 1.6 * s, z, hash(x) * 6, 2.2 * s, 3.6 * s, 2.2 * s), c);
    b.add(CONE, trs(x, y + 3.6 * s, z, hash(z) * 6, 1.6 * s, 3.0 * s, 1.6 * s), shade(c, 0.04));
}

function eucalyptus(b, x, z) {
    const y = groundAt(x, z), s = 0.9 + hash(x, z) * 0.5;
    b.add(TRUNK, trs(x, y, z, 0, 1.2 * s, 7 * s, 1.2 * s), '#cdbfa8');
    b.add(BLOB, trs(x, y + 7.5 * s, z, hash(x) * 6, 2.3 * s, 2.8 * s, 2.3 * s), '#6f8a5f');
    b.add(BLOB, trs(x + 0.8, y + 9 * s, z + 0.4, hash(z) * 6, 1.5 * s, 2 * s, 1.5 * s), '#7a9466');
}

function rock(b, x, z) {
    const y = groundAt(x, z), s = 0.5 + hash(x, z) * 1.4;
    b.add(BLOB, trs(x, y + s * 0.3, z, hash(x, z, 2) * 6, s * 1.3, s * 0.8, s), hash(z, x) < 0.5 ? '#8f7f71' : '#9a7462');
}

function clearOf(R, x, z, d, buildings) {
    const r = roadInfo(x, z);
    if (r.d < d) return false;
    for (const s of R.signs) if (Math.abs(s.x - x) < 3 && Math.abs(s.y - z) < 3) return false;
    for (const [bx, by, bw, bh] of buildings) if (x > bx - 4 && x < bx + bw + 4 && z > by - 4 && z < by + bh + 4) return false;
    return true;
}

/** Olive groves, lone trees, pine forest, roadside eucalyptus, farms and village houses of one region. */
export function* buildCountryside(R) {
    const trees = new Builder(), rocks = new Builder(), farm = new Builder();
    const bld = R.buildings.filter(b => b[5] === 2 || b[5] === 3);
    const sheds = R.buildings.filter(b => b[5] === 4);
    const B = G.block;
    for (let cj = R.j0; cj < R.j0 + G.RS; cj++) {
        for (let ci = R.i0; ci < R.i0 + G.RS; ci++) {
            const cell = cellInfo(ci, cj);
            if (!cell || cell.u >= 2) continue;
            const zone = cell.z, x0 = ci * B, y0 = cj * B;
            const r = hash(ci, cj, G.seed);
            if (zone === ZONE.rural) {
                if (r < 0.5) {
                    // Olive grove in rows.
                    const ang = hash(ci, cj, 2) < 0.5 ? 0 : Math.PI / 2;
                    for (let u = 9; u < B - 6; u += 8) for (let v = 9; v < B - 6; v += 7.5) {
                        const x = x0 + (ang ? v : u) + (hash(u, v, ci) - 0.5) * 1.5, z = y0 + (ang ? u : v) + (hash(v, u, cj) - 0.5) * 1.5;
                        if (clearOf(R, x, z, 4, bld)) olive(trees, x, z);
                    }
                } else if (r < 0.75) {
                    // A few lone trees in the fields.
                    for (let k = 0; k < 6; k++) {
                        const x = x0 + 10 + hash(ci, cj, k) * (B - 20), z = y0 + 10 + hash(cj, ci, k) * (B - 20);
                        if (clearOf(R, x, z, 5, bld)) (k % 3 ? olive : eucalyptus)(trees, x, z);
                    }
                }
            } else if (zone === ZONE.mountain) {
                for (let u = 4; u < B; u += 7) for (let v = 4; v < B; v += 7) {
                    const x = x0 + u + (hash(u, v, ci, 1) - 0.5) * 5, z = y0 + v + (hash(v, u, cj, 2) - 0.5) * 5;
                    const dense = vnoise(x / 40, z / 40);
                    const p = hash(x, z, 9);
                    if (p < 0.25 + dense * 0.35 && clearOf(R, x, z, 3.5, bld)) pine(trees, x, z);
                    else if (p > 0.9 && clearOf(R, x, z, 2.5, bld)) rock(rocks, x, z);
                }
            } else if (zone === ZONE.motorway) {
                // Eucalyptus windbreaks a little off the carriageway.
                for (let k = 0; k < 10; k++) {
                    const x = x0 + hash(ci, cj, k, 3) * B, z = y0 + hash(cj, ci, k, 4) * B;
                    const d = roadInfo(x, z).d;
                    if (d > 5 && d < 22 && clearOf(R, x, z, 5, bld)) eucalyptus(trees, x, z);
                }
            }
        }
        yield;
    }
    for (const b of bld) (b[5] === 2 ? farmhouse : villageHouse)(farm, trees, b);
    for (const b of sheds) warehouse(farm, b);
    village(farm, R);
    if (trees.count) addMesh(trees.build(), foliageMat(), { cast: true, receive: true });
    if (rocks.count) addMesh(rocks.build(), material('rock', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })), { cast: true, receive: true });
    if (farm.count) addMesh(farm.build(), material('farm', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })), { cast: true, receive: true });
}

/** Distant farms and village houses as plain blocks. */
export function buildCountrysideLod(R, b) {
    for (const bd of R.buildings) {
        const [x, y, w, h, color, kind] = bd;
        if (kind === 4) { const z0 = footing(x, y, w, h); b.box(x + w / 2, z0 + 3.5, y + h / 2, w, 9, h, SHED[color % SHED.length]); continue; }
        if (kind !== 2 && kind !== 3) continue;
        const z0 = footing(x, y, w, h), H = 3.4;
        b.box(x + w / 2, z0 + (H - 1) / 2, y + h / 2, kind === 2 ? w * 0.6 : w, H + 1, h, kind === 3 && hash(x, y) < 0.45 ? '#efe8dc' : PISE[color % PISE.length]);
    }
}

// Warehouses: painted steel cladding (grey, pale blue, cream, sand) and the odd company blue.
const SHED = ['#c9ccd0', '#aebfcc', '#e3dccb', '#cdbb98', '#b7babd', '#7f9fb8'];

/** A warehouse or workshop: a tall clad shed with vertical ribs, roller doors on the yard side, a low-pitched roof and a sign. */
function warehouse(b, bd) {
    const [x, y, w, h, color] = bd;
    const z0 = footing(x, y, w, h), wall = SHED[color % SHED.length];
    const H = 6.5 + hash(x, y, 3) * 2.5;
    b.box(x + w / 2, z0 + (H - 1) / 2, y + h / 2, w, H + 1, h, wall);
    // A shallow ridge roof, a shade darker, and a concrete plinth.
    const along = w >= h;
    const roof = shade(wall, -0.12);
    if (along) {
        b.box(x + w / 2, z0 + H + 0.45, y + h * 0.27, w + 0.3, 0.25, h * 0.56, roof, 0);
        b.box(x + w / 2, z0 + H + 0.45, y + h * 0.73, w + 0.3, 0.25, h * 0.56, roof, 0);
        b.box(x + w / 2, z0 + H + 0.7, y + h / 2, w + 0.3, 0.3, 0.6, shade(roof, -0.05));
    } else {
        b.box(x + w * 0.27, z0 + H + 0.45, y + h / 2, w * 0.56, 0.25, h + 0.3, roof);
        b.box(x + w * 0.73, z0 + H + 0.45, y + h / 2, w * 0.56, 0.25, h + 0.3, roof);
        b.box(x + w / 2, z0 + H + 0.7, y + h / 2, 0.6, 0.3, h + 0.3, shade(roof, -0.05));
    }
    b.box(x + w / 2, z0 + 0.1, y + h / 2, w + 0.12, 1.2, h + 0.12, '#9a958c');
    // Ribs of the cladding every 1.2 m, and roller doors with a lintel on the two long sides.
    const rib = shade(wall, -0.07), door = '#5d6166', lintel = '#3f4347';
    const faces = along ? [[y, -1], [y + h, 1]] : [[x, -1], [x + w, 1]];
    const L = along ? w : h;
    for (const [at, n] of faces) {
        for (let s = 0.6; s < L - 0.3; s += 1.2) {
            if (along) b.box(x + s, z0 + H / 2, at + n * 0.04, 0.12, H - 0.3, 0.1, rib);
            else b.box(at + n * 0.04, z0 + H / 2, y + s, 0.1, H - 0.3, 0.12, rib);
        }
        const doors = Math.max(1, Math.floor(L / 12));
        for (let k = 0; k < doors; k++) {
            const c = (k + 0.5) * L / doors, dw = 4.2, dh = 4.6;
            if (along) {
                b.box(x + c, z0 + dh / 2, at + n * 0.1, dw, dh, 0.12, door);
                b.box(x + c, z0 + dh + 0.2, at + n * 0.14, dw + 0.5, 0.35, 0.16, lintel);
            } else {
                b.box(at + n * 0.1, z0 + dh / 2, y + c, 0.12, dh, dw, door);
                b.box(at + n * 0.14, z0 + dh + 0.2, y + c, 0.16, 0.35, dw + 0.5, lintel);
            }
        }
        // A company sign high on the first face.
        if (n < 0) {
            const sc = ['#c0392b', '#1f5fae', '#1d7a4a', '#e0a21b'][Math.floor(hash(x, y, 9) * 4)];
            if (along) b.box(x + L * 0.3, z0 + H - 1.1, at - 0.16, Math.min(8, L * 0.4), 1.1, 0.1, sc);
            else b.box(at - 0.16, z0 + H - 1.1, y + L * 0.3, 0.1, 1.1, Math.min(8, L * 0.4), sc);
        }
    }
}

const PISE = ['#c4915f', '#b98457', '#cf9f6c', '#d7b48a', '#e9dcc6', '#c78b5a'];

/** Lowest ground under a footprint: the house is sunk into slopes so it never floats. */
export function footing(x, y, w, h) {
    let z = 1e9;
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y + h / 2]]) z = Math.min(z, groundAt(px, py));
    return z;
}

function cube(b, x, y, w, h, z0, H, wall) {
    // Walls go a metre into the ground to cover the slope.
    b.box(x + w / 2, z0 + (H - 1) / 2, y + h / 2, w, H + 1, h, wall);
    b.box(x + w / 2, z0 + H + 0.25, y + h / 2, w + 0.1, 0.5, h + 0.1, shade(wall, -0.04));   // parapet band
    b.box(x + w / 2, z0 + H + 0.02, y + h / 2, w - 0.6, 0.06, h - 0.6, shade(wall, -0.15));  // roof inside
}

function windows(b, x, y, w, h, z0, H, door) {
    const faces = [[x, y, x + w, y, 0, -1], [x + w, y + h, x, y + h, 0, 1], [x, y + h, x, y, -1, 0], [x + w, y, x + w, y + h, 1, 0]];
    faces.forEach(([ax, ay, bx, by, nx, ny], fi) => {
        const L = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / L, ty = (by - ay) / L, yaw = -Math.atan2(ty, tx);
        const n = Math.max(1, Math.floor(L / 4));
        for (let k = 0; k < n; k++) {
            const s = (k + 0.5) * L / n, cx = ax + tx * s + nx * 0.03, cy = ay + ty * s + ny * 0.03;
            if (fi === 0 && k === Math.floor(n / 2)) b.box(cx, z0 + 1.05, cy, 1.1, 2.1, 0.08, door, yaw);
            else b.box(cx, z0 + H * 0.62, cy, 0.6, 0.75, 0.08, '#2e2620', yaw);
        }
    });
}

const HAY = new THREE.CylinderGeometry(1.6, 1.8, 1.8, 12);
const HAY_TOP = new THREE.ConeGeometry(1.7, 1.4, 12);

function farmhouse(b, trees, bd) {
    const [x, y, w, h, color] = bd;
    const z0 = footing(x, y, w, h), wall = PISE[color % PISE.length];
    const H = 3.4 + hash(x, y) * 0.8;
    cube(b, x, y, w * 0.6, h, z0, H, wall);
    windows(b, x, y, w * 0.6, h, z0, H, '#3b6ea5');
    // Courtyard wall with a gate, and a haystack.
    const cx = x + w * 0.6, t = 0.35, wh = 1.8;
    b.box(cx + w * 0.2, z0 + wh / 2 - 0.5, y + t / 2, w * 0.4, wh + 1, t, shade(wall, 0.03));
    b.box(cx + w * 0.2, z0 + wh / 2 - 0.5, y + h - t / 2, w * 0.4, wh + 1, t, shade(wall, 0.03));
    b.box(x + w - t / 2, z0 + wh / 2 - 0.5, y + h * 0.3, t, wh + 1, h * 0.6, shade(wall, 0.03));
    const hx = x + w + 4, hy = y + h / 2;
    const hz = groundAt(hx, hy);
    b.add(HAY, trs(hx, hz + 0.9, hy), '#d9b860');
    b.add(HAY_TOP, trs(hx, hz + 2.5, hy), '#cfae55');
    palmTree(trees, x - 3, groundAt(x - 3, y + 2), y + 2, 6 + hash(x) * 3);
}

function villageHouse(b, trees, bd) {
    const [x, y, w, h, color] = bd;
    const z0 = footing(x, y, w, h);
    const wall = hash(x, y) < 0.45 ? '#efe8dc' : PISE[(color + 2) % PISE.length];
    const H = 3.2 + hash(y, x) * 0.6;
    cube(b, x, y, w, h, z0, H, wall);
    windows(b, x, y, w, h, z0, H, hash(x, 3) < 0.5 ? '#2f6db5' : '#2e7d5b');
    if (hash(x, y, 5) < 0.6) {   // an upper room on part of the roof
        const uw = w * 0.5, uh = h * 0.55;
        cube(b, x + w - uw, y, uw, uh, z0 + H, 2.8, wall);
        windows(b, x + w - uw, y, uw, uh, z0 + H, 2.8, '#2e2620');
    }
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
