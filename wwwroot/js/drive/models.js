// Vehicle models as the scene uses them: materials, the factory that merges each vehicle into a handful of
// meshes, lamps and wheels. The shapes themselves are in cars.js, bikes.js and people.js.

import { THREE, Builder, UNIT_BOX, CAR_COLORS, TAXI_COLORS, NIGHT } from './core.js';
import { I, Parts, at } from './hull.js';
import { addCar, addPickup, addVan, addTruck, addBus } from './cars.js';
import { addCar, addSupercar, addPickup, addVan, addTruck, addBus } from './cars.js';
import { addScooter, addMotorcycle, addTractor, addCart, addBicycle } from './bikes.js';

export { loft } from './hull.js';
export { carGeom, addDistantCar } from './cars.js';
export { pedestrianBody, makeSheepPose, poseSheep, SHEEP_STRIDE, isOfficer, wearsVest, POSE, THIGH_GEO, SHIN_GEO, FOOT_GEO, UPPER_GEO, FORE_GEO, HAND_GEO } from './people.js';

// ---------------------------------------------------------------- materials

const M = {};
export function materials() {
    if (M.paint) return M;
    M.paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.12 });
    M.glass = new THREE.MeshPhysicalMaterial({ color: '#1f2931', roughness: 0.06, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.6, specularIntensity: 1 });
    M.trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
    M.cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    M.brakeOff = new THREE.MeshStandardMaterial({ color: '#5e1010', roughness: 0.35 });
    M.brakeOn = new THREE.MeshStandardMaterial({ color: '#ff3030', emissive: '#ff1a1a', emissiveIntensity: 2.6 });
    M.indOff = new THREE.MeshStandardMaterial({ color: '#7a5214', roughness: 0.35 });
    M.indOn = new THREE.MeshStandardMaterial({ color: '#ffb000', emissive: '#ffa000', emissiveIntensity: 3.2 });
    M.sirenRed = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1010', emissiveIntensity: 4 });
    M.sirenBlue = new THREE.MeshStandardMaterial({ color: '#2f6bff', emissive: '#1f5bff', emissiveIntensity: 4 });
    M.sirenOff = new THREE.MeshStandardMaterial({ color: '#552222' });
    M.lit = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.4 });
    return M;
}

/**
 * The learner's vehicles beyond the cars, by model number (CarModel in Entities.cs). sign: the driving-school
 * sign on the roof (x, y). cab: the first-person cabin, a car interior of size L x W moved to (x, y), with the
 * driver at z = seat; wall: a bulkhead behind the seats, so there is no interior mirror. bars: the rider's view.
 * kind: the closest traffic vehicle, for the 2D map. pitch: firings per turn of the engine, against a car's two.
 */
export const PLAYER_VEHICLES = {
    4: { kind: 7, sign: L => [L / 2 - 1.9, 2.18], cab: { x: 0.45, y: 0.4, L: 4.55, W: 2.0, seat: -0.45, wall: true }, pitch: 1 },
    5: { kind: 1, sign: L => [L / 2 - 1.2, 2.8], cab: { x: 2.5, y: 1.1, L: 4.55, W: 2.4, seat: -0.6, wall: true }, pitch: 1.25 },
    6: { kind: 4, sign: L => [L / 2 - 1.2, 3.2], cab: { x: 2.75, y: 0.7, L: 4.55, W: 2.4, seat: -0.6 }, pitch: 1.2 },
    7: { kind: 10, sign: null, bike: true, pitch: 0.6, bars: {} },
    8: { kind: 6, sign: null, bike: true, pitch: 0.5, bars: { paint: '#1f8a7a', tank: false, width: 0.66, eye: [-0.28, 1.5, 0] } },
    9: { kind: 10, sign: null, bike: true, pitch: 0.9, bars: { paint: '#1746a2', width: 0.56, rise: -0.1, screen: 0.2, eye: [-0.16, 1.38, 0] } },
    10: { kind: 10, sign: null, bike: true, pitch: 0.55, bars: { paint: '#d8dade', width: 0.82, rise: 0.1, screen: 0.3, eye: [-0.32, 1.6, 0] } },
    11: { kind: 10, sign: null, bike: true, pitch: 0.45, bars: { paint: '#5a1220', width: 0.84, rise: 0.04, eye: [-0.36, 1.36, 0] } },
    12: { kind: 1, sign: L => [L / 2 - 1.2, 2.8], cab: { x: 3.55, y: 1.1, L: 4.55, W: 2.5, seat: -0.65, wall: true }, pitch: 1.4 },
    13: { kind: 4, sign: L => [L / 2 - 1.2, 3.2], cab: { x: 4.0, y: 0.7, L: 4.55, W: 2.5, seat: -0.65 }, pitch: 1.3 }
};

