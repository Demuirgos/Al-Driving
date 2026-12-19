// Streams the endless world around the driver. The map is cut into regions (8 x 8 blocks, 576 m);
// the region the car is in and those close by are built in full detail, the rest, two regions round, as a
// coarse LOD (16 m terrain grid, bare asphalt, plain building blocks, simple trees), and anything further away
// is taken out of the scene and its geometry freed. Builds run as generator jobs, a few
// milliseconds per frame, nearest region first, so driving on never stalls the frame for long.

import { THREE, S, Builder, addMesh } from './core.js';
import { G, RegionFetcher, regionOf, regionSize } from './worlddata.js';
import { buildTerrainTile, buildRoads, buildRoadsLod, buildCountryside, buildCountrysideLod, plantDistant } from './terrain.js';
import { buildBuildings, buildHouses, buildBuildingsLod, solidMat } from './buildings.js';
import { registerParked, unregisterParked, buildStreetTrees, buildMinaret } from './world.js';
import { buildMarkings, buildKerbs, buildParks, buildParksLod, buildStreetFurniture, buildSigns } from './streets.js';
import { buildLots, buildLotsLod } from './parking.js';
import { buildStructures } from './structures.js';
import { buildRoadside } from './roadside.js';
import { bendGroup } from './warp.js';

const FULL_EDGE = 16, LOD_EDGE = 36;   // longest straight edge left when the world is bent, metres
const LOD_R = 2, DROP_R = 3;
const FULL_IN = 230, FULL_OUT = 480;   // a region gets its full detail this near to the driver, and loses it again this far away
const LOD = 1, FULL = 2;

export function initStreamer(dotnet) {
    S.fetcher = new RegionFetcher(dotnet);
    S.regions = new Map();     // "ri,rj" -> { ri, rj, level, group, lights }
    S.job = null;
    S.streamAt = null;
}

const cheb = (a, ri, rj) => Math.max(Math.abs(a.ri - ri), Math.abs(a.rj - rj));

/** Fetches a region's data (and, for a full build, its neighbours': roads and land cross the border). */
function* fetchAround(ri, rj, r, lazy = false) {
    for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) {
            if (S.fetcher.has(ri + di, rj + dj)) continue;
            // A fetch runs .NET on this thread (tens of milliseconds in WebAssembly): distant regions
            // wait their turn, so their hitches are spread out instead of landing in a row.
            while (lazy && performance.now() - (S.lastFetch ?? 0) < FETCH_GAP) yield 'wait';
            S.fetcher.get(ri + di, rj + dj);
            S.lastFetch = performance.now();
            yield;
        }
}
const FETCH_GAP = 300;

function* fullJob(job) {
    yield* fetchAround(job.ri, job.rj, 1);
    const R = S.fetcher.get(job.ri, job.rj);
    if (!R) return;
    job.R = R;
    yield* buildTerrainTile(R, false);
    yield* buildRoads(R);
    buildStructures(R, false);
    yield;
    buildMarkings(R);
    yield;
    buildKerbs(R);
    yield;
    buildParks(R); buildStreetFurniture(R);
    buildRoadside(R);
    buildLots(R);
    job.lights = buildSigns(R);
    yield;
    job.tiles = yield* buildBuildings(R);
    buildMinaret(R);
    yield;
    buildStreetTrees(R);
    yield;
    yield* buildCountryside(R);
    yield* bendGroup(job.group, FULL_EDGE);
    yield* splitForCulling(job.group);
}

/**
 * A region's merged meshes cover 576 m: whole, they are drawn (and drawn into the shadow map) whenever
 * any corner of them is in view. Cut into 144 m tiles, the camera and the sun's shadow camera skip
 * the tiles they cannot see. Done in slices, like the rest of the build.
 */
const CHUNK = 144;
function* splitForCulling(group) {
    const meshes = group.children.filter(o => o.isMesh && !o.isInstancedMesh && !o.userData.shared && !o.userData.noSplit
        && !Array.isArray(o.material) && o.geometry.index && !o.geometry.groups.length && o.geometry.index.count >= 3 * 3000);
    for (const m of meshes) {
        const g = m.geometry;
        g.computeBoundingBox();
        const bb = g.boundingBox;
        if (bb.max.x - bb.min.x < CHUNK * 1.3 && bb.max.z - bb.min.z < CHUNK * 1.3) continue;
        const parts = yield* splitGeometry(g);
        if (parts.length < 2) continue;
        for (const pg of parts) {
            const c = new THREE.Mesh(pg, m.material);
            c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; c.renderOrder = m.renderOrder;
            c.matrixAutoUpdate = false; c.matrix.copy(m.matrix); c.name = m.name;
            if (m.customDepthMaterial) c.customDepthMaterial = m.customDepthMaterial;
            if (m.customDistanceMaterial) c.customDistanceMaterial = m.customDistanceMaterial;
            group.add(c);
        }
        m.removeFromParent();
        g.dispose();
        yield;
    }
}

