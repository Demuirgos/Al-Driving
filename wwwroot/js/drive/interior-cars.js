// The cars' interiors seen from the driver's seat, in car-local coordinates (forward +X, right +Z, up +Y). Pillars,
// headliner and mirrors follow the exterior cabin (cabinGeom in cars.js), so inside and outside line up.
//
// The saloon, hatchback, SUV and pickup share one layout, built in the saloon's frame and moved to each car's windscreen and
// waistline; what tells them apart is set out in STYLE. The mid-engined supercar has a cabin of its own (superInterior).

import { THREE, UP } from './core.js';
import { cabinGeom } from './cars.js';
import { curve, lerp } from './hull.js';
import { Kit, CABIN, V, M4, AZ, turn, cabinMaterial, carSeat, mountWheel, makeNavScreen, makeCluster, makeRearView, mirrorGlass } from './cabin-kit.js';

const AUTO = 0, CLUTCH = 2;

/**
 * What sets each car's interior apart. dash: the shape of the dashboard (top: raised, face: moved forward, wrap: how far its
 * ends curl round to the doors). screen: float (a tablet standing on the dash), wide (a long one), inset (set into the dash
 * between the vents). console: saloon, compact, tall (a high bridge with a rotary selector) or utility (with the 4x4 lever).
 * lift: the seat sits higher above the floor. seatX: the front seats are further forward (the pickup's short cab). rear: seats
 * or an upright bench against the cab's back wall. tilt: the steering wheel's lean from vertical.
 */
const STYLE = {
    // A mid-size saloon: a digital panel in a cowl, a tablet screen on the dash, warm grey and satin.
    0: { dash: { top: 0, face: 0, wrap: 0.07 }, cluster: 'digital', wheel: 'saloon', screen: 'float', console: 'saloon', tilt: 0.535, pal: {} },
    // A small hatchback: hard charcoal plastics, two round dials, a screen set into the dash, a red strip across it, cloth seats.
    1: {
        dash: { top: -0.012, face: 0.03, wrap: 0.05 }, cluster: 'analog', wheel: 'compact', screen: 'inset', console: 'compact', tilt: 0.56, rearX: 0.08,
        pal: { top: '#3c3f43', lip: '#2f3236', mid: '#4b4e52', low: '#55585c', card: '#606367', seat: '#3b3d40', insert: '#5c6470', accent: '#b8202b', liner: '#c9c6bf', pillar: '#b9b5ad' }
    },
    // A family SUV: a high dash with a wood strip, a long screen, a tall console with a rotary selector, brown leather, a glass roof.
    2: {
        dash: { top: 0.035, face: -0.02, wrap: 0.06 }, cluster: 'wide', wheel: 'chunky', screen: 'wide', console: 'tall', tilt: 0.47, lift: 0.05, sunroof: true, rearX: -0.05,
        pal: { top: '#2f3033', lip: '#26272a', mid: '#4a4442', low: '#7a6a5c', card: '#8a7866', seat: '#5a3b2b', insert: '#6f4a36', accent: '#7b5a3c', leather: '#2b2522', carpet: '#2e2b29' }
    },
    // A double-cab pickup: a tall flat dash in hard grey, big knobs, round dials, the transfer-case lever, vinyl seats, a short cab.
    3: {
        dash: { top: 0.04, face: 0, wrap: 0.025 }, cluster: 'analog', wheel: 'chunky', screen: 'inset', console: 'utility', tilt: 0.45, lift: 0.06, seatX: 0.1, rear: 'upright',
        pal: { top: '#3a3c3f', lip: '#2d2f32', mid: '#55585b', low: '#5d6064', card: '#66696d', seat: '#3d3f42', insert: '#55585d', accent: '#45484c', carpet: '#252627', body: '#1b1c1f' },
        mirror: { x: 0.04, y: 0.03, scale: 1.2 }
    }
};

