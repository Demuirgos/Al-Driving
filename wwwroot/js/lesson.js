// Lesson page on wide screens: tells the page which section is being read, so the scene beside the text can follow it.

let state = null;
const calm = () => document.documentElement.dataset.reducedMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const parts = body => [...body.querySelectorAll('.lesson-section')];

export function watch(body, stage, page) {
    unwatch();
    let current = 0, frame = 0, quiet = 0;
    const pick = () => {
        frame = 0;
        if (Date.now() < quiet || getComputedStyle(stage).display === 'none') return;
        // The section being read is the last one whose top has passed a line a little above the middle of the window.
        const line = innerHeight * 0.4, all = parts(body);
        let best = 0;
        all.forEach((p, i) => { if (p.getBoundingClientRect().top <= line) best = i; });
        // At the very bottom of the page, the last section counts as read even if it is short.
        if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) best = all.length - 1;
        if (best !== current) { current = best; page.invokeMethodAsync('Reading', best); }
    };
    const later = () => { frame ||= requestAnimationFrame(pick); };
    const off = new AbortController();
    addEventListener('scroll', later, { passive: true, signal: off.signal });
    addEventListener('resize', later, { signal: off.signal });
    state = { off, jumped: i => { current = i; quiet = Date.now() + 900; } };
    later();
}

export function jump(body, index) {
    const part = parts(body)[index];
    if (!part) return;
    state?.jumped(index);
    part.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
}

export function unwatch() {
    state?.off.abort();
    state = null;
}
