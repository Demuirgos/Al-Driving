// Two-wheelers and their riders, the farm tractor and the donkey cart: lofted bodywork, bent tubes and
// limbs that really reach the bars and the pegs.

import { THREE, hash, shade } from './core.js';
import { I, at, bend, pod, column, loft } from './hull.js';

const DARK = '#1c1d20', STEEL = '#9aa0a7', LAMP = '#fff3d6', RUBBER = '#141517';

// ---------------------------------------------------------------- people on vehicles

/**
 * A seated figure. hip, hands [x, y, half-spread] and feet [x, y, half-spread] are where it touches the machine;
 * lean tips the back forwards (radians). look: shirt, legs, skin or a helmet colour, hat.
 */
export function addRider(P, { hip, hands, feet, lean = 0.2, shirt, legs = '#2f3640', helmet = null, skin = '#b07850', hat = null, gloves = '#222428', shoes = '#1e1e22' }) {
    const s = Math.sin(lean), c = Math.cos(lean), up = d => [hip[0] + s * d, hip[1] + c * d, 0];
    const tilt = new THREE.Matrix4().makeRotationZ(-lean).setPosition(hip[0], hip[1], 0);
    // Back and chest, rounded at the shoulders; the hips belong to the trousers.
    P.add('cloth', column([[-0.1, 0.1, 0.13], [0, 0.135, 0.175], [0.1, 0.125, 0.165], [0.26, 0.13, 0.175, 0.005], [0.4, 0.125, 0.2, 0], [0.48, 0.095, 0.165, -0.005], [0.53, 0.05, 0.07, 0]], { M: 14 }), tilt, shirt);
    P.add('cloth', column([[-0.11, 0.1, 0.13], [-0.04, 0.142, 0.18], [0.04, 0.14, 0.178]], { M: 14 }), tilt, legs);
    const neck = up(0.54), head = [neck[0] + s * 0.06 + 0.02, neck[1] + 0.135, 0];
    P.rod('cloth', up(0.5), [head[0] - 0.02, head[1] - 0.06, 0], 0.055, helmet ? DARK : skin);
    if (helmet) {
        P.ball('cloth', head, 0.148, helmet, 1.04, 1.0, 0.88);
        P.add('cloth', pod([[-0.02, -0.14, 0.0, 0.11], [0.1, -0.135, -0.02, 0.1], [0.17, -0.11, -0.045, 0.06]], { n: 3, N: 6 }), at(...head), helmet);       // chin bar
        // Visor: a slice of a slightly larger sphere.
        P.add('glass', new THREE.SphereGeometry(0.152, 14, 5, Math.PI * 0.62, Math.PI * 0.76, Math.PI * 0.35, Math.PI * 0.22), at(...head, 1.05, 1.0, 0.89), '#ffffff');
    } else {
        P.ball('cloth', head, 0.115, skin, 1, 1.12, 0.92);
        P.ball('cloth', [head[0] + 0.115, head[1] - 0.01, 0], 0.022, skin);
        if (hat === 'straw') {
            P.add('cloth', new THREE.CylinderGeometry(0.24, 0.25, 0.02, 18), at(head[0], head[1] + 0.06, 0), '#d8c9a3');
            P.add('cloth', new THREE.CylinderGeometry(0.09, 0.125, 0.12, 14), at(head[0], head[1] + 0.13, 0), '#d8c9a3');
            P.add('cloth', new THREE.CylinderGeometry(0.126, 0.128, 0.03, 14), at(head[0], head[1] + 0.085, 0), '#7a3f2f');
        } else if (hat) {
            // A djellaba's hood, up.
            P.add('cloth', new THREE.SphereGeometry(0.138, 12, 9), at(head[0] - 0.04, head[1] + 0.01, 0, 1, 1.12, 0.95), hat);
            P.add('cloth', new THREE.ConeGeometry(0.08, 0.16, 10).rotateZ(0.5), at(head[0] - 0.09, head[1] + 0.17, 0), hat);
            P.ball('cloth', [head[0] + 0.042, head[1] - 0.008, 0], 0.092, skin, 0.95, 1.15, 0.92);
        }
    }
    const sh = up(0.43);
    for (const q of [-1, 1]) {
        const S = [sh[0], sh[1], q * 0.195], H = [hands[0], hands[1], q * hands[2]], E = bend(S, H, 0.29, 0.28, [-0.3, -0.7, q * 0.7]);
        P.limb('cloth', S, E, H, 0.056, shirt);
        P.ball('cloth', [hands[0] + 0.015, hands[1] + 0.01, q * hands[2]], 0.045, gloves ?? skin, 1.15, 0.85, 1);
        const T = [hip[0] + 0.02, hip[1] - 0.02, q * 0.095], F = [feet[0], feet[1] + 0.08, q * feet[2]], K = bend(T, F, 0.45, 0.44, [1, 0.75, q * 0.25]);
        P.limb('cloth', T, K, F, 0.082, legs);
        P.add('cloth', pod([[-0.09, -0.06, 0.02, 0.035], [0, -0.06, 0.035, 0.045], [0.13, -0.06, -0.005, 0.042], [0.17, -0.055, -0.03, 0.025]], { n: 3, M: 10, N: 6 }), at(feet[0], feet[1] + 0.06, q * feet[2]), shoes);
    }
}

// ---------------------------------------------------------------- scooters

