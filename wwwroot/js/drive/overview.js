import { G } from './worlddata.js';

const states = new WeakMap();

export function drawRouteOverview(canvas, frame) {
    if (!canvas || !frame?.p || !frame.r || frame.r.length < 2) return;

    let state = states.get(canvas);
    if (!state) {
        state = { lastDraw: 0, ctx: canvas.getContext('2d') };
        states.set(canvas, state);
    }

    const now = performance.now();
    if (now - state.lastDraw < 100) return;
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

    const ctx = state.ctx;
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.fillStyle = '#101820';
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);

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
    const scale = Math.min(mapWidth / Math.max(1, maxX - minX), mapHeight / Math.max(1, maxY - minY));
    const offsetX = (pixelWidth - (maxX - minX) * scale) / 2;
    const offsetY = (pixelHeight - (maxY - minY) * scale) / 2;
    const X = x => offsetX + (x - minX) * scale;
    const Y = y => offsetY + (y - minY) * scale;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const edge of G.E.values()) {
        if (Math.max(edge.ax, edge.bx) < minX || Math.min(edge.ax, edge.bx) > maxX
            || Math.max(edge.ay, edge.by) < minY || Math.min(edge.ay, edge.by) > maxY) continue;
        ctx.strokeStyle = edge.zone === 3 ? '#c9d2dc' : '#697987';
        ctx.lineWidth = Math.max(1, Math.min(4 * dpr, edge.half * 2 * scale));
        ctx.beginPath();
        ctx.moveTo(X(edge.ax), Y(edge.ay));
        ctx.lineTo(X(edge.bx), Y(edge.by));
        ctx.stroke();
    }

    ctx.strokeStyle = '#409cff';
    ctx.lineWidth = Math.max(3 * dpr, 6 * scale);
    ctx.beginPath();
    ctx.moveTo(X(route[0]), Y(route[1]));
    for (let i = 2; i + 1 < route.length; i += 2) ctx.lineTo(X(route[i]), Y(route[i + 1]));
    ctx.stroke();

    const dx = frame.d?.[0] ?? route[route.length - 2];
    const dy = frame.d?.[1] ?? route[route.length - 1];
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath();
    ctx.arc(X(dx), Y(dy), 7 * dpr, 0, Math.PI * 2);
    ctx.fill();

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
}
