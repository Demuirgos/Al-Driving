// Town houses. The simulation plans each block as a few deep slabs; here every slab becomes a row of real buildings, each on
// its own plot with its own footing, height and owner: town houses with an upper floor over the street, plain concrete blocks with
// garages and balconies, white apartment buildings with a set-back top floor. Openings are cut into the walls, not painted on them;
// what stands in them (casements, shutters, doors, shop fronts) comes from one small atlas, tinted per house.

import { THREE, S, NIGHT, Builder, hash, shade, addMesh, material, facet, cachedTexture, LAYER } from './core.js';
import { groundAt as groundAtWorld } from './terrain.js';
import { roadInfo as roadInfoWorld, ZONE } from './worlddata.js';
import { cutaway, LOOK, lowRise } from './diorama.js';

// A building of a grown town stands at an angle. It is drawn square to the axes round its own centre, then turned:
// while it is drawn, the ground and the streets are looked up where its points will end up.
let XF = null;
const toWorld = (x, z) => XF ? [XF.x + XF.c * (x - XF.x) - XF.s * (z - XF.z), XF.z + XF.s * (x - XF.x) + XF.c * (z - XF.z)] : [x, z];
const groundAt = (x, z) => groundAtWorld(...toWorld(x, z));
const roadInfo = (x, z) => roadInfoWorld(...toWorld(x, z));
/** The turn of a slab [x, z, w, h, ..., angle]: about its centre, or null when it is square to the axes. */
export const turnOf = bd => bd[7] ? { x: bd[0] + bd[2] / 2, z: bd[1] + bd[3] / 2, a: bd[7], c: Math.cos(bd[7]), s: Math.sin(bd[7]) } : null;
/** Draws with fn() as if the slab were square to the axes, into the builders given, and turns what was drawn. */
export function turned(t, builders, fn) {
    if (!t) return fn();
    const from = builders.map(b => b.mark());
    XF = t;
    try { return fn(); } finally { XF = null; builders.forEach((b, k) => b.turn(from[k], t.x, t.z, t.a)); }
}

export const GROUND_H = 3.6, FLOOR_H = 3.1;

// ---------------------------------------------------------------- atlas

const AW = 1024, AH = 1408, CELL = 256, SIGNS = 1280;
const SHOPS = [
    ['Café', 'مقهى', '#6b3a22'], ['Pharmacie', 'صيدلية', '#1d7a48'], ['Boulangerie', 'مخبزة', '#a85f26'],
    ['Hanout', 'حانوت', '#a8352b'], ['Restaurant', 'مطعم', '#7d2f3a'], ['Librairie', 'مكتبة', '#285a94'],
    ['Téléboutique', 'هاتف عمومي', '#34495a'], ['Banque', 'بنك', '#174a68']
];
// What a cell shows: [column, row]. Painted pale where the house's own colour should tint it.
const AT = {
    plain: [0, 0], louvre: [1, 0], casement: [2, 0], french: [3, 0], sliding: [0, 1], screen: [1, 1], grille: [2, 1], small: [3, 1],
    door: [0, 2], metal: [1, 2], roller: [2, 2], garage: [3, 2], shopA: [0, 3], shopB: [1, 3], shopC: [2, 3], shopD: [3, 3],
    farWindow: [0, 4], farDoor: [1, 4], farShop: [2, 4], farFrench: [3, 4]      // whole bays, for houses seen from afar
};
const GLASS = '#4f616d', GLASS_HI = '#647985', LIT = '#e8b878';

