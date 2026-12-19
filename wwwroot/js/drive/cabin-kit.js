// The toolkit the interiors are built with (interior-cars.js, interior-cabs.js, interior-bikes.js): flat-shaded skins and
// small parts in one geometry, steering wheels, the live screens (instruments, navigation, mirrors) and the way each style of
// instrument panel is drawn.

import { THREE, S, NIGHT, Builder, facet } from './core.js';
import { loft } from './hull.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const M4 = (x, y, z, q = new THREE.Quaternion(), s = V(1, 1, 1)) => new THREE.Matrix4().compose(V(x, y, z), q, s);
export const BAR = new THREE.BoxGeometry(1, 1, 1);
export const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);
export const turn = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);

/** The default palette: charcoal above the waistline, warm grey below, a pale headliner and a little satin metal. */
export const CABIN = {
    top: '#4a4d51', lip: '#3a3d41', mid: '#686a6b', low: '#9a9387', card: '#aea698', liner: '#d8d4cb', pillar: '#c9c4ba', seat: '#4c4b4b', insert: '#77726b',
    carpet: '#3c3b3b', satin: '#b4b8ba', dark: '#222427', leather: '#35373a', body: '#f1f1ee', glove: '#3f3a36', sleeve: '#5a6570', accent: '#b4b8ba',
    screen: '#121518', off: '#343a40', ink: '#eef1f2', cool: '#8cc3dc', red: '#e2483d', amber: '#f0a83c', green: '#33d17a'
};

/** Matt, faceted vertex colours that keep some of their own light by day, so shaded corners stay readable. */
export function cabinMaterial() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    m.onBeforeCompile = sh => {
        sh.uniforms.uNight = NIGHT;
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uNight;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.34 * (1.0 - 0.93 * uNight);');
    };
    m.customProgramCacheKey = () => 'cabin';
    return facet(m);
}

/** An eight-sided plate facing along X: d deep, h high, w wide, corners cut by c. */
export function plate(d, h, w, c) {
    const a = w / 2, b = h / 2, s = new THREE.Shape([[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]].map(p => new THREE.Vector2(...p)));
    const e = Math.min(0.006, d / 4);
    return new THREE.ExtrudeGeometry(s, { depth: d - 2 * e, bevelEnabled: true, bevelSize: -e, bevelOffset: 0, bevelThickness: e, bevelSegments: 1 }).translate(0, 0, e - d / 2).rotateY(Math.PI / 2);
}

/**
 * Collects one interior as one geometry. Skins are four-cornered facets turned to face the eye, so a surface drawn through
 * a few cross-sections reads from the seat whichever way its corners were listed.
 */
