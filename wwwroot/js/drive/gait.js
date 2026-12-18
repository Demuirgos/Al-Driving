// How people move: one pose of the whole body from where they are in their stride, how fast they go and where their hands
// and eyes are wanted. Feet are placed first (planted while they carry, rolling from heel to toe) and the legs are solved
// from them, so nobody slides; arms are solved from the hands. Used by the drive (actors.js) and the lesson scenes (stage.js).
//
// A figure stands at the origin facing +X, its right side towards +Z. Side 0 is the right, side 1 the left.

import { THREE } from './core.js';
import { THIGH, SHIN, HIP, SHOULDER, UPPER, FORE, SOLE, POSE, isOfficer } from './people.js';

const clamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

/** Length of one step at a speed (m/s, for a grown-up; divide by the scale of a child). Two steps make a cycle. */
export const stepLength = (v, robed) => (0.44 + 0.2 * Math.min(v, 3.2)) * (robed ? 0.8 : 1);
/** How much somebody runs rather than walks: 0 to 1. */
const running = v => ease((v - 1.9) / 0.6);

// ---------------------------------------------------------------- the body's material: it turns at the waist and the neck

/** One per figure: the program is shared, the pose is its own. */
export function figureMaterial() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const u = m.userData.pose = { value: new THREE.Vector4() }, hem = m.userData.hem = { value: new THREE.Vector2() };   // twist, head, nod; robe at each foot
    m.onBeforeCompile = sh => {
        sh.uniforms.uPose = u; sh.uniforms.uHem = hem;
        const turn = `float figA = uPose.x * smoothstep(1.0, 1.36, position.y) + uPose.y * smoothstep(1.48, 1.56, position.y), figC = cos(figA), figS = sin(figA);\n`;
        // The nod comes first, about the top of the neck; then the turn of neck and waist.
        const nod = `float figN = -uPose.z * smoothstep(1.48, 1.56, position.y), figNC = cos(figN), figNS = sin(figN); vec2 figP = position.xy - vec2(0.0, 1.53);\n`;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uPose; uniform vec2 uHem;')
            .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + turn + nod + 'objectNormal.xy = vec2(objectNormal.x * figNC - objectNormal.y * figNS, objectNormal.x * figNS + objectNormal.y * figNC);\nobjectNormal = vec3(objectNormal.x * figC + objectNormal.z * figS, objectNormal.y, objectNormal.z * figC - objectNormal.x * figS);')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vec3 figQ = vec3(figP.x * figNC - figP.y * figNS, figP.x * figNS + figP.y * figNC + 1.53, position.z);
                transformed = vec3(figQ.x * figC + figQ.z * figS, figQ.y, figQ.z * figC - figQ.x * figS);
                transformed.x += mix(uHem.y, uHem.x, smoothstep(-0.14, 0.14, position.z)) * (1.0 - smoothstep(0.3, 1.0, position.y));`);
    };
    m.customProgramCacheKey = () => 'figure';
    return m;
}

// ---------------------------------------------------------------- two-bone limbs

const X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3(), K = new THREE.Vector3(), T = new THREE.Vector3(), PO = new THREE.Vector3();

/** A bone hanging from a point along `dir`, its flat side towards `side`. */
function bone(m, at, dir, side) {
    Y.copy(dir).negate(); X.crossVectors(Y, side);
    m.makeBasis(X, Y, side).setPosition(at);
}

/** From `root` to `goal` with bones a and b, the joint between them pushed towards `pole`. flip turns the limb's front round (arms). */
function limb(mA, mB, root, goal, a, b, pole, flip) {
    D.subVectors(goal, root);
    const d = clamp(D.length(), Math.abs(a - b) + 0.02, (a + b) * 0.9995);
    D.normalize();
    N.crossVectors(D, pole);
    if (N.lengthSq() < 1e-6) N.set(0, 0, 1); else N.normalize();
    PO.crossVectors(N, D);                                         // the pole, square to the limb
    const c = (a * a + d * d - b * b) / (2 * a * d), s = Math.sqrt(Math.max(0, 1 - c * c));
    K.copy(root).addScaledVector(D, a * c).addScaledVector(PO, a * s);
    T.copy(root).addScaledVector(D, d);
    if (flip) N.negate();
    bone(mA, root, D.subVectors(K, root).normalize(), N);
    bone(mB, K, D.subVectors(T, K).normalize(), N);
    return T;                                                      // where the limb really ends
}

// ---------------------------------------------------------------- the whole figure

const root = new THREE.Vector3(), goal = new THREE.Vector3(), pole = new THREE.Vector3(), tilt = new THREE.Matrix4(), rot = new THREE.Matrix4(), eul = new THREE.Euler();
const BALL = 0.155;   // from the ankle to where the foot leaves the ground

/** Matrices of one figure (in its own space) and what its material needs. */
export const makeFigure = () => {
    const two = () => [new THREE.Matrix4(), new THREE.Matrix4()];
    return { body: new THREE.Matrix4(), thigh: two(), shin: two(), foot: two(), upper: two(), fore: two(), hand: two(), twist: 0, head: 0, nod: 0, hem: [0, 0] };
};

/** A hand at rest: [x, y, z] from the shoulder (z outwards) and where the elbow points. (w, if set, bends the wrist, palm side first.) */
export const handPose = (x, y, z, px, py, pz) => ({ x, y, z, px, py, pz });

/** Where the hands swing to while walking: opposite the legs, the elbow closing as the hand comes forward (bent throughout when running). */
export function swingHand(out, u, v, m, side) {
    const r = running(v), a = Math.cos((u + (side ? 0 : 0.5)) * TAU), amp = m * lerp(0.1 + 0.2 * Math.min(v, 2), 0.62, r);
    const ang = 0.05 + a * amp + r * 0.25, len = lerp(0.497 - 0.03 * m * Math.max(0, a), 0.37, r);
    out.x = Math.sin(ang) * len; out.y = -Math.cos(ang) * len; out.z = 0.045 - r * 0.03 - 0.02 * m * Math.max(0, a);
    out.px = -1; out.py = -0.15; out.pz = 0.22;
    return out;
}

/**
 * Poses figure F. q: u stride (cycles: 0 = right heel touching down), v speed, m how much it walks (0 standing .. 1),
 * feet (standing: for each, how far it is turned from the body and how high it is lifted, see Walker), robed, slim, lean forward, sway to the right, breath, twist and head (turned left, radians), nod (down),
 * hands [right, left] as handPose.
 */
export function poseFigure(F, q) {
    const { u, v, m } = q, r = running(v), duty = lerp(0.62, 0.38, r), step = stepLength(v, q.robed), move = m;
    const mid = duty / 2, roll = q.robed ? 0.45 : 1;
    // The hips: lower the longer the stride, highest over the standing foot (lowest there when running), and over that foot sideways.
    const bob = Math.cos((u - mid) * 2 * TAU) * 0.016 * m * (1 - 2.4 * r);
    const hip = HIP - 0.008 - 0.045 * m * (step / 0.72) ** 2 + bob + (q.breath ?? 0);
    const sway = (q.sway ?? 0) + 0.02 * move * Math.cos((u - mid) * TAU), pelvis = 0.1 * m * Math.cos(u * TAU);
    const lean = (q.lean ?? 0) + 0.025 * m + 0.14 * r, twist = (q.twist ?? 0) - 0.13 * m * (1 + r) * Math.cos(u * TAU);
    // The trunk leans about the hips; robes hang from them.
    tilt.makeRotationFromEuler(eul.set((q.sway ?? 0) * -0.9 + 0.018 * m * Math.cos((u - mid) * TAU), 0, -lean, 'XYZ'));
    F.body.makeTranslation(0, -HIP, 0).premultiply(tilt).premultiply(rot.makeTranslation(0, hip, sway));
    F.twist = twist; F.head = (q.head ?? 0) - twist * 0.8; F.nod = q.nod ?? 0;

    for (let k = 0; k < 2; k++) {
        const s = k ? -1 : 1, w = (((u + k * 0.5) % 1) + 1) % 1, front = step * duty * 0.86, back = front - 2 * step * duty;
        let x, y = 0, pitch;
        if (w < duty) {
            // Carrying: the foot stays where it is on the ground while the body passes over it, heel first, then off the toes.
            const c = w / duty;
            x = lerp(front, back, c);
            pitch = c < 0.16 ? lerp(0.34, 0, ease(c / 0.16)) : c > 0.52 ? -lerp(0, 0.95, ((c - 0.52) / 0.48) ** 1.6) : 0;
        } else {
            const c = (w - duty) / (1 - duty);
            x = lerp(back, front, ease(c) * 0.75 + c * 0.25);
            pitch = c < 0.6 ? lerp(-0.95, 0.12, ease(c / 0.6)) : lerp(0.12, 0.34, ease((c - 0.6) / 0.4));
            y = Math.sin(Math.PI * c) * lerp(0.03, 0.16, r);
        }
        pitch *= m * roll;
        y *= m;
        x = x * m + (1 - m) * (q.stance ?? 0) * s + 0.015;
        let z = s * lerp(0.1, 0.07, m), toes = 0;
        if (q.feet && m < 1) {
            // Standing, a foot stays where it was put down while the body turns over it, until it is lifted and set down anew.
            const f = q.feet[k], c = Math.cos(toes = f.turn * (1 - m)), n = Math.sin(toes);
            [x, z] = [x * c - z * n, x * n + z * c];
            y += f.lift * (1 - m); pitch -= f.lift * 4 * (1 - m);
        }
        // The foot turns about its ball when the heel is up, about its heel when the toes are.
        const c = Math.cos(pitch), n = Math.sin(pitch);
        let ax = x, ay = SOLE + y;
        if (pitch < 0) { ax = x + BALL - (BALL * c + SOLE * n); ay = y + SOLE * c - BALL * n; }
        else { ax = x - 0.06 + 0.06 * c - SOLE * n; ay = y + SOLE * c + 0.06 * n; }
        root.set(s * 0.088 * Math.sin(-pelvis) * -1, hip, sway + s * 0.088 * Math.cos(pelvis));
        goal.set(ax, ay, z);
        const end = limb(F.thigh[k], F.shin[k], root, goal, THIGH, SHIN, pole.set(Math.cos(toes * 0.6), 0.1, s * 0.06 + Math.sin(toes * 0.6)), false);
        F.foot[k].makeRotationFromEuler(eul.set(0, -s * lerp(0.2, 0.07, m) - toes, pitch, 'YXZ')).setPosition(end);
        F.hem[k] = (ax - 0.015) * 0.78;

        // The arm, hung from the shoulder as the trunk has turned and leant.
        const h = q.hands[k], sz = s * (q.slim ? 0.142 : 0.168), ct = Math.cos(twist), st = Math.sin(twist), O = HIP;
        const spin = (vx, vy, vz, out) => out.set(vx * ct + vz * st, vy, vz * ct - vx * st);
        spin(0, SHOULDER, sz, root); root.y -= O; root.applyMatrix4(tilt); root.y += hip; root.z += sway;
        spin(h.x, h.y, s * h.z, goal).applyMatrix4(tilt).add(root);
        spin(h.px, h.py, s * h.pz, pole).applyMatrix4(tilt);
        limb(F.upper[k], F.fore[k], root, goal, UPPER, FORE, pole, true);
        // The hand goes on from the forearm, bent at the wrist.
        F.hand[k].copy(F.fore[k]);
        if (h.w) F.hand[k].multiply(rot.makeTranslation(0, -FORE, 0)).multiply(rot.makeRotationZ(h.w)).multiply(rot.makeTranslation(0, FORE, 0));
    }
    return F;
}

/** Hands the turn of waist and neck, and the swing of a robe, to the figure's material. */
export function dressFigure(F, material, robed) {
    material.userData.pose.value.set(F.twist, F.head, F.nod, 0);
    if (robed) material.userData.hem.value.set(F.hem[0], F.hem[1]);
}

// ---------------------------------------------------------------- somebody alive, frame by frame

const H = (id, k) => { const x = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));

/** Remembers one person's movement: place, speed, stride, gaze and gesture all flow from one frame into the next. */
export class Walker {
    constructor(id) {
        this.id = id; this.u = H(id, 1); this.v = 0; this.ang = NaN; this.x = NaN; this.y = 0; this.t = H(id, 2) * 30; this.head = 0; this.nod = 0; this.lean = 0; this.bend = 0;
        this.F = makeFigure(); this.poseT = 0; this.pose = 0;
        const rest = () => ({ x: 0.03, y: -0.49, z: 0.05, px: -1, py: -0.15, pz: 0.22, w: 0 });
        this.hands = [rest(), rest()]; this.want = [rest(), rest()];
        // Each foot: the way the body faced when it was put down, and the step it is taking (0..1, or -1 while it stands).
        this.feet = [0, 1].map(() => ({ ang: 0, from: 0, to: 0, step: -1, turn: 0, lift: 0 }));
        this.papers = new THREE.Matrix4();
        this.q = { hands: this.hands, feet: this.feet };
    }

    /**
     * x, y, ang: from the simulation. waiting: at the kerb, looking both ways. pose: what a police officer is doing (POSE), else 0.
     * Returns the figure; this.ang is the way it faces.
     */
    update(x, y, ang, dt, { scale = 1, waiting = false, pose = 0, robed = false, slim = false } = {}) {
        const fresh = this.x !== this.x;
        if (fresh) { this.x = x; this.y = y; this.ang = ang; this.pose = pose; for (const f of this.feet) f.ang = ang; }
        let gone = Math.hypot(x - this.x, y - this.y);
        if (gone > 2) gone = 0;                                  // put down somewhere else
        this.x = x; this.y = y;
        if (dt > 0) {
            const k = r => 1 - Math.exp(-dt * r), speed = Math.min(5, gone / dt / scale), was = this.v;
            this.t += dt;
            this.v += (speed - this.v) * k(9);
            this.ang += clamp(turnTo(this.ang, ang) * k(7), -4.2 * dt, 4.2 * dt);
            this.lean += (clamp((this.v - was) / dt * 0.035, -0.09, 0.09) - this.lean) * k(5);
            // The stride advances by the ground covered: feet and ground agree at any speed.
            this.u += gone / scale / (2 * stepLength(this.v, robed));
            if (pose !== this.pose) { this.pose = pose; this.poseT = 0; } else this.poseT += dt;
        }
        const t = this.t, q = this.q, m = ease(this.v / 0.5), idle = 1 - m, sw = Math.sin(t * 0.55) * 0.6 + Math.sin(t * 0.23 + 1) * 0.4;
        q.u = this.u; q.v = this.v; q.m = m; q.robed = robed; q.slim = slim;
        // Standing still is never quite still: weight from one leg to the other, and breath. While a foot is in the air, on the other one.
        q.sway = idle * sw * (pose === POSE.stop || pose === POSE.go || pose === POSE.salute ? 0.008 : 0.024) + this.#turnFeet(ang, m, dt) * idle;
        q.breath = Math.sin(t * 1.7) * 0.003 * idle; q.stance = (H(this.id, 3) - 0.5) * 0.09;
        q.twist = idle * Math.sin(t * 0.4 + 2) * 0.05;

        const [R, L] = this.want, act = { gaze: 0, nod: 0, bend: 0, rate: 14 };
        for (const k of [0, 1]) { swingHand(this.want[k], this.u, this.v, m, k); this.want[k].w = 0; }
        // An officer on his way somewhere walks like anybody else.
        if (isOfficer(pose) && m < 0.5) officerGesture(pose, this.poseT, t, this.id, R, L, act);
        else if (waiting) {
            // Before stepping out: left, right, left again.
            const c = (t % 5) / 5;
            act.gaze = c < 0.3 ? 1.15 : c < 0.6 ? -1.15 : c < 0.82 ? 1.05 : 0;
        } else {
            // A glance at something now and then.
            const n = Math.floor(t / 2.7), g = H(this.id, n + 10);
            act.gaze = g < (m > 0.5 ? 0.65 : 0.4) ? 0 : (H(this.id, n + 50) - 0.5) * (m > 0.5 ? 1.1 : 1.7);
        }
        if (idle > 0.6 && !pose && H(this.id, 5) < 0.4) for (const h of [R, L]) set(h, 0.2, -0.36, -0.1, -0.5, -0.3, 1);   // hands folded in front
        if (dt > 0) {
            const k = r => 1 - Math.exp(-dt * r);
            this.head += clamp((act.gaze - this.head) * k(5), -5 * dt, 5 * dt);
            this.nod += (act.nod - this.nod) * k(6); this.bend += (act.bend - this.bend) * k(4);
            // A new gesture gets under way gently: an arm has weight.
            const rate = act.rate * (pose ? 0.25 + 0.75 * ease(this.poseT / 0.35) : 1);
            for (const i of [0, 1]) reach(this.hands[i], this.want[i], fresh ? 1 : k(rate));
        }
        q.lean = this.lean + this.bend * idle; q.nod = this.nod;
        q.twist += this.head * 0.22; q.head = this.head;
        const F = poseFigure(this.F, q);
        if (pose === POSE.papers) this.papers.copy(F.hand[1]).multiply(HELD);
        return F;
    }

    /** Turning round on the spot: one foot after the other is lifted and put down facing the new way. Returns how far the weight shifts (to the right). */
    #turnFeet(ang, m, dt) {
        const [a, b] = this.feet;
        let shift = 0;
        if (m > 0.6) for (const f of this.feet) { f.ang = this.ang; f.step = -1; }
        else if (a.step < 0 && b.step < 0) {
            const la = turnTo(a.ang, ang), lb = turnTo(b.ang, ang), lag = Math.max(Math.abs(la), Math.abs(lb));
            // The foot on the side one turns to goes first; then the other one follows.
            if (lag > 0.22) {
                const f = Math.abs(la - lb) < 0.1 ? (la > 0 ? a : b) : Math.abs(la) > Math.abs(lb) ? a : b;
                f.from = f.ang; f.to = f.ang + clamp(turnTo(f.ang, ang), -0.95, 0.95); f.step = 0;
            }
        }
        for (const f of this.feet) {
            f.lift = 0;
            if (f.step >= 0) {
                f.step += dt / 0.36;
                f.ang = lerp(f.from, f.to, ease(f.step));
                f.lift = 0.06 * Math.sin(Math.PI * clamp(f.step, 0, 1));
                shift += (f === a ? -0.5 : 0.5) * f.lift;
                if (f.step >= 1) f.step = -1;
            }
            f.turn = turnTo(this.ang, f.ang);
        }
        return shift;
    }
}

/** The short way round from one direction to another. */
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const set = (h, x, y, z, px, py, pz, w = 0) => { h.x = x; h.y = y; h.z = z; h.px = px; h.py = py; h.pz = pz; h.w = w; };
/** Where a sheet of paper lies in the hand that holds it. */
const HELD = new THREE.Matrix4().makeRotationZ(Math.PI / 2 - 0.25).setPosition(0.02, -FORE - 0.14, 0);

/**
 * What a police officer does with his hands, eyes and back. T: seconds since he began, t: his own clock.
 * Hands are placed from the shoulder: forwards, up, outwards.
 */
function officerGesture(pose, T, t, id, R, L, act) {
    switch (pose) {
        case POSE.stop: {
            // Everybody stops: the right arm goes straight up, palm to the front, the whistle to his lips for a moment;
            // now and then the raised hand insists.
            const c = T % 4.2, insist = T > 2 ? bump(c, 0, 0.22, 0.3, 0.6) + bump(c, 0.6, 0.82, 0.9, 1.25) : 0;
            set(R, 0.04 + insist * 0.13, 0.5 - insist * 0.035, 0.03, 0, -0.1, 1);
            if (T > 0.15 && T < 1.5) set(L, 0.145, 0.185, -0.135, 0.5, -1, 0.7, 0.5);
            act.gaze = T < 1.5 ? 0 : Math.sin(t * 0.9) * 0.6; act.rate = 8;
            break;
        }
        case POSE.go: {
            // Go: both arms out along the road that may pass; then he beckons one side in, three sweeps of the forearm past his ear,
            // looks over to the other side and beckons that one.
            const each = 3.5, c = T < 1.1 ? -1 : (T - 1.1) % (2 * each), side = c < 0 ? -1 : c < each ? 0 : 1, w = c < 0 ? 0 : c % each;
            for (const k of [0, 1]) {
                const beat = k === side && w > 0.35 && w < 2.75 ? 0.5 - 0.5 * Math.cos((w - 0.35) / 0.8 * TAU) : 0, tired = 0.015 * Math.sin(t * 0.9 + k * 2);
                set(k ? L : R, lerp(0.02, 0.15, beat), lerp(0.03 + tired, 0.25, beat), lerp(0.5, 0.1, beat), lerp(-0.1, 0.1, beat), -1, lerp(0.15, 0.9, beat), beat * 0.7 - 0.15);
            }
            act.gaze = side < 0 ? 0 : (side ? 1 : -1) * (w < 3 ? 1.05 : 0.3); act.nod = side >= 0 && w > 0.35 && w < 2.75 ? 0.06 : 0; act.rate = 12;
            break;
        }
        case POSE.pullOver: {
            // You, over there: he holds the right hand up to the driver and shows him the verge, at his own left, with sweeps of the other arm.
            const c = T < 0.7 ? 0 : 0.5 - 0.5 * Math.cos((T - 0.7) * 3.6);
            set(R, 0.4, 0.2, 0.06, 0, -1, 0.5, -0.9);
            set(L, lerp(0.4, 0.1, c), lerp(0.06, -0.13, c), lerp(0.02, 0.47, c), -0.3, -1, 0.4, 0.2 - 0.3 * c);
            act.gaze = T % 3.5 > 2.6 ? 0.7 : 0; act.rate = 11;
            break;
        }
        case POSE.salute:
            // Good morning: the hand to the peak of the cap; then held out for the papers, bending down to the window.
            if (T < 1.35) { set(R, 0.105, 0.265, -0.035, 0.15, -0.35, 1, -0.1); act.nod = T > 0.5 ? 0.12 : 0; }
            else { set(R, 0.37, -0.1, -0.03, -0.2, -1, 0.3, 0.1); act.bend = 0.2; act.nod = 0.14; }
            act.rate = 9;
            break;
        case POSE.papers: {
            // He reads them, looks up at the driver to compare the photograph, and turns the page.
            const c = T % 3.2, up = bump(c, 1.5, 1.8, 2.2, 2.5), page = bump(c, 2.5, 2.75, 2.8, 3.1);
            set(L, 0.25, -0.2, -0.07, -0.5, -1, 0.5);
            set(R, lerp(0.25, 0.3, page), lerp(-0.22, -0.13, page), lerp(-0.06, -0.14, page), -0.5, -1, 0.5);
            act.nod = lerp(0.5, 0.08, up); act.rate = 8;
            break;
        }
        case POSE.sendOff: {
            // All in order. A look back at the traffic, then he waves the car on, the way it is heading (to his right).
            const c = T < 0.8 ? 0 : 0.5 - 0.5 * Math.cos((T - 0.8) * 5);
            if (T > 0.6) set(R, lerp(0.36, 0.08, c), lerp(-0.02, 0.02, c), lerp(-0.06, 0.48, c), -0.3, -1, 0.5, 0.5 - 0.7 * c);
            act.gaze = T < 0.75 ? 1.1 : -0.35 * c; act.rate = 11;
            break;
        }
        default: {
            // At his post: hands behind the back, or the thumbs in his belt for a change; eyes on the traffic.
            if (H(id, Math.floor(t / 13) + 90) < 0.6) for (const h of [R, L]) set(h, -0.17, -0.4, -0.1, -0.5, 0, 1);
            else for (const h of [R, L]) set(h, 0.13, -0.4, -0.02, -0.6, 0, 1);
            act.gaze = Math.sin(t * 0.37) * 0.6 + Math.sin(t * 0.83) * 0.25; act.rate = 5;
        }
    }
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), AX = new THREE.Vector3();
/** Moves a hand towards where it is wanted, round the shoulder rather than through it. */
function reach(h, w, k) {
    A.set(h.x, h.y, h.z); B.set(w.x, w.y, w.z);
    const la = A.length(), lb = B.length(), ang = A.angleTo(B);
    AX.crossVectors(A, B);
    if (AX.lengthSq() < 1e-5) AX.set(0, 0, 1);                   // straight down to straight up: by the front
    A.applyAxisAngle(AX.normalize(), ang * k).setLength(lerp(la, lb, k));
    h.x = A.x; h.y = A.y; h.z = A.z;
    h.px = lerp(h.px, w.px, k); h.py = lerp(h.py, w.py, k); h.pz = lerp(h.pz, w.pz, k); h.w = lerp(h.w, w.w ?? 0, k);
}
