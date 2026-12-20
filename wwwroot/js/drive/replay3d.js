// The replay as a moving diorama (2.5D): the slab of the lesson scenes (scenes/stage.js), cut out around the learner's
// car and carried along with it over the roads of the recording. Traffic and pedestrians are the models of the live
// drive, followed from frame to frame so they glide between the recorded positions and keep their colours. The roads
// are drawn as the recording says they were built (motorways, toll plazas, bumps, cameras, crossings, bridges, tunnels)
// with the buildings that stood along them; only trees and bushes are made up. Older recordings have only the plan of
// the roads: their houses are made up too.
// replay.js keeps the clock, the controls and the overlay; this module only draws the world.

import { THREE, Stage, C, smooth, lerp } from '../scenes/stage.js';
import { Builder, hash, shade, WALL_COLORS } from './core.js';

const FOV = 26, EL = 0.72, AZ = -0.42, ZOOM = 1.08;
const AREA = 2100;      // m² of slab shown, whatever the shape of the window
const CELL = 24;        // grid of the scenery, m
const TYPES = ['car', 'truck', 'ambulance', 'wreck', 'bus', 'taxi', 'scooter', 'van', 'tractor', 'cart', 'moto', 'police', 'bicycle'];
const SEVERITY = { minor: '#f4b400', serious: '#e8590c', eliminatory: '#d62828', pass: '#2fbf71' };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Distance from (x, z) to the centre line of road e. */
function toSegment(x, z, e) {
    const dx = e.bx - e.ax, dz = e.bz - e.az, L2 = dx * dx + dz * dz;
    const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - e.ax) * dx + (z - e.az) * dz) / L2)) : 0;
    return Math.hypot(x - e.ax - dx * u, z - e.az - dz * u);
}

/**
 * Starts the 2.5D view in host (the element around the overlay canvas) for the parsed recording R of replay.js.
 * Returns { render(t), rotate(dx), dispose() }, or null when the browser has no WebGL.
 */
