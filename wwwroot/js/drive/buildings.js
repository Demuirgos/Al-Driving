// City buildings: facades from a texture atlas (four upper-floor styles, four ground-floor styles),
// with real depth where it shows: floor ledges, window sills, balconies with see-through railings,
// a cornice and a parapet. Walls are tinted per building by vertex colour.

import { THREE, S, NIGHT, Builder, hash, shade, addMesh, material, cachedTexture, LAYER } from './core.js';
import { groundAt } from './terrain.js';

// Whites, sand, ochre, Marrakech pink and the odd blue-washed wall.
const WALLS = ['#f4efe6', '#ece2cf', '#e7d2ad', '#dcb48a', '#e3a989', '#cf8d6b', '#f1e7d4', '#d9c3a0', '#c7d3dc', '#efe0c8'];

export const GROUND_H = 3.6, FLOOR_H = 3.2, TILE_W = 4;

/** Height of the main roof above the footing: the ground floor plus the storeys the town planned. */
export function buildingHeight(b) {
    const floors = Math.max(1, b[6] ?? 2);
    return GROUND_H + (floors - 1) * FLOOR_H;
}

/**
 * Where a building stands: a little above the lowest corner, so on a slope the uphill side is not
 * buried and the downhill side shows a plinth. Cached on the building's row.
 */
export function buildingBase(b) {
    if (b.z0 !== undefined) return b.z0;
    const [x, y, w, h] = b;
    let lo = 1e9, hi = -1e9;
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
        const z = groundAt(px, py);
        lo = Math.min(lo, z); hi = Math.max(hi, z);
    }
    b.z0 = lo + 0.35 * (hi - lo);
    b.zLow = lo;
    return b.z0;
}

/** Ground-floor tiles that are shops (awnings and signs are added on these). Shared with world.js. */
export const isShopTile = (x0, z0, k) => hash(x0, z0, k, 5) < 0.42;

// ---------------------------------------------------------------- atlas

const C = 256; // cell size in pixels: 4 m wide; 3.2 m (upper) or 3.6 m (ground) tall

function plaster(g, x, y, w, h, seed) {
    g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h);
    let r = seed * 9301 + 49297;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    for (let k = 0; k < 900; k++) {
        const v = 225 + Math.floor(rnd() * 30);
        g.fillStyle = `rgba(${v},${v - 3},${v - 8},0.55)`;
        g.fillRect(x + rnd() * w, y + rnd() * h, 2 + rnd() * 5, 2 + rnd() * 4);
    }
    // Faint streaks of grime running down from ledges.
    for (let k = 0; k < 7; k++) {
        const sx = x + rnd() * w, len = 20 + rnd() * 70;
        const grd = g.createLinearGradient(0, y, 0, y + len);
        grd.addColorStop(0, 'rgba(90,80,70,0.10)'); grd.addColorStop(1, 'rgba(90,80,70,0)');
        g.fillStyle = grd; g.fillRect(sx, y, 3 + rnd() * 4, len);
    }
}

function arch(g, x0, x1, top, bottom) {
    const r = (x1 - x0) / 2;
    g.beginPath(); g.moveTo(x0, bottom); g.lineTo(x0, top + r); g.arc(x0 + r, top + r, r, Math.PI, 0); g.lineTo(x1, bottom); g.closePath();
}

// Window panes painted into the atlas, so the night mask can light them (see facadeGlow).
let glassRects = null;

function glass(g, x, y, w, h) {
    glassRects?.push([x, y, w, h]);
    const grd = g.createLinearGradient(x, y, x + w * 0.6, y + h);
    grd.addColorStop(0, '#5f7487'); grd.addColorStop(0.45, '#2d3c4b'); grd.addColorStop(1, '#1d2731');
    g.fillStyle = grd; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    g.beginPath(); g.moveTo(x + w * 0.15, y); g.lineTo(x + w * 0.4, y); g.lineTo(x + w * 0.1, y + h); g.lineTo(x - w * 0.15, y + h); g.closePath(); g.fill();
}

function recess(g, x, y, w, h) {
    g.fillStyle = 'rgba(60,45,30,0.22)'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
}

