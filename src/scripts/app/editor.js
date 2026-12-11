import { TYPE_LABELS, TYPE_GUIDE } from './config.js';
import { toast } from './dom.js';
import { state, getQuiz, getCategory, saveQuizzes } from './state.js';
import { esc, clone, switchRow } from './utils.js';
import { newQuiz, blankQuestion, readQuestionForm, parseImport } from './models.js';

function questionFormHTML(q, enabled) {
  const types = [...new Set([...enabled, q.type])];
  const typeOptions = types
    .map((t) => `<option value="${t}" ${t === q.type ? 'selected' : ''}>${TYPE_LABELS[t]}</option>`)
    .join('');

  let fields = '';
  switch (q.type) {
    case 'single':
    case 'multiple':
      fields = `
        <label>Options (one per line)
          <textarea name="options" rows="4">${esc(q.options.join('\n'))}</textarea>
        </label>
        <label>Correct option number${q.type === 'multiple' ? 's' : ''}
          <input name="correct" value="${esc(q.answer.map((i) => i + 1).join(', '))}"
            placeholder="${q.type === 'multiple' ? 'e.g. 1, 3' : 'e.g. 2'}" />
        </label>`;
      break;
    case 'truefalse':
      fields = `
        <fieldset><legend>Correct answer</legend>
          <label class="check"><input type="radio" name="tf" value="true" ${q.answer ? 'checked' : ''} /> True</label>
          <label class="check"><input type="radio" name="tf" value="false" ${q.answer ? '' : 'checked'} /> False</label>
        </fieldset>`;
      break;
    case 'short':
      fields = `
        <label>Accepted answers (one per line)
          <textarea name="accepted" rows="3">${esc(q.answer.join('\n'))}</textarea>
        </label>`;
      break;
    case 'fill':
      fields = `
        <label>Answers in gap order, separated by |
          <input name="blanks" value="${esc(q.answer.join(' | '))}" />
        </label>`;
      break;
    case 'matching':
      fields = `
        <label>Pairs, one per line as "Left | Right"
          <textarea name="pairs" rows="4">${esc(q.pairs.map((p) => `${p.left} | ${p.right}`).join('\n'))}</textarea>
        </label>`;
      break;
    case 'ordering':
      fields = `
        <label>Items in correct order, one per line
          <textarea name="items" rows="4">${esc(q.items.join('\n'))}</textarea>
        </label>`;
      break;
    case 'essay':
      fields = `
        <label>Marking notes (optional)
          <textarea name="notes" rows="3">${esc(q.answer)}</textarea>
        </label>`;
      break;
  }

  return `
    <form id="qform" class="qform" data-id="${esc(q.id)}">
      <h3>${state.draft.questions.some((x) => x.id === q.id) ? 'Edit question' : 'New question'}</h3>
      <label>Format
        <select name="type" data-role="type">${typeOptions}</select>
      </label>
      <p class="guide">${TYPE_GUIDE[q.type]}</p>
      <label>Question
        <textarea name="prompt" rows="3">${esc(q.prompt)}</textarea>
      </label>
      ${fields}
      <label>Explanation (shown in results, optional)
        <textarea name="explanation" rows="2">${esc(q.explanation)}</textarea>
      </label>
      <div class="row">
        <button class="btn primary" type="submit">Save question</button>
        <button class="btn ghost" type="button" data-action="cancel-q">Cancel</button>
      </div>
    </form>`;
}

function addQuestionHTML(enabled) {
  if (!enabled.length) {
    return '<p class="warn">Enable at least one question format in the settings above before adding questions.</p>';
  }
  return '<div class="row"><button class="btn primary" data-action="add-q">+ Add question</button></div>';
}

function openEditor(quizId) {
  if (quizId && !getQuiz(quizId)) return toast('That quiz could not be found.', true);
  state.draft = quizId ? clone(getQuiz(quizId)) : newQuiz();
  state.editing = null;
  state.importReport = null;
  state.editorStep = 1;
  renderEditor();
  state.editorDlg.showModal();
}