export class Kit {
    constructor(eye) { this.b = new Builder(); this.eye = V(...eye); this.u = V(); this.v = V(); this.m = V(); }
    skin(p, q, r, s, color) {
        const { u, v, m } = this;
        u.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]); v.set(s[0] - q[0], s[1] - q[1], s[2] - q[2]); u.cross(v).normalize();
        m.set((p[0] + r[0]) / 2, (p[1] + r[1]) / 2, (p[2] + r[2]) / 2);
        if (u.dot(m.sub(this.eye)) > 0) u.negate();
        this.b.quad(p, q, r, s, u.toArray(), color);
    }
    /** A surface through cross-sections with the same number of points; one colour per strip (null leaves a hole). */
    sweep(sections, colors) {
        for (let i = 0; i + 1 < sections.length; i++)
            for (let k = 0; k + 1 < sections[i].length; k++) {
                const color = typeof colors === 'string' ? colors : colors[k];
                if (color) this.skin(sections[i][k], sections[i + 1][k], sections[i + 1][k + 1], sections[i][k + 1], color);
            }
    }
    /** A square bar from p0 to p1, t high and depth deep. */
    bar(p0, p1, t, color, depth = t) {
        const v0 = V(...p0), dir = V(...p1).sub(v0), len = dir.length();
        this.b.add(BAR, M4(...v0.addScaledVector(dir, 0.5).toArray(), new THREE.Quaternion().setFromUnitVectors(AX, dir.normalize()), V(len, t, depth)), color);
    }
    /** A round rod from p0 to p1. */
    rod(p0, p1, r, color, sides = 8, r1 = r) {
        const v0 = V(...p0), dir = V(...p1).sub(v0), len = dir.length();
        this.b.add(new THREE.CylinderGeometry(r1, r, len, sides), M4(...v0.addScaledVector(dir, 0.5).toArray(), new THREE.Quaternion().setFromUnitVectors(AY, dir.normalize())), color);
    }
    /** A smooth tube through points (grab rails, handrails, piping). */
    tube(pts, r, color, n = 16, sides = 7, closed = false) {
        this.b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed), n, r, sides, closed), new THREE.Matrix4(), color);
    }
    /** A cylinder along X at (x, y, z): a knob, a dial, a speaker (turned by q). */
    round(x, y, z, r, d, color, q = null, sides = 10, r2 = r) { this.b.add(new THREE.CylinderGeometry(r2, r, d, sides).rotateZ(Math.PI / 2), M4(x, y, z, q ?? undefined), color); }
    /** A chamfered block lofted along X, optionally stood up and leaned (q) and moved to (x0, y0). */
    block(xs, color, zc = 0, q = null, x0 = 0, y0 = 0) { this.b.add(loft(xs, { n: 4.2, M: 8 }), M4(x0, y0, zc, q ?? undefined), color); }
    box(x, y, z, sx, sy, sz, color, ry = 0) { this.b.box(x, y, z, sx, sy, sz, color, ry); }
    /** A box turned by a quaternion. */
    tilted(x, y, z, sx, sy, sz, q, color) { this.b.add(BAR, M4(x, y, z, q, V(sx, sy, sz)), color); }
    plate(x, y, z, d, h, w, c, color, q = null) { this.b.add(plate(d, h, w, c), M4(x, y, z, q ?? undefined), color); }
    ball(p, r, color, sx = 1, sy = 1, sz = 1) { this.b.add(new THREE.SphereGeometry(r, 10, 8), M4(...p, undefined, V(sx, sy, sz)), color); }
    add(geo, m, color) { this.b.add(geo, m, color); }
    /** A pane of glass is left open: these are the dark seals round it. */
    frame(pts, t, color) { for (let k = 0; k < pts.length; k++) this.bar(pts[k], pts[(k + 1) % pts.length], t, color, t); }
    build() { return this.b.build(); }
}

/** A seat in the car's frame: cushion and back of lofted blocks with side bolsters, and a headrest on two posts. */
export function carSeat(k, z, { x = 0, y = 0, cushion = '#77726b', bolster = '#4c4b4b', lean = 0.2, back = 0.6, width = 0.17, bucket = 0, head = true, post = '#b4b8ba' } = {}) {
    const q = turn(AZ, Math.PI / 2 + lean), hw = width, bo = 0.205 * width / 0.17;
    k.block([-0.6, -0.55, -0.16, -0.06].map((px, i) => ({ x: px + x, yb: 0.36 + y, yt: [0.5, 0.545, 0.585, 0.54][i] + y, hw })), cushion, z);
    for (const s of [-1, 1]) k.block([-0.6, -0.5, -0.14, -0.05].map((px, i) => ({ x: px + x, yb: 0.35 + y, yt: [0.52, 0.585, 0.615 + bucket * 0.05, 0.56][i] + y, hw: 0.048 + bucket * 0.01 })), bolster, z + s * bo);
    const bx = -0.64 + x, by = 0.5 + y, top = back;
    k.block([0, 0.06, top * 0.8, top].map((px, i) => ({ x: px, yb: -0.06, yt: 0.05, hw: [0.16, 0.17, 0.16, 0.13][i] * hw / 0.17 })), cushion, z, q, bx, by);
    for (const s of [-1, 1]) k.block([0.02, 0.12, top * 0.7, top].map((px, i) => ({ x: px, yb: -0.07, yt: [0.06, 0.1 + bucket * 0.06, 0.08 + bucket * 0.06, 0.05][i], hw: [0.045, 0.052, 0.045, 0.035][i] + bucket * 0.012 })), bolster, z + s * bo, q, bx, by);
    k.block([top - 0.04, top, top + 0.05].map((px, i) => ({ x: px, yb: -0.065, yt: 0.05, hw: [0.23, 0.22, 0.17][i] * hw / 0.17 })), bolster, z, q, bx, by);
    const tx = bx - Math.sin(lean) * (top + 0.05), ty = by + Math.cos(lean) * (top + 0.05);
    if (head === 'integral') {
        // A one-piece racing back: the headrest is part of the shell, with a slot for a harness.
        k.block([0, 0.03, 0.2, 0.24].map((px, i) => ({ x: px, yb: -0.06, yt: 0.05, hw: [0.13, 0.15, 0.14, 0.1][i] })), bolster, z, q, tx, ty - 0.03);
        k.box(tx - 0.03, ty + 0.06, z, 0.02, 0.05, 0.12, '#141516');
    } else if (head) {
        for (const s of [-1, 1]) k.bar([tx - 0.01, ty - 0.03, z + s * 0.055], [tx - 0.025, ty + 0.06, z + s * 0.055], 0.011, post);
        k.block([0, 0.03, 0.15, 0.18].map((px, i) => ({ x: px, yb: -0.05, yt: 0.045, hw: [0.11, 0.13, 0.125, 0.1][i] })), bolster, z, q, tx - 0.025, ty + 0.05);
    }
}

