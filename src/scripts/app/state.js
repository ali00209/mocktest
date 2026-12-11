import { QUIZZES_KEY, CATEGORIES_KEY, ATTEMPTS_KEY } from './config.js';
import { readJSON, writeJSON } from './storage.js';
import { normalizeQuiz } from './models.js';

// Mutable app state shared by the route modules.
export const state = {
  quizzes: readJSON(QUIZZES_KEY, []).map(normalizeQuiz),
  categories: readJSON(CATEGORIES_KEY, []),
  search: '',
  categoryFilter: '',
  categoryEdit: null, // id of the category being edited, or null
  attempts: readJSON(ATTEMPTS_KEY, []),
  draft: null,        // quiz being edited
  editing: null,      // { idx, q }: question currently in the editor form (idx -1 = new)
  importReport: null, // result of the last bulk import
  importText: '',
  session: null,      // active exam
  resultView: null,   // { attempt, index } while the result carousel is open
  editorStep: 1,      // 1 Details, 2 Settings, 3 Questions
  editorDlg: null,
  editorBody: null,
  catDlg: null,
  catBody: null,
};

export const saveQuizzes = () => writeJSON(QUIZZES_KEY, state.quizzes);
export const getQuiz = (id) => state.quizzes.find((q) => q.id === id);
export const getCategory = (id) => state.categories.find((c) => c.id === id);
