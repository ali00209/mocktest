import { BASE, TYPE_LABELS } from './config.js';
import { notFound, cloneTemplate } from './dom.js';
import { state, getQuiz, getCategory } from './state.js';
import { fmtDate } from './utils.js';
import { formatAnswer, formatCorrect } from './format.js';

const STATUS_LABELS = { correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Unanswered', manual: 'Manual review' };

// Copies the question template in ResultView.astro and fills it for one answer.
function resultCardNode(q, a, r, showExpl) {
  const node = cloneTemplate('result-question-template');
  node.classList.add(`status-${r.status}`);
  const field = (name) => node.querySelector(`[data-field="${name}"]`);

  field('prompt').textContent = q.prompt;
  const status = field('status');
  status.classList.add(r.status);
  status.textContent = STATUS_LABELS[r.status];
  field('kind').textContent = `${TYPE_LABELS[q.type]} · ${r.max ? 'Auto-marked' : 'Not auto-marked'}`;
  field('answer').textContent = formatAnswer(q, a) || '—';

  const expected = field('expected');
  if (q.type === 'essay') {
    if (q.answer) {
      field('expected-label').textContent = 'Marking notes:';
      field('expected-value').textContent = q.answer;
    } else {
      expected.remove();
    }
  } else {
    field('expected-label').textContent = 'Correct answer:';
    field('expected-value').textContent = formatCorrect(q);
  }

  if (showExpl && q.explanation) field('explanation-text').textContent = q.explanation;
  else field('explanation').remove();
  return node;
}

// The page markup comes from ResultView.astro; this fills it in for one attempt.
function renderResult(id) {
  const at = state.attempts.find((x) => x.id === id);
  if (!at) return notFound('That result could not be found.');
  state.resultView = { attempt: at, index: 0 };

  const counts = { correct: 0, incorrect: 0, unanswered: 0, manual: 0 };
  at.results.forEach((r) => { counts[r.status]++; });

  document.getElementById('result-title').textContent = at.title;
  const catId = at.categoryId || getQuiz(at.quizId)?.categoryId;
  const cat = catId ? getCategory(catId) : null;
  const back = document.getElementById('result-back');
  if (back) {
    if (cat) {
      back.href = `${BASE}category/?id=${cat.id}`;
      document.getElementById('result-back-label').textContent = `Back to ${cat.name}`;
      back.hidden = false;
    } else {
      back.hidden = true;
    }
  }
  document.getElementById('result-finished').textContent =
    `Finished ${fmtDate(at.finishedAt)}${at.autoSubmitted ? ' · submitted automatically when time ran out' : ''}`;
  document.getElementById('result-percent').textContent = `${at.percent}%`;
  document.getElementById('result-score').textContent = `${at.earned} of ${at.maxScore} correct`;

  const pass = document.getElementById('result-pass');
  if (at.passMark) {
    pass.textContent = `${at.passed ? 'Passed' : 'Not passed'} (pass mark ${at.passMark}%)`;
    pass.classList.add(at.passed ? 'ok' : 'bad');
  } else {
    pass.remove();
  }

  document.getElementById('result-counts').textContent =
    `Correct ${counts.correct} · Incorrect ${counts.incorrect} · Unanswered ${counts.unanswered}${counts.manual ? ` · Essays for manual review ${counts.manual}` : ''}`;

  const total = at.questions.length;
  document.getElementById('result-goto').max = String(total);
  document.getElementById('result-total').textContent = `of ${total}`;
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
  if (card) card.replaceChildren(resultCardNode(q, at.answers[q.id] ?? null, r, at.showExplanations));
}

export { renderResult, moveResult, moveResultIncorrect, jumpToResultQuestion };
