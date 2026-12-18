// The guided drive's railway line or tram track (Simulation.Rail.cs): rails and sleepers laid over the ground, the
// level crossing's flashing lights, St Andrew's crosses and half-barriers, and the train (an ONCF-style locomotive and
// three coaches) or the tram that runs along it.
//
// f.rw: tram (1/0), x, y, angle of the rails, half length, train centre along the rails (1e9: none), train length,
// flashing (1/0), barrier (0 up .. 1 down), direction of travel (+1 / -1).

import { THREE, S, UNIT_BOX } from './core.js';
import { groundAt } from './terrain.js';
import { toWorld, angleToWorld } from './warp.js';

const RAIL_UP = 0.2, GAUGE = 0.72, SPACING = 0.65;

export function initRail() {
    S.rail = { key: '', group: null, line: null, moving: null, lamps: null, barriers: [], heightsAt: -99 };
}

export function updateRail(rw, t) {
    const R = S.rail;
    if (!R) return;
    const key = rw?.length >= 9 ? rw.slice(0, 5).join(',') : '';
    if (key !== R.key) {
        clear(R);
        R.key = key;
        if (key) build(R, rw);
    }
    if (!key) return;
    // The ground near the road streams in after the line is first laid: lay it again now and then.
    if (t - R.heightsAt > 2) { layLine(R, rw); R.heightsAt = t; }

    const [tram, x0, y0, ang, , trainS, , flashing, barrier, dir = 1] = rw;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const m = R.moving;
    m.visible = trainS < 1e8;
    if (m.visible) for (const car of m.children) {
        // Each car on its own piece of the line, so a long train bends with the rails.
        const s = trainS + car.userData.at * dir, x = x0 + dx * s, y = y0 + dy * s, [X, Y] = toWorld(x, y);
        car.position.set(X, groundAt(x, y) + (tram ? 0.12 : RAIL_UP), Y);
        car.rotation.y = -angleToWorld(x, y, ang + (dir < 0 ? Math.PI : 0));
    }
    if (!tram) {
        const on = flashing > 0, odd = Math.floor(t * 2.2) % 2 === 0;
        R.lamps[0].color.set(on && odd ? '#ff3a22' : '#3d0f0c');
        R.lamps[1].color.set(on && !odd ? '#ff3a22' : '#3d0f0c');
        for (const b of R.barriers) b.rotation.z = (1 - barrier) * Math.PI * 0.47;
    }
}

function clear(R) {
    if (!R.group) return;
    S.scene.remove(R.group);
    R.group.traverse(o => {
        if (o.geometry && o.geometry !== UNIT_BOX) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mt of mats) mt?.dispose();
    });
    R.group = R.line = R.moving = R.lamps = null;
    R.barriers = [];
    R.heightsAt = -99;
}

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });

function build(R, rw) {
    const [tram, x0, y0, ang, half] = rw;
    const g = new THREE.Group();
    R.group = g;
    S.scene.add(g);

    // The line: rails (and, on a railway, sleepers and ballast) as instanced pieces, laid in layLine.
    const n = Math.ceil(half * 2 / SPACING) + 2;
    const steel = mat('#8d8f93'), wood = mat('#5d4a38'), stone = mat('#7c766c');
    R.line = {
        rails: new THREE.InstancedMesh(UNIT_BOX, steel, Math.ceil(half) * 2 + 4),
        sleepers: tram ? null : new THREE.InstancedMesh(UNIT_BOX, wood, n),
        ballast: new THREE.InstancedMesh(UNIT_BOX, tram ? mat('#a9a59c') : stone, Math.ceil(half / 2) + 4),
    };
    for (const im of Object.values(R.line)) if (im) { im.receiveShadow = true; im.frustumCulled = false; g.add(im); }

    R.moving = tram ? makeTram() : makeTrain(rw[6]);
    g.add(R.moving);

    if (!tram) {
        // Equipment on the right-hand side of each approach: the post with its lights and cross, and a half-barrier.
        R.lamps = [new THREE.MeshBasicMaterial({ color: '#3d0f0c' }), new THREE.MeshBasicMaterial({ color: '#3d0f0c' })];
        const along = new THREE.Vector2(Math.cos(ang), Math.sin(ang));
        for (const k of [1, -1]) {
            const road = new THREE.Vector2(along.y, -along.x).multiplyScalar(k);   // the direction the traffic drives
            const right = new THREE.Vector2(-road.y, road.x);                       // its right-hand side
            const px = x0 - road.x * 4.2 + right.x * 4.5, py = y0 - road.y * 4.2 + right.y * 4.5;
            g.add(crossingPost(px, py, Math.atan2(-road.y, -road.x), R.lamps));
            R.barriers.push(barrierArm(g, x0 - road.x * 3.4 + right.x * 4.3, y0 - road.y * 3.4 + right.y * 4.3, Math.atan2(-right.y, -right.x)));
        }
    }
}

