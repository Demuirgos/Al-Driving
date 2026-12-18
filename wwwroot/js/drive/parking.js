// Car parks inside town blocks (asphalt, painted bays, a low wall with a gate, a "P" sign, lamps)
// and the green frame of the space the examiner asks the learner to park in.

import { THREE, S, Builder, addMesh, material, cachedTexture, canvasTexture, LAYER, PALETTE } from './core.js';
import { groundAt, groundBelow } from './terrain.js';
import { lampHeadMaterial, lightPoolMaterial, addPool, noteLamp } from './streets.js';

const BAY_W = 2.6, BAY_L = 5.0, GATE_HALF = 3.4, WALL = 0.3;

/** Region lots: [ox, oy, ux, uy, vx, vy, LU, LV, gateU, sidewalk, then x, y, angle per bay]. */
function readLot(a) {
    const lot = { ox: a[0], oy: a[1], ux: a[2], uy: a[3], vx: a[4], vy: a[5], LU: a[6], LV: a[7], gate: a[8], sw: a[9], bays: [] };
    for (let i = 10; i + 2 < a.length; i += 3) lot.bays.push([a[i], a[i + 1], a[i + 2]]);
    lot.at = (u, v) => [lot.ox + lot.ux * u + lot.vx * v, lot.oy + lot.uy * u + lot.vy * v];
    return lot;
}

/** Flat quad from lot coordinates (u0..u1, v0..v1), laid on the ground. */
function lotQuad(b, lot, u0, v0, u1, v1, color, lift = 0.04) {
    const from = b.mark();
    const p = [lot.at(u0, v0), lot.at(u1, v0), lot.at(u1, v1), lot.at(u0, v1)];
    b.quad(...p.map(q => [q[0], 0, q[1]]), [0, 1, 0], color, p.map(q => [q[0] / 8, q[1] / 8]));
    b.drape(from, (x, z) => groundAt(x, z) + lift);
}

/** A painted strip between two world points, laid on the ground. */
function paintLine(b, x0, z0, x1, z1, w) {
    const from = b.mark();
    b.line(x0, z0, x1, z1, w, 0, PALETTE.paint);
    b.drape(from, (x, z) => groundAt(x, z) + 0.05);
}

const asphalt = () => material('lot-asphalt', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
const paint = () => material('lot-paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
const walls = () => material('lot-wall', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));

function signMaterial() {
    return material('lot-sign', () => {
        const tex = cachedTexture('lot-sign', 128, 128, (g, w, h) => {
            g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#1f5fbf'; g.fillRect(6, 6, w - 12, h - 12);
            g.fillStyle = '#ffffff'; g.font = 'bold 96px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('P', w / 2, h / 2 + 6);
        });
        return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.2 });
    });
}

