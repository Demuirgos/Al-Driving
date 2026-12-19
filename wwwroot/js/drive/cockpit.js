// What the driver sees from the seat: the car's interior (also moved up and forward for vans, trucks and buses), the rider's
// view of a motorcycle, the instrument panel and the mirrors.
//
// Low-poly but laid out like the real thing: the dashboard, door cards and headliner are skins drawn through a few carefully
// placed cross-sections, every facet flat; the parts on them (vents, knobs, switches, stalks) are separate small pieces.

import { THREE, S, NIGHT, UP, Builder, facet } from './core.js';
import { carGeom } from './cars.js';
import { loft, Parts, pod } from './hull.js';

// Charcoal above the waistline, warm grey below, a pale headliner and a little satin metal.
export const CABIN = {
    top: '#4a4d51', lip: '#3a3d41', mid: '#686a6b', low: '#9a9387', card: '#aea698', liner: '#d8d4cb', pillar: '#c9c4ba', seat: '#4c4b4b', insert: '#77726b',
    carpet: '#3c3b3b', satin: '#b4b8ba', dark: '#222427', leather: '#35373a', body: '#f1f1ee', glove: '#3f3a36', sleeve: '#5a6570',
    screen: '#121518', off: '#343a40', ink: '#eef1f2', cool: '#8cc3dc', red: '#e2483d', amber: '#f0a83c'
};