// ---------------------------------------------------------------- steering wheels

/**
 * A steering wheel in its own frame: the rim in the XY plane facing +Z (towards the driver), 12 o'clock at +Y.
 * Kinds: saloon (three spokes and switches), compact (plain three spokes), chunky (thick rim, big boss), sport (flat bottom,
 * no switches, a mark at the top, paddles behind), van (four spokes), truck (big, two spokes in a V), bus (big, flat, two spokes).
 */
export function steeringWheel(kind, P = CABIN) {
    const wb = new Builder();
    const flat = (pts, d, z, color) => wb.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }), M4(0, 0, z), color);
    const mirrorX = (pts, s) => { const m = pts.map(p => [p[0] * s, p[1]]); return s > 0 ? m.reverse() : m; };
    const R = { saloon: 0.184, compact: 0.18, chunky: 0.19, sport: 0.175, van: 0.2, truck: 0.25, bus: 0.255 }[kind] ?? 0.184;
    const t = { saloon: 0.0155, compact: 0.014, chunky: 0.019, sport: 0.019, van: 0.016, truck: 0.017, bus: 0.016 }[kind] ?? 0.0155;
    const rim = kind === 'sport' ? P.alcantara ?? P.leather : P.leather;
    if (kind === 'sport') {
        // A flat-bottomed rim, thick where the hands go.
        const pts = [];
        for (let k = 0; k < 48; k++) {
            const a = -Math.PI / 2 + k / 48 * Math.PI * 2, x = Math.cos(a) * R, y = Math.max(Math.sin(a) * R, -R * 0.8);
            pts.push(V(x, y, 0));
        }
        wb.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, t, 8, true), new THREE.Matrix4(), rim);
        wb.box(0, R - 0.002, 0.004, 0.012, 0.04, 0.04, P.accent);                                       // the mark at twelve
        for (const s of [-1, 1]) {
            flat(mirrorX([[0.035, 0.02], [R - 0.005, 0.012], [R - 0.005, -0.022], [0.04, -0.03]], s), 0.01, -0.016, P.carbon ?? P.lip);
            // Paddles: long carbon blades behind the rim, the right one changes up.
            flat(mirrorX([[0.1, 0.06], [0.2, 0.09], [0.215, 0.05], [0.12, 0.0]], s), 0.006, -0.05, P.carbon ?? P.lip);
            wb.box(s * 0.08, 0.035, -0.045, 0.06, 0.02, 0.012, P.satin);
        }
        flat([[-0.03, -0.03], [0.03, -0.03], [0.022, -R * 0.78], [-0.022, -R * 0.78]], 0.01, -0.016, P.carbon ?? P.lip);
        flat([[-0.045, -0.04], [0.045, -0.04], [0.055, 0.0], [0.045, 0.035], [-0.045, 0.035], [-0.055, 0.0]], 0.024, -0.016, P.leather);
        return wb.build();
    }
    wb.add(new THREE.TorusGeometry(R, t, 7, 40), new THREE.Matrix4(), rim);
    if (kind === 'truck' || kind === 'bus') {
        // Two broad spokes and a big horn pad.
        const down = kind === 'truck' ? 0.6 : 0.05;
        for (const s of [-1, 1]) {
            const a = -Math.PI / 2 + s * (Math.PI / 2 - down), c = Math.cos(a), sn = Math.sin(a);
            const p0 = [c * 0.07, sn * 0.07], p1 = [c * (R - 0.01), sn * (R - 0.01)], w = 0.03;
            const nx = -sn * w, ny = c * w;
            flat([[p0[0] - nx, p0[1] - ny], [p1[0] - nx * 0.7, p1[1] - ny * 0.7], [p1[0] + nx * 0.7, p1[1] + ny * 0.7], [p0[0] + nx, p0[1] + ny]], 0.012, -0.02, P.lip);
        }
        wb.add(new THREE.CylinderGeometry(0.085, 0.09, 0.05, 16).rotateX(Math.PI / 2), M4(0, 0, -0.01), P.leather);
        wb.add(new THREE.CylinderGeometry(0.035, 0.035, 0.006, 12).rotateX(Math.PI / 2), M4(0, 0, 0.017), P.satin);
        wb.box(0, R + 0.001, 0.001, 0.008, 0.03, 0.03, P.red);
        return wb.build();
    }
    if (kind === 'van') {
        for (const a of [0.35, Math.PI - 0.35, -1.15, Math.PI + 1.15]) {
            const c = Math.cos(a), sn = Math.sin(a), w = 0.016, nx = -sn * w, ny = c * w, p0 = [c * 0.06, sn * 0.06], p1 = [c * (R - 0.008), sn * (R - 0.008)];
            flat([[p0[0] - nx, p0[1] - ny], [p1[0] - nx, p1[1] - ny], [p1[0] + nx, p1[1] + ny], [p0[0] + nx, p0[1] + ny]], 0.01, -0.016, P.lip);
        }
        flat([[-0.07, -0.05], [0.07, -0.05], [0.08, 0.0], [0.065, 0.05], [-0.065, 0.05], [-0.08, 0.0]], 0.03, -0.018, P.leather);
        for (const s of [-1, 1]) for (const y of [0.012, -0.012]) wb.box(s * 0.098, y, 0.006, 0.016, 0.016, 0.006, P.dark);
        wb.box(0, R + 0.001, 0.001, 0.007, 0.03, 0.03, P.red);
        return wb.build();
    }
    if (kind === 'saloon') for (const [from, arc] of [[0.12, 0.62], [Math.PI - 0.74, 0.62], [-0.5, 0.36], [Math.PI + 0.14, 0.36]]) wb.add(new THREE.TorusGeometry(R, t + 0.003, 7, 6, arc), new THREE.Matrix4().makeRotationZ(from), P.leather);
    const thick = kind === 'chunky' ? 1.25 : 1;
    for (const s of [-1, 1]) {
        flat(mirrorX([[0.05, 0.03 * thick], [R - 0.006, 0.022], [R - 0.006, -0.028], [0.06, -0.042 * thick]], s), 0.012, -0.018, P.lip);
        if (kind !== 'compact') {
            flat(mirrorX([[0.075, 0.018], [0.165, 0.013], [0.165, -0.02], [0.08, -0.03]], s), 0.004, -0.002, P.satin);
            for (const x of [0.098, 0.122, 0.146]) wb.box(x * s, -0.004, 0.008, 0.017, 0.02, 0.006, P.dark);
        }
        flat(mirrorX([[0.016, -0.04], [0.05, -0.04], [0.046, -R + 0.004], [0.02, -R]], s), 0.012, -0.018, P.lip);
        if (kind !== 'compact') flat(mirrorX([[0.04, -0.05], [0.046, -0.05], [0.043, -R + 0.02], [0.037, -R + 0.02]], s), 0.003, -0.01, P.satin);   // trim strip down the lower spoke
    }
    const hub = kind === 'chunky' ? 1.18 : kind === 'compact' ? 0.9 : 1;
    flat([[-0.052, -0.052], [0.052, -0.052], [0.072, -0.008], [0.064, 0.036], [0.03, 0.05], [-0.03, 0.05], [-0.064, 0.036], [-0.072, -0.008]].map(([x, y]) => [x * hub, y * hub]), 0.026, -0.016, P.leather);
    wb.add(new THREE.CylinderGeometry(0.017, 0.019, 0.006, 6).rotateX(Math.PI / 2), M4(0, 0.002, 0.017), P.satin);
    wb.box(0, R + 0.0005, 0.001, 0.007, 0.0335, 0.0335, P.red);                         // stitched mark at the top, shows the wheel turning
    return wb.build();
}