/** Paints one cell, by day (glow false) or as the light it gives off by night. */
function paintCell(g, name, glow) {
    const [cx, cy] = AT[name], X = cx * CELL, Y = cy * CELL, C = CELL;
    const r = (c, x, y, w, h) => { g.fillStyle = glow ? '#000' : c; g.fillRect(X + x, Y + y, w, h); };
    const pane = (x, y, w, h) => {
        g.fillStyle = glow ? LIT : GLASS; g.fillRect(X + x, Y + y, w, h);
        if (glow) return;
        // One slanting facet of sky in each pane.
        g.fillStyle = GLASS_HI; g.beginPath(); g.moveTo(X + x, Y + y); g.lineTo(X + x + w, Y + y); g.lineTo(X + x, Y + y + h * 0.7); g.fill();
    };
    r('#ffffff', 0, 0, C, C);
    const frame = '#ece7dc', dark = '#2f3336';
    if (name === 'louvre') {
        r('#e2e2e2', 0, 0, C, C);
        for (let y = 20; y < C - 14; y += 22) {
            if (y > 116 && y < 138) continue;
            r('#b4b4b4', 22, y, C - 44, 11); r('#f6f6f6', 22, y + 11, C - 44, 4);
        }
        r('#c4c4c4', 0, 0, 8, C); r('#c4c4c4', C - 8, 0, 8, C);
    } else if (name === 'casement') {
        r(frame, 0, 0, C, C);
        for (const x of [14, 136]) { pane(x, 14, 106, 62); pane(x, 88, 106, 154); }
        r('#d9d2c2', 14, 88, 26, 154); r('#d9d2c2', 216, 88, 26, 154);          // curtains
    } else if (name === 'french') {
        r(frame, 0, 0, C, C);
        for (const x of [14, 136]) { pane(x, 10, 106, 30); pane(x, 48, 106, 130); r('#d8d2c5', x + 8, 190, 90, 54); }
    } else if (name === 'sliding') {
        r('#c9cdd0', 0, 0, C, C); pane(10, 10, 112, 236); pane(130, 10, 116, 236);
        r('#e6dfd0', 130, 10, 44, 236);
    } else if (name === 'screen') {
        // Moucharabieh: a carved lattice.
        r('#7a5334', 0, 0, C, C);
        g.fillStyle = glow ? '#5b4226' : '#3c2a1c';
        for (let y = 14; y < C - 10; y += 24) for (let x = 14; x < C - 10; x += 24) {
            g.beginPath(); g.moveTo(X + x + 8, Y + y); g.lineTo(X + x + 16, Y + y + 8); g.lineTo(X + x + 8, Y + y + 16); g.lineTo(X + x, Y + y + 8); g.fill();
        }
        r('#94683f', 124, 0, 8, C); r('#94683f', 0, 122, C, 8);
    } else if (name === 'grille') {
        r(frame, 0, 0, C, C); pane(12, 12, 112, 232); pane(132, 12, 112, 232);
        for (let x = 24; x < C; x += 34) r(dark, x, 0, 6, C);
        for (const y of [60, 128, 196]) r(dark, 0, y, C, 6);
    } else if (name === 'small') {
        r(frame, 0, 0, C, C); pane(24, 24, 208, 208);
    } else if (name === 'door') {
        r('#dadada', 0, 0, C, C);
        for (const x of [20, 138]) for (const [y, h] of [[16, 60], [90, 70], [174, 64]]) { r('#a6a6a6', x, y, 98, h); r('#ececec', x + 8, y + 8, 82, h - 16); }
        r('#8a8a8a', 125, 0, 6, C); r('#b8933c', 108, 150, 12, 12); r('#b8933c', 136, 150, 12, 12);
    } else if (name === 'metal') {
        r('#d4d4d4', 0, 0, C, C); r('#9c9c9c', 0, 60, C, 5); r('#9c9c9c', 0, 190, C, 5); r('#9c9c9c', 126, 60, 5, C);
        pane(26, 14, 92, 38); pane(138, 14, 92, 38); r('#555555', 108, 130, 10, 26);
    } else if (name === 'roller') {
        r('#c2c6c9', 0, 0, C, C);
        for (let y = 8; y < C; y += 16) r('#a3a8ac', 0, y, C, 5);
        r('#8d9296', 0, 244, C, 12);
    } else if (name === 'garage') {
        r('#d2d2d2', 0, 0, C, C);
        for (let y = 0; y < C; y += 51) { r('#a8a8a8', 0, y, C, 5); for (let x = 12; x < C; x += 62) r('#e4e4e4', x, y + 13, 46, 28); }
    } else if (name === 'farWindow') { r('#d5cfc3', 88, 70, 84, 120); pane(94, 76, 72, 106); r('#f6f2e8', 84, 182, 92, 8); }
    else if (name === 'farFrench') { r('#d5cfc3', 82, 60, 96, 196); pane(88, 66, 84, 130); r('#55585a', 46, 176, 168, 5); for (let x = 48; x < 214; x += 12) r('#55585a', x, 180, 4, 64); r('#cfc8ba', 40, 242, 180, 14); }
    else if (name === 'farDoor') { r('#8d7a66', 80, 84, 96, 172); r('#6f5c49', 126, 84, 5, 172); r('#c9c2b4', 72, 76, 112, 8); }
    else if (name === 'farShop') { r('#8f4a3c', 20, 44, 216, 26); r('#e0d6c2', 20, 70, 216, 18); g.fillStyle = glow ? '#c9965a' : '#48443f'; g.fillRect(X + 26, Y + 88, 204, 168); r('#8f8272', 26, 150, 140, 6); r('#8f8272', 26, 204, 140, 6); r('#d8d0c0', 168, 88, 8, 168); }
    else if (name.startsWith('shop')) {
        // A shop front: goods on their shelves behind the pane, a stall riser, a glazed or open door.
        const k = 'ABCD'.indexOf(name[4]);
        const goods = [['#b5493a', '#d8a53a', '#4d7c4a', '#e6dcc4'], ['#4a7590', '#d9d2c2', '#b5633a', '#7a4d63'], ['#c98f4a', '#e3c88a', '#8c5a34', '#b5493a'], ['#8fb3bd', '#e9e6dc', '#6d8f6a', '#c9b48a']][k];
        g.fillStyle = glow ? '#c9965a' : '#3a3835'; g.fillRect(X, Y, C, C);
        for (let s = 0; s < 3; s++) for (let i = 0; i < 7; i++) {
            const x = 12 + i * 22, h = 20 + ((x * 7 + s * 13 + k * 31) % 22);
            g.fillStyle = goods[(i + s + k) % 4]; g.fillRect(X + x, Y + 92 + s * 52 - h, 17, h);
        }
        for (let s = 0; s < 3; s++) r('#8f8272', 8, 92 + s * 52, 156, 6);
        r('#6c5b49', 0, 222, 168, 34); r(frame, 168, 0, 8, C); r(frame, 0, 0, C, 10); r(frame, 0, 0, 8, C); r(frame, C - 8, 0, 8, C);
        if (k === 3) { r(GLASS, 182, 16, 62, 200); r('#6c5b49', 182, 216, 62, 40); } else r('#24211f', 182, 16, 62, 240);
    }
}

function paintSigns(g, glow) {
    SHOPS.forEach(([fr, ar, bg], i) => {
        const x = (i % 4) * 256, y = SIGNS + Math.floor(i / 4) * 64;
        g.fillStyle = bg; g.fillRect(x, y, 256, 64);
        g.fillStyle = glow ? '#cfc6b4' : '#f6f1e6'; g.textBaseline = 'middle';
        g.font = 'bold 25px Georgia, serif'; g.textAlign = 'left'; g.direction = 'ltr'; g.fillText(fr, x + 12, y + 34, 130);
        g.font = 'bold 27px "Segoe UI", Tahoma, Arial'; g.textAlign = 'right'; g.direction = 'rtl'; g.fillText(ar, x + 246, y + 32, 100);
        g.direction = 'ltr';
    });
}
const atlas = glow => cachedTexture(glow ? 'facade-glow' : 'facades', AW, AH, g => {
    g.fillStyle = glow ? '#000' : '#fff'; g.fillRect(0, 0, AW, AH);
    for (const name of Object.keys(AT)) paintCell(g, name, glow);
    paintSigns(g, glow);
});
const UV = {};
for (const [name, [c, r]] of Object.entries(AT)) UV[name] = [(c * CELL + 4) / AW, 1 - ((r + 1) * CELL - 4) / AH, ((c + 1) * CELL - 4) / AW, 1 - (r * CELL + 4) / AH];
const signUV = i => [((i % 4) * 256 + 2) / AW, 1 - (SIGNS + Math.floor(i / 4) * 64 + 62) / AH, ((i % 4 + 1) * 256 - 2) / AW, 1 - (SIGNS + Math.floor(i / 4) * 64 + 2) / AH];
const PLAIN = [[0.03, 0.97], [0.03, 0.97], [0.03, 0.97], [0.03, 0.97]];

