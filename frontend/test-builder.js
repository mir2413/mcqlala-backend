import { api } from './practice-api.js';

const builder = document.querySelector('[data-test-builder]');
if (builder) initBuilder(builder);

function initBuilder(root) {
    root.innerHTML = `
        <form>
            <div class="practice-options">
                <label>Mode <select name="mode"><option value="practice">Practice</option></select></label>
                <label>Questions <select name="count">${[10, 25, 50, 100].map(n => `<option>${n}</option>`).join('')}</select></label>
                <label>Difficulty <select name="difficulty"><option value="mixed">Mixed</option><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
                <label>Time <select name="minutes">${[15, 30, 60, 90].map(n => `<option value="${n}">${n} min</option>`).join('')}</select></label>
                <label>Penalty per wrong answer <select name="penalty"><option value="0">None</option><option>0.25</option><option>0.5</option><option>1</option></select></label>
            </div>
            <div class="practice-options practice-pickers">
                <fieldset><legend>Subjects</legend><div data-subjects class="practice-choices"></div></fieldset>
                <fieldset><legend>Topics</legend><div data-topics class="practice-choices"></div></fieldset>
            </div>
            <div class="practice-actions">
                <button class="practice-primary" disabled>Start test</button>
                <button type="button" class="practice-secondary" data-retry hidden>Reload topics</button>
                <span data-summary></span>
            </div>
            <p data-status role="status"></p>
        </form>`;
    const form = root.querySelector('form');
    const mode = form.elements.mode;
    const subjects = root.querySelector('[data-subjects]');
    const topics = root.querySelector('[data-topics]');
    const status = root.querySelector('[data-status]');
    const summary = root.querySelector('[data-summary]');
    const retry = root.querySelector('[data-retry]');
    const start = form.querySelector('button');
    let inventory = [];
    let loading = false;
    let starting = false;
    const selected = new Set();

    function updateSummary() {
        const count = topics.querySelectorAll('input:checked').length;
        start.disabled = loading || starting || count === 0;
        summary.textContent = `${count} ${count === 1 ? 'topic' : 'topics'} · ${form.elements.count.value} questions · ${form.elements.minutes.value} min`;
    }

    function checkbox(text, value, checked) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = value;
        input.checked = checked;
        label.append(input, document.createTextNode(text));
        return label;
    }

    function showTopics() {
        const categories = new Set(Array.from(subjects.querySelectorAll('input:checked'), input => input.value));
        topics.replaceChildren();
        inventory.forEach(({ category, topic }, index) => {
            if (categories.has(category)) topics.append(checkbox(`${topic} · ${category}`, index, selected.has(index)));
            else selected.delete(index);
        });
        if (!topics.children.length) topics.textContent = 'Choose a subject to see its topics.';
        updateSummary();
    }

    async function load() {
        loading = true;
        status.textContent = 'Loading available topics…';
        retry.hidden = true;
        selected.clear();
        subjects.replaceChildren();
        inventory = [];
        showTopics();
        try {
            inventory = await api(`/attempts/catalog?mode=${mode.value}`);
            const categories = [...new Set(inventory.map(item => item.category))];
            subjects.append(...categories.map(category => checkbox(category, category, false)));
            status.textContent = inventory.length ? '' : 'There are no eligible questions in this mode yet.';
        } catch (error) {
            status.textContent = error.message;
            retry.hidden = false;
        } finally {
            loading = false;
            showTopics();
        }
    }

    subjects.addEventListener('change', showTopics);
    topics.addEventListener('change', event => {
        const index = Number(event.target.value);
        if (event.target.checked) selected.add(index);
        else selected.delete(index);
        updateSummary();
    });
    mode.addEventListener('change', load);
    retry.addEventListener('click', load);
    form.addEventListener('change', updateSummary);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (starting || loading || !selected.size) return;
        starting = true;
        const fields = form.elements;
        const config = {
            topics: [...selected].map(index => inventory[index]),
            mode: mode.value,
            count: Number(fields.count.value),
            minutes: Number(fields.minutes.value),
            penalty: Number(fields.penalty.value),
            difficulty: fields.difficulty.value.toLowerCase()
        };
        updateSummary();
        status.textContent = 'Checking inventory and building your test…';
        try {
            const attempt = await api('/attempts', 'POST', config);
            location.assign(`/practice/attempt?id=${encodeURIComponent(attempt.id)}`);
        } catch (error) {
            status.textContent = error.status === 401 ? 'Sign in again to save a test to your account.' : error.message;
        } finally {
            starting = false;
            updateSummary();
        }
    });

    load();
    api('/attempts/catalog?mode=exam').then(list => {
        if (list.length) mode.add(new Option('Exam', 'exam'));
    }).catch(() => {});
}
