import { BASE, CATEGORIES_KEY, CODE_RE } from './config.js';
import { toast } from './dom.js';
import { state, getCategory, recordDeletion } from './state.js';
import { writeJSON } from './storage.js';
import { uid } from './utils.js';
import { askConfirm } from './dialogs.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
// Icons are stored by key; each key names a symbol in IconSprite.astro.
const ICON_SET = [
  { key: 'book', emoji: '📘' }, { key: 'ruler', emoji: '📐' }, { key: 'flask', emoji: '🧪' },
  { key: 'dna', emoji: '🧬' }, { key: 'globe', emoji: '🌍' }, { key: 'laptop', emoji: '💻' },
  { key: 'palette', emoji: '🎨' }, { key: 'library', emoji: '📚' }, { key: 'scale', emoji: '⚖️' },
  { key: 'stethoscope', emoji: '🩺' },
];
// Colours used for categories saved without one.
const COLORS = ['#3b5bdb', '#0b7285', '#2f9e44', '#e8590c', '#ae3ec9', '#e03131', '#495057'];
// Colours offered in the dialog.
const PICKER_COLORS = ['#65a30d', '#f43f5e', '#facc15', '#f97316', '#60a5fa', '#c084fc', '#2dd4bf', '#292524', '#a8a29e'];
const DEFAULT_KEY = 'book';

// Accepts a key or an emoji saved before the flat icons existed.
function iconKey(c) {
  const value = String(c?.icon ?? '').trim();
  return ICON_SET.find((i) => i.key === value || i.emoji === value)?.key ?? DEFAULT_KEY;
}

// Text form of the icon, for places that show plain text.
function categoryIcon(c) {
  return ICON_SET.find((i) => i.key === iconKey(c)).emoji;
}

function iconSvg(key) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#icon-${key}`);
  svg.append(use);
  return svg;
}

function colorFor(seed = '') {
  let hash = 0;
  for (const ch of String(seed)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

function categoryColor(c) {
  const value = String(c?.color ?? '').trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(value) ? value : colorFor(c?.id || c?.name || '');
}

// The page markup comes from CategoriesView.astro; this fills the category cards.
function renderCategories() {
  const grid = document.getElementById('cat-grid');
  const empty = document.getElementById('cat-empty');
  if (!grid) return;
  const template = document.getElementById('category-card-template');
  grid.replaceChildren(...state.categories.map((c) => fillCategoryCard(template, c)));
  empty.hidden = state.categories.length > 0;
}

function fillCategoryCard(template, c) {
  const card = template.content.firstElementChild.cloneNode(true);
  const used = state.quizzes.filter((q) => q.categoryId === c.id).length;
  const field = (name) => card.querySelector(`[data-field="${name}"]`);
  card.style.setProperty('--cat-color', categoryColor(c));
  field('icon').replaceChildren(iconSvg(iconKey(c)));
  field('open').href = `${BASE}category/?id=${c.id}`;
  field('open').setAttribute('aria-label', `Open ${c.name}`);
  field('name').textContent = c.name;
  field('code').textContent = c.code;
  field('count').textContent = `${used} quiz${used === 1 ? '' : 'zes'}`;
  field('edit').setAttribute('aria-label', `Edit ${c.name}`);
  field('delete').setAttribute('aria-label', `Delete ${c.name}`);
  card.querySelectorAll('[data-action]').forEach((btn) => { btn.dataset.id = c.id; });
  return card;
}

// The dialog markup comes from CategoriesView.astro; this fills it in.
function openCategoryDialog(id) {
  state.categoryEdit = id;
  const editingCat = id ? getCategory(id) : null;
  const color = editingCat ? categoryColor(editingCat) : PICKER_COLORS[state.categories.length % PICKER_COLORS.length];

  const dialog = document.getElementById('category-dialog-template').content.cloneNode(true);
  dialog.querySelector('[data-field=heading]').textContent = editingCat ? 'Edit category' : 'Add new category';
  dialog.querySelector('[name=name]').value = editingCat?.name ?? '';
  dialog.querySelector('[name=code]').value = editingCat?.code ?? '';
  dialog.querySelector('[name=icon]').value = iconKey(editingCat);
  dialog.querySelector('[name=color]').value = color;
  dialog.querySelector('[data-field=submit]').textContent = editingCat ? 'Save changes' : 'Add category';

  const chips = dialog.querySelector('[data-field=icon-chips]');
  chips.append(...ICON_SET.map(({ key }) => {
    const chip = document.getElementById('icon-chip-template').content.firstElementChild.cloneNode(true);
    chip.dataset.icon = key;
    chip.replaceChildren(iconSvg(key));
    chip.setAttribute('aria-label', `${key} icon`);
    return chip;
  }));

  const swatches = dialog.querySelector('[data-field=swatches]');
  swatches.append(...PICKER_COLORS.map((choice) => {
    const swatch = document.getElementById('swatch-template').content.firstElementChild.cloneNode(true);
    swatch.dataset.color = choice;
    swatch.style.setProperty('--swatch', choice);
    swatch.setAttribute('aria-label', `Colour ${choice}`);
    return swatch;
  }));

  state.catBody.replaceChildren(dialog);
  markSelected(state.catBody.querySelector('#cat-form'));
  state.catDlg.showModal();
  state.catBody.querySelector('input[name=name]').focus();
}

// Clicking an icon or colour stores it in the hidden input and highlights it.
function pickCategoryOption(el) {
  const form = el.closest('form');
  if (!form) return;
  if (el.dataset.action === 'cat-icon') form.querySelector('input[name=icon]').value = el.dataset.icon;
  else form.querySelector('input[name=color]').value = el.dataset.color;
  markSelected(form);
}

function markSelected(form) {
  const icon = form.querySelector('input[name=icon]').value;
  const color = form.querySelector('input[name=color]').value.toLowerCase();
  const mark = (btn, on) => {
    btn.classList.toggle('is-selected', on);
    btn.setAttribute('aria-pressed', String(on));
  };
  form.querySelectorAll('[data-action=cat-icon]').forEach((btn) => mark(btn, btn.dataset.icon === icon));
  form.querySelectorAll('[data-action=cat-color]').forEach((btn) => mark(btn, btn.dataset.color === color));
}

function saveCategoryForm(form) {
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const code = String(data.get('code') ?? '').trim().toUpperCase();
  const picked = String(data.get('icon') ?? '').trim();
  const icon = ICON_SET.some((i) => i.key === picked) ? picked : DEFAULT_KEY;
  const rawColor = String(data.get('color') ?? '').trim().toLowerCase();
  const color = /^#[0-9a-f]{6}$/.test(rawColor) ? rawColor : colorFor(state.categoryEdit || code);
  if (!name) return toast('Enter a category name.', true);
  if (!CODE_RE.test(code)) return toast('Code must be 2–10 letters or digits.', true);
  if (state.categories.some((c) => c.code === code && c.id !== state.categoryEdit)) {
    return toast(`The code ${code} is already used.`, true);
  }
  const updatedAt = new Date().toISOString();
  if (state.categoryEdit) {
    state.categories = state.categories.map((c) => (c.id === state.categoryEdit ? { ...c, name, code, icon, color, updatedAt } : c));
  } else {
    state.categories.push({ id: uid(), name, code, icon, color, updatedAt });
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

export { renderCategories, openCategoryDialog, saveCategoryForm, deleteCategory, pickCategoryOption, categoryIcon, categoryColor, iconKey, iconSvg };