/** The one material of every house: by night the openings whose tag is set light up. */
function houseMaterial() {
    return material('facade', () => {
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas(false), roughness: 0.92, emissive: '#ffffff', emissiveMap: atlas(true) });
        m.onBeforeCompile = sh => {
            sh.uniforms.uNight = NIGHT;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute float tag;\nvarying float vTag;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag = tag;');
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vTag;\nuniform float uNight;')
                .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uNight * vTag;');
        };
        m.customProgramCacheKey = () => 'facade-night';
        return cutaway(m);
    });
}

function railingTexture() {
    return cachedTexture('railing', 128, 96, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#2b2e31';
        g.fillRect(0, 0, w, 9); g.fillRect(0, h - 7, w, 7); g.fillRect(0, 22, w, 4);
        for (let x = 4; x < w; x += 16) g.fillRect(x, 0, 5, h);
    }, { repeat: true });
}

// ---------------------------------------------------------------- pieces

/** The builders a set of houses goes into: walls (with everything solid) and wrought iron. */
export function houseKit() {
    const K = { w: new Builder(), r: new Builder() };
    K.w.tagged = true;
    return K;
}
export function addHouses(K) {
    const m = K.w.count ? addMesh(K.w.build(), houseMaterial(), { cast: true, receive: true }) : null;
    if (K.r.count) addMesh(K.r.build(), material('railing', () => cutaway(new THREE.MeshStandardMaterial({ map: railingTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }))), { cast: true });
    return m;
}

/** A vertical plane to build on: s along it, y up, o out of it. */
function face(x0, z0, x1, z1, nx, nz) {
    const L = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / L, tz = (z1 - z0) / L;
    return { L, nx, nz, tx, tz, P: (s, y, o = 0) => [x0 + tx * s + nx * o, y, z0 + tz * s + nz * o] };
}
/** The four walls of a rectangle, clockwise from the north: north, east, south, west. */
const walls = (x, z, w, h) => [face(x, z, x + w, z, 0, -1), face(x + w, z, x + w, z + h, 1, 0), face(x + w, z + h, x, z + h, 0, 1), face(x, z + h, x, z, -1, 0)];

/** A flat rectangle on a face, showing an atlas cell (walls run clockwise, so the tangent points to the viewer's left). */
function panel(b, F, s0, s1, y0, y1, o, color, uv = null) {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    b.quad(F.P(s0, y0, o), F.P(s1, y0, o), F.P(s1, y1, o), F.P(s0, y1, o), [F.nx, 0, F.nz], color,
        uv ? [[uv[2], uv[1]], [uv[0], uv[1]], [uv[0], uv[3]], [uv[2], uv[3]]] : PLAIN);
}
/** A slab standing out of a face from o0 to o1: front, top, underside and ends, no back. */
function slab(b, F, s0, s1, y0, y1, o0, o1, color, { under = true, ends = true } = {}) {
    panel(b, F, s0, s1, y0, y1, o1, color);
    b.quad(F.P(s0, y1, o0), F.P(s1, y1, o0), F.P(s1, y1, o1), F.P(s0, y1, o1), [0, 1, 0], color, PLAIN);
    if (under) b.quad(F.P(s0, y0, o0), F.P(s1, y0, o0), F.P(s1, y0, o1), F.P(s0, y0, o1), [0, -1, 0], color, PLAIN);
    if (ends) for (const [s, d] of [[s0, -1], [s1, 1]])
        b.quad(F.P(s, y0, o0), F.P(s, y0, o1), F.P(s, y1, o1), F.P(s, y1, o0), [F.tx * d, 0, F.tz * d], color, PLAIN);
}
/** A sloping sheet from the wall (height y1) down to distance o (height y0), with its darker underside. */
function sheet(b, F, s0, s1, y1, y0, o, color, under) {
    const Q = [F.P(s0, y1, 0.04), F.P(s1, y1, 0.04), F.P(s1, y0, o), F.P(s0, y0, o)], k = (y1 - y0) / o, n = Math.hypot(k, 1);
    b.quad(...Q, [F.nx * k / n, 1 / n, F.nz * k / n], color, PLAIN);
    b.quad(...Q, [-F.nx * k / n, -1 / n, -F.nz * k / n], under, PLAIN);
}

/**
 * A stretch of wall from s0 to s1 with one opening in it: { w, h, sill, uv, tint, deep, side (shutter colour), arch, tag }.
 * The wall is laid around the hole, so nothing overlaps; a deep opening gets its reveals.
 */
function bay(b, F, s0, s1, y0, y1, st, f, op) {
    // The foot of the ground floor is painted in a darker band, as most are.
    const wall = (a, c, lo, hi) => {
        if (f > 0 || !st.dado || lo >= y0 + st.dado) return panel(b, F, a, c, lo, hi, 0, st.wall);
        const m = Math.min(hi, y0 + st.dado);
        panel(b, F, a, c, lo, m, 0, st.foot); panel(b, F, a, c, m, hi, 0, st.wall);
    };
    if (!op) return wall(s0, s1, y0, y1);
    const w = Math.min(op.w, s1 - s0 - 0.3), m = (s0 + s1) / 2, a = m - w / 2, c = m + w / 2, lo = y0 + op.sill, hi = Math.min(lo + op.h, y1 - 0.15);
    wall(s0, s1, y0, lo); wall(s0, s1, hi, y1);
    const leaf = op.side ? Math.min(w * 0.46, (s1 - s0 - w) / 2 - 0.04) : 0;
    if (leaf > 0.2) {
        wall(s0, a - leaf, lo, hi); wall(c + leaf, s1, lo, hi);
        panel(b, F, a - leaf, a, lo, hi, 0.05, op.side, UV.louvre); panel(b, F, c, c + leaf, lo, hi, 0.05, op.side, UV.louvre);
    } else { wall(s0, a, lo, hi); wall(c, s1, lo, hi); }
    const d = op.deep ?? 0;
    b.tag = op.tag ?? 0;
    panel(b, F, a, c, lo, hi, -d, op.tint ?? '#ffffff', op.uv);
    b.tag = 0;
    if (d) {
        const n = [F.nx, 0, F.nz], rv = st.reveal;
        b.quad(F.P(a, hi, 0), F.P(c, hi, 0), F.P(c, hi, -d), F.P(a, hi, -d), [0, -1, 0], rv, PLAIN);
        for (const [s, k] of [[a, 1], [c, -1]]) b.quad(F.P(s, lo, 0), F.P(s, lo, -d), F.P(s, hi, -d), F.P(s, hi, 0), [F.tx * k, 0, F.tz * k], rv, PLAIN);
        if (op.sill > 0) b.quad(F.P(a, lo, 0), F.P(c, lo, 0), F.P(c, lo, -d), F.P(a, lo, -d), [0, 1, 0], rv, PLAIN);
        // A round arch in straight cuts.
        if (op.arch) for (const [s, k] of [[a, 1], [c, -1]]) {
            const r = w / 2, A = F.P(s, hi, 0), B = F.P(s, hi - r * 0.9, 0), C = F.P(s + k * r * 0.26, hi - r * 0.34, 0), D = F.P(s + k * r * 0.9, hi, 0);
            b.quad(A, B, C, C, n, st.wall, PLAIN); b.quad(A, C, D, D, n, st.wall, PLAIN);
        }
    }
    if (op.sill > 0.3) slab(b, F, a - 0.08, c + 0.08, lo - 0.09, lo, 0, 0.13, st.trim, { under: false, ends: false });
}

