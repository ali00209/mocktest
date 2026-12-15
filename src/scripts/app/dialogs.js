import { BASE } from './config.js';
import { state } from './state.js';

export function buildDialogs({ onEditorClose, onCategoryClose } = {}) {
  state.editorDlg = document.createElement('dialog');
  state.editorDlg.className = 'app-dialog editor-dialog';
  state.editorBody = document.createElement('div');
  state.editorBody.className = 'dlg-root';
  state.editorDlg.appendChild(state.editorBody);
  state.editorDlg.addEventListener('close', () => {
    const categoryId = state.draft?.categoryId || state.categoryPage;
    state.draft = null;
    state.editing = null;
    if (/\/(new|edit)\/$/.test(location.pathname)) history.replaceState(null, '', `${BASE}category/?id=${categoryId}`);
    onEditorClose?.();
  });

  state.catDlg = document.createElement('dialog');
  state.catDlg.className = 'app-dialog category-dialog';
  state.catBody = document.createElement('div');
  state.catBody.className = 'dlg-root';
  state.catDlg.appendChild(state.catBody);
  state.catDlg.addEventListener('close', () => {
    state.categoryEdit = null;
    onCategoryClose?.();
  });

  document.body.append(state.editorDlg, state.catDlg);
}

// Resolves true only when the user presses the confirm button. Escape and Cancel resolve false.
let confirmEl = null;
export function askConfirm({ title, message, confirmLabel = 'Confirm', danger = false }) {
  if (!confirmEl) {
    confirmEl = document.createElement('dialog');
    confirmEl.className = 'confirm';
    document.body.appendChild(confirmEl);
  }
  // The dialog markup comes from DialogTemplates.astro.
  const content = document.getElementById('confirm-template').content.cloneNode(true);
  content.querySelector('[data-field=title]').textContent = title;
  content.querySelector('[data-field=message]').textContent = message;
  const ok = content.querySelector('[data-field=ok]');
  ok.className = danger ? 'btn danger-solid' : 'btn primary';
  ok.textContent = confirmLabel;
  confirmEl.replaceChildren(content);
  return new Promise((resolve) => {
    confirmEl.addEventListener('close', () => resolve(confirmEl.returnValue === 'ok'), { once: true });
    confirmEl.showModal();
    confirmEl.querySelector('button[value=cancel]').focus(); // the safe choice has focus by default
  });
}