/** The steering column's shroud and the stalks either side, in the wheel's frame (they stay put while it turns). */
export function columnParts(P = CABIN, { length = 0.2, r = 0.052, stalk = 0.13 } = {}) {
    const sb = new Builder();
    sb.add(new THREE.CylinderGeometry(r, r * 1.35, length, 8).rotateX(Math.PI / 2), M4(0, -0.012, -0.035 - length / 2), P.lip);
    for (const s of [-1, 1]) {
        const q = turn(AZ, s * (-Math.PI / 2 + 0.2));
        sb.add(new THREE.CylinderGeometry(0.008, 0.01, stalk, 6), M4(s * (0.04 + stalk / 2), 0.012, -0.075, q), P.dark);
        sb.add(new THREE.CylinderGeometry(0.009, 0.0125, 0.045, 6), M4(s * (0.06 + stalk), 0.026, -0.075, q), P.mid);
    }
    return sb.build();
}

/**
 * Mounts a steering wheel at p with its face turned up by `tilt` (rad from vertical), and the instrument cluster in the same
 * frame `clusterAt` metres behind it. ratio: steering-wheel turn per radian of road-wheel angle.
 */
export function mountWheel(group, mat, kind, P, p, tilt, ratio, column = {}) {
    const n = V(-Math.cos(tilt), Math.sin(tilt), 0), up = V(Math.sin(tilt), Math.cos(tilt), 0);
    const mount = new THREE.Group();
    mount.position.set(...p);
    mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(up, n), up, n));
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(steeringWheel(kind, P), mat));
    mount.add(spin, new THREE.Mesh(columnParts(P, column), mat));
    group.add(mount);
    return { mount, steer: a => { spin.rotation.z = -a * ratio; } };
}

