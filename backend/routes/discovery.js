const express = require('express');
const { Subject, MCQ } = require('../models');
const { getDbStatus } = require('../config/database');
const { publicQuestions, eligibleQuestions } = require('../utils/questionBank');
const examPages = require('../config/examPages');

const router = express.Router();
const origin = 'https://www.mcqlala.in';
const questionsPerSection = 10;
const minimumIndexableQuestions = 5;
const directoryStylesheet = '/subject-directory.css?v=1';
const catalogScript = '/subject-catalog.js?v=2';

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function withSlugs(rows) {
    const bases = rows.map(row => row.name.normalize('NFKD').toLowerCase()
        .replace(/\p{Mark}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    const counts = new Map();
    for (const base of bases) counts.set(base, (counts.get(base) || 0) + 1);
    return rows.map((row, index) => ({
        ...row,
        slug: bases[index] && counts.get(bases[index]) === 1 ? bases[index] : `~${row._id || index}`
    }));
}

async function catalog() {
    const subjects = await Subject.find({}, 'name description topics').sort({ name: 1, _id: 1 }).lean();
    return withSlugs(subjects).map(subject => ({
        name: subject.name,
        description: subject.description,
        slug: subject.slug,
        href: `/subjects/${subject.slug}`,
        topics: withSlugs((subject.topics || []).map(topic => typeof topic === 'string' ? { name: topic } : topic)
            .filter(topic => typeof topic.name === 'string' && topic.name.trim()))
            .map(topic => ({ name: topic.name, slug: topic.slug, href: `/mcqs/${subject.slug}/${topic.slug}` }))
    }));
}

function handle(handler) {
    return (req, res, next) => {
        if (!getDbStatus()) {
            const message = 'The question catalog is temporarily unavailable.';
            return req.path.startsWith('/api/') ? res.status(503).json({ message }) : res.status(503).type('text').send(message);
        }
        handler(req, res).catch(next);
    };
}

function link(href, label) {
    return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

function renderPage(res, { title, description, path, crumbs, body, intro, indexable, script, stylesheet, panelClass = 'practice-panel', subjectSection = true }) {
    const home = { name: 'Home', href: '/' };
    const subjects = { name: 'Subjects', href: '/subjects' };
    const fullCrumbs = subjectSection ? [home, subjects, ...crumbs] : [home, ...crumbs];
    const schema = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: fullCrumbs.map(({ name, href }, index) => ({
            '@type': 'ListItem', position: index + 1, name, item: origin + href
        }))
    }).replace(/</g, '\\u003c');
    res.type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} | MCQLala</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="robots" content="${indexable ? 'index' : 'noindex'}, follow">
<link rel="canonical" href="${origin + path}">
<script src="/practice-theme.js?v=1"></script><link rel="stylesheet" href="/practice.css?v=4">
${stylesheet ? `<link rel="stylesheet" href="${stylesheet}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script type="application/ld+json" nonce="${escapeHtml(res.locals.nonce)}">${schema}</script>
${script ? `<script type="module" src="${script}"></script>` : ''}<script src="/site-controls.js?v=1" defer></script></head>
<body class="practice-page"><header class="practice-header">
<a class="product-brand" href="/"><img src="/favicon.svg" alt="" width="38" height="38"><span data-site-brand>MCQLala</span></a>
<nav aria-label="Primary navigation" data-site-nav><a href="/exams">Exams</a><a href="/subjects">Subjects</a><a href="/practice/custom-test">Practice</a><a href="/test-series">Tests</a><a href="/previous-year-papers">Resources</a><a href="/dashboard">My Learning</a></nav>
<button class="practice-secondary" type="button" data-practice-theme-toggle hidden>Light mode</button></header>
<main class="practice-shell"><nav class="practice-crumb" aria-label="Breadcrumb">
${fullCrumbs.map(({ name, href }, index) => index === fullCrumbs.length - 1 ? `<span aria-current="page">${escapeHtml(name)}</span>` : link(href, name)).join(' / ')}
</nav><section class="${panelClass}">${intro ?? `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>`}${body}</section></main></body></html>`);
}