export function create(host, R) {
    const canvas = document.createElement('canvas');
    canvas.className = 'replay-gl';
    let gl;
    try { gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { console.warn('The 2.5D replay needs WebGL.', e); return null; }
    host.append(canvas);
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    const planes = [0, 1, 2, 3].map(() => new THREE.Plane());
    gl.clippingPlanes = planes;            // the cut faces of the slab
    const env = studio(gl);

    const { f, at } = R;
    const W0 = plan(R);
    const st = new Stage({ size: [W0.w, W0.d], ground: C.grass, T: 1e6 });
    const roofs = roads(st, W0);
    const { items, grid } = scenery(W0, R, st);
    st.finish(env.texture);
    const sun = st.scene.children.find(o => o.isDirectionalLight);
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 600);
    const owned = [];
    const own = x => { owned.push(x); return x; };

    // ------------------------------------------------------------ scenery, built when the slab comes near it

    const solidMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.86 }));
    const winMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.1 }));
    // The roofs of the toll plazas, see-through so that the car under them stays in sight.
    if (roofs.count) {
        const roof = new THREE.Mesh(own(roofs.build()), own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide })));
        roof.renderOrder = 5;
        st.scene.add(roof);
    }
    const shown = new Set();
    function build(it) {
        const solid = new Builder(), win = new Builder(), keep = [st.solid, st.win];
        st.solid = solid; st.win = win; st.seed = it.seed;
        if (it.kind === 'house') st.building(0, 0, it.w, it.d, it.floors, it.color, { shop: it.shop });
        else st[it.kind](0, 0, it.size);
        [st.solid, st.win] = keep;
        const g = new THREE.Group();
        g.position.set(it.x, 0, it.z); g.rotation.y = it.yaw;
        for (const [b, m, cast] of [[solid, solidMat, true], [win, winMat, false]]) if (b.count) {
            const mesh = new THREE.Mesh(own(b.build()), m);
            mesh.castShadow = cast; mesh.receiveShadow = true;
            g.add(mesh);
        }
        st.scene.add(g);
        return g;
    }

    // ------------------------------------------------------------ the learner, traffic and people

    const tracks = follow(R);
    const me = { x: 0, z: 0, a: 0, v: 0, s: 0, turn: 0, vis: 1, brake: false, left: false, right: false, hazard: false };
    // The learner's own vehicle (school car, motorcycle, scooter, truck, bus…), as the live drive builds it.
    const V = R.vehicle, M = V.model;
    const learnerType = M >= 7 && M <= 11 ? 'learnerMoto' : M === 5 || M === 12 ? 'learnerTruck' : M === 6 || M === 13 ? 'learnerBus' : 'learner';
    st.car({ you: true, type: learnerType, model: M, length: V.length, width: V.width, scale: 1, lights: false, live: () => me, brake: () => me.brake, left: () => me.left, right: () => me.right, hazard: () => me.hazard });
    const live = new Map(), spare = new Map();
    let stamp = 0;
    function actor(tid, key, make) {
        let a = live.get(tid);
        if (!a) {
            a = spare.get(key)?.pop() ?? make();
            a.key = key;
            live.set(tid, a);
        }
        a.seen = stamp;
        return a.slot;
    }
    const vehicle = (kind, L, tid) => {
        const color = Math.floor(hash(tid, 3) * 8), id = Math.floor(hash(tid, 5) * 3), length = Math.round(L * 10) / 10;
        return actor('v' + tid, `v${kind}|${color}|${id}|${length}`, () => {
            const slot = { x: 0, z: 0, a: 0, v: 0, s: 0, turn: 0, vis: 0, brake: false };
            st.car({ type: TYPES[kind] ?? 'car', color, id, length, scale: 1, lights: false, live: () => slot, brake: () => slot.brake });
            return { slot };
        });
    };
    const walker = (kind, tid) => {
        const outfit = kind === 2 ? 6 : Math.floor(hash(tid, 7) * 6), child = kind === 1;
        return actor('p' + tid, `p${outfit}|${child}`, () => {
            const slot = { x: 0, z: 0, a: 0, v: 0, s: 0, vis: 0 };
            st.walker({ outfit, id: tid % 9, child, scale: 1.15, live: () => slot });
            return { slot };
        });
    };

    // ------------------------------------------------------------ teaching layer: the path driven and the faults

    const N = 102, trailPos = new Float32Array(N * 2 * 3), trailIdx = [];
    for (let k = 0; k < N - 1; k++) { const a = k * 2; trailIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const trailGeo = own(new THREE.BufferGeometry());
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setIndex(trailIdx);
    const trail = new THREE.Mesh(trailGeo, own(new THREE.MeshBasicMaterial({ color: C.mint, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    trail.frustumCulled = false; trail.renderOrder = 2;
    st.scene.add(trail);

    const ringGeo = own(new THREE.RingGeometry(1.1, 1.5, 36).rotateX(-Math.PI / 2));
    const poleGeo = own(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0));
    const headGeo = own(new THREE.SphereGeometry(0.42, 16, 12).translate(0, 2.85, 0));
    const poleMat = own(new THREE.MeshStandardMaterial({ color: '#5b6269', roughness: 0.6 }));
    const sevMats = {};
    const pins = (at.length ? R.events : []).filter(e => SEVERITY[e.sev]).map(e => {
        const m = sevMats[e.sev] ??= own(new THREE.MeshBasicMaterial({ color: SEVERITY[e.sev], transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
        const g = new THREE.Group(), ring = new THREE.Mesh(ringGeo, m), pole = new THREE.Mesh(poleGeo, poleMat), head = new THREE.Mesh(headGeo, m);
        ring.position.y = 0.08; ring.renderOrder = 3; pole.castShadow = true;
        g.add(ring, pole, head);
        const [x, z] = learnerAt(e.t);
        g.position.set(x, 0, z);
        st.scene.add(g);
        return { g, head, t: e.t, x, z };
    });

    // ------------------------------------------------------------ the slab's window, its cut faces and the camera

    const skirtMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    const skirt = new THREE.Mesh(undefined, skirtMat);
    skirt.receiveShadow = true;
    st.scene.add(skirt);
    let W = 50, D = 40, cx = 0, cz = 0, placed = false, az = 0, view = null, size = '', last = performance.now();
    const eye = new THREE.Vector3(), look = new THREE.Vector3();

    function resize() {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
        const key = `${w}x${h}|${az}`;
        if (key === size) return;
        const resized = !size.startsWith(`${w}x${h}|`);
        size = key;
        if (resized) {
            gl.setPixelRatio(1);
            gl.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            // A wide window shows a long slab, a tall one a deeper one: the same area of road either way.
            const ratio = Math.max(0.55, Math.min(1.9, camera.aspect * 1.07));
            W = Math.sqrt(AREA * ratio); D = AREA / W;
            skirt.geometry?.dispose();
            skirt.geometry = sides(W, D);
            const r = Math.hypot(W, D) / 2 + 6;
            Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 5 });
            sun.shadow.camera.updateProjectionMatrix();
            sun.userData.r = r;
        }
        view = framing(W, D, camera.aspect, AZ + az);
    }

    const placedBefore = it => it.cut !== undefined && shown.has(it);

    /** How much of something of half-size e at (x, z) is on the slab: 1 inside, 0 off it. */
    const onSlab = (x, z, e) => smooth(Math.min(W / 2 - Math.abs(x - cx), D / 2 - Math.abs(z - cz)) / e);

    function learnerAt(t) {
        const k = frameAt(t), i = at[k], j = at[Math.min(at.length - 1, k + 1)], span = f[j] - f[i];
        const u = span > 0 ? Math.max(0, Math.min(1, (t - f[i]) / span)) : 0;
        return [lerp(f[i + 1], f[j + 1], u) - W0.ox, lerp(f[i + 2], f[j + 2], u) - W0.oz];
    }

    function frameAt(t) {
        let lo = 0, hi = at.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (f[at[mid]] <= t) lo = mid; else hi = mid - 1;
        }
        return lo;
    }

    function render(t) {
        const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        resize();
        if (!at.length) { gl.render(st.scene, camera); return; }
        const k = frameAt(t), k2 = Math.min(at.length - 1, k + 1), i = at[k], j = at[k2], span = f[j] - f[i];
        const u = span > 0 ? Math.max(0, Math.min(1, (t - f[i]) / span)) : 0;

        // The learner.
        const ds = tracks.me[k2] - tracks.me[k];
        me.x = lerp(f[i + 1], f[j + 1], u) - W0.ox; me.z = lerp(f[i + 2], f[j + 2], u) - W0.oz;
        me.a = f[i + 3] + wrap(f[j + 3] - f[i + 3]) * u;
        me.s = lerp(tracks.me[k], tracks.me[k2], u);
        me.v = lerp(f[i + 4], f[j + 4], u) / 3.6;
        me.turn = Math.abs(ds) > 0.05 ? wrap(f[j + 3] - f[i + 3]) / Math.max(0.3, Math.abs(ds)) * Math.sign(ds) : 0;
        const flags = f[i + 7] | 0, signal = f[i + 6];
        me.brake = !!(flags & 1); me.hazard = !!(flags & 4); me.left = signal < 0; me.right = signal > 0;

        // The window follows a little ahead of the car; a jump (a seek) moves it at once.
        const tx = me.x + Math.cos(me.a) * 4, tz = me.z + Math.sin(me.a) * 4;
        if (!placed || Math.hypot(tx - cx, tz - cz) > 25) { cx = tx; cz = tz; placed = true; }
        else { const q = Math.min(1, dt * 2.5); cx += (tx - cx) * q; cz += (tz - cz) * q; }
        planes[0].set(new THREE.Vector3(1, 0, 0), -(cx - W / 2));
        planes[1].set(new THREE.Vector3(-1, 0, 0), cx + W / 2);
        planes[2].set(new THREE.Vector3(0, 0, 1), -(cz - D / 2));
        planes[3].set(new THREE.Vector3(0, 0, -1), cz + D / 2);
        skirt.position.set(cx, 0, cz);
        const r = sun.userData.r;
        sun.position.set(cx - r * 0.75, r * 1.35, cz + r * 0.6);
        sun.target.position.set(cx, 0, cz);
        sun.target.updateMatrixWorld();

        // Scenery on the slab rises out of it; what leaves it sinks back. Whatever stands between the camera and the
        // learner's car is cut down to a stub, so the car never goes out of sight behind a house.
        const now2 = new Set(), fx = Math.sin(AZ + az), fz = Math.cos(AZ + az), cut = Math.min(1, dt * 5);
        for (let gx = Math.floor((cx - W / 2) / CELL); gx <= Math.floor((cx + W / 2) / CELL); gx++)
            for (let gz = Math.floor((cz - D / 2) / CELL); gz <= Math.floor((cz + D / 2) / CELL); gz++)
                for (const it of grid.get(`${gx},${gz}`) ?? []) {
                    const v = onSlab(it.x, it.z, it.ext);
                    if (v < 0.02) continue;
                    it.obj ??= build(it);
                    it.obj.visible = true;
                    const dx = it.x - me.x, dz = it.z - me.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
                    const hides = along > -it.ext * 0.3 && along - it.ext < 1.2 * it.tall + 2 && side < it.ext + 4;
                    it.cut = placedBefore(it) ? it.cut + ((hides ? it.stub : 1) - it.cut) * cut : hides ? it.stub : 1;
                    it.obj.scale.set(lerp(0.6, 1, v), v * it.cut, lerp(0.6, 1, v));
                    now2.add(it);
                }
        for (const it of shown) if (!now2.has(it)) { it.obj.visible = false; it.cut = undefined; }
        shown.clear();
        for (const it of now2) shown.add(it);

        // Traffic and people, between the two frames around t.
        stamp++;
        const span0 = k > 0 ? f[i] - f[at[k - 1]] : span;
        const nv = f[i + 8] | 0, np = f[i + 9] | 0;
        for (let n = 0; n < nv; n++) {
            const q = i + 10 + n * 6, tid = tracks.vt[k][n], m = tracks.vt[k2].indexOf(tid), p = k > 0 ? tracks.vt[k - 1].indexOf(tid) : -1;
            const qj = m >= 0 ? j + 10 + m * 6 : q, s0 = tracks.vs[k][n], s1 = m >= 0 ? tracks.vs[k2][m] : s0;
            const slot = vehicle(f[q + 5] | 0, f[q + 3], tid);
            slot.x = lerp(f[q], f[qj], u) - W0.ox; slot.z = lerp(f[q + 1], f[qj + 1], u) - W0.oz;
            slot.a = f[q + 2] + wrap(f[qj + 2] - f[q + 2]) * u;
            slot.s = lerp(s0, s1, u);
            slot.v = span > 0 ? (s1 - s0) / span : 0;
            const v0 = p >= 0 && span0 > 0 ? (s0 - tracks.vs[k - 1][p]) / span0 : slot.v;
            slot.brake = slot.v < 0.3 || (span > 0 && (slot.v - v0) / span < -1.5);
            slot.turn = s1 - s0 > 0.05 ? wrap(f[qj + 2] - f[q + 2]) / Math.max(0.3, s1 - s0) : 0;
            slot.vis = onSlab(slot.x, slot.z, f[q + 3] * 0.55);
        }
        for (let n = 0; n < np; n++) {
            const q = i + 10 + nv * 6 + n * 3, tid = tracks.pt[k][n], m = tracks.pt[k2].indexOf(tid);
            const qj = m >= 0 ? j + 10 + (f[j + 8] | 0) * 6 + m * 3 : q, s0 = tracks.ps[k][n], s1 = m >= 0 ? tracks.ps[k2][m] : s0;
            const slot = walker(f[q + 2] | 0, tid);
            slot.x = lerp(f[q], f[qj], u) - W0.ox; slot.z = lerp(f[q + 1], f[qj + 1], u) - W0.oz;
            slot.a = m >= 0 ? tracks.pa[k][n] + wrap(tracks.pa[k2][m] - tracks.pa[k][n]) * u : tracks.pa[k][n];
            slot.s = lerp(s0, s1, u);
            slot.v = span > 0 ? (s1 - s0) / span : 0;
            slot.vis = onSlab(slot.x, slot.z, 0.8);
        }
        for (const [tid, a] of live) if (a.seen !== stamp) {
            a.slot.vis = 0;
            live.delete(tid);
            if (!spare.has(a.key)) spare.set(a.key, []);
            spare.get(a.key).push(a);
        }

        // The last 20 s driven, as a ribbon on the road.
        const k0 = Math.max(0, k - (N - 2)), pts = [];
        for (let q = k0; q <= k; q++) pts.push([f[at[q] + 1] - W0.ox, f[at[q] + 2] - W0.oz]);
        pts.push([me.x, me.z]);
        for (let q = 0; q < pts.length; q++) {
            const a = pts[Math.max(0, q - 1)], b = pts[Math.min(pts.length - 1, q + 1)];
            let dx = b[0] - a[0], dz = b[1] - a[1];
            const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
            const o = q * 6, w = 0.3;
            trailPos.set([pts[q][0] - dz * w, 0.07, pts[q][1] + dx * w, pts[q][0] + dz * w, 0.07, pts[q][1] - dx * w], o);
        }
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.setDrawRange(0, Math.max(0, pts.length - 1) * 6);

        // The faults: a pin where each happened, bobbing while it is the moment shown.
        for (const p of pins) {
            const v = onSlab(p.x, p.z, 2);
            p.g.visible = v > 0.02;
            if (!p.g.visible) continue;
            const now = t > p.t - 0.4 && t < p.t + 2.6;
            p.g.scale.setScalar(v * (now ? 1.25 : 1));
            p.head.position.y = now ? Math.abs(Math.sin(t * 5)) * 0.5 : 0;
        }

        st.update(t);
        eye.set(view.eye[0] + cx, view.eye[1], view.eye[2] + cz);
        look.set(view.look[0] + cx, view.look[1], view.look[2] + cz);
        camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(look);
        gl.render(st.scene, camera);
    }

    return {
        render,
        /** Turns the slab under the camera (radians), from a drag across the view. */
        rotate(d) { az = Math.max(-1.2, Math.min(1.2, az + d)); },
        dispose() {
            for (const it of items) it.obj = null;
            st.dispose();
            for (const o of owned) o.dispose?.();
            skirt.geometry?.dispose();
            env.dispose();
            gl.dispose(); gl.forceContextLoss();
            canvas.remove();
        }
    };
}

// ---------------------------------------------------------------- the plan: roads in slab coordinates

const ZONE = { city: 0, rural: 1, mountain: 2, motorway: 3 };
const STRUCTURE = { none: 0, bridge: 1, viaduct: 2, tunnelA: 3, tunnelB: 4 };
const CONTROL = { none: 0, stop: 1, yield: 2, light: 3 };
const LANE_W = 3.5;
// The toll plaza, as City.Roadside.cs builds it.
const TOLL = { half: 15.4, full: 12, taper: 28, island: 7, lanes: 3, laneW: 3.2, islandW: 1.6 };
const tollLaneLat = k => 0.55 + TOLL.islandW + TOLL.laneW / 2 + k * (TOLL.laneW + TOLL.islandW);
const tollHalfAt = (e, s) => {
    const d = Math.abs(s - e.toll);
    if (d <= TOLL.full) return TOLL.half;
    if (d >= TOLL.taper) return e.half;
    const t = (TOLL.taper - d) / (TOLL.taper - TOLL.full);
    return e.half + (TOLL.half - e.half) * t * t * (3 - 2 * t);
};

/**
 * The recording's roads around the origin of the slab. A recording of version 2 says how each road is built; for an older
 * one, a road is town where the limit was mostly 60 or less while the learner drove along it, and the rest is guessed.
 */
function plan(R) {
    const { f, at } = R;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const grow = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
    for (const e of R.edges) { grow(e.ax, e.ay); grow(e.bx, e.by); }
    for (const o of at) grow(f[o + 1], f[o + 2]);
    if (!isFinite(x0)) { x0 = z0 = -50; x1 = z1 = 50; }
    const ox = (x0 + x1) / 2, oz = (z0 + z1) / 2;
    const edges = R.edges.map(e => {
        const ax = e.ax - ox, az = e.ay - oz, bx = e.bx - ox, bz = e.by - oz, L = Math.hypot(bx - ax, bz - az) || 1;
        const r = { ax, az, bx, bz, L, ux: (bx - ax) / L, uz: (bz - az) / L, half: Math.max(R.detail ? 1.5 : 2.5, e.half), oneWay: !!e.oneWay, rA: 0, rB: 0 };
        if (R.detail) Object.assign(r, {
            zone: e.zone, lanes: Math.max(1, e.lanes), shoulder: e.shoulder, median: e.median, cross: e.cross, bump: e.bump, camera: e.camera,
            cameraSide: e.cameraSide, toll: e.toll, structure: e.structure, noOvertake: !!(e.flags & 1), slip: !!(e.flags & 2)
        });
        else Object.assign(r, { zone: null, lanes: e.half >= 5.2 ? 2 : 1, median: 0, cross: null, bump: null, camera: null, toll: null, structure: 0 });
        return r;
    });
    if (!R.detail) {
        const inJunction = (x, z) => R.nodes.some(n => Math.hypot(n.x - ox - x, n.y - oz - z) < Math.max(n.box, 4) + 4);
        for (let k = 0; k < at.length; k += 3) {
            const o = at[k], x = f[o + 1] - ox, z = f[o + 2] - oz, a = f[o + 3];
            if (inJunction(x, z)) continue;
            let best = null, gap = 6;
            for (const e of edges) {
                const along = Math.abs(Math.cos(a) * e.ux + Math.sin(a) * e.uz), d = toSegment(x, z, e) - e.half;
                if (along > 0.7 && d < gap) { gap = d; best = e; }
            }
            if (best) best.votes = (best.votes ?? 0) + (f[o + 5] <= 60 ? 1 : -1);
        }
        const known = edges.filter(e => e.votes);
        for (const e of edges) {
            if (e.votes) { e.zone = e.votes > 0 ? ZONE.city : ZONE.rural; continue; }
            let best = null, gap = Infinity;
            for (const o of known) { const d = toSegment((e.ax + e.bx) / 2, (e.az + e.bz) / 2, o); if (d < gap) { gap = d; best = o; } }
            e.zone = best && best.votes < 0 ? ZONE.rural : ZONE.city;
        }
        for (const e of edges) e.shoulder = e.zone === ZONE.city ? 2.4 : 1.4;
    }
    for (const e of edges) {
        e.town = e.zone === ZONE.city;
        e.ground = e.structure === STRUCTURE.none;      // bridges, viaducts and tunnels have no pavement or verge
    }
    const nodes = R.nodes.map(n => {
        const x = n.x - ox, z = n.y - oz, meet = edges.filter(e => Math.hypot(e.ax - x, e.az - z) < 1 || Math.hypot(e.bx - x, e.bz - z) < 1);
        const r = Math.max(n.box, ...meet.map(e => e.half + 0.5), 3);
        for (const e of meet) { if (Math.hypot(e.ax - x, e.az - z) < 1) e.rA = r; else e.rB = r; }
        return { x, z, r, box: n.box, ring: !!n.ring, control: n.control ?? 0, meet, town: R.detail ? n.zone === ZONE.city : meet.some(e => e.town) || !meet.length,
            motorway: meet.length > 0 && meet.every(e => e.zone === ZONE.motorway), pave: Math.max(0, ...meet.filter(e => e.town && e.ground).map(e => e.shoulder)) };
    });
    const tolls = edges.filter(e => e.toll !== null).map(e => ({ x: e.ax + e.ux * e.toll, z: e.az + e.uz * e.toll }));
    return { ox, oz, w: x1 - x0 + 240, d: z1 - z0 + 240, edges, nodes, tolls, detail: R.detail };
}

/** A point of road e: s m from A, o m to the right of A -> B. */
const onEdge = (e, s, o) => [e.ax + e.ux * s - e.uz * o, e.az + e.uz * s + e.ux * o];

/**
 * Asphalt, pavements or verges, markings, junctions, roundabout islands and what stands on the road (booths, bumps,
 * cameras, rails, parapets, tunnel mouths), into the stage's static layers. Returns the see-through roofs of the toll
 * plazas, drawn apart so that they never hide the car.
 */
function roads(st, P) {
    const roofs = new Builder();
    // A band along e from s0 to s1 between offsets o0(s) and o1(s) (numbers or functions of s).
    const band = (e, s0, s1, o0, o1, y, color, step = 0) => {
        const f0 = typeof o0 === 'function' ? o0 : () => o0, f1 = typeof o1 === 'function' ? o1 : () => o1;
        const n = step ? Math.max(1, Math.ceil((s1 - s0) / step)) : 1;
        for (let k = 0; k < n; k++) {
            const a = s0 + (s1 - s0) * k / n, b = s0 + (s1 - s0) * (k + 1) / n;
            const p = (s, o) => { const [x, z] = onEdge(e, s, o); return [x, y, z]; };
            st.flat.quad(p(a, f0(a)), p(b, f0(b)), p(b, f1(b)), p(a, f1(a)), [0, 1, 0], color);
        }
    };
    const line = (e, s0, s1, o, w, color, dash = 0) => {
        if (s1 - s0 < 0.5) return;
        const [x0, z0] = onEdge(e, s0, o), [x1, z1] = onEdge(e, s1, o);
        st.line(x0, z0, x1, z1, w, color, dash);
    };
    // A box standing on road e: centred s along it and o across, l long, w wide, h high, lifted by y.
    const box = (e, s, o, l, w, h, color, y = 0) => {
        const [x, z] = onEdge(e, s, o);
        st.solid.box(x, y + h / 2, z, l, h, w, color, -Math.atan2(e.uz, e.ux));
    };
    const disc = (x, z, r, y, color) => {
        for (let k = 0, n = 32; k < n; k++) {
            const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, p1 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], p2 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
            st.flat.quad([x, y, z], p1, p2, p2, [0, 1, 0], color);
        }
    };
    const circle = (x, z, r) => Array.from({ length: 28 }, (_, k) => [x + Math.cos(k / 28 * Math.PI * 2) * r, z + Math.sin(k / 28 * Math.PI * 2) * r]);

    for (const e of P.edges) {
        const { L, half: h } = e;
        if (L < 0.5) continue;
        const motorway = e.zone === ZONE.motorway, toll = e.toll !== null;
        const halfAt = toll ? s => tollHalfAt(e, s) : () => h, step = toll ? 1.5 : 0;
        const asphalt = e.structure >= STRUCTURE.tunnelA ? shade(C.asphalt, -0.25) : e.town ? C.asphalt : motorway ? shade(C.asphalt, 0.04) : C.country;
        // Beside the carriageway: a pavement in town, a verge out of it, nothing on a bridge, a viaduct or in a tunnel.
        if (e.ground) {
            const side = e.town ? e.shoulder : Math.max(1.2, Math.min(3, e.shoulder || 1.4));
            const color = e.town ? C.pave : motorway ? C.dry : C.sand;
            band(e, 0, L, s => -halfAt(s) - side, s => halfAt(s) + side, 0.012, color, step);
        }
        band(e, 0, L, s => -halfAt(s), s => halfAt(s), 0.025, asphalt, step);
        const a = e.rA + 0.4, b = L - e.rB - 0.4;
        if (b - a < 1) continue;
        // Kerbs in town.
        if (e.town && e.ground) for (const sg of [-1, 1]) line(e, e.rA, L - e.rB, sg * (h + 0.12), 0.24, C.kerb);
        // The plaza's stretch has its own markings: the lanes are kept apart by the islands.
        const plaza = toll ? [e.toll - TOLL.taper, e.toll + TOLL.taper] : null;
        const runs = plaza ? [[a, Math.min(b, plaza[0])], [Math.max(a, plaza[1]), b]] : [[a, b]];
        for (const [s0, s1] of runs) {
            if (s1 - s0 < 1) continue;
            const n = e.lanes, inner = e.median;
            if (e.oneWay) {
                const w = 2 * h / n;
                for (let k = 1; k < n; k++) line(e, s0, s1, -h + k * w, 0.14, C.paint, motorway ? 3 : 2);
                if (!e.town) for (const sg of [-1, 1]) line(e, s0, s1, sg * (h - 0.3), 0.14, C.paint);
            } else {
                for (const sg of [-1, 1]) {
                    for (let k = 1; k < n; k++) line(e, s0, s1, sg * (inner + k * LANE_W), 0.14, C.paint, motorway ? 3 : 2);
                    // Edge lines out of town; on a motorway, the hard shoulder's line.
                    if (motorway) line(e, s0, s1, sg * Math.min(h - 0.2, inner + n * LANE_W + 0.1), 0.18, C.paint);
                    else if (!e.town) line(e, s0, s1, sg * (h - 0.3), 0.14, C.paint);
                    if (inner > 0.2) line(e, s0, s1, sg * (inner + 0.15), 0.14, C.paint);
                }
                if (inner > 0.2) {
                    // The central reservation: a concrete barrier on the motorway, a planted strip on a boulevard.
                    if (motorway || inner < 0.9) box(e, (s0 + s1) / 2, 0, s1 - s0, 0.5, 0.8, '#b9bcbd');
                    else { band(e, s0, s1, -inner, inner, 0.03, C.kerb); band(e, s0 + 0.3, s1 - 0.3, -inner + 0.25, inner - 0.25, 0.16, C.grass); box(e, (s0 + s1) / 2, 0, s1 - s0, inner * 2, 0.15, C.kerb); }
                } else line(e, s0, s1, 0, 0.16, C.paint, e.noOvertake ? 0 : 2);
            }
        }
        // Guard rails along the motorway, out of the plaza and the junctions.
        if (motorway && e.ground && !e.slip) for (const [s0, s1] of runs) for (const sg of [-1, 1]) {
            if (s1 - s0 < 4) continue;
            const o = sg * (h + 0.7), n = Math.max(1, Math.round((s1 - s0) / 4));
            for (let k = 0; k <= n; k++) box(e, s0 + (s1 - s0) * k / n, o, 0.12, 0.12, 0.75, '#8d949a');
            box(e, (s0 + s1) / 2, o, s1 - s0, 0.08, 0.28, '#c3c9cd', 0.45);
        }
        // Parapets on a bridge or a viaduct (with its piers), walls and a mouth for a tunnel.
        if (e.structure === STRUCTURE.bridge || e.structure === STRUCTURE.viaduct) {
            for (const sg of [-1, 1]) box(e, L / 2, sg * (h + 0.25), L - e.rA - e.rB, 0.4, 0.9, '#d8d2c4', 0);
            if (e.structure === STRUCTURE.viaduct) for (let s = e.rA + 8; s < L - e.rB - 4; s += 18) box(e, s, 0, 1.4, h * 1.4, 0.35, '#c9c3b5');
        } else if (e.structure >= STRUCTURE.tunnelA) {
            for (const sg of [-1, 1]) box(e, L / 2, sg * (h + 0.3), L - e.rA - e.rB, 0.5, 1.4, '#8f949a');
            const s = e.structure === STRUCTURE.tunnelA ? e.rA + 1 : L - e.rB - 1;
            box(e, s, 0, 1.2, 2 * h + 2, 0.9, '#7d8389', 4.6);
            for (const sg of [-1, 1]) box(e, s, sg * (h + 0.55), 1.2, 1.1, 4.6, '#7d8389');
        }
        // A zebra crossing.
        if (e.cross !== null) for (let o = -h + 0.55; o < h - 0.2; o += 1.05) line(e, e.cross - 1.5, e.cross + 1.5, o, 0.55, C.paint);
        // A speed bump: a low hump striped yellow and black.
        if (e.bump !== null) for (let o = -h, k = 0; o < h - 0.05; o += 0.7, k++) box(e, e.bump, o + 0.35, 1.6, 0.7, 0.08, k % 2 ? '#262626' : '#f2c230', 0.02);
        // A speed camera on its pole, at the right of the traffic it watches.
        if (e.camera !== null && e.cameraSide) {
            const o = (e.cameraSide === 1 ? 1 : -1) * (h + 1.2);
            box(e, e.camera, o, 0.16, 0.16, 3.2, '#9aa0a6');
            box(e, e.camera, o, 0.9, 0.55, 0.6, '#3a3f45', 3.2);
            box(e, e.camera, o - Math.sign(o) * 0.2, 0.25, 0.1, 0.25, '#ffb21f', 3.35);
        }
        // A toll plaza: islands between the booth lanes, a booth on each, a roof over them on pillars.
        if (toll) {
            const s = e.toll;
            for (const sg of [-1, 1]) for (let k = 0; k < TOLL.lanes; k++) {
                const o = sg * (tollLaneLat(k) - TOLL.laneW / 2 - TOLL.islandW / 2);
                box(e, s, o, TOLL.island * 2, TOLL.islandW, 0.22, '#d6d1c6');
                for (const end of [-1, 1]) box(e, s + end * (TOLL.island - 0.4), o, 0.8, TOLL.islandW + 0.02, 0.24, '#f2c230');
                box(e, s, o, 2.2, 1.25, 2.4, '#f4f3ef', 0.22);
                box(e, s, o + sg * 0.64, 1.6, 0.04, 0.9, C.glass, 1.2);
                box(e, s, o, 2.5, 1.5, 0.2, '#2f8f83', 2.62);
                for (const end of [-1, 1]) box(e, s + end * 5, o, 0.4, 0.4, 5.6, '#e4e2dc');
            }
            for (const sg of [-1, 1]) for (let k = 0; k < TOLL.lanes; k++) {
                // A barrier arm past the booths in the direction of travel: traffic keeps right.
                const o = sg * tollLaneLat(k), sb = s + sg * 2.5;
                box(e, sb, o - sg * 1.5, 0.15, 0.15, 1.1, '#d9d9d9');
                for (let q = 0; q < 4; q++) box(e, sb, o - sg * (1.1 - q * 0.75), 0.1, 0.75, 0.1, q % 2 ? '#ffffff' : '#d62828', 1.0);
            }
            const ang = -Math.atan2(e.uz, e.ux), [cx, cz] = onEdge(e, s, 0);
            roofs.box(cx, 5.85, cz, 12, 0.5, TOLL.half * 2 + 1, '#f4f3ef', ang);
            for (const end of [-1, 1]) { const [x, z] = onEdge(e, s + end * 6, 0); roofs.box(x, 5.75, z, 0.3, 0.8, TOLL.half * 2 + 1.2, '#2f8f83', ang); }
        }
    }
    for (const n of P.nodes) {
        if (n.town && n.pave) disc(n.x, n.z, n.r + n.pave, 0.013, C.pave);
        disc(n.x, n.z, n.r, 0.028, n.town ? C.asphalt : n.motorway ? shade(C.asphalt, 0.04) : C.country);
        if (n.ring) {
            st.plot(circle(n.x, n.z, n.box * 0.45 + 0.3), C.kerb, 0.16);
            st.plot(circle(n.x, n.z, n.box * 0.45), C.grass, 0.2);
        }
        // Stop and give-way lines across the lanes that come in.
        if ((n.control === CONTROL.stop || n.control === CONTROL.yield) && !n.ring) for (const e of n.meet) {
            if (e.oneWay) continue;
            const atA = Math.hypot(e.ax - n.x, e.az - n.z) < 1, s = atA ? n.r + 0.3 : e.L - n.r - 0.3;
            const [o0, o1] = atA ? [-e.half + 0.2, -e.median - 0.1] : [e.median + 0.1, e.half - 0.2];
            const [x0, z0] = onEdge(e, s, o0), [x1, z1] = onEdge(e, s, o1);
            st.line(x0, z0, x1, z1, n.control === CONTROL.stop ? 0.45 : 0.3, C.paint, n.control === CONTROL.yield ? 0.5 : 0);
        }
    }
    return roofs;
}

/**
 * What stands beside the roads. A recording of version 2 has the buildings that were there: each slab of a town block
 * becomes a row of houses facing its street, as the live drive draws it, and parks are lawns with trees. Trees, bushes
 * and rocks fill the country and line the town pavements, but never stand on a road, a toll plaza or a building. An older
 * recording has no buildings: houses are made up along its town roads. Seeded from the recording alone, so the same drive
 * is always dressed the same way.
 */
function scenery(P, R, st) {
    const items = [], grid = new Map();
    let seed = 1;
    const rnd = () => hash(seed++, 91);
    const cell = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const corners = it => {
        if (it.kind !== 'house') return [[it.x, it.z]];
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const lx = a * it.w / 2, lz = b * it.d / 2; return [it.x + lx * c + lz * s, it.z - lx * s + lz * c]; });
    };
    const add = it => {
        it.seed = 1 + Math.floor(rnd() * 1e6);
        items.push(it);
        const key = cell(it.x, it.z);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(it);
    };
    function place(it, prev) {
        const pad = it.r * (it.kind === 'house' ? 0 : 1);
        for (const [x, z] of corners(it)) {
            for (const e of P.edges) if (toSegment(x, z, e) < e.half + (it.street ? 0.9 : e.town ? 2.5 : 1.5) + pad) return false;
            for (const n of P.nodes) if (Math.hypot(x - n.x, z - n.z) < n.r + (it.street ? 2.5 : 3) + pad) return false;
            for (const t of P.tolls) if (Math.hypot(x - t.x, z - t.z) < TOLL.taper + 8) return false;
        }
        const gx = Math.floor(it.x / CELL), gz = Math.floor(it.z / CELL);
        for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++)
            for (const o of grid.get(`${a},${b}`) ?? []) if (o !== prev && Math.hypot(o.x - it.x, o.z - it.z) < o.r + it.r + 0.3) return false;
        add(it);
        return true;
    }
    const along = (e, fn) => {
        if (e.L < 1) return;
        for (const sg of [-1, 1]) fn(e.L, (s, o) => onEdge(e, s, o * sg), Math.atan2(e.uz * sg, -e.ux * sg));
    };
    const houseItem = (x, z, yaw, w, d, floors, color) => {
        floors = Math.max(1, Math.min(4, floors));
        return { kind: 'house', x, z, yaw, w, d, floors, color, shop: rnd() < 0.4, r: Math.min(w, d) / 2, ext: Math.hypot(w, d) / 2, tall: 1.2 + floors * 2.9, stub: Math.min(0.4, 1.4 / (1.2 + floors * 2.9)) };
    };
    const plant = (kind, x, z, size, street = false) => place({ kind, x, z, yaw: rnd() * 6.28, size, r: street ? 0.6 : kind === 'tree' || kind === 'palm' ? 1 : 0.7, ext: 1.6, street,
        tall: kind === 'tree' || kind === 'palm' ? size * 1.1 : size, stub: kind === 'tree' || kind === 'palm' ? 0.3 : 1 });
    /** How far the nearest road's kerb is from (x, z). */
    const toRoad = (x, z) => Math.min(Infinity, ...P.edges.map(e => toSegment(x, z, e) - e.half));

    if (P.detail) {
        for (const b of R.buildings) {
            const [bx, by, w, h, color, kind, floors, angle] = b;
            const cx = bx + w / 2 - P.ox, cz = by + h / 2 - P.oz, c = Math.cos(angle), s = Math.sin(angle);
            const U = [c, s], V = [-s, c];
            if (kind === 1) {
                // A park: a lawn behind a low kerb, with a few trees on it.
                const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [cx + U[0] * p * w / 2 + V[0] * q * h / 2, cz + U[1] * p * w / 2 + V[1] * q * h / 2]);
                st.patch(pts, shade(C.grass, 0.05), 0.03);
                const n = Math.min(12, Math.floor(w * h / 120));
                for (let k = 0; k < n; k++) {
                    const p = (rnd() - 0.5) * (w - 3), q = (rnd() - 0.5) * (h - 3);
                    plant(rnd() < 0.25 ? 'palm' : 'tree', cx + U[0] * p + V[0] * q, cz + U[1] * p + V[1] * q, 2.6 + rnd() * 1.6);
                }
                continue;
            }
            // The side that faces a street: the row of houses opens on it.
            const sides = [[V, h, w], [[-V[0], -V[1]], h, w], [U, w, h], [[-U[0], -U[1]], w, h]];
            let best = sides[0], gap = Infinity;
            for (const side of sides) {
                const [F, deep] = side, d = toRoad(cx + F[0] * (deep / 2 + 3), cz + F[1] * (deep / 2 + 3));
                if (d < gap) { gap = d; best = side; }
            }
            const [F, deep, long] = best, Rw = [F[1], -F[0]];      // along the row: the front turned a quarter
            const n = kind === 0 ? Math.max(1, Math.round(long / 8)) : 1, wide = long / n, d = Math.min(deep, kind === 0 ? 12 : deep);
            const yaw = Math.atan2(F[0], F[1]);
            for (let k = 0; k < n; k++) {
                const along = -long / 2 + (k + 0.5) * wide, back = deep / 2 - d / 2;
                const it = houseItem(cx + Rw[0] * along + F[0] * back, cz + Rw[1] * along + F[1] * back, yaw, wide - 0.15, d,
                    kind === 2 ? Math.min(floors, 2) : floors, WALL_COLORS[Math.abs(Math.round(color) + k * 3) % WALL_COLORS.length]);
                add(it);
            }
        }
    } else {
        // Houses first, so that trees fill what is left.
        for (const e of P.edges) along(e, (L, at, yaw) => {
            if (e.town) {
                let s = e.rA + 2 + rnd() * 2, prev = null;
                while (s < L - e.rB - 4) {
                    const w = 6 + rnd() * 4.5, d = 6 + rnd() * 3.5, floors = 1 + (rnd() < 0.55) + (rnd() < 0.25);
                    if (s + w > L - e.rB - 2) break;
                    if (rnd() < 0.12) { s += w * 0.6; prev = null; continue; }
                    const [x, z] = at(s + w / 2, e.half + 2.7 + d / 2), it = houseItem(x, z, yaw, w, d, floors);
                    prev = place(it, prev) ? it : null;
                    s += w + 0.4 + (rnd() < 0.3 ? rnd() * 3 : 0);
                }
            } else if (rnd() < 0.5) {
                const s = L * (0.2 + rnd() * 0.6), [x, z] = at(s, e.half + 9 + rnd() * 6);
                place(houseItem(x, z, yaw, 7 + rnd() * 2, 6 + rnd(), 1), null);
            }
        });
    }
    for (const e of P.edges) along(e, (L, at) => {
        if (!e.ground) return;
        if (e.town) {
            for (let s = e.rA + 6; s < L - e.rB - 4; s += 9 + rnd() * 6)
                if (rnd() < 0.55) { const [x, z] = at(s, e.half + Math.min(1.5, e.shoulder * 0.55)); plant(rnd() < 0.2 ? 'palm' : 'tree', x, z, 2.4 + rnd() * 0.9, true); }
        } else {
            const motorway = e.zone === ZONE.motorway, rocky = e.zone === ZONE.mountain;
            const kinds = rocky ? ['rock', 'tree', 'rock', 'bush', 'rock'] : motorway ? ['tree', 'bush', 'tree', 'palm'] : ['tree', 'bush', 'tree', 'rock', 'palm', 'bush'];
            for (let s = 3; s < L - 3; s += (motorway ? 7 : 4) + rnd() * 7) {
                const kind = kinds[Math.floor(rnd() * kinds.length)], [x, z] = at(s, e.half + (motorway ? 6 : 3) + rnd() * 15);
                plant(kind, x, z, kind === 'tree' ? 2.4 + rnd() * 1.6 : kind === 'palm' ? 4 + rnd() * 2 : kind === 'rock' ? 0.4 + rnd() * (rocky ? 1.4 : 0.8) : 0.4 + rnd() * 0.5);
            }
        }
    });
    return { items, grid };
}

