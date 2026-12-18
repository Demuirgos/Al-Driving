// Shared helpers for the 3D renderer: the live renderer state, a geometry builder that merges
// everything static into a few draw calls, colours and small utilities.

import * as THREE from '../../lib/three/three.module.js';
export { THREE };

/** Live renderer state (set by drive.js). Exported as a live binding. */
export let S = null;
export function setState(s) { S = s; }

export const KEY = { up: 1, down: 2, left: 4, right: 8, brake: 16, sigL: 32, sigR: 64, horn: 128, belt: 256, lights: 512, lookL: 1024, lookR: 2048, cockpit: 4096,
    shiftUp: 8192, shiftDown: 16384, clutch: 32768, retarder: 65536, beam: 131072, hazard: 262144,
    flash: 524288, fog: 1048576, triangle: 2097152 };
/** How dark it is (0 day .. 1 night), shared by every material that lights up after dusk. */
export const NIGHT = { value: 0 };

/** The look of the land, shared by the live drive and the lesson dioramas: flat, clean colours without textures. */
export const PALETTE = {
    asphalt: '#4b5157', country: '#565a5b', paint: '#f4f3ec', pave: '#cfc3ae', kerb: '#e9e3d6',
    grass: '#86a35c', dry: '#c9ad75', field: '#a9b465', sand: '#dcc08a', earth: '#8a6242', earthDark: '#5d4030', glass: '#54636f'
};
// Whitewash, sand, ochre and terracotta: a Moroccan street palette.
export const WALL_COLORS = ['#f4ece0', '#e9c79c', '#f1dfc2', '#dc9a72', '#e8b48e', '#c9785a', '#f7f3ea'];
export const LEAF_COLORS = ['#5f8f45', '#6d9c4c', '#4f7f41'];
export const CAR_COLORS = ['#b8322f', '#2a5bb8', '#eeeeec', '#262729', '#c9c9c4', '#2f7a4a', '#8a8e95', '#5b3f8f'];
// Petit taxi colours by city: Casablanca red, Rabat blue, Marrakech beige, Tangier green-blue.
export const TAXI_COLORS = ['#c0272d', '#1f5fae', '#d8c08a', '#1f7a73'];
export const LAMP_COLORS = ['#22d35b', '#ffb21f', '#ff2d22'];

