// Dioramas of lessons 1 to 4: the law, road signs, priorities, speed. Each entry is [stage options, (stage) => build it].
// Times are seconds; keys are [time, distance along the path] or [time, [x, z]] for the point of the path nearest to it.

import { C, FONT } from './stage.js';
import { LANE, go, halt, wait, post, shift } from './places.js';

const CROSS = { size: [42, 28], ground: C.asphalt };
const lane = (st, z = LANE) => [[-st.w / 2, z], [st.w / 2, z]];
const back = (st, z = -LANE) => [[st.w / 2, z], [-st.w / 2, z]];

/** An official paper as a floating card. */
function paper(g, w, h, color, title, rows, photo) {
    g.fillStyle = '#fffdf7'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.fill();
    g.fillStyle = color; g.beginPath(); g.roundRect(4, 4, w - 8, 78, [22, 22, 0, 0]); g.fill();
    g.fillStyle = '#fff'; g.font = `800 40px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(title, w / 2, 46, w - 40);
    g.fillStyle = '#c9cfd2';
    for (let k = 0; k < rows; k++) g.fillRect(photo ? 170 : 34, 112 + k * 38, (w - (photo ? 206 : 70)) * (k % 2 ? 0.7 : 1), 16);
    if (photo) { g.fillStyle = '#dfe7ea'; g.fillRect(34, 108, 112, 130); g.fillStyle = '#7d9099'; g.beginPath(); g.arc(90, 156, 26, 0, 7); g.fill(); g.beginPath(); g.ellipse(90, 226, 44, 32, 0, Math.PI, 0); g.fill(); }
    g.strokeStyle = color; g.lineWidth = 6; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.stroke();
}

/** Thirty little counters on the grass: the points of a licence. lost: [time, how many have gone]. */
function points(st, x0, z0, lost) {
    const all = [];
    for (let k = 0; k < 30; k++) {
        const x = x0 + (k % 10) * 1.55, z = z0 + Math.floor(k / 10) * 1.55;
        all.push(st.disc(0, 0, 0.6, C.mint, null, { opacity: 0.95 }));
        all[k].position.set(x, 0.3, z);
    }
    st.on(t => {
        const n = lost.reduce((a, [at, count]) => t > at ? count : a, 0);
        all.forEach((o, k) => { const gone = 29 - k < n; o.material.color.set(gone ? C.red : C.mint); o.material.opacity = gone ? 0.3 : 0.95; o.scale.setScalar(gone ? 0.6 : 1); });
    });
}

export default {
    // ------------------------------------------------------------ 1. foundations

    'basics-code': [{ ...CROSS, size: [44, 28], T: 14, still: 6.6 }, st => {
        st.town({ arms: 'EW' });
        for (const x of [-9, -6.5, 6, 8.5]) st.cone(x, 0);
        st.sign('stop', -3.4, 4.4, 'E', { size: 1.5 });
        const you = st.car({ you: true, path: [[-22, LANE], ...shift(-15, LANE, -8, 2.2), [9, 2.2, 22], [15, LANE, 22], [22, LANE]], keys: [[0, 0], [3.6, [-1, 2.2]], [9.6, [-1, 2.2]], [13.6, 44.2]], right: [1.6, 4], left: [9, 11.6] });
        st.walker({ outfit: 4, id: 12, pos: [2.6, 4.6, 'W'], pose: t => t > 1.5 && t < 4.4 ? 'stop' : t > 9.2 && t < 10.6 ? 'wave' : null });
        st.walker({ outfit: 4, id: 12, pos: [-0.6, -5, 'S'] });
        st.car({ type: 'van', id: 2, pos: [9, 4.9, 'W'], siren: true });
        st.car({ color: 5, path: back(st), keys: [[1, 0], [6, 44]] });
        st.label('52-05', you, [4.2, 9.2], { color: '#1f5fbf', size: 2.4, up: 4 });
    }],

    'basics-right': [{ size: [64, 26], T: 15, still: 6.6, ground: C.field }, st => {
        st.road(lane(st, 0), { edges: true, solid: [[44, 64]], verge: C.sand });
        st.scatter(22, (x, z) => Math.abs(z) > 6);
        st.car({ type: 'tractor', id: 1, path: lane(st, 2), keys: [[0, 18], [15, 36]] });
        const you = st.car({ you: true, path: [[-32, LANE], ...shift(-19, LANE, -12, -LANE), ...shift(3, -LANE, 10, LANE), [32, LANE]], keys: [[0, 0], [3.4, [-19.5, LANE]], [8, [8, LANE]], [12, 64]], left: [2, 5], right: [6.2, 8] });
        st.car({ color: 1, path: back(st), keys: [[8, 0], [13.4, 64]] });
        st.arrow([[-31, 1.75], [-20.5, 1.75]], C.mint, [0.4, 3.4]);
        st.arrow([[-20, LANE], ...shift(-18.5, LANE, -12, -LANE), ...shift(3, -LANE, 9, LANE), [12, LANE]], C.mint, [3, 8.2]);
        st.ok(you, [4.6, 7.8]);
        st.strip(12, -0.35, 32, 0.35, C.red, [9, 14], { opacity: 0.75 });
        st.no([22, 2.4, 0], [9.4, 14]);
    }],

    'basics-documents': [{ ...CROSS, size: [40, 26], T: 12, still: 8 }, st => {
        st.town({ arms: 'EW' });
        st.car({ you: true, path: lane(st, 2.1), keys: [[0, 0], [2.6, 20], [10.4, 20], [12, 40]], right: [1, 2.6] });
        st.walker({ outfit: 4, id: 12, pos: [0.6, 4.6, 'N'], pose: t => t > 3 && t < 10 ? 'point' : null });
        const docs = [['Permis de conduire', '#c65a6b', 4, true], ['Carte grise', '#6d7f8a', 5], ['Assurance', '#2f8f6b', 5], ['Visite technique', '#2f6fb5', 5]];
        docs.forEach(([title, color, rows, photo], k) => st.card([-12.2 + k * 8.2, 7.2, 1], [3 + k * 0.9, 10.6], 4.7, 420, 290, (g, w, h) => paper(g, w, h, color, title, rows, photo)));
        for (let k = 0; k < 4; k++) st.ok([-9 + k * 8.2, 9.2, 1], [3.5 + k * 0.9, 10.5], { size: 1.6 });
    }],

    'basics-categories': [{ size: [60, 22], T: 12, still: 8.4, ground: C.sand, view: { az: -0.3, el: 0.55, zoom: 1 } }, st => {
        st.rect(-30, -5, 30, 5.5, C.asphalt);
        for (let x = -24; x <= 24; x += 12) st.line(x - 6, -4.6, x - 6, 5, 0.16);
        st.line(30, -4.6, 30, 5, 0.16);
        const items = [['A', 'moto', C.mint, { model: 9, color: 0, id: 3 }], ['B', 'learner', C.blue, {}], ['C', 'truck', C.amber, { id: 0 }], ['D', 'bus', C.violet, { id: 2 }], ['E', 'truck', C.red, { id: 1 }]];
        items.forEach(([name, type, color, look], k) => {
            const x = -24 + k * 12, t0 = 0.4 + k * 1.1, trailer = name === 'E';
            st.car({ type, ...look, path: [[x, -12], [x, 12]], keys: [[t0, 0], [t0 + 1.4, trailer ? 15.2 : 12.4]] });
            if (trailer) {
                st.box(x, 0.8, -2.4, 2.2, 0.25, 5.2, '#2a2c30').box(x, 2.1, -2.6, 2.3, 2.4, 4.6, '#cfc6b4').box(x, 0.7, 0.5, 0.2, 0.2, 1.6, '#2a2c30');
                for (const s of [-1, 1]) st.box(x + s, 0.45, -3.2, 0.3, 0.9, 0.9, '#1b1b1d');
            }
            st.tag(name, [x, name === 'D' || name === 'C' || trailer ? 6 : 4.4, 2], [t0 + 1.2, 11.7], color, { size: 3 });
        });
        st.scatter(16, (x, z) => Math.abs(z) > 7.5, ['palm', 'bush', 'rock']);
    }],

    'basics-points': [{ size: [46, 30], T: 15, still: 5.2, ground: C.grass }, st => {
        st.road([[-23, 8], [23, 8]], { line: 'solid', edges: true, verge: C.sand });
        points(st, -7, -8.6, [[3, 4], [7.2, 8], [11.2, 13]]);
        st.scatter(12, (x, z) => z < 2 && (x < -10 || x > 10), ['tree', 'bush', 'palm']);
        st.car({ type: 'tractor', id: 3, path: [[-23, 10], [23, 10]], keys: [[0, 18], [7, 30]], when: [0, 6.5] });
        const a = st.car({ color: 0, path: [[-23, 9.75], ...shift(-12, 9.75, -6, 6.25), ...shift(10, 6.25, 16, 9.75), [23, 9.75]], keys: [[0.4, 0], [5.6, 46.8]] });
        st.no(a, [2.6, 4.4]);
        const b = st.car({ color: 3, path: [[-23, 9.75], [23, 9.75]], keys: [[6, 0], [8.4, 46]] });
        st.label('140', b, [6.6, 8.2], { color: '#d8322b' });
        const c = st.car({ color: 4, path: [[-23, 9.75], [23, 9.75]], keys: [[9.4, 0], [14.6, 46]] });
        st.label('📱', c, [10.4, 13.4], { color: '#d8322b' });
        st.label('30', [0, 4.6, -6], [0.4, 2.8], { color: '#129a63', size: 3 });
    }],

    'basics-fines': [{ ...CROSS, T: 12, still: 4.4 }, st => {
        st.town();
        for (const a of 'WESN') halt(st, a);
        st.light(-5.6, 4.6, 'E', () => 'r'); st.light(4.6, 5.6, 'N', () => 'g'); st.light(5.6, -4.6, 'W', () => 'r');
        const red = st.car({ color: 0, path: go(st, 'W', 'E'), keys: [[0.8, 0], [4.8, 44]] });
        st.car({ you: true, path: go(st, 'E', 'W'), keys: [[0, 0], [3, wait('E')], [12, wait('E')]], brake: [2.6, 12] });
        st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[0.6, 0], [2.8, 6.4], [4.8, 8], [8, 32]] });
        st.box(7.4, 2, 4.6, 0.2, 4, 0.2, '#5b6269').box(7.4, 4, 4.6, 0.9, 0.7, 0.7, '#e8eaec');
        st.disc(0, 0, 9, C.white, t => Math.max(0, 1 - Math.abs(t - 3.05) * 7), { opacity: 0.85 });
        st.no(red, [2.6, 4.6]);
        st.card([1, 8, -4], [5, 11.6], 6.4, 420, 320, (g, w, h) => {
            paper(g, w, h, '#c8323a', 'Contravention', 5);
            g.save(); g.translate(300, 250); g.rotate(-0.25); g.strokeStyle = '#c8323a'; g.lineWidth = 7; g.strokeRect(-82, -30, 164, 60);
            g.fillStyle = '#c8323a'; g.font = `800 38px ${FONT}`; g.textAlign = 'center'; g.fillText('MAD', 0, 3); g.restore();
        });
    }],

    // ------------------------------------------------------------ 2. road signs

    'signs-shapes': [{ size: [40, 20], T: 15, still: 7.4, ground: C.sand, view: { az: 0, el: 0.3, zoom: 1.05 } }, st => {
        st.rect(-20, 4.6, 20, 8.6, C.country); st.line(-20, 6.6, 20, 6.6, 0.16, C.paint, 1.6);
        const signs = [['danger-generic', C.red], ['all-prohibited', C.red], ['straight-mandatory', C.blue], ['parking', C.blue], ['stop', C.amber], ['yield', C.amber], ['priority-road', C.amber]];
        signs.forEach(([code, color], k) => {
            const x = -16.2 + k * 5.4, t0 = k < 4 ? 0.8 + k * 2.6 : 11.2, t1 = k < 4 ? t0 + 2.5 : 14.6;
            st.box(x, 0.25, -0.5, 3.4, 0.5, 2.6, C.kerb);
            const g = st.sign(code, x, -0.5, 'N', { size: 4, y: 4 });
            st.disc(x, -0.5, 2.5, color, [t0, t1], { opacity: 0.75, y: 0.55 });
            st.on(t => { const u = Math.max(0, Math.min(1, (t - t0) * 3, (t1 - t) * 3)); g.position.y = 0.5 + u * 0.9; g.scale.setScalar(1 + u * 0.13); });
        });
        st.car({ you: true, path: lane(st, 7.6), keys: [[0, 0], [15, 40]] });
        st.scatter(14, (x, z) => z < -4, ['palm', 'bush', 'tree', 'bush']);
    }],

    'signs-stop': [{ ...CROSS, T: 13, still: 4.6 }, st => {
        st.town(); halt(st, 'W'); post(st, 'stop', 'W'); post(st, 'priority-road', 'S', 9);
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [2.8, wait('W')], [7.4, wait('W')], [11.6, 44]] });
        st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[1.8, 0], [5.6, 32]] });
        st.car({ type: 'taxi', color: 0, path: go(st, 'N', 'S'), keys: [[2.9, 0], [6.9, 32]] });
        st.label('0 km/h', you, [2.9, 7.2], { color: '#d8322b' });
        st.strip(-5.5, 0.1, -4.4, 3.4, C.red, [1.4, 7.3], { opacity: 0.5 });
        st.ok(you, [7.8, 10.4]);
    }],

    'signs-yield': [{ ...CROSS, T: 11, still: 4.1 }, st => {
        st.town(); halt(st, 'W', true); post(st, 'yield', 'W');
        const you = st.car({ you: true, path: go(st, 'W', 'S'), keys: [[0, 0], [3, 11], [5.2, 14.6], [9.6, 35]], right: [1.4, 7.4] });
        st.car({ color: 5, path: go(st, 'N', 'S'), keys: [[1.4, 0], [5.4, 32]] });
        st.gaze(you, t => Math.sin((t - 1.5) * 2.4) * -1.1, { when: [1.6, 4.8] });
        st.arrow([[-5.2, LANE], [-1.75, LANE, 3.4], [-1.75, 12]], C.mint, [5, 8]);
        st.ok(you, [5.2, 8]);
    }],

    'signs-priority': [{ size: [60, 30], ground: C.asphalt, T: 13, still: 5.2 }, st => {
        st.town(); halt(st, 'S', true); halt(st, 'N');
        post(st, 'priority-road', 'W', 9); post(st, 'yield', 'S'); post(st, 'stop', 'N');
        st.sign('end-priority', 21, 4.5, 'E');
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [8.4, 60]] });
        const a = st.car({ color: 1, path: go(st, 'S', 'E'), keys: [[0.4, 0], [3, wait('S')], [6, wait('S')], [10.4, 37]], right: [1, 8] });
        const b = st.car({ color: 5, path: go(st, 'N', 'S'), keys: [[1.4, 0], [4, wait('N')], [7, wait('N')], [11.2, 30]] });
        st.arrow([[-8, LANE], [8, LANE]], C.mint, [2, 5.8], { w: 1.1 });
        st.tag('1', you, [2, 5.8], C.mint); st.tag('2', a, [3, 6.2], C.amber); st.tag('3', b, [4, 7.2], C.amber);
    }],

    'signs-right': [{ ...CROSS, T: 12, still: 4 }, st => {
        st.town(); post(st, 'danger-priority-right', 'S', 9);
        const you = st.car({ you: true, path: go(st, 'S', 'N'), keys: [[0, 0], [2.8, [LANE, 7.6]], [5.2, [LANE, 7.6]], [9, 32]] });
        const a = st.car({ color: 5, path: go(st, 'E', 'W'), keys: [[1, 0], [6.4, 44]] });
        st.sector(LANE, 5.4, 15, -0.62, 0.45, C.amber, [1.2, 5.2], { opacity: 0.4 });
        st.tag('1', a, [1.8, 5], C.mint); st.tag('2', you, [1.8, 6.4], C.amber);
    }],

    'signs-lights': [{ ...CROSS, T: 16, still: 3.4 }, st => {
        const main = t => t < 5 ? 'r' : t < 11 ? 'g' : t < 13 ? 'a' : 'r', side = t => t < 2.4 ? 'g' : t < 4 ? 'a' : t < 14 ? 'r' : 'g';
        st.town(); for (const a of 'WESN') halt(st, a);
        st.light(-5.6, 4.6, 'E', main); st.light(5.6, -4.6, 'W', main); st.light(4.6, 5.6, 'N', side); st.light(-4.6, -5.6, 'S', side);
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 2], [2.8, wait('W')], [5.6, wait('W')], [9.8, 44]] });
        st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[0, 4], [3, 32]] });
        st.car({ type: 'taxi', color: 1, path: go(st, 'E', 'W'), keys: [[0, 4], [2.4, wait('E')], [5.8, wait('E')], [9.6, 44]] });
        const late = st.car({ color: 6, path: go(st, 'W', 'E'), keys: [[9, 0], [13, wait('W')], [16, wait('W')]] });
        st.car({ color: 0, path: go(st, 'S', 'N'), keys: [[4.6, 0], [8, wait('S')], [14.2, wait('S')], [16, 18]] });
        st.no(you, [2.6, 5], { size: 1.8 }); st.ok(you, [5.6, 8.4]); st.label('!', late, [11, 13], { color: '#c98700' });
    }],

    'signs-oneway': [{ ...CROSS, T: 11, still: 3.5 }, st => {
        st.town({ line: 'none' });
        st.line(0, 8.5, 0, 16, 0.16, C.paint, 1.6); st.line(-8.5, 0, -22, 0, 0.16, C.paint, 1.6);
        st.sign('no-entry', 4.4, -5, 'N', { size: 2.3 }); st.sign('no-entry', -4.4, -5, 'N', { size: 2.3 }); st.sign('one-way', 6, 4.5, 'E', { size: 2.3 });
        const you = st.car({ you: true, path: go(st, 'S', 'E'), keys: [[0, 0], [3, 9], [4.2, 10.6], [8.6, 34]], right: [1.2, 6.4] });
        st.car({ color: 1, path: go(st, 'N', 'W'), keys: [[1, 0], [6, 34]], right: [1.4, 4.8] });
        st.arrow([[LANE, 4.4], [LANE, -9]], C.red, [1.6, 4.6]); st.no([LANE, 2.8, -9.4], [2, 4.6]);
        st.arrow([[LANE, 5], [LANE, LANE, 3], [14, LANE]], C.mint, [4, 8]); st.ok(you, [4.6, 8]);
        st.arrow([[14, 0], [20, 0]], C.white, null, { opacity: 0.8 }); st.arrow([[0, -14.5], [0, -9.6]], C.white, null, { opacity: 0.8 });
    }],

    'signs-narrow': [{ size: [56, 26], ground: C.field, T: 14, still: 4.6 }, st => {
        st.road(lane(st, 0), { gaps: [[17, 39]], verge: C.sand });
        for (const s of [-1, 1]) {
            st.patch([[-11, s * 5], [-6, s * 1.9], [6, s * 1.9], [11, s * 5]], C.sand, 0.04);
            for (let x = -6; x <= 6; x += 1.5) st.rock(x, s * 2.7, 0.9, '#c2a27e');
            for (let x = -8; x <= 8; x += 2.2) st.rock(x, s * 5, 1.5, '#b08d68');
        }
        st.sign('yield-oncoming', -11.6, 4.9, 'E', { size: 2.2 }); st.sign('priority-oncoming', 11.6, -4.9, 'W', { size: 2.2 }); st.sign('danger-narrow', -21, 4.9, 'E');
        const you = st.car({ you: true, path: [[-28, LANE], ...shift(-11, LANE, -6, 0, 12), ...shift(6, 0, 11, LANE, 12), [28, LANE]], keys: [[0, 0], [3.4, 13.6], [6.8, 13.6], [12.6, 56.4]] });
        const a = st.car({ color: 5, path: [[28, -LANE], ...shift(11, -LANE, 6, 0, 12), ...shift(-6, 0, -11, -LANE, 12), [-28, -LANE]], keys: [[1, 0], [8, 56.4]] });
        st.tag('1', a, [2.2, 6.6], C.mint); st.tag('2', you, [2.2, 9], C.amber);
        st.arrow([[9, -0.9], [-9, -0.9]], C.mint, [3, 6.4]);
        st.scatter(14, (x, z) => Math.abs(z) > 7.5);
    }],

    // ------------------------------------------------------------ 3. priorities

    'priorities-right': [{ ...CROSS, T: 14, still: 3.6 }, st => {
        st.town();
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [2.8, wait('W', 4.4)], [5.4, wait('W', 4.4)], [9.4, 44]] });
        const a = st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[1, 0], [3, 8], [6.4, 32]] });
        const b = st.car({ color: 5, path: go(st, 'N', 'S'), keys: [[0.8, 0], [3.4, wait('N', 4.4)], [8, wait('N', 4.4)], [12.4, 32]] });
        st.arrow([[LANE, 8], [LANE, -8]], C.blue, [2.4, 5.4]); st.arrow([[-5, LANE], [8, LANE]], C.mint, [5.4, 8]); st.arrow([[-LANE, -5], [-LANE, 8]], C.amber, [8.4, 11]);
        st.tag('1', a, [1.6, 5.8], C.blue); st.tag('2', you, [1.6, 8], C.mint); st.tag('3', b, [1.6, 11], C.amber);
    }],

    'priorities-stop': [{ ...CROSS, size: [50, 30], T: 14, still: 4.2 }, st => {
        st.town({ arms: 'ESW' }); halt(st, 'S'); post(st, 'stop', 'S'); post(st, 'priority-road', 'W', 11);
        const you = st.car({ you: true, path: go(st, 'S', 'W'), keys: [[0, 0], [2.6, wait('S')], [8, wait('S')], [12.6, 38]], left: [1, 10.6] });
        const a = st.car({ color: 1, path: go(st, 'W', 'E'), keys: [[1, 0], [5.8, 50]] });
        const b = st.car({ type: 'van', id: 2, path: go(st, 'E', 'W'), keys: [[3, 0], [8, 50]] });
        st.gaze(you, t => Math.sin((t - 2.6) * 1.9) * -1.25, { when: [2.6, 8], r: 14 });
        st.tag('1', a, [2, 5], C.mint); st.tag('1', b, [4, 7.4], C.mint); st.tag('2', you, [2.8, 10], C.amber);
    }],

    'priorities-roundabout': [{ size: [46, 34], ground: C.asphalt, T: 14, still: 4.9, view: { el: 0.85 } }, st => {
        const X = 23, Z = 17, plot = (sx, sz, gap, r, x1, z1) => { const a = Math.asin(gap / r), b = Math.PI / 2 - a; return [[gap, z1], [x1, z1], [x1, gap], ...Array.from({ length: 13 }, (_, k) => [r * Math.cos(a + (b - a) * k / 12), r * Math.sin(a + (b - a) * k / 12)])].map(([x, z]) => [x * sx, z * sz]); };
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            // Corner plots, cut back in a curve to leave room for the ring.
            st.plot(plot(sx, sz, 3.5, 10.6, X, Z), C.kerb, 0.13).plot(plot(sx, sz, 3.75, 10.85, X - 0.2, Z - 0.2), C.pave, 0.15).plot(plot(sx, sz, 5.6, 12.8, X - 0.2, Z - 0.2), C.grass, 0.19);
            st.tree(sx * 17, sz * 13, 3.6); st.palm(sx * 13.6, sz * 13.4, 4.6); st.bush(sx * 18.6, sz * 8, 0.8);
        }
        st.disc(0, 0, 4.4, C.kerb, null, { opacity: 1, y: 0.05 }); st.disc(0, 0, 4.1, C.grass, null, { opacity: 1, y: 0.08 });
        st.palm(0, 0, 5.4).bush(1.8, 1.2).bush(-1.6, 1.4).bush(0.4, -2, 0.8);
        const D = [[9.9, 0], [0, 9.9], [-9.9, 0], [0, -9.9]];
        st.line(-9.9, 0.3, -9.9, 3.3, 0.42, C.paint, 0.5); st.line(9.9, -0.3, 9.9, -3.3, 0.42, C.paint, 0.5); st.line(0.3, 9.9, 3.3, 9.9, 0.42, C.paint, 0.5); st.line(-0.3, -9.9, -3.3, -9.9, 0.42, C.paint, 0.5);
        for (const [x, z] of D) st.line(x * 1.15, z * 1.15, x ? Math.sign(x) * X : 0, z ? Math.sign(z) * Z : 0, 0.16, C.paint, 1.6);
        st.sign('yield', -11, 4.7, 'E'); st.sign('roundabout-mandatory', -5.2, -0.6, 'E', { size: 1.5, y: 2 }); st.sign('yield', 4.7, 11, 'N');
        // Anticlockwise round the island; arc from angle a to angle b (they decrease).
        const arc = (a, b, r = 7.1) => { const n = Math.ceil(Math.abs(b - a) / 0.2); return Array.from({ length: n + 1 }, (_, k) => [r * Math.cos(a + (b - a) * k / n), r * Math.sin(a + (b - a) * k / n)]); };
        const E = Math.PI;
        const you = st.car({ you: true, path: [[-X, LANE], [-10, LANE, 3], ...arc(E - 0.42, 0.42), [10, LANE, 3], [X, LANE]], keys: [[0, 0], [2.8, 10], [6, 10], [13, 59]], right: [9.2, 12] });
        const a = st.car({ color: 5, path: [[-LANE, -Z], [-LANE, -10, 3], ...arc(E * 1.5 - 0.42, E / 2 + 0.36), [-LANE, 10, 3], [-LANE, Z]], keys: [[1.2, 0], [8.4, 49]], right: [5, 7.4] });
        st.arrow(arc(E * 1.44, E * 0.62), C.blue, [2, 6]); st.arrow([[-11, LANE], [-9.6, LANE], ...arc(E - 0.5, 0.6)], C.mint, [6, 9.6]);
        st.tag('1', a, [2, 6.4], C.blue); st.tag('2', you, [2, 8], C.mint);
    }],

    'priorities-box': [{ ...CROSS, size: [52, 30], T: 15, still: 4.4 }, st => {
        st.town(); for (const a of 'WESN') halt(st, a);
        const main = t => t < 12.6 ? 'g' : 'a';
        st.light(-5.6, 4.6, 'E', main);
        for (let k = -3; k <= 3; k++) { st.line(-3.3, k - 0.2, k - 0.2, -3.3, 0.1, '#f2c230'); st.line(3.3, k + 0.2, k + 0.2, 3.3, 0.1, '#f2c230'); }
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [3, wait('W')], [8.6, wait('W')], [13.6, 52]] });
        [7.4, 13, 18.6].forEach((x, k) => { const t0 = 5.8 + (2 - k) * 0.6; st.car({ color: 3 + k, id: k, path: go(st, 'W', 'E'), keys: [[0, 26 + x], [t0, 26 + x], [t0 + (26 - x) / 5, 52]], brake: [0, t0 - 0.2] }); });
        st.car({ color: 1, path: go(st, 'S', 'N'), keys: [[3.4, 0], [7.6, 30]] });
        st.zone([[-3.5, -3.5], [3.5, -3.5], [3.5, 3.5], [-3.5, 3.5]], C.red, [1.6, 8.4], { opacity: 0.35 });
        st.no([0, 2.4, 0], [1.8, 3.6]); st.ok(you, [8.8, 11.4]);
    }],

    'priorities-emergency': [{ ...CROSS, T: 12, still: 3.9 }, st => {
        st.town(); for (const a of 'WESN') halt(st, a);
        st.light(-5.6, 4.6, 'E', () => 'g'); st.light(4.6, 5.6, 'N', () => 'r'); st.light(5.6, -4.6, 'W', () => 'g');
        const you = st.car({ you: true, path: go(st, 'W', 'E'), keys: [[0, 0], [2.6, wait('W')], [6.4, wait('W')], [10.8, 44]] });
        const a = st.car({ type: 'ambulance', path: go(st, 'S', 'N'), keys: [[1.4, 0], [3.6, 10], [6.4, 32]], siren: true });
        st.car({ color: 5, path: go(st, 'E', 'W'), keys: [[0.4, 0], [3, wait('E')], [6.8, wait('E')], [10.6, 44]] });
        st.arrow([[LANE, 9], [LANE, -12]], C.red, [2, 5.8], { w: 1.1 });
        st.tag('1', a, [1.8, 5.8], '#ff8a84', { up: 4.4 }); st.tag('2', you, [2.6, 8], C.mint);
    }],

    'priorities-carpark': [{ ...CROSS, size: [48, 32], T: 14, still: 4.2 }, st => {
        st.town({ arms: 'EW', skip: 'S' });
        st.rect(-22, 8, 22, 15.4, C.country, 0.2); st.rect(-2, 3.4, 5.4, 8.1, C.country, 0.18);
        for (let x = -20; x <= 20; x += 2.9) st.box(x, 0.23, 13.2, 0.14, 0.02, 4.2, C.paint);
        [-18.5, -15.6, -9.8, 10.4, 13.3, 19.1].forEach((x, k) => st.car({ color: k, model: k % 3, pos: [x, 13.2, k % 2 ? 'N' : 'S'] }));
        st.sign('parking', -4.4, 6.4, 'N'); st.line(0.4, 4, 3.2, 4, 0.3, C.paint, 0.5);
        const you = st.car({ you: true, path: [[-12, 10], [2.2, 10, 3.5], [2.2, LANE, 3.5], [24, LANE]], keys: [[0, 0], [3, 14.6], [8, 14.6], [13, 42]], right: [4, 10.6], when: [0, 13.4] });
        const p = st.walker({ outfit: 2, id: 5, path: [[12, 5.2], [-12, 5.2]], keys: [[0, 2], [9, 24]] });
        const a = st.car({ color: 1, path: lane(st), keys: [[3.6, 0], [8.6, 48]] });
        st.strip(-2, 4, 5.4, 6.4, C.amber, [1.4, 7.8], { opacity: 0.5 });
        st.tag('1', p, [1.6, 7], C.blue, { up: 3 }); st.tag('2', a, [4.4, 7.8], C.blue); st.tag('3', you, [3, 10], C.mint);
    }],

    // ------------------------------------------------------------ 4. speed

    'speed-limits': [{ size: [72, 32], ground: C.field, T: 10, still: 3.8, view: { az: -0.42 } }, st => {
        [[-10, 7, '60', C.mint, 3.1], [0, 7, '100', C.amber, 5.2], [10, 9, '120', C.red, 6.2]].forEach(([z, w, text, color, v], k) => {
            st.road([[-36, z], [36, z]], { w, line: 'dash', edges: k > 0, color: k === 0 ? C.asphalt : C.country, verge: k === 0 ? C.pave : C.sand });
            st.sign(`speed-${text}`, -31, z - w / 2 - 1.1, 'E', { size: 2.6, y: 2.7 });
            const a = st.car({ ...(k === 0 ? { you: true } : { color: k === 1 ? 1 : 3 }), path: [[-36, z + 1.75], [36, z + 1.75]], keys: [[0.6, 0], [0.6 + 72 / (v * 2.3), 72]] });
            st.arrow([[-28, z + 1.75], [-28 + v * 7, z + 1.75]], color, [1, 8.8], { opacity: 0.5 });
            st.tag(`${text} km/h`, a, [0.9, 9], color, { size: 2.3 });
        });
        for (let x = -26; x < 34; x += 8.6) st.building(x, -14, 6.5, 3.4, 2);
        for (let x = -30; x < 34; x += 9) st.tree(x, 4.9, 2.4);
        st.rail(-35, 15.4, 35, 15.4);
    }],

    'speed-stopping': [{ size: [74, 26], ground: C.field, T: 12, still: 8.6, view: { az: -0.3, el: 0.72 } }, st => {
        // Half scale: 1 m on the slab is 1.6 m on the road. 60 km/h: 17 + 18 m; 100 km/h: 28 + 52 m and more.
        const row = (z, v, react, brake, text, look, color) => {
            const k = 1 / 1.6, x0 = -22, x1 = x0 + react * k, x2 = x1 + brake * k, speed = v / 3.6 * k * 0.55, t0 = 1, t1 = t0 + (x0 + 37) / speed, t2 = t1 + react * k / speed, t3 = t2 + 2 * brake * k / speed;
            st.road([[-37, z], [37, z]], { w: 5, line: 'none', edges: true, verge: C.sand });
            const keys = [[t0, 0], [t1, x0 + 37], [t2, x1 + 37]];
            for (let j = 1; j <= 8; j++) { const u = j / 8; keys.push([t2 + (t3 - t2) * u, x1 + 37 + (x2 - x1) * (2 * u - u * u)]); }
            const a = st.car({ ...look, path: [[-37, z], [37, z]], keys, brake: [t2, 12] });
            st.tag(`${v} km/h`, a, [t0 + 0.6, t1], color);
            st.strip(x0 + 2.1, z - 2.2, x1 + 2.1, z + 2.2, C.amber, [t1, 11.7], { opacity: 0.55 });
            st.strip(x1 + 2.1, z - 2.2, x2 + 2.1, z + 2.2, C.red, [t2, 11.7], { opacity: 0.55 });
            st.tag(`${react} m`, [(x0 + x1) / 2 + 2, 2.2, z - 2.6], [t2, 11.7], C.amber, { size: 2.2 });
            st.tag(`${brake} m`, [(x1 + x2) / 2 + 2, 2.2, z - 2.6], [Math.min(t3, 10), 11.7], '#ff8a84', { size: 2.2 });
            st.label(text, [x2 + 5.6, 3, z], [Math.min(t3, 10), 11.7], { size: 2.8 });
        };
        row(5, 60, 17, 18, '35 m', { you: true }, C.mint);
        row(-5, 100, 28, 54, '82 m', { color: 0 }, '#ff8a84');
        st.scatter(16, (x, z) => Math.abs(z) > 10 || Math.abs(z) < 0.8, ['bush', 'bush', 'rock']);
        st.line(-19.9, -9, -19.9, 9, 0.3, '#ffffff', 0.8);
    }],

    'speed-gap': [{ size: [72, 24], ground: C.field, T: 13, still: 5.2, view: { az: -0.35 } }, st => {
        st.road(lane(st, 0), { edges: true, verge: C.sand });
        const path = lane(st);
        const lead = st.car({ color: 5, path, keys: [[0, 12], [5, 52], [6.4, 58.5], [9.4, 58.5], [12.4, 72]] });
        const you = st.car({ you: true, path, keys: [[0.2, 0], [5.2 + 0.3, 41], [7.6, 50.6], [9.8, 50.6], [12.9, 72]] });
        st.box(-10, 2, 4.8, 0.35, 4, 0.35, '#ffb830'); st.palm(-10, 6.2, 5.5);
        st.line(-10, 0.2, -10, 3.4, 0.35, '#ffb830');
        st.label('1', [-10, 6.6, 2], [1.9, 2.8], { color: '#c98700', size: 2.8 }); st.label('2', [-10, 6.6, 2], [2.8, 3.6], { color: '#c98700', size: 2.8 });
        const gap = st.strip(0, -0.8, 1, 0.8, C.mint, [1, 12], { opacity: 0.75 });
        const text = st.tag('≥ 2 s', [0, 2.2, 0], [1, 5.4], C.mint);
        st.on(() => {
            const a = you.x + 2.3, b = lead.x - 2.3;
            gap.position.set(a, 0.2, LANE); gap.scale.x = Math.max(0.1, b - a); text.position.set((a + b) / 2, 2.2, 3.4);
        });
        st.no(lead, [5.2, 6.8], { size: 1.9 }); st.ok(you, [7.2, 9.8]);
        st.scatter(20, (x, z) => Math.abs(z) > 7.5);
    }],

    'speed-slow': [{ size: [64, 26], ground: C.field, T: 13, still: 6.4 }, st => {
        st.road(lane(st, 0), { edges: true, verge: C.sand, line: 'solid' });
        st.sign('min-speed-30', -17, 4.9, 'E', { size: 2.4 });
        const slow = st.car({ color: 4, path: lane(st), keys: [[0, 18], [13, 50]] });
        st.label('20', slow, [0.6, 12], { color: '#d8322b' });
        [0, 1, 2].forEach(k => st.car({ ...(k === 2 ? { you: true } : { color: 1 + k * 4, id: k }), path: lane(st), keys: [[0, 5 - k * 5.6], [2.6 + k * 0.8, 17.6 - k * 5.4], [13, 43.4 - k * 5.4]], brake: t => t > 1.6 && t % 2.4 < 0.8 }));
        st.strip(-17, 0.4, 8, 3.3, C.red, [3, 12], { opacity: 0.22 });
        st.no([-6, 3.4, 4.4], [4, 12]);
        st.car({ color: 2, path: back(st), keys: [[1, 0], [6, 64]] }); st.car({ type: 'truck', id: 2, path: back(st), keys: [[5.4, 0], [11.6, 64]] });
        st.scatter(18, (x, z) => Math.abs(z) > 7.5);
    }]
};

