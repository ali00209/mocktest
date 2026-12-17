import { BASE, TYPE_LABELS } from './config.js';
import { cloneTemplate } from './dom.js';
import { state, getQuiz, getCategory } from './state.js';
import { fmtDate } from './utils.js';
import { categoryColor, iconKey, iconSvg } from './categories.js';

function summarize(attempts) {
  const total = attempts.length;
  const average = Math.round(attempts.reduce((s, a) => s + a.percent, 0) / total);
  const best = Math.max(...attempts.map((a) => a.percent));
  const withPass = attempts.filter((a) => a.passMark);
  const passRate = withPass.length
    ? Math.round((withPass.filter((a) => a.passed).length / withPass.length) * 100)
    : null;
  return { total, average, best, passRate };
}

function buildCategorySection(cat, attempts) {
  const section = cloneTemplate('history-category-template');
  const field = (name) => section.querySelector(`[data-field="${name}"]`);

  if (cat) {
    section.style.setProperty('--cat-color', categoryColor(cat));
    field('icon').replaceChildren(iconSvg(iconKey(cat)));
    field('name').textContent = cat.name;
    field('code').textContent = cat.code;
    field('open').href = `${BASE}category/?id=${cat.id}`;
  } else {
    field('icon').replaceChildren(iconSvg('book'));
    field('name').textContent = 'Uncategorized';
    field('code').remove();
    field('open').remove();
  }

  const stats = summarize(attempts);
  field('total').textContent = String(stats.total);
  field('average').textContent = `${stats.average}%`;
  field('best').textContent = `${stats.best}%`;
  field('pass').textContent = stats.passRate === null ? '—' : `${stats.passRate}%`;

  // Per-quiz analytics within this category (attempts are newest-first).
  const byQuiz = new Map();
  attempts.forEach((a) => {
    const key = a.quizId || a.title || 'untitled';
    if (!byQuiz.has(key)) byQuiz.set(key, []);
    byQuiz.get(key).push(a);
  });

  field('quiz-rows').replaceChildren(...[...byQuiz.values()].map((list) => {
    const latest = list[0];
    const qStats = summarize(list);
    const quiz = latest.quizId ? getQuiz(latest.quizId) : null;
    const row = cloneTemplate('quiz-stat-row-template');
    row.querySelector('[data-field="title"]').textContent = quiz?.title || latest.title || 'Untitled quiz';
    row.querySelector('[data-field="attempts"]').textContent = String(qStats.total);
    row.querySelector('[data-field="latest"]').textContent = `${latest.percent}%`;
    row.querySelector('[data-field="average"]').textContent = `${qStats.average}%`;
    row.querySelector('[data-field="best"]').textContent = `${qStats.best}%`;
    row.querySelector('[data-field="pass"]').textContent = qStats.passRate === null ? '—' : `${qStats.passRate}%`;
    return row;
  }));

  // Accuracy by question type within this category.
  const byType = {};
  attempts.forEach((at) => at.results.forEach((r, i) => {
    if (!r.max) return; // essays are not auto-marked
    const t = at.questions[i].type;
    byType[t] ??= { correct: 0, total: 0 };
    byType[t].total++;
    if (r.status === 'correct') byType[t].correct++;
  }));

  const typeEntries = Object.entries(byType);
  if (typeEntries.length) {
    field('type-rows').replaceChildren(...typeEntries.map(([t, v]) => {
      const row = cloneTemplate('type-row-template');
      row.querySelector('[data-field="type"]').textContent = TYPE_LABELS[t] || t;
      row.querySelector('[data-field="correct"]').textContent = `${v.correct} / ${v.total}`;
      row.querySelector('[data-field="accuracy"]').textContent = `${Math.round((v.correct / v.total) * 100)}%`;
      return row;
    }));
  } else {
    field('type-section').remove();
  }

  // Test history within this category.
  field('attempt-rows').replaceChildren(...attempts.map((a) => {
    const row = cloneTemplate('attempt-row-template');
    row.querySelector('[data-field="title"]').textContent = a.title;
    row.querySelector('[data-field="date"]').textContent = fmtDate(a.finishedAt);
    row.querySelector('[data-field="score"]').textContent = `${a.percent}% (${a.earned}/${a.maxScore})`;
    const res = row.querySelector('[data-field="result"]');
    if (a.passMark) {
      res.textContent = a.passed ? 'Passed' : 'Not passed';
      res.classList.add(a.passed ? 'ok' : 'bad');
    } else {
      res.textContent = '—';
    }
    const view = row.querySelector('[data-field="view"]');
    view.href = `${BASE}result/?id=${a.id}`;
    return row;
  }));

  return section;
}

// The page markup comes from HistoryView.astro; this fills in the figures and category sections.
function renderHistory() {
  const total = state.attempts.length;
  const hasAttempts = total > 0;
  document.getElementById('clear-history').hidden = !hasAttempts;
  document.getElementById('history-content').hidden = !hasAttempts;
  document.getElementById('history-empty').hidden = hasAttempts;
  if (!hasAttempts) return;

  const overall = summarize(state.attempts);
  document.getElementById('stat-total').textContent = String(overall.total);
  document.getElementById('stat-average').textContent = `${overall.average}%`;
  document.getElementById('stat-best').textContent = `${overall.best}%`;
  document.getElementById('stat-pass').textContent = overall.passRate === null ? '—' : `${overall.passRate}%`;

  const grouped = new Map();
  const uncategorized = [];
  state.attempts.forEach((a) => {
    const catId = a.categoryId || getQuiz(a.quizId)?.categoryId || '';
    const cat = catId ? getCategory(catId) : null;
    if (cat) {
      if (!grouped.has(cat.id)) grouped.set(cat.id, []);
      grouped.get(cat.id).push(a);
    } else {
      uncategorized.push(a);
    }
  });

  const sections = [];
  state.categories.forEach((cat) => {
    const list = grouped.get(cat.id);
    if (list?.length) sections.push(buildCategorySection(cat, list));
  });
  if (uncategorized.length) sections.push(buildCategorySection(null, uncategorized));

  document.getElementById('history-categories').replaceChildren(...sections);
}

export { renderHistory };