// ---------------------------------------------------------------- road users from frame to frame

/**
 * The recording lists the road users of each frame without names. Each one is matched to the nearest of its kind in
 * the frame before, so it keeps an identity (a track) for its colour, its motion between frames and its distance
 * travelled (which turns the wheels and the legs). Also the learner's distance, frame by frame.
 */
function follow(R) {
    const { f, at } = R;
    const vt = [], vs = [], pt = [], ps = [], pa = [], me = new Float32Array(at.length);
    let next = 1, prevV = [], prevP = [], dist = 0;
    const vS = new Map(), pS = new Map(), pA = new Map();
    const match = (cur, prev, ok, max) => {
        const pairs = [];
        for (let c = 0; c < cur.length; c++) for (let p = 0; p < prev.length; p++) {
            if (!ok(cur[c], prev[p])) continue;
            const d = Math.hypot(cur[c].x - prev[p].x, cur[c].y - prev[p].y);
            if (d < max) pairs.push([d, c, p]);
        }
        pairs.sort((a, b) => a[0] - b[0]);
        const usedC = new Set(), usedP = new Set();
        for (const [d, c, p] of pairs) {
            if (usedC.has(c) || usedP.has(p)) continue;
            usedC.add(c); usedP.add(p);
            cur[c].tid = prev[p].tid; cur[c].d = d;
        }
        for (const c of cur) if (!c.tid) { c.tid = next++; c.d = 0; }
    };
    for (let k = 0; k < at.length; k++) {
        const o = at[k], nv = f[o + 8] | 0, np = f[o + 9] | 0;
        if (k > 0) {
            const q = at[k - 1], d = Math.hypot(f[o + 1] - f[q + 1], f[o + 2] - f[q + 2]);
            dist += (f[o + 7] | 0) & 8 ? -d : d;
        }
        me[k] = dist;
        const cv = [], cp = [];
        for (let n = 0, q = o + 10; n < nv; n++, q += 6) cv.push({ x: f[q], y: f[q + 1], kind: f[q + 5] | 0, L: f[q + 3], tid: 0 });
        for (let n = 0, q = o + 10 + nv * 6; n < np; n++, q += 3) cp.push({ x: f[q], y: f[q + 1], kind: f[q + 2] | 0, tid: 0 });
        match(cv, prevV, (a, b) => a.kind === b.kind && Math.abs(a.L - b.L) < 0.3, 9);
        match(cp, prevP, (a, b) => a.kind === b.kind, 2.5);
        vt.push(Int32Array.from(cv, c => c.tid));
        vs.push(Float32Array.from(cv, c => { const s = (vS.get(c.tid) ?? 0) + c.d; vS.set(c.tid, s); return s; }));
        pt.push(Int32Array.from(cp, c => c.tid));
        ps.push(Float32Array.from(cp, c => { const s = (pS.get(c.tid) ?? 0) + c.d; pS.set(c.tid, s); return s; }));
        pa.push(Float32Array.from(cp, c => {
            const was = prevP.find(p => p.tid === c.tid);
            let a = pA.get(c.tid) ?? hash(c.tid, 11) * 6.28;
            if (was && Math.hypot(c.x - was.x, c.y - was.y) > 0.03) a = Math.atan2(c.y - was.y, c.x - was.x);
            pA.set(c.tid, a);
            return a;
        }));
        prevV = cv; prevP = cp;
        // Forget the tracks that have gone, so the maps stay small on a long drive.
        if (k % 50 === 0) for (const m of [vS, pS, pA]) for (const id of m.keys()) if (!cv.some(c => c.tid === id) && !cp.some(c => c.tid === id)) m.delete(id);
    }
    return { vt, vs, pt, ps, pa, me };
}

