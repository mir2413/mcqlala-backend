const practice = document.querySelector('[data-topic-practice]');
const topic = practice.dataset.topicPractice;
const savedList = practice.querySelector('[data-saved-questions]');
const restart = practice.querySelector('[data-restart-practice]');
const restartStatus = practice.querySelector('[data-restart-status]');
const continueLink = practice.querySelector('[data-continue-practice]');
const progressLabel = practice.querySelector('[data-practice-progress]');
const progressMeter = practice.querySelector('[data-practice-meter]');
const optionsMenu = practice.querySelector('[data-practice-menu]');
const nextSectionLink = practice.querySelector('[data-next-section]');
const section = Number(practice.dataset.section);
const sectionCount = Number(practice.dataset.sectionCount);
const total = Number(practice.dataset.total);
const bookmarkKey = `mcqlala.saved:${topic}`;
const progressKey = `mcqlala.progress:${topic}`;
const legacyKey = `mcqlala.responses:${topic}`;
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
        return true;
    } catch {
        // The current page still supports practice if browser storage is unavailable.
        return false;
    }
}

function readProgress() {
    const stored = ['localStorage', 'sessionStorage'].map(storage => readState(storage, progressKey))
        .filter(data => data.answers && typeof data.answers === 'object' && !Array.isArray(data.answers))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    if (!stored) return null;
    return {
        answers: stored.answers,
        total,
        completed: stored.total === total && Array.isArray(stored.completed) ? stored.completed : [],
        lastSection: Number.isInteger(stored.lastSection) && stored.lastSection >= 1 && stored.lastSection <= sectionCount
            ? stored.lastSection : 1
    };
}

function saveProgress() {
    progress.updatedAt = Date.now();
    if (!saveState('localStorage', progressKey, progress)) saveState('sessionStorage', progressKey, progress);
}

let progress = readProgress() || { answers: readState('sessionStorage', legacyKey), total, completed: [], lastSection: 1 };
let bookmarks = readState('localStorage', bookmarkKey);

function answered(card) {
    const choice = progress.answers[card.id];
    return Number.isInteger(choice) && Boolean(card.querySelector(`input[value="${choice}"]`));
}

function sectionHref(number, hash = 'topic-questions') {
    return `${topic}${number === 1 ? '' : '?section=' + number}#${hash}`;
}

function resumeAt(preferred, unanswered) {
    for (let step = 0; step < sectionCount; step++) {
        const number = (preferred - 1 + step) % sectionCount + 1;
        if (number === section) {
            if (unanswered) return '#' + unanswered.id;
        } else if (!progress.completed.includes(number)) {
            return sectionHref(number, 'next-unanswered');
        }
    }
    return '';
}

function setPracticeLink(anchor, href, text) {
    anchor.hidden = !href;
    if (href) anchor.href = href;
    else anchor.removeAttribute('href');
    anchor.textContent = text;
}

function renderProgress() {
    if (!progressLabel) return;
    const answeredTotal = Math.min(total, Object.entries(progress.answers)
        .filter(([id, choice]) => /^q-[a-f\d]{24}$/i.test(id) && Number.isInteger(choice) && choice >= 0).length);
    const unanswered = cards.find(card => !answered(card));
    const resumeSection = section === 1 && !location.hash ? progress.lastSection : section;
    const href = resumeAt(resumeSection, unanswered);
    progressMeter.value = answeredTotal;
    progressMeter.hidden = false;
    progressLabel.hidden = false;
    progressLabel.textContent = href ? `${answeredTotal} of ${total} answered` : `Topic complete · ${answeredTotal} of ${total} answered`;
    optionsMenu.hidden = false;
    restart.disabled = answeredTotal === 0;
    setPracticeLink(continueLink, href, answeredTotal ? 'Continue practice' : 'Start practice');

    let nextUnanswered = null;
    for (const card of [...cards].reverse()) {
        const nextLink = card.querySelector('[data-next-practice]');
        if (answered(card)) {
            const nextHref = nextUnanswered
                ? '#' + nextUnanswered.id
                : resumeAt(section, unanswered);
            const nextLabel = nextSectionLink && nextHref === sectionHref(section + 1, 'next-unanswered')
                ? nextSectionLink.textContent
                : nextHref.startsWith('#') ? 'Next question' : 'Continue practice';
            setPracticeLink(nextLink, nextHref, nextLabel);
        } else {
            nextUnanswered = card;
            setPracticeLink(nextLink, '', 'Next question');
        }
    }
}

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
        const choice = progress.answers[card.id];
        for (const input of card.querySelectorAll('input[type="radio"]')) {
            input.checked = Number(input.value) === choice;
        }
        if (closeSolutions) card.querySelector('.mcq-solution').open = false;
        renderFeedback(card);
    }
}

if (restart) {
    restart.addEventListener('click', () => {
        if (!window.confirm('Reset your answers and progress for this topic?')) return;
        progress = { answers: {}, total, completed: [], lastSection: 1 };
        saveProgress();
        restoreResponses(true);
        optionsMenu.open = false;
        renderProgress();
        restartStatus.textContent = 'Topic progress reset.';
        if (section !== 1) location.assign(sectionHref(1));
    });
}

for (const card of cards) {
    card.querySelector('.mcq-solution').addEventListener('toggle', () => renderFeedback(card));
    card.querySelector('.mcq-options').addEventListener('change', event => {
        progress = readProgress() || progress;
        progress.answers[card.id] = Number(event.target.value);
        if (cards.every(answered)) {
            if (!progress.completed.includes(section)) progress.completed.push(section);
        } else {
            progress.completed = progress.completed.filter(number => number !== section);
        }
        progress.lastSection = section;
        saveProgress();
        restartStatus.textContent = '';
        restoreResponses();
        renderProgress();
    });
    card.querySelector('[data-save-question]').addEventListener('click', () => {
        if (Object.hasOwn(bookmarks, card.id)) delete bookmarks[card.id];
        else bookmarks[card.id] = card.querySelector('[data-question-text]').textContent;
        saveState('localStorage', bookmarkKey, bookmarks);
        renderBookmarks();
    });
}

function syncFromStorage() {
    progress = readProgress() || progress;
    bookmarks = readState('localStorage', bookmarkKey);
    restoreResponses(true);
    if (restartStatus) restartStatus.textContent = '';
    renderBookmarks();
    renderProgress();
}

window.addEventListener('pageshow', event => {
    if (event.persisted) syncFromStorage();
});
window.addEventListener('storage', event => {
    if (event.key === progressKey || event.key === bookmarkKey) syncFromStorage();
});

restoreResponses();
renderBookmarks();
renderProgress();
if (location.hash === '#next-unanswered') {
    const target = cards.find(card => !answered(card));
    if (target) {
        location.replace('#' + target.id);
        target.focus({ preventScroll: true });
    }
}
