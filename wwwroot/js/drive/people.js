// Pedestrians and sheep. Bodies are one mesh each; thighs, shins, arms and hands are shared instanced
// meshes, animated in actors.js.

import { THREE, Builder, UNIT_BOX, hash, shade } from './core.js';
import { at, column, pod } from './hull.js';

const SKIN = ['#c68a5e', '#b07850', '#d9a37a', '#8d5a3c', '#e0b48c'];
const HAIR = ['#2b1d14', '#3b2a1e', '#1a1410', '#6b4a2a', '#8a8a8a'];
const ROBE = ['#8a6f55', '#d8cfc0', '#6b6f75', '#a08060', '#efe9de', '#4f5b66', '#7a3f2f', '#3f5f4f'];
const SHIRT = ['#b5443a', '#2f6f9f', '#c9a227', '#6f4a86', '#2a8f7a', '#c06a2c', '#eceae4', '#3c4f63'];
const TROUSERS = ['#2f3a4f', '#3b3b3b', '#5a4a3a', '#1f2a44', '#6b6b6b'];
const SCARF = ['#7a2a3a', '#2a4a6a', '#e8e0d0', '#3a5a3a', '#5a3a6a', '#c08a5a', '#1f1f24'];

/** What a police officer is doing: his outfit number, from the simulation (Simulation.Scenes.cs). */
export const POSE = { rest: 7, stop: 8, go: 9, pullOver: 10, salute: 11, papers: 12, sendOff: 13 };
export const isOfficer = outfit => outfit >= POSE.rest && outfit <= POSE.sendOff;
/** Those who direct the traffic wear a fluorescent vest. */
export const wearsVest = outfit => outfit === POSE.stop || outfit === POSE.go;

const pedCache = new Map();

/**
 * Body of a pedestrian (without legs and arms, which are instanced and animated), facing +X.
 * outfit: 0 djellaba with hood, 1 shirt and jeans, 2 headscarf and long dress, 3 blouse and trousers,
 * 4 tracksuit and cap, 5 white djellaba and skullcap, 6 a sheep, 7-13 a police officer (the number is what he is doing, see POSE).
 */