function balcony(K, F, s0, s1, y, st, deep = 0.95) {
    slab(K.w, F, s0, s1, y - 0.16, y, 0, deep, st.trim);
    if (st.solid) {
        slab(K.w, F, s0, s1, y, y + 0.82, deep - 0.1, deep, st.wall, { under: false });
        panel(K.w, { ...F, nx: -F.nx, nz: -F.nz }, s0, s1, y, y + 0.82, deep - 0.1, st.reveal);
        for (const s of [s0, s1 - 0.1]) slab(K.w, F, s, s + 0.1, y, y + 0.82, 0, deep - 0.1, st.wall, { under: false });
        return;
    }
    const rail = (p, q, n, u) => K.r.quad([p[0], y, p[2]], [q[0], y, q[2]], [q[0], y + 0.95, q[2]], [p[0], y + 0.95, p[2]], n, '#ffffff', [[0, 0], [u, 0], [u, 1], [0, 1]]);
    rail(F.P(s0, y, deep - 0.05), F.P(s1, y, deep - 0.05), [F.nx, 0, F.nz], Math.max(1, Math.round(s1 - s0)));
    for (const s of [s0 + 0.03, s1 - 0.03]) rail(F.P(s, y, 0), F.P(s, y, deep - 0.05), [F.tx, 0, F.tz], 1);
}

const AWN = ['#a8453a', '#4a7a5c', '#cf9b3a', '#4a7494', '#8c5a3c', '#d8cbb2'];
/** The painted board over a shop, and for most a striped awning with a hanging valance. */
function shopFront(b, F, s0, s1, y, seed) {
    const w = s1 - s0, i = Math.floor(hash(seed, 3) * SHOPS.length), col = AWN[Math.floor(hash(seed, 4) * AWN.length)];
    const bw = Math.min(w, 3.2), m = (s0 + s1) / 2;
    b.tag = 0.5;
    panel(b, F, m - bw / 2, m + bw / 2, y + 2.7, y + 2.7 + bw / 4.6, 0.07, '#ffffff', signUV(i));
    b.tag = 0;
    if (hash(seed, 5) < 0.35) return;
    const n = Math.max(4, Math.round(w / 0.5)), y1 = y + 2.66, y0 = y + 2.2, d = 1.15;
    for (let k = 0; k < n; k++) {
        const a = s0 + w * k / n, c = s0 + w * (k + 1) / n, color = k % 2 ? '#efe9dc' : col;
        sheet(b, F, a, c, y1, y0, d, color, shade(color, -0.14));
        panel(b, F, a, c, y0 - 0.2, y0, d, color);
    }
}

const TANK = new THREE.CylinderGeometry(0.5, 0.55, 1.1, 8), LID = new THREE.ConeGeometry(0.52, 0.22, 8), DISH = new THREE.ConeGeometry(0.42, 0.16, 8);
const CLOTH = ['#d9d4c8', '#8fa9b8', '#b5705e', '#d8b45e', '#6f8f78'];
/** A roof terrace: floor, parapet, the stair hut and what people keep up there. */
function roofTop(K, st, x, z, w, h, y, seed, clutter = true) {
    const b = K.w, t = 0.2, ph = st.parapet, x1 = x + w, z1 = z + h, top = y + ph;
    b.quad([x, y, z], [x1, y, z], [x1, y, z1], [x, y, z1], [0, 1, 0], st.roof, PLAIN);
    // Inner faces and the coping (the outer faces are the walls, carried up).
    for (const [ax, az, bx, bz, nx, nz] of [[x, z, x1, z, 0, 1], [x1, z, x1, z1, -1, 0], [x1, z1, x, z1, 0, -1], [x, z1, x, z, 1, 0]]) {
        const p = (u, v, yy) => [u + nx * t, yy, v + nz * t];
        b.quad(p(ax, az, y), p(bx, bz, y), p(bx, bz, top), p(ax, az, top), [nx, 0, nz], st.reveal, PLAIN);
        b.quad([ax, top, az], [bx, top, bz], p(bx, bz, top), p(ax, az, top), [0, 1, 0], st.trim, PLAIN);
    }
    if (!clutter || w < 5 || h < 5) return;
    const r = k => hash(seed, k), sx = x + w * (0.35 + 0.3 * r(1)), sz = z + h * (r(2) < 0.5 ? 0.32 : 0.66);
    const box = (cx, cy, cz, sw, sh, sd, c) => b.box(cx, y + cy, cz, sw, sh, sd, c);
    box(sx, 1.15, sz, 2.3, 2.3, 2.9, st.wall); box(sx, 2.36, sz, 2.7, 0.14, 3.3, st.trim);             // stair hut
    const put = (g, gx, gy, gz, c, e) => b.add(g, (e ? new THREE.Matrix4().makeRotationFromEuler(e) : new THREE.Matrix4()).setPosition(gx, y + gy, gz), c);
    if (r(3) < 0.7) {
        const tx = x + w * (0.14 + 0.06 * r(4)), tz = z + h * 0.6;
        box(tx, 0.3, tz, 1.1, 0.6, 1.1, st.trim); put(TANK, tx, 1.15, tz, r(5) < 0.5 ? '#e9e7e0' : '#7d98a8'); put(LID, tx, 1.8, tz, '#cfcdc6');
    }
    for (let k = 0; k < 1 + Math.floor(r(6) * 3); k++) {
        const dx = x + w * (0.12 + 0.76 * r(k + 10)), dz = z + (r(k + 20) < 0.5 ? 0.5 : h - 0.5);
        box(dx, 0.6, dz, 0.05, 1.2, 0.05, '#8a8d8f'); put(DISH, dx, 1.3, dz, '#d8d8d4', new THREE.Euler(2.1, 0, 0.5));
    }
    if (r(7) < 0.4) {   // washing on the line
        const lx = x + w * 0.2, ll = w * 0.55, lz = z + h * (sz > z + h / 2 ? 0.16 : 0.84);
        for (const e of [0, ll]) box(lx + e, 0.95, lz, 0.06, 1.9, 0.06, '#8a8d8f');
        for (let k = 0; k * 0.95 + 0.9 < ll; k++)
            if (r(k + 30) < 0.75) box(lx + 0.5 + k * 0.95, 1.35, lz, 0.7, 0.8 + 0.3 * r(k + 40), 0.03, CLOTH[Math.floor(r(k + 50) * 5)]);
    }
    if (st.rebar) for (const [cx, cz] of [[x + 0.3, z + 0.3], [x1 - 0.3, z + 0.3], [x + 0.3, z1 - 0.3], [x1 - 0.3, z1 - 0.3]]) {   // columns left for the next storey
        box(cx, ph + 0.25, cz, 0.3, 0.9, 0.3, '#b3aca0'); box(cx, ph + 0.95, cz, 0.12, 0.7, 0.12, '#8b5a41');
    }
}

