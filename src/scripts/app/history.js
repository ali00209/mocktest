import { BASE, TYPE_LABELS } from './config.js';
import { cloneTemplate } from './dom.js';
import { state } from './state.js';
import { fmtDate } from './utils.js';

// The page markup comes from HistoryView.astro; this fills in the figures and rows.
function renderHistory() {
  const total = state.attempts.length;
  const hasAttempts = total > 0;
  document.getElementById('clear-history').hidden = !hasAttempts;
  document.getElementById('history-content').hidden = !hasAttempts;
  document.getElementById('history-empty').hidden = hasAttempts;
  if (!hasAttempts) return;

  const avg = Math.round(state.attempts.reduce((s, a) => s + a.percent, 0) / total);
  const best = Math.max(...state.attempts.map((a) => a.percent));
  const withPass = state.attempts.filter((a) => a.passMark);
  const passRate = withPass.length
    ? Math.round((withPass.filter((a) => a.passed).length / withPass.length) * 100)
    : null;

  document.getElementById('stat-total').textContent = String(total);
  document.getElementById('stat-average').textContent = `${avg}%`;
  document.getElementById('stat-best').textContent = `${best}%`;
  document.getElementById('stat-pass').textContent = passRate === null ? '—' : `${passRate}%`;

  const byType = {};
  state.attempts.forEach((at) => at.results.forEach((r, i) => {
    if (!r.max) return; // essays are not auto-marked
    const t = at.questions[i].type;
    byType[t] ??= { correct: 0, total: 0 };
    byType[t].total++;
    if (r.status === 'correct') byType[t].correct++;
  }));

  document.getElementById('type-rows').replaceChildren(...Object.entries(byType).map(([t, v]) => {
    const row = cloneTemplate('type-row-template');
    row.querySelector('[data-field="type"]').textContent = TYPE_LABELS[t];
    row.querySelector('[data-field="correct"]').textContent = `${v.correct} / ${v.total}`;
    row.querySelector('[data-field="accuracy"]').textContent = `${Math.round((v.correct / v.total) * 100)}%`;
    return row;
  }));

  document.getElementById('attempt-rows').replaceChildren(...state.attempts.map((a) => {
    const row = cloneTemplate('attempt-row-template');
    row.querySelector('[data-field="title"]').textContent = a.title;
    row.querySelector('[data-field="date"]').textContent = fmtDate(a.finishedAt);
    row.querySelector('[data-field="score"]').textContent = `${a.percent}% (${a.earned}/${a.maxScore})`;
    row.querySelector('[data-field="result"]').textContent = a.passMark ? (a.passed ? 'Passed' : 'Not passed') : '—';
    const view = row.querySelector('[data-field="view"]');
    view.href = `${BASE}result/?id=${a.id}`;
    return row;
  }));
}

export { renderHistory };