/** Rails, sleepers and ballast follow the ground; across the road they sit in it. */
function layLine(R, rw) {
    const [tram, x0, y0, ang, half] = rw;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    const z = (x, y) => groundAt(x, y);
    // A point of the line, and a 2 m piece of it, in the world.
    const at = a => { const x = x0 + dx * a, y = y0 + dy * a, [X, Y] = toWorld(x, y); return [X, Y, z(x, y), angleToWorld(x, y, ang)]; };
    const piece = a => { const p = at(a), o = at(a + 2); return [p[0], p[1], o[0], o[1], p[2], o[2], Math.atan2(o[1] - p[1], o[0] - p[0])]; };
    const facing = h => q.setFromEuler(e.set(0, -h, 0));
    // Rails: 2 m pieces, each pitched along the slope.
    let k = 0;
    for (let a = -half; a < half && k + 2 <= R.line.rails.count; a += 2) {
        const [xa, ya, xb, yb, za, zb, ha] = piece(a), up = tram ? 0.16 : RAIL_UP, nx = -Math.sin(ha), ny = Math.cos(ha);
        e.set(0, -ha, Math.atan2(zb - za, 2), 'YZX');
        q.setFromEuler(e);
        for (const side of [-1, 1]) {
            p.set((xa + xb) / 2 + nx * GAUGE * side, (za + zb) / 2 + up, (ya + yb) / 2 + ny * GAUGE * side);
            R.line.rails.setMatrixAt(k++, m.compose(p, q, s.set(2.25, tram ? 0.04 : 0.14, tram ? 0.1 : 0.08)));
        }
    }
    R.line.rails.count = k;
    R.line.rails.instanceMatrix.needsUpdate = true;
    if (tram) {
        // A pale concrete strip, a little above the road, that the rails are set in.
        k = 0;
        for (let a = -half; a <= half && k < R.line.ballast.count; a += 2) {
            const [x, y, g, h] = at(a);
            R.line.ballast.setMatrixAt(k++, m.compose(p.set(x, g + 0.1, y), facing(h), s.set(2.3, 0.06, 2.3)));
        }
        R.line.ballast.count = k;
        R.line.ballast.instanceMatrix.needsUpdate = true;
        return;
    }
    k = 0;
    for (let a = -half; a <= half && k < R.line.sleepers.count; a += SPACING) {
        const [x, y, g, h] = at(a);
        if (Math.abs(a) < 4.6) continue;   // the road: rubber panels instead (the ballast pieces below)
        R.line.sleepers.setMatrixAt(k++, m.compose(p.set(x, g + 0.08, y), facing(h), s.set(0.24, 0.12, 2.5)));
    }
    R.line.sleepers.count = k;
    R.line.sleepers.instanceMatrix.needsUpdate = true;
    k = 0;
    for (let a = -half; a <= half && k < R.line.ballast.count; a += 2) {
        const [x, y, g, h] = at(a), road = Math.abs(a) < 4.6;
        R.line.ballast.setMatrixAt(k++, m.compose(p.set(x, g + (road ? 0.0 : 0.02), y), facing(h), s.set(2.3, road ? 0.06 : 0.14, road ? 2.2 : 3.2)));
    }
    R.line.ballast.count = k;
    R.line.ballast.instanceMatrix.needsUpdate = true;
}

/** Facing the traffic that comes (local +X towards it): the post, two red lights and the St Andrew's cross. */
function crossingPost(x, y, facing, lamps) {
    const g = new THREE.Group();
    const [X, Y] = toWorld(x, y);
    g.position.set(X, groundAt(x, y), Y);
    g.rotation.y = -angleToWorld(x, y, facing);
    const grey = mat('#9a9ea3'), white = mat('#f4f4f2'), red = mat('#c8202a'), black = mat('#1d1d1d');
    const box = (m, px, py, pz, sx, sy, sz, rx = 0) => {
        const b = new THREE.Mesh(UNIT_BOX, m);
        b.position.set(px, py, pz); b.scale.set(sx, sy, sz); b.rotation.x = rx; b.castShadow = true;
        g.add(b);
        return b;
    };
    box(grey, 0, 1.6, 0, 0.12, 3.2, 0.12);
    box(black, 0.08, 2.05, 0, 0.06, 0.34, 1.0);
    for (const [i, side] of [[0, -1], [1, 1]]) {
        const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), lamps[i]);
        lamp.position.set(0.115, 2.05, side * 0.33);
        lamp.rotation.y = Math.PI / 2;
        g.add(lamp);
        box(black, 0.14, 2.21, side * 0.33, 0.12, 0.03, 0.3);   // visor
    }
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
        box(red, 0.08, 2.75, 0, 0.03, 1.25, 0.2, r);
        box(white, 0.095, 2.75, 0, 0.03, 1.17, 0.12, r);
    }
    return g;
}

