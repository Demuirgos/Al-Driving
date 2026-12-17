// Procedural sound with WebAudio: engine, road and wind noise, indicator ticks, horn, sirens,
// scooters and a city ambience. Nothing is downloaded. Starts on the first key press (browsers
// only allow sound after a user gesture). N mutes; the choice is remembered.

const MUTE_KEY = 'eldriving.mute';
let A = null;

export function isMuted() { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } }

export function toggleMute() {
    const m = !isMuted();
    try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* private mode */ }
    if (A) A.master.gain.setTargetAtTime(m ? 0 : 0.9, A.ctx.currentTime, 0.05);
    return m;
}

function noiseBuffer(ctx, seconds = 2) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
        // Slightly brown noise: warmer than white.
        last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
        d[i] = last * 3.2 + (Math.random() * 2 - 1) * 0.15;
    }
    return b;
}

function whiteBuffer(ctx, seconds = 2) {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
}

function loopNoise(ctx, buf) {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.start(0, Math.random() * 1.5);
    return s;
}

/** Call from a key handler. Safe to call often. */
export function audioStart() {
    if (A) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    let ctx;
    try { ctx = new AudioContext(); } catch { return; }
    const master = ctx.createGain();
    master.gain.value = isMuted() ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    const noise = noiseBuffer(ctx);
    const gain = (v, to = master) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };

    // Engine: two saws an octave apart through a low-pass that opens with throttle.
    const engGain = gain(0);
    const engFilter = ctx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.Q.value = 2.5;
    engFilter.connect(engGain);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const o2g = ctx.createGain(); o2g.gain.value = 0.35;
    o1.connect(engFilter); o2.connect(o2g).connect(engFilter);
    o1.start(); o2.start();
    // Engine rumble: noise band around the firing frequency.
    const rumbleF = ctx.createBiquadFilter(); rumbleF.type = 'bandpass'; rumbleF.Q.value = 3;
    const rumbleG = gain(0);
    loopNoise(ctx, noise).connect(rumbleF).connect(rumbleG);

    // Tyres on the road and wind.
    const roadF = ctx.createBiquadFilter(); roadF.type = 'lowpass'; roadF.frequency.value = 420;
    const roadG = gain(0);
    loopNoise(ctx, noise).connect(roadF).connect(roadG);
    const windF = ctx.createBiquadFilter(); windF.type = 'highpass'; windF.frequency.value = 900;
    const windG = gain(0);
    loopNoise(ctx, noise).connect(windF).connect(windG);

    // City bed: distant traffic hum.
    // Tyre squeal: band-passed noise, only when the tyres are sliding.
    const squealF = ctx.createBiquadFilter(); squealF.type = 'bandpass'; squealF.frequency.value = 1300; squealF.Q.value = 6;
    const squealG = gain(0);
    loopNoise(ctx, noise).connect(squealF).connect(squealG);

    // Weather: the hiss of rain, its drumming on the roof (heard from the seat), tyres on a wet road, wind gusts.
    const white = whiteBuffer(ctx);
    const rainF = ctx.createBiquadFilter(); rainF.type = 'highpass'; rainF.frequency.value = 1400;
    const rainF2 = ctx.createBiquadFilter(); rainF2.type = 'lowpass'; rainF2.frequency.value = 7500;
    const rainG = gain(0);
    loopNoise(ctx, white).connect(rainF).connect(rainF2).connect(rainG);
    const roofF = ctx.createBiquadFilter(); roofF.type = 'bandpass'; roofF.frequency.value = 520; roofF.Q.value = 0.7;
    const roofG = gain(0);
    loopNoise(ctx, white).connect(roofF).connect(roofG);
    const wetF = ctx.createBiquadFilter(); wetF.type = 'bandpass'; wetF.frequency.value = 2300; wetF.Q.value = 0.6;
    const wetG = gain(0);
    loopNoise(ctx, white).connect(wetF).connect(wetG);
    const gustF = ctx.createBiquadFilter(); gustF.type = 'lowpass'; gustF.frequency.value = 380;
    const gustG = gain(0);
    loopNoise(ctx, noise).connect(gustF).connect(gustG);

    // Sand and gravel hissing under the tyres; the judder of ABS; the growl of a retarder.
    const sandF = ctx.createBiquadFilter(); sandF.type = 'bandpass'; sandF.frequency.value = 3400; sandF.Q.value = 0.5;
    const sandG = gain(0);
    loopNoise(ctx, white).connect(sandF).connect(sandG);
    const absF = ctx.createBiquadFilter(); absF.type = 'lowpass'; absF.frequency.value = 140;
    const absG = gain(0);
    loopNoise(ctx, noise).connect(absF).connect(absG);
    const retF = ctx.createBiquadFilter(); retF.type = 'bandpass'; retF.frequency.value = 170; retF.Q.value = 2;
    const retG = gain(0);
    loopNoise(ctx, noise).connect(retF).connect(retG);

    const bedF = ctx.createBiquadFilter(); bedF.type = 'lowpass'; bedF.frequency.value = 300;
    const bedG = gain(0.05);
    loopNoise(ctx, noise).connect(bedF).connect(bedG);

    // Siren (one voice, follows the nearest emergency vehicle).
    const sirenPan = ctx.createStereoPanner(); sirenPan.connect(master);
    const sirenG = ctx.createGain(); sirenG.gain.value = 0; sirenG.connect(sirenPan);
    const siren = ctx.createOscillator(); siren.type = 'triangle'; siren.frequency.value = 700;
    siren.connect(sirenG); siren.start();

    // Scooter buzz (nearest scooter).
    const scootPan = ctx.createStereoPanner(); scootPan.connect(master);
    const scootF = ctx.createBiquadFilter(); scootF.type = 'bandpass'; scootF.Q.value = 1.2; scootF.frequency.value = 900;
    const scootG = ctx.createGain(); scootG.gain.value = 0;
    scootF.connect(scootG).connect(scootPan);
    const scoot = ctx.createOscillator(); scoot.type = 'sawtooth'; scoot.frequency.value = 160;
    scoot.connect(scootF); scoot.start();

    // Player horn: two detuned square waves through a band-pass, switched on and off.
    const hornG = gain(0);
    const hornF = ctx.createBiquadFilter(); hornF.type = 'bandpass'; hornF.frequency.value = 900; hornF.Q.value = 0.8;
    hornF.connect(hornG);
    for (const f of [415, 498]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(hornF); o.start(); }

    A = {
        ctx, master, noise, o1, o2, engFilter, engGain, rumbleF, rumbleG, roadG, windG, bedG,
        siren, sirenG, sirenPan, scoot, scootG, scootPan, hornG, squealG, squealF, sandG, absG, retG, retF, brakeWas: false, stalledWas: false, grindWas: false, rainG, roofG, wetG, gustG, gustF,
        lastBlink: false, lastSpeed: 0, nextHorn: ctx.currentTime + 3, rpm: 900, lastThud: 0
    };
}