export function addScooter(P, L, W, paint, id) {
    const R = 0.235, xw = 0.65;
    // Rear body under the seat, floorboard, leg shield rising to the bars, front mudguard.
    P.add('paint', pod([[-0.86, 0.6, 0.67, 0.05], [-0.72, 0.48, 0.74, 0.14], [-0.42, 0.36, 0.76, 0.175], [-0.16, 0.34, 0.72, 0.16], [-0.06, 0.34, 0.5, 0.15]], { n: 3, M: 18 }), I, paint);
    P.add('trim', pod([[-0.14, 0.28, 0.36, 0.15], [0.1, 0.27, 0.335, 0.16], [0.36, 0.29, 0.37, 0.14]], { n: 6, N: 6 }), I, DARK);
    const shield = new THREE.Matrix4().makeRotationZ(1.83).setPosition(0.4, 0.3, 0);
    P.add('paint', pod([[-0.02, -0.05, 0.03, 0.13], [0.2, -0.085, 0.035, 0.205], [0.45, -0.075, 0.03, 0.185], [0.68, -0.06, 0.04, 0.09]], { n: 3, M: 18 }), shield, paint);
    P.add('trim', pod([[0.02, 0.02, 0.045, 0.1], [0.2, 0.025, 0.05, 0.17], [0.45, 0.02, 0.045, 0.15], [0.62, 0.02, 0.05, 0.07]], { n: 4, N: 6 }), shield, '#2b2d31');
    P.add('paint', pod([[0.42, 0.97, 1.06, 0.04], [0.36, 0.95, 1.1, 0.12], [0.27, 0.94, 1.1, 0.12], [0.2, 0.96, 1.07, 0.05]].reverse(), { n: 2.6 }), at(0, 0, 0), paint);   // headset
    P.add('paint', pod([[0.42, 0.42, 0.45, 0.05], [0.55, 0.44, 0.5, 0.075], [0.68, 0.44, 0.505, 0.075], [0.86, 0.36, 0.42, 0.05]], { n: 2.6, N: 8 }), I, paint);             // front mudguard
    P.add('trim', pod([[-0.78, 0.74, 0.8, 0.09], [-0.6, 0.74, 0.845, 0.14], [-0.36, 0.73, 0.82, 0.145], [-0.12, 0.72, 0.8, 0.11], [-0.06, 0.71, 0.75, 0.06]], { n: 3 }), I, '#24262a');   // seat
    for (const s of [-1, 1]) {
        P.rod('trim', [xw, R, s * 0.06], [0.5, 0.62, s * 0.06], 0.02, STEEL);
        P.rod('trim', [-xw + 0.02, R, s * 0.1], [-0.6, 0.6, s * 0.11], 0.025, '#c8302c');                     // shock absorber
        P.rod('trim', [0.3, 1.04, s * 0.1], [0.24, 1.06, s * 0.31], 0.013, STEEL); P.rod('trim', [0.25, 1.06, s * 0.23], [0.225, 1.06, s * 0.34], 0.019, RUBBER);
        P.rod('trim', [0.29, 1.07, s * 0.22], [0.31, 1.22, s * 0.29], 0.007, DARK);
        P.ball('trim', [0.315, 1.26, s * 0.3], 0.055, DARK, 0.35, 0.85, 1.1);
    }
    P.tube('trim', [[-0.56, 0.75, 0.16], [-0.9, 0.8, 0.12], [-0.93, 0.8, 0], [-0.9, 0.8, -0.12], [-0.56, 0.75, -0.16]], 0.011, STEEL, 14, 6);   // grab rail
    P.rod('trim', [-0.28, 0.24, 0.17], [-0.84, 0.3, 0.17], 0.05, '#55585e'); P.block('trim', -0.5, 0.26, -0.12, 0.5, 0.15, 0.1, '#3a3d42', 0.05);   // silencer, gearbox
    P.box('trim', -0.91, 0.5, 0, 0.015, 0.12, 0.19, '#f4f4f0', 0.2);
    P.bulb(0, 0.405, 1.02, 0, 0.07, LAMP);
    P.lamps.brake.push([-0.85, 0.665, 0]);
    P.lamps.indL.push([0.545, 0.72, -0.15], [-0.8, 0.64, -0.12]); P.lamps.indR.push([0.545, 0.72, 0.15], [-0.8, 0.64, 0.12]);
    addRider(P, {
        hip: [-0.34, 0.92], hands: [0.235, 1.075, 0.29], feet: [0.14, 0.34, 0.11], lean: 0.06,
        shirt: ['#2b4a73', '#7a2f2f', '#3b3b3b', '#4f6b3a', '#c9c2b4'][id % 5], helmet: ['#e8e8e8', '#202020', '#c0392b', '#2471a3'][(id >> 2) % 4]
    });
    P.wheel(xw, 0, R, 0.1, true, 2);
    P.wheel(-xw, 0, R, 0.11, false, 2);
}

// ---------------------------------------------------------------- motorcycles

/**
 * Motorcycles by model number (CarModel in Entities.cs). R wheel radius, xw half the wheelbase, seat its height,
 * bars [x, y, width], lean of the rider's back, pegs [x, y].
 */
const BIKES = {
    7: { R: 0.31, xw: 0.7, seat: 0.8, bars: [0.34, 1.04, 0.72], lean: 0.24, pegs: [-0.1, 0.32] },
    9: { R: 0.305, xw: 0.7, seat: 0.84, bars: [0.4, 0.93, 0.56], lean: 0.72, pegs: [-0.28, 0.4], tyre: 0.18 },
    10: { R: 0.335, xw: 0.775, seat: 0.88, bars: [0.34, 1.17, 0.84], lean: 0.1, pegs: [-0.06, 0.36] },
    11: { R: 0.33, xw: 0.825, seat: 0.68, bars: [0.2, 1.06, 0.84], lean: -0.04, pegs: [0.36, 0.34], tyre: 0.19 }
};

