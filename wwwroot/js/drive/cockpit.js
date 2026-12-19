// What the driver sees from the seat: each vehicle's own interior (interior-cars.js for the cars, interior-cabs.js for the
// van, lorries and buses, interior-bikes.js for the rider's view of a motorcycle), the instrument panel and the mirrors.
//
// Low-poly but laid out like the real thing: dashboards, door cards and headliners are skins drawn through a few carefully
// placed cross-sections, every facet flat; the parts on them (vents, knobs, switches, stalks) are separate small pieces.

import { THREE, S } from './core.js';
import { drawCluster } from './cabin-kit.js';
import { carInterior } from './interior-cars.js';
import { cabInterior } from './interior-cabs.js';
import { makeHandlebars } from './interior-bikes.js';

/**
 * The interior of the learner's vehicle, model number as CarModel (Entities.cs), L x W, with the gearbox chosen (0 automatic,
 * 1 manual, 2 with a clutch pedal). Returns { group, cluster, nav, glass, rt, rearCam, eye, gaze?, rearEye, steer(angle) }.
 */
export function makeCockpit(model, L, W, gearbox = 0) {
    if (model >= 7 && model <= 11) return makeHandlebars(model);
    if ([4, 5, 6, 12, 13].includes(model)) return cabInterior(model, L, W, gearbox);
    return carInterior(model, L, W, gearbox);
}

/** Renders what the mirrors show. Every third frame is plenty for a mirror; it sees only the near scene. */
const tmpEye = new THREE.Vector3(), tmpDir = new THREE.Vector3();
export function renderMirror() {
    const C = S.cockpit, M = S.player.group.matrix;
    if ((S.mirrorTick++ % 3) !== 0) return;
    const cam = C.rearCam;
    cam.position.copy(tmpEye.set(...C.rearEye).applyMatrix4(M));
    const look = tmpDir.set(C.rearEye[0] - 19.4, 1.0, 0).applyMatrix4(M);
    cam.lookAt(look);
    for (const g of C.glass) g.visible = false;
    // In a headset three.js would draw the head's view instead of the mirror's: the mirror is not an XR view.
    const xr = S.renderer.xr.enabled, before = S.renderer.getRenderTarget();
    S.renderer.xr.enabled = false;
    S.renderer.setRenderTarget(C.rt);
    S.renderer.render(S.scene, cam);
    S.renderer.xr.enabled = xr;
    S.renderer.setRenderTarget(before);
    for (const g of C.glass) g.visible = true;
}

/** Redraws the instrument panel when anything on it changes. */
export function updateCluster(f, t) {
    const K = S.cockpit.cluster;
    const I = {
        kmh: Math.round(Math.abs(f.p[3]) * 3.6), blink: Math.floor(t * 2.5) % 2 === 0, sig: f.p[4], belt: f.p[6] === 1, reverse: f.p[3] < -0.1, lights: f.p[18] >= 1,
        harm: f.p[19] ?? 0, gear: f.p[14], flags: f.p[24] ?? 0, rpm: f.p[13], redline: f.p[27] || 6000, air: f.p[25] ?? 0, hazard: f.p[29] === 1, bike: !!S.special?.bike
    };
    const revs = Math.round(I.rpm / I.redline * (K.style === 'analog' || K.style === 'truck' || K.style === 'bus' || K.style === 'super' ? 60 : 24));
    const key = `${I.gear}|${revs}|${I.flags & 0x7f}|${I.kmh}|${I.blink && (I.sig !== 0 || I.hazard) ? I.sig || 9 : 0}|${I.belt}|${I.reverse}|${I.lights}|${I.harm > 0.3}|${Math.round(I.air * 4)}`;
    if (key === K.key) return;
    K.key = key;
    drawCluster(K, I);
}
