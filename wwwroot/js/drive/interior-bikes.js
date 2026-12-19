// What a rider sees: the tank (or a scooter's leg shield), the handlebars turning with the front wheel, gloved hands on the grips,
// the instruments and the mirrors, each machine as it is built: the naked bike's tubular bar and small display, the scooter's
// bars inside a plastic cover with its dial, the sport bike's clip-ons under the top yoke inside a fairing, the adventure bike's
// wide bars with hand guards under a tall screen, the cruiser's pulled-back bars and its dial on the tank.

import { THREE } from './core.js';
import { Parts, pod } from './hull.js';
import { CABIN, cabinMaterial, makeCluster, makeRearView } from './cabin-kit.js';
import { PLAYER_VEHICLES } from './models.js';

const STYLE = { 7: 'naked', 8: 'scooter', 9: 'sport', 10: 'adventure', 11: 'cruiser' };
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const back = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));

/** The rider's view of motorcycle model `model` (7-11). */
export function makeHandlebars(model) {
    const style = STYLE[model] ?? 'naked', look = PLAYER_VEHICLES[model]?.bars ?? {};
    const { paint = '#c8102e', width = 0.72, rise = 0, screen = 0, eye = [-0.3, 1.46, 0] } = look, hw = width / 2;
    const group = new THREE.Group(), bars = new THREE.Group(), mat = cabinMaterial();
    const fixed = new Parts(), b = new Parts(), rear = makeRearView(), glass = [];
    const chrome = '#d3d6da', black = '#1c1d20', glove = CABIN.glove, sleeve = CABIN.sleeve;

    // ---- what stays put: the tank (or leg shield), a fairing or a screen, the headlamp ahead
    if (style === 'scooter') {
        // Leg shield seen from behind with its glove box, and the floorboard.
        const up = new THREE.Matrix4().makeRotationZ(1.83).setPosition(0.46, 0.3, 0);
        fixed.add('trim', pod([[0, -0.05, 0.03, 0.13], [0.2, -0.085, 0.035, 0.205], [0.45, -0.075, 0.03, 0.19], [0.7, -0.06, 0.04, 0.1]], { n: 3, M: 12, N: 7 }), up, paint);
        fixed.add('trim', pod([[0.02, 0.02, 0.05, 0.1], [0.2, 0.025, 0.06, 0.17], [0.45, 0.02, 0.055, 0.15], [0.62, 0.02, 0.05, 0.07]], { n: 4 }), up, '#2b2d31');
        fixed.box('trim', 0.4, 0.62, 0.0, 0.006, 0.06, 0.09, '#141516');                                  // glove box catch
        fixed.box('trim', 0.05, 0.3, 0, 0.6, 0.03, 0.34, '#26282b');                                     // floorboard
        for (let z = -0.12; z <= 0.13; z += 0.06) fixed.box('trim', 0.05, 0.318, z, 0.56, 0.006, 0.02, '#3a3d42');
    } else {
        // Tank: broad shoulders, a raised spine and its filler cap; narrow at the knees. The cruiser's is a teardrop.
        const t = style === 'cruiser' ? [[-0.2, 0.74, 0.86, 0.07], [0.0, 0.7, 0.95, 0.15], [0.25, 0.7, 0.99, 0.18], [0.45, 0.76, 0.95, 0.12], [0.55, 0.86, 0.9, 0.04]]
            : style === 'adventure' ? [[-0.14, 0.76, 0.88, 0.08], [0.0, 0.72, 0.98, 0.15], [0.2, 0.72, 1.04, 0.2], [0.36, 0.78, 1.0, 0.17], [0.44, 0.86, 0.94, 0.06]]
                : [[-0.14, 0.76, 0.85, 0.06], [0.0, 0.72, 0.94, 0.11], [0.2, 0.72, 1.0, 0.165], [0.34, 0.78, 0.97, 0.13], [0.42, 0.86, 0.91, 0.05]];
        fixed.add('trim', pod(t, { n: 2.5, M: 12, N: 8 }), new THREE.Matrix4(), paint);
        if (style !== 'cruiser') fixed.add('trim', pod([[-0.02, 0.9, 0.935, 0.03], [0.14, 0.94, 0.99, 0.045], [0.3, 0.94, 0.986, 0.035]], { n: 2.4, M: 8, N: 5 }), new THREE.Matrix4(), style === 'sport' ? '#ffffff' : CABIN.satin);
        const cap = style === 'cruiser' ? [0.08, 0.99] : [0.17, 0.998];
        fixed.add('trim', new THREE.CylinderGeometry(0.036, 0.04, 0.018, 20), at(cap[0], cap[1], style === 'cruiser' ? 0.08 : 0), '#c9ccd1');
        fixed.add('trim', new THREE.CylinderGeometry(0.012, 0.012, 0.006, 12), at(cap[0], cap[1] + 0.012, style === 'cruiser' ? 0.08 : 0), '#3a3d42');
    }
    if (style === 'sport') {
        // The inside of the fairing round the instruments, its air ducts, and the mirrors on its flanks.
        for (const s of [-1, 1]) {
            fixed.add('trim', pod([[0.44, 0.96, 1.12, 0.04], [0.56, 0.94, 1.22, 0.065], [0.7, 0.94, 1.2, 0.05]], { n: 3, M: 10, N: 6 }), at(0, 0, s * 0.25), paint);   // the fairing's flanks
            fixed.box('trim', 0.56, 1.08, s * 0.17, 0.1, 0.07, 0.06, '#0d0e0f');                     // ram-air duct
            fixed.rod('trim', [0.56, 1.2, s * 0.22], [0.5, 1.26, s * 0.33], 0.012, black);
            fixed.add('trim', pod([[0.44, -0.045, 0.045, 0.08], [0.47, -0.05, 0.05, 0.085], [0.52, -0.03, 0.03, 0.05]], { n: 3.4, M: 8, N: 4 }), at(0, 1.27, s * 0.35), paint);
            const m = rear.mirror(0.15, 0.08); m.position.set(0.437, 1.27, s * 0.35); m.quaternion.copy(back); glass.push(m);
        }
        fixed.add('trim', pod([[0.46, 0.98, 1.04, 0.19], [0.6, 0.98, 1.15, 0.24], [0.72, 0.98, 1.19, 0.2]], { n: 3, M: 18 }), new THREE.Matrix4(), '#18191b');   // the bare inner panel
    }
    if (screen) {
        const pane = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, screen, 18, 1, true, Math.PI / 2 - 0.62, 1.24), new THREE.MeshStandardMaterial({ color: '#9fb2bd', transparent: true, opacity: 0.2, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
        pane.position.set(0.34 + (style === 'sport' ? 0.24 : 0), 1.1 + rise + screen / 2 + (style === 'sport' ? 0.05 : 0), 0); pane.rotation.z = style === 'sport' ? 0.6 : 0.38;
        group.add(pane);
        if (style !== 'sport') fixed.add('trim', pod([[0.5, 1.0, 1.1, 0.2], [0.6, 1.0, 1.12, 0.19], [0.72, 1.0, 1.06, 0.12]], { n: 3, M: 18 }), at(0, rise, 0), paint);
    }
    if (style === 'cruiser') {
        // A chrome nacelle round the big headlamp ahead, and a chrome console on the tank with the dial in it.
        fixed.add('trim', pod([[0.6, 0.86, 1.06, 0.12], [0.72, 0.84, 1.1, 0.14], [0.82, 0.88, 1.05, 0.11]], { n: 2.2, M: 16, N: 6 }), new THREE.Matrix4(), chrome);
        fixed.add('trim', pod([[-0.06, 0.95, 1.0, 0.05], [0.1, 0.97, 1.03, 0.07], [0.3, 0.95, 1.01, 0.045]], { n: 2.6, M: 10, N: 6 }), new THREE.Matrix4(), chrome);
    }

    // ---- what turns with the fork, about the steering head
    const clip = style === 'sport';
    bars.position.set(0.44, 1.04 + rise + (clip ? 0.1 : 0), 0);
    const by = clip ? -0.11 : 0;                                                   // clip-ons sit under the top yoke
    b.block('trim', 0.02, -0.02, 0, 0.09, 0.035, 0.24, CABIN.lip, 0.012);         // top yoke, its nut and the fork caps
    b.add('trim', new THREE.CylinderGeometry(0.02, 0.02, 0.02, 6), at(0.015, 0.006, 0), '#9aa0a7');
    for (const s of [-1, 1]) b.add('trim', new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14), at(0.02, 0.005, s * 0.095), clip ? '#c9a02a' : '#9aa0a7');
    if (style === 'adventure' || style === 'cruiser') for (const s of [-1, 1]) b.rod('trim', [0.02, 0.0, s * 0.05], [style === 'cruiser' ? -0.02 : 0.0, 0.08, s * 0.05], 0.016, style === 'cruiser' ? chrome : black);   // risers
    const ry = style === 'adventure' ? 0.08 : style === 'cruiser' ? 0.08 : 0;
    const barColor = style === 'cruiser' ? chrome : style === 'naked' ? '#9aa0a7' : black;
    for (const s of [-1, 1]) {
        const g = style === 'cruiser' ? [-0.2, ry + 0.06, s * (hw - 0.06)] : [-0.03, by + ry, s * (hw - 0.06)];   // middle of the grip
        // The bar itself: clip-ons, a straight tube, a wide tapered bar, or swept back towards the rider.
        const pts = clip ? [[0.0, by, s * 0.12], [-0.01, by - 0.005, s * 0.2], [-0.045, by - 0.01, s * (hw + 0.005)]]
            : style === 'cruiser' ? [[-0.02, ry, s * 0.05], [0.0, ry + 0.02, s * 0.18], [-0.08, ry + 0.06, s * (hw - 0.04)], [-0.26, ry + 0.06, s * (hw + 0.0)]]
                : [[0.0, ry, s * 0.03], [0.0, ry + 0.012, s * 0.12], [0.005, ry + 0.01, s * (hw - 0.16)], [-0.045, ry, s * (hw + 0.005)]];
        b.tube('trim', pts, style === 'adventure' ? 0.016 : 0.0125, barColor, 14, 10);
        if (clip) b.block('trim', 0.0, by, s * 0.1, 0.05, 0.045, 0.04, black, 0.01);   // the clamp round the fork leg
        const dir = style === 'cruiser' ? [-1, 0, 0] : [-0.6, 0, s * 0.8], gl = 0.13;
        const gEnd = [g[0] + dir[0] * gl / 2, g[1], g[2] + dir[2] * gl / 2], gStart = [g[0] - dir[0] * gl / 2, g[1], g[2] - dir[2] * gl / 2];
        b.rod('trim', gStart, gEnd, 0.0185, '#131416', 0.0185, 12);
        const sw = [gStart[0] + 0.0, gStart[1] + 0.008, gStart[2]];
        b.block('trim', sw[0], sw[1], sw[2], 0.045, 0.045, 0.05, '#1c1d20', 0.012);                     // switchgear
        b.box('trim', sw[0] - 0.024, sw[1] + 0.012, sw[2], 0.004, 0.012, 0.016, s > 0 ? '#c8302c' : '#d9a92b');
        b.tube('trim', [[sw[0] + 0.025, sw[1] - 0.008, sw[2]], [g[0] + 0.07, g[1] - 0.004, g[2]], [gEnd[0] + 0.05, gEnd[1] - 0.01, gEnd[2]]], 0.0055, style === 'cruiser' ? chrome : '#b9bec4', 8, 6);   // lever
        if (style === 'adventure') {
            // A hand guard wrapped round the lever, from the bar end to the bar.
            b.tube('trim', [[gEnd[0], gEnd[1], gEnd[2] + s * 0.02], [g[0] + 0.12, g[1] + 0.02, s * (hw + 0.02)], [g[0] + 0.1, g[1] + 0.03, s * (hw - 0.18)]], 0.012, '#e9e9e6', 10, 6);
            b.box('trim', g[0] + 0.11, g[1] + 0.04, s * (hw - 0.05), 0.02, 0.09, 0.15, '#e9e9e6');
        }
        // Gloved hand: back of the hand, four fingers over the grip, a thumb under it, and the cuff.
        b.ball('trim', [g[0] - 0.012, g[1] + 0.018, g[2]], 0.04, glove, 0.95, 0.6, 1.05);
        for (let k = 0; k < 4; k++) b.tube('trim', [[g[0], g[1] + 0.028, g[2] + (k - 1.5) * 0.02], [g[0] + 0.034, g[1] + 0.018, g[2] + (k - 1.5) * 0.02], [g[0] + 0.03, g[1] - 0.016, g[2] + (k - 1.5) * 0.02]], 0.0105, k % 2 ? glove : '#4a443f', 5, 7);
        b.tube('trim', [[g[0] - 0.02, g[1] + 0.01, g[2] - s * 0.035], [g[0] + 0.005, g[1] - 0.018, g[2] - s * 0.055], [g[0] + 0.025, g[1] - 0.012, g[2] - s * 0.06]], 0.012, glove, 5, 7);
        b.rod('trim', [g[0] - 0.03, g[1] + 0.01, g[2]], [g[0] - 0.1, g[1], g[2] + s * 0.012], 0.034, CABIN.leather, 0.041, 8);
        b.rod('trim', [g[0] - 0.085, g[1] + 0.002, g[2] + s * 0.01], [-0.46, -0.06 - rise * 0.5, s * (hw + 0.05)], 0.04, sleeve, 0.062, 8);
        if (style !== 'sport') {
            // Mirror on its stalk: round and chrome on the cruiser, wide on the adventure bike; the scooter's come out of its cover.
            const tip = style === 'cruiser' ? [0.0, 0.3, s * 0.36] : style === 'scooter' ? [0.06, 0.2, s * 0.3] : [0.03, 0.19 + ry, s * 0.3];
            b.tube('trim', [[0.0, 0.02 + ry, s * (hw - 0.17)], [0.02, (tip[1] + ry) * 0.55, s * 0.27], tip], style === 'cruiser' ? 0.008 : 0.006, style === 'cruiser' ? chrome : '#1c1d20', 8, 7);
            const mw = style === 'adventure' ? 0.18 : 0.155, mh = style === 'cruiser' ? 0.11 : 0.085;
            b.add('trim', pod([[0.004, -mh * 0.62, mh * 0.62, mw * 0.57], [0.02, -mh * 0.65, mh * 0.65, mw * 0.58], [0.045, -mh * 0.41, mh * 0.41, mw * 0.39]], { n: style === 'cruiser' ? 2 : 3.4, M: 10, N: 4 }), at(tip[0] - 0.03, tip[1], tip[2]), style === 'cruiser' ? chrome : CABIN.dark);
            const m = rear.mirror(mw, mh); m.position.set(tip[0] - 0.028, tip[1], tip[2]); m.quaternion.copy(back); glass.push(m);
        }
    }
    if (style === 'scooter') {
        // The handlebar cover: the bars run inside it, the dial sits in its top.
        b.add('trim', pod([[-0.08, -0.04, 0.05, 0.12], [0.02, -0.06, 0.08, hw - 0.12], [0.12, -0.05, 0.06, hw - 0.18], [0.18, -0.02, 0.03, 0.08]], { n: 2.6, M: 14, N: 8 }), at(0, 0.0, 0), paint);
        b.add('trim', pod([[-0.06, -0.01, 0.075, 0.1], [0.04, -0.01, 0.085, 0.12], [0.1, -0.01, 0.07, 0.09]], { n: 3, M: 12, N: 6 }), at(0, 0.0, 0), '#1c1d20');
    } else if (style === 'adventure') {
        b.rod('trim', [0.08, 0.27, -0.14], [0.08, 0.27, 0.14], 0.01, black);                        // the crossbar a satnav clips to
        for (const s of [-1, 1]) b.rod('trim', [0.1, 0.1, s * 0.13], [0.08, 0.27, s * 0.13], 0.009, black);
        b.block('trim', 0.09, 0.325, 0.0, 0.03, 0.09, 0.15, '#111214', 0.01);
    }

    // ---- instruments: on the bars (most), in the scooter's cover, on the cruiser's tank
    const cl = { naked: [0.28, 0.105, 'lcd'], scooter: [0.18, 0.18, 'round'], sport: [0.26, 0.098, 'tft'], adventure: [0.3, 0.113, 'tft'], cruiser: [0.15, 0.15, 'round'] }[style];
    const cluster = makeCluster(cl[0], cl[1], cl[2]);
    if (style === 'cruiser') {
        cluster.mesh.position.set(0.1, 1.035, 0); cluster.mesh.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2 - 0.0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.25));
        group.add(cluster.mesh);
    } else if (style === 'sport') {
        // The display stays with the fairing.
        cluster.mesh.position.set(0.545, 1.155, 0); cluster.mesh.quaternion.copy(back).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.6));
        fixed.block('trim', 0.565, 1.15, 0, 0.05, 0.13, 0.3, '#0f1011', 0.02);
        group.add(cluster.mesh);
    } else {
        const y = style === 'scooter' ? 0.075 : style === 'adventure' ? 0.19 : 0.075 + ry, x = style === 'scooter' ? 0.03 : 0.055;
        if (style !== 'scooter') b.block('trim', x + 0.04, y - 0.003, 0, 0.075, cl[1] + 0.025, cl[0] + 0.03, CABIN.dark, 0.03);   // instrument housing
        cluster.mesh.position.set(x, y, 0); cluster.mesh.quaternion.copy(back).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), style === 'scooter' ? -0.5 : 0));
        bars.add(cluster.mesh);
    }
    bars.add(new THREE.Mesh(b.groups.trim.build(), mat), ...glass.filter(g => style !== 'sport'));
    group.add(new THREE.Mesh(fixed.groups.trim.build(), mat), bars);
    if (style === 'sport') group.add(...glass);
    group.visible = false;
    return {
        group, cluster, rt: rear.rt, glass, rearCam: rear.cam,
        eye, gaze: -0.12, rearEye: [-1.1, 1.3, 0], steer: a => { bars.rotation.y = -a; }
    };
}
