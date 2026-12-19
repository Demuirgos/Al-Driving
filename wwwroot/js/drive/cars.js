// Cars, pickups, vans, trucks and buses. Each is a lower body and a cabin, both smooth shells (Hull), with
// glass, lamps, grilles and panel gaps laid on their surfaces.

import { THREE, shade } from './core.js';
import { Hull, I, curve, lerp, clamp, smooth, at, pod } from './hull.js';

const DARK = '#1b1c1f', SEAL = '#101113', CHROME = '#c4c8ce', PLATE = '#f4f4f0', GRILLE = '#191a1d', UNDER = '#121315';
const LAMP = '#fff3d6', RED = '#ff2a2a', AMBER = '#ffb347', MIRROR = '#5d6873';
const SIDES = [[-1, 'left'], [1, 'right']];

/** Key dimensions of a saloon / hatchback, shared with the first-person cockpit. */
export function carGeom(L, W, hatch) {
    const x1 = L / 2 - 1.15;                          // windscreen base
    const x0 = hatch ? -L / 2 + 0.16 : -L / 2 + 0.72; // rear glass base
    const r1 = L * 0.05;                              // roof, front edge
    const r0 = hatch ? -L / 2 + 0.46 : -L * 0.2;      // roof, rear edge
    const xf = L * 0.3, xr = -L * 0.31;               // axles
    const belt = 0.98, roof = 1.45;
    const hw = x => {
        const k = Math.max(0, (Math.abs(x) - (L / 2 - 0.55)) / 0.55);
        return W / 2 * Math.sqrt(Math.max(0.3, 1 - 0.3 * k * k * k));
    };
    return { L, W, x0, x1, r0, r1, xf, xr, belt, roof, hw, hatch };
}

/** Sample positions along a body (half-length `half` about 0) so that its wheel arches come out round. */
function archCuts(axles, R, extra, half, step, n) {
    const xs = [...extra];
    for (const xa of axles) {
        for (let k = 0; k <= n; k++) xs.push(xa + R * Math.cos(Math.PI * k / n));
        xs.push(xa - R - 0.002, xa + R + 0.002);
    }
    for (let x = -half + step / 2; x < half; x += step)
        if (axles.every(xa => Math.abs(x - xa) > R + 0.05)) xs.push(x);
    return xs;
}
/** Lower edge of a body at x: the arch over a wheel, or `low` between them. */
function archTop(axles, R, cy, x, low) {
    for (const xa of axles) { const d = Math.abs(x - xa); if (d <= R + 0.0005) return cy + Math.sqrt(Math.max(0, R * R - d * d)); }
    return low;
}

/**
 * A lower body from x = a to b: top(x) its upper edge, sill its lower one, hw(x) its half-width and sec [v, share]
 * how that width changes from the sill (v = 0) to the shoulder (v = 1). front and back: how far the nose and tail
 * are set back at each height, [v, metres]; bow and bowBack: how far their corners are swept back.
 */
function lowerBody({ a, b, W, top, sill, hw, sec, axles, R, cy, front, back, bow = 0.12, bowBack = bow, r = 0.07, flare = 0.02, lite = false }) {
    const mid = (a + b) / 2, hx = (b - a) / 2, hy = 0.35, hz = W / 2;
    const bot = x => archTop(axles, R, cy, x, sill + 0.085 * smooth((Math.abs(x - mid) - hx + 0.5) / 0.5));
    const map = (X, Y, Z) => {
        const x = X + mid, v = (Y + hy) / (2 * hy), w = Z / hz;
        const f = smooth((x - b + 0.42) / 0.42), k = smooth((a + 0.42 - x) / 0.42);
        let bulge = 0;
        for (const xa of axles) bulge = Math.max(bulge, smooth(1.35 - Math.abs(x - xa) / (R * 1.35)));
        const half = hw(x) * curve(sec, v) + flare * bulge * (1 - 0.6 * v);
        return [x - f * (curve(front, v) + bow * w * w) + k * (curve(back, v) + bowBack * w * w), lerp(bot(x), top(x) - 0.018 * w * w, v), w * half];
    };
    const inv = (face, h, y) => {
        const x = face === 'front' ? b : face === 'back' ? a : h;
        const Y = ((y - bot(x)) / (top(x) - bot(x)) * 2 - 1) * hy;
        return face === 'front' || face === 'back' ? [h * hz / hw(x), Y] : [h - mid, Y];
    };
    const xs = archCuts(axles.map(x => x - mid), R, [-hx + 0.12, -hx + 0.22, hx - 0.22, hx - 0.12], hx, lite ? 0.5 : 0.3, lite ? 7 : 10);
    return new Hull([hx, hy, hz], r, map, [xs, (lite ? [-0.2, 0.3] : [-0.5, -0.2, 0.1, 0.4, 0.62]).map(v => v * hy), (lite ? [0] : [-0.5, 0, 0.5]).map(v => v * hz)], inv);
}

/**
 * A cabin standing on the lower body: its floor runs from x0 to x1 and its roof from r0 to r1. base(x) is where
 * it meets the body, hb(x) its half-width there and ht the half-width of the roof.
 */
function cabin({ x0, x1, r0, r1, base, roof, hb, ht, bow = 0.1, bowBack = 0.05, r = 0.07, crown = 0.03, belly = 0.05, lite = false }) {
    const hx = (x1 - x0) / 2, hy = 0.26, hz = 0.75, mid = (r0 + r1) / 2, half = (r1 - r0) / 2;
    const F = v => lerp(x1, r1, v) + belly * Math.sin(Math.PI * clamp(v, 0, 1)), B = v => lerp(x0, r0, v) - belly * 0.7 * Math.sin(Math.PI * clamp(v, 0, 1));
    const yTop = (x, w) => roof - crown * Math.min(1.6, ((x - mid) / half) ** 2) - crown * w * w;
    const map = (X, Y, Z) => {
        const v = (Y + hy) / (2 * hy), w = Z / hz;
        const x = lerp(B(v) + bowBack * w * w, F(v) - bow * w * w, (X / hx + 1) / 2);
        return [x, lerp(base(x) - 0.04, yTop(x, w), v), w * lerp(hb(x), ht, Math.pow(clamp(v, 0, 1), 1.25))];
    };
    const V = (x, y) => (y - base(x) + 0.04) / (yTop(x, 1) - base(x) + 0.04);
    const inv = (face, h, y) => {
        // On the front and back, z is a share of the half-width (-1..1) and y a share of the height (0..1).
        if (face === 'front' || face === 'back') return [h * hz, (y * 2 - 1) * hy];
        const v = V(h, y), b = B(v) + bowBack, f = F(v) - bow;
        return [((h - b) / (f - b) * 2 - 1) * hx, (v * 2 - 1) * hy];
    };
    const us = lite ? [-0.4, 0.4] : [-0.72, -0.45, -0.2, 0, 0.2, 0.45, 0.72];
    const H = new Hull([hx, hy, hz], r, map, [us.map(u => u * hx), (lite ? [0] : [-0.4, 0, 0.4]).map(v => v * hy), (lite ? [0] : [-0.6, -0.3, 0, 0.3, 0.6]).map(v => v * hz)], inv);
    // Where the side windows can end: the corners of the glass ends at height y.
    H.F = y => F(V((x1 + r1) / 2, y)) - bow;
    H.B = y => B(V((x0 + r0) / 2, y)) + bowBack;
    return H;
}

