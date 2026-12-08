const notices = ['Official JKSSB notices', 'https://www.jkssb.nic.in/WhatsNew.html', 'Check recruitment updates and corrections.'];
const advertisements = ['Official JKSSB advertisements', 'https://www.jkssb.nic.in/Advertisement.html', 'Find the advertisement for your post.'];
const syllabus = ['Official JKSSB syllabus archive', 'https://www.jkssb.nic.in/Syllabus.html', 'Look up the syllabus by post or notification number.'];
const previousPapers = ['Official JKSSB previous question papers', 'https://www.jkssb.nic.in/QP.html', 'Browse the board’s question papers by post and year.'];
const customTest = ['Build a free custom test', '/practice/custom-test', 'Choose your subjects, topics, difficulty and time limit.'];
const practiceSubjects = ['Browse practice subjects', '/subjects', 'Find topic-based MCQs in the question bank.'];

module.exports = {
    '/exams': {
        title: 'Competitive Exams',
        description: 'Find official recruitment notices and preparation resources for Jammu and Kashmir examinations.',
        groups: [
            {
                title: 'Exam boards',
                cards: [
                    ['JKSSB', '/exams/jkssb', 'Jammu and Kashmir Services Selection Board'],
                    ['JKPSC', '/exams/jkpsc', 'Jammu and Kashmir Public Service Commission']
                ]
            },
            {
                title: 'Practice resources',
                cards: [
                    ['Previous-year papers', '/previous-year-papers', 'Find question papers published by the recruiting board.'],
                    customTest
                ]
            }
        ]
    },
    '/exams/jkssb': {
        title: 'JKSSB Exam Preparation',
        description: 'Start with the advertisement for your post. Use its notification number to find the matching syllabus, exam notices and results.',
        paragraphs: ['Compare any past paper with the syllabus for your own recruitment cycle before using it as a timed mock. Choose matching topics from the question bank to create a practice test.'],
        groups: [
            {
                title: 'Exam guides',
                cards: [
                    ['Patwari', '/exams/jkssb/patwari', 'Recruitment records, syllabus notices and practice.'],
                    ['Accounts Assistant (Finance)', '/exams/jkssb/faa', 'Exam notices and syllabus records for Accounts Assistant.']
                ]
            },
            {
                title: 'Official JKSSB resources',
                cards: [advertisements, notices, syllabus, ['Official results archive', 'https://www.jkssb.nic.in/Results.html', 'Find results for your post.']]
            },
            {
                title: 'Practice resources',
                cards: [['JKSSB previous-year papers', '/previous-year-papers/jkssb', 'Find past papers by post and year.'], customTest]
            }
        ]
    },
    '/exams/jkpsc': {
        title: 'JKPSC Exam Preparation',
        description: 'Find JKPSC recruitment notices and organize your MCQ practice around the subjects listed in your exam notification.',
        paragraphs: ['Use the commission’s notice board to track the relevant advertisement and any corrections. Make a topic checklist from the official syllabus before selecting topics in the MCQLala builder.'],
        groups: [
            { title: 'Official JKPSC resources', cards: [['Official JKPSC notice board', 'https://jkpsc.nic.in/', 'Find recruitment notices and updates from the commission.']] },
            { title: 'Practice resources', cards: [practiceSubjects, customTest] }
        ]
    },
    '/exams/jkssb/patwari': {
        title: 'JKSSB Patwari',
        description: 'Find official Patwari recruitment records, syllabus notices and preparation resources.',
        paragraphs: [
            'The Patwari recruitment under Advertisement 02 of 2021 required graduation and knowledge of Urdu. That cycle included a descriptive Urdu qualifying paper on 31 March 2024 and an OMR written test on 1 September 2024.',
            'For a new recruitment cycle, confirm the qualification, marks, duration, marking rules and selection process in the matching official notification. Practise any descriptive language component separately from timed MCQs.'
        ],
        groups: [
            {
                title: 'Official Patwari resources',
                cards: [
                    ['Official record for Advertisement 02 of 2021, March 2025', 'https://jkssb.nic.in/Pdf/Final_Selection_list_Patwari_11032025.pdf#page=2', 'Read the board’s record of that recruitment cycle.'],
                    advertisements, syllabus
                ]
            },
            { title: 'Practice resources', cards: [customTest] }
        ]
    },
    '/exams/jkssb/faa': {
        title: 'JKSSB Accounts Assistant (Finance)',
        description: 'Find official Accounts Assistant (Finance) recruitment and syllabus records.',
        paragraphs: [
            'The Accounts Assistant recruitment under Advertisement 10 of 2025 (Item 271) used an OMR written examination held on 15 November 2026. The board’s syllabus archive lists the syllabus for that advertisement.',
            'For a new recruitment cycle, locate the correct advertisement and syllabus by item number. Confirm the paper duration and marking rules before configuring a timed practice test.'
        ],
        groups: [
            {
                title: 'Official Accounts Assistant resources',
                cards: [
                    ['Official examination notice for 15 November 2026', 'https://www.jkssb.nic.in/Pdf/Admit_Card_Notice_15112026.pdf', 'See the examination notice for Item 271.'],
                    syllabus, advertisements
                ]
            },
            { title: 'Practice resources', cards: [customTest] }
        ]
    },
    '/previous-year-papers': {
        title: 'Previous-Year Question Papers',
        description: 'Find examination papers published by the recruiting board and check the original source before practising.',
        paragraphs: ['Identify the post and year before opening a paper. Match the paper to the relevant syllabus and check whether the recruiting board published a final answer key.'],
        groups: [
            { title: 'Paper archives', cards: [['JKSSB question paper archive', '/previous-year-papers/jkssb', 'Find previous papers by post and year.']] },
            { title: 'Practice resources', cards: [['Study materials', '/pdfs.html', 'Open the MCQLala study material library.'], customTest] }
        ]
    },
    '/previous-year-papers/jkssb': {
        title: 'JKSSB Previous-Year Question Papers',
        description: 'Use the JKSSB archive to find papers by post and year, including Junior Assistant, engineering and police recruitment papers.',
        paragraphs: ['For timed practice, use the instructions and time limit for the paper you select. Afterwards, verify answers against the board’s final answer key when one is available.'],
        groups: [
            { title: 'Official JKSSB resources', cards: [previousPapers, syllabus, notices] },
            { title: 'Practice resources', cards: [['JKSSB exam guide', '/exams/jkssb', 'Find exam guides and recruitment resources in one place.'], customTest] }
        ]
    },
    '/test-series': {
        title: 'Tests and Practice',
        description: 'Create a timed test from topics in the question bank or practice a topic at your own pace.',
        groups: [
            { title: 'Practice on MCQLala', cards: [customTest, ['Topic MCQs', '/subjects', 'Find questions and explanations by subject.']] },
            { title: 'Past papers', cards: [['Official previous-year papers', '/previous-year-papers', 'Find question papers published by the recruiting board.']] }
        ]
    }
};
