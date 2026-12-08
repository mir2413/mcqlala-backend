// Existing questions remain available for practice until they are reviewed.
const publicQuestions = { editorialStatus: { $nin: ['draft', 'exam'] }, examOnly: { $ne: true } };
const difficulties = ['easy', 'medium', 'hard', 'mixed'];
const counts = [10, 25, 50, 100];
const durations = [15, 30, 60, 90];
const penalties = [0, 0.25, 0.5, 1];

function testConfig(body) {
    const { topics, count, minutes, difficulty, mode, penalty } = body || {};
    if (!Array.isArray(topics) || topics.length < 1 || topics.length > 100 ||
        !counts.includes(count) || !durations.includes(minutes) ||
        !difficulties.includes(difficulty) || !['practice', 'exam'].includes(mode) ||
        !penalties.includes(penalty)) return null;

    const unique = new Map();
    for (const item of topics) {
        const { category, topic } = item || {};
        if (![category, topic].every(value => typeof value === 'string' && value.length > 0 && value.length <= 200)) {
            return null;
        }
        unique.set(JSON.stringify([category, topic]), { category, topic });
    }
    return { topics: [...unique.values()], count, minutes, difficulty, mode, penalty };
}

function eligibleQuestions(mode) {
    return {
        ...(mode === 'exam' ? { editorialStatus: 'exam' } : publicQuestions),
        'options.1': { $exists: true },
        'options.6': { $exists: false },
        correctAnswer: { $gte: 0 },
        $expr: {
            $lt: ['$correctAnswer', { $size: { $ifNull: ['$options', []] } }]
        }
    };
}

function inventoryPipeline(config) {
    const filter = eligibleQuestions(config.mode);
    if (config.topics) filter.$or = config.topics;
    if (config.difficulty && config.difficulty !== 'mixed') {
        filter.difficulty = config.difficulty === 'medium' ? { $in: ['medium', null] } : config.difficulty;
    }
    return [
        { $match: filter },
        { $sort: { _id: 1 } },
        { $group: {
            _id: { $toLower: { $trim: { input: '$question' } } },
            question: { $first: '$$ROOT' }
        } },
        { $replaceRoot: { newRoot: '$question' } }
    ];
}

function balancedQuestions(questions, count) {
    const groups = new Map();
    for (const question of questions) {
        const key = JSON.stringify([question.category, question.topic]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(question);
    }
    const pools = [...groups.values()];
    const selected = [];
    for (let round = 0; selected.length < Math.min(count, questions.length); round++) {
        for (const pool of pools) {
            if (pool[round]) selected.push(pool[round]);
            if (selected.length === count) break;
        }
    }
    return selected;
}

function summarize(attempt) {
    let correct = 0;
    let incorrect = 0;
    let unattempted = 0;
    const topics = new Map();
    attempt.questions.forEach((question, index) => {
        const choice = attempt.answers[index].choice;
        const key = JSON.stringify([question.category, question.topic]);
        if (!topics.has(key)) {
            topics.set(key, { category: question.category, topic: question.topic, correct: 0, total: 0 });
        }
        const topic = topics.get(key);
        topic.total++;
        if (choice === question.correctAnswer) {
            correct++;
            topic.correct++;
        } else if (choice >= 0) {
            incorrect++;
        } else {
            unattempted++;
        }
    });
    return {
        correct, incorrect, unattempted,
        score: correct - incorrect * attempt.config.penalty,
        accuracy: correct + incorrect ? Math.round(100 * correct / (correct + incorrect)) : 0,
        topics: [...topics.values()]
    };
}

function attemptView(attempt) {
    const submitted = Boolean(attempt.submittedAt);
    return {
        id: String(attempt._id),
        guest: Boolean(attempt.guestHash),
        serverNow: new Date(),
        config: attempt.config,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        submittedAt: attempt.submittedAt,
        answers: attempt.answers,
        questions: attempt.questions.map((question, index) => {
            const { question: text, category, topic, options, correctAnswer, explanation } = question;
            const canReview = submitted || (attempt.config.mode === 'practice' && attempt.answers[index].choice >= 0);
            return { question: text, category, topic, options, ...(canReview ? { correctAnswer, explanation } : {}) };
        }),
        ...(submitted ? { result: summarize(attempt) } : {})
    };
}

module.exports = { publicQuestions, testConfig, eligibleQuestions, inventoryPipeline, balancedQuestions, summarize, attemptView };
