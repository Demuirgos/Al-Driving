// A frame of the simulation as .NET sends it: raw numbers instead of text (Simulation.FrameBytes must match).

const LISTS = ['p', 'v', 'ped', 'sp', 'l', 'r', 'd', 'dm', 'pd', 'pk', 'w', 'mk', 'rw', 'rs'];

/** Unpacks a frame: t time, h hour, fz 1 while time stands still, then the lists (null when there is nothing new to say). */
export function readFrame(bytes) {
    // The bytes may start anywhere in a shared buffer: doubles need a copy of their own.
    const all = new Float64Array(bytes.slice().buffer), f = { t: all[0], h: all[1], fz: all[2] };
    let at = 3;
    for (const name of LISTS) {
        const n = all[at++];
        f[name] = n < 0 ? null : Array.from(all.subarray(at, at + n));
        if (n > 0) at += n;
    }
    return f;
}

/** Unpacks a region (Simulation.RegionBytes): its roads, blocks, buildings, parked cars, car parks and signs. */
export function readRegion(bytes) {
    const all = new Float64Array(bytes.slice().buffer);
    let at = 2;
    const take = n => Array.from(all.subarray(at, at += n));
    const text = () => String.fromCharCode(...take(all[at++]));
    const table = () => { const rows = new Array(all[at++]); for (let k = 0; k < rows.length; k++) rows[k] = take(all[at++]); return rows; };
    const d = { ri: all[0], rj: all[1], name: text() }, blocks = all[at++];
    d.cells = take(blocks); d.urban = take(blocks); d.features = take(blocks); d.hills = take(blocks);
    for (const name of ['nodes', 'edges', 'buildings', 'parked', 'lots']) d[name] = table();
    d.signs = new Array(all[at++]);
    for (let k = 0; k < d.signs.length; k++) { const [x, y, r, n] = take(4); d.signs[k] = { x, y, r, n, c: text() }; }
    // A grown town: its parks and its blocks ([ward, x, y, ...]) as outlines.
    if (at < all.length) { d.parks = table(); d.places = table(); }
    return d;
}
