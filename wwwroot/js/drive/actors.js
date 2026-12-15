// Moving things: AI vehicles, the player's car and pedestrians. Each is tracked by its simulation id,
// so wheels keep spinning and walkers keep their stride from frame to frame. Wheels and limbs of
// everything share three instanced meshes.

import { THREE, S, UNIT_BOX, hash, canvasTexture } from './core.js';
import { materials, vehicleParts, wheelGeometry, pedestrianBody, lampMaterial, LEG_GEO, ARM_GEO } from './models.js';

const MAX_WHEELS = 900, MAX_PEDS = 260;
const partsCache = new Map();
const tmpM = new THREE.Matrix4(), tmpL = new THREE.Matrix4(), tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpC = new THREE.Color();
const Z = new THREE.Vector3(0, 0, 1), Yax = new THREE.Vector3(0, 1, 0);

export function initActors() {
    const M = materials();
    const wheels = new THREE.InstancedMesh(wheelGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }), MAX_WHEELS);
    const legs = new THREE.InstancedMesh(LEG_GEO, new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }), MAX_PEDS * 2);
    const arms = new THREE.InstancedMesh(ARM_GEO, new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX_PEDS * 2);
    for (const im of [wheels, legs, arms]) {
        im.castShadow = true; im.frustumCulled = false; im.count = 0;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        S.scene.add(im);
    }
    // Instance colours (legs: trousers or robe hem, arms: sleeves).
    legs.setColorAt(0, tmpC.set('#333')); arms.setColorAt(0, tmpC);
    S.actors = { M, wheels, legs, arms, vehicles: new Map(), peds: new Map(), wheelN: 0, limbN: 0 };
}

// ---------------------------------------------------------------- vehicles

function variantKey(kind, id, model) {
    switch (kind) {
        case 0: return model;
        case 1: case 4: case 7: return id % 12;
        case 6: return id % 20;
        default: return 0;
    }
}

function getParts(kind, color, L, W, id, model) {
    const key = `${kind}|${color}|${L}|${W}|${variantKey(kind, id, model)}`;
    let p = partsCache.get(key);
    if (!p) { p = vehicleParts(kind, color, L, W, id, model); partsCache.set(key, p); }
    return p;
}

/**
 * A vehicle is four meshes at most (paint, glass, trim, lamps) inside a body that leans on its springs,
 * inside a group placed on the road. Wheels live in the shared instanced mesh.
 */
export function makeVehicle(kind, color, L, W, id = 0, isPlayer = false, model = 0) {
    let { M } = S.actors;
    const P = getParts(isPlayer ? -1 : kind, color, L, W, id, model);
    // The player's own body gets private materials so its cabin can be clipped away in first person.
    if (isPlayer) M = { ...M, paint: M.paint.clone(), trim: M.trim.clone() };
    const group = new THREE.Group();
    const body = new THREE.Group();
    body.matrixAutoUpdate = false;
    group.add(body);
    const add = (geo, mat, cast = true) => {
        if (!geo) return null;
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = cast; m.receiveShadow = cast;
        body.add(m);
        return m;
    };
    add(P.geos.paint, M.paint);
    add(P.geos.glass, M.glass, false);
    add(P.geos.trim, M.trim);
    const lamp = add(P.geos.lamp, lampMaterial(false, false, false, false, false), false);
    const roof = add(P.geos.roof, M.paint);
    const v = {
        group, body, kind, color, model, L, W, roof, lamp, roofSign: null, paintMat: M.paint, wheels: P.wheels, spin: 0, seen: 0,
        // body motion on the springs: pitch and roll (rad) and their rates
        bp: 0, bpv: 0, br: 0, brv: 0, lastSpeed: undefined
    };
    if (isPlayer) {
        const signTex = canvasTexture(512, 160, (g, w, h) => {
            g.fillStyle = '#1f5fbf'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#fff'; g.font = 'bold 74px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText('AUTO-ÉCOLE', w / 2, h / 2 + 4);
        });
        const plain = new THREE.MeshStandardMaterial({ color: '#1f5fbf' });
        const face = new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.25 });
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 1.0), [face, face, plain, plain, plain, plain]);
        sign.position.set(-L * 0.07, 1.62, 0);
        sign.castShadow = true;
        body.add(sign);
        v.roofSign = sign;
        v.cabinMats = [M.paint, M.trim];
        // Car-local cabin box: everything of the body inside it is hidden from the driver's seat.
        // Normals point out of the box; a fragment is clipped only when it is inside all five.
        v.cabinLocal = [
            new THREE.Plane(new THREE.Vector3(1, 0, 0), -1.0),            // x < 1.0 (windscreen base)
            new THREE.Plane(new THREE.Vector3(-1, 0, 0), -1.5),           // x > -1.5
            new THREE.Plane(new THREE.Vector3(0, 0, 1), -(W / 2 - 0.07)),  // z < W/2 - 0.07
            new THREE.Plane(new THREE.Vector3(0, 0, -1), -(W / 2 - 0.07)), // z > -(W/2 - 0.07)
            new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.5)             // y > 0.5
        ];
        v.cabinWorld = v.cabinLocal.map(p => p.clone());
    }
    S.scene.add(group);
    return v;
}