function* splitGeometry(g) {
    const idx = g.index.array, pos = g.attributes.position.array, nv = g.attributes.position.count;
    const tiles = new Map();
    for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const tx = Math.floor((pos[a] + pos[b] + pos[c]) / (3 * CHUNK)), tz = Math.floor((pos[a + 2] + pos[b + 2] + pos[c + 2]) / (3 * CHUNK));
        const key = tx * 100003 + tz;
        let list = tiles.get(key);
        if (!list) tiles.set(key, list = []);
        list.push(t);
        if (t % 150000 === 0 && t) yield;
    }
    if (tiles.size < 2) return [];
    const names = Object.keys(g.attributes), remap = new Int32Array(nv).fill(-1), out = [];
    for (const list of tiles.values()) {
        const used = [];
        const index = new (nv > 65535 ? Uint32Array : Uint16Array)(list.length * 3);
        let k = 0;
        for (const t of list)
            for (let q = 0; q < 3; q++) {
                const v = idx[t + q];
                if (remap[v] < 0) { remap[v] = used.length; used.push(v); }
                index[k++] = remap[v];
            }
        const pg = new THREE.BufferGeometry();
        for (const name of names) {
            const src = g.attributes[name], n = src.itemSize, arr = new src.array.constructor(used.length * n);
            for (let i = 0; i < used.length; i++) for (let j = 0; j < n; j++) arr[i * n + j] = src.array[used[i] * n + j];
            pg.setAttribute(name, new THREE.BufferAttribute(arr, n, src.normalized));
        }
        pg.setIndex(new THREE.BufferAttribute(used.length > 65535 ? new Uint32Array(index) : index, 1));
        pg.computeBoundingSphere();
        out.push(pg);
        for (const v of used) remap[v] = -1;
        yield;
    }
    return out;
}

function* lodJob(job) {
    yield* fetchAround(job.ri, job.rj, 0, true);
    const R = S.fetcher.get(job.ri, job.rj);
    if (!R) return;
    yield* buildTerrainTile(R, true);
    buildRoadsLod(R);
    buildStructures(R, true);
    buildParksLod(R);
    const b = new Builder();
    buildBuildingsLod(R, b);
    buildCountrysideLod(R, b);
    buildLotsLod(R, b);
    if (b.count) addMesh(b.build(), solidMat(), { receive: true });
    yield;
    yield* plantDistant(R);
    yield* bendGroup(job.group, LOD_EDGE);
}

/** The nearest region that needs (re)building, or null. */
function nextJob(ri, rj, px, py) {
    const size = regionSize();
    let best = null, bd = 1e18;
    for (let dj = -LOD_R; dj <= LOD_R; dj++)
        for (let di = -LOD_R; di <= LOD_R; di++) {
            const qi = ri + di, qj = rj + dj;
            const have = S.regions.get(`${qi},${qj}`)?.level ?? 0, away = rectDist({ ri: qi, rj: qj }, px, py);
            const want = away < (have === FULL ? FULL_OUT : FULL_IN) ? FULL : LOD;
            if (have === want) continue;
            const d = Math.hypot((qi + 0.5) * size - px, (qj + 0.5) * size - py) - (want === FULL ? 1e6 : 0);
            if (d < bd) { bd = d; best = { ri: qi, rj: qj, level: want }; }
        }
    if (!best) return null;
    best.group = new THREE.Group();
    best.group.name = `region ${best.ri},${best.rj} ${best.level === FULL ? 'full' : 'lod'}`;
    best.lights = [];
    best.gen = best.level === FULL ? fullJob(best) : lodJob(best);
    return best;
}

function disposeGroup(group) {
    group.removeFromParent();
    group.traverse(o => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry && !o.userData.shared) o.geometry.dispose();
    });
}

function finish(job) {
    const key = `${job.ri},${job.rj}`;
    const old = S.regions.get(key);
    if (old) disposeGroup(old.group);
    S.scene.add(job.group);
    S.regions.set(key, { ri: job.ri, rj: job.rj, level: job.level, group: job.group, lights: job.lights, tiles: job.tiles ?? [] });
    if (job.level === FULL && job.R) registerParked(key, job.R);
}

// ---------------------------------------------------------------- houses in full, near the driver

