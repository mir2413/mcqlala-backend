import { api } from './practice-api.js';

const root = document.querySelector('[data-attempt]');
const id = new URLSearchParams(location.search).get('id');
const endpoint = `/attempts/${id}`;
const storageKey = `mcqlala.pending.${id}`;
let attempt;
let index = 0;
let pending;
let busy = false;
let clockOffset = 0;
let timer;

root.innerHTML = `
    <p data-status role="status">Loading your attempt…</p>
    <div data-session hidden>
        <div class="practice-actions"><strong data-progress></strong><span data-timer aria-label="Time remaining"></span></div>
        <nav class="question-palette" aria-label="Question navigation"></nav>
        <div data-question></div>
        <div class="practice-actions">
            <button class="practice-secondary" type="button" data-prev>Previous</button>
            <button class="practice-secondary" type="button" data-next>Next</button>
            <button class="practice-primary" type="button" data-submit>Submit test</button>
        </div>
    </div>
    <button class="practice-secondary" data-retry hidden>Retry</button>
    <div data-results hidden></div>
    <dialog aria-labelledby="confirm-title">
        <h2 id="confirm-title">Submit this test?</h2>
        <p data-confirm></p>
        <form method="dialog" class="practice-actions">
            <button class="practice-secondary" value="cancel" autofocus>Keep working</button>
            <button class="practice-primary" value="submit">Submit test</button>
        </form>
    </dialog>`;

const status = root.querySelector('[data-status]');
const retry = root.querySelector('[data-retry]');
const session = root.querySelector('[data-session]');
const progress = root.querySelector('[data-progress]');
const palette = root.querySelector('.question-palette');
const questionPanel = root.querySelector('[data-question]');
const countdown = root.querySelector('[data-timer]');
const results = root.querySelector('[data-results]');
const prev = root.querySelector('[data-prev]');
const next = root.querySelector('[data-next]');
const submit = root.querySelector('[data-submit]');
const dialog = root.querySelector('dialog');

function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
}

function accept(data) {
    attempt = data;
    clockOffset = Date.parse(data.serverNow) - Date.now();
}

function setPending(value) {
    pending = value;
    try {
        if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
        else sessionStorage.removeItem(storageKey);
    } catch {
        // The in-memory response is still available when browser storage is disabled.
    }
}

function render(focusHeading = false) {
    if (!attempt) return;
    session.hidden = Boolean(attempt.submittedAt);
    results.hidden = !attempt.submittedAt;
    if (attempt.submittedAt) {
        if (dialog.open) dialog.close();
        clearInterval(timer);
        renderResults(focusHeading);
        return;
    }
    const question = attempt.questions[index];
    const answer = attempt.answers[index];
    const shown = pending?.index === index ? pending : answer;
    const disabled = busy || Boolean(pending);
    const answered = attempt.answers.filter(item => item.choice >= 0).length;
    progress.textContent = `${answered} of ${attempt.questions.length} answered`;
    palette.replaceChildren(...attempt.answers.map((response, position) => {
        const button = element('button', position + 1);
        button.type = 'button';
        button.setAttribute('aria-label', `Question ${position + 1}, ${response.choice < 0 ? 'unanswered' : 'answered'}${response.review ? ', marked for review' : ''}`);
        if (position === index) button.setAttribute('aria-current', 'step');
        if (response.choice >= 0) button.classList.add('is-answered');
        if (response.review) button.classList.add('is-review');
        button.addEventListener('click', () => move(position));
        return button;
    }));

    const questionNumber = element('p', `Question ${index + 1} · ${question.category} / ${question.topic}`);
    const heading = element('h2', question.question);
    heading.tabIndex = -1;
    heading.id = 'question-heading';
    const options = document.createElement('fieldset');
    options.setAttribute('aria-labelledby', heading.id);
    options.className = 'question-options';
    const locked = attempt.config.mode === 'practice' && answer.choice >= 0;
    question.options.forEach((text, choice) => {
        const label = element('label', '');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'answer';
        input.checked = shown.choice === choice;
        input.disabled = disabled || locked;
        input.addEventListener('change', () => save(choice, answer.review));
        label.append(input, document.createTextNode(text));
        options.append(label);
    });
    const controls = element('div', '');
    controls.className = 'practice-actions';
    const mark = element('button', shown.review ? 'Remove review mark' : 'Mark for review');
    mark.className = 'practice-secondary';
    mark.disabled = disabled;
    mark.addEventListener('click', () => save(answer.choice, !answer.review));
    controls.append(mark);
    if (!locked && shown.choice >= 0) {
        const clear = element('button', 'Clear answer');
        clear.className = 'practice-secondary';
        clear.disabled = disabled;
        clear.addEventListener('click', () => save(-1, answer.review));
        controls.append(clear);
    }
    questionPanel.replaceChildren(questionNumber, heading, options, controls);
    if (locked) {
        const feedback = element('p', `${answer.choice === question.correctAnswer ? 'Correct.' : 'Incorrect.'} Answer: ${question.options[question.correctAnswer]}`);
        feedback.setAttribute('role', 'status');
        questionPanel.append(feedback);
        if (question.explanation) questionPanel.append(element('p', question.explanation));
    }
    prev.disabled = index === 0;
    next.disabled = index === attempt.questions.length - 1;
    submit.disabled = disabled;
    if (focusHeading) heading.focus();
}

function move(to) {
    index = to;
    render(true);
}

