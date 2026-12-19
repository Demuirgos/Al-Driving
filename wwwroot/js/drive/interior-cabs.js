// The cabs of the vans, lorries and buses seen from the driver's seat. Their bodies are hidden while you sit inside, so each cab
// is drawn whole: walls and roof with the windows left open where the body's glass is (see addVan, addTruck and addBus in
// cars.js), the dashboard, the seats, and what is behind you (a bulkhead, a bunk, the saloon of a bus).

import { THREE, UP } from './core.js';
import { smooth, lerp } from './hull.js';
import { Kit, CABIN, V, M4, AZ, turn, cabinMaterial, carSeat, mountWheel, makeNavScreen, makeCluster, makeRearView, mirrorGlass } from './cabin-kit.js';

const AUTO = 0, CLUTCH = 2;

// ---------------------------------------------------------------- shared pieces

/**
 * One side of a cab at z: from the back wall xb to the windscreen line xf(y), floor yf to roof yr, with a window from x0 back to
 * its front edge w.front(y), between w.y0 and w.y1. The door's trim is added by the caller.
 */
function sideWithWindow(k, z, xb, xf, yf, yr, w, color, frame) {
    const q = (a, b, c, d, col = color) => k.skin([a[0], a[1], z], [b[0], b[1], z], [c[0], c[1], z], [d[0], d[1], z], col);
    q([xb, yf], [xf(yf), yf], [xf(w.y0), w.y0], [xb, w.y0]);
    q([xb, w.y0], [w.x0, w.y0], [w.x0, w.y1], [xb, w.y1]);
    q([w.front(w.y0), w.y0], [xf(w.y0), w.y0], [xf(w.y1), w.y1], [w.front(w.y1), w.y1]);
    q([xb, w.y1], [xf(w.y1), w.y1], [xf(yr), yr], [xb, yr]);
    k.frame([[w.x0, w.y0, z], [w.front(w.y0), w.y0, z], [w.front(w.y1), w.y1, z], [w.x0, w.y1, z]], 0.035, frame);
}

/** A long wall at z with rectangular openings [xa, xb, ya, yb] (windows, doors), each in a frame. */
function wallWithHoles(k, z, x0, x1, y0, y1, holes, color, frame, t = 0.04) {
    const xs = [...new Set([x0, x1, ...holes.flatMap(h => [h[0], h[1]])])].filter(x => x >= x0 && x <= x1).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) {
        const xa = xs[i], xb = xs[i + 1], xm = (xa + xb) / 2;
        let y = y0;
        for (const [ya, yb] of holes.filter(h => h[0] <= xm && h[1] >= xm).map(h => [h[2], h[3]]).sort((a, b) => a[0] - b[0])) {
            if (ya > y) k.skin([xa, y, z], [xb, y, z], [xb, ya, z], [xa, ya, z], color);
            y = Math.max(y, yb);
        }
        if (y < y1) k.skin([xa, y, z], [xb, y, z], [xb, y1, z], [xa, y1, z], color);
    }
    for (const [xa, xb, ya, yb] of holes) k.frame([[xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z]], t, frame);
}

/** The front of a cab: a wall following xf(y) across the cab, with the windscreen [z0, z1, y0, y1] left open in its frame. */
function frontWall(k, xf, zi, yf, yr, ws, color, frame) {
    const [z0, z1, y0, y1] = ws, p = (z, y) => [xf(y), y, z];
    k.skin(p(-zi, yf), p(zi, yf), p(zi, y0), p(-zi, y0), color);
    k.skin(p(-zi, y1), p(zi, y1), p(zi, yr), p(-zi, yr), color);
    k.skin(p(-zi, y0), p(z0, y0), p(z0, y1), p(-zi, y1), color);
    k.skin(p(z1, y0), p(zi, y0), p(zi, y1), p(z1, y1), color);
    k.frame([p(z0, y0), p(z1, y0), p(z1, y1), p(z0, y1)], 0.045, frame);
}

/** A dashboard swept across z through sections section(z) of [x, y] points; one colour per strip. */
function dash(k, zs, section, colors) { k.sweep(zs.map(z => section(z).map(([x, y]) => [x, y, z])), colors); }

/** A cowl over the instruments at (x, y, z): arched sections, open towards the driver. */
function binnacle(k, x, y, z, r, h, C) {
    const arch = (dx, rr, hh) => Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI * (1 - i / 8), cs = Math.cos(a), sn = Math.sin(a);
        return [x + dx, y + hh * Math.pow(sn, 0.62), z + rr * Math.sign(cs) * Math.pow(Math.abs(cs), 0.75)];
    });
    k.sweep([arch(0.25, r * 1.1, h * 0.55), arch(0.12, r * 1.04, h * 0.92), arch(0, r, h)], C.top);
    k.sweep([arch(0, r, h), arch(-0.008, r * 0.92, h * 0.9)], C.lip);
    k.sweep([arch(-0.008, r * 0.92, h * 0.9), arch(0.1, r * 0.9, h * 0.85)], C.dark);
}

