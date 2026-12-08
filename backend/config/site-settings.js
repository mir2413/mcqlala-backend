const siteDefaults = Object.freeze({
    title: 'MCQLala',
    footer: '© 2026 MCQLala',
    primaryLabel: 'Create Your Free Test',
    primaryPath: '#custom-test',
    secondaryLabel: 'Explore MCQs',
    secondaryPath: '/subjects'
});

const siteFieldLimits = {
    title: 60,
    footer: 500,
    primaryLabel: 48,
    primaryPath: 200,
    secondaryLabel: 48,
    secondaryPath: 200
};

function publicLink(value, allowRelative = false) {
    if (typeof value !== 'string') return null;
    const link = value.trim();
    if (!link || /^[\\/]{2}/.test(link) || /[\\\u0000-\u001f\u007f]/.test(link)) return null;
    if (/^https?:\/\//i.test(link)) {
        try {
            const url = new URL(link);
            return url.hostname && !url.username && !url.password ? link : null;
        } catch {
            return null;
        }
    }
    if (link.startsWith('/') || link.startsWith('#')) return link;
    if (allowRelative && /^[\w-]/.test(link) && !/^[\w+.-]+:/.test(link)) {
        return '/' + link;
    }
    return null;
}

module.exports = { siteDefaults, siteFieldLimits, publicLink };
