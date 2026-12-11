const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (v) => JSON.parse(JSON.stringify(v));
const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const fmtDate = (iso) => new Date(iso).toLocaleString();
const isAnswered = (a) => a !== null && a !== undefined && a !== '' &&
  !(Array.isArray(a) && a.every((x) => x === null || x === undefined || x === ''));
const splitAnswers = (s) => String(s ?? '').split('|').map((x) => x.trim()).filter(Boolean);
const switchRow = (attrs, label, on) => `
  <label class="switch-row">
    <span class="switch"><input type="checkbox" role="switch" ${attrs} ${on ? 'checked' : ''} /><span class="track" aria-hidden="true"></span></span>
    <span>${label}</span>
  </label>`;

export { uid, esc, clone, norm, shuffle, fmtTime, fmtDate, isAnswered, splitAnswers, switchRow };
