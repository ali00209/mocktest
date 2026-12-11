import { ATTEMPTS_KEY, BASE, TYPE_LABELS, navigate } from './config.js';
import { root, toast, notFound } from './dom.js';
import { state, getQuiz } from './state.js';
import { saveSession, loadSession, clearSession } from './session.js';
import { askConfirm } from './dialogs.js';
import { writeJSON } from './storage.js';
import { uid, esc, clone, shuffle, fmtTime, norm, isAnswered } from './utils.js';
import { formatCorrect } from './format.js';

let timerId = null;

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

  state.session = {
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
  if (restored) state.session = restored;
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
  return state.session.quiz.questions[state.session.order[state.session.index]];
}

function answerInputsHTML(q) {
  const ans = state.session.answers[q.id];
  const disp = state.session.display[q.id];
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
  const n = state.session.order.length;
  const ans = state.session.answers[q.id] ?? null;
  const locked = !!state.session.checked[q.id];
  document.getElementById('qcard').innerHTML = `
    <div class="qhead">
      <span>Question ${state.session.index + 1} of ${n}</span>
      <span class="meta">${TYPE_LABELS[q.type]}</span>
    </div>
    <div class="qwrap" data-qid="${q.id}">${answerInputsHTML(q)}</div>
    ${locked ? feedbackHTML(q, ans, gradeQuestion(q, ans), state.session.quiz.settings.showExplanations) : ''}`;
  if (locked) {
    document.querySelectorAll('#qcard .qwrap input, #qcard .qwrap select, #qcard .qwrap textarea, #qcard .qwrap button')
      .forEach((el) => { el.disabled = true; });
  }
  const markBtn = document.getElementById('mark-btn');
  markBtn.textContent = state.session.marked[q.id] ? 'Unmark review' : 'Mark for review';
  markBtn.setAttribute('aria-pressed', String(!!state.session.marked[q.id]));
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
  if (!state.session || state.session.quiz.settings.feedbackMode !== 'onTheGo' || state.session.checked[q.id]) return false;
  if (!isAnswered(state.session.answers[q.id])) return false; // unanswered questions stay open
  state.session.checked[q.id] = true;
  saveSession();
  return true;
}


function updatePalette() {
  const palette = document.getElementById('palette');
  if (!palette || !state.session) return;
  let answered = 0;
  const buttons = state.session.order.map((qi, pos) => {
    const q = state.session.quiz.questions[qi];
    const isAns = isAnswered(state.session.answers[q.id]);
    if (isAns) answered++;
    const wrong = !!state.session.checked[q.id] && gradeQuestion(q, state.session.answers[q.id]).status === 'incorrect';
    const cls = ['pbtn',
      pos === state.session.index ? 'current' : '',
      isAns ? 'answered' : '',
      wrong ? 'wrong' : '',
      state.session.marked[q.id] ? 'marked' : ''].join(' ');
    return `<button class="${cls}" data-action="goto" data-pos="${pos}" aria-label="Question ${pos + 1}${isAns ? ', answered' : ''}${wrong ? ', incorrect' : ''}${state.session.marked[q.id] ? ', marked for review' : ''}">${pos + 1}</button>`;
  }).join('');
  const total = state.session.order.length;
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
      return state.session.answers[q.id] ?? null;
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
  if (!wrap || !state.session) return;
  const q = state.session.quiz.questions.find((x) => x.id === wrap.dataset.qid);
  if (!q) return;
  state.session.answers[q.id] = readAnswer(q, wrap);
  saveSession();

  const complete =
    q.type === 'single' || q.type === 'truefalse' ||
    (q.type === 'multiple' && (state.session.answers[q.id] || []).length >= q.answer.length) ||
    (q.type === 'matching' && (state.session.answers[q.id] || []).every((v) => v !== null)) ||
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
  if (!state.session) return;
  revealAnswer(currentQuestion());
  const max = state.session.order.length - 1;
  state.session.index = Math.min(max, Math.max(0, pos));
  saveSession();
  renderQuestion();
  updatePalette();
}

function startTimer() {
  stopTimer();
  const tick = () => {
    if (!state.session) return stopTimer();
    const el = document.getElementById('timer');
    if (!el) return stopTimer();
    const elapsed = Math.floor((Date.now() - state.session.startedAt) / 1000);
    if (state.session.limitSec) {
      const left = state.session.limitSec - elapsed;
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
  if (!state.session) return;
  const unanswered = state.session.quiz.questions.filter((q) => !isAnswered(state.session.answers[q.id])).length;
  const msg = unanswered
    ? `You have ${unanswered} unanswered question(s). Submit the test anyway?`
    : 'Submit your test now? You cannot change your answers afterwards.';
  if (!(await askConfirm({ title: 'Submit test', message: msg, confirmLabel: 'Submit' }))) return;
  finishAttempt(false);
}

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
  const s = state.session;
  if (!s) return;
  state.session = null;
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

  state.attempts.unshift(attempt);
  state.attempts = state.attempts.slice(0, 500);
  writeJSON(ATTEMPTS_KEY, state.attempts);
  navigate(`result/?id=${attempt.id}`);
}

export { renderTake, stopTimer, currentQuestion, renderQuestion, updatePalette, handleTakeInput, go, submitTest, revealAnswer };