/** Matt, faceted vertex colours that keep some of their own light by day, so shaded corners stay readable. */
function cabinMaterial() {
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

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const M4 = (x, y, z, q = new THREE.Quaternion(), s = V(1, 1, 1)) => new THREE.Matrix4().compose(V(x, y, z), q, s);
/** An eight-sided plate facing along X: d deep, h high, w wide, corners cut by c. */
function plate(d, h, w, c) {
    const a = w / 2, b = h / 2, s = new THREE.Shape([[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]].map(p => new THREE.Vector2(...p)));
    const e = Math.min(0.006, d / 4);
    return new THREE.ExtrudeGeometry(s, { depth: d - 2 * e, bevelEnabled: true, bevelSize: -e, bevelOffset: 0, bevelThickness: e, bevelSegments: 1 }).translate(0, 0, e - d / 2).rotateY(Math.PI / 2);
}

/** Interior seen from the driver's seat, in car-local coordinates (forward +X, right +Z, up +Y).
 *  Pillars, headliner and mirrors follow the exterior body (carGeom), so inside and outside line up.
 *  Vans, trucks and buses (cab, see PLAYER_VEHICLES) use the same interior, wider and moved up and forward. */
export function makeCockpit(L, W, cab = null) {
    const G = carGeom(L, W, false), C = CABIN;
    const group = new THREE.Group(), b = new Builder();
    const zIn = G.hw(0) - 0.07;          // inside face of the doors at the belt
    const zRoof = zIn * 0.8;             // inside of the roof rail (the glass leans in)
    const yRoof = G.roof - 0.05;
    const drv = cab?.seat ?? -0.36;      // driver's centre line
    const eye = V(-0.35, 1.2, drv);

    // ---- tools
    const a = V(), c = V(), mid = V();
    /** A four-cornered facet that faces the driver. */
    const skin = (p, q, r, s, color) => {
        a.set(r[0] - p[0], r[1] - p[1], r[2] - p[2]); c.set(s[0] - q[0], s[1] - q[1], s[2] - q[2]); a.cross(c).normalize();
        mid.set((p[0] + r[0]) / 2, (p[1] + r[1]) / 2, (p[2] + r[2]) / 2);
        if (a.dot(mid.sub(eye)) > 0) a.negate();
        b.quad(p, q, r, s, a.toArray(), color);
    };
    /** A surface through cross-sections with the same number of points; one colour per strip. */
    const sweep = (sections, colors) => {
        for (let i = 0; i + 1 < sections.length; i++)
            for (let k = 0; k + 1 < sections[i].length; k++) {
                const color = typeof colors === 'string' ? colors : colors[k];
                if (color) skin(sections[i][k], sections[i + 1][k], sections[i + 1][k + 1], sections[i][k + 1], color);
            }
    };
    const turn = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
    const Z = V(0, 0, 1);
    const bar = (p0, p1, t, color, depth = t) => {
        const v0 = V(...p0), dir = V(...p1).sub(v0), len = dir.length();
        b.add(BAR, M4(...v0.addScaledVector(dir, 0.5).toArray(), new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir.normalize()), V(len, t, depth)), color);
    };
    const round = (x, y, z, r, d, color, q = null, sides = 10, r2 = r) => b.add(new THREE.CylinderGeometry(r2, r, d, sides).rotateZ(Math.PI / 2), M4(x, y, z, q ?? undefined), color);
    // A chamfered block lofted along X, and the same stood up and leaned back.
    const block = (xs, color, zc = 0, q = null, x0 = 0, y0 = 0) => b.add(loft(xs, { n: 4.2, M: 8 }), M4(x0, y0, zc, q ?? undefined), color);

    // ---- dashboard: its section from the windscreen down to the knees, varied across the car
    const centre = z => { const t = Math.min(1, Math.abs(z - 0.02) / 0.24); return 1 - t * t * (3 - 2 * t); };
    const faceX = z => -0.07 * Math.pow(Math.abs(z) / zIn, 3) - 0.035 * centre(z);     // wraps round to the doors, the middle comes forward
    const dashSection = z => {
        const f = faceX(z), k = centre(z);
        return [[G.x1 + 0.03, 0.925], [0.88, 0.968], [0.62 + f * 0.6, 0.964], [0.535 + f, 0.925], [0.518 + f, 0.888], [0.535 + f, 0.878], [0.528 + f, 0.846], [0.518 + f, 0.84],
            [0.5 + f, 0.715 - 0.02 * k], [0.468 + f, 0.675 - 0.03 * k], [0.5 + f, 0.52], [0.64, 0.36]].map(([x, y]) => [x, y, z]);
    };
    const zs = [-zIn - 0.02, -0.7 * zIn, drv - 0.22, drv, drv + 0.22, -0.08, 0.02, 0.12, 0.26, 0.45, 0.7 * zIn, zIn + 0.02].sort((p, q) => p - q);
    sweep(zs.map(dashSection), [C.top, C.top, C.top, C.lip, C.dark, C.satin, C.dark, C.mid, C.mid, C.low, C.low]);
    const front = (z, y) => {    // x of the dashboard's face at height y
        const s = dashSection(z);
        for (let k = 3; k + 1 < s.length; k++) if (y <= s[k][1] && y >= s[k + 1][1]) return s[k][0] + (s[k + 1][0] - s[k][0]) * (s[k][1] - y) / (s[k][1] - s[k + 1][1]);
        return 0.5;
    };
    // Slot for the windscreen demister, and the sun sensor.
    b.box(0.98, 0.957, 0, 0.05, 0.006, 1.6 * zIn, C.dark);
    round(0.9, 0.97, 0.02, 0.014, 0.012, C.dark, turn(Z, Math.PI / 2), 8);

    // Binnacle: a cowl arched over the dials, open towards the driver.
    const arch = (x, r, h, y = 0.885) => Array.from({ length: 9 }, (_, i) => {
        const t = Math.PI * (1 - i / 8), cs = Math.cos(t), sn = Math.sin(t);
        return [x, y + h * Math.pow(sn, 0.62), drv + r * Math.sign(cs) * Math.pow(Math.abs(cs), 0.75)];
    });
    sweep([arch(0.7, 0.25, 0.09), arch(0.56, 0.235, 0.152), arch(0.415, 0.225, 0.166)], C.top);
    sweep([arch(0.415, 0.225, 0.166), arch(0.408, 0.205, 0.148)], C.lip);
    sweep([arch(0.408, 0.205, 0.148), arch(0.5, 0.2, 0.14)], C.dark);

    // Centre: the screen standing on the dash, vents, climate knobs and a row of keys.
    const tilt = turn(Z, -0.16), scr = [0.5 + faceX(0.02), 1.0, 0.02];
    b.add(plate(0.02, 0.155, 0.262, 0.012), M4(...scr, tilt), C.dark);
    // The screen itself: a live navigation map, drawn by drawNavScreen in drive.js.
    const nav = makeNavScreen(0.244, 0.137);
    nav.mesh.position.set(scr[0] - 0.0115, scr[1] + 0.001, scr[2]);
    nav.mesh.quaternion.copy(tilt).multiply(turn(UP, -Math.PI / 2));
    group.add(nav.mesh);
    const vent = (z, y, w, h) => {
        const x = front(z, y) - 0.004, q = turn(UP, z > 0.3 ? 0.12 : z < -0.3 ? -0.12 : 0);
        b.add(plate(0.016, h + 0.016, w + 0.016, 0.008), M4(x, y, z, q), C.satin);
        b.add(plate(0.018, h, w, 0.005), M4(x - 0.002, y, z, q), C.dark);
        for (let k = 0; k < 4; k++) b.add(BAR, M4(x - 0.011, y - h / 2 + h * (k + 0.5) / 4, z, new THREE.Quaternion().copy(q).multiply(turn(Z, 0.45)), V(0.012, 0.0035, w - 0.006)), C.mid);
        b.add(BAR, M4(x - 0.014, y, z, q, V(0.01, h - 0.006, 0.006)), C.lip);
        b.add(BAR, M4(x - 0.018, y, z, q, V(0.01, 0.012, 0.014)), C.satin);
    };
    vent(-0.052, 0.79, 0.115, 0.06); vent(0.092, 0.79, 0.115, 0.06);
    vent(zIn - 0.1, 0.785, 0.12, 0.07); vent(-zIn + 0.1, 0.785, 0.12, 0.07);
    const keyX = front(0.02, 0.7);
    for (const z of [-0.075, 0.02, 0.115]) { round(keyX - 0.006, 0.712, z, 0.027, 0.018, C.dark); round(keyX - 0.018, 0.712, z, 0.022, 0.02, C.satin, null, 10, 0.02); b.box(keyX - 0.0295, 0.722, z, 0.003, 0.016, 0.004, C.red); }
    for (let k = 0; k < 6; k++) b.box(front(0.02, 0.662) - 0.002, 0.662, -0.083 + k * 0.0412, 0.012, 0.016, 0.034, k === 3 ? C.red : C.lip);
    // Glovebox: its gap and catch; a cubby under the keys; light switch beside the wheel.
    const gz0 = 0.24, gz1 = zIn - 0.14;
    for (const [y, h] of [[0.655, 0.005], [0.505, 0.005]]) b.box(front(0.45, y) - 0.002, y, (gz0 + gz1) / 2, 0.008, h, gz1 - gz0, C.dark);
    b.box(front(0.45, 0.63) - 0.006, 0.63, (gz0 + gz1) / 2, 0.014, 0.018, 0.1, C.satin);
    b.box(front(0.02, 0.59) - 0.002, 0.585, 0.02, 0.012, 0.075, 0.2, C.dark);
    round(front(drv - 0.28, 0.79) - 0.008, 0.69, -zIn + 0.12, 0.022, 0.018, C.dark); b.box(front(drv - 0.28, 0.69) - 0.02, 0.69, -zIn + 0.12, 0.012, 0.03, 0.007, C.satin);

    // ---- console between the seats: gear lever in its gaiter, cup holders, handbrake, armrest
    sweep([[0.56, 0.6], [0.34, 0.585], [0.08, 0.575], [-0.28, 0.585], [-0.36, 0.6]].map(([x, y]) => [[x, 0.33, -0.1], [x, y - 0.03, -0.092], [x, y, -0.075], [x, y, 0.115], [x, y - 0.03, 0.132], [x, 0.33, 0.14]]), [C.low, C.satin, C.lip, C.satin, C.low]);
    b.box(0.2, 0.586, 0.02, 0.17, 0.008, 0.13, C.dark);
    b.add(new THREE.CylinderGeometry(0.014, 0.062, 0.1, 4).rotateY(Math.PI / 4), M4(0.2, 0.635, 0.02), C.leather);
    bar([0.2, 0.66, 0.02], [0.18, 0.755, 0.02], 0.014, C.satin);
    b.add(new THREE.CylinderGeometry(0.024, 0.017, 0.058, 8), M4(0.176, 0.782, 0.02, turn(Z, 0.2)), C.leather); b.add(new THREE.CylinderGeometry(0.019, 0.024, 0.01, 8), M4(0.169, 0.816, 0.02, turn(Z, 0.2)), C.satin);
    for (const x of [0.03, -0.065]) { b.add(new THREE.CylinderGeometry(0.041, 0.041, 0.012, 10), M4(x, 0.58, 0.055), C.satin); b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.014, 10), M4(x, 0.581, 0.055), C.dark); }
    bar([0.02, 0.6, -0.04], [-0.2, 0.665, -0.04], 0.026, C.leather, 0.03); b.box(0.028, 0.6, -0.04, 0.016, 0.018, 0.018, C.satin);
    block([-0.72, -0.69, -0.36, -0.33].map((x, i) => ({ x, yb: 0.58, yt: [0.66, 0.69, 0.69, 0.665][i], hw: 0.105 })), C.leather, 0.02);

    // ---- floor, pedals, seats
    b.box(-0.3, 0.32, 0, 2.5, 0.02, 2 * zIn, C.carpet);
    skin([0.6, 0.33, -zIn], [0.6, 0.33, zIn], [1.0, 0.62, zIn], [1.0, 0.62, -zIn], C.carpet);
    for (const [dz, w, h] of [[-0.12, 0.05, 0.05], [0.0, 0.06, 0.05], [0.12, 0.04, 0.12]]) { bar([0.8, 0.62, drv + dz], [0.7, 0.45, drv + dz], 0.012, C.satin); b.add(plate(0.012, h, w, 0.008), M4(0.69, 0.44, drv + dz, turn(Z, -0.5)), C.dark); }
    const lean = turn(Z, Math.PI / 2 + 0.2);
    const seat = z => {
        block([-0.6, -0.55, -0.16, -0.06].map((x, i) => ({ x, yb: 0.36, yt: [0.5, 0.545, 0.585, 0.54][i], hw: 0.17 })), C.insert, z);
        for (const s of [-1, 1]) block([-0.6, -0.5, -0.14, -0.05].map((x, i) => ({ x, yb: 0.35, yt: [0.52, 0.585, 0.615, 0.56][i], hw: 0.048 })), C.seat, z + s * 0.205);
        block([0, 0.06, 0.48, 0.6].map((x, i) => ({ x, yb: -0.06, yt: 0.05, hw: [0.16, 0.17, 0.16, 0.13][i] })), C.insert, z, lean, -0.64, 0.5);
        for (const s of [-1, 1]) block([0.02, 0.12, 0.42, 0.6].map((x, i) => ({ x, yb: -0.07, yt: [0.06, 0.1, 0.08, 0.05][i], hw: [0.045, 0.052, 0.045, 0.035][i] })), C.seat, z + s * 0.205, lean, -0.64, 0.5);
        block([0.56, 0.6, 0.65].map((x, i) => ({ x, yb: -0.065, yt: 0.05, hw: [0.23, 0.22, 0.17][i] })), C.seat, z, lean, -0.64, 0.5);
        for (const s of [-1, 1]) bar([-0.77, 1.12, z + s * 0.055], [-0.785, 1.2, z + s * 0.055], 0.011, C.satin);
        block([0, 0.03, 0.15, 0.18].map((x, i) => ({ x, yb: -0.05, yt: 0.045, hw: [0.11, 0.13, 0.125, 0.1][i] })), C.seat, z, lean, -0.775, 1.19);
    };
    seat(-drv);                                                                     // the driver's own is behind the camera
    if (cab?.wall) b.box(-0.95, 0.9, 0, 0.04, 1.16, 2 * zIn, C.pillar);             // bulkhead behind the seats
    else {
        for (const z of [-0.45, 0, 0.45]) {
            block([-1.4, -1.35, -0.98, -0.92].map((x, i) => ({ x, yb: 0.36, yt: [0.5, 0.55, 0.57, 0.52][i], hw: z ? 0.235 : 0.2 })), z ? C.insert : C.seat, z * zIn / 0.76);
            block([0, 0.05, 0.5, 0.58].map((x, i) => ({ x, yb: -0.07, yt: 0.06, hw: [0.23, 0.24, 0.23, 0.2][i] * (z ? 1 : 0.85) })), z ? C.insert : C.seat, z * zIn / 0.76, turn(Z, Math.PI / 2 + 0.3), -1.36, 0.52);
        }
        b.box(-1.62, G.belt - 0.02, 0, 0.5, 0.02, 2 * zIn - 0.1, C.top);           // parcel shelf
    }

    // ---- doors: sill, upper card, fabric insert, armrest with its switches, lower card with speaker and pocket
    for (const s of [-1, 1]) {
        const section = (x, r) => [[0.0, G.belt + 0.005], [0.055, G.belt], [0.072, G.belt - 0.035], [0.05, 0.865], [0.046, 0.858], [0.042, 0.79], [0.042 + 0.07 * r, 0.775], [0.045 + 0.07 * r, 0.735], [0.046, 0.705], [0.052, 0.47], [0.02, 0.34]]
            .map(([o, y]) => [x, y, s * (zIn + 0.03 - o)]);
        sweep([section(-1.35, 0), section(-0.62, 0), section(-0.54, 0.9), section(-0.1, 1), section(0.2, 1), section(0.32, 0.35), section(0.42, 0), section(0.72, 0), section(1.02, 0)],
            [C.top, C.top, C.mid, C.satin, C.card, C.lip, C.lip, C.low, C.low, C.carpet]);
        const z = s * (zIn - 0.02);
        b.add(plate(0.1, 0.05, 0.012, 0.004), M4(0.3, 0.9, z + s * 0.002), C.dark); b.box(0.29, 0.9, z - s * 0.01, 0.075, 0.018, 0.012, C.satin);       // catch
        b.box(0.1, 0.781, s * (zIn - 0.045), 0.17, 0.006, 0.055, C.dark);                                                                              // window switches
        for (let k = 0; k < (s < 0 ? 4 : 1); k++) b.box(0.145 - (k >> 1) * 0.055, 0.788, s * (zIn - 0.058 + (k & 1) * 0.026), 0.03, 0.01, 0.018, C.mid);
        b.add(new THREE.CylinderGeometry(0.082, 0.082, 0.012, 12).rotateX(Math.PI / 2), M4(0.58, 0.56, z - s * 0.004), C.satin);
        b.add(new THREE.CylinderGeometry(0.073, 0.073, 0.016, 12).rotateX(Math.PI / 2), M4(0.58, 0.56, z - s * 0.005), C.dark);
        block([-0.3, -0.27, 0.36, 0.4].map(x => ({ x, yb: 0.37, yt: 0.47, hw: 0.035 })), C.mid, s * (zIn - 0.04));                                      // pocket
        // Small triangle of trim at the foot of the windscreen pillar, behind the mirror.
        skin([G.x1 - 0.02, G.belt, z], [G.x1 - 0.3, G.belt, z], [G.x1 - 0.3, G.belt + 0.015, z], [G.x1 - 0.2, G.belt + 0.11, s * (zIn - 0.055)], C.lip);
    }

    // ---- pillars, headliner, visors, dome light, grab handles
    const xb = (G.r0 + G.r1) / 2 - 0.08;
    for (const s of [-1, 1]) {
        bar([G.x1 - 0.02, G.belt - 0.01, s * (zIn - 0.02)], [G.r1 - 0.02, yRoof, s * (zRoof - 0.01)], 0.062, C.pillar, 0.05);           // A
        bar([xb, G.belt, s * zIn], [xb - 0.03, yRoof, s * zRoof], 0.12, C.pillar, 0.045);                                               // B
        bar([xb + 0.01, G.belt + 0.1, s * (zIn - 0.06)], [xb, yRoof - 0.12, s * (zRoof - 0.0)], 0.045, C.dark, 0.008);                   // belt
        bar([G.x0 + 0.04, G.belt, s * zIn], [G.r0, yRoof, s * zRoof], 0.17, C.pillar, 0.05);                                            // C
        bar([G.r1 + 0.01, yRoof - 0.012, s * (zRoof - 0.01)], [G.r0 - 0.02, yRoof - 0.012, s * (zRoof - 0.01)], 0.045, C.pillar, 0.05);  // roof rail
        // Visor folded up under the header, its mirror flap; a handle over the door.
        b.add(plate(0.17, 0.016, 0.4, 0.004), M4(G.r1 - 0.115, yRoof - 0.034, s * 0.33, turn(Z, 0.1)), C.pillar);
        b.box(G.r1 - 0.12, yRoof - 0.045, s * 0.33, 0.07, 0.004, 0.16, C.card);
        for (const e of [0.12, 0.3]) b.box(xb + e, yRoof - 0.045, s * (zRoof - 0.045), 0.022, 0.035, 0.022, C.pillar);
        bar([xb + 0.11, yRoof - 0.064, s * (zRoof - 0.05)], [xb + 0.31, yRoof - 0.064, s * (zRoof - 0.05)], 0.016, C.card, 0.02);
    }
    const roofLine = x => [-1, -0.6, 0, 0.6, 1].map(u => [x, yRoof + 0.028 - 0.04 * u * u, u * zRoof]);
    sweep([G.r0 - 0.05, G.r0 + 0.35, G.r1 - 0.3, G.r1 + 0.03].map(roofLine), C.liner);
    bar([G.r1 - 0.005, yRoof - 0.012, -zRoof], [G.r1 - 0.005, yRoof - 0.012, zRoof], 0.05, C.liner, 0.07);
    b.add(plate(0.14, 0.02, 0.13, 0.004), M4(G.r1 - 0.12, yRoof + 0.008, 0), C.card); b.box(G.r1 - 0.12, yRoof - 0.004, 0, 0.06, 0.006, 0.09, '#f2ead8');

    // ---- mirrors
    const wsX = y => G.x1 + (G.r1 - G.x1) * (y - G.belt) / (G.roof - G.belt);   // windscreen inner face at height y
    const mx = wsX(1.33) - 0.09, my = 1.27;
    const mDir = V(-0.9, -0.1, -0.42).normalize();                              // faces the driver
    const mQ = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), mDir);
    if (!cab?.wall) {
        b.add(plate(0.02, 0.06, 0.07, 0.015), M4(wsX(1.37) - 0.025, 1.365, 0.02, turn(Z, 0.75)), C.dark);
        bar([wsX(1.36) - 0.02, 1.355, 0.02], [mx + 0.012, my + 0.015, 0.02], 0.018, C.dark);
        b.add(plate(0.034, 0.074, 0.245, 0.02), M4(mx, my, 0.02, mQ), C.dark);
    }
    // Door mirrors, where the exterior ones are (that part of the body is hidden from the seat).
    for (const s of [-1, 1]) {
        const back = new THREE.Quaternion().setFromUnitVectors(V(-1, 0, 0), V(-0.96, 0, -s * 0.28).normalize());
        b.add(plate(0.05, 0.135, 0.19, 0.03), M4(G.x1 - 0.17, G.belt + 0.07, s * (G.hw(G.x1) + 0.1), back), C.body);
        b.add(plate(0.07, 0.105, 0.15, 0.035), M4(G.x1 - 0.12, G.belt + 0.07, s * (G.hw(G.x1) + 0.09), back), C.body);
        b.box(G.x1 - 0.12, G.belt + 0.012, s * (G.hw(G.x1) + 0.02), 0.08, 0.035, 0.1, C.dark);
    }

    const paint = cabinMaterial();
    group.add(new THREE.Mesh(b.build(), paint));

    // ---- steering wheel: mounted facing the driver, spun by the steering input
    const n = V(-0.86, 0.51, 0).normalize(), up = V(0.51, 0.86, 0).normalize();
    const mount = new THREE.Group();
    mount.position.set(0.24, 0.95, drv);
    mount.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(up, n), up, n));
    const spin = new THREE.Group(), wb = new Builder();
    const flat = (pts, d, z, color) => wb.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: d, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }), M4(0, 0, z), color);
    wb.add(new THREE.TorusGeometry(0.184, 0.0155, 7, 36), new THREE.Matrix4(), C.leather);
    for (const [from, arc] of [[0.12, 0.62], [Math.PI - 0.74, 0.62], [-0.5, 0.36], [Math.PI + 0.14, 0.36]]) wb.add(new THREE.TorusGeometry(0.184, 0.0185, 7, 6, arc), new THREE.Matrix4().makeRotationZ(from), C.leather);
    for (const s of [-1, 1]) {
        const m = p => [p[0] * s, p[1]];
        const side = [[0.05, 0.03], [0.178, 0.022], [0.178, -0.028], [0.06, -0.042]].map(m);
        flat(s > 0 ? side.reverse() : side, 0.012, -0.018, C.lip);
        const trim = [[0.075, 0.018], [0.165, 0.013], [0.165, -0.02], [0.08, -0.03]].map(m);
        flat(s > 0 ? trim.reverse() : trim, 0.004, -0.002, C.satin);
        for (const [x, y] of [[0.098, 0.0], [0.122, 0.0], [0.146, 0.0]]) wb.box(x * s, y - 0.004, 0.008, 0.017, 0.02, 0.006, C.dark);
        const foot = [[0.022, -0.04], [0.048, -0.04], [0.046, -0.176], [0.028, -0.18]].map(m);
        flat(s > 0 ? foot.reverse() : foot, 0.008, -0.016, C.satin);
    }
    flat([[-0.052, -0.052], [0.052, -0.052], [0.072, -0.008], [0.064, 0.036], [0.03, 0.05], [-0.03, 0.05], [-0.064, 0.036], [-0.072, -0.008]], 0.026, -0.016, C.leather);
    wb.add(new THREE.CylinderGeometry(0.017, 0.019, 0.006, 6).rotateX(Math.PI / 2), M4(0, 0.002, 0.017), C.satin);
    wb.box(0, 0.1845, 0.001, 0.007, 0.0335, 0.0335, C.red);                         // stitched mark at the top, shows the wheel turning
    spin.add(new THREE.Mesh(wb.build(), paint));
    mount.add(spin);
    // Column shroud; indicator and wiper stalks.
    const sb = new Builder();
    sb.add(new THREE.CylinderGeometry(0.052, 0.07, 0.2, 8).rotateX(Math.PI / 2), M4(0, -0.012, -0.135), C.lip);
    for (const s of [-1, 1]) {
        sb.add(new THREE.CylinderGeometry(0.008, 0.01, 0.13, 6), M4(s * 0.105, 0.012, -0.075, turn(Z, s * (-Math.PI / 2 + 0.2))), C.dark);
        sb.add(new THREE.CylinderGeometry(0.009, 0.0125, 0.045, 6), M4(s * 0.172, 0.026, -0.075, turn(Z, s * (-Math.PI / 2 + 0.2))), C.mid);
    }
    mount.add(new THREE.Mesh(sb.build(), paint));
    group.add(mount);

    // Instrument cluster behind the wheel: a canvas redrawn when the speed changes.
    const cluster = makeCluster(0.36, 0.135);
    cluster.mesh.position.set(0.462, 0.955, drv);
    cluster.mesh.quaternion.copy(mount.quaternion);
    group.add(cluster.mesh);

    // Mirrors show a live rear view (rendered to a texture, flipped like a real mirror).
    const rear = makeRearView();
    const glass = [];
    if (!cab?.wall) {
        const inner = rear.mirror(0.222, 0.053);
        inner.position.set(mx, my, 0.02).addScaledVector(mDir, 0.0182);
        inner.quaternion.copy(mQ).multiply(turn(UP, -Math.PI / 2));
        glass.push(inner);
    }
    for (const s of [-1, 1]) {
        const g = rear.mirror(0.158, 0.104);
        g.position.set(G.x1 - 0.1975, G.belt + 0.07, s * (G.hw(G.x1) + 0.092));
        g.quaternion.setFromUnitVectors(Z, V(-0.96, 0, -s * 0.28).normalize());
        glass.push(g);
    }
    group.add(...glass);

    group.visible = false;
    const ox = cab?.x ?? 0, oy = cab?.y ?? 0;
    group.position.set(ox, oy, 0);
    return {
        group, cluster, nav, rt: rear.rt, glass, rearCam: rear.cam,
        eye: [ox - 0.35, oy + 1.2, drv],
        // The mirrors look back from the cabin of a car, and from the tail of a longer vehicle (its body is in the way).
        rearEye: cab ? [-S.player.L / 2, 1.9, 0] : [-0.6, 1.32, 0],
        // Steering wheel: about 150 degrees each way at full lock.
        steer: a => { spin.rotation.z = -(a / 0.6) * 2.6; }
    };
}
const BAR = new THREE.BoxGeometry(1, 1, 1);