// ---------------------------------------------------------------- vehicle factory

/**
 * Builds the merged geometries for a vehicle. kind: 0 car, 1 truck, 2 ambulance, 3 broken-down truck,
 * 4 bus, 5 taxi, 6 scooter, 7 van, 8 tractor, 9 donkey cart, 10 motorcycle, -1 the player's driving-school vehicle.
 */
export function vehicleParts(kind, color, L, W, id = 0, model = 0) {
    const P = new Parts();
    const carColor = CAR_COLORS[((color % CAR_COLORS.length) + CAR_COLORS.length) % CAR_COLORS.length];
    switch (kind) {
        case -1:
            if (model === 3) addPickup(P, L, W, '#f4f4f1');
            else if (model === 4) addVan(P, L, W, '#f4f4f1');
            else if (model === 5) addTruck(P, L, W, '#f4f4f1', '#e1e4e6');
            else if (model === 6) addBus(P, L, W, '#1f5fbf');
            else if (model === 7) addMotorcycle(P, '#c8102e');
            else if (model === 8) addScooter(P, L, W, '#1f8a7a', 0);
            else if (model === 9) addMotorcycle(P, '#1746a2', 9);
            else if (model === 10) addMotorcycle(P, '#d8dade', 10);
            else if (model === 11) addMotorcycle(P, '#5a1220', 11);
            else if (model === 12) addTruck(P, L, W, '#f4f4f1', '#c9d3da');
            else if (model === 13) addBus(P, L, W, '#1f7a4d');
            else if (model === 14) addSupercar(P, L, W, '#f57a1f');
            else addCar(P, L, W, '#f4f4f1', model);
            break;
        case 0:
            if (model === 3) addPickup(P, L, W, carColor);
            else addCar(P, L, W, carColor, model);
            break;
        // A grand taxi (colour 4): the cream saloon of the long-distance routes, its luggage on the roof.
        case 5: if (color >= 4) addCar(P, L, W, '#e6dbc0', 0, { grand: true }); else addCar(P, L, W, TAXI_COLORS[color % TAXI_COLORS.length], 1, { taxiSign: true }); break;
        case 11: addCar(P, L, W, '#f4f5f6', 0, { police: true }); break;
        case 7: addVan(P, L, W, ['#f2f2f0', '#d9dadc', '#3d5f8f', '#e9e4d6'][id % 4]); break;
        case 2: addVan(P, L, W, '#fbfbfb', { ambulance: true }); break;
        case 1: addTruck(P, L, W, ['#2e5c8a', '#a83232', '#e3e3e0', '#2f6e45'][id % 4], ['#e1e4e6', '#cfc6b4', '#3b6ea5'][id % 3]); break;
        case 3: addTruck(P, L, W, '#d97b29', '#9aa1a8'); break;
        case 4: addBus(P, L, W, ['#1f7a4d', '#c0392b', '#1f5fae'][id % 3]); break;
        case 6: addScooter(P, L, W, carColor, id); break;
        case 12: addBicycle(P, carColor, id); break;
        case 10:
            addMotorcycle(P, carColor, model, ['#23262b', '#2b4a73', '#5a2a2a', '#3d4a35'][id % 4], ['#202020', '#e8e8e8', '#c0392b'][(id >> 2) % 3]);
            break;
        case 8: addTractor(P, L, W, id); break;
        case 9: addCart(P, L, W, id, color >= 8); break;
        default: addCar(P, L, W, carColor, 0);
    }
    // Lamp anchor points (vans, trucks, buses, two-wheelers...) become lenses of the shared lamp mesh.
    const small = kind === 6 || kind === 10 || (kind === -1 && PLAYER_VEHICLES[model]?.bike);
    for (const p of P.lamps.brake) P.lamp(1, ...p, 0.05, small ? 0.08 : 0.15, small ? 0.12 : 0.3, '#ff2a2a');
    for (const p of P.lamps.indL) P.lamp(2, ...p, small ? 0.06 : 0.1, small ? 0.045 : 0.09, small ? 0.06 : 0.12, '#ffb347');
    for (const p of P.lamps.indR) P.lamp(3, ...p, small ? 0.06 : 0.1, small ? 0.045 : 0.09, small ? 0.06 : 0.12, '#ffb347');
    P.lamps.siren.forEach((p, k) => P.lamp(4 + (k % 2), ...p, 0.3, 0.14, 0.5, k % 2 ? '#2f6bff' : '#ff2a2a'));
    if (P.groups.lit.count) appendBuilder(P.groups.lamp, P.groups.lit, I);   // other headlamps: id 0 (uv.x = 0.02)
    if (kind !== -1 && P.groups.roof.count) { appendBuilder(P.groups.paint, P.groups.roof, I); P.groups.roof = new Builder(); }
    if (P.groups.cloth.count) { appendBuilder(P.groups.trim, P.groups.cloth, I); P.groups.cloth = new Builder(); }
    const geos = {};
    for (const k of ['paint', 'glass', 'trim', 'roof']) geos[k] = P.groups[k].count ? P.groups[k].build() : null;
    geos.lamp = P.groups.lamp.count ? lampGeometry(P.groups.lamp) : null;
    return { geos, wheels: P.wheels };
}