export function setLamps(v, flags, t) {
    if (!v.lamp) return;
    const blink = Math.floor(t * 2.5) % 2 === 0;
    const braking = (flags & 4) !== 0;
    const hazard = (flags & 2) !== 0;
    const left = ((flags & 8) !== 0 || hazard) && blink, right = ((flags & 16) !== 0 || hazard) && blink;
    const siren = (flags & 1) !== 0, phase = Math.floor(t * 6) % 2 === 0;
    v.lamp.material = lampMaterial(braking, left, right, siren && phase, siren && !phase, (flags & 32) !== 0);
}

const tmpE = new THREE.Euler();
/**
 * Places a vehicle and writes its wheels into the shared instanced mesh. accel and latAcc (m/s²) make the
 * body pitch under braking and lean out of bends on its springs (lean = false keeps it level).
 */
export function poseVehicle(v, x, y, ang, speed, dt, steer = 0, z = 0, pitch = 0, accel = 0, latAcc = 0, lean = true) {
    // Smooth the slope a little: the simulation's grade steps where a ramp meets a level junction.
    v.pitch = v.pitch === undefined ? pitch : v.pitch + (pitch - v.pitch) * Math.min(1, dt * 6);
    v.group.position.set(x, z, y);
    v.group.rotation.set(0, -ang, v.pitch, 'YZX');
    v.group.updateMatrix();
    v.group.matrixAutoUpdate = false;
    // Springs: a damped oscillator towards the lean the accelerations call for (about 1.5° per 5 m/s²).
    if (lean && dt > 0) {
        const heavy = v.L > 6 ? 1.6 : 1;
        const tp = MathClamp(accel * 0.0055 * heavy, -0.05, 0.05), tr = MathClamp(-latAcc * 0.0065 * heavy, -0.06, 0.06);
        const w = 9 / Math.sqrt(heavy), zeta = 0.5, h = Math.min(dt, 0.05);
        v.bpv += ((tp - v.bp) * w * w - 2 * zeta * w * v.bpv) * h; v.bp += v.bpv * h;
        v.brv += ((tr - v.br) * w * w - 2 * zeta * w * v.brv) * h; v.br += v.brv * h;
    } else { v.bp = v.br = v.bpv = v.brv = 0; }
    // Pivot about a point near the axles' height so the body dips rather than swings.
    tmpE.set(v.br, 0, v.bp, 'XYZ');
    v.body.matrix.makeRotationFromEuler(tmpE).setPosition(0, 0.35 * (1 - Math.cos(v.br)) , 0);
    v.body.matrixWorldNeedsUpdate = true;
    const A = S.actors;
    for (const w of v.wheels) {
        if (A.wheelN >= MAX_WHEELS) break;
        tmpQ.setFromAxisAngle(Yax, w.front ? -steer : 0);
        tmpL.compose(tmpV.set(w.x, w.r, w.z), tmpQ, tmpS.set(1, 1, 1));
        tmpM.makeRotationZ(-v.spin * (0.33 / w.r)).scale(tmpS.set(w.r, w.r, w.w));
        tmpL.multiply(tmpM);
        A.wheels.setMatrixAt(A.wheelN++, tmpL.premultiply(v.group.matrix));
    }
    v.spin += speed * dt / 0.33;
}
const MathClamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x;

/** Hides the inside of the player's body (call after poseVehicle). */
export function clipCabin(v, on) {
    if (!v.cabinMats) return;
    if (on) v.cabinLocal.forEach((p, k) => v.cabinWorld[k].copy(p).applyMatrix4(v.group.matrix));
    const planes = on ? v.cabinWorld : null;
    for (const m of v.cabinMats) {
        if (m.clippingPlanes !== planes) { m.clippingPlanes = planes; m.clipIntersection = true; m.needsUpdate = true; }
    }
}

function removeVehicle(v) {
    S.scene.remove(v.group);
    // Dented bodies own cloned geometries (see damage.js).
    if (v.dentClones) for (const m of v.body.children) if (m.userData.orig) m.geometry.dispose();
}