/** The centre screen: a canvas on a plane facing +Z, redrawn a few times a second by drawNavScreen (drive.js). */
function makeNavScreen(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = 576; canvas.height = 324;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, S.renderer.capabilities.getMaxAnisotropy());
    S.textures.push(tex);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    return { mesh, canvas, ctx: canvas.getContext('2d'), tex, tick: 0 };
}

/** The rider's view of a motorcycle: tank, handlebars turning with the front wheel, instruments and mirrors. */
export function makeHandlebars(look = {}) {
    // look: paint, tank (false on a scooter), width and height of the bars, screen: height of a windscreen, eye: the rider's.
    const { paint = '#c8102e', tank = true, width = 0.72, rise = 0, screen = 0, eye = [-0.3, 1.46, 0] } = look, hw = width / 2;
    const group = new THREE.Group(), bars = new THREE.Group();
    const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
    const mat = cabinMaterial();
    const fixed = new Parts();
    if (tank) {
        // Tank: broad shoulders, a raised spine and its filler cap; narrow at the knees.
        fixed.add('trim', pod([[-0.14, 0.76, 0.85, 0.06], [0.0, 0.72, 0.94, 0.11], [0.2, 0.72, 1.0, 0.165], [0.34, 0.78, 0.97, 0.13], [0.42, 0.86, 0.91, 0.05]], { n: 2.5, M: 12, N: 8 }), new THREE.Matrix4(), paint);
        fixed.add('trim', pod([[-0.02, 0.9, 0.935, 0.03], [0.14, 0.94, 0.99, 0.045], [0.3, 0.94, 0.986, 0.035]], { n: 2.4, M: 8, N: 5 }), new THREE.Matrix4(), CABIN.satin);
        fixed.add('trim', new THREE.CylinderGeometry(0.036, 0.04, 0.018, 20), at(0.17, 0.998, 0), '#c9ccd1');
        fixed.add('trim', new THREE.CylinderGeometry(0.012, 0.012, 0.006, 12), at(0.17, 1.01, 0), '#3a3d42');
    } else {
        // A scooter's leg shield, seen from behind, with its glove box.
        const up = new THREE.Matrix4().makeRotationZ(1.83).setPosition(0.46, 0.3, 0);
        fixed.add('trim', pod([[0, -0.05, 0.03, 0.13], [0.2, -0.085, 0.035, 0.205], [0.45, -0.075, 0.03, 0.19], [0.7, -0.06, 0.04, 0.1]], { n: 3, M: 12, N: 7 }), up, paint);
        fixed.add('trim', pod([[0.02, 0.02, 0.05, 0.1], [0.2, 0.025, 0.06, 0.17], [0.45, 0.02, 0.055, 0.15], [0.62, 0.02, 0.05, 0.07]], { n: 4 }), up, '#2b2d31');
    }
    if (screen) {
        const pane = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, screen, 18, 1, true, Math.PI / 2 - 0.62, 1.24), new THREE.MeshStandardMaterial({ color: '#9fb2bd', transparent: true, opacity: 0.2, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
        pane.position.set(0.34, 1.1 + rise + screen / 2, 0); pane.rotation.z = 0.38;
        group.add(pane);
        fixed.add('trim', pod([[0.5, 1.0, 1.1, 0.2], [0.6, 1.0, 1.12, 0.19], [0.72, 1.0, 1.06, 0.12]], { n: 3, M: 18 }), at(0, rise, 0), paint);
    }
    // Everything that turns with the fork, about the steering head.
    bars.position.set(0.44, 1.04 + rise, 0);
    const b = new Parts(), rear = makeRearView(), glass = [];
    const sport = width < 0.6, sleeve = CABIN.sleeve, glove = CABIN.glove;
    b.block('trim', 0.02, -0.02, 0, 0.09, 0.035, 0.24, CABIN.lip, 0.012);      // top yoke, its nut and the fork caps
    b.add('trim', new THREE.CylinderGeometry(0.02, 0.02, 0.02, 6), at(0.015, 0.006, 0), '#9aa0a7');
    b.block('trim', 0.095, 0.075, 0, 0.075, 0.13, 0.31, CABIN.dark, 0.03);      // instrument housing
    for (const s of [-1, 1]) {
        b.add('trim', new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14), at(0.02, 0.005, s * 0.095), '#9aa0a7');
        const g = [-0.03, 0.0, s * (hw - 0.06)];                                // middle of the grip
        b.tube('trim', [[0.0, 0.0, s * 0.03], [0.0, 0.012, s * 0.12], [0.005, 0.01, s * (hw - 0.16)], [-0.045, 0, s * (hw + 0.005)]], 0.0125, sport ? '#2a2c30' : '#9aa0a7', 14, 10);
        b.rod('trim', [-0.012, 0.004, s * (hw - 0.13)], [-0.045, 0, s * (hw + 0.005)], 0.0185, '#131416', 0.0185, 12);
        b.block('trim', 0.0, 0.008, s * (hw - 0.165), 0.045, 0.045, 0.05, '#1c1d20', 0.012);   // switchgear
        b.box('trim', -0.024, 0.02, s * (hw - 0.165), 0.004, 0.012, 0.016, s > 0 ? '#c8302c' : '#d9a92b');
        b.tube('trim', [[0.025, 0.0, s * (hw - 0.15)], [0.06, -0.004, s * (hw - 0.1)], [0.05, -0.01, s * (hw + 0.005)]], 0.0055, '#b9bec4', 8, 6);   // lever
        // Gloved hand: back of the hand, four fingers over the grip, a thumb under it, and the cuff.
        b.ball('trim', [g[0] - 0.012, g[1] + 0.018, g[2]], 0.04, glove, 0.95, 0.6, 1.05);
        for (let k = 0; k < 4; k++) b.tube('trim', [[g[0] + 0.0, g[1] + 0.028, g[2] + (k - 1.5) * 0.02], [g[0] + 0.034, g[1] + 0.018, g[2] + (k - 1.5) * 0.02], [g[0] + 0.03, g[1] - 0.016, g[2] + (k - 1.5) * 0.02]], 0.0105, k % 2 ? glove : '#4a443f', 5, 7);
        b.tube('trim', [[g[0] - 0.02, g[1] + 0.01, g[2] - s * 0.035], [g[0] + 0.005, g[1] - 0.018, g[2] - s * 0.055], [g[0] + 0.025, g[1] - 0.012, g[2] - s * 0.06]], 0.012, glove, 5, 7);
        b.rod('trim', [g[0] - 0.03, g[1] + 0.01, g[2]], [g[0] - 0.1, g[1] + 0.0, g[2] + s * 0.012], 0.034, CABIN.leather, 0.041, 8);
        b.rod('trim', [g[0] - 0.085, g[1] + 0.002, g[2] + s * 0.01], [-0.46, -0.06 - rise * 0.5, s * (hw + 0.05)], 0.04, sleeve, 0.062, 8);
        // Mirror on a curved stalk, in a rounded shell.
        b.tube('trim', [[0.0, 0.02, s * (hw - 0.17)], [0.02, 0.1, s * 0.27], [0.03, 0.17, s * 0.3]], 0.006, '#1c1d20', 8, 7);
        b.add('trim', pod([[0.004, -0.053, 0.053, 0.088], [0.02, -0.055, 0.055, 0.09], [0.045, -0.035, 0.035, 0.06]], { n: 3.4, M: 8, N: 4 }), at(0, 0.19, s * 0.3), CABIN.dark);
        const m = rear.mirror(0.155, 0.085);
        m.position.set(0.002, 0.19, s * 0.3);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));
        glass.push(m);
    }
    const cluster = makeCluster(0.28, 0.105);
    cluster.mesh.position.set(0.055, 0.078, 0);
    cluster.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));
    bars.add(new THREE.Mesh(b.groups.trim.build(), mat), cluster.mesh, ...glass);
    group.add(new THREE.Mesh(fixed.groups.trim.build(), mat), bars);
    group.visible = false;
    return {
        group, cluster, rt: rear.rt, glass, rearCam: rear.cam,
        eye, gaze: -0.12, rearEye: [-1.1, 1.3, 0], steer: a => { bars.rotation.y = -a; }
    };
}

