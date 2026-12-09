const { createHash } = require('node:crypto');
const guides = require('../content/subject-guides.json');
const topicDetails = require('../content/topic-details.json');

const guidesBySlug = new Map(guides.map(guide => [
    guide.slug, { ...guide, topicDetails: topicDetails[guide.slug] || [] }
]));
const textLimits = {
    label: 200,
    h1: 240,
    intro: 1200,
    examRelevance: 3000,
    conceptsHeading: 200,
    benefits: 3000,
    seoTitle: 100,
    seoDescription: 200,
    primaryKeyword: 200
};
const textLists = {
    overview: 12,
    exams: 12,
    facts: 30,
    preparation: 20,
    relatedSubjects: 12,
    secondaryKeywords: 20,
    sampleQuestionIds: 5
};
const pairLists = { topics: 200, concepts: 30, faqs: 6, references: 20, sampleQuestionReviews: 5 };

function slugBase(name) {
    return name.normalize('NFKD').toLowerCase()
        .replace(/\p{Mark}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function getGuide(subject) {
    const builtIn = guidesBySlug.get(subject.slug);
    if (subject.guidePublished?.status !== 'published') return builtIn;
    return {
        ...subject.guidePublished,
        topics: [...new Map([...(builtIn?.topics || []), ...(subject.guidePublished.topics || [])])],
        topicDetails: [...new Map([...(builtIn?.topicDetails || []), ...(subject.guidePublished.topicDetails || [])])]
    };
}

function topicGuideKey(topic) {
    return topic.id?.toString() || topic._id?.toString() ||
        'name_' + createHash('sha256').update(topic.name).digest('hex');
}

function getTopicGuide(guide, topic, published) {
    const stored = published?.[topicGuideKey(topic)];
    if (stored?.status === 'published') return stored;
    const summary = guide?.topics?.find(([name]) => name === topic.name)?.[1];
    const paragraphs = guide?.topicDetails?.find(([name]) => name === topic.name)?.[1];
    return summary || paragraphs?.length ? { summary, paragraphs } : undefined;
}

function wordCount(parts) {
    return (parts.join(' ').match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length;
}

function validText(value, limit) {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
}

function validReference(value) {
    try {
        return new URL(value).protocol === 'https:';
    } catch {
        return false;
    }
}

function validateGuide(input, status, topicNames) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new Error('Enter a JSON object for the subject guide.');
    }

    const guide = { status };
    for (const [key, limit] of Object.entries(textLimits)) {
        const value = input[key];
        if (value === undefined || value === '') continue;
        if (!validText(value, limit)) throw new Error(`Enter ${key} with up to ${limit} characters.`);
        guide[key] = value.trim();
    }
    for (const [key, max] of Object.entries(textLists)) {
        if (input[key] === undefined) continue;
        const limit = ['overview', 'facts', 'preparation'].includes(key) ? 3000 : 200;
        if (!Array.isArray(input[key]) || input[key].length > max || !input[key].every(value => validText(value, limit))) {
            throw new Error(`Enter ${key} as up to ${max} text entries of at most ${limit} characters each.`);
        }
        guide[key] = [...new Set(input[key].map(value => value.trim()))];
    }
    for (const [key, max] of Object.entries(pairLists)) {
        if (input[key] === undefined) continue;
        if (!Array.isArray(input[key]) || input[key].length > max || !input[key].every(pair =>
            Array.isArray(pair) && pair.length === 2 && validText(pair[0], 300) &&
            (validText(pair[1], 3000) || (status === 'draft' && key === 'topics' && pair[1] === '')))) {
            throw new Error(`Enter ${key} as up to ${max} pairs of labels and descriptions or URLs.`);
        }
        guide[key] = input[key].map(([label, value]) => [label.trim(), value.trim()]);
    }
    if (guide.topics) {
        const names = new Set(guide.topics.map(([name]) => name));
        if (names.size !== guide.topics.length || [...names].some(name => !topicNames.includes(name))) {
            throw new Error('Use each current topic name at most once in the topic summaries.');
        }
    }
    if (input.topicDetails !== undefined) {
        if (!Array.isArray(input.topicDetails) || input.topicDetails.length > 200 || !input.topicDetails.every(entry =>
            Array.isArray(entry) && entry.length === 2 && validText(entry[0], 300) &&
            Array.isArray(entry[1]) && entry[1].length > 0 && entry[1].length <= 12 &&
            entry[1].every(paragraph => validText(paragraph, 3000)))) {
            throw new Error('Enter topicDetails as pairs of exact topic names and arrays of study paragraphs.');
        }
        guide.topicDetails = input.topicDetails.map(([name, paragraphs]) => [name.trim(), paragraphs.map(text => text.trim())]);
        const names = new Set(guide.topicDetails.map(([name]) => name));
        if (names.size !== guide.topicDetails.length || [...names].some(name => !topicNames.includes(name))) {
            throw new Error('Use each current topic name at most once in topicDetails.');
        }
    }
    if (guide.sampleQuestionIds?.some(id => !/^[a-f\d]{24}$/i.test(id))) {
        throw new Error('Enter valid question IDs for sampleQuestionIds.');
    }
    if (guide.sampleQuestionReviews?.some(([id, digest]) =>
        !/^[a-f\d]{24}$/.test(id) || !/^[a-f\d]{64}$/.test(digest) || !guide.sampleQuestionIds?.includes(id))) {
        throw new Error('Sample reviews must match a sample question ID and a SHA-256 digest.');
    }
    if (guide.references?.some(([, url]) => !validReference(url))) {
        throw new Error('Use HTTPS URLs for content references.');
    }

    if (input.lastReviewed) {
        const date = new Date(input.lastReviewed);
        if (typeof input.lastReviewed !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.lastReviewed) ||
            Number.isNaN(+date) || date.toISOString().slice(0, 10) !== input.lastReviewed) {
            throw new Error('Enter the review date in YYYY-MM-DD format.');
        }
        guide.lastReviewed = input.lastReviewed;
    }
    if (status === 'published') {
        if (!guide.intro || wordCount(guide.overview || []) < 200 || !guide.lastReviewed) {
            throw new Error('Add an introduction, at least 200 words in the subject overview, and a review date before publishing.');
        }
    }
    return guide;
}

function validateTopicGuide(input, status) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Enter topic guide content.');
    const { summary, paragraphs = [], seoDescription, lastReviewed } = input;
    const guide = validateGuide({ seoDescription, lastReviewed }, 'draft', []);
    if (summary !== undefined && summary !== '') {
        if (!validText(summary, 1200)) throw new Error('Enter a topic summary of up to 1,200 characters.');
        guide.summary = summary.trim();
    }
    if (!Array.isArray(paragraphs) || paragraphs.length > 12 || !paragraphs.every(value => validText(value, 3000))) {
        throw new Error('Use up to 12 paragraphs of up to 3,000 characters each for the topic details.');
    }
    guide.paragraphs = paragraphs.map(text => text.trim());
    if (status === 'published' && (!guide.summary || !guide.paragraphs.length ||
        wordCount([guide.summary, ...guide.paragraphs]) < 200 || !guide.lastReviewed)) {
        throw new Error('Add a short summary, at least 200 words across the summary and details, and a review date before publishing.');
    }
    return { ...guide, status };
}

module.exports = { slugBase, getGuide, getTopicGuide, topicGuideKey, validateGuide, validateTopicGuide };