// ---------------------------------------------------------------- whose house it is

// Every town keeps to a family of limewashes, as Moroccan towns do: the white city, the red one, sand, white and blue.
const TOWNS = [
    { walls: ['#f0ebe0', '#e9e1d1', '#f3efe6', '#e2d6c1', '#ece5d8', '#d8c4a6', '#e4cfb6'], accents: ['#4e7287', '#53775f', '#76543b', '#5d676d', '#8a6a4a'], foot: 0.15 },
    { walls: ['#cf9b7a', '#c58a69', '#d6a988', '#bf7f61', '#dab598', '#d2a27c', '#e0c3a4'], accents: ['#5f7d60', '#6b4b35', '#456a6e', '#8a5a3c'], foot: 0.18 },
    { walls: ['#e5d6ba', '#dfc9a3', '#eadfc9', '#d8bf9a', '#e6d0b4', '#d4d2c4', '#dfbfa2'], accents: ['#5c7f66', '#7d5a3d', '#4f6f80', '#7a4a3e'], foot: 0.17 },
    { walls: ['#eeece4', '#f3f1ea', '#e4e4de', '#e9e4d8', '#dde3e4', '#f0ebe0'], accents: ['#3d6f9c', '#4a83a8', '#2f5f85', '#5a7f93'], foot: 0.15, blue: true }
];
function townOf(R) {
    let h = 7;
    for (const c of R.name || 'x') h = (h * 31 + c.charCodeAt(0)) % 9973;
    // The diorama keeps to the warm ones, the red city and sand, as in the lesson scenes.
    return LOOK.on ? TOWNS[1 + h % 2] : TOWNS[h % TOWNS.length];
}

/** The looks of one house: colours, window type, balconies, trimmings. */
function styleOf(town, seed, floors) {
    const r = k => hash(seed, k), pick = (a, k) => a[Math.floor(r(k) * a.length)], wall = pick(town.walls, 1), accent = pick(town.accents, 2);
    // 0: an old town house, 1: plain concrete and paint, 2: an apartment building.
    const kind = floors >= 5 ? (r(3) < 0.8 ? 2 : 1) : floors >= 3 ? (r(3) < 0.35 ? 2 : r(3) < 0.8 ? 1 : 0) : r(3) < 0.6 ? 0 : 1;
    return {
        kind, wall, accent, trim: shade(wall, r(4) < 0.5 ? 0.05 : -0.09), reveal: shade(wall, -0.07), roof: shade(wall, -0.2),
        foot: town.blue && r(5) < 0.6 ? '#7fa6c2' : shade(wall, -town.foot), dado: r(6) < 0.8 ? 0.7 + 0.5 * r(7) : 0,
        window: kind === 0 ? (r(8) < 0.35 ? 'screen' : r(8) < 0.7 ? 'grille' : 'casement') : kind === 1 ? (r(8) < 0.5 ? 'casement' : 'sliding') : r(8) < 0.6 ? 'sliding' : 'casement',
        shutters: kind !== 0 && r(9) < 0.5 ? accent : null, solid: r(10) < (kind === 2 ? 0.6 : 0.25), parapet: 0.75 + 0.35 * r(11),
        over: kind === 0 ? 0.7 : kind === 1 && r(12) < 0.7 ? 0.9 : 0, back: kind === 2 && floors >= 4 && r(13) < 0.65,
        balconies: r(14) < (kind === 0 ? 0.25 : 0.85), run: kind === 2 && r(15) < 0.55, tiles: r(16) < (kind === 0 ? 0.45 : 0.12), rebar: kind === 1 && r(17) < 0.4,
        merlons: kind === 0 && r(18) < 0.25
    };
}

/** A country house: thick earth walls, small openings, painted wood. */
export function ruralStyle(seed, wall) {
    const st = styleOf(TOWNS[2], seed, 1), r = k => hash(seed, k);
    return { ...st, kind: 0, wall, trim: shade(wall, -0.07), reveal: shade(wall, -0.08), roof: shade(wall, -0.14), foot: shade(wall, -0.1), accent: ['#3f6f95', '#4f7a5c', '#6f4e36'][Math.floor(r(2) * 3)],
        window: r(8) < 0.6 ? 'grille' : 'casement', over: 0, back: false, balconies: false, run: false, tiles: false, rebar: false, parapet: 0.45, merlons: r(18) < 0.2 };
}