/** A red-and-white half-barrier; its lift turns about the pivot (rotation.z: 0 down). */
function barrierArm(g, x, y, toward) {
    const post = new THREE.Group();
    const [X, Y] = toWorld(x, y);
    post.position.set(X, groundAt(x, y), Y);
    post.rotation.y = -angleToWorld(x, y, toward);
    const housing = new THREE.Mesh(UNIT_BOX, mat('#d9d9d4'));
    housing.position.set(0, 0.5, 0); housing.scale.set(0.35, 1.0, 0.35);
    housing.castShadow = true;
    post.add(housing);
    const lift = new THREE.Group();
    lift.position.set(0, 0.95, 0);
    const red = mat('#c8202a'), white = mat('#f4f4f2');
    for (let i = 0; i < 7; i++) {
        const b = new THREE.Mesh(UNIT_BOX, i % 2 ? white : red);
        b.position.set(0.25 + i * 0.5 + 0.25, 0, 0); b.scale.set(0.5, 0.08, 0.06);
        b.castShadow = true;
        lift.add(b);
    }
    post.add(lift);
    g.add(post);
    return lift;
}

/** Boxes along local +X, the front at +length/2. */
function bodyBuilder(group) {
    let car = group, at = 0;
    const add = (color, x, y, z, sx, sy, sz) => {
        const b = new THREE.Mesh(UNIT_BOX, typeof color === 'string' ? mat(color) : color);
        b.position.set(x - at, y, z); b.scale.set(sx, sy, sz); b.castShadow = true;
        car.add(b);
        return b;
    };
    /** What is added next belongs to the car centred at x. */
    add.car = x => {
        at = x;
        car = group.children.find(c => c.userData.at === x);
        if (!car) { car = new THREE.Group(); car.userData.at = x; group.add(car); }
    };
    return add;
}

function makeTrain(length) {
    const g = new THREE.Group();
    const add = bodyBuilder(g);
    const glass = mat('#1f2a33'), orange = mat('#e8731a'), bogie = mat('#2a2a2a');
    const loco = 16, coach = 14.6, gap = 0.9;
    let front = length / 2;
    add.car(front - loco / 2);
    // Locomotive: grey with the orange band, a cab at each end.
    add('#d4d6d8', front - loco / 2, 2.15, 0, loco, 2.6, 3.0);
    add(orange, front - loco / 2, 1.35, 0, loco + 0.02, 0.45, 3.02);
    add(glass, front - 0.6, 2.75, 0, 1.25, 0.8, 2.6);
    add(glass, front - loco + 0.6, 2.75, 0, 1.25, 0.8, 2.6);
    add('#9da1a6', front - loco / 2, 3.55, 0, loco - 3, 0.2, 2.2);
    for (const s of [-1, 1]) add('#fff6c8', front + 0.01, 1.6, s * 1.05, 0.05, 0.22, 0.32);   // headlights
    for (const b of [front - 3, front - loco + 3]) add(bogie, b, 0.55, 0, 3.4, 0.7, 2.6);
    front -= loco + gap;
    for (let c = 0; c < 3 && front - coach > -length / 2 - 1; c++) {
        add.car(front - coach / 2);
        add('#c6c9ce', front - coach / 2, 2.15, 0, coach, 2.7, 2.9);
        add(glass, front - coach / 2, 2.55, 0, coach - 1.6, 0.75, 2.92);
        add(orange, front - coach / 2, 1.55, 0, coach + 0.02, 0.2, 2.92);
        add('#a3a7ac', front - coach / 2, 3.58, 0, coach - 0.6, 0.18, 2.4);
        for (const b of [front - 2.6, front - coach + 2.6]) add(bogie, b, 0.55, 0, 2.6, 0.7, 2.5);
        front -= coach + gap;
    }
    g.visible = false;
    return g;
}

function makeTram() {
    const g = new THREE.Group();
    const add = bodyBuilder(g);
    const glass = mat('#1b2630'), stripe = mat('#2b6fb5'), white = mat('#f2f3f1'), bogie = mat('#2a2a2a');
    // Three sections over 32 m, a rounded nose at each end, the pantograph on the roof.
    const parts = [[16 - 5.2, 10.4], [0, 10.0], [-16 + 5.2, 10.4]];
    for (const [cx, len] of parts) {
        add.car(cx);
        add(white, cx, 1.85, 0, len, 2.9, 2.65);
        add(glass, cx, 2.25, 0, len - 0.8, 1.1, 2.67);
        add(stripe, cx, 1.0, 0, len + 0.01, 0.32, 2.67);
        add(bogie, cx, 0.3, 0, len * 0.5, 0.5, 2.3);
        add('#c9cbce', cx, 3.4, 0, len * 0.7, 0.2, 1.6);
    }
    for (const s of [1, -1]) {
        add.car(s > 0 ? parts[0][0] : parts[2][0]);
        add(glass, s * 15.95, 2.2, 0, 0.12, 1.4, 2.3);
        for (const w of [-1, 1]) add('#fff6c8', s * 16.01, 0.95, w * 0.9, 0.05, 0.16, 0.3);
    }
    add.car(0);
    const pole = add('#3a3a3a', 0, 4.0, 0, 0.06, 1.1, 0.06);
    pole.rotation.z = 0.5;
    add('#3a3a3a', 0.28, 4.5, 0, 0.05, 0.05, 1.4);
    g.visible = false;
    return g;
}
