import { BASE } from './config.js';
import { state } from './state.js';

export function buildDialogs({ onEditorClose, onCategoryClose } = {}) {
  state.editorDlg = document.createElement('dialog');
  state.editorDlg.className = 'app-dialog editor-dialog';
  state.editorBody = document.createElement('div');
  state.editorBody.className = 'dlg-root';
  state.editorDlg.appendChild(state.editorBody);
  state.editorDlg.addEventListener('close', () => {
    state.draft = null;
    state.editing = null;
    if (/\/(new|edit)\/$/.test(location.pathname)) history.replaceState(null, '', BASE);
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
  confirmEl.textContent = '';
  const form = document.createElement('form');
  form.method = 'dialog';
  const h = document.createElement('h2');
  h.textContent = title;
  const p = document.createElement('p');
  p.textContent = message;
  const row = document.createElement('div');
  row.className = 'row';
  const cancel = document.createElement('button');
  cancel.className = 'btn ghost';
  cancel.value = 'cancel';
  cancel.textContent = 'Cancel';
  const ok = document.createElement('button');
  ok.className = danger ? 'btn danger-solid' : 'btn primary';
  ok.value = 'ok';
  ok.textContent = confirmLabel;
  row.append(cancel, ok);
  form.append(h, p, row);
  confirmEl.appendChild(form);
  return new Promise((resolve) => {
    confirmEl.addEventListener('close', () => resolve(confirmEl.returnValue === 'ok'), { once: true });
    confirmEl.showModal();
    cancel.focus(); // the safe choice has focus by default
  });
}
