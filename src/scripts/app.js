// MockTest: client-side quiz builder, exam runner and results.
// All data is stored in this browser's localStorage. No server is required.

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/'); // always ends with "/", e.g. "/mocktest/"
const QUIZZES_KEY = 'mocktest.quizzes.v1';
const ATTEMPTS_KEY = 'mocktest.attempts.v1';
const CATEGORIES_KEY = 'mocktest.categories.v1';

const TYPE_LABELS = {
  single: 'Single choice',
  multiple: 'Multiple choice',
  truefalse: 'True / False',
  short: 'Short answer',
  fill: 'Fill in the blanks',
  matching: 'Matching',
  ordering: 'Ordering',
  essay: 'Essay / Long answer',
};

const TYPE_GUIDE = {
  single: 'One option per line. In "Correct option number", enter the number of the right option, e.g. 2.',
  multiple: 'One option per line. In "Correct option numbers", list every right option separated by commas, e.g. 1, 3.',
  truefalse: 'Choose whether the statement is true or false.',
  short: 'Enter each accepted answer on its own line. Matching ignores capitalisation and extra spaces.',
  fill: 'Mark each gap with ___ in the question. Enter one answer per gap, separated by |, in gap order.',
  matching: 'One pair per line as "Left | Right". Students match each left item to its right item.',
  ordering: 'Enter the items in their correct order, one per line. Students see them shuffled.',
  essay: 'Students write a long answer. Essays are not auto-marked, so add optional marking notes.',
};

const TYPE_ALIASES = {
  single: 'single', mcq: 'single',
  multiple: 'multiple', multi: 'multiple',
  tf: 'truefalse', truefalse: 'truefalse', 'true/false': 'truefalse',
  short: 'short',
  fill: 'fill', blanks: 'fill',
  matching: 'matching', match: 'matching',
  ordering: 'ordering', order: 'ordering',
  essay: 'essay', long: 'essay',
};

// ---------- navigation ----------
// Each screen is a real path (take/, edit/, ...). Ids go in the query string.
const navigate = (path) => location.assign(BASE + path);

// ---------- dialogs (quiz editor and category form) ----------
let editorDlg = null;
let editorBody = null;
let catDlg = null;
let catBody = null;

function buildDialogs() {
  editorDlg = document.createElement('dialog');
  editorDlg.className = 'app-dialog editor-dialog';
  editorBody = document.createElement('div');
  editorBody.className = 'dlg-root';
  editorDlg.appendChild(editorBody);
  editorDlg.addEventListener('close', () => {
    draft = null;
    editing = null;
    if (/\/(new|edit)\/$/.test(location.pathname)) history.replaceState(null, '', BASE);
    route();
  });

  catDlg = document.createElement('dialog');
  catDlg.className = 'app-dialog category-dialog';
  catBody = document.createElement('div');
  catBody.className = 'dlg-root';
  catDlg.appendChild(catBody);
  catDlg.addEventListener('close', () => {
    categoryEdit = null;
    route();
  });

  document.body.append(editorDlg, catDlg);
}

// ---------- confirmation dialog ----------
// Resolves true only when the user presses the confirm button. Escape and Cancel resolve false.
let confirmEl = null;
function askConfirm({ title, message, confirmLabel = 'Confirm', danger = false }) {
  if (!confirmEl) {
    confirmEl = document.createElement('dialog');
    confirmEl.className = 'confirm';
    document.body.appendChild(confirmEl);
  }
  confirmEl.textContent = '';
  const form = document.createElement('form');
  form.method = 'dialog';
  const h = document.createElement('h2');
  h.textContent = title;
  const p = document.createElement('p');
  p.textContent = message;
  const row = document.createElement('div');
  row.className = 'row';
  const cancel = document.createElement('button');
  cancel.className = 'btn ghost';
  cancel.value = 'cancel';
  cancel.textContent = 'Cancel';
  const ok = document.createElement('button');
  ok.className = danger ? 'btn danger-solid' : 'btn primary';
  ok.value = 'ok';
  ok.textContent = confirmLabel;
  row.append(cancel, ok);
  form.append(h, p, row);
  confirmEl.appendChild(form);
  return new Promise((resolve) => {
    confirmEl.addEventListener('close', () => resolve(confirmEl.returnValue === 'ok'), { once: true });
    confirmEl.showModal();
    cancel.focus(); // the safe choice has focus by default
  });
}

// ---------- utilities ----------
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (v) => JSON.parse(JSON.stringify(v));
const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const fmtDate = (iso) => new Date(iso).toLocaleString();
const isAnswered = (a) => a !== null && a !== undefined && a !== '' &&
  !(Array.isArray(a) && a.every((x) => x === null || x === undefined || x === ''));
const splitAnswers = (s) => String(s ?? '').split('|').map((x) => x.trim()).filter(Boolean);
const switchRow = (attrs, label, on) => `
  <label class="switch-row">
    <span class="switch"><input type="checkbox" role="switch" ${attrs} ${on ? 'checked' : ''} /><span class="track" aria-hidden="true"></span></span>
    <span>${label}</span>
  </label>`;

// ---------- storage ----------
function readJSON(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast('Could not save. Browser storage may be full or disabled.', true);
    return false;
  }
}

let quizzes = readJSON(QUIZZES_KEY, []).map(normalizeQuiz);
let categories = readJSON(CATEGORIES_KEY, []);
let search = '';
let categoryFilter = '';
let categoryEdit = null; // id of the category being edited, or null
let attempts = readJSON(ATTEMPTS_KEY, []);
const saveQuizzes = () => writeJSON(QUIZZES_KEY, quizzes);
const getQuiz = (id) => quizzes.find((q) => q.id === id);
const getCategory = (id) => categories.find((c) => c.id === id);

// ---------- ui state ----------
const root = document.getElementById('app');
let draft = null;        // quiz being edited
let editing = null;      // { idx, q }: question currently in the editor form (idx -1 = new)
let importReport = null; // result of the last bulk import
let importText = '';
let session = null;      // active exam
const SESSION_KEY = 'mocktest.session.v1';

// The attempt is kept in sessionStorage (this tab only) so a reload or Back
// does not lose answers. The start time is stored too, so the timer carries on.
function saveSession() {
  if (!session) return;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* storage unavailable: attempt still works in memory */ }
}
function loadSession(quizId) {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    return s && s.quiz && s.quiz.id === quizId ? s : null;
  } catch { return null; }
}
function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}
window.addEventListener('beforeunload', (e) => {
  if (session) { e.preventDefault(); e.returnValue = ''; }
});
let timerId = null;

let toastTimer;
function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

// ---------- models ----------
function newQuiz() {
  return {
    id: uid(),
    title: '',
    categoryId: '',
    description: '',
    status: 'draft',
    updatedAt: new Date().toISOString(),
    settings: {
      enabledTypes: Object.keys(TYPE_LABELS),
      timeLimitMin: 0,
      passMark: 50,
      shuffleQuestions: false,
      shuffleOptions: false,
      feedbackMode: 'end', // 'end' or 'onTheGo'
      showExplanations: true,
    },
    questions: [],
  };
}