export const UP = new THREE.Vector3(0, 1, 0);
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Collects triangles with per-vertex colour, then becomes one BufferGeometry: one draw call per material. */
export class Builder {
    // tag: a number given to every vertex added while it is set (a 'tag' attribute, when any is non-zero or tagged is set).
    constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.i = []; this.t = []; this.tag = 0; this.tagged = false; this.pins = []; }
    get count() { return this.p.length / 3; }

    /** Quad from four [x, y, z] corners. Winding is fixed so the face points along `normal`. */
    quad(a, b, c, d, normal, color, uvs = null) {
        const base = this.count, t = this.tag;
        const { r, g, b: bl } = toColor(color), [nx, ny, nz] = normal;
        this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
        this.c.push(r, g, bl, r, g, bl, r, g, bl, r, g, bl); this.t.push(t, t, t, t);
        if (uvs) for (let k = 0; k < 4; k++) this.uv.push(uvs[k][0], uvs[k][1]);
        else this.uv.push(0.02, 0.98, 0.02, 0.98, 0.02, 0.98, 0.02, 0.98);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        if (cx * normal[0] + cy * normal[1] + cz * normal[2] >= 0) this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else this.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }

    /** Flat triangle on the ground plane at height y; points are [x, z]. */
    tri(a, b, c, y, color) {
        const base = this.count, col = toColor(color);
        for (const v of [a, b, c]) {
            this.p.push(v[0], y, v[1]); this.n.push(0, 1, 0); this.t.push(this.tag); this.c.push(col.r, col.g, col.b); this.uv.push(0.02, 0.98);
        }
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        // Facing +Y means clockwise in (x, z).
        if (cross <= 0) this.i.push(base, base + 1, base + 2); else this.i.push(base, base + 2, base + 1);
    }

    /** Flat quad on the ground from four [x, z] corners, UVs in metres / uvScale. */
    flat(pts, y, color, uvScale = 0) {
        const uvs = uvScale ? pts.map(q => [q[0] / uvScale, q[1] / uvScale]) : null;
        this.quad(...pts.map(q => [q[0], y, q[1]]), [0, 1, 0], color, uvs);
    }

    /** Flat strip from (x0, z0) to (x1, z1), `w` wide. */
    line(x0, z0, x1, z1, w, y, color) {
        const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1;
        const nx = -dz / L * w / 2, nz = dx / L * w / 2;
        this.flat([[x0 - nx, z0 - nz], [x1 - nx, z1 - nz], [x1 + nx, z1 + nz], [x0 + nx, z0 + nz]], y, color);
    }

    /** Appends any geometry transformed by `matrix`, painted one colour. constUv null keeps the geometry's UVs. */
    add(geo, matrix, color, constUv = [0.02, 0.98]) {
        const base = this.count, col = toColor(color);
        const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
        const nm = new THREE.Matrix3().getNormalMatrix(matrix);
        const v = new THREE.Vector3();
        for (let k = 0; k < pos.count; k++) {
            v.fromBufferAttribute(pos, k).applyMatrix4(matrix);
            this.p.push(v.x, v.y, v.z);
            v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize();
            this.n.push(v.x, v.y, v.z);
            this.c.push(col.r, col.g, col.b); this.t.push(this.tag);
            if (constUv) this.uv.push(constUv[0], constUv[1]); else this.uv.push(uv.getX(k), uv.getY(k));
        }
        if (geo.index) for (let k = 0; k < geo.index.count; k++) this.i.push(base + geo.index.getX(k));
        else for (let k = 0; k < pos.count; k++) this.i.push(base + k);
    }

    /** Axis-aligned box (before rotation `ry` about its centre). */
    box(cx, cy, cz, sx, sy, sz, color, ry = 0) {
        const m = new THREE.Matrix4().compose(
            new THREE.Vector3(cx, cy, cz),
            new THREE.Quaternion().setFromAxisAngle(UP, ry),
            new THREE.Vector3(sx, sy, sz));
        this.add(UNIT_BOX, m, color);
    }

    /** Everything added since `from` turns as one rigid piece about (x, z) when the world is bent (see warp.js): signs, lamps. */
    pin(from, x, z) { this.pins.push([from, this.count, x, z]); }

    /** Vertex count now, to lift or drape what is added after it. */
    mark() { return this.count; }

    /** Turns everything added since `from` by angle a about (x, z): the local x axis goes to (cos a, sin a) on the ground. */
    turn(from, x, z, a) {
        if (!a) return;
        const c = Math.cos(a), s = Math.sin(a);
        for (let k = from * 3; k < this.p.length; k += 3) {
            const dx = this.p[k] - x, dz = this.p[k + 2] - z;
            this.p[k] = x + c * dx - s * dz; this.p[k + 2] = z + s * dx + c * dz;
            const nx = this.n[k], nz = this.n[k + 2];
            this.n[k] = c * nx - s * nz; this.n[k + 2] = s * nx + c * nz;
        }
    }

    /** Raises every vertex added since `from` by dy. */
    lift(from, dy) {
        if (!dy) return;
        for (let k = from * 3 + 1; k < this.p.length; k += 3) this.p[k] += dy;
    }

    /** Raises every vertex added since `from` by fn(x, z): lays flat geometry onto the ground or a road. */
    drape(from, fn) {
        for (let k = from * 3; k < this.p.length; k += 3) this.p[k + 1] += fn(this.p[k], this.p[k + 2]);
    }

    build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
        if (this.tagged || this.t.some(x => x !== 0)) g.setAttribute('tag', new THREE.Float32BufferAttribute(this.t, 1));
        if (this.pins.length) {
            const pin = new Float32Array(this.count * 2).fill(NaN);
            for (const [a, b, x, z] of this.pins) for (let k = a; k < b; k++) { pin[k * 2] = x; pin[k * 2 + 1] = z; }
            g.setAttribute('pin', new THREE.BufferAttribute(pin, 2));
        }
        g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
        g.computeBoundingSphere();
        return g;
    }
}

