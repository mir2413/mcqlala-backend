import { api } from './practice-api.js';

const directory = document.querySelector('[data-subject-catalog]');
if (directory) initializeDirectory(directory);

async function initializeDirectory(root) {
    if (!root.querySelector('form')) {
        const loading = document.createElement('p');
        loading.setAttribute('role', 'status');
        loading.textContent = 'Loading subjects…';
        root.append(loading);
        try {
            const response = await fetch('/api/discovery/catalog?view=cards');
            if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) {
                throw new Error('Subject previews are temporarily unavailable.');
            }
            // The catalog template escapes names, descriptions and link destinations on the server.
            root.innerHTML = await response.text();
        } catch {
            loading.textContent = 'Could not load subject previews. ';
            const link = document.createElement('a');
            link.href = '/subjects';
            link.textContent = 'Browse all subjects';
            loading.append(link);
            return;
        }
    }

    const form = root.querySelector('form');
    const search = form.querySelector('input');
    const catalogStatus = root.querySelector('[data-catalog-status]');
    const questionStatus = root.querySelector('[data-query-status]');
    const questionMatches = root.querySelector('[data-question-matches]');
    const cards = Array.from(root.querySelectorAll('[data-catalog-subject]'), element => ({
        element,
        name: element.querySelector('[data-catalog-name]').textContent.toLowerCase(),
        preview: element.querySelector('details'),
        topics: Array.from(element.querySelectorAll('.subject-preview li'), item => ({
            item,
            name: item.textContent.toLowerCase()
        }))
    }));
    let requestVersion = 0;
    form.hidden = false;

    search.addEventListener('input', () => {
        requestVersion++;
        questionStatus.textContent = '';
        questionMatches.replaceChildren();
        const term = search.value.trim().toLowerCase();
        let matches = 0;
        for (const card of cards) {
            const subjectMatches = card.name.includes(term);
            const matchingTopics = card.topics.filter(topic => subjectMatches || topic.name.includes(term));
            const visible = subjectMatches || matchingTopics.length > 0;
            card.element.hidden = !visible;
            card.topics.forEach(topic => { topic.item.hidden = !subjectMatches && !topic.name.includes(term); });
            if (card.preview) card.preview.open = visible && Boolean(term);
            matches += Number(visible);
        }
        catalogStatus.textContent = matches ? '' : term ? 'No matching subjects or topics.' : 'No subjects are available yet.';
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const version = ++requestVersion;
        const query = search.value.trim();
        questionMatches.replaceChildren();
        if (query.length < 2) {
            questionStatus.textContent = 'Enter at least two characters to search questions.';
            return;
        }
        questionStatus.textContent = 'Searching questions…';
        try {
            const questions = await api(`/discovery/questions?${new URLSearchParams({ q: query })}`);
            if (version !== requestVersion) return;
            questionStatus.textContent = questions.length ? 'Matching questions' : 'No matching questions.';
            questionMatches.replaceChildren(...questions.map(question => {
                const item = document.createElement('li');
                const link = document.createElement('a');
                link.href = question.href;
                link.textContent = question.question;
                const context = document.createElement('span');
                context.textContent = `${question.category} / ${question.topic}`;
                item.append(link, context);
                return item;
            }));
        } catch (error) {
            if (version === requestVersion) questionStatus.textContent = error.message;
        }
    });
}
