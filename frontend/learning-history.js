import { api } from './practice-api.js';

const status = document.querySelector('[data-history-status]');
const list = document.querySelector('[data-history]');

try {
    const attempts = await api('/attempts/history');
    status.textContent = attempts.length ? '' : 'Your custom tests will appear here when you start one while signed in.';
    const completed = attempts.filter(attempt => attempt.result);
    if (completed.length) {
        const correct = completed.reduce((sum, attempt) => sum + attempt.result.correct, 0);
        const answered = completed.reduce((sum, attempt) => sum + attempt.result.correct + attempt.result.incorrect, 0);
        const summary = document.querySelector('[data-history-summary]');
        const title = document.createElement('h2');
        title.textContent = 'Recent test performance';
        const metrics = document.createElement('dl');
        metrics.className = 'learning-metrics';
        for (const [label, value] of [
            ['Tests completed', completed.length], ['Questions answered', answered],
            ['Accuracy', answered ? `${Math.round(100 * correct / answered)}%` : '—']
        ]) {
            const metric = document.createElement('div');
            const term = document.createElement('dt');
            const detail = document.createElement('dd');
            term.textContent = label;
            detail.textContent = value;
            metric.append(term, detail);
            metrics.append(metric);
        }
        const scope = document.createElement('p');
        scope.textContent = 'Based on completed tests among your 30 most recent custom attempts.';
        summary.append(title, metrics, scope);
    }
    for (const attempt of attempts) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = `/practice/attempt?id=${encodeURIComponent(attempt.id)}`;
        link.textContent = `${attempt.mode === 'exam' ? 'Exam' : 'Practice'} · ${attempt.count} questions · ${new Date(attempt.startedAt).toLocaleDateString()}`;
        const detail = attempt.result ? ` · ${attempt.result.score} points, ${attempt.result.accuracy}% accuracy`
            : Date.parse(attempt.expiresAt) > Date.now() ? ' · Resume' : ' · View expired attempt';
        item.append(link, document.createTextNode(detail));
        list.append(item);
    }
} catch (error) {
    if (error.status === 401) {
        const link = document.createElement('a');
        link.href = '/login.html?next=dashboard';
        link.textContent = 'Sign in';
        status.replaceChildren(link, document.createTextNode(' to view your test history.'));
    } else {
        status.textContent = error.message;
    }
}