/** The interior of car model `model` (0-3, 14), L x W, with the gearbox chosen (0 automatic, 1 manual, 2 with a clutch). */
export function carInterior(model, L, W, gearbox = AUTO) {
    if (model === 14) return superInterior(L, W, gearbox);
    const st = STYLE[model] ?? STYLE[0], C = { ...CABIN, ...st.pal }, E = cabinGeom(model, L, W);
    // Built in the saloon's frame (windscreen base at 1.125, waistline at 0.98), then moved to this car's.
    const dx = E.x1 - 1.125, dy = E.belt - 0.98;
    const G = { x1: 1.125, r1: E.r1 - dx, r0: E.r0 - dx, x0: E.x0 - dx, belt: 0.98, roof: E.roof - dy, hw: x => E.hw(x + dx) };
    const D = st.dash, lift = st.lift ?? 0, sx = st.seatX ?? 0;
    const zIn = G.hw(0) - 0.07;          // inside face of the doors at the belt
    const zRoof = zIn * 0.8;             // inside of the roof rail (the glass leans in)
    const yRoof = G.roof - 0.05;
    const drv = -Math.min(0.4, 0.44 * zIn);      // driver's centre line
    const eye = [-0.35 + sx, 1.2 + lift, drv];
    const k = new Kit(eye), group = new THREE.Group();

    // ---- dashboard: its section from the windscreen down to the knees, varied across the car
    const centre = z => { const t = Math.min(1, Math.abs(z - 0.02) / 0.24); return 1 - t * t * (3 - 2 * t); };
    const faceX = z => -D.wrap * Math.pow(Math.abs(z) / zIn, 3) - 0.035 * centre(z) + D.face;   // wraps round to the doors, the middle comes forward
    const t = D.top;
    const dashSection = z => {
        const f = faceX(z), c = centre(z);
        return [[G.x1 + 0.03, 0.925 + t * 0.4], [0.88, 0.968 + t], [0.62 + f * 0.6, 0.964 + t], [0.535 + f, 0.925 + t], [0.518 + f, 0.888 + t * 0.8], [0.535 + f, 0.878 + t * 0.8],
            [0.528 + f, 0.846 + t * 0.6], [0.518 + f, 0.84 + t * 0.6], [0.5 + f, 0.715 - 0.02 * c + t * 0.3], [0.468 + f, 0.675 - 0.03 * c + t * 0.2], [0.5 + f, 0.52], [0.64, 0.36]].map(([x, y]) => [x, y, z]);
    };
    const zs = [-zIn - 0.02, -0.7 * zIn, drv - 0.22, drv, drv + 0.22, -0.08, 0.02, 0.12, 0.26, 0.45, 0.7 * zIn, zIn + 0.02].sort((p, q) => p - q);
    k.sweep(zs.map(dashSection), [C.top, C.top, C.top, C.lip, C.dark, C.accent, C.dark, C.mid, C.mid, C.low, C.low]);
    const front = (z, y) => {    // x of the dashboard's face at height y
        const s = dashSection(z);
        for (let i = 3; i + 1 < s.length; i++) if (y <= s[i][1] && y >= s[i + 1][1]) return s[i][0] + (s[i + 1][0] - s[i][0]) * (s[i][1] - y) / (s[i][1] - s[i + 1][1]);
        return 0.5;
    };
    // Slot for the windscreen demister, and the sun sensor.
    k.box(0.98, 0.957 + t, 0, 0.05, 0.006, 1.6 * zIn, C.dark);
    k.round(0.9, 0.97 + t, 0.02, 0.014, 0.012, C.dark, turn(AZ, Math.PI / 2), 8);

    // Binnacle: a cowl arched over the dials, open towards the driver (deeper over the round dials).
    const by = 0.885 + t * 0.8, deep = st.cluster === 'analog' ? 1.12 : 1;
    const arch = (x, r, h) => Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI * (1 - i / 8), cs = Math.cos(a), sn = Math.sin(a);
        return [x, by + h * deep * Math.pow(sn, 0.62), drv + r * Math.sign(cs) * Math.pow(Math.abs(cs), 0.75)];
    });
    k.sweep([arch(0.7, 0.25, 0.09), arch(0.56, 0.235, 0.152), arch(0.415, 0.225, 0.166)], C.top);
    k.sweep([arch(0.415, 0.225, 0.166), arch(0.408, 0.205, 0.148)], C.lip);
    k.sweep([arch(0.408, 0.205, 0.148), arch(0.5, 0.2, 0.14)], C.dark);

    // ---- centre stack: the screen, vents, climate controls and a row of keys
    let nav;
    const vent = (z, y, w, h, round = false) => {
        const x = front(z, y) - 0.004, q = turn(UP, z > 0.3 ? 0.12 : z < -0.3 ? -0.12 : 0);
        if (round) {
            // A round vent: a satin ring, a dark bowl and a cross of vanes.
            k.round(x, y, z, h / 2 + 0.01, 0.016, C.satin, q, 14); k.round(x - 0.004, y, z, h / 2, 0.016, C.dark, q, 14);
            k.box(x - 0.012, y, z, 0.008, 0.004, h * 0.9, C.mid); k.box(x - 0.012, y, z, 0.008, h * 0.9, 0.004, C.mid);
            return;
        }
        k.plate(x, y, z, 0.016, h + 0.016, w + 0.016, 0.008, C.satin, q);
        k.plate(x - 0.002, y, z, 0.018, h, w, 0.005, C.dark, q);
        for (let i = 0; i < 4; i++) k.tilted(x - 0.011, y - h / 2 + h * (i + 0.5) / 4, z, 0.012, 0.0035, w - 0.006, new THREE.Quaternion().copy(q).multiply(turn(AZ, 0.45)), C.mid);
        k.tilted(x - 0.014, y, z, 0.01, h - 0.006, 0.006, q, C.lip);
        k.tilted(x - 0.018, y, z, 0.01, 0.012, 0.014, q, C.satin);
    };
    if (st.screen === 'inset') {
        // A screen set into the dash face, a vent either side of it.
        const sy = 0.885 + t * 0.7, tilt = turn(AZ, -0.12), x = front(0.02, sy) - 0.004;
        k.plate(x, sy, 0.02, 0.02, 0.13, 0.215, 0.01, C.dark, tilt);
        nav = makeNavScreen(0.2, 0.113);
        nav.mesh.position.set(x - 0.0115, sy, 0.02);
        nav.mesh.quaternion.copy(tilt).multiply(turn(UP, -Math.PI / 2));
        vent(-0.052, 0.775 + t * 0.5, 0.11, 0.05); vent(0.092, 0.775 + t * 0.5, 0.11, 0.05);
    } else {
        // A screen standing on the dash: the saloon's tablet, or the SUV's long one under a hood.
        const wide = st.screen === 'wide', w = wide ? 0.34 : 0.262, h = wide ? 0.14 : 0.155;
        const tilt = turn(AZ, -0.16), scr = [0.5 + faceX(0.02) + (wide ? 0.03 : 0), 1.0 + t * (wide ? 0.5 : 1), 0.02];
        k.plate(...scr, 0.02, h, w, 0.012, C.dark, tilt);
        if (wide) k.plate(scr[0] + 0.03, scr[1] + h / 2 + 0.008, 0.02, 0.06, 0.02, w + 0.03, 0.008, C.top, turn(AZ, -1.2));
        nav = makeNavScreen(w - 0.018, h - 0.018);
        nav.mesh.position.set(scr[0] - 0.0115, scr[1] + 0.001, scr[2]);
        nav.mesh.quaternion.copy(tilt).multiply(turn(UP, -Math.PI / 2));
        vent(-0.052, 0.79 + t * 0.6, 0.115, 0.06); vent(0.092, 0.79 + t * 0.6, 0.115, 0.06);
    }
    group.add(nav.mesh);
    vent(zIn - 0.1, 0.785 + t * 0.6, 0.12, 0.07, model === 1); vent(-zIn + 0.1, 0.785 + t * 0.6, 0.12, 0.07, model === 1);
    const inset = st.screen === 'inset', ky = (inset ? 0.705 : 0.712) + t * 0.3, keyX = front(0.02, ky), keyY = ky - (inset ? 0.064 : 0.05);
    if (st.console === 'utility' || model === 1) {
        // Three big round climate dials with white pointers.
        for (const z of [-0.08, 0.02, 0.12]) { k.round(keyX - 0.006, ky, z, 0.034, 0.02, C.dark, null, 14); k.round(keyX - 0.022, ky, z, 0.03, 0.026, model === 3 ? C.lip : C.mid, null, 14); k.box(keyX - 0.036, ky + 0.016, z, 0.003, 0.024, 0.006, '#e8e8e8'); }
    } else for (const z of [-0.075, 0.02, 0.115]) { k.round(keyX - 0.006, ky, z, 0.027, 0.018, C.dark); k.round(keyX - 0.018, ky, z, 0.022, 0.02, C.satin, null, 10, 0.02); k.box(keyX - 0.0295, ky + 0.01, z, 0.003, 0.016, 0.004, C.red); }
    for (let i = 0; i < 6; i++) k.box(front(0.02, keyY) - 0.002, keyY, -0.083 + i * 0.0412, 0.012, 0.016, 0.034, i === 3 ? C.red : C.lip);   // keys, the hazard switch red
    // Glovebox: its gap and catch; a cubby under the keys; light switch beside the wheel; the start button.
    const gz0 = 0.24, gz1 = zIn - 0.14;
    for (const [y, h] of [[0.655 + t * 0.3, 0.005], [0.505, 0.005]]) k.box(front(0.45, y) - 0.002, y, (gz0 + gz1) / 2, 0.008, h, gz1 - gz0, C.dark);
    k.box(front(0.45, 0.63) - 0.006, 0.63, (gz0 + gz1) / 2, 0.014, 0.018, 0.1, C.satin);
    k.box(front(0.02, 0.59) - 0.002, 0.585, 0.02, 0.012, 0.075, 0.2, C.dark);
    k.round(front(-zIn + 0.12, 0.69) - 0.008, 0.69, -zIn + 0.12, 0.022, 0.018, C.dark); k.box(front(-zIn + 0.12, 0.69) - 0.02, 0.69, -zIn + 0.12, 0.012, 0.03, 0.007, C.satin);
    if (gearbox === AUTO || model === 2) { k.round(front(drv + 0.24, 0.74) - 0.006, 0.74 + t * 0.3, drv + 0.24, 0.018, 0.014, C.satin, null, 12); k.round(front(drv + 0.24, 0.74) - 0.014, 0.74 + t * 0.3, drv + 0.24, 0.014, 0.01, C.red, null, 12); }
    if (model === 3) {
        // A grab handle on the passenger's side of the dash, and the 4x4 switch.
        k.tube([[0.56, 0.86 + t, 0.32], [0.5, 0.9 + t, 0.42], [0.5, 0.9 + t, 0.6], [0.56, 0.86 + t, 0.7]], 0.014, C.lip, 12, 6);
        k.round(keyX - 0.008, ky - 0.1, 0.2, 0.026, 0.02, C.dark, null, 12);
    }

    // ---- console between the seats, gear lever or selector, handbrake, armrest
    const lever = (x, y, z) => {
        if (gearbox === AUTO) {
            // An automatic's selector: a chunky grip with its button, over a gate marked P R N D.
            k.box(x, y + 0.002, z, 0.15, 0.006, 0.07, C.dark);
            for (let i = 0; i < 4; i++) k.box(x + 0.05 - i * 0.033, y + 0.006, z + 0.045, 0.012, 0.002, 0.012, i === 3 ? '#f2f2f2' : '#9aa0a6');
            k.rod([x - 0.02, y, z], [x - 0.03, y + 0.09, z], 0.012, C.satin);
            k.block([0, 0.02, 0.085, 0.1].map((px, i) => ({ x: px, yb: -0.03, yt: 0.03, hw: [0.022, 0.03, 0.03, 0.022][i] })), C.leather, z, turn(AZ, Math.PI / 2 - 0.1), x - 0.03, y + 0.08);
            k.box(x - 0.015, y + 0.15, z, 0.016, 0.01, 0.022, C.satin);
        } else {
            k.add(new THREE.CylinderGeometry(0.014, 0.062, 0.1, 4).rotateY(Math.PI / 4), M4(x, y + 0.049, z), C.leather);
            k.bar([x, y + 0.074, z], [x - 0.02, y + 0.169, z], 0.014, C.satin);
            k.add(new THREE.CylinderGeometry(0.024, 0.017, 0.058, 8), M4(x - 0.024, y + 0.196, z, turn(AZ, 0.2)), C.leather);
            k.add(new THREE.CylinderGeometry(0.019, 0.024, 0.01, 8), M4(x - 0.031, y + 0.23, z, turn(AZ, 0.2)), C.satin);
        }
    };
    const handbrake = (x, y, z) => { k.bar([x, y, z], [x - 0.22, y + 0.065, z], 0.026, C.leather, 0.03); k.box(x + 0.008, y, z, 0.016, 0.018, 0.018, C.satin); };
    const cup = (x, y, z) => { k.add(new THREE.CylinderGeometry(0.041, 0.041, 0.012, 10), M4(x, y, z), C.satin); k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.014, 10), M4(x, y + 0.001, z), C.dark); };
    if (st.console === 'tall') {
        // A high bridge from the dash to the armrest, a rotary selector (or lever), the drive-mode dial and the parking-brake switch.
        const yc = 0.69 + lift;
        k.sweep([[0.56, yc - 0.05], [0.42, yc], [0.08, yc], [-0.3, yc + 0.01], [-0.38, yc + 0.02]].map(([x, y]) => [[x, 0.33, -0.12], [x, y - 0.04, -0.11], [x, y, -0.09], [x, y, 0.13], [x, y - 0.04, 0.15], [x, 0.33, 0.16]]), [C.low, C.accent, C.lip, C.accent, C.low]);
        k.block([0.5, 0.52, 0.7, 0.72].map((x, i) => ({ x, yb: 0.52 + t * 0.4, yt: [0.6, 0.66, 0.66, 0.6][i] + t * 0.4, hw: 0.12 })), C.lip, 0.02);
        if (gearbox === AUTO) { k.add(new THREE.CylinderGeometry(0.036, 0.04, 0.035, 18), M4(0.2, yc + 0.018, 0.02), C.satin); k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 18), M4(0.2, yc + 0.037, 0.02), C.dark); }
        else lever(0.2, yc, 0.02);
        k.add(new THREE.CylinderGeometry(0.026, 0.028, 0.02, 14), M4(0.31, yc + 0.01, 0.02), C.dark);
        k.box(0.08, yc + 0.006, -0.06, 0.03, 0.01, 0.024, C.dark); k.box(0.08, yc + 0.012, -0.06, 0.012, 0.004, 0.012, C.red);
        cup(0.0, yc + 0.002, 0.07); cup(-0.09, yc + 0.002, 0.07);
        k.block([-0.72, -0.69, -0.36, -0.33].map((x, i) => ({ x, yb: yc, yt: [0.08, 0.11, 0.11, 0.085][i] + yc, hw: 0.12 })), C.leather, 0.02);
    } else if (st.console === 'utility') {
        // A broad flat console: the gear lever, the transfer-case lever beside it, deep cup holders and a lidded bin.
        k.sweep([[0.56, 0.62], [0.34, 0.6], [0.08, 0.59], [-0.3, 0.6], [-0.38, 0.62]].map(([x, y]) => [[x, 0.33, -0.11], [x, y - 0.03, -0.102], [x, y, -0.085], [x, y, 0.125], [x, y - 0.03, 0.142], [x, 0.33, 0.15]]), [C.low, C.lip, C.mid, C.lip, C.low]);
        lever(0.24, 0.6, 0.0);
        k.box(0.12, 0.6, 0.07, 0.08, 0.005, 0.03, C.dark);
        k.rod([0.12, 0.6, 0.07], [0.105, 0.69, 0.07], 0.009, C.satin); k.ball([0.1, 0.705, 0.07], 0.02, C.dark);
        cup(-0.02, 0.592, -0.02); cup(-0.02, 0.592, 0.065);
        if (gearbox !== AUTO) handbrake(-0.1, 0.615, -0.04); else k.box(0.04, 0.6, -0.06, 0.03, 0.01, 0.024, C.dark);
        k.block([-0.72, -0.69, -0.36, -0.33].map((x, i) => ({ x, yb: 0.6, yt: [0.69, 0.72, 0.72, 0.695][i], hw: 0.115 })), C.leather, 0.02);
    } else {
        const compact = st.console === 'compact', hw = compact ? 0.085 : 0.11, yc = compact ? 0.565 : 0.585;
        k.sweep([[0.56, yc + 0.015], [0.34, yc], [0.08, yc - 0.01], [-0.28, yc], [-0.36, yc + 0.015]].map(([x, y]) => [[x, 0.33, 0.02 - hw - 0.01], [x, y - 0.03, 0.02 - hw], [x, y, 0.02 - hw + 0.02], [x, y, 0.02 + hw - 0.02], [x, y - 0.03, 0.02 + hw], [x, 0.33, 0.02 + hw + 0.01]]), [C.low, C.satin, C.lip, C.satin, C.low]);
        k.box(0.2, yc + 0.001, 0.02, 0.17, 0.008, 0.13, C.dark);
        lever(0.2, yc + 0.001, 0.02);
        cup(0.03, yc - 0.005, compact ? 0.02 : 0.055); if (!compact) cup(-0.065, yc - 0.005, 0.055);
        if (gearbox !== AUTO || compact) handbrake(0.02, yc + 0.015, compact ? -0.02 : -0.04);
        else { k.box(0.04, yc + 0.006, -0.05, 0.03, 0.01, 0.024, C.dark); k.box(0.04, yc + 0.012, -0.05, 0.012, 0.004, 0.012, C.red); }
        if (!compact) k.block([-0.72, -0.69, -0.36, -0.33].map((x, i) => ({ x, yb: 0.58, yt: [0.66, 0.69, 0.69, 0.665][i], hw: 0.105 })), C.leather, 0.02);
    }

    // ---- floor, pedals (a clutch only with the clutch gearbox), seats
    k.box(-0.3, 0.32, 0, 2.5, 0.02, 2 * zIn, C.carpet);
    k.skin([0.6, 0.33, -zIn], [0.6, 0.33, zIn], [1.0, 0.62, zIn], [1.0, 0.62, -zIn], C.carpet);
    const pedals = gearbox === CLUTCH ? [[-0.12, 0.05, 0.05], [0.0, 0.06, 0.05], [0.12, 0.04, 0.12]] : [[-0.04, 0.1, 0.055], [0.12, 0.04, 0.12]];
    for (const [dz, w, h] of pedals) { k.bar([0.8, 0.62, drv + dz], [0.7, 0.45, drv + dz], 0.012, C.satin); k.plate(0.69, 0.44, drv + dz, 0.012, h, w, 0.008, C.dark, turn(AZ, -0.5)); }
    k.plate(0.66, 0.4, drv - 0.24, 0.012, 0.11, 0.07, 0.01, C.lip, turn(AZ, -0.7));                   // foot rest
    const seatOpts = { cushion: C.insert, bolster: C.seat, post: C.satin, x: sx, y: lift };
    carSeat(k, -drv, seatOpts);                                                                     // the driver's own is behind the camera
    if (st.rear === 'upright') {
        // The pickup's rear bench, upright against the back of the cab, and the wall's small window frame.
        const wall = G.x0 - 0.06, rx = wall + 0.68, wy = G.roof - 0.1;
        for (const z of [-0.45, 0, 0.45]) carSeat(k, z * zIn / 0.76, { ...seatOpts, x: rx, y: 0.02, lean: 0.1, back: 0.55, width: z ? 0.2 : 0.17, head: !!z });
        k.box(wall - 0.02, 0.66, 0, 0.04, 0.66, 2 * zIn, C.card);
        k.frame([[wall - 0.01, G.belt + 0.08, -zRoof + 0.06], [wall - 0.01, G.belt + 0.08, zRoof - 0.06], [wall - 0.01, wy, zRoof - 0.08], [wall - 0.01, wy, -zRoof + 0.08]], 0.05, C.pillar);
    } else {
        const rx = st.rearX ?? 0;
        for (const z of [-0.45, 0, 0.45]) {
            k.block([-1.4, -1.35, -0.98, -0.92].map((x, i) => ({ x: x + rx, yb: 0.36, yt: [0.5, 0.55, 0.57, 0.52][i], hw: z ? 0.235 : 0.2 })), z ? C.insert : C.seat, z * zIn / 0.76);
            k.block([0, 0.05, 0.5, 0.58].map((x, i) => ({ x, yb: -0.07, yt: 0.06, hw: [0.23, 0.24, 0.23, 0.2][i] * (z ? 1 : 0.85) })), z ? C.insert : C.seat, z * zIn / 0.76, turn(AZ, Math.PI / 2 + 0.3), -1.36 + rx, 0.52);
        }
        const xs = Math.min(-1.45, G.x0 + 0.1);
        k.box((xs + G.x0 - 0.3) / 2, G.belt - 0.02, 0, xs - G.x0 + 0.3, 0.02, 2 * zIn - 0.1, C.top);   // parcel shelf
    }

    // ---- doors: sill, upper card, insert, armrest with its switches, lower card with speaker and pocket
    for (const s of [-1, 1]) {
        const section = (x, r) => [[0.0, G.belt + 0.005], [0.055, G.belt], [0.072, G.belt - 0.035], [0.05, 0.865], [0.046, 0.858], [0.042, 0.79], [0.042 + 0.07 * r, 0.775], [0.045 + 0.07 * r, 0.735], [0.046, 0.705], [0.052, 0.47], [0.02, 0.34]]
            .map(([o, y]) => [x, y, s * (zIn + 0.03 - o)]);
        k.sweep([section(-1.35, 0), section(-0.62, 0), section(-0.54, 0.9), section(-0.1, 1), section(0.2, 1), section(0.32, 0.35), section(0.42, 0), section(0.72, 0), section(1.02, 0)],
            [C.top, C.top, model === 1 ? C.accent : C.mid, C.satin, C.card, C.lip, C.lip, C.low, C.low, C.carpet]);
        const z = s * (zIn - 0.02);
        k.plate(0.3, 0.9, z + s * 0.002, 0.1, 0.05, 0.012, 0.004, C.dark); k.box(0.29, 0.9, z - s * 0.01, 0.075, 0.018, 0.012, C.satin);       // catch
        k.box(0.1, 0.781, s * (zIn - 0.045), 0.17, 0.006, 0.055, C.dark);                                                                      // window switches
        for (let i = 0; i < (s < 0 ? 4 : 1); i++) k.box(0.145 - (i >> 1) * 0.055, 0.788, s * (zIn - 0.058 + (i & 1) * 0.026), 0.03, 0.01, 0.018, C.mid);
        k.add(new THREE.CylinderGeometry(0.082, 0.082, 0.012, 12).rotateX(Math.PI / 2), M4(0.58, 0.56, z - s * 0.004), C.satin);
        k.add(new THREE.CylinderGeometry(0.073, 0.073, 0.016, 12).rotateX(Math.PI / 2), M4(0.58, 0.56, z - s * 0.005), C.dark);
        k.block([-0.3, -0.27, 0.36, 0.4].map(x => ({ x, yb: 0.37, yt: 0.47, hw: 0.035 })), C.mid, s * (zIn - 0.04));                              // pocket
        // Small triangle of trim at the foot of the windscreen pillar, behind the mirror.
        k.skin([G.x1 - 0.02, G.belt, z], [G.x1 - 0.3, G.belt, z], [G.x1 - 0.3, G.belt + 0.015, z], [G.x1 - 0.2, G.belt + 0.11, s * (zIn - 0.055)], C.lip);
    }

    // ---- pillars, headliner, visors, dome light, grab handles
    const xb = (G.r0 + G.r1) / 2 - 0.08;
    for (const s of [-1, 1]) {
        k.bar([G.x1 - 0.02, G.belt - 0.01, s * (zIn - 0.02)], [G.r1 - 0.02, yRoof, s * (zRoof - 0.01)], 0.062, C.pillar, 0.05);           // A
        k.bar([xb, G.belt, s * zIn], [xb - 0.03, yRoof, s * zRoof], 0.12, C.pillar, 0.045);                                               // B
        k.bar([xb + 0.01, G.belt + 0.1, s * (zIn - 0.06)], [xb, yRoof - 0.12, s * zRoof], 0.045, C.dark, 0.008);                           // belt
        k.bar([G.x0 + 0.04, G.belt, s * zIn], [G.r0, yRoof, s * zRoof], model === 1 || model === 2 ? 0.22 : 0.17, C.pillar, 0.05);         // C (D on a hatch)
        k.bar([G.r1 + 0.01, yRoof - 0.012, s * (zRoof - 0.01)], [G.r0 - 0.02, yRoof - 0.012, s * (zRoof - 0.01)], 0.045, C.pillar, 0.05);  // roof rail
        // Visor folded up under the header, its mirror flap; a handle over the door.
        k.plate(G.r1 - 0.115, yRoof - 0.034, s * 0.33, 0.17, 0.016, 0.4, 0.004, C.pillar, turn(AZ, 0.1));
        k.box(G.r1 - 0.12, yRoof - 0.045, s * 0.33, 0.07, 0.004, 0.16, C.card);
        for (const e of [0.12, 0.3]) k.box(xb + e, yRoof - 0.045, s * (zRoof - 0.045), 0.022, 0.035, 0.022, C.pillar);
        k.bar([xb + 0.11, yRoof - 0.064, s * (zRoof - 0.05)], [xb + 0.31, yRoof - 0.064, s * (zRoof - 0.05)], 0.016, C.card, 0.02);
        if (model === 3 && s > 0) k.tube([[G.x1 - 0.15, G.belt + 0.12, zIn - 0.06], [G.x1 - 0.35, G.belt + 0.4, zIn - 0.1], [G.x1 - 0.5, G.belt + 0.55, zIn - 0.13]], 0.014, C.lip, 10, 6);   // A-pillar grab handle
    }
    const roofLine = x => [-1, -0.6, -0.3, 0.3, 0.6, 1].map(u => [x, yRoof + 0.028 - 0.04 * u * u, u * zRoof]);
    // Headliner; the SUV's glass roof is a dark panel in the middle of it.
    const tint = st.sunroof ? '#1c2328' : C.liner;
    k.sweep([G.r0 - 0.05, G.r0 + 0.35].map(roofLine), C.liner);
    k.sweep([G.r0 + 0.35, G.r1 - 0.3].map(roofLine), [C.liner, tint, tint, tint, C.liner]);
    k.sweep([G.r1 - 0.3, G.r1 + 0.03].map(roofLine), C.liner);
    k.bar([G.r1 - 0.005, yRoof - 0.012, -zRoof], [G.r1 - 0.005, yRoof - 0.012, zRoof], 0.05, C.liner, 0.07);
    k.plate(G.r1 - 0.12, yRoof + 0.008, 0, 0.14, 0.02, 0.13, 0.004, C.card); k.box(G.r1 - 0.12, yRoof - 0.004, 0, 0.06, 0.006, 0.09, '#f2ead8');

    // ---- mirrors
    const wsX = y => G.x1 + (G.r1 - G.x1) * (y - G.belt) / (G.roof - G.belt);   // windscreen inner face at height y
    const my = Math.min(1.27, yRoof - 0.13), mx = wsX(my + 0.06) - 0.09;
    const mDir = V(-0.9, -0.1, -0.42).normalize();                              // faces the driver
    const mQ = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), mDir);
    k.plate(wsX(my + 0.1) - 0.025, my + 0.095, 0.02, 0.02, 0.06, 0.07, 0.015, C.dark, turn(AZ, 0.75));
    k.bar([wsX(my + 0.09) - 0.02, my + 0.085, 0.02], [mx + 0.012, my + 0.015, 0.02], 0.018, C.dark);
    k.plate(mx, my, 0.02, 0.034, 0.074, 0.245, 0.02, C.dark, mQ);
    // Door mirrors, where the exterior ones are (that part of the body is hidden from the seat).
    const mo = st.mirror ?? { x: 0, y: 0, scale: 1 }, ms = mo.scale, mxD = G.x1 - 0.12 + mo.x, myD = G.belt + 0.07 + mo.y;
    for (const s of [-1, 1]) {
        const back = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), V(-0.96, 0, -s * 0.28).normalize()), zm = s * (G.hw(G.x1) + 0.09 + (ms - 1) * 0.1);
        k.plate(mxD - 0.05 * ms, myD, zm + s * 0.01, 0.05, 0.135 * ms, 0.19 * ms, 0.03, C.body, back);
        k.plate(mxD, myD, zm, 0.07, 0.105 * ms, 0.15 * ms, 0.035, C.body, back);
        k.box(mxD, G.belt + 0.012, s * (G.hw(G.x1) + 0.02), 0.08, 0.035, 0.1, C.dark);
    }

    const mat = cabinMaterial();
    group.add(new THREE.Mesh(k.build(), mat));
    const wheel = mountWheel(group, mat, st.wheel, C, [0.24 + sx * 0.8, 0.95 + lift * 0.6, drv], st.tilt, 4.33);
    // Instrument cluster behind the wheel: a canvas redrawn when the speed changes.
    const cluster = makeCluster(0.36, 0.135, st.cluster);
    cluster.mesh.position.set(0.462, by + 0.07, drv);
    cluster.mesh.quaternion.copy(wheel.mount.quaternion);
    group.add(cluster.mesh);

    // Mirrors show a live rear view (rendered to a texture, flipped like a real mirror).
    const rear = makeRearView(), glass = [];
    const inner = rear.mirror(0.222, 0.053);
    inner.position.set(mx, my, 0.02).addScaledVector(mDir, 0.0182);
    inner.quaternion.copy(mQ).multiply(turn(UP, -Math.PI / 2));
    glass.push(inner);
    for (const s of [-1, 1]) glass.push(mirrorGlass(rear, 0.158 * ms, 0.104 * ms, [mxD - 0.0775, myD, s * (G.hw(G.x1) + 0.092 + (ms - 1) * 0.1)], s * 0.28));
    group.add(...glass);

    group.visible = false;
    group.position.set(dx, dy, 0);
    return {
        group, cluster, nav, rt: rear.rt, glass, rearCam: rear.cam,
        eye: [dx + eye[0], dy + eye[1], drv], rearEye: [dx - 0.6, dy + 1.32 + lift * 0.5, 0], steer: wheel.steer
    };
}

