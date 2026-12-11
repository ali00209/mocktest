import { ATTEMPTS_KEY, BASE, TYPE_LABELS, navigate } from './config.js';
import { root, toast, notFound } from './dom.js';
import { state, getQuiz } from './state.js';
import { saveSession, loadSession, clearSession } from './session.js';
import { askConfirm } from './dialogs.js';
import { writeJSON } from './storage.js';
import { uid, clone, shuffle, fmtTime, norm, isAnswered } from './utils.js';
import { formatCorrect } from './format.js';

let timerId = null;

// Copies one of the question templates in TakeTemplates.astro.
function fromTemplate(id) {
  return document.getElementById(id).content.firstElementChild.cloneNode(true);
}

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

  // The page markup comes from TakeView.astro. Fill in this quiz's details.
  document.getElementById('resume-notice').hidden = !restored;
  document.getElementById('take-title').textContent = snapshot.title;
  const description = document.getElementById('take-description');
  description.hidden = !snapshot.description;
  description.textContent = snapshot.description || '';

  renderQuestion();
  updatePalette();
  startTimer();
}

function currentQuestion() {
  return state.session.quiz.questions[state.session.order[state.session.index]];
}

function promptNode(q) {
  const p = fromTemplate('tpl-prompt');
  p.textContent = q.prompt;
  return p;
}

// The question's answer controls, in the order they should appear.
function answerNodes(q) {
  const ans = state.session.answers[q.id];
  const disp = state.session.display[q.id];
  const nodes = q.type === 'fill' ? [] : [promptNode(q)];

  switch (q.type) {
    case 'single':
    case 'multiple': {
      const order = disp ?? q.options.map((_, i) => i);
      const chosen = ans || [];
      order.forEach((i) => {
        const node = fromTemplate('tpl-choice');
        const input = node.querySelector('input');
        input.type = q.type === 'single' ? 'radio' : 'checkbox';
        input.value = i;
        input.checked = chosen.includes(i);
        node.querySelector('.opt-text').textContent = q.options[i];
        nodes.push(node);
      });
      return nodes;
    }
    case 'truefalse':
      [['true', 'True'], ['false', 'False']].forEach(([value, label]) => {
        const node = fromTemplate('tpl-tf-choice');
        const input = node.querySelector('input');
        input.value = value;
        input.checked = ans === (value === 'true');
        node.querySelector('span').textContent = label;
        nodes.push(node);
      });
      return nodes;
    case 'short': {
      const input = fromTemplate('tpl-text-input');
      input.value = ans ?? '';
      nodes.push(input);
      return nodes;
    }
    case 'fill': {
      // One paragraph with a gap input where each ___ sits in the prompt.
      const p = fromTemplate('tpl-fill');
      const parts = q.prompt.split('___');
      parts.forEach((text, i) => {
        p.append(text);
        if (i < parts.length - 1) {
          const gap = fromTemplate('tpl-gap');
          gap.setAttribute('aria-label', `Gap ${i + 1}`);
          gap.value = (ans || [])[i] ?? '';
          p.append(gap);
        }
      });
      return [p];
    }
    case 'matching':
      q.pairs.forEach((pair, i) => {
        const row = fromTemplate('tpl-match-row');
        row.querySelector('.left').textContent = pair.left;
        const select = row.querySelector('select');
        select.dataset.left = i;
        select.setAttribute('aria-label', `Match for ${pair.left}`);
        const placeholder = fromTemplate('tpl-option');
        placeholder.value = '';
        placeholder.textContent = 'Choose…';
        select.append(placeholder);
        disp.forEach((r) => {
          const option = fromTemplate('tpl-option');
          option.value = r;
          option.textContent = q.pairs[r].right;
          option.selected = !!ans && ans[i] === r;
          select.append(option);
        });
        nodes.push(row);
      });
      return nodes;
    case 'ordering': {
      const cur = ans || disp;
      nodes.push(fromTemplate('tpl-order-note'));
      const list = fromTemplate('tpl-order-list');
      cur.forEach((orig, pos) => {
        const item = fromTemplate('tpl-order-item');
        const label = q.items[orig];
        item.querySelector('.pos').textContent = pos + 1;
        item.querySelector('.label').textContent = label;
        const [up, down] = item.querySelectorAll('button');
        up.dataset.pos = pos;
        up.setAttribute('aria-label', `Move ${label} up`);
        up.disabled = pos === 0;
        down.dataset.pos = pos;
        down.setAttribute('aria-label', `Move ${label} down`);
        down.disabled = pos === cur.length - 1;
        list.append(item);
      });
      nodes.push(list);
      return nodes;
    }
    case 'essay': {
      const area = fromTemplate('tpl-essay');
      area.value = ans ?? '';
      nodes.push(area);
      return nodes;
    }
  }
  return nodes;
}

