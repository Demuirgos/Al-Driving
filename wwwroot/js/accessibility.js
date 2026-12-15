(() => {
    const storageKey = 'eldriving.accessibility.v1';
    const defaults = { textScale: 'normal', highContrast: false, reducedMotion: false };

    function normalize(value) {
        return {
            textScale: ['normal', 'large', 'largest'].includes(value?.textScale) ? value.textScale : defaults.textScale,
            highContrast: value?.highContrast === true,
            reducedMotion: value?.reducedMotion === true
        };
    }

    function apply(value) {
        const root = document.documentElement;
        root.dataset.textScale = value.textScale;
        root.dataset.highContrast = String(value.highContrast);
        root.dataset.reducedMotion = String(value.reducedMotion);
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