export function pedestrianBody(outfit, id, child) {
    if (outfit === 6) return sheepBody(id);
    const pick = (arr, salt) => arr[Math.floor(hash(id, salt) * arr.length)];
    const skin = pick(SKIN, 1), hair = pick(HAIR, 2), dress = pick(ROBE, 7);
    // A traffic policeman: navy uniform, white peaked cap, white belt and gloves.
    const officer = isOfficer(outfit), vest = wearsVest(outfit);
    const robe = outfit === 5 ? '#f1ede4' : pick(ROBE, 3), scarf = pick(SCARF, 6);
    const shirt = officer ? '#27395c' : pick(SHIRT, 4), trousers = officer ? '#1d2a45' : pick(TROUSERS, 5);
    // An officer keeps his clothes when his pose changes: only those who direct the traffic wear the vest.
    const key = `${officer ? (vest ? 'vest' : 'officer') : outfit}|${skin}|${hair}|${robe}|${dress}|${shirt}|${trousers}|${scarf}|${child}`;
    let entry = pedCache.get(key);
    if (entry) return entry;

    const b = new Builder(), robed = outfit === 0 || outfit === 2 || outfit === 5, slim = outfit === 2 || outfit === 3;
    const top = outfit === 2 ? dress : robed ? robe : shirt;
    const ball = (x, y, z, r, color, sx = 1, sy = 1, sz = 1) => b.add(new THREE.SphereGeometry(r, 12, 9), at(x, y, z, sx, sy, sz), color);
    const sh = slim ? 0.172 : 0.2;                        // half the width of the shoulders
    if (robed) {
        // One garment from the shoulders to the ankles, in soft folds towards the hem.
        b.add(column([[0.1, 0.2, 0.235, 0, 0.1], [0.13, 0.212, 0.245, 0, 0.1], [0.5, 0.168, 0.205, 0, 0.06], [0.86, 0.138, 0.18, 0, 0.02], [1.04, 0.122, slim ? 0.15 : 0.17], [1.22, 0.13, sh - 0.015], [1.38, 0.118, sh], [1.46, 0.09, sh * 0.78], [1.51, 0.05, 0.065]], { M: 18, folds: 6 }), at(0, 0, 0), top);
        if (outfit !== 2) for (let k = 0; k < 2; k++) b.add(UNIT_BOX, at(0.128 - k * 0.002, 1.2 + k * 0.14, 0, 0.012, 0.13, 0.016), shade(top, -0.16));   // braid down the front
        else b.add(column([[1.0, 0.128, 0.156], [1.045, 0.128, 0.157]], { M: 18 }), at(0, 0, 0), shade(dress, -0.12));                               // belt
    } else {
        b.add(column([[0.8, 0.1, 0.13], [0.86, 0.122, 0.165], [0.97, 0.115, slim ? 0.16 : 0.155]], { M: 16 }), at(0, 0, 0), trousers);
        b.add(column([[0.9, 0.126, slim ? 0.168 : 0.168], [1.04, 0.112, slim ? 0.136 : 0.156], [1.22, 0.126, sh - 0.018], [1.38, 0.114, sh], [1.46, 0.085, sh * 0.78], [1.505, 0.052, 0.066]], { M: 16 }), at(0, 0, 0), shirt);
        if (outfit === 4) {
            // Tracksuit: a zip and the stripe across the chest.
            b.add(UNIT_BOX, at(0.117, 1.2, 0, 0.018, 0.5, 0.014), '#e8e8e6');
            b.add(column([[1.25, 0.131, sh - 0.008], [1.3, 0.128, sh + 0.0]], { M: 16 }), at(0, 0, 0), '#f2f2f0');
        } else b.add(column([[0.955, 0.12, 0.163], [0.985, 0.12, 0.162]], { M: 16 }), at(0, 0, 0), officer ? '#f4f4f0' : '#2a1f18');                  // belt
        if (officer) {
            // Directing traffic (poses 8 and 9) he must be seen from afar: a fluorescent vest with reflecting bands.
            if (vest) {
                b.add(column([[0.92, 0.137, 0.18], [1.04, 0.128, 0.172], [1.22, 0.139, sh - 0.006], [1.38, 0.127, sh + 0.008], [1.465, 0.09, sh * 0.8]], { M: 16 }), at(0, 0, 0), '#d8f21c');
                for (const [y0, w] of [[1.0, 0.176], [1.2, 0.195]]) b.add(column([[y0, 0.144, w], [y0 + 0.05, 0.144, w + 0.003]], { M: 16 }), at(0, 0, 0), '#f4f6f4');
            }
            else {
                // Shoulder strap, lying on the chest, and the badge.
                const n = 12, tiltX = new THREE.Matrix4().makeRotationX(0.5);
                for (let k = 0; k <= n; k++) {
                    const z = -0.115 + 0.215 * k / n, y = 0.99 + 0.415 * k / n, rx = y < 1.04 ? 0.116 : y < 1.22 ? 0.112 + (y - 1.04) * 0.078 : 0.126 - (y - 1.22) * 0.075;
                    const x = rx * Math.sqrt(1 - (z / 0.185) ** 2);
                    b.add(UNIT_BOX, new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(-Math.asin(z / 0.185) * 0.62)).multiply(tiltX).scale(new THREE.Vector3(0.012, 0.046, 0.03)), '#f4f4f0');
                }
                b.add(UNIT_BOX, at(0.112, 1.3, -0.085, 0.014, 0.045, 0.035), '#d8b64a');
            }
        }
    }
    // Neck, head with a jaw, nose, ears and eyes.
    b.add(new THREE.CylinderGeometry(0.046, 0.054, 0.12, 10), at(-0.005, 1.52, 0), skin);
    const y = 1.655;
    ball(0, y, 0, 0.1, skin, 1.02, 1.12, 0.86); ball(0.022, y - 0.055, 0, 0.074, skin, 1, 0.95, 0.86); ball(0.104, y - 0.015, 0, 0.018, skin, 1, 1.4, 0.9);
    for (const s of [-1, 1]) {
        if (outfit !== 2) ball(-0.005, y - 0.01, s * 0.088, 0.022, skin, 0.8, 1.2, 0.5);
        ball(0.09, y + 0.012, s * 0.034, 0.0115, '#1b1512');
        b.add(UNIT_BOX, at(0.092, y + 0.038, s * 0.035, 0.014, 0.008, 0.032), hair);
    }
    const cap = (r, cut, x, dy, color, sx = 1, sy = 1, sz = 1) => b.add(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI * cut).rotateZ(0.38), at(x, y + dy, 0, sx, sy, sz), color);
    if (officer) {
        // Short hair under a white peaked cap with a dark band and a black visor.
        cap(0.11, 0.5, -0.006, 0.012, hair, 1.02, 1.12, 0.9);
        b.add(new THREE.CylinderGeometry(0.106, 0.104, 0.035, 18), at(-0.004, y + 0.075, 0), '#1b1f2a');
        b.add(new THREE.CylinderGeometry(0.128, 0.108, 0.06, 18), at(-0.008, y + 0.12, 0, 1.05, 1, 1), '#f6f6f2');
        b.add(new THREE.CylinderGeometry(0.128, 0.128, 0.008, 18), at(-0.008, y + 0.152, 0, 1.05, 1, 1), '#ffffff');
        b.add(new THREE.CylinderGeometry(0.08, 0.08, 0.008, 14, 1, false, 0, Math.PI), at(0.07, y + 0.062, 0, 0.9, 1, 1.25), '#121212');
        b.add(UNIT_BOX, at(0.1, y + 0.105, 0, 0.01, 0.022, 0.03), '#d8b64a');
    } else switch (outfit) {
        case 0: // djellaba: the pointed hood hanging at the back, a collar, short hair
            cap(0.108, 0.5, -0.006, 0.012, hair, 1.02, 1.1, 0.9);
            b.add(new THREE.ConeGeometry(0.115, 0.36, 12).rotateZ(Math.PI + 0.14), at(-0.125, 1.33, 0, 0.75, 1, 1.15), shade(robe, -0.04));
            b.add(column([[1.45, 0.092, 0.13, -0.012], [1.5, 0.082, 0.105, -0.016], [1.535, 0.072, 0.088, -0.018]], { M: 14 }), at(0, 0, 0), shade(robe, -0.04));
            break;
        case 2: { // headscarf: close round the face, draped over the shoulders
            b.add(new THREE.SphereGeometry(0.122, 16, 12), at(-0.026, y + 0.004, 0, 1, 1.14, 0.95), scarf);
            ball(0.03, y - 0.008, 0, 0.083, skin, 0.92, 1.12, 0.84);
            for (const s of [-1, 1]) ball(0.103, y + 0.008, s * 0.032, 0.0105, '#1b1512');
            ball(0.11, y - 0.02, 0, 0.015, skin, 1, 1.4, 0.9);
            b.add(column([[1.28, 0.135, 0.172], [1.38, 0.13, 0.178], [1.47, 0.1, 0.135], [1.54, 0.08, 0.092, -0.008], [1.58, 0.085, 0.09, -0.015]], { M: 16, folds: 5 }), at(0, 0, 0), scarf);
            break;
        }
        case 3: // long hair over the shoulders
            cap(0.112, 0.5, -0.01, 0.01, hair, 1.02, 1.12, 0.94);
            b.add(pod([[0, -0.05, 0.045, 0.08], [0.1, -0.05, 0.05, 0.095], [0.24, -0.035, 0.04, 0.085], [0.32, -0.02, 0.02, 0.05]], { n: 2.4, N: 8 }), new THREE.Matrix4().makeRotationZ(-Math.PI / 2 - 0.08).setPosition(-0.072, y + 0.03, 0), hair);
            break;
        case 4: // cap
            cap(0.107, 0.42, -0.006, 0.0, hair, 1.0, 1.0, 0.9);
            b.add(new THREE.SphereGeometry(0.114, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.44), at(0, y + 0.016, 0, 1.02, 1, 0.92), shirt);
            b.add(pod([[0.06, -0.008, 0.01, 0.07], [0.13, -0.012, 0.006, 0.075], [0.19, -0.022, -0.012, 0.045]], { n: 3, N: 5, M: 12 }), at(0, y + 0.04, 0), shade(shirt, -0.12));
            break;
        case 5: // skullcap and a short white beard
            b.add(new THREE.CylinderGeometry(0.086, 0.098, 0.06, 16), at(-0.008, y + 0.085, 0), '#f7f5ef');
            b.add(new THREE.SphereGeometry(0.086, 14, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), at(-0.008, y + 0.114, 0, 1, 0.3, 1), '#f7f5ef');
            ball(0.04, y - 0.085, 0, 0.066, '#e8e6e0', 0.95, 0.95, 0.95);
            break;
        default: // short hair, sometimes a beard
            cap(0.11, 0.5, -0.006, 0.012, hair, 1.02, 1.12, 0.9);
            if (hash(id, 12) < 0.4 && !child) ball(0.028, y - 0.077, 0, 0.066, hair, 0.98, 0.82, 0.92);
    }
    if (child) {
        // School bag.
        const bag = ['#c94a3c', '#3a7fb5', '#d9a92b', '#3f9a5f'][id % 4];
        b.add(pod([[-0.27, 1.02, 1.36, 0.12], [-0.2, 0.98, 1.42, 0.15], [-0.11, 0.99, 1.4, 0.14]], { n: 4, N: 6, M: 14 }), at(0, 0, 0), bag);
        b.add(pod([[-0.3, 1.04, 1.2, 0.09], [-0.25, 1.02, 1.22, 0.1]], { n: 4, N: 4, M: 12 }), at(0, 0, 0), shade(bag, -0.12));
        for (const s of [-1, 1]) b.add(UNIT_BOX, at(0.118, 1.28, s * 0.09, 0.02, 0.26, 0.035), shade(bag, -0.15));
    }
    entry = { geo: b.build(), legColor: robed ? shade(top, -0.06) : trousers, armColor: vest ? '#f2f4f2' : top, handColor: officer ? '#f6f6f2' : skin, robed };
    pedCache.set(key, entry);
    return entry;
}

