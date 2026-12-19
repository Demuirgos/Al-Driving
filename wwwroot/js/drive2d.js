// ElDriving live-drive renderer (2D fallback, used when WebGL is unavailable): input + Canvas 2D drawing.
// All simulation and evaluation happens in .NET (WebAssembly); this module only
// collects keys, asks .NET for the next frame and draws it.

import { readFrame } from './drive/frame.js';
import { initTouch, disposeTouch, touchAxes, touchHold, minimapSlot } from './drive/touch.js';
import { G, ST, FEATURE, initWorld, RegionFetcher, regionOf, cellInfo, approachControl, isTunnel, runsThrough, TOLL, tollLaneLat, tollHalfAt } from './drive/worlddata.js';
import { actionForCode } from './drive/keybindings.js';
import { drawRouteOverview, overviewKey } from './drive/overview.js';

const KEY = { up: 1, down: 2, left: 4, right: 8, brake: 16, sigL: 32, sigR: 64, horn: 128, belt: 256, lights: 512 };

const BUILDING_COLORS = ['#e9dcc4', '#dcc5a6', '#f2ebdf', '#d2b996', '#e6d2b6', '#c9a98a'];
const TAXI_COLORS = ['#c0272d', '#1f5fae', '#d8c08a', '#1f7a73'];
const CAR_COLORS = ['#d64545', '#3a6fd8', '#f2f2f2', '#2b2b2b', '#e0a526', '#3e9b5c', '#8c8f96', '#7a4bc2'];
const PED_COLORS = ['#c0392b', '#2471a3', '#d4ac0d', '#7d3c98', '#17a589', '#ca6f1e'];

let S = null;

export function start(canvas, dotnet, worldJson) {
    stop();
    initWorld(JSON.parse(worldJson));
    S = {
        canvas, ctx: canvas.getContext('2d'), dotnet, fetcher: new RegionFetcher(dotnet),
        keys: 0, touch: 0, paused: false, last: performance.now(), frame: null, fullMapCanvas: null,
        cam: { x: 0, y: 0, a: 0, init: false }, headingUp: true, showMap: true,
        images: {}, raf: 0, horn: 0, audio: null, muted: false, at: null
    };
    // Sign artwork from .NET (same SVG as the lessons).
    for (const [code, inner] of Object.entries(G.signSvgs || {})) {
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="128" height="128">${inner}</svg>`);
        S.images[code] = img;
    }
    stream(G.startX, G.startY, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    initTouch(KEY);
    S.raf = requestAnimationFrame(loop);
}

export function stop() {
    if (!S) return;
    cancelAnimationFrame(S.raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    disposeTouch();
    S = null;
}

export function setPaused(p) {
    if (!S) return;
    S.paused = p;
    S.keys = 0; S.touch = 0;
    S.last = performance.now();
}

/** The car is suddenly somewhere else (the next scene of the guided drive). */
export function cut() {
    if (!S) return;
    S.keys = 0; S.touch = 0; S.tap = 0;
    S.cam.init = false;
    S.last = performance.now();
    S.cutTo = true;
}
export function toggleMap() { if (S) S.showMap = !S.showMap; }
export function setFullMapCanvas(canvas) { if (S) S.fullMapCanvas = canvas; }
export function toggleCamera() { if (S) S.headingUp = !S.headingUp; }

function onKeyDown(e) {
    if (!S) return;
    if (S.fullMapCanvas && e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        S.dotnet.invokeMethodAsync('CloseFullMap');
        return;
    }
    if (S.fullMapCanvas && overviewKey(S.fullMapCanvas, e)) return;
    const k = actionForCode(e.code);
    if (onQuestionButton(e, k)) return;
    if (S.fullMapCanvas && k) { e.preventDefault(); return; }
    if (k === 'pause') { if (!e.repeat) S.dotnet.invokeMethodAsync('TogglePause'); e.preventDefault(); return; }
    if (k === 'map') { if (!e.repeat) S.showMap = !S.showMap; e.preventDefault(); return; }
    if (k === 'camera') { if (!e.repeat) S.headingUp = !S.headingUp; e.preventDefault(); return; }
    if (k === 'mute') { if (!e.repeat) S.muted = !S.muted; e.preventDefault(); return; }
    if (!k) return;
    const bit = KEY[k];
    if (!bit) return;
    S.keys |= bit;
    S.tap = (S.tap ?? 0) | bit; // a tap shorter than a frame still reaches the simulation
    if (k === 'horn') beep();
    e.preventDefault();
}
/** While a question is on screen (guided drive), Space and the arrows belong to the button that has the focus. */
const onQuestionButton = (e, k) => !!S.frame?.fz && k !== 'pause' && e.target instanceof HTMLElement && e.target.closest('.guided-panel') !== null;
function onKeyUp(e) {
    if (!S) return;
    if (onQuestionButton(e, actionForCode(e.code))) return;
    const bit = KEY[actionForCode(e.code)];
    if (bit) { S.keys &= ~bit; e.preventDefault(); }
}
function onBlur() { if (S) { S.keys = 0; S.touch = 0; } }

function beep() {
    if (!S || S.muted) return;
    try {
        S.audio ??= new AudioContext();
        const o = S.audio.createOscillator(), g = S.audio.createGain();
        o.type = 'square'; o.frequency.value = 420;
        g.gain.value = 0.05;
        o.connect(g).connect(S.audio.destination);
        o.start(); o.stop(S.audio.currentTime + 0.25);
    } catch { /* audio not available */ }
}

function loop(now) {
    if (!S) return;
    const dt = Math.min(0.1, (now - S.last) / 1000);
    S.last = now;
    const ta = touchAxes(dt);
    S.touch = ta.keys;
    S.tap = (S.tap ?? 0) | ta.tap;
    if (!S.paused && !touchHold()) {
        try {
            const bytes = S.dotnet.invokeMethod('Tick', dt, S.keys | S.touch | (S.tap ?? 0), ta.steer, ta.gas, ta.brake, 0, 0, -1, -99);
            S.tap = 0;
            if (bytes) S.frame = readFrame(bytes);
        } catch (err) {
            console.error(err);
        }
    }
    if (S) {
        resize();
        if (S.frame) draw(S.frame, now / 1000);
        S.raf = requestAnimationFrame(loop);
    }
}

function resize() {
    const c = S.canvas, dpr = window.devicePixelRatio || 1;
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
}

// ---------------------------------------------------------------- streamed world

/** Keeps the regions around the driver loaded (one fetch per frame), and forgets the ones left behind. */
function stream(px, py, all = false) {
    const [ri, rj] = regionOf(px, py);
    if (!S.at || S.at[0] !== ri || S.at[1] !== rj) { S.at = [ri, rj]; S.fetcher.forget(ri, rj, 2); }
    for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++)
            if (!S.fetcher.has(ri + di, rj + dj)) { S.fetcher.get(ri + di, rj + dj); if (!all) return; }
}

// ---------------------------------------------------------------- drawing

function draw(f, t) {
    const { ctx, canvas, cam } = S;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.width, H = canvas.height;
    const [px, py, pa, pspeed] = f.p;
    stream(px, py, S.cutTo);
    S.cutTo = false;

    // Camera follows the player with a little look-ahead and smoothing.
    const look = Math.min(Math.abs(pspeed), 20) * 0.9 * Math.sign(pspeed || 1);
    const tx = px + Math.cos(pa) * look, ty = py + Math.sin(pa) * look;
    const targetA = S.headingUp ? -pa - Math.PI / 2 : 0;
    if (!cam.init) { cam.x = tx; cam.y = ty; cam.a = targetA; cam.init = true; }
    cam.x += (tx - cam.x) * 0.12; cam.y += (ty - cam.y) * 0.12;
    let da = targetA - cam.a;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    cam.a += da * 0.12;

    const zoom = (7.5 - Math.min(Math.abs(pspeed), 20) * 0.08) * dpr * Math.max(0.75, Math.min(1.3, H / dpr / 800));
    const viewR = Math.hypot(W, H) / zoom / 2 + 12;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2f3a2c';
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, S.headingUp ? H * 0.6 : H / 2);
    ctx.rotate(cam.a);
    ctx.scale(zoom, zoom);
    ctx.translate(-cam.x, -cam.y);

    const near = (x, y, pad = 0) => Math.abs(x - cam.x) < viewR + pad && Math.abs(y - cam.y) < viewR + pad;

    // Landscape by block: town pavement, fields, mountain, motorway verges.
    const ZC = ['#cfc8bb', '#b7aa78', '#9c7259', '#b0a582'];
    const B = G.block;
    for (let cj = Math.floor((cam.y - viewR) / B); cj <= Math.floor((cam.y + viewR) / B); cj++)
        for (let ci = Math.floor((cam.x - viewR) / B); ci <= Math.floor((cam.x + viewR) / B); ci++) {
            const c = cellInfo(ci, cj);
            ctx.fillStyle = !c ? ZC[1] : c.u >= 2 ? '#d6cfc2' : ZC[c.z] ?? ZC[0];
            ctx.fillRect(ci * B - 0.5, cj * B - 0.5, B + 1, B + 1);
            if (c?.f === FEATURE.river) {
                const d = c.u >= 2 ? 15 : 19;
                ctx.fillStyle = '#4b8fa3'; ctx.fillRect(ci * B + d, cj * B - 0.5, B - 2 * d, B + 1);
            } else if (c?.f === FEATURE.park) { ctx.fillStyle = '#86a35c'; ctx.fillRect(ci * B - 0.5, cj * B - 0.5, B + 1, B + 1); }
        }

    const regions = [...S.fetcher.data.values()];
    drawRoads(ctx, near);
    drawLots(ctx, regions, near);
    drawRoute(ctx, f);
    drawBuildings(ctx, regions, near);
    if (f.pk?.length >= 6 && f.pk[0] > 0) drawParkTarget(ctx, f.pk, t); else if (f.d.length) drawDestination(ctx, f.d, t);
    drawSigns(ctx, regions, f, near, cam.a);
    if (f.rw?.length >= 9) drawRail(ctx, f.rw, t);
    drawRoadside(ctx, near, f.rs);

    // Pedestrians
    for (let i = 0; i < f.ped.length; i += 10) {
        const x = f.ped[i], y = f.ped[i + 1];
        if (!near(x, y)) continue;
        const outfit = f.ped[i + 7];
        if (outfit >= 7 && outfit <= 13) drawOfficer(ctx, x, y, f.ped[i + 4], outfit, t);
        else drawPedestrian(ctx, x, y, f.ped[i + 4], PED_COLORS[f.ped[i + 2] % PED_COLORS.length], f.ped[i + 3] === 1, f.ped[i + 5] === 1, t);
    }
    drawPatches(ctx, f, near);
    // Vehicles
    for (let i = 0; i < f.v.length; i += 15) {
        const x = f.v[i], y = f.v[i + 1];
        if (!near(x, y, 10)) continue;
        drawVehicle(ctx, x, y, f.v[i + 2], f.v[i + 3], f.v[i + 4], f.v[i + 5], f.v[i + 6], f.v[i + 7], t, false, f.v[i + 14] ?? 0);
    }
    // Player
    const pflags = (f.p[4] < 0 ? 8 : 0) | (f.p[4] > 0 ? 16 : 0) | (f.p[5] ? 4 : 0) | (f.p[29] === 1 ? 2 : 0);
    drawVehicle(ctx, px, py, pa, PLAYER_KIND[G.playerCarModel] ?? 0, -1, G.playerLength, G.playerWidth, pflags, t, true, G.playerCarModel);

    if (f.mk?.length === 3) drawMark(ctx, f.mk, cam.a, t);

    // Night: darken the map, then let the learner's headlights cut a cone through it.
    const night = darkness(f.h ?? 13);
    if (night > 0.02) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = `rgba(8,14,38,${0.5 * night})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
        if (f.p[18] >= 1) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const g = ctx.createRadialGradient(px, py, 1, px, py, 30);
            g.addColorStop(0, `rgba(255,240,200,${0.3 * night})`); g.addColorStop(1, 'rgba(255,240,200,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.moveTo(px + Math.cos(pa) * 2, py + Math.sin(pa) * 2);
            ctx.arc(px, py, 30, pa - 0.35, pa + 0.35); ctx.closePath(); ctx.fill();
            ctx.restore();
        }
    }
    drawWeather(ctx, f, px, py, W, H, t);
    if (f.p[19] > 0.05) {
        // Damage readout under the car.
        ctx.fillStyle = f.p[20] === 1 ? '#f04438' : '#fdb022';
        ctx.font = 'bold 1.6px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.min(100, Math.round(f.p[19] * 100))}%`, px, py + 3.4);
    }

    // Screen-space overlays
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (S.showMap) drawMinimap(ctx, f, W, H, dpr);
    drawRouteOverview(S.fullMapCanvas, f, S.dotnet);
}

