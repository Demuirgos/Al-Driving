// The diorama kit: a slab of Morocco on which the lesson scenes are built. Roads, kerbs, buildings, signs, lights,
// vehicles and people (the same models as the live drive), plus the teaching layer: arrows, zones, distances and labels.
// Axes: x to the right (east), z towards the viewer (south), y up. Traffic keeps right, so a car heading +x is at +z.

import { THREE, Builder, hash, shade, NIGHT, PALETTE, WALL_COLORS as WALLS, LEAF_COLORS } from '../drive/core.js';
import { materials, vehicleParts, wheelGeometry, pedestrianBody, makeSheepPose, poseSheep, SHEEP_STRIDE, lampMaterial, PLAYER_VEHICLES, THIGH_GEO, SHIN_GEO, FOOT_GEO, UPPER_GEO, FORE_GEO, HAND_GEO } from '../drive/models.js';
import { dressFigure, figureMaterial, handPose, makeFigure, poseFigure, stepLength, swingHand } from '../drive/gait.js';
import { Path, track, visibility, during, clamp, smooth, lerp } from './motion.js';

export { THREE, Path, track, visibility, during, clamp, smooth, lerp };

export const C = {
    ...PALETTE,
    mint: '#4df0b4', red: '#ff5a52', amber: '#ffb830', blue: '#4aa8ff', violet: '#b79cff', white: '#ffffff'
};

// ---------------------------------------------------------------- shared resources

const mats = {}, geoms = {};
const mat = (key, make) => mats[key] ??= make();
const std = (key, opts) => mat(key, () => new THREE.MeshStandardMaterial(opts));
const geom = (key, make) => geoms[key] ??= make();
const plane = () => geom('plane', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

function texture(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
}
const glowTexture = () => mats.glowTex ??= texture(64, 64, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
});
const glowMaterial = color => mat('glow' + color, () => new THREE.SpriteMaterial({
    map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));

export const FONT = '"Inter","Segoe UI Variable Text","Segoe UI",system-ui,Arial,sans-serif';
const partsCache = new Map();

/** Road-sign artwork by code (SVG markup for a 100 x 100 box), handed over by the app. */
let signArt = {};
export const setSignArt = art => { signArt = art; };

// type: [kind, length, width, model?] for the vehicle factory of drive/models.js
const VEHICLES = {
    learner: [-1, 4.3, 1.8], car: [0, 4.2, 1.75], taxi: [5, 4.1, 1.72], van: [7, 5, 1.95], truck: [1, 7.6, 2.35], bus: [4, 10.5, 2.5],
    ambulance: [2, 5.3, 2], wreck: [3, 7, 2.35], scooter: [6, 1.8, 0.7], moto: [10, 2.1, 0.8], tractor: [8, 6.3, 2], cart: [9, 4.2, 1.6],
    police: [11, 4.4, 1.8], bicycle: [12, 1.8, 0.6],
    // The driving-school motorcycle, truck and minibus of the live drive (PLAYER_VEHICLES), the heavy ones shortened to fit the slabs.
    learnerMoto: [-1, 2.1, 0.8, 7], learnerTruck: [-1, 6.4, 2.3, 5], learnerBus: [-1, 7, 2.35, 6]
};
const TWO_WHEELS = new Set(['scooter', 'moto', 'bicycle', 'learnerMoto']);
/** The learner's vehicle for each licence category. */
const LEARNERS = { B: 'learner', A: 'learnerMoto', C: 'learnerTruck', D: 'learnerBus' };
const CAR_SPAN = VEHICLES.learner[1] * 1.14;      // the learner car's length on the slab: other learners keep its front where it was

const at = (x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -yaw, 0)), new THREE.Vector3(sx, sy, sz));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** 'E' | 'S' | 'W' | 'N' or radians. */
export const heading = d => typeof d === 'number' ? d : { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 }[d];

export class Stage {
    /**
     * size: the slab in metres [x, z]; ground: its surface colour; T: length of the loop in seconds; still: the moment
     * shown on pictures and with reduced motion; height: optional (x, z) => metres for hills; night: 0..1.
     * learner: the licence category (B, A, C, D), which sets the vehicle the learner drives; carOnly: the scene is about
     * a car (its limits, its mirrors, its parking bay), so the learner keeps the car whatever the category.
     */
    constructor({ size = [48, 32], ground = C.grass, T = 12, still, height = null, night = 0, dusk = false, wet = false, bg, view = {}, learner = 'B', carOnly = false } = {}) {
        this.learner = carOnly ? 'B' : learner;
        this.swapped = false;                       // whether the learner drives something other than the car
        this.w = size[0]; this.d = size[1];
        this.T = T; this.still = still ?? T * 0.5;
        this.h = height; this.night = night; this.wet = wet; this.dusk = dusk;
        this.view = { az: -0.42, el: 0.72, zoom: size[0] > 60 ? 1.24 : 1.12, ...view };
        this.big = Math.max(1, size[0] / 50);       // words grow with the slab, to stay readable
        this.bg = bg ?? (night > 0.5 ? ['#1c2a47', '#070b14'] : dusk ? ['#6a4a5e', '#1a1420'] : ['#3d6a6c', '#12201f']);
        this.scene = new THREE.Scene();
        this.overlay = new THREE.Group();          // words and ticks: left out of cover pictures
        this.scene.add(this.overlay);
        this.marks = [];                            // arrows, zones and measures on the ground: left out of cover pictures too
        this.solid = new Builder(); this.flat = new Builder(); this.paint = new Builder(); this.win = new Builder();
        this.updates = []; this.owned = []; this.signs = []; this.blocks = []; this.actors = []; this.hero = null;
        this.seed = 1;
        this.#slab(ground);
    }

    y(x, z) { return this.h ? this.h(x, z) : 0; }
    rnd() { return hash(this.seed++, 77); }
    /** Runs fn(t) on every frame. */
    on(fn) { this.updates.push(fn); return this; }
    /** Remembers something to dispose of with the stage. */
    own(x) { this.owned.push(x); return x; }

    mesh(geo, material, { parent = this.scene, cast = true, receive = true, x = 0, y = 0, z = 0, yaw = 0 } = {}) {
        const m = new THREE.Mesh(geo, material);
        m.castShadow = cast; m.receiveShadow = receive;
        m.position.set(x, y, z); m.rotation.y = -yaw;
        parent.add(m);
        return m;
    }