const colorCache = new Map();
export function toColor(c) {
    if (c instanceof THREE.Color) return c;
    let col = colorCache.get(c);
    if (!col) { col = new THREE.Color(c); colorCache.set(c, col); }
    return col;
}

/** Deterministic pseudo-random number in [0, 1) from a few numbers. */
export function hash(...xs) {
    let h = 2166136261;
    for (const x of xs) { h ^= Math.round(x * 100); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

export function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = c => Math.max(0, Math.min(255, Math.round(c + 255 * amt)));
    return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

/**
 * Ground layers (land, pavement and verges, parks, asphalt, paint) lie a few centimetres apart, too
 * close for the depth buffer at a distance. Each layer is pulled towards the camera by a growing
 * polygon offset, so the upper one always wins; they still write depth, so a hill hides the road
 * behind it.
 */
export const LAYER = { plain: -10, floor: -9, green: -8, road: -7, paint: -6, text: -5 };

export function addMesh(geo, mat, { cast = false, receive = false, layer = null } = {}) {
    const m = new THREE.Mesh(geo, mat);
    if (layer !== null) {
        const k = layer + 10;
        m.renderOrder = layer;
        mat.polygonOffset = k > 0;
        mat.polygonOffsetFactor = -k;
        mat.polygonOffsetUnits = -k * 4;
    }
    m.castShadow = cast; m.receiveShadow = receive;
    m.matrixAutoUpdate = false; m.updateMatrix();
    (S.target ?? S.scene).add(m);
    return m;
}

/**
 * Materials shared by every region (built once, never disposed with a region). A key names the look;
 * the layer is part of it, as addMesh sets the polygon offset on the material.
 */
const materialCache = new Map();
export function material(key, make) {
    let m = materialCache.get(key);
    if (!m) { m = make(); m.name = key; materialCache.set(key, m); }
    return m;
}
/** Makes a material low-poly: every triangle one flat face in one flat colour. */
export function facet(m) {
    m.flatShading = true;
    const before = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => {
        before.call(m, sh, r);
        for (const [k, chunk] of [['vertexShader', 'color_pars_vertex'], ['fragmentShader', 'color_pars_fragment']])
            sh[k] = sh[k].replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk].replaceAll('varying vec', 'flat varying vec'));
    };
    m.customProgramCacheKey = () => 'facet|' + key.call(m);
    return m;
}

/**
 * A shared material that changes with the dark: apply(m, night) runs now and whenever the night
 * factor moves (see applyNight), e.g. to raise an emissive intensity or an opacity.
 */
const nightMats = new Map();
export function nightMaterial(key, make, apply) {
    const m = material(key, make);
    if (!nightMats.has(key)) { nightMats.set(key, [m, apply]); apply(m, NIGHT.value); }
    return m;
}
/** A shared material if it has been made already (e.g. to wet the asphalt), else null. */
export function existingMaterial(key) { return materialCache.get(key) ?? null; }
export function applyNight(night) {
    for (const [m, apply] of nightMats.values()) apply(m, night);
}

export function clearMaterials() {
    for (const m of materialCache.values()) m.dispose();
    materialCache.clear();
    nightMats.clear();
    textureCache.clear();
}

const textureCache = new Map();
/** A canvas texture painted once and shared (by name). */
export function cachedTexture(name, w, h, paint, opts) {
    let t = textureCache.get(name);
    if (!t) { t = canvasTexture(w, h, paint, opts); textureCache.set(name, t); }
    return t;
}

export function canvasTexture(w, h, paint, { repeat = false, srgb = true } = {}) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
    S.textures.push(t);
    return t;
}

/** Matrix from position, yaw about Y and scale. */
export function trs(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(sx, sy, sz));
}

/** Simulation angle (y-down map) to three.js yaw. */
export const yawOf = ang => -ang;
