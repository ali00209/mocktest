import { BASE } from './config.js';
import { esc } from './utils.js';

export const root = document.getElementById('app');

// Copies the element inside a <template> rendered by an Astro component.
export function cloneTemplate(id) {
  return document.getElementById(id).content.firstElementChild.cloneNode(true);
}

// Copies everything inside a <template>, for templates with several top-level parts.
export function cloneFragment(id) {
  return document.getElementById(id).content.cloneNode(true);
}

let toastTimer;
export function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

export function notFound(message = 'That page could not be found.') {
  root.innerHTML = `
    <div class="card">
      <h1>Not found</h1>
      <p>${esc(message)}</p>
      <a class="btn ghost" href="${BASE}">Back to dashboard</a>
    </div>`;
}