/** How brightly a window shines at night (0: nobody home). */
const light = (seed, k, f) => hash(seed, k, f, 61) < 0.5 ? 0 : 0.55 + 0.7 * hash(seed, k, f, 62);
const TILE = '#3f7a5c', WOOD = '#6b4b35';

/**
 * One house on the plot (x, z, w, h); sides says which of its walls (north, east, south, west) have openings (the others are
 * party walls). Returns the height of its roof.
 */
export function house(K, st, x, z, w, h, floors, sides, seed, shops = true) {
    const b = K.w;
    let lo = 1e9, hi = -1e9;
    for (const [px, pz] of [[x, z], [x + w, z], [x, z + h], [x + w, z + h]]) { const g = groundAt(px, pz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    const y0 = lo + 0.4 * (hi - lo), below = lo - 0.6;
    // The upper floors, moved out over the street where the house has one.
    const o = floors > 1 ? st.over : 0, out = k => sides[k] ? o : 0;
    const U = [x - out(3), z - out(0), w + out(3) + out(1), h + out(0) + out(2)];
    const low = walls(x, z, w, h), up = walls(...U);
    const H = GROUND_H + (floors - 1) * FLOOR_H, setBack = st.back && floors > 2, yBack = y0 + H - FLOOR_H, wallTop = setBack ? yBack + 0.9 : y0 + H + st.parapet;
    const main = sides.indexOf(true);
    for (let q = 0; q < 4; q++) {
        const F0 = low[q], F1 = up[q];
        if (!sides[q]) {
            panel(b, F0, 0, F0.L, below, y0 + GROUND_H, 0, st.wall); panel(b, F1, 0, F1.L, y0 + GROUND_H, wallTop, 0, st.wall);
            continue;
        }
        panel(b, F0, 0, F0.L, below, y0, 0, st.foot);
        const n = Math.max(1, Math.round(F0.L / (st.kind === 2 ? 3.3 : 3))), tw = F0.L / n, sk = k => seed + q * 7.13 + k * 1.37;
        // Ground floor: one front door, then shops, garages and barred windows.
        const doorAt = q === main ? Math.floor(hash(seed, 21) * n) : -1;
        for (let k = 0; k < n; k++) {
            const r = hash(sk(k), 22), s0 = k * tw, s1 = s0 + tw;
            let op = null;
            if (k === doorAt) op = { w: 1.35, h: st.kind === 0 ? 2.7 : 2.45, sill: 0, uv: st.kind === 1 ? UV.metal : UV.door, tint: st.accent, deep: 0.28, arch: st.kind === 0, tag: st.kind === 1 ? light(seed, k, 0) : 0 };
            else if (shops && r < (floors >= 3 ? 0.55 : 0.3)) {
                const open = hash(sk(k), 23) < 0.78;
                op = { w: tw - 0.5, h: 2.6, sill: 0, uv: open ? UV['shop' + 'ABCD'[Math.floor(hash(sk(k), 24) * 4)]] : UV.roller, deep: 0.22, tag: open ? 0.9 : 0 };
                shopFront(b, F0, s0 + 0.2, s1 - 0.2, y0, sk(k));
            } else if (r < 0.68 && st.kind === 1) op = { w: Math.min(2.5, tw - 0.5), h: 2.35, sill: 0, uv: UV.garage, tint: shade(st.accent, 0.12), deep: 0.15 };
            else if (r < 0.9) op = { w: 1.05, h: 1.2, sill: 1.25, uv: UV.grille, deep: 0.18, tag: light(seed, k, 0) };
            bay(b, F0, s0, s1, y0, y0 + GROUND_H, st, 0, op);
            if (k === doorAt && st.kind === 0) sheet(b, F0, (s0 + s1) / 2 - 1, (s0 + s1) / 2 + 1, y0 + 3.4, y0 + 2.95, 0.6, TILE, WOOD);   // a tiled canopy
        }
        const yu = y0 + GROUND_H;
        if (o) {       // the underside of the floor over the pavement, on its beams
            const a = F0.P(0, 0), c = F0.P(F0.L, 0);
            b.quad([a[0], yu, a[2]], [c[0], yu, c[2]], F1.P(F1.L, yu), F1.P(0, yu), [0, -1, 0], st.reveal, PLAIN);
            for (let k = 0; k <= n; k++) {
                const s = Math.min(F0.L - 0.2, Math.max(0, k * tw - 0.1));
                slab(b, F0, s, s + 0.2, yu - 0.25, yu, 0, o - 0.08, st.kind === 0 ? '#7d5c42' : st.trim);
            }
        } else if (floors > 1) slab(b, F0, 0, F0.L, yu - 0.12, yu, 0, 0.1, st.trim, { ends: false });
        // Upper floors.
        const nf = setBack ? floors - 1 : floors, tu = F1.L / n, pattern = Math.floor(hash(seed, q, 31) * 3);
        const french = k => st.balconies && (st.run ? n === 1 || k > 0 : pattern === 0 ? k === Math.floor(n / 2) : pattern === 1 ? k % 2 === 0 : k === 0 || k === n - 1);
        for (let f = 1; f < nf; f++) {
            const yb = yu + (f - 1) * FLOOR_H, deep = f < 4 ? 0.2 : 0;
            for (let k = 0; k < n; k++) {
                const s0 = k * tu, s1 = s0 + tu, fr = french(k), tag = light(sk(k), k, f);
                bay(b, F1, s0, s1, yb, yb + FLOOR_H, st, f, fr
                    ? { w: st.kind === 2 ? 1.7 : 1.15, h: 2.2, sill: 0.04, uv: st.window === 'sliding' ? UV.sliding : UV.french, deep, tag, side: st.kind === 2 ? null : st.shutters }
                    : hash(sk(k), 33) < 0.08 ? { w: 0.6, h: 0.6, sill: 1.5, uv: UV.small, deep, tag }
                        : { w: st.kind === 0 ? 0.95 : st.window === 'sliding' ? 1.5 : 1.15, h: st.kind === 0 ? 1.35 : 1.4, sill: 0.95, uv: UV[st.window], deep, tag, side: st.shutters, arch: st.kind === 0 && deep > 0 && st.window !== 'screen' });
                if (fr && !st.run) balcony(K, F1, s0 + tu * 0.12, s1 - tu * 0.12, yb + 0.04, st);
                if (!fr && hash(sk(k), f, 34) < 0.12) slab(b, F1, s1 - 0.95, s1 - 0.2, yb + 0.25, yb + 0.75, 0, 0.3, '#d8d8d2');    // air conditioner
            }
            if (st.run) balcony(K, F1, n > 1 ? tu : 0.1, F1.L - 0.02, yb + 0.04, st);
        }
        // The parapet, carried up from the wall, and what crowns it.
        const yr = yu + (nf - 1) * FLOOR_H;
        panel(b, F1, 0, F1.L, yr, wallTop, 0, st.wall);
        if (st.tiles && !setBack) sheet(b, F1, -0.3, F1.L + 0.3, wallTop + 0.02, wallTop - 0.4, 0.6, TILE, WOOD);
        else slab(b, F1, 0, F1.L, yr - 0.05, yr + 0.14, 0, st.kind === 2 ? 0.32 : 0.16, st.trim);
        if (st.merlons) for (let s = 0.5; s < F1.L - 0.4; s += 1.1) slab(b, F1, s, s + 0.5, wallTop, wallTop + 0.45, -0.2, 0, st.trim, { under: false });
    }
    if (!setBack) { roofTop(K, st, ...U, y0 + H, seed); return y0 + H; }
    // The last storey stands back behind a terrace.
    roofTop(K, { ...st, parapet: 0.9 }, ...U, yBack, seed, false);
    const g = k => sides[k] ? 2 : 0, V = [U[0] + g(3), U[1] + g(0), U[2] - g(3) - g(1), U[3] - g(0) - g(2)], yt = yBack + FLOOR_H;
    walls(...V).forEach((F, q) => {
        if (!sides[q]) return panel(b, F, 0, F.L, yBack, yt + st.parapet, 0, st.wall);
        const n = Math.max(1, Math.round(F.L / 3.3)), tu = F.L / n;
        for (let k = 0; k < n; k++) bay(b, F, k * tu, (k + 1) * tu, yBack, yt, st, 1, { w: 1.8, h: 2.2, sill: 0.04, uv: UV.sliding, tag: light(seed + q, k, 40) });
        panel(b, F, 0, F.L, yt, yt + st.parapet, 0, st.wall);
        slab(b, F, -0.2, F.L + 0.2, yt - 0.1, yt + 0.08, 0, 0.6, st.trim);
    });
    roofTop(K, st, ...V, yt, seed);
    return yt;
}

/** The same house from a few hundred metres away: one picture per bay, a flat roof with its parapet line and stair hut. */
function houseFar(b, st, x, z, w, h, floors, sides, seed) {
    let lo = 1e9, hi = -1e9;
    for (const [px, pz] of [[x, z], [x + w, z], [x, z + h], [x + w, z + h]]) { const g = groundAt(px, pz); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    const y0 = lo + 0.4 * (hi - lo), H = GROUND_H + (floors - 1) * FLOOR_H, setBack = st.back && floors > 2, top = y0 + H + st.parapet - (setBack ? FLOOR_H : 0);
    const o = floors > 1 ? st.over : 0, out = k => sides[k] ? o : 0, U = [x - out(3), z - out(0), w + out(3) + out(1), h + out(0) + out(2)];
    const low = walls(x, z, w, h), up = walls(...U);
    for (let q = 0; q < 4; q++) {
        const F0 = low[q], F1 = up[q], yu = y0 + GROUND_H;
        if (!sides[q]) { panel(b, F1, 0, F1.L, lo - 0.6, top, 0, st.wall); continue; }
        panel(b, F0, 0, F0.L, lo - 0.6, y0, 0, st.foot);
        const n = Math.max(1, Math.round(F0.L / (st.kind === 2 ? 3.3 : 3)));
        for (let k = 0; k < n; k++) {
            const r = hash(seed + q * 7.13 + k * 1.37, 22), shop = r < (floors >= 3 ? 0.55 : 0.3);
            b.tag = shop ? 0.8 : 0;
            panel(b, F0, k * F0.L / n, (k + 1) * F0.L / n, y0, yu, 0, st.wall, shop ? UV.farShop : r < 0.7 ? UV.farDoor : UV.farWindow);
            for (let f = 1; f < (setBack ? floors - 1 : floors); f++) {
                b.tag = light(seed + q * 7.13 + k * 1.37, k, f);
                panel(b, F1, k * F1.L / n, (k + 1) * F1.L / n, yu + (f - 1) * FLOOR_H, yu + f * FLOOR_H, 0, st.wall, st.balconies && (st.run || k % 2 === 0) ? UV.farFrench : UV.farWindow);
            }
        }
        b.tag = 0;
        panel(b, F1, 0, F1.L, top - st.parapet, top, 0, st.trim);
    }
    const [a, c, l, d] = U;
    b.quad([a, top - 0.1, c], [a + l, top - 0.1, c], [a + l, top - 0.1, c + d], [a, top - 0.1, c + d], [0, 1, 0], st.roof, PLAIN);
    if (setBack) b.box(a + l / 2, top + FLOOR_H / 2 - 0.2, c + d / 2, Math.max(2, l - 4), FLOOR_H + 0.4, Math.max(2, d - 4), st.wall);
    else if (l > 5 && d > 5) b.box(a + l * (0.35 + 0.3 * hash(seed, 1)), top + 0.7, c + d * (hash(seed, 2) < 0.5 ? 0.32 : 0.66), 2.4, 1.7, 3, st.wall);
}

/** Does a wall look onto a street? */
function onStreet(F) {
    const [x, , z] = F.P(F.L / 2, 0, 3.5), r = roadInfo(x, z);
    return r.d <= 0.6 && (!r.edge || r.edge.zone === ZONE.city);
}

/** Cuts a slab into plots: [x, z, w, h, floors, sides, seed]. Deep slabs get two rows, back to back. Kept on the slab's row. */
function plots(bd) {
    if (bd.plots) return bd.plots;
    const t = turnOf(bd);
    if (t) {
        // A slab of a grown town is one building: open on every side unless it is in a row with its neighbours.
        XF = t;
        try {
            const [x, z, w, h, , , floors] = bd, F = walls(x, z, w, h), street = F.map(onStreet);
            const sides = street.some(v => v) && w < 12 ? [true, false, true, false] : [true, true, true, true];
            return bd.plots = [[x, z, w, h, lowRise(Math.max(1, floors)), sides, hash(x, z, 5) * 900, t]];
        } finally { XF = null; }
    }
    const [x, z, w, h, , , planned] = bd, along = w >= h, long = along ? w : h, deep = along ? h : w, big = planned >= 5;
    const rows = deep > 17 ? 2 : 1, n = Math.max(1, Math.round(long / (big ? 15 : 9.5))), out = [];
    for (let j = 0; j < rows; j++) {
        // Uneven fronts: no two neighbours are the same width.
        const cut = [0];
        for (let k = 1; k < n; k++) cut.push(long * (k + (hash(x, z, j, k) - 0.5) * 0.42) / n);
        cut.push(long);
        for (let k = 0; k < n; k++) {
            const a = cut[k], l = cut[k + 1] - a, c = deep * j / rows, d = deep / rows, seed = hash(x, z, j, k, 5) * 900 + k, r = hash(seed, 41);
            const floors = lowRise(Math.max(1, Math.min(12, planned + (big ? (r < 0.3 ? -2 : r < 0.6 ? -1 : r > 0.85 ? 1 : 0) : r < 0.3 ? -1 : r > 0.72 ? 1 : 0))));
            const p = along ? [x + a, z + c, l, d] : [x + c, z + a, d, l];
            const edge = along ? [j === 0, k === n - 1, j === rows - 1, k === 0] : [k === 0, j === rows - 1, k === n - 1, j === 0];
            out.push([...p, floors, walls(...p).map((F, q) => edge[q] && onStreet(F)), seed]);
        }
    }
    return bd.plots = out;
}

/** About how high the roofs of a slab are, and its lowest ground (the minaret stands among them). */
export const buildingHeight = b => GROUND_H + (lowRise(Math.max(1, b[6] ?? 2)) - 1) * FLOOR_H;
export const buildingBase = bd => { const [x, y, w, h] = bd; XF = turnOf(bd); try { return Math.min(groundAt(x, y), groundAt(x + w, y), groundAt(x, y + h), groundAt(x + w, y + h)); } finally { XF = null; } };

/** Distant towns: every house a box of its own height and colour. */
export function buildBuildingsLod(R, b) {
    const town = townOf(R);
    for (const bd of R.buildings) {
        if (bd[5] !== 0) continue;
        for (const [x, z, w, h, floors, , seed, t] of plots(bd)) {
            const H = GROUND_H + (floors - 1) * FLOOR_H + 0.8;
            turned(t, [b], () => b.box(x + w / 2, groundAt(x + w / 2, z + h / 2) + H / 2 - 1, z + h / 2, w, H + 2, h, styleOf(town, seed, floors).wall));
        }
        delete bd.plots;   // which walls face a street was guessed without the neighbours
    }
}

export const solidMat = () => material('bldSolid', () => cutaway(facet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }))));

