(() => {
    function readPublic(url, apply) {
        fetch(url).then(response => {
            if (response.ok) return response.json().then(apply);
        }).catch(() => {});
    }

    function linkUrl(value) {
        if (typeof value !== 'string' || !value.trim()) return null;
        try {
            const url = new URL(value, new URL('/', location.href));
            if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
        } catch {
            return null;
        }
        return null;
    }

    const navigation = document.querySelector('[data-site-nav]');
    if (navigation) {
        readPublic('/api/navitems', items => {
            const existing = new Map(Array.from(navigation.querySelectorAll('a'), link => [link.href, link]));
            const configured = new Set();
            for (const item of items) {
                const url = linkUrl(item.path);
                if (!url || typeof item.name !== 'string' || !item.name.trim() || configured.has(url)) continue;
                configured.add(url);

                const original = existing.get(url);
                if (original) {
                    original.textContent = item.name;
                    continue;
                }

                const link = document.createElement('a');
                link.href = url;
                link.textContent = item.name;
                if (navigation.tagName === 'UL') {
                    const listItem = document.createElement('li');
                    listItem.append(link);
                    navigation.append(listItem);
                } else {
                    navigation.append(link);
                }
            }
        });
    }

    readPublic('/api/settings', settings => {
        const brand = document.querySelector('[data-site-brand]');
        if (brand && settings.title) brand.textContent = settings.title;
        const footer = document.querySelector('[data-site-footer]');
        if (footer && typeof settings.footer === 'string') {
            footer.textContent = settings.footer;
            footer.hidden = !settings.footer;
        }
        for (const button of ['primary', 'secondary']) {
            const link = document.querySelector('[data-site-' + button + ']');
            if (link && settings[button + 'Label']) link.textContent = settings[button + 'Label'];
            if (link && linkUrl(settings[button + 'Path'])) link.setAttribute('href', settings[button + 'Path']);
        }
    });
})();