function paintUpper(g, c, ox, oy) {
    plaster(g, ox, oy, C, C, c + 1);
    const wx = ox + 74, ww = 108, wy = oy + 62, wh = 138;     // window opening; sill at y = oy + 200
    switch (c) {
        case 0: { // arched window, turquoise shutters (balcony railing is geometry)
            g.fillStyle = 'rgba(60,45,30,0.22)'; arch(g, wx - 6, wx + ww + 6, wy - 6, wy + wh + 4); g.fill();
            g.save(); arch(g, wx, wx + ww, wy, wy + wh); g.clip(); glass(g, wx, wy, ww, wh); g.restore();
            g.fillStyle = '#e9e2d4'; g.fillRect(wx + ww / 2 - 2, wy + 30, 4, wh - 30);
            g.fillStyle = '#2f7d8c'; g.fillRect(wx - 30, wy + 40, 26, wh - 40); g.fillRect(wx + ww + 4, wy + 40, 26, wh - 40);
            g.fillStyle = 'rgba(0,0,0,0.25)';
            for (let y = wy + 46; y < wy + wh; y += 9) { g.fillRect(wx - 28, y, 22, 3); g.fillRect(wx + ww + 6, y, 22, 3); }
            break;
        }
        case 1: { // tall window, green louvred shutters half closed
            recess(g, wx, wy, ww, wh); glass(g, wx, wy, ww, wh);
            g.fillStyle = '#3c6e47'; g.fillRect(wx, wy, ww * 0.32, wh); g.fillRect(wx + ww * 0.68, wy, ww * 0.32, wh);
            g.fillStyle = 'rgba(0,0,0,0.28)';
            for (let y = wy + 4; y < wy + wh; y += 8) { g.fillRect(wx + 2, y, ww * 0.32 - 4, 3); g.fillRect(wx + ww * 0.68 + 2, y, ww * 0.32 - 4, 3); }
            g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(wx - 8, wy - 12, ww + 16, 8);   // lintel
            break;
        }
        case 2: { // modern aluminium window with a carved wooden screen (moucharabieh) on one half
            recess(g, wx - 10, wy + 10, ww + 20, wh - 10);
            glass(g, wx - 10, wy + 10, ww + 20, wh - 10);
            g.strokeStyle = '#c9ccd0'; g.lineWidth = 4; g.strokeRect(wx - 10, wy + 10, ww + 20, wh - 10);
            g.beginPath(); g.moveTo(wx + ww / 2, wy + 10); g.lineTo(wx + ww / 2, wy + wh); g.stroke();
            g.fillStyle = '#7a4a26'; g.fillRect(wx + ww / 2 + 2, wy + 12, ww / 2 + 6, wh - 14);
            g.fillStyle = 'rgba(20,12,6,0.7)';
            for (let y = wy + 16; y < wy + wh - 6; y += 12) for (let x = wx + ww / 2 + 6; x < wx + ww + 6; x += 12) {
                g.beginPath(); g.arc(x + 4, y + 4, 3.2, 0, Math.PI * 2); g.fill();
            }
            break;
        }
        case 3: { // two narrow windows over a zellige tile band
            for (const x of [wx - 8, wx + ww / 2 + 10]) {
                recess(g, x, wy + 8, ww / 2 - 2, wh - 8); glass(g, x, wy + 8, ww / 2 - 2, wh - 8);
                g.fillStyle = '#efe7da'; g.fillRect(x + (ww / 2 - 2) / 2 - 2, wy + 8, 4, wh - 8);
            }
            const cols = ['#1f6b4a', '#f2efe6', '#2a5d9e', '#c9a227'];
            for (let x = ox; x < ox + C; x += 16) for (let r = 0; r < 2; r++) {
                g.fillStyle = cols[(x / 16 + r * 2) % 4 | 0]; g.fillRect(x, oy + 222 + r * 12, 16, 12);
            }
            break;
        }
    }
}

