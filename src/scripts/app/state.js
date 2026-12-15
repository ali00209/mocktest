import { QUIZZES_KEY, CATEGORIES_KEY, ATTEMPTS_KEY, TOMBSTONES_KEY } from './config.js';
import { readJSON, writeJSON } from './storage.js';
import { normalizeQuiz } from './models.js';

const deleted = readJSON(TOMBSTONES_KEY, {});

// Mutable app state shared by the route modules.
export const state = {
  quizzes: readJSON(QUIZZES_KEY, []).map(normalizeQuiz),
  categories: readJSON(CATEGORIES_KEY, []),
  search: '',
  categoryFilter: '',
  categoryPage: '', // id of the category whose quizzes are on screen
  categoryEdit: null, // id of the category being edited, or null
  attempts: readJSON(ATTEMPTS_KEY, []),
  draft: null,        // quiz being edited
  editing: null,      // { idx, q }: question currently in the editor form (idx -1 = new)
  importReport: null, // result of the last bulk import
  importText: '',
  session: null,      // active exam
  resultView: null,   // { attempt, index } while the result carousel is open
  editorStep: 1,      // 1 Quiz setup (title + settings), 2 Questions
  editorDlg: null,
  editorBody: null,
  catDlg: null,
  catBody: null,
  // Ids deleted on some device, with the time of deletion. They travel in the
  // backup file so a delete on one device is not undone by an older copy on
  // another. See sync.js.
  tombstones: {
    quizzes: deleted.quizzes || {},
    categories: deleted.categories || {},
    attempts: deleted.attempts || {},
  },
};

export const saveQuizzes = () => writeJSON(QUIZZES_KEY, state.quizzes);
export const getQuiz = (id) => state.quizzes.find((q) => q.id === id);
export const getCategory = (id) => state.categories.find((c) => c.id === id);

// Remember a deletion so a sync from another device cannot bring the record back.
export function recordDeletions(kind, ids) {
  const now = Date.now();
  for (const id of ids) state.tombstones[kind][id] = now;
  writeJSON(TOMBSTONES_KEY, state.tombstones);
}

export function recordDeletion(kind, id) {
  recordDeletions(kind, [id]);
}