// ---------------------------------------------------------------- screens

/** The centre screen: a canvas on a plane facing +Z, redrawn a few times a second by drawNavScreen (drive.js). */
export function makeNavScreen(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = 576; canvas.height = 324;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
    S.textures.push(tex);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    return { mesh, canvas, ctx: canvas.getContext('2d'), tex, tick: 0 };
}

/** The instrument panel: a canvas on a plane facing +Z, drawn in one of the styles of drawCluster. */
export function makeCluster(w, h, style = 'digital') {
    const canvas = document.createElement('canvas');
    const square = style === 'round';
    canvas.width = square ? 256 : 512; canvas.height = square ? 256 : 192;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    S.textures.push(tex);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    return { mesh, canvas, ctx: canvas.getContext('2d'), tex, key: '', style };
}

/** The rear-view camera, its texture, and mirror glasses (flipped planes facing +Z) that show it. */
export function makeRearView() {
    const rt = new THREE.WebGLRenderTarget(512, 140, { samples: 0 });
    const mat = new THREE.MeshBasicMaterial({ map: rt.texture });
    const mirror = (w, h) => {
        const g = new THREE.PlaneGeometry(w, h);
        const uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setX(k, 1 - uv.getX(k));
        return new THREE.Mesh(g, mat);
    };
    return { rt, mirror, cam: new THREE.PerspectiveCamera(34, 512 / 140, 0.3, 260) };
}

/** A mirror glass facing back along -X (turned towards the driver by `toward`, rad about the vertical), w x h. */
export function mirrorGlass(rear, w, h, p, toward = 0) {
    const g = rear.mirror(w, h);
    g.position.set(...p);
    g.quaternion.setFromUnitVectors(AZ, V(-Math.cos(toward), 0, -Math.sin(toward)).normalize());
    return g;
}

// ---------------------------------------------------------------- instrument panels

const C = CABIN;
const ring = (g, cx, cy, r, a0, a1, w, color) => { g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke(); };
const ray = (g, cx, cy, u, r0, r1) => { g.beginPath(); g.moveTo(cx + Math.cos(u) * r0, cy + Math.sin(u) * r0); g.lineTo(cx + Math.cos(u) * r1, cy + Math.sin(u) * r1); g.stroke(); };
const text = (g, s, x, y, font, color, align = 'center') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };

/** A round dial with fine marks, figures and a needle. value and max in the dial's units; every: marks, label: figure step. */
function dial(g, cx, cy, r, value, max, every, label, { a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, color = C.ink, needle = C.red, red = null, font = 18, scale = 1, unit = '' } = {}) {
    g.lineCap = 'butt';
    if (red !== null) ring(g, cx, cy, r - 4, a0 + (a1 - a0) * red / max, a1, 7, C.red);
    g.strokeStyle = color;
    for (let v = 0; v <= max + 1e-6; v += every) {
        const u = a0 + (a1 - a0) * v / max, major = Math.abs(v / label - Math.round(v / label)) < 1e-6;
        g.lineWidth = major ? 4 : 2; g.strokeStyle = color; ray(g, cx, cy, u, r - (major ? 13 : 7), r);
        if (major) text(g, String(Math.round(v / scale)), cx + Math.cos(u) * (r - 28), cy + Math.sin(u) * (r - 28), `bold ${font}px Arial`, color);
    }
    if (unit) text(g, unit, cx, cy + r * 0.42, `bold ${Math.round(font * 0.7)}px Arial`, C.satin);
    const u = a0 + (a1 - a0) * Math.min(1, Math.max(0, value / max));
    g.strokeStyle = needle; g.lineWidth = 5; ray(g, cx, cy, u, -10, r - 8);
    g.fillStyle = C.off; g.beginPath(); g.arc(cx, cy, 10, 0, Math.PI * 2); g.fill();
}

/** Tell-tales common to every panel: indicators, belt (or helmet), dipped lights, engine, and the machine's warnings. */
function telltales(g, I, at) {
    const { left, right, belt, lights, engine } = at;
    text(g, '◀', ...left, 'bold 34px Arial', I.sig < 0 && I.blink || I.hazard && I.blink ? C.green : C.off);
    text(g, '▶', ...right, 'bold 34px Arial', I.sig > 0 && I.blink || I.hazard && I.blink ? C.green : C.off);
    if (belt) text(g, I.bike ? 'HELMET' : 'BELT', ...belt, 'bold 20px Arial', I.belt ? C.off : '#ff3b30');
    if (lights) text(g, '≣D', ...lights, 'bold 26px Arial', I.lights ? C.green : C.off);
    if (engine) text(g, 'ENGINE', ...engine, 'bold 18px Arial', I.harm > 0.3 ? '#ffb020' : C.off);
}

function warnings(g, I, list) {
    for (const [bit, label, color, x, y] of list) text(g, label, x, y, 'bold 18px Arial', I.flags & bit ? color : C.off, 'left');
}

const gearText = I => I.gear < 0 ? 'R' : I.gear === 0 ? 'N' : String(I.gear);