// ---------------------------------------------------------------- the supercar

/**
 * A mid-engined supercar's cabin: you sit low in a carbon tub between high, broad sills; a thin dashboard floats over your
 * knees, the instruments ride on the steering column, a slim spine runs down the middle carrying the mode dials and the
 * D N R buttons, and behind the bucket seats a bulkhead with a window shows the engine. Alcantara, carbon and orange stitching.
 */
function superInterior(L, W, gearbox) {
    const E = cabinGeom(14, L, W);
    const C = {
        ...CABIN, top: '#232427', lip: '#17181a', mid: '#2b2c2f', low: '#1e1f22', card: '#2c2d30', liner: '#29292c', pillar: '#29292c', seat: '#1c1d1f', insert: '#2f3034',
        carpet: '#1b1c1d', leather: '#202124', alcantara: '#2a2b2e', carbon: '#131416', satin: '#8e9297', accent: '#f57a1f', body: '#f57a1f', dark: '#101112'
    };
    const zIn = E.hw(0) * 0.86 - 0.09;          // inside face of the door at the waist
    const zRoof = W * 0.27 - 0.04, yRoof = E.roof - 0.045, floor = 0.17, drv = -0.37;
    const eye = [-0.6, 1.02, drv];
    const k = new Kit(eye), group = new THREE.Group();
    const yWs = curve(E.top, E.x1);                                                  // the windscreen's base
    const wsX = y => E.x1 + (E.r1 - E.x1) * (y - yWs) / (E.roof - yWs);

    // ---- the tub: floor, front bulkhead, and the broad carbon sills with the doors' trim over them
    k.box(-0.05, floor, 0, 1.9, 0.02, 2 * zIn, C.carpet);
    k.skin([0.72, floor, -zIn], [0.72, floor, zIn], [1.1, 0.55, zIn], [1.1, 0.55, -zIn], C.carpet);
    for (const s of [-1, 1]) {
        const z = s * (zIn - 0.07);
        k.block([-0.95, -0.9, 0.75, 0.82].map((x, i) => ({ x, yb: floor, yt: [0.38, 0.43, 0.43, 0.4][i], hw: 0.095 })), C.carbon, z);
        k.box(-0.06, 0.432, z, 1.6, 0.006, 0.17, C.alcantara);
        // The dihedral door's inner skin: carbon below, alcantara over the armrest, an orange stitch line, a pull strap.
        const section = (x, r) => [[0.0, E.belt + 0.01], [0.04, E.belt - 0.01], [0.05, 0.74], [0.05 + 0.05 * r, 0.64], [0.05 + 0.05 * r, 0.6], [0.05, 0.56], [0.04, 0.45]]
            .map(([o, y]) => [x, y, s * (zIn + 0.03 - o)]);
        k.sweep([section(-0.9, 0), section(-0.7, 0.4), section(-0.3, 1), section(0.25, 1), section(0.5, 0.3), section(0.8, 0)], [C.alcantara, C.carbon, C.alcantara, C.alcantara, C.carbon, C.carbon]);
        k.box(-0.2, 0.735, s * (zIn - 0.022), 0.9, 0.004, 0.004, C.accent);
        k.bar([0.05, 0.7, s * (zIn - 0.03)], [-0.25, 0.72, s * (zIn - 0.03)], 0.025, C.leather, 0.01);
        k.box(0.15, 0.7, s * (zIn - 0.025), 0.04, 0.02, 0.012, C.satin);                     // the door's release
    }

    // ---- dashboard: thin, low and wrapped round, alcantara on top so nothing shines in the screen
    const dash = z => {
        const w = 0.05 * (Math.abs(z) / zIn) ** 2;
        return [[0.98, yWs + 0.005], [0.75, 0.772], [0.5, 0.79], [0.41, 0.782], [0.375, 0.755], [0.385, 0.71], [0.42, 0.62], [0.48, 0.52], [0.7, 0.32]].map(([x, y], i) => [i ? x - w : x, y, z]);
    };
    const zs = [-zIn - 0.02, -0.55, drv - 0.2, drv, drv + 0.2, -0.06, 0.06, 0.2, 0.45, zIn + 0.02].sort((p, q) => p - q);
    k.sweep(zs.map(dash), [C.alcantara, C.alcantara, C.alcantara, C.carbon, C.carbon, C.lip, C.low, C.low]);
    k.box(0.41, 0.787, 0, 0.004, 0.004, 2 * zIn - 0.2, C.accent);                           // stitching along the dash's edge
    for (const s of [-1, 1]) {
        // Round vents at the ends, turned towards the cabin.
        const z = s * (zIn - 0.13), q = turn(UP, -s * 0.2);
        k.round(0.38, 0.73, z, 0.042, 0.03, C.satin, q, 16); k.round(0.37, 0.73, z, 0.034, 0.03, C.dark, q, 16);
        k.box(0.355, 0.73, z, 0.006, 0.006, 0.06, C.mid); k.box(0.355, 0.73, z, 0.006, 0.06, 0.006, C.mid);
    }

    // ---- the floating centre: a screen on a stalk, and a slim carbon spine down to the seats
    const tilt = turn(AZ, -0.32), scr = [0.4, 0.875, 0.0];
    k.rod([0.43, 0.76, 0], [0.41, 0.85, 0], 0.012, C.carbon);
    k.plate(...scr, 0.018, 0.128, 0.205, 0.008, C.dark, tilt);
    const nav = makeNavScreen(0.19, 0.107);
    nav.mesh.position.set(scr[0] - 0.0105, scr[1] + 0.003, scr[2]);
    nav.mesh.quaternion.copy(tilt).multiply(turn(UP, -Math.PI / 2));
    group.add(nav.mesh);
    for (const z of [-0.14, 0.14]) { k.plate(0.38, 0.785, z, 0.014, 0.03, 0.1, 0.006, C.satin); k.plate(0.372, 0.785, z, 0.016, 0.022, 0.092, 0.004, C.dark); }   // slim vents
    const spine = [[0.42, 0.66], [0.3, 0.6], [0.1, 0.52], [-0.15, 0.45], [-0.4, 0.42]];
    k.sweep(spine.map(([x, y]) => [[x, y - 0.04, -0.09], [x, y, -0.085], [x, y + 0.004, 0], [x, y, 0.085], [x, y - 0.04, 0.09]]), [C.carbon, C.carbon, C.carbon, C.carbon]);
    const on = (x, dz = 0) => { const i = spine.findIndex(p => p[0] < x), a = spine[i - 1], b = spine[i]; return a[1] + (b[1] - a[1]) * (a[0] - x) / (a[0] - b[0]) + 0.006 + dz; };
    // The two mode dials (handling and powertrain) with an orange ring, the start button between them.
    for (const z of [-0.045, 0.045]) {
        k.add(new THREE.CylinderGeometry(0.024, 0.026, 0.024, 16), M4(0.33, on(0.33) + 0.012, z, turn(AZ, 0.4)), C.satin);
        k.add(new THREE.CylinderGeometry(0.027, 0.027, 0.004, 16), M4(0.33, on(0.33) + 0.002, z, turn(AZ, 0.4)), C.accent);
    }
    k.add(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 12), M4(0.33, on(0.33) + 0.006, 0, turn(AZ, 0.4)), C.red);
    // D, N and R in a row of buttons, the parking brake and the launch switch behind them.
    for (let i = 0; i < 3; i++) k.tilted(0.18, on(0.18) + 0.006, -0.05 + i * 0.05, 0.035, 0.012, 0.034, turn(AZ, 0.35), i === 1 ? C.mid : C.lip);
    k.tilted(0.05, on(0.05) + 0.006, -0.04, 0.03, 0.01, 0.024, turn(AZ, 0.3), C.dark);
    k.tilted(0.05, on(0.05) + 0.006, 0.04, 0.03, 0.01, 0.024, turn(AZ, 0.3), C.dark);
    k.box(-0.32, 0.45, 0, 0.12, 0.012, 0.12, C.dark);                                        // a phone tray under the armrest
    if (gearbox !== AUTO) k.tilted(0.18, on(0.18) + 0.016, 0.0, 0.006, 0.004, 0.14, turn(AZ, 0.35), C.accent);   // manual mode lit

    // ---- pedals (floor-hinged aluminium), a foot rest, and the passenger's bucket seat
    const pedals = gearbox === CLUTCH ? [[-0.12, 0.05, 0.06], [0.0, 0.07, 0.07], [0.12, 0.05, 0.14]] : [[-0.03, 0.11, 0.07], [0.12, 0.05, 0.14]];
    for (const [dz, w, h] of pedals) { k.bar([0.78, floor + 0.02, drv + dz], [0.84, floor + 0.1, drv + dz], 0.014, C.satin); k.plate(0.82, floor + 0.12, drv + dz, 0.012, h, w, 0.01, '#b9bdc2', turn(AZ, -0.95)); }
    k.plate(0.8, floor + 0.1, drv - 0.24, 0.012, 0.14, 0.08, 0.01, '#9ea3a8', turn(AZ, -1.0));
    carSeat(k, -drv, { x: 0.04, y: -0.16, lean: 0.35, back: 0.62, width: 0.165, bucket: 1, head: 'integral', cushion: C.insert, bolster: C.seat });
    // An orange stripe up the middle of its back.
    const sd = [-Math.sin(0.35), Math.cos(0.35)], sf = [Math.cos(0.35), Math.sin(0.35)], sb = [-0.6 + sf[0] * 0.064, 0.34 + sf[1] * 0.064];
    k.bar([sb[0] + sd[0] * 0.1, sb[1] + sd[1] * 0.1, -drv], [sb[0] + sd[0] * 0.6, sb[1] + sd[1] * 0.6, -drv], 0.004, C.accent, 0.03);

    // ---- the bulkhead behind the seats, its window, and the engine behind it
    const xb = E.back, yb = lerp(E.roof, curve(E.top, E.x0), (E.r0 - xb) / (E.r0 - E.x0)) - 0.06;
    k.box(xb - 0.015, (floor + E.belt) / 2 + 0.03, 0, 0.03, E.belt - floor + 0.06, 2 * zIn, C.carbon);
    k.frame([[xb - 0.01, E.belt + 0.06, -zRoof], [xb - 0.01, E.belt + 0.06, zRoof], [xb - 0.01, yb, zRoof - 0.08], [xb - 0.01, yb, -zRoof + 0.08]], 0.06, C.alcantara);
    k.box(xb - 0.01, (E.belt + yb) / 2 + 0.03, 0, 0.03, yb - E.belt + 0.05, 0.08, C.alcantara);   // the split down the middle of the window
    k.box(-1.45, 0.42, 0, 0.95, 0.02, 1.3, '#0e0e0f');                                     // engine bay floor
    for (const s of [-1, 1]) {
        k.block([-1.55, -1.5, -1.15, -1.1].map(x => ({ x, yb: 0.45, yt: 0.66, hw: 0.11 })), '#2a2b2e', s * 0.2);   // cylinder banks
        k.block([-1.52, -1.48, -1.17, -1.13].map(x => ({ x, yb: 0.66, yt: 0.72, hw: 0.09 })), C.carbon, s * 0.22);                 // cam covers
    }
    k.block([-1.5, -1.45, -1.2, -1.15].map(x => ({ x, yb: 0.6, yt: 0.78, hw: 0.12 })), C.carbon, 0);                               // the plenum between them
    k.box(-1.33, 0.785, 0, 0.18, 0.006, 0.05, C.accent);

    // ---- pillars, roof, visors, mirrors
    for (const s of [-1, 1]) {
        k.bar([E.x1 - 0.04, yWs + 0.03, s * (zIn - 0.02)], [E.r1 + 0.02, yRoof, s * (zRoof - 0.01)], 0.05, C.alcantara, 0.045);    // A
        k.bar([E.r1 + 0.02, yRoof - 0.01, s * zRoof], [E.r0, yRoof - 0.01, s * zRoof], 0.045, C.alcantara, 0.05);                  // the door's top rail in the roof
        k.bar([E.r0, yRoof - 0.01, s * zRoof], [xb, yb, s * (zRoof - 0.02)], 0.06, C.alcantara, 0.05);
        k.plate(E.r1 - 0.09, yRoof - 0.03, s * 0.24, 0.15, 0.012, 0.3, 0.004, C.carbon, turn(AZ, 0.25));                         // visor
    }
    const roofLine = x => [-1, -0.5, 0, 0.5, 1].map(u => [x, yRoof + 0.02 - 0.03 * u * u, u * zRoof]);
    k.sweep([E.r0 - 0.02, (E.r0 + E.r1) / 2, E.r1 + 0.03].map(roofLine), C.liner);
    k.sweep([[xb, yb + 0.02], [E.r0 - 0.02, yRoof + 0.02]].map(([x, y]) => [-1, -0.5, 0, 0.5, 1].map(u => [x, y - 0.03 * u * u, u * (zRoof - 0.02)])), C.liner);
    const my = 1.1, mx = wsX(my + 0.04) - 0.05;
    const mDir = V(-0.92, -0.12, -0.38).normalize(), mQ = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), mDir);
    k.bar([wsX(my + 0.07) - 0.01, my + 0.07, 0.02], [mx + 0.01, my + 0.01, 0.02], 0.016, C.carbon);
    k.plate(mx, my, 0.02, 0.026, 0.06, 0.22, 0.02, C.carbon, mQ);
    const mxD = 0.72, myD = 0.86;
    for (const s of [-1, 1]) {
        const back = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), V(-0.96, 0, -s * 0.28).normalize()), zm = s * (E.hw(mxD) + 0.06);
        k.plate(mxD + 0.03, myD, zm, 0.08, 0.09, 0.16, 0.035, C.body, back);
        k.bar([mxD + 0.02, myD - 0.04, zm - s * 0.04], [mxD + 0.06, myD - 0.07, s * (E.hw(mxD) - 0.02)], 0.02, C.carbon);
    }

    const mat = cabinMaterial();
    group.add(new THREE.Mesh(k.build(), mat));
    const wt = 0.42, wp = [-0.1, 0.76, drv];
    const wheel = mountWheel(group, mat, 'sport', C, wp, wt, 4.4, { length: 0.3, r: 0.045, stalk: 0.09 });
    // The instruments ride on the column under a carbon hood, seen through the top of the wheel.
    const n = V(-Math.cos(wt), Math.sin(wt), 0), up = V(Math.sin(wt), Math.cos(wt), 0);
    const cp = V(...wp).addScaledVector(up, 0.095).addScaledVector(n, -0.16);
    const cluster = makeCluster(0.25, 0.094, 'super');
    cluster.mesh.position.copy(cp);
    cluster.mesh.quaternion.copy(wheel.mount.quaternion);
    const hood = new Kit(eye), frame = M4(cp.x, cp.y, cp.z, wheel.mount.quaternion).multiply(M4(0, -0.08, 0.04));
    hood.add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 16, 1, true, Math.PI - 0.75, 1.5).rotateX(Math.PI / 2), frame, C.carbon);
    group.add(cluster.mesh, new THREE.Mesh(hood.build(), new THREE.MeshStandardMaterial({ color: C.carbon, roughness: 0.6, side: THREE.DoubleSide })));

    const rear = makeRearView(), glass = [];
    const inner = rear.mirror(0.2, 0.045);
    inner.position.set(mx, my, 0.02).addScaledVector(mDir, 0.0142);
    inner.quaternion.copy(mQ).multiply(turn(UP, -Math.PI / 2));
    glass.push(inner);
    for (const s of [-1, 1]) glass.push(mirrorGlass(rear, 0.14, 0.075, [mxD - 0.012, myD, s * (E.hw(mxD) + 0.06)], s * 0.28));
    group.add(...glass);

    group.visible = false;
    return { group, cluster, nav, rt: rear.rt, glass, rearCam: rear.cam, eye, rearEye: [-1.05, 1.16, 0], steer: wheel.steer };
}