const TILE_SIZE = 144;
/**
 * The town buildings of a region, seen from afar, a mesh for every 144 m square. Returns the squares, so that those near the
 * driver can be shown in full (buildHouses) instead.
 */
export function* buildBuildings(R) {
    const town = townOf(R), tiles = new Map();
    for (const bd of R.buildings) {
        if (bd[5] !== 0) continue;
        for (const p of plots(bd)) {
            const i = Math.floor((p[0] + p[2] / 2) / TILE_SIZE), j = Math.floor((p[1] + p[3] / 2) / TILE_SIZE), key = i + ',' + j;
            if (!tiles.has(key)) tiles.set(key, { x: i * TILE_SIZE, y: j * TILE_SIZE, size: TILE_SIZE, town, plots: [], far: null, near: null });
            tiles.get(key).plots.push(p);
        }
    }
    let count = 0;
    for (const t of tiles.values()) {
        const K = houseKit();
        for (const [x, z, w, h, floors, sides, seed, xf] of t.plots) { turned(xf, [K.w], () => houseFar(K.w, styleOf(town, seed, floors), x, z, w, h, floors, sides, seed)); if ((++count & 31) === 0) yield; }
        t.far = addHouses(K);
        yield;
    }
    buildContactShadows(R);
    return [...tiles.values()];
}