function notFound(res) {
    res.status(404).type('text').send('This subject or topic was not found.');
}

function renderTopicTile(title, href, description) {
    return `<li><a class="topic-tile" href="${escapeHtml(href)}">
        <span class="topic-tile-content">
            <span class="topic-tile-title">${escapeHtml(title)}</span>
            <span class="topic-tile-meta">${escapeHtml(description)}</span>
        </span>
        <span class="directory-arrow" aria-hidden="true"></span>
    </a></li>`;
}

function renderExamGroups(groups) {
    return groups.map(({ title, cards }, index) => `<section class="practice-section" aria-labelledby="exam-group-${index}">
        <h2 id="exam-group-${index}">${escapeHtml(title)}</h2>
        <ul class="topic-grid">${cards.map(card => renderTopicTile(...card)).join('')}</ul>
    </section>`).join('');
}

for (const [path, page] of Object.entries(examPages)) {
    const crumbs = path.split('/').slice(1).map((segment, index, parts) => {
        const href = '/' + parts.slice(0, index + 1).join('/');
        return { name: examPages[href].title, href };
    });
    router.get(path, (req, res) => {
        const { title, description, paragraphs = [], groups } = page;
        const notes = paragraphs.length ? `<section class="practice-panel" aria-labelledby="exam-preparation-notes">
            <h2 id="exam-preparation-notes">Preparation notes</h2>
            ${paragraphs.map(text => `<p>${escapeHtml(text)}</p>`).join('')}
        </section>` : '';
        renderPage(res, {
            title, description, path, crumbs, subjectSection: false, indexable: true,
            stylesheet: directoryStylesheet,
            panelClass: 'subject-directory',
            intro: `<header class="subject-hero"><h1>${escapeHtml(title)}</h1>
                <p class="subject-hero-description">${escapeHtml(description)}</p></header>`,
            body: renderExamGroups(groups) + notes
        });
    });
}

function countLabel(total, label) {
    return `${total} ${label}${total === 1 ? '' : 's'}`;
}

function renderSubjectTile(subject) {
    const description = subject.description?.trim();
    const topics = subject.topics.map(topic => `<li>${link(topic.href, topic.name)}</li>`).join('');
    return `<li class="subject-tile" data-catalog-subject>
        <a class="subject-tile-main" href="${escapeHtml(subject.href)}">
            <span class="subject-tile-title" data-catalog-name>${escapeHtml(subject.name)}</span>
            <span class="directory-arrow" aria-hidden="true"></span>
            ${description ? `<span class="subject-tile-description">${escapeHtml(description)}</span>` : ''}
            <span class="directory-count">${countLabel(subject.topics.length, 'topic')}</span>
        </a>
        ${topics ? `<details class="subject-preview"><summary>
            <span class="subject-preview-show">Preview topics</span><span class="subject-preview-hide">Hide topics</span>
        </summary><ul>${topics}</ul></details>` : ''}
    </li>`;
}

function renderSubjectDirectory(subjects) {
    return `<form class="directory-search" role="search" aria-label="Search the question bank" hidden>
        <label for="catalog-search">Search the question bank</label>
        <div class="directory-search-controls">
            <input id="catalog-search" type="search" placeholder="Search subjects, topics or questions" maxlength="100">
            <button class="practice-primary" type="submit">Search questions</button>
        </div>
    </form>
    <p data-query-status role="status"></p><ul class="directory-results" data-question-matches></ul>
    <p class="directory-status" data-catalog-status role="status">${subjects.length ? '' : 'No subjects are available yet.'}</p>
    <ul class="subject-grid">${subjects.map(renderSubjectTile).join('')}</ul>`;
}

router.get('/api/discovery/catalog', handle(async (req, res) => {
    const subjects = await catalog();
    return req.query.view === 'cards' ? res.type('html').send(renderSubjectDirectory(subjects)) : res.json(subjects);
}));

