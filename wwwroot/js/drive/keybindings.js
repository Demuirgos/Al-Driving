const STORAGE_KEY = 'eldriving.drive.bindings.v1';

const DEFAULTS = {
    up: ['ArrowUp', 'KeyW', 'KeyZ'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    brake: ['Space'],
    sigL: ['KeyQ'],
    sigR: ['KeyE'],
    belt: ['KeyB'],
    horn: ['KeyH'],
    lights: ['KeyF'],
    beam: ['KeyT'],
    hazard: ['KeyK'],
    flash: ['KeyY'],
    fog: ['KeyU'],
    triangle: ['KeyI'],
    shiftUp: ['KeyR', 'PageUp'],
    shiftDown: ['KeyV', 'PageDown'],
    clutch: ['KeyX'],
    retarder: ['KeyG'],
    pause: ['Escape', 'KeyP'],
    map: ['KeyM'],
    camera: ['KeyC'],
    mute: ['KeyN'],
    lookL: ['KeyJ'],
    lookR: ['KeyL'],
    mirrorL: ['Digit1'],
    mirror: ['Digit2'],
    mirrorR: ['Digit3'],
    recentre: ['KeyO']
};

let bindings;

function copyBindings(value) {
    return Object.fromEntries(Object.entries(value).map(([action, codes]) => [action, [...codes]]));
}

function loadBindings() {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return copyBindings(DEFAULTS);

    try {
        const parsed = JSON.parse(stored);
        const loaded = {};
        for (const [action, defaults] of Object.entries(DEFAULTS)) {
            const codes = parsed[action];
            loaded[action] = Array.isArray(codes) && codes.every(code => typeof code === 'string')
                ? [...new Set(codes)].slice(0, 4)
                : [...defaults];
        }
        // Keys saved before a control existed: the driver's own choice wins over the new control's default.
        const taken = new Set(Object.keys(DEFAULTS).filter(a => Array.isArray(parsed[a])).flatMap(a => loaded[a]));
        for (const action of Object.keys(DEFAULTS))
            if (!Array.isArray(parsed[action])) loaded[action] = loaded[action].filter(code => !taken.has(code));
        return loaded;
    } catch (error) {
        console.warn('Saved drive key bindings could not be read; using defaults.', error);
        return copyBindings(DEFAULTS);
    }
}

function currentBindings() {
    bindings ??= loadBindings();
    return bindings;
}

export function getBindings() {
    return copyBindings(currentBindings());
}

export function actionForCode(code) {
    for (const [action, codes] of Object.entries(currentBindings()))
        if (codes.includes(code)) return action;
    return null;
}

export function setBinding(action, code) {
    const current = currentBindings();
    if (!Object.hasOwn(DEFAULTS, action)) throw new Error(`Unknown drive control: ${action}`);
    const conflict = Object.entries(current).find(([otherAction, codes]) => otherAction !== action && codes.includes(code));
    if (conflict) return conflict[0];

    const updated = { ...current, [action]: [code] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    bindings = updated;
    return null;
}

export function resetBindings() {
    const defaults = copyBindings(DEFAULTS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
    bindings = defaults;
    return getBindings();
}
