// Dioramas of the lessons for the other licence categories: motorcycles (A), goods vehicles (C) and buses (D).

import { C } from './stage.js';
import { LANE, go, halt, wait, post } from './places.js';

const CROSS = { size: [42, 28], ground: C.asphalt };
const ROAD = { size: [56, 24], ground: C.field };
const straight = (st, z = 0, o = {}) => st.road([[-st.w / 2, z], [st.w / 2, z]], { verge: C.sand, ...o });
const green = (st, n = 12) => st.scatter(n, (x, z) => Math.abs(z) > 6.5);

export default {
    // ------------------------------------------------------------ motorcycles
    'moto-gear-ride': [{ ...ROAD, T: 12, still: 5 }, st => {
        straight(st);
        st.car({ you: true, type: 'moto', color: 1, path: [[-28, 2.2], [28, 2.2]], keys: [[0, 0], [12, 56]], lights: true });
        st.car({ color: 2, path: [[-28, LANE], [28, LANE]], keys: [[1.6, 0], [13.6, 56]] });
        st.car({ color: 5, path: [[28, -LANE], [-28, -LANE]], keys: [[2, 0], [9, 56]] });
        green(st);
    }],

    'moto-ride-brake': [{ ...CROSS, size: [50, 28], T: 11, still: 3.6 }, st => {
        st.town(); halt(st, 'W'); post(st, 'stop', 'W');
        const you = st.car({ you: true, type: 'moto', color: 3, path: go(st, 'W', 'E'), keys: [[0, 0], [2, 9], [3.8, 16.6], [7.4, 16.6], [10.6, 50]], brake: [1.6, 3.9], lights: true });
        st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[3.2, 0], [6.8, 28]] });
        st.strip(-16, 0.4, -9, 3.2, C.amber, [1, 4.4], { opacity: 0.45 });
        st.ok(you, [4, 7]);
    }],

    'moto-ride-bend': [{ size: [56, 40], ground: C.dry, T: 12, still: 4.2, view: { el: 0.85 } }, st => {
        const p = st.road([[-28, 10], [-4, 10, 13], [10, -20]], { edges: true, verge: C.sand, solid: [[13, 45]] });
        const off = (o, s0 = 0, s1 = p.length) => { const r = []; for (let s = s0; s <= s1; s += 1.2) { const [x, z] = p.at(s), a = p.angle(s, 1); r.push([x - Math.sin(a) * o, z + Math.cos(a) * o]); } return r; };
        st.sign('danger-bend-left', -23, 15, 'E', { size: 2.3 });
        st.car({ you: true, type: 'moto', color: 1, path: off(1.2), keys: [[0, 0], [2.6, 17], [4.4, 23], [7.6, 36], [10.4, 50]], brake: [1.8, 3.6], lights: true });
        st.arrow(off(1.2, 11, 20), C.red, [0.8, 11.6], { w: 0.8 }); st.arrow(off(1.2, 22, 38), C.mint, [2.6, 11.6], { w: 0.8 });
        st.car({ color: 5, path: off(-LANE).reverse(), keys: [[4, 0], [10.6, 58]] });
        st.scatter(30, (x, z) => { const s = p.near(x, z), q = p.at(s); return Math.hypot(q[0] - x, q[1] - z) > 6; }, ['tree', 'rock', 'bush', 'rock']);
    }],

    'moto-ride-seen': [{ ...CROSS, size: [50, 30], T: 12, still: 4.6 }, st => {
        st.town({ arms: 'ESW' }); halt(st, 'S', true); post(st, 'yield', 'S');
        const you = st.car({ you: true, type: 'moto', color: 2, path: go(st, 'W', 'E'), keys: [[0, 0], [3.4, 13], [5, 18], [11.6, 50]], brake: [3, 5], lights: true });
        const a = st.car({ color: 1, path: go(st, 'S', 'W'), keys: [[0, 0], [2.6, wait('S')], [6.6, wait('S')], [11, 40]], left: [1, 9] });
        st.sector(LANE, 7.6, 14, -Math.PI / 2 - 0.9, 0.3, C.amber, [1.6, 5.6], { opacity: 0.4 });
        st.tag('?', a, [2.6, 5.6], C.amber);
        st.ok(you, [4.6, 7]);
    }],

    'moto-ride-rails': [{ ...ROAD, ground: C.asphalt, T: 10, still: 4 }, st => {
        st.town({ arms: 'EW', ns: 0 });
        for (const o of [-0.7, 0.7]) st.line(-6 + o, -10, 6 + o, 10, 0.1, '#9aa3a8');
        const you = st.car({ you: true, type: 'moto', color: 4, path: [[-28, 2], [-6, 2], [-1, 1.2], [3, 1.2], [8, 2], [28, 2]], keys: [[0, 0], [10, 57]], lights: true });
        st.arrow([[-3, 1.2], [3, 1.2]], C.mint, [2, 6], { w: 0.6 });
        st.ok(you, [3.6, 6]);
    }],

    // ------------------------------------------------------------ heavy vehicles
    'heavy-limits': [{ ...ROAD, T: 10, still: 4 }, st => {
        straight(st, 0, { edges: true });
        st.sign('agglo-end', -20, 4.6, 'E', { size: 2.4 });
        const you = st.car({ you: true, type: 'truck', color: 1, path: [[-28, LANE], [28, LANE]], keys: [[0, 0], [10, 56]] });
        st.car({ color: 3, path: [[-28, LANE], [-10, LANE], [-4, -LANE, 12], [6, -LANE], [12, LANE, 12], [28, LANE]], keys: [[2, 0], [9, 60]], left: [3, 4.6], right: [5.4, 7] });
        st.tag('90', you, [1, 9.4], C.amber, { size: 2.2 });
        green(st);
    }],

    'heavy-turn': [{ ...CROSS, size: [50, 32], T: 13, still: 4.4 }, st => {
        st.town();
        const truck = st.car({ you: true, type: 'truck', color: 2, path: go(st, 'S', 'E'), keys: [[0, 0], [3, 8], [6.4, 8], [11, 32]], right: [0.6, 9] });
        const bike = st.car({ type: 'scooter', color: 0, path: [[3.2, 16], [3.2, -16]], keys: [[1, 0], [3.2, 6], [6.6, 6], [10, 32]] });
        st.strip(2.4, 3, 4.6, 12, C.red, [2, 6.4], { opacity: 0.4 });
        st.tag('!', bike, [2.6, 6.4], '#ff8a84');
        void truck;
    }],

    'heavy-height': [{ ...ROAD, T: 11, still: 5 }, st => {
        straight(st, 0, { edges: true });
        for (const z of [-4.2, 4.2]) st.box(4, 0, z, 0.6, 3.4, 0.6, '#8f8a83');
        st.box(4, 3.4, 0, 1.2, 0.8, 9, '#8f8a83');
        st.sign('max-height', -4, 4.6, 'E', { size: 2.2 });
        const you = st.car({ you: true, type: 'truck', color: 1, path: [[-28, LANE], [-7, LANE]], keys: [[0, 0], [5, 20], [11, 21]] });
        st.no([4, 4.6, 0], [4.6, 10.6]); void you;
        green(st);
    }],

    'goods-load': [{ ...ROAD, T: 12, still: 4.6 }, st => {
        straight(st, 0, { edges: true });
        st.sign('max-weight', -14, 4.6, 'E', { size: 2.2 });
        st.car({ you: true, type: 'truck', color: 3, path: [[-28, LANE], [28, LANE]], keys: [[0, 0], [12, 56]], brake: [5.6, 6.6] });
        st.car({ type: 'van', color: 1, path: [[28, -LANE], [-28, -LANE]], keys: [[1, 0], [8, 56]] });
        green(st);
    }],

    // ------------------------------------------------------------ buses and coaches
    'passengers-stop': [{ ...ROAD, ground: C.asphalt, T: 13, still: 6 }, st => {
        st.town({ arms: 'EW', ns: 0 });
        st.sign('bus-stop', 8, 5, 'E');
        const bus = st.car({ you: true, type: 'bus', color: 1, path: [[-30, LANE], [-4, LANE], [4, 2.5, 8], [30, 2.5]], keys: [[0, 0], [4.4, 30], [9.4, 30], [13, 50]], hazard: [4.2, 9.4], left: [9.2, 11] });
        [[9.6, 4.6], [11, 4.4], [12.4, 4.8]].forEach(([x, z], k) => st.walker({ outfit: k + 1, id: k, path: [[x, z], [x + 1, z + 0.3]], keys: [[0, 0], [13, 1]] }));
        st.ok(bus, [4.8, 9]);
    }],

    'passengers-children': [{ ...ROAD, ground: C.asphalt, T: 12, still: 5.4 }, st => {
        st.town({ arms: 'EW', ns: 0 });
        st.car({ type: 'bus', color: 4, pos: [4, 2.5, 'E'], hazard: true });
        const kid = st.walker({ outfit: 2, child: true, path: [[11, 4.6], [10.4, 1], [10.4, -3.2]], keys: [[2, 0], [7, 8]] });
        const car = st.car({ color: 2, path: [[28, -LANE], [14, -LANE], [-28, -LANE]], keys: [[0, 0], [4, 12], [8, 12], [12, 54]], brake: [3, 8] });
        st.tag('!', kid, [3, 8], '#ff8a84', { up: 2.4 }); st.ok(car, [5, 8]);
    }],
};