// A sheep is a body, a head on the neck and four legs of two segments, posed by poseSheep.
const SHEEP_HIP = 0.5, SHEEP_UPPER = 0.24, SHEEP_LOWER = 0.26, SHEEP_SWING = 0.32;
const SHEEP_NECK = [0.36, 0.8];
/** Hips [x, z, front, phase]: a trot moves the diagonal pairs together. */
const SHEEP_LEGS = [[0.27, 0.12, true, 0], [0.27, -0.12, true, Math.PI], [-0.27, 0.13, false, Math.PI], [-0.27, -0.13, false, 0]];
/** Metres covered in one trotting cycle (two steps), so the hooves do not slide. */
export const SHEEP_STRIDE = 4 * SHEEP_HIP * Math.sin(SHEEP_SWING);

/** A sheep (facing +X): geo is the body; head, upper and lower are its parts, placed by poseSheep. */
function sheepBody(id) {
    const key = 'sheep|' + (id % 12);
    let entry = pedCache.get(key);
    if (entry) return entry;
    const b = new Builder();
    const wool = ['#ece6d8', '#e2dac8', '#f2eee4', '#d8cfbd'][id % 4], dark = id % 3 === 0, face = dark ? '#2b2522' : '#d9cbb3', leg = dark ? '#2b2522' : '#b9aa92';
    // A fleece of tufts over an egg-shaped body, and a short tail.
    b.add(pod([[-0.5, 0.56, 0.78, 0.1], [-0.36, 0.42, 0.93, 0.25], [0, 0.38, 0.95, 0.29], [0.3, 0.42, 0.95, 0.24], [0.46, 0.56, 0.9, 0.12]], { n: 2.2, M: 14 }), at(0, 0, 0), wool);
    for (let k = 0; k < 26; k++) {
        const u = (k + 0.5) / 26, a = k * 2.4, x = -0.44 + 0.86 * u, r = Math.sin(Math.PI * (0.12 + 0.76 * u));
        const h = Math.sin(a);
        if (h < -0.55) continue;
        b.add(new THREE.IcosahedronGeometry(0.115 + 0.04 * hash(k, id), 1), at(x, 0.67 + h * 0.225 * r, Math.cos(a) * 0.235 * r), shade(wool, (hash(id, k) - 0.5) * 0.05));
    }
    b.add(new THREE.IcosahedronGeometry(0.15, 1), at(0.4, 0.8, 0, 1.1, 1.15, 1), wool);
    b.add(new THREE.IcosahedronGeometry(0.07, 1), at(-0.55, 0.66, 0, 0.9, 1.3, 0.9), wool);

    // The head, built around the base of the neck.
    const h = new Builder(), [nx, ny] = SHEEP_NECK;
    h.add(new THREE.IcosahedronGeometry(0.12, 1), at(0.05, 0.03, 0, 1.1, 1, 0.95), wool);
    h.add(pod([[-0.05, -0.07, 0.07, 0.06], [0.04, -0.085, 0.08, 0.072], [0.17, -0.06, 0.045, 0.052], [0.25, -0.035, 0.015, 0.035]], { n: 2.3, N: 8, M: 12 }),
        new THREE.Matrix4().makeRotationZ(-0.55).setPosition(0.5 - nx, 0.9 - ny, 0), face);
    h.add(new THREE.IcosahedronGeometry(0.085, 1), at(0.5 - nx, 0.985 - ny, 0, 1, 0.7, 0.95), wool);
    for (const s of [-1, 1]) {
        h.add(new THREE.SphereGeometry(0.05, 8, 6), at(0.5 - nx, 0.92 - ny, s * 0.115, 0.6, 0.45, 1.25), face);
        h.add(new THREE.SphereGeometry(0.012, 6, 5), at(0.585 - nx, 0.905 - ny, s * 0.062), '#0f0c0a');
    }
    // Legs hang from the hip and from the knee along -Y.
    const up = new Builder(), lo = new Builder();
    up.add(new THREE.SphereGeometry(0.052, 8, 6), at(0, 0, 0), leg);
    up.add(new THREE.CylinderGeometry(0.05, 0.034, SHEEP_UPPER, 8), at(0, -SHEEP_UPPER / 2, 0), leg);
    lo.add(new THREE.SphereGeometry(0.034, 8, 6), at(0, 0, 0), leg);
    lo.add(new THREE.CylinderGeometry(0.03, 0.026, SHEEP_LOWER - 0.07, 8), at(0, -(SHEEP_LOWER - 0.07) / 2, 0), leg);
    lo.add(new THREE.CylinderGeometry(0.026, 0.036, 0.07, 8), at(0.006, -SHEEP_LOWER + 0.035, 0), '#1d1815');
    entry = { geo: b.build(), head: h.build(), upper: up.build(), lower: lo.build(), legColor: leg, armColor: wool, handColor: wool, animal: true };
    pedCache.set(key, entry);
    return entry;
}

