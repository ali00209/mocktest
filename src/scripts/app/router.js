import { BASE } from './config.js';
import { notFound } from './dom.js';
import { state, getQuiz, getCategory } from './state.js';
import { stopTimer, renderTake } from './take.js';
import { renderResult } from './results.js';
import { renderHistory } from './history.js';
import { renderSettings } from './settings.js';
import { renderCategories } from './categories.js';
import { renderDashboard } from './dashboard.js';
import { openEditor } from './editor.js';

function route() {
  stopTimer();
  state.session = null;
  state.resultView = null;
  const page = location.pathname.slice(BASE.length).replace(/\/+$/, '').split('/')[0];
  const id = new URLSearchParams(location.search).get('id') || '';
  document.body.classList.toggle('page-take', page === 'take');
  document.body.classList.toggle('page-result', page === 'result');

  if (page === 'take') return renderTake(id);
  if (page === 'result') return renderResult(id);
  if (page === 'history') return renderHistory();
  if (page === 'settings') return renderSettings();
  if (page === '') return renderCategories();

  // Category page, and the editor, which opens on top of its category's quiz list.
  if (page === 'edit' && !getQuiz(id)) return notFound();
  const params = new URLSearchParams(location.search);
  state.categoryPage = page === 'edit' ? getQuiz(id).categoryId
    : page === 'new' ? params.get('category') || ''
    : id;
  if (!getCategory(state.categoryPage)) return notFound('That category could not be found.');
  renderDashboard();
  if (page === 'new') return openEditor(null, state.categoryPage);
  if (page === 'edit') return openEditor(id);
}

function markActiveNav() {
  const here = location.pathname.replace(/\/?$/, '/');
  document.querySelectorAll('.topbar nav a').forEach((a) => {
    const target = new URL(a.href).pathname.replace(/\/?$/, '/');
    const dashboard = target === BASE;
    const onDashboard = /^(category|new|edit)\/$/.test(here.slice(BASE.length)) || here === BASE;
    const active = dashboard ? onDashboard : target === here || here.startsWith(target);
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

export { route, markActiveNav };