/**
 * Weather (frame field w: kind, rain, fog, dust, wind, wet, visibility, lightning time, wind angle, time):
 * fog or sand closing in around the car to the visibility, a wet sheen, rain streaks and lightning.
 */
function drawWeather(ctx, f, px, py, W, H, t) {
    const w = f.w;
    if (!w || w.length < 10) return;
    const [, rain, fog, dust, wind, wet, vis, flashAt, windA, simT] = w;
    // Fog and sand: clear near the car, thick beyond what can be seen.
    if (vis < 1200) {
        const sandy = dust > rain + fog;
        const col = sandy ? '196,150,96' : '200,205,212';
        const a = Math.min(0.92, 0.35 + (1 - vis / 1200) * 0.6);
        const g = ctx.createRadialGradient(px, py, Math.max(4, vis * 0.15), px, py, Math.max(8, vis));
        g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${a})`);
        ctx.fillStyle = g;
        ctx.fillRect(px - 2000, py - 2000, 4000, 4000);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Overcast and wet: a cold, dim cast over the map.
    const oc = Math.min(1, rain * 1.1 + fog * 0.5);
    if (oc > 0.02 || wet > 0.05) { ctx.fillStyle = `rgba(40,52,70,${0.18 * oc + 0.06 * wet})`; ctx.fillRect(0, 0, W, H); }
    // Rain: short slanted streaks, new ones every frame.
    if (rain > 0.02) {
        const n = Math.floor(260 * rain * (W * H) / (1280 * 720));
        const dx = Math.cos(windA) * wind * 0.5, len = 10 + 14 * rain;
        ctx.strokeStyle = `rgba(200,215,235,${0.25 + 0.3 * rain})`;
        ctx.lineWidth = Math.max(1, W / 1400);
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
            const x = Math.random() * W, y = Math.random() * H;
            ctx.moveTo(x, y); ctx.lineTo(x + dx * len, y + len);
        }
        ctx.stroke();
    }
    // Blowing sand: specks streaming with the wind.
    if (dust > 0.05) {
        const n = Math.floor(320 * dust);
        ctx.fillStyle = `rgba(214,170,110,${0.4 + 0.3 * dust})`;
        const ux = Math.cos(windA), uy = Math.sin(windA);
        for (let i = 0; i < n; i++) {
            const x = Math.random() * W, y = Math.random() * H;
            ctx.fillRect(x, y, 2 + ux * 6 * wind, 1.5 + uy * 2 * wind);
        }
    }
    // Lightning.
    if (flashAt >= 0) {
        const age = simT - flashAt;
        const p = age < 0 ? 0 : age < 0.08 ? 1 : age < 0.16 ? 0.2 : age < 0.24 ? 0.85 : Math.max(0, 0.85 - (age - 0.24) * 2.2);
        if (p > 0) { ctx.fillStyle = `rgba(235,240,255,${0.55 * p})`; ctx.fillRect(0, 0, W, H); }
    }
    ctx.restore();
}

function drawRoads(ctx, near) {
    const cwHalf = G.cwHalf;
    ctx.fillStyle = '#41454c';
    // The upper of two roads that cross at different heights is drawn last.
    const over = e => e.st === ST.viaduct || !e.horiz && [e.A, e.B].some(k => { const n = G.N.get(k); return n?.cross && n.zv > n.zh; }) ? 1 : 0;
    const edges = [...G.E.values()].filter(e => near((e.ax + e.bx) / 2, (e.ay + e.by) / 2, 50)).sort((a, b) => over(a) - over(b));
    for (const e of edges) {
        const { ax, ay, dx, dy, len } = e;
        const rh = e.half, n0 = e.n0, n1 = e.n1, nh = G.narrowHalf;
        if (e.st === ST.bridge || over(e)) {
            // Parapets.
            ctx.strokeStyle = '#8f897c'; ctx.lineWidth = 2 * (rh + 0.8);
            ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + dx * len, ay + dy * len); ctx.stroke();
        }
        ctx.globalAlpha = isTunnel(e) ? 0.45 : 1;
        // Carriageway as a polygon: it narrows to a single lane where the road has a narrow section.
        const pts = n0 >= 0 && !e.works ? [[0, rh], [n0, rh], [n0, nh], [n1, nh], [n1, rh], [len, rh]] : [[0, rh], [len, rh]];
        ctx.beginPath();
        pts.forEach(([s, l], k) => { const x = ax + dx * s - dy * l, y = ay + dy * s + dx * l; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        for (let k = pts.length - 1; k >= 0; k--) { const [s, l] = pts[k]; ctx.lineTo(ax + dx * s + dy * l, ay + dy * s - dx * l); }
        ctx.closePath(); ctx.fill();
        if (e.works) {
            // Road works: the shut lane dug up behind a line of cones.
            const fill = ctx.fillStyle, cs = e.nlat < 0 ? 1 : -1, line = e.nlat + cs * (nh + 0.2), edgeL = cs * (rh - 0.35);
            const P = (s, l) => [ax + dx * s - dy * l, ay + dy * s + dx * l];
            ctx.fillStyle = '#7a5a3c'; ctx.beginPath();
            [[n0, line], [n1, line], [n1, edgeL], [n0, edgeL]].forEach(([s, l], k) => ctx[k ? 'lineTo' : 'moveTo'](...P(s, l)));
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#ff6a13';
            for (let s = n0 - 14; s <= n1 + 6; s += 2) {
                const l = s < n0 ? edgeL + (line - edgeL) * (s - n0 + 14) / 14 : s > n1 ? line + (edgeL - line) * (s - n1) / 6 : line;
                const [x, y] = P(s, l); ctx.beginPath(); ctx.arc(x, y, 0.3, 0, Math.PI * 2); ctx.fill();
            }
            ctx.fillStyle = fill;
        }
        if (e.median > 0) {
            // Boulevard reservation.
            ctx.fillStyle = '#7c9a5c';
            ctx.beginPath();
            const back = n => n?.org ? 4 : 0.5;   // City.MedianBack at a junction of a grown town
            const m = e.median, s0 = (G.N.get(e.A)?.box ?? 4) + back(G.N.get(e.A)), s1 = len - (G.N.get(e.B)?.box ?? 4) - back(G.N.get(e.B));
            ctx.moveTo(ax + dx * s0 - dy * m, ay + dy * s0 + dx * m); ctx.lineTo(ax + dx * s1 - dy * m, ay + dy * s1 + dx * m);
            ctx.lineTo(ax + dx * s1 + dy * m, ay + dy * s1 - dx * m); ctx.lineTo(ax + dx * s0 + dy * m, ay + dy * s0 - dx * m);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#41454c';
        }
        ctx.globalAlpha = 1;
    }
    for (const n of G.N.values()) {
        if (!n.used || runsThrough(n) || !near(n.x, n.y, 40)) continue;
        const b = n.box;
        if (n.ring) {
            ctx.beginPath(); ctx.arc(n.x, n.y, n.rOut, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#6f9a4f'; ctx.beginPath(); ctx.arc(n.x, n.y, n.rIn, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#41454c';
        } else if (n.hull && !n.bend) {
            // A junction of a grown town: its own outline.
            ctx.beginPath();
            for (let k = 0; k < n.hull.length; k += 2) ctx[k ? 'lineTo' : 'moveTo'](n.hull[k], n.hull[k + 1]);
            ctx.closePath(); ctx.fill();
        } else if (!n.bend) ctx.fillRect(n.x - b - 0.6, n.y - b - 0.6, 2 * b + 1.2, 2 * b + 1.2);
        else {
            ctx.strokeStyle = '#41454c'; ctx.lineWidth = 2 * (n.bhalf || 3.5);
            ctx.save(); ctx.beginPath();
            if (n.org) ctx.arc(n.x, n.y, b * 1.02, 0, Math.PI * 2); else ctx.rect(n.x - b, n.y - b, 2 * b, 2 * b);
            ctx.clip();
            ctx.beginPath(); ctx.arc(n.bcx, n.bcy, n.br || 11, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }
    }

    for (const e of edges) {
        const { ax, ay, dx, dy, len, oneWay, school, cw: cwS, horiz } = e;
        const rh = e.half, med = e.median;
        const bh = Math.min(G.N.get(e.A)?.box ?? G.boxHalf, G.N.get(e.B)?.box ?? G.boxHalf);
        const rx = -dy, ry = dx;
        const P = (s, l) => [ax + dx * s + rx * l, ay + dy * s + ry * l];

        // Centre line (two-way), lane lines (boulevard) or direction arrows (one-way)
        ctx.strokeStyle = '#f4f4f0';
        ctx.lineWidth = 0.15;
        if (oneWay === 0) {
            ctx.setLineDash(med > 0 ? [4, 5] : [3, 3]);
            ctx.beginPath();
            const segs = cwS >= 0 ? [[bh + 1, cwS - cwHalf - 0.8], [cwS + cwHalf + 0.8, len - bh - 1]] : [[bh + 1, len - bh - 1]];
            for (const l of med > 0 ? [-(med + 3.5), med + 3.5] : [0])
                for (const [s0, s1] of segs) { ctx.moveTo(...P(s0, l)); ctx.lineTo(...P(s1, l)); }
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            const sgn = oneWay;
            ctx.fillStyle = 'rgba(244,244,240,0.85)';
            for (let s = 14; s < len - 10; s += 22) {
                if (cwS >= 0 && Math.abs(s - cwS) < 5) continue;
                drawArrow(ctx, ...P(s, 0), Math.atan2(dy * sgn, dx * sgn));
            }
        }

        // Crosswalk (zebra)
        if (cwS >= 0) {
            ctx.fillStyle = '#f4f4f0';
            for (let l = -rh + 0.35; l < rh - 0.2; l += 0.9) {
                if (med > 0 && Math.abs(l + 0.25) < med + 0.2) continue;
                const [cx, cy] = P(cwS, l + 0.25);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(dy, dx));
                ctx.fillRect(-cwHalf, -0.25, 2 * cwHalf, 0.5);
                ctx.restore();
            }
        }

        // School zone road marking
        if (school) {
            for (const [s, rot] of [[len * 0.25, 0], [len * 0.75, Math.PI]]) {
                const [cx, cy] = P(s, rot === 0 ? 1.75 : -1.75);
                ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2 + rot);
                ctx.fillStyle = 'rgba(255,220,80,0.9)';
                ctx.font = 'bold 1.6px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('30', 0, 0);
                ctx.restore();
            }
        }

        // Stop / give-way lines at each end
        for (const sgn of [1, -1]) {
            const node = G.N.get(sgn > 0 ? e.B : e.A);
            if (!node || !(oneWay === 0 || oneWay === sgn)) continue;
            const ctrl = node.ring ? 'yield' : approachControl(node, !!horiz, e);
            const sLine = sgn > 0 ? len - bh - 0.6 : bh + 0.6;
            const l0 = oneWay !== 0 ? -rh : med, l1 = rh;
            const [x0, y0] = P(sLine, sgn * l0), [x1, y1] = P(sLine, sgn * l1);
            const laneL = sgn * (oneWay !== 0 ? 0 : med > 0 ? e.laneOff : 1.75);
            if (ctrl === 'stop' || ctrl === 'light') {
                ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = ctrl === 'stop' ? 0.5 : 0.3;
                ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                if (ctrl === 'stop') {
                    const [sx, sy] = P(sgn > 0 ? len - bh - 3.2 : bh + 3.2, laneL);
                    ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.atan2(dy * sgn, dx * sgn) + Math.PI / 2);
                    ctx.fillStyle = '#f4f4f0'; ctx.font = 'bold 1.3px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText('STOP', 0, 0); ctx.restore();
                }
            } else if (ctrl === 'yield') {
                ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = 0.4;
                ctx.setLineDash([0.6, 0.5]);
                ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                ctx.setLineDash([]);
                // painted triangle
                const [tx, ty] = P(sgn > 0 ? len - bh - 3.5 : bh + 3.5, laneL);
                ctx.save(); ctx.translate(tx, ty); ctx.rotate(Math.atan2(dy * sgn, dx * sgn));
                ctx.strokeStyle = '#f4f4f0'; ctx.lineWidth = 0.25;
                ctx.beginPath(); ctx.moveTo(-1.2, -0.9); ctx.lineTo(-1.2, 0.9); ctx.lineTo(1.0, 0); ctx.closePath(); ctx.stroke();
                ctx.restore();
            }
        }
    }
}

/** Speed bumps, speed cameras (and a camera's flash), toll plazas with their islands and barriers (see drive/roadside.js for rs). */
function drawRoadside(ctx, near, rs) {
    for (const e of G.E.values()) {
        if (e.bump < 0 && e.cam < 0 && e.toll < 0 || !near((e.ax + e.bx) / 2, (e.ay + e.by) / 2, 50)) continue;
        const P = (s, l) => [e.ax + e.dx * s + e.rx * l, e.ay + e.dy * s + e.ry * l];
        const quad = (s0, s1, l0, l1, color) => {
            ctx.fillStyle = color; ctx.beginPath();
            [[s0, l0], [s1, l0], [s1, l1], [s0, l1]].forEach(([s, l], k) => ctx[k ? 'lineTo' : 'moveTo'](...P(s, l)));
            ctx.closePath(); ctx.fill();
        };
        if (e.toll >= 0) {
            // The carriageway widens to the booths...
            ctx.fillStyle = '#41454c'; ctx.beginPath();
            const ss = []; for (let s = e.toll - TOLL.taper; s <= e.toll + TOLL.taper + 0.01; s += 2) ss.push(s);
            ss.forEach((s, k) => ctx[k ? 'lineTo' : 'moveTo'](...P(s, tollHalfAt(e, s))));
            for (let k = ss.length - 1; k >= 0; k--) ctx.lineTo(...P(ss[k], -tollHalfAt(e, ss[k])));
            ctx.closePath(); ctx.fill();
            // ...where islands carry the booths, and a canopy spans the lot.
            for (const dir of [1, -1])
                for (let k = 0; k < TOLL.lanes; k++) {
                    const inner = tollLaneLat(k) - TOLL.laneW / 2;
                    quad(e.toll - TOLL.islandHalf, e.toll + TOLL.islandHalf, dir * (inner - TOLL.islandW), dir * inner, '#cfcac0');
                    quad(e.toll - dir * 2.8, e.toll + dir * 0.4, dir * (inner - TOLL.islandW + 0.2), dir * (inner - 0.2), '#f4f4f4');
                    quad(e.toll - dir * (TOLL.islandHalf + 0.6), e.toll - dir * TOLL.islandHalf, dir * (inner - TOLL.islandW), dir * inner, k === 0 ? '#f08a00' : '#1faa3a');
                }
            ctx.globalAlpha = 0.18; quad(e.toll - 5.5, e.toll + 5.5, -TOLL.half - 0.5, TOLL.half + 0.5, '#e8edf2'); ctx.globalAlpha = 1;
        }
        if (e.bump >= 0)
            for (let l = -e.half, k = 0; l < e.half - 0.01; l += 0.6, k++) quad(e.bump - 1.4, e.bump + 1.4, l, Math.min(e.half, l + 0.6), k % 2 ? '#26282b' : '#e9b80c');
        if (e.cam >= 0) {
            const sgn = e.camFrom === e.A ? 1 : -1, [x, y] = P(e.cam, sgn * (e.half + (e.zone === 3 ? 2.6 : 1.6)));
            ctx.fillStyle = '#d9dcdf'; ctx.fillRect(x - 0.45, y - 0.45, 0.9, 0.9);
            ctx.fillStyle = '#1b1f24'; ctx.beginPath(); ctx.arc(x, y, 0.22, 0, Math.PI * 2); ctx.fill();
        }
    }
    if (!rs || rs.length < 8) return;
    if (rs[0] >= 0 && rs[0] < 0.3) {
        ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - rs[0] / 0.3)})`;
        ctx.beginPath(); ctx.arc(rs[1], rs[2], 1 + rs[0] * 20, 0, Math.PI * 2); ctx.fill();
    }
    if (rs[3] === 1) { ctx.fillStyle = '#2a2e33'; ctx.beginPath(); ctx.arc(rs[4], rs[5], 0.35, 0, Math.PI * 2); ctx.fill(); }
    // The barrier arms: across the lane while down, swung back along the island while up.
    for (let k = 0; k < rs[7]; k++) {
        const i = 8 + k * 5, x = rs[i], y = rs[i + 1], a = rs[i + 2], w = rs[i + 3], open = rs[i + 4];
        if (open < 0) continue;
        const hx = x + Math.sin(a) * w / 2, hy = y - Math.cos(a) * w / 2, reach = w * (1 - open * 0.85);
        ctx.strokeStyle = '#d0322b'; ctx.lineWidth = 0.18; ctx.setLineDash([0.4, 0.3]);
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - Math.sin(a) * reach, hy + Math.cos(a) * reach); ctx.stroke();
        ctx.setLineDash([]);
    }
}