// Quizzes saved before a setting existed get its default.
function normalizeQuiz(q) {
  const d = newQuiz();
  return { ...d, ...q, categoryId: q.categoryId ?? '', settings: { ...d.settings, ...(q.settings || {}) } };
}

// Stored shapes:
//  single / multiple: options[], answer = [indices]
//  truefalse:         answer = boolean
//  short:             answer = [accepted strings]
//  fill:              answer = [one string per ___ gap]
//  matching:          pairs = [{left, right}]
//  ordering:          items = [correct order]
//  essay:             answer = marking notes (string)
function blankQuestion(type) {
  const base = { id: uid(), type, prompt: '', explanation: '' };
  switch (type) {
    case 'single':
    case 'multiple': return { ...base, options: ['', ''], answer: [] };
    case 'truefalse': return { ...base, answer: true };
    case 'short': return { ...base, answer: [] };
    case 'fill': return { ...base, answer: [] };
    case 'matching': return { ...base, pairs: [{ left: '', right: '' }, { left: '', right: '' }] };
    case 'ordering': return { ...base, items: ['', ''] };
    case 'essay': return { ...base, answer: '' };
    default: throw new Error(`Unknown question type: ${type}`);
  }
}

function validateQuestion(q) {
  if (!q.prompt) return 'Enter the question text.';
  switch (q.type) {
    case 'single':
    case 'multiple': {
      if (q.options.length < 2) return 'Add at least two options.';
      if (!q.answer.length) return 'Mark the correct option number.';
      if (q.answer.some((i) => !Number.isInteger(i) || i < 0 || i >= q.options.length)) {
        return 'A correct option number is out of range.';
      }
      if (q.type === 'single' && q.answer.length !== 1) return 'Single choice needs exactly one correct option.';
      return null;
    }
    case 'truefalse': return null;
    case 'short': return q.answer.length ? null : 'Add at least one accepted answer.';
    case 'fill': {
      const gaps = q.prompt.split('___').length - 1;
      if (gaps < 1) return 'Mark at least one gap with ___ in the question text.';
      if (q.answer.length !== gaps) {
        return `This question has ${gaps} gap(s) but ${q.answer.length} answer(s). Enter one answer per gap.`;
      }
      if (q.answer.some((a) => !a)) return 'Every gap needs an answer.';
      return null;
    }
    case 'matching':
      if (q.pairs.length < 2) return 'Add at least two pairs.';
      if (q.pairs.some((p) => !p.left || !p.right)) return 'Each pair needs both a left and a right item.';
      return null;
    case 'ordering':
      return q.items.length < 2 ? 'Add at least two items.' : null;
    case 'essay': return null;
    default: return 'Unknown question format.';
  }
}

// ---------- question editor form ----------
function readQuestionForm(form, type) {
  const fd = new FormData(form);
  const text = (name) => String(fd.get(name) ?? '');
  const lines = (name) => text(name).split('\n').map((s) => s.trim()).filter(Boolean);
  const q = {
    id: form.dataset.id || uid(),
    type,
    prompt: text('prompt').trim(),
    explanation: text('explanation').trim(),
  };
  switch (type) {
    case 'single':
    case 'multiple':
      q.options = lines('options');
      q.answer = [...new Set(text('correct').split(/[\s,]+/).filter(Boolean).map((n) => Number(n) - 1))];
      break;
    case 'truefalse': q.answer = text('tf') !== 'false'; break;
    case 'short': q.answer = lines('accepted'); break;
    case 'fill': q.answer = splitAnswers(text('blanks')); break;
    case 'matching':
      q.pairs = lines('pairs').map((l) => {
        const i = l.indexOf('|');
        return i < 0 ? { left: l, right: '' } : { left: l.slice(0, i).trim(), right: l.slice(i + 1).trim() };
      });
      break;
    case 'ordering': q.items = lines('items'); break;
    case 'essay': q.answer = text('notes').trim(); break;
  }
  return q;
}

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
      <h3>${draft.questions.some((x) => x.id === q.id) ? 'Edit question' : 'New question'}</h3>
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

// ---------- bulk import parser ----------
function inferType(q, correct, answerText) {
  if (q.pairs.length) return 'matching';
  if (q.items.length) return 'ordering';
  if (q.options.length) return correct.length > 1 ? 'multiple' : 'single';
  if (/^(true|false)$/i.test(answerText || '')) return 'truefalse';
  if (q.prompt.includes('___')) return 'fill';
  if (answerText) return 'short';
  return 'essay';
}

function parseImport(text) {
  const questions = [];
  const errors = [];
  const blocks = text.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).filter(Boolean);

  blocks.forEach((block, bi) => {
    const label = `Question block ${bi + 1}`;
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const q = { id: uid(), type: null, prompt: '', explanation: '', options: [], answer: null, pairs: [], items: [] };
    const correct = [];
    let answerText = null;
    let hint = null;

    for (const line of lines) {
      let m;
      if ((m = line.match(/^Q:\s*(.*)$/i))) q.prompt = m[1].trim();
      else if ((m = line.match(/^T:\s*(.*)$/i))) hint = m[1].trim().toLowerCase();
      else if ((m = line.match(/^A:\s*(.*)$/i))) answerText = m[1].trim();
      else if ((m = line.match(/^E:\s*(.*)$/i))) q.explanation = m[1].trim();
      else if ((m = line.match(/^O:\s*(.*)$/i))) q.items.push(m[1].trim());
      else if ((m = line.match(/^M:\s*(.*)$/i))) {
        const i = m[1].indexOf('|');
        if (i > 0) q.pairs.push({ left: m[1].slice(0, i).trim(), right: m[1].slice(i + 1).trim() });
        else errors.push(`${label}: pair "${m[1]}" needs a | between the left and right items.`);
      } else if ((m = line.match(/^([*-])\s+(.*)$/))) {
        q.options.push(m[2].trim());
        if (m[1] === '*') correct.push(q.options.length - 1);
      } else if (!q.options.length && !answerText) {
        q.prompt = [q.prompt, line].filter(Boolean).join(' ');
      } else {
        errors.push(`${label}: could not read the line "${line}".`);
      }
    }

    if (!q.prompt) {
      errors.push(`${label}: add a "Q:" line with the question text.`);
      return;
    }

    const type = hint ? TYPE_ALIASES[hint] : inferType(q, correct, answerText);
    if (!type) {
      errors.push(`${label}: unknown type "${hint}".`);
      return;
    }
    q.type = type;

    switch (type) {
      case 'single':
      case 'multiple':
        if (q.options.length < 2) { errors.push(`${label}: add at least two options starting with "- " or "* ".`); return; }
        if (!correct.length) { errors.push(`${label}: mark the correct option with "* " instead of "- ".`); return; }
        if (type === 'single' && correct.length > 1) { errors.push(`${label}: has several "*" options. Add "T: multiple".`); return; }
        q.answer = correct;
        break;
      case 'truefalse':
        if (!/^(true|false)$/i.test(answerText || '')) { errors.push(`${label}: True/False questions need "A: True" or "A: False".`); return; }
        q.answer = /^true$/i.test(answerText);
        break;
      case 'short':
        q.answer = splitAnswers(answerText);
        if (!q.answer.length) { errors.push(`${label}: add an "A:" line with the accepted answer.`); return; }
        break;
      case 'fill': {
        q.answer = splitAnswers(answerText);
        const gaps = q.prompt.split('___').length - 1;
        if (gaps < 1) { errors.push(`${label}: mark gaps with ___ in the question.`); return; }
        if (q.answer.length !== gaps) { errors.push(`${label}: has ${gaps} gap(s) but ${q.answer.length} answer(s) after "A:".`); return; }
        break;
      }
      case 'matching':
        if (q.pairs.length < 2) { errors.push(`${label}: add at least two "M: Left | Right" lines.`); return; }
        break;
      case 'ordering':
        if (q.items.length < 2) { errors.push(`${label}: add at least two "O:" lines.`); return; }
        break;
      case 'essay':
        q.answer = answerText || '';
        break;
    }

    const bad = validateQuestion(q);
    if (bad) { errors.push(`${label}: ${bad}`); return; }
    questions.push(q);
  });

  return { questions, errors };
}

