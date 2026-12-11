import { isAnswered } from './utils.js';

function formatAnswer(q, a) {
  if (!isAnswered(a)) return '';
  switch (q.type) {
    case 'single':
    case 'multiple': return a.map((i) => q.options[i]).filter((x) => x !== undefined).join(', ');
    case 'truefalse': return a ? 'True' : 'False';
    case 'short': return String(a);
    case 'fill': return a.map((x) => x ?? '').join(' | ');
    case 'matching': return q.pairs.map((p, i) => `${p.left} → ${q.pairs[a[i]]?.right ?? '(no answer)'}`).join('; ');
    case 'ordering': return a.map((i) => q.items[i]).join(' → ');
    case 'essay': return String(a);
  }
  return '';
}

function formatCorrect(q) {
  switch (q.type) {
    case 'single':
    case 'multiple': return q.answer.map((i) => q.options[i]).join(', ');
    case 'truefalse': return q.answer ? 'True' : 'False';
    case 'short': return q.answer.join(' / ');
    case 'fill': return q.answer.join(' | ');
    case 'matching': return q.pairs.map((p) => `${p.left} → ${p.right}`).join('; ');
    case 'ordering': return q.items.join(' → ');
  }
  return '';
}

export { formatAnswer, formatCorrect };
