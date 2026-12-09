const express = require('express');
const { createHash } = require('node:crypto');
const { Subject, MCQ } = require('../models');
const { getDbStatus } = require('../config/database');
const { publicQuestions, eligibleQuestions } = require('../utils/questionBank');
const examPages = require('../config/examPages');
const { getGuide, getTopicGuide, slugBase } = require('../utils/subjectGuides');
const renderSubjectContent = require('../views/subjectContent');

const router = express.Router();
const origin = 'https://www.mcqlala.in';
const questionsPerSection = 10;
const minimumIndexableQuestions = 5;
const directoryStylesheet = '/subject-directory.css?v=2';
const catalogScript = '/subject-catalog.js?v=2';

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function withSlugs(rows) {
    const bases = rows.map(row => slugBase(row.name));
    const counts = new Map();
    for (const base of bases) counts.set(base, (counts.get(base) || 0) + 1);
    return rows.map((row, index) => ({
        ...row,
        slug: bases[index] && counts.get(bases[index]) === 1 ? bases[index] : `~${row._id || index}`
    }));
}

async function catalog({ includeIds = false } = {}) {
    const subjects = await Subject.find({}, 'name description topics').sort({ name: 1, _id: 1 }).lean();
    return withSlugs(subjects).map(subject => ({
        name: subject.name,
        description: subject.description,
        slug: subject.slug,
        ...(includeIds ? { id: subject._id } : {}),
        href: `/subjects/${subject.slug}`,
        topics: withSlugs((subject.topics || []).map(topic => typeof topic === 'string' ? { name: topic } : topic)
            .filter(topic => typeof topic.name === 'string' && topic.name.trim()))
            .map(topic => ({
                name: topic.name, slug: topic.slug, href: `/mcqs/${subject.slug}/${topic.slug}`,
                ...(includeIds ? { id: topic._id } : {})
            }))
    }));
}

async function subjectGuide(subject) {
    const record = await Subject.findById(subject.id, 'guidePublished topicGuidesPublished').lean();
    const guide = getGuide({ ...subject, guidePublished: record?.guidePublished });
    return { guide, topicGuides: record?.topicGuidesPublished };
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

function renderPage(res, { title, description, path, crumbs, body, intro, indexable, script, stylesheet, collection, panelClass = 'practice-panel', subjectSection = true }) {
    const home = { name: 'Home', href: '/' };
    const subjects = { name: 'Subjects', href: '/subjects' };
    const fullCrumbs = subjectSection ? [home, subjects, ...crumbs] : [home, ...crumbs];
    const url = origin + path;
    const breadcrumb = {
        '@id': url + '#breadcrumb',
        '@type': 'BreadcrumbList',
        itemListElement: fullCrumbs.map(({ name, href }, index) => ({
            '@type': 'ListItem', position: index + 1, name, item: origin + href
        }))
    };
    const schema = JSON.stringify(collection ? {
        '@context': 'https://schema.org',
        '@graph': [breadcrumb, {
            '@type': 'CollectionPage', '@id': url, url, name: title, description, inLanguage: 'en',
            breadcrumb: { '@id': breadcrumb['@id'] },
            ...(collection.length ? { mainEntity: {
                '@type': 'ItemList', name: 'Practice topics', numberOfItems: collection.length,
                itemListElement: collection.map((topic, index) => ({
                    '@type': 'ListItem', position: index + 1, name: topic.name, url: origin + topic.href
                }))
            } } : {})
        }]
    } : { '@context': 'https://schema.org', ...breadcrumb }).replace(/</g, '\\u003c');
    const pageTitle = `${escapeHtml(title)} | MCQLala`;
    const pageDescription = escapeHtml(description);
    res.type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${pageTitle}</title>
<meta name="description" content="${pageDescription}">
<meta name="robots" content="${indexable ? 'index' : 'noindex'}, follow">
<link rel="canonical" href="${escapeHtml(url)}">
${collection ? `<meta property="og:type" content="website">
<meta property="og:site_name" content="MCQLala">
<meta property="og:title" content="${pageTitle}">
<meta property="og:description" content="${pageDescription}">
<meta property="og:url" content="${escapeHtml(url)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${pageTitle}">
<meta name="twitter:description" content="${pageDescription}">` : ''}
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

async function reviewedSamples(subject, guide) {
    if (!subject.topics.length) return [];
    const selectedIds = guide?.sampleQuestionIds;
    const reviews = new Map(guide?.sampleQuestionReviews);
    const editorialReview = { editorialStatus: 'published', reviewedAt: { $type: 'date' } };
    const candidates = await MCQ.find({
        ...eligibleQuestions('practice'),
        category: subject.name,
        topic: { $in: subject.topics.map(topic => topic.name) },
        ...(reviews.size ? { $or: [editorialReview, { _id: { $in: [...reviews.keys()] } }] } : editorialReview),
        question: { $type: 'string', $regex: /\S/ },
        ...(selectedIds?.length ? { _id: { $in: selectedIds } } : {})
    }, 'question options correctAnswer explanation topic editorialStatus reviewedAt').sort({ _id: 1 }).limit(30).lean();
    const questions = new Map();
    for (const candidate of candidates) {
        const { _id, question, options: storedOptions, correctAnswer, explanation, editorialStatus, reviewedAt } = candidate;
        if (!Array.isArray(storedOptions) || !Number.isInteger(correctAnswer) || correctAnswer < 0 || correctAnswer >= storedOptions.length ||
            !storedOptions.every(option => typeof option === 'string' ? option.trim() : Number.isFinite(option))) continue;
        const options = storedOptions.map(String);
        const editoriallyReviewed = editorialStatus === 'published' && reviewedAt instanceof Date;
        const guideReview = reviews.get(String(_id));
        if (!editoriallyReviewed) {
            if (!guideReview) continue;
            // Catalog reviews apply only to the original wording, options and answer.
            const digest = createHash('sha256').update(JSON.stringify([question, options, correctAnswer])).digest('hex');
            if (digest !== guideReview) continue;
        }
        const key = question.trim().toLowerCase();
        if (!questions.has(key)) questions.set(key, { ...candidate, options, explanation: editoriallyReviewed ? explanation : undefined });
    }
    const samples = [...questions.values()];
    if (selectedIds?.length) {
        const order = new Map(selectedIds.map((id, index) => [id.toLowerCase(), index]));
        return samples.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id))).slice(0, 5);
    }
    const covered = new Set();
    const firstByTopic = samples.filter(sample => {
        if (covered.has(sample.topic)) return false;
        covered.add(sample.topic);
        return true;
    });
    return [...new Set([...firstByTopic, ...samples])].slice(0, 5);
}