const HOUSES_IN = 190, HOUSES_OUT = 290;
const tileDist = (t, px, py) => Math.hypot(Math.max(t.x - px, 0, px - t.x - t.size), Math.max(t.y - py, 0, py - t.y - t.size));

function* housesJob(job) {
    yield* buildHouses(job.tile);
    yield* bendGroup(job.group, FULL_EDGE);
}

/** Puts away the full houses left behind, and returns a job for the nearest square that should have them, or null. */
function nextHouses(px, py, within = HOUSES_IN) {
    let best = null, bd = within;
    for (const reg of S.regions.values())
        for (const t of reg.tiles ?? []) {
            const d = tileDist(t, px, py);
            if (t.near && d > HOUSES_OUT) { disposeGroup(t.near); t.near = null; t.far.visible = true; }
            if (!t.near && d < bd) { bd = d; best = { tile: t, reg, level: FULL }; }
        }
    if (!best) return null;
    best.group = new THREE.Group();
    best.group.name = 'houses';
    best.gen = housesJob(best);
    return best;
}

function finishHouses(job) {
    if (S.regions.get(`${job.reg.ri},${job.reg.rj}`) !== job.reg) return disposeGroup(job.group);   // gone meanwhile
    job.reg.group.add(job.group);
    job.tile.near = job.group;
    job.tile.far.visible = false;
}

/** Distance from (px, py) to the nearest point of a region. */
function rectDist(q, px, py) {
    const size = regionSize(), x0 = q.ri * size, y0 = q.rj * size;
    return Math.hypot(Math.max(x0 - px, 0, px - x0 - size), Math.max(y0 - py, 0, py - y0 - size));
}
const NEAR_START = 200;

/**
 * Runs the streamer for about `budgetMs` milliseconds. With `untilNear`, it instead blocks until every
 * region within NEAR_START metres of the driver is built in full (at the start of a drive); the rest
 * then streams in over the following frames.
 */
export function streamTick(px, py, budgetMs, untilNear = false) {
    const [ri, rj] = regionOf(px, py);
    if (!S.streamAt || S.streamAt[0] !== ri || S.streamAt[1] !== rj) {
        S.streamAt = [ri, rj];
        for (const [key, reg] of S.regions)
            if (cheb(reg, ri, rj) >= DROP_R) { disposeGroup(reg.group); S.regions.delete(key); unregisterParked(key); }
        if (S.job && cheb(S.job, ri, rj) > LOD_R) { disposeGroup(S.job.group); S.job = null; }
        S.fetcher.forget(ri, rj, DROP_R);
    }
    const t0 = performance.now();
    for (; ;) {
        // Houses near the car go first, even in the middle of a region.
        S.houses ??= nextHouses(px, py);
        if (!S.houses && !S.job) {
            S.job = nextJob(ri, rj, px, py);
            if (!S.job) return;
        }
        const job = S.houses ?? S.job;
        // Full-detail work near the car gets a bigger slice of the frame than the distant LOD ring.
        if (untilNear ? !(S.houses || job.level === FULL && rectDist(job, px, py) < NEAR_START) : performance.now() - t0 > (job.level === FULL ? budgetMs * 1.6 : budgetMs)) return;
        S.target = job.group;
        let r;
        const ts = performance.now();
        try { r = job.gen.next(); }
        catch (err) { console.error('Region build failed', job.ri, job.rj, err); r = { done: true }; }
        finally { S.target = null; }
        const took = performance.now() - ts;
        job.ms = (job.ms ?? 0) + took;
        if (took > (S.slowStep?.ms ?? 0)) S.slowStep = { ms: took, region: job.group.name, step: job.steps, meshes: job.group.children.length };   // for ?debug3d
        job.steps = (job.steps ?? 0) + 1;
        if (r.done) {
            (S.built ??= []).push([job.group.name, Math.round(job.ms)]);
            if (job === S.houses) { finishHouses(job); S.houses = null; } else { finish(job); S.job = null; }
        }
        else if (r.value === 'wait' && !untilNear) return;
    }
}

/** Every traffic light in the built regions. */
export function* allLights() {
    for (const reg of S.regions.values()) yield* reg.lights;
}

/** Settlement name of the region the driver is in ('' out of town). */
export function placeName(px, py) {
    const [ri, rj] = regionOf(px, py);
    return S.fetcher?.data.get(`${ri},${rj}`)?.name ?? '';
}

export function disposeRegions() {
    for (const j of [S.job, S.houses]) if (j) disposeGroup(j.group);
    S.job = S.houses = null;
    for (const [key, reg] of S.regions) { disposeGroup(reg.group); unregisterParked(key); }
    S.regions.clear();
}

export { G };