export function addMotorcycle(P, paint, model = 7, shirt = '#1f5fbf', helmet = '#f4f4f1') {
    const B = BIKES[model] ?? BIKES[7], { R, xw, seat, bars } = B, sport = model === 9, tour = model === 10, low = model === 11;
    const second = shade(paint, -0.18), head = low ? [0.4, 0.9] : [0.42, 0.88];       // steering head
    // Frame: backbone, cradle, subframe; the engine inside it.
    for (const s of [-1, 1]) {
        P.tube('trim', [[head[0], head[1], s * 0.04], [0.1, 0.74, s * 0.12], [-0.2, 0.6, s * 0.13], [-0.22, 0.34, s * 0.11]], 0.024, low ? DARK : second, 12, 6);
        P.tube('trim', [[head[0] - 0.02, head[1] - 0.1, s * 0.05], [0.34, 0.4, s * 0.12], [0.16, 0.24, s * 0.13], [-0.2, 0.26, s * 0.12]], 0.018, DARK, 12, 6);
        P.rod('trim', [-0.2, 0.62, s * 0.12], [-xw + 0.1, seat - 0.06, s * 0.08], 0.016, DARK, 0.016, 6);
        P.rod('trim', [-0.18, 0.36, s * 0.1], [-xw, R, s * 0.11], 0.034, sport ? STEEL : DARK, 0.026);                                // swing arm
        if (low || model === 7) P.rod('trim', [-xw + 0.08, R + 0.05, s * 0.13], [-xw + 0.22, seat - 0.06, s * 0.12], 0.024, STEEL);     // twin shocks
        // Fork: bright stanchions, dark sliders, its yokes and a mudguard stay.
        const mid = [(head[0] + xw) / 2 + 0.02, (head[1] + R) / 2 - 0.02];
        P.rod('trim', [head[0] - 0.03, head[1] + 0.09, s * 0.095], [mid[0], mid[1], s * 0.095], 0.02, STEEL);
        P.rod('trim', [mid[0], mid[1], s * 0.095], [xw, R, s * 0.095], 0.03, sport ? '#b58a35' : DARK, 0.026);
        // Handlebar, grips, levers, mirrors.
        const hw = bars[2] / 2;
        P.tube('trim', [[head[0] - 0.02, head[1] + 0.1, s * 0.03], [head[0] - 0.02, Math.max(head[1] + 0.1, bars[1] - 0.04), s * hw * 0.45], [bars[0] + 0.02, bars[1], s * (hw - 0.14)], [bars[0] - 0.02, bars[1], s * hw]], 0.012, sport ? DARK : STEEL, 10, 6);
        P.rod('trim', [bars[0] + 0.005, bars[1], s * (hw - 0.13)], [bars[0] - 0.02, bars[1], s * hw], 0.018, RUBBER);
        P.rod('trim', [bars[0] + 0.05, bars[1] - 0.005, s * (hw - 0.15)], [bars[0] + 0.045, bars[1] - 0.01, s * (hw - 0.01)], 0.006, STEEL, 0.006, 5);
        const ms = sport ? [0.5, 1.0, 0.15] : [bars[0] + 0.02, bars[1] + 0.02, hw - 0.16], mh = sport ? [0.46, 1.1, 0.3] : [bars[0] + 0.03, bars[1] + 0.17, hw - 0.04];
        P.rod('trim', [ms[0], ms[1], s * ms[2]], [mh[0], mh[1], s * mh[2]], 0.008, DARK, 0.008, 5);
        P.ball('trim', [mh[0], mh[1] + 0.03, s * mh[2]], 0.06, sport ? paint : DARK, 0.4, low ? 1 : 0.7, 1.15);
        P.rod('trim', [B.pegs[0], B.pegs[1], s * 0.1], [B.pegs[0], B.pegs[1], s * 0.22], 0.014, RUBBER, 0.014, 6);
    }
    P.block('trim', head[0] - 0.03, head[1] + 0.07, 0, 0.07, 0.04, 0.24, DARK, 0.012);
    P.block('trim', -0.06, 0.4, 0, 0.36, 0.26, 0.27, '#4a4d53', 0.06);                                                      // crankcase
    for (const s of [-1, 1]) P.add('trim', new THREE.CylinderGeometry(0.085, 0.095, 0.04, 16).rotateX(Math.PI / 2), at(-0.1, 0.4, s * 0.145), '#6b7078');
    const cylinder = (x0, y0, x1, y1, r) => {
        P.rod('trim', [x0, y0, 0], [x1, y1, 0], r, '#54585f', r, 12);
        for (let k = 1; k < 6; k++) { const t = k / 6, dx = (x1 - x0) * 0.04, dy = (y1 - y0) * 0.04, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; P.rod('trim', [x - dx, y - dy, 0], [x + dx, y + dy, 0], r + 0.022, '#8d9299', r + 0.022, 12); }
    };
    if (low) { cylinder(-0.08, 0.5, -0.2, 0.72, 0.075); cylinder(0.02, 0.5, 0.17, 0.71, 0.075); P.add('trim', new THREE.CylinderGeometry(0.08, 0.08, 0.08, 16).rotateX(Math.PI / 2), at(-0.02, 0.66, 0.14), STEEL); }
    else if (!sport) { cylinder(0.04, 0.46, 0.15, 0.67, 0.095); P.block('trim', 0.31, 0.5, 0, 0.05, 0.26, 0.28, '#202226', 0.02, -0.15); }

    // Tank and seat.
    const tank = low ? [[-0.1, 0.78, 0.82, 0.05], [0.02, 0.74, 0.91, 0.12], [0.22, 0.76, 0.95, 0.14], [0.36, 0.82, 0.93, 0.08], [0.42, 0.86, 0.9, 0.03]]
        : sport ? [[-0.16, 0.76, 0.85, 0.07], [-0.02, 0.72, 0.96, 0.13], [0.16, 0.72, 1.0, 0.165], [0.32, 0.78, 0.95, 0.13], [0.4, 0.84, 0.9, 0.05]]
            : tour ? [[-0.12, 0.8, 0.9, 0.08], [0.02, 0.74, 1.0, 0.15], [0.2, 0.72, 1.06, 0.2], [0.36, 0.78, 1.02, 0.18], [0.46, 0.86, 0.95, 0.08]]
                : [[-0.15, 0.75, 0.82, 0.07], [0, 0.72, 0.93, 0.125], [0.2, 0.72, 0.98, 0.165], [0.34, 0.78, 0.94, 0.12], [0.41, 0.84, 0.89, 0.04]];
    P.add('paint', pod(tank, { n: 2.5, M: 20, N: 14 }), I, paint);
    const ty = Math.max(...tank.map(t => t[2])), tx = tank.find(t => t[2] === ty)[0];
    P.add('trim', new THREE.CylinderGeometry(0.035, 0.04, 0.016, 14), at(tx, ty + 0.003, 0), STEEL);
    const tail = -xw - 0.05;
    if (low) {
        P.add('trim', pod([[-0.62, 0.7, 0.78, 0.06], [-0.5, 0.64, 0.8, 0.15], [-0.28, 0.6, 0.7, 0.17], [-0.08, 0.66, 0.74, 0.1], [-0.02, 0.7, 0.75, 0.05]], { n: 3 }), I, '#2a1c16');
        fender(P, -xw, R, 0.07, 0.115, 0.15, 2.75, paint);
        for (const s of [-1, 1]) { P.block('trim', -0.82, 0.52, s * 0.21, 0.44, 0.27, 0.15, '#4a3022', 0.06); P.box('trim', -0.82, 0.56, s * 0.29, 0.05, 0.2, 0.012, STEEL); }
    } else {
        P.add('trim', pod([[-0.66, seat + 0.04, seat + 0.09, 0.06], [-0.5, seat - 0.02, seat + 0.1, 0.115], [-0.36, seat - 0.05, seat + 0.03, 0.13], [-0.16, seat - 0.06, seat + 0.01, 0.115], [-0.06, seat - 0.05, seat, 0.07]], { n: 3 }), I, '#1d1e21');
        const up = sport ? 0.1 : 0.02;
        P.add('paint', pod([[tail - 0.12, seat + up + 0.0, seat + up + 0.05, 0.035], [-0.62, seat - 0.05 + up * 0.6, seat + 0.05 + up * 0.6, 0.095], [-0.4, seat - 0.13, seat - 0.02, 0.115], [-0.2, seat - 0.14, seat - 0.06, 0.1]], { n: 3 }), I, paint);
        P.rod('trim', [tail - 0.02, seat - 0.02, 0], [tail - 0.14, 0.56, 0], 0.016, DARK);
        fender(P, -xw, R, 0.05, 0.085, 1.2, 2.4, DARK);
    }
    fender(P, xw, R, 0.045, 0.075, 0.5, low ? 2.7 : 2.3, tour ? DARK : paint);
    P.box('trim', low ? -xw - R - 0.07 : tail - 0.145, low ? 0.42 : 0.56, 0, 0.012, 0.13, 0.18, '#f4f4f0', 0.25);

    // What gives each one its face.
    let lampAt = [head[0] + 0.14, 0.92], lampR = 0.085;
    if (sport) {
        P.add('paint', pod([[-0.22, 0.3, 0.42, 0.15], [-0.02, 0.24, 0.62, 0.195], [0.22, 0.28, 0.82, 0.2], [0.4, 0.42, 0.92, 0.185], [0.5, 0.6, 0.94, 0.15]], { n: 3, M: 20 }), I, paint);   // side fairing
        P.add('paint', pod([[0.36, 0.78, 1.0, 0.17], [0.5, 0.74, 1.0, 0.165], [0.64, 0.74, 0.92, 0.12], [0.75, 0.77, 0.84, 0.05]], { n: 2.8, M: 20 }), I, paint);                                // nose
        P.add('glass', pod([[0.36, 0.96, 1.16, 0.12], [0.46, 0.95, 1.1, 0.13], [0.58, 0.9, 0.98, 0.11], [0.64, 0.87, 0.92, 0.06]], { n: 2.6, M: 14, N: 8 }), I, '#ffffff');
        for (const s of [-1, 1]) {
            P.box('trim', 0.12, 0.52, s * 0.196, 0.26, 0.1, 0.012, '#15161a', -0.5);                                              // cooling slot
            P.lamp(0, 0.69, 0.825, s * 0.062, 0.07, 0.035, 0.085, LAMP, s * 0.75);
        }
        lampAt = null;
    } else if (tour) {
        P.add('paint', pod([[0.3, 0.84, 1.06, 0.17], [0.46, 0.84, 1.08, 0.16], [0.6, 0.88, 1.02, 0.1]], { n: 2.8, M: 18 }), I, paint);
        P.add('paint', pod([[0.52, 0.84, 0.92, 0.09], [0.74, 0.82, 0.87, 0.07], [0.96, 0.765, 0.785, 0.03]], { n: 2.6, N: 8 }), I, paint);                                                   // beak
        const pane = new THREE.Matrix4().makeRotationZ(Math.PI / 2 + 0.42).setPosition(0.53, 1.04, 0);
        P.add('glass', pod([[0, -0.007, 0.007, 0.13], [0.16, -0.007, 0.007, 0.145], [0.3, -0.005, 0.005, 0.1]], { n: 3, M: 14, N: 6 }), pane, '#ffffff');
        for (const s of [-1, 1]) {
            P.block('trim', -0.7, 0.66, s * 0.31, 0.46, 0.36, 0.2, '#b9bec4', 0.03); P.box('trim', -0.7, 0.8, s * 0.31, 0.47, 0.02, 0.21, '#6b7078');
            P.tube('trim', [[0.3, 0.84, s * 0.14], [0.44, 0.6, s * 0.24], [0.24, 0.36, s * 0.22], [0.06, 0.34, s * 0.13]], 0.014, STEEL, 12, 6);                                             // crash bar
            P.add('trim', pod([[-0.04, -0.06, 0.05, 0.03], [0.05, -0.06, 0.06, 0.06], [0.09, -0.03, 0.03, 0.05]], { n: 3, N: 4, M: 10 }), at(bars[0] + 0.03, bars[1], s * (bars[2] / 2 - 0.06)), DARK);   // hand guard
        }
        P.block('trim', -0.88, 1.1, 0, 0.34, 0.28, 0.42, '#2a2c30', 0.05); P.box('trim', -0.8, 0.95, 0, 0.46, 0.02, 0.24, STEEL);
        lampAt = [0.6, 0.955]; lampR = 0.07;
    } else {
        P.add('trim', new THREE.SphereGeometry(low ? 0.105 : 0.095, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, 1).rotateZ(Math.PI / 2), at(lampAt[0], lampAt[1], 0), low ? STEEL : DARK);
        P.add('trim', new THREE.CylinderGeometry(0.045, 0.045, 0.05, 14).rotateZ(Math.PI / 2 - 0.6), at(head[0] + 0.02, bars[1] - (low ? 0.06 : 0.0), 0), DARK);                              // dial
        lampR = low ? 0.095 : 0.085;
    }
    if (lampAt) P.bulb(0, lampAt[0] + 0.005, lampAt[1], 0, lampR, LAMP);

    // Exhaust: out of the head, under the engine and back to its silencer.
    const ex = sport ? [[0.24, 0.46, 0.06], [0.2, 0.22, 0.1], [-0.2, 0.24, 0.14], [-0.4, 0.42, 0.17]] : low ? [[0.2, 0.62, 0.08], [0.3, 0.36, 0.15], [0, 0.24, 0.18], [-0.35, 0.25, 0.19]]
        : [[0.2, 0.6, 0.06], [0.33, 0.4, 0.08], [0.14, 0.22, 0.13], [-0.35, 0.28, 0.17]];
    P.tube('trim', ex, 0.024, low ? STEEL : '#7a6f66', 18, 8);
    const e = ex[ex.length - 1], end = sport ? [-0.78, 0.66, 0.19] : low ? [-1.02, 0.27, 0.2] : tour ? [-0.92, 0.5, 0.2] : [-0.8, 0.4, 0.19];
    if (tour) end[2] = 0.17;
    P.rod('trim', e, end, 0.04, low ? STEEL : '#5a5d63', low ? 0.046 : 0.05, 12);
    P.rod('trim', end, [end[0] - 0.03, end[1] + 0.005, end[2]], 0.034, '#101113', 0.034, 10);

    addRider(P, {
        hip: [low ? -0.3 : sport ? -0.36 : -0.3, seat + 0.12], hands: [bars[0], bars[1] + 0.01, bars[2] / 2 - 0.07], feet: [B.pegs[0], B.pegs[1], 0.18],
        lean: B.lean, shirt, helmet, legs: sport ? shade(shirt, -0.05) : '#2f3640'
    });
    const lt = low ? [-xw - R * 0.72, R + 0.34] : [tail - 0.12, seat + (sport ? 0.1 : 0.02) - 0.005];
    P.lamps.brake.push([lt[0], lt[1], 0]);
    P.lamps.indL.push([head[0] + 0.1, 0.84, -0.17], [lt[0] + 0.06, lt[1] - 0.05, -0.14]);
    P.lamps.indR.push([head[0] + 0.1, 0.84, 0.17], [lt[0] + 0.06, lt[1] - 0.05, 0.14]);
    for (const s of [-1, 1]) {
        P.rod('trim', [head[0] + 0.1, 0.84, s * 0.08], [head[0] + 0.1, 0.84, s * 0.15], 0.008, DARK, 0.008, 5);
        P.rod('trim', [lt[0] + 0.06, lt[1] - 0.05, 0], [lt[0] + 0.06, lt[1] - 0.05, s * 0.12], 0.008, DARK, 0.008, 5);
    }
    P.wheel(xw, 0, R, 0.12, true, 2);
    P.wheel(-xw, 0, R, B.tyre ?? 0.15, false, 2);
}