/** The instrument panel: a canvas on a plane facing +Z, redrawn by updateCluster. */
function makeCluster(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 192;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    S.textures.push(tex);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    return { mesh, canvas, ctx: canvas.getContext('2d'), tex, key: '' };
}

/** The rear-view camera, its texture, and mirror glasses (flipped planes facing +Z) that show it. */
function makeRearView() {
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

/** Renders what the mirrors show. Every other frame is plenty and halves the cost. */
const tmpEye = new THREE.Vector3(), tmpDir = new THREE.Vector3();
export function renderMirror() {
    const C = S.cockpit, M = S.player.group.matrix;
    // Every third frame is plenty for a mirror; it sees only the near scene.
    if ((S.mirrorTick++ % 3) !== 0) return;
    const cam = C.rearCam;
    cam.position.copy(tmpEye.set(...C.rearEye).applyMatrix4(M));
    const look = tmpDir.set(C.rearEye[0] - 19.4, 1.0, 0).applyMatrix4(M);
    cam.lookAt(look);
    for (const g of C.glass) g.visible = false;
    // In a headset three.js would draw the head's view instead of the mirror's: the mirror is not an XR view.
    const xr = S.renderer.xr.enabled, before = S.renderer.getRenderTarget();
    S.renderer.xr.enabled = false;
    S.renderer.setRenderTarget(C.rt);
    S.renderer.render(S.scene, cam);
    S.renderer.xr.enabled = xr;
    S.renderer.setRenderTarget(before);
    for (const g of C.glass) g.visible = true;
}

export function updateCluster(f, t) {
    const C = S.cockpit.cluster;
    const kmh = Math.round(Math.abs(f.p[3]) * 3.6);
    const blink = Math.floor(t * 2.5) % 2 === 0;
    const sig = f.p[4], belt = f.p[6] === 1, reverse = f.p[3] < -0.1, lights = f.p[18] >= 1, harm = f.p[19] ?? 0;
    const gear = f.p[14], flags = f.p[24] ?? 0, revs = Math.min(1, f.p[13] / (f.p[27] || 6000)), bars = Math.round(revs * 24);
    const key = `${gear}|${bars}|${flags & 0x7f}|${kmh}|${blink && sig !== 0 ? sig : 0}|${belt}|${reverse}|${lights}|${harm > 0.3}`;
    if (key === C.key) return;
    C.key = key;
    const g = C.ctx, W = 512, H = 192;
    g.fillStyle = CABIN.screen; g.fillRect(0, 0, W, H);
    // Speed dial, 0-160 km/h.
    const cx = 150, cy = 120, r = 82, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
    // Fine marks every 10 km/h, figures every 40, a slim red needle.
    const a = a0 + (a1 - a0) * Math.min(160, kmh) / 160, ray = (u, r0, r1) => { g.beginPath(); g.moveTo(cx + Math.cos(u) * r0, cy + Math.sin(u) * r0); g.lineTo(cx + Math.cos(u) * r1, cy + Math.sin(u) * r1); g.stroke(); };
    g.lineCap = 'butt'; g.lineWidth = 3; g.strokeStyle = CABIN.satin;
    g.beginPath(); g.arc(cx, cy, r + 7, a0 - 0.03, a1 + 0.03); g.stroke();
    g.strokeStyle = CABIN.ink; g.fillStyle = CABIN.ink; g.font = 'bold 19px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let v = 0; v <= 160; v += 10) {
        const u = a0 + (a1 - a0) * v / 160;
        g.lineWidth = v % 40 ? 2 : 5; ray(u, r - (v % 20 ? 8 : 14), r);
        if (v % 40 === 0) g.fillText(String(v), cx + Math.cos(u) * (r - 30), cy + Math.sin(u) * (r - 30));
    }
    g.strokeStyle = CABIN.red; g.lineWidth = 5; ray(a, -12, r - 8);
    g.fillStyle = CABIN.off; g.beginPath(); g.arc(cx, cy, 11, 0, Math.PI * 2); g.fill();
    // Digital speed and gear.
    g.fillStyle = '#f2f4f7'; g.font = 'bold 72px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(kmh), 360, 92);
    g.fillStyle = CABIN.satin; g.font = 'bold 24px Arial';
    g.fillText('km/h', 360, 136);
    g.font = 'bold 34px Arial';
    g.fillStyle = flags & 256 ? '#ff5a36' : '#f2f4f7';
    g.fillText(gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear), 470, 92);
    // Rev counter: a bar that turns red near the limiter.
    for (let i = 0; i < 24; i++) {
        g.fillStyle = i < bars ? (i > 20 ? CABIN.red : i > 17 ? CABIN.amber : CABIN.cool) : CABIN.off;
        g.fillRect(268 + i * 10, 152, 7, 8);
    }
    // Warning lights of the brakes, the stability control and the engine.
    g.font = 'bold 20px Arial';
    for (const [bit, text, color, x, y] of [[1, 'ABS', '#ffb020', 24, 22], [2, 'ESC', '#ffb020', 24 + 54, 22], [64, 'AIR', '#ff3b30', 24, 178], [8, 'STALL', '#ff3b30', 250, 178], [4, 'RET', '#33d17a', 78, 178]]) {
        g.fillStyle = flags & bit ? color : CABIN.off; g.textAlign = 'left'; g.fillText(text, x, y); g.textAlign = 'center';
    }
    // Tell-tales: indicators and seat belt.
    g.fillStyle = sig < 0 && blink ? '#33d17a' : CABIN.off; g.font = 'bold 36px Arial';
    g.fillText('◀', 268, 30);
    g.fillStyle = sig > 0 && blink ? '#33d17a' : CABIN.off;
    g.fillText('▶', 452, 30);
    g.fillStyle = belt ? CABIN.off : '#ff3b30'; g.font = 'bold 22px Arial';
    g.fillText(S.special?.bike ? 'HELMET' : 'BELT', 360, 30);
    // Dipped headlights (green lamp) and the engine warning after a heavy knock.
    g.fillStyle = lights ? '#33d17a' : CABIN.off; g.font = 'bold 30px Arial';
    g.fillText('≣D', 360, 176);
    g.fillStyle = harm > 0.3 ? '#ffb020' : CABIN.off; g.font = 'bold 22px Arial';
    g.fillText('ENGINE', 470, 176);
    C.tex.needsUpdate = true;
}

