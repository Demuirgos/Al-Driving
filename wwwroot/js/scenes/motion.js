// Where things are at time t: rounded paths through the diorama, smooth distance keyframes along them, and time windows.
// Everything is a pure function of t, so a scene can be paused, scrubbed, looped and photographed.

export const clamp = (x, lo = 0, hi = 1) => x < lo ? lo : x > hi ? hi : x;
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const lerp = (a, b, k) => a + (b - a) * k;

/** A path through [x, z, radius?] points; corners are rounded to the given radius. Distances are in metres from its start. */
export class Path {
    constructor(points) {
        const P = points.map(p => [p[0], p[1]]);
        const out = [P[0]];
        for (let i = 1; i < points.length - 1; i++) {
            const [ax, az] = P[i - 1], [bx, bz] = P[i], [cx, cz] = P[i + 1];
            const la = Math.hypot(bx - ax, bz - az) || 1, lb = Math.hypot(cx - bx, cz - bz) || 1;
            const ux = (bx - ax) / la, uz = (bz - az) / la, vx = (cx - bx) / lb, vz = (cz - bz) / lb;
            const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
            const tan = Math.tan(Math.abs(turn) / 2);
            const t = Math.min((points[i][2] ?? 0) * tan, la * 0.49, lb * 0.49);
            if (t < 0.05 || tan < 1e-3) { out.push(P[i]); continue; }
            const R = t / tan, side = Math.sign(turn);
            const sx = bx - ux * t, sz = bz - uz * t;                      // where the arc starts
            const ox = sx - uz * R * side, oz = sz + ux * R * side;        // its centre
            const a0 = Math.atan2(sz - oz, sx - ox), n = Math.max(4, Math.ceil(Math.abs(turn) * R / 0.4));
            for (let k = 0; k <= n; k++) out.push([ox + R * Math.cos(a0 + turn * k / n), oz + R * Math.sin(a0 + turn * k / n)]);
        }
        out.push(P[P.length - 1]);
        this.pts = out;
        this.len = [0];
        for (let i = 1; i < out.length; i++) this.len.push(this.len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
        this.length = this.len[this.len.length - 1];
    }

    /** Point at distance s; the ends run on in a straight line. */
    at(s) {
        const { pts, len } = this;
        let lo = 0, hi = pts.length - 2;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (len[m] <= s) lo = m; else hi = m - 1; }
        const k = (s - len[lo]) / (len[lo + 1] - len[lo] || 1);
        return [lerp(pts[lo][0], pts[lo + 1][0], k), lerp(pts[lo][1], pts[lo + 1][1], k)];
    }

    /** Direction of travel (radians, 0 = +x, growing towards +z), measured between two axles. */
    angle(s, wheelbase = 0.5) {
        const a = this.at(s - wheelbase / 2), b = this.at(s + wheelbase / 2);
        return Math.atan2(b[1] - a[1], b[0] - a[0]);
    }

    /** Distance along the path of the point nearest to (x, z). */
    near(x, z) {
        let best = 0, bd = Infinity;
        for (let i = 0; i < this.pts.length - 1; i++) {
            const [ax, az] = this.pts[i], [bx, bz] = this.pts[i + 1];
            const L = this.len[i + 1] - this.len[i];
            if (L < 1e-6) continue;
            const k = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L));
            const d = Math.hypot(lerp(ax, bx, k) - x, lerp(az, bz, k) - z);
            if (d < bd - 1e-6) { bd = d; best = this.len[i] + k * L; }
        }
        return best;
    }
}

/** A smooth curve through [time, value] keys that never overshoots (monotone cubic): equal values mean standing still. */
export function track(keys) {
    const n = keys.length;
    if (n === 1) return () => keys[0][1];
    const T = keys.map(k => k[0]), V = keys.map(k => k[1]);
    const d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((V[i + 1] - V[i]) / Math.max(1e-6, T[i + 1] - T[i]));
    for (let i = 0; i < n; i++) {
        if (i === 0) m.push(d[0]);
        else if (i === n - 1) m.push(d[n - 2]);
        else if (d[i - 1] * d[i] <= 0) m.push(0);
        else {
            const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
            m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i]));
        }
    }
    return t => {
        if (t <= T[0]) return V[0];
        if (t >= T[n - 1]) return V[n - 1];
        let i = 0;
        while (t > T[i + 1]) i++;
        const h = T[i + 1] - T[i], k = (t - T[i]) / h, k2 = k * k, k3 = k2 * k;
        return V[i] * (2 * k3 - 3 * k2 + 1) + m[i] * h * (k3 - 2 * k2 + k) + V[i + 1] * (3 * k2 - 2 * k3) + m[i + 1] * h * (k3 - k2);
    };
}

/** How visible something is at time t: `when` is a window [from, to], a list of windows, a function, or nothing (always). */
export function visibility(when, fade = 0.3) {
    if (when === undefined || when === null) return () => 1;
    if (typeof when === 'function') return t => +when(t);
    const list = Array.isArray(when[0]) ? when : [when];
    return t => {
        let v = 0;
        for (const [a, b] of list) v = Math.max(v, Math.min(smooth((t - a) / fade), smooth((b - t) / fade)));
        return v;
    };
}

/** Whether t is inside the window(s). */
export function during(when) {
    if (when === undefined || when === null || when === false) return () => false;
    if (when === true) return () => true;
    if (typeof when === 'function') return when;
    const list = Array.isArray(when[0]) ? when : [when];
    return t => list.some(([a, b]) => t >= a && t < b);
}