/** The quaternion of a panel facing the driver, leaned back by `tilt` from vertical. */
const facing = tilt => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(V(Math.sin(tilt), Math.cos(tilt), 0), V(-Math.cos(tilt), Math.sin(tilt), 0)), V(Math.sin(tilt), Math.cos(tilt), 0), V(-Math.cos(tilt), Math.sin(tilt), 0)));

/** A big two-glass door mirror (a main glass over a wide-angle one) in its housing; returns its glasses. */
function doorMirror(k, rear, C, x, y, z, s, { w = 0.2, h = 0.5, split = 0.62, color = C.dark } = {}) {
    const back = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), V(-0.97, 0, -s * 0.24).normalize());
    k.plate(x + 0.04, y, z, 0.09, h, w, 0.03, color, back);
    const hm = h * split - 0.03, hw = h * (1 - split) - 0.03;
    return [mirrorGlass(rear, w - 0.04, hm, [x - 0.008, y + h / 2 - 0.02 - hm / 2, z], s * 0.24), mirrorGlass(rear, w - 0.04, hw, [x - 0.008, y - h / 2 + 0.02 + hw / 2, z], s * 0.24)];
}

/** A floor-hinged pedal set at x on floor y in front of the driver at drv: a clutch only with the clutch gearbox. */
function pedals(k, C, x, y, drv, gearbox, big = 1) {
    const set = gearbox === CLUTCH ? [[-0.14, 0.07], [0.0, 0.09], [0.15, 0.06]] : [[-0.04, 0.13], [0.15, 0.06]];
    for (const [dz, w] of set) {
        k.bar([x + 0.06, y + 0.02, drv + dz], [x - 0.02, y + 0.12 * big, drv + dz], 0.016, C.satin);
        k.plate(x - 0.03, y + 0.12 * big, drv + dz, 0.014, 0.14 * big, w * big, 0.01, C.dark, turn(AZ, -0.9));
    }
}

// ---------------------------------------------------------------- the van

/**
 * A panel van's cab: you sit upright and high, the windscreen runs far forward over a deep dashboard with open trays on top,
 * the gear lever comes out of the dash, there is a two-seat bench beside you and a bulkhead behind, and big two-glass mirrors.
 */
