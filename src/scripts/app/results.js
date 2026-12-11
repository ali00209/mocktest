import { TYPE_LABELS } from './config.js';
import { root, notFound } from './dom.js';
import { state } from './state.js';
import { esc, fmtDate } from './utils.js';
import { formatAnswer, formatCorrect } from './format.js';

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
  const at = state.attempts.find((x) => x.id === id);
  if (!at) return notFound('That result could not be found.');
  state.resultView = { attempt: at, index: 0 };

  const counts = { correct: 0, incorrect: 0, unanswered: 0, manual: 0 };
  at.results.forEach((r) => { counts[r.status]++; });

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>${esc(at.title)}</h1>
        <p class="meta">Finished ${fmtDate(at.finishedAt)}${at.autoSubmitted ? ' · submitted automatically when time ran out' : ''}</p>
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
    <section id="result-viewer" aria-live="polite"></section>`;
  renderResultCard();
}

function resultIncorrectIndexes() {
  return state.resultView.attempt.results
    .map((r, i) => (r.status === 'incorrect' ? i : -1))
    .filter((i) => i >= 0);
}

function moveResult(dir) {
  if (!state.resultView) return;
  const total = state.resultView.attempt.questions.length;
  state.resultView.index = Math.min(total - 1, Math.max(0, state.resultView.index + dir));
  renderResultCard();
}

function moveResultIncorrect(dir) {
  if (!state.resultView) return;
  const list = resultIncorrectIndexes();
  if (!list.length) return;
  const next = dir > 0
    ? list.find((i) => i > state.resultView.index) ?? list[0]
    : [...list].reverse().find((i) => i < state.resultView.index) ?? list[list.length - 1];
  state.resultView.index = next;
  renderResultCard();
}

function jumpToResultQuestion(value) {
  if (!state.resultView) return;
  const total = state.resultView.attempt.questions.length;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return;
  state.resultView.index = Math.min(total, Math.max(1, n)) - 1;
  renderResultCard();
}

function renderResultCard() {
  const viewer = document.getElementById('result-viewer');
  if (!viewer || !state.resultView) return;
  const at = state.resultView.attempt;
  const total = at.questions.length;
  const index = state.resultView.index;
  const q = at.questions[index];
  const r = at.results[index];
  const incorrect = resultIncorrectIndexes();

  if (!document.getElementById('result-card')) {
    viewer.innerHTML = `
      <div class="result-controls">
        <div class="row result-nav">
          <button class="btn ghost" data-action="result-prev">Previous</button>
          <button class="btn ghost" data-action="result-next">Next</button>
        </div>
        <div class="row result-nav">
          <button class="btn ghost" data-action="result-incorrect-prev">Previous incorrect</button>
          <button class="btn ghost" data-action="result-incorrect-next">Next incorrect</button>
        </div>
        <form class="result-jump" id="result-goto-form" novalidate>
          <label for="result-goto">Question</label>
          <input id="result-goto" type="number" min="1" max="${total}" inputmode="numeric" value="${index + 1}" />
          <span class="meta">of ${total}</span>
          <button class="btn small" type="submit">Go</button>
        </form>
      </div>
      <div id="result-card"></div>`;
  }

  const setDisabled = (action, value) => {
    const el = document.querySelector(`[data-action="${action}"]`);
    if (el) el.disabled = value;
  };
  const input = document.getElementById('result-goto');
  if (input) input.value = String(index + 1);
  setDisabled('result-prev', index === 0);
  setDisabled('result-next', index === total - 1);
  setDisabled('result-incorrect-prev', !incorrect.length);
  setDisabled('result-incorrect-next', !incorrect.length);

  const card = document.getElementById('result-card');
  if (card) card.innerHTML = resultCardHTML(q, at.answers[q.id] ?? null, r, at.showExplanations);
}

export { renderResult, moveResult, moveResultIncorrect, jumpToResultQuestion };