/** The houses of one square in full. */
export function* buildHouses(t) {
    const K = houseKit();
    for (const [x, z, w, h, floors, sides, seed, xf] of t.plots) {
        turned(xf, [K.w, K.r], () => house(K, styleOf(t.town, seed, floors), x, z, w, h, floors, sides, seed));
        yield;
        if (K.w.count > 24000) { addHouses(K); K.w = houseKit().w; K.r = new Builder(); yield; }
    }
    addHouses(K);
}

/** Soft darkening of the pavement along the foot of every wall (a cheap ambient occlusion), laid on the ground. */
function buildContactShadows(R) {
    const b = new Builder();
    const W = 0.9;
    for (const bd of R.buildings) {
        const [x, y, w, h, , kind] = bd;
        if (kind !== 0) continue;
        XF = turnOf(bd);
        const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => toWorld(px, py));
        XF = null;
        for (let i = 0; i < 4; i++) {
            const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % 4];
            const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
            const nx = tz, nz = -tx;  // outward for this clockwise loop (y-down)
            // In pieces of about 4 m, so the strip follows the slope of the street.
            const n = Math.max(1, Math.round((L + 2 * W) / 4));
            for (let k = 0; k < n; k++) {
                const s0 = -W + (L + 2 * W) * k / n, s1 = -W + (L + 2 * W) * (k + 1) / n;
                const P = (s, o) => { const px = ax + tx * s + nx * o, pz = az + tz * s + nz * o; return [px, groundAt(px, pz) + 0.035, pz]; };
                b.quad(P(s0, 0), P(s1, 0), P(s1, W), P(s0, W), [0, 1, 0], '#ffffff', [[0, 0], [1, 0], [1, 1], [0, 1]]);
            }
        }
    }
    if (!b.count) return;
    const tex = cachedTexture('contact', 4, 64, (g, w, h) => {
        const grd = g.createLinearGradient(0, h, 0, 0);
        grd.addColorStop(0, 'rgba(0,0,0,0.42)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    // v runs from the wall (0, dark) outwards (1, clear).
    addMesh(b.build(), material('contact', () => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: '#000000' })), { layer: LAYER.text });
}
