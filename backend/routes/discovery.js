const express = require('express');
const { Subject, MCQ } = require('../models');
const { getDbStatus } = require('../config/database');
const { publicQuestions } = require('../utils/questionBank');
const examPages = require('../config/examPages');

const router = express.Router();
const origin = 'https://www.mcqlala.in';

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

function renderPage(res, { title, description, path, crumbs, body, indexable, script, subjectSection = true }) {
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
<script src="/practice-theme.js?v=1"></script><link rel="stylesheet" href="/practice.css?v=2">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script type="application/ld+json" nonce="${escapeHtml(res.locals.nonce)}">${schema}</script>
${script ? `<script type="module" src="${script}"></script>` : ''}</head>
<body class="practice-page"><header class="practice-header"><a class="product-brand" href="/">MCQLala</a>
<nav aria-label="Primary navigation"><a href="/exams">Exams</a><a href="/subjects">Subjects</a><a href="/practice/custom-test">Practice</a><a href="/test-series">Tests</a><a href="/previous-year-papers">Resources</a><a href="/dashboard">My Learning</a></nav>
<button class="practice-secondary" type="button" data-practice-theme-toggle hidden>Light mode</button></header>
<main class="practice-shell"><nav class="practice-crumb" aria-label="Breadcrumb">
${fullCrumbs.map(({ name, href }, index) => index === fullCrumbs.length - 1 ? `<span aria-current="page">${escapeHtml(name)}</span>` : link(href, name)).join(' / ')}
</nav><section class="practice-panel"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>${body}</section></main></body></html>`);
}

function notFound(res) {
    res.status(404).type('text').send('This subject or topic was not found.');
}

for (const [path, page] of Object.entries(examPages)) {
    const crumbs = path.split('/').slice(1).map((segment, index, parts) => {
        const href = '/' + parts.slice(0, index + 1).join('/');
        return { name: examPages[href].title, href };
    });
    router.get(path, (req, res) => renderPage(res, {
        title: page.title, description: page.description, path, crumbs, subjectSection: false, indexable: true,
        body: (page.paragraphs || []).map(text => `<p>${escapeHtml(text)}</p>`).join('') +
            `<ul>${page.links.map(([name, href]) => `<li>${link(href, name)}</li>`).join('')}</ul>`
    }));
}

router.get('/api/discovery/catalog', handle(async (req, res) => res.json(await catalog())));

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
    if (!question) return res.status(404).json({ message: 'A question of the day is unavailable.' });
    res.json(question);
}));

router.get('/subjects', handle(async (req, res) => {
    const subjects = await catalog();
    renderPage(res, {
        title: 'Browse Subjects and Topics',
        description: 'Find subjects and topics in the MCQLala question bank and practise MCQs at your own pace.',
        path: '/subjects', crumbs: [], indexable: true, script: '/subject-catalog.js',
        body: `<div data-subject-catalog>${subjects.length ? `<ul>${subjects.map(subject =>
            `<li>${link(subject.href, subject.name)}</li>`).join('')}</ul>` : '<p>No subjects are available yet.</p>'}</div>
            <p><a class="practice-primary" href="/practice/custom-test">Build a custom test</a></p>`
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

router.get('/sitemap-catalog.xml', handle(async (req, res) => {
    const [subjects, approved] = await Promise.all([
        catalog(),
        MCQ.aggregate([
            { $match: { ...publicQuestions, editorialStatus: 'published' } },
            { $group: { _id: { category: '$category', topic: '$topic' }, count: { $sum: 1 } } },
            { $match: { count: { $gte: 5 } } }
        ])
    ]);
    const topics = new Set(approved.map(({ _id }) => JSON.stringify([_id.category, _id.topic])));
    const urls = subjects.flatMap(subject => subject.topics
        .filter(topic => topics.has(JSON.stringify([subject.name, topic.name]))).map(topic => topic.href));
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
        .map(path => `<url><loc>${origin + path}</loc></url>`).join('')}</urlset>`);
}));

router.get('/subjects/:subject', handle(async (req, res) => {
    const subject = (await catalog()).find(item => item.slug === req.params.subject);
    if (!subject) return notFound(res);
    renderPage(res, {
        title: `${subject.name} MCQ Topics`, description: subject.description || `Explore topic-level practice in ${subject.name}.`,
        path: subject.href, crumbs: [{ name: subject.name, href: subject.href }], indexable: false,
        body: subject.topics.length ? `<ul>${subject.topics.map(topic => `<li>${link(topic.href, topic.name)}</li>`).join('')}</ul>`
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

router.get('/mcqs/:subject/:topic', handle(async (req, res) => {
    const subject = (await catalog()).find(item => item.slug === req.params.subject);
    const topic = subject?.topics.find(item => item.slug === req.params.topic);
    if (!topic) return notFound(res);
    const filter = { ...publicQuestions, category: subject.name, topic: topic.name };
    const preview = await MCQ.find(filter, 'question options correctAnswer explanation source editorialStatus')
        .sort({ editorialStatus: -1, _id: 1 }).limit(20).lean();
    const rawQuestionId = typeof req.query.question === 'string' ? req.query.question : '';
    if (/^[a-f\d]{24}$/i.test(rawQuestionId) && !preview.some(question => String(question._id) === rawQuestionId)) {
        const focused = await MCQ.findOne({ ...filter, _id: rawQuestionId }, 'question options correctAnswer explanation source').lean();
        if (focused) preview.unshift(focused);
    }
    const quiz = `/quiz.html?${new URLSearchParams({ topic: topic.name, category: subject.name })}`;
    const body = (preview.length ? preview.map(question => `
        <article id="q-${question._id}">
            <h2>${escapeHtml(question.question)}</h2>
            <ol>${(question.options || []).map(option => `<li>${escapeHtml(option)}</li>`).join('')}</ol>
            <details><summary>Show answer</summary><p>${escapeHtml(question.options?.[question.correctAnswer] || 'Answer unavailable')}</p>
            ${question.explanation ? `<p>${escapeHtml(question.explanation)}</p>` : ''}
            ${question.source ? `<p>Source: ${escapeHtml(question.source)}</p>` : ''}</details>
        </article>`).join('') : '<p>There are no public questions in this topic yet.</p>') +
        `<div class="practice-actions">${preview.length ? link(quiz, 'Take topic quiz') : ''}${link('/practice/custom-test', 'Build a custom test')}</div>`;
    renderPage(res, {
        title: `${topic.name} MCQs`, description: `Practice ${topic.name} questions from ${subject.name}.`, path: topic.href,
        crumbs: [{ name: subject.name, href: subject.href }, { name: topic.name, href: topic.href }],
        indexable: !rawQuestionId && preview.filter(question => question.editorialStatus === 'published').length >= 5,
        body
    });
}));

module.exports = router;
