// The full map: the whole route and everything around it. The streamed world (G.N, G.E) ends a few regions from the
// driver, so the map asks .NET for its own light version of every region in view, nearest first, and keeps it.

import { G, FEATURE, ST, isTunnel, regionKey, regionSize } from './worlddata.js';
import { bendFrame, traceLine, toWorld } from './warp.js';

const LOAD_MS = 25;      // per frame while the map fills in (the drive is paused)
const BEND = 100;        // how far the bends carry a region's corner from where its middle puts it

const states = new WeakMap();

export function drawRouteOverview(canvas, frame, dotnet) {
    if (!canvas || !frame?.p || !frame.r || frame.r.length < 2) return;
    frame = bendFrame(frame);

    let state = states.get(canvas);
    if (!state) {
        state = { lastDraw: 0, ctx: canvas.getContext('2d'), user: null, moved: 0 };
        states.set(canvas, state);
        listen(canvas, state);
    }

    const now = performance.now();
    if (state.missing?.length) loadRegions(state, dotnet, now + LOAD_MS);
    // Redrawn ten times a second, and every frame while the map is being moved.
    if (now - state.lastDraw < 100 && now - state.moved > 300) return;
    state.lastDraw = now;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
    }
    state.dpr = dpr;

    const ctx = state.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.fillStyle = '#101820';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);

    // The view that fits the route, the car and the destination; the player may then move and zoom it (state.user).
    const route = frame.r;
    let minX = route[0], maxX = route[0], minY = route[1], maxY = route[1];
    for (let i = 2; i + 1 < route.length; i += 2) {
        minX = Math.min(minX, route[i]);
        maxX = Math.max(maxX, route[i]);
        minY = Math.min(minY, route[i + 1]);
        maxY = Math.max(maxY, route[i + 1]);
    }
    minX = Math.min(minX, frame.p[0], frame.d?.[0] ?? frame.p[0]);
    maxX = Math.max(maxX, frame.p[0], frame.d?.[0] ?? frame.p[0]);
    minY = Math.min(minY, frame.p[1], frame.d?.[1] ?? frame.p[1]);
    maxY = Math.max(maxY, frame.p[1], frame.d?.[1] ?? frame.p[1]);

    const pad = 24 * dpr;
    const mapWidth = Math.max(1, pixelWidth - pad * 2);
    const mapHeight = Math.max(1, pixelHeight - pad * 2);
    const fit = Math.min(mapWidth / Math.max(1, maxX - minX), mapHeight / Math.max(1, maxY - minY));
    state.fit = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale: fit };
    const v = state.user ?? state.fit;
    state.view = { cx: v.cx, cy: v.cy, scale: v.scale, w: pixelWidth, h: pixelHeight };
    const { cx, cy, scale } = state.view;
    const X = x => pixelWidth / 2 + (x - cx) * scale;
    const Y = y => pixelHeight / 2 + (y - cy) * scale;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Land and roads are drawn once per view, as the regions come in. While the map moves the last drawing is shifted
    // and stretched to follow; it is drawn again for the new view once the map has stood still for a moment.
    const L = state.laid;
    const same = L && L.w === pixelWidth && L.h === pixelHeight && L.cx === cx && L.cy === cy && L.scale === scale;
    if (!same && (!L || L.w !== pixelWidth || L.h !== pixelHeight || now - state.moved > 180)) {
        state.laid = { ...state.view };
        state.land = layer(pixelWidth, pixelHeight);
        state.roads = layer(pixelWidth, pixelHeight);
        const x0 = cx - pixelWidth / 2 / scale, y0 = cy - pixelHeight / 2 / scale;
        state.todo = regionsIn(x0, y0, pixelWidth / scale, pixelHeight / scale, frame.p);
        state.missing = state.todo.filter(r => !G.map.has(r.key));
    }
    const R = state.laid;
    const RX = x => R.w / 2 + (x - R.cx) * R.scale, RY = y => R.h / 2 + (y - R.cy) * R.scale;
    state.todo = state.todo.filter(r => {
        const m = G.map.get(r.key);
        if (m) drawRegion(state.land, state.roads, r, m, RX, RY, R.scale, dpr);
        return !m;
    });
    const k = scale / R.scale;
    ctx.setTransform(k, 0, 0, k, pixelWidth / 2 - (pixelWidth / 2 + (cx - R.cx) * R.scale) * k, pixelHeight / 2 - (pixelHeight / 2 + (cy - R.cy) * R.scale) * k);
    ctx.drawImage(state.land.canvas, 0, 0);
    ctx.drawImage(state.roads.canvas, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    ctx.strokeStyle = '#409cff';
    ctx.lineWidth = Math.max(3 * dpr, 6 * scale);
    ctx.beginPath();
    ctx.moveTo(X(route[0]), Y(route[1]));
    for (let i = 2; i + 1 < route.length; i += 2) ctx.lineTo(X(route[i]), Y(route[i + 1]));
    ctx.stroke();

    if (frame.d?.length) {
    const [dx, dy] = frame.d;
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath();
    ctx.arc(X(dx), Y(dy), 7 * dpr, 0, Math.PI * 2);
    ctx.fill();
    }

    ctx.save();
    ctx.translate(X(frame.p[0]), Y(frame.p[1]));
    ctx.rotate(frame.p[2] ?? 0);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#c8102e';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(9 * dpr, 0);
    ctx.lineTo(-6 * dpr, -5 * dpr);
    ctx.lineTo(-3 * dpr, 0);
    ctx.lineTo(-6 * dpr, 5 * dpr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // A scale bar, and a way back to the whole route once the map has been moved.
    drawScale(ctx, scale, dpr, pixelHeight);
    if (state.user) {
        ctx.font = `600 ${12 * dpr}px system-ui, sans-serif`;
        const label = canvas.dataset.recentre || '⟲';
        const w = ctx.measureText(label).width + 20 * dpr, h = 28 * dpr, bx = pixelWidth - w - 10 * dpr, by = 10 * dpr;
        state.reset = { x: bx / dpr, y: by / dpr, w: w / dpr, h: h / dpr };
        ctx.fillStyle = 'rgba(16, 24, 32, 0.85)'; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = dpr;
        ctx.beginPath(); ctx.roundRect(bx, by, w, h, 8 * dpr); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e8eef3'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, bx + w / 2, by + h / 2);
    } else state.reset = null;
}

/** A bar of a round length (10 m, 20 m, 50 m, ... 50 km) in the bottom-left corner. */
function drawScale(ctx, scale, dpr, H) {
    const want = 110 * dpr / scale;
    const step = 10 ** Math.floor(Math.log10(want)), m = [5, 2, 1].map(f => f * step).find(v => v <= want) ?? step;
    const w = m * scale, x = 14 * dpr, y = H - 16 * dpr;
    ctx.strokeStyle = '#e8eef3'; ctx.lineWidth = 2 * dpr; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(x, y - 6 * dpr); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y - 6 * dpr); ctx.stroke();
    ctx.fillStyle = '#e8eef3'; ctx.font = `600 ${11 * dpr}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + 4 * dpr, y - 3 * dpr);
    ctx.lineCap = 'round';
}

// ---------------------------------------------------------------- moving the map: drag, wheel, pinch, keys

const MIN_ZOOM = 0.5, MAX_SCALE = 8;   // from half the fitted view out, to 8 px a metre in

/** Zooms by f about a point of the canvas (CSS pixels), keeping what is under it in place. */
function zoomAt(state, f, sx, sy) {
    const v = state.view, fit = state.fit, dpr = state.dpr ?? 1;
    if (!v || !fit) return;
    const scale = Math.min(MAX_SCALE * dpr, Math.max(fit.scale * MIN_ZOOM, v.scale * f));
    const px = sx * dpr - v.w / 2, py = sy * dpr - v.h / 2;
    const wx = v.cx + px / v.scale, wy = v.cy + py / v.scale;
    setView(state, wx - px / scale, wy - py / scale, scale);
}
function panBy(state, dx, dy) {
    const v = state.view, dpr = state.dpr ?? 1;
    if (v) setView(state, v.cx - dx * dpr / v.scale, v.cy - dy * dpr / v.scale, v.scale);
}
function setView(state, cx, cy, scale) {
    state.user = { cx, cy, scale };
    state.view = { ...state.view, cx, cy, scale };
    state.moved = performance.now();
}
function recentre(state) { state.user = null; state.moved = performance.now(); }

function listen(canvas, state) {
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    const pts = new Map();
    let pinch = null, downAt = null;
    const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const onReset = ([x, y]) => { const b = state.reset; return b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; };
    canvas.addEventListener('pointerdown', e => {
        const p = local(e);
        if (onReset(p)) { recentre(state); return; }
        canvas.setPointerCapture(e.pointerId);
        pts.set(e.pointerId, p);
        downAt = p;
        canvas.style.cursor = 'grabbing';
        if (pts.size === 2) {
            const [a, b] = [...pts.values()];
            pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
        }
    });
    canvas.addEventListener('pointermove', e => {
        const prev = pts.get(e.pointerId);
        if (!prev) { canvas.style.cursor = onReset(local(e)) ? 'pointer' : 'grab'; return; }
        const p = local(e);
        pts.set(e.pointerId, p);
        if (pts.size >= 2 && pinch) {
            // Two fingers: zoom by how far apart they are, about the point between them, and move with it.
            const [a, b] = [...pts.values()];
            const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
            panBy(state, (p[0] - prev[0]) / 2, (p[1] - prev[1]) / 2);
            if (pinch.d > 0) zoomAt(state, d / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
            pinch.d = d;
        } else panBy(state, p[0] - prev[0], p[1] - prev[1]);
    });
    const up = e => {
        pts.delete(e.pointerId);
        if (pts.size < 2) pinch = null;
        if (!pts.size) canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        const [x, y] = local(e);
        zoomAt(state, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), x, y);
    }, { passive: false });
    canvas.addEventListener('dblclick', e => { e.preventDefault(); const [x, y] = local(e); if (!onReset([x, y])) zoomAt(state, 2, x, y); });
}

function layer(width, height) {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const ctx = c.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return ctx;
}

/** The regions that show in a rectangle of the world, nearest to the driver first. */
function regionsIn(x0, y0, w, h, p) {
    const size = regionSize(), out = [], reach = size / 2 + BEND;
    for (let rj = Math.floor(y0 / size) - 1; rj <= Math.floor((y0 + h) / size) + 1; rj++)
        for (let ri = Math.floor(x0 / size) - 1; ri <= Math.floor((x0 + w) / size) + 1; ri++) {
            const [x, y] = toWorld((ri + 0.5) * size, (rj + 0.5) * size);
            if (x < x0 - reach || x > x0 + w + reach || y < y0 - reach || y > y0 + h + reach) continue;
            out.push({ ri, rj, key: regionKey(ri, rj), d: Math.hypot(x - p[0], y - p[1]) });
        }
    return out.sort((a, b) => a.d - b.d);
}

/** Fetches what is missing until the time is up (City.MapOf). */
function loadRegions(state, dotnet, until) {
    do {
        const r = state.missing.shift(), bytes = dotnet.invokeMethod('MapRegion', r.ri, r.rj);
        if (bytes) G.map.set(r.key, new Float64Array(bytes.slice().buffer));
    } while (state.missing.length && performance.now() < until);
}

function drawRegion(land, roads, { ri, rj }, m, X, Y, scale, dpr) {
    const B = G.block, RS = G.RS;
    for (let k = 0; k < RS * RS; k++) {
        if (!m[k]) continue;
        const ci = ri * RS + k % RS, cj = rj * RS + Math.floor(k / RS), river = m[k] === FEATURE.river, u0 = river ? 0.2 : 0, u1 = 1 - u0;
        land.fillStyle = land.strokeStyle = river ? '#2f6f92' : '#3f6b3d';
        land.lineWidth = 1;   // closes the seams between blocks
        land.beginPath();
        [[u0, 0], [u1, 0], [u1, 1], [u0, 1]].forEach(([u, v], q) => { const [x, y] = toWorld((ci + u) * B, (cj + v) * B); q ? land.lineTo(X(x), Y(y)) : land.moveTo(X(x), Y(y)); });
        land.closePath();
        land.fill();
        land.stroke();
    }
    for (let i = RS * RS; i < m.length; i += 7) {
        const st = m[i + 4], half = m[i + 6];
        roads.strokeStyle = st === ST.viaduct ? '#f0b84a' : m[i + 5] === 3 ? '#c9d2dc' : '#697987';
        roads.setLineDash(isTunnel({ st }) ? [3 * dpr, 5 * dpr] : []);
        roads.lineWidth = Math.max(dpr, Math.min(4 * dpr, half * 2 * scale));
        roads.beginPath();
        traceLine(roads, m[i], m[i + 1], m[i + 2], m[i + 3], X, Y);
        roads.stroke();
    }
}

/** Keys while the full map is open: arrows move it, + and - zoom, 0 or Home fits the route again. True if the key was used. */
export function overviewKey(canvas, e) {
    const state = canvas && states.get(canvas);
    if (!state) return false;
    const step = 60, w = canvas.clientWidth / 2, h = canvas.clientHeight / 2;
    const act = { ArrowLeft: () => panBy(state, step, 0), ArrowRight: () => panBy(state, -step, 0), ArrowUp: () => panBy(state, 0, step), ArrowDown: () => panBy(state, 0, -step),
        '+': () => zoomAt(state, 1.4, w, h), '=': () => zoomAt(state, 1.4, w, h), '-': () => zoomAt(state, 1 / 1.4, w, h), '0': () => recentre(state), Home: () => recentre(state) }[e.key];
    if (!act) return false;
    e.preventDefault();
    act();
    return true;
}
