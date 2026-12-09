import { api } from './practice-api.js';

const builder = document.querySelector('[data-test-builder]');
const maxQuestions = 100;
if (builder) initBuilder(builder);

function optionList(values, suffix = '') {
    return values.map(value => '<option value="' + value + '">' + value + suffix + '</option>').join('');
}

function checkbox(text, value, checked, className) {
    const label = document.createElement('label');
    label.className = className;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = value;
    input.checked = checked;
    const caption = document.createElement('span');
    caption.textContent = text;
    label.append(input, caption);
    return label;
}

function topicKey({ category, topic }) {
    return JSON.stringify([category, topic]);
}

function initBuilder(root) {
    root.innerHTML = [
        '<form class="test-builder">',
        '  <fieldset class="builder-section">',
        '      <legend>Subjects</legend>',
        '      <p class="builder-message" data-catalog-status role="status"></p>',
        '      <div data-subjects class="builder-subjects"></div>',
        '      <button type="button" class="practice-secondary" data-retry hidden>Reload subjects</button>',
        '  </fieldset>',
        '  <fieldset class="builder-section">',
        '      <legend>Topics</legend>',
        '      <label class="builder-allocation">Question counts <select name="allocation"><option value="automatic">Automatic</option><option value="manual">Set per topic</option></select></label>',
        '      <div data-topics class="builder-topics"></div>',
        '  </fieldset>',
        '  <details class="builder-settings">',
        '      <summary><span>Test settings</span><span class="builder-defaults" data-defaults></span></summary>',
        '      <div class="builder-fields">',
        '          <label data-mode-field hidden>Mode <select name="mode"><option value="practice">Practice</option></select></label>',
        '          <label data-total-field>Questions <select name="count">' + optionList([10, 25, 50, 100]) + '</select></label>',
        '          <label>Time <select name="minutes">' + optionList([15, 30, 60, 90], ' min') + '</select></label>',
        '          <label>Difficulty <select name="difficulty"><option value="mixed">Mixed</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>',
        '          <label>Penalty per wrong answer <select name="penalty"><option value="0">None</option>' + optionList([0.25, 0.5, 1]) + '</select></label>',
        '      </div>',
        root.hasAttribute('data-legacy-setup') ? '      <a class="builder-legacy" href="/setup.html">Classic quiz setup</a>' : '',
        '  </details>',
        '  <div class="builder-footer">',
        '      <div class="builder-launch">',
        '          <button type="submit" class="practice-primary" data-start disabled>Start test</button>',
        '          <p class="builder-message" data-summary aria-live="polite"></p>',
        '      </div>',
        '      <p class="builder-message" data-status role="status"></p>',
        '  </div>',
        '</form>'
    ].join('\n');

    const form = root.querySelector('form');
    const fields = form.elements;
    const subjects = root.querySelector('[data-subjects]');
    const topics = root.querySelector('[data-topics]');
    const catalogStatus = root.querySelector('[data-catalog-status]');
    const status = root.querySelector('[data-status]');
    const summary = root.querySelector('[data-summary]');
    const settingsSummary = root.querySelector('[data-defaults]');
    const totalField = root.querySelector('[data-total-field]');
    const retry = root.querySelector('[data-retry]');
    const start = root.querySelector('[data-start]');
    const selectedSubjects = new Set();
    const selectedTopics = new Map();
    const catalogs = new Map();
    let inventory = [];
    let loading = false;
    let starting = false;
    let requestVersion = 0;

    function catalogFor(mode) {
        if (!catalogs.has(mode)) {
            catalogs.set(mode, api('/attempts/catalog?mode=' + mode).catch(error => {
                catalogs.delete(mode);
                throw error;
            }));
        }
        return catalogs.get(mode);
    }

    function chosenTopics() {
        return inventory.map(topic => selectedTopics.get(topicKey(topic))).filter(Boolean);
    }

    function testSize(chosen) {
        const manual = fields.allocation.value === 'manual';
        const invalid = manual && chosen.some(topic => !Number.isInteger(topic.count) || topic.count < 1 || topic.count > maxQuestions);
        const total = manual ? chosen.reduce((sum, topic) => sum + topic.count, 0) : Number(fields.count.value);
        return { manual, invalid, total };
    }

    function updateSummary() {
        const chosen = chosenTopics();
        const count = chosen.length;
        const { manual, invalid, total } = testSize(chosen);
        const totalLabel = total === 1 ? '1 question' : total + ' questions';
        totalField.hidden = manual;
        fields.count.disabled = manual;
        settingsSummary.textContent = (invalid ? 'Set topic counts' : totalLabel) + ' \u00b7 ' + fields.minutes.value + ' min';
        if (fields.mode.value === 'exam') settingsSummary.textContent = 'Exam \u00b7 ' + settingsSummary.textContent;
        start.disabled = loading || starting || count === 0 || count > maxQuestions || invalid || total > maxQuestions;
        start.textContent = starting ? 'Building test\u2026' : 'Start test';
        if (count > maxQuestions) {
            summary.textContent = 'Choose up to 100 topics.';
        } else if (invalid) {
            summary.textContent = 'Enter a whole number from 1 to 100 for each selected topic.';
        } else if (total > maxQuestions) {
            summary.textContent = totalLabel + ' selected. The test limit is 100 questions.';
        } else if (count > 0) {
            const topicsLabel = count === 1 ? '1 topic selected' : count + ' topics selected';
            summary.textContent = manual ? topicsLabel + ' \u00b7 ' + totalLabel : topicsLabel;
        } else {
            summary.textContent = subjects.querySelector('input:checked')
                ? 'Choose at least one topic.'
                : '';
        }
    }

    function showCount(card, selected) {
        const control = card.querySelector('.builder-topic-count');
        control.hidden = !selected || fields.allocation.value !== 'manual';
        control.querySelector('input').disabled = control.hidden;
    }

    function showTopics() {
        const groups = new Map();
        for (const entry of inventory) {
            if (!selectedSubjects.has(entry.category)) continue;
            if (!groups.has(entry.category)) groups.set(entry.category, []);
            groups.get(entry.category).push(entry);
        }
        topics.replaceChildren();
        if (!groups.size) {
            const instruction = document.createElement('p');
            instruction.className = 'builder-empty';
            instruction.textContent = loading ? 'Loading topics\u2026' : 'Choose a subject to see its topics.';
            topics.append(instruction);
        }
        for (const [category, entries] of groups) {
            const group = document.createElement('fieldset');
            group.className = 'builder-topic-group';
            const title = document.createElement('legend');
            title.textContent = category;
            const grid = document.createElement('div');
            grid.className = 'builder-topic-grid';
            for (const entry of entries) {
                const key = topicKey(entry);
                const selected = selectedTopics.get(key);
                const card = document.createElement('div');
                card.className = 'builder-topic-card';
                const control = document.createElement('label');
                control.className = 'builder-topic-count';
                const caption = document.createElement('span');
                caption.textContent = 'Questions';
                const input = document.createElement('input');
                input.type = 'number';
                input.min = 1;
                input.max = maxQuestions;
                input.step = 1;
                input.value = selected && Number.isFinite(selected.count) ? selected.count : selected ? '' : 1;
                input.dataset.topicCount = key;
                input.setAttribute('aria-label', 'Questions for ' + entry.category + ' / ' + entry.topic);
                control.append(caption, input);
                card.append(checkbox(entry.topic, key, Boolean(selected), 'builder-choice'), control);
                showCount(card, selected);
                grid.append(card);
            }
            group.append(title, grid);
            topics.append(group);
        }
        updateSummary();
    }

    async function load() {
        const version = ++requestVersion;
        loading = true;
        catalogStatus.textContent = 'Loading subjects\u2026';
        status.textContent = '';
        retry.hidden = true;
        subjects.replaceChildren();
        inventory = [];
        showTopics();
        try {
            const available = await catalogFor(fields.mode.value);
            if (version !== requestVersion) return;
            inventory = available;
            const categories = [...new Set(inventory.map(item => item.category))];
            subjects.append(...categories.map(category => checkbox(category, category, selectedSubjects.has(category), 'builder-choice')));
            catalogStatus.textContent = inventory.length ? '' : 'There are no eligible subjects in this mode.';
        } catch (error) {
            if (version !== requestVersion) return;
            catalogStatus.textContent = 'Could not load subjects. Try again.';
            retry.hidden = false;
        } finally {
            if (version === requestVersion) {
                loading = false;
                showTopics();
            }
        }
    }

    subjects.addEventListener('change', event => {
        const { value, checked } = event.target;
        if (checked) {
            selectedSubjects.add(value);
        } else {
            selectedSubjects.delete(value);
            for (const [key, topic] of selectedTopics) {
                if (topic.category === value) selectedTopics.delete(key);
            }
        }
        status.textContent = '';
        showTopics();
    });

    topics.addEventListener('change', event => {
        const { value, checked } = event.target;
        if (event.target.type !== 'checkbox') return;
        const card = event.target.closest('.builder-topic-card');
        if (checked) {
            const entry = inventory.find(topic => topicKey(topic) === value);
            selectedTopics.set(value, { ...entry, count: 1 });
            card.querySelector('[data-topic-count]').value = 1;
        } else {
            selectedTopics.delete(value);
        }
        showCount(card, checked);
        status.textContent = '';
        updateSummary();
    });

    topics.addEventListener('input', event => {
        const selected = selectedTopics.get(event.target.dataset.topicCount);
        if (!selected) return;
        selected.count = event.target.valueAsNumber;
        status.textContent = '';
        updateSummary();
    });

    fields.allocation.addEventListener('change', () => {
        status.textContent = '';
        showTopics();
    });

    fields.mode.addEventListener('change', load);
    retry.addEventListener('click', load);
    for (const field of [fields.count, fields.minutes, fields.difficulty, fields.penalty]) {
        field.addEventListener('change', () => {
            status.textContent = '';
            updateSummary();
        });
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const chosen = chosenTopics();
        const { manual, invalid, total } = testSize(chosen);
        if (loading || starting || !chosen.length || chosen.length > maxQuestions || invalid || total > maxQuestions) return;
        const config = {
            topics: chosen.map(({ category, topic, count }) => ({ category, topic, ...(manual ? { count } : {}) })),
            mode: fields.mode.value,
            count: total,
            minutes: Number(fields.minutes.value),
            penalty: Number(fields.penalty.value),
            difficulty: fields.difficulty.value
        };
        starting = true;
        updateSummary();
        status.textContent = 'Checking question availability\u2026';
        try {
            const attempt = await api('/attempts', 'POST', config);
            location.assign('/practice/attempt?id=' + encodeURIComponent(attempt.id));
        } catch (error) {
            status.textContent = error.status === 401 ? 'Sign in again to save a test to your account.' : error.message;
            starting = false;
            updateSummary();
        }
    });

    load();
    catalogFor('exam').then(list => {
        if (list.length) {
            fields.mode.add(new Option('Exam', 'exam'));
            root.querySelector('[data-mode-field]').hidden = false;
        }
    }).catch(() => {});
}