// ---------------------------------------------------------------- lighting and framing

/** The soft studio sky of the lesson scenes, for reflections on paint and glass. */
function studio(gl) {
    const sky = new THREE.Scene(), dome = new THREE.SphereGeometry(10, 24, 16), col = [], p = dome.attributes.position;
    const low = new THREE.Color('#b59c78'), mid = new THREE.Color('#e9eef0'), top = new THREE.Color('#6fa3d8'), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) / 10; c.copy(mid).lerp(u < 0 ? low : top, smooth(Math.abs(u) * 1.6)); col.push(c.r, c.g, c.b); }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    sky.add(new THREE.Mesh(dome, m));
    const pmrem = new THREE.PMREMGenerator(gl), target = pmrem.fromScene(sky, 0.02, 0.1, 50);
    pmrem.dispose(); dome.dispose(); m.dispose();
    return target;
}

/** The cut faces of a slab W by D: a dark crust, then earth, just inside the clipping planes. */
function sides(W, D) {
    const b = new Builder(), X = W / 2 - 0.03, Z = D / 2 - 0.03;
    const bands = [[0, -0.45, shade(C.grass, -0.16)], [-0.45, -1.1, C.earth], [-1.1, -2.2, C.earthDark]];
    const side = (a, c, n) => { for (const [y0, y1, col] of bands) b.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], n, col); };
    side([-X, Z], [X, Z], [0, 0, 1]); side([-X, -Z], [X, -Z], [0, 0, -1]);
    side([-X, -Z], [-X, Z], [-1, 0, 0]); side([X, -Z], [X, Z], [1, 0, 0]);
    return b.build();
}

