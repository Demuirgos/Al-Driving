// Small page helpers for Blazor components: scrolling a result into view, printing.
window.elDrivingUi = {
    /** Scrolls an element into the middle of the view and gives it the focus (it needs a tabindex for that). */
    reveal(id) {
        const el = document.getElementById(id);
        if (!el) return;
        const reduce = document.documentElement.dataset.reducedMotion === 'true';
        el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
        el.focus({ preventScroll: true });
    },

    /** Scrolls a section to the top of the view (under the top bar: give it a scroll-margin-top) and moves the focus there. */
    goTo(id) {
        const el = document.getElementById(id);
        if (!el) return;
        const reduce = document.documentElement.dataset.reducedMotion === 'true';
        el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
        el.focus({ preventScroll: true });
    },

    /** Brings an element into view only when less than half of it shows: a sticky replay beside a list stays where it is. */
    showIfHidden(id) {
        const el = document.getElementById(id);
        if (!el) return;
        const r = el.getBoundingClientRect();
        const shown = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
        if (shown >= Math.min(r.height, innerHeight) / 2) return;
        const reduce = document.documentElement.dataset.reducedMotion === 'true';
        el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    },

    /** Prints the page once its pictures are in: lazy ones further down would otherwise print as empty boxes. */
    async print() {
        const pending = [...document.images].filter(img => {
            if (img.loading === 'lazy') img.loading = 'eager';
            return !img.complete;
        });
        await Promise.all(pending.map(img => new Promise(done => {
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            setTimeout(done, 4000);
        })));
        window.print();
    }
};
