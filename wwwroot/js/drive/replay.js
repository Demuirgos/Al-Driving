// Replay of a finished drive, for the debrief: the learner's car, the traffic and pedestrians around it and the roads it
// used, from the recording Simulation.ReplayBytes() makes (one frame every 0.2 s). Two views: a moving diorama in 2.5D
// (replay3d.js, WebGL behind the overlay canvas) and the flat top-down map drawn here. This module keeps the clock and
// draws the overlay (time, speed, the time bar with the faults) over either.

const VEHICLE_COLOURS = {
    0: '#9aa7b4', 1: '#c78a3b', 2: '#f2f2f2', 3: '#6b7480', 4: '#d9a520', 5: '#e6c229', 6: '#8bc3e8',
    7: '#b9c2cc', 8: '#4f8a3a', 9: '#8a6a45', 10: '#e07a5f', 11: '#2a4d8f', 12: '#5ec27a'
};
const PED_COLOURS = ['#f4d35e', '#ff9f1c', '#a0785a'];
const SEVERITY_COLOURS = { minor: '#f4b400', serious: '#e8590c', eliminatory: '#d62828', pass: '#2fbf71' };

const VIEW_KEY = 'eldriving.replayView';
let R = null;

/**
 * Parses the recording and starts drawing it. events: [{ t, sev }] for the marks on the time bar. vehicle: { model,
 * length, width } of what the learner drove (a CarModel of the live drive), or null for the school car. Opens in the
 * view the learner chose last (2.5D at first); returns the view it could open: '3d' or '2d'.
 */
export async function load(canvas, bytes, dotnet, events, vehicle) {
    dispose();
    const f = new Float32Array(bytes.slice().buffer);
    // Version 2 (Simulation.ReplayBytes) starts with -2 and keeps how each road is built and the buildings along it;
    // version 1 (older drive files) starts with the frame count and has only the plan of the roads.
    const detail = f[0] === -2, h = detail ? 1 : 0;
    const frames = f[h] | 0, nEdges = f[h + 1] | 0, nNodes = f[h + 2] | 0, nBuildings = detail ? f[4] | 0 : 0;
    let i = detail ? 5 : 3;
    const none = v => v < 0 ? null : v;
    const edges = [];
    for (let k = 0; k < nEdges; k++, i += detail ? 20 : 6) {
        const e = { ax: f[i], ay: f[i + 1], bx: f[i + 2], by: f[i + 3], half: f[i + 4], oneWay: f[i + 5] };
        if (detail) Object.assign(e, {
            zone: f[i + 6], lanes: f[i + 7], laneOff: f[i + 8], shoulder: f[i + 9], median: f[i + 10], limit: f[i + 11],
            cross: none(f[i + 12]), bump: none(f[i + 13]), camera: none(f[i + 14]), cameraSide: f[i + 15], toll: none(f[i + 16]),
            structure: f[i + 17], flags: f[i + 18]
        });
        edges.push(e);
    }
    const nodes = [];
    for (let k = 0; k < nNodes; k++, i += detail ? 6 : 4) {
        const n = { x: f[i], y: f[i + 1], box: f[i + 2], ring: f[i + 3] };
        if (detail) Object.assign(n, { control: f[i + 4], zone: f[i + 5] });
        nodes.push(n);
    }
    const buildings = [];
    for (let k = 0; k < nBuildings; k++, i += 8) buildings.push(Array.from(f.subarray(i, i + 8)));
    const at = [];
    for (let k = 0; k < frames && i < f.length; k++) {
        at.push(i);
        const nv = f[i + 8] | 0, np = f[i + 9] | 0;
        i += 10 + nv * 6 + np * 3;
    }
    R = {
        canvas, ctx: canvas.getContext('2d'), dotnet, f, edges, nodes, buildings, detail, at, events: events ?? [],
        t: 0, playing: false, speed: 1, last: performance.now(), reported: 0, raf: 0,
        duration: at.length ? f[at[at.length - 1]] : 0, start: at.length ? f[at[0]] : 0,
        mode: '2d', view3d: null, off: new AbortController(),
        vehicle: vehicle ?? { model: 0, length: 4.4, width: 1.8 }
    };
    R.t = R.start;
    drag(R);
    R.raf = requestAnimationFrame(loop);
    let wanted = '3d';
    try { wanted = localStorage.getItem(VIEW_KEY) ?? '3d'; } catch { }
    return wanted === '3d' ? setView('3d', false) : setView('2d', false);
}

/** Switches between the 2.5D diorama ('3d') and the flat map ('2d'); returns the view now shown. */
export async function setView(mode, remember = true) {
    const r = R;
    if (!r) return '2d';
    if (mode === '3d' && !r.view3d) {
        try {
            const m = await import('./replay3d.js');
            if (R !== r) return '2d';
            r.view3d = m.create(r.canvas.parentElement, r);
        } catch (e) { console.error('The 2.5D replay could not start.', e); r.view3d = null; }
    }
    if (mode === '2d' && r.view3d) { r.view3d.dispose(); r.view3d = null; }
    r.mode = mode === '3d' && r.view3d ? '3d' : '2d';
    r.canvas.parentElement.dataset.view = r.mode;
    if (remember) try { localStorage.setItem(VIEW_KEY, r.mode); } catch { }
    return r.mode;
}