function vanCab(L, W, gearbox) {
    const h = L / 2, C = { ...CABIN, top: '#3a3c3f', lip: '#2b2d30', mid: '#4d5054', low: '#5c5f63', card: '#686b6f', seat: '#3a3c40', insert: '#4d5560', carpet: '#2a2b2d', liner: '#bcb9b2', pillar: '#a8a59e', body: '#f4f4f1' };
    const zi = W / 2 - 0.08, drv = -0.5, yf = 0.62, yr = 2.06, xb = 0.26;
    const A = [h - 0.66, 1.18], B = [h - 1.52, 2.02];                                   // the windscreen's base and top, inside
    const xf = y => y <= A[1] ? A[0] + 0.02 : y >= B[1] ? B[0] : lerp(A[0], B[0], (y - A[1]) / (B[1] - A[1]));
    const sx = 1.06, sy = 0.55, eye = [-0.35 + sx, 1.2 + sy, drv];
    const k = new Kit(eye), group = new THREE.Group();

    // ---- shell: floor, bulkhead, roof with a shelf over the windscreen, sides with the door windows
    k.box((xb + A[0]) / 2, yf, 0, A[0] - xb, 0.02, 2 * zi, C.carpet);
    k.skin([1.62, yf, -zi], [1.62, yf, zi], [A[0], 1.0, zi], [A[0], 1.0, -zi], C.carpet);
    k.box(xb - 0.02, (yf + yr) / 2, 0, 0.04, yr - yf, 2 * zi, C.card);
    k.box((xb + B[0]) / 2, yr, 0, B[0] - xb + 0.05, 0.02, 2 * zi, C.liner);
    k.box(B[0] - 0.18, yr - 0.14, 0, 0.36, 0.02, 2 * zi - 0.1, C.card); k.box(B[0] - 0.36, yr - 0.11, 0, 0.02, 0.07, 2 * zi - 0.1, C.mid);   // the shelf and its lip
    for (const s of [-1, 1]) {
        const z = s * zi;
        sideWithWindow(k, z, xb, xf, yf, yr, { x0: 0.94, y0: 1.2, y1: 1.9, front: y => xf(y) - 0.09 }, C.pillar, C.dark);
        k.bar([A[0] + 0.01, A[1], s * (zi - 0.03)], [B[0], B[1], s * (zi - 0.05)], 0.09, C.pillar, 0.06);   // A-pillar
        // Door card: a big bin, an armrest with the window switch, the handle.
        k.box(1.3, 0.85, s * (zi - 0.04), 0.7, 0.18, 0.08, C.low);
        k.box(1.25, 1.1, s * (zi - 0.05), 0.5, 0.05, 0.1, C.mid);
        k.box(1.38, 1.13, s * (zi - 0.07), 0.08, 0.012, 0.03, C.dark);
        k.box(1.55, 1.15, s * (zi - 0.03), 0.12, 0.03, 0.02, C.satin);
    }
    frontWall(k, xf, zi, yf, yr, [-zi + 0.06, zi - 0.06, A[1] + 0.02, B[1] - 0.02], C.top, C.dark);

    // ---- dashboard: deep, with trays on top, the binnacle, a radio screen, the gear lever in the dash
    const section = z => {
        const w = 0.06 * (Math.abs(z) / zi) ** 4;
        return [[A[0] + 0.02, A[1]], [1.74, 1.34], [1.54, 1.41], [1.46, 1.39], [1.42, 1.31], [1.44, 1.2], [1.43, 1.08], [1.48, 0.93], [1.64, 0.74], [1.76, yf]].map(([x, y], i) => [i ? x - w : x, y]);
    };
    const zs = [-zi, -0.75, drv - 0.2, drv, drv + 0.2, -0.1, 0.1, 0.35, 0.6, zi];
    dash(k, zs, section, [C.top, C.top, C.top, C.lip, C.mid, C.mid, C.mid, C.low, C.low]);
    for (const [z0, z1] of [[-0.12, 0.25], [0.32, 0.78]]) { k.box(1.66, 1.375, (z0 + z1) / 2, 0.2, 0.03, z1 - z0, C.dark); k.box(1.66, 1.392, (z0 + z1) / 2, 0.18, 0.004, z1 - z0 - 0.02, '#17181a'); }
    binnacle(k, 1.49, 1.36, drv, 0.22, 0.13, C);
    const sq = facing(0.25), nav = makeNavScreen(0.18, 0.1);
    k.plate(1.425, 1.24, 0.08, 0.02, 0.12, 0.2, 0.01, C.dark, turn(AZ, -0.25));
    nav.mesh.position.set(1.413, 1.243, 0.08); nav.mesh.quaternion.copy(sq);
    group.add(nav.mesh);
    for (const z of [-0.0, 0.08, 0.16]) { k.round(1.43, 1.13, z, 0.026, 0.02, C.dark, null, 12); k.round(1.415, 1.13, z, 0.022, 0.02, C.mid, null, 12); }
    for (const z of [-zi + 0.12, zi - 0.12, 0.3]) { k.plate(1.44, 1.3, z, 0.016, 0.07, 0.1, 0.008, C.satin); k.plate(1.435, 1.3, z, 0.018, 0.058, 0.088, 0.005, C.dark); }
    if (gearbox === AUTO) { k.round(1.44, 1.03, -0.12, 0.034, 0.03, C.satin, null, 16); k.round(1.425, 1.03, -0.12, 0.028, 0.012, C.dark, null, 16); }
    else { k.plate(1.445, 1.0, -0.12, 0.02, 0.1, 0.1, 0.02, C.leather); k.rod([1.44, 1.0, -0.12], [1.3, 1.18, -0.12], 0.012, C.satin); k.ball([1.29, 1.2, -0.12], 0.028, C.leather); }
    k.bar([0.85, yf + 0.1, -0.08], [0.65, yf + 0.25, -0.08], 0.03, C.leather, 0.03);           // handbrake between the seats
    pedals(k, C, 1.5, yf, drv, gearbox);

    // ---- the two-seat bench beside you
    carSeat(k, 0.62, { x: sx, y: sy, cushion: C.insert, bolster: C.seat, post: C.satin, width: 0.18, lean: 0.12, back: 0.62 });
    carSeat(k, 0.18, { x: sx + 0.03, y: sy - 0.02, cushion: C.insert, bolster: C.seat, post: C.satin, width: 0.15, lean: 0.12, back: 0.58 });

    const rear = makeRearView(), glass = [];
    for (const s of [-1, 1]) glass.push(...doorMirror(k, rear, C, h - 0.74, 1.38, s * (W / 2 + 0.13), s, { w: 0.2, h: 0.34 }));
    const mat = cabinMaterial();
    group.add(new THREE.Mesh(k.build(), mat));
    const wheel = mountWheel(group, mat, 'van', C, [1.34, 1.44, drv], 0.6, 4.7, { length: 0.22 });
    const cluster = makeCluster(0.34, 0.127, 'analog');
    cluster.mesh.position.set(1.52, 1.42, drv); cluster.mesh.quaternion.copy(facing(0.5));
    group.add(cluster.mesh, ...glass);
    group.visible = false;
    return { group, cluster, nav, rt: rear.rt, glass, rearCam: rear.cam, eye, rearEye: [-L / 2, 1.9, 0], steer: wheel.steer };
}

// ---------------------------------------------------------------- lorries