router.get('/subjects/:subject', handle(async (req, res) => {
    const subjects = await catalog({ includeIds: true });
    const subject = subjects.find(item => item.slug === req.params.subject);
    if (!subject) return notFound(res);
    const guideAndSamples = subjectGuide(subject).then(async ({ guide, topicGuides }) => ({
        guide, topicGuides, samples: await reviewedSamples(subject, guide)
    }));
    const [counts, indexable, { guide, topicGuides, samples }] = await Promise.all([
        MCQ.aggregate([
            { $match: { ...publicQuestions, category: subject.name } },
            { $group: { _id: '$topic', total: { $sum: 1 } } }
        ]),
        indexableTopics({ category: subject.name }),
        guideAndSamples
    ]);
    const questionsByTopic = new Map(counts.map(({ _id, total }) => [_id, total]));
    const topicNameSet = new Set(subject.topics.map(topic => topic.name));
    const questionCount = [...topicNameSet].reduce((total, name) => total + (questionsByTopic.get(name) || 0), 0);
    const topicNames = subject.topics.slice(0, 3).map(topic => topic.name).join(', ');
    const subjectSummary = subject.description?.trim();
    const label = guide?.label || subject.name;
    const intro = guide?.intro || [
        subjectSummary,
        topicNames ? `Explore ${subject.name} practice questions on ${topicNames}.` : `Browse the ${subject.name} question catalog.`
    ].filter(Boolean).join(' ');
    const description = guide?.seoDescription || (topicNames
        ? `Practice ${subject.name} MCQs by topic, including ${topicNames}.`
        : `Browse the ${subject.name} subject page and available practice topics on MCQLala.`).slice(0, 165);
    const topicCards = subject.topics.map(topic => {
        const questions = questionsByTopic.get(topic.name) || 0;
        return renderTopicTile(topic.name, topic.href, questions ? countLabel(questions, 'question') : 'No questions yet');
    });
    renderPage(res, {
        title: guide?.seoTitle || `${subject.name} MCQs by Topic`, description,
        path: subject.href, crumbs: [{ name: subject.name, href: subject.href }],
        collection: subject.topics,
        indexable: subject.topics.some(topic => indexable.has(JSON.stringify([subject.name, topic.name]))),
        stylesheet: directoryStylesheet, panelClass: 'subject-directory',
        intro: `<header class="subject-hero">
            <div class="subject-hero-counts">
                <span class="directory-count">${countLabel(subject.topics.length, 'topic')}</span>
                <span class="directory-count">${questionCount.toLocaleString('en-IN')} MCQ${questionCount === 1 ? '' : 's'}</span>
            </div>
            <h1>${escapeHtml(guide?.h1 || `${subject.name} MCQs – Topic-Wise Practice Questions`)}</h1>
            <p class="subject-hero-description">${escapeHtml(intro)}</p>
            ${guide?.exams?.length ? `<p class="subject-hero-exams"><strong>Exam preparation</strong> ${escapeHtml(guide.exams.join(' · '))}</p>` : ''}
            ${questionCount ? '<div class="practice-actions"><a class="practice-primary" href="#practice-topics">Start Practicing</a></div>' : ''}
        </header>`,
        body: `<section class="practice-section" aria-labelledby="practice-topics">
            <h2 id="practice-topics">Practice ${escapeHtml(label)} MCQs by topic</h2>
            ${topicCards.length ? `<ul class="topic-grid">${topicCards.join('')}</ul>` : '<p>There are no topics for this subject yet.</p>'}
        </section>` + renderSubjectContent({ subject, guide, topicGuides, subjects, samples, questionCount, escapeHtml, link })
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
    return `<article class="mcq-card" id="q-${id}" data-correct-option="${correct}" tabindex="-1">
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
            <a class="practice-primary mcq-next-question" data-next-practice hidden>Next question</a>
        </div>
    </article>`;
}

router.get('/mcqs/:subject/:topic', handle(async (req, res) => {
    const subject = (await catalog({ includeIds: true })).find(item => item.slug === req.params.subject);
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
    const showGuide = section === 1 && !rawQuestionId;
    const [questions, indexable, content] = await Promise.all([
        MCQ.find(filter, 'question options correctAnswer explanation source').sort({ _id: 1 })
            .skip(offset).limit(questionsPerSection).lean(),
        showGuide ? indexableTopics({ category: subject.name, topic: topic.name }) : null,
        showGuide ? subjectGuide(subject) : null
    ]);
    const { summary, paragraphs, seoDescription } = getTopicGuide(content?.guide, topic, content?.topicGuides) || {};
    const studyGuide = paragraphs?.length ? `<section class="practice-panel topic-study" aria-labelledby="topic-study">
        <h2 id="topic-study">About ${escapeHtml(topic.name)}</h2>
        ${[summary, ...paragraphs].filter(Boolean).map(text => `<p>${escapeHtml(text)}</p>`).join('')}
        <div class="practice-actions">${link('#topic-questions', 'Back to practice questions')}${link(subject.href, `More ${subject.name} topics`)}</div>
    </section>` : '';
    const practiceDescription = `Practice ${topic.name} questions from ${subject.name}.`;
    const description = seoDescription || (summary && summary.length > 160
        ? summary.slice(0, 157).replace(/\s+\S*$/, '') + '…'
        : summary || practiceDescription);
    const quiz = `/quiz.html?${new URLSearchParams({ topic: topic.name, category: subject.name })}`;
    const nextCount = Math.min(questionsPerSection, total - offset - questionsPerSection);
    const body = `<div data-topic-practice="${topic.href}" data-section="${section}" data-section-count="${sectionCount}" data-total="${total}" id="topic-questions">
        <details class="mcq-saved" data-saved-questions hidden><summary>Saved questions</summary><ul></ul></details>
        ${questions.length ? `
            ${renderSections(topic.href, section, sectionCount)}
            <div class="mcq-practice-controls">
                <div class="mcq-progress">
                    <p class="mcq-range">Questions ${offset + 1}–${offset + questions.length} of ${total}</p>
                    <p data-practice-progress class="mcq-progress-label" role="status" hidden></p>
                    <progress data-practice-meter max="${total}" value="0" aria-label="Topic progress" hidden></progress>
                </div>
                <div class="mcq-practice-actions">
                    <a class="practice-primary" data-continue-practice hidden>Continue practice</a>
                    <details class="mcq-practice-menu" data-practice-menu hidden>
                        <summary class="practice-secondary">Options</summary>
                        <button class="practice-secondary" type="button" data-restart-practice>Reset topic progress</button>
                    </details>
                </div>
            </div>
            <p class="mcq-restart-status" data-restart-status role="status"></p>
            ${questions.map((question, index) => renderQuestion(question, offset + index + 1, topic.href)).join('')}
            ${sectionCount > 1 ? `<nav class="mcq-page-links" aria-label="Previous or next section">
                ${section > 1 ? `<a class="practice-secondary" href="${sectionUrl(topic.href, section - 1)}#topic-questions">Previous section</a>` : ''}
                ${section < sectionCount ? `<a class="practice-primary" href="${sectionUrl(topic.href, section + 1)}#topic-questions" data-next-section>Next ${nextCount} ${nextCount === 1 ? 'question' : 'questions'}</a>` : ''}
            </nav>` : ''}` : '<p>There are no public questions in this topic yet.</p>'}
    </div><div class="practice-actions">${questions.length ? link(quiz, 'Take topic quiz') : ''}${link('/practice/custom-test', 'Build a custom test')}</div>${studyGuide}`;
    renderPage(res, {
        title: `${topic.name} MCQs`, description, path: topic.href,
        intro: `<h1>${escapeHtml(topic.name)} MCQs</h1><p>${escapeHtml(practiceDescription)}
            ${studyGuide ? link('#topic-study', 'Read the study guide') : ''}</p>`,
        crumbs: [{ name: subject.name, href: subject.href }, { name: topic.name, href: topic.href }],
        indexable: Boolean(indexable?.size),
        panelClass: 'topic-practice',
        stylesheet: '/topic-practice.css?v=4',
        script: '/topic-practice.js?v=3',
        body
    });
}));

module.exports = router;
