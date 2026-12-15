// Shared seed data and helpers for the e2e suite.
export const CATEGORIES = [
  { id: 'c1', name: 'Biology', code: 'BIO1' },
  { id: 'c2', name: 'Mathematics', code: 'MATH1' },
];

export const QUIZ = {
  id: 'q1',
  title: 'Cell biology mock 1',
  categoryId: 'c1',
  description: 'Covers cells and energy.',
  status: 'published',
  updatedAt: '2026-12-10T09:00:00.000Z',
  settings: {
    enabledTypes: ['single', 'multiple', 'truefalse'],
    timeLimitMin: 30,
    passMark: 60,
    shuffleQuestions: false,
    shuffleOptions: false,
    feedbackMode: 'end',
    showExplanations: true,
  },
  questions: [
    { id: 'a1', type: 'single', prompt: 'Which organelle produces most of the ATP?', options: ['Nucleus', 'Mitochondrion', 'Ribosome'], answer: [1], explanation: '' },
    { id: 'a2', type: 'multiple', prompt: 'Select the prime numbers.', options: ['2', '3', '4', '9'], answer: [0, 1], explanation: '' },
    { id: 'a3', type: 'truefalse', prompt: 'The Earth is flat.', answer: false, explanation: '' },
  ],
};

export const BASE_PATH = '/mocktest/';

/** Seed localStorage before the app script runs. Call before the first navigation to the app. */
export async function seed(page, { quizzes = [QUIZ], categories = CATEGORIES, feedbackMode } = {}) {
  const quizList = feedbackMode
    ? quizzes.map((q) => ({ ...q, settings: { ...q.settings, feedbackMode } }))
    : quizzes;
  await page.addInitScript(
    ({ quizzes, categories }) => {
      if (sessionStorage.getItem('__seeded')) return;
      localStorage.setItem('mocktest.quizzes.v1', JSON.stringify(quizzes));
      localStorage.setItem('mocktest.categories.v1', JSON.stringify(categories));
      localStorage.removeItem('mocktest.attempts.v1');
      sessionStorage.setItem('__seeded', '1');
    },
    { quizzes: quizList, categories },
  );
}

/** Open the first category (c1) and wait for its quiz list to render. */
export async function gotoDashboard(page) {
  await page.goto('category/?id=c1');
  await page.waitForSelector('#quiz-list', { state: 'attached' });
}