/** Camera eye and target (relative to the slab's centre) that fit a W by D slab seen from azimuth az, as the lessons do. */
function framing(W, D, aspect, az) {
    const X = W / 2, Z = D / 2, tv = Math.tan(FOV * Math.PI / 360), th = tv * aspect;
    const fw = [Math.sin(az) * Math.cos(EL), Math.sin(EL), Math.cos(az) * Math.cos(EL)];
    const r = [Math.cos(az), 0, -Math.sin(az)], u = [-Math.sin(az) * Math.sin(EL), Math.cos(EL), -Math.cos(az) * Math.sin(EL)];
    const pts = [];
    for (const x of [-X, X]) for (const z of [-Z, Z]) for (const y of [-2.2, 4]) pts.push([x, y, z]);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let dist = 60, dy = 0, dx = 0;
    for (let k = 0; k < 6; k++) {
        dist = Math.max(...pts.map(p => dot(p, fw) + Math.max(Math.abs(dot(p, r) - dx) / th, Math.abs(dot(p, u) - dy) / tv))) * 1.02;
        const ys = pts.map(p => (dot(p, u) - dy) / (dist - dot(p, fw))), xs = pts.map(p => (dot(p, r) - dx) / (dist - dot(p, fw)));
        dy += (Math.max(...ys) + Math.min(...ys)) / 2 * dist * 0.9; dx += (Math.max(...xs) + Math.min(...xs)) / 2 * dist * 0.9;
    }
    dist /= ZOOM;
    const look = [r[0] * dx + u[0] * dy, u[1] * dy, r[2] * dx + u[2] * dy];
    return { look, eye: [look[0] + fw[0] * dist, look[1] + fw[1] * dist, look[2] + fw[2] * dist] };
}
