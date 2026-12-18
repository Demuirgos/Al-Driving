// Dioramas of lessons 5 to 9: sharing the road, vulnerable users, emergencies, safety, observation.

import { THREE, C, FONT, during, smooth } from './stage.js';
import { LANE, go, halt, wait, post, shift } from './places.js';

const CROSS = { size: [42, 28], ground: C.asphalt };
const lane = (st, z = LANE) => [[-st.w / 2, z], [st.w / 2, z]];
const back = (st, z = -LANE) => [[st.w / 2, z], [-st.w / 2, z]];
const country = (st, opt) => st.road(lane(st, 0), { edges: true, verge: C.sand, ...opt });

/** A warning triangle standing on the road. */
function triangle(st, x, z, when) {
    const g = new THREE.Group(), m = new THREE.Mesh(st.own(new THREE.TorusGeometry(0.62, 0.11, 4, 3).rotateZ(Math.PI / 2)), st.own(new THREE.MeshStandardMaterial({ color: '#ff2f24', emissive: '#ff2f24', emissiveIntensity: 0.7 })));
    m.castShadow = true; m.position.y = 0.55; g.rotation.y = -Math.PI / 2; g.position.set(x, 0, z); g.add(m); st.scene.add(g);
    const on = during(when ?? true);
    st.on(t => { g.visible = on(t); });
}

/** A seated figure (facing +x) for the cut-away car: size 1 is an adult. belt: shown while its window is open. */
function seated(st, x, z, shirt, size, belt, booster) {
    const box = (px, py, pz, sx, sy, sz, color, rz = 0) => {
        const m = st.mesh(st.own(new THREE.BoxGeometry(sx, sy, sz)), st.own(new THREE.MeshStandardMaterial({ color, roughness: 0.85 })), { x: x + px * size, y: 0.62 + (booster ? 0.3 : 0) + py * size, z: z + pz * size });
        m.rotation.z = rz;
        return m;
    };
    st.box(x - 0.1, 0.45, z, 1, 0.3, 0.95, '#39424b').box(x - 0.62, 1.1, z, 0.28, 1.3, 0.95, '#39424b').box(x - 0.68, 1.95, z, 0.2, 0.36, 0.5, '#39424b');
    if (booster) st.box(x - 0.1, 0.72, z, 0.9, 0.28, 0.86, '#e0564a').box(x - 0.42, 1.25, z, 0.18, 0.95, 0.9, '#e0564a');
    box(-0.25, 0.62, 0, 0.36, 0.85, 0.56, shirt, 0.12); box(0.2, 0.16, 0, 0.85, 0.24, 0.5, '#33415a'); box(0.62, -0.1, 0, 0.22, 0.6, 0.46, '#33415a');
    const head = st.mesh(st.own(new THREE.SphereGeometry(0.22 * size, 16, 12)), st.own(new THREE.MeshStandardMaterial({ color: '#c68a5e', roughness: 0.8 })), { x: x - 0.28 * size, y: 0.62 + (booster ? 0.3 : 0) + 1.3 * size, z });
    void head;
    const strap = st.mesh(st.own(new THREE.BoxGeometry(0.06, 1.02 * size, 0.12)), st.own(new THREE.MeshStandardMaterial({ color: C.amber, emissive: C.amber, emissiveIntensity: 0.5 })), { x: x - 0.02 * size, y: 0.62 + (booster ? 0.3 : 0) + 0.62 * size, z });
    strap.rotation.set(0.62, 0, 0.12);
    const lap = st.mesh(st.own(new THREE.BoxGeometry(0.1, 0.12, 0.62 * size)), strap.material, { x: x - 0.02 * size, y: 0.62 + (booster ? 0.3 : 0) + 0.3 * size, z });
    st.on(t => { const u = smooth((t - belt) / 0.5); strap.visible = lap.visible = u > 0.02; strap.scale.y = u; lap.scale.z = u; });
}