/** A plain shell (cargo boxes, lorry cabs, buses): rounded edges, optionally raked at the front, narrowed upwards. */
function shellBox(x0, x1, y0, y1, W, r, { rake = 0, bow = 0, lean = 0, cuts = [[], [], []], arches = null, tail = 0 } = {}) {
    const mid = (x0 + x1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, my = (y0 + y1) / 2, hz = W / 2;
    const bot = x => arches ? archTop(arches.xs, arches.R, arches.cy, x, y0) : y0;
    const map = (X, Y, Z) => {
        const v = (Y + hy) / (2 * hy), f = smooth((X - hx + 0.6) / 0.6), k = smooth((-hx + 0.6 - X) / 0.6), w = Z / hz;
        return [X + mid - f * (rake * Math.max(0, v - 0.38) ** 1.5 + bow * w * w) + k * tail * w * w, lerp(bot(X + mid), y1, v), Z * (1 - lean * v * v)];
    };
    const inv = (face, h, y) => {
        const end = face === 'front' || face === 'back', b = end ? y0 : bot(h), Y = ((y - b) / (y1 - b) * 2 - 1) * hy;
        return end ? [h, Y] : [h - mid, Y];
    };
    return new Hull([hx, hy, hz], r, map, [cuts[0].map(x => x - mid), cuts[1].map(y => y - my), cuts[2]], inv);
}

// ---------------------------------------------------------------- fittings

/** Glass with a black seal round it. */
function pane(P, hull, face, c, grow, opts = {}) {
    const cx = c.reduce((s, p) => s + p[0], 0) / 4, cy = c.reduce((s, p) => s + p[1], 0) / 4;
    const [gx, gy] = Array.isArray(grow) ? grow : [grow, grow];
    const g = c.map(([x, y]) => [x + Math.sign(x - cx) * gx, y + Math.sign(y - cy) * gy]);
    const o = { round: 0.12, n: 5, m: 2, ...opts };
    P.patch('trim', hull, face, g, SEAL, { ...o, lift: 0.004 });
    P.patch('glass', hull, face, c, '#ffffff', { ...o, lift: 0.0085 });
}

/** A number plate on its dark holder. */
function plate(P, x, y, dir) {
    P.box('trim', x, y, 0, 0.025, 0.135, 0.545, '#222326');
    P.box('trim', x + dir * 0.008, y, 0, 0.02, 0.11, 0.52, PLATE);
    for (const [z, w] of [[-0.13, 0.17], [0.05, 0.06], [0.17, 0.08]]) P.box('trim', x + dir * 0.0185, y, z, 0.002, 0.05, w, '#2b2d31');
}

/** A door mirror: a rounded shell on a short foot, its glass facing back. */
function doorMirror(P, group, x, y, z, s, color, k = 1, lite = false) {
    P.add(group, pod([[-0.07, -0.05, 0.05, 0.085], [0, -0.06, 0.062, 0.095], [0.1, -0.03, 0.03, 0.05]].map(p => p.map(v => v * k)), { n: 3, M: lite ? 8 : 12, N: lite ? 3 : 6 }), at(x, y, z), color);
    P.box(group, x - 0.072 * k, y, z, 0.006, 0.085 * k, 0.14 * k, MIRROR);
    P.beam(group, [x + 0.01, y - 0.035 * k, z - s * 0.04 * k], [x + 0.06, y - 0.075 * k, z - s * 0.2 * k], 0.026, DARK, 0.07);
}

function handle(P, hull, side, x, y, color) {
    const { p, n } = hull.spot(side, x, y);
    P.block('trim', p[0] + n.x * 0.012, p[1], p[2] + n.z * 0.012, 0.17, 0.028, 0.03, color, 0.012, 0, Math.atan2(n.x, n.z));
}

/** Black trim following the wheel arches. */
function archLips(P, hull, axles, R, cy, width, color) {
    const ss = [];
    const n = P.lite ? 7 : 12;
    for (let k = 0; k <= n; k++) ss.push(k / n);
    for (const [, side] of SIDES) for (const xa of axles)
        P.raw('trim', hull.sheet(side, ss, [0, 0.4, 1], (s, t) => {
            const a = Math.PI * s, r = R + 0.012 + t * width;
            return [xa + r * Math.cos(a), cy + r * Math.sin(a)];
        }, 0.02), color);
}

/** A curved mudguard over a wheel at (x, z). */
function guard(P, x, r, z, w, color, from = 0.1) {
    const R = r + 0.09, pos = [], nor = [], idx = [], n = 9;
    for (let k = 0; k <= n; k++) {
        const a = lerp(from, Math.PI - from, k / n), c = Math.cos(a), s = Math.sin(a);
        for (const [rr, side] of [[R, -1], [R, 1], [R - 0.03, 1], [R - 0.03, -1]]) {
            pos.push(x + c * rr, r + s * rr, z + side * w / 2);
            nor.push(rr === R ? c : -c, rr === R ? s : -s, 0);
        }
    }
    for (let k = 0; k < n; k++) for (let q = 0; q < 4; q++) {
        const a = k * 4 + q, b = k * 4 + (q + 1) % 4;
        idx.push(a, b + 4, b, a, a + 4, b + 4);
    }
    P.raw('trim', { pos, nor, idx }, color);
}

// ---------------------------------------------------------------- cars

// Saloon, hatchback and crossover: the figures that tell them apart.
const CARS = [
    { hatch: false, up: 0, R: 0.385, wheel: 0.33 },
    { hatch: true, up: 0.02, R: 0.375, wheel: 0.32 },
    { hatch: true, up: 0.09, R: 0.43, wheel: 0.375, tall: true }
];

/**
 * Where the cabin of each car the learner drives is (model numbers of CarModel): windscreen base x1 and roof front r1, roof
 * rear r0 and rear-glass base x0, the waistline and the roof, and hw(x) the body's half-width. The interiors are built inside it.
 */
export function cabinGeom(model, L, W) {
    const h = L / 2;
    if (model === 3) {
        const x1 = h - 1.42, rc = -h + 1.78;
        return { x1, r1: x1 - 0.82, r0: rc + 0.16, x0: rc + 0.06, belt: 1.04, roof: 1.71, back: rc, hw: x => W / 2 * Math.sqrt(1 - 0.22 * Math.max(0, (x - h + 0.5) / 0.5) ** 3) };
    }
    if (model === 14) return SUPER(L, W);
    const C = CARS[model] ?? CARS[0], G = carGeom(L, W, C.hatch);
    return { ...G, belt: G.belt + C.up, roof: G.roof + C.up * 2.1 };
}

/** Saloon (0), hatchback (1) or a taller crossover (2). lite: fewer triangles, for rows of parked cars. */
export function addCar(P, L, W, paint, variant, { taxiSign = false, police = false, lite = false, grand = false } = {}) {
    const C = CARS[taxiSign ? 1 : variant] ?? CARS[0], G = carGeom(L, W, C.hatch), { up, R } = C, cy = C.wheel;
    const h = L / 2, axles = [G.xf, G.xr], belt = G.belt + up, roof = G.roof + up * 2.1;
    const top = C.hatch
        ? [[-h, belt - 0.05], [-h + 0.2, belt], [0, belt + 0.004], [G.x1, belt - 0.01], [h - 0.6, 0.9 + up], [h - 0.2, 0.815 + up], [h, 0.75 + up]]
        : [[-h, 0.955], [-h + 0.25, 0.975], [G.x0, belt], [0, belt + 0.004], [G.x1, belt - 0.01], [h - 0.6, 0.9], [h - 0.2, 0.81], [h, 0.74]];
    const body = lowerBody({
        a: -h, b: h, W, top: x => curve(top, x), sill: 0.2 + up * 0.8, hw: G.hw, axles, R, cy, lite,
        sec: [[0, 0.93], [0.2, 0.975], [0.5, 0.995], [0.72, 1], [0.8, 0.985], [1, 0.925]],
        front: [[0, 0.07], [0.2, 0.015], [0.45, 0], [0.7, 0.04], [1, 0.13]],
        back: [[0, 0.1], [0.2, 0.02], [0.45, 0], [0.75, 0.05], [1, C.hatch ? 0.07 : 0.05]],
        flare: C.tall ? 0.028 : 0.018
    });
    P.add('paint', body.shell(), I, paint);
    P.add('trim', body.shell(['under']), I, UNDER);
    const cab = cabin({ x0: G.x0, x1: G.x1 + 0.05, r0: G.r0, r1: G.r1, base: x => curve(top, x), roof, hb: x => G.hw(x) * 0.925 - 0.035, ht: W * 0.345, belly: C.tall ? 0.03 : 0.05, lite });
    P.add('roof', cab.shell(), I, paint);

    // Side glass: front door, rear door and (behind a thick pillar on the longer hatches) a quarter light.
    const yb = belt + 0.035, yt = roof - 0.115, xb = (G.r0 + G.r1) / 2 - 0.02;
    const edge = (y, end) => end > 0 ? cab.F(y) - 0.13 : cab.B(y) + (C.hatch ? 0.16 : 0.2);
    const xq = C.hatch && L > 4.15 ? G.xr + 0.12 : null, sn = { n: lite ? 3 : 6, m: 2 };
    for (const [s, side] of SIDES) {
        pane(P, cab, side, [[xb + 0.045, yb], [edge(yb, 1), yb], [edge(yt, 1), yt], [xb + 0.02, yt]], 0.016, sn);
        pane(P, cab, side, xq ? [[xq + 0.04, yb], [xb - 0.045, yb], [xb - 0.07, yt], [xq + 0.02, yt]]
            : [[edge(yb, -1), yb], [xb - 0.045, yb], [xb - 0.07, yt], [edge(yt, -1), yt]], 0.016, sn);
        if (xq) pane(P, cab, side, [[edge(yb, -1) - 0.02, yb], [xq - 0.05, yb], [xq - 0.07, yt], [edge(yt, -1) - 0.02, yt]], 0.016, { n: 3, m: 2 });
        if (!lite) {
            // Door gaps; the back door is cut away round the rear arch.
            const lo = 0.29 + up, hi = belt - 0.06, xd = G.x1 - 0.1, xe = G.xr + R + 0.05;
            P.strip('trim', body, side, [[xd, hi], [xd - 0.02, 0.6], [xd - 0.07, lo]], 0.011, SEAL);
            P.strip('trim', body, side, [[xb, hi], [xb, lo]], 0.011, SEAL);
            P.strip('trim', body, side, [[xe - 0.26, hi], [xe - 0.2, cy + R + 0.08], [xe + 0.06, 0.5], [xe + 0.06, lo]], 0.011, SEAL);
            P.strip('trim', body, side, [[xd - 0.07, lo], [xe + 0.06, lo]], 0.009, SEAL, 0.0035, 8);
            for (const xh of [xb + 0.16, xe - 0.1]) handle(P, body, side, xh, belt - 0.13, C.tall ? DARK : shade(paint, -0.08));
            P.lens(s < 0 ? 2 : 3, body, side, [[h - 0.8, 0.79 + up], [h - 0.72, 0.785 + up], [h - 0.72, 0.805 + up], [h - 0.8, 0.81 + up]], AMBER, { n: 1, m: 1, round: 0 });
        }
        P.patch('trim', body, side, [[G.xr + R + 0.04, 0.215 + up], [G.xf - R - 0.04, 0.215 + up], [G.xf - R - 0.04, 0.275 + up * 1.4], [G.xr + R + 0.04, 0.275 + up * 1.4]], C.tall ? DARK : shade(paint, -0.3), { lift: 0.007, n: lite ? 4 : 8, m: 1 });
        doorMirror(P, 'roof', G.x1 - 0.12, belt + 0.07, s * (G.hw(G.x1) + 0.09), s, paint, 1, lite);
        // Lamps swept round the corners; a thin indicator along the foot of each headlamp.
        const bz = (z, y) => [s * z, y], z0 = W / 2 - 0.52, z1 = W / 2 + 0.17, yl = 0.655 + up;
        P.patch('trim', body, 'front', [bz(z0 - 0.02, yl - 0.035), bz(z1 + 0.03, yl + 0.015), bz(z1 + 0.05, yl + 0.14), bz(z0 - 0.02, yl + 0.085)], SEAL, { round: 0.3, n: 10 });
        P.lens(0, body, 'front', [bz(z0, yl - 0.005), bz(z1 - 0.06, yl + 0.04), bz(z1 - 0.03, yl + 0.12), bz(z0, yl + 0.065)], LAMP, { n: 9 });
        P.lens(s < 0 ? 2 : 3, body, 'front', [bz(z1 - 0.2, yl + 0.008), bz(z1 + 0.02, yl + 0.028), bz(z1 + 0.02, yl + 0.045), bz(z1 - 0.2, yl + 0.027)], AMBER, { n: 5, m: 1, round: 0, lift: 0.014 });
        const yr = 0.72 + up, zr = W / 2 - 0.4, tall = C.hatch ? 0.18 : 0.125;
        P.patch('trim', body, 'back', [bz(zr - 0.02, yr - 0.02), bz(z1 + 0.06, yr + 0.005), bz(z1 + 0.04, yr + tall + 0.02), bz(zr - 0.02, yr + tall + 0.02)], '#4a0d10', { round: 0.2, n: 9 });
        P.lens(1, body, 'back', [bz(zr, yr), bz(z1 + 0.04, yr + 0.02), bz(z1 + 0.025, yr + tall * 0.62), bz(zr, yr + tall * 0.62)], RED, { n: 8 });
        P.lens(s < 0 ? 2 : 3, body, 'back', [bz(zr, yr + tall * 0.7), bz(z1 - 0.02, yr + tall * 0.7), bz(z1 - 0.03, yr + tall), bz(zr, yr + tall)], AMBER, { n: 7, round: 0.2 });
        // Recess in the corner of the front bumper.
        P.patch('trim', body, 'front', [bz(W / 2 - 0.36, 0.33 + up), bz(W / 2 - 0.06, 0.35 + up), bz(W / 2 - 0.09, 0.45 + up), bz(W / 2 - 0.3, 0.45 + up)], GRILLE, { round: 0.25, n: 5 });
        if (C.tall) P.beam('roof', [G.r0 + 0.1, roof + 0.015, s * 0.53], [G.r1 - 0.12, roof + 0.015, s * 0.53], 0.03, '#2a2c30', 0.035);
    }
    pane(P, cab, 'front', [[-0.9, 0.13], [0.9, 0.13], [0.9, 0.88], [-0.9, 0.88]], [0.025, 0.035], { n: 8, m: 3, round: 0.08 });
    pane(P, cab, 'back', C.hatch ? [[-0.84, 0.2], [0.84, 0.2], [0.82, 0.86], [-0.82, 0.86]] : [[-0.86, 0.14], [0.86, 0.14], [0.84, 0.86], [-0.84, 0.86]], [0.025, 0.035], { n: 8, m: 3, round: 0.1 });

    // Nose: grille with a bright bar and a badge, lower intake. Tail: valance and tailgate gap.
    const g = W * 0.235;
    P.patch('trim', body, 'front', [[-g, 0.6 + up], [g, 0.6 + up], [g + 0.06, 0.7 + up], [-g - 0.06, 0.7 + up]], GRILLE, { round: 0.2, n: 8 });
    P.patch('trim', body, 'front', [[-g - 0.02, 0.665 + up], [g + 0.02, 0.665 + up], [g + 0.03, 0.68 + up], [-g - 0.03, 0.68 + up]], CHROME, { lift: 0.012, n: 8, m: 1 });
    P.patch('trim', body, 'front', [[-0.05, 0.63 + up], [0.05, 0.63 + up], [0.05, 0.71 + up], [-0.05, 0.71 + up]], CHROME, { lift: 0.018, round: 0.45, n: 4 });
    P.patch('trim', body, 'front', [[-g - 0.1, 0.3 + up], [g + 0.1, 0.3 + up], [g + 0.02, 0.43 + up], [-g - 0.02, 0.43 + up]], GRILLE, { round: 0.2, n: 8 });
    P.patch('trim', body, 'back', [[-W * 0.36, 0.285 + up], [W * 0.36, 0.285 + up], [W * 0.31, 0.4 + up], [-W * 0.31, 0.4 + up]], DARK, { round: 0.15, n: 8 });
    P.patch('trim', body, 'back', [[-0.05, 0.76 + up], [0.05, 0.76 + up], [0.05, 0.84 + up], [-0.05, 0.84 + up]], CHROME, { lift: 0.012, round: 0.45, n: 4 });
    if (!lite) {
        for (const s of [-1, 1]) P.strip('trim', body, 'top', [[h - 0.22, s * W * 0.36], [G.x1 + 0.1, s * W * 0.43]], 0.01, SEAL, 0.0035, 6);
        P.strip('trim', body, 'back', [[-W * 0.4, 0.66 + up], [W * 0.4, 0.66 + up]], 0.01, SEAL, 0.0035, 8);
        if (!C.hatch) P.strip('trim', body, 'top', [[G.x0 - 0.06, -W * 0.4], [G.x0 - 0.06, W * 0.4]], 0.01, SEAL, 0.0035, 8);
        for (const z of [-0.34, 0.1]) P.beam('roof', [G.x1 - 0.005, belt + 0.035, z], [G.x1 - 0.06, belt + 0.06, z + 0.42], 0.014, SEAL);   // wipers
    }
    plate(P, h + 0.012, 0.5 + up, 1);
    plate(P, -h - 0.012, 0.56 + up, -1);
    P.add('trim', new THREE.CylinderGeometry(0.032, 0.032, 0.14, 10).rotateZ(Math.PI / 2), at(-h + 0.08, 0.25 + up, -W * 0.27), '#8b8f96');
    if (C.hatch) P.block('roof', G.r0 - 0.005, roof - 0.062, 0, 0.2, 0.035, W * 0.56, paint, 0.015, 0.12);   // tailgate spoiler
    if (taxiSign) {
        const x = (G.r0 + G.r1) / 2;
        P.block('roof', x, roof + 0.02, 0, 1.1, 0.03, 0.9, '#2a2c30', 0.012);   // luggage rack
        P.lamp(0, x + 0.1, roof + 0.12, 0, 0.22, 0.16, 0.5, '#ffd34a');
    }
    if (grand) {
        // A grand taxi: a long roof rack, loaded with bags and a bundle under a tarpaulin.
        const x = (G.r0 + G.r1) / 2;
        P.block('roof', x, roof + 0.03, 0, 1.5, 0.03, W * 0.7, '#2a2c30', 0.012);
        for (const s of [-1, 1]) P.block('roof', x, roof + 0.08, s * W * 0.34, 1.5, 0.06, 0.04, '#2a2c30', 0.012);
        P.block('roof', x - 0.25, roof + 0.17, -0.12, 0.6, 0.24, 0.5, '#5b4a3a', 0.06);
        P.block('roof', x + 0.35, roof + 0.13, 0.15, 0.45, 0.16, 0.38, '#3d5f8f', 0.05);
    }
    if (police) {
        // White with a blue band edged in red and green along the doors, dark blue bonnet flash, and a light bar.
        for (const [, side] of SIDES)
            for (const [y0, y1, c] of [[0.56, 0.74, '#1d3f8f'], [0.75, 0.775, '#c1272d'], [0.525, 0.55, '#1c7a46']])
                P.patch('paint', body, side, [[-h + 0.35, y0], [h - 0.75, y0], [h - 0.75, y1], [-h + 0.35, y1]], c, { lift: 0.006, n: 14, m: 1 });
        const x = (G.r0 + G.r1) / 2 + 0.25;
        P.block('roof', x, roof + 0.03, 0, 0.3, 0.05, W * 0.62, '#22262c', 0.015);
        P.lamps.siren.push([x, roof + 0.11, -0.3], [x, roof + 0.11, 0.3]);
    }
    const ww = C.tall ? 0.24 : 0.215, wz = W / 2 - 0.045 - ww / 2;
    for (const s of [-1, 1]) { P.wheel(G.xf, s * wz, C.wheel, ww, true); P.wheel(G.xr, s * wz, C.wheel, ww); }
    if (C.tall) archLips(P, body, axles, R, cy, 0.05, DARK);
}

// ---------------------------------------------------------------- the supercar

/**
 * The mid-engined supercar's lines: a low nose, a teardrop canopy set well forward, broad haunches over the rear wheels and the
 * engine under glass behind the cabin. back: the bulkhead behind the seats.
 */
function SUPER(L, W) {
    const h = L / 2;
    return {
        h, xf: h - 1.02, xr: h - 3.69, x1: 0.95, r1: 0.0, r0: -0.62, x0: -1.62, belt: 0.8, roof: 1.2, back: -0.98,
        top: [[-h, 0.84], [-h + 0.22, 0.93], [-1.35, 0.92], [-0.7, 0.82], [0.2, 0.79], [0.95, 0.775], [1.55, 0.745], [h - 0.22, 0.6], [h, 0.47]],
        hw: x => W / 2 * (1 - 0.13 * smooth((x - 0.6) / (h - 0.6)) ** 1.5 - 0.035 * smooth(1 - Math.abs(x + 0.15) / 0.9))
    };
}

/** The supercar: dihedral doors with deep intakes in them, headlamps in sockets on the nose, an open mesh tail and an air brake. */
export function addSupercar(P, L, W, paint) {
    const G = SUPER(L, W), h = G.h, axles = [G.xf, G.xr], R = 0.385, cy = 0.35, top = x => curve(G.top, x), CARBON = '#17181a';
    const body = lowerBody({
        a: -h, b: h, W, top, sill: 0.12, hw: G.hw, axles, R, cy,
        sec: [[0, 0.88], [0.2, 0.96], [0.55, 1], [0.8, 0.975], [1, 0.9]],
        front: [[0, 0.03], [0.35, 0], [0.7, 0.07], [1, 0.26]],
        back: [[0, 0.1], [0.3, 0], [0.75, 0.02], [1, 0.08]], bow: 0.3, bowBack: 0.08, flare: 0.04
    });
    P.add('paint', body.shell(), I, paint);
    P.add('trim', body.shell(['under']), I, UNDER);
    const cab = cabin({ x0: G.x0, x1: G.x1 + 0.04, r0: G.r0, r1: G.r1, base: top, roof: G.roof, hb: x => G.hw(x) * 0.86 - 0.04, ht: W * 0.27, bow: 0.16, bowBack: 0.1, belly: 0.07, crown: 0.035 });
    P.add('roof', cab.shell(), I, paint);
    // A windscreen raked far back, and the engine cover glass running down to the tail.
    pane(P, cab, 'front', [[-0.9, 0.1], [0.9, 0.1], [0.88, 0.9], [-0.88, 0.9]], [0.025, 0.035], { n: 8, m: 3, round: 0.1 });
    pane(P, cab, 'back', [[-0.8, 0.12], [0.8, 0.12], [0.7, 0.85], [-0.7, 0.85]], 0.03, { n: 8, m: 3, round: 0.15 });
    const yb = 0.85, yt = G.roof - 0.09;
    for (const [s, side] of SIDES) {
        // Door glass in a teardrop, a small quarter light behind it.
        pane(P, cab, side, [[-0.42, yb], [cab.F(yb) - 0.1, yb], [cab.F(yt) - 0.1, yt], [-0.3, yt]], 0.016, { n: 6, m: 2, round: 0.2 });
        pane(P, cab, side, [[-1.12, 0.98], [-0.55, 0.9], [-0.45, yt - 0.04], [-0.82, yt - 0.07]], 0.016, { n: 5, m: 2, round: 0.3 });
        // The door's shut lines; inside them the intake that feeds the radiators; a carbon skirt under it.
        P.strip('trim', body, side, [[0.86, 0.79], [0.79, 0.5], [0.77, 0.2]], 0.011, SEAL);
        P.strip('trim', body, side, [[-0.99, 0.83], [-0.98, 0.5], [-0.97, 0.2]], 0.011, SEAL);
        P.strip('trim', body, side, [[0.77, 0.2], [-0.97, 0.2]], 0.009, SEAL, 0.0035, 8);
        P.patch('trim', body, side, [[-0.95, 0.36], [-0.12, 0.52], [-0.32, 0.73], [-0.97, 0.78]], GRILLE, { round: 0.4, n: 10, m: 3 });
        P.patch('paint', body, side, [[-0.9, 0.53], [-0.3, 0.6], [-0.33, 0.64], [-0.92, 0.6]], paint, { round: 0.3, n: 8, m: 1, lift: 0.01 });   // the fin across it
        P.patch('trim', body, side, [[G.xr + R + 0.04, 0.135], [G.xf - R - 0.04, 0.135], [G.xf - R - 0.04, 0.2], [G.xr + R + 0.04, 0.2]], CARBON, { lift: 0.007, n: 8, m: 1 });
        doorMirror(P, 'roof', 0.72, 0.86, s * (G.hw(0.72) + 0.06), s, paint, 0.95);
        const bz = (z, y) => [s * z, y];
        // Headlamps in deep sockets on the corners of the nose: the recess, the lamp, an LED blade along its inner edge.
        P.patch('trim', body, 'top', [[h - 0.24, s * 0.4], [h - 0.3, s * 0.74], [h - 0.8, s * 0.77], [h - 0.7, s * 0.47]], SEAL, { round: 0.5, n: 10 });
        P.lens(0, body, 'top', [[h - 0.36, s * 0.55], [h - 0.4, s * 0.68], [h - 0.68, s * 0.71], [h - 0.6, s * 0.56]], LAMP, { n: 7, lift: 0.016 });
        P.lens(0, body, 'top', [[h - 0.28, s * 0.43], [h - 0.3, s * 0.47], [h - 0.69, s * 0.53], [h - 0.69, s * 0.495]], '#f4f6ff', { n: 6, round: 0, lift: 0.018 });   // the light blade
        P.lens(s < 0 ? 2 : 3, body, 'top', [[h - 0.31, s * 0.66], [h - 0.33, s * 0.715], [h - 0.42, s * 0.725], [h - 0.41, s * 0.67]], AMBER, { n: 3, round: 0, lift: 0.017 });
        // Intakes either side of the nose.
        P.patch('trim', body, 'front', [bz(0.3, 0.16), bz(0.86, 0.18), bz(0.84, 0.32), bz(0.38, 0.3)], GRILLE, { round: 0.3, n: 8 });
        // Tail lamps as thin blades along the top corners of the tail.
        P.lens(1, body, 'back', [bz(0.42, 0.8), bz(0.9, 0.755), bz(0.9, 0.785), bz(0.42, 0.835)], RED, { n: 6, round: 0 });
        P.lens(s < 0 ? 2 : 3, body, 'back', [bz(0.74, 0.705), bz(0.88, 0.695), bz(0.88, 0.72), bz(0.74, 0.73)], AMBER, { n: 3, round: 0 });
    }
    P.patch('trim', body, 'front', [[-0.24, 0.15], [0.24, 0.15], [0.2, 0.27], [-0.2, 0.27]], GRILLE, { round: 0.3, n: 6 });
    P.block('trim', h - 0.2, 0.125, 0, 0.24, 0.025, W - 0.75, CARBON, 0.01);                     // splitter
    P.patch('trim', body, 'back', [[-0.82, 0.36], [0.82, 0.36], [0.8, 0.7], [-0.8, 0.7]], GRILLE, { round: 0.15, n: 10, m: 3 });
    for (const z of [-0.13, 0.13]) {
        P.add('trim', new THREE.CylinderGeometry(0.06, 0.06, 0.1, 14).rotateZ(Math.PI / 2), at(-h + 0.02, 0.62, z), '#5b5f66');
        P.add('trim', new THREE.CylinderGeometry(0.045, 0.045, 0.1, 14).rotateZ(Math.PI / 2), at(-h + 0.015, 0.62, z), '#0b0b0c');
    }
    P.block('trim', -h + 0.32, 0.17, 0, 0.5, 0.1, W - 0.75, CARBON, 0.02);                         // diffuser and its strakes
    for (const z of [-0.36, -0.12, 0.12, 0.36]) P.box('trim', -h + 0.26, 0.22, z, 0.4, 0.12, 0.015, CARBON);
    P.block('paint', -h + 0.34, top(-h + 0.34) + 0.018, 0, 0.26, 0.025, W - 0.5, paint, 0.01, 0.03);  // air brake, folded flat
    plate(P, h + 0.006, 0.24, 1); plate(P, -h - 0.02, 0.45, -1);
    for (const s of [-1, 1]) { P.wheel(G.xf, s * (W / 2 - 0.17), 0.335, 0.245, true); P.wheel(G.xr, s * (W / 2 - 0.195), 0.35, 0.3); }
}

/** A parked car seen from afar: the outline only, in two parts (paint, then glass and tyres). */
export function addDistantCar(paint, dark, L, W) {
    const G = carGeom(L, W, false), h = L / 2, m = I;
    const box = (x0, x1, t0, t1, y0, y1, w0, w1) => new Hull([1, 1, 1], 0.12, (X, Y, Z) => {
        const v = (Y + 1) / 2, u = (X + 1) / 2;
        return [lerp(lerp(x0, t0, v), lerp(x1, t1, v), u), lerp(y0, y1, v), Z * lerp(w0, w1, v)];
    }, undefined, null, true).shell();
    paint.add(box(-h, h, -h + 0.08, h - 0.16, 0.24, 0.96, W / 2 - 0.02, W / 2 - 0.06), m, '#ffffff');
    dark.add(box(G.x0, G.x1, G.r0, G.r1, 0.9, 1.42, W * 0.44, W * 0.35), m, '#222b34');
    paint.add(box(G.r0 - 0.02, G.r1 + 0.02, G.r0 + 0.03, G.r1 - 0.03, 1.38, 1.46, W * 0.355, W * 0.34), m, '#ffffff');
    for (const s of [-1, 1]) {
        dark.box(h - 0.06, 0.71, s * (W / 2 - 0.3), 0.14, 0.09, 0.4, '#e9e4d4');
        dark.box(-h + 0.03, 0.77, s * (W / 2 - 0.26), 0.08, 0.11, 0.34, '#b3221f');
    }
    for (const x of [G.xf, G.xr]) for (const s of [-1, 1]) dark.add(new THREE.CylinderGeometry(0.33, 0.33, 0.2, 8).rotateX(Math.PI / 2), at(x, 0.33, s * (W / 2 - 0.09)), '#1b1b1d');
}

/** A double-cab pickup with an open load bed. */
export function addPickup(P, L, W, paint) {
    const h = L / 2, xf = h - 0.98, xr = -h + 1.12, R = 0.46, cy = 0.4, belt = 1.04, roof = 1.71, x1 = h - 1.42, rc = -h + 1.78;
    const hw = x => W / 2 * Math.sqrt(1 - 0.22 * Math.max(0, (x - h + 0.5) / 0.5) ** 3);
    const top = [[rc, belt], [x1, belt - 0.01], [h - 0.5, 1.0], [h - 0.15, 0.97], [h, 0.94]];
    const sec = [[0, 0.95], [0.2, 0.985], [0.7, 1], [0.82, 0.985], [1, 0.94]];
    const body = lowerBody({
        a: rc - 0.02, b: h, W, top: x => curve(top, x), sill: 0.36, hw, axles: [xf], R, cy, sec,
        front: [[0, 0.08], [0.3, 0], [0.7, 0.01], [1, 0.07]], back: [[0, 0], [1, 0]], bow: 0.09, bowBack: 0, flare: 0.03
    });
    P.add('paint', body.shell(), I, paint);
    P.add('trim', body.shell(['under']), I, UNDER);
    const r1 = x1 - 0.82;
    const cab = cabin({ x0: rc + 0.06, x1: x1 + 0.05, r0: rc + 0.16, r1, base: x => curve(top, x), roof, hb: x => hw(x) * 0.94 - 0.03, ht: W * 0.36, belly: 0.03, bowBack: 0.02 });
    P.add('roof', cab.shell(), I, paint);

    // Load bed: two side walls (the rear arches cut into them), a tailgate and a ribbed floor.
    const bx0 = -h + 0.02, bx1 = rc - 0.05, T = 0.075, mid = (bx0 + bx1) / 2, hx = (bx1 - bx0) / 2, hy = 0.36;
    const low = x => archTop([xr], R, cy, x, 0.42);
    for (const [s, side] of SIDES) {
        const wall = new Hull([hx, hy, T / 2], 0.03, (X, Y, Z) => {
            const x = X + mid, v = (Y + hy) / (2 * hy), out = Z * s / (T / 2), bulge = smooth(1.35 - Math.abs(x - xr) / (R * 1.35));
            return [x, lerp(low(x), belt + 0.02, v), s * (W / 2 * curve(sec, v) - T / 2 + out * T / 2 + (out > 0 ? 0.03 * bulge * (1 - 0.6 * v) : 0))];
        }, [archCuts([xr - mid], R, [], hx, 0.25, 12), [-0.2, 0.05, 0.16, 0.25], []], (f, x, y) => [x - mid, ((y - low(x)) / (belt + 0.02 - low(x)) * 2 - 1) * hy]);
        P.add('paint', wall.shell(), I, paint);
        archLips({ raw: (g, sh, c) => P.raw(g, sh, c) }, { sheet: (f, ...rest) => f === side ? wall.sheet(f, ...rest) : { pos: [], nor: [], idx: [] } }, [xr], R, cy, 0.055, DARK);
        P.beam('trim', [bx0 + 0.03, belt + 0.03, s * (W * 0.47 - T / 2)], [bx1, belt + 0.03, s * (W * 0.47 - T / 2)], 0.025, DARK, T + 0.02);
        // Tall tail lamps at the corners of the bed; the wheel tubs inside it.
        P.block('trim', -h + 0.05, 0.86, s * (W / 2 - 0.085), 0.1, 0.34, 0.13, '#4a0d10', 0.02);
        P.lamp(1, -h + 0.002, 0.8, s * (W / 2 - 0.085), 0.02, 0.18, 0.11, RED);
        P.lamp(s < 0 ? 2 : 3, -h + 0.002, 0.95, s * (W / 2 - 0.085), 0.02, 0.09, 0.11, AMBER);
        P.block('trim', xr, 0.76, s * (W / 2 - 0.26), 0.98, 0.3, 0.34, '#26282b', 0.08);

        const yb = belt + 0.04, yt = roof - 0.13, xb = (rc + 0.16 + r1) / 2 + 0.06;
        pane(P, cab, side, [[xb + 0.05, yb], [cab.F(yb) - 0.13, yb], [cab.F(yt) - 0.13, yt], [xb + 0.03, yt]], 0.016, { m: 2 });
        pane(P, cab, side, [[rc + 0.24, yb], [xb - 0.05, yb], [xb - 0.06, yt], [rc + 0.28, yt]], 0.016, { m: 2 });
        for (const x of [x1 - 0.08, xb, rc + 0.16]) P.strip('trim', body, side, [[x, belt - 0.06], [x, 0.45]], 0.011, SEAL);
        for (const x of [xb + 0.18, rc + 0.34]) handle(P, body, side, x, 0.95, DARK);
        P.beam('trim', [rc + 0.1, 0.36, s * (W / 2 - 0.02)], [xf - R - 0.1, 0.36, s * (W / 2 - 0.02)], 0.05, DARK, 0.16);   // side step
        doorMirror(P, 'roof', x1 - 0.08, belt + 0.1, s * (W / 2 + 0.11), s, DARK, 1.2);
        const bz = (z, y) => [s * z, y], z1 = W / 2 + 0.1;
        P.patch('trim', body, 'front', [bz(W / 2 - 0.44, 0.74), bz(z1 + 0.04, 0.75), bz(z1 + 0.05, 0.94), bz(W / 2 - 0.44, 0.93)], SEAL, { round: 0.2, n: 8 });
        P.lens(0, body, 'front', [bz(W / 2 - 0.42, 0.79), bz(z1 - 0.08, 0.8), bz(z1 - 0.06, 0.92), bz(W / 2 - 0.42, 0.91)], LAMP, { n: 7 });
        P.lens(s < 0 ? 2 : 3, body, 'front', [bz(W / 2 - 0.2, 0.755), bz(z1 + 0.02, 0.76), bz(z1 + 0.02, 0.785), bz(W / 2 - 0.2, 0.78)], AMBER, { n: 5, m: 1, round: 0 });
    }
    P.block('paint', -h + 0.045, 0.82, 0, 0.07, 0.6, W - 0.3, paint, 0.025);          // tailgate
    P.box('trim', -h + 0.006, 0.98, 0, 0.012, 0.05, 0.3, DARK);
    P.box('trim', mid, 0.64, 0, bx1 - bx0, 0.04, W - 0.16, '#2b2d30');
    for (let z = -0.6; z <= 0.61; z += 0.2) P.box('trim', mid, 0.665, z, bx1 - bx0 - 0.04, 0.02, 0.06, '#36383c');
    P.box('trim', rc - 0.01, 0.86, 0, 0.03, 0.46, W - 0.16, '#26282b');
    P.box('trim', -0.2, 0.46, 0, L - 0.7, 0.16, 0.9, UNDER);                            // chassis
    P.tube('trim', [[rc - 0.1, belt, -W / 2 + 0.13], [rc - 0.06, roof - 0.08, -W / 2 + 0.34], [rc - 0.06, roof - 0.02, 0], [rc - 0.06, roof - 0.08, W / 2 - 0.34], [rc - 0.1, belt, W / 2 - 0.13]], 0.032, DARK, 20);   // roll bar
    pane(P, cab, 'front', [[-0.9, 0.12], [0.9, 0.12], [0.9, 0.89], [-0.9, 0.89]], [0.025, 0.03], { n: 8, m: 3, round: 0.08 });
    pane(P, cab, 'back', [[-0.8, 0.25], [0.8, 0.25], [0.78, 0.85], [-0.78, 0.85]], 0.03, { n: 8, m: 3 });
    P.patch('trim', body, 'front', [[-0.52, 0.72], [0.52, 0.72], [0.54, 0.93], [-0.54, 0.93]], GRILLE, { round: 0.12, n: 8 });
    for (const y of [0.78, 0.85]) P.patch('trim', body, 'front', [[-0.5, y], [0.5, y], [0.5, y + 0.022], [-0.5, y + 0.022]], CHROME, { lift: 0.013, n: 8, m: 1 });
    P.patch('trim', body, 'front', [[-W / 2 - 0.1, 0.42], [W / 2 + 0.1, 0.42], [W / 2 + 0.1, 0.6], [-W / 2 - 0.1, 0.6]], '#2a2c30', { lift: 0.03, round: 0.15, n: 14 });
    P.block('trim', -h + 0.02, 0.47, 0, 0.16, 0.14, W - 0.2, '#9aa0a7', 0.03);
    plate(P, h + 0.035, 0.52, 1); plate(P, -h - 0.07, 0.49, -1);
    archLips(P, body, [xf], R, cy, 0.055, DARK);
    for (const s of [-1, 1]) { P.wheel(xf, s * (W / 2 - 0.17), 0.4, 0.26, true); P.wheel(xr, s * (W / 2 - 0.17), 0.4, 0.26); }
}

// ---------------------------------------------------------------- vans

/** A panel van; the ambulance is the same van with a raised roof, its livery and its lamps. */
export function addVan(P, L, W, paint, { ambulance = false } = {}) {
    const h = L / 2, H = ambulance ? 2.5 : 2.15, xf = h - 0.95, xr = -h + 1.1, R = 0.42, cy = 0.36, belt = 1.14;
    const x1 = h - 0.62, r1 = h - 1.5;
    const hw = x => W / 2 * Math.sqrt(1 - 0.3 * Math.max(0, (x - h + 0.6) / 0.6) ** 3);
    const top = [[-h, belt], [x1 - 0.1, belt], [h - 0.35, 1.08], [h - 0.1, 0.98], [h, 0.9]];
    const body = lowerBody({
        a: -h, b: h, W, top: x => curve(top, x), sill: 0.26, hw, axles: [xf, xr], R, cy, r: 0.05,
        sec: [[0, 0.96], [0.15, 0.985], [0.5, 1], [1, 0.99]],
        front: [[0, 0.06], [0.25, 0], [0.5, 0.01], [0.8, 0.07], [1, 0.16]], back: [[0, 0.02], [0.2, 0], [1, 0.01]], flare: 0.012, bow: 0.1, bowBack: 0.02
    });
    P.add('paint', body.shell(), I, paint);
    P.add('trim', body.shell(['under']), I, UNDER);
    const cab = cabin({ x0: -h + 0.03, x1: x1 + 0.06, r0: -h + 0.08, r1, base: x => curve(top, x), roof: H, hb: x => hw(x) * 0.985, ht: W * 0.445, belly: 0.05, bow: 0.12, bowBack: 0.02, r: 0.06, crown: 0.025 });
    P.add('roof', cab.shell(), I, paint);
    const yb = belt + 0.06, yt = 1.9, xd = r1 - 0.16;
    for (const [s, side] of SIDES) {
        pane(P, cab, side, [[xd, yb], [cab.F(yb) - 0.06, yb], [cab.F(yt) - 0.1, yt], [xd, yt]], 0.018, { m: 3 });
        const lo = 0.36, hi = belt - 0.04;
        for (const x of [xd - 0.08, x1 - 0.06]) P.strip('trim', body, side, [[x, hi], [x, Math.abs(x - xf) < R + 0.04 ? cy + R + 0.1 : lo]], 0.012, SEAL);
        P.strip('trim', cab, side, [[xd - 0.08, belt + 0.02], [xd - 0.08, H - 0.16]], 0.012, SEAL);
        handle(P, body, side, xd + 0.08, 1.0, DARK);
        if (s > 0 && !ambulance) {
            // Sliding door and its rail.
            P.strip('trim', body, side, [[xd - 1.2, hi], [xd - 1.2, lo]], 0.012, SEAL);
            P.strip('trim', cab, side, [[xd - 1.2, belt + 0.02], [xd - 1.2, H - 0.16]], 0.012, SEAL);
            P.patch('trim', cab, side, [[-h + 0.35, belt + 0.12], [xd - 1.2, belt + 0.12], [xd - 1.2, belt + 0.15], [-h + 0.35, belt + 0.15]], '#2a2c30', { n: 6, m: 1 });
            handle(P, body, side, xd - 0.28, 1.0, DARK);
        }
        P.patch('trim', body, side, [[xr + R + 0.05, 0.44], [xf - R - 0.05, 0.44], [xf - R - 0.05, 0.54], [xr + R + 0.05, 0.54]], DARK, { lift: 0.014, round: 0.3, n: 6 });
        doorMirror(P, 'roof', x1 - 0.12, belt + 0.22, s * (W / 2 + 0.13), s, DARK, 1.45);
        const bz = (z, y) => [s * z, y], z1 = W / 2 + 0.2;
        P.patch('trim', body, 'front', [bz(W / 2 - 0.4, 0.71), bz(z1 + 0.02, 0.76), bz(z1 + 0.06, 0.97), bz(W / 2 - 0.36, 0.87)], SEAL, { round: 0.2, n: 9 });
        P.lens(0, body, 'front', [bz(W / 2 - 0.37, 0.745), bz(z1 - 0.1, 0.79), bz(z1 - 0.05, 0.94), bz(W / 2 - 0.34, 0.855)], LAMP, { n: 8 });
        P.lens(s < 0 ? 2 : 3, body, 'front', [bz(z1 - 0.07, 0.8), bz(z1, 0.81), bz(z1 + 0.03, 0.94), bz(z1 - 0.03, 0.93)], AMBER, { n: 3, round: 0 });
        // Tall rear lamps on the door posts, a window in each back door.
        P.block('trim', -h + 0.02, 0.9, s * (W / 2 - 0.085), 0.06, 0.4, 0.12, '#4a0d10', 0.02);
        P.lamp(1, -h - 0.013, 0.82, s * (W / 2 - 0.085), 0.015, 0.2, 0.1, RED);
        P.lamp(s < 0 ? 2 : 3, -h - 0.013, 1.01, s * (W / 2 - 0.085), 0.015, 0.12, 0.1, AMBER);
        pane(P, cab, 'back', [[s * 0.1, 0.3], [s * 0.82, 0.3], [s * 0.8, 0.8], [s * 0.1, 0.8]], [0.02, 0.025], { n: 3, m: 3 });
    }
    P.strip('trim', body, 'back', [[0, 0.46], [0, belt - 0.02]], 0.014, SEAL);
    P.patch('trim', cab, 'back', [[-0.008, 0.06], [0.008, 0.06], [0.008, 0.94], [-0.008, 0.94]], SEAL, { lift: 0.0035, n: 1, m: 5 });
    pane(P, cab, 'front', [[-0.93, 0.07], [0.93, 0.07], [0.92, 0.86], [-0.92, 0.86]], [0.02, 0.025], { n: 8, m: 4, round: 0.06 });
    for (const z of [-0.45, 0.12]) P.beam('roof', [x1 + 0.02, belt + 0.03, z], [x1 - 0.09, belt + 0.13, z + 0.46], 0.016, SEAL);
    P.patch('trim', body, 'front', [[-0.48, 0.7], [0.48, 0.7], [0.5, 0.84], [-0.5, 0.84]], GRILLE, { round: 0.2, n: 8 });
    P.patch('trim', body, 'front', [[-0.46, 0.765], [0.46, 0.765], [0.46, 0.782], [-0.46, 0.782]], CHROME, { lift: 0.013, n: 8, m: 1 });
    P.patch('trim', body, 'front', [[-W / 2 - 0.1, 0.32], [W / 2 + 0.1, 0.32], [W / 2 + 0.1, 0.56], [-W / 2 - 0.1, 0.56]], '#26282b', { lift: 0.016, round: 0.15, n: 16 });
    P.block('trim', -h + 0.02, 0.36, 0, 0.16, 0.17, W - 0.08, '#26282b', 0.04);
    plate(P, h + 0.025, 0.45, 1); plate(P, -h - 0.07, 0.38, -1);
    if (ambulance) {
        // A red band along the flanks and a cross on each side.
        for (const [, side] of SIDES) {
            P.patch('paint', body, side, [[-h + 0.12, 0.92], [h - 0.75, 0.92], [h - 0.75, 1.07], [-h + 0.12, 1.07]], '#d62c2c', { lift: 0.005, n: 14, m: 1 });
            const cx = -L * 0.14, yc = 1.76, a = 0.11, b = 0.34;
            P.patch('paint', cab, side, [[cx - b, yc - a], [cx + b, yc - a], [cx + b, yc + a], [cx - b, yc + a]], '#d62c2c', { lift: 0.007, n: 3, m: 2 });
            P.patch('paint', cab, side, [[cx - a, yc - b], [cx + a, yc - b], [cx + a, yc + b], [cx - a, yc + b]], '#d62c2c', { lift: 0.009, n: 2, m: 3 });
        }
        P.block('trim', r1 - 0.12, H + 0.04, 0, 0.34, 0.09, W * 0.74, DARK, 0.03);
        P.lamps.siren.push([r1 - 0.12, H + 0.13, -0.4], [r1 - 0.12, H + 0.13, 0.4]);
    }
    for (const s of [-1, 1]) { P.wheel(xf, s * (W / 2 - 0.16), 0.355, 0.23, true); P.wheel(xr, s * (W / 2 - 0.16), 0.355, 0.23); }
}

// ---------------------------------------------------------------- trucks and buses

/** A cab-over lorry: raked cab with a sun visor and deflector, a box body on a chassis with tanks and guards. */
export function addTruck(P, L, W, cab, cargo) {
    const h = L / 2, heavy = L > 8.5, xc = h - 1.95, yTop = 2.72, steel = '#8b9096', xf = h - 1.0, r = 0.5;
    const C = shellBox(xc, h, 0.66, yTop, W, 0.1, {
        rake: 0.42, bow: 0.07, lean: 0.04, arches: { xs: [xf], R: 0.58, cy: 0.5 },
        cuts: [archCuts([xf], 0.58, [h - 0.3, h - 0.15], 0, 1, 10), [1.0, 1.35, 1.6, 1.9, 2.2, 2.45], [-0.8, -0.4, 0, 0.4, 0.8]]
    });
    P.add('paint', C.shell(), I, cab);
    P.add('trim', C.shell(['under']), I, '#141517');
    pane(P, C, 'front', [[-W * 0.45, 1.62], [W * 0.45, 1.62], [W * 0.44, 2.42], [-W * 0.44, 2.42]], 0.035, { n: 8, m: 3, round: 0.08 });
    P.patch('trim', C, 'front', [[-W * 0.36, 1.0], [W * 0.36, 1.0], [W * 0.38, 1.46], [-W * 0.38, 1.46]], GRILLE, { round: 0.12, n: 8 });
    for (const y of [1.1, 1.22, 1.34]) P.patch('trim', C, 'front', [[-W * 0.34, y], [W * 0.34, y], [W * 0.34, y + 0.035], [-W * 0.34, y + 0.035]], steel, { lift: 0.014, n: 8, m: 1 });
    P.patch('trim', C, 'front', [[-0.11, 1.17], [0.11, 1.17], [0.11, 1.31], [-0.11, 1.31]], CHROME, { lift: 0.022, round: 0.45, n: 4 });
    P.block('trim', h - 0.06, 2.5, 0, 0.3, 0.05, W * 0.84, '#20262c', 0.02, -0.25);          // sun visor
    P.block('trim', h, 0.7, 0, 0.22, 0.42, W * 0.97, '#2a2c30', 0.07);                       // bumper
    plate(P, h + 0.115, 0.66, 1);
    P.add('paint', pod([[xc + 0.12, yTop - 0.06, yTop + (heavy ? 0.74 : 0.55), W * 0.4], [xc + 0.7, yTop - 0.06, yTop + 0.42, W * 0.36], [h - 0.5, yTop - 0.06, yTop + 0.02, W * 0.26]], { n: 5, M: 18, N: 8 }), I, cab);   // wind deflector
    for (const [s, side] of SIDES) {
        pane(P, C, side, [[h - 1.22, 1.66], [h - 0.28, 1.6], [h - 0.48, 2.36], [h - 1.22, 2.36]], 0.025, { n: 5, m: 3 });
        P.strip('trim', C, side, [[h - 1.32, 2.48], [h - 1.32, 1.14]], 0.014, SEAL);
        P.strip('trim', C, side, [[h - 0.2, 1.6], [h - 0.2, 1.14]], 0.014, SEAL);
        P.strip('trim', C, side, [[h - 1.32, 1.14], [h - 0.2, 1.14]], 0.014, SEAL);
        handle(P, C, side, h - 1.16, 1.48, DARK);
        // Steps behind the wheel and a tall mirror on its arm.
        P.box('trim', xf - 0.78, 0.5, s * (W / 2 - 0.14), 0.3, 0.05, 0.24, steel);
        P.rod('trim', [h - 0.3, 2.4, s * (W / 2 - 0.1)], [h - 0.06, 2.38, s * (W / 2 + 0.2)], 0.018, DARK);
        P.block('trim', h - 0.07, 2.08, s * (W / 2 + 0.2), 0.1, 0.56, 0.2, DARK, 0.04);
        P.box('trim', h - 0.123, 2.08, s * (W / 2 + 0.2), 0.008, 0.48, 0.16, MIRROR);
        P.block('trim', h + 0.075, 0.78, s * (W / 2 - 0.34), 0.1, 0.2, 0.42, SEAL, 0.03);
        P.lamp(0, h + 0.125, 0.785, s * (W / 2 - 0.38), 0.02, 0.13, 0.28, LAMP);
        P.lamp(s < 0 ? 2 : 3, h + 0.125, 0.785, s * (W / 2 - 0.185), 0.02, 0.13, 0.07, AMBER);
        P.lens(s < 0 ? 2 : 3, C, side, [[h - 0.16, 1.3], [h - 0.08, 1.3], [h - 0.08, 1.36], [h - 0.16, 1.36]], AMBER, { n: 1, m: 1, round: 0 });
    }
    // Box body: rounded panels, dark corner rails, rear doors with lock rods.
    const bx0 = -h + 0.02, bx1 = xc - 0.14, by0 = 0.98, by1 = heavy ? 3.5 : 3.3, rail = shade(cargo, -0.22), bl = bx1 - bx0;
    const B = shellBox(bx0, bx1, by0, by1, W, 0.035);
    P.add('paint', B.shell(['front', 'back', 'top', 'left', 'right', 'under']), I, cargo);
    const ga = -h + (heavy ? 3.2 : 2.1), gb = xf - 1.1;
    for (const [s, side] of SIDES) {
        P.patch('trim', B, side, [[bx0 + 0.036, by0 + 0.036], [bx1 - 0.036, by0 + 0.036], [bx1 - 0.036, by0 + 0.12], [bx0 + 0.036, by0 + 0.12]], '#4a4d52', { n: 2, m: 1, lift: 0.012 });
        P.patch('trim', B, side, [[bx0 + 0.036, by1 - 0.1], [bx1 - 0.036, by1 - 0.1], [bx1 - 0.036, by1 - 0.037], [bx0 + 0.036, by1 - 0.037]], rail, { n: 2, m: 1, lift: 0.01 });
        const n = Math.round(bl / 1.15);
        for (let k = 1; k < n; k++) {
            const x = lerp(bx0, bx1, k / n);
            P.patch('paint', B, side, [[x - 0.02, by0 + 0.1], [x + 0.02, by0 + 0.1], [x + 0.02, by1 - 0.09], [x - 0.02, by1 - 0.09]], shade(cargo, -0.07), { n: 1, m: 1, lift: 0.008 });
        }
        P.patch('paint', B, side, [[bx0 + bl * 0.24, 1.85], [bx0 + bl * 0.78, 1.85], [bx0 + bl * 0.82, 2.3], [bx0 + bl * 0.28, 2.3]], cab, { n: 2, m: 1, lift: 0.012 });   // the firm's colours
        for (const z of [0.16, 0.62]) {
            P.rod('trim', [bx0 - 0.025, by0 + 0.15, s * z], [bx0 - 0.025, by1 - 0.15, s * z], 0.016, steel, 0.016, 6);
            P.box('trim', bx0 - 0.03, 1.7, s * z, 0.04, 0.05, 0.14, '#5b5f66');
        }
        P.box('trim', bx0 - 0.004, (by0 + by1) / 2, s * (W / 2 - 0.05), 0.014, by1 - by0 - 0.1, 0.09, rail);
        for (const y of [0.56, 0.78]) P.box('trim', (ga + gb) / 2, y, s * (W / 2 - 0.06), gb - ga, 0.08, 0.03, '#80858c');   // side guard
        P.block('trim', -h + 0.04, 0.74, s * (W / 2 - 0.3), 0.06, 0.16, 0.5, SEAL, 0.02);
        P.lamp(1, -h + 0.002, 0.74, s * (W / 2 - 0.36), 0.02, 0.11, 0.32, RED);
        P.lamp(s < 0 ? 2 : 3, -h + 0.002, 0.74, s * (W / 2 - 0.13), 0.02, 0.11, 0.12, AMBER);
        P.box('trim', (bx0 + xf) / 2, 0.84, s * 0.42, xf - bx0, 0.2, 0.09, '#202124');                                      // chassis rails
    }
    P.box('trim', bx0 - 0.004, (by0 + by1) / 2, 0, 0.012, by1 - by0 - 0.12, 0.02, SEAL);
    P.box('trim', -h + 0.06, 0.52, 0, 0.1, 0.13, W * 0.94, '#c8ccd1');                       // underrun bar, striped
    for (let k = -2; k < 2; k++) P.box('trim', -h + 0.005, 0.52, (k + 0.5) * W * 0.22, 0.012, 0.13, W * 0.11, '#c8302c');
    plate(P, -h - 0.005, 0.74, -1);
    P.add('trim', new THREE.CylinderGeometry(0.27, 0.27, 0.85, 16).rotateZ(Math.PI / 2), at(xf - 1.75, 0.66, -W / 2 + 0.42), '#b3b8be');   // fuel tank
    P.block('trim', xf - 1.6, 0.66, W / 2 - 0.4, 0.55, 0.42, 0.4, '#2b2d31', 0.04);
    P.box('trim', xc - 0.07, 1.5, 0, 0.1, 1.3, W * 0.7, '#1e1f22');
    const axles = heavy ? [-h + 1.35, -h + 2.5] : [-h + 1.45], ww = 0.3;
    for (const s of [-1, 1]) {
        P.wheel(xf, s * (W / 2 - 0.19), r, ww, true, 1);
        for (const x of axles) {
            P.wheel(x, s * (W / 2 - 0.19), r, ww, false, 1); P.wheel(x, s * (W / 2 - 0.53), r, ww, false, 1);
            guard(P, x, r, s * (W / 2 - 0.36), 0.68, '#202124', 0.28);
        }
    }
    for (const x of [xf, ...axles]) P.rod('trim', [x, r, -W / 2 + 0.3], [x, r, W / 2 - 0.3], 0.08, '#26282b');
}

/** A city bus: one long shell with a continuous band of glass, kerbside doors and a lit destination blind. */
export function addBus(P, L, W, livery) {
    const h = L / 2, y1 = 3.0, xf = h - 2.35, xr = -h + (L > 9.5 ? 2.75 : 2.1), R = 0.56, cy = 0.49, axles = [xf, xr];
    const B = shellBox(-h, h, 0.3, y1, W, 0.13, {
        rake: 0.13, bow: 0.13, tail: 0.07, lean: 0.035, arches: { xs: axles, R, cy },
        cuts: [archCuts(axles, R, [h - 0.15, h - 0.3, h - 0.45, -h + 0.2, -h + 0.4], h, 1.2, 12), [0.75, 1.2, 1.5, 2.1, 2.55], [-0.8, -0.4, 0, 0.4, 0.8]]
    });
    P.add('paint', B.shell(), I, '#f2f1ec');
    P.add('trim', B.shell(['under']), I, UNDER);
    const g0 = 1.42, g1 = 2.46, doors = [h - 1.0, L > 9.5 ? -0.55 : -0.2], dw = 0.62;
    for (const [s, side] of SIDES) {
        // Livery: the flanks below the windows, round the wheel arches.
        const xs = [];
        for (let x = -h + 0.12; x < h - 0.12; x += 0.4) if (axles.every(a => Math.abs(x - a) > R + 0.1)) xs.push(x);
        for (const a of axles) for (let k = 0; k <= 12; k++) xs.push(a + (R + 0.05) * Math.cos(Math.PI * k / 12) * (k % 12 ? 1 : 1.001));
        xs.push(h - 0.12); xs.sort((p, q) => p - q);
        P.raw('paint', B.sheet(side, xs, [0, 0.25, 0.5, 0.75, 1], (x, t) => [x, lerp(archTop(axles, R + 0.05, cy, x, 0.45), 1.275, t)], 0.005), livery);
        P.patch('trim', B, side, [[-h + 0.3, g0 - 0.03], [h - 0.1, g0 - 0.03], [h - 0.16, g1 + 0.03], [-h + 0.3, g1 + 0.03]], SEAL, { n: 16, m: 3, round: 0.08 });
        // Panes, between slim black posts.
        const n = Math.round((L - 1.4) / 1.5), a = -h + 0.36, b = h - 0.95;
        for (let k = 0; k < n; k++) {
            const x0 = lerp(a, b, k / n) + 0.025, x2 = lerp(a, b, (k + 1) / n) - 0.025;
            P.patch('glass', B, side, [[x0, g0], [x2, g0], [x2, g1], [x0, g1]], '#ffffff', { n: 2, m: 2, lift: 0.011, round: 0.06 });
        }
        if (s < 0) P.patch('glass', B, side, [[b + 0.03, g0 - 0.02], [h - 0.2, g0 - 0.02], [h - 0.24, g1], [b + 0.03, g1]], '#ffffff', { n: 4, m: 2, lift: 0.012, round: 0.06 });
        else for (const d of doors) {
            // Double doors with glass leaves.
            P.patch('trim', B, side, [[d - dw, 0.42], [d + dw, 0.42], [d + dw, 2.5], [d - dw, 2.5]], '#22242a', { n: 5, m: 5, lift: 0.016 });
            for (const q of [-1, 1]) P.patch('glass', B, side, [[d + q * 0.04, 0.58], [d + q * (dw - 0.06), 0.58], [d + q * (dw - 0.06), 2.4], [d + q * 0.04, 2.4]], '#ffffff', { n: 3, m: 5, lift: 0.022, round: 0.04 });
        }
        const bz = (z, y) => [s * z, y], id = s < 0 ? 2 : 3;
        P.patch('trim', B, 'front', [bz(W / 2 - 0.55, 0.64), bz(W / 2 + 0.12, 0.67), bz(W / 2 + 0.12, 0.93), bz(W / 2 - 0.55, 0.88)], SEAL, { round: 0.3, n: 8 });
        P.lens(0, B, 'front', [bz(W / 2 - 0.5, 0.69), bz(W / 2 - 0.1, 0.71), bz(W / 2 - 0.1, 0.88), bz(W / 2 - 0.5, 0.85)], LAMP, { n: 5, round: 0.4 });
        P.lens(id, B, 'front', [bz(W / 2 - 0.06, 0.71), bz(W / 2 + 0.09, 0.72), bz(W / 2 + 0.09, 0.88), bz(W / 2 - 0.06, 0.87)], AMBER, { n: 4 });
        P.lens(1, B, 'back', [bz(W / 2 - 0.3, 0.8), bz(W / 2 - 0.08, 0.8), bz(W / 2 - 0.08, 1.16), bz(W / 2 - 0.3, 1.16)], RED, { n: 3 });
        P.lens(id, B, 'back', [bz(W / 2 - 0.3, 1.2), bz(W / 2 - 0.08, 1.2), bz(W / 2 - 0.08, 1.36), bz(W / 2 - 0.3, 1.36)], AMBER, { n: 3 });
        for (const x of [xr + 1.0, (xf + xr) / 2 + 0.6, xf - 0.9]) P.lens(id, B, side, [[x, 0.5], [x + 0.1, 0.5], [x + 0.1, 0.55], [x, 0.55]], AMBER, { n: 1, m: 1, round: 0 });
        // Mirrors hanging forward like a pair of horns.
        P.tube('trim', [[h - 0.35, y1 - 0.2, s * (W / 2 - 0.14)], [h + 0.12, y1 - 0.12, s * (W / 2 + 0.04)], [h + 0.2, y1 - 0.42, s * (W / 2 + 0.1)]], 0.025, DARK, 8, 6);
        P.block('trim', h + 0.2, 2.28, s * (W / 2 + 0.1), 0.1, 0.46, 0.22, DARK, 0.04);
        P.box('trim', h + 0.147, 2.28, s * (W / 2 + 0.1), 0.008, 0.38, 0.17, MIRROR);
    }
    archLips(P, B, axles, R, cy, 0.045, DARK);
    // Panoramic windscreen under the destination blind; tail window, engine grille.
    pane(P, B, 'front', [[-W / 2 + 0.12, 1.12], [W / 2 - 0.12, 1.12], [W / 2 - 0.14, 2.5], [-W / 2 + 0.14, 2.5]], 0.04, { n: 12, m: 6, round: 0.07 });
    P.patch('trim', B, 'front', [[-W * 0.4, 2.57], [W * 0.4, 2.57], [W * 0.39, 2.85], [-W * 0.39, 2.85]], SEAL, { n: 8, m: 2, round: 0.15 });
    P.lens(0, B, 'front', [[-W * 0.22, 2.65], [W * 0.34, 2.65], [W * 0.34, 2.77], [-W * 0.22, 2.77]], '#ff9d2a', { n: 6, round: 0 });
    P.lens(0, B, 'front', [[-W * 0.35, 2.63], [-W * 0.26, 2.63], [-W * 0.26, 2.79], [-W * 0.35, 2.79]], '#ff9d2a', { n: 2, round: 0 });
    P.patch('paint', B, 'front', [[-W / 2 + 0.12, 0.95], [W / 2 - 0.12, 0.95], [W / 2 - 0.12, 1.07], [-W / 2 + 0.12, 1.07]], livery, { n: 10, m: 1, lift: 0.005 });
    P.patch('trim', B, 'front', [[-W * 0.5, 0.36], [W * 0.5, 0.36], [W * 0.5, 0.58], [-W * 0.5, 0.58]], '#2a2c30', { lift: 0.012, round: 0.2, n: 14 });
    pane(P, B, 'back', [[-W * 0.36, 1.65], [W * 0.36, 1.65], [W * 0.35, 2.45], [-W * 0.35, 2.45]], 0.03, { n: 8, m: 4 });
    P.patch('paint', B, 'back', [[-W * 0.46, 1.42], [W * 0.46, 1.42], [W * 0.46, 1.54], [-W * 0.46, 1.54]], livery, { n: 8, m: 1, lift: 0.005 });
    P.patch('trim', B, 'back', [[-W * 0.28, 0.72], [W * 0.28, 0.72], [W * 0.28, 1.3], [-W * 0.28, 1.3]], '#2a2c30', { round: 0.08, n: 4 });
    for (let y = 0.8; y < 1.26; y += 0.09) P.patch('trim', B, 'back', [[-W * 0.26, y], [W * 0.26, y], [W * 0.26, y + 0.035], [-W * 0.26, y + 0.035]], '#4a4d53', { n: 3, m: 1, lift: 0.014 });
    plate(P, h + 0.015, 0.47, 1); plate(P, -h - 0.012, 0.52, -1);
    // Air-conditioning pod and an escape hatch on the roof.
    P.block('paint', -L * 0.12, y1 + 0.08, 0, L * 0.24, 0.24, W * 0.66, '#e4e3de', 0.07);
    for (const k of [-1, 1]) P.add('trim', new THREE.CylinderGeometry(0.28, 0.28, 0.02, 18), at(-L * 0.12 + k * L * 0.06, y1 + 0.205, 0), '#3a3d42');
    P.block('paint', L * 0.24, y1 + 0.02, 0, 0.7, 0.1, 0.7, '#dcdbd6', 0.03);
    for (const s of [-1, 1]) { P.wheel(xf, s * (W / 2 - 0.18), 0.48, 0.28, true, 1); P.wheel(xr, s * (W / 2 - 0.18), 0.48, 0.28, false, 1); }
}
