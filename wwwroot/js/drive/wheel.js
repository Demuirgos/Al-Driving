// Steering wheels, pedals and shifters for the live drive.
//
// A wheel set reaches the browser as one or more non-standard gamepads (the wheel, the pedals and the shifter may be
// separate USB devices), and every make numbers its axes and buttons its own way. So nothing is guessed: the driver
// shows the page each control once (turn the wheel, press each pedal, press each button) and the bindings are kept on
// the device. Every binding names its own device, so a wheel from one maker and pedals from another work together.
//
// Browsers give no force feedback to a wheel: its own centring spring (in the maker's software) has to do.

const STORE = 'eldriving.drive.wheel.v1';

/** Wheel buttons can work these controls (the keyboard's names, see keybindings.js). */
export const WHEEL_ACTIONS = ['sigL', 'sigR', 'shiftUp', 'shiftDown', 'horn', 'lights', 'beam', 'flash', 'hazard', 'fog',
    'belt', 'brake', 'clutch', 'retarder', 'triangle', 'camera', 'pause', 'map', 'mute', 'lookL', 'lookR',
    'mirrorL', 'mirror', 'mirrorR', 'recentre'];
/** The gates of an H-pattern shifter. */
export const GEARS = ['1', '2', '3', '4', '5', '6', 'R'];
const PEDALS = ['gas', 'brake', 'clutch'];

let config = null;
let capture = null;
let watch = null;
// Chrome reports an axis nobody has touched yet as exactly 0, whatever its rest position: a pedal resting at +1 would
// read half pressed. Until an axis has said something else, it is at rest.
const woken = new Set();

/** Reads the saved set-up again (a drive starts: the settings may have changed it since). */
export function reloadWheel() { config = null; }

const blank = () => ({ steer: null, gas: null, brake: null, clutch: null, buttons: {}, gears: {}, lock: 1 });

function load() {
    if (config) return config;
    config = blank();
    try {
        const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
        if (saved && typeof saved === 'object') {
            for (const k of ['steer', ...PEDALS]) if (validAxis(saved[k])) config[k] = saved[k];
            for (const [a, b] of Object.entries(saved.buttons ?? {})) if (WHEEL_ACTIONS.includes(a) && validButton(b)) config.buttons[a] = b;
            for (const [g, b] of Object.entries(saved.gears ?? {})) if (GEARS.includes(g) && validButton(b)) config.gears[g] = b;
            if (saved.lock >= 0.25 && saved.lock <= 1) config.lock = saved.lock;
        }
    } catch (error) {
        console.warn('Saved steering wheel set-up could not be read; starting afresh.', error);
    }
    return config;
}
const validAxis = a => a && typeof a.pad === 'string' && Number.isInteger(a.axis);
const validButton = b => b && typeof b.pad === 'string' && Number.isInteger(b.button);

function save() {
    try { localStorage.setItem(STORE, JSON.stringify(config)); } catch { /* private mode: kept for this visit */ }
}

const pads = () => [...(navigator.getGamepads?.() ?? [])].filter(p => p && p.connected);
const padById = (list, id) => list.find(p => p.id === id);
/** A short name for a device: its id without the vendor and product numbers browsers add. */
const shortName = id => id.replace(/\s*\(.*?(vendor|product|STANDARD GAMEPAD).*?\)\s*/gi, ' ').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').trim() || id;

function rawAxis(pad, i) {
    const v = pad.axes[i] ?? 0;
    const key = pad.id + '|' + i;
    if (v !== 0) woken.add(key);
    return woken.has(key) ? v : null;
}

function pedalValue(b, list) {
    const pad = padById(list, b.pad);
    if (!pad) return null;
    const v = rawAxis(pad, b.axis);
    if (v === null || b.full === b.rest) return 0;
    const x = (v - b.rest) / (b.full - b.rest);
    // A little play at the top and the bottom of the travel: a pedal at rest is off, one floored is fully on.
    return Math.max(0, Math.min(1, (x - 0.03) / 0.94));
}

function steerValue(b, list) {
    const pad = padById(list, b.pad);
    if (!pad) return null;
    const v = (pad.axes[b.axis] ?? 0) * (b.invert ? -1 : 1);
    return Math.max(-1, Math.min(1, v / load().lock));
}

const held = (b, list) => {
    const pad = b && padById(list, b.pad), btn = pad?.buttons[b.button];
    return !!btn && (btn.pressed || btn.value > 0.5);
};

/**
 * What the wheel set asks for this frame, or null when none is set up and plugged in: steer -1..1, gas / brake /
 * clutch 0..1 (clutch null without a pedal), gear (null without a shifter; 0 neutral, -1 reverse), the actions
 * whose buttons are held, and the ids of the devices in use (a gamepad among them is not read as a gamepad too).
 */