function drawArrow(ctx, x, y, ang) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(2.2, 0); ctx.lineTo(0.4, -1.1); ctx.lineTo(0.4, -0.35); ctx.lineTo(-2.2, -0.35);
    ctx.lineTo(-2.2, 0.35); ctx.lineTo(0.4, 0.35); ctx.lineTo(0.4, 1.1); ctx.closePath();
    ctx.fill(); ctx.restore();
}

function drawRoute(ctx, f) {
    if (!f.r || f.r.length < 4) return;
    ctx.strokeStyle = 'rgba(64, 156, 255, 0.35)';
    ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(f.r[0], f.r[1]);
    for (let i = 2; i < f.r.length; i += 2) ctx.lineTo(f.r[i], f.r[i + 1]);
    ctx.stroke();
}

function drawBuildings(ctx, regions, near) {
    for (const b of regions.flatMap(R => R.buildings)) {
        const [x, y, w, h, color, kind] = b;
        const cx = x + w / 2, cy = y + h / 2;
        if (!near(cx, cy, Math.max(w, h) / 2 + 5)) continue;
        if (kind === 9) { ctx.fillStyle = '#b9ae9c'; ctx.fillRect(x, y, w, h); continue; }
        if (kind === 4) {
            // Warehouse: a grey yard around a clad shed with a ridge line.
            ctx.fillStyle = '#c4c0b8'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
            ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x + 1, y + 1, w, h);
            ctx.fillStyle = ['#c9ccd0', '#aebfcc', '#e3dccb', '#cdbb98', '#b7babd', '#7f9fb8'][color % 6]; ctx.fillRect(x, y, w, h);
            ctx.strokeStyle = 'rgba(40,50,60,0.45)'; ctx.lineWidth = 0.35;
            ctx.beginPath();
            if (w >= h) { ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); } else { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); }
            ctx.stroke(); ctx.strokeRect(x, y, w, h);
            continue;
        }
        if (kind === 1) {
            ctx.fillStyle = '#6f9e5a'; ctx.fillRect(x, y, w, h);
            ctx.fillStyle = '#4f7f3f';
            for (let i = 0; i < 9; i++) {
                const tx = x + ((i * 37) % 10 + 1) / 11 * w, ty = y + ((i * 53) % 10 + 1) / 11 * h;
                ctx.beginPath(); ctx.arc(tx, ty, 2.4, 0, Math.PI * 2); ctx.fill();
            }
            continue;
        }
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x + 0.8, y + 0.8, w, h);
        ctx.fillStyle = BUILDING_COLORS[color % BUILDING_COLORS.length];
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = 'rgba(90,60,30,0.35)'; ctx.lineWidth = 0.3;
        ctx.strokeRect(x + 0.15, y + 0.15, w - 0.3, h - 0.3);
        // roof terrace detail
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x + w * 0.15, y + h * 0.15, w * 0.3, h * 0.25);
    }
}

