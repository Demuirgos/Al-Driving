// Dioramas of lessons 10 to 13: motorway, country roads, night and weather, parking.

import { C, smooth, Path } from './stage.js';
import { LANE, MW, halt, motorway, stream, shift } from './places.js';

const CROSS = { size: [42, 28], ground: C.asphalt };
const lane = (st, z = LANE) => [[-st.w / 2, z], [st.w / 2, z]];
const back = (st, z = -LANE) => [[st.w / 2, z], [-st.w / 2, z]];
const country = (st, opt) => st.road(lane(st, 0), { edges: true, verge: C.sand, ...opt });
const WAY = { size: [84, 38], ground: C.field, view: { az: -0.36, el: 0.7, zoom: 1.06 } };
const far = st => stream(st, -MW.right, 'W', 15, [[0.4, { type: 'truck', id: 2 }], [4.4, {}], [9, { type: 'van', id: 1 }]], 3);
const verge = (st, n = 18) => st.scatter(n, (x, z) => z < -14.6, ['tree', 'bush', 'palm', 'bush']);

export default {
    // ------------------------------------------------------------ 10. motorway

    'motorway-enter': [{ ...WAY, T: 13, still: 6.6 }, st => {
        const ramp = [[-42, 17.4], [-24, 17.4, 30], [-8, 10.9, 30], [8, 10.9, 30], [18, MW.right, 40], [42, MW.right]];
        st.road(ramp.slice(0, 4), { w: 5, line: 'none', edges: true, color: C.asphalt }); motorway(st, { gap: [-4, 26] });
        st.sign('motorway', -27, 14, 'E', { size: 2.8, y: 3 });
        const you = st.car({ you: true, path: ramp, keys: [[0, 0], [5, 30], [10.4, 86]], left: [5.2, 8.6] });
        const t = st.car({ type: 'cart', id: 1, path: [[-42, 17.6], [0, 17.6]], keys: [[6, 0], [10, 9], [13, 9.01]] });
        st.walker({ outfit: 1, id: 4, pos: [-30.5, 14.2, 'E'] });
        st.no(t, [9, 12.8], { up: 3.6 }); st.no([-30.5, 3.6, 14.2], [1, 12.8]); st.ok(you, [2.6, 6]);
        far(st); stream(st, MW.left, 'E', 21, [[1, {}], [7, {}]], 0); st.car({ color: 1, path: lane(st, MW.right), keys: [[0.2, 0], [5, 84]] }); verge(st);
    }],

    'motorway-speed': [{ carOnly: true, ...WAY, T: 11, still: 4.6 }, st => {
        motorway(st); st.sign('speed-120', -33, 13.9, 'E', { size: 2.8, y: 3 });
        const fast = st.car({ color: 1, path: lane(st, MW.left), keys: [[1, 0], [11, 84]] }), you = st.car({ you: true, path: lane(st, MW.right), keys: [[0, 20], [11, 80]] });
        const slow = st.car({ color: 4, path: lane(st, MW.right), keys: [[0, 50], [11, 84]] });
        st.tag('120', fast, [2.8, 6.4], C.red, { size: 2.6 }); st.tag('90', you, [1, 6.2], C.mint, { size: 2.6 }); st.tag('≥ 60', slow, [0.4, 8.6], C.amber, { size: 2.6 });
        far(st); st.car({ color: 5, path: lane(st, MW.left), keys: [[5.2, 0], [11, 52]] }); verge(st); st.scatter(6, (x, z) => z > 15, ['bush', 'tree']);
    }],

    'motorway-join': [{ ...WAY, T: 13, still: 6.2 }, st => {
        const ramp = [[-42, 17.4], [-26, 17.4, 30], [-12, 10.9, 30], [10, 10.9, 34], [22, MW.right, 40], [42, MW.right]];
        st.road(ramp.slice(0, 3).concat([[18, 10.9]]), { w: 4.4, line: 'none', color: C.asphalt }); motorway(st, { gap: [-8, 26] });
        const you = st.car({ you: true, path: ramp, keys: [[0, 0], [3.4, 20], [7, 52], [10.2, 86]], left: [3.6, 8.8] });
        const a = st.car({ color: 5, path: lane(st, MW.right), keys: [[1.6, 0], [8, 84]] }), b = st.car({ type: 'truck', id: 0, path: lane(st, MW.right), keys: [[5.6, 0], [13, 84]] });
        st.arrow([[-22, 16], [-12, 10.9, 30], [4, 10.9]], C.amber, [1.4, 5.6], { w: 0.9 }); st.arrow([[6, 10.9], [10, 10.9, 34], [22, MW.right, 40], [30, MW.right]], C.mint, [5.6, 10], { w: 0.9 });
        st.tag('1', [-18, 4, 14], [0.8, 5], C.amber, { size: 2.8 }); st.tag('2', [2, 4, 11.4], [3.8, 8], C.blue, { size: 2.8 }); st.tag('3', [24, 4, 8.4], [6.2, 11], C.mint, { size: 2.8 });
        st.gaze(you, () => -2.5, { when: [4, 6.2], r: 15, color: C.blue }); void a; void b;
        far(st); stream(st, MW.left, 'E', 21, [[3.4, {}]], 1); verge(st);
    }],

    'motorway-lanes': [{ ...WAY, T: 13, still: 4.5 }, st => {
        motorway(st); const path = [[-42, MW.right], ...shift(-20, MW.right, -8, MW.left, 60), ...shift(14, MW.left, 26, MW.right, 60), [42, MW.right]];
        st.strip(-42, 5.9, 42, 9.2, C.mint, null, { opacity: 0.16 });
        const you = st.car({ you: true, path, keys: [[0, 0], [9.6, 85.2]], left: [1, 4.2], right: [5.8, 8.2] });
        st.car({ type: 'truck', id: 1, path: lane(st, MW.right), keys: [[0, 31], [12, 55]] });
        st.arrow([[-24, MW.right], ...path.slice(1, 5), [32, MW.right]], C.mint, [1.8, 9.2], { w: 0.9 });
        st.tag('1', [-18, 4, 6.6], [1.4, 5], C.amber, { size: 2.6 }); st.tag('2', [24, 4, 6], [5.6, 9.6], C.mint, { size: 2.6 }); void you;
        far(st); verge(st); st.scatter(6, (x, z) => z > 15, ['bush', 'tree']);
    }],

    'motorway-forbidden': [{ ...WAY, T: 13, still: 8 }, st => {
        motorway(st); st.rail(-41, 13.6, 41, 13.6);
        st.car({ color: 5, pos: [12, 11.2, 'E'], hazard: true }); [[14, 5, 2], [15.6, 9, 1]].forEach(([x, id, outfit]) => st.walker({ outfit, id, pos: [x, 15.4, 'W'] })); st.ok([15, 3.8, 15.4], [0.8, 12.7]);
        st.measure(-18, 15, 12, 15, '', [99, 100]);
        const a = st.car({ color: 0, path: lane(st, MW.shoulder), keys: [[2.6, 0], [5.6, 26], [13, 26.01]] }); st.no(a, [3.2, 12.7], { size: 2.6 });
        st.arrow([[20, MW.left], [30, MW.left, 3.6], [30, -MW.left, 3.6], [18, -MW.left]], C.red, [5, 12.7], { w: 1 }); st.no([31, 4, 0], [5.4, 12.7], { size: 2.6 });
        st.arrow([[4, MW.right], [-10, MW.right]], C.red, [7, 12.7], { w: 1 }); st.no([-11, 3, MW.right], [7.4, 12.7], { size: 2.6 });
        st.car({ you: true, path: lane(st, MW.right), keys: [[0, 2], [5.4, 84]] }); far(st); verge(st);
    }],

    'motorway-exit': [{ ...WAY, T: 13, still: 5.6 }, st => {
        const ramp = [[-42, MW.right], [-24, MW.right, 40], [-12, 10.9, 34], [8, 10.9, 30], [22, 17.4, 30], [42, 17.4]];
        st.road([[-16, 10.9], ...ramp.slice(3)], { w: 4.4, line: 'none', color: C.asphalt }); motorway(st, { gap: [-26, 6] });
        const you = st.car({ you: true, path: ramp, keys: [[0, 0], [2.6, 26], [5.6, 51], [11.8, 86]], right: [0.4, 5.6] });
        st.arrow([[-30, MW.right], ...ramp.slice(1, 3), [4, 10.9]], C.mint, [0.6, 5], { w: 0.9 }); st.arrow([[6, 10.9], [8, 10.9, 30], [22, 17.4, 30], [32, 17.4]], C.amber, [3.8, 10], { w: 0.9 });
        st.label('120', you, [0.3, 2.8], { color: '#1f5fbf' }); st.label('60', you, [6.6, 11], { color: '#129a63' }); st.sign('speed-60', 14, 18.4, 'E', { size: 1.4 });
        st.car({ color: 1, path: lane(st, MW.right), keys: [[2.4, 0], [8, 84]] }); far(st); verge(st); st.scatter(3, (x, z) => z > 15 && x < -4, ['bush']);
    }],

    // ------------------------------------------------------------ 11. country roads

    'country-town': [{ carOnly: true, size: [72, 28], ground: C.field, T: 11, still: 3.6 }, st => {
        country(st); st.sign('agglo-end', -8, 5, 'E', { size: 3.2, y: 2.8 }); st.sign('agglo-start', -8, -5, 'W', { size: 3.2, y: 2.8 }); st.sign('speed-100', 4, 5, 'E', { size: 2.2 });
        for (let x = -33; x < -12; x += 7) st.building(x, -10, 6.2, 6, 2); st.palm(-30, 8).palm(-20, 8.4).building(-25, 11.4, 6, 4, 1);
        const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [3.8, 26], [8.6, 72]] });
        st.strip(-36, -3.5, -8, 3.5, C.blue, null, { opacity: 0.16 }); st.label('60', you, [0.4, 3.6], { color: '#1f5fbf' }); st.label('100', you, [4, 8.2], { color: '#c98700' });
        const b = st.car({ color: 1, path: back(st), keys: [[2, 0], [5.6, 38], [10.4, 72]] }); st.label('60', b, [7, 10], { color: '#1f5fbf' });
        st.scatter(20, (x, z) => x > -8 && Math.abs(z) > 7.5);
    }],

    'country-bend': [{ size: [56, 40], ground: C.dry, T: 13, still: 4, view: { el: 0.85 } }, st => {
        const mid = [[-28, 10], [-4, 10, 13], [10, -20]], p = st.road(mid, { edges: true, verge: C.sand, solid: [[13, 45]] });
        const off = (o, s0 = 0, s1 = p.length) => { const r = []; for (let s = s0; s <= s1; s += 1.2) { const [x, z] = p.at(s), a = p.angle(s, 1); r.push([x - Math.sin(a) * o, z + Math.cos(a) * o]); } return r; };
        st.sign('danger-bend-left', -23, 15, 'E', { size: 2.3 });
        const mine = new Path(off(LANE)), you = st.car({ you: true, path: mine, keys: [[0, 0], [2.6, 17], [4.4, 24], [7.6, 37], [10.4, mine.length]], brake: [2, 4] });
        const brake = off(LANE, 11, 21), bend = off(LANE, 22, 38), out = off(LANE, 39, 52);
        st.arrow(brake, C.red, [0.8, 12.6], { w: 1 }); st.arrow(bend, C.amber, [2.6, 12.6], { w: 1 }); st.arrow(out, C.mint, [5.4, 12.6], { w: 1 });
        st.tag('1', [-13.5, 3.4, 13.4], [1, 12.6], '#ff8a84', { size: 2.6 }); st.tag('2', [5, 3.4, 8.4], [3, 12.6], C.amber, { size: 2.6 }); st.tag('3', [10.6, 3.4, -8], [5.8, 12.6], C.mint, { size: 2.6 });
        st.car({ color: 1, path: off(-LANE).reverse(), keys: [[5, 0], [11.6, 58]] }); void you;
        st.scatter(34, (x, z) => { const s = p.near(x, z), q = p.at(s); return Math.hypot(q[0] - x, q[1] - z) > 6; }, ['tree', 'rock', 'bush', 'rock']);
    }],

    'country-hill': [{ size: [64, 26], ground: C.dry, T: 13, still: 5, view: { az: -0.28, el: 0.42 }, height: (x, z) => 10.5 * (1 - smooth((x + 24) / 48)) + (Math.abs(z) > 6 ? Math.sin(x * 0.4 + z) * 0.25 : 0) }, st => {
        country(st, { line: 'solid' }); st.sign('danger-descent', -22, 5, 'E', { size: 2.4 });
        const you = st.car({ you: true, path: lane(st), keys: [[0, 2], [11.4, 64]], brake: t => [3.2, 5.2, 7.2].some(a => t > a && t < a + 0.6) });
        const a = st.car({ type: 'truck', id: 1, path: back(st), keys: [[0.4, 0], [12.4, 64]] });
        st.label('2', you, [1.2, 10.4], { color: '#1f5fbf', size: 2.6 }); st.arrow([[-14, LANE], [14, LANE]], C.mint, [1.2, 9], { w: 0.9 }); void a;
        st.label('10%', [2, 5.4, 6], [0.4, 12.6], { color: '#24364f', size: 2.2 }); st.rail(-18, 4.6, 14, 4.6);
        st.scatter(26, (x, z) => Math.abs(z) > 7, ['rock', 'bush', 'rock', 'tree']);
    }],

    'country-narrow': [{ size: [60, 30], ground: C.dry, T: 15, still: 5, view: { az: -0.3, el: 0.5 }, height: (x, z) => 9 * (1 - smooth((x + 30) / 60)) + 7 * smooth((-z - 4) / 9) }, st => {
        st.road(lane(st, 0.6), { w: 3.6, line: 'none', verge: C.sand }); st.road([[-18, 3.2], [-5.6, 3.2]], { w: 3.6, line: 'none' });
        for (let x = -28; x <= 28; x += 2.8) st.rock(x, x > -19 && x < -5 ? 6.4 : 4, 0.5, '#d9c9ae');
        const you = st.car({ you: true, path: [[-30, 0.6], [-19, 0.6, 12], [-14.4, 3.5, 12], [-9, 3.5, 12], [-4.6, 0.6, 12], [30, 0.6]], keys: [[0, 0], [3.2, 18], [8.8, 18], [14.6, 62]], right: [1, 3.4], left: [8, 10.4] });
        const a = st.car({ type: 'truck', id: 0, path: back(st, 0.6), keys: [[0.2, 2], [10.2, 60]] });
        st.tag('1', a, [1.4, 9.6], C.blue, { up: 4.6 }); st.tag('2', you, [1.4, 11], C.mint); st.arrow([[14, 0.6], [-2, 0.6]], C.blue, [1.6, 6.4], { w: 0.9 });
        st.scatter(40, (x, z) => z < -4 || z > 8, ['rock', 'rock', 'bush', 'tree']);
    }],

    'country-animals': [{ size: [56, 30], ground: C.dry, T: 16, still: 6 }, st => {
        country(st); st.sign('danger-animals', -20, 4.9, 'E', { size: 2.3 });
        const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [3.4, 17], [11, 17.01], [15.4, 56]] });
        for (let k = 0; k < 11; k++) { const x = 1 + (k % 3) * 1.9 + Math.sin(k * 2) * 0.5, d = k * 0.62; st.walker({ outfit: 6, id: k, scale: 1.15, path: [[x, -13], [x + 1, 13]], keys: [[0, 9 - d * 1.3], [12, 25.6 - d * 0.9]] }); }
        st.walker({ outfit: 0, id: 4, path: [[4, -14], [5, 13]], keys: [[0, 0], [12, 15.5], [15, 21]] });
        st.measure(-6.4, 4.6, 0, 4.6, '✓', [3.4, 10.8], C.mint); st.label('0', you, [3.4, 10.8], { color: '#129a63' });
        st.car({ type: 'tractor', id: 1, path: back(st, -2), keys: [[0, 2], [5, 17], [11.6, 17.01], [16, 30]] }); st.scatter(22, (x, z) => Math.abs(z) > 7 && (x < -3 || x > 9), ['rock', 'bush', 'palm', 'tree']);
    }],

    // ------------------------------------------------------------ 12. night and weather

    'weather-lights': [{ size: [84, 26], ground: C.field, T: 12, still: 1.8, night: 1, view: { az: -0.32 } }, st => {
        country(st);
        const you = st.car({ you: true, path: lane(st), keys: [[0, 4], [11, 84]], beam: [[0, 3.2], [7.2, 12]] });
        const a = st.car({ color: 1, path: back(st), keys: [[0, 4], [11, 84]], beam: [[0, 3.2], [7.2, 12]] });
        st.label('💡💡', you, [0.6, 3.2], { color: '#1f5fbf' }); st.label('💡', you, [3.4, 7.2], { color: '#129a63' }); st.label('💡', a, [3.4, 7.2], { color: '#129a63' });
        st.scatter(24, (x, z) => Math.abs(z) > 7.5, ['tree', 'bush', 'palm']);
    }],

    'weather-see': [{ size: [66, 28], ground: C.field, T: 12, still: 5.2, bg: ['#8fa3a6', '#4c5c5f'] }, st => {
        country(st); const you = st.car({ you: true, path: lane(st), keys: [[0, 2], [5.2, 25], [8, 31.4], [12, 31.41]], lights: true });
        st.car({ color: 4, pos: [10, LANE, 'E'], hazard: true }); st.mist(you, 15, { n: 110, opacity: 0.5 });
        const z = st.strip(2.4, -1.5, 15, 1.5, C.mint, [0.8, 8], { follow: you, opacity: 0.4 }); void z;
        const text = st.tag('50 m', [0, 3, 0], [0.8, 7.6], C.mint, { size: 2.5 }); st.on(() => text.position.set(you.x + 8, 2.6, 4.6)); st.ok(you, [7.8, 11.6]);
        st.scatter(26, (x, q) => Math.abs(q) > 7.5);
    }],

    'weather-rain': [{ size: [74, 26], ground: C.grass, T: 12, still: 9.4, wet: true, bg: ['#4c626b', '#172327'], view: { az: -0.3, el: 0.72 } }, st => {
        const row = (z, len, text, look, color) => {
            st.road([[-37, z], [37, z]], { w: 5, line: 'none', edges: true, verge: C.sand });
            const x1 = -14, v = 11, t2 = 2.1, t3 = t2 + 2 * len / v, keys = [[0, 0], [t2, x1 + 37]];
            for (let j = 1; j <= 8; j++) { const u = j / 8; keys.push([t2 + (t3 - t2) * u, x1 + 37 + len * (2 * u - u * u)]); }
            st.car({ ...look, path: [[-37, z], [37, z]], keys, brake: [t2, 12], lights: true });
            st.strip(x1 + 2.1, z - 2.2, x1 + len + 2.1, z + 2.2, color, [t2, 11.7], { opacity: 0.5 });
            st.tag(text, [x1 + len + 6, 3, z], [t3, 11.7], color, { size: 3 });
        };
        st.rect(-37, -10.5, 37, -1.2, '#b59a6a', 0.005);
        row(-6, 17, '☀ 1×', { color: 5 }, C.mint); row(6, 34, '🌧 2×', { you: true }, '#ff8a84');
        st.rain(800); const r = st.scene.children.find(o => o.isLineSegments); r.scale.z = 0.5; r.position.z = 6.4;
        for (let k = 0; k < 9; k++) st.disc(-32 + k * 8 + Math.sin(k * 3) * 2, 6 + Math.cos(k * 5) * 3.4, 0.9 + (k % 3) * 0.4, '#a9c9d8', null, { opacity: 0.35, y: 0.06 });
    }],

    'weather-fog': [{ size: [70, 28], ground: C.sand, T: 12, still: 5, bg: ['#c99a5e', '#5b3d22'] }, st => {
        country(st, { verge: '#d0b078' });
        const drift = Array.from({ length: 36 }, (_, k) => { const x = -35 + k * 2; return [x, LANE + 0.75 * Math.exp(-(((x + 2) / 5) ** 2)) + 0.5 * Math.exp(-(((x - 17) / 4) ** 2))]; });
        const you = st.car({ you: true, path: drift, keys: [[0, 2], [11, 70]], lights: true });
        st.car({ type: 'truck', id: 1, path: back(st), keys: [[1.6, 0], [10.4, 70]], lights: true });
        st.mist(you, 11, { color: '#e2b67a', n: 120, opacity: 0.5, wind: 9, size: 10 });
        for (const x of [-22, 0, 22]) st.arrow([[x, -11], [x + 3, -5]], C.white, [0.4, 11.6], { w: 0.9, opacity: 0.8 });
        st.label('≈', you, [3.6, 6.4], { color: '#c98700', size: 2.6 }); st.scatter(16, (x, z) => Math.abs(z) > 7.5, ['rock', 'palm', 'bush']);
    }],

    'weather-night': [{ size: [64, 26], ground: C.field, T: 13, still: 4.6, night: 1, view: { az: -0.38 } }, st => {
        country(st); const you = st.car({ you: true, path: [[-32, LANE], ...shift(1, LANE, 8, -0.4, 16), ...shift(16, -0.4, 23, LANE, 16), [32, LANE]], keys: [[0, 2], [4.6, 27], [7.4, 33], [12.6, 64.3]], left: [5.4, 8.4] });
        const p = st.walker({ outfit: 0, id: 0, path: lane(st, 3), keys: [[0, 37], [13, 45]] });
        st.disc(0, 0, 1.5, C.amber, [2.4, 10], { opacity: 0.7 }); const ring = st.scene.children.at(-1); st.on(() => ring.position.set(p.x, 0.2, p.z));
        st.label('!', p, [3, 9], { color: '#c98700', up: 3.2 }); st.strip(2.4, -1.5, 13, 1.5, C.mint, [1, 7], { follow: you, opacity: 0.22 });
        st.car({ color: 1, path: back(st), keys: [[2.4, 0], [7.2, 60]] }); st.scatter(20, (x, z) => Math.abs(z) > 7.5, ['tree', 'bush', 'rock']);
    }],

    // ------------------------------------------------------------ 13. parking

    'parking-stop': [{ carOnly: true, ...CROSS, size: [52, 26], T: 11, still: 6.6 }, st => {
        st.town({ ew: 9, arms: 'EW' }); st.sign('parking', -2, 5.4, 'E', { size: 2.2 });
        st.line(-10, 2.4, 14, 2.4, 0.14, C.paint, 1); st.car({ color: 5, pos: [11, 3.4, 'E'] });
        const path = [[-26, 1.3], ...shift(-13, 1.3, -5, 3.4, 12), [8, 3.4]], you = st.car({ you: true, path, keys: [[0, 0], [2.6, 14], [6, 28.6], [11, 28.61]], right: [1, 6.2] });
        st.arrow([[-16, 1.3], ...shift(-13, 1.3, -5, 3.4, 12), [1, 3.4]], C.mint, [1.4, 6]); st.ok(you, [6, 10.6]); st.strip(-0.4, 4.1, 5.4, 4.5, C.amber, [6, 10.6], { opacity: 0.9 });
        st.car({ color: 1, path: lane(st, 1.1), keys: [[4, 0], [9.6, 52]] }); st.car({ color: 0, path: back(st, -2), keys: [[1, 0], [6.4, 52]] });
    }],

    'parking-never': [{ ...CROSS, size: [52, 32], T: 13, still: 11 }, st => {
        st.town({ cross: 8 }); st.zebra(-7.4, 0); st.sign('no-stopping', 15, 4.6, 'E', { size: 2.1 }); halt(st, 'W', false, 9.6);
        const bad = (pos, t, look, up = 3) => { const a = st.car({ ...look, pos, when: [t, 12.8], hazard: true }); st.no([pos[0], up, pos[1]], [t + 0.2, 12.8]); return a; };
        bad([-7.4, 2.4, 'E'], 0.6, { color: 0 }); bad([5.6, 2.7, 'E'], 2.6, { color: 3 }); st.measure(3.5, 4.2, 8.5, 4.2, '5 m', [2.8, 12.7], C.amber);
        bad([-17, 5, 'E'], 4.6, { color: 6 }); st.car({ color: 2, pos: [17, 2.6, 'E'], when: [0, 12.9] }); bad([17.6, 0.4, 'E'], 6.6, { color: 4, type: 'van', id: 1 }, 4); bad([13, -2.7, 'E'], 8.6, { color: 7 });
        st.arrow([[9.6, -4.4], [16, -4.4]], C.red, [8.8, 12.7], { w: 0.5 });
    }],

    'parking-bay': [{ carOnly: true, size: [38, 26], ground: C.country, T: 13, still: 5.4, view: { el: 0.85 } }, st => {
        st.block(-19, -13, 19, -9.4, { r: 1, inner: null }); st.block(-19, 10.4, 19, 13, { r: 1, inner: null });
        for (let x = -16.5; x <= 16.5; x += 3) st.line(x, -9.2, x, -3.8, 0.15).line(x, 4.8, x, 10.2, 0.15);
        for (let x = -15; x < 17; x += 7.5) st.tree(x, -11.2, 2.8); st.sign('parking', -17.6, -10.4, 'N', { size: 1.8 });
        [-15, -12, -6, -3, 0, 9, 12].forEach((x, k) => st.car({ color: k + 1, model: k % 3, pos: [x, -6.6, k % 2 ? 'S' : 'N'] })); [-12, -9, 3, 9, 15].forEach((x, k) => st.car({ color: k + 3, model: (k + 1) % 3, pos: [x, 7.5, k % 2 ? 'S' : 'N'] }));
        const path = [[-19, 1.8], [-2, 1.8, 14], [1, 2.2, 8], [6, -0.2, 4.2], [6, -9]], you = st.car({ you: true, path, keys: [[0, 2], [3.2, 16], [5.4, 24.4], [8.4, 31], [13, 31.01]], left: [1.4, 7.4], brake: [8, 10] });
        st.strip(4.5, -9.2, 7.5, -3.8, C.mint, [0.6, 12.6], { opacity: 0.42 }); st.arrow([[-9, 1.8], ...path.slice(1, 4), [6, -5.4]], C.mint, [1.2, 7.6]);
        st.tag('1', [-10, 3, 2], [0.6, 7.6], C.amber); st.tag('2', [1.4, 3, 2.6], [2.8, 7.6], C.amber); st.tag('3', [6, 3, -3], [4.8, 8], C.amber); st.ok(you, [8.6, 12.6]);
        st.walker({ outfit: 2, id: 5, path: [[18, 3.4], [8, 3.4]], keys: [[0, 0], [8, 6.4]] });
    }],

    'parking-parallel': [{ carOnly: true, size: [34, 18], ground: C.asphalt, T: 17, still: 8, view: { az: -0.3, el: 0.85 } }, st => {
        st.town({ ew: 8.4, arms: 'EW' });
        const z = 3.1; st.car({ color: 1, pos: [7.4, z, 'E'] }); st.car({ color: 5, pos: [-6, z, 'E'], model: 1 }); st.car({ color: 2, pos: [-11.6, z, 'E'] });
        st.strip(-3.6, 2.1, 5, 4.1, C.mint, [0.6, 16], { opacity: 0.4 });
        // Drives up alongside, then backs along the second path (from its end to its start).
        const a = [[-17, 0.6], [8.2, 0.6]], b = [[0.4, z], [1.6, z, 4.8], [5, 0.6, 4.8], [8.2, 0.6]];
        const L = new Path(b).length;
        st.car({ you: true, path: a, keys: [[0, 0], [4, 25.2], [17, 25.21]], right: [1.4, 5.2], when: t => t < 5 ? 1 : 0 });
        const you = st.car({ you: true, path: b, keys: [[0, L], [5.6, L], [8, L * 0.56], [10.6, L * 0.2], [12.6, 0], [17, -0.01]], right: [5, 12.4], when: t => t >= 5 ? 1 : 0 });
        st.hero = you;
        st.arrow([[-9, 0.6], [5.6, 0.6]], C.amber, [0.6, 4.6]); st.arrow([...b].reverse(), C.mint, [5, 12.4]);
        st.tag('1', [8.2, 3.4, 0.6], [3.6, 5.6], C.amber); st.tag('2', [4.4, 3.4, 1.2], [5.8, 8.6], C.amber); st.tag('3', [2.6, 3.4, 2.2], [8.6, 10.8], C.amber); st.tag('4', [0.6, 3.4, 3], [10.8, 12.6], C.amber); st.ok(you, [12.8, 16.6]);
    }],

    'parking-moveoff': [{ carOnly: true, ...CROSS, size: [52, 26], T: 13, still: 5 }, st => {
        st.town({ ew: 9, arms: 'EW' }); st.car({ color: 5, pos: [6, 3.4, 'E'] }); st.car({ color: 2, pos: [-13, 3.4, 'E'], model: 1 });
        const you = st.car({ you: true, path: [[-5, 3.4], [-2, 3.4, 9], [4, 1.1, 14], [26, 1.1]], keys: [[0, 0], [6.8, 0], [12, 31.4]], left: [2.4, 9.4] });
        const a = st.car({ color: 0, path: lane(st, 1.1), keys: [[2, 0], [7, 52]] });
        st.gaze(you, t => t < 3.6 ? -2.85 : -2.2, { when: [0.8, 6.4], r: 14, half: 0.26 }); st.tag('1', a, [2.8, 6], C.blue); st.tag('2', you, [2.8, 9], C.mint);
        st.arrow([[-3, 3.4], [-2, 3.4, 9], [4, 1.1, 14], [12, 1.1]], C.mint, [6.8, 11]); st.car({ color: 1, path: back(st, -2), keys: [[4, 0], [10, 52]] });
    }]
};