/** Lamp lenses with their id as a vertex attribute, for the lamp material. */
function lampGeometry(b) {
    const g = b.build();
    const uv = g.attributes.uv, ids = new Float32Array(uv.count);
    for (let k = 0; k < uv.count; k++) ids[k] = Math.round(uv.getX(k));
    g.setAttribute('lampId', new THREE.Float32BufferAttribute(ids, 1));
    g.deleteAttribute('uv');
    return g;
}

const lampMats = new Map();
/**
 * Lamp material for one combination of lamps lit (brake, left, right, siren A, siren B). Every combination
 * shares one shader: each lens glows according to its id and the material's uniforms.
 */
export function lampMaterial(brake, left, right, sa, sb, lights = false) {
    const key = (brake ? 1 : 0) | (left ? 2 : 0) | (right ? 4 : 0) | (sa ? 8 : 0) | (sb ? 16 : 0) | (lights ? 32 : 0);
    let m = lampMats.get(key);
    if (m) return m;
    m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1 });
    const uLamp = { value: new THREE.Vector4(brake ? 1 : 0, left ? 1 : 0, right ? 1 : 0, sa ? 1 : 0) }, uSiren = { value: sb ? 1 : 0 }, uLights = { value: lights ? 1 : 0 };
    m.onBeforeCompile = sh => {
        sh.uniforms.uLamp = uLamp; sh.uniforms.uSiren = uSiren; sh.uniforms.uLights = uLights; sh.uniforms.uNight = NIGHT;
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float lampId;\nuniform vec4 uLamp;\nuniform float uSiren;\nuniform float uLights;\nuniform float uNight;\nvarying float vGlow;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                float lid = floor(lampId + 0.5);
                // Headlamps and tail lamps burn when the lights are on, brighter against the night.
                float head = mix(0.6 * (1.0 - 0.7 * uNight), 0.9 + 2.6 * uNight, uLights);
                vGlow = lid < 0.5 ? head : lid < 1.5 ? 0.12 + uLights * (0.4 + 0.7 * uNight) + uLamp.x * 2.6 : lid < 2.5 ? uLamp.y * 3.2 : lid < 3.5 ? uLamp.z * 3.2 : lid < 4.5 ? uLamp.w * 4.0 : uSiren * 4.0;`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vGlow;')
            .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.4, 1.0, clamp(vGlow, 0.0, 1.0));')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = vColor.rgb * vGlow;');
    };
    m.customProgramCacheKey = () => 'vehicle-lamp';
    lampMats.set(key, m);
    return m;
}

/**
 * Parked-car models, one per body variant, painted white so that each instance of an InstancedMesh
 * takes its own colour. Wheels are merged into the trim. Built once and shared by every region.
 */
const staticTemplates = new Map();
export function staticCarTemplate(variant) {
    let t = staticTemplates.get(variant);
    if (t) return t;
    const P = new Parts(true);
    addCar(P, 4.2, 1.75, '#ffffff', variant, { lite: true });
    const paint = new Builder(), trim = new Builder();
    appendBuilder(paint, P.groups.paint, I);
    if (P.groups.roof.count) appendBuilder(paint, P.groups.roof, I);
    appendBuilder(trim, P.groups.trim, I);
    if (P.groups.lamp.count) appendBuilder(trim, P.groups.lamp, I);
    const wheel = new Builder();
    parkedWheel(wheel);
    for (const w of P.wheels) appendBuilder(trim, wheel, at(w.x, w.r, w.z, w.r, w.r, w.w));
    t = { paint: paint.build(), glass: P.groups.glass.build(), trim: trim.build(), lit: P.groups.lit.count ? P.groups.lit.build() : null };
    for (const g of Object.values(t)) if (g) g.userData.template = true;
    staticTemplates.set(variant, t);
    return t;
}
export function resetStaticCars() { staticTemplates.clear(); }

/** Appends one builder's triangles into another, transformed. */
export function appendBuilder(dst, src, matrix) {
    const base = dst.count;
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let k = 0; k < src.p.length; k += 3) {
        v.set(src.p[k], src.p[k + 1], src.p[k + 2]).applyMatrix4(matrix);
        dst.p.push(v.x, v.y, v.z);
        v.set(src.n[k], src.n[k + 1], src.n[k + 2]).applyMatrix3(nm).normalize();
        dst.n.push(v.x, v.y, v.z);
        dst.c.push(src.c[k], src.c[k + 1], src.c[k + 2]);
    }
    for (let k = 0; k < src.uv.length; k++) dst.uv.push(src.uv[k]);
    for (const i of src.i) dst.i.push(base + i);
}

// ---------------------------------------------------------------- wheels (instanced)

/** Wheel styles: 0 car, 1 lorry and bus, 2 motorcycle, 3 wooden cart, 4 tractor. Radius and width are 1. */
export const WHEEL_STYLES = 5;
export function wheelGeometry(style = 0) {
    const b = new Builder();
    [carWheel, truckWheel, bikeWheel, cartWheel, tractorWheel][style](b);
    return b.build();
}

const TYRE = '#1b1b1d', TREAD = '#232326', ALLOY = '#b4b8be', DISH = '#2b2d31';
/** A ring turned about the axle from [radius, across] points. */
const turned = (b, pts, color, seg) => b.add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).rotateX(Math.PI / 2), I, color);
/** A bar from radius r0 to r1 at angle a, w wide (tapering to w1) and t thick, centred across at z. */
function spoke(b, a, r0, r1, w, w1, z, t, color) {
    const g = new THREE.CylinderGeometry(w1 / 2, w / 2, r1 - r0, 4, 1).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, t / w * Math.SQRT2).translate(0, (r0 + r1) / 2, 0);
    b.add(g, new THREE.Matrix4().makeRotationZ(a - Math.PI / 2).setPosition(0, 0, z), color);
}

function tyre(b, inner, seg) {
    turned(b, [[inner, -0.44], [inner + 0.04, -0.49], [0.86, -0.5], [0.95, -0.45], [0.985, -0.36]], TYRE, seg);
    turned(b, [[0.985, -0.36], [1, -0.28], [1, 0.28], [0.985, 0.36]], TREAD, seg);
    turned(b, [[0.985, 0.36], [0.95, 0.45], [0.86, 0.5], [inner + 0.04, 0.49], [inner, 0.44]], TYRE, seg);
}

function carWheel(b, seg = 22) {
    tyre(b, 0.68, seg);
    // Alloy: a polished lip, a dark dish with the brake disc in it, five split spokes and a cap.
    for (const s of [-1, 1]) {
        turned(b, (s < 0 ? [[0.6, -0.3], [0.64, -0.42], [0.69, -0.45]] : [[0.69, 0.45], [0.64, 0.42], [0.6, 0.3]]), ALLOY, seg);
        b.add(new THREE.CircleGeometry(0.62, seg), new THREE.Matrix4().makeRotationY(s < 0 ? Math.PI : 0).setPosition(0, 0, s * 0.26), DISH);
        b.add(new THREE.RingGeometry(0.2, 0.44, 16), new THREE.Matrix4().makeRotationY(s < 0 ? Math.PI : 0).setPosition(0, 0, s * 0.275), '#70747b');
        for (let k = 0; k < 5; k++) for (const d of [-0.13, 0.13]) spoke(b, k / 5 * Math.PI * 2 + d, 0.1, 0.65, 0.1, 0.085, s * 0.37, 0.1, ALLOY);
        b.add(new THREE.CylinderGeometry(0.13, 0.15, 0.14, 12).rotateX(Math.PI / 2), at(0, 0, s * 0.38), '#8d9299');
    }
}

/** A still wheel: the look of carWheel in a fraction of its triangles. */
function parkedWheel(b) {
    turned(b, [[0.69, -0.46], [0.9, -0.5], [1, -0.3], [1, 0.3], [0.9, 0.5], [0.69, 0.46]], TYRE, 16);
    for (const s of [-1, 1]) {
        b.add(new THREE.CircleGeometry(0.7, 14), new THREE.Matrix4().makeRotationY(s < 0 ? Math.PI : 0).setPosition(0, 0, s * 0.34), DISH);
        for (let k = 0; k < 5; k++) b.add(new THREE.PlaneGeometry(0.64, 0.2), new THREE.Matrix4().makeRotationZ(k / 5 * Math.PI * 2).multiply(new THREE.Matrix4().makeRotationY(s < 0 ? Math.PI : 0).setPosition(0.36, 0, s * 0.39)), ALLOY);
    }
}

function truckWheel(b, seg = 22) {
    tyre(b, 0.6, seg);
    for (const s of [-1, 1]) {
        // Steel disc, dished, with round holes, a hub and its nuts.
        const p = [[0.18, 0.2], [0.3, 0.16], [0.46, 0.26], [0.52, 0.4], [0.61, 0.46]];
        turned(b, s > 0 ? p.slice().reverse() : p.map(([r, y]) => [r, -y]), '#c3c6ca', seg);
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; b.add(new THREE.CircleGeometry(0.06, 8), new THREE.Matrix4().makeRotationY(s < 0 ? Math.PI : 0).setPosition(Math.cos(a) * 0.41, Math.sin(a) * 0.41, s * 0.262), '#1d1e21'); }
        b.add(new THREE.CylinderGeometry(0.15, 0.19, 0.3, 14).rotateX(s * Math.PI / 2), at(0, 0, s * 0.28), '#8d9299');
        for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.08, 6).rotateX(Math.PI / 2), at(Math.cos(a) * 0.25, Math.sin(a) * 0.25, s * 0.21), '#5d6168'); }
    }
}

function bikeWheel(b, seg = 26) {
    b.add(new THREE.TorusGeometry(0.87, 0.13, 8, seg).scale(1, 1, 3.6), I, TYRE);
    b.add(new THREE.TorusGeometry(0.74, 0.04, 6, seg).scale(1, 1, 6), I, '#3a3d42');
    for (let k = 0; k < 5; k++) for (const d of [-0.16, 0.16]) spoke(b, k / 5 * Math.PI * 2 + d, 0.08, 0.74, 0.07, 0.055, 0, 0.3, '#4a4e55');
    b.add(new THREE.CylinderGeometry(0.13, 0.13, 1.0, 12).rotateX(Math.PI / 2), I, '#6d7178');
    for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.46, 0.46, 0.04, 20).rotateX(Math.PI / 2), at(0, 0, s * 0.42), '#9a9ea5');
    for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 16).rotateX(Math.PI / 2), at(0, 0, s * 0.42), '#33363b');
}

function cartWheel(b, seg = 26) {
    const wood = '#8a6440';
    turned(b, [[0.96, -0.5], [1, -0.46], [1, 0.46], [0.96, 0.5]], '#4b4e54', seg);
    turned(b, [[0.85, 0.5], [0.85, -0.5], [0.96, -0.5]], wood, seg); turned(b, [[0.96, 0.5], [0.85, 0.5]], wood, seg);
    for (let k = 0; k < 12; k++) spoke(b, k / 12 * Math.PI * 2, 0.1, 0.86, 0.075, 0.06, 0, 0.55, k % 2 ? wood : '#966e48');
    b.add(new THREE.CylinderGeometry(0.15, 0.15, 2.4, 12).rotateX(Math.PI / 2), I, '#6e4f32');
    for (const s of [-1, 1]) b.add(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 12).rotateX(Math.PI / 2), at(0, 0, s * 0.8), '#4b4e54');
}

function tractorWheel(b, seg = 24) {
    turned(b, [[0.56, -0.4], [0.62, -0.5], [0.88, -0.48], [0.95, -0.38], [0.95, 0.38], [0.88, 0.48], [0.62, 0.5], [0.56, 0.4]], TYRE, seg);
    // Chevron lugs.
    for (let k = 0; k < 16; k++) for (const s of [-1, 1]) {
        const a = (k + (s > 0 ? 0.5 : 0)) / 16 * Math.PI * 2;
        b.add(UNIT_BOX, new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().compose(new THREE.Vector3(0.965, 0, s * 0.22), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), s * 0.35), new THREE.Vector3(0.07, 0.09, 0.5))), TREAD);
    }
    for (const s of [-1, 1]) {
        const p = [[0.0, 0.1], [0.3, 0.1], [0.42, 0.22], [0.5, 0.36], [0.58, 0.43]];
        turned(b, s > 0 ? p.slice().reverse() : p.map(([r, y]) => [r, -y]), '#d9a92b', seg);
        b.add(new THREE.CylinderGeometry(0.14, 0.17, 0.3, 12).rotateX(s * Math.PI / 2), at(0, 0, s * 0.2), '#b88c1e');
    }
}
