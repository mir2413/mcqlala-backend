import { api } from './practice-api.js';

const status = document.querySelector('[data-history-status]');
const summary = document.querySelector('[data-history-summary]');
const completedPanel = document.querySelector('[data-completed-tests]');
const unfinishedPanel = document.querySelector('[data-open-tests]');
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const scoreFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const attemptUrl = attempt => '/practice/attempt?id=' + encodeURIComponent(attempt.id);
const testName = attempt => attempt.mode === 'exam' ? 'Custom exam' : 'Custom practice test';
const recentLimit = 30;

function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
}

function resultItem({ title, detail, date, url }) {
    const item = document.createElement('li');
    const name = element(url ? 'a' : 'strong', title);
    if (url) name.href = url;
    item.append(name, document.createTextNode(' · ' + dateFormat.format(new Date(date)) + ' · ' + detail));
    return item;
}

function customResult(attempt) {
    const topic = attempt.result.topics.length === 1 ? attempt.result.topics[0].topic : '';
    return {
        title: topic ? testName(attempt) + ' · ' + topic : testName(attempt),
        detail: scoreFormat.format(attempt.result.score) + ' / ' + attempt.count + ' points, ' + attempt.result.accuracy + '% accuracy',
        date: attempt.submittedAt,
        fraction: attempt.result.score / attempt.count,
        url: attemptUrl(attempt)
    };
}

function quizResult(quiz) {
    return {
        title: (quiz.category ? quiz.category + ' / ' : '') + quiz.topic,
        detail: quiz.score + ' / ' + quiz.totalQuestions + ' correct, ' + percentFormat.format(quiz.percentage / 100),
        fraction: quiz.percentage / 100,
        date: quiz.createdAt || quiz.submittedAt
    };
}

function showSummary(results) {
    const metrics = document.createElement('dl');
    metrics.className = 'learning-metrics';
    const average = results.reduce((sum, result) => sum + result.fraction, 0) / results.length;
    for (const [label, value] of [
        ['Recent tests and quizzes completed', results.length],
        ['Average score', percentFormat.format(average)]
    ]) {
        const metric = document.createElement('div');
        metric.append(element('dt', label), element('dd', value));
        metrics.append(metric);
    }
    summary.append(metrics);
    summary.hidden = false;
}

try {
    const user = await api('/auth/check');
    const account = document.querySelector('[data-learning-account]');
    account.textContent = user.username;
    account.hidden = false;

    const [custom, quizzes] = await Promise.allSettled([
        api('/attempts/history'),
        api('/scores/user/' + encodeURIComponent(user.userId))
    ]);
    const attempts = custom.value || [];
    const results = [
        ...attempts.filter(attempt => attempt.result).map(customResult),
        ...(quizzes.value || []).map(quizResult)
    ].filter(result => Number.isFinite(Date.parse(result.date)))
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, recentLimit);

    if (results.length) {
        showSummary(results);
        completedPanel.querySelector('ul').replaceChildren(...results.map(resultItem));
        completedPanel.hidden = false;
    }

    const unfinished = attempts.filter(attempt => !attempt.result);
    if (unfinished.length) {
        unfinishedPanel.querySelector('ul').replaceChildren(...unfinished.map(attempt => resultItem({
            title: testName(attempt),
            detail: Date.parse(attempt.expiresAt) > Date.now() ? 'Resume test' : 'View expired attempt',
            date: attempt.startedAt,
            url: attemptUrl(attempt)
        })));
        unfinishedPanel.hidden = false;
    }

    if (custom.status === 'rejected' || quizzes.status === 'rejected') {
        status.textContent = 'Some of your test history could not load. Refresh to try again.';
    } else {
        status.textContent = results.length ? '' : 'Your results will appear here when you submit a test or quiz while signed in.';
    }
} catch (error) {
    if (error.status === 401) {
        const link = element('a', 'Sign in');
        link.href = '/login.html?next=dashboard';
        status.replaceChildren(link, document.createTextNode(' to view your test history.'));
    } else {
        status.textContent = 'Could not load your test history. Refresh to try again.';
    }
}
