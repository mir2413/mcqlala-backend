(() => {
    const root = document.documentElement;
    const preferenceKey = 'theme';

    function readTheme() {
        try {
            return localStorage.getItem(preferenceKey);
        } catch {
            return null;
        }
    }

    function applyTheme(preference) {
        const isLight = preference === 'light';
        root.dataset.mcqlalaTheme = isLight ? 'light' : 'dark';
        document.body?.classList.toggle('light-mode', isLight);
        const toggle = document.querySelector('[data-practice-theme-toggle]');
        if (toggle) {
            toggle.textContent = isLight ? 'Dark mode' : 'Light mode';
            toggle.hidden = false;
        }
    }

    applyTheme(readTheme());

    document.addEventListener('DOMContentLoaded', () => {
        applyTheme(root.dataset.mcqlalaTheme);
        document.querySelector('[data-practice-theme-toggle]')?.addEventListener('click', () => {
            const next = root.dataset.mcqlalaTheme === 'light' ? 'dark' : 'light';
            applyTheme(next);
            try {
                localStorage.setItem(preferenceKey, next);
            } catch {
                // The current page can still switch themes with browser storage disabled.
            }
        });
    });

    window.addEventListener('storage', event => {
        if (event.key === preferenceKey || event.key === null) applyTheme(readTheme());
    });
})();
