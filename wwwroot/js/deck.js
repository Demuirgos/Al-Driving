// Swipe decks (Components/Deck.razor): on phones a list of cards becomes a row you swipe through, one card at a time.
// On wider screens the CSS lays the same cards out as a grid and the deck's controls are hidden; this script then rests.

const decks = new Map();
const calm = () => document.documentElement.dataset.reducedMotion === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const MANY = 12;   // past this many cards the dots give way to the counter alone

export function attach(el) {
    if (decks.has(el)) return;
    const track = el.querySelector(':scope > .deck-track'), nav = el.querySelector(':scope > .deck-nav');
    const dots = nav.querySelector('.deck-dots'), count = nav.querySelector('.deck-count');
    const off = new AbortController(), on = { signal: off.signal };
    let index = -1, settle = 0, frame = 0;

    const active = () => getComputedStyle(nav).display !== 'none';
    const cards = () => [...track.children].filter(c => c.getClientRects().length);
    const nearest = items => {
        const r = track.getBoundingClientRect(), mid = r.left + r.width / 2;
        let best = 0, gap = Infinity;
        items.forEach((c, i) => { const b = c.getBoundingClientRect(), d = Math.abs(b.left + b.width / 2 - mid); if (d < gap) { gap = d; best = i; } });
        return best;
    };

    function paint() {
        frame = 0;
        if (!active()) { track.style.height = ''; return; }
        const items = cards(), i = items.length ? nearest(items) : 0;
        count.textContent = items.length ? `${i + 1} / ${items.length}` : '';
        if (dots.childElementCount !== (items.length > MANY ? 0 : items.length))
            dots.replaceChildren(...(items.length > MANY ? [] : items.map((_, k) => {
                const b = document.createElement('button');
                b.type = 'button'; b.tabIndex = -1; b.dataset.to = k; b.ariaLabel = `${k + 1} / ${items.length}`;
                return b;
            })));
        [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
        el.dataset.first = i === 0; el.dataset.last = i >= items.length - 1;
        if (i !== index) {
            const moved = index >= 0;
            index = i;
            items.forEach((c, k) => c.inert = k !== i);   // the cards out of sight are out of the tab order too
            if (moved) el.dispatchEvent(new CustomEvent('deckchange', { detail: i }));
        }
    }

    // When a swipe comes to rest: fit the row to the card now in view, and bring the card's top back into view.
    // Decks whose cards all share one height (align-items: stretch) leave the row as it is.
    function rest() {
        if (!active()) return;
        const items = cards(), card = items[nearest(items)];
        if (!card) return;
        track.style.height = getComputedStyle(track).alignItems === 'stretch' ? '' : card.offsetHeight + 'px';
        const top = el.getBoundingClientRect().top, bar = parseFloat(getComputedStyle(el).scrollMarginTop) || 70;
        if (top < 0) window.scrollBy({ top: top - bar, behavior: calm() ? 'auto' : 'smooth' });
    }

    function go(i) {
        const items = cards(), card = items[Math.max(0, Math.min(items.length - 1, i))];
        if (!card) return;
        const r = track.getBoundingClientRect(), b = card.getBoundingClientRect();
        track.scrollBy({ left: b.left + b.width / 2 - (r.left + r.width / 2), behavior: calm() ? 'auto' : 'smooth' });
    }

    const later = () => { frame ||= requestAnimationFrame(paint); clearTimeout(settle); settle = setTimeout(rest, 140); };
    track.addEventListener('scroll', later, { passive: true, ...on });
    nav.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const items = cards(), i = nearest(items);
        if (b.dataset.deck === 'prev') go(i - 1);
        else if (b.dataset.deck === 'next') go(i + 1);
        else if (b.dataset.to) go(+b.dataset.to);
    }, on);
    el.addEventListener('keydown', e => {
        if (!active() || e.target.closest('input, textarea, select')) return;
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        const rtl = getComputedStyle(el).direction === 'rtl';
        go(nearest(cards()) + (rtl ? -step : step));
        e.preventDefault();
    }, on);

    const watch = new MutationObserver(() => { index = -1; later(); });
    watch.observe(track, { childList: true });
    const size = new ResizeObserver(() => { if (!active()) for (const c of track.children) c.inert = false; later(); });
    size.observe(el);
    decks.set(el, { off, watch, size });
    paint(); rest();
}

export function detach(el) {
    const d = decks.get(el);
    if (!d) return;
    d.off.abort(); d.watch.disconnect(); d.size.disconnect();
    decks.delete(el);
}