/** A mudguard round a wheel at (x, r), `gap` above the tyre, from angle a0 to a1 (0 ahead, pi behind), rounded across. */
function fender(P, x, r, gap, half, a0, a1, color) {
    const pos = [], nor = [], idx = [], n = 12, m = 6;
    for (let i = 0; i <= n; i++) {
        const a = a0 + (a1 - a0) * i / n, taper = 1 - 0.35 * Math.abs(2 * i / n - 1) ** 4;
        for (let j = 0; j <= m; j++) {
            const b = (j / m - 0.5) * Math.PI * 0.95, R = r + gap * 0.3 + Math.cos(b) * gap;
            pos.push(x + Math.cos(a) * R, r + Math.sin(a) * R, Math.sin(b) * half * taper);
            nor.push(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b));
        }
    }
    const V = (m + 1);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * V + j; idx.push(a, a + V, a + V + 1, a, a + V + 1, a + 1); }
    // The underside, so the guard is not see-through from below.
    const base = pos.length / 3, top = idx.length;
    for (let k = 0; k < base; k++) { pos.push(pos[k * 3] - nor[k * 3] * 0.008, pos[k * 3 + 1] - nor[k * 3 + 1] * 0.008, pos[k * 3 + 2] * 0.94); nor.push(-nor[k * 3], -nor[k * 3 + 1], -nor[k * 3 + 2]); }
    for (let k = 0; k < top; k += 3) idx.push(base + idx[k], base + idx[k + 2], base + idx[k + 1]);
    P.raw(color === DARK ? 'trim' : 'paint', { pos, nor, idx }, color);
}