router.get('/api/discovery/daily', handle(async (req, res) => {
    const now = new Date();
    const day = Math.floor((+now + 330 * 60000) / 86400000);
    const cutoff = new Date(day * 86400000 - 330 * 60000);
    const filter = {
        ...publicQuestions,
        editorialStatus: 'published',
        reviewedAt: { $lt: cutoff }
    };
    const count = await MCQ.countDocuments(filter);
    const question = count ? await MCQ.findOne(filter, 'question options category topic')
        .sort({ _id: 1 }).skip(day % count).lean() : null;
    if (!question && req.query.optional !== '1') {
        return res.status(404).json({ message: 'A question of the day is unavailable.' });
    }
    res.json(question);
}));

router.get('/subjects', handle(async (req, res) => {
    const subjects = await catalog();
    renderPage(res, {
        title: 'Browse Subjects and Topics',
        description: 'Find subjects and topics in the MCQLala question bank and practise MCQs at your own pace.',
        path: '/subjects', crumbs: [], indexable: true, script: catalogScript,
        stylesheet: directoryStylesheet, panelClass: 'subject-directory',
        body: `<div data-subject-catalog>${renderSubjectDirectory(subjects)}</div>
            <div class="practice-actions"><a class="practice-secondary" href="/practice/custom-test">Build a custom test</a></div>`
    });
}));

router.get('/api/discovery/questions', handle(async (req, res) => {
    const term = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (term.length < 2) return res.json([]);
    const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const subjects = await catalog();
    const links = new Map(subjects.flatMap(subject => subject.topics.map(topic =>
        [JSON.stringify([subject.name, topic.name]), topic.href])));
    const questions = await MCQ.find({ ...publicQuestions, question: { $regex: pattern, $options: 'i' } },
        'question category topic').sort({ _id: 1 }).limit(12).lean();
    res.json(questions.map(({ question, topic, category, _id }) => ({
        question, topic, category,
        href: links.has(JSON.stringify([category, topic])) ? `${links.get(JSON.stringify([category, topic]))}?question=${_id}#q-${_id}`
            : `/quiz.html?${new URLSearchParams({ topic, category })}`
    })));
}));

async function indexableTopics(scope = {}) {
    const groups = await MCQ.aggregate([
        { $match: { ...eligibleQuestions('practice'), ...scope, question: { $type: 'string', $regex: /\S/ } } },
        { $group: { _id: {
            category: '$category', topic: '$topic',
            question: { $toLower: { $trim: { input: '$question' } } }
        } } },
        { $group: { _id: { category: '$_id.category', topic: '$_id.topic' }, count: { $sum: 1 } } },
        { $match: { count: { $gte: minimumIndexableQuestions } } }
    ]).allowDiskUse(true);
    return new Set(groups.map(({ _id }) => JSON.stringify([_id.category, _id.topic])));
}

