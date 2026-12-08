const practice = document.querySelector('[data-topic-practice]');
const topic = practice.dataset.topicPractice;
const savedList = practice.querySelector('[data-saved-questions]');
const restart = practice.querySelector('[data-restart-practice]');
const restartStatus = practice.querySelector('[data-restart-status]');
const bookmarkKey = `mcqlala.saved:${topic}`;
const responseKey = `mcqlala.responses:${topic}`;
const cards = [...practice.querySelectorAll('.mcq-card')];

function readState(storage, key) {
    try {
        const stored = JSON.parse(window[storage].getItem(key));
        return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    } catch {
        return {};
    }
}

function saveState(storage, key, value) {
    try {
        window[storage].setItem(key, JSON.stringify(value));
    } catch {
        // The current page still supports practice if browser storage is unavailable.
    }
}

let answers = readState('sessionStorage', responseKey);
let bookmarks = readState('localStorage', bookmarkKey);

function renderFeedback(card) {
    const selected = card.querySelector('input:checked');
    const solution = card.querySelector('.mcq-solution');
    const correct = Number(card.dataset.correctOption);
    const answerText = card.querySelector(`input[value="${correct}"]`)?.nextElementSibling.textContent;
    const feedback = card.querySelector('.mcq-feedback');

    card.querySelectorAll('input[type="radio"]').forEach(option => {
        const row = option.closest('label');
        const right = Number(option.value) === correct && Boolean(selected || solution.open);
        const wrong = correct >= 0 && option.checked && !right;
        row.classList.toggle('is-correct', right);
        row.classList.toggle('is-incorrect', wrong);
        row.querySelector('.mcq-option-mark').textContent = right ? '✓' : wrong ? '×' : '';
    });

    if (!selected) feedback.textContent = '';
    else if (correct < 0) feedback.textContent = 'Answer unavailable.';
    else if (Number(selected.value) === correct) feedback.textContent = 'Correct.';
    else feedback.textContent = `Incorrect. The correct answer is ${answerText}.`;
}

function renderBookmarks() {
    const list = savedList.querySelector('ul');
    const entries = Object.entries(bookmarks).filter(([id, value]) => /^q-[a-f0-9]{24}$/i.test(id) && typeof value === 'string');
    list.replaceChildren(...entries.map(([id, title]) => {
        const link = document.createElement('a');
        link.href = `${topic}?question=${id.slice(2)}#${id}`;
        link.textContent = title;
        const item = document.createElement('li');
        item.append(link);
        return item;
    }));
    savedList.hidden = entries.length === 0;
    savedList.querySelector('summary').textContent = `Saved questions (${entries.length})`;
    for (const card of cards) {
        const button = card.querySelector('[data-save-question]');
        const isSaved = Object.hasOwn(bookmarks, card.id);
        button.setAttribute('aria-pressed', isSaved);
        button.textContent = isSaved ? 'Saved' : 'Save';
        button.hidden = false;
    }
}

function restoreResponses(closeSolutions = false) {
    for (const card of cards) {
        const choice = answers[card.id];
        for (const input of card.querySelectorAll('input[type="radio"]')) {
            input.checked = Number(input.value) === choice;
        }
        if (closeSolutions) card.querySelector('.mcq-solution').open = false;
        renderFeedback(card);
    }
}

if (restart) {
    restart.hidden = false;
    restart.addEventListener('click', () => {
        answers = {};
        saveState('sessionStorage', responseKey, answers);
        restoreResponses(true);
        restartStatus.textContent = 'Answers cleared. You can practise this topic again.';
    });
}

for (const card of cards) {
    card.querySelector('.mcq-solution').addEventListener('toggle', () => renderFeedback(card));
    card.querySelector('.mcq-options').addEventListener('change', event => {
        answers[card.id] = Number(event.target.value);
        saveState('sessionStorage', responseKey, answers);
        restartStatus.textContent = '';
        renderFeedback(card);
    });
    card.querySelector('[data-save-question]').addEventListener('click', () => {
        if (Object.hasOwn(bookmarks, card.id)) delete bookmarks[card.id];
        else bookmarks[card.id] = card.querySelector('[data-question-text]').textContent;
        saveState('localStorage', bookmarkKey, bookmarks);
        renderBookmarks();
    });
}

window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    answers = readState('sessionStorage', responseKey);
    bookmarks = readState('localStorage', bookmarkKey);
    restoreResponses(true);
    if (restartStatus) restartStatus.textContent = '';
    renderBookmarks();
});

restoreResponses();
renderBookmarks();
