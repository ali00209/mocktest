import { TYPE_LABELS, TYPE_GUIDE } from './config.js';
import { toast, cloneTemplate, cloneFragment } from './dom.js';
import { state, getQuiz, getCategory, saveQuizzes } from './state.js';
import { clone } from './utils.js';
import { newQuiz, blankQuestion, readQuestionForm, parseJsonImport } from './models.js';

// The dialog markup comes from EditorTemplates.astro. These helpers clone the
// templates and fill in the parts that depend on the quiz being edited.

function setField(root, name, text) {
  root.querySelector(`[data-field="${name}"]`).textContent = text;
}

function optionNode(value, label, selected = false) {
  const option = cloneTemplate('option-template');
  option.value = value;
  option.textContent = label;
  option.selected = selected;
  return option;
}

function switchNode(dataKey, dataValue, label, on) {
  const node = cloneTemplate('switch-row-template');
  const input = node.querySelector('input');
  input.dataset[dataKey] = dataValue;
  input.checked = on;
  node.querySelector('.switch-label').textContent = label;
  return node;
}

function openEditor(quizId, categoryId = '') {
  if (quizId && !getQuiz(quizId)) return toast('That quiz could not be found.', true);
  state.draft = quizId ? clone(getQuiz(quizId)) : { ...newQuiz(), categoryId };
  state.editing = null;
  state.importReport = null;
  state.editorStep = 1;
  renderEditor();
  state.editorDlg.showModal();
}

