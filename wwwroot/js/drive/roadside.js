// What stands on and beside the open road (Simulation.Roadside.cs, City.Roadside.cs): speed bumps painted across the
// road, fixed speed cameras on their poles, and toll plazas with their islands, booths, canopy and barriers. The static
// part is built with each region; the barriers, the camera's flash and the gendarmerie's radar move with the frames.

import { THREE, S, Builder, addMesh, material, LAYER } from './core.js';
import { toWorld, angleToWorld } from './warp.js';
import { ZONE, TOLL, tollLaneLat, tollHalfAt, edgeZ } from './worlddata.js';
import { groundAt } from './terrain.js';

const BUMP_L = 3.6, BUMP_H = 0.09;   // City.BumpLength, City.BumpHeight
const Y = 0.02;                      // the asphalt above the road's height (terrain.js)

/** A point on an edge, as three.js coordinates [x, height, z]. */
const at = (e, s, l, up = 0) => [e.ax + e.dx * s + e.rx * l, edgeZ(e, s) + up, e.ay + e.dy * s + e.ry * l];
const yaw = e => -Math.atan2(e.dy, e.dx);

/** Flat strip along an edge between lateral offsets, just above the road (a painted line). */
function line(b, e, s0, s1, l0, l1, color) {
    if (s1 < s0) [s0, s1] = [s1, s0];
    const n = Math.max(1, Math.ceil((s1 - s0) / 4));
    for (let k = 0; k < n; k++) {
        const a = s0 + (s1 - s0) * k / n, c = s0 + (s1 - s0) * (k + 1) / n;
        b.quad(at(e, a, l0, 0.036), at(e, c, l0, 0.036), at(e, c, l1, 0.036), at(e, a, l1, 0.036), [0, 1, 0], color);
    }
}

/** A speed bump: a rounded hump right across the road, striped yellow and black. */
function bump(b, e) {
    const half = e.half, steps = 8, stripe = 0.6;
    for (let l = -half; l < half - 0.01; l += stripe) {
        const l1 = Math.min(half, l + stripe), col = Math.round((l + half) / stripe) % 2 ? '#1d1d1d' : '#e9b80c';
        for (let k = 0; k < steps; k++) {
            const x0 = -BUMP_L / 2 + BUMP_L * k / steps, x1 = -BUMP_L / 2 + BUMP_L * (k + 1) / steps;
            const h0 = BUMP_H * Math.cos(Math.PI * x0 / BUMP_L) ** 2, h1 = BUMP_H * Math.cos(Math.PI * x1 / BUMP_L) ** 2;
            const slope = (h1 - h0) / (x1 - x0), nl = Math.hypot(1, slope);
            const nrm = [-e.dx * slope / nl, 1 / nl, -e.dy * slope / nl];
            b.quad(at(e, e.bump + x0, l, Y + h0 + 0.004), at(e, e.bump + x1, l, Y + h1 + 0.004), at(e, e.bump + x1, l1, Y + h1 + 0.004), at(e, e.bump + x0, l1, Y + h0 + 0.004), nrm, col);
        }
    }
}

/** A fixed speed camera: a grey cabinet on a pole at the roadside, its lens towards the traffic it watches. */
function camera(metal, e) {
    const fromA = e.camFrom === e.A, sgn = fromA ? 1 : -1;
    const l = sgn * (e.half + (e.zone === ZONE.motorway ? 2.6 : 1.6));
    const [x, z, y] = at(e, e.cam, l), ry = yaw(e) + (fromA ? Math.PI : 0);
    metal.box(x, z + 1.6, y, 0.16, 3.2, 0.16, '#8c9197');
    metal.box(x, z + 3.45, y, 0.7, 0.6, 0.55, '#d9dcdf', ry);
    // The lens and the flash, on the face towards the oncoming cars.
    const fx = -e.dx * sgn * 0.36, fy = -e.dy * sgn * 0.36;
    metal.box(x + fx, z + 3.5, y + fy, 0.06, 0.32, 0.42, '#1b1f24', ry);
    metal.box(x + fx * 1.02, z + 3.25, y + fy * 1.02, 0.05, 0.1, 0.3, '#f4f4f4', ry);
    metal.box(x, z + 0.05, y, 0.5, 0.1, 0.5, '#9aa0a6');
}

