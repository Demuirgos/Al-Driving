// The replay as a moving diorama (2.5D): the slab of the lesson scenes (scenes/stage.js), cut out around the learner's
// car and carried along with it over the roads of the recording. Traffic and pedestrians are the models of the live
// drive, followed from frame to frame so they glide between the recorded positions and keep their colours. The
// recording holds no buildings, so the houses and trees are made up from the road plan: the same ones every time.
// replay.js keeps the clock, the controls and the overlay; this module only draws the world.

import { THREE, Stage, C, smooth, lerp } from '../scenes/stage.js';
import { Builder, hash, shade } from './core.js';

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
    roads(st, W0);
    st.finish(env.texture);
    const sun = st.scene.children.find(o => o.isDirectionalLight);
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 600);
    const owned = [];
    const own = x => { owned.push(x); return x; };

    // ------------------------------------------------------------ scenery, built when the slab comes near it

    const solidMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.86 }));
    const winMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.1 }));
    const { items, grid } = scenery(W0);
    const shown = new Set();
    function build(it) {
        const solid = new Builder(), win = new Builder(), keep = [st.solid, st.win];
        st.solid = solid; st.win = win; st.seed = it.seed;
        if (it.kind === 'house') st.building(0, 0, it.w, it.d, it.floors, undefined, { shop: it.shop });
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

/** The recording's roads around the origin of the slab, each marked as town or country by the limit driven there. */
function plan(R) {
    const { f, at } = R;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const grow = (x, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
    for (const e of R.edges) { grow(e.ax, e.ay); grow(e.bx, e.by); }
    for (const o of at) grow(f[o + 1], f[o + 2]);
    if (!isFinite(x0)) { x0 = z0 = -50; x1 = z1 = 50; }
    const ox = (x0 + x1) / 2, oz = (z0 + z1) / 2;
    const edges = R.edges.map(e => ({ ax: e.ax - ox, az: e.ay - oz, bx: e.bx - ox, bz: e.by - oz, half: Math.max(2.5, e.half), oneWay: !!e.oneWay, town: null, rA: 0, rB: 0 }));
    // Town where the limit was mostly 60 or less while the learner drove along the road (not across it at a
    // junction); roads not driven take after the nearest one.
    const inJunction = (x, z) => R.nodes.some(n => Math.hypot(n.x - ox - x, n.y - oz - z) < Math.max(n.box, 4) + 4);
    for (let k = 0; k < at.length; k += 3) {
        const o = at[k], x = f[o + 1] - ox, z = f[o + 2] - oz, a = f[o + 3];
        if (inJunction(x, z)) continue;
        let best = null, gap = 6;
        for (const e of edges) {
            const along = Math.abs(Math.cos(a) * (e.bx - e.ax) + Math.sin(a) * (e.bz - e.az)) / (Math.hypot(e.bx - e.ax, e.bz - e.az) || 1);
            const d = toSegment(x, z, e) - e.half;
            if (along > 0.7 && d < gap) { gap = d; best = e; }
        }
        if (best) best.votes = (best.votes ?? 0) + (f[o + 5] <= 60 ? 1 : -1);
    }
    for (const e of edges) if (e.votes) e.town = e.votes > 0;
    const known = edges.filter(e => e.town !== null);
    for (const e of edges) if (e.town === null) {
        const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
        let best = null, gap = Infinity;
        for (const o of known) { const d = toSegment(mx, mz, o); if (d < gap) { gap = d; best = o; } }
        e.town = best ? best.town : true;
    }
    const nodes = R.nodes.map(n => {
        const x = n.x - ox, z = n.y - oz, meet = edges.filter(e => Math.hypot(e.ax - x, e.az - z) < 1 || Math.hypot(e.bx - x, e.bz - z) < 1);
        const r = Math.max(n.box, ...meet.map(e => e.half + 0.5), 3);
        for (const e of meet) { if (Math.hypot(e.ax - x, e.az - z) < 1) e.rA = r; else e.rB = r; }
        return { x, z, r, box: n.box, ring: !!n.ring, town: meet.some(e => e.town) || !meet.length };
    });
    return { ox, oz, w: x1 - x0 + 240, d: z1 - z0 + 240, edges, nodes };
}

/** Asphalt, pavements or verges, markings, junctions and roundabout islands, into the stage's static layers. */
function roads(st, P) {
    const strip = (e, s0, s1, o0, o1, y, color) => {
        const L = Math.hypot(e.bx - e.ax, e.bz - e.az), ux = (e.bx - e.ax) / L, uz = (e.bz - e.az) / L, nx = -uz, nz = ux;
        const p = (s, o) => [e.ax + ux * s + nx * o, y, e.az + uz * s + nz * o];
        st.flat.quad(p(s0, o0), p(s1, o0), p(s1, o1), p(s0, o1), [0, 1, 0], color);
    };
    const line = (e, s0, s1, o, w, color, dash = 0) => {
        const L = Math.hypot(e.bx - e.ax, e.bz - e.az), ux = (e.bx - e.ax) / L, uz = (e.bz - e.az) / L, nx = -uz, nz = ux;
        st.line(e.ax + ux * s0 + nx * o, e.az + uz * s0 + nz * o, e.ax + ux * s1 + nx * o, e.az + uz * s1 + nz * o, w, color, dash);
    };
    const disc = (x, z, r, y, color) => {
        for (let k = 0, n = 32; k < n; k++) {
            const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, p1 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], p2 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
            st.flat.quad([x, y, z], p1, p2, p2, [0, 1, 0], color);
        }
    };
    const circle = (x, z, r) => Array.from({ length: 28 }, (_, k) => [x + Math.cos(k / 28 * Math.PI * 2) * r, z + Math.sin(k / 28 * Math.PI * 2) * r]);

    for (const e of P.edges) {
        const L = Math.hypot(e.bx - e.ax, e.bz - e.az), h = e.half;
        if (L < 0.5) continue;
        if (e.town) strip(e, 0, L, -(h + 2.4), h + 2.4, 0.012, C.pave);
        else strip(e, 0, L, -(h + 1.4), h + 1.4, 0.012, C.sand);
        strip(e, 0, L, -h, h, 0.025, e.town ? C.asphalt : C.country);
        const a = e.rA + 0.4, b = L - e.rB - 0.4;
        if (b - a < 1) continue;
        if (e.town) for (const s of [-1, 1]) line(e, e.rA, L - e.rB, s * (h + 0.12), 0.24, C.kerb);
        else for (const s of [-1, 1]) line(e, a, b, s * (h - 0.3), 0.14, C.paint);
        if (h >= 5.2) {
            if (!e.oneWay) line(e, a, b, 0, 0.2, C.paint);
            for (const s of e.oneWay ? [0] : [-1, 1]) line(e, a, b, s * h / 2, 0.14, C.paint, 2);
        } else if (!e.oneWay) line(e, a, b, 0, 0.16, C.paint, 2);
    }
    for (const n of P.nodes) {
        if (n.town) disc(n.x, n.z, n.r + 2.4, 0.013, C.pave);
        disc(n.x, n.z, n.r, 0.028, n.town ? C.asphalt : C.country);
        if (n.ring) {
            st.plot(circle(n.x, n.z, n.box * 0.45 + 0.3), C.kerb, 0.16);
            st.plot(circle(n.x, n.z, n.box * 0.45), C.grass, 0.2);
        }
    }
}

/**
 * Houses along the town roads (a pavement in front, the door to the street), street trees, and in the country trees,
 * bushes, rocks and the odd farm. Seeded from the plan alone, so the same drive is always dressed the same way.
 */
function scenery(P) {
    const items = [], grid = new Map();
    let seed = 1;
    const rnd = () => hash(seed++, 91);
    const cell = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const corners = it => {
        if (it.kind !== 'house') return [[it.x, it.z]];
        const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const lx = a * it.w / 2, lz = b * it.d / 2; return [it.x + lx * c + lz * s, it.z - lx * s + lz * c]; });
    };
    function place(it, prev) {
        const pad = it.r * (it.kind === 'house' ? 0 : 1);
        for (const [x, z] of corners(it)) {
            for (const e of P.edges) if (toSegment(x, z, e) < e.half + (it.street ? 0.9 : e.town ? 2.5 : 1.5) + pad) return false;
            for (const n of P.nodes) if (Math.hypot(x - n.x, z - n.z) < n.r + (it.street ? 2.5 : 3) + pad) return false;
        }
        const gx = Math.floor(it.x / CELL), gz = Math.floor(it.z / CELL);
        for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++)
            for (const o of grid.get(`${a},${b}`) ?? []) if (o !== prev && Math.hypot(o.x - it.x, o.z - it.z) < o.r + it.r + 0.3) return false;
        it.seed = 1 + Math.floor(rnd() * 1e6);
        items.push(it);
        const key = cell(it.x, it.z);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(it);
        return true;
    }
    const along = (e, fn) => {
        const L = Math.hypot(e.bx - e.ax, e.bz - e.az);
        if (L < 1) return;
        const ux = (e.bx - e.ax) / L, uz = (e.bz - e.az) / L;
        for (const sg of [-1, 1]) {
            const nx = -uz * sg, nz = ux * sg;
            fn(L, (s, o) => [e.ax + ux * s + nx * o, e.az + uz * s + nz * o], Math.atan2(-nx, -nz));
        }
    };
    const house = (x, z, yaw, w, d, floors, prev) => {
        const it = { kind: 'house', x, z, yaw, w, d, floors, shop: rnd() < 0.4, r: Math.min(w, d) / 2, ext: Math.hypot(w, d) / 2, tall: 1.2 + floors * 2.9, stub: Math.min(0.4, 1.4 / (1.2 + floors * 2.9)) };
        return place(it, prev) ? it : null;
    };
    const plant = (kind, x, z, size, street = false) => place({ kind, x, z, yaw: rnd() * 6.28, size, r: street ? 0.6 : kind === 'tree' || kind === 'palm' ? 1 : 0.7, ext: 1.6, street,
        tall: kind === 'tree' || kind === 'palm' ? size * 1.1 : size, stub: kind === 'tree' || kind === 'palm' ? 0.3 : 1 });

    // Houses first, so that trees fill what is left.
    for (const e of P.edges) along(e, (L, at, yaw) => {
        if (e.town) {
            let s = e.rA + 2 + rnd() * 2, prev = null;
            while (s < L - e.rB - 4) {
                const w = 6 + rnd() * 4.5, d = 6 + rnd() * 3.5, floors = 1 + (rnd() < 0.55) + (rnd() < 0.25);
                if (s + w > L - e.rB - 2) break;
                if (rnd() < 0.12) { s += w * 0.6; prev = null; continue; }
                const [x, z] = at(s + w / 2, e.half + 2.7 + d / 2);
                prev = house(x, z, yaw, w, d, floors, prev);
                s += w + 0.4 + (rnd() < 0.3 ? rnd() * 3 : 0);
            }
        } else if (rnd() < 0.5) {
            const s = L * (0.2 + rnd() * 0.6), [x, z] = at(s, e.half + 9 + rnd() * 6);
            house(x, z, yaw, 7 + rnd() * 2, 6 + rnd(), 1, null);
        }
    });
    for (const e of P.edges) along(e, (L, at) => {
        if (e.town) {
            for (let s = e.rA + 6; s < L - e.rB - 4; s += 9 + rnd() * 6)
                if (rnd() < 0.55) { const [x, z] = at(s, e.half + 1.5); plant(rnd() < 0.2 ? 'palm' : 'tree', x, z, 2.4 + rnd() * 0.9, true); }
        } else {
            for (let s = 3; s < L - 3; s += 4 + rnd() * 7) {
                const kind = ['tree', 'bush', 'tree', 'rock', 'palm', 'bush'][Math.floor(rnd() * 6)], [x, z] = at(s, e.half + 3 + rnd() * 15);
                plant(kind, x, z, kind === 'tree' ? 2.4 + rnd() * 1.6 : kind === 'palm' ? 4 + rnd() * 2 : kind === 'rock' ? 0.4 + rnd() * 0.8 : 0.4 + rnd() * 0.5);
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