async function load() {
    if (!/^[a-f\d]{24}$/i.test(id || '')) {
        status.textContent = 'Open an attempt from the test builder or My Learning.';
        return;
    }
    if (busy) return;
    busy = true;
    retry.hidden = true;
    try {
        accept(await api(endpoint));
        if (attempt.submittedAt) {
            status.textContent = pending ? 'Time ran out before the last response could be saved.' : '';
            setPending(undefined);
        } else {
            status.textContent = '';
            if (!timer) timer = setInterval(updateClock, 1000);
        }
        updateClock();
    } catch (error) {
        status.textContent = [401, 404].includes(error.status)
            ? 'This attempt is available to its original account or guest browser.'
            : error.message;
        retry.hidden = [401, 404].includes(error.status);
    } finally {
        busy = false;
        render(true);
    }
    if (attempt && !attempt.submittedAt && pending) await flush();
}

function updateClock() {
    if (!attempt || attempt.submittedAt) return;
    const seconds = Math.max(0, Math.ceil((Date.parse(attempt.expiresAt) - Date.now() - clockOffset) / 1000));
    const pad = value => String(value).padStart(2, '0');
    countdown.textContent = `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
    if (seconds === 0 && !busy && retry.hidden) load();
}

function save(choice, review) {
    setPending({ index, choice, review, revision: attempt.answers[index].revision });
    flush();
}

async function flush() {
    if (!pending || busy) return;
    busy = true;
    retry.hidden = true;
    status.textContent = 'Saving your response…';
    render();
    try {
        accept(await api(`${endpoint}/answer`, 'PUT', pending));
        status.textContent = attempt.submittedAt ? 'The test ended. Check the results for your saved answers.' : 'Response saved.';
        setPending(undefined);
    } catch (error) {
        status.textContent = error.message;
        if (error.status === 409 && error.data.attempt) {
            accept(error.data.attempt);
            setPending(undefined);
        } else {
            retry.hidden = false;
        }
    } finally {
        busy = false;
        render(true);
    }
}

function renderResults(focusHeading) {
    const { result } = attempt;
    const title = element('h2', 'Test results');
    title.tabIndex = -1;
    const stats = element('p', `Score ${result.score} / ${attempt.questions.length} · ${result.accuracy}% accuracy`);
    const counts = element('p', `${result.correct} correct · ${result.incorrect} incorrect · ${result.unattempted} unanswered`);
    const topics = element('ul', '');
    result.topics.forEach(topic => topics.append(element('li', `${topic.category} / ${topic.topic}: ${topic.correct} of ${topic.total} correct`)));
    const topicsHeading = element('h3', 'Topic breakdown');
    const weakest = result.topics.filter(topic => topic.correct < topic.total)
        .sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
    const review = element('h3', 'Review questions');
    const actions = document.createElement('div');
    actions.className = 'practice-actions';
    const learning = element('a', 'My Learning');
    learning.href = '/dashboard';
    learning.className = 'practice-secondary';
    if (attempt.guest) {
        const save = element('button', 'Save to My Learning');
        save.type = 'button';
        save.className = 'practice-primary';
        save.addEventListener('click', async () => {
            save.disabled = true;
            try {
                await api(`${endpoint}/save`, 'POST');
                attempt.guest = false;
                status.textContent = 'Test saved to My Learning.';
                renderResults(true);
            } catch (error) {
                if (error.status === 401) {
                    location.href = '/login.html?' + new URLSearchParams({ next: 'attempt', id });
                    return;
                }
                status.textContent = error.message;
                save.disabled = false;
            }
        });
        actions.append(save);
    }
    actions.append(learning);
    results.replaceChildren(title, stats, counts, actions, topicsHeading, topics);
    if (weakest) results.append(element('p', `Review ${weakest.topic} in ${weakest.category}, then try a new test on that topic.`));
    results.append(review, ...attempt.questions.map((question, position) => {
        const details = document.createElement('details');
        const choice = attempt.answers[position].choice;
        const outcome = choice < 0 ? 'Unanswered' : choice === question.correctAnswer ? 'Correct' : 'Incorrect';
        details.append(
            element('summary', `${position + 1}. ${outcome} · ${question.question}`),
            element('p', `Your answer: ${question.options[choice] ?? 'Skipped'}`),
            element('p', `Correct answer: ${question.options[question.correctAnswer]}`)
        );
        if (question.explanation) details.append(element('p', question.explanation));
        return details;
    }));
    if (focusHeading) title.focus();
}

prev.addEventListener('click', () => move(index - 1));
next.addEventListener('click', () => move(index + 1));
function reconnect() {
    if (attempt && pending) return flush();
    return load();
}
retry.addEventListener('click', reconnect);
window.addEventListener('online', reconnect);
submit.addEventListener('click', () => {
    const unanswered = attempt.answers.filter(answer => answer.choice < 0).length;
    dialog.returnValue = 'cancel';
    dialog.querySelector('[data-confirm]').textContent = unanswered
        ? `You have ${unanswered} unanswered questions. You can review answers after submitting.`
        : 'You can review your answers after submitting.';
    dialog.showModal();
});
dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'submit' || busy || attempt.submittedAt) return;
    busy = true;
    status.textContent = 'Submitting your test…';
    render();
    try {
        accept(await api(`${endpoint}/submit`, 'POST'));
        status.textContent = '';
    } catch (error) {
        status.textContent = `${error.message} You can safely submit again.`;
    } finally {
        busy = false;
        render(true);
    }
});

try {
    pending = JSON.parse(sessionStorage.getItem(storageKey));
} catch {
    pending = undefined;
}
load();
