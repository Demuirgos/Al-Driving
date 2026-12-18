(() => {
    const storageKey = 'eldriving.accessibility.v1';
    const defaults = { textScale: 'normal', highContrast: false, reducedMotion: false, theme: 'system' };
    const themeColors = { dark: '#11161b', light: '#f4f7f5' };
    const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

    function normalize(value) {
        return {
            textScale: ['normal', 'large', 'largest'].includes(value?.textScale) ? value.textScale : defaults.textScale,
            highContrast: value?.highContrast === true,
            reducedMotion: value?.reducedMotion === true,
            theme: ['system', 'dark', 'light'].includes(value?.theme) ? value.theme : defaults.theme
        };
    }

    // The theme actually shown: "system" follows the device, and high contrast is always the dark, black-based palette.
    function resolveTheme(value) {
        if (value.highContrast) return 'dark';
        if (value.theme === 'system') return lightQuery?.matches ? 'light' : 'dark';
        return value.theme;
    }

    function apply(value) {
        const root = document.documentElement;
        root.dataset.textScale = value.textScale;
        root.dataset.highContrast = String(value.highContrast);
        root.dataset.reducedMotion = String(value.reducedMotion);
        const theme = resolveTheme(value);
        root.dataset.theme = theme;
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColors[theme]);
    }

    let preferences = { ...defaults };
    let storageAvailable = true;
    try {
        const stored = localStorage.getItem(storageKey);
        if (stored) preferences = normalize(JSON.parse(stored));
    } catch (error) {
        storageAvailable = false;
        console.warn('Accessibility preferences could not be loaded.', error);
    }
    apply(preferences);
    lightQuery?.addEventListener?.('change', () => apply(preferences));

    window.elDrivingAccessibility = {
        getPreferences() {
            return { ...preferences, storageAvailable };
        },
        setPreferences(value) {
            preferences = normalize(value);
            apply(preferences);
            try {
                localStorage.setItem(storageKey, JSON.stringify(preferences));
                storageAvailable = true;
            } catch (error) {
                storageAvailable = false;
                throw error;
            }
            return { ...preferences, storageAvailable };
        }
    };
})();