/**
 * A cab-over lorry: high over the front wheels behind a near-vertical windscreen, a wraparound dashboard with a switch panel
 * angled at you, a big wheel laid nearly flat, an overhead console with the tachograph, seats on air springs. The rigid lorry
 * has a day cab with a middle seat on the engine hump; the heavy one a flat floor and a bunk behind the seats.
 */
function truckCab(L, W, gearbox, heavy) {
    const h = L / 2, C = heavy
        ? { ...CABIN, top: '#2e3034', lip: '#232528', mid: '#45484d', low: '#55585e', card: '#6b6e73', seat: '#2f3134', insert: '#4a4f57', carpet: '#26272a', liner: '#9fa2a6', pillar: '#8d9095', body: '#f4f4f1' }
        : { ...CABIN, top: '#36383c', lip: '#2a2c2f', mid: '#4f5256', low: '#606368', card: '#72757a', seat: '#36383b', insert: '#57606a', carpet: '#2a2b2d', liner: '#b3b0a9', pillar: '#a19e97', body: '#f4f4f1' };
    const zi = W / 2 - 0.08, drv = -0.6, yf = 1.05, yr = 2.6, xb = h - 1.9;
    const xf = y => h - 0.1 - 0.42 * Math.max(0, (y - 0.66) / 2.06 - 0.38) ** 1.5;
    const sx = h - 0.96, sy = 0.965, eye = [h - 1.28, 2.12, drv];
    const k = new Kit(eye), group = new THREE.Group();

    // ---- shell
    k.box((xb + h - 0.1) / 2, yf, 0, h - 0.1 - xb, 0.02, 2 * zi, C.carpet);
    if (!heavy) k.block([xb + 0.3, xb + 0.4, h - 0.5, h - 0.4].map(x => ({ x, yb: yf, yt: yf + 0.3, hw: 0.36 })), C.carpet, 0);   // the engine hump
    k.box(xb - 0.02, (yf + yr) / 2, 0, 0.04, yr - yf, 2 * zi, C.card);
    k.box((xb + xf(yr)) / 2, yr, 0, xf(yr) - xb, 0.02, 2 * zi, C.liner);
    k.box(h - 1.1, yr - 0.005, 0, 0.6, 0.012, 0.6, C.lip);                                    // roof hatch
    for (const s of [-1, 1]) {
        const z = s * zi;
        sideWithWindow(k, z, xb, xf, yf, yr, { x0: h - 1.22, y0: 1.68, y1: 2.34, front: y => lerp(h - 0.3, h - 0.48, (y - 1.68) / 0.66) }, C.pillar, C.dark);
        k.box(h - 0.85, 1.48, s * (zi - 0.04), 0.7, 0.2, 0.08, C.low);                        // door bin
        k.box(h - 0.9, 1.62, s * (zi - 0.05), 0.46, 0.05, 0.1, C.mid);                         // armrest
        k.box(h - 0.78, 1.65, s * (zi - 0.07), 0.12, 0.012, 0.04, C.dark);
        k.tube([[h - 1.36, 1.5, s * (zi - 0.05)], [h - 1.4, 1.9, s * (zi - 0.08)], [h - 1.36, 2.25, s * (zi - 0.05)]], 0.016, C.satin, 10, 6);   // grab handle by the door
    }
    frontWall(k, xf, zi, yf, yr, [-W * 0.45 + 0.04, W * 0.45 - 0.04, 1.64, 2.4], C.top, C.dark);
    // Overhead console across the front: lockers, the tachograph and the radio in the middle.
    k.box(h - 0.5, 2.5, 0, 0.36, 0.18, 2 * zi - 0.1, C.top);
    for (const z of [-0.75, -0.3, 0.3, 0.75]) k.box(h - 0.685, 2.5, z, 0.006, 0.14, 0.38, C.lip);
    k.box(h - 0.69, 2.5, 0, 0.01, 0.06, 0.18, '#0c0d0e'); k.box(h - 0.695, 2.5, -0.04, 0.004, 0.025, 0.06, '#5fd36a');
    k.box(h - 0.69, 2.44, 0, 0.01, 0.04, 0.18, '#0c0d0e');
    for (const s of [-1, 1]) k.plate(h - 0.72, 2.36, s * 0.55, 0.2, 0.014, 0.5, 0.004, C.liner, turn(AZ, 0.2));   // visors

    // ---- dashboard: wrapped round, its middle swung towards the driver, a switch wing beside the wheel
    const swing = z => 0.16 * smooth(1 - Math.abs(z - 0.0) / 0.55);
    const section = z => [[xf(1.6) - 0.02, 1.6], [h - 0.32, 1.74], [h - 0.5, 1.8], [h - 0.6, 1.78], [h - 0.64, 1.7], [h - 0.62, 1.55], [h - 0.58, 1.4], [h - 0.45, yf]].map(([x, y], i) => [i ? x - swing(z) * (i > 1 ? 1 : 0.4) : x, y]);
    const zs = [-zi, -1.0, drv - 0.25, drv, drv + 0.25, -0.15, 0.15, 0.5, 0.85, zi];
    dash(k, zs, section, [C.top, C.top, C.lip, C.mid, C.mid, C.mid, C.low]);
    binnacle(k, h - 0.66, 1.8, drv, 0.26, 0.15, C);
    // The wing: a panel of rocker switches, the parking-brake valve (yellow) and the gear selector of an automated box.
    const wq = turn(UP, 0.5).multiply(turn(AZ, -0.35)), wx = h - 0.78, wz = drv + 0.48;
    k.tilted(wx, 1.6, wz, 0.06, 0.32, 0.32, wq, C.mid);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) k.tilted(wx - 0.035, 1.68 - r * 0.07, wz - 0.11 + c * 0.07, 0.012, 0.04, 0.025, wq, c === 0 && r === 0 ? C.red : C.dark);
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 4), M4(wx - 0.05, 1.47, wz + 0.04, turn(AZ, Math.PI / 2 - 0.35)), '#f2c230');
    if (gearbox === AUTO) { k.add(new THREE.CylinderGeometry(0.04, 0.045, 0.04, 16), M4(wx - 0.04, 1.47, wz - 0.08, turn(AZ, Math.PI / 2 - 0.35)), C.satin); }
    const nav = makeNavScreen(0.2, 0.113);
    k.plate(h - 0.67, 1.66, 0.05, 0.02, 0.13, 0.22, 0.01, C.dark, turn(AZ, -0.2));
    nav.mesh.position.set(h - 0.683, 1.662, 0.05); nav.mesh.quaternion.copy(facing(0.2));
    group.add(nav.mesh);
    for (const z of [0.4, 0.7]) { k.plate(h - 0.63, 1.72, z, 0.016, 0.08, 0.13, 0.008, C.satin); k.plate(h - 0.637, 1.72, z, 0.018, 0.066, 0.118, 0.005, C.dark); }
    if (gearbox !== AUTO) {
        // A long lever by the seat; the heavy lorry's has the range and splitter switches on the knob.
        const g0 = [h - 1.02, yf + (heavy ? 0.02 : 0.3), drv + 0.4], g1 = [h - 1.12, yf + 0.78, drv + 0.38];
        k.add(new THREE.CylinderGeometry(0.02, 0.07, 0.1, 4).rotateY(Math.PI / 4), M4(g0[0], g0[1] + 0.05, g0[2]), C.leather);
        k.rod(g0, g1, 0.013, C.satin); k.ball(g1, 0.035, C.leather, 1, 1.3, 1);
        if (heavy) { k.box(g1[0] - 0.035, g1[1] + 0.01, g1[2], 0.01, 0.025, 0.02, '#c9ccd1'); k.box(g1[0] - 0.01, g1[1] + 0.045, g1[2], 0.03, 0.01, 0.02, '#c9ccd1'); }
    }
    pedals(k, C, h - 0.62, yf, drv, gearbox, 1.2);

    // ---- seats on air springs, the middle seat (rigid) or the bunk (heavy)
    const spring = z => { k.box(sx - 0.36, yf + 0.15, z, 0.4, 0.28, 0.34, C.dark); k.box(sx - 0.36, yf + 0.2, z, 0.3, 0.12, 0.3, '#151617'); };
    spring(-drv);
    carSeat(k, -drv, { x: sx, y: sy, cushion: C.insert, bolster: C.seat, post: C.satin, width: 0.2, lean: 0.14, back: 0.68 });
    for (const z of [-drv - 0.27, drv + 0.27]) k.bar([sx - 0.62, sy + 0.82, z], [sx - 0.25, sy + 0.82, z], 0.04, C.seat, 0.05);   // armrests
    if (heavy) {
        k.box(xb + 0.3, 1.58, 0, 0.58, 0.14, 2 * zi - 0.02, C.insert);
        k.box(xb + 0.3, 1.38, 0, 0.58, 0.28, 2 * zi - 0.02, C.card);
        k.bar([xb + 0.62, yr - 0.04, -zi], [xb + 0.62, yr - 0.04, zi], 0.015, C.satin);
        for (const s of [-1, 1]) k.box(xb + 0.62, (yr + 1.7) / 2, s * (zi - 0.12), 0.03, yr - 1.7, 0.22, '#3d4048');   // curtains drawn back
    } else carSeat(k, 0, { x: sx - 0.05, y: sy + 0.1, cushion: C.insert, bolster: C.seat, post: C.satin, width: 0.15, lean: 0.1, back: 0.5, head: false });

    const rear = makeRearView(), glass = [];
    for (const s of [-1, 1]) glass.push(...doorMirror(k, rear, C, h - 0.12, 2.08, s * (W / 2 + 0.2), s, { w: 0.2, h: 0.56 }));
    // The front mirror over the passenger's corner, to see the kerb in front of the cab.
    k.rod([h - 0.2, 2.62, 0.75], [h + 0.15, 2.66, 0.9], 0.016, C.dark);
    k.plate(h + 0.16, 2.56, 0.9, 0.06, 0.2, 0.28, 0.03, C.dark, turn(AZ, 0.6));
    const mat = cabinMaterial();
    group.add(new THREE.Mesh(k.build(), mat));
    const wheel = mountWheel(group, mat, 'truck', C, [h - 0.88, 1.76, drv], 0.98, 4.7, { length: 0.34, r: 0.06 });
    const cluster = makeCluster(0.42, 0.158, 'truck');
    cluster.mesh.position.set(h - 0.68, 1.86, drv); cluster.mesh.quaternion.copy(facing(0.42));
    group.add(cluster.mesh, ...glass);
    group.visible = false;
    return { group, cluster, nav, rt: rear.rt, glass, rearCam: rear.cam, eye, rearEye: [-L / 2, 1.9, 0], steer: wheel.steer };
}