/** In the 2.5D view a sideways drag turns the slab; vertical swipes still scroll the page. */
function drag(r) {
    let x = null;
    const on = { signal: r.off.signal };
    r.canvas.addEventListener('pointerdown', e => { if (r.mode === '3d') { x = e.clientX; r.canvas.setPointerCapture(e.pointerId); } }, on);
    r.canvas.addEventListener('pointermove', e => {
        if (x === null || !r.view3d) return;
        r.view3d.rotate((e.clientX - x) * 0.006);
        x = e.clientX;
    }, on);
    for (const type of ['pointerup', 'pointercancel']) r.canvas.addEventListener(type, () => { x = null; }, on);
}

export function play() { if (R) { if (R.t >= R.duration) R.t = R.start; R.playing = true; report(true); } }
export function pause() { if (R) { R.playing = false; report(true); } }
export function toggle() { if (R) (R.playing ? pause : play)(); }
export function setSpeed(s) { if (R) R.speed = s; }

/** Jumps to a moment of the drive (seconds), a little before it so the lead-up shows. */
export function seek(t, lead = 3) {
    if (!R) return;
    R.t = Math.max(R.start, Math.min(R.duration, t - lead));
    report(true);
    R.canvas.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
}

/** Jumps to a fraction (0..1) of the drive, from the scrubber. */
export function seekFraction(x) {
    if (!R) return;
    R.t = R.start + (R.duration - R.start) * Math.max(0, Math.min(1, x));
    report(true);
}

export function dispose() {
    if (R) {
        cancelAnimationFrame(R.raf);
        R.off.abort();
        R.view3d?.dispose();
        delete R.canvas.parentElement?.dataset.view;
    }
    R = null;
}

function report(force) {
    const now = performance.now();
    if (!force && now - R.reported < 200) return;
    R.reported = now;
    const span = R.duration - R.start;
    R.dotnet.invokeMethodAsync('ReplayProgress', R.t, span > 0 ? (R.t - R.start) / span : 0, R.playing);
}

function loop(now) {
    if (!R) return;
    if (!R.canvas.isConnected) { dispose(); return; }
    const dt = Math.min(0.1, (now - R.last) / 1000);
    R.last = now;
    if (R.playing) {
        R.t += dt * R.speed;
        if (R.t >= R.duration) { R.t = R.duration; R.playing = false; report(true); }
        else report(false);
    }
    draw();
    R.raf = requestAnimationFrame(loop);
}