/** A toll plaza: islands with their booths between the lanes, the canopy over all of it, the posts of the barriers and the lines. */
function plaza(stone, metal, paint, e) {
    const ry = yaw(e), white = '#f4f4f0';
    const roofZ = edgeZ(e, e.toll) + 5.6;
    for (const dir of [1, -1]) {
        for (let k = 0; k < TOLL.lanes; k++) {
            const inner = tollLaneLat(k) - TOLL.laneW / 2, mid = dir * (inner - TOLL.islandW / 2);
            // The island: a raised kerb with striped noses.
            const [ix, iz, iy] = at(e, e.toll, mid);
            stone.box(ix, iz + 0.12, iy, TOLL.islandHalf * 2, 0.24, TOLL.islandW, '#d6d2c8', ry);
            for (const end of [-1, 1]) {
                const [nx, nz, ny] = at(e, e.toll + end * (TOLL.islandHalf - 0.5), mid);
                stone.box(nx, nz + 0.26, ny, 1.0, 0.05, TOLL.islandW + 0.02, '#e9b80c', ry);
                metal.box(nx, nz + 0.75, ny, 0.25, 1.0, 0.25, end === -dir ? '#e9b80c' : '#d6d2c8');
            }
            // The booth, its window on the driver's side.
            const [bx, bz, by] = at(e, e.toll - dir * 1.2, mid);
            metal.box(bx, bz + 1.45, by, 3.2, 2.4, 1.2, '#f2f2f2', ry);
            metal.box(bx, bz + 1.6, by, 1.8, 0.8, 1.24, '#34424f', ry);
            metal.box(bx, bz + 2.8, by, 3.3, 0.3, 1.3, '#1f5fbf', ry);
            // Columns up to the canopy.
            for (const end of [-1, 1]) {
                const [cx, cz, cy] = at(e, e.toll + end * 5, mid);
                metal.box(cx, (cz + roofZ) / 2, cy, 0.35, roofZ - cz, 0.35, '#b9bec4');
            }
            // The barrier's post, where the arm is hinged (the arm itself moves: updateRoadside).
            const [px, pz, py] = at(e, e.toll + dir * TOLL.barrier, dir * (inner - 0.25));
            metal.box(px, pz + 0.6, py, 0.4, 1.2, 0.4, '#e9b80c');
            // Above the lane: a green arrow for paying at the booth, the orange Jawaz panel over the badge lane.
            const [sx, , sy] = at(e, e.toll - dir * 5.3, dir * tollLaneLat(k));
            metal.box(sx, roofZ - 0.9, sy, 0.12, 0.8, 0.8, k === 0 ? '#f08a00' : '#1faa3a', ry);
            // Lines from the island noses: the lanes are fixed well before the booths, and for a while after.
            line(paint, e, e.toll - dir * (TOLL.islandHalf + 16), e.toll - dir * TOLL.islandHalf, mid - 0.08, mid + 0.08, white);
            line(paint, e, e.toll + dir * TOLL.islandHalf, e.toll + dir * (TOLL.islandHalf + 8), mid - 0.08, mid + 0.08, white);
        }
        // The edge line follows the widened carriageway.
        const edge = s => dir * (tollHalfAt(e, s) - 0.35);
        for (let s = e.toll - TOLL.taper; s < e.toll + TOLL.taper; s += 3) {
            const [a, c] = [s, Math.min(s + 3, e.toll + TOLL.taper)];
            paint.quad(at(e, a, edge(a) - 0.1, 0.036), at(e, c, edge(c) - 0.1, 0.036), at(e, c, edge(c) + 0.1, 0.036), at(e, a, edge(a) + 0.1, 0.036), [0, 1, 0], white);
        }
    }
    // The canopy over every lane, with blue edges.
    const [rx, , ry2] = at(e, e.toll, 0);
    metal.box(rx, roofZ + 0.3, ry2, 11, 0.6, TOLL.half * 2 + 1, '#eceff1', ry);
    for (const end of [-1, 1]) {
        const [fx, , fy] = at(e, e.toll + end * 5.4, 0);
        metal.box(fx, roofZ + 0.25, fy, 0.3, 1.0, TOLL.half * 2 + 1.2, '#1f5fbf', ry);
    }
}

