let csrfRequest;

export async function api(path, method = 'GET', body, retry = true) {
    // The legacy homepage provides its own fetch wrapper.
    const fetchRequest = typeof originalFetch === 'function' ? originalFetch : window.fetch.bind(window);
    const options = { method, credentials: 'same-origin', cache: 'no-store' };
    if (method !== 'GET') {
        const token = typeof getCSRFToken === 'function' && retry
            ? await getCSRFToken()
            : await (csrfRequest ||= fetchRequest('/api/csrf-token', optionsForRead())
                .then(async response => {
                    if (!response.ok) throw new Error('Could not start a secure request.');
                    return (await response.json()).csrfToken;
                }).catch(error => {
                    csrfRequest = undefined;
                    throw error;
                }));
        options.headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': token };
        options.body = JSON.stringify(body || {});
    }
    const response = await fetchRequest('/api' + path, options);
    const data = await response.json().catch(() => ({}));
    if (retry && response.status === 403 && data.message === 'Invalid CSRF token') {
        csrfRequest = undefined;
        return api(path, method, body, false);
    }
    if (!response.ok) {
        throw Object.assign(new Error(data.message || 'The request failed. Please try again.'), { status: response.status, data });
    }
    return data;
}

function optionsForRead() {
    return { credentials: 'same-origin', cache: 'no-store' };
}