function renderQuestion() {
  const q = currentQuestion();
  const n = state.session.order.length;
  const ans = state.session.answers[q.id] ?? null;
  const locked = !!state.session.checked[q.id];

  const wrap = document.getElementById('qwrap');
  wrap.dataset.qid = q.id;
  wrap.replaceChildren(...answerNodes(q));
  if (locked) {
    wrap.querySelectorAll('input, select, textarea, button').forEach((el) => { el.disabled = true; });
  }
  document.getElementById('qposition').textContent = `Question ${state.session.index + 1} of ${n}`;
  document.getElementById('qtype').textContent = TYPE_LABELS[q.type];
  const feedback = document.getElementById('qfeedback');
  feedback.replaceChildren(...(locked
    ? [feedbackNode(q, gradeQuestion(q, ans), state.session.quiz.settings.showExplanations)]
    : []));

  const markBtn = document.getElementById('mark-btn');
  markBtn.textContent = state.session.marked[q.id] ? 'Unmark review' : 'Mark for review';
  markBtn.setAttribute('aria-pressed', String(!!state.session.marked[q.id]));
}

function feedbackNode(q, r, showExpl) {
  if (q.type === 'essay') {
    const node = fromTemplate('tpl-essay-feedback');
    if (q.answer) node.querySelector('.marking span').textContent = q.answer;
    else node.querySelector('.marking').remove();
    return node;
  }
  const ok = r.status === 'correct';
  const node = fromTemplate('tpl-feedback');
  node.classList.add(ok ? 'ok' : 'bad');
  node.querySelector('strong').textContent = ok ? 'Correct' : 'Incorrect';
  const correct = node.querySelector('.correct-answer');
  if (ok) correct.remove();
  else correct.querySelector('span').textContent = formatCorrect(q);
  const explain = node.querySelector('.explain');
  if (showExpl && q.explanation) explain.querySelector('span').textContent = q.explanation;
  else explain.remove();
  return node;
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
  const grid = document.getElementById('pgrid');
  grid.replaceChildren(...state.session.order.map((qi, pos) => {
    const q = state.session.quiz.questions[qi];
    const isAns = isAnswered(state.session.answers[q.id]);
    if (isAns) answered++;
    const wrong = !!state.session.checked[q.id] && gradeQuestion(q, state.session.answers[q.id]).status === 'incorrect';
    const marked = !!state.session.marked[q.id];

    const button = fromTemplate('tpl-palette-button');
    button.textContent = pos + 1;
    button.dataset.pos = pos;
    button.classList.toggle('current', pos === state.session.index);
    button.classList.toggle('answered', isAns);
    button.classList.toggle('wrong', wrong);
    button.classList.toggle('marked', marked);
    button.setAttribute('aria-label', `Question ${pos + 1}${isAns ? ', answered' : ''}${wrong ? ', incorrect' : ''}${marked ? ', marked for review' : ''}`);
    return button;
  }));

  const total = state.session.order.length;
  const fill = document.getElementById('progress-fill');
  if (fill) fill.style.width = `${Math.round((answered / total) * 100)}%`;
  document.getElementById('answered-count').textContent = `${answered} of ${total} answered`;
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