export function pollWheel() {
    const c = load();
    if (!c.steer && !c.gas && !c.brake) return null;
    const list = pads();
    const steer = c.steer ? steerValue(c.steer, list) : null;
    const gas = c.gas ? pedalValue(c.gas, list) : null, brake = c.brake ? pedalValue(c.brake, list) : null;
    if (steer === null && gas === null && brake === null) return null;   // unplugged
    const out = { steer: steer ?? 0, gas: gas ?? 0, brake: brake ?? 0, clutch: c.clutch ? pedalValue(c.clutch, list) : null, gear: null, actions: [], pads: new Set() };
    for (const k of ['steer', ...PEDALS]) if (c[k]) out.pads.add(c[k].pad);
    for (const [a, b] of Object.entries(c.buttons)) { out.pads.add(b.pad); if (held(b, list)) out.actions.push(a); }
    const gates = Object.entries(c.gears);
    if (gates.length) {
        out.gear = 0;
        for (const [g, b] of gates) { out.pads.add(b.pad); if (held(b, list)) out.gear = g === 'R' ? -1 : +g; }
    }
    return out;
}

// ---------------------------------------------------------------- settings page

/** The set-up as the settings page shows it: what is bound to what, on which device, and the devices seen now. */
export function getWheelSetup() {
    const c = load(), list = pads();
    const axis = b => b ? { device: shortName(b.pad), index: b.axis, connected: !!padById(list, b.pad) } : null;
    const button = b => b ? { device: shortName(b.pad), index: b.button, connected: !!padById(list, b.pad) } : null;
    return {
        steer: axis(c.steer), gas: axis(c.gas), brake: axis(c.brake), clutch: axis(c.clutch),
        buttons: Object.fromEntries(WHEEL_ACTIONS.map(a => [a, button(c.buttons[a])])),
        gears: Object.fromEntries(GEARS.map(g => [g, button(c.gears[g])])),
        lock: Math.round(c.lock * 100),
        devices: list.map(p => ({ name: shortName(p.id), standard: p.mapping === 'standard', axes: p.axes.length, buttons: p.buttons.length }))
    };
}

export function setWheelLock(percent) {
    load().lock = Math.max(0.25, Math.min(1, percent / 100));
    save();
}

/** Forgets one binding: 'steer', a pedal, 'button:<action>' or 'gear:<gate>'. */
export function clearWheelBinding(target) {
    const c = load();
    const [kind, name] = target.split(':');
    if (kind === 'button') delete c.buttons[name];
    else if (kind === 'gear') delete c.gears[name];
    else if (kind === 'steer' || PEDALS.includes(kind)) c[kind] = null;
    save();
}

export function resetWheel() {
    config = blank();
    save();
}

export function cancelWheelCapture() {
    capture?.finish({ ok: false, reason: 'cancelled' });
}

const snapshot = list => new Map(list.map(p => [p.id, { axes: [...p.axes], buttons: p.buttons.map(b => b.pressed || b.value > 0.5) }]));
const boundAxes = (except) => ['steer', ...PEDALS].filter(k => k !== except && load()[k]).map(k => load()[k]);

/**
 * Waits for the driver to show one control, binds it and resolves { ok, reason?, taken? }:
 *   steer – the wheel turned (from straight) to the right;
 *   gas / brake / clutch – the pedal pressed to the floor and let go (its rest and full travel are measured);
 *   button:<action> or gear:<gate> – a button pressed.
 * Gives up after 20 s, or when cancelled.
 */
export function captureWheel(target) {
    cancelWheelCapture();
    const [kind, name] = target.split(':');
    return new Promise(resolve => {
        const state = { start: performance.now(), base: snapshot(pads()), pick: null, settle: 0, raf: 0 };
        const finish = r => {
            if (capture !== state) return;
            cancelAnimationFrame(state.raf);
            capture = null;
            if (r.ok) save();
            resolve(r);
        };
        state.finish = finish;
        capture = state;
        const tick = () => {
            if (capture !== state) return;
            if (performance.now() - state.start > 20000) { finish({ ok: false, reason: 'timeout' }); return; }
            const list = pads();
            for (const p of list) if (!state.base.has(p.id)) state.base.set(p.id, { axes: [...p.axes], buttons: p.buttons.map(() => false) });
            const r = kind === 'button' || kind === 'gear' ? stepButton(state, list, kind, name)
                : kind === 'steer' ? stepSteer(state, list) : stepPedal(state, list, kind);
            if (r) finish(r); else state.raf = requestAnimationFrame(tick);
        };
        tick();
    });
}

