// Crash damage on the cars: dents pressed into the body where it was hit, scraped paint, smoke from a
// badly hurt engine; damaged parked cars swap their shared instance for a model of their own.
// Headlight beams on the road by night, and the learner's own headlamps lighting the way.

import { THREE, S, NIGHT, hash, canvasTexture } from './core.js';
import { makeVehicle, poseVehicle, setLamps } from './actors.js';
import { hideParked } from './world.js';
import { groundBelow as groundAt } from './terrain.js';

// ---------------------------------------------------------------- dents

/**
 * Deforms a vehicle's body to its dents (car-local x forward, y right, depth in metres). The shared
 * geometries are cloned the first time, and every later version starts again from the originals.
 */
export function applyDents(v, dents) {
    const meshes = v.body.children.filter(m => m.isMesh && m.geometry?.attributes.position && m !== v.roofSign);
    for (const m of meshes) {
        if (!m.userData.orig) { m.userData.orig = m.geometry; m.geometry = m.geometry.clone(); v.dentClones = (v.dentClones ?? 0) + 1; }
        const src = m.userData.orig, geo = m.geometry;
        const sp = src.attributes.position.array, dp = geo.attributes.position.array;
        const sc = src.attributes.color?.array, dc = geo.attributes.color?.array;
        const paint = m.material === v.paintMat;
        for (let k = 0, n = sp.length / 3; k < n; k++) {
            let x = sp[k * 3], y = sp[k * 3 + 1], z = sp[k * 3 + 2];
            let push = 0, scrape = 0, ix = 0, iz = 0;
            for (const [dx, dz, d] of dents) {
                const R = 0.45 + d * 2.2;
                const dist = Math.hypot(x - dx, z - dz) + Math.max(0, y - 1.15) * 0.8;
                if (dist >= R) continue;
                const w = (1 - dist / R) ** 2;
                // Pressed in towards the middle of the car, a little uneven (crumpled metal).
                const L = Math.hypot(dx, dz) || 1;
                // Jitter keyed on the position, so the corners that faces share move together (no seams open).
                const amt = d * w * (0.75 + 0.5 * hash(x * 37, y * 37, z * 37, dx * 7, dz * 7));
                ix -= dx / L * amt; iz -= dz / L * amt;
                push += amt; scrape = Math.max(scrape, w * Math.min(1, d * 5));
            }
            dp[k * 3] = x + ix; dp[k * 3 + 1] = y - push * 0.25; dp[k * 3 + 2] = z + iz;
            if (dc && sc) {
                // Scraped paint shows grey primer and bare metal.
                const f = (paint ? 0.6 : 0.3) * scrape;
                for (let q = 0; q < 3; q++) dc[k * 3 + q] = sc[k * 3 + q] * (1 - f) + 0.36 * f;
            }
        }
        geo.attributes.position.needsUpdate = true;
        if (geo.attributes.color) geo.attributes.color.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
    }
}

/** Frees the cloned geometries of a dented vehicle. */
export function freeDents(v) {
    if (!v.dentClones) return;
    for (const m of v.body.children) if (m.userData.orig) { m.geometry.dispose(); m.geometry = m.userData.orig; delete m.userData.orig; }
    v.dentClones = 0;
}

/** Reads dents (count n at offset i of arr) into [x, y, depth] triples, and an estimate of the harm (0..1+). */
function readDents(arr, i, n) {
    const dents = [];
    let harm = 0;
    for (let k = 0; k < n; k++) {
        const d = arr[i + k * 3 + 2];
        dents.push([arr[i + k * 3], arr[i + k * 3 + 1], d]);
        harm += Math.max(0, d - 0.05) / 0.55;
    }
    return { dents, harm };
}

// ---------------------------------------------------------------- smoke

const MAX_SMOKE = 48;
let smoke = null;