function detailsStepHTML() {
  return `
    <label>Category (required)
      <select data-bind="categoryId">
        <option value="">Choose a category…</option>
        ${state.categories.map((c) => `<option value="${c.id}" ${state.draft.categoryId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
      </select>
    </label>
    ${state.categories.length ? '' : '<p class="warn">No categories yet. Create one on the Categories page before saving this quiz.</p>'}
    <label>Title
      <input data-bind="title" value="${esc(state.draft.title)}" placeholder="e.g. Biology mock test 1" />
    </label>
    <label>Description / instructions
      <textarea data-bind="description" rows="3">${esc(state.draft.description)}</textarea>
    </label>`;
}

function settingsStepHTML() {
  const enabled = state.draft.settings.enabledTypes;
  const s = state.draft.settings;
  return `
    <fieldset class="types">
      <legend>Allowed question formats</legend>
      ${Object.keys(TYPE_LABELS).map((t) => switchRow(`data-type-toggle="${t}"`, TYPE_LABELS[t], enabled.includes(t))).join('')}
    </fieldset>
    <div class="grid2">
      <label>Time limit (minutes, 0 = none)
        <input type="number" min="0" data-setting="timeLimitMin" value="${s.timeLimitMin}" />
      </label>
      <label>Passing mark (%, 0 = none)
        <input type="number" min="0" max="100" data-setting="passMark" value="${s.passMark}" />
      </label>
    </div>
    <label>Show results
      <select data-setting="feedbackMode">
        <option value="end" ${s.feedbackMode !== 'onTheGo' ? 'selected' : ''}>At the end of the test</option>
        <option value="onTheGo" ${s.feedbackMode === 'onTheGo' ? 'selected' : ''}>On the go, after each question</option>
      </select>
    </label>
    ${switchRow('data-setting="shuffleQuestions"', 'Shuffle question order', s.shuffleQuestions)}
    ${switchRow('data-setting="shuffleOptions"', 'Shuffle answer options', s.shuffleOptions)}
    ${switchRow('data-setting="showExplanations"', 'Show explanations in results', s.showExplanations)}`;
}

function questionsStepHTML() {
  const enabled = state.draft.settings.enabledTypes;
  const last = state.draft.questions.length - 1;
  const qList = state.draft.questions.length
    ? `<ol class="qlist">${state.draft.questions.map((q, i) => `
        <li class="qitem">
          <div class="qtext">
            <strong>${i + 1}. ${esc(q.prompt || '(no question text)')}</strong>
            <div class="meta">${TYPE_LABELS[q.type]}</div>
          </div>
          <div class="row-actions">
            <button class="btn small ghost" data-action="move-q" data-idx="${i}" data-dir="-1" aria-label="Move question ${i + 1} up" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn small ghost" data-action="move-q" data-idx="${i}" data-dir="1" aria-label="Move question ${i + 1} down" ${i === last ? 'disabled' : ''}>↓</button>
            <button class="btn small ghost" data-action="edit-q" data-idx="${i}">Edit</button>
            <button class="btn small danger" data-action="del-q" data-idx="${i}">Delete</button>
          </div>
        </li>`).join('')}</ol>`
    : '<p class="empty">No questions yet. Add one below or paste questions in bulk.</p>';

  const importBlock = state.importReport ? `
    <div class="notice ${state.importReport.errors.length ? 'warn' : 'ok'}">
      <p>Added ${state.importReport.added} question(s).</p>
      ${state.importReport.errors.length ? `<ul>${state.importReport.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    </div>` : '';

  return `
    <h3>Questions (${state.draft.questions.length})</h3>
    ${qList}
    ${state.editing ? questionFormHTML(state.editing.q, enabled) : addQuestionHTML(enabled)}
    <details class="import-box" ${state.importReport ? 'open' : ''}>
      <summary>Bulk import</summary>
      <details>
        <summary>Format guide</summary>
        <pre>${esc(`Q: What is the capital of France?
- Berlin
* Paris
- Rome
E: Paris has been the capital since 987.

Q: Select the prime numbers.
T: multiple
* 2
* 3
- 4

Q: The Earth is flat.
A: False

Q: Capital of Japan?
T: short
A: Tokyo | Tokio

Q: The ___ is the powerhouse of the cell.
A: mitochondria

Q: Match each country to its capital.
M: France | Paris
M: Japan | Tokyo

Q: Put these planets in order from the Sun.
O: Mercury
O: Venus
O: Earth

Q: Describe the water cycle.
T: essay`)}</pre>
        <p class="meta">Lines: <code>Q:</code> question, <code>- </code> wrong option, <code>* </code> correct option, <code>A:</code> answer, <code>T:</code> type (single, multiple, tf, short, fill, matching, ordering, essay), <code>E:</code> explanation, <code>M:</code> matching pair, <code>O:</code> ordering item. Separate questions with a blank line.</p>
      </details>
      <label>Paste questions
        <textarea id="import-text" rows="8">${esc(state.importText)}</textarea>
      </label>
      <div class="row"><button class="btn ghost" data-action="import">Import questions</button></div>
      ${importBlock}
    </details>`;
}

function renderEditor() {
  const isNew = !getQuiz(state.draft.id);
  const labels = ['Details', 'Settings', 'Questions'];
  const body = state.editorStep === 1 ? detailsStepHTML() : state.editorStep === 2 ? settingsStepHTML() : questionsStepHTML();
  state.editorBody.innerHTML = `
    <div class="dlg-head">
      <h2>${isNew ? 'Create quiz' : 'Edit quiz'}</h2>
      <button class="btn ghost small" data-action="close-editor" aria-label="Close">×</button>
    </div>
    <nav class="steps" aria-label="Quiz form steps">
      ${labels.map((label, i) => `
        <button type="button" class="step-tab" data-action="step" data-step="${i + 1}" aria-selected="${state.editorStep === i + 1}">${i + 1}. ${label}</button>`).join('')}
    </nav>
    <div class="dlg-body">${body}</div>
    <div class="dlg-foot">
      ${state.editorStep > 1 ? '<button class="btn ghost" data-action="step-prev">Back</button>' : ''}
      <span class="grow"></span>
      ${state.draft.status === 'published'
        ? '<button class="btn ghost" data-action="save">Save changes</button><button class="btn ghost" data-action="unpublish">Unpublish</button>'
        : '<button class="btn ghost" data-action="save">Save draft</button><button class="btn primary" data-action="publish">Publish</button>'}
      ${state.editorStep < 3 ? '<button class="btn primary" data-action="step-next">Next</button>' : ''}
    </div>`;
}

function saveDraft(publish) {
  if (!getCategory(state.draft.categoryId)) {
    state.editorStep = 1;
    renderEditor();
    return toast('Choose a category before saving.', true);
  }
  state.draft.title = state.draft.title.trim() || 'Untitled quiz';
  state.draft.updatedAt = new Date().toISOString();
  if (publish) {
    if (!state.draft.settings.enabledTypes.length) {
      state.editorStep = 2;
      renderEditor();
      return toast('Enable at least one question format first.', true);
    }
    if (!state.draft.questions.length) {
      state.editorStep = 3;
      renderEditor();
      return toast('Add at least one question before publishing.', true);
    }
    state.draft.status = 'published';
  }
  const idx = state.quizzes.findIndex((q) => q.id === state.draft.id);
  if (idx >= 0) state.quizzes[idx] = clone(state.draft);
  else state.quizzes.push(clone(state.draft));
  if (!saveQuizzes()) return;

  if (publish) {
    toast('Quiz published.');
    state.editorDlg.close();
    return;
  }
  toast('Saved.');
  renderEditor();
}

function doImport() {
  const text = state.importText.trim();
  if (!text) return toast('Paste some questions first.', true);
  const { questions, errors } = parseImport(text);
  state.draft.questions.push(...questions);
  state.importReport = { added: questions.length, errors };
  if (questions.length) state.importText = '';
  renderEditor();
}

function handleEditorChange(el) {
  if (el.dataset.role === 'type' && state.editing) {
    const prev = readQuestionForm(el.form, state.editing.q.type);
    state.editing.q = {
      ...blankQuestion(el.value),
      id: prev.id,
      prompt: prev.prompt,
      explanation: prev.explanation,
    };
    renderEditor();
    return true;
  }
  if (el.dataset.typeToggle) {
    const t = el.dataset.typeToggle;
    const set = new Set(state.draft.settings.enabledTypes);
    if (el.checked) set.add(t);
    else set.delete(t);
    state.draft.settings.enabledTypes = Object.keys(TYPE_LABELS).filter((k) => set.has(k));
    renderEditor();
    return true;
  }
  if (el.dataset.setting) {
    const k = el.dataset.setting;
    if (el.type === 'checkbox') state.draft.settings[k] = el.checked;
    else if (k === 'feedbackMode') state.draft.settings[k] = el.value;
    else {
      const max = k === 'passMark' ? 100 : Infinity;
      state.draft.settings[k] = Math.min(max, Math.max(0, Number(el.value) || 0));
    }
    return true;
  }
  return false;
}

export { openEditor, renderEditor, saveDraft, doImport, handleEditorChange };