export function buildRoadside(R) {
    const stone = new Builder(), metal = new Builder(), paint = new Builder();
    for (const e of R.edges) {
        if (e.bump >= 0) bump(stone, e);
        if (e.cam >= 0) camera(metal, e);
        if (e.toll >= 0) plaza(stone, metal, paint, e);
    }
    if (stone.count) addMesh(stone.build(), material('stone', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })), { cast: true, receive: true });
    if (metal.count) addMesh(metal.build(), material('metal', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.55 })), { cast: true, receive: true });
    if (paint.count) addMesh(paint.build(), material('roadPaint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), { receive: true, layer: LAYER.paint });
}

// ---------------------------------------------------------------- what moves

const R = { arms: [], flash: null, radar: null };

/** A barrier arm, hinged at its foot: red and white, as long as the lane is wide. */
function makeArm() {
    const g = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: '#d0322b', roughness: 0.5 }), white = new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 0.5 });
    const n = 6, len = TOLL.laneW - 0.2;
    for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, len / n), k % 2 ? white : red);
        m.position.z = len * (k + 0.5) / n;
        m.castShadow = true;
        g.add(m);
    }
    S.scene.add(g);
    return g;
}

function makeRadar() {
    const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: '#2a2e33', roughness: 0.6 });
    for (let k = 0; k < 3; k++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3), dark);
        const a = k * Math.PI * 2 / 3;
        leg.position.set(Math.cos(a) * 0.22, 0.6, Math.sin(a) * 0.22);
        leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
        g.add(leg);
    }
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.25, 0.4), new THREE.MeshStandardMaterial({ color: '#e8e8e8', roughness: 0.4 }));
    box.position.y = 1.32; box.castShadow = true;
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.16), dark);
    lens.position.set(0.17, 1.32, 0);
    g.add(box, lens);
    S.scene.add(g);
    return g;
}

/** Each frame: rs = [flash age, x, y, radar on, x, y, angle, barrier count, then x, y, angle, length, open (-1 broken) each] (Simulation.RoadsideFrame). */
export function updateRoadside(rs, t) {
    if (!rs || rs.length < 8) return;
    // A new drive has a new scene: start again.
    const stale = o => o && o.parent !== S.scene;
    if (stale(R.flash) || stale(R.radar) || stale(R.arms[0])) { R.arms = []; R.flash = null; R.radar = null; }

    // The barriers near the learner.
    const n = rs[7];
    for (let k = 0; k < n; k++) {
        const i = 8 + k * 5, x = rs[i], y = rs[i + 1], a = rs[i + 2], open = rs[i + 4];
        const arm = R.arms[k] ?? (R.arms[k] = makeArm());
        // Hinged on the island, on the left of the lane: the arm lies across to the right.
        const lx = x + Math.sin(a) * (TOLL.laneW / 2 - 0.1), ly = y - Math.cos(a) * (TOLL.laneW / 2 - 0.1);
        const [X, Yw] = toWorld(lx, ly), wa = angleToWorld(lx, ly, a);
        arm.visible = open >= 0;
        arm.position.set(X, groundAt(lx, ly) + 1.0, Yw);
        arm.rotation.set(-open * 1.45, -wa, 0, 'YXZ');
    }
    for (let k = n; k < R.arms.length; k++) R.arms[k].visible = false;

    // The camera's flash: a burst of white for an instant.
    if (!R.flash) {
        R.flash = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
        S.scene.add(R.flash);
    }
    const age = rs[0], on = age >= 0 && age < 0.25;
    R.flash.visible = on;
    if (on) {
        const [fx, fy] = toWorld(rs[1], rs[2]);
        R.flash.position.set(fx, groundAt(rs[1], rs[2]) + 3.3, fy);
        R.flash.material.opacity = 1 - age / 0.25;
        R.flash.scale.setScalar(1 + age * 8);
    }

    // The gendarmerie's radar on its tripod.
    if (rs[3] === 1) {
        R.radar ??= makeRadar();
        const [rx, ry] = toWorld(rs[4], rs[5]);
        R.radar.visible = true;
        R.radar.position.set(rx, groundAt(rs[4], rs[5]), ry);
        R.radar.rotation.y = -angleToWorld(rs[4], rs[5], rs[6] + Math.PI);
    } else if (R.radar) R.radar.visible = false;
}
