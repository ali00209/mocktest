// Shared constants and helpers.

export const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/'); // always ends with "/", e.g. "/mocktest/"
export const QUIZZES_KEY = 'mocktest.quizzes.v1';
export const ATTEMPTS_KEY = 'mocktest.attempts.v1';
export const CATEGORIES_KEY = 'mocktest.categories.v1';
export const SESSION_KEY = 'mocktest.session.v1';
export const TOMBSTONES_KEY = 'mocktest.deleted.v1';

export const CODE_RE = /^[A-Z0-9]{2,10}$/;

export const TYPE_LABELS = {
  single: 'Single choice',
  multiple: 'Multiple choice',
  truefalse: 'True / False',
  short: 'Short answer',
  fill: 'Fill in the blanks',
  matching: 'Matching',
  ordering: 'Ordering',
  essay: 'Essay / Long answer',
};

export const TYPE_GUIDE = {
  single: 'One option per line. In "Correct option number", enter the number of the right option, e.g. 2.',
  multiple: 'One option per line. In "Correct option numbers", list every right option separated by commas, e.g. 1, 3.',
  truefalse: 'Choose whether the statement is true or false.',
  short: 'Enter each accepted answer on its own line. Matching ignores capitalisation and extra spaces.',
  fill: 'Mark each gap with ___ in the question. Enter one answer per gap, separated by |, in gap order.',
  matching: 'One pair per line as "Left | Right". Students match each left item to its right item.',
  ordering: 'Enter the items in their correct order, one per line. Students see them shuffled.',
  essay: 'Students write a long answer. Essays are not auto-marked, so add optional marking notes.',
};

export const TYPE_ALIASES = {
  single: 'single', mcq: 'single',
  multiple: 'multiple', multi: 'multiple',
  tf: 'truefalse', truefalse: 'truefalse', 'true/false': 'truefalse',
  short: 'short',
  fill: 'fill', blanks: 'fill',
  matching: 'matching', match: 'matching',
  ordering: 'ordering', order: 'ordering',
  essay: 'essay', long: 'essay',
};

// Each screen is a real path (take/, edit/, ...). Ids go in the query string.
export const navigate = (path) => location.assign(BASE + path);