/** Matrices for the parts of a sheep, relative to the point on the ground under it. */
export function makeSheepPose() {
    const M = () => new THREE.Matrix4();
    return { body: M(), head: M(), upper: SHEEP_LEGS.map(M), lower: SHEEP_LEGS.map(M) };
}
const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const place = (x, y, z, rx, ry, rz) => _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YZX')), _one);
const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/**
 * Poses a sheep. u: distance walked in strides (SHEEP_STRIDE), m: 0 standing to 1 trotting, t: time in seconds.
 * Trotting, the diagonal legs swing together, lifting the hoof on the way forward, and the head nods.
 * Standing, it grazes a while, then lifts its head and looks around.
 */
export function poseSheep(P, u, m, t, id) {
    const phi = u * Math.PI * 2, idle = 1 - m, seed = hash(id, 31) * 6.28;
    const graze = idle * ease((Math.sin(t * (0.28 + hash(id, 32) * 0.12) + seed) + 0.15) * 2.2);
    // The body is lowest when the legs reach furthest, and rocks a little from pair to pair.
    const bob = m * 0.0125 * (Math.cos(2 * phi) - 1) + idle * Math.sin(t * 1.6 + seed) * 0.004 + graze * 0.01;
    const pitch = m * 0.025 * Math.sin(2 * phi) - graze * 0.07, roll = m * 0.035 * Math.sin(phi);
    place(0, 0.55 + bob, 0, roll, 0, pitch);
    P.body.multiplyMatrices(_m, _t.makeTranslation(0, -0.55, 0));

    const look = idle * (1 - graze) * 0.4 * Math.sin(t * 0.45 + seed * 2) + graze * 0.12 * Math.sin(t * 0.9 + seed);
    const nod = m * 0.08 * Math.sin(2 * phi + 0.6) - graze * 1.15 + idle * (1 - graze) * 0.06 * Math.sin(t * 0.7 + seed) + graze * 0.05 * Math.sin(t * 6 + seed);
    P.head.multiplyMatrices(P.body, place(SHEEP_NECK[0], SHEEP_NECK[1], 0, 0, look, nod));

    SHEEP_LEGS.forEach(([x, z, front, off], i) => {
        const psi = phi + off;
        // Swinging forward (cos > 0) the knee bends and the hoof clears the ground; the stance leg stays straight.
        const knee = m * 1.0 * Math.max(0, Math.cos(psi)) ** 1.5;
        const swing = m * SHEEP_SWING * Math.sin(psi) + knee * 0.35;
        P.upper[i].multiplyMatrices(P.body, place(x, SHEEP_HIP, z, 0, 0, swing - pitch + (front ? 0 : 0.1) - (front ? graze * 0.08 : 0)));
        P.lower[i].multiplyMatrices(P.upper[i], place(0, -SHEEP_UPPER, 0, 0, 0, -knee * (front ? 1.1 : 0.9) + (front ? 0 : -0.2)));
    });
}

