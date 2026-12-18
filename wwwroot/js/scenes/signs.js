// One small diorama per road sign: what it asks of the learner, shown on the road. Ids are "sign-" + the sign's code.

import { C, Path } from './stage.js';
import { LANE, go, halt, post, shift } from './places.js';

const CROSS = { size: [40, 28], ground: C.asphalt };
const OPEN = { size: [50, 24], ground: C.field };
const BIG = { size: 2.7, y: 2.8 };
const lane = (st, z = LANE) => [[-st.w / 2, z], [st.w / 2, z]];
const back = (st, z = -LANE) => [[st.w / 2, z], [-st.w / 2, z]];
const country = (st, opt) => st.road(lane(st, 0), { edges: true, verge: C.sand, ...opt });
const fields = (st, n = 16) => st.scatter(n, (x, z) => Math.abs(z) > 7.2);

/** A limit: the learner slows to it at the sign while someone else does not. */
const limit = (n, place) => [{ ...(place === 'town' ? { ...CROSS, size: [50, 26] } : OPEN), T: 10, still: 4.6 }, st => {
    if (place === 'town') st.town({ arms: 'EW' }); else country(st);
    st.sign(`speed-${n}`, -8, 4.9, 'E', BIG);
    const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [2, 15.5], [8.6, 50]] }), v = Math.min(n, 120);
    st.label(`${v}`, you, [2.4, 8.2], { color: '#129a63', size: 2.4 });
    const b = st.car({ color: 0, path: back(st), keys: [[1, 0], [5 - n / 60, 50]] }); void b;
    if (place !== 'town') fields(st);
}];

/** A crossroads where some ways are closed: red arrows for what is forbidden, mint for the route taken. */
const turn = (code, to, no, opt = {}) => [{ ...CROSS, T: 10, still: 4.4 }, st => {
    st.town(); post(st, code, 'W', 7, BIG); halt(st, 'W', true);
    const side = 'WSEN', right = (side.indexOf(to) + 4) % 4 === 1;
    const you = st.car({ you: true, path: go(st, 'W', to), keys: [[0, 0], [3.4, 12.4], [4.6, 16], [8.8, go(st, 'W', to).length]], right: right ? [1, 6] : false, left: to === 'N' ? [1, 6.4] : false });
    const way = { E: [[-4, LANE], [13, LANE]], N: [[-4, LANE], [LANE, LANE, 4], [LANE, -11]], S: [[-5, LANE], [-LANE, LANE, 3], [-LANE, 11]] }, end = { E: [13, 2.8, LANE], N: [LANE, 2.8, -11], S: [-LANE, 2.8, 11] };
    for (const k of no) { st.arrow(way[k], C.red, [1, 9.6], { opacity: 0.7 }); st.no(end[k], [1.2, 9.6]); }
    st.arrow(way[to], C.mint, [3, 9.6]); st.ok(you, [4.8, 8.4]); opt.extra?.(st);
}];

/** Kerbside rules: a car that stops (or does not) where the sign stands. */
const kerbside = (code, stop) => [{ ...CROSS, size: [44, 24], T: 12, still: 8.6 }, st => {
    st.town({ ew: 9, arms: 'EW' }); st.sign(code, -8, 5.4, 'E', BIG);
    for (let x = -6; x < 18; x += 2) st.line(x, 4.3, x + 1, 4.3, 0.3, code === 'no-parking' ? '#f2c230' : '#e2463c');
    const path = [[-22, 1.2], ...shift(-10, 1.2, -3, 3.4, 12), [2, 3.4], ...shift(6, 3.4, 12, 1.2, 12), [22, 1.2]];
    const a = st.car({ color: 0, path, keys: stop ? [[0, 0], [3.4, 22], [5.6, 22], [9, 45.6]] : [[0, 0], [3.4, 22], [12, 22.01]], right: [0.8, 3.4], left: stop ? [5.4, 8] : false, hazard: stop ? false : [4, 12] });
    if (stop) {
        st.walker({ outfit: 2, id: 5, path: [[1, 5], [1, 8]], keys: [[4.2, 0], [6.4, 3]], when: [4, 12] }); st.ok(a, [3.8, 6.4]);
        const b = st.car({ color: 3, path: path.slice(0, 4).concat([[10, 3.4]]), keys: [[6.4, 0], [9.4, 24], [12, 24.01]] }); st.label('🅿 ✕', b, [9.4, 11.8], { color: '#d8322b', size: 2.4 });
    } else st.no(a, [3.6, 11.8], { size: 2.6 });
    st.car({ you: true, path: lane(st, 1), keys: stop ? [[2, 0], [7, 44]] : [[5, 0], [10, 44]] });
}];

