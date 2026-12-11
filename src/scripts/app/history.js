import { BASE, TYPE_LABELS } from './config.js';
import { root } from './dom.js';
import { state } from './state.js';
import { esc, fmtDate } from './utils.js';

function renderHistory() {
  const total = state.attempts.length;
  const avg = total ? Math.round(state.attempts.reduce((s, a) => s + a.percent, 0) / total) : 0;
  const best = total ? Math.max(...state.attempts.map((a) => a.percent)) : 0;
  const withPass = state.attempts.filter((a) => a.passMark);
  const passRate = withPass.length
    ? Math.round((withPass.filter((a) => a.passed).length / withPass.length) * 100)
    : null;

  const byType = {};
  state.attempts.forEach((at) => at.results.forEach((r, i) => {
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
            ${state.attempts.map((a) => `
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

export { renderHistory };