// Limbs hang from their joint along -Y and are white, tinted per instance; gait.js puts them together.
export const THIGH = 0.41, SHIN = 0.38, HIP = 0.87, SHOULDER = 1.4, UPPER = 0.275, FORE = 0.235;
/** Height of the ankle over the sole. */
export const SOLE = 0.08;
const down = (r0, r1, len) => [[0, -0.045, 0.045, 0.03], [0.02, -r0, r0, r0], [len * 0.55, -(r0 + r1) / 2, (r0 + r1) / 2, (r0 + r1) / 2], [len, -r1, r1, r1]];
const LIMB = new THREE.Matrix4().makeRotationZ(-Math.PI / 2);
const made = f => { const b = new Builder(); f(b); return b.build(); };
const joint = (b, y, r, sx = 1, sy = 1, sz = 1, x = 0) => b.add(new THREE.SphereGeometry(r, 9, 7), at(x, y, 0, sx, sy, sz), '#ffffff');
export const THIGH_GEO = made(b => { joint(b, 0, 0.085); b.add(pod(down(0.086, 0.062, THIGH), { n: 2.1, M: 10, N: 5 }), LIMB, '#ffffff'); });
export const SHIN_GEO = made(b => { joint(b, 0, 0.063); b.add(pod(down(0.064, 0.05, SHIN + 0.02), { n: 2.1, M: 10, N: 5 }), LIMB, '#ffffff'); });
/** The shoe, hung from the ankle. */
export const FOOT_GEO = made(b => b.add(pod([[-0.075, 0, 0.075, 0.035], [0, 0, 0.09, 0.045], [0.1, 0, 0.055, 0.046], [0.165, 0, 0.03, 0.03]], { n: 3, M: 10, N: 7 }), at(0.015, -SOLE, 0), '#1e1e22'));
const sleeve = (b, r0, r1, len) => b.add(new THREE.CylinderGeometry(r0, r1, len, 9), at(0, -len / 2, 0), '#ffffff');
export const UPPER_GEO = made(b => { joint(b, 0, 0.054); sleeve(b, 0.054, 0.045, UPPER); });
export const FORE_GEO = made(b => { joint(b, 0, 0.0465); sleeve(b, 0.046, 0.038, FORE); });
/** The hand, hung from the elbow like the forearm: flat, the thumb to the front. */
export const HAND_GEO = made(b => { joint(b, -FORE - 0.045, 0.042, 0.85, 1.35, 0.6); joint(b, -FORE - 0.03, 0.016, 1, 1.8, 1, 0.034); });