/** A narrow passage: whoever has the priority sign goes first. */
const passage = first => [{ ...OPEN, T: 12, still: 4.4 }, st => {
    st.road(lane(st, 0), { gaps: [[14, 36]], verge: C.sand });
    for (const s of [-1, 1]) { st.patch([[-10, s * 5], [-6, s * 1.9], [6, s * 1.9], [10, s * 5]], C.sand, 0.04); for (let x = -6; x <= 6; x += 1.5) st.rock(x, s * 2.7, 0.9, '#c2a27e'); }
    st.sign(first ? 'priority-oncoming' : 'yield-oncoming', -11, 5, 'E', BIG); st.sign(first ? 'yield-oncoming' : 'priority-oncoming', 11, -5, 'W', { size: 2 });
    const mine = [[-25, LANE], ...shift(-11, LANE, -6, 0, 12), ...shift(6, 0, 11, LANE, 12), [25, LANE]], theirs = mine.map(([x, z, r]) => [-x, -z, r]);
    const early = [[0.4, 0], [7, 50.4]], late = [[0, 0], [3.4, 10.6], [6.4, 10.6], [11.4, 50.4]];
    const you = st.car({ you: true, path: mine, keys: first ? early : late }), b = st.car({ color: 5, path: theirs, keys: first ? late : early });
    st.tag(first ? '1' : '2', you, [1.6, 7.6], first ? C.mint : C.amber); st.tag(first ? '2' : '1', b, [1.6, 7.6], first ? C.amber : C.mint); fields(st);
}];

/** A bend with its warning sign; s = 1 turns right, -1 left. */
const bend = (code, s) => [{ size: [44, 34], ground: C.dry, T: 11, still: 3.6, view: { el: 0.8 } }, st => {
    const p = st.road([[-22, s * -7], [-2, s * -7, 11], [9, s * 17]], { edges: true, verge: C.sand, solid: [[9, 34]] }), mine = [];
    for (let k = 0; k <= p.length; k += 1.1) { const [x, z] = p.at(k), a = p.angle(k, 1); mine.push([x - Math.sin(a) * LANE, z + Math.cos(a) * LANE]); }
    st.sign(code, -16, s * -7 + 5, 'E', BIG);
    const you = st.car({ you: true, path: mine, keys: [[0, 0], [2.4, 13], [5.6, 27], [8.8, new Path(mine).length]], brake: [1.8, 3.6] });
    st.arrow(mine.slice(8, 15), C.red, [1, 10.6], { w: 1 }); st.arrow(mine.slice(16, 27), C.amber, [2.6, 10.6], { w: 1 }); void you;
    st.scatter(26, (x, z) => { const q = p.at(p.near(x, z)); return Math.hypot(q[0] - x, q[1] - z) > 6; }, ['rock', 'tree', 'bush']);
}];