// ---------- dashboard ----------
function renderDashboard() {
  root.innerHTML = `
    <div class="page-head">
      <h1>My quizzes</h1>
      <div class="row">
        <button class="btn primary" data-action="new-quiz">New quiz</button>
        <label class="btn ghost file-btn">Import quiz (JSON)<input type="file" accept="application/json,.json" id="import-quiz" class="sr-only" /></label>
      </div>
    </div>
    <div class="toolbar row wrap">
      <label class="grow">Search
        <input type="search" data-role="search" value="${esc(search)}" placeholder="Search by title" />
      </label>
      <label>Category
        <select data-role="category-filter">
          <option value="">All categories</option>
          ${categories.map((c) => `<option value="${c.id}" ${categoryFilter === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
        </select>
      </label>
    </div>
    <div id="quiz-list" class="grid-cards"></div>`;
  renderQuizList();
}

function renderQuizList() {
  const list = document.getElementById('quiz-list');
  if (!list) return;
  const f = search.trim().toLowerCase();
  const items = quizzes
    .filter((q) => !f || (q.title || '').toLowerCase().includes(f))
    .filter((q) => !categoryFilter || q.categoryId === categoryFilter)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  if (!items.length) {
    list.innerHTML = `<p class="empty">${quizzes.length ? 'No quizzes match your filters.' : 'No quizzes yet. Create your first quiz.'}</p>`;
    return;
  }

  list.innerHTML = items.map((q) => {
    const cat = getCategory(q.categoryId);
    return `
    <article class="card quiz-card">
      <div class="quiz-top">
        <h2>${esc(q.title || 'Untitled quiz')}</h2>
        <span class="badge ${q.status}">${q.status === 'published' ? 'Published' : 'Draft'}</span>
      </div>
      <p class="meta">${cat ? `<span class="badge">${esc(cat.code)}</span> ${esc(cat.name)}` : '<span class="warn">No category</span>'}</p>
      <p class="meta">${q.questions.length} question(s) · ${q.settings.timeLimitMin ? `${q.settings.timeLimitMin} min` : 'No time limit'} · Updated ${fmtDate(q.updatedAt)}</p>
      ${q.description ? `<p>${esc(q.description)}</p>` : ''}
      <div class="row wrap">
        ${q.status === 'published'
          ? `<a class="btn primary" href="${BASE}take/?id=${q.id}">${loadSession(q.id) ? 'Resume' : 'Take test'}</a>`
          : ''}
        <button class="btn ghost" data-action="edit-quiz" data-id="${q.id}">Edit</button>
        <details class="more">
          <summary class="btn ghost small">More</summary>
          <div class="more-list">
            <button class="btn ghost" data-action="duplicate" data-id="${q.id}">Duplicate</button>
            <button class="btn ghost" data-action="export" data-id="${q.id}">Export</button>
            <button class="btn danger" data-action="delete" data-id="${q.id}">Delete</button>
          </div>
        </details>
      </div>
    </article>`;
  }).join('');
}


function slugify(s) {
  return (s || 'quiz').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quiz';
}

function downloadJSON(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importQuizFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const raw = data.quiz ?? data;
    if (!raw || !Array.isArray(raw.questions)) throw new Error('this file does not contain a quiz.');
    const defaults = newQuiz();
    const quiz = {
      ...defaults,
      ...raw,
      id: uid(),
      status: 'draft',
      updatedAt: new Date().toISOString(),
      categoryId: getCategory(raw.categoryId)?.id ?? '',
      settings: { ...defaults.settings, ...(raw.settings || {}) },
      questions: raw.questions.map((q) => ({ ...q, id: uid() })),
    };
    const bad = quiz.questions.map(validateQuestion).find(Boolean);
    if (bad) throw new Error(bad);
    quizzes.push(quiz);
    if (saveQuizzes()) toast('Quiz imported as a draft.');
    renderDashboard();
  } catch (err) {
    toast(`Import failed: ${err.message}`, true);
  }
}

// ---------- categories ----------
const CODE_RE = /^[A-Z0-9]{2,10}$/;

function renderCategories() {
  root.innerHTML = `
    <div class="page-head">
      <h1>Categories</h1>
      <button class="btn primary" data-action="cat-new">New category</button>
    </div>
    <section class="card">
      ${categories.length ? `<ul class="qlist">${categories.map((c) => {
        const used = quizzes.filter((q) => q.categoryId === c.id).length;
        return `
        <li class="qitem">
          <div class="qtext">
            <strong>${esc(c.name)}</strong> <span class="badge">${esc(c.code)}</span>
            <div class="meta">${used} quiz${used === 1 ? '' : 'zes'}</div>
          </div>
          <div class="row-actions">
            <button class="btn small ghost" data-action="cat-edit" data-id="${c.id}">Edit</button>
            <button class="btn small danger" data-action="cat-delete" data-id="${c.id}">Delete</button>
          </div>
        </li>`;
      }).join('')}</ul>` : '<p class="empty">No categories yet. Add one to start grouping quizzes.</p>'}
    </section>`;
}

function openCategoryDialog(id) {
  categoryEdit = id;
  const editingCat = id ? getCategory(id) : null;
  catBody.innerHTML = `
    <div class="dlg-head">
      <h2>${editingCat ? 'Edit category' : 'New category'}</h2>
      <button class="btn ghost small" data-action="cat-cancel" aria-label="Close">×</button>
    </div>
    <form id="cat-form" class="dlg-body">
      <label>Name
        <input name="name" maxlength="60" value="${esc(editingCat?.name ?? '')}" placeholder="e.g. Mathematics" />
      </label>
      <label>Code
        <input name="code" maxlength="10" value="${esc(editingCat?.code ?? '')}" placeholder="e.g. MATH1" autocomplete="off" />
      </label>
      <p class="meta">Code: 2–10 letters or digits, unique. Codes are saved in uppercase.</p>
      <div class="dlg-actions">
        <button class="btn ghost" type="button" data-action="cat-cancel">Cancel</button>
        <button class="btn primary" type="submit">${editingCat ? 'Save changes' : 'Add category'}</button>
      </div>
    </form>`;
  catDlg.showModal();
  catBody.querySelector('input[name=name]').focus();
}

function saveCategoryForm(form) {
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const code = String(data.get('code') ?? '').trim().toUpperCase();
  if (!name) return toast('Enter a category name.', true);
  if (!CODE_RE.test(code)) return toast('Code must be 2–10 letters or digits.', true);
  if (categories.some((c) => c.code === code && c.id !== categoryEdit)) {
    return toast(`The code ${code} is already used.`, true);
  }
  if (categoryEdit) {
    categories = categories.map((c) => (c.id === categoryEdit ? { ...c, name, code } : c));
  } else {
    categories.push({ id: uid(), name, code });
  }
  categoryEdit = null;
  if (writeJSON(CATEGORIES_KEY, categories)) toast('Category saved.');
  catDlg.close();
}

async function deleteCategory(id) {
  const cat = getCategory(id);
  if (!cat) return;
  const used = quizzes.filter((q) => q.categoryId === id).length;
  if (used) {
    return toast(`"${cat.name}" is used by ${used} quiz(es). Move those quizzes to another category first.`, true);
  }
  if (!(await askConfirm({ title: 'Delete category', message: `"${cat.name}" will be removed. Quizzes must be moved first, so none are using it.`, confirmLabel: 'Delete', danger: true }))) return;
  categories = categories.filter((c) => c.id !== id);
  if (categoryEdit === id) categoryEdit = null;
  writeJSON(CATEGORIES_KEY, categories);
  renderCategories();
}

// ---------- editor ----------
let editorStep = 1; // 1 Details, 2 Settings, 3 Questions

function openEditor(quizId) {
  if (quizId && !getQuiz(quizId)) return toast('That quiz could not be found.', true);
  draft = quizId ? clone(getQuiz(quizId)) : newQuiz();
  editing = null;
  importReport = null;
  editorStep = 1;
  renderEditor();
  editorDlg.showModal();
}

function detailsStepHTML() {
  return `
    <label>Category (required)
      <select data-bind="categoryId">
        <option value="">Choose a category…</option>
        ${categories.map((c) => `<option value="${c.id}" ${draft.categoryId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
      </select>
    </label>
    ${categories.length ? '' : '<p class="warn">No categories yet. Create one on the Categories page before saving this quiz.</p>'}
    <label>Title
      <input data-bind="title" value="${esc(draft.title)}" placeholder="e.g. Biology mock test 1" />
    </label>
    <label>Description / instructions
      <textarea data-bind="description" rows="3">${esc(draft.description)}</textarea>
    </label>`;
}

function settingsStepHTML() {
  const enabled = draft.settings.enabledTypes;
  const s = draft.settings;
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
  const enabled = draft.settings.enabledTypes;
  const last = draft.questions.length - 1;
  const qList = draft.questions.length
    ? `<ol class="qlist">${draft.questions.map((q, i) => `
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

  const importBlock = importReport ? `
    <div class="notice ${importReport.errors.length ? 'warn' : 'ok'}">
      <p>Added ${importReport.added} question(s).</p>
      ${importReport.errors.length ? `<ul>${importReport.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    </div>` : '';

  return `
    <h3>Questions (${draft.questions.length})</h3>
    ${qList}
    ${editing ? questionFormHTML(editing.q, enabled) : addQuestionHTML(enabled)}
    <details class="import-box" ${importReport ? 'open' : ''}>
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
        <textarea id="import-text" rows="8">${esc(importText)}</textarea>
      </label>
      <div class="row"><button class="btn ghost" data-action="import">Import questions</button></div>
      ${importBlock}
    </details>`;
}

function renderEditor() {
  const isNew = !getQuiz(draft.id);
  const labels = ['Details', 'Settings', 'Questions'];
  const body = editorStep === 1 ? detailsStepHTML() : editorStep === 2 ? settingsStepHTML() : questionsStepHTML();
  editorBody.innerHTML = `
    <div class="dlg-head">
      <h2>${isNew ? 'Create quiz' : 'Edit quiz'}</h2>
      <button class="btn ghost small" data-action="close-editor" aria-label="Close">×</button>
    </div>
    <nav class="steps" aria-label="Quiz form steps">
      ${labels.map((label, i) => `
        <button type="button" class="step-tab" data-action="step" data-step="${i + 1}" aria-selected="${editorStep === i + 1}">${i + 1}. ${label}</button>`).join('')}
    </nav>
    <div class="dlg-body">${body}</div>
    <div class="dlg-foot">
      ${editorStep > 1 ? '<button class="btn ghost" data-action="step-prev">Back</button>' : ''}
      <span class="grow"></span>
      ${draft.status === 'published'
        ? '<button class="btn ghost" data-action="save">Save changes</button><button class="btn ghost" data-action="unpublish">Unpublish</button>'
        : '<button class="btn ghost" data-action="save">Save draft</button><button class="btn primary" data-action="publish">Publish</button>'}
      ${editorStep < 3 ? '<button class="btn primary" data-action="step-next">Next</button>' : ''}
    </div>`;
}

function saveDraft(publish) {
  if (!getCategory(draft.categoryId)) {
    editorStep = 1;
    renderEditor();
    return toast('Choose a category before saving.', true);
  }
  draft.title = draft.title.trim() || 'Untitled quiz';
  draft.updatedAt = new Date().toISOString();
  if (publish) {
    if (!draft.settings.enabledTypes.length) {
      editorStep = 2;
      renderEditor();
      return toast('Enable at least one question format first.', true);
    }
    if (!draft.questions.length) {
      editorStep = 3;
      renderEditor();
      return toast('Add at least one question before publishing.', true);
    }
    draft.status = 'published';
  }
  const idx = quizzes.findIndex((q) => q.id === draft.id);
  if (idx >= 0) quizzes[idx] = clone(draft);
  else quizzes.push(clone(draft));
  if (!saveQuizzes()) return;

  if (publish) {
    toast('Quiz published.');
    editorDlg.close();
    return;
  }
  toast('Saved.');
  renderEditor();
}

function doImport() {
  const text = importText.trim();
  if (!text) return toast('Paste some questions first.', true);
  const { questions, errors } = parseImport(text);
  draft.questions.push(...questions);
  importReport = { added: questions.length, errors };
  if (questions.length) importText = '';
  renderEditor();
}

function handleEditorChange(el) {
  if (el.dataset.role === 'type' && editing) {
    const prev = readQuestionForm(el.form, editing.q.type);
    editing.q = {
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
    const set = new Set(draft.settings.enabledTypes);
    if (el.checked) set.add(t);
    else set.delete(t);
    draft.settings.enabledTypes = Object.keys(TYPE_LABELS).filter((k) => set.has(k));
    renderEditor();
    return true;
  }
  if (el.dataset.setting) {
    const k = el.dataset.setting;
    if (el.type === 'checkbox') draft.settings[k] = el.checked;
    else if (k === 'feedbackMode') draft.settings[k] = el.value;
    else {
      const max = k === 'passMark' ? 100 : Infinity;
      draft.settings[k] = Math.min(max, Math.max(0, Number(el.value) || 0));
    }
    return true;
  }
  return false;
}

// ---------- taking a test ----------
function renderTake(id) {
  const quiz = getQuiz(id);
  if (!quiz) return notFound();
  if (quiz.status !== 'published') {
    root.innerHTML = `
      <div class="card">
        <h1>Not published yet</h1>
        <p>Publish this quiz from the editor before taking it.</p>
        <a class="btn primary" href="${BASE}edit/?id=${quiz.id}">Open editor</a>
      </div>`;
    return;
  }
  if (!quiz.questions.length) return notFound('This quiz has no questions.');

  const snapshot = clone(quiz);
  const order = snapshot.settings.shuffleQuestions
    ? shuffle(snapshot.questions.map((_, i) => i))
    : snapshot.questions.map((_, i) => i);

  const display = {};
  snapshot.questions.forEach((q) => {
    if ((q.type === 'single' || q.type === 'multiple') && snapshot.settings.shuffleOptions) {
      display[q.id] = shuffle(q.options.map((_, i) => i));
    }
    if (q.type === 'ordering') display[q.id] = shuffle(q.items.map((_, i) => i));
    if (q.type === 'matching') display[q.id] = shuffle(q.pairs.map((_, i) => i));
  });

  session = {
    quiz: snapshot,
    order,
    index: 0,
    answers: {},
    marked: {},
    display,
    checked: {},
    placed: {},
    startedAt: Date.now(),
    limitSec: (snapshot.settings.timeLimitMin || 0) * 60,
  };
  const restored = loadSession(id);
  if (restored) session = restored;
  saveSession();

  root.innerHTML = `
    ${restored ? '<div class="notice ok row">Resumed your attempt. <button class="btn small ghost" data-action="restart">Start over</button></div>' : ''}
    <div class="card take-head">
      <div>
        <h1>${esc(snapshot.title)}</h1>
        ${snapshot.description ? `<p class="instructions">${esc(snapshot.description)}</p>` : ''}
      </div>
      <div class="timer" id="timer"></div>
      <button class="btn ghost danger small" data-action="quit">Quit</button>
      <div class="progress" aria-hidden="true"><span id="progress-fill"></span></div>
    </div>
    <div class="take-layout">
      <aside class="card palette" id="palette" aria-label="Question navigator"></aside>
      <section class="card" id="qcard"></section>
    </div>
    <div class="row take-nav">
      <button class="btn ghost" data-action="prev">Previous</button>
      <button class="btn ghost" data-action="next">Next</button>
      <button class="btn ghost" data-action="mark" id="mark-btn">Mark for review</button>
      <button class="btn primary" data-action="submit">Submit test</button>
    </div>`;

  renderQuestion();
  updatePalette();
  startTimer();
}

function currentQuestion() {
  return session.quiz.questions[session.order[session.index]];
}

function answerInputsHTML(q) {
  const ans = session.answers[q.id];
  const disp = session.display[q.id];
  const prompt = `<p class="prompt">${esc(q.prompt)}</p>`;

  switch (q.type) {
    case 'single':
    case 'multiple': {
      const order = disp ?? q.options.map((_, i) => i);
      const chosen = ans || [];
      if (q.type === 'single') {
        return prompt + order.map((i) => `
        <label class="opt">
          <input type="radio" name="a" value="${i}" ${chosen.includes(i) ? 'checked' : ''} />
          <span class="opt-text">${esc(q.options[i])}</span>
        </label>`).join('');
      }
      return prompt + order.map((i) => `
        <label class="opt">
          <input type="checkbox" name="a" value="${i}" ${chosen.includes(i) ? 'checked' : ''} />
          <span class="opt-text">${esc(q.options[i])}</span>
        </label>`).join('');
    }
    case 'truefalse':
      return prompt + [['true', 'True'], ['false', 'False']].map(([v, label]) => `
        <label class="opt">
          <input type="radio" name="a" value="${v}" ${ans === (v === 'true') ? 'checked' : ''} />
          <span>${label}</span>
        </label>`).join('');
    case 'short':
      return prompt + `<input type="text" class="text-input" aria-label="Your answer" value="${esc(ans ?? '')}" />`;
    case 'fill': {
      const parts = q.prompt.split('___');
      const body = parts.map((p, i) => esc(p) + (i < parts.length - 1
        ? `<input class="gap" aria-label="Gap ${i + 1}" value="${esc((ans || [])[i] ?? '')}" />`
        : '')).join('');
      return `<p class="prompt fill">${body}</p>`;
    }
    case 'matching':
      return prompt + q.pairs.map((p, i) => `
        <div class="match-row">
          <span class="left">${esc(p.left)}</span>
          <select data-left="${i}" aria-label="Match for ${esc(p.left)}">
            <option value="">Choose…</option>
            ${disp.map((r) => `<option value="${r}" ${ans && ans[i] === r ? 'selected' : ''}>${esc(q.pairs[r].right)}</option>`).join('')}
          </select>
        </div>`).join('');
    case 'ordering': {
      const cur = ans || disp;
      return prompt + `
        <p class="meta">Use the arrows to put the items in order.</p>
        <ol class="order-list">
          ${cur.map((orig, pos) => `
            <li class="order-item">
              <span class="pos">${pos + 1}</span>
              <span class="label">${esc(q.items[orig])}</span>
              <button class="btn small ghost" data-action="move-item" data-pos="${pos}" data-dir="-1" aria-label="Move ${esc(q.items[orig])} up" ${pos === 0 ? 'disabled' : ''}>↑</button>
              <button class="btn small ghost" data-action="move-item" data-pos="${pos}" data-dir="1" aria-label="Move ${esc(q.items[orig])} down" ${pos === cur.length - 1 ? 'disabled' : ''}>↓</button>
            </li>`).join('')}
        </ol>`;
    }
    case 'essay':
      return prompt + `<textarea class="essay" rows="12" aria-label="Your answer">${esc(ans ?? '')}</textarea>`;
  }
  return prompt;
}

function renderQuestion() {
  const q = currentQuestion();
  const n = session.order.length;
  const ans = session.answers[q.id] ?? null;
  const locked = !!session.checked[q.id];
  document.getElementById('qcard').innerHTML = `
    <div class="qhead">
      <span>Question ${session.index + 1} of ${n}</span>
      <span class="meta">${TYPE_LABELS[q.type]}</span>
    </div>
    <div class="qwrap" data-qid="${q.id}">${answerInputsHTML(q)}</div>
    ${locked ? feedbackHTML(q, ans, gradeQuestion(q, ans), session.quiz.settings.showExplanations) : ''}`;
  if (locked) {
    document.querySelectorAll('#qcard .qwrap input, #qcard .qwrap select, #qcard .qwrap textarea, #qcard .qwrap button')
      .forEach((el) => { el.disabled = true; });
  }
  const markBtn = document.getElementById('mark-btn');
  markBtn.textContent = session.marked[q.id] ? 'Unmark review' : 'Mark for review';
  markBtn.setAttribute('aria-pressed', String(!!session.marked[q.id]));
}

function feedbackHTML(q, a, r, showExpl) {
  if (q.type === 'essay') {
    return `<div class="notice warn"><strong>Essays are reviewed manually.</strong>${q.answer ? `<p><strong>Marking notes:</strong> ${esc(q.answer)}</p>` : ''}</div>`;
  }
  const ok = r.status === 'correct';
  return `<div class="notice ${ok ? 'ok' : 'bad'}" role="status" tabindex="-1">
    <strong>${ok ? 'Correct' : 'Incorrect'}</strong>
    ${ok ? '' : `<p>Correct answer: ${esc(formatCorrect(q))}</p>`}
    ${showExpl && q.explanation ? `<p class="explain"><strong>Explanation:</strong> ${esc(q.explanation)}</p>` : ''}
  </div>`;
}

// On the go: reveal and lock a question's feedback. Returns true if it was revealed now.
function revealAnswer(q) {
  if (!session || session.quiz.settings.feedbackMode !== 'onTheGo' || session.checked[q.id]) return false;
  if (!isAnswered(session.answers[q.id])) return false; // unanswered questions stay open
  session.checked[q.id] = true;
  saveSession();
  return true;
}


function updatePalette() {
  const palette = document.getElementById('palette');
  if (!palette || !session) return;
  let answered = 0;
  const buttons = session.order.map((qi, pos) => {
    const q = session.quiz.questions[qi];
    const isAns = isAnswered(session.answers[q.id]);
    if (isAns) answered++;
    const wrong = !!session.checked[q.id] && gradeQuestion(q, session.answers[q.id]).status === 'incorrect';
    const cls = ['pbtn',
      pos === session.index ? 'current' : '',
      isAns ? 'answered' : '',
      wrong ? 'wrong' : '',
      session.marked[q.id] ? 'marked' : ''].join(' ');
    return `<button class="${cls}" data-action="goto" data-pos="${pos}" aria-label="Question ${pos + 1}${isAns ? ', answered' : ''}${wrong ? ', incorrect' : ''}${session.marked[q.id] ? ', marked for review' : ''}">${pos + 1}</button>`;
  }).join('');
  const total = session.order.length;
  const fill = document.getElementById('progress-fill');
  if (fill) fill.style.width = `${Math.round((answered / total) * 100)}%`;
  palette.innerHTML = `
    <h2>Questions</h2>
    <div class="pgrid">${buttons}</div>
    <p class="legend">${answered} of ${total} answered</p>
    <p class="legend">Green = answered · Orange border = marked for review</p>`;
}

function readAnswer(q, wrap) {
  switch (q.type) {
    case 'single':
    case 'multiple': {
      const vals = [...wrap.querySelectorAll('input[name="a"]:checked')].map((x) => Number(x.value));
      return vals.length ? vals : null;
    }
    case 'truefalse': {
      const c = wrap.querySelector('input[name="a"]:checked');
      return c ? c.value === 'true' : null;
    }
    case 'short': {
      const v = wrap.querySelector('input.text-input').value;
      return v.trim() ? v : null;
    }
    case 'fill': {
      const vals = [...wrap.querySelectorAll('input.gap')].map((x) => x.value);
      return vals.some((v) => v.trim()) ? vals : null;
    }
    case 'matching': {
      const vals = q.pairs.map((_, i) => {
        const s = wrap.querySelector(`select[data-left="${i}"]`);
        return s && s.value !== '' ? Number(s.value) : null;
      });
      return vals.some((v) => v !== null) ? vals : null;
    }
    case 'ordering':
      return session.answers[q.id] ?? null;
    case 'essay': {
      const v = wrap.querySelector('textarea').value;
      return v.trim() ? v : null;
    }
  }
  return null;
}

// fromChange: true for the change event (radio/select picked, text field left).
function handleTakeInput(el, fromChange = false) {
  const wrap = el.closest('[data-qid]');
  if (!wrap || !session) return;
  const q = session.quiz.questions.find((x) => x.id === wrap.dataset.qid);
  if (!q) return;
  session.answers[q.id] = readAnswer(q, wrap);
  saveSession();

  const complete =
    q.type === 'single' || q.type === 'truefalse' ||
    (q.type === 'multiple' && (session.answers[q.id] || []).length >= q.answer.length) ||
    (q.type === 'matching' && (session.answers[q.id] || []).every((v) => v !== null)) ||
    ((q.type === 'short' || q.type === 'fill') && fromChange);
  if (fromChange && complete && revealAnswer(q)) {
    renderQuestion();
    updatePalette();
    document.querySelector('#qcard [role=status]')?.focus();
    return;
  }
  updatePalette();
}

function go(pos) {
  if (!session) return;
  revealAnswer(currentQuestion());
  const max = session.order.length - 1;
  session.index = Math.min(max, Math.max(0, pos));
  saveSession();
  renderQuestion();
  updatePalette();
}

function startTimer() {
  stopTimer();
  const tick = () => {
    if (!session) return stopTimer();
    const el = document.getElementById('timer');
    if (!el) return stopTimer();
    const elapsed = Math.floor((Date.now() - session.startedAt) / 1000);
    if (session.limitSec) {
      const left = session.limitSec - elapsed;
      el.textContent = `Time left ${fmtTime(Math.max(0, left))}`;
      el.classList.toggle('low', left <= 60);
      if (left <= 0) {
        toast('Time is up. Your test has been submitted.');
        finishAttempt(true);
      }
    } else {
      el.textContent = `Elapsed ${fmtTime(elapsed)}`;
    }
  };
  tick();
  timerId = setInterval(tick, 1000);
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

async function submitTest() {
  if (!session) return;
  const unanswered = session.quiz.questions.filter((q) => !isAnswered(session.answers[q.id])).length;
  const msg = unanswered
    ? `You have ${unanswered} unanswered question(s). Submit the test anyway?`
    : 'Submit your test now? You cannot change your answers afterwards.';
  if (!(await askConfirm({ title: 'Submit test', message: msg, confirmLabel: 'Submit' }))) return;
  finishAttempt(false);
}

// ---------- grading ----------
function gradeQuestion(q, a) {
  const max = q.type === 'essay' ? 0 : 1;
  if (!isAnswered(a)) return { status: 'unanswered', earned: 0, max };
  if (q.type === 'essay') return { status: 'manual', earned: 0, max: 0 };

  let ok = false;
  switch (q.type) {
    case 'single':
    case 'multiple': {
      const want = [...q.answer].sort((x, y) => x - y).join(',');
      const got = [...new Set(a)].sort((x, y) => x - y).join(',');
      ok = want === got;
      break;
    }
    case 'truefalse': ok = a === q.answer; break;
    case 'short': ok = q.answer.some((x) => norm(x) === norm(a)); break;
    case 'fill': ok = q.answer.every((x, i) => norm(x) === norm(a[i])); break;
    case 'matching': ok = q.pairs.every((_, i) => a[i] === i); break;
    case 'ordering': ok = a.every((v, i) => v === i); break;
  }
  return { status: ok ? 'correct' : 'incorrect', earned: ok ? max : 0, max };
}

function finishAttempt(auto) {
  stopTimer();
  const s = session;
  if (!s) return;
  session = null;
  clearSession();

  const questions = s.quiz.questions;
  const results = questions.map((q) => gradeQuestion(q, s.answers[q.id] ?? null));
  const maxScore = results.reduce((t, r) => t + r.max, 0);
  const earned = results.reduce((t, r) => t + r.earned, 0);
  const percent = maxScore ? Math.round((earned / maxScore) * 100) : 0;
  const passMark = s.quiz.settings.passMark || 0;

  const attempt = {
    id: uid(),
    quizId: s.quiz.id,
    title: s.quiz.title,
    questions,
    answers: s.answers,
    results,
    earned,
    maxScore,
    percent,
    passMark,
    passed: passMark ? percent >= passMark : null,
    showExplanations: s.quiz.settings.showExplanations,
    startedAt: s.startedAt,
    finishedAt: Date.now(),
    autoSubmitted: auto,
  };

  attempts.unshift(attempt);
  attempts = attempts.slice(0, 500);
  writeJSON(ATTEMPTS_KEY, attempts);
  navigate(`result/?id=${attempt.id}`);
}

// ---------- results ----------
function formatAnswer(q, a) {
  if (!isAnswered(a)) return '';
  switch (q.type) {
    case 'single':
    case 'multiple': return a.map((i) => q.options[i]).filter((x) => x !== undefined).join(', ');
    case 'truefalse': return a ? 'True' : 'False';
    case 'short': return String(a);
    case 'fill': return a.map((x) => x ?? '').join(' | ');
    case 'matching': return q.pairs.map((p, i) => `${p.left} → ${q.pairs[a[i]]?.right ?? '(no answer)'}`).join('; ');
    case 'ordering': return a.map((i) => q.items[i]).join(' → ');
    case 'essay': return String(a);
  }
  return '';
}

function formatCorrect(q) {
  switch (q.type) {
    case 'single':
    case 'multiple': return q.answer.map((i) => q.options[i]).join(', ');
    case 'truefalse': return q.answer ? 'True' : 'False';
    case 'short': return q.answer.join(' / ');
    case 'fill': return q.answer.join(' | ');
    case 'matching': return q.pairs.map((p) => `${p.left} → ${p.right}`).join('; ');
    case 'ordering': return q.items.join(' → ');
  }
  return '';
}

const STATUS_LABELS = { correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Unanswered', manual: 'Manual review' };

function resultCardHTML(q, a, r, showExpl) {
  return `
    <section class="card result-q status-${r.status}">
      <div class="qhead">
        <strong>${esc(q.prompt)}</strong>
        <span class="badge ${r.status}">${STATUS_LABELS[r.status]}</span>
      </div>
      <p class="meta">${TYPE_LABELS[q.type]} · ${r.max ? 'Auto-marked' : 'Not auto-marked'}</p>
      <p><strong>Your answer:</strong> ${esc(formatAnswer(q, a) || '—')}</p>
      ${q.type === 'essay'
        ? (q.answer ? `<p><strong>Marking notes:</strong> ${esc(q.answer)}</p>` : '')
        : `<p><strong>Correct answer:</strong> ${esc(formatCorrect(q))}</p>`}
      ${showExpl && q.explanation ? `<p class="explain"><strong>Explanation:</strong> ${esc(q.explanation)}</p>` : ''}
    </section>`;
}

function renderResult(id) {
  const at = attempts.find((x) => x.id === id);
  if (!at) return notFound('That result could not be found.');

  const counts = { correct: 0, incorrect: 0, unanswered: 0, manual: 0 };
  at.results.forEach((r) => { counts[r.status]++; });

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${esc(at.title)}</h1>
        <p class="meta">Finished ${fmtDate(at.finishedAt)}${at.autoSubmitted ? ' · submitted automatically when time ran out' : ''}</p>
      </div>
      <div class="row">
        <a class="btn ghost" href="${BASE}">Dashboard</a>
        <a class="btn ghost" href="${BASE}history/">All results</a>
      </div>
    </div>
    <section class="card summary">
      <div class="big">${at.percent}%</div>
      <div>
        <p><strong>${at.earned} of ${at.maxScore} correct</strong></p>
        ${at.passMark ? `<span class="badge ${at.passed ? 'ok' : 'bad'}">${at.passed ? 'Passed' : 'Not passed'} (pass mark ${at.passMark}%)</span>` : ''}
        <p class="meta">Correct ${counts.correct} · Incorrect ${counts.incorrect} · Unanswered ${counts.unanswered}${counts.manual ? ` · Essays for manual review ${counts.manual}` : ''}</p>
      </div>
    </section>
    ${at.questions.map((q, i) => resultCardHTML(q, at.answers[q.id] ?? null, at.results[i], at.showExplanations)).join('')}`;
}

// ---------- history & analytics ----------
function renderHistory() {
  const total = attempts.length;
  const avg = total ? Math.round(attempts.reduce((s, a) => s + a.percent, 0) / total) : 0;
  const best = total ? Math.max(...attempts.map((a) => a.percent)) : 0;
  const withPass = attempts.filter((a) => a.passMark);
  const passRate = withPass.length
    ? Math.round((withPass.filter((a) => a.passed).length / withPass.length) * 100)
    : null;

  const byType = {};
  attempts.forEach((at) => at.results.forEach((r, i) => {
    if (!r.max) return; // essays are not auto-marked
    const t = at.questions[i].type;
    byType[t] ??= { correct: 0, total: 0 };
    byType[t].total++;
    if (r.status === 'correct') byType[t].correct++;
  }));

  root.innerHTML = `
    <div class="page-head">
      <h1>Results &amp; analytics</h1>
      ${total ? '<button class="btn danger" data-action="clear-history">Clear history</button>' : ''}
    </div>
    ${total ? `
      <section class="stats">
        <div class="card stat"><span class="meta">Tests taken</span><strong>${total}</strong></div>
        <div class="card stat"><span class="meta">Average score</span><strong>${avg}%</strong></div>
        <div class="card stat"><span class="meta">Best score</span><strong>${best}%</strong></div>
        <div class="card stat"><span class="meta">Pass rate</span><strong>${passRate === null ? '—' : `${passRate}%`}</strong></div>
      </section>
      <section class="card">
        <h2>Accuracy by question type</h2>
        <table class="table">
          <thead><tr><th>Format</th><th>Correct</th><th>Accuracy</th></tr></thead>
          <tbody>
            ${Object.entries(byType).map(([t, v]) => `
              <tr><td>${TYPE_LABELS[t]}</td><td>${v.correct} / ${v.total}</td><td>${Math.round((v.correct / v.total) * 100)}%</td></tr>`).join('')}
          </tbody>
        </table>
      </section>
      <section class="card">
        <h2>Test history</h2>
        <table class="table">
          <thead><tr><th>Test</th><th>Date</th><th>Score</th><th>Result</th><th></th></tr></thead>
          <tbody>
            ${attempts.map((a) => `
              <tr>
                <td>${esc(a.title)}</td>
                <td>${fmtDate(a.finishedAt)}</td>
                <td>${a.percent}% (${a.earned}/${a.maxScore})</td>
                <td>${a.passMark ? (a.passed ? 'Passed' : 'Not passed') : '—'}</td>
                <td><a href="${BASE}result/?id=${a.id}">View</a></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </section>`
      : '<p class="empty">No tests taken yet. Take a published quiz to see your results here.</p>'}`;
}

// ---------- navigation ----------
function notFound(message = 'That page could not be found.') {
  root.innerHTML = `
    <div class="card">
      <h1>Not found</h1>
      <p>${esc(message)}</p>
      <a class="btn ghost" href="${BASE}">Back to dashboard</a>
    </div>`;
}

function route() {
  stopTimer();
  session = null;
  const page = location.pathname.slice(BASE.length).replace(/\/+$/, '').split('/')[0];
  const id = new URLSearchParams(location.search).get('id') || '';
  document.body.classList.toggle('page-take', page === 'take');

  if (page === 'take') return renderTake(id);
  if (page === 'result') return renderResult(id);
  if (page === 'history') return renderHistory();
  if (page === 'categories') return renderCategories();
  if (page === 'edit' && !getQuiz(id)) return notFound();
  renderDashboard();
  if (page === 'new') return openEditor(null);
  if (page === 'edit') return openEditor(id);
}

// ---------- events ----------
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
    case 'cat-cancel': return catDlg.close();
    case 'new-quiz': return openEditor(null);
    case 'edit-quiz': return openEditor(id);
    case 'close-editor': return editorDlg.close();
    case 'step': editorStep = Number(el.dataset.step); return renderEditor();
    case 'step-next': editorStep = Math.min(3, editorStep + 1); return renderEditor();
    case 'step-prev': editorStep = Math.max(1, editorStep - 1); return renderEditor();
    case 'cat-delete': return deleteCategory(id);

    // editor
    case 'save': return saveDraft(false);
    case 'publish': return saveDraft(true);
    case 'unpublish':
      if (!(await askConfirm({ title: 'Unpublish quiz', message: 'Students will no longer be able to take it until you publish it again.', confirmLabel: 'Unpublish', danger: true }))) return;
      draft.status = 'draft';
      return saveDraft(false);
    case 'add-q':
      editing = { idx: -1, q: blankQuestion(draft.settings.enabledTypes[0]) };
      return renderEditor();
    case 'edit-q':
      editing = { idx, q: clone(draft.questions[idx]) };
      return renderEditor();
    case 'cancel-q':
      editing = null;
      return renderEditor();
    case 'del-q':
      if (!(await askConfirm({ title: 'Delete question', message: 'This question will be removed from the quiz.', confirmLabel: 'Delete', danger: true }))) return;
      draft.questions.splice(idx, 1);
      if (editing && editing.idx === idx) editing = null;
      else if (editing && editing.idx > idx) editing.idx--;
      return renderEditor();
    case 'move-q': {
      const to = idx + Number(el.dataset.dir);
      if (to < 0 || to >= draft.questions.length) return;
      [draft.questions[idx], draft.questions[to]] = [draft.questions[to], draft.questions[idx]];
      return renderEditor();
    }
    case 'import': return doImport();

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
      quizzes.push(copy);
      if (saveQuizzes()) toast('Quiz duplicated as a draft.');
      return renderDashboard();
    }
    case 'export': {
      const q = getQuiz(id);
      if (!q) return;
      downloadJSON(`${slugify(q.title)}.json`, { format: 'mocktest-quiz', version: 1, quiz: q });
      return;
    }
    case 'delete': {
      const q = getQuiz(id);
      if (!q) return;
      if (!(await askConfirm({ title: 'Delete quiz', message: `"${q.title || 'Untitled quiz'}" and its results will be removed. This cannot be undone.`, confirmLabel: 'Delete', danger: true }))) return;
      quizzes = quizzes.filter((x) => x.id !== id);
      saveQuizzes();
      return renderDashboard();
    }

    // history
    case 'clear-history':
      if (!(await askConfirm({ title: 'Clear history', message: 'All test results will be deleted. This cannot be undone.', confirmLabel: 'Clear history', danger: true }))) return;
      attempts = [];
      writeJSON(ATTEMPTS_KEY, attempts);
      return renderHistory();

    // taking a test
    case 'prev': if (session) go(session.index - 1); return;
    case 'next': if (session) go(session.index + 1); return;
    case 'goto': if (session) go(Number(el.dataset.pos)); return;
    case 'quit': {
      if (!session) return;
      if (!(await askConfirm({ title: 'Quit test', message: 'Your answers will be discarded. This attempt cannot be resumed.', confirmLabel: 'Quit', danger: true }))) return;
      clearSession();
      session = null; // clear first so the unsaved-changes warning does not fire
      return navigate('');
    }
    case 'restart': {
      if (!session) return;
      if (!(await askConfirm({ title: 'Start over', message: 'Your current answers will be lost and the timer restarts.', confirmLabel: 'Start over', danger: true }))) return;
      const qid = session.quiz.id;
      clearSession();
      session = null;
      return renderTake(qid);
    }
    case 'mark': {
      if (!session) return;
      const q = currentQuestion();
      session.marked[q.id] = !session.marked[q.id];
      saveSession();
      renderQuestion();
      updatePalette();
      return;
    }
    case 'move-item': {
      if (!session) return;
      const q = currentQuestion();
      const cur = [...(session.answers[q.id] ?? session.display[q.id])];
      const pos = Number(el.dataset.pos);
      const to = pos + Number(el.dataset.dir);
      if (to < 0 || to >= cur.length) return;
      session.placed = session.placed || {};
      session.placed[q.id] = [...new Set([...(session.placed[q.id] || []), cur[pos], cur[to]])];
      [cur[pos], cur[to]] = [cur[to], cur[pos]];
      session.answers[q.id] = cur;
      saveSession();
      if (q.type === 'ordering' && session.placed[q.id].length === q.items.length && revealAnswer(q)) {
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
      if (session) submitTest();
      return;
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'cat-form') {
    e.preventDefault();
    return saveCategoryForm(e.target);
  }
  if (e.target.id !== 'qform' || !editing) return;
  e.preventDefault();
  const q = readQuestionForm(e.target, editing.q.type);
  const err = validateQuestion(q);
  if (err) return toast(err, true);
  if (editing.idx < 0) draft.questions.push(q);
  else draft.questions[editing.idx] = q;
  editing = null;
  renderEditor();
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.bind && draft) {
    draft[el.dataset.bind] = el.value;
    return;
  }
  if (el.dataset.role === 'search') {
    search = el.value;
    return renderQuizList();
  }
  if (el.id === 'import-text') {
    importText = el.value;
    return;
  }
  if (el.closest('#qcard')) handleTakeInput(el);
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'import-quiz') return importQuizFile(el.files[0]);
  if (el.dataset.role === 'category-filter') {
    categoryFilter = el.value;
    return renderQuizList();
  }
  if (el.dataset.bind && draft) {
    draft[el.dataset.bind] = el.value;
    return;
  }
  if (draft && handleEditorChange(el)) return;
  if (el.closest('#qcard')) handleTakeInput(el, true);
});

document.addEventListener('keydown', (e) => {
  if (!session || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') go(session.index + 1);
  else if (e.key === 'ArrowLeft') go(session.index - 1);
});

function markActiveNav() {
  const here = location.pathname.replace(/\/?$/, '/');
  document.querySelectorAll('.topbar nav a').forEach((a) => {
    const target = new URL(a.href).pathname.replace(/\/?$/, '/');
    const active = target === here || (target !== BASE && here.startsWith(target));
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}
buildDialogs();
markActiveNav();
route();