/** Vehicles in the frame: stride 15 (x, y, angle, kind, color, len, wid, flags, id, speed, z, pitch, accel, lateral accel, model). */
export const VEH_STRIDE = 15, PED_STRIDE = 10;
export function updateVehicles(arr, t, dt, frameNo) {
    const map = S.actors.vehicles;
    for (let i = 0; i < arr.length; i += VEH_STRIDE) {
        const x = arr[i], y = arr[i + 1], ang = arr[i + 2], kind = arr[i + 3], color = arr[i + 4];
        const len = arr[i + 5], wid = arr[i + 6], flags = arr[i + 7], id = arr[i + 8], speed = arr[i + 9], model = arr[i + 14] ?? 0;
        let v = map.get(id);
        if (v && (v.kind !== kind || v.color !== color || v.L !== len || v.model !== model)) { removeVehicle(v); v = null; }
        if (!v) { v = makeVehicle(kind, color, len, wid, id, false, model); map.set(id, v); }
        v.seen = frameNo;
        v.speed = speed; v.x = x; v.y = y; v.flags = flags;
        // Wheels turn with the path's curvature (yaw rate = speed / wheelbase * tan(steer)).
        const lat = arr[i + 13] ?? 0, wb = Math.max(1.2, len * 0.6);
        const steer = speed > 0.5 ? Math.atan(lat / (speed * speed) * wb) : (v.steer ?? 0);
        v.steer = v.steer === undefined ? steer : v.steer + (steer - v.steer) * Math.min(1, dt * 8);
        poseVehicle(v, x, y, ang, speed, dt, v.steer, arr[i + 10] ?? 0, arr[i + 11] ?? 0, arr[i + 12] ?? 0, lat,
            (x - S.camera.position.x) ** 2 + (y - S.camera.position.z) ** 2 < 90 * 90);
        setLamps(v, flags, t);
    }
    for (const [id, v] of map) if (v.seen !== frameNo) { removeVehicle(v); map.delete(id); }
}

// ---------------------------------------------------------------- pedestrians

function makePed(outfit, id, child) {
    const body = pedestrianBody(outfit, id, child);
    const mesh = new THREE.Mesh(body.geo, S.actors.M.cloth);
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    S.scene.add(mesh);
    return {
        mesh, outfit, child, phase: hash(id, 9) * 6.28, seen: 0, animal: !!body.animal,
        leg: new THREE.Color(body.legColor), arm: new THREE.Color(body.armColor)
    };
}

/** Pedestrians (and sheep, outfit 6): stride 10 (x, y, color, child, angle, moving, id, outfit, pace, z). */
export function updatePeds(arr, dt, frameNo) {
    const A = S.actors, map = A.peds;
    let n = 0;
    for (let i = 0; i < arr.length; i += PED_STRIDE) {
        const x = arr[i], y = arr[i + 1], child = arr[i + 3] === 1, ang = arr[i + 4], moving = arr[i + 5] === 1;
        const id = arr[i + 6], outfit = arr[i + 7], pace = arr[i + 8] || 1.35, z = arr[i + 9] ?? 0;
        let p = map.get(id);
        if (p && (p.outfit !== outfit || p.child !== child)) { S.scene.remove(p.mesh); p = null; }
        if (!p) { p = makePed(outfit, id, child); map.set(id, p); }
        p.seen = frameNo;
        if (p.animal) {
            // Sheep trot with a little bob and sway; their legs are part of the body.
            if (moving) p.phase += dt * pace * 9;
            const bob = moving ? Math.abs(Math.sin(p.phase)) * 0.05 : 0;
            tmpQ.setFromAxisAngle(Yax, -ang);
            p.mesh.matrix.compose(tmpV.set(x, z + bob, y), tmpQ, tmpS.set(1, 1, 1));
            continue;
        }
        const sc = child ? 0.62 : 1;
        // Stride length about 0.75 m (scaled), two steps per cycle.
        if (moving) p.phase += dt * pace / (0.75 * sc) * Math.PI;
        else p.phase += (Math.round(p.phase / Math.PI) * Math.PI - p.phase) * Math.min(1, dt * 8);
        const swing = Math.sin(p.phase) * (moving ? Math.min(0.55, 0.32 + pace * 0.12) : 0.05 * Math.sin(p.phase));
        const bob = moving ? Math.abs(Math.cos(p.phase)) * 0.035 * sc : 0;
        p.mesh.matrix.compose(tmpV.set(x, z + bob, y), tmpQ.setFromAxisAngle(Yax, -ang), tmpS.set(sc, sc, sc));
        if (n + 2 > MAX_PEDS * 2) continue;
        for (const s of [-1, 1]) {
            // Legs from the hips, arms from the shoulders, opposite phase.
            tmpL.compose(tmpV.set(0, 0.86, s * 0.1), tmpQ.setFromAxisAngle(Z, s * swing), tmpS.set(1, 1, 1));
            A.legs.setMatrixAt(n, tmpL.premultiply(p.mesh.matrix));
            A.legs.setColorAt(n, p.leg);
            tmpL.compose(tmpV.set(0, 1.45, s * 0.235), tmpQ.setFromAxisAngle(Z, -s * swing * 0.8), tmpS.set(1, 1, 1));
            A.arms.setMatrixAt(n, tmpL.premultiply(p.mesh.matrix));
            A.arms.setColorAt(n, p.arm);
            n++;
        }
    }
    for (const [id, p] of map) if (p.seen !== frameNo) { S.scene.remove(p.mesh); map.delete(id); }
    A.legs.count = A.arms.count = n;
    for (const im of [A.legs, A.arms]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
}

export function beginFrame() { S.actors.wheelN = 0; }
export function endFrame() {
    const w = S.actors.wheels;
    w.count = S.actors.wheelN;
    w.instanceMatrix.needsUpdate = true;
}