function paintGround(g, c, ox, oy) {
    plaster(g, ox, oy, C, C, c + 11);
    // Darker, scuffed plinth.
    const grd = g.createLinearGradient(0, oy + C - 40, 0, oy + C);
    grd.addColorStop(0, 'rgba(70,60,50,0.0)'); grd.addColorStop(1, 'rgba(70,60,50,0.35)');
    g.fillStyle = grd; g.fillRect(ox, oy + C - 40, C, 40);
    switch (c) {
        case 0: { // carved wooden door in an arch
            g.fillStyle = 'rgba(60,45,30,0.25)'; arch(g, ox + 66, ox + 190, oy + 40, oy + C); g.fill();
            g.fillStyle = '#7a4a26'; arch(g, ox + 76, ox + 180, oy + 50, oy + C); g.fill();
            g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 3;
            g.beginPath(); g.moveTo(ox + 128, oy + 80); g.lineTo(ox + 128, oy + C); g.stroke();
            for (let y = oy + 110; y < oy + C - 20; y += 36) { g.strokeRect(ox + 88, y, 30, 28); g.strokeRect(ox + 138, y, 30, 28); }
            g.fillStyle = '#d4af37'; g.beginPath(); g.arc(ox + 120, oy + 170, 4, 0, 7); g.arc(ox + 136, oy + 170, 4, 0, 7); g.fill();
            break;
        }
        case 1: { // shop with a roller shutter, half up, and a dark interior
            g.fillStyle = '#1d1b19'; g.fillRect(ox + 18, oy + 50, C - 36, C - 50);
            g.fillStyle = 'rgba(255,220,160,0.25)'; g.fillRect(ox + 30, oy + 150, C - 60, 50);
            g.fillStyle = '#9aa0a6'; g.fillRect(ox + 18, oy + 50, C - 36, 92);
            g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = oy + 54; y < oy + 142; y += 7) g.fillRect(ox + 18, y, C - 36, 2);
            for (let k = 0; k < 6; k++) { g.fillStyle = ['#c0392b', '#e1b12c', '#2471a3', '#27ae60', '#8e44ad', '#e67e22'][k]; g.fillRect(ox + 36 + k * 30, oy + 190, 22, 30); }
            break;
        }
        case 2: { // shop window with goods on display
            g.fillStyle = '#3a3f45'; g.fillRect(ox + 14, oy + 46, C - 28, C - 46);
            glass(g, ox + 22, oy + 54, C - 108, C - 80);
            g.fillStyle = '#4b2e1c'; g.fillRect(ox + C - 80, oy + 54, 58, C - 54);           // door
            g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(ox + C - 74, oy + 62, 46, 90);
            for (let k = 0; k < 5; k++) { g.fillStyle = ['#f5cba7', '#aed6f1', '#f9e79f', '#d2b4de', '#a9dfbf'][k]; g.fillRect(ox + 32 + k * 26, oy + 160 - (k % 2) * 18, 18, 40 + (k % 2) * 18); }
            break;
        }
        case 3: { // plain wall: garage door and a small barred window
            g.fillStyle = '#6d7378'; g.fillRect(ox + 24, oy + 70, 140, C - 70);
            g.fillStyle = 'rgba(0,0,0,0.22)'; for (let x = ox + 30; x < ox + 164; x += 12) g.fillRect(x, oy + 70, 3, C - 70);
            recess(g, ox + 190, oy + 70, 44, 54); glass(g, ox + 190, oy + 70, 44, 54);
            g.fillStyle = '#2b2b2b'; for (let x = ox + 194; x < ox + 234; x += 9) g.fillRect(x, oy + 70, 3, 54);
            break;
        }
    }
}

function facadeAtlas() {
    // 1024 x 512: upper-floor cells in the top row (v 0.5..1), ground-floor cells in the bottom row.
    return cachedTexture('facades', 4 * C, 2 * C, (g) => {
        glassRects = [];
        for (let c = 0; c < 4; c++) { paintUpper(g, c, c * C, 0); paintGround(g, c, c * C, C); }
        S.glassRects = glassRects;
        glassRects = null;
        S.facadeCanvas = g.canvas;
    });
}

/**
 * The night mask of the atlas: warm light where the panes show (not where shutters, bars or a
 * wooden screen are painted over them), black elsewhere.
 */
