import { TYPE_LABELS, TYPE_ALIASES } from './config.js';
import { uid, splitAnswers } from './utils.js';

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
      passMark: 70,
      shuffleQuestions: true,
      shuffleOptions: true,
      feedbackMode: 'onTheGo', // 'end' or 'onTheGo'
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

// JSON bulk import. Accepts an array of questions, or an object with a
// "questions" array. Option numbers in "correct" start at 1, as in the editor.
function parseJsonImport(text) {
  const questions = [];
  const errors = [];
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { questions, errors: [`The JSON is not valid: ${e.message}`] };
  }
  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list)) {
    return { questions, errors: ['JSON must be an array of questions, or an object with a "questions" array.'] };
  }

  const strings = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);

  list.forEach((raw, i) => {
    const label = `Question ${i + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${label}: must be an object.`);
      return;
    }
    const type = TYPE_ALIASES[String(raw.type ?? '').trim().toLowerCase()];
    if (!type) {
      errors.push(`${label}: unknown type "${raw.type ?? ''}".`);
      return;
    }
    const q = {
      id: uid(),
      type,
      prompt: String(raw.prompt ?? '').trim(),
      explanation: String(raw.explanation ?? '').trim(),
    };
    let problem = null;
    switch (type) {
      case 'single':
      case 'multiple':
        q.options = strings(raw.options);
        q.answer = [].concat(raw.correct ?? []).map((n) => Number(n) - 1);
        break;
      case 'truefalse':
        if (typeof raw.answer !== 'boolean') problem = 'True/False questions need "answer": true or false.';
        q.answer = raw.answer === true;
        break;
      case 'short':
        q.answer = strings(raw.accepted);
        break;
      case 'fill':
        q.answer = strings(raw.answers);
        break;
      case 'matching':
        q.pairs = Array.isArray(raw.pairs)
          ? raw.pairs.map((p) => ({ left: String(p?.left ?? '').trim(), right: String(p?.right ?? '').trim() }))
          : [];
        break;
      case 'ordering':
        q.items = strings(raw.items);
        break;
      case 'essay':
        q.answer = String(raw.notes ?? '').trim();
        break;
    }
    const bad = problem || validateQuestion(q);
    if (bad) errors.push(`${label}: ${bad}`);
    else questions.push(q);
  });

  return { questions, errors };
}

export { newQuiz, normalizeQuiz, blankQuestion, validateQuestion, readQuestionForm, parseImport, parseJsonImport };
