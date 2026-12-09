const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true, maxlength: 50 },
    email: { type: String, required: true, unique: true, maxlength: 254 },
    password: { type: String, required: true },
    isAdmin: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    resetToken: { type: String, select: false },
    resetTokenExpiry: { type: Number, select: false },
    sessionVersion: { type: Number, default: 0, select: false }
});

const subjectSchema = new mongoose.Schema({
    name: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 1000 },
    topics: [{ _id: mongoose.Schema.Types.ObjectId, name: { type: String, maxlength: 200 } }],
    guideDraft: { type: mongoose.Schema.Types.Mixed, select: false },
    guidePublished: { type: mongoose.Schema.Types.Mixed, select: false },
    topicGuideDrafts: { type: mongoose.Schema.Types.Mixed, select: false },
    topicGuidesPublished: { type: mongoose.Schema.Types.Mixed, select: false }
});

const mcqSchema = new mongoose.Schema({
    category: { type: String, required: true, maxlength: 200 },
    topic: { type: String, required: true, maxlength: 200 },
    question: { type: String, required: true, maxlength: 2000 },
    options: [{ type: String, maxlength: 500 }],
    correctAnswer: { type: Number, required: true, min: 0, max: 5 },
    explanation: { type: String, maxlength: 2000 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    editorialStatus: { type: String, enum: ['draft', 'published', 'exam'] },
    examOnly: Boolean,
    editorialKey: String,
    source: { type: String, maxlength: 1000 },
    reviewedBy: mongoose.Schema.Types.ObjectId,
    reviewedAt: Date,
    createdAt: { type: Date, default: Date.now }
}, { optimisticConcurrency: true });

const attemptSchema = new mongoose.Schema({
    userId: mongoose.Schema.Types.ObjectId,
    guestHash: String,
    config: { type: mongoose.Schema.Types.Mixed, required: true },
    questions: [{
        _id: false,
        questionId: mongoose.Schema.Types.ObjectId,
        version: Number,
        category: String,
        topic: String,
        question: String,
        options: [String],
        correctAnswer: Number,
        explanation: String
    }],
    answers: [{
        _id: false,
        choice: Number,
        review: Boolean,
        revision: Number
    }],
    startedAt: Date,
    expiresAt: Date,
    submittedAt: { type: Date, default: null },
    removeAt: Date
});
attemptSchema.index({ userId: 1, startedAt: -1 });
attemptSchema.index({ removeAt: 1 }, { expireAfterSeconds: 0 });

const scoreSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    username: { type: String, required: true },
    topic: { type: String, required: true, maxlength: 200 },
    category: { type: String, maxlength: 200 },
    score: { type: Number, required: true, min: 0 },
    totalQuestions: { type: Number, required: true, min: 0 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    answers: [Number],
    timeTaken: Number,
    examMode: { type: String, default: 'none', maxlength: 50 },
    practiceKey: String,
    createdAt: { type: Date, default: Date.now }
});

const navItemSchema = new mongoose.Schema({
    name: { type: String, required: true, maxlength: 100 },
    path: { type: String, required: true, maxlength: 200 },
    icon: { type: String, maxlength: 100 },
    order: { type: Number, default: 0 }
});

const messageSchema = new mongoose.Schema({
    name: { type: String, required: true, maxlength: 100 },
    email: { type: String, required: true, maxlength: 254 },
    message: { type: String, required: true, maxlength: 5000 },
    date: { type: Date, default: Date.now },
    read: { type: Boolean, default: false }
});

const settingSchema = new mongoose.Schema({
    title: { type: String, required: true, maxlength: 200 },
    footer: { type: String, maxlength: 500 },
    primaryLabel: { type: String, maxlength: 48 },
    primaryPath: { type: String, maxlength: 200 },
    secondaryLabel: { type: String, maxlength: 48 },
    secondaryPath: { type: String, maxlength: 200 }
});

const pdfSchema = new mongoose.Schema({
    name: String,
    filename: String,
    contentType: String,
    size: Number,
    data: { type: Buffer, select: false },
    uploadedAt: { type: Date, default: Date.now }
});

const visitorSchema = new mongoose.Schema({
    ip: String,
    userAgent: String,
    page: String,
    visitedAt: { type: Date, default: Date.now }
});

const badgeSchema = new mongoose.Schema({
    userId: { type: String, required: true },
    badges: [String],
    earnedAt: { type: Date, default: Date.now }
});

scoreSchema.index({ userId: 1, createdAt: -1 });
scoreSchema.index({ practiceKey: 1 }, { unique: true, sparse: true });
scoreSchema.index({ topic: 1, percentage: -1 });
mcqSchema.index({ category: 1, topic: 1 });
mcqSchema.index({ editorialKey: 1 }, { unique: true, sparse: true });
visitorSchema.index({ visitedAt: -1 });
badgeSchema.index({ userId: 1 });

const User = mongoose.models.User || mongoose.model('User', userSchema);
const Subject = mongoose.models.Subject || mongoose.model('Subject', subjectSchema);
const MCQ = mongoose.models.MCQ || mongoose.model('MCQ', mcqSchema);
const Attempt = mongoose.models.Attempt || mongoose.model('Attempt', attemptSchema);
const Score = mongoose.models.Score || mongoose.model('Score', scoreSchema);
const NavItem = mongoose.models.NavItem || mongoose.model('NavItem', navItemSchema);
const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);
const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);
const PDF = mongoose.models.PDF || mongoose.model('PDF', pdfSchema);
const Visitor = mongoose.models.Visitor || mongoose.model('Visitor', visitorSchema);
const Badge = mongoose.models.Badge || mongoose.model('Badge', badgeSchema);

module.exports = { User, Subject, MCQ, Attempt, Score, NavItem, Message, Setting, PDF, Visitor, Badge };
