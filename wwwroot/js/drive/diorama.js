// The trip's diorama look (the iso view, see drive.js): what stands between the camera and the car is cut away, and the
// walls take the warm colours of the lesson scenes. Off in every other view: the uniforms then leave the shaders as they were.

import { THREE } from './core.js';

/**
 * Whether the world is being built for the diorama (set by drive.js at start). The towns then keep to the warm limewashes
 * of the lesson scenes and stay low: from above at an angle, a ten-storey block hides the street on both sides of it.
 */
export const LOOK = { on: false };

/** The storeys of a house as drawn: no more than four in the diorama. */
export const lowRise = floors => LOOK.on ? Math.min(floors, 4) : floors;

/** Shared by every material that can be cut away. uOn: 0 off, 1 on. */
export const CUT = {
    uOn: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    /** The car, and the road user a question is about (the same point when there is none). */
    uA: { value: new THREE.Vector3() },
    uB: { value: new THREE.Vector3() },
    uRadius: { value: 10 }
};

/**
 * Lets a material be cut away round the line of sight to the car: whatever lies above the street within a few metres of
 * it is dropped, with a dithered edge (no transparency to sort), so the car is never hidden by a house. Chains with
 * whatever onBeforeCompile the material already has.
 */
export function cutaway(m) {
    const before = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => {
        before?.call(m, sh, r);
        Object.assign(sh.uniforms, CUT);
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;')
            .replace('#include <project_vertex>', `#include <project_vertex>
                vec4 cutP = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                    cutP = instanceMatrix * cutP;
                #endif
                vCutPos = (modelMatrix * cutP).xyz;`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
                varying vec3 vCutPos;
                uniform float uOn, uRadius;
                uniform vec3 uCam, uA, uB;
                // 1 deep inside the corridor from the point to the camera, 0 outside it.
                float cutAt(vec3 p, vec3 a) {
                    vec3 ab = uCam - a, ap = p - a;
                    float along = dot(ap, ab) / dot(ab, ab);
                    if (along < -0.02 || p.y < a.y + 0.7) return 0.0;
                    float d = length(ap - ab * clamp(along, 0.0, 1.0));
                    // The corridor widens a little towards the camera, so the car keeps some street round it.
                    float r = uRadius * (1.0 + 0.6 * clamp(along * 4.0, 0.0, 1.0));
                    return 1.0 - smoothstep(r * 0.84, r, d);
                }`)
            .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
                if (uOn > 0.5) {
                    float k = max(cutAt(vCutPos, uA), cutAt(vCutPos, uB));
                    // Ordered dither: the edge of the hole dissolves instead of ending in a hard line.
                    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
                    if (k > 0.0 && k >= n) discard;
                }`);
    };
    m.customProgramCacheKey = () => 'cut|' + (key ? key.call(m) : '');
    return m;
}