function facadeGlow() {
    facadeAtlas();
    return cachedTexture('facade-glow', 4 * C, 2 * C, (g, w, h) => {
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
        const src = S.facadeCanvas?.getContext?.('2d');
        const img = src?.getImageData?.(0, 0, w, h), out = g.getImageData?.(0, 0, w, h);
        if (!img?.data || !out?.data) return;
        const a = img.data, o = out.data;
        for (const [rx, ry, rw, rh] of S.glassRects ?? []) {
            for (let y = Math.max(0, Math.floor(ry)); y < Math.min(h, ry + rh); y++)
                for (let x = Math.max(0, Math.floor(rx)); x < Math.min(w, rx + rw); x++) {
                    const k = (y * w + x) * 4, r = a[k], gg = a[k + 1], b = a[k + 2];
                    // A curtain's soft gradient: brighter at the top of the pane.
                    const t = 1 - 0.35 * (y - ry) / rh;
                    if (b >= r + 8 && b >= gg) { o[k] = 235 * t; o[k + 1] = 190 * t; o[k + 2] = 130 * t; }
                    else if (ry >= C) {
                        // A shop window: the goods on display, lit from inside, in their own colours.
                        o[k] = r * 0.55 * t; o[k + 1] = gg * 0.5 * t; o[k + 2] = b * 0.45 * t;
                    }
                    o[k + 3] = 255;
                }
        }
        g.putImageData(out, 0, 0);
    });
}

/**
 * Facade material: by night the windows whose tile carries a tag light up (about half of the
 * homes, most shops).
 */
