import { api } from './practice-api.js';

const section = document.querySelector('[data-daily-question]');
const page = location.pathname === '/daily-quiz';
const status = section.querySelector('[role="status"]');

try {
    const question = await api(page ? '/discovery/daily' : '/discovery/daily?optional=1');
    if (!question) throw new Error('A question of the day is unavailable.');
    section.hidden = false;
    status.textContent = '';
    const heading = document.createElement('h3');
    heading.id = 'daily-question-prompt';
    heading.textContent = question.question;
    const options = document.createElement('fieldset');
    options.className = 'question-options';
    options.setAttribute('aria-labelledby', heading.id);
    const radios = question.options.map(text => {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'daily-answer';
        label.append(radio, document.createTextNode(text));
        options.append(label);
        return radio;
    });
    const form = document.createElement('form');
    const check = document.createElement('button');
    check.className = 'practice-primary';
    check.textContent = 'Check answer';
    const topic = document.createElement('a');
    topic.className = 'practice-secondary';
    topic.textContent = 'Practice this topic';
    topic.href = `/quiz.html?${new URLSearchParams({ topic: question.topic, category: question.category })}`;
    const actions = document.createElement('div');
    actions.className = 'practice-actions';
    actions.append(check, topic);
    form.append(heading, options, actions);
    status.before(form);
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const choice = radios.findIndex(radio => radio.checked);
        if (choice < 0) {
            status.textContent = 'Choose an answer first.';
            return;
        }
        check.disabled = true;
        radios.forEach(radio => { radio.disabled = true; });
        try {
            const answer = await api(`/mcqs/${question._id}`);
            const correct = answer.options[answer.correctAnswer];
            if (answer.question !== question.question || answer.options.join('\u0000') !== question.options.join('\u0000')) {
                status.textContent = 'This question changed during review. Reload the challenge.';
                return;
            }
            status.textContent = `${choice === answer.correctAnswer ? 'Correct.' : 'Incorrect.'} Answer: ${correct}. ${answer.explanation || ''}`;
        } catch (error) {
            status.textContent = error.message;
            check.disabled = false;
            radios.forEach(radio => { radio.disabled = false; });
        }
    });
} catch (error) {
    if (page) status.textContent = error.message;
}