/** Draws an instrument panel in its style from what the car reports (see updateCluster in cockpit.js). */
export function drawCluster(K, I) {
    const g = K.ctx, W = K.canvas.width, H = K.canvas.height;
    g.fillStyle = C.screen; g.fillRect(0, 0, W, H);
    switch (K.style) {
        case 'analog': {
            // Two round dials, revs on the left and speed on the right, a small display between them.
            g.fillStyle = '#0d0f11'; g.fillRect(0, 0, W, H);
            dial(g, 104, 104, 84, I.rpm, Math.ceil(I.redline / 1000) * 1000 + 1000, 500, 1000, { red: I.redline, scale: 1000, unit: 'x1000' });
            dial(g, 408, 104, 84, I.kmh, 200, 10, 40, { unit: 'km/h' });
            g.fillStyle = '#1b2a22'; g.fillRect(212, 70, 88, 70);
            text(g, gearText(I), 256, 92, 'bold 30px Arial', I.flags & 256 ? '#ff5a36' : '#bfe8c9');
            text(g, String(I.kmh), 256, 124, 'bold 20px Arial', '#bfe8c9');
            telltales(g, I, { left: [226, 24], right: [286, 24], belt: [256, 164], lights: [216, 164], engine: [300, 164] });
            warnings(g, I, [[1, 'ABS', '#ffb020', 8, 182], [2, 'ESC', '#ffb020', 448, 182], [8, 'STALL', '#ff3b30', 8, 14]]);
            break;
        }
        case 'super': {
            // A race display: a big rev arc across the top, the gear in the middle, speed under it, shift lights.
            g.fillStyle = '#050607'; g.fillRect(0, 0, W, H);
            const max = Math.ceil(I.redline / 1000) * 1000 + 1000, f = I.rpm / max;
            const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92, cx = 256, cy = 236, r = 200;
            ring(g, cx, cy, r, a0, a1, 18, '#1c1f23');
            ring(g, cx, cy, r, a0, a0 + (a1 - a0) * Math.min(1, f), 18, f > I.redline / max * 0.96 ? C.red : '#ff8000');
            ring(g, cx, cy, r, a0 + (a1 - a0) * I.redline / max, a1, 4, C.red);
            g.strokeStyle = C.ink;
            for (let v = 0; v <= max; v += 1000) { const u = a0 + (a1 - a0) * v / max; g.lineWidth = 3; ray(g, cx, cy, u, r - 22, r - 12); text(g, String(v / 1000), cx + Math.cos(u) * (r - 36), cy + Math.sin(u) * (r - 36), 'bold 16px Arial', C.satin); }
            text(g, gearText(I), 256, 104, 'bold 82px Arial', I.flags & 256 ? '#ff5a36' : '#ffffff');
            text(g, String(I.kmh), 256, 166, 'bold 30px Arial', '#ffffff');
            text(g, 'km/h', 306, 168, 'bold 14px Arial', C.satin, 'left');
            for (let k = 0; k < 10; k++) { g.fillStyle = f > 0.55 + k * 0.035 ? (k < 4 ? C.green : k < 8 ? '#ffb020' : C.red) : '#1c1f23'; g.fillRect(156 + k * 20, 10, 14, 8); }
            telltales(g, I, { left: [40, 30], right: [472, 30], belt: [60, 176], lights: [450, 176], engine: [450, 150] });
            warnings(g, I, [[1, 'ABS', '#ffb020', 14, 120], [2, 'ESC', '#ffb020', 14, 146], [8, 'STALL', '#ff3b30', 420, 120]]);
            break;
        }
        case 'truck': case 'bus': {
            // Speedometer and rev counter either side, two air-pressure needles and a text display between them.
            g.fillStyle = '#101214'; g.fillRect(0, 0, W, H);
            dial(g, 100, 100, 84, I.kmh, 125, 5, 20, { unit: 'km/h', font: 16 });
            dial(g, 412, 100, 84, I.rpm, 3000, 100, 500, { red: I.redline, unit: 'rpm', font: 14, scale: 100 });
            const air = Math.max(0, Math.min(10, I.air));
            dial(g, 256, 74, 52, air, 10, 1, 2, { a0: Math.PI, a1: Math.PI * 2, font: 13, unit: 'bar', needle: air < 5 ? C.red : '#ffffff' });
            g.fillStyle = '#16231b'; g.fillRect(196, 104, 120, 56);
            text(g, gearText(I), 228, 132, 'bold 30px Arial', I.flags & 256 ? '#ff5a36' : '#bfe8c9');
            text(g, String(I.kmh), 286, 132, 'bold 24px Arial', '#bfe8c9');
            telltales(g, I, { left: [210, 178], right: [302, 178], belt: [256, 178] });
            warnings(g, I, [[4, 'RET', C.green, 8, 182], [64, 'AIR', '#ff3b30', 60, 182], [128, 'HOT', '#ff3b30', 404, 182], [1, 'ABS', '#ffb020', 456, 182]]);
            if (K.style === 'bus') {
                text(g, 'DOORS', 256, 14, 'bold 14px Arial', C.off);
                text(g, 'STOP', 316, 14, 'bold 14px Arial', C.off);
            }
            text(g, '≣D', 196, 14, 'bold 18px Arial', I.lights ? C.green : C.off);
            break;
        }
        case 'round': {
            // One round dial: speed round the edge, a little display for the gear and the warnings.
            const cx = W / 2, cy = H / 2;
            g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(cx, cy, 126, 0, Math.PI * 2); g.fill();
            ring(g, cx, cy, 122, 0, Math.PI * 2, 6, '#c9ccd1');
            dial(g, cx, cy, 108, I.kmh, 200, 10, 40, { font: 17 });
            g.fillStyle = '#1b2a22'; g.fillRect(cx - 34, cy + 34, 68, 34);
            text(g, gearText(I), cx, cy + 52, 'bold 26px Arial', '#bfe8c9');
            text(g, '◀', cx - 42, cy - 40, 'bold 26px Arial', I.sig < 0 && I.blink ? C.green : '#222');
            text(g, '▶', cx + 42, cy - 40, 'bold 26px Arial', I.sig > 0 && I.blink ? C.green : '#222');
            text(g, 'N', cx, cy - 46, 'bold 18px Arial', I.gear === 0 ? C.green : '#222');
            break;
        }
        case 'tft': case 'lcd': {
            // A motorcycle display: a sweeping bar of revs over a big speed figure, gear on the right.
            const tft = K.style === 'tft';
            g.fillStyle = tft ? '#07090c' : '#a9b5a0'; g.fillRect(0, 0, W, H);
            const ink = tft ? '#ffffff' : '#141a14', off = tft ? '#1b2128' : '#97a28e';
            const f = Math.min(1, I.rpm / (I.redline * 1.08)), n = 30;
            for (let k = 0; k < n; k++) {
                const x = 16 + k * 16, h = 10 + k * 1.4;
                g.fillStyle = k / n < f ? (tft ? (k > n * 0.85 ? C.red : k > n * 0.7 ? '#ffb020' : C.cool) : ink) : off;
                g.fillRect(x, 64 - h, 12, h);
            }
            text(g, String(I.kmh), 210, 124, 'bold 76px Arial', ink);
            text(g, 'km/h', 300, 150, 'bold 18px Arial', ink, 'left');
            text(g, gearText(I), 440, 116, 'bold 64px Arial', I.flags & 256 ? '#ff5a36' : tft ? '#ffb020' : ink);
            text(g, '◀', 26, 170, 'bold 28px Arial', I.sig < 0 && I.blink ? (tft ? C.green : ink) : off);
            text(g, '▶', 486, 170, 'bold 28px Arial', I.sig > 0 && I.blink ? (tft ? C.green : ink) : off);
            text(g, 'HELMET', 256, 176, 'bold 16px Arial', I.belt ? off : '#ff3b30');
            text(g, '≣D', 90, 172, 'bold 22px Arial', I.lights ? (tft ? C.green : ink) : off);
            warnings(g, I, [[1, 'ABS', '#ffb020', 360, 172], [16, 'FALL', '#ff3b30', 420, 172]]);
            break;
        }
        default: {
            // A digital panel: speed dial on the left, big figures and the gear on the right, a bar of revs.
            const wide = K.style === 'wide', accent = wide ? '#5fb4ff' : C.red;
            const cx = 150, cy = 120, r = 82, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
            if (wide) { ring(g, cx, cy, r + 7, a0, a1, 10, '#18222c'); ring(g, cx, cy, r + 7, a0, a0 + (a1 - a0) * Math.min(160, I.kmh) / 160, 10, accent); }
            else ring(g, cx, cy, r + 7, a0 - 0.03, a1 + 0.03, 3, C.satin);
            dial(g, cx, cy, r, I.kmh, 160, 10, 40, { a0, a1, needle: accent, font: 19 });
            text(g, String(I.kmh), 360, 92, 'bold 72px Arial', '#f2f4f7');
            text(g, 'km/h', 360, 136, 'bold 24px Arial', C.satin);
            text(g, gearText(I), 470, 92, 'bold 34px Arial', I.flags & 256 ? '#ff5a36' : '#f2f4f7');
            const bars = Math.round(Math.min(1, I.rpm / (I.redline || 6000)) * 24);
            for (let i = 0; i < 24; i++) { g.fillStyle = i < bars ? (i > 20 ? C.red : i > 17 ? C.amber : wide ? accent : C.cool) : C.off; g.fillRect(268 + i * 10, 152, 7, 8); }
            warnings(g, I, [[1, 'ABS', '#ffb020', 24, 22], [2, 'ESC', '#ffb020', 78, 22], [64, 'AIR', '#ff3b30', 24, 178], [8, 'STALL', '#ff3b30', 250, 178], [4, 'RET', C.green, 78, 178]]);
            telltales(g, I, { left: [268, 30], right: [452, 30], belt: [360, 30], lights: [360, 176], engine: [470, 176] });
        }
    }
    K.tex.needsUpdate = true;
}
