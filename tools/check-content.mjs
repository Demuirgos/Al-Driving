// Checks the question files of Data/Content before a build: three languages on every line, one or more right answers (never all),
// unique ids, known lessons, signs and pictures, and the same English text never given two translations.
//   node tools/check-content.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const files = ['questions-core.txt', 'questions-more.txt', 'questions-pictures.txt', 'questions-licences.txt', 'questions-exam.txt'];

const lessons = new Set([...(read('Data/Lessons.cs') + read('Data/Lessons.Licences.cs')).matchAll(/new\("([a-z-]+)", \d+,/g)].map(m => m[1]));
const signs = new Set([...(read('Data/Signs.cs') + read('Data/Signs.More.cs')).matchAll(/(?:new|S)\("([a-z0-9-]+)", "/g)].map(m => m[1]));
const scenesDir = path.join(root, 'wwwroot/js/scenes');
const pictures = new Set(fs.readdirSync(scenesDir).flatMap(f => [...fs.readFileSync(path.join(scenesDir, f), 'utf8').matchAll(/^\s*'([a-z0-9-]+)':\s*\[/gm)].map(m => m[1])));

// Interface texts are looked up first, so a question line equal to one of them would show the interface translation.
const ui = new Set(fs.readdirSync(path.join(root, 'Services')).filter(f => f.startsWith('Localization'))
    .flatMap(f => [...fs.readFileSync(path.join(root, 'Services', f), 'utf8').matchAll(/\["((?:[^"\\]|\\.)*)"\]\s*=/g)].map(m => m[1])));
const errors = [], ids = new Set(), seen = new Map(), perLesson = {};
let total = 0;
const remember = (where, line) => {
    const p = line.split('|').map(s => s.trim());
    if (p.length === 1 && p[0]) return;
    if (p.length !== 3 || p.some(s => !s)) { errors.push(`${where}: expected English|French|Arabic: ${line}`); return; }
    if (ui.has(p[0])) errors.push(`${where}: "${p[0]}" is also an interface text, whose translation would be shown`);
    const old = seen.get(p[0]);
    if (old && (old[0] !== p[1] || old[1] !== p[2])) errors.push(`${where}: "${p[0]}" is translated differently elsewhere: ${old.join(" / ")}  vs  ${p[1]} / ${p[2]}`);
    else seen.set(p[0], [p[1], p[2]]);
};

for (const file of files) {
    const full = path.join(root, 'Data/Content', file);
    if (!fs.existsSync(full)) { errors.push(`${file} is missing`); continue; }
    let lesson = '', q = null;
    const close = n => {
        if (!q) return;
        const where = `${file}:${n} ${lesson}-${q.id}`;
        if (!q.text) errors.push(`${where}: no question text`);
        if (q.right < 1 || q.right >= q.options) errors.push(`${where}: ${q.right} right answers of ${q.options}`);
        if (q.options < 3) errors.push(`${where}: only ${q.options} options`);
        if (!q.why) errors.push(`${where}: no explanation`);
        const id = `${lesson}-${q.id}`;
        if (ids.has(id)) errors.push(`${where}: duplicate id`); ids.add(id);
        perLesson[lesson] = (perLesson[lesson] ?? 0) + 1; total++;
        q = null;
    };
    read(`Data/Content/${file}`).split(/\r?\n/).concat('').forEach((raw, i) => {
        const line = raw.trim(), n = i + 1;
        if (!line || line.startsWith('//')) { close(n); return; }
        if (line[0] === '@') { close(n); lesson = line.slice(1).trim(); if (!lessons.has(lesson)) errors.push(`${file}:${n}: no lesson ${lesson}`); return; }
        if (!q) {
            q = { id: '', text: '', right: 0, options: 0, why: '' };
            if (/^\d/.test(line) && !line.includes('|')) {
                const [id, ...tags] = line.split(/\s+/);
                q.id = id;
                for (const t of tags) {
                    if (t.startsWith('sign=') && !signs.has(t.slice(5))) errors.push(`${file}:${n}: no sign ${t.slice(5)}`);
                    else if (t.startsWith('pic=') && !pictures.has(t.slice(4))) errors.push(`${file}:${n}: no scene ${t.slice(4)}`);
                    else if (!t.startsWith('sign=') && !t.startsWith('pic=') && t !== 'fixed') errors.push(`${file}:${n}: unknown tag ${t}`);
                }
                return;
            }
            errors.push(`${file}:${n}: question without a number`);
        }
        const kind = '+-!'.includes(line[0]) ? line[0] : '';
        const body = kind ? line.slice(1) : line;
        remember(`${file}:${n}`, body);
        if (kind === '+') { q.right++; q.options++; }
        else if (kind === '-') q.options++;
        else if (kind === '!') q.why = body;
        else q.text = body;
    });
}

console.log(`${total} written questions + ${signs.size} sign questions = ${total + signs.size}`);
console.log(Object.entries(perLesson).map(([l, n]) => `${l} ${n}`).join(', '));
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('No problems found.');