/** Every car park of a region (full detail). */
export function buildLots(R) {
    if (!R.lots?.length) return;
    const ground = new Builder(), lines = new Builder(), wall = new Builder(), heads = new Builder(), pools = new Builder(), poles = new Builder();
    const sign = new Builder();
    for (const raw of R.lots) {
        const lot = readLot(raw);
        const { LU, LV, gate, sw } = lot;
        // Asphalt over the block and the driveway across the pavement.
        lotQuad(ground, lot, 0, 0, LU, LV, '#55565a');
        lotQuad(ground, lot, gate - GATE_HALF, -sw - 0.4, gate + GATE_HALF, 0.2, '#5d5e62', 0.07);
        // Bays: side lines and the end line (the car's nose end).
        for (const [x, y, a] of lot.bays) {
            const fx = Math.cos(a), fy = Math.sin(a), rx = -fy, ry = fx;
            for (const s of [-1, 1]) {
                const cx = x + rx * s * BAY_W / 2, cy = y + ry * s * BAY_W / 2;
                paintLine(lines, cx - fx * BAY_L / 2, cy - fy * BAY_L / 2, cx + fx * BAY_L / 2, cy + fy * BAY_L / 2, 0.12);
            }
            const ex = x + fx * BAY_L / 2, ey = y + fy * BAY_L / 2;
            paintLine(lines, ex - rx * BAY_W / 2, ey - ry * BAY_W / 2, ex + rx * BAY_W / 2, ey + ry * BAY_W / 2, 0.12);
        }
        // Low whitewashed wall round the lot, open at the gate.
        const seg = (u0, v0, u1, v1) => {
            const [x0, z0] = lot.at(u0, v0), [x1, z1] = lot.at(u1, v1);
            const L = Math.hypot(x1 - x0, z1 - z0);
            if (L < 0.2) return;
            const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, gy = Math.min(groundAt(x0, z0), groundAt(x1, z1), groundAt(mx, mz));
            const ang = -Math.atan2(z1 - z0, x1 - x0);
            wall.box(mx, gy + 0.45, mz, L, 1.1, WALL, '#ece4d4', ang);
            wall.box(mx, gy + 1.03, mz, L, 0.08, WALL + 0.08, '#c9b79a', ang);
        };
        const h = WALL / 2;
        seg(0, h, gate - GATE_HALF, h); seg(gate + GATE_HALF, h, LU, h);
        seg(0, LV - h, LU, LV - h);
        seg(h, 0, h, LV); seg(LU - h, 0, LU - h, LV);
        // "P" sign by the gate, facing the street.
        const [sx, sz] = lot.at(gate + GATE_HALF + 0.8, -0.6), sgy = groundAt(sx, sz);
        poles.box(sx, sgy + 1.25, sz, 0.08, 2.5, 0.08, '#4a4f55');
        const face = Math.atan2(-lot.vy, -lot.vx);
        sign.add(new THREE.PlaneGeometry(0.8, 0.8), new THREE.Matrix4().compose(new THREE.Vector3(sx - lot.vx * 0.06, sgy + 2.6, sz - lot.vy * 0.06),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -face + Math.PI / 2), new THREE.Vector3(1, 1, 1)), '#ffffff', null);
        // Lamps in the corners, set in from the wall.
        for (const [u, v] of [[2, LV * 0.33], [LU - 2, LV * 0.33], [2, LV * 0.8], [LU - 2, LV * 0.8]]) {
            const [x, z] = lot.at(u, v), gy = groundAt(x, z);
            const [ix, iz] = [lot.ux * (u < LU / 2 ? 1 : -1), lot.uy * (u < LU / 2 ? 1 : -1)];
            poles.box(x, gy + 3, z, 0.12, 6, 0.12, '#3b3f45');
            heads.box(x + ix * 0.5, gy + 5.95, z + iz * 0.5, 0.6, 0.14, 0.3, '#f4efe0', -Math.atan2(iz, ix));
            addPool(pools, x + ix * 3, z + iz * 3, 8);
            noteLamp(x + ix * 0.6, gy + 5.6, z + iz * 0.6);
        }
    }
    if (ground.count) addMesh(ground.build(), asphalt(), { receive: true, layer: LAYER.road });
    if (lines.count) addMesh(lines.build(), paint(), { receive: true, layer: LAYER.paint });
    if (wall.count) addMesh(wall.build(), walls(), { cast: true, receive: true });
    if (poles.count) addMesh(poles.build(), material('lamps', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 })), { cast: true });
    if (heads.count) addMesh(heads.build(), lampHeadMaterial());
    if (pools.count) addMesh(pools.build(), lightPoolMaterial(), { layer: LAYER.text });
    if (sign.count) addMesh(sign.build(), signMaterial());
}

/** Distant car parks: just the asphalt. */
export function buildLotsLod(R, b) {
    for (const raw of R.lots ?? []) {
        const lot = readLot(raw);
        const [cx, cz] = lot.at(lot.LU / 2, lot.LV / 2), y = groundAt(cx, cz) + 0.08;
        const p = [lot.at(0, 0), lot.at(lot.LU, 0), lot.at(lot.LU, lot.LV), lot.at(0, lot.LV)];
        b.quad(...p.map(q => [q[0], y, q[1]]), [0, 1, 0], '#55565a');
    }
}

// ---------------------------------------------------------------- the space to park in

let target = null;

export function initParkingTarget() {
    const tex = canvasTexture(256, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = 'rgba(46,230,122,0.22)'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(46,230,122,1)'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
        // An arrow showing which way the car should face.
        g.fillStyle = 'rgba(255,255,255,0.75)';
        g.beginPath(); g.moveTo(w * 0.72, h / 2); g.lineTo(w * 0.56, h * 0.3); g.lineTo(w * 0.56, h * 0.7); g.closePath(); g.fill();
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -20 }));
    mesh.renderOrder = 3;
    mesh.visible = false;
    S.scene.add(mesh);
    target = mesh;
}

/** f.pk: [kind (1 bay, 2 kerb), x, y, angle, length, width], empty until the last leg of the route. */
export function updateParkingTarget(pk, t) {
    if (!target) return;
    const on = pk && pk.length >= 6 && pk[0] > 0;
    target.visible = !!on;
    if (S.dest) { S.dest.beam.visible = !on; S.dest.ring.visible = !on; }
    if (!on) return;
    const [, x, y, a, L, W] = pk;
    target.position.set(x, groundBelow(x, y) + 0.09, y);
    target.rotation.set(0, -a, 0);
    target.scale.set(L, 1, W);
    target.material.opacity = 0.75 + 0.25 * Math.sin(t * 3);
}

export function resetParkingTarget() { target = null; }
