import { CATEGORIES_KEY, CODE_RE } from './config.js';
import { root, toast } from './dom.js';
import { state, getCategory, recordDeletion } from './state.js';
import { writeJSON } from './storage.js';
import { uid, esc } from './utils.js';
import { askConfirm } from './dialogs.js';

function renderCategories() {
  root.innerHTML = `
    <div class="page-head">
      <h1>Categories</h1>
      <button class="btn primary" data-action="cat-new">New category</button>
    </div>
    <section class="card">
      ${state.categories.length ? `<ul class="qlist">${state.categories.map((c) => {
        const used = state.quizzes.filter((q) => q.categoryId === c.id).length;
        return `
        <li class="qitem">
          <div class="qtext">
            <strong>${esc(c.name)}</strong> <span class="badge">${esc(c.code)}</span>
            <div class="meta">${used} quiz${used === 1 ? '' : 'zes'}</div>
          </div>
          <div class="row-actions">
            <button class="btn small ghost" data-action="cat-edit" data-id="${c.id}">Edit</button>
            <button class="btn small danger" data-action="cat-delete" data-id="${c.id}">Delete</button>
          </div>
        </li>`;
      }).join('')}</ul>` : '<p class="empty">No categories yet. Add one to start grouping quizzes.</p>'}
    </section>`;
}

function openCategoryDialog(id) {
  state.categoryEdit = id;
  const editingCat = id ? getCategory(id) : null;
  state.catBody.innerHTML = `
    <div class="dlg-head">
      <h2>${editingCat ? 'Edit category' : 'New category'}</h2>
      <button class="btn ghost small" data-action="cat-cancel" aria-label="Close">×</button>
    </div>
    <form id="cat-form" class="dlg-body">
      <label>Name
        <input name="name" maxlength="60" value="${esc(editingCat?.name ?? '')}" placeholder="e.g. Mathematics" />
      </label>
      <label>Code
        <input name="code" maxlength="10" value="${esc(editingCat?.code ?? '')}" placeholder="e.g. MATH1" autocomplete="off" />
      </label>
      <p class="meta">Code: 2–10 letters or digits, unique. Codes are saved in uppercase.</p>
      <div class="dlg-actions">
        <button class="btn ghost" type="button" data-action="cat-cancel">Cancel</button>
        <button class="btn primary" type="submit">${editingCat ? 'Save changes' : 'Add category'}</button>
      </div>
    </form>`;
  state.catDlg.showModal();
  state.catBody.querySelector('input[name=name]').focus();
}

function saveCategoryForm(form) {
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const code = String(data.get('code') ?? '').trim().toUpperCase();
  if (!name) return toast('Enter a category name.', true);
  if (!CODE_RE.test(code)) return toast('Code must be 2–10 letters or digits.', true);
  if (state.categories.some((c) => c.code === code && c.id !== state.categoryEdit)) {
    return toast(`The code ${code} is already used.`, true);
  }
  const updatedAt = new Date().toISOString();
  if (state.categoryEdit) {
    state.categories = state.categories.map((c) => (c.id === state.categoryEdit ? { ...c, name, code, updatedAt } : c));
  } else {
    state.categories.push({ id: uid(), name, code, updatedAt });
  }
  state.categoryEdit = null;
  if (writeJSON(CATEGORIES_KEY, state.categories)) toast('Category saved.');
  state.catDlg.close();
}

async function deleteCategory(id) {
  const cat = getCategory(id);
  if (!cat) return;
  const used = state.quizzes.filter((q) => q.categoryId === id).length;
  if (used) {
    return toast(`"${cat.name}" is used by ${used} quiz(es). Move those quizzes to another category first.`, true);
  }
  if (!(await askConfirm({ title: 'Delete category', message: `"${cat.name}" will be removed. Quizzes must be moved first, so none are using it.`, confirmLabel: 'Delete', danger: true }))) return;
  state.categories = state.categories.filter((c) => c.id !== id);
  recordDeletion('categories', id);
  if (state.categoryEdit === id) state.categoryEdit = null;
  writeJSON(CATEGORIES_KEY, state.categories);
  renderCategories();
}

export { renderCategories, openCategoryDialog, saveCategoryForm, deleteCategory };