export const SIGN_SCENES = {
    'sign-end-priority': [{ ...CROSS, size: [54, 28], T: 12, still: 5.4 }, st => {
        st.town(); st.sign('end-priority', -10, 4.6, 'E', BIG); st.strip(-27, 0.1, -10, 3.4, '#f6c400', [0.2, 11.7], { opacity: 0.3 });
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [3.8, 19], [6.4, 19], [11, 54]] });
        const b = st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[2, 0], [7, 28]] }); st.tag('1', b, [2.8, 6.4], C.blue); st.tag('2', you, [3.4, 8.4], C.mint);
    }],
    'sign-priority-intersection': [{ ...CROSS, size: [54, 28], T: 11, still: 4.2 }, st => {
        st.town(); st.sign('priority-intersection', -12, 4.6, 'E', BIG); halt(st, 'S', true); halt(st, 'N', true); post(st, 'yield', 'S');
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [7, 54]] });
        const b = st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[0.6, 0], [3, 6.3], [5.4, 6.3], [9, 28]] }); st.car({ color: 5, path: go(st, 'N', 'S'), keys: [[1, 0], [3.4, 6.3], [6, 6.3], [9.8, 28]] });
        st.arrow([[-9, LANE], [10, LANE]], C.mint, [1.6, 5.6], { w: 1 }); st.tag('1', you, [1.6, 5.8], C.mint); st.tag('2', b, [2.4, 7.4], C.amber);
    }],
    'sign-priority-oncoming': passage(true),
    'sign-yield-oncoming': passage(false),

    'sign-danger-generic': [{ ...OPEN, T: 11, still: 4.8 }, st => {
        country(st); st.sign('danger-generic', -13, 4.9, 'E', BIG);
        for (const [x, z, s] of [[4, 1.6, 0.9], [5.4, 2.8, 0.6], [3, 3, 0.5], [6, 0.9, 0.4], [4.6, 5.4, 1.2]]) st.rock(x, z, s, '#a58767');
        const you = st.car({ you: true, path: [[-25, LANE], ...shift(-8, LANE, -1, -1.6, 10), ...shift(9, -1.6, 15, LANE, 10), [25, LANE]], keys: [[0, 0], [3.2, 14], [6, 22], [10.4, 51]], left: [2.6, 5.4] });
        st.label('!', [4.4, 3.4, 2], [1.6, 10], { color: '#d8322b', size: 2.6 }); st.ok(you, [6, 8.6]); for (let k = 0; k < 9; k++) st.rock(-2 + k * 1.6, 8 + (k % 3), 1 + (k % 2) * 0.8); st.scatter(12, (x, z) => z < -7.2);
    }],
    'sign-danger-bend-right': bend('danger-bend-right', 1),
    'sign-danger-bend-left': bend('danger-bend-left', -1),
    'sign-danger-works': [{ ...OPEN, T: 12, still: 4.8 }, st => {
        country(st); st.sign('danger-works', -16, 4.9, 'E', BIG); st.rect(-2, 0.1, 12, 3.4, '#7a5a3e', 0.05);
        for (let x = -7; x <= -2; x += 1.7) st.cone(x, 3.2 - (x + 7) * 0.6); for (let x = 0; x <= 14; x += 2.4) st.cone(x, -0.1);
        st.box(8.6, 1.3, 1.8, 2.6, 1.3, 1.7, '#f0b020').box(7.9, 2.5, 1.8, 1.2, 1.3, 1.5, '#39424b').box(8.6, 0.4, 1.8, 3.2, 0.7, 2.1, '#26282c').box(11, 1.9, 1.8, 2.6, 0.3, 0.3, '#f0b020', 0).box(12.3, 1.1, 1.8, 0.5, 1.6, 0.8, '#39424b');
        st.walker({ outfit: 4, id: 12, pos: [1.6, 1.6, 'E'], pose: 'wave' }); st.walker({ outfit: 4, id: 2, pos: [4.4, 2.2, 'W'] });
        const you = st.car({ you: true, path: [[-25, LANE], ...shift(-11, LANE, -5, -1.7, 9), ...shift(14, -1.7, 20, LANE, 9), [25, LANE]], keys: [[0, 0], [3, 11.4], [5.4, 11.4], [11.6, 51]], left: [2.4, 7] });
        st.car({ color: 5, path: back(st), keys: [[0.4, 0], [5.2, 50]] }); st.ok(you, [6.4, 9]); fields(st);
    }],

    'sign-no-entry': [{ ...CROSS, T: 10, still: 4 }, st => {
        st.town({ line: 'none' }); for (const x of [-4.6, 4.6]) st.sign('no-entry', x, -4.8, 'N', BIG);
        const you = st.car({ you: true, path: go(st, 'S', 'E'), keys: [[0, 0], [3, 8.4], [4.4, 10.6], [8.6, 30]], right: [1, 6] }); st.car({ color: 1, path: go(st, 'N', 'W'), keys: [[0.6, 0], [5.4, 30]], right: [1, 4.6] });
        st.arrow([[LANE, 4.6], [LANE, -9]], C.red, [1, 9.6]); st.no([LANE, 2.8, -9.4], [1.2, 9.6]); st.arrow([[LANE, 5], [LANE, LANE, 3], [12, LANE]], C.mint, [3.4, 9.6]); st.ok(you, [4.4, 8]);
    }],
    'sign-all-prohibited': [{ ...CROSS, T: 11, still: 4.6 }, st => {
        st.town({ line: 'none', arms: 'NEW' }); for (const x of [-4.6, 4.6]) st.sign('all-prohibited', x, -4.8, 'N', BIG);
        st.line(-8.5, 0, -20, 0, 0.16, C.paint, 1.6); st.line(8.5, 0, 20, 0, 0.16, C.paint, 1.6); st.rect(-3.3, -13.8, 3.3, -4, '#c9a57c', 0.03);
        for (const [x, z, o] of [[-1.4, -8, 2], [1.2, -9.6, 0], [0, -11.6, 3], [2, -6.8, 1]]) st.walker({ outfit: o, id: o + 4, path: [[x, z], [x + 1, z - 2.6]], keys: [[0, 0], [5, 2.6], [10.9, 0]] });
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [7.4, 40]] }); st.arrow([[-5, LANE], [LANE, LANE, 4], [LANE, -10]], C.red, [0.8, 10.6]); st.no([LANE, 3, -10.4], [1, 10.6]); st.ok(you, [3.4, 6.6]);
    }],
    'sign-speed-40': limit(40, 'town'), 'sign-speed-60': limit(60, 'town'), 'sign-speed-100': limit(100, 'open'), 'sign-speed-120': limit(120, 'open'),
    'sign-no-left-turn': turn('no-left-turn', 'E', ['N']),
    'sign-straight-mandatory': turn('straight-mandatory', 'E', ['N', 'S']),
    'sign-turn-right-mandatory': turn('turn-right-mandatory', 'S', ['E', 'N']),
    'sign-no-u-turn': [{ ...CROSS, size: [44, 24], T: 10, still: 5 }, st => {
        st.town({ ew: 9, arms: 'EW' }); st.sign('no-u-turn', -9, 5.4, 'E', BIG);
        st.arrow([[-6, 2.2], [3.4, 2.2, 2.1], [3.4, -2.2, 2.1], [-7, -2.2]], C.red, [0.8, 9.6], { w: 0.9 }); st.no([4.6, 3, 0], [1, 9.6], { size: 2.6 });
        const you = st.car({ you: true, path: lane(st, 2.2), keys: [[0, 0], [8.6, 44]] }); st.car({ color: 5, path: back(st, -2.2), keys: [[1, 0], [7, 44]] }); st.ok(you, [4.6, 8]);
    }],
    'sign-no-parking': kerbside('no-parking', true),
    'sign-no-stopping': kerbside('no-stopping', false),
    'sign-no-horn': [{ ...CROSS, size: [44, 26], T: 10, still: 5 }, st => {
        st.town({ arms: 'EW', skip: 'N' }); st.building(0, -9, 20, 5.4, 3, '#f7f3ea', { shop: false }); st.box(0, 7, -6.1, 2.6, 0.7, 0.2, '#d8322b').box(0, 7, -6.1, 0.7, 2.6, 0.2, '#d8322b'); st.palm(-14, -8).palm(14, -8);
        st.sign('no-horn', -11, 4.7, 'E', BIG); st.sign('hospital', -5, 4.7, 'E', { size: 2 });
        const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [9, 44]] }); st.label('🔇', you, [2, 8.4], { color: '#129a63', size: 2.6 });
        const b = st.car({ color: 0, path: back(st), keys: [[0.6, 0], [3.4, 20], [5.6, 24], [9, 44]] }); st.label('📢', b, [3, 5.8], { color: '#d8322b', size: 2.4 });
    }],
    'sign-hospital': [{ ...CROSS, size: [44, 26], T: 11, still: 5 }, st => {
        st.town({ arms: 'EW', skip: 'N' }); st.building(3, -9, 20, 5.4, 3, '#f7f3ea', { shop: false }); st.box(3, 7, -6.1, 2.6, 0.7, 0.2, '#d8322b').box(3, 7, -6.1, 0.7, 2.6, 0.2, '#d8322b'); st.palm(-12, -8).palm(16, -8);
        st.sign('hospital', -12, 4.7, 'E', BIG); st.car({ type: 'ambulance', pos: [-5, -4.9, 'W'] });
        st.walker({ outfit: 2, id: 5, path: [[6, 8], [6, 4.6], [6, -6]], keys: [[0, 0], [2, 3.2], [3, 3.2], [8, 14]] }); st.zebra(6, 0);
        const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [3.4, 22.6], [7, 22.6], [10.8, 44]] }); st.label('🤫', you, [1, 7], { color: '#1f5fbf', size: 2.4 });
    }],
    'sign-no-trucks': [{ carOnly: true, ...CROSS, T: 11, still: 4.4 }, st => {
        st.town(); post(st, 'no-trucks', 'W', 7, BIG);
        const t = st.car({ type: 'truck', id: 1, path: [[-20, LANE], [-2.2, LANE, 4.4], [-2.2, 14]], keys: [[0.6, 4], [3.4, 12], [8.4, 29]], right: [0.6, 7] }); st.no(t, [1, 3.6], { up: 4.4 });
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[4.6, 0], [9.8, 40]] }); st.ok(you, [5.8, 9]); st.arrow([[-4, LANE], [12, LANE]], C.red, [1, 4.6]); st.arrow([[-4, LANE], [12, LANE]], C.mint, [5, 10.6]);
        st.car({ color: 1, path: go(st, 'E', 'W'), keys: [[1, 0], [6, 40]] });
    }],

    'sign-keep-right': [{ ...CROSS, size: [44, 24], T: 10, still: 4 }, st => {
        st.town({ ew: 12, arms: 'EW', line: 'none' }); st.line(-22, 0, -7, 0, 0.16, C.paint, 1.6); st.line(11, 0, 22, 0, 0.16, C.paint, 1.6); st.block(-4, -1.3, 8, 1.3, { r: 1.3, inner: null }); st.palm(2, 0, 4.6).bush(5.6, 0);
        st.sign('keep-right', -2.8, 0, 'E', { size: 2.6, y: 1.9 });
        const you = st.car({ you: true, path: [[-22, 2.4], ...shift(-12, 2.4, -5, 3.7, 14), ...shift(8, 3.7, 14, 2.4, 14), [22, 2.4]], keys: [[0, 0], [8.4, 44.4]] });
        st.arrow([[-11, 2.6], [-5, 3.7, 14], [10, 3.7]], C.mint, [0.6, 9.6]); st.arrow([[-11, 1.2], [-5, -3.6, 8], [4, -3.6]], C.red, [1.2, 9.6]); st.no([4.6, 3, -3.6], [1.4, 9.6]); st.ok(you, [3, 7.6]);
        st.car({ color: 5, path: back(st, -3.6), keys: [[4.6, 0], [9.6, 44]], when: [4.6, 10] });
    }],

    'sign-dead-end': [{ ...CROSS, T: 11, still: 4.6 }, st => {
        st.town({ arms: 'NEW' }); st.sign('dead-end', 5, -5, 'N', BIG); st.box(0, 1.1, -12.6, 7.4, 2.2, 0.6, '#d9b48a').box(0, 1, -12.1, 6, 0.5, 0.2, '#d8322b');
        st.car({ color: 2, pos: [1.9, -9.6, 'N'] }); const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [3.4, 12], [8.8, 40]] });
        st.arrow([[-5, LANE], [LANE - 2.6, LANE, 3], [LANE - 2.6, -10.6]], C.amber, [1, 10.6], { opacity: 0.6 }); st.no([0, 4, -12], [1.4, 10.6]); st.ok(you, [4.6, 8]);
    }],
    'sign-motorway-end': [{ carOnly: true, size: [70, 30], ground: C.field, T: 11, still: 4.6, view: { az: -0.35 } }, st => {
        st.rect(-35, 0.6, 2, 8.6, C.asphalt, 0.025); st.rect(-35, -8.6, 2, -0.6, C.asphalt, 0.025); st.patch([[2, 0.6], [2, 8.6], [14, 3.6], [14, 0]], C.asphalt, 0.025); st.patch([[2, -0.6], [2, -8.6], [14, -3.6], [14, 0]], C.asphalt, 0.025); st.rect(13.9, -3.6, 35, 3.6, C.asphalt, 0.025); st.rect(1.9, -0.7, 14, 0.7, C.asphalt, 0.025);
        for (const s of [-1, 1]) { st.line(-35, s * 4.6, 2, s * 4.6, 0.16, C.paint, 1.8); st.line(-35, s * 8.2, 2, s * 8.2, 0.2); st.line(-35, s, 2, s, 0.2); } st.rail(-34, 0, 1, 0); st.line(14, 0, 35, 0, 0.16, C.paint, 1.6);
        st.sign('motorway-end', -8, 10, 'E', { size: 3.2, y: 3 });
        const you = st.car({ you: true, path: [[-35, 6.4], [2, 6.4, 40], [14, LANE, 40], [35, LANE]], keys: [[0, 0], [3, 34], [9.6, 70.8]] }); st.label('120', you, [0.4, 3], { color: '#1f5fbf' }); st.label('60–100', you, [3.6, 8.8], { color: '#129a63' });
        st.car({ color: 1, path: [[35, -LANE], [14, -LANE, 40], [2, -6.4, 40], [-35, -6.4]], keys: [[0.6, 0], [7, 70.8]] }); st.scatter(16, (x, z) => Math.abs(z) > 11 || (x > 17 && Math.abs(z) > 6));
    }],
    'sign-agglo-start': [{ ...OPEN, size: [60, 26], T: 10, still: 4 }, st => {
        country(st); st.sign('agglo-start', -4, 5, 'E', { size: 3.4, y: 2.8 }); for (let x = 4; x < 27; x += 7) st.building(x, -9.6, 6.2, 5.4, 2 + x % 2); st.building(20, 10.6, 7, 3.6, 1); st.strip(-4, -3.5, 30, 3.5, C.blue, null, { opacity: 0.16 });
        const you = st.car({ you: true, path: lane(st), keys: [[0, 0], [3, 26], [9, 60]] }); st.label('100', you, [0.4, 2.8], { color: '#c98700' }); st.label('60', you, [3.4, 8.6], { color: '#1f5fbf' });
        st.car({ color: 1, path: back(st), keys: [[1, 0], [6.6, 60]] }); st.scatter(14, (x, z) => x < -4 && Math.abs(z) > 7);
    }]
};

// Signs whose situation a lesson scene already shows are mapped to that scene in Data/Scenes.cs.