// ---------------------------------------------------------------- tractor and cart

/** A straw bale: a slightly uneven block tied with two strings. */
function bale(P, x, y, z, sx, sy, sz, color) {
    P.block('cloth', x, y, z, sx, sy, sz, color, 0.05);
    for (const k of [-0.25, 0.25]) P.box('cloth', x + k * sx, y, z, 0.02, sy + 0.012, sz + 0.012, '#8a6a35');
}

/** A farm tractor (front at +X) with a small trailer of hay bales behind it. */
export function addTractor(P, L, W, id) {
    const body = ['#c0392b', '#2f7a3d', '#2471a3', '#d35400'][id % 4], rimless = DARK, tl = 2.9, tx = L / 2 - tl / 2;
    const RR = 0.74, xr = tx - 0.5, xf = tx + 0.95;
    P.add('paint', pod([[tx - 0.12, 0.86, 1.42, 0.34], [tx + 0.1, 0.84, 1.45, 0.35], [tx + 0.8, 0.84, 1.36, 0.31], [tx + 1.28, 0.86, 1.24, 0.26], [tx + 1.38, 0.9, 1.14, 0.22]], { n: 5, M: 22 }), I, body);   // bonnet
    P.add('trim', loft([[tx + 1.385, 0.92, 1.14, 0.2], [tx + 1.4, 0.94, 1.12, 0.19]].map(([x, yb, yt, hw]) => ({ x, yb, yt, hw })), { n: 5, M: 16 }), I, '#22242a');
    for (const s of [-1, 1]) {
        for (let k = 0; k < 4; k++) P.box('trim', tx + 0.45 + k * 0.14, 1.08, s * (0.335 - k * 0.006), 0.07, 0.24, 0.02, '#22242a', -0.2);
        P.bulb(0, tx + 1.39, 1.19 - 0.02, s * 0.14, 0.055, LAMP);
        // Mudguards curving over the big rear wheels.
        const g = [];
        for (let k = 0; k <= 8; k++) g.push(0.35 + k / 8 * 2.3);
        fenderWide(P, xr, RR, 0.09, s * (W / 2 - 0.34), 0.5, g, body);
        P.rod('trim', [tx - 0.95, 1.0, s * 0.5], [tx - 0.95, 2.42, s * 0.52], 0.035, rimless); P.rod('trim', [tx + 0.0, 1.35, s * 0.42], [tx - 0.12, 2.42, s * 0.5], 0.03, rimless);
        P.box('trim', tx - 0.1, 0.62, s * 0.42, 0.4, 0.04, 0.26, '#3a3d42');                                                                   // step
    }
    P.block('trim', tx - 0.3, 0.74, 0, 1.5, 0.42, 0.5, '#33363b', 0.08);                                                                         // gearbox, axle housing
    P.block('trim', tx + 0.75, 0.7, 0, 1.0, 0.34, 0.34, '#44474d', 0.06);
    P.rod('trim', [xr, RR, -W / 2 + 0.4], [xr, RR, W / 2 - 0.4], 0.11, '#33363b'); P.rod('trim', [xf, 0.45, -W / 2 + 0.4], [xf, 0.45, W / 2 - 0.4], 0.06, '#33363b');
    P.block('paint', tx - 0.52, 2.46, 0, 1.15, 0.07, 1.25, body, 0.03);                                                                          // canopy
    P.add('trim', pod([[tx - 0.75, 1.1, 1.22, 0.2], [tx - 0.6, 1.1, 1.2, 0.23], [tx - 0.35, 1.1, 1.18, 0.2]], { n: 3, N: 6 }), I, DARK);
    P.block('trim', tx - 0.77, 1.34, 0, 0.08, 0.32, 0.4, DARK, 0.035, -0.12);
    P.rod('trim', [tx + 0.62, 1.38, 0.2], [tx + 0.62, 2.0, 0.2], 0.035, '#55585e'); P.rod('trim', [tx + 0.62, 2.0, 0.2], [tx + 0.57, 2.1, 0.2], 0.04, '#3a3d42');   // exhaust
    P.rod('trim', [tx + 0.02, 1.38, 0], [tx - 0.13, 1.55, 0], 0.025, DARK);
    P.add('trim', new THREE.TorusGeometry(0.17, 0.016, 6, 20).rotateY(Math.PI / 2).rotateZ(0.6), at(tx - 0.14, 1.56, 0), DARK);
    addRider(P, {
        hip: [tx - 0.56, 1.3], hands: [tx - 0.16, 1.56, 0.16], feet: [tx - 0.02, 0.92, 0.17], lean: 0.05, shirt: ['#6b5a46', '#3b4f6b', '#7a3f2f'][id % 3],
        legs: '#4a4438', hat: 'straw', gloves: null
    });
    // Trailer: planked sides on a drawbar, stacked with bales.
    const rl = L - tl - 0.2, rx = -L / 2 + rl / 2, wood = '#7a5a3c';
    P.rod('trim', [rx + rl / 2 - 0.1, 0.68, 0], [tx - 1.1, 0.62, 0], 0.045, rimless);
    P.box('trim', rx, 0.75, 0, rl, 0.1, W - 0.3, '#6b4f35');
    for (const s of [-1, 1]) {
        for (let k = 0; k < 3; k++) P.box('trim', rx, 0.87 + k * 0.14, s * (W / 2 - 0.17), rl, 0.125, 0.035, shade(wood, (k % 2) * 0.04));
        for (const q of [-0.47, 0, 0.47]) P.box('trim', rx + q * rl, 0.98, s * (W / 2 - 0.14), 0.06, 0.5, 0.04, '#4a4d52');
    }
    for (const q of [-1, 1]) for (let k = 0; k < 3; k++) P.box('trim', rx + q * (rl / 2 - 0.02), 0.87 + k * 0.14, 0, 0.035, 0.125, W - 0.34, shade(wood, (k % 2) * 0.04));
    for (let k = 0; k < 2; k++) for (const s of [-1, 1]) bale(P, rx - rl / 4 + k * rl / 2, 1.1, s * 0.4, rl * 0.45, 0.5, 0.74, k ? '#d9b860' : '#d2ad52');
    bale(P, rx - rl * 0.18, 1.58, 0.02, rl * 0.44, 0.46, 0.8, '#dcbd68'); bale(P, rx + rl * 0.26, 1.58, -0.05, rl * 0.4, 0.46, 0.76, '#cfaa4e');
    P.lamps.brake.push([-L / 2 - 0.005, 0.72, -(W / 2 - 0.25)], [-L / 2 - 0.005, 0.72, W / 2 - 0.25]);
    P.lamps.indL.push([tx + 0.0, 1.62, -(W / 2 - 0.3)], [-L / 2 + 0.01, 0.6, -(W / 2 - 0.25)]);
    P.lamps.indR.push([tx + 0.0, 1.62, W / 2 - 0.3], [-L / 2 + 0.01, 0.6, W / 2 - 0.25]);
    for (const s of [-1, 1]) {
        P.wheel(xf, s * (W / 2 - 0.3), 0.45, 0.26, true, 4);
        P.wheel(xr, s * (W / 2 - 0.3), RR, 0.42, false, 4);
        P.wheel(rx, s * (W / 2 - 0.14), 0.36, 0.2, false, 1);
    }
}

