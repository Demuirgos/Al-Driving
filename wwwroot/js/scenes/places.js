// Places the scenes share: crossroads, the motorway, country roads, and routes through them.

import { C, Path } from './stage.js';

/** Half a lane: cars drive this far from the middle of a two-lane road. */
export const LANE = 1.75;

/** Route through the crossroads at the origin, from one arm to another, in the right-hand lanes. */
export function go(st, from, to) {
    const X = st.w / 2, Z = st.d / 2;
    const a = { W: [-X, LANE], S: [LANE, Z], E: [X, -LANE], N: [-LANE, -Z] }[from], b = { E: [X, LANE], N: [LANE, -Z], W: [-X, -LANE], S: [-LANE, Z] }[to];
    if (a[0] === b[0] || a[1] === b[1]) return new Path([a, b]);
    const side = 'WSEN', right = (side.indexOf(to) - side.indexOf(from) + 4) % 4 === 1;
    return new Path([a, [...(from === 'W' || from === 'E' ? [b[0], a[1]] : [a[0], b[1]]), right ? 3.6 : 6], b]);
}

/** Stop line (or give-way dashes) across the incoming lane of an arm. */
export function halt(st, arm, dashed = false, at = 4.9) {
    const [x0, z0, x1, z1] = { W: [-at, 0.25, -at, 3.3], E: [at, -0.25, at, -3.3], S: [0.25, at, 3.3, at], N: [-0.25, -at, -3.3, -at] }[arm];
    st.line(x0, z0, x1, z1, 0.42, C.paint, dashed ? 0.5 : 0);
}
/** Where the middle of a car stands when it waits at that line. */
export const wait = (arm, at = 4.9) => ({ W: [-at - 2.7, LANE], E: [at + 2.7, -LANE], S: [LANE, at + 2.7], N: [-LANE, -at - 2.7] }[arm]);

/** A sign for the drivers who arrive on an arm. */
export function post(st, code, arm, back = 4.7, opt) {
    const [x, z, dir] = { W: [-back, 4.9, 'E'], E: [back, -4.9, 'W'], S: [4.9, back, 'N'], N: [-4.9, -back, 'S'] }[arm];
    return st.sign(code, x, z, dir, opt);
}

/**
 * A motorway along x. Eastbound lanes near the viewer: right lane z = 7.5, left lane z = 4, hard shoulder z = 10.9;
 * westbound is the mirror image. Returns nothing; use MW for the lanes.
 */
export const MW = { right: 7.5, left: 4, shoulder: 10.9 };
export function motorway(st, { gap = null } = {}) {
    const X = st.w / 2;
    for (const s of [-1, 1]) {
        st.rect(-X, s * 2.2, X, s * 12.6, C.asphalt, 0.025);
        st.line(-X, s * 2.45, X, s * 2.45, 0.18);
        st.line(-X, s * 5.75, X, s * 5.75, 0.16, C.paint, 1.8);
        if (s > 0 && gap) { st.line(-X, 9.3, gap[0], 9.3, 0.24); st.line(gap[0], 9.3, gap[1], 9.3, 0.3, C.paint, 0.9); st.line(gap[1], 9.3, X, 9.3, 0.24); }
        else st.line(-X, s * 9.3, X, s * 9.3, 0.24);
    }
    st.rail(-X + 0.5, -0.7, X - 0.5, -0.7).rail(-X + 0.5, 0.7, X - 0.5, 0.7);
    for (let x = -X + 5; x < X - 3; x += 7) st.bush(x, 0, 0.55);
    return st;
}

/** Steady traffic along a straight line: cars at a given speed, one behind the other. */
export function stream(st, z, dir, speed, cars, start = 0) {
    const X = st.w / 2, path = dir === 'E' ? [[-X, z], [X, z]] : [[X, z], [-X, z]];
    return cars.map(([delay, look], k) => st.car({ color: k + start, ...look, path, keys: [[delay, 0], [delay + st.w / speed, st.w]] }));
}

/** A shift from one lane to another between x = a and x = b, as two points of a path. */
export const shift = (a, z0, b, z1, r = 22) => [[a, z0, r], [b, z1, r]];