function facadeMaterial() {
    return material('facade', () => {
        const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: facadeAtlas(), roughness: 0.9, emissive: '#ffffff', emissiveMap: facadeGlow() });
        m.onBeforeCompile = sh => {
            sh.uniforms.uNight = NIGHT;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute float tag;\nvarying float vTag;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag = tag;');
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vTag;\nuniform float uNight;')
                .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
                    // tag: 0 dark, else the window's brightness (set per tile in buildBuildings).
                    totalEmissiveRadiance *= uNight * vTag;`);
        };
        m.customProgramCacheKey = () => 'facade-night';
        return m;
    });
}

function railingTexture() {
    return cachedTexture('railing', 256, 96, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#222';
        g.fillRect(0, 0, w, 8); g.fillRect(0, h - 6, w, 6);
        for (let x = 4; x < w; x += 16) g.fillRect(x, 0, 4, h);
        g.strokeStyle = '#222'; g.lineWidth = 3;
        for (let x = 12; x < w; x += 32) { g.beginPath(); g.arc(x, h / 2, 10, 0, Math.PI * 2); g.stroke(); }
    });
}

const cell = (col, upper) => {
    const u0 = col / 4 + 0.003, u1 = (col + 1) / 4 - 0.003;
    const v0 = upper ? 0.502 : 0.002, v1 = upper ? 0.998 : 0.498;
    return { u0, u1, v0, v1 };
};

export const wallColor = b => WALLS[(b[4] * 3 + Math.floor(hash(b[0], b[1]) * 4)) % WALLS.length];

/** Distant town buildings: a box with its roof, one draw call for the whole region. */
export function buildBuildingsLod(R, b) {
    for (const bd of R.buildings) {
        const [x, y, w, h, , kind] = bd;
        if (kind !== 0) continue;
        const z0 = buildingBase(bd), H = buildingHeight(bd), low = bd.zLow - 0.5;
        const c = wallColor(bd);
        b.box(x + w / 2, (low + z0 + H) / 2, y + h / 2, w, z0 + H - low, h, c);
        b.box(x + w / 2, z0 + H + 0.35, y + h / 2, w, 0.7, h, shade(c, -0.06));
    }
}

/** How brightly a window tile shines at night (0: nobody home). */
function windowLight(x, z, k, floor, shop) {
    const r = hash(x, z, k, floor, 61);
    if (r < (shop ? 0.3 : 0.5)) return 0;
    return (shop ? 0.6 : 0.7) + 0.8 * hash(x, z, k, floor, 62);
}

/** All ordinary buildings of a region: walls, roofs, ledges, sills, balconies, parapets and cornices. */
export function* buildBuildings(R) {
    const walls = new Builder(), solid = new Builder(), rails = new Builder();
    let count = 0;
    for (const b of R.buildings) {
        const [x, y, w, h, colorIdx, kind] = b;
        if (kind !== 0) continue;
        if ((++count & 3) === 0) yield;
        const z0 = buildingBase(b);
        const mw = walls.mark(), ms = solid.mark(), mr = rails.mark();
        const color = wallColor(b);
        const H = buildingHeight(b);
        const floors = Math.round((H - GROUND_H) / FLOOR_H);
        const upper = Math.floor(hash(x, y, 31) * 4);
        const ledge = shade(color, -0.05), trimC = shade(color, 0.04);
        const x1 = x + w, z1 = y + h;
        const faces = [[x, y, x1, y, 0, -1], [x1, y, x1, z1, 1, 0], [x1, z1, x, z1, 0, 1], [x, z1, x, y, -1, 0]];
        for (const [fx0, fz0, fx1, fz1, nx, nz] of faces) {
            const L = Math.hypot(fx1 - fx0, fz1 - fz0);
            const tx = (fx1 - fx0) / L, tz = (fz1 - fz0) / L;
            const n = Math.max(1, Math.round(L / TILE_W)), tw = L / n;
            const ry = -Math.atan2(tz, tx);
            const P = (s, yy, out = 0) => [fx0 + tx * s + nx * out, yy, fz0 + tz * s + nz * out];
            for (let k = 0; k < n; k++) {
                const s0 = k * tw, s1 = (k + 1) * tw;
                // Ground floor: shops where world.js puts awnings, doors and garages elsewhere.
                const shop = isShopTile(fx0, fz0, k);
                const gStyle = shop ? 1 + Math.floor(hash(fx0, fz0, k, 7) * 2) : (hash(fx0, fz0, k, 8) < 0.6 ? 0 : 3);
                let c = cell(gStyle, false);
                walls.tag = windowLight(fx0, fz0, k, -1, shop);
                walls.quad(P(s0, 0), P(s1, 0), P(s1, GROUND_H), P(s0, GROUND_H), [nx, 0, nz], color, [[c.u1, c.v0], [c.u0, c.v0], [c.u0, c.v1], [c.u1, c.v1]]);
                c = cell(upper, true);
                for (let f = 0; f < floors; f++) {
                    const yb = GROUND_H + f * FLOOR_H, yt = yb + FLOOR_H;
                    walls.tag = windowLight(fx0, fz0, k, f, false);
                    walls.quad(P(s0, yb), P(s1, yb), P(s1, yt), P(s0, yt), [nx, 0, nz], color, [[c.u1, c.v0], [c.u0, c.v0], [c.u0, c.v1], [c.u1, c.v1]]);
                    // Window sill (or a balcony slab with an iron railing).
                    const mid = (s0 + s1) / 2, sillY = yb + FLOOR_H * (56 / 256);
                    const [mx, , mz] = P(mid, 0);
                    if (upper === 0 && hash(fx0, fz0, k, f) < 0.7) {
                        const d = 0.55, bw = Math.min(tw * 0.62, 2.3);
                        ledgeQuads(solid, mx, mz, nx, nz, tx, tz, bw, d, sillY, 0.1, trimC);
                        const ax = mx + nx * d - tx * bw / 2, az = mz + nz * d - tz * bw / 2;
                        const bx = mx + nx * d + tx * bw / 2, bz = mz + nz * d + tz * bw / 2;
                        rails.quad([ax, sillY, az], [bx, sillY, bz], [bx, sillY + 0.85, bz], [ax, sillY + 0.85, az], [nx, 0, nz], '#ffffff', [[0, 0], [1, 0], [1, 1], [0, 1]]);
                        for (const e of [-1, 1]) {   // short side rails back to the wall
                            const ex = mx + tx * e * bw / 2, ez = mz + tz * e * bw / 2;
                            rails.quad([ex, sillY, ez], [ex + nx * d, sillY, ez + nz * d], [ex + nx * d, sillY + 0.85, ez + nz * d], [ex, sillY + 0.85, ez], [tx * e, 0, tz * e], '#ffffff', [[0, 0], [0.25, 0], [0.25, 1], [0, 1]]);
                        }
                    } else {
                        ledgeQuads(solid, mx, mz, nx, nz, tx, tz, Math.min(tw * 0.5, 1.9), 0.14, sillY, 0.08, trimC);
                    }
                }
            }
            // Floor ledges and the cornice, running the whole width of the face.
            const [cx, , cz] = P(L / 2, 0);
            for (let f = 0; f <= floors; f++) {
                const yy = GROUND_H + f * FLOOR_H;
                const top = f === floors, out = top ? 0.22 : 0.09, th = top ? 0.22 : 0.12;
                solid.box(cx + nx * out / 2, yy - th / 2 + (top ? 0.02 : 0), cz + nz * out / 2, L + 2 * out, th, out, top ? trimC : ledge, ry);
            }
        }
        // Roof slab and parapet.
        solid.quad([x, H, y], [x1, H, y], [x1, H, z1], [x, H, z1], [0, 1, 0], shade(color, -0.12));
        const t = 0.3, ph = 0.75, pc = shade(color, -0.03);
        solid.box(x + w / 2, H + ph / 2, y + t / 2, w, ph, t, pc);
        solid.box(x + w / 2, H + ph / 2, z1 - t / 2, w, ph, t, pc);
        solid.box(x + t / 2, H + ph / 2, y + h / 2, t, ph, h - 2 * t, pc);
        solid.box(x1 - t / 2, H + ph / 2, y + h / 2, t, ph, h - 2 * t, pc);
        // Roof clutter: water tank, satellite dishes, a stair hut.
        const r = hash(x, y, 7);
        if (r < 0.55) solid.add(TANK, new THREE.Matrix4().makeTranslation(x + w * 0.3, H + 0.55, y + h * 0.4), '#e8e8e8');
        if (r > 0.3) solid.box(x + w * 0.66, H + 1.2, y + h * 0.62, 2.4, 2.4, 2.4, shade(color, -0.05));
        for (let d = 0; d < 1 + Math.floor(hash(x, y, 9) * 3); d++) {
            const dx = x + w * (0.2 + 0.6 * hash(x, d, 1)), dz = y + h * (0.2 + 0.6 * hash(y, d, 2));
            solid.add(DISH, new THREE.Matrix4().compose(new THREE.Vector3(dx, H + 0.9, dz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(d, x) * 6, 0.6, 'YXZ')), new THREE.Vector3(1, 1, 1)), '#d9d9d9');
            solid.add(DISH_POLE, new THREE.Matrix4().makeTranslation(dx, H + 0.4, dz), '#9a9a9a');
        }
        // Plinth: stone base from the footing down to the lowest ground under the building.
        const drop = z0 - b.zLow + 0.6;
        solid.box(x + w / 2, -drop / 2, y + h / 2, w + 0.12, drop, h + 0.12, shade(color, -0.22));
        walls.lift(mw, z0); solid.lift(ms, z0); rails.lift(mr, z0);
    }
    if (walls.count) addMesh(walls.build(), facadeMaterial(), { cast: true, receive: true });
    if (solid.count) addMesh(solid.build(), solidMat(), { cast: true, receive: true });
    if (rails.count) addMesh(rails.build(), material('railing', () => new THREE.MeshStandardMaterial({ map: railingTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 })), { cast: true });
    yield;
    buildContactShadows(R);
}

export const solidMat = () => material('bldSolid', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
const TANK = new THREE.CylinderGeometry(0.55, 0.55, 1.1, 8);
const DISH_POLE = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 4);
const DISH = new THREE.CylinderGeometry(0.42, 0.04, 0.22, 9);

/** A sill or balcony slab sticking out of a wall: just its top and front faces (4 triangles, not a 12-triangle box). */
function ledgeQuads(b, mx, mz, nx, nz, tx, tz, w, d, yTop, h, color) {
    const hx = tx * w / 2, hz = tz * w / 2;
    const P = (s, out, y) => [mx + hx * s + nx * out, y, mz + hz * s + nz * out];
    b.quad(P(-1, 0, yTop), P(1, 0, yTop), P(1, d, yTop), P(-1, d, yTop), [0, 1, 0], color);
    b.quad(P(-1, d, yTop - h), P(1, d, yTop - h), P(1, d, yTop), P(-1, d, yTop), [nx, 0, nz], color);
}

/** Soft darkening of the pavement along the foot of every wall (a cheap ambient occlusion), laid on the ground. */
function buildContactShadows(R) {
    const b = new Builder();
    const W = 0.9;
    for (const bd of R.buildings) {
        const [x, y, w, h, , kind] = bd;
        if (kind !== 0) continue;
        const pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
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