export function audioStop() {
    if (!A) return;
    try { A.ctx.close(); } catch { /* already closed */ }
    A = null;
}

function blip(freq, dur, vol, { type = 'square', pan = 0, attack = 0.005, filter = 0 } = {}) {
    const { ctx, master } = A;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    let node = o;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); node = f; }
    node.connect(g).connect(p).connect(master);
    o.start(t); o.stop(t + dur + 0.02);
}

/** A roll of thunder: a crack, then a long low rumble. */
function thunder(vol) {
    const { ctx, master, noise } = A;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 3.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.9);
    g.gain.linearRampToValueAtTime(vol * 0.7, t + 1.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 5.5);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random()); s.stop(t + 5.6);
}

function thud(vol) {
    const { ctx, master, noise } = A;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    s.connect(f).connect(g).connect(master);
    s.start(t); s.stop(t + 0.55);
    blip(70, 0.35, vol * 0.6, { type: 'sine' });
}

const GEARS = [0, 17, 33, 52, 74, 400];

/** The brakes and the gearbox: ABS, retarder, sand under the tyres, the sigh of air brakes, a stall, a refused gear. */
function machineSounds(player, v, t, set) {
    const flags = player.flags ?? 0;
    set(A.sandG.gain, Math.min(0.14, (player.sand ?? 0) * v * 0.014), 0.05);
    set(A.absG.gain, (flags & 1) && Math.floor(t * 24) % 2 ? 0.9 : 0, 0.008);
    set(A.retG.gain, flags & 4 ? 0.5 : 0, 0.08);
    A.retF.frequency.setTargetAtTime(90 + v * 8, A.ctx.currentTime, 0.1);
    if (A.brakeWas && !player.braking && (flags & 512)) airSigh();
    A.brakeWas = !!player.braking;
    if ((flags & 8) && !A.stalledWas) thud(0.12);
    A.stalledWas = !!(flags & 8);
    if ((flags & 256) && !A.grindWas) blip(95, 0.22, 0.1, { filter: 900 });
    A.grindWas = !!(flags & 256);
}