    #slab(color) {
        const { w, d } = this, X = w / 2, Z = d / 2, deep = -2.2;
        const nx = this.h ? Math.ceil(w / 1.5) : 1, nz = this.h ? Math.ceil(d / 1.5) : 1;
        const p = (i, j) => { const x = -X + w * i / nx, z = -Z + d * j / nz; return [x, this.y(x, z), z]; };
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            const q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
            const e1 = q[1].map((v, k) => v - q[0][k]), e2 = q[3].map((v, k) => v - q[0][k]);
            const n = [e2[1] * e1[2] - e2[2] * e1[1], e2[2] * e1[0] - e2[0] * e1[2], e2[0] * e1[1] - e2[1] * e1[0]];
            const L = Math.hypot(...n) || 1;
            this.flat.quad(...q, n.map(v => v / L), this.h ? shade(color, (hash(i, j) - 0.5) * 0.05) : color);
        }
        // Cut faces: a dark crust, then earth.
        const side = (a, c, n, N) => {
            for (let k = 0; k < N; k++) {
                const x0 = lerp(a[0], c[0], k / N), z0 = lerp(a[1], c[1], k / N), x1 = lerp(a[0], c[0], (k + 1) / N), z1 = lerp(a[1], c[1], (k + 1) / N);
                const y0 = this.y(x0, z0), y1 = this.y(x1, z1);
                this.solid.quad([x0, y0, z0], [x1, y1, z1], [x1, y1 - 0.45, z1], [x0, y0 - 0.45, z0], n, shade(color, -0.16));
                this.solid.quad([x0, y0 - 0.45, z0], [x1, y1 - 0.45, z1], [x1, y1 - 1.1, z1], [x0, y0 - 1.1, z0], n, C.earth);
                this.solid.quad([x0, y0 - 1.1, z0], [x1, y1 - 1.1, z1], [x1, deep, z1], [x0, deep, z0], n, C.earthDark);
            }
        };
        side([-X, Z], [X, Z], [0, 0, 1], nx); side([-X, -Z], [X, -Z], [0, 0, -1], nx);
        side([-X, -Z], [-X, Z], [-1, 0, 0], nz); side([X, -Z], [X, Z], [1, 0, 0], nz);
    }

    // ------------------------------------------------------------ roads

    #ribbon(b, path, o0, o1, y, color, s0 = 0, s1 = path.length, step = 1) {
        const n = Math.max(1, Math.ceil((s1 - s0) / step));
        const pt = (s, off) => {
            const [x, z] = path.at(s), a = path.angle(s), px = x - Math.sin(a) * off, pz = z + Math.cos(a) * off;
            return [px, this.y(px, pz) + y, pz];
        };
        for (let k = 0; k < n; k++) {
            const a = s0 + (s1 - s0) * k / n, c = s0 + (s1 - s0) * (k + 1) / n;
            b.quad(pt(a, o0), pt(c, o0), pt(c, o1), pt(a, o1), [0, 1, 0], color);
        }
    }

    /**
     * A carriageway along a path. line: 'dash' | 'solid' | 'none'; edges: white edge lines; gaps: [from, to] stretches
     * without markings; solid: stretches where the dashed line is continuous; verge: colour of a wider strip beneath.
     */
    road(points, { w = 7, line = 'dash', edges = false, color = C.country, gaps = [], solid = [], verge = null } = {}) {
        const p = points instanceof Path ? points : new Path(points);
        const step = this.h || p.pts.length > 2 ? 0.8 : 60;
        if (verge) this.#ribbon(this.flat, p, -w / 2 - 1.4, w / 2 + 1.4, 0.012, verge, 0, p.length, step);
        this.#ribbon(this.flat, p, -w / 2, w / 2, 0.025, color, 0, p.length, step);
        const free = s => !gaps.some(([a, b]) => s > a && s < b);
        if (line !== 'none') for (let s = line === 'solid' ? 0 : 1; s < p.length - 0.5; s += 1) {
            const full = line === 'solid' || solid.some(([a, b]) => s > a && s < b);
            if (free(s) && (full || (s - 1) % 4 < 2)) this.#ribbon(this.paint, p, -0.09, 0.09, 0.045, C.paint, s, Math.min(p.length, s + 1));
        }
        if (edges) for (const e of [-1, 1]) for (let s = 0; s < p.length; s += 2)
            if (free(s + 1)) this.#ribbon(this.paint, p, e * (w / 2 - 0.3) - 0.07, e * (w / 2 - 0.3) + 0.07, 0.045, C.paint, s, Math.min(p.length, s + 2));
        return p;
    }

    /** Painted line on the road; dash: length of the dashes, 0 for a continuous line. */
    line(x0, z0, x1, z1, w = 0.16, color = C.paint, dash = 0) {
        const p = new Path([[x0, z0], [x1, z1]]), step = this.h ? 1 : 60;
        if (!dash) this.#ribbon(this.paint, p, -w / 2, w / 2, 0.045, color, 0, p.length, step);
        else for (let s = 0; s < p.length; s += dash * 2) this.#ribbon(this.paint, p, -w / 2, w / 2, 0.045, color, s, Math.min(p.length, s + dash), step);
        return this;
    }

    /** Coloured ground area from four [x, z] corners. */
    patch(pts, color, y = 0.02) {
        this.flat.quad(...pts.map(([x, z]) => [x, this.y(x, z) + y, z]), [0, 1, 0], color);
        return this;
    }
    rect(x0, z0, x1, z1, color, y = 0.02) { return this.patch([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], color, y); }

    /** Zebra crossing centred on (x, z), over a road that runs along 'x' or 'z'. */
    zebra(x, z, road = 'x', w = 7, depth = 3) {
        for (let o = -w / 2 + 0.55; o < w / 2 - 0.2; o += 1.05) {
            if (road === 'x') this.line(x - depth / 2, z + o, x + depth / 2, z + o, 0.55);
            else this.line(x + o, z - depth / 2, x + o, z + depth / 2, 0.55);
        }
        return this;
    }

    /** A raised plot of any outline, from [x, z] corners in order. */
    plot(pts, color, y1 = 0.15, y0 = 0) {
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z))), { depth: y1 - y0, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y1, 0);
        this.solid.add(g, new THREE.Matrix4(), color);
        g.dispose();
        return this;
    }

    /** A raised block (pavement with kerb, grass inside). r: corner radius; pave: width of the pavement. */
    block(x0, z0, x1, z1, { r = 2.6, inner = C.grass, pave = 2, color = C.pave } = {}) {
        const slab = (a0, b0, a1, b1, rad, y0, y1, col) => {
            const s = new THREE.Shape();
            rad = Math.max(0.05, Math.min(rad, (a1 - a0) / 2 - 0.01, (b1 - b0) / 2 - 0.01));
            s.moveTo(a0 + rad, b0); s.lineTo(a1 - rad, b0); s.absarc(a1 - rad, b0 + rad, rad, -Math.PI / 2, 0);
            s.lineTo(a1, b1 - rad); s.absarc(a1 - rad, b1 - rad, rad, 0, Math.PI / 2);
            s.lineTo(a0 + rad, b1); s.absarc(a0 + rad, b1 - rad, rad, Math.PI / 2, Math.PI);
            s.lineTo(a0, b0 + rad); s.absarc(a0 + rad, b0 + rad, rad, Math.PI, Math.PI * 1.5);
            // Turned a quarter about x, the drawing's y becomes +z and its depth points down.
            const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 6 }).rotateX(Math.PI / 2).translate(0, y1, 0);
            this.solid.add(g, new THREE.Matrix4(), col);
            g.dispose();
        };
        slab(x0, z0, x1, z1, r, 0, 0.13, C.kerb);
        slab(x0 + 0.22, z0 + 0.22, x1 - 0.22, z1 - 0.22, r - 0.22, 0.1, 0.15, color);
        if (inner && x1 - x0 > pave * 2 + 1 && z1 - z0 > pave * 2 + 1)
            slab(x0 + pave, z0 + pave, x1 - pave, z1 - pave, r - pave * 0.6, 0.1, 0.19, inner);
        this.blocks.push([x0, z0, x1, z1]);
        return this;
    }

    /**
     * A street plan on an asphalt slab: one road along x (ew = its width) and one along z (ns), pavement blocks between
     * them. arms: which arms exist ('NESW'); cross: how far the centre lines stay away from the junction;
     * skip: 'N' leaves out the houses, 'S' the planting near the viewer.
     */
    town({ ew = 7, ns = 7, arms = 'NESW', line = 'dash', inner = C.grass, cross = 5, skip = '' } = {}) {
        const X = this.w / 2, Z = this.d / 2, a = ew / 2, c = ns / 2, opt = { inner }, has = k => arms.includes(k);
        if (has('N')) { this.block(-X, -Z, -c, -a, opt); this.block(c, -Z, X, -a, opt); } else this.block(-X, -Z, X, -a, opt);
        if (has('S')) { this.block(-X, a, -c, Z, opt); this.block(c, a, X, Z, opt); } else this.block(-X, a, X, Z, opt);
        if (!has('W')) this.block(-X, -a - 1, -c, a + 1, { inner: null, r: 0.2 });
        if (!has('E')) this.block(c, -a - 1, X, a + 1, { inner: null, r: 0.2 });
        const gap = has('N') || has('S') ? c + cross : 0, dash = line === 'solid' ? 0 : 1.6;
        if (line !== 'none') {
            if (has('W')) this.line(-gap, 0, -X, 0, 0.16, C.paint, dash);
            if (has('E')) this.line(gap, 0, X, 0, 0.16, C.paint, dash);
            if (has('N')) this.line(0, -a - cross, 0, -Z, 0.16, C.paint, dash);
            if (has('S')) this.line(0, a + cross, 0, Z, 0.16, C.paint, dash);
        }
        // Houses on the far side; trees and low planting near the viewer, so that nothing hides the road.
        const depth = Math.min(5.4, Z - a - 3.4);
        if (!skip.includes('N') && depth > 2.6) for (const [x0, x1] of has('N') ? [[-X, -c], [c, X]] : [[-X, X]])
            for (let x = x0 + 1.4; x < x1 - 5;) {
                let bw = 5 + this.rnd() * 3.2;
                if (x1 - 1.4 - x - bw < 4) bw = Math.min(9, x1 - 1.4 - x);
                this.building(x + bw / 2, -Z + 0.6 + depth / 2, bw, depth, 1 + Math.floor(this.rnd() * 1.9));
                x += bw + (this.rnd() < 0.3 ? 1.6 : 0.12);
            }
        if (!skip.includes('S')) for (const [x0, x1] of has('S') ? [[-X, -c], [c, X]] : [[-X, X]])
            for (let x = x0 + 4; x < x1 - 3; x += 6.5)
                if (this.rnd() < 0.5) this.tree(x, Z - 3 + this.rnd(), 2.4 + this.rnd()); else this.bush(x, Z - 3 + this.rnd());
        return this;
    }

    // ------------------------------------------------------------ scenery

    box(x, y, z, sx, sy, sz, color, yaw = 0) { this.solid.box(x, y + this.y(x, z), z, sx, sy, sz, color, -yaw); return this; }

    /** A flat-roofed Moroccan house; its front faces the viewer (+z). */
    building(x, z, w, d, floors = 2, color = WALLS[Math.floor(this.rnd() * WALLS.length)], { shop = this.rnd() < 0.45 } = {}) {
        const H = 0.15 + floors * 2.9, Y = this.y(x, z), f = z + d / 2;
        this.solid.box(x, Y + H / 2, z, w, H, d, color);
        this.solid.box(x, Y + 0.35, z, w + 0.12, 0.7, d + 0.12, shade(color, -0.2));
        for (const [ox, oz, sx, sz] of [[0, d / 2, w + 0.2, 0.24], [0, -d / 2, w + 0.2, 0.24], [w / 2, 0, 0.24, d + 0.2], [-w / 2, 0, 0.24, d + 0.2]])
            this.solid.box(x + ox, Y + H + 0.22, z + oz, sx, 0.5, sz, shade(color, -0.07));
        const pane = (px, py, pz, s, h, side, lit) => {
            this.solid.box(px, py, pz, side ? 0.1 : s + 0.24, h + 0.24, side ? s + 0.24 : 0.1, shade(color, 0.09));
            this.win.box(px, py, pz, side ? 0.16 : s, h, side ? s : 0.16, lit && this.night > 0.3 ? '#ffd489' : C.glass);
        };
        const n = Math.max(1, Math.floor(w / 1.9)), nd = Math.max(1, Math.floor(d / 2.3)), door = Math.floor(n / 2);
        for (let k = 0; k < floors; k++) {
            const wy = Y + 1.75 + k * 2.9;
            if (k > 0 || !shop) for (let i = 0; i < n; i++) if (k > 0 || i !== door) pane(x - w / 2 + w * (i + 0.5) / n, wy, f, 0.85, 1.15, false, hash(x, k, i) < 0.6);
            if (k > 0) for (const s of [-1, 1]) for (let i = 0; i < nd; i++) pane(x + s * w / 2, wy, z - d / 2 + d * (i + 0.5) / nd, 0.8, 1.1, true, hash(z, k, i, s) < 0.55);
        }
        if (shop) {
            this.win.box(x, Y + 1.35, f, w * 0.78, 1.9, 0.14, this.night > 0.3 ? '#ffdf9f' : '#6d7f89');
            this.solid.add(geom('awning', () => new THREE.BoxGeometry(1, 0.1, 1.3).rotateX(0.35)), at(x, Y + 2.65, f + 0.6, 0, w * 0.86, 1, 1),
                ['#2f8f83', '#b5473a', '#d99a2b', '#3f6fb0'][Math.floor(this.rnd() * 4)]);
        } else this.solid.box(x - w / 2 + w * (door + 0.5) / n, Y + 1.15, f + 0.03, 1.1, 2.1, 0.12, ['#3d7a78', '#6b4a32', '#2f5d8c'][Math.floor(this.rnd() * 3)]);
        if (this.rnd() < 0.6) this.solid.box(x + w * 0.2, Y + H + 0.8, z - d * 0.15, 1.6, 1.3, 1.6, shade(color, -0.04));
        return this;
    }

    tree(x, z, h = 3) {
        const Y = this.y(x, z), g = LEAF_COLORS[Math.floor(this.rnd() * 3)];
        this.solid.add(geom('trunk', () => new THREE.CylinderGeometry(0.14, 0.22, 1, 7).translate(0, 0.5, 0)), at(x, Y, z, 0, 1, h * 0.55, 1), '#7a5a3e');
        const crown = geom('crown', () => new THREE.IcosahedronGeometry(1, 1));
        this.solid.add(crown, at(x, Y + h * 0.8, z, this.rnd() * 3, h * 0.36), g);
        this.solid.add(crown, at(x + h * 0.16, Y + h * 0.62, z + h * 0.1, 1, h * 0.25), shade(g, -0.05));
        this.solid.add(crown, at(x - h * 0.17, Y + h * 0.66, z - h * 0.05, 2, h * 0.24), shade(g, 0.05));
        return this;
    }
    palm(x, z, h = 5.5) {
        const Y = this.y(x, z);
        this.solid.add(geom('palmTrunk', () => new THREE.CylinderGeometry(0.14, 0.24, 1, 7).translate(0, 0.5, 0)), at(x, Y, z, 0, 1, h, 1), '#9a7650');
        const frond = geom('frond', () => {
            const g = new THREE.BoxGeometry(2.3, 0.05, 0.5, 4, 1, 1).translate(1.15, 0, 0), p = g.attributes.position;
            for (let k = 0; k < p.count; k++) { const u = p.getX(k) / 2.3; p.setY(k, p.getY(k) + 0.35 * u - 1.35 * u * u); p.setZ(k, p.getZ(k) * (1 - u * 0.75)); }
            g.computeVertexNormals();
            return g;
        });
        for (let k = 0; k < 9; k++) this.solid.add(frond, at(x, Y + h, z, k / 9 * Math.PI * 2 + x, 0.95), k % 2 ? '#5f9548' : '#73a955');
        return this;
    }
    bush(x, z, s = 0.7) {
        this.solid.add(geom('crown', () => new THREE.IcosahedronGeometry(1, 1)), at(x, this.y(x, z) + s * 0.55, z, this.rnd() * 3, s, s * 0.75, s),
            ['#6c9a4b', '#86a94f', '#5d8a4a'][Math.floor(this.rnd() * 3)]);
        return this;
    }
    rock(x, z, s = 1, color = '#b79b7b') {
        this.solid.add(geom('rock', () => new THREE.DodecahedronGeometry(1, 0)), at(x, this.y(x, z) + s * 0.35, z, this.rnd() * 6, s, s * 0.7, s * 0.9), shade(color, (this.rnd() - 0.5) * 0.12));
        return this;
    }
    /** Trees, bushes and rocks at random spots where keep(x, z) allows them. */
    scatter(n, keep, kinds = ['tree', 'bush', 'rock', 'bush']) {
        for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
            const x = (this.rnd() - 0.5) * (this.w - 3), z = (this.rnd() - 0.5) * (this.d - 3);
            if (!keep(x, z)) continue;
            const kind = kinds[Math.floor(this.rnd() * kinds.length)];
            if (kind === 'tree') this.tree(x, z, 2.4 + this.rnd() * 1.6); else if (kind === 'palm') this.palm(x, z, 4 + this.rnd() * 2);
            else if (kind === 'rock') this.rock(x, z, 0.4 + this.rnd() * 0.8); else this.bush(x, z, 0.4 + this.rnd() * 0.5);
            k++;
        }
        return this;
    }
    cone(x, z) {
        const y = this.y(x, z);
        this.solid.add(geom('cone', () => new THREE.ConeGeometry(0.26, 0.85, 12).translate(0, 0.45, 0)), at(x, y, z, 0, 1.15), '#ff6a1f');
        this.solid.add(geom('coneBand', () => new THREE.CylinderGeometry(0.13, 0.19, 0.2, 12).translate(0, 0.45, 0)), at(x, y, z, 0, 1.17), '#ffffff');
        return this.box(x, 0.04, z, 0.7, 0.07, 0.7, '#2b2d31');
    }
    /** Roadside rail from (x0, z0) to (x1, z1). */
    rail(x0, z0, x1, z1, color = '#c3c9cd') {
        const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0), n = Math.max(1, Math.round(L / 2.4));
        for (let k = 0; k <= n; k++) this.box(lerp(x0, x1, k / n), 0.35, lerp(z0, z1, k / n), 0.12, 0.7, 0.12, '#8d949a');
        for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; this.box(lerp(x0, x1, u), 0.62, lerp(z0, z1, u), L / n, 0.26, 0.1, color, a); }
        return this;
    }
    /** Street lamp whose arm reaches over the road (toward: +1 or -1 along z). */
    lamp(x, z, toward = 1) {
        this.box(x, 2.4, z, 0.13, 4.8, 0.13, '#5b6269').box(x, 4.8, z + toward * 0.8, 0.12, 0.1, 1.7, '#5b6269').box(x, 4.72, z + toward * 1.5, 0.34, 0.1, 0.7, '#ffe9b8');
        if (this.night > 0.3) { this.pool(x, z + toward * 1.6, 4.2, '#ffcf87', 0.5); this.#sprite(x, this.y(x, z) + 4.65, z + toward * 1.5, 1.8, '#ffd58e'); }
        return this;
    }
    /** A pool of light on the ground. */
    pool(x, z, r, color, opacity) {
        const m = this.own(new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
        const p = this.mesh(plane(), m, { cast: false, receive: false, x, y: this.y(x, z) + 0.2, z });
        p.scale.set(r * 2, 1, r * 2); p.renderOrder = 4;
        return p;
    }
    #sprite(x, y, z, s, color, parent = this.scene) {
        const p = new THREE.Sprite(glowMaterial(color));
        p.position.set(x, y, z); p.scale.setScalar(s); p.renderOrder = 8;
        parent.add(p);
        return p;
    }

    // ------------------------------------------------------------ signs and lights

    /** A road sign read by drivers travelling along `dir` (radians; or 'E', 'N', 'W', 'S'). */
    sign(code, x, z, dir = 'E', { size = 2.2, y = 2.7, pole = true, parent = this.scene } = {}) {
        const g = new THREE.Group();
        // The plate's +z looks back at the driver, turned part of the way towards the viewer so that it can be read.
        const back = -heading(dir) - Math.PI / 2, off = wrap(this.view.az - back);
        g.position.set(x, this.y(x, z), z); g.rotation.y = back + (Math.abs(off) < 1.9 ? off * 0.5 : 0);
        if (pole) this.mesh(geom('signPole', () => new THREE.CylinderGeometry(0.06, 0.06, 1, 8).translate(0, 0.5, 0)), std('pole', { color: '#9aa1a8', roughness: 0.4, metalness: 0.5 }), { parent: g }).scale.set(1.2, y + size * 0.4, 1.2);
        const art = signPlate(code), plate = geom('plate', () => new THREE.PlaneGeometry(1, 1));
        this.mesh(plate, art.front, { parent: g, y, z: 0.1, receive: false }).scale.setScalar(size);
        this.mesh(plate, art.back, { parent: g, y, z: 0.08, receive: false }).scale.setScalar(size);
        parent.add(g);
        this.signs.push(art.ready);
        return g;
    }

    /** Traffic light facing drivers who travel along dir. state(t): 'g' | 'a' | 'r' | 'f' (flashing amber). */
    light(x, z, dir, state) {
        const g = new THREE.Group();
        g.position.set(x, this.y(x, z), z); g.rotation.y = -heading(dir) - Math.PI / 2;
        const dark = std('lightBody', { color: '#22262b', roughness: 0.6 }), off = mat('bulbOff', () => new THREE.MeshBasicMaterial({ color: '#33383d' }));
        this.mesh(geom('signPole', () => new THREE.CylinderGeometry(0.06, 0.06, 1, 8).translate(0, 0.5, 0)), dark, { parent: g }).scale.set(1.6, 2.6, 1.6);
        this.mesh(geom('lightBox', () => new THREE.BoxGeometry(0.78, 2.1, 0.5)), dark, { parent: g, y: 3.4 });
        const bulbs = [['r', '#ff3b30', 4.05], ['a', '#ffb020', 3.4], ['g', '#27e06d', 2.75]].map(([k, color, y]) => ({
            k, on: mat('bulb' + k, () => new THREE.MeshBasicMaterial({ color, toneMapped: false })), glow: this.#sprite(0, y, 0.4, 1.9, color, g),
            m: this.mesh(geom('lens', () => new THREE.CircleGeometry(0.27, 20)), off, { parent: g, y, z: 0.26, cast: false, receive: false })
        }));
        this.scene.add(g);
        this.on(t => {
            const s = state(t), lit = s === 'f' ? (t * 1.6 % 1 < 0.5 ? 'a' : '') : s;
            for (const b of bulbs) { b.m.material = b.k === lit ? b.on : off; b.glow.visible = b.k === lit; }
        });
        return g;
    }

    // ------------------------------------------------------------ actors

    /** The motion of something along a path: distance as a function of time. Keys name a distance or an [x, z] point on the path. */
    #run(path, keys) {
        if (!path) return [null, null];
        const run = path instanceof Path ? path : new Path(path);
        return [run, track((keys ?? [[0, 0], [this.T, run.length]]).map(([t, s]) => [t, Array.isArray(s) ? run.near(s[0], s[1]) : s]))];
    }

    /**
     * A vehicle. type: a key of VEHICLES. path: points or Path, with keys [time, where]; or pos [x, z, dir] for a parked
     * one. Brake lamps follow the motion. left / right / hazard / siren / lights / beam / brake: time windows or true.
     * you: the learner, in the vehicle of the stage's licence category unless a type is given. ghost: 0..1 see-through.
     * tint: colour over the paint. roll: fn(t) tilting the body. length: metres, in place of the type's own.
     * live: fn(t) => { x, z, a, v, acc, s, turn, vis } in place of a path, for motion that comes from elsewhere (the replay).
     * model: the variant of the type (for the learner, a CarModel of the live drive); width: metres, as length.
     */
    car({ type = 'car', color = 0, id = 1, model, length, width, path, keys, pos, left, right, hazard, siren, lights = this.night > 0.3, beam, brake, you = false, scale = 1.14, when, ghost = 0, tint, roll, live } = {}) {
        // In place of the car, the learner's motorcycle, truck or minibus: its front where the car's was, so that it
        // still stops at the line and keeps the gap ahead; the heavy ones drawn at their true size.
        let back = 0;
        if (you && type === 'car') {
            type = LEARNERS[this.learner] ?? 'learner';
            if (type !== 'learner') {
                this.swapped = true;
                if (VEHICLES[type][1] > 5) scale = Math.min(scale, 1);
                back = (VEHICLES[type][1] * scale - CAR_SPAN) / 2;
            }
        }
        const [kind, L0, W0, fixedModel] = VEHICLES[type], L = length ?? L0, W = width ?? W0;
        model ??= fixedModel ?? 0;
        const M = materials(), key = `${kind}|${color}|${id}|${model}|${L}`;
        if (!partsCache.has(key)) partsCache.set(key, vehicleParts(kind, color, L, W, id, model));
        const P = partsCache.get(key), group = new THREE.Group(), body = new THREE.Group();
        group.add(body); this.scene.add(group);
        const look = m => {
            if (!ghost && !tint) return m;
            const k = this.own(m.clone());
            if (tint) k.color.set(tint);
            if (ghost) { k.transparent = true; k.opacity = 1 - ghost; k.depthWrite = false; }
            return k;
        };
        for (const [g, m] of [['paint', M.paint], ['glass', M.glass], ['trim', M.trim], ['roof', M.paint]])
            if (P.geos[g]) this.mesh(P.geos[g], look(m), { parent: body, cast: !ghost });
        const lamp = P.geos.lamp ? this.mesh(P.geos.lamp, lampMaterial(false, false, false, false, false), { parent: body, cast: false }) : null;
        const wheelMat = look(std('wheel', { vertexColors: true, roughness: 0.6, metalness: 0.3 }));
        const wheels = P.wheels.map(w => {
            const pivot = new THREE.Group();
            pivot.position.set(w.x, w.r, w.z);
            const m = this.mesh(geom('wheel' + w.style, () => wheelGeometry(w.style)), wheelMat, { parent: pivot, cast: !ghost });
            m.scale.set(w.r, w.r, w.w);
            group.add(pivot);
            return { pivot, m, w };
        });
        const two = TWO_WHEELS.has(type), hw = two ? 0.2 : W / 2 - 0.15, ly = two ? 0.9 : L > 6 ? 1 : 0.8;
        const glow = (x, y, z, s, color) => { const p = this.#sprite(x, y, z, s, color, body); p.visible = false; return p; };
        const G = {
            l: [glow(L / 2, ly, -hw, 1.5, '#ff9d1f'), glow(-L / 2, ly, -hw, 1.5, '#ff9d1f')],
            r: [glow(L / 2, ly, hw, 1.5, '#ff9d1f'), glow(-L / 2, ly, hw, 1.5, '#ff9d1f')],
            b: [glow(-L / 2 - 0.1, ly, -hw * 0.9, 1.3, '#ff2a20'), glow(-L / 2 - 0.1, ly, hw * 0.9, 1.3, '#ff2a20')],
            h: [glow(L / 2 + 0.1, ly, -hw * 0.8, 1.2, '#ffe6b0'), glow(L / 2 + 0.1, ly, hw * 0.8, 1.2, '#ffe6b0')],
            s: type === 'ambulance' ? [glow(L / 2 - 1.6, 2.7, -0.4, 3, '#ff3030'), glow(L / 2 - 1.6, 2.7, 0.4, 3, '#3a7bff')] : []
        };
        if (you) {
            // The learner: a school sign on the roof (where the vehicle has one) and a mint ring on the ground.
            const spot = kind === -1 && PLAYER_VEHICLES[model] ? PLAYER_VEHICLES[model].sign?.(L) ?? null : type === 'learner' ? [-0.3, 1.7] : null;
            if (spot) {
                const face = mat('school', () => new THREE.MeshStandardMaterial({ roughness: 0.5, map: texture(256, 80, (c, w, h) => {
                    c.fillStyle = '#1f5fbf'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `800 38px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('AUTO-ÉCOLE', w / 2, h / 2 + 3);
                }) }));
                const side = std('schoolSide', { color: '#1f5fbf', roughness: 0.5 });
                this.mesh(geom('schoolSign', () => new THREE.BoxGeometry(0.34, 0.42, 1.25)), [face, face, side, side, side, side], { parent: body, x: spot[0], y: spot[1] });
            }
            const ring = this.mesh(geom('youRing', () => new THREE.RingGeometry(2.75, 3.05, 48).rotateX(-Math.PI / 2)),
                mat('youRing', () => new THREE.MeshBasicMaterial({ color: C.mint, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })), { parent: group, y: 0.17, cast: false, receive: false });
            ring.scale.setScalar(Math.max(1, (L / 2 + 0.6) / 2.75));
            ring.renderOrder = 3;
        }
        let cone = null;
        if (lights || beam) {
            const map = mats.beamTex ??= texture(128, 64, (c, w, h) => {
                const img = c.createImageData(w, h);
                for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
                    const u = i / w, v = Math.abs(j / h - 0.5) * 2, spread = 0.22 + 0.78 * u;
                    img.data.set([255, 240, 200, smooth((spread - v) / 0.3) * Math.min(1, u * 8) * (1 - u) ** 1.2 * 255], (j * w + i) * 4);
                }
                c.putImageData(img, 0, 0);
            });
            cone = this.mesh(plane(), this.own(new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.25 + 0.55 * this.night })), { parent: group, cast: false, receive: false });
            cone.renderOrder = 4;
        }
        const [run, S] = this.#run(path, keys);
        const on = { l: during(left), r: during(right), hz: during(hazard), si: during(siren), li: during(lights), br: during(brake), hi: during(beam) };
        const vis = visibility(when), wb = L * 0.58, fixed = pos ? [pos[0], pos[1], heading(pos[2] ?? 'E')] : null;
        const halts = !!S && S(0) !== S(this.T);       // a car that only stands still keeps its brake lamps off
        const V = { group, body, L, W, k: scale, s: null, front: L * scale / 2, side: W * scale / 2, path: run, x: 0, z: 0, a: 0, v: 0, vis: 1 };
        this.on(t => {
            let x, z, a, v = 0, acc = 0, s = 0, q = null;
            if (live) { q = live(t); ({ x, z, a } = q); v = q.v ?? 0; acc = q.acc ?? 0; s = q.s ?? 0; }
            else if (fixed) { [x, z, a] = fixed; x -= Math.cos(a) * back; z -= Math.sin(a) * back; }
            else {
                const e = 0.06, s1 = S(Math.min(this.T, t + e)), s0 = S(Math.max(0, t - e));
                s = S(t); v = (s1 - s0) / (2 * e); acc = (Math.abs(s1 - s) - Math.abs(s - s0)) / (e * e);
                [x, z] = run.at(s - back); a = run.angle(s - back, wb);
            }
            V.x = x; V.z = z; V.a = a; V.v = v; V.s = fixed ? null : s - back;
            // Cars rise out of the slab's edge and sink back into it.
            V.vis = vis(t) * (q ? q.vis ?? 1 : fixed ? 1 : smooth(Math.min(this.w / 2 - Math.abs(x), this.d / 2 - Math.abs(z)) / (L * 0.55)));
            group.visible = V.vis > 0.02;
            if (!group.visible) return;
            const hx = Math.cos(a) * wb / 2, hz = Math.sin(a) * wb / 2, yf = this.y(x + hx, z + hz), yr = this.y(x - hx, z - hz);
            group.position.set(x, (yf + yr) / 2 + 0.03, z);
            group.rotation.set(0, -a, Math.atan2(yf - yr, wb), 'YZX');
            group.scale.setScalar(scale * V.vis);
            const turn = q ? q.turn ?? 0 : run ? wrap(run.angle(s - back + 0.6, 0.6) - run.angle(s - back - 0.6, 0.6)) / 1.2 : 0;
            body.rotation.z = clamp(acc * 0.004, -0.035, 0.03);
            body.rotation.x = roll ? roll(t) : two ? clamp(v * v * turn / 9.8, -0.5, 0.5) : clamp(-v * v * turn * 0.004, -0.04, 0.04);
            for (const { pivot, m, w } of wheels) { if (w.front) pivot.rotation.y = -clamp(Math.atan(turn * wb), -0.6, 0.6); m.rotation.z = -s / w.r; }
            const blink = t * 1.7 % 1 < 0.55, warn = on.hz(t), l = (on.l(t) || warn) && blink, r = (on.r(t) || warn) && blink;
            const b = on.br(t) || (!!run && (Math.abs(v) < 0.08 ? halts && !warn : acc < -1.1));
            const si = on.si(t), phase = t * 4 % 1 < 0.5, far = on.hi(t), li = far || on.li(t);
            if (lamp) lamp.material = lampMaterial(b, l, r, si && phase, si && !phase, li);
            for (const p of G.l) p.visible = l;
            for (const p of G.r) p.visible = r;
            for (const p of G.b) p.visible = b;
            for (const p of G.h) p.visible = li;
            G.s.forEach((p, k) => { p.visible = si && (k ? !phase : phase); });
            if (cone) {
                cone.visible = li;
                cone.scale.set(far ? 24 : 11, 1, far ? 11 : 6.5); cone.position.set(L / 2 + (far ? 12 : 5.5), 0.1, 0);
            }
        });
        if (you && !this.hero) this.hero = V;
        this.actors.push(V);
        return V;
    }

    /**
     * A full trailer towed on a drawbar by a vehicle that moves along a path: a box body on two axles, following in its
     * tracks. length: metres; cargo: colour of the box; gap: metres between the vehicle and the trailer.
     */
    trailer(V, { length = 6.4, cargo = '#cfc6b4', gap = 1.2 } = {}) {
        const k = V.k, h = length / 2, W = V.W, g = gap / k, r = 0.5, b = new Builder(), dark = '#202124';
        const tyre = geom('tyre', () => new THREE.CylinderGeometry(1, 1, 1, 18).rotateX(Math.PI / 2));
        b.box(0, 0.84, 0, length - 0.5, 0.2, 0.9, dark);                                    // chassis
        b.box(0, 2.24, 0, length, 2.52, W, cargo);                                          // box
        b.box(0, 3.52, 0, length + 0.03, 0.08, W + 0.03, shade(cargo, -0.22));             // top rail
        b.box(0, 1.03, 0, length + 0.03, 0.1, W + 0.03, '#4a4d52');                         // bottom rail
        for (let x = -h + 1.1; x < h - 0.5; x += 1.15) b.box(x, 2.24, 0, 0.05, 2.36, W + 0.02, shade(cargo, -0.08));
        b.box(-h - 0.01, 2.24, 0, 0.03, 2.4, 0.03, '#2b2d31');                             // split of the rear doors
        b.box(h + g / 2, 0.62, 0, g + 0.4, 0.12, 0.14, '#26282b');                         // drawbar
        for (const s of [-1, 1]) {
            b.add(geom('drawbarArm', () => new THREE.BoxGeometry(1, 0.1, 0.1)), at(h - 0.25, 0.66, s * 0.38, s * 0.62, 1.1), '#26282b');
            b.box(-h - 0.02, 0.74, s * (W / 2 - 0.3), 0.04, 0.14, 0.36, '#c4302b');        // rear lamps
            for (const x of [h - 1.3, -h + 1.3]) {
                b.add(tyre, at(x, r, s * (W / 2 - 0.22), 0, r, r, 0.32), '#1b1b1d');
                b.add(tyre, at(x, r, s * (W / 2 - 0.05), 0, r * 0.55, r * 0.55, 0.02), '#9aa0a7');
                b.box(x, r + 0.56, s * (W / 2 - 0.22), 1.2, 0.06, 0.4, dark);              // mudguard
            }
        }
        b.box(-h + 0.06, 0.52, 0, 0.1, 0.13, W * 0.94, '#c8ccd1');                         // underrun bar
        const group = new THREE.Group();
        this.mesh(this.own(b.build()), std('solid', { vertexColors: true, side: THREE.DoubleSide, roughness: 0.86 }), { parent: group });
        this.scene.add(group);
        this.on(() => {
            if (V.s === null || !V.path || !V.group.visible) { group.visible = false; return; }
            const s = V.s - V.front - gap - h * k, [x, z] = V.path.at(s), a = V.path.angle(s, length * k * 0.6);
            const fade = smooth(Math.min(this.w / 2 - Math.abs(x), this.d / 2 - Math.abs(z)) / (length * k * 0.55));
            group.visible = fade > 0.02;
            group.position.set(x, this.y(x, z) + 0.03, z); group.rotation.set(0, -a, 0);
            group.scale.setScalar(k * fade);
        });
        return group;
    }

    /**
     * Someone on foot. outfit 0-5 (see pedestrianBody), 6 a sheep. path and keys as for cars, or pos [x, z, dir].
     * pose: 'phone' | 'stop' | 'point' | 'wave' raises an arm (or a function of t returning one of them).
     * live: fn(t) => { x, z, a, s, v, vis } in place of a path, as for cars.
     */
    walker({ outfit = 1, id = 3, child = false, path, keys, pos, pose, when, scale = 1.4, y = 0, lie = false, live } = {}) {
        const b = pedestrianBody(outfit, id, child), g = new THREE.Group(), sc = scale * (child ? 0.66 : 1);
        const body = this.mesh(b.geo, b.animal ? materials().cloth : this.own(figureMaterial()), { parent: g });
        let sheep = null, sm = 0, st = 0;
        const slim = outfit === 2 || outfit === 3, limbs = [], F = makeFigure(), hands = [0, 1].map(() => handPose(0, -0.49, 0.05, -1, 0, 0.2)), q = { robed: b.robed, slim, hands };
        if (!b.animal) {
            const tint = color => this.own(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, color }));
            const leg = tint(b.legColor), sleeve = tint(b.armColor), skin = tint(b.handColor);
            const shoe = tint('#ffffff');
            for (const k of [0, 1])
                for (const [geo, mat, m] of [[THIGH_GEO, leg, F.thigh[k]], [SHIN_GEO, leg, F.shin[k]], [FOOT_GEO, shoe, F.foot[k]], [UPPER_GEO, sleeve, F.upper[k]], [FORE_GEO, sleeve, F.fore[k]], [HAND_GEO, skin, F.fore[k]]]) {
                    const o = this.mesh(geo, mat, { parent: g });
                    o.matrixAutoUpdate = false; limbs.push([o, m]);
                }
            body.matrixAutoUpdate = false; limbs.push([body, F.body]);
        } else {
            // A sheep: head and legs on their own, posed by poseSheep.
            const P = makeSheepPose(), mat = body.material;
            body.matrixAutoUpdate = false; body.matrix = P.body;
            for (const [geo, M] of [[b.head, P.head], ...P.upper.map(M => [b.upper, M]), ...P.lower.map(M => [b.lower, M])]) {
                const o = this.mesh(geo, mat, { parent: g }); o.matrixAutoUpdate = false; o.matrix = M;
            }
            sheep = P;
        }
        this.scene.add(g);
        const [run, S] = this.#run(path, keys), vis = visibility(when), V = { group: g, x: 0, z: 0, a: 0, vis: 1, L: 0.5, W: 0.6 };
        this.actors.push(V);
        const gesture = typeof pose === 'function' ? pose : () => pose;
        this.on(t => {
            let x, z, a, s = 0, v = 0, edge = 1;
            if (live) { const q = live(t); ({ x, z, a } = q); s = q.s ?? 0; v = (q.v ?? 0) / sc; edge = q.vis ?? 1; }
            else if (run) {
                s = S(t); [x, z] = run.at(s); a = run.angle(s, 0.6);
                const ds = S(Math.min(this.T, t + 0.05)) - S(Math.max(0, t - 0.05));
                v = Math.abs(ds) / Math.max(0.05, Math.min(this.T, t + 0.05) - Math.max(0, t - 0.05)) / sc; if (ds < -0.01) a += Math.PI;
                edge = smooth(Math.min(this.w / 2 - Math.abs(x), this.d / 2 - Math.abs(z)) / 0.8);
            } else { [x, z] = pos; a = heading(pos[2] ?? 'S'); }
            V.x = x; V.z = z; V.a = a; V.vis = vis(t) * edge;
            g.visible = V.vis > 0.02;
            // Feet on the pavement: blocks stand 0.15 m above the road.
            const floor = this.blocks.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1) ? 0.17 : 0.03;
            const p = gesture(t), m = smooth(v / 0.5);
            g.position.set(x, this.y(x, z) + y + floor + (lie ? 0.25 : 0), z);
            g.rotation.set(lie ? Math.PI / 2 : 0, -a, 0, 'YXZ');
            g.scale.setScalar(sc * V.vis);
            if (sheep) {
                // Eased in and out of the trot, since the scene can be scrubbed back and forth.
                sm += (smooth(v / 0.3) - sm) * Math.min(1, Math.abs(t - st) * 5); st = t;
                poseSheep(sheep, s / sc / SHEEP_STRIDE, sm, t, id);
                for (const o of g.children) o.matrixWorldNeedsUpdate = true;
                return;
            }
            if (!limbs.length) return;
            // Steps of one length, so the feet stay where they are put.
            Object.assign(q, { u: s / sc / (2 * stepLength(1.35, b.robed)), v: m > 0 ? 1.35 : 0, m, sway: (1 - m) * Math.sin(t * 0.8 + id) * 0.015, breath: (1 - m) * Math.sin(t * 1.7 + id) * 0.003, stance: 0.02 });
            for (const k of [0, 1]) swingHand(hands[k], q.u, q.v, m, k);
            if (p) Object.assign(hands[0], { phone: { x: 0.12, y: 0.16, z: -0.03, px: 0.3, py: -1, pz: 0.6 }, stop: { x: 0.2, y: 0.45, z: 0.03, px: 0, py: -0.3, pz: 1 }, point: { x: 0.49, y: 0.06, z: 0, px: 0, py: -1, pz: 0.3 },
                wave: { x: 0.12 + Math.sin(t * 7) * 0.03, y: 0.42, z: 0.12 + Math.sin(t * 7) * 0.13, px: 0, py: -1, pz: 0.8 } }[p]);
            poseFigure(F, q); dressFigure(F, body.material, b.robed);
            for (const [o, M] of limbs) { o.matrix.copy(M); o.matrixWorldNeedsUpdate = true; }
        });
        return V;
    }

    // ------------------------------------------------------------ teaching layer

    #decal(color, opacity) {
        return this.own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    }
    #fade(obj, m, opacity, when) {
        this.marks.push(obj);
        const vis = visibility(when);
        obj.renderOrder = 2;
        this.on(t => { const v = vis(t); obj.visible = v > 0.01; m.opacity = opacity * v; });
        return obj;
    }

    /** An arrow on the ground along a path, drawn from tail to head as its window opens. */
    arrow(points, color = C.mint, when, { w = 0.7, y = 0.2, opacity = 0.85 } = {}) {
        const p = points instanceof Path ? points : new Path(points), b = new Builder(), tip = Math.min(1.9 * Math.sqrt(w / 0.7), p.length * 0.6), end = p.length - tip;
        this.#ribbon(b, p, -w / 2, w / 2, y, '#fff', 0, end, 0.5);
        const [x0, z0] = p.at(end), [x1, z1] = p.at(p.length), a = p.angle(end + tip / 2), hw = w * 1.35, sx = -Math.sin(a) * hw, sz = Math.cos(a) * hw;
        const q = (x, z) => [x, this.y(x, z) + y, z];
        b.quad(q(x0 + sx, z0 + sz), q(x1, z1), q(x1, z1), q(x0 - sx, z0 - sz), [0, 1, 0], '#fff');
        const geo = this.own(b.build()), m = this.#decal(color, opacity), total = geo.index.count;
        if (Array.isArray(when) && !Array.isArray(when[0])) this.on(t => geo.setDrawRange(0, Math.max(6, Math.ceil(total * clamp((t - when[0]) / 0.7) / 6) * 6)));
        return this.#fade(this.mesh(geo, m, { cast: false, receive: false }), m, opacity, when);
    }

    /** A translucent area on the ground from [x, z] corners. follow: an actor it is attached to (x ahead, z to its right). */
    zone(pts, color = C.red, when, { opacity = 0.4, y = 0.19, follow = null } = {}) {
        const geo = this.own(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)))).rotateX(Math.PI / 2)), m = this.#decal(color, opacity);
        if (this.h && !follow) { const p = geo.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, this.y(p.getX(k), p.getZ(k))); }
        const o = this.mesh(geo, m, { cast: false, receive: false, y });
        if (follow) this.on(() => { o.position.set(follow.x, this.y(follow.x, follow.z) + y, follow.z); o.rotation.y = -follow.a; });
        return this.#fade(o, m, opacity, when);
    }
    strip(x0, z0, x1, z1, color, when, o) { return this.zone([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], color, when, o); }
    disc(x, z, r, color, when, o) { return this.zone(Array.from({ length: 40 }, (_, k) => [x + r * Math.cos(k * Math.PI / 20), z + r * Math.sin(k * Math.PI / 20)]), color, when, o); }
    /** A field of vision: a sector of radius r around angle a, half its opening to each side. */
    sector(x, z, r, a, half, color, when, o) {
        return this.zone([[x, z], ...Array.from({ length: 17 }, (_, k) => [x + r * Math.cos(a - half + half * k / 8), z + r * Math.sin(a - half + half * k / 8)])], color, when, o);
    }
    /** A sector that swings with angle(t) relative to an actor: where its driver looks. */
    gaze(follow, angle, { r = 11, half = 0.3, color = C.mint, when, opacity = 0.45 } = {}) {
        const o = this.sector(0, 0, r, 0, half, color, when, { opacity });
        this.on(t => { o.position.set(follow.x, this.y(follow.x, follow.z) + 0.2, follow.z); o.rotation.y = -(follow.a + angle(t)); });
        return o;
    }

    /** A pill of text. where: [x, y, z] or an actor (it then rides above it). */
    label(text, where, when, { color = '#0d1b1b', ink = '#ffffff', size = 1.9, up = 3.4 } = {}) {
        const pad = 34, h = 112, font = `800 62px ${FONT}`, probe = (mats.probe ??= document.createElement('canvas').getContext('2d'));
        probe.font = font;
        const w = Math.ceil(Math.max(h, probe.measureText(text).width + pad * 2));
        const tex = this.own(texture(w + 12, h + 12, g => {
            g.translate(6, 6); g.beginPath(); g.roundRect(0, 0, w, h, h / 2); g.fillStyle = color; g.fill();
            g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
            g.font = font; g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
        }));
        const m = this.own(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        const s = new THREE.Sprite(m), vis = visibility(when, 0.25);
        s.renderOrder = 20; this.overlay.add(s);
        this.on(t => {
            const v = vis(t) * (where.group ? where.vis : 1), k = size * this.big * (0.7 + 0.3 * v);
            s.visible = v > 0.02; m.opacity = v;
            s.scale.set(k * (w + 12) / (h + 12), k, 1);
            if (where.group) s.position.set(where.x, this.y(where.x, where.z) + up, where.z); else s.position.set(where[0], where[1] + this.y(where[0], where[2]), where[2]);
        });
        return s;
    }
    ok(where, when, o) { return this.label('✓', where, when, { color: '#129a63', size: 2.2, ...o }); }
    no(where, when, o) { return this.label('✕', where, when, { color: '#d8322b', size: 2.2, ...o }); }
    tag(text, where, when, color = C.blue, o) { return this.label(text, where, when, { color, ink: '#08131a', ...o }); }

    /** A measured distance on the ground: a line with end ticks and its value. */
    measure(x0, z0, x1, z1, text, when, color = C.amber, { size = 1.9, lift = 1.6, w = 0.22 } = {}) {
        const b = new Builder(), L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L * 0.7, nz = (x1 - x0) / L * 0.7;
        for (const ends of [[[x0, z0], [x1, z1]], [[x0 - nx, z0 - nz], [x0 + nx, z0 + nz]], [[x1 - nx, z1 - nz], [x1 + nx, z1 + nz]]]) this.#ribbon(b, new Path(ends), -w / 2, w / 2, 0.22, '#fff');
        const m = this.#decal(color, 1);
        if (text) this.tag(text, [(x0 + x1) / 2, lift, (z0 + z1) / 2], when, color, { size });
        return this.#fade(this.mesh(this.own(b.build()), m, { cast: false, receive: false }), m, 1, when);
    }

    /** A picture card standing in the air: paint(ctx, w, h) draws it. where: [x, y, z]. */
    card(where, when, size, w, h, paint) {
        const m = this.own(new THREE.SpriteMaterial({ map: this.own(texture(w, h, paint)), transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        const s = new THREE.Sprite(m), vis = visibility(when);
        s.renderOrder = 19; this.overlay.add(s);
        this.on(t => {
            const v = vis(t), k = size * (0.8 + 0.2 * v);
            s.visible = v > 0.02; m.opacity = v; s.scale.set(k * w / h, k, 1);
            s.position.set(where[0], where[1] + Math.sin(t * 1.6 + where[0]) * 0.08, where[2]);
        });
        return s;
    }

    // ------------------------------------------------------------ weather

    rain(n = 900) {
        const pos = new Float32Array(n * 6), g = this.own(new THREE.BufferGeometry()), H = 14;
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
        const o = new THREE.LineSegments(g, this.own(new THREE.LineBasicMaterial({ color: '#cfe4f5', transparent: true, opacity: 0.42, depthWrite: false })));
        o.frustumCulled = false; o.renderOrder = 9; this.scene.add(o);
        const seeds = Array.from({ length: n }, (_, k) => [hash(k, 1), hash(k, 2), hash(k, 3)]);
        this.on(t => {
            seeds.forEach(([a, b, c], k) => {
                const y = H - ((t * 1.35 + c) % 1) * H, x = (a - 0.5) * this.w, z = (b - 0.5) * this.d;
                pos.set([x, y, z, x + 0.12, Math.min(H, y + 0.95), z], k * 6);
            });
            g.attributes.position.needsUpdate = true;
        });
        return this;
    }

    /** Banks of fog (or sand) that thin out around an actor: what it can see. radius in metres. */
    mist(around, radius, { color = '#e8eef0', opacity = 0.3, n = 70, wind = 0.3, size = 9 } = {}) {
        for (let k = 0; k < n; k++) {
            const m = this.own(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
            const s = new THREE.Sprite(m), a = hash(k, 5), b = hash(k, 6), c = hash(k, 7);
            s.scale.set(size * (0.8 + c * 0.7), size * (0.5 + c * 0.35), 1); s.renderOrder = 10; this.scene.add(s);
            this.on(t => {
                const x = ((a + wind * t / this.w + 10) % 1 - 0.5) * this.w, z = (b - 0.5) * this.d;
                s.position.set(x, 1.2 + c * 3, z);
                m.opacity = opacity * smooth((this.w / 2 - Math.abs(x)) / 4) * (around ? smooth((Math.hypot(x - around.x, z - around.z) - radius * 0.55) / radius) : 1);
                s.visible = m.opacity > 0.01;
            });
        }
        return this;
    }

    // ------------------------------------------------------------ finishing

    /** Turns the collected static geometry into meshes and lights the stage. */
    finish(env) {
        const add = (b, m, cast) => { if (b.count) this.mesh(this.own(b.build()), m, { cast }).matrixAutoUpdate = false; };
        const n = this.night, both = { vertexColors: true, side: THREE.DoubleSide };
        add(this.flat, this.wet ? std('wetGround', { ...both, roughness: 0.22, metalness: 0.25 }) : std('ground', { ...both, roughness: 0.95 }), false);
        add(this.paint, std('paint', { ...both, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), false);
        add(this.solid, std('solid', { ...both, roughness: 0.86 }), true);
        add(this.win, this.own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.1, emissive: '#ffb75e', emissiveIntensity: 0.85 * n })), false);
        const hemi = new THREE.HemisphereLight(n > 0.4 ? '#8e98b4' : this.dusk ? '#e8b7a6' : '#eef5ff', n > 0.4 ? '#2a2c34' : '#a88f6c', lerp(1.25, 0.85, n));
        const sun = new THREE.DirectionalLight(n > 0.4 ? '#bccaf5' : this.dusk ? '#ffa868' : '#fff0d4', lerp(this.wet ? 1.3 : 2.9, 0.7, n));
        const R = Math.hypot(this.w, this.d) / 2 + 2;
        sun.position.set(-R * 0.75, R * (this.dusk ? 0.75 : 1.35), R * 0.6);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 4 });
        sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
        this.scene.add(hemi, sun, sun.target);
        this.own(sun.shadow);
        this.scene.environment = env;
        this.scene.environmentIntensity = lerp(0.55, 0.16, n);
        this.scene.background = this.own(texture(4, 256, (g, w, h) => {
            const r = g.createLinearGradient(0, 0, 0, h);
            r.addColorStop(0, this.bg[0]); r.addColorStop(1, this.bg[1]); g.fillStyle = r; g.fillRect(0, 0, w, h);
        }));
        return this;
    }

    update(t) {
        NIGHT.value = this.night;
        for (const fn of this.updates) fn(t);
    }

    dispose() {
        for (const o of this.owned) o.dispose?.();
        this.scene.clear();
        this.updates.length = 0;
    }
}

const plates = new Map();
/** Front and back materials of a sign, drawn from its SVG artwork. */
function signPlate(code) {
    if (plates.has(code)) return plates.get(code);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const front = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.45, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3 });
    const back = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.6, side: THREE.BackSide });
    back.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n diffuseColor.rgb = vec3(0.42, 0.45, 0.48);'); };
    back.customProgramCacheKey = () => 'sign-back';
    const ready = new Promise(done => {
        const img = new Image();
        img.onload = () => { c.getContext('2d').drawImage(img, 4, 4, 248, 248); map.needsUpdate = true; done(); };
        img.onerror = () => { console.error(`The artwork of road sign "${code}" could not be drawn.`); done(); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${signArt[code] ?? ''}</svg>`);
    });
    const e = { front, back, ready };
    plates.set(code, e);
    return e;
}
