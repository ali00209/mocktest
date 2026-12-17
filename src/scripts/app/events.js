import { ATTEMPTS_KEY, BASE, navigate } from './config.js';
import { toast, copyText } from './dom.js';
import { state, getQuiz, getCategory, saveQuizzes, recordDeletion, recordDeletions } from './state.js';
import { writeJSON } from './storage.js';
import { askConfirm } from './dialogs.js';
import { openCategoryDialog, saveCategoryForm, deleteCategory, renderCategories, pickCategoryOption } from './categories.js';
import { openEditor, renderEditor, saveDraft, doImport, handleEditorChange } from './editor.js';
import { renderDashboard, renderQuizList, importQuizFile, downloadJSON, slugify } from './dashboard.js';
import { renderTake, go, currentQuestion, renderQuestion, updatePalette, handleTakeInput, submitTest, revealAnswer } from './take.js';
import { saveSession, clearSession } from './session.js';
import { moveResult, moveResultIncorrect, jumpToResultQuestion } from './results.js';
import { renderHistory } from './history.js';
import { renderSettings } from './settings.js';
import { blankQuestion, readQuestionForm, validateQuestion } from './models.js';
import { clone, uid } from './utils.js';
import { route } from './router.js';
import { chooseSyncFile, downloadBackup, restoreBackupFile, syncNow } from './sync.js';