/** Air let out of the brake chambers as the pedal comes up. */
function airSigh() {
    const { ctx } = A, now = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = A.noise; f.type = 'highpass'; f.frequency.value = 2600;
    g.gain.setValueAtTime(0.3, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(f).connect(g).connect(A.master);
    src.start(now, Math.random()); src.stop(now + 0.5);
}

/**
 * Per-frame update. player: {x, y, a, speed, signal, keys}; vehicles: Map of tracked vehicles with
 * kind, x, y, speed, flags; listenerYaw: where the camera looks (sim angle).
 */
export function audioUpdate(dt, t, player, vehicles, listenerYaw, paused) {
    if (!A) return;
    const { ctx } = A, now = ctx.currentTime;
    const set = (param, v, tc = 0.06) => param.setTargetAtTime(v, now, tc);
    if (paused) {
        for (const g of [A.engGain, A.rumbleG, A.roadG, A.windG, A.sirenG, A.scootG, A.hornG, A.squealG, A.sandG, A.absG, A.retG, A.rainG, A.roofG, A.wetG, A.gustG]) set(g.gain, 0);
        return;
    }
    const v = Math.abs(player.speed), kmh = v * 3.6;
    // The simulation's gearbox gives the revs and the throttle when it sends them.
    const throttle = player.throttle !== undefined ? player.throttle > 0.15 : (player.keys & 1) !== 0 || (player.keys & 2) !== 0 && player.speed < 0.3;
    set(A.squealG.gain, Math.min(0.09, (player.slip ?? 0) * 0.1 * Math.min(1, v / 6)) * (1 - 0.7 * (player.weather?.wet ?? 0)) * (1 - (player.sand ?? 0)), 0.05);
    machineSounds(player, v, t, set);
    A.squealF.frequency.setTargetAtTime(1150 + (player.slip ?? 0) * 400, now, 0.1);

    // Engine rpm from a simple five-speed box.
    let g = 1;
    while (g < GEARS.length - 1 && kmh > GEARS[g]) g++;
    const lo = GEARS[g - 1], hi = GEARS[g];
    const frac = Math.min(1, (kmh - lo) / (hi - lo));
    const target = kmh < 3 ? 850 + (throttle ? 900 : 0) : 1050 + frac * 2700 + (throttle ? 250 : 0);
    if (player.rpm !== undefined) A.rpm = player.rpm;
    else A.rpm += (target - A.rpm) * Math.min(1, dt * (target > A.rpm ? 5 : 3));
    const fire = A.rpm / 60 * 2 * (player.enginePitch ?? 1);   // four cylinders: two firings per revolution
    set(A.o1.frequency, fire, 0.03);
    set(A.o2.frequency, fire * 0.5, 0.03);
    set(A.engFilter.frequency, 180 + A.rpm * 0.12 + (throttle ? 520 : 0));
    const running = Math.min(1, A.rpm / 400);   // a stalled engine is silent
    set(A.engGain.gain, (0.05 + (throttle ? 0.05 : 0) + Math.min(0.04, A.rpm / 100000)) * running);
    set(A.rumbleF.frequency, fire * 1.5);
    set(A.rumbleG.gain, (0.15 + (throttle ? 0.2 : 0)) * running);
    set(A.roadG.gain, Math.min(0.5, v * 0.025));
    set(A.windG.gain, Math.min(0.12, v * v * 0.00018));

    // Weather.
    const w = player.weather;
    if (w) {
        const inside = !!player.inside;
        set(A.rainG.gain, w.rain * (inside ? 0.05 : 0.13), 0.4);
        set(A.roofG.gain, inside ? w.rain * 0.16 : 0, 0.4);
        set(A.wetG.gain, w.wet * Math.min(0.16, v * 0.009), 0.2);
        const gust = Math.max(0, Math.sin(t * 0.31) * 0.55 + Math.sin(t * 0.83) * 0.3 + 0.25);
        set(A.gustG.gain, w.wind * w.wind * gust * 0.16, 0.3);
        set(A.gustF.frequency, 260 + gust * 260, 0.3);
        if (w.thunderIn !== undefined) {
            w.thunderIn -= dt;
            if (w.thunderIn <= 0) { thunder(w.thunderVol ?? 0.3); w.thunderIn = undefined; }
        }
    }

    // Indicator relay: a click on each change of the blink phase.
    const blink = Math.floor(t * 2.5) % 2 === 0;
    if (player.signal !== 0 && blink !== A.lastBlink) blip(blink ? 2400 : 1700, 0.03, 0.05, { filter: 3500 });
    A.lastBlink = blink;

    // Horn.
    set(A.hornG.gain, (player.keys & 128) ? 0.07 : 0, 0.015);

    // Collision: a sudden stop.
    if (dt > 0) {
        const decel = (A.lastSpeed - v) / dt;
        if (A.lastSpeed > 2.2 && decel > 25 && now - A.lastThud > 0.8) { thud(Math.min(0.5, A.lastSpeed * 0.05)); A.lastThud = now; }
    }
    A.lastSpeed = v;

    // Nearest siren and nearest scooter, panned by their bearing.
    let sir = null, sd = 1e9, sc = null, scd = 1e9;
    for (const o of vehicles.values()) {
        const d = Math.hypot(o.x - player.x, o.y - player.y);
        if ((o.flags & 1) && d < sd) { sd = d; sir = o; }
        if ((o.kind === 6 || o.kind === 10) && d < scd) { scd = d; sc = o; }
    }
    const panOf = o => {
        const a = Math.atan2(o.y - player.y, o.x - player.x) - listenerYaw;
        return Math.max(-0.9, Math.min(0.9, Math.sin(a)));   // y-down map: positive = to the right
    };
    if (sir && sd < 260) {
        set(A.siren.frequency, Math.floor(t * 1.6) % 2 ? 940 : 660, 0.01);
        set(A.sirenG.gain, 0.09 / (1 + sd / 25));
        set(A.sirenPan.pan, panOf(sir));
    } else set(A.sirenG.gain, 0);
    if (sc && scd < 60) {
        set(A.scoot.frequency, 110 + Math.abs(sc.speed) * 14);
        set(A.scootG.gain, 0.06 / (1 + scd / 8));
        set(A.scootPan.pan, panOf(sc));
    } else set(A.scootG.gain, 0);

    // Somebody somewhere always has a reason to honk.
    if (now > A.nextHorn) {
        const f = 340 + Math.random() * 220;
        const pan = Math.random() * 1.6 - 0.8, vol = 0.012 + Math.random() * 0.02;
        blip(f, 0.18 + Math.random() * 0.25, vol, { pan, filter: 1400 });
        if (Math.random() < 0.4) setTimeout(() => A && blip(f, 0.15, vol, { pan, filter: 1400 }), 260);
        A.nextHorn = now + 4 + Math.random() * 9;
    }
}
