const mongoose = require('mongoose');
const { Subject, MCQ } = require('../models');

let isDbConnected = false;

function unescapeEntity(name) {
    if (!name || typeof name !== 'string') {
        return '';
    }
    return name
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&#39;/g, "'");
}

async function fixLegacyEntityEncoding() {
    try {
        const subjects = await Subject.find({});
        let fixedSubjects = 0;
        for (const subject of subjects) {
            let changed = false;
            subject.topics = subject.topics.map(t => {
                if (typeof t === 'object' && t.name) {
                    const decoded = unescapeEntity(t.name);
                    if (decoded !== t.name) {
                        changed = true; t.name = decoded;
                    }
                }
                return t;
            });
            if (changed) {
                await subject.save(); fixedSubjects++;
            }
        }
        if (fixedSubjects > 0) {
            console.log(`[MIGRATION] Fixed ${fixedSubjects} subject(s) with encoded entity characters`);
        }

        const mcqs = await MCQ.find({
            $or: [
                { question: /&amp;|&lt;|&gt;|&quot;|&#x27;|&#39;/ },
                { category: /&amp;|&lt;|&gt;|&quot;|&#x27;|&#39;/ },
                { topic: /&amp;|&lt;|&gt;|&quot;|&#x27;|&#39;/ },
                { explanation: /&amp;|&lt;|&gt;|&quot;|&#x27;|&#39;/ }
            ]
        });
        let fixedMCQs = 0;
        for (const mcq of mcqs) {
            let changed = false;
            if (mcq.question) {
                const d = unescapeEntity(mcq.question); if (d !== mcq.question) {
                    mcq.question = d; changed = true;
                }
            }
            if (mcq.category) {
                const d = unescapeEntity(mcq.category); if (d !== mcq.category) {
                    mcq.category = d; changed = true;
                }
            }
            if (mcq.topic) {
                const d = unescapeEntity(mcq.topic); if (d !== mcq.topic) {
                    mcq.topic = d; changed = true;
                }
            }
            if (mcq.explanation) {
                const d = unescapeEntity(mcq.explanation); if (d !== mcq.explanation) {
                    mcq.explanation = d; changed = true;
                }
            }
            if (changed) {
                await mcq.save(); fixedMCQs++;
            }
        }
        if (fixedMCQs > 0) {
            console.log(`[MIGRATION] Fixed ${fixedMCQs} MCQ(s) with encoded entity characters`);
        }
    } catch (err) {
        console.warn('[MIGRATION] Legacy data fix could not finish.');
    }
}

function connectionFailure(err) {
    if (err.name === 'MongoParseError') return 'Invalid MongoDB connection string format.';
    if (err.code === 18 || /bad auth|authentication failed/i.test(err.message)) {
        return 'MongoDB rejected the database username or password.';
    }
    if (err.code === 13) return 'MongoDB user lacks a required database permission.';
    if (err.name === 'MongooseServerSelectionError' || err.name === 'MongoServerSelectionError') {
        return 'MongoDB server could not be reached. Check the Atlas network access list and hostname.';
    }
    return 'Connection or initialization failed.';
}

async function connectDB() {
    const MONGODB_URI = process.env.MONGODB_URI;
    if (!MONGODB_URI) {
        console.log('⚠️  Running without MongoDB - data will not persist!');
        return;
    }
    try {
        await mongoose.connect(MONGODB_URI);
        console.log('✅ MongoDB connected successfully!');

        const subjectCount = await Subject.countDocuments();
        if (subjectCount === 0) {
            await Subject.create({
                name: 'General Knowledge',
                description: 'Basic GK',
                topics: [{ name: 'History' }, { name: 'Geography' }]
            });
        }

        await fixLegacyEntityEncoding();
        isDbConnected = true;
    } catch (err) {
        console.error('[DATABASE]', connectionFailure(err));
    }
}

function getDbStatus() {
    return isDbConnected;
}

module.exports = { connectDB, getDbStatus, fixLegacyEntityEncoding };