/** The frame at or before time t (binary search on the frame times). */
function frameAt(t) {
    const { at, f } = R;
    let lo = 0, hi = at.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (f[at[mid]] <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
}

function lerpAngle(a, b, u) {
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return a + d * u;
}

function draw() {
    const { canvas, ctx, f, at } = R;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const k = at.length ? frameAt(R.t) : 0, i = at[k], j = at[Math.min(at.length - 1, k + 1)];
    const span = f[j] - f[i], u = span > 0 ? Math.max(0, Math.min(1, (R.t - f[i]) / span)) : 0;
    if (R.mode === '3d') {
        // The world is drawn behind, in WebGL: here only the overlay, on a clear canvas.
        ctx.clearRect(0, 0, w, h);
        R.view3d.render(R.t);
        if (at.length) overlay(ctx, w, h, dpr, i, j, u);
        return;
    }
    ctx.fillStyle = '#1d2b22';
    ctx.fillRect(0, 0, w, h);
    if (at.length === 0) return;
    const px = f[i + 1] + (f[j + 1] - f[i + 1]) * u, py = f[i + 2] + (f[j + 2] - f[i + 2]) * u;
    const pa = lerpAngle(f[i + 3], f[j + 3], u);
    const scale = Math.min(w, h) / 90;   // about 90 m across the short side

    ctx.setTransform(scale, 0, 0, scale, w / 2 - px * scale, h / 2 - py * scale);

    // Roads: asphalt, then junction boxes, then the centre lines of two-way roads.
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#3b4047';
    for (const e of R.edges) {
        ctx.lineWidth = Math.max(3, e.half * 2);
        ctx.beginPath(); ctx.moveTo(e.ax, e.ay); ctx.lineTo(e.bx, e.by); ctx.stroke();
    }
    ctx.fillStyle = '#3b4047';
    for (const n of R.nodes) {
        ctx.beginPath(); ctx.arc(n.x, n.y, Math.max(4, n.box), 0, 2 * Math.PI); ctx.fill();
        if (n.ring) { ctx.fillStyle = '#2f6b3a'; ctx.beginPath(); ctx.arc(n.x, n.y, Math.max(2, n.box * 0.45), 0, 2 * Math.PI); ctx.fill(); ctx.fillStyle = '#3b4047'; }
    }
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = 0.15;
    ctx.setLineDash([3, 3]);
    for (const e of R.edges) {
        if (e.oneWay) continue;
        ctx.beginPath(); ctx.moveTo(e.ax, e.ay); ctx.lineTo(e.bx, e.by); ctx.stroke();
    }
    ctx.setLineDash([]);

    // The path driven over the last 20 s.
    ctx.strokeStyle = 'rgba(94,230,184,.55)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let q = Math.max(0, k - 100); q <= k; q++) {
        const o = at[q];
        if (q === Math.max(0, k - 100)) ctx.moveTo(f[o + 1], f[o + 2]); else ctx.lineTo(f[o + 1], f[o + 2]);
    }
    ctx.lineTo(px, py);
    ctx.stroke();

    // Traffic and pedestrians of the nearer frame.
    const o = u < 0.5 ? i : j;
    const nv = f[o + 8] | 0, np = f[o + 9] | 0;
    let q = o + 10;
    for (let n = 0; n < nv; n++, q += 6) {
        const kind = f[q + 5] | 0;
        box(f[q], f[q + 1], f[q + 2], f[q + 3], f[q + 4], VEHICLE_COLOURS[kind] ?? '#9aa7b4');
    }
    for (let n = 0; n < np; n++, q += 3) {
        ctx.fillStyle = PED_COLOURS[f[q + 2] | 0] ?? PED_COLOURS[0];
        ctx.beginPath(); ctx.arc(f[q], f[q + 1], f[q + 2] === 1 ? 0.35 : 0.45, 0, 2 * Math.PI); ctx.fill();
    }

    // The learner's vehicle at its own size, with its brake lights and indicators.
    const flags = f[i + 7] | 0, signal = f[i + 6], hl = R.vehicle.length / 2, hw = R.vehicle.width / 2;
    box(px, py, pa, hl * 2, hw * 2, '#3d8bfd', '#cfe3ff');
    const blink = Math.floor(R.t * 2.5) % 2 === 0, lw = Math.min(0.5, hw * 0.55);
    ctx.save();
    ctx.translate(px, py); ctx.rotate(pa);
    if (flags & 1) { ctx.fillStyle = '#ff3b30'; ctx.fillRect(-hl - 0.1, -hw + 0.05, 0.3, lw); ctx.fillRect(-hl - 0.1, hw - 0.05 - lw, 0.3, lw); }
    if (blink && (signal !== 0 || flags & 4)) {
        ctx.fillStyle = '#ffb000';
        // y-down world: the left of the car is -y in its own frame.
        if (signal < 0 || flags & 4) { ctx.fillRect(hl - 0.3, -hw - 0.1, 0.45, 0.3); ctx.fillRect(-hl - 0.15, -hw - 0.1, 0.45, 0.3); }
        if (signal > 0 || flags & 4) { ctx.fillRect(hl - 0.3, hw - 0.2, 0.45, 0.3); ctx.fillRect(-hl - 0.15, hw - 0.2, 0.45, 0.3); }
    }
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    overlay(ctx, w, h, dpr, i, j, u);
}

/** Time, speed against the limit, and the time bar with the faults marked; i, j, u: the frames around now. */
function overlay(ctx, w, h, dpr, i, j, u) {
    const { f } = R;
    const kmh = f[i + 4] + (f[j + 4] - f[i + 4]) * u, limit = f[i + 5];
    const pad = 10 * dpr;
    ctx.font = `bold ${15 * dpr}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(10,14,18,.72)';
    ctx.fillRect(pad, pad, 170 * dpr, 30 * dpr);
    ctx.fillStyle = kmh > limit + 5 ? '#ff6b6b' : '#e8eef0';
    ctx.fillText(`${clock(R.t)}   ${kmh.toFixed(0)} / ${limit.toFixed(0)} km/h`, pad + 8 * dpr, pad + 7 * dpr);

    const by = h - 18 * dpr, bx0 = pad, bx1 = w - pad, total = R.duration - R.start;
    ctx.fillStyle = 'rgba(10,14,18,.72)';
    ctx.fillRect(bx0, by - 6 * dpr, bx1 - bx0, 14 * dpr);
    if (total > 0) {
        for (const e of R.events) {
            const c = SEVERITY_COLOURS[e.sev];
            if (!c) continue;
            const x = bx0 + (bx1 - bx0) * (e.t - R.start) / total;
            ctx.fillStyle = c;
            ctx.fillRect(x - 1.5 * dpr, by - 4 * dpr, 3 * dpr, 10 * dpr);
        }
        const x = bx0 + (bx1 - bx0) * (R.t - R.start) / total;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 1 * dpr, by - 7 * dpr, 2 * dpr, 16 * dpr);
    }
}

function box(x, y, a, len, wid, fill, nose) {
    const ctx = R.ctx;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = fill;
    ctx.fillRect(-len / 2, -wid / 2, len, wid);
    ctx.fillStyle = nose ?? 'rgba(255,255,255,.55)';
    ctx.fillRect(len / 2 - Math.min(0.9, len * 0.22), -wid / 2 + 0.15, Math.min(0.5, len * 0.12), wid - 0.3);
    ctx.restore();
}

function clock(t) {
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
}