// ---------------------------------------------------------------- buses

/**
 * A bus seen from the driver's seat: a raised platform behind a panoramic windscreen, a wraparound console with the door
 * buttons on its left, a big wheel laid nearly flat, a glazed partition and the ticket machine on your right, the entrance
 * doors beside you, and behind you the saloon: seats in pairs, poles and rails (the city bus), coach seats under parcel racks
 * (the minibus), the window band either side.
 */
function busCab(L, W, gearbox, city) {
    const h = L / 2, C = city
        ? { ...CABIN, top: '#34363a', lip: '#27292c', mid: '#4b4e52', low: '#5e6166', card: '#c9cbc8', seat: '#244a85', insert: '#2f5ea6', carpet: '#5b5f63', liner: '#e3e2dd', pillar: '#cfd0cc', body: '#f2f1ec', pole: '#f2b705' }
        : { ...CABIN, top: '#34363a', lip: '#27292c', mid: '#4b4e52', low: '#5e6166', card: '#bdbbb4', seat: '#3a3d44', insert: '#5a3348', carpet: '#3c3e42', liner: '#d6d4cd', pillar: '#c3c1ba', body: '#f2f1ec', pole: '#b9bec4' };
    const zi = W / 2 - 0.07, yf = 0.36, yd = 0.66, yr = 2.82, drv = -(zi - 0.58);
    const xf = y => h - 0.1 - 0.13 * Math.max(0, (y - 0.3) / 2.7 - 0.38) ** 1.5;
    const xr = -h + (L > 9.5 ? 2.75 : 2.1), xa = h - 2.35, doors = [h - 1.0, L > 9.5 ? -0.55 : -0.2], dw = 0.62;
    const eye = [h - 1.5, 1.92, drv];
    const k = new Kit(eye), group = new THREE.Group();

    // ---- shell: floor, the driver's platform, ceiling, walls with the window band and the doors, the back
    k.box(0, yf, 0, L - 0.3, 0.02, 2 * zi, C.carpet);
    k.box(h - 0.95, yd, -(zi + 0.15) / 2 - 0.0, 1.5, 0.02, zi - 0.15, '#3a3c40');
    k.skin([h - 1.7, yf, -zi], [h - 1.7, yf, -0.15], [h - 1.7, yd, -0.15], [h - 1.7, yd, -zi], '#2c2e31');
    k.box(0, yr, 0, L - 0.3, 0.02, 2 * zi, C.liner);
    for (const s of [-1, 1]) k.box(0, yr - 0.02, s * (zi - 0.32), L - 0.6, 0.012, 0.12, '#fbfaf2');         // light strips
    const g0 = 1.42, g1 = 2.46, n = Math.round((L - 1.4) / 1.5), a = -h + 0.36, b = h - 0.95;
    const panes = Array.from({ length: n }, (_, i) => [lerp(a, b, i / n) + 0.025, lerp(a, b, (i + 1) / n) - 0.025, g0, g1]);
    wallWithHoles(k, -zi, -h + 0.15, xf(1.0) - 0.02, yf, yr, [...panes, [b + 0.03, h - 0.24, g0 - 0.02, g1]], C.card, C.dark);
    const doorHoles = doors.map(d => [d - dw, d + dw, yf + 0.02, 2.45]);
    wallWithHoles(k, zi, -h + 0.15, xf(1.0) - 0.02, yf, yr, [...panes.filter(p => doors.every(d => p[1] < d - dw || p[0] > d + dw)), ...doorHoles], C.card, C.dark);
    for (const d of doors) for (const q of [-1, 1]) k.frame([[d + q * 0.03, yf + 0.06, zi - 0.03], [d + q * (dw - 0.04), yf + 0.06, zi - 0.03], [d + q * (dw - 0.04), 2.4, zi - 0.03], [d + q * 0.03, 2.4, zi - 0.03]], 0.035, '#22242a');
    frontWall(k, xf, zi, yf, yr, [-zi + 0.08, zi - 0.08, 1.14, 2.48], C.top, C.dark);
    k.box(xf(2.7) - 0.15, 2.66, 0, 0.3, 0.3, 2 * zi - 0.2, C.top);                             // the destination blind's box
    k.skin([-h + 0.15, yf, -zi], [-h + 0.15, yf, zi], [-h + 0.15, yr, zi], [-h + 0.15, yr, -zi], C.card);
    k.frame([[-h + 0.16, 1.65, -W * 0.36], [-h + 0.16, 1.65, W * 0.36], [-h + 0.16, 2.45, W * 0.35], [-h + 0.16, 2.45, -W * 0.35]], 0.04, C.dark);
    for (const x of [xa, xr]) for (const s of [-1, 1]) k.block([x - 0.62, x - 0.55, x + 0.55, x + 0.62].map(px => ({ x: px, yb: yf, yt: 0.95, hw: 0.24 })), C.low, s * (zi - 0.24));   // wheel arches

    // ---- the driver's console: wrapped round from the left wall, the door buttons, a low dash on the passenger side
    const section = z => {
        const low = smooth((z - 0.05) / 0.3);
        return [[xf(1.12) - 0.02, 1.12], [h - 0.3, 1.18 - 0.1 * low], [h - 0.5, 1.2 - 0.12 * low], [h - 0.62 + 0.2 * low, 1.16 - 0.1 * low], [h - 0.66 + 0.2 * low, 1.05 - 0.05 * low], [h - 0.62 + 0.2 * low, 0.9], [h - 0.5 + 0.2 * low, yd - 0.3 * low]];
    };
    const zs = [-zi, -zi + 0.2, drv - 0.25, drv, drv + 0.25, 0.0, 0.2, 0.5, zi];
    dash(k, zs, section, [C.top, C.lip, C.mid, C.mid, C.low, C.low]);
    binnacle(k, h - 0.66, 1.18, drv, 0.25, 0.13, C);
    // Side console along the left wall, its rows of buttons (doors, kneeling, ramp, heating).
    k.block([h - 1.4, h - 1.35, h - 0.7, h - 0.65].map(x => ({ x, yb: yd, yt: 1.08, hw: 0.11 })), C.top, -zi + 0.12);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) k.box(h - 1.25 + c * 0.09, 1.085, -zi + 0.08 + r * 0.07, 0.05, 0.012, 0.04, [C.green, '#e8e8e8', '#e8e8e8', C.amber, C.dark, C.red][c]);
    // A wing of door buttons to the right of the wheel.
    const wq = turn(UP, 0.55).multiply(turn(AZ, -0.5)), wx = h - 0.82, wz = drv + 0.5;
    k.tilted(wx, 1.08, wz, 0.05, 0.22, 0.3, wq, C.mid);
    for (let c = 0; c < 3; c++) k.round(wx - 0.035, 1.1, wz - 0.08 + c * 0.08, 0.025, 0.02, [C.green, C.amber, C.red][c], wq, 12);
    if (gearbox === AUTO) for (let i = 0; i < 4; i++) k.tilted(wx - 0.03, 1.0, wz - 0.1 + i * 0.065, 0.01, 0.035, 0.05, wq, i === 2 ? '#e8e8e8' : C.dark);   // D N R buttons
    else { k.rod([h - 1.2, yd, drv + 0.42], [h - 1.28, yd + 0.6, drv + 0.42], 0.013, C.satin); k.ball([h - 1.29, yd + 0.62, drv + 0.42], 0.034, C.leather); }
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 4), M4(wx - 0.03, 0.96, wz + 0.12, turn(AZ, Math.PI / 2 - 0.5)), '#f2c230');
    pedals(k, C, h - 0.6, yd, drv, gearbox, 1.2);
    // The partition at your right, glazed above the waist, and the ticket machine on its post.
    k.box(h - 1.35, (yf + 1.2) / 2, -0.12, 0.7, 1.2 - yf, 0.03, C.lip);
    k.frame([[h - 1.7, 1.22, -0.12], [h - 1.0, 1.22, -0.12], [h - 1.0, 1.85, -0.12], [h - 1.7, 1.85, -0.12]], 0.035, C.pole);
    k.rod([h - 0.95, yf, -0.02], [h - 0.95, 1.1, -0.02], 0.025, C.mid);
    k.block([h - 1.08, h - 1.05, h - 0.85, h - 0.82].map(x => ({ x, yb: 1.1, yt: 1.38, hw: 0.11 })), '#2b2d30', -0.02);
    k.box(h - 1.083, 1.3, -0.02, 0.005, 0.08, 0.12, '#3e7fbf'); k.box(h - 1.083, 1.17, -0.02, 0.005, 0.05, 0.1, '#14161a');

    // ---- the saloon behind: seats in pairs (raised over the wheels), poles and rails, stop buttons, parcel racks
    const seat = (x, z, y = yf) => {
        k.block([x - 0.22, x - 0.2, x + 0.18, x + 0.2].map(px => ({ x: px, yb: y + 0.32, yt: y + 0.44, hw: 0.2 })), C.insert, z);
        k.box(x, y + 0.18, z, 0.3, 0.3, 0.3, C.low);
        const top = city ? 0.62 : 0.8, q = turn(AZ, Math.PI / 2 + 0.12);
        k.block([0, 0.03, top - 0.05, top].map(px => ({ x: px, yb: -0.05, yt: 0.04, hw: 0.2 })), C.seat, z, q, x - 0.22, y + 0.42);
        if (city) k.tube([[x - 0.3, y + 1.02, z - 0.12], [x - 0.32, y + 1.08, z], [x - 0.3, y + 1.02, z + 0.12]], 0.012, C.pole, 8, 6);
        else k.box(x - 0.31, y + 1.12, z, 0.04, 0.14, 0.34, '#f1efe8');                         // headrest cover
    };
    const pitch = city ? 0.78 : 0.82, zA = zi - 0.24, zB = zi - 0.66;
    for (let x = h - 2.25; x > -h + 0.9; x -= pitch) {
        const overArch = [xa, xr].some(c => Math.abs(x - c) < 0.62), atDoor = d => Math.abs(x - d) < dw + 0.25;
        for (const s of [-1, 1]) {
            if (s > 0 && doors.some(atDoor)) continue;
            if (city && s < 0 && Math.abs(x - doors[1]) < 1.0) continue;                           // the buggy and wheelchair bay
            const y = overArch ? yf + 0.42 : yf;
            seat(x, s * zA, y); seat(x, s * zB, y);
        }
    }
    for (const z of [-0.5, -0.17, 0.17, 0.5]) seat(-h + 0.55, z * zi / 0.62, yf + 0.25);                  // the back row, raised
    if (city) {
        for (const s of [-1, 1]) k.rod([-h + 0.4, yr - 0.12, s * 0.32], [h - 1.9, yr - 0.12, s * 0.32], 0.016, C.pole, 8);
        for (let x = h - 2.6, i = 0; x > -h + 1.2; x -= pitch * 2, i++)
            for (const s of [-1, 1]) {
                const z = s * 0.32;
                k.rod([x, yf, z], [x, yr - 0.12, z], 0.017, C.pole, 8);
                if (i % 2 === 0) k.box(x, 1.45, z - s * 0.02, 0.05, 0.07, 0.04, C.red);
            }
    } else for (const s of [-1, 1]) {
        k.box(-0.2, 2.42, s * (zi - 0.25), L - 3.4, 0.03, 0.46, C.top);                        // parcel racks
        k.box(-0.2, 2.38, s * (zi - 0.48), L - 3.4, 0.08, 0.03, C.lip);
    }
    for (const d of doors) for (const q of [-1, 1]) k.rod([d + q * (dw + 0.08), yf, zi - 0.15], [d + q * (dw + 0.08), yr, zi - 0.15], 0.018, C.pole, 8);

    // ---- mirrors on their long arms, seen through the top corners of the windscreen
    const rear = makeRearView(), glass = [];
    for (const s of [-1, 1]) {
        k.tube([[h - 0.35, yr - 0.02, s * (W / 2 - 0.14)], [h + 0.12, 2.88, s * (W / 2 + 0.04)], [h + 0.2, 2.58, s * (W / 2 + 0.1)]], 0.025, C.dark, 8, 6);
        glass.push(...doorMirror(k, rear, C, h + 0.16, 2.28, s * (W / 2 + 0.1), s, { w: 0.22, h: 0.46 }));
    }
    const mat = cabinMaterial();
    group.add(new THREE.Mesh(k.build(), mat));
    const wheel = mountWheel(group, mat, 'bus', C, [h - 0.92, 1.36, drv], 1.18, 4.3, { length: 0.4, r: 0.065 });
    const cluster = makeCluster(0.42, 0.158, 'bus');
    cluster.mesh.position.set(h - 0.66, 1.25, drv); cluster.mesh.quaternion.copy(facing(0.62));
    group.add(cluster.mesh, ...glass);
    group.visible = false;
    return { group, cluster, nav: null, rt: rear.rt, glass, rearCam: rear.cam, eye, rearEye: [-L / 2, 1.9, 0], steer: wheel.steer };
}

/** The cab of model 4 (van), 5 and 12 (lorries), 6 and 13 (buses). */
export function cabInterior(model, L, W, gearbox) {
    if (model === 4) return vanCab(L, W, gearbox);
    if (model === 5 || model === 12) return truckCab(L, W, gearbox, model === 12);
    return busCab(L, W, gearbox, model === 13);
}
