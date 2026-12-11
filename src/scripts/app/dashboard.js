import { BASE } from './config.js';
import { root, toast } from './dom.js';
import { state, getCategory, saveQuizzes } from './state.js';
import { loadSession } from './session.js';
import { newQuiz, validateQuestion } from './models.js';
import { uid, esc, fmtDate } from './utils.js';
import { categoryIcon } from './categories.js';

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
        <input type="search" data-role="search" value="${esc(state.search)}" placeholder="Search by title" />
      </label>
      <label>Category
        <select data-role="category-filter">
          <option value="">All categories</option>
          ${state.categories.map((c) => `<option value="${c.id}" ${state.categoryFilter === c.id ? 'selected' : ''}>${esc(categoryIcon(c))} ${esc(c.name)} (${esc(c.code)})</option>`).join('')}
        </select>
      </label>
    </div>
    <div id="quiz-list" class="grid-cards"></div>`;
  renderQuizList();
}

function renderQuizList() {
  const list = document.getElementById('quiz-list');
  if (!list) return;
  const f = state.search.trim().toLowerCase();
  const items = state.quizzes
    .filter((q) => !f || (q.title || '').toLowerCase().includes(f))
    .filter((q) => !state.categoryFilter || q.categoryId === state.categoryFilter)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = state.quizzes.length ? 'No quizzes match your filters.' : 'No quizzes yet. Create your first quiz.';
    list.replaceChildren(empty);
    return;
  }

  const template = document.getElementById('quiz-card-template');
  list.replaceChildren(...items.map((q) => fillQuizCard(template, q)));
}

// Clones the Astro-rendered card template and fills it with one quiz's data.
function fillQuizCard(template, q) {
  const card = template.content.firstElementChild.cloneNode(true);
  const field = (name) => card.querySelector(`[data-field="${name}"]`);
  const cat = getCategory(q.categoryId);
  const published = q.status === 'published';

  field('title').textContent = q.title || 'Untitled quiz';

  const status = field('status');
  status.classList.add(q.status);
  status.textContent = published ? 'Published' : 'Draft';

  const categoryLine = field('category');
  if (cat) {
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = categoryIcon(cat);
    const code = document.createElement('span');
    code.className = 'badge';
    code.textContent = cat.code;
    categoryLine.append(icon, ' ', code, ` ${cat.name}`);
  } else {
    const warn = document.createElement('span');
    warn.className = 'warn';
    warn.textContent = 'No category';
    categoryLine.append(warn);
  }

  const limit = q.settings.timeLimitMin ? `${q.settings.timeLimitMin} min` : 'No time limit';
  field('summary').textContent = `${q.questions.length} question(s) · ${limit} · Updated ${fmtDate(q.updatedAt)}`;

  const description = field('description');
  if (q.description) description.textContent = q.description;
  else description.remove();

  const take = field('take');
  if (published) {
    take.href = `${BASE}take/?id=${q.id}`;
    take.textContent = loadSession(q.id) ? 'Resume' : 'Take test';
  } else {
    take.remove();
  }

  card.querySelectorAll('[data-action]').forEach((btn) => { btn.dataset.id = q.id; });
  return card;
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
    state.quizzes.push(quiz);
    if (saveQuizzes()) toast('Quiz imported as a draft.');
    renderDashboard();
  } catch (err) {
    toast(`Import failed: ${err.message}`, true);
  }
}

export { renderDashboard, renderQuizList, downloadJSON, importQuizFile, slugify };
