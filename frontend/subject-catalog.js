import { api } from './practice-api.js';

const catalog = document.querySelector('[data-subject-catalog]');
if (catalog) {
    const fallback = document.createElement('div');
    fallback.append(...catalog.childNodes);
    catalog.innerHTML = `
        <form><label>Search subjects, topics and questions <input type="search" placeholder="Enter a subject, topic or question" maxlength="100"></label>
        <button class="practice-secondary" type="submit">Search questions</button></form>
        <p data-query-status role="status"></p><ul data-question-matches></ul>
        <p data-catalog-status role="status">Loading subjects…</p><div class="practice-catalog"></div>`;
    catalog.append(fallback);
    const search = catalog.querySelector('input');
    const status = catalog.querySelector('[data-catalog-status]');
    const queryStatus = catalog.querySelector('[data-query-status]');
    const questionMatches = catalog.querySelector('[data-question-matches]');
    const list = catalog.querySelector('.practice-catalog');
    let requestVersion = 0;

    catalog.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        const version = ++requestVersion;
        const q = search.value.trim();
        questionMatches.replaceChildren();
        if (q.length < 2) {
            queryStatus.textContent = 'Enter at least two characters to search questions.';
            return;
        }
        queryStatus.textContent = 'Searching questions…';
        try {
            const questions = await api(`/discovery/questions?${new URLSearchParams({ q })}`);
            if (version !== requestVersion) return;
            queryStatus.textContent = questions.length ? 'Matching questions' : 'No matching questions.';
            questionMatches.replaceChildren(...questions.map(question => {
                const item = document.createElement('li');
                item.append(link(question.question, question.href), document.createTextNode(` · ${question.category} / ${question.topic}`));
                return item;
            }));
        } catch (error) {
            if (version === requestVersion) queryStatus.textContent = error.message;
        }
    });

    search.addEventListener('input', () => {
        requestVersion++;
        questionMatches.replaceChildren();
        queryStatus.textContent = '';
    });

    api('/discovery/catalog').then(subjects => {
        fallback.remove();
        function render() {
            const term = search.value.trim().toLowerCase();
            const matches = subjects.flatMap(subject => {
                const match = subject.name.toLowerCase().includes(term);
                const topics = subject.topics.filter(topic => match || topic.name.toLowerCase().includes(term));
                if (!match && !topics.length) return [];
                const card = document.createElement('article');
                const heading = document.createElement('h3');
                heading.append(link(subject.name, subject.href));
                card.append(heading);
                if (topics.length) {
                    const topicList = document.createElement('ul');
                    topics.forEach(topic => {
                        const item = document.createElement('li');
                        item.append(link(topic.name, topic.href));
                        topicList.append(item);
                    });
                    const details = document.createElement('details');
                    const summary = document.createElement('summary');
                    summary.textContent = `${topics.length} ${topics.length === 1 ? 'topic' : 'topics'}`;
                    details.open = Boolean(term);
                    details.append(summary, topicList);
                    card.append(details);
                }
                return [card];
            });
            list.replaceChildren(...matches);
            status.textContent = matches.length ? '' : 'No matching subjects or topics.';
        }
        search.addEventListener('input', render);
        render();
    }).catch(error => { status.textContent = error.message; });
}

function link(text, href) {
    const element = document.createElement('a');
    element.textContent = text;
    element.href = href;
    return element;
}