function settingsStep() {
  const frag = cloneFragment('settings-step-template');
  frag.querySelector('[data-bind=title]').value = state.draft.title;
  const s = state.draft.settings;
  const enabled = s.enabledTypes;

  frag.querySelector('[data-field=type-switches]').replaceChildren(
    ...Object.keys(TYPE_LABELS).map((t) => switchNode('typeToggle', t, TYPE_LABELS[t], enabled.includes(t))),
  );
  frag.querySelector('[data-setting=timeLimitMin]').value = String(s.timeLimitMin);
  frag.querySelector('[data-setting=passMark]').value = String(s.passMark);
  const select = frag.querySelector('[data-setting=feedbackMode]');
  select.value = s.feedbackMode === 'onTheGo' ? 'onTheGo' : 'end';
  select.tabIndex = -1;
  const cards = frag.querySelector('[data-field=feedback-cards]');
  cards.setAttribute('role', 'radiogroup');
  [...select.options].forEach((opt) => {
    const label = document.createElement('label');
    label.className = 'option-card';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'feedback-mode';
    input.value = opt.value;
    input.checked = select.value === opt.value;
    input.addEventListener('change', () => {
      select.value = opt.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const text = document.createElement('span');
    text.textContent = opt.textContent;
    label.append(input, text);
    cards.append(label);
  });
  frag.querySelector('[data-field=switches]').replaceChildren(
    switchNode('setting', 'shuffleQuestions', 'Shuffle question order', s.shuffleQuestions),
    switchNode('setting', 'shuffleOptions', 'Shuffle answer options', s.shuffleOptions),
    switchNode('setting', 'showExplanations', 'Show explanations in results', s.showExplanations),
    switchNode('setting', 'optionCards', 'Show options as buttons', !!s.optionCards),
  );
  return frag;
}

function questionItem(q, i, last) {
  const item = cloneTemplate('question-item-template');
  setField(item, 'title', `${i + 1}. ${q.prompt || '(no question text)'}`);
  setField(item, 'type', TYPE_LABELS[q.type]);
  const [up, down, edit, del] = item.querySelectorAll('button');
  up.dataset.idx = i;
  up.setAttribute('aria-label', `Move question ${i + 1} up`);
  up.disabled = i === 0;
  down.dataset.idx = i;
  down.setAttribute('aria-label', `Move question ${i + 1} down`);
  down.disabled = i === last;
  edit.dataset.idx = i;
  del.dataset.idx = i;
  return item;
}

function importReportNode() {
  const report = state.importReport;
  const node = cloneTemplate('import-report-template');
  node.classList.add(report.errors.length ? 'warn' : 'ok');
  setField(node, 'summary', `Added ${report.added} question(s).`);
  const list = node.querySelector('[data-field=errors]');
  if (report.errors.length) {
    list.append(...report.errors.map((e) => {
      const li = cloneTemplate('import-error-template');
      li.textContent = e;
      return li;
    }));
  } else {
    list.remove();
  }
  return node;
}

function fillQuestionValues(form, q) {
  const field = (name) => form.querySelector(`[name="${name}"]`);
  field('prompt').value = q.prompt;
  field('explanation').value = q.explanation;

  switch (q.type) {
    case 'single':
    case 'multiple': {
      field('options').value = q.options.join('\n');
      field('correct').value = q.answer.map((i) => i + 1).join(', ');
      field('correct').placeholder = q.type === 'multiple' ? 'e.g. 1, 3' : 'e.g. 2';
      setField(form, 'correct-label', `Correct option number${q.type === 'multiple' ? 's' : ''}`);
      break;
    }
    case 'truefalse': {
      const [yes, no] = form.querySelectorAll('input[name="tf"]');
      yes.checked = !!q.answer;
      no.checked = !q.answer;
      break;
    }
    case 'short': field('accepted').value = q.answer.join('\n'); break;
    case 'fill': field('blanks').value = q.answer.join(' | '); break;
    case 'matching': field('pairs').value = q.pairs.map((p) => `${p.left} | ${p.right}`).join('\n'); break;
    case 'ordering': field('items').value = q.items.join('\n'); break;
    case 'essay': field('notes').value = q.answer; break;
  }
}

function questionForm(q, enabled) {
  const form = cloneTemplate('question-form-template');
  form.dataset.id = q.id;
  const isExisting = state.draft.questions.some((x) => x.id === q.id);
  setField(form, 'heading', isExisting ? 'Edit question' : 'New question');
  setField(form, 'guide', TYPE_GUIDE[q.type]);

  const typeSelect = form.querySelector('[data-role=type]');
  const types = [...new Set([...enabled, q.type])];
  typeSelect.replaceChildren(...types.map((t) => optionNode(t, TYPE_LABELS[t], t === q.type)));

  // Show only the fields for this type. They all stay in the form, so
  // readQuestionForm() still reads whatever the type needs.
  form.querySelectorAll('[data-types]').forEach((section) => {
    section.hidden = !section.dataset.types.split(' ').includes(q.type);
  });
  fillQuestionValues(form, q);
  return form;
}

const GUIDE_JSON_EXAMPLES = {
  single: '{"type": "single", "prompt": "What is the capital of France?", "options": ["Berlin", "Paris", "Rome"], "correct": [2], "explanation": "Paris has been the capital since 987."}',
  multiple: '{"type": "multiple", "prompt": "Select the prime numbers.", "options": ["2", "3", "4"], "correct": [1, 2]}',
  truefalse: '{"type": "truefalse", "prompt": "The Earth is flat.", "answer": false}',
  short: '{"type": "short", "prompt": "Capital of Japan?", "accepted": ["Tokyo", "Tokio"]}',
  fill: '{"type": "fill", "prompt": "The ___ is the powerhouse of the cell.", "answers": ["mitochondria"]}',
  matching: '{"type": "matching", "prompt": "Match each country to its capital.", "pairs": [{"left": "France", "right": "Paris"}, {"left": "Japan", "right": "Tokyo"}]}',
  ordering: '{"type": "ordering", "prompt": "Put these planets in order from the Sun.", "items": ["Mercury", "Venus", "Earth"]}',
  essay: '{"type": "essay", "prompt": "Describe the water cycle.", "notes": ""}',
};

function questionsStep() {
  const frag = cloneFragment('questions-step-template');
  const enabled = state.draft.settings.enabledTypes;
  const questions = state.draft.questions;
  const last = questions.length - 1;

  setField(frag, 'heading', `Questions (${questions.length})`);
  const delAll = frag.querySelector('[data-action=del-all-q]');
  if (delAll) delAll.hidden = !questions.length;

  frag.querySelector('[data-field=list-box] > summary').textContent = `Added questions (${questions.length})`;
  const list = frag.querySelector('[data-field=list]');
  if (questions.length) {
    const ol = cloneTemplate('question-list-template');
    ol.append(...questions.map((q, i) => questionItem(q, i, last)));
    list.append(ol);
  } else {
    list.append(cloneTemplate('empty-questions-template'));
  }

  const editor = frag.querySelector('[data-field=editor]');
  if (state.editing) editor.append(questionForm(state.editing.q, enabled));
  else if (!enabled.length) editor.append(cloneTemplate('no-formats-template'));
  else editor.append(cloneTemplate('add-question-template'));

  const guideTypes = enabled.filter((t) => GUIDE_JSON_EXAMPLES[t]);
  frag.querySelector('#guide-json').textContent = guideTypes.length
    ? `[\n${guideTypes.map((t) => `  ${GUIDE_JSON_EXAMPLES[t]}`).join(',\n')}\n]`
    : '[]';

  frag.querySelector('[data-field=import-box]').open = !!state.importReport;
  frag.querySelector('#import-text').value = state.importText;
  if (state.importReport) frag.querySelector('[data-field=import-report]').append(importReportNode());
  return frag;
}

function renderEditor() {
  const isNew = !getQuiz(state.draft.id);
  const published = state.draft.status === 'published';
  const shell = cloneFragment('editor-shell-template');

  setField(shell, 'heading', isNew ? 'Create quiz' : 'Edit quiz');
  shell.querySelectorAll('.step-tab').forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(state.editorStep === i + 1));
  });

  const body = state.editorStep === 1 ? settingsStep() : questionsStep();
  shell.querySelector('[data-field=body]').replaceChildren(body);

  shell.querySelector('[data-action=save]').textContent = published ? 'Save changes' : 'Save draft';
  shell.querySelector('[data-action=unpublish]').hidden = !published;
  shell.querySelector('[data-action=publish]').hidden = published;
  shell.querySelector('[data-action=step-prev]').hidden = state.editorStep <= 1;
  shell.querySelector('[data-action=step-next]').hidden = state.editorStep >= 2;

  state.editorBody.replaceChildren(shell);
}

function saveDraft(publish) {
  if (!getCategory(state.draft.categoryId)) {
    return toast('This quiz has no category. Open it from a category on the dashboard.', true);
  }
  state.draft.title = state.draft.title.trim() || 'Untitled quiz';
  state.draft.updatedAt = new Date().toISOString();
  if (publish) {
    if (!state.draft.settings.enabledTypes.length) {
      state.editorStep = 1;
      renderEditor();
      return toast('Enable at least one question format first.', true);
    }
    if (!state.draft.questions.length) {
      state.editorStep = 2;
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
  const { questions, errors } = parseJsonImport(text);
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
