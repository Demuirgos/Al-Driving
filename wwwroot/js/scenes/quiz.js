// Pictures for the quiz questions "what do you do here?" (Data/Content/questions-pictures.txt). Each one is the moment
// just before the decision: the cars stand still, letters name them and white arrows show where they are going,
// but nothing tells which answer is right. Blinkers light up at the still moment (t * 1.7 % 1 < 0.55 at t = 3).

import { C } from './stage.js';
import { LANE, MW, go, halt, wait, post, motorway } from './places.js';

const CROSS = { size: [42, 28], ground: C.asphalt, T: 6, still: 3 };
const ROAD = { size: [56, 24], ground: C.field, T: 6, still: 3 };
const ON = true;
const intent = (st, points) => st.arrow(points, C.white, null, { opacity: 0.75, w: 0.55 });
const A = (st, car) => st.tag('A', car, null, C.blue);
const B = (st, car) => st.tag('B', car, null, C.amber);

/** A car standing at the line of an arm, facing into the junction. */
const at = (arm, back = 0) => { const [x, z] = wait(arm, 4.9 + back); return [x, z, { W: 'E', E: 'W', S: 'N', N: 'S' }[arm]]; };

export default {
    // ------------------------------------------------------------ junctions
    'quiz-right': [CROSS, st => {
        st.town();
        st.car({ you: true, pos: at('W') });
        A(st, st.car({ color: 1, pos: at('S') }));
        intent(st, [[-5, LANE], [8, LANE]]); intent(st, [[LANE, 5], [LANE, -8]]);
    }],

    'quiz-left-turn': [CROSS, st => {
        st.town();
        st.car({ you: true, pos: [-5.6, 0.9, 'E'], left: ON });
        A(st, st.car({ color: 5, pos: at('E') }));
        intent(st, [[-3.5, 0.9], [-LANE, 0.9, 3], [-LANE, -8]]); intent(st, [[5, -LANE], [-8, -LANE]]);
    }],

    'quiz-left-right': [CROSS, st => {
        st.town();
        st.car({ you: true, pos: [-5.6, 0.9, 'E'], left: ON });
        A(st, st.car({ color: 3, pos: at('E'), right: ON }));
        intent(st, [[-3.5, 0.9], [-LANE, 0.9, 3], [-LANE, -8]]); intent(st, [[5, -LANE], [-LANE + 0.2, -LANE, 2.5], [-LANE + 0.2, -8]]);
    }],

    'quiz-stop': [{ ...CROSS, size: [50, 30] }, st => {
        st.town({ arms: 'ESW' }); halt(st, 'S'); post(st, 'stop', 'S'); post(st, 'priority-road', 'W', 11);
        st.car({ you: true, pos: at('S'), right: ON });
        A(st, st.car({ color: 1, pos: [-12, LANE, 'E'] }));
        intent(st, [[LANE, 5], [LANE, LANE, 2.5], [10, LANE]]);
    }],

    'quiz-yield': [{ ...CROSS, size: [50, 30] }, st => {
        st.town({ arms: 'ESW' }); halt(st, 'S', true); post(st, 'yield', 'S'); post(st, 'priority-road', 'W', 11);
        st.car({ you: true, pos: [-11, LANE, 'E'] });
        A(st, st.car({ color: 5, pos: at('S'), left: ON }));
        intent(st, [[-8, LANE], [10, LANE]]);
    }],

    'quiz-t-junction': [{ ...CROSS, size: [46, 30] }, st => {
        st.town({ arms: 'ESW' });
        st.car({ you: true, pos: at('S'), left: ON });
        A(st, st.car({ color: 1, pos: at('W') }));
        B(st, st.car({ color: 6, pos: at('E') }));
        intent(st, [[LANE, 5], [LANE, -LANE, 3], [-9, -LANE]]);
        intent(st, [[-5, LANE], [9, LANE]]); intent(st, [[5, -LANE], [-9, -LANE]]);
    }],

    'quiz-lights-blocked': [{ ...CROSS, size: [52, 30] }, st => {
        st.town(); for (const a of 'WESN') halt(st, a);
        st.light(-5.6, 4.6, 'E', () => 'g');
        st.car({ you: true, pos: at('W') });
        [7.6, 12.8, 18].forEach((x, k) => st.car({ color: 3 + k, id: k, pos: [x - 3.4, LANE, 'E'], brake: ON }));
        intent(st, [[-5, LANE], [3, LANE]]);
    }],

    'quiz-emergency': [CROSS, st => {
        st.town(); for (const a of 'WESN') halt(st, a);
        st.light(-5.6, 4.6, 'E', () => 'g'); st.light(4.6, 5.6, 'N', () => 'r');
        st.car({ you: true, pos: at('W') });
        st.car({ type: 'ambulance', pos: [LANE, 9, 'N'], siren: ON });
        intent(st, [[LANE, 5.5], [LANE, -9]]);
    }],

    'quiz-tram': [{ ...CROSS, size: [50, 30] }, st => {
        st.town();
        // Two rails along the north-south road, and a tram (drawn as a long bus) coming down it.
        for (const x of [-0.7, 0.7]) st.line(x, -15, x, 15, 0.1, '#9aa3a8');
        st.car({ you: true, pos: at('W') });
        A(st, st.car({ type: 'bus', color: 2, pos: [0, -9.5, 'S'] }));
        intent(st, [[-5, LANE], [8, LANE]]); intent(st, [[0, -4], [0, 8]]);
    }],

    // ------------------------------------------------------------ pedestrians and two wheels
    'quiz-zebra': [{ ...ROAD, ground: C.asphalt }, st => {
        st.town({ arms: 'EW', ns: 0 });
        st.zebra(4, 0, 'x');
        st.sign('pedestrian-crossing', 6.4, 4.6, 'E');
        st.car({ you: true, pos: [-6, LANE, 'E'] });
        st.walker({ outfit: 2, pos: [4, -1.2, 'S'] });
        st.car({ color: 4, pos: [10, -LANE, 'W'], brake: ON });
    }],

    'quiz-bus-stop': [{ ...ROAD, ground: C.asphalt }, st => {
        st.town({ arms: 'EW', ns: 0 });
        st.sign('bus-stop', 6, 5, 'E');
        st.car({ type: 'bus', color: 1, pos: [4, LANE, 'E'], hazard: ON });
        st.car({ you: true, pos: [-10, LANE, 'E'] });
        st.walker({ outfit: 1, child: true, pos: [10.5, 2.6, 'N'] });
    }],

    'quiz-moped': [ROAD, st => {
        st.road([[-28, 0], [28, 0]], { line: 'solid', verge: C.sand });
        st.car({ you: true, pos: [-10, LANE, 'E'] });
        A(st, st.car({ type: 'scooter', color: 2, pos: [-3, 2.6, 'E'] }));
        st.scatter(10, (x, z) => Math.abs(z) > 6);
    }],

    'quiz-children': [{ ...ROAD, ground: C.asphalt }, st => {
        st.town({ arms: 'EW', ns: 0 });
        st.sign('danger-children', -4, 5, 'E');
        st.car({ you: true, pos: [-12, LANE, 'E'] });
        [[4, 4.4], [5.4, 4.8], [7.6, 4.2]].forEach(([x, z], k) => st.walker({ outfit: k, id: k, child: true, pos: [x, z, k % 2 ? 'W' : 'N'] }));
        st.car({ color: 2, pos: [9, 3.1, 'E'] });
    }],

    'quiz-animals': [ROAD, st => {
        st.road([[-28, 0], [28, 0]], { verge: C.sand });
        st.sign('danger-animals', -14, 4.6, 'E');
        st.car({ you: true, pos: [-10, LANE, 'E'] });
        st.car({ type: 'cart', pos: [4, 2.4, 'E'] });
        st.scatter(12, (x, z) => Math.abs(z) > 6);
    }],

    // ------------------------------------------------------------ roads and lanes
    'quiz-obstacle': [ROAD, st => {
        st.road([[-28, 0], [28, 0]], { verge: C.sand });
        st.car({ type: 'van', color: 2, pos: [2, LANE, 'E'], hazard: ON });
        st.car({ you: true, pos: [-7, LANE, 'E'] });
        A(st, st.car({ color: 5, pos: [12, -LANE, 'W'] }));
        intent(st, [[-4, LANE], [-1, 0], [5, 0], [8, LANE]]);
        st.scatter(10, (x, z) => Math.abs(z) > 6);
    }],

    'quiz-no-overtaking': [ROAD, st => {
        st.road([[-28, 0], [28, 0]], { line: 'solid', verge: C.sand });
        st.sign('no-overtaking', -16, 4.6, 'E');
        st.car({ type: 'tractor', pos: [0, LANE, 'E'] });
        st.car({ you: true, pos: [-8, LANE, 'E'] });
        st.scatter(10, (x, z) => Math.abs(z) > 6);
    }],

    'quiz-bus-lane': [{ carOnly: true, ...ROAD, size: [50, 26], ground: C.asphalt }, st => {
        st.town({ arms: 'EW', ns: 0, ew: 10.5, line: 'none' });
        st.line(-25, 0, 25, 0, 0.16, C.paint, 1.6);
        st.line(-25, 3.6, 25, 3.6, 0.3);
        st.rect(-25, 3.75, 25, 5.2, '#9b3d34', 0.03);
        st.sign('bus-lane', -6, 6.2, 'E');
        st.car({ type: 'bus', color: 1, pos: [8, 4.4, 'E'] });
        st.car({ you: true, pos: [-10, 1.8, 'E'] });
        st.car({ color: 3, pos: [-2, 1.8, 'E'], brake: ON });
    }],

    'quiz-kerb': [{ ...ROAD, ground: C.asphalt }, st => {
        st.town({ arms: 'EW', ns: 0 });
        for (let x = -24; x < 24; x += 2) st.rect(x, 3.4, x + 1, 3.75, k(x) ? '#c8102e' : '#ffffff', 0.17);
        st.car({ you: true, pos: [-6, 1.9, 'E'], right: ON });
        function k(x) { return Math.round(x / 2) % 2 === 0; }
    }],

    // ------------------------------------------------------------ motorway
    'quiz-motorway-join': [{ size: [64, 28], ground: C.field, T: 6, still: 3, view: { az: -0.3 } }, st => {
        motorway(st, { gap: [-14, 14] });
        st.rect(-32, 9.3, 20, 12.6, C.asphalt, 0.026);
        st.car({ you: true, pos: [-4, 10.9, 'E'], left: ON });
        A(st, st.car({ color: 1, pos: [-10, MW.right, 'E'] }));
        st.car({ color: 5, pos: [4, MW.left, 'E'] });
        intent(st, [[-1, 10.9], [6, 10.9], [12, MW.right]]);
    }],

    'quiz-motorway-queue': [{ size: [64, 28], ground: C.field, T: 6, still: 3, view: { az: -0.3 } }, st => {
        motorway(st);
        st.car({ you: true, pos: [-18, MW.right, 'E'] });
        [[6, MW.right], [12, MW.right], [8, MW.left], [14, MW.left]].forEach(([x, z], k) => st.car({ color: k + 2, id: k, pos: [x, z, 'E'], hazard: ON, brake: ON }));
    }],

    'quiz-shoulder': [{ size: [64, 28], ground: C.field, T: 6, still: 3, view: { az: -0.3 } }, st => {
        motorway(st);
        st.car({ color: 2, pos: [0, MW.shoulder, 'E'], hazard: ON });
        st.sign('danger-generic', -12, 11.4, 'E', { size: 1.6, y: 0.9, pole: false });
        st.car({ color: 4, pos: [-12, MW.right, 'E'] });
    }],

    // ------------------------------------------------------------ night and weather
    'quiz-night-meet': [{ ...ROAD, night: 1 }, st => {
        st.road([[-28, 0], [28, 0]], { verge: C.sand });
        st.car({ you: true, pos: [-8, LANE, 'E'], lights: ON, beam: ON });
        A(st, st.car({ color: 1, pos: [14, -LANE, 'W'], lights: ON }));
        st.scatter(10, (x, z) => Math.abs(z) > 6);
    }],

    'quiz-night-follow': [{ ...ROAD, night: 1 }, st => {
        st.road([[-28, 0], [28, 0]], { verge: C.sand });
        st.car({ you: true, pos: [-10, LANE, 'E'], lights: ON, beam: ON });
        A(st, st.car({ color: 3, pos: [4, LANE, 'E'], lights: ON }));
        st.scatter(10, (x, z) => Math.abs(z) > 6);
    }],

    'quiz-rain': [{ ...ROAD, wet: true }, st => {
        st.road([[-28, 0], [28, 0]], { verge: C.sand });
        st.car({ you: true, pos: [-8, LANE, 'E'], lights: ON });
        A(st, st.car({ color: 4, pos: [2, LANE, 'E'], lights: ON }));
        st.rain();
        st.scatter(10, (x, z) => Math.abs(z) > 6);
    }],
};