/** A flat-topped mudguard of width w over a wheel at (x, r). */
function fenderWide(P, x, r, gap, z, w, angles, color) {
    const pos = [], nor = [], idx = [], R = r + gap;
    for (const a of angles) for (const [dr, q] of [[0, -1], [0, 1], [-0.03, 1], [-0.03, -1]]) {
        const c = Math.cos(a), s = Math.sin(a);
        pos.push(x + c * (R + dr), r + s * (R + dr), z + q * w / 2); nor.push(dr ? -c : c, dr ? -s : s, 0);
    }
    for (let k = 0; k < angles.length - 1; k++) for (let q = 0; q < 4; q++) { const a = k * 4 + q, b = k * 4 + (q + 1) % 4; idx.push(a, b + 4, b, a, a + 4, b + 4); }
    P.raw('paint', { pos, nor, idx }, color);
}

/** A donkey (or a horse) pulling a two-wheeled wooden cart, the driver sitting at the front of it. */
export function addCart(P, L, W, id, horse = false) {
    const coat = horse ? ['#5b3a22', '#2f2520', '#9a958c'][id % 3] : ['#7d7468', '#8a7a64', '#5f5a55'][id % 3], pale = horse ? shade(coat, 0.12) : '#d5c9b5', wood = '#8a6440', hoof = '#2b2522', dx = L / 2 - 0.85;
    // Donkey: barrel, rump and shoulder in one; jointed legs; a pale muzzle and belly.
    const animal = P.groups.cloth.count;
    P.add('cloth', pod([[dx - 0.56, 0.92, 1.08, 0.06], [dx - 0.46, 0.74, 1.17, 0.2], [dx - 0.1, 0.68, 1.13, 0.235], [dx + 0.28, 0.7, 1.15, 0.2], [dx + 0.46, 0.84, 1.14, 0.11]], { n: 2.3, M: 16 }), I, coat);
    P.add('cloth', pod([[dx - 0.3, 0.655, 0.8, 0.1], [dx, 0.645, 0.8, 0.14], [dx + 0.25, 0.675, 0.8, 0.1]], { n: 2.2, N: 6, M: 10 }), I, pale);
    for (const [ox, oz, f, st] of [[0.32, 0.12, 1, 0.07], [0.3, -0.12, 1, -0.06], [-0.38, 0.13, -1, 0.04], [-0.4, -0.13, -1, -0.08]]) {
        const A = [dx + ox, 0.84, oz], K = [dx + ox + st * 0.4 + (f < 0 ? -0.05 : 0.01), 0.44, oz], F = [dx + ox + st, 0.09, oz];
        P.rod('cloth', K, A, 0.042, coat, f < 0 ? 0.1 : 0.08); P.rod('cloth', F, K, 0.03, coat, 0.04); P.ball('cloth', K, 0.043, coat);
        P.rod('cloth', [F[0] + 0.01, 0, oz], F, 0.048, hoof, 0.036);
    }
    const poll = [dx + 0.66, 1.46, 0];
    P.rod('cloth', [dx + 0.32, 1.0, 0], poll, 0.15, coat, 0.095, 10);
    P.ball('cloth', poll, 0.1, coat);
    const headM = new THREE.Matrix4().makeRotationZ(-0.85).setPosition(poll[0], poll[1], 0);
    P.add('cloth', pod([[-0.08, -0.09, 0.085, 0.07], [0.04, -0.11, 0.1, 0.092], [0.22, -0.085, 0.065, 0.07], [0.36, -0.07, 0.045, 0.06], [0.42, -0.04, 0.02, 0.035]], { n: 2.4, M: 14 }), headM, coat);
    P.add('cloth', pod([[0.29, -0.084, 0.058, 0.067], [0.37, -0.076, 0.052, 0.066], [0.435, -0.035, 0.015, 0.035]], { n: 2.4, N: 6 }), headM, pale);
    for (const s of [-1, 1]) {
        P.add('cloth', new THREE.SphereGeometry(0.05, 8, 8), new THREE.Matrix4().compose(new THREE.Vector3(poll[0] - 0.05, poll[1] + 0.2, s * 0.085), new THREE.Quaternion().setFromEuler(new THREE.Euler(s * 0.25, 0, 0.15)), new THREE.Vector3(0.55, 3.1, 0.8)), coat);
        P.ball('cloth', [poll[0] + 0.12, poll[1] - 0.04, s * 0.083], 0.016, '#15100d');
        P.tube('cloth', [[poll[0] + 0.2, poll[1] - 0.22, s * 0.075], [dx + 0.3, 1.2, s * 0.17], [-L / 2 + 2.1, 1.28, s * 0.14]], 0.009, '#3a2418', 10, 4);   // reins
    }
    P.tube('cloth', [[dx + 0.63, 1.56, 0], [dx + 0.53, 1.48, 0], [dx + 0.38, 1.28, 0], [dx + 0.22, 1.12, 0]], 0.035, '#2e2620', 8, 5);                                          // mane
    P.tube('cloth', [[dx - 0.54, 1.04, 0], [dx - 0.62, 0.9, 0], [dx - 0.63, 0.62, 0]], 0.018, shade(coat, -0.12), 8, 5); P.ball('cloth', [dx - 0.63, 0.56, 0], 0.035, '#2e2620', 0.8, 2, 0.8);
    P.add('cloth', pod([[dx - 0.2, 0.9, 1.165, 0.244], [dx + 0.02, 0.9, 1.175, 0.25], [dx + 0.2, 0.9, 1.175, 0.232]], { n: 2.3, M: 16, N: 6 }), I, '#b03a2e');   // saddle cloth
    P.add('cloth', pod([[dx - 0.04, 0.88, 1.2, 0.252], [dx + 0.03, 0.88, 1.2, 0.254]], { n: 2.3, M: 16, N: 2 }), I, '#e0b040');
    if (horse) {
        // A horse is the same animal, a size up: longer, taller and a little broader, standing on the same hooves.
        const p = P.groups.cloth.p;
        for (let k = animal * 3; k < p.length; k += 3) { p[k] = dx + (p[k] - dx) * 1.22; p[k + 1] *= 1.3; p[k + 2] *= 1.12; }
    }
    // Shafts and the planked box.
    const cx = -L / 2 + 1.05, bz = W / 2 - 0.16;
    for (const s of [-1, 1]) {
        P.tube('trim', [[cx - 0.9, 0.8, s * 0.42], [cx + 0.9, 0.82, s * 0.42], [dx + 0.3, 0.98, s * 0.29]], 0.032, shade(wood, -0.1), 14, 6);
        for (let k = 0; k < 3; k++) P.box('trim', cx, 0.94 + k * 0.115, s * bz, 1.9, 0.1, 0.03, shade(wood, (k % 2 ? 0.05 : -0.02)));
        for (const q of [-0.9, 0, 0.9]) P.box('trim', cx + q, 1.04, s * (bz + 0.03), 0.06, 0.4, 0.035, shade(wood, -0.12));
    }
    for (let k = 0; k < 6; k++) P.box('trim', cx, 0.865, (k - 2.5) * (bz * 2 / 6), 1.9, 0.035, bz * 2 / 6 - 0.012, shade(wood, (k % 2) * 0.05));
    for (let k = 0; k < 3; k++) P.box('trim', cx - 0.95, 0.94 + k * 0.115, 0, 0.03, 0.1, bz * 2, shade(wood, (k % 2 ? 0.05 : -0.02)));
    P.box('trim', cx + 0.62, 1.2, 0, 0.3, 0.04, bz * 2 + 0.06, shade(wood, -0.08));                                                                // bench
    P.rod('trim', [cx, 0.55, -W / 2 + 0.05], [cx, 0.55, W / 2 - 0.05], 0.04, '#3a3d42');
    for (const s of [-1, 1]) P.box('trim', cx, 0.7, s * 0.42, 0.16, 0.24, 0.07, shade(wood, -0.15));
    if (hash(id, 4) < 0.5) {
        // Oranges in crates.
        for (const [x, z] of [[-0.55, -0.26], [-0.55, 0.28], [-0.02, 0.0]]) {
            for (const q of [-1, 1]) { P.box('trim', cx + x, 1.0, z + q * 0.2, 0.46, 0.22, 0.02, '#b98d5a'); P.box('trim', cx + x + q * 0.22, 1.0, z, 0.02, 0.22, 0.4, '#b98d5a'); }
            for (let k = 0; k < 9; k++) P.add('cloth', new THREE.SphereGeometry(0.066, 8, 6), at(cx + x + (k % 3 - 1) * 0.135, 1.1 + hash(id, k) * 0.03, z + (Math.floor(k / 3) - 1) * 0.125), k % 4 ? '#e67e22' : '#f0932b');
        }
    } else { bale(P, cx - 0.45, 1.12, 0, 0.85, 0.46, Math.min(1.0, bz * 1.9), '#d9b860'); bale(P, cx - 0.4, 1.54, 0.04, 0.8, 0.36, 0.6, '#cfae55'); }
    const robe = ['#8a6f55', '#b9a888', '#6b6f75'][id % 3];
    addRider(P, { hip: [cx + 0.62, 1.34], hands: [cx + 0.98, 1.36, 0.13], feet: [cx + 1.0, 0.86, 0.12], lean: 0.12, shirt: robe, legs: shade(robe, -0.06), hat: shade(robe, -0.03), gloves: null, shoes: '#c9a23f' });
    P.lamps.brake.push([-L / 2 + 0.06, 1.0, 0]);
    P.wheel(cx, W / 2 - 0.05, 0.55, 0.08, false, 3);
    P.wheel(cx, -(W / 2 - 0.05), 0.55, 0.08, false, 3);
}

