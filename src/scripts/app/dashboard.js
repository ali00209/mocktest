import { BASE } from './config.js';
import { root, toast } from './dom.js';
import { state, getCategory, saveQuizzes } from './state.js';
import { loadSession } from './session.js';
import { newQuiz, validateQuestion } from './models.js';
import { uid, esc, fmtDate } from './utils.js';
import { hasSyncFile, syncStatusText, syncSupported } from './sync.js';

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
          ${state.categories.map((c) => `<option value="${c.id}" ${state.categoryFilter === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
        </select>
      </label>
    </div>
    <div id="quiz-list" class="grid-cards"></div>
    <section class="card sync-card">
      <h2>Sync across devices</h2>
      <p class="meta">Keep this browser and another device in step with one backup file. Choose a file inside a folder your cloud drive already syncs (Dropbox, Google Drive, iCloud, Syncthing…). The app only writes to that file; your cloud drive does the copying.</p>
      <div class="row wrap">
        <button class="btn ghost" data-action="backup-download">Download backup</button>
        <label class="btn ghost file-btn">Restore backup<input type="file" accept="application/json,.json" data-role="restore-backup" class="sr-only" /></label>
        ${syncSupported() ? `<button class="btn ghost" data-action="sync-choose">${hasSyncFile() ? 'Change sync file…' : 'Choose sync file…'}</button>` : ''}
        ${hasSyncFile() ? '<button class="btn ghost" data-action="sync-now">Sync now</button>' : ''}
      </div>
      <p class="meta" id="sync-status">${esc(syncStatusText())}</p>
    </section>`;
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
    list.innerHTML = `<p class="empty">${state.quizzes.length ? 'No quizzes match your filters.' : 'No quizzes yet. Create your first quiz.'}</p>`;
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
    state.quizzes.push(quiz);
    if (saveQuizzes()) toast('Quiz imported as a draft.');
    renderDashboard();
  } catch (err) {
    toast(`Import failed: ${err.message}`, true);
  }
}

export { renderDashboard, renderQuizList, downloadJSON, importQuizFile, slugify };
