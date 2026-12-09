const { getTopicGuide } = require('../utils/subjectGuides');

function renderSubjectContent({ subject, guide, topicGuides, subjects, samples, questionCount, escapeHtml, link }) {
    const topics = subject.topics;
    const label = guide?.label || subject.name;
    const paragraphs = items => items.map(item => `<p>${escapeHtml(item)}</p>`).join('');
    const list = (items, tag = 'ul') => `<${tag}>${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</${tag}>`;
    const sections = [];
    const add = (id, title, body) => sections.push({ id, title, body });
    const descriptions = topics.map(topic => ({ ...topic, summary: getTopicGuide(guide, topic, topicGuides)?.summary }));

    if (guide?.overview?.length) add('about-subject', `About ${label}`, paragraphs(guide.overview));
    if (guide?.examRelevance) add('exam-preparation', `${label} in competitive exams`, paragraphs([guide.examRelevance]));
    if (descriptions.some(topic => topic.summary)) {
        add('topics-explained', `${label} topics explained`, `<div class="subject-guide-grid">${descriptions
            .map(topic => `<article class="subject-guide-card"><h3>${escapeHtml(topic.name)}</h3>
                ${topic.summary ? paragraphs([topic.summary]) : ''}
                ${link(topic.href, `Practice ${topic.name} MCQs`)}</article>`).join('')}</div>`);
    }
    if (guide?.concepts?.length || guide?.facts?.length) {
        const terms = guide.concepts?.length
            ? `<dl>${guide.concepts.map(([term, definition]) => `<dt>${escapeHtml(term)}</dt><dd>${escapeHtml(definition)}</dd>`).join('')}</dl>` : '';
        add('key-concepts', guide.conceptsHeading || 'Key concepts and facts', terms + (guide.facts?.length ? list(guide.facts) : ''));
    }
    if (guide?.preparation?.length) add('study-strategy', `How to prepare for ${label}`, list(guide.preparation, 'ol'));
    if (guide?.benefits) add('practice-benefits', `What ${label} MCQs help you practise`, paragraphs([guide.benefits]));

    if (samples.length) {
        add('sample-mcqs', `Sample ${label} MCQs`, `<div class="subject-guide-grid">${samples.map((sample, index) => {
            const topic = topics.find(item => item.name === sample.topic);
            return `<article class="subject-guide-card">
                <h3>${index + 1}. ${escapeHtml(sample.question)}</h3>
                <ol type="A">${sample.options.map(option => `<li>${escapeHtml(option)}</li>`).join('')}</ol>
                <details><summary>View answer</summary>
                    <p><strong>Answer ${String.fromCharCode(65 + sample.correctAnswer)}</strong> ${escapeHtml(sample.options[sample.correctAnswer])}</p>
                    ${sample.explanation ? paragraphs([sample.explanation]) : ''}
                </details>
                ${link(topic.href, `Practice more ${topic.name} questions`)}
            </article>`;
        }).join('')}</div>`);
    }

    if (guide || topics.length) {
        const faqs = [...(guide?.faqs || []), [
            `How many ${subject.name} MCQs are available on MCQLala?`,
            `This subject has ${questionCount.toLocaleString('en-IN')} practice ${questionCount === 1 ? 'question' : 'questions'} across ${topics.length} ${topics.length === 1 ? 'topic' : 'topics'}.`
        ]];
        if (topics.length) {
            faqs.push([`How can I practise ${subject.name} MCQs online?`,
                `Choose a topic from the practice list, such as ${topics[0].name}. Answer the questions and review the correct options before moving on.`]);
        }
        add('subject-faqs', 'Frequently asked questions', faqs.map(([question, answer]) =>
            `<details><summary>${escapeHtml(question)}</summary><p>${escapeHtml(answer)}</p></details>`).join(''));
    }

    const related = (guide?.relatedSubjects || []).map(key => subjects.find(item => item.slug === key || String(item.id) === key));
    const relatedSubjects = [...new Set(related.filter(item => item && item !== subject))];
    if (relatedSubjects.length) {
        add('related-subjects', 'Related subjects', `<ul class="subject-guide-links">${relatedSubjects
            .map(item => `<li>${link(item.href, `${item.name} MCQs`)}</li>`).join('')}</ul>`);
    }

    if (guide?.references?.length) {
        add('study-references', 'Study references',
            `<ul>${guide.references.map(([name, url]) => `<li>${link(url, name)}</li>`).join('')}</ul>
            <p>Last reviewed <time datetime="${escapeHtml(guide.lastReviewed)}">${escapeHtml(new Intl.DateTimeFormat('en-IN', {
                day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
            }).format(new Date(guide.lastReviewed)))}</time></p>`);
    }

    const contents = sections.length >= 5 ? `<nav class="subject-guide-toc" aria-label="On this page">
        <h2>On this page</h2><ul class="subject-guide-links">${sections.map(({ id, title }) =>
            `<li>${link('#' + id, title)}</li>`).join('')}</ul>
    </nav>` : '';
    const cta = topics.length && questionCount ? `<section class="practice-panel" aria-labelledby="subject-cta">
        <h2 id="subject-cta">Test your ${escapeHtml(label)} knowledge</h2>
        <p>Choose a topic, answer a set of questions and revisit the concepts behind any answers you miss.</p>
        <a class="practice-primary" href="#practice-topics">Start Practicing</a>
    </section>` : '';
    return `<div class="subject-guide">${contents}${sections.map(({ id, title, body }) =>
        `<section class="practice-panel" aria-labelledby="${id}"><h2 id="${id}">${escapeHtml(title)}</h2>${body}</section>`
    ).join('')}${cta}</div>`;
}

module.exports = renderSubjectContent;