export default {
    // ------------------------------------------------------------ 5. sharing the road

    'sharing-signal': [{ ...CROSS, T: 11, still: 3.2 }, st => {
        st.town(); halt(st, 'S', true); halt(st, 'N', true);
        const you = st.car({ you: true, path: go(st, 'W', 'S'), keys: [[0, 0], [3.6, 13], [5.4, 18.6], [9.4, 34]], right: [0.8, 6.8] });
        st.car({ color: 1, path: go(st, 'W', 'E'), keys: [[1.8, 0], [4.6, 9.5], [6.2, 14], [10.6, 44]] });
        st.car({ color: 5, path: go(st, 'E', 'W'), keys: [[0.4, 0], [5, 44]] });
        st.strip(-22, 1, -4, 3.3, C.mint, [0.3, 3.8], { opacity: 0.35 });
        st.arrow([[-9, 2.3], [-1.75, 2.3, 3.6], [-1.75, 12]], C.amber, [1.2, 6.2]);
        st.label('➜', you, [1, 4.4], { color: '#c98700' }); st.ok(you, [5.4, 8]);
    }],

    'sharing-overtake': [{ size: [84, 26], ground: C.field, T: 14, still: 5.2, view: { az: -0.32 } }, st => {
        country(st, { solid: [[58, 84]] });
        st.sign('no-overtaking', 18, 4.9, 'E', { size: 2.3 });
        st.car({ type: 'truck', id: 1, path: lane(st), keys: [[0, 26], [14, 54]] });
        const you = st.car({ you: true, path: [[-42, LANE], ...shift(-19, LANE, -11, -LANE), ...shift(6, -LANE, 14, LANE), [42, LANE]], keys: [[0, 2], [2.6, 16], [8.4, 58.5], [12, 84.8]], left: [1.2, 4.2], right: [5.8, 7.8] });
        st.tag('1', [-25, 3.2, 1.75], [0.8, 2.6], C.amber); st.tag('2', [-11, 3.2, -1.75], [2.6, 5], C.amber); st.tag('3', [12, 3.2, 1.75], [6, 8.6], C.amber);
        st.arrow([[-22, LANE], ...shift(-19, LANE, -11, -LANE), ...shift(6, -LANE, 14, LANE), [18, LANE]], C.mint, [1.6, 8.4]);
        st.measure(-12, -4.2, 34, -4.2, '✓', [1.2, 5.6], C.mint);
        st.strip(17, -0.4, 41, 0.4, C.red, [8.4, 13.4], { opacity: 0.75 }); st.no([29, 2.6, 0], [8.6, 13.4]);
        st.car({ color: 0, path: back(st), keys: [[8.8, 0], [13.8, 84]] }); void you;
        st.scatter(26, (x, z) => Math.abs(z) > 7.5);
    }],

    'sharing-obstacle': [{ ...CROSS, size: [52, 28], T: 14, still: 4.2 }, st => {
        st.town({ arms: 'EW' });
        st.car({ type: 'wreck', pos: [1.5, 2.1, 'E'], hazard: true }); triangle(st, -6.2, 2.2); st.cone(-3.8, 0.9).cone(-3.8, 3);
        const you = st.car({ you: true, path: [[-26, LANE], ...shift(-12, LANE, -6, -1.5, 9), ...shift(8, -1.5, 14, LANE, 12), [26, LANE]], keys: [[0, 0], [3, 12], [7, 12], [13, 53.4]], left: [4.6, 9] });
        const a = st.car({ color: 5, path: back(st, -2), keys: [[0.6, 0], [6.6, 52]] });
        const b = st.car({ color: 1, path: back(st, -2), keys: [[1.8, 0], [7.8, 52]] });
        st.strip(-6, -3.4, 8, 0.2, C.blue, [1.4, 6.8], { opacity: 0.35 });
        st.tag('1', a, [1.8, 5.6], C.blue); st.tag('1', b, [2.8, 6.8], C.blue); st.tag('2', you, [2.4, 10], C.mint);
        st.arrow([[-14, LANE], ...shift(-12, LANE, -6, -1.5, 9), ...shift(8, -1.5, 14, LANE, 12), [17, LANE]], C.mint, [7, 11.6]);
    }],

    'sharing-lanes': [{ size: [66, 26], ground: C.grass, T: 13, still: 4.6, view: { az: -0.3 } }, st => {
        st.road(lane(st, 0), { w: 10.5, line: 'none', edges: true, verge: C.pave });
        for (const z of [-1.75, 1.75]) st.line(-33, z, 33, z, 0.16, C.paint, 1.8);
        const you = st.car({ you: true, path: [[-33, 3.5], ...shift(4, 3.5, 13, 0), [33, 0]], keys: [[0, 2], [6, 34], [12, 66.6]], left: [2, 9.4] });
        const a = st.car({ color: 1, path: lane(st, 0), keys: [[0.2, 0], [7.4, 66]] });
        st.car({ type: 'truck', id: 0, path: lane(st, 3.5), keys: [[0, 40], [13, 74]] });
        st.tag('1', a, [2, 6.4], C.blue); st.tag('2', you, [2, 10], C.mint);
        st.zone([[-7.5, -5.4], [0.6, -5.4], [0.6, -1.1], [-7.5, -1.1]], C.red, [2, 5.6], { follow: you, opacity: 0.45 });
        st.arrow([[0, 3.5], ...shift(4, 3.5, 13, 0), [18, 0]], C.mint, [5.8, 10]);
        for (let x = -28; x < 32; x += 7) st.palm(x, -9, 5);
        for (let x = -28; x < 32; x += 6) st.bush(x, 9.4, 0.8);
    }],

    // ------------------------------------------------------------ 6. vulnerable users

    'vulnerable-crossing': [{ ...CROSS, size: [44, 28], T: 14, still: 5 }, st => {
        st.town({ arms: 'EW', line: 'none' });
        st.line(-22, 0, -5, 0); st.line(5, 0, 22, 0); st.zebra(0, 0); halt(st, 'W', false, 3.4); halt(st, 'E', false, 3.4);
        st.sign('pedestrian-crossing', -3, 4.6, 'E', { size: 2.1 }); st.sign('pedestrian-crossing', 3, -4.6, 'W', { size: 2.1 });
        const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [3, wait('W', 3.4)], [9, wait('W', 3.4)], [13, 44]] });
        st.car({ color: 5, path: back(st), keys: [[0.6, 0], [3.8, wait('E', 3.4)], [8, wait('E', 3.4)], [12, 44]] });
        st.walker({ outfit: 2, id: 5, path: [[0.5, 9], [0.5, -9]], keys: [[0, 1.6], [2, 4.6], [8, 14.4], [11, 18]] });
        st.walker({ outfit: 1, id: 9, child: true, path: [[-0.4, 9], [-0.4, -9]], keys: [[0, 1.6], [2, 4.6], [8, 14.4], [11, 18]] });
        st.strip(-1.6, -3.5, 1.6, 3.5, C.mint, [1.2, 8.8], { opacity: 0.45 }); st.ok(you, [3, 8.8]);
    }],

    'vulnerable-school': [{ ...CROSS, size: [48, 30], T: 13, still: 4.8 }, st => {
        st.town({ arms: 'EW', skip: 'N' });
        st.building(-4, -11, 22, 6, 2, '#f1dfc2', { shop: false }).building(14, -11.4, 8, 5.4, 3); st.palm(-18, -10).tree(-20, -7, 3); st.box(7.5, 4.2, -11, 0.12, 8.4, 0.12, '#8d949a').box(8.6, 7.5, -11, 2.1, 1.4, 0.06, '#c1272d');
        st.sign('danger-children', -17, 4.5, 'E', { size: 2.2 }); st.sign('speed-30', -12.6, 4.5, 'E', { size: 2.2 });
        [[-1.5, 2], [4.2, 5], [13, 1]].forEach(([x, c], k) => st.car({ color: c, model: k, pos: [x, 2.75, 'E'], scale: 0.97 }));
        const you = st.car({ you: true, path: [[-24, 0.6], [24, 0.6]], keys: [[0, 0], [3.4, 15.8], [9, 15.8], [12.8, 48]] });
        const ball = st.mesh(st.own(new THREE.SphereGeometry(0.38, 16, 12)), st.own(new THREE.MeshStandardMaterial({ color: '#ff7a2a', roughness: 0.5 })));
        st.on(t => { const u = Math.max(0, Math.min(1, (t - 1.7) / 2.4)); ball.position.set(1.4 + u * 0.8, 0.4 + Math.abs(Math.cos(u * 9)) * (1 - u) * 1.3, 5 - u * 9.2); ball.rotation.x = -u * 14; });
        const kid = st.walker({ outfit: 1, id: 6, child: true, scale: 1.4, path: [[1.4, 8], [1.4, 4], [2, -3.2]], keys: [[1.6, 0], [3.4, 5], [5.4, 11.2], [6.2, 11.2], [9, 0]] });
        st.walker({ outfit: 3, id: 11, child: true, pos: [-6, -5, 'E'] }); st.walker({ outfit: 1, id: 2, child: true, pos: [-4.8, -5, 'W'] }); st.walker({ outfit: 2, id: 8, pos: [-8, -5.2, 'E'] });
        st.label('!', kid, [2.4, 5.6], { color: '#d8322b', up: 3 }); st.label('30', you, [0.6, 3], { color: '#129a63' });
        st.strip(-5.6, -1, 2.6, 2, C.amber, [2.6, 8.8], { opacity: 0.35 }); st.ok(you, [4, 8.8]);
    }],

    'vulnerable-pavement': [{ ...CROSS, size: [44, 30], T: 13, still: 4.4 }, st => {
        st.town({ arms: 'EW', skip: 'N' });
        st.building(-10, -10.6, 11, 6, 2); st.building(11, -10.6, 12, 6, 3); st.rect(-1.9, -15, 2.5, -3.3, '#b9ad99', 0.21);
        for (const x of [-2.6, 3.2]) st.box(x, 1, -8, 0.6, 2, 0.6, '#e9c79c');
        st.car({ color: 2, pos: [-10, 4.9, 'E'] }); st.no([-10, 3.2, 4.9], [1, 12]);
        const you = st.car({ you: true, path: [[0.2, -14], [0.2, -LANE, 4], [-22, -LANE]], keys: [[0, 2.4], [2.4, 5.6], [7, 5.6], [11.8, 32.5]], right: [2, 9.4] });
        const p = st.walker({ outfit: 0, id: 4, path: [[-12, -4.8], [14, -4.8]], keys: [[0, 2], [9, 25]] });
        st.walker({ outfit: 3, id: 7, path: [[12, -5.2], [-14, -5.2]], keys: [[0, 2], [8.4, 25]] });
        st.strip(-2, -6, 2.6, -3.5, C.mint, [1, 7], { opacity: 0.5 });
        st.tag('1', p, [1.4, 7], C.blue, { up: 3.1 }); st.tag('2', you, [1.4, 9.4], C.mint);
    }],

    'vulnerable-bikes': [{ size: [56, 26], ground: C.field, T: 12, still: 5, view: { az: -0.3, el: 0.8 } }, st => {
        country(st);
        const bike = st.car({ type: 'scooter', id: 3, color: 0, path: Array.from({ length: 30 }, (_, k) => [-28 + k * 2, 2.6 + Math.sin(k * 1.1) * 0.14]), keys: [[0, 14], [12, 44]] });
        const you = st.car({ you: true, path: [[-28, LANE], ...shift(-15, LANE, -7, -0.9), ...shift(8, -0.9, 16, LANE), [28, LANE]], keys: [[0, 0], [2.4, 11], [10.4, 56.4]], left: [1.6, 4.2], right: [7, 8.8] });
        const gap = st.strip(-1.3, 0, 1.3, 1, C.mint, [3.6, 7.4], { opacity: 0.9 }), text = st.tag('≥ 1 m', [0, 1.8, 0], [3.4, 7.4], C.mint, { size: 2.6 });
        st.on(() => { const a = you.z + you.side - 0.08, b = bike.z - 0.35; gap.position.set(bike.x, 0.24, a); gap.scale.set(1, 1, Math.max(0.1, b - a)); text.position.set(bike.x, 1, 5.8); });
        st.ok(you, [4, 7.2]); st.scatter(16, (x, z) => Math.abs(z) > 7.5);
    }],

    'vulnerable-animals': [{ size: [56, 28], ground: C.dry, T: 15, still: 8.4 }, st => {
        country(st);
        st.sign('danger-animals', -20, 4.9, 'E', { size: 2.2 });
        const cart = st.car({ type: 'cart', id: 1, path: lane(st, 2.2), keys: [[0, 18], [15, 33]] });
        const you = st.car({ you: true, path: [[-28, LANE], ...shift(-13, LANE, -5, -1.7), ...shift(6, -1.7, 15, LANE), [28, LANE]], keys: [[0, 0], [3, 10.4], [6.4, 13.4], [14, 56.5]], left: [5, 8.4], right: [10, 12] });
        st.car({ color: 5, path: back(st), keys: [[1.2, 0], [6.6, 56]] });
        st.label('🔇', you, [2.6, 6], { color: '#24505a' }); st.measure(-8, 4.6, -3, 4.6, '', [0, 0.1]);
        st.arrow([[-15, LANE], ...shift(-13, LANE, -5, -1.7), ...shift(6, -1.7, 15, LANE), [18, LANE]], C.mint, [6.2, 12]); void cart;
        for (let k = 0; k < 7; k++) st.walker({ outfit: 6, id: k, pos: [12 + (k % 4) * 1.7, -8.4 - Math.floor(k / 4) * 1.5 - (k % 2) * 0.5, k], scale: 1.1 });
        st.walker({ outfit: 0, id: 4, pos: [9.6, -8.6, 'E'] }); st.scatter(18, (x, z) => Math.abs(z) > 7 && !(x > 7 && x < 21 && z < 0), ['rock', 'bush', 'palm']);
    }],

    // ------------------------------------------------------------ 7. emergencies

    'emergency-siren': [{ size: [66, 26], ground: C.asphalt, T: 12, still: 4.8, view: { az: -0.35 } }, st => {
        st.town({ ew: 8.4, arms: 'EW' });
        const pull = (x0, stop, t1, look) => st.car({ ...look, path: [[-33, 2], ...shift(stop - 9, 2, stop - 3, 3.1, 14), [33, 3.1]], keys: [[0, x0], [t1, stop + 33], [7.6, stop + 33], [12, stop + 47]], right: [1.4, 5], left: [7.4, 11] });
        const you = pull(14, -7, 3.4, { you: true }); pull(26, 4, 3.4, { color: 5 }); pull(37, 15, 3.2, { type: 'taxi', color: 1 });
        st.car({ type: 'ambulance', path: [[-33, 2], ...shift(-24, 2, -15, -0.6), [33, -0.6]], keys: [[1.4, 0], [8, 66]], siren: true });
        st.car({ color: 1, path: [[33, -2], ...shift(20, -2, 13, -3.1, 14), [-33, -3.1]], keys: [[0, 4], [3.2, 23], [7, 23], [11.6, 66]], right: [1, 4] });
        st.strip(-24, -1.9, 32, 0.9, C.red, [2, 7.4], { opacity: 0.28 });
        st.arrow([[-15, 2], ...shift(-13, 2, -9, 3.1, 14), [-4, 3.1]], C.mint, [1.4, 4.4]); st.ok(you, [3.6, 7.4]);
    }],

    'emergency-breakdown': [{ size: [72, 28], ground: C.field, T: 13, still: 9, view: { az: -0.35 } }, st => {
        country(st, { w: 7.6 }); st.rail(-34, 7.4, 34, 7.4); st.rect(-36, 3.8, 36, 6.6, '#8d8778', 0.03);
        const you = st.car({ you: true, path: [[-36, 1.9], ...shift(2, 1.9, 10, 5), [36, 5]], keys: [[0, 18], [3, 50.4], [13, 50.4]], hazard: [1.2, 13] });
        st.walker({ outfit: 1, id: 9, path: [[14.4, 6.7], [5, 6.5], [-15, 6.2]], keys: [[3.2, 0], [7.4, 29]], when: [3.2, 12.8] });
        triangle(st, -15.6, 4.6, [7.2, 13]);
        for (const [x, id, outfit] of [[16, 5, 2], [17.4, 2, 1]]) st.walker({ outfit, id, path: [[x, 6.7], [x + 3, 9.4]], keys: [[3.4, 0], [5.6, 4.4]], when: [3.4, 12.8], child: id === 2 });
        st.measure(-15.6, 8.6, 12, 8.6, '30 m', [7.6, 12.7], C.amber, { size: 2.6, lift: 2.2 });
        st.label('▲', [-15.6, 3.4, 4.6], [7.6, 12.7], { color: '#d8322b' }); void you;
        st.car({ color: 1, path: [[-36, 1.9], ...shift(-19, 1.9, -8, -0.6), ...shift(19, -0.6, 28, 1.9), [36, 1.9]], keys: [[7.6, 0], [12.4, 72.5]], left: [8, 10] });
        st.car({ color: 5, path: back(st, -2), keys: [[2, 0], [7, 72]] });
        st.scatter(20, (x, z) => Math.abs(z) > 10.6);
    }],

    'emergency-accident': [{ ...CROSS, size: [48, 30], T: 15, still: 9.6 }, st => {
        st.town({ arms: 'EW' });
        st.car({ color: 0, pos: [4, -0.4, 0.5], hazard: true }); st.car({ color: 1, pos: [8.7, 1, 3.5], hazard: true });
        const you = st.car({ you: true, path: lane(st, 2.2), keys: [[0, 0], [3, 14], [15, 14.01]], hazard: [1.6, 15] });
        triangle(st, -16.4, 2, [4, 15]); for (const x of [-4.6, -2.6, -0.6]) st.cone(x, -0.4);
        st.walker({ outfit: 1, id: 8, lie: true, pos: [4.6, 5, 'E'] });
        st.walker({ outfit: 4, id: 3, path: [[-9, 4.8], [3.4, 4.8]], keys: [[9.4, 0], [11, 12.4]], when: [4.6, 14.8], pose: t => t > 5.2 && t < 9.2 ? 'phone' : null });
        st.walker({ outfit: 2, id: 5, pos: [6.4, 5.6, 'W'] });
        st.strip(-16.4, -0.2, 11, 3.4, C.amber, [2.6, 14.6], { opacity: 0.28 });
        st.tag('1', [-14, 4, 2], [3, 14.6], C.amber, { size: 2.8 }); st.label('2 · 19 · 177 · 15', [-8, 5.4, 4.8], [5.6, 14.6], { color: '#1f5fbf', size: 2.6 }); st.tag('3', [4.6, 3.4, 5], [10.6, 14.6], C.mint, { size: 2.8 }); void you;
    }],

    'emergency-constat': [{ ...CROSS, size: [48, 28], T: 14, still: 6.2 }, st => {
        st.town({ arms: 'EW' });
        const a = [[-24, LANE], ...shift(6, LANE, 12, 2.6, 14), [24, 2.6]];
        st.car({ you: true, path: a, keys: [[0, 4], [2.2, 18.2], [8.6, 18.2], [11.4, 30], [14, 30.01]], hazard: [2.4, 14] });
        st.car({ color: 1, path: a, keys: [[0, 18], [1.6, 22.9], [2.4, 23.2], [8.2, 23.2], [11, 37], [14, 37.01]], hazard: [2.4, 14] });
        st.walker({ outfit: 1, id: 9, pos: [-3.2, 4.6, 'E'], when: [3, 8.4], pose: 'point' }); st.walker({ outfit: 3, id: 7, pos: [-1, 4.6, 'W'], when: [3, 8.4] });
        st.card([-2, 6.6, 4.6], [3.8, 8.3], 5, 420, 320, (g, w, h) => {
            g.fillStyle = '#fffdf7'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 20); g.fill();
            g.fillStyle = '#2b7fc4'; g.fillRect(18, 74, 186, 228); g.fillStyle = '#f0c63a'; g.fillRect(216, 74, 186, 228);
            g.fillStyle = '#22343c'; g.font = `800 36px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Constat amiable', w / 2, 42);
            g.fillStyle = '#fff'; g.font = `800 60px ${FONT}`; g.fillText('A', 110, 120); g.fillText('B', 308, 120);
            g.fillStyle = 'rgba(255,255,255,.85)'; for (const x of [36, 234]) for (let k = 0; k < 4; k++) g.fillRect(x, 168 + k * 32, 150 - k % 2 * 40, 15);
        });
        st.car({ color: 5, path: lane(st, 1.6), keys: [[11, 0], [14, 24]] }); st.arrow([[-6, LANE], ...shift(6, LANE, 12, 2.6, 14), [17, 2.6]], C.mint, [8.6, 13]);
    }],

    // ------------------------------------------------------------ 8. safety

    'safety-alcohol': [{ size: [60, 26], ground: C.asphalt, T: 12, still: 4.4, night: 0.85 }, st => {
        st.town({ arms: 'EW' });
        const weave = Array.from({ length: 25 }, (_, k) => [-30 + k * 2, LANE + Math.sin(k * 0.62) * 1.7]);
        const a = st.car({ color: 0, path: [...weave, [22, LANE], [30, LANE]], keys: [[0, 2], [6.6, 43], [12, 43.01]] });
        st.arrow([[-28, LANE], ...weave.slice(2, 19)], C.red, [0.6, 7], { w: 0.45, opacity: 0.6 });
        st.car({ type: 'van', id: 2, pos: [22, 2.2, 'W'], siren: true }); st.cone(16, 0.4).cone(16, 2).cone(16, 3.4);
        st.walker({ outfit: 4, id: 12, pos: [14.4, 4.5, 'W'], pose: t => t > 3.6 && t < 7 ? 'stop' : 'point' });
        st.car({ color: 1, path: back(st, -2.1), keys: [[0.6, 0], [4, 31], [5.2, 38], [9, 60]] });
        for (const x of [-22, -6, 10, 26]) st.lamp(x, 4.8, -1);
        st.no(a, [1, 6.4]); st.label('0.2 g/l', [9, 6, 3], [7, 11.7], { color: '#d8322b', size: 3 });
    }],

    'safety-phone': [{ size: [66, 28], ground: C.field, T: 11, still: 6.8, view: { az: -0.3, el: 0.75 } }, st => {
        const row = (z, look, react, stop, color, icon) => {
            st.road([[-33, z], [33, z]], { w: 5, line: 'none', edges: true, verge: C.sand });
            st.walker({ outfit: react < 3 ? 1 : 3, id: 4, path: [[20.6, z - 5], [20.6, z + 1.4]], keys: [[1.6, 0.6], [3.6, 5]] });
            const a = st.car({ ...look, path: [[-33, z], [33, z]], keys: [[0, 0], [2.8, 22.4], [react, 22.4 + (react - 2.8) * 8], [stop, 22.4 + (react - 2.8) * 8 + 10.6], [11, 22.4 + (react - 2.8) * 8 + 10.61]], brake: [react, 11] });
            st.strip(-8.5, z - 2.2, -8.5 + (react - 2.8) * 8, z + 2.2, C.amber, [react, 10.7], { opacity: 0.6 });
            st.strip(-8.5 + (react - 2.8) * 8, z - 2.2, 2.2 + (react - 2.8) * 8, z + 2.2, color, [react + 1, 10.7], { opacity: 0.55 });
            st.label(icon, a, [0.5, 10.7], { color: react < 3.6 ? '#129a63' : '#d8322b', size: 2.4 });
            return a;
        };
        row(6, { you: true }, 3.5, 6, C.mint, '👀');
        const bad = row(-6, { color: 0 }, 4.9, 7.3, C.red, '📱');
        st.no([19.4, 4.4, -6], [7, 10.7], { size: 2.6 }); void bad;
        st.scatter(12, (x, z) => Math.abs(z) > 11 || Math.abs(z) < 0.6, ['bush', 'rock']);
    }],

    'safety-belt': [{ size: [14, 8], ground: C.sand, T: 11, still: 7, view: { az: 0.45, el: 0.62, zoom: 1.2, top: 2.4 } }, st => {
        // A car twice life size, cut open: tub, dashboard, seats and the people in them.
        const body = '#e9eef0';
        st.rect(-7, -4, 7, 4, C.country); st.line(-7, -3.3, 7, -3.3, 0.16, C.paint, 1);
        st.box(-0.2, 0.28, 0, 7.6, 0.16, 3.5, '#59636c').box(4.6, 0.75, 0, 2.2, 0.8, 3.4, body).box(-4.4, 0.75, 0, 1, 0.8, 3.4, body);
        st.box(-0.2, 0.6, -1.78, 7.6, 0.75, 0.14, body).box(-0.2, 0.6, 1.78, 7.6, 0.75, 0.14, body);
        st.box(3.35, 1.2, 0, 0.5, 0.75, 3.1, '#2b3238');
        for (const s of [-1, 1]) { st.box(5.72, 0.85, s * 1.2, 0.1, 0.3, 0.6, '#fff1c9').box(-4.92, 0.9, s * 1.25, 0.08, 0.28, 0.5, '#d8322b'); for (const x of [4, -3.3]) st.mesh(st.own(new THREE.CylinderGeometry(0.72, 0.72, 0.45, 24).rotateX(Math.PI / 2)), st.own(new THREE.MeshStandardMaterial({ color: '#1b1c1f', roughness: 0.8 })), { x, y: 0.72, z: s * 1.95 }); }
        const wheel = st.mesh(st.own(new THREE.TorusGeometry(0.42, 0.06, 8, 24)), st.own(new THREE.MeshStandardMaterial({ color: '#16181b' })), { x: 2.75, y: 1.5, z: -0.85 }); wheel.rotation.y = Math.PI / 2; wheel.rotation.x = 0.3;
        seated(st, 1.3, -0.85, '#2f7fb8', 1, 1.4); seated(st, 1.3, 0.85, '#c25a3c', 1, 2.6); seated(st, -2, -0.85, '#e0b03a', 0.62, 3.8, true); seated(st, -2, 0.85, '#7d4fa0', 0.95, 5);
        st.ok([1.3, 3.4, -0.85], [1.8, 10.7], { size: 0.9 }); st.ok([1.3, 3.4, 0.85], [3, 10.7], { size: 0.9 }); st.ok([-2, 3.4, 0.85], [5.4, 10.7], { size: 0.9 });
        st.label('< 10', [-2, 3.2, -0.85], [4.2, 10.7], { color: '#1f5fbf', size: 1 });
    }],

    'safety-fatigue': [{ size: [84, 28], ground: C.dry, T: 14, still: 4.6, night: 0.8, view: { az: -0.32 } }, st => {
        country(st); st.rect(14, 3.5, 38, 10.6, C.country, 0.03); st.sign('parking', 11, 5.2, 'E', { size: 2.4 });
        for (let x = 20; x <= 36; x += 3.4) st.line(x, 6.6, x, 10.4, 0.14);
        st.building(26, 12, 12, 2.8, 1, '#f1dfc2', { shop: true }); st.lamp(15, 11, -1).lamp(37, 11, -1);
        const you = st.car({ you: true, path: [[-42, LANE], [-24, LANE, 30], [-14, 3.6, 24], [-5, 1.2, 24], [8, LANE, 24], [13, LANE, 12], [18.5, 5.4, 9], [23.4, 5.4, 4], [23.4, 11, 4]], keys: [[0, 2], [6.2, 46], [10, 69.6], [14, 69.61]], right: [5.6, 9.6] });
        st.arrow([[-34, LANE], [-24, LANE, 30], [-14, 3.6, 24], [-6, 1.4]], C.red, [1.4, 5], { w: 0.5, opacity: 0.7 });
        st.label('💤', you, [1.6, 4.8], { color: '#d8322b', size: 2.6 }); st.label('2 h', [-28, 6, 1.7], [0.6, 5], { color: '#24364f', size: 3 }); st.label('☕', you, [10.2, 13.7], { color: '#129a63', size: 2.8 });
        st.car({ type: 'truck', id: 1, path: back(st), keys: [[4.6, 0], [11.6, 84]] }); st.scatter(16, (x, z) => Math.abs(z) > 7 && !(z > 0 && x > 9), ['palm', 'rock', 'bush']);
    }],

    'safety-penalties': [{ size: [40, 22], ground: C.sand, T: 12, still: 10.4, view: { az: -0.35, el: 0.45, top: 10, zoom: 1.05 } }, st => {
        const steps = ['#4e9c86', '#c9a13b', '#d9772f', '#c03a35'];
        steps.forEach((color, k) => {
            const x = -14.4 + k * 9.6, h = 0.7 + k * 1.1;
            const m = st.mesh(st.own(new THREE.BoxGeometry(8.6, 1, 8).translate(0, 0.5, 0)), st.own(new THREE.MeshStandardMaterial({ color, roughness: 0.7 })), { x });
            st.on(t => { m.scale.y = h * smooth((t - 0.5 - k * 2) / 0.8) + 0.05; });
        });
        const on = k => [1.2 + k * 2, 11.7];
        st.card([-14.4, 4.4, 0], on(0), 3.6, 300, 180, (g, w, h) => { g.fillStyle = '#2f8f6b'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 18); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke(); g.fillStyle = '#fff'; g.font = `800 72px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MAD', w / 2, h / 2 + 4); });
        for (let k = 0; k < 10; k++) { const d = st.disc(0, 0, 0.5, C.mint, on(1), { opacity: 1 }); d.position.set(-7.6 + (k % 5) * 1.4, 1.9, -0.8 + Math.floor(k / 5) * 1.4); st.on(t => { const gone = t > 3.6 + (9 - k) * 0.5 && k > 4; d.material.color.set(gone ? C.red : C.mint); d.scale.setScalar(gone ? 0.55 : 1); }); }
        st.tag('− pts', [-4.8, 4.6, 0], on(1), C.amber, { size: 2.4 });
        const c = st.car({ color: 1, pos: [4.8, 0, 0.35], when: on(2), hazard: true }); st.on(() => { c.group.position.y = 2.95; });
        st.label('🔒', [4.8, 6.6, 0], on(2), { color: '#8a3f12', size: 2.6 });
        st.card([14.4, 7.6, 0], on(3), 5, 420, 290, (g, w, h) => {
            g.fillStyle = '#fffdf7'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.fill(); g.fillStyle = '#c65a6b'; g.beginPath(); g.roundRect(4, 4, w - 8, 78, [22, 22, 0, 0]); g.fill();
            g.fillStyle = '#fff'; g.font = `800 38px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Permis de conduire', w / 2, 46); g.fillStyle = '#dfe7ea'; g.fillRect(34, 108, 112, 140); g.fillStyle = '#c9cfd2'; for (let k = 0; k < 4; k++) g.fillRect(170, 112 + k * 38, 210, 16);
            g.strokeStyle = '#d8322b'; g.lineWidth = 26; g.lineCap = 'round'; g.beginPath(); g.moveTo(60, 60); g.lineTo(w - 60, h - 50); g.moveTo(w - 60, 60); g.lineTo(60, h - 50); g.stroke();
        });
        st.scatter(14, (x, z) => Math.abs(z) > 6, ['bush', 'rock']);
    }],

    // ------------------------------------------------------------ 9. observation

    'observation-look': [{ ...CROSS, size: [48, 26], T: 13, still: 4.4, view: { el: 0.8 } }, st => {
        st.town({ arms: 'EW' });
        const you = st.car({ you: true, path: [[-6, 2.7], [-4.8, 2.7, 3], [1.4, 0.2, 6], [8.6, 0.2, 6], [13, LANE, 6], [24, LANE]], keys: [[0, 0], [8, 0], [12.6, 30.1]], left: [4.6, 10.4] });
        st.car({ color: 2, pos: [2.8, 2.75, 'E'], model: 1, scale: 0.96, when: [-1, 99] }); st.car({ color: 5, pos: [-12, 2.75, 'E'], scale: 0.96 });
        st.car({ type: 'moto', id: 2, color: 0, path: lane(st, 1), keys: [[2.6, 0], [8, 48]] });
        st.gaze(you, t => t < 2 ? 0 : t < 3.6 ? -2.75 : t < 5.6 ? -2.1 : t < 6.6 ? 0 : t < 7.8 ? -2.1 : 0, { when: [0.6, 8.6], r: 13, half: 0.26 });
        st.tag('1', you, [0.6, 2], C.mint); st.tag('2', you, [2, 3.6], C.mint); st.tag('3', you, [3.6, 7.8], C.mint); st.ok(you, [8.2, 11]);
    }],

    'observation-mirrors': [{ carOnly: true, size: [44, 24], ground: C.field, T: 12, still: 10, view: { az: -0.3, el: 0.95 } }, st => {
        st.road(lane(st, 0), { w: 10.5, line: 'none', edges: true, verge: C.sand });
        for (const z of [-1.75, 1.75]) st.line(-22, z, 22, z, 0.16, C.paint, 1.8);
        const you = st.car({ you: true, path: [[8, 0], [9, 0]], keys: [[0, 0], [12, 0.01]] });
        const mirror = (pts, color, n, when, at) => { st.zone(pts, color, when, { opacity: 0.5 }); st.tag(n, at, when, color, { size: 2.3 }); };
        mirror([[6.4, 0.5], [6.4, -0.5], [-20, -3], [-20, 3]], C.blue, '1', [0.8, 11.7], [-10, 2.6, 0]);
        mirror([[9.4, -1], [-12, -5], [-12, -1.9]], C.mint, '2', [3, 11.7], [-6, 2.6, -3.6]);
        mirror([[9.4, 1], [-12, 5], [-12, 1.9]], C.amber, '3', [5.2, 11.7], [-6, 2.6, 3.6]);
        st.car({ color: 1, path: [[-22, 0], [22, 0]], keys: [[0, 5], [12, 11]] }); st.car({ color: 0, path: [[-22, -3.5], [22, -3.5]], keys: [[0, 3], [12, 14]] });
        st.car({ type: 'moto', id: 1, color: 5, path: [[-22, 3.4], [22, 3.4]], keys: [[0, 3], [12, 16]] }); void you;
        st.scatter(16, (x, z) => Math.abs(z) > 8);
    }],

    'observation-blind': [{ carOnly: true, size: [44, 24], ground: C.field, T: 12, still: 5.6, view: { az: -0.3, el: 0.95 } }, st => {
        st.road(lane(st, 0), { w: 10.5, line: 'none', edges: true, verge: C.sand });
        for (const z of [-1.75, 1.75]) st.line(-22, z, 22, z, 0.16, C.paint, 1.8);
        const you = st.car({ you: true, path: [[3, 0], [4, 0]], keys: [[0, 0], [12, 0.01]], left: [1, 11] });
        st.zone([[4.4, -1], [-17, -5], [-17, -1.9]], C.mint, null, { opacity: 0.35 }); st.zone([[4.4, 1], [-17, 5], [-17, 1.9]], C.mint, null, { opacity: 0.35 });
        for (const s of [-1, 1]) st.zone([[3.6, s * 1.1], [3.2, s * 5.1], [-5.4, s * 5.1], [-5.4, s * 3.1]], C.red, null, { opacity: 0.55 });
        const m = st.car({ type: 'moto', id: 1, color: 0, path: lane(st, -3.7), keys: [[0, 2], [4, 18.5], [7.6, 20.5], [12, 44]] });
        st.label('?', m, [3.2, 8], { color: '#d8322b', size: 2.6 });
        st.gaze(you, () => -2.35, { when: [6, 9], r: 10, half: 0.35, color: C.amber, opacity: 0.6 }); st.ok(you, [6.4, 9]);
        st.no([-1.6, 1.8, 4.6], [0.6, 11.6], { size: 1.8 }); st.scatter(16, (x, z) => Math.abs(z) > 8);
    }],

    'observation-msm': [{ size: [74, 26], ground: C.grass, T: 13, still: 7, view: { az: -0.32 } }, st => {
        st.road(lane(st, 0), { w: 7, line: 'dash', edges: true, verge: C.pave });
        const path = [[-37, LANE], ...shift(0, LANE, 10, -LANE), [37, -LANE]];
        const you = st.car({ you: true, path, keys: [[0, 2], [12.6, 74.7]], left: [4, 10] });
        st.car({ type: 'van', id: 1, pos: [25, 2, 'E'], hazard: true });
        [['1', -25, 1, C.blue], ['2', -15, 3.8, C.amber], ['3', -5, 5.6, C.red], ['4', 7, 7.4, C.mint]].forEach(([n, x, t, color], k) => { st.disc(x, k === 3 ? -0.9 : LANE, 1.5, color, [0.3, 12.7], { opacity: 0.5 }); st.tag(n, [x, 4.4, k === 3 ? -0.9 : LANE], [t, 12.7], color, { size: 2.8 }); });
        st.gaze(you, () => -2.85, { when: [1.4, 3.6], r: 10, color: C.blue }); st.gaze(you, () => -2, { when: [5.6, 7], r: 9, color: C.red });
        st.arrow([[-2, LANE], ...shift(0, LANE, 10, -LANE), [15, -LANE]], C.mint, [7, 12]);
        st.scatter(22, (x, z) => Math.abs(z) > 7.5);
    }],

    'observation-junction': [{ ...CROSS, T: 13, still: 3.4, view: { el: 0.82 } }, st => {
        st.town(); halt(st, 'S', true); post(st, 'yield', 'S'); st.zebra(0, 9.4, 'z', 7, 2.4);
        const you = st.car({ you: true, path: go(st, 'S', 'N'), keys: [[0, 2], [2, wait('S', 4.4)], [8.4, wait('S', 4.4)], [12, 32]] });
        st.gaze(you, t => t < 4 ? -1.25 : t < 5.8 ? 1.25 : t < 7.6 ? -1.25 : 0, { when: [2.2, 8.2], r: 18, half: 0.34 });
        st.tag('1', [-13, 2.6, 3], [2.4, 8.2], C.mint, { size: 2.6 }); st.tag('2', [14, 2.6, 3], [4, 8.2], C.mint, { size: 2.6 }); st.tag('3', [-13, 5.6, 3], [5.8, 8.2], C.mint, { size: 2.6 });
        st.car({ color: 1, path: go(st, 'W', 'E'), keys: [[1.4, 0], [5.6, 44]] }); st.car({ color: 5, path: go(st, 'E', 'W'), keys: [[3, 0], [7.4, 44]] });
        st.walker({ outfit: 0, id: 4, path: [[-8, -4.9], [14, -4.9]], keys: [[0, 0], [9.4, 22]] }); st.ok(you, [8.4, 11]);
    }],

    'observation-drive': [{ ...CROSS, size: [44, 28], T: 10, still: 3.2, view: { el: 0.8 } }, st => {
        st.town(); halt(st, 'W', true); post(st, 'yield', 'W');
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 4], [1.8, wait('W')], [6.6, wait('W')], [9.8, 44]] });
        st.gaze(you, t => t < 2 ? 0 : t < 4.2 ? -1.15 : t < 6.2 ? 1.15 : 0, { when: [0.6, 8], r: 14, half: 0.36 });
        const key = (text, x, z, when) => st.card([x, 4.2, z], when, 3, 160, 160, (g, w) => { g.fillStyle = '#0d1b1b'; g.beginPath(); g.roundRect(6, 6, w - 12, w - 12, 30); g.fill(); g.strokeStyle = C.mint; g.lineWidth = 9; g.stroke(); g.fillStyle = '#fff'; g.font = `800 88px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, w / 2 + 6); });
        key('J', -5, -8.5, [2, 4.2]); key('L', -5, 9.5, [4.2, 6.2]);
        st.car({ color: 5, path: go(st, 'N', 'S'), keys: [[1.4, 0], [5.4, 28]] }); st.ok(you, [6.6, 9]);
    }]
};