// ---------------------------------------------------------------- bicycles

/** A town bicycle and its rider, facing +X (Bicycle, kind 12): a diamond frame, a rack, thin wheels. */
export function addBicycle(P, paint, id) {
    const R = 0.34, xw = 0.53;
    const frame = ['#2f6db3', '#b8322c', '#2d2f33', '#3f8a4e', '#d8d4c8', '#8a5a2b'][id % 6];
    const bb = [0, 0.3, 0], seat = [-0.17, 0.82, 0], head = [0.36, 0.86, 0], rearHub = [-xw, R, 0], frontHub = [xw, R, 0];
    P.rod('paint', bb, seat, 0.017, frame);                 // seat tube
    P.rod('paint', bb, head, 0.02, frame);                  // down tube
    P.rod('paint', seat, [0.33, 0.78, 0], 0.017, frame);    // top tube
    for (const s of [-1, 1]) {
        P.rod('paint', [bb[0], bb[1], s * 0.04], [rearHub[0], rearHub[1], s * 0.05], 0.011, frame);      // chain stays
        P.rod('paint', [seat[0], seat[1] - 0.05, s * 0.03], [rearHub[0], rearHub[1], s * 0.05], 0.01, frame);   // seat stays
        P.rod('trim', [head[0] + 0.02, head[1] - 0.08, s * 0.04], [frontHub[0], frontHub[1], s * 0.045], 0.011, STEEL);   // fork
        P.rod('trim', [-0.62, 0.68, s * 0.09], [rearHub[0], rearHub[1], s * 0.06], 0.007, STEEL);     // rack struts
    }
    P.rod('trim', head, [0.32, 1.0, 0], 0.013, STEEL);                                       // stem
    P.rod('trim', [0.3, 1.0, -0.27], [0.3, 1.0, 0.27], 0.012, STEEL);                        // bars
    for (const s of [-1, 1]) P.rod('trim', [0.3, 1.0, s * 0.2], [0.3, 1.0, s * 0.29], 0.017, RUBBER);
    P.rod('trim', seat, [-0.19, 0.9, 0], 0.011, STEEL);
    P.ball('trim', [-0.2, 0.93, 0], 0.07, DARK, 1.6, 0.4, 0.8);                               // saddle
    P.box('trim', -0.55, 0.68, 0, 0.32, 0.015, 0.14, DARK, 0.01);                              // rack
    P.ball('trim', [0, 0.3, 0.05], 0.08, DARK, 1, 1, 0.2);                                     // chainring
    P.bulb(0, 0.37, 0.92, 0, 0.035, LAMP);
    P.lamps.brake.push([-0.7, 0.7, 0]);
    addRider(P, {
        hip: [-0.2, 0.95], hands: [0.3, 1.0, 0.24], feet: [0.02, 0.3, 0.1], lean: 0.32,
        shirt: ['#d9c9a3', '#2b4a73', '#7a2f2f', '#3b3b3b', '#4f6b3a', '#c9c2b4'][(id >> 1) % 6],
        helmet: (id & 3) === 0 ? '#e8e8e8' : null, hat: (id & 3) === 1 ? '#3a3d42' : null
    });
    P.wheel(xw, 0, R, 0.035, true, 2);
    P.wheel(-xw, 0, R, 0.035, false, 2);
}