export function initEvents() {
  // Close any open quiz-card "More" menu on an outside click, a menu-item click, or Escape.
  document.addEventListener('click', (e) => {
    document.querySelectorAll('details.more[open]').forEach((d) => {
      if (!d.contains(e.target) || e.target.closest('.more-list [data-action]')) d.open = false;
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.querySelectorAll('details.more[open]').forEach((d) => { d.open = false; });
  });
  document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const id = el.dataset.id;
  const idx = Number(el.dataset.idx);

  switch (action) {
    // categories
    case 'cat-new': return openCategoryDialog(null);
    case 'cat-edit': return openCategoryDialog(id);
    case 'cat-cancel': return state.catDlg.close();
    case 'new-quiz': return openEditor(null, state.categoryPage);
    case 'edit-quiz': return openEditor(id);
    case 'close-editor': return state.editorDlg.close();
    case 'step': state.editorStep = Number(el.dataset.step); return renderEditor();
    case 'step-next': state.editorStep = Math.min(2, state.editorStep + 1); return renderEditor();
    case 'step-prev': state.editorStep = Math.max(1, state.editorStep - 1); return renderEditor();
    case 'cat-delete': return deleteCategory(id);
    case 'cat-icon':
    case 'cat-color': return pickCategoryOption(el);

    // editor
    case 'save': return saveDraft(false);
    case 'publish': return saveDraft(true);
    case 'unpublish':
      if (!(await askConfirm({ title: 'Unpublish quiz', message: 'Students will no longer be able to take it until you publish it again.', confirmLabel: 'Unpublish', danger: true }))) return;
      state.draft.status = 'draft';
      return saveDraft(false);
    case 'add-q':
      state.editing = { idx: -1, q: blankQuestion(state.draft.settings.enabledTypes[0]) };
      return renderEditor();
    case 'edit-q':
      state.editing = { idx, q: clone(state.draft.questions[idx]) };
      return renderEditor();
    case 'cancel-q':
      state.editing = null;
      return renderEditor();
    case 'del-q':
      if (!(await askConfirm({ title: 'Delete question', message: 'This question will be removed from the quiz.', confirmLabel: 'Delete', danger: true }))) return;
      state.draft.questions.splice(idx, 1);
      if (state.editing && state.editing.idx === idx) state.editing = null;
      else if (state.editing && state.editing.idx > idx) state.editing.idx--;
      return renderEditor();
    case 'del-all-q':
      if (!state.draft?.questions.length) return;
      if (!(await askConfirm({
        title: 'Delete all questions',
        message: `All ${state.draft.questions.length} question(s) will be removed from this quiz.`,
        confirmLabel: 'Delete all',
        danger: true,
      }))) return;
      state.draft.questions = [];
      state.editing = null;
      return renderEditor();
    case 'move-q': {
      const to = idx + Number(el.dataset.dir);
      if (to < 0 || to >= state.draft.questions.length) return;
      [state.draft.questions[idx], state.draft.questions[to]] = [state.draft.questions[to], state.draft.questions[idx]];
      return renderEditor();
    }
    case 'import': return doImport();
    case 'copy': return copyText(el.dataset.target);

    // dashboard
    case 'duplicate': {
      const src = getQuiz(id);
      if (!src) return;
      const copy = clone(src);
      copy.id = uid();
      copy.title = `${src.title || 'Untitled quiz'} (copy)`;
      copy.status = 'draft';
      copy.updatedAt = new Date().toISOString();
      copy.questions.forEach((q) => { q.id = uid(); });
      state.quizzes.push(copy);
      if (saveQuizzes()) toast('Quiz duplicated as a draft.');
      return renderDashboard();
    }
    case 'export': {
      const q = getQuiz(id);
      if (!q) return;
      downloadJSON(`${slugify(q.title)}.json`, { format: 'mocktest-quiz', version: 1, quiz: q });
      return;
    }
    case 'backup-download': return downloadBackup();
    case 'sync-choose': await chooseSyncFile(); return renderSettings();
    case 'sync-now': await syncNow(); return renderSettings();
    case 'delete': {
      const q = getQuiz(id);
      if (!q) return;
      if (!(await askConfirm({ title: 'Delete quiz', message: `"${q.title || 'Untitled quiz'}" and its results will be removed. This cannot be undone.`, confirmLabel: 'Delete', danger: true }))) return;
      state.quizzes = state.quizzes.filter((x) => x.id !== id);
      recordDeletion('quizzes', id);
      saveQuizzes();
      return renderDashboard();
    }

    // history
    case 'clear-history':
      if (!(await askConfirm({ title: 'Clear history', message: 'All test results will be deleted. This cannot be undone.', confirmLabel: 'Clear history', danger: true }))) return;
      recordDeletions('attempts', state.attempts.map((a) => a.id));
      state.attempts = [];
      writeJSON(ATTEMPTS_KEY, state.attempts);
      return renderHistory();

    // taking a test
    case 'prev': if (state.session) go(state.session.index - 1); return;
    case 'next': if (state.session) go(state.session.index + 1); return;
    case 'goto': if (state.session) go(Number(el.dataset.pos)); return;
    case 'quit': {
      if (!state.session) return;
      if (!(await askConfirm({ title: 'Quit test', message: 'Your answers will be discarded. This attempt cannot be resumed.', confirmLabel: 'Quit', danger: true }))) return;
      const categoryId = state.session.quiz.categoryId;
      clearSession();
      state.session = null; // clear first so the unsaved-changes warning does not fire
      return navigate(categoryId && getCategory(categoryId) ? `category/?id=${categoryId}` : '');
    }
    case 'restart': {
      if (!state.session) return;
      if (!(await askConfirm({ title: 'Start over', message: 'Your current answers will be lost and the timer restarts.', confirmLabel: 'Start over', danger: true }))) return;
      const qid = state.session.quiz.id;
      clearSession();
      state.session = null;
      return renderTake(qid);
    }
    // result page carousel
    case 'result-prev': moveResult(-1); return;
    case 'result-next': moveResult(1); return;
    case 'result-incorrect-prev': moveResultIncorrect(-1); return;
    case 'result-incorrect-next': moveResultIncorrect(1); return;

    case 'mark': {
      if (!state.session) return;
      const q = currentQuestion();
      state.session.marked[q.id] = !state.session.marked[q.id];
      saveSession();
      renderQuestion();
      updatePalette();
      return;
    }
    case 'move-item': {
      if (!state.session) return;
      const q = currentQuestion();
      const cur = [...(state.session.answers[q.id] ?? state.session.display[q.id])];
      const pos = Number(el.dataset.pos);
      const to = pos + Number(el.dataset.dir);
      if (to < 0 || to >= cur.length) return;
      state.session.placed = state.session.placed || {};
      state.session.placed[q.id] = [...new Set([...(state.session.placed[q.id] || []), cur[pos], cur[to]])];
      [cur[pos], cur[to]] = [cur[to], cur[pos]];
      state.session.answers[q.id] = cur;
      saveSession();
      if (q.type === 'ordering' && state.session.placed[q.id].length === q.items.length && revealAnswer(q)) {
        renderQuestion();
        updatePalette();
        document.querySelector('#qcard [role=status]')?.focus();
        return;
      }
      renderQuestion();
      updatePalette();
      return;
    }
    case 'submit':
      if (state.session) submitTest();
      return;
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'result-goto-form') {
    e.preventDefault();
    return jumpToResultQuestion(e.target.querySelector('input').value);
  }
  if (e.target.id === 'cat-form') {
    e.preventDefault();
    return saveCategoryForm(e.target);
  }
  if (e.target.id !== 'qform' || !state.editing) return;
  e.preventDefault();
  const q = readQuestionForm(e.target, state.editing.q.type);
  const err = validateQuestion(q);
  if (err) return toast(err, true);
  if (state.editing.idx < 0) state.draft.questions.push(q);
  else state.draft.questions[state.editing.idx] = q;
  state.editing = null;
  renderEditor();
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.bind && state.draft) {
    state.draft[el.dataset.bind] = el.value;
    return;
  }
  if (el.dataset.role === 'search') {
    state.search = el.value;
    return renderQuizList();
  }
  if (el.id === 'import-text') {
    state.importText = el.value;
    return;
  }
  if (el.closest('#qcard')) handleTakeInput(el);
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'import-quiz') return importQuizFile(el.files[0]);
  if (el.dataset.role === 'restore-backup') {
    await restoreBackupFile(el.files[0]);
    return renderSettings();
  }
  if (el.dataset.role === 'category-filter') {
    state.categoryFilter = el.value;
    return renderQuizList();
  }
  if (el.dataset.bind && state.draft) {
    state.draft[el.dataset.bind] = el.value;
    return;
  }
  if (state.draft && handleEditorChange(el)) return;
  if (el.closest('#qcard')) handleTakeInput(el, true);
});

document.addEventListener('keydown', (e) => {
  if (state.resultView && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.altKey && !e.metaKey) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      if (e.ctrlKey) moveResultIncorrect(dir); else moveResult(dir);
    }
    return;
  }
  if (!state.session || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') go(state.session.index + 1);
  else if (e.key === 'ArrowLeft') go(state.session.index - 1);
});

  window.addEventListener('beforeunload', (e) => {
    if (state.session) { e.preventDefault(); e.returnValue = ''; }
  });
  // A sync from the backup file can change the data while the page is open.
  window.addEventListener('mocktest:synced', () => {
    const page = location.pathname.slice(BASE.length).replace(/\/+$/, '').split('/')[0];
    if (page === '') renderCategories();
    else if (page === 'category') renderDashboard();
    else if (page === 'history') renderHistory();
    else if (page === 'settings') renderSettings();
  });
  // A page restored from the back/forward cache keeps its old DOM and state.
  // Re-run the router so a quit attempt starts fresh and an active one resumes.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) route();
  });
}
