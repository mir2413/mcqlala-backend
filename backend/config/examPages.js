const notices = ['Official JKSSB notices', 'https://www.jkssb.nic.in/WhatsNew.html'];
const advertisements = ['Official JKSSB advertisements', 'https://www.jkssb.nic.in/Advertisement.html'];
const syllabus = ['Official JKSSB syllabus archive', 'https://www.jkssb.nic.in/Syllabus.html'];
const previousPapers = ['Official JKSSB previous question papers', 'https://www.jkssb.nic.in/QP.html'];
const customTest = ['Build a free custom test', '/practice/custom-test'];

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
                    [...customTest, 'Choose your subjects, topics, difficulty and time limit.']
                ]
            }
        ]
    },
    '/exams/jkssb': {
        title: 'JKSSB Exam Preparation',
        description: 'Start with the advertisement for your post. Use its notification number to find the matching syllabus, exam notices and results.',
        paragraphs: ['Compare any past paper with the syllabus for your own recruitment cycle before using it as a timed mock. Choose matching topics from the question bank to create a practice test.'],
        links: [
            advertisements, notices, syllabus, ['Official results archive', 'https://www.jkssb.nic.in/Results.html'],
            ['Patwari', '/exams/jkssb/patwari'], ['Accounts Assistant (Finance)', '/exams/jkssb/faa'],
            ['JKSSB previous-year papers', '/previous-year-papers/jkssb'], customTest
        ]
    },
    '/exams/jkpsc': {
        title: 'JKPSC Exam Preparation',
        description: 'Find JKPSC recruitment notices and organize your MCQ practice around the subjects listed in your exam notification.',
        paragraphs: ['Use the commission’s notice board to track the relevant advertisement and any corrections. Make a topic checklist from the official syllabus before selecting topics in the MCQLala builder.'],
        links: [['Official JKPSC notice board', 'https://jkpsc.nic.in/'], ['Browse practice subjects', '/subjects'], customTest]
    },
    '/exams/jkssb/patwari': {
        title: 'JKSSB Patwari',
        description: 'Find official Patwari recruitment records, syllabus notices and preparation resources.',
        paragraphs: [
            'The Patwari recruitment under Advertisement 02 of 2021 required graduation and knowledge of Urdu. That cycle included a descriptive Urdu qualifying paper on 31 March 2024 and an OMR written test on 1 September 2024.',
            'For a new recruitment cycle, confirm the qualification, marks, duration, marking rules and selection process in the matching official notification. Practise any descriptive language component separately from timed MCQs.'
        ],
        links: [
            ['Official record for Advertisement 02 of 2021, March 2025', 'https://jkssb.nic.in/Pdf/Final_Selection_list_Patwari_11032025.pdf#page=2'],
            advertisements, syllabus, customTest
        ]
    },
    '/exams/jkssb/faa': {
        title: 'JKSSB Accounts Assistant (Finance)',
        description: 'Find official Accounts Assistant (Finance) recruitment and syllabus records.',
        paragraphs: [
            'The Accounts Assistant recruitment under Advertisement 10 of 2025 (Item 271) used an OMR written examination held on 15 November 2026. The board’s syllabus archive lists the syllabus for that advertisement.',
            'For a new recruitment cycle, locate the correct advertisement and syllabus by item number. Confirm the paper duration and marking rules before configuring a timed practice test.'
        ],
        links: [
            ['Official examination notice for 15 November 2026', 'https://www.jkssb.nic.in/Pdf/Admit_Card_Notice_15112026.pdf'],
            syllabus, advertisements, customTest
        ]
    },
    '/previous-year-papers': {
        title: 'Previous-Year Question Papers',
        description: 'Find examination papers published by the recruiting board and check the original source before practising.',
        paragraphs: ['Identify the post and year before opening a paper. Match the paper to the relevant syllabus and check whether the recruiting board published a final answer key.'],
        links: [['JKSSB question paper archive', '/previous-year-papers/jkssb'], ['Study materials', '/pdfs.html'], customTest]
    },
    '/previous-year-papers/jkssb': {
        title: 'JKSSB Previous-Year Question Papers',
        description: 'Use the JKSSB archive to find papers by post and year, including Junior Assistant, engineering and police recruitment papers.',
        paragraphs: ['For timed practice, use the instructions and time limit for the paper you select. Afterwards, verify answers against the board’s final answer key when one is available.'],
        links: [previousPapers, syllabus, notices, ['JKSSB exam guide', '/exams/jkssb'], customTest]
    },
    '/test-series': {
        title: 'Tests and Practice',
        description: 'Create a timed test from topics in the question bank or practice a topic at your own pace.',
        links: [customTest, ['Topic MCQs', '/subjects'], ['Official previous-year papers', '/previous-year-papers']]
    }
};
