// Renders the pictures of the 3D scenes (wwwroot/img/scenes) with a headless Edge or Chrome. Needs Node 22+, no packages.
//
//   dotnet run --launch-profile http        (in another terminal)
//   node tools/render-illustrations.mjs [scene ids or prefixes…]
//
// Options: --base URL of the running app, --page path of a page with a 3D scene on it, --out folder,
//          --covers-only, --browser path, --t seconds (another moment than the scene's own still), --view orbit|follow|top,
//          --licences B,A,C,D (the categories to draw; by default all of them)
//
// The learner drives the car of category B in img/scenes; in the scenes where the other categories put their motorcycle,
// truck or minibus in its place, they get pictures of their own in img/scenes/a, c and d. The list of those scenes goes
// to Data/Scenes.Learner.cs, which the app reads to pick the picture.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), option = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args.splice(i, 2)[1]; };
const flag = name => { const i = args.indexOf('--' + name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const base = option('base', 'http://localhost:5146/').replace(/\/?$/, '/'), page = option('page', 'lessons/basics'), out = option('out', join(root, 'wwwroot/img/scenes'));
const t = option('t'), view = option('view'), coversOnly = flag('covers-only'), licences = option('licences', 'B,A,C,D').split(',');
const browser = option('browser', [
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync));
if (!browser) throw new Error('No Chrome or Edge found: pass --browser PATH.');

// Pictures without words, for lesson cards and for the exam, where a caption could give an answer away.
const COVERS = {
    basics: 'basics-right', signs: 'signs-shapes', priorities: 'priorities-roundabout', speed: 'speed-gap', sharing: 'sharing-obstacle', vulnerable: 'vulnerable-crossing',
    emergency: 'emergency-siren', safety: 'safety-belt', observation: 'observation-mirrors', motorway: 'motorway-join', country: 'country-bend', weather: 'weather-night', parking: 'parking-bay',
    'moto-gear': 'moto-gear-ride', 'moto-ride': 'moto-ride-bend', heavy: 'heavy-turn', goods: 'goods-load', passengers: 'passengers-stop'
};

const profile = mkdtempSync(join(tmpdir(), 'eldriving-render-'));
const child = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--ignore-gpu-blocklist', '--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--window-size=1280,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let failures = 0;
try {
    const endpoint = await new Promise((ok, fail) => {
        let text = '';
        child.stderr.on('data', d => { text += d; const m = /DevTools listening on (ws:\S+)/.exec(text); if (m) ok(m[1]); });
        child.on('exit', () => fail(new Error('The browser closed before it was ready:\n' + text)));
    });
    const { port } = new URL(endpoint);
    const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    let n = 0;
    const pending = new Map();
    ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
        else if (m.method === 'Runtime.exceptionThrown') console.error('page:', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
        else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.error('page:', m.params.args.map(a => a.value ?? a.description).join(' '));
    };
    const send = (method, params = {}) => new Promise(ok => { const id = ++n; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expression => {
        const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
        return result.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: base + page });
    for (let k = 0; !(await evaluate('!!window.elDrivingScenes').catch(() => false)); k++) {
        if (k > 90) throw new Error(`${base}${page} never loaded its 3D scenes. Is the app running?`);
        await new Promise(r => setTimeout(r, 500));
    }
    await evaluate('new Promise(r => setTimeout(r, 800))');
    mkdirSync(out, { recursive: true });
    const save = async (name, id, options) => {
        const file = options.learner === 'B' ? name + '.webp' : `${options.learner.toLowerCase()}/${name}.webp`;
        try {
            const url = await evaluate(`window.elDrivingScenes.snapshot(${JSON.stringify(id)}, ${options.w}, ${options.h}, ${JSON.stringify(options)})`);
            const data = Buffer.from(url.split(',')[1], 'base64');
            mkdirSync(dirname(join(out, file)), { recursive: true });
            writeFileSync(join(out, file), data);
            console.log(`${file}  ${(data.length / 1024).toFixed(0)} kB`);
        } catch (error) { failures++; console.error(`${file}: ${error.message}`); }
    };
    const wanted = id => !args.length || args.some(a => id.startsWith(a));
    const ids = await evaluate('window.elDrivingScenes.ids()');
    // Every category but B puts the same vehicles in the same scenes: ask once.
    const swapped = new Set();
    for (const id of ids) if (await evaluate(`window.elDrivingScenes.swaps(${JSON.stringify(id)}, 'A')`)) swapped.add(id);
    for (const learner of licences) {
        const mine = id => learner === 'B' || swapped.has(id), size = { w: 800, h: 450, learner, ...(t ? { t: +t } : {}), ...(view ? { view } : {}) };
        if (!coversOnly) for (const id of ids) if (wanted(id) && mine(id)) await save(id, id, size);
        for (const [lesson, id] of Object.entries(COVERS)) if (wanted('cover-' + lesson) && mine(id)) await save('cover-' + lesson, id, { w: 640, h: 360, clean: true, learner });
    }
    const names = [...swapped, ...Object.entries(COVERS).filter(([, id]) => swapped.has(id)).map(([lesson]) => 'cover-' + lesson)].sort();
    writeFileSync(join(root, 'Data/Scenes.Learner.cs'), `// Written by tools/render-illustrations.mjs: do not edit.
namespace ElDriving.Data;

public static partial class Scenes
{
    /// <summary>The pictures in which the learner drives the vehicle of the licence category: img/scenes/{a,c,d}/{name}.webp.</summary>
    private static readonly HashSet<string> Learner =
    [
${names.map(n => `        "${n}",`).join('\n')}
    ];
}
`);
    console.log(`Data/Scenes.Learner.cs  ${names.length} pictures follow the licence category`);
    ws.close();
} finally {
    child.kill();
    await new Promise(r => setTimeout(r, 600));
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a lock on its profile */ }
}
process.exitCode = failures ? 1 : 0;