function stepButton(state, list, kind, name) {
    for (const p of list) {
        const before = state.base.get(p.id).buttons;
        const i = p.buttons.findIndex((b, k) => (b.pressed || b.value > 0.5) && !before[k]);
        if (i < 0) continue;
        const b = { pad: p.id, button: i }, c = load();
        const same = o => o && o.pad === b.pad && o.button === b.button;
        const other = Object.entries(c.buttons).map(([a, o]) => ['button:' + a, o]).find(([a, o]) => same(o) && !(kind === 'button' && a === 'button:' + name))
            ?? Object.entries(c.gears).map(([g, o]) => ['gear:' + g, o]).find(([g, o]) => same(o) && !(kind === 'gear' && g === 'gear:' + name));
        if (other) return { ok: false, reason: 'taken', taken: other[0] };
        (kind === 'button' ? c.buttons : c.gears)[name] = b;
        return { ok: true };
    }
    return null;
}

/** The axis that has moved furthest from where it started (leaving out those bound to something else). */
function furthest(state, list, skip) {
    let best = null;
    for (const p of list) {
        const base = state.base.get(p.id).axes;
        p.axes.forEach((v, i) => {
            if (skip.some(b => b.pad === p.id && b.axis === i)) return;
            const d = Math.abs(v - base[i]);
            if (!best || d > best.d) best = { pad: p, axis: i, d, v, from: base[i] };
        });
    }
    return best;
}

function stepSteer(state, list) {
    const m = furthest(state, list, boundAxes('steer'));
    // A quarter of the axis is far more than any pedal's jitter, and well short of a wheel's full turn.
    if (!m || m.d < 0.25) return null;
    // Hold it there a moment: the hand that brushes a pedal lets go of it.
    if (!state.pick || state.pick.pad !== m.pad.id || state.pick.axis !== m.axis) { state.pick = { pad: m.pad.id, axis: m.axis }; state.settle = performance.now(); return null; }
    if (performance.now() - state.settle < 250) return null;
    load().steer = { pad: m.pad.id, axis: m.axis, invert: m.v < m.from };
    return { ok: true };
}

function stepPedal(state, list, which) {
    const s = state;
    if (!s.pick) {
        const m = furthest(state, list, boundAxes(which));
        if (!m || m.d < 0.5) return null;
        s.pick = { pad: m.pad.id, axis: m.axis, from: m.from, full: m.v };
        return null;
    }
    const pad = padById(list, s.pick.pad);
    if (!pad) return { ok: false, reason: 'unplugged' };
    const v = pad.axes[s.pick.axis] ?? 0, P = s.pick;
    // Furthest the pedal went is its full travel…
    if (Math.abs(v - P.from) > Math.abs(P.full - P.from)) P.full = v;
    // …and where it comes back to and stays, its rest (not where it seemed to start: see `woken`).
    const back = Math.abs(v - P.full) > 0.6 * Math.max(0.5, Math.abs(P.full - P.from));
    if (!back) { s.settle = 0; P.last = v; return null; }
    if (!s.settle || Math.abs(v - P.last) > 0.02) { s.settle = performance.now(); P.last = v; return null; }
    if (performance.now() - s.settle < 300) return null;
    load()[which] = { pad: P.pad, axis: P.axis, rest: v, full: P.full };
    woken.add(P.pad + '|' + P.axis);
    return { ok: true };
}

/**
 * Keeps the meters inside `root` live while the settings are open: [data-wheel-meter="steer|gas|brake|clutch"]
 * get --v (steer -1..1, pedals 0..1), [data-wheel-button] lights up while its button is held. `page` (a .NET
 * object) hears DevicesChanged when a controller comes or goes.
 */
export function watchWheel(root, page) {
    unwatchWheel();
    const changed = () => page?.invokeMethodAsync('DevicesChanged').catch(() => { });
    window.addEventListener('gamepadconnected', changed);
    window.addEventListener('gamepaddisconnected', changed);
    const tick = () => {
        if (!watch) return;
        if (!root.isConnected) { unwatchWheel(); return; }
        const c = load(), list = pads();
        for (const el of root.querySelectorAll('[data-wheel-meter]')) {
            const k = el.dataset.wheelMeter, b = c[k];
            const v = !b ? 0 : k === 'steer' ? steerValue(b, list) ?? 0 : pedalValue(b, list) ?? 0;
            el.style.setProperty('--v', v.toFixed(3));
        }
        for (const el of root.querySelectorAll('[data-wheel-button]')) {
            const [kind, name] = el.dataset.wheelButton.split(':');
            el.classList.toggle('live', held(kind === 'gear' ? c.gears[name] : c.buttons[name], list));
        }
        watch.raf = requestAnimationFrame(tick);
    };
    watch = { raf: requestAnimationFrame(tick), changed };
}

export function unwatchWheel() {
    if (!watch) return;
    cancelAnimationFrame(watch.raf);
    window.removeEventListener('gamepadconnected', watch.changed);
    window.removeEventListener('gamepaddisconnected', watch.changed);
    watch = null;
}