/** How dark it is at an hour (as the examiner judges it: lights needed above 0.5). */
function darkness(h) {
    h = ((h % 24) + 24) % 24;
    if (h < 5.3 || h > 20.7) return 1;
    if (h < 7.2) return 1 - (h - 5.3) / 1.9;
    if (h > 18.6) return (h - 18.6) / 2.1;
    return 0;
}

/** Car parks: asphalt, wall and painted bays. */
function drawLots(ctx, regions, near) {
    for (const R of regions)
        for (const a of R.lots ?? []) {
            const [ox, oy, ux, uy, vx, vy, LU, LV, gate, sw] = a;
            const at = (u, v) => [ox + ux * u + vx * v, oy + uy * u + vy * v];
            const c = at(LU / 2, LV / 2);
            if (!near(c[0], c[1], Math.max(LU, LV))) continue;
            const poly = pts => { ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
            ctx.fillStyle = '#6c6d70';
            poly([at(0, 0), at(LU, 0), at(LU, LV), at(0, LV)]); ctx.fill();
            poly([at(gate - 3.4, -sw - 0.4), at(gate + 3.4, -sw - 0.4), at(gate + 3.4, 0), at(gate - 3.4, 0)]); ctx.fill();
            ctx.strokeStyle = '#ece4d4'; ctx.lineWidth = 0.3;
            ctx.beginPath();
            const seg = (u0, v0, u1, v1) => { const p = at(u0, v0), q = at(u1, v1); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
            seg(0, 0, gate - 3.4, 0); seg(gate + 3.4, 0, LU, 0); seg(LU, 0, LU, LV); seg(LU, LV, 0, LV); seg(0, LV, 0, 0);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.12;
            ctx.beginPath();
            for (let i = 10; i + 2 < a.length; i += 3) {
                const x = a[i], y = a[i + 1], ang = a[i + 2], fx = Math.cos(ang), fy = Math.sin(ang), rx = -fy, ry = fx;
                for (const sd of [-1, 1]) {
                    const cx = x + rx * sd * 1.3, cy = y + ry * sd * 1.3;
                    ctx.moveTo(cx - fx * 2.5, cy - fy * 2.5); ctx.lineTo(cx + fx * 2.5, cy + fy * 2.5);
                }
                ctx.moveTo(x + fx * 2.5 - rx * 1.3, y + fy * 2.5 - ry * 1.3); ctx.lineTo(x + fx * 2.5 + rx * 1.3, y + fy * 2.5 + ry * 1.3);
            }
            ctx.stroke();
            const [px, py] = at(gate + 4.2, -0.6);
            ctx.fillStyle = '#1f5fbf'; ctx.fillRect(px - 1, py - 1, 2, 2);
            ctx.fillStyle = '#fff'; ctx.font = 'bold 1.6px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('P', px, py + 0.1);
        }
}

/** The space the examiner wants the car parked in: [kind, x, y, angle, length, width]. */
function drawParkTarget(ctx, pk, t) {
    const [, x, y, a, L, W] = pk;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = `rgba(46,204,113,${0.2 + 0.1 * Math.sin(t * 3)})`;
    ctx.fillRect(-L / 2, -W / 2, L, W);
    ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 0.25;
    ctx.strokeRect(-L / 2, -W / 2, L, W);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.moveTo(L * 0.3, 0); ctx.lineTo(L * 0.1, -W * 0.25); ctx.lineTo(L * 0.1, W * 0.25); ctx.closePath(); ctx.fill();
    ctx.restore();
}

/** Points at the road user a question is about. */
function drawMark(ctx, [x, y], camA, t) {
    ctx.save();
    ctx.translate(x, y);
    // Big and bold: from high above a car is only a few pixels wide.
    ctx.strokeStyle = 'rgba(27, 27, 27, 0.55)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.arc(0, 0, 4.6 + 0.4 * Math.sin(t * 4), 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(0, 0, 4.6 + 0.4 * Math.sin(t * 4), 0, Math.PI * 2); ctx.stroke();
    ctx.rotate(-camA);
    ctx.translate(0, -5.6 - 0.8 * Math.sin(t * 4));
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 0.45; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2.6, -3.4); ctx.lineTo(-1, -3.4); ctx.lineTo(-1, -6); ctx.lineTo(1, -6); ctx.lineTo(1, -3.4); ctx.lineTo(2.6, -3.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
}

function drawDestination(ctx, d, t) {
    const [x, y] = d;
    const pulse = 3.2 + Math.sin(t * 4) * 0.6;
    ctx.fillStyle = 'rgba(46, 204, 113, 0.25)';
    ctx.beginPath(); ctx.arc(x, y, pulse + 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 0.4;
    ctx.beginPath(); ctx.arc(x, y, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#2ecc71';
    ctx.font = 'bold 2px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('B', x, y);
}

function drawSigns(ctx, regions, f, near, camA) {
    const lightState = new Map();
    for (let i = 0; i < f.l.length; i += 3) lightState.set(f.l[i], [f.l[i + 1], f.l[i + 2]]);

    const signs = regions.flatMap(R => R.signs).filter(s => near(s.x, s.y));
    for (const s of signs) {
        if (s.c === 'light') continue;
        const img = S.images[s.c];
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(-camA);
        ctx.fillStyle = '#555'; ctx.fillRect(-0.1, -0.2, 0.2, 1.4);
        if (img && img.complete) ctx.drawImage(img, -1.45, -3.0, 2.9, 2.9);
        ctx.restore();
    }
    const colors = ['#2ecc71', '#f5b041', '#e74c3c'];
    for (const L of signs) {
        if (L.c !== 'light') continue;
        const st = lightState.get(L.n);
        if (!st) continue;
        let c = st[Math.abs(Math.cos(L.r)) > 0.5 ? 0 : 1];
        if (c === 3) c = performance.now() % 1000 < 500 ? 1 : -1;   // flashing amber: an officer directs the traffic
        ctx.save();
        ctx.translate(L.x, L.y);
        ctx.rotate(-camA);
        ctx.fillStyle = '#151515';
        roundRect(ctx, -0.55, -1.6, 1.1, 3.2, 0.3); ctx.fill();
        for (let k = 0; k < 3; k++) {
            const on = (2 - k) === c;
            ctx.fillStyle = on ? colors[2 - k] : '#3a3a3a';
            if (on) { ctx.shadowColor = colors[2 - k]; ctx.shadowBlur = 8; }
            ctx.beginPath(); ctx.arc(0, -1.0 + k * 1.0, 0.36, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0;
        }
        ctx.restore();
    }
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function drawPedestrian(ctx, x, y, ang, color, child, walking, t) {
    const s = child ? 0.75 : 1;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
    if (walking) {
        const sw = Math.sin(t * 9) * 0.25;
        ctx.fillStyle = '#333';
        ctx.fillRect(sw - 0.1, -0.28, 0.25, 0.18); ctx.fillRect(-sw - 0.1, 0.1, 0.25, 0.18);
    }
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.25, 0.42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5b3a29';
    ctx.beginPath(); ctx.arc(0, 0, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
}

/** The guided drive's railway or tram line, its level crossing, and the train or tram (see drive/rail.js for f.rw). */
function drawRail(ctx, rw, t) {
    const [tram, x0, y0, ang, half, trainS, len, flashing, barrier, dir = 1] = rw;
    ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang);
    if (!tram) {
        ctx.fillStyle = '#8a8274'; ctx.fillRect(-half, -1.6, half * 2, 3.2);
        ctx.fillStyle = '#5d4a38';
        for (let a = -half; a <= half; a += 0.65) if (Math.abs(a) > 4.6) ctx.fillRect(a - 0.12, -1.25, 0.24, 2.5);
    }
    ctx.strokeStyle = tram ? '#6d7075' : '#b4b7bb'; ctx.lineWidth = 0.12;
    for (const s of [-0.72, 0.72]) { ctx.beginPath(); ctx.moveTo(-half, s); ctx.lineTo(half, s); ctx.stroke(); }
    if (!tram) {
        // The half-barriers (down across the right-hand lane of each approach) and the flashing lights.
        const blink = Math.floor(t * 2.2) % 2 === 0;
        for (const k of [1, -1]) {
            ctx.fillStyle = flashing && (k > 0) === blink ? '#ff3a22' : '#4a1410';
            ctx.beginPath(); ctx.arc(k * 4.5, k * 4.2, 0.45, 0, Math.PI * 2); ctx.fill();
            const lift = 1 - barrier, l = 3.5 * Math.max(0.08, 1 - lift);
            for (let i = 0; i < 7; i++) {
                const a0 = i / 7 * l, a1 = (i + 1) / 7 * l;
                ctx.strokeStyle = i % 2 ? '#f4f4f2' : '#c8202a'; ctx.lineWidth = 0.22;
                ctx.beginPath(); ctx.moveTo(k * (4.3 - a0), k * 3.4); ctx.lineTo(k * (4.3 - a1), k * 3.4); ctx.stroke();
            }
        }
    }
    if (trainS < 1e8) {
        ctx.translate(trainS, 0);
        if (dir < 0) ctx.rotate(Math.PI);
        const w = tram ? 2.65 : 3.0;
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-len / 2 + 0.3, -w / 2 + 0.3, len, w);
        if (tram) {
            ctx.fillStyle = '#f2f3f1'; ctx.fillRect(-len / 2, -w / 2, len, w);
            ctx.fillStyle = '#2b6fb5'; ctx.fillRect(-len / 2, -0.25, len, 0.5);
            ctx.fillStyle = '#1b2630'; ctx.fillRect(len / 2 - 1.2, -w / 2 + 0.2, 1.0, w - 0.4);
        } else {
            let x = len / 2;
            for (const [l, c] of [[16, '#d4d6d8'], [14.6, '#c6c9ce'], [14.6, '#c6c9ce'], [14.6, '#c6c9ce']]) {
                ctx.fillStyle = c; ctx.fillRect(x - l, -w / 2, l, w);
                ctx.fillStyle = '#e8731a'; ctx.fillRect(x - l, -0.2, l, 0.4);
                x -= l + 0.9;
            }
            ctx.fillStyle = '#1f2a33'; ctx.fillRect(len / 2 - 1.2, -w / 2 + 0.2, 1.0, w - 0.4);
        }
    }
    ctx.restore();
}

/** A police officer seen from above: navy shoulders, white cap, and the arms as his pose says (7 rest, 8 arm up, 9 arms out, 10 waving over to his left, 11 salute, 12 reading papers, 13 waving on to his right). */
function drawOfficer(ctx, x, y, ang, pose, t) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.lineCap = 'round';
    const arm = (side, dx, dy) => {
        ctx.strokeStyle = '#27395c'; ctx.lineWidth = 0.16;
        ctx.beginPath(); ctx.moveTo(0, side * 0.24); ctx.lineTo(dx, side * 0.24 + dy); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(dx, side * 0.24 + dy, 0.1, 0, Math.PI * 2); ctx.fill();
    };
    const w = 0.7 + 0.7 * Math.sin(t * 4), sweep = side => arm(side, 0.75 * Math.sin(w), side * 0.75 * Math.cos(w));
    if (pose === 9) {
        // Arms out along the road that goes; he beckons one side in, then the other.
        const side = t % 7 < 3.5 ? 1 : -1, pull = t % 3.5 < 2.4 ? 0.5 - 0.5 * Math.cos((t % 3.5) / 0.8 * Math.PI * 2) : 0;
        arm(side, 0.2 * pull, side * (0.75 - 0.45 * pull)); arm(-side, 0, -side * 0.75);
    }
    else if (pose === 10) { arm(1, 0.6, 0.05); sweep(-1); }
    else if (pose === 13) sweep(1);
    else if (pose === 11) arm(1, 0.25, -0.1);
    else if (pose === 12) { arm(1, 0.42, -0.14); arm(-1, 0.42, 0.14); ctx.fillStyle = '#f3efe2'; ctx.fillRect(0.42, -0.12, 0.2, 0.24); }
    else if (pose === 8) arm(1, 0.12, 0.05);
    ctx.fillStyle = '#27395c';
    ctx.beginPath(); ctx.ellipse(0, 0, 0.24, 0.42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6f6f2'; ctx.strokeStyle = '#1b1f2a'; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.arc(0, 0, 0.23, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (pose === 8) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0.05, 0.3, 0.12, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
}

// The learner's vehicles beyond the cars (CarModel in Entities.cs) -> the kind that looks like them: van, truck, bus, two-wheeler.
const PLAYER_KIND = { 4: 7, 5: 1, 6: 4, 7: 10, 8: 6, 9: 10, 10: 10, 11: 10, 12: 1, 13: 4 };

// kind: 0 car, 1 truck, 2 ambulance, 3 parked (broken-down truck), 4 bus
function drawVehicle(ctx, x, y, ang, kind, color, len, wid, flags, t, isPlayer, model = 0) {
    const blink = Math.floor(t * 2.5) % 2 === 0;
    const carModel = kind === 0 ? model : 0;
    const hl = len / 2, hw = wid / 2;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    if (flags & 64) ctx.globalAlpha = 0.35;   // the ghost run
    if (kind === 12) {
        // A bicycle: two thin wheels, the frame between them and the rider's shoulders.
        ctx.strokeStyle = '#222'; ctx.lineWidth = 0.09; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-hl, 0); ctx.lineTo(hl, 0); ctx.stroke();
        ctx.fillStyle = CAR_COLORS[color % CAR_COLORS.length];
        ctx.beginPath(); ctx.ellipse(-0.1, 0, 0.22, 0.27, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore(); return;
    }
    if (kind === 6 || kind === 10) { drawBike(ctx, hl, hw, isPlayer ? '#c8102e' : CAR_COLORS[color % CAR_COLORS.length], flags, blink, isPlayer); ctx.restore(); return; }

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(ctx, -hl + 0.25, -hw + 0.3, len, wid, 0.5); ctx.fill();

    let body = isPlayer ? '#ffffff' : CAR_COLORS[color % CAR_COLORS.length];
    if (kind === 1) body = '#2e5c8a';
    if (kind === 2) body = '#fbfbfb';
    if (kind === 3) body = '#d97b29';
    if (kind === 4) body = '#e8b923';
    if (kind === 5) body = color >= 4 ? '#e6dbc0' : TAXI_COLORS[(G.taxiColor ?? 0) % TAXI_COLORS.length];   // colour 4: a grand taxi
    if (kind === 7) body = '#eeeeec';
    if (kind === 11) body = '#f4f5f6';
    if (isPlayer) body = '#ffffff';

    ctx.fillStyle = body;
    roundRect(ctx, -hl, -hw, len, wid, kind === 0 ? (carModel === 2 ? 0.7 : 0.55) : 0.3); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.08; ctx.stroke();

    if (kind === 0 || kind === 2 || kind === 5 || kind === 6 || kind === 7 || kind === 11) {
        // windshield + rear window + roof
        ctx.fillStyle = '#26323d';
        const roofLength = carModel === 1 ? hl * 0.48 : carModel === 2 ? hl * 0.7 : hl * 0.62;
        roundRect(ctx, hl * 0.18, -hw * 0.78, hl * (carModel === 2 ? 0.4 : 0.42), wid * 0.78, 0.2); ctx.fill();
        if (carModel === 3) {
            roundRect(ctx, -hl * 0.8, -hw * 0.72, hl * 0.16, wid * 0.72, 0.1); ctx.fill();
            ctx.fillStyle = shade(body, -0.18);
            ctx.fillRect(-hl * 0.72, -hw * 0.83, hl * 0.48, wid * 0.83);
            ctx.strokeStyle = '#303236'; ctx.lineWidth = 0.08; ctx.strokeRect(-hl * 0.72, -hw * 0.83, hl * 0.48, wid * 0.83);
        } else {
            roundRect(ctx, -hl * (carModel === 1 ? 0.88 : 0.78), -hw * 0.72,
                hl * (carModel === 1 ? 0.36 : 0.3), wid * 0.72, 0.2); ctx.fill();
            ctx.fillStyle = shade(body, isPlayer ? -0.06 : -0.12);
            roundRect(ctx, -hl * 0.46, -hw * 0.74, roofLength, wid * 0.74, 0.2); ctx.fill();
        }
    } else if (kind === 1 || kind === 3) {
        // cab + cargo box
        ctx.fillStyle = kind === 3 ? '#9aa1a8' : '#d9dde0';
        ctx.fillRect(-hl + 0.2, -hw + 0.15, len * 0.68, wid - 0.3);
        ctx.fillStyle = '#26323d';
        ctx.fillRect(hl - len * 0.2, -hw * 0.8, len * 0.1, wid * 0.8);
    } else if (kind === 4) {
        ctx.fillStyle = '#26323d';
        ctx.fillRect(hl - 0.9, -hw * 0.85, 0.5, wid * 0.85);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        for (let i = 0; i < 4; i++) ctx.fillRect(-hl + 1 + i * 2, -hw * 0.6, 1.2, wid * 0.6);
    }

    if (isPlayer) {
        // Auto-école roof sign (no room for one on a motorcycle)
        if (wid > 1.2) {
            ctx.fillStyle = '#1f5fbf';
            ctx.fillRect(-0.35, -0.55, 0.7, 1.1);
            ctx.fillStyle = '#fff'; ctx.font = 'bold 0.5px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.save(); ctx.rotate(Math.PI / 2); ctx.fillText('A-É', 0, 0); ctx.restore();
        }
        ctx.strokeStyle = '#c8102e'; ctx.lineWidth = 0.18;
        roundRect(ctx, -hl, -hw, len, wid, Math.min(0.55, hw)); ctx.stroke();
    }

    if (kind === 11) {
        // Police: a blue band along each side, and the light bar.
        ctx.fillStyle = '#1d3f8f';
        for (const s of [-1, 1]) ctx.fillRect(-hl + 0.3, s * (hw - 0.16) - 0.09, len - 0.6, 0.18);
        ctx.fillStyle = '#22262c'; ctx.fillRect(hl * 0.06, -hw * 0.72, 0.5, hw * 1.44);
    }
    if (kind === 2 || kind === 11 && (flags & 1)) {
        ctx.fillStyle = '#d62c2c';
        if (kind === 2) ctx.fillRect(-hl + 0.3, -0.18, len - 0.6, 0.36);
        const phase = Math.floor(t * 6) % 2 === 0;
        ctx.fillStyle = phase ? '#2f6bff' : '#ff2f2f';
        ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 18;
        ctx.fillRect(hl * 0.1, -hw * 0.7, 0.4, hw * 0.65);
        ctx.fillStyle = phase ? '#ff2f2f' : '#2f6bff';
        ctx.shadowColor = ctx.fillStyle;
        ctx.fillRect(hl * 0.1, 0.05, 0.4, hw * 0.65);
        ctx.shadowBlur = 0;
    }

    // headlights
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(hl - 0.15, -hw + 0.15, 0.15, 0.35); ctx.fillRect(hl - 0.15, hw - 0.5, 0.15, 0.35);
    // brake lights
    const braking = (flags & 4) !== 0;
    ctx.fillStyle = braking ? '#ff2a2a' : '#7a1515';
    if (braking) { ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 10; }
    ctx.fillRect(-hl, -hw + 0.15, 0.18, 0.4); ctx.fillRect(-hl, hw - 0.55, 0.18, 0.4);
    ctx.shadowBlur = 0;
    // indicators / hazards
    const left = (flags & 8) !== 0 || (flags & 2) !== 0, right = (flags & 16) !== 0 || (flags & 2) !== 0;
    if (blink) {
        ctx.fillStyle = '#ffb000'; ctx.shadowColor = '#ffb000'; ctx.shadowBlur = 12;
        if (left) { ctx.fillRect(hl - 0.35, -hw - 0.05, 0.35, 0.25); ctx.fillRect(-hl, -hw - 0.05, 0.35, 0.25); }
        if (right) { ctx.fillRect(hl - 0.35, hw - 0.2, 0.35, 0.25); ctx.fillRect(-hl, hw - 0.2, 0.35, 0.25); }
        ctx.shadowBlur = 0;
    }
    ctx.restore();
}

/** A two-wheeler from above: two wheels in line, handlebars, the rider's shoulders and helmet. */
function drawBike(ctx, hl, hw, paint, flags, blink, isPlayer) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; roundRect(ctx, -hl + 0.15, -0.18, hl * 2, 0.5, 0.2); ctx.fill();
    ctx.fillStyle = '#17181a';
    roundRect(ctx, hl - 0.6, -0.08, 0.6, 0.16, 0.07); ctx.fill(); roundRect(ctx, -hl, -0.09, 0.62, 0.18, 0.07); ctx.fill();
    ctx.fillStyle = paint; roundRect(ctx, -hl * 0.65, -0.16, hl * 1.25, 0.32, 0.14); ctx.fill();
    ctx.fillStyle = '#17181a'; ctx.fillRect(hl * 0.38, -hw, 0.07, hw * 2);
    ctx.fillStyle = isPlayer ? '#1f5fbf' : '#3a3f47'; roundRect(ctx, -0.32, -0.27, 0.34, 0.54, 0.14); ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffffff' : '#d9dadc'; ctx.beginPath(); ctx.arc(-0.05, 0, 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6c8'; ctx.fillRect(hl - 0.3, -0.07, 0.1, 0.14);
    ctx.fillStyle = (flags & 4) ? '#ff2a2a' : '#7a1515'; ctx.fillRect(-hl, -0.08, 0.12, 0.16);
    if (blink) {
        ctx.fillStyle = '#ffb000';
        if (flags & 10) { ctx.fillRect(hl * 0.4, -hw * 0.6, 0.14, 0.14); ctx.fillRect(-hl + 0.1, -0.3, 0.14, 0.14); }
        if (flags & 18) { ctx.fillRect(hl * 0.4, hw * 0.6 - 0.14, 0.14, 0.14); ctx.fillRect(-hl + 0.1, 0.16, 0.14, 0.14); }
    }
}

/** Puddles and sand drifts (see roadfx.js for the 3D view). */
function drawPatches(ctx, f, near) {
    if (f.sp) S.patches = f.sp;
    const a = S.patches, standing = f.w?.[10] ?? 0, cover = f.w?.[11] ?? 0, wet = f.w?.[5] ?? 0;
    if (!a) return;
    for (let i = 0; i + 6 < a.length; i += 7) {
        const water = a[i] === 1, depth = water ? standing : Math.max(cover, a[i + 6]) * (1 - 0.8 * wet);
        if (depth < 0.03 || !near(a[i + 1], a[i + 2], 6)) continue;
        ctx.fillStyle = water ? `rgba(120,150,180,${0.25 + 0.4 * depth})` : `rgba(205,165,105,${0.75 * depth})`;
        ctx.beginPath(); ctx.ellipse(a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], 0, Math.PI * 2); ctx.fill();
    }
}

function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = c => Math.max(0, Math.min(255, Math.round(c + 255 * amt)));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawMinimap(ctx, f, W, H, dpr) {
    // Centred on the car, north up, about 800 m across.
    // On touch screens the map sits above the pedals and shrinks to leave the road visible.
    const touch = matchMedia('(pointer: coarse)').matches;
    const slot = touch ? minimapSlot(W, H, dpr) : null;
    const size = slot ? slot.size : Math.min(220 * dpr, W * 0.28), span = 800, sc = size / span, half = span / 2;
    const ox = slot ? slot.ox : W - size - 16 * dpr, oy = slot ? slot.oy : H - size - 16 * dpr;
    const [px, py, pa] = f.p;
    const X = x => ox + size / 2 + (x - px) * sc, Y = y => oy + size / 2 + (y - py) * sc;
    ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
    roundRect(ctx, ox - 8 * dpr, oy - 8 * dpr, size + 16 * dpr, size + 16 * dpr, 10 * dpr); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
    const B = G.block;
    for (let cj = Math.floor((py - half) / B); cj <= Math.floor((py + half) / B); cj++)
        for (let ci = Math.floor((px - half) / B); ci <= Math.floor((px + half) / B); ci++) {
            const g = cellInfo(ci, cj), river = g?.f === FEATURE.river;
            if (!g?.f) continue;
            ctx.fillStyle = river ? '#4d97bd' : '#4f8046';
            ctx.fillRect(X((ci + (river ? 0.2 : 0)) * B), Y(cj * B) - 0.5, B * (river ? 0.6 : 1) * sc, B * sc + 1);
        }
    ctx.strokeStyle = '#7b8794'; ctx.lineWidth = Math.max(1.5, 7 * sc);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const e of G.E.values()) {
        if (Math.abs((e.ax + e.bx) / 2 - px) > half + 80 || Math.abs((e.ay + e.by) / 2 - py) > half + 80) continue;
        ctx.moveTo(X(e.ax), Y(e.ay)); ctx.lineTo(X(e.bx), Y(e.by));
    }
    ctx.stroke();
    ctx.strokeStyle = '#f0b84a';
    ctx.beginPath();
    for (const e of G.E.values()) if (e.st === ST.viaduct) { ctx.moveTo(X(e.ax), Y(e.ay)); ctx.lineTo(X(e.bx), Y(e.by)); }
    ctx.stroke();
    if (f.r && f.r.length >= 4) {
        ctx.strokeStyle = '#409cff'; ctx.lineWidth = Math.max(2.5 * dpr, 6 * sc);
        ctx.beginPath(); ctx.moveTo(X(f.r[0]), Y(f.r[1]));
        for (let i = 2; i < f.r.length; i += 2) ctx.lineTo(X(f.r[i]), Y(f.r[i + 1]));
        ctx.stroke();
    }
    ctx.restore();
    if (f.d.length) {
    const ddx = f.d[0] - px, ddy = f.d[1] - py, far = Math.max(Math.abs(ddx), Math.abs(ddy)) / (half - 12 / sc);
    const k = far > 1 ? 1 / far : 1;
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath(); ctx.arc(X(px + ddx * k), Y(py + ddy * k), 5 * dpr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.save(); ctx.translate(X(px), Y(py)); ctx.rotate(pa);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c8102e'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(7 * dpr, 0); ctx.lineTo(-5 * dpr, -5 * dpr); ctx.lineTo(-2 * dpr, 0); ctx.lineTo(-5 * dpr, 5 * dpr); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    const name = S.fetcher.data.get(`${regionOf(px, py).join(',')}`)?.name;
    if (name) {
        ctx.font = `bold ${12 * dpr}px system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillStyle = 'rgba(15, 23, 34, 0.78)';
        const ny = slot?.labelInside ? oy + 5 * dpr : oy - 31 * dpr;
        roundRect(ctx, ox - 8 * dpr, ny - 5 * dpr, ctx.measureText(name).width + 16 * dpr, 22 * dpr, 6 * dpr); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(name, ox, ny);
    }
}