function smokePool() {
    if (smoke) return smoke;
    const tex = canvasTexture(64, 64, (g, w, h) => {
        const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grd.addColorStop(0, 'rgba(255,255,255,0.8)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.3)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
    const list = [];
    for (let k = 0; k < MAX_SMOKE; k++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#5a5a5a', transparent: true, depthWrite: false, opacity: 0 }));
        s.visible = false;
        S.scene.add(s);
        list.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0 });
    }
    smoke = { list, next: 0 };
    return smoke;
}

function emitSmoke(v, harm, dt) {
    const P = smokePool();
    const rate = Math.min(14, 3 + harm * 8);   // puffs a second
    v.smokeAcc = (v.smokeAcc ?? 0) + rate * dt;
    while (v.smokeAcc >= 1) {
        v.smokeAcc -= 1;
        const p = P.list[P.next]; P.next = (P.next + 1) % MAX_SMOKE;
        // From under the bonnet: the front of the car, about 0.9 m up.
        const m = v.group.matrix.elements, fx = v.L * 0.38;
        p.s.position.set(m[12] + m[0] * fx, m[13] + 0.9, m[14] + m[2] * fx);
        p.vx = (Math.random() - 0.5) * 0.4; p.vy = 0.9 + Math.random() * 0.6; p.vz = (Math.random() - 0.5) * 0.4;
        p.life = 0; p.max = 1.6 + Math.random() * 1.2;
        p.s.material.color.set(harm > 0.9 ? '#2e2e2e' : '#6d6d6d');
        p.s.visible = true;
    }
}

function stepSmoke(dt) {
    if (!smoke) return;
    for (const p of smoke.list) {
        if (!p.s.visible) continue;
        p.life += dt;
        if (p.life >= p.max) { p.s.visible = false; continue; }
        const t = p.life / p.max;
        p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
        p.s.scale.setScalar(0.6 + t * 2.6);
        p.s.material.opacity = 0.55 * (1 - t) * Math.min(1, p.life * 6);
    }
}

// ---------------------------------------------------------------- per frame

const parkedWrecks = new Map(); // "x,y" -> { v, version }

/**
 * Applies the frame's damage: dents on traffic and the learner's car (id 0), dented parked cars,
 * smoke. Call between beginFrame and endFrame (parked wrecks write their wheels).
 */
export function updateDamage(f, t, dt) {
    const dm = f.dm ?? [], vehicles = S.actors.vehicles;
    for (let i = 0; i < dm.length;) {
        const id = dm[i], version = dm[i + 1], n = dm[i + 2];
        const v = id === 0 ? S.player : vehicles.get(id);
        const { dents, harm } = readDents(dm, i + 3, n);
        i += 3 + n * 3;
        if (!v) continue;
        if (v.dmgVersion !== version) { v.dmgVersion = version; applyDents(v, dents); }
        if (harm > 0.5 && near(v.group.position, 140)) emitSmoke(v, harm, dt);
    }

    const pd = f.pd ?? [], seen = new Set();
    for (let i = 0; i < pd.length;) {
        const x = pd[i], y = pd[i + 1], ang = pd[i + 2], color = pd[i + 3], version = pd[i + 4], n = pd[i + 5];
        const { dents } = readDents(pd, i + 6, n);
        i += 6 + n * 3;
        const key = `${x.toFixed(2)},${y.toFixed(2)}`;
        seen.add(key);
        let w = parkedWrecks.get(key);
        if (!w) {
            const v = makeVehicle(0, color, 4.2, 1.75, Math.floor(hash(x, y) * 1000));
            w = { v, version: -1, x, y, ang };
            parkedWrecks.set(key, w);
            hideParked(x, y, true);
        }
        if (w.version !== version) { w.version = version; applyDents(w.v, dents); }
        poseVehicle(w.v, x, y, ang, 0, 0, 0, groundAt(x, y), 0, 0, 0, false);
        setLamps(w.v, 0, t);
    }
    for (const [key, w] of parkedWrecks)
        if (!seen.has(key)) { freeDents(w.v); S.scene.remove(w.v.group); hideParked(w.x, w.y, false); parkedWrecks.delete(key); }
    stepSmoke(dt);
}

function near(p, r) {
    const c = S.camera.position;
    return (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < r * r;
}

export function resetDamage() {
    parkedWrecks.clear();
    smoke = null;
}

// ---------------------------------------------------------------- headlights

const MAX_BEAMS = 90;
let beams = null;

function beamMesh() {
    if (beams) return beams;
    // Two overlapping cones of light on the road ahead, brightest close to the car.
    const tex = canvasTexture(128, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        for (const cy of [h * 0.38, h * 0.62]) {
            const grd = g.createRadialGradient(0, cy, 0, 0, cy, w);
            grd.addColorStop(0, 'rgba(255,246,220,0.9)'); grd.addColorStop(0.5, 'rgba(255,240,210,0.35)'); grd.addColorStop(1, 'rgba(255,240,210,0)');
            g.save();
            g.beginPath(); g.moveTo(0, cy - 4); g.lineTo(w, cy - h * 0.42); g.lineTo(w, cy + h * 0.42); g.lineTo(0, cy + 4); g.closePath(); g.clip();
            g.fillStyle = grd; g.fillRect(0, 0, w, h);
            g.restore();
        }
    }, { srgb: true });
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
        polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 });
    const im = new THREE.InstancedMesh(geo, mat, MAX_BEAMS);
    im.count = 0; im.frustumCulled = false; im.renderOrder = -4;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    S.scene.add(im);

    // The learner's headlamps light the scene (one spot light; a pair would cost twice per pixel).
    const spot = new THREE.SpotLight('#fff2d8', 0, 95, 0.52, 0.55, 1.1);
    spot.position.set(S.player.L / 2 - 0.375, 0.75, 0);
    spot.target.position.set(30, -1.6, 0);
    S.player.group.add(spot, spot.target);
    beams = { im, spot, local: new THREE.Matrix4(), m: new THREE.Matrix4() };
    return beams;
}

/** Light cones on the road ahead of every lit vehicle near the camera, and the learner's headlamps. */
export function updateBeams(playerLights, mainBeam = false) {
    const B = beamMesh(), night = NIGHT.value;
    // Main beam reaches much further and a little higher than the dipped beam.
    B.spot.intensity = playerLights ? (mainBeam ? 48 : 26) * night : 0;
    B.spot.distance = mainBeam ? 190 : 95;
    B.spot.target.position.set(30, mainBeam ? -0.4 : -1.6, 0);
    B.im.material.opacity = Math.min(1, night * 1.1) * 0.5;
    if (night < 0.15) { B.im.count = 0; return; }
    let n = 0;
    const c = S.camera.position;
    const put = (v, far = false) => {
        if (n >= MAX_BEAMS) return;
        const p = v.group.position;
        if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 > 170 * 170) return;
        const len = far ? 34 : v.L > 6 ? 20 : 17, wid = v.W * (far ? 4.4 : 3.6);
        B.local.makeScale(len, 1, wid).setPosition(v.L / 2 - 0.3, 0.05, 0);
        B.m.multiplyMatrices(v.group.matrix, B.local);
        B.im.setMatrixAt(n++, B.m);
    };
    if (playerLights) put(S.player, mainBeam);
    for (const v of S.actors.vehicles.values()) if (v.flags & 32) put(v);
    B.im.count = n;
    B.im.instanceMatrix.needsUpdate = true;
}

export function initBeams() { beamMesh(); }
export function resetBeams() { beams = null; }