router.get('/sitemap-catalog.xml', handle(async (req, res) => {
    const [subjects, indexable] = await Promise.all([catalog(), indexableTopics()]);
    const urls = subjects.flatMap(subject => {
        const topics = subject.topics.filter(topic => indexable.has(JSON.stringify([subject.name, topic.name])));
        return topics.length ? [subject.href, ...topics.map(topic => topic.href)] : [];
    });
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
        .map(path => `<url><loc>${origin + path}</loc></url>`).join('')}</urlset>`);
}));

router.get('/subjects/:subject', handle(async (req, res) => {
    const subject = (await catalog()).find(item => item.slug === req.params.subject);
    if (!subject) return notFound(res);
    const [counts, indexable] = await Promise.all([
        MCQ.aggregate([
            { $match: { ...publicQuestions, category: subject.name } },
            { $group: { _id: '$topic', total: { $sum: 1 } } }
        ]),
        indexableTopics({ category: subject.name })
    ]);
    const questionsByTopic = new Map(counts.map(({ _id, total }) => [_id, total]));
    const description = subject.description?.trim() || `Explore topic-level practice in ${subject.name}.`;
    const topicCards = subject.topics.map(topic => {
        const questions = questionsByTopic.get(topic.name) || 0;
        return renderTopicTile(topic.name, topic.href, questions ? countLabel(questions, 'question') : 'No questions yet');
    });
    renderPage(res, {
        title: `${subject.name} MCQ Topics`, description,
        path: subject.href, crumbs: [{ name: subject.name, href: subject.href }],
        indexable: subject.topics.some(topic => indexable.has(JSON.stringify([subject.name, topic.name]))),
        stylesheet: directoryStylesheet, panelClass: 'subject-directory',
        intro: `<header class="subject-hero">
            <p class="directory-count">${countLabel(subject.topics.length, 'topic')}</p>
            <h1>${escapeHtml(subject.name)}</h1>
            <p class="subject-hero-description">${escapeHtml(description)}</p>
        </header>`,
        body: topicCards.length ? `<h2>Practice topics</h2><ul class="topic-grid">${topicCards.join('')}</ul>`
            : '<p>There are no topics for this subject yet.</p>'
    });
}));

router.get('/subjects/:subject/:topic', handle(async (req, res) => {
    const subject = (await catalog()).find(item => item.slug === req.params.subject);
    const topic = subject?.topics.find(item => item.slug === req.params.topic);
    if (!topic) return notFound(res);
    res.redirect(301, topic.href);
}));

router.get('/mcqs/:topic', handle(async (req, res) => {
    const matches = (await catalog()).flatMap(subject => subject.topics).filter(item => item.slug === req.params.topic);
    if (matches.length !== 1) return notFound(res);
    res.redirect(301, matches[0].href);
}));

function sectionUrl(href, section) {
    return section === 1 ? href : `${href}?section=${section}`;
}

function renderSections(href, section, sectionCount) {
    const first = Math.max(1, Math.min(section - 2, sectionCount - 4));
    const last = Math.min(sectionCount, first + 4);
    const controls = Array.from({ length: last - first + 1 }, (_, index) => {
        const number = first + index;
        return `<a href="${sectionUrl(href, number)}#topic-questions"${number === section ? ' aria-current="page"' : ''}>Section ${number}</a>`;
    });
    if (first > 1) controls.unshift(link(`${href}#topic-questions`, 'First'));
    if (last < sectionCount) controls.push(link(`${sectionUrl(href, sectionCount)}#topic-questions`, 'Last'));
    return `<nav class="mcq-sections" aria-label="Question sections">${controls.join('')}</nav>`;
}

function renderQuestion(question, number, href) {
    const id = String(question._id);
    const options = question.options || [];
    const answer = options[question.correctAnswer];
    const correct = Number.isInteger(question.correctAnswer) && answer ? question.correctAnswer : -1;
    return `<article class="mcq-card" id="q-${id}" data-correct-option="${correct}">
        <h2 id="prompt-${id}"><span class="mcq-number">${number}</span><span data-question-text>${escapeHtml(question.question)}</span></h2>
        <fieldset class="mcq-options" aria-labelledby="prompt-${id}">
            ${options.map((option, index) => `<label>
                <span aria-hidden="true" class="mcq-letter">${String.fromCharCode(65 + index)}.</span>
                <input type="radio" name="answer-${id}" value="${index}" autocomplete="off">
                <span>${escapeHtml(option)}</span>
                <span class="mcq-option-mark" aria-hidden="true"></span>
            </label>`).join('')}
        </fieldset>
        <p class="mcq-feedback" role="status"></p>
        <div class="mcq-actions">
            <details class="mcq-solution">
                <summary class="practice-primary">View answer</summary>
                <p>${correct >= 0 ? `<strong>Answer</strong> ${escapeHtml(answer)}` : 'Answer unavailable'}</p>
                ${question.explanation ? `<p>${escapeHtml(question.explanation)}</p>` : ''}
                ${question.source ? `<p>Source: ${escapeHtml(question.source)}</p>` : ''}
            </details>
            <button class="practice-secondary" type="button" data-save-question aria-label="Save question" aria-pressed="false" hidden>Save</button>
            <a class="practice-secondary" href="${href}?question=${id}#q-${id}">Question link</a>
        </div>
    </article>`;
}

router.get('/mcqs/:subject/:topic', handle(async (req, res) => {
    const subject = (await catalog()).find(item => item.slug === req.params.subject);
    const topic = subject?.topics.find(item => item.slug === req.params.topic);
    if (!topic) return notFound(res);
    const filter = { ...publicQuestions, category: subject.name, topic: topic.name };
    const rawQuestionId = typeof req.query.question === 'string' ? req.query.question : '';
    if (/^[a-f\d]{24}$/i.test(rawQuestionId)) {
        const focused = await MCQ.findOne({ ...filter, _id: rawQuestionId }, '_id').lean();
        if (focused) {
            const position = await MCQ.countDocuments({ ...filter, _id: { $lt: focused._id } });
            return res.redirect(302, `${sectionUrl(topic.href, Math.floor(position / questionsPerSection) + 1)}#q-${focused._id}`);
        }
    }
    const section = req.query.section === undefined ? 1 : Number(req.query.section);
    if (req.query.section !== undefined && (typeof req.query.section !== 'string' || !/^[1-9][0-9]*$/.test(req.query.section) || !Number.isSafeInteger(section))) {
        return res.status(404).type('text').send('Question section not found.');
    }
    if (req.query.section === '1') return res.redirect(301, topic.href);
    const total = await MCQ.countDocuments(filter);
    const sectionCount = Math.max(1, Math.ceil(total / questionsPerSection));
    if (section > sectionCount) return res.status(404).type('text').send('Question section not found.');
    const offset = (section - 1) * questionsPerSection;
    const [questions, indexable] = await Promise.all([
        MCQ.find(filter, 'question options correctAnswer explanation source').sort({ _id: 1 })
            .skip(offset).limit(questionsPerSection).lean(),
        section === 1 && !rawQuestionId ? indexableTopics({ category: subject.name, topic: topic.name }) : null
    ]);
    const quiz = `/quiz.html?${new URLSearchParams({ topic: topic.name, category: subject.name })}`;
    const body = `<div data-topic-practice="${topic.href}" id="topic-questions">
        <details class="mcq-saved" data-saved-questions hidden><summary>Saved questions</summary><ul></ul></details>
        ${questions.length ? `
            ${renderSections(topic.href, section, sectionCount)}
            <div class="mcq-practice-controls">
                <p class="mcq-range">Questions ${offset + 1}–${offset + questions.length} of ${total}</p>
                <button class="practice-secondary" type="button" data-restart-practice hidden>Practice again</button>
            </div>
            <p class="mcq-restart-status" data-restart-status role="status"></p>
            ${questions.map((question, index) => renderQuestion(question, offset + index + 1, topic.href)).join('')}
            ${sectionCount > 1 ? `<nav class="mcq-page-links" aria-label="Previous or next section">
                ${section > 1 ? link(`${sectionUrl(topic.href, section - 1)}#topic-questions`, 'Previous section') : ''}
                ${section < sectionCount ? link(`${sectionUrl(topic.href, section + 1)}#topic-questions`, 'Next section') : ''}
            </nav>` : ''}` : '<p>There are no public questions in this topic yet.</p>'}
    </div><div class="practice-actions">${questions.length ? link(quiz, 'Take topic quiz') : ''}${link('/practice/custom-test', 'Build a custom test')}</div>`;
    renderPage(res, {
        title: `${topic.name} MCQs`, description: `Practice ${topic.name} questions from ${subject.name}.`, path: topic.href,
        crumbs: [{ name: subject.name, href: subject.href }, { name: topic.name, href: topic.href }],
        indexable: Boolean(indexable?.size),
        panelClass: 'topic-practice',
        stylesheet: '/topic-practice.css?v=2',
        script: '/topic-practice.js?v=2',
        body
    });
}));

module.exports = router;
