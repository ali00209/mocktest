import { toast } from './dom.js';

function readJSON(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    // Lets the sync module mirror the change into the backup file.
    window.dispatchEvent(new CustomEvent('mocktest:datachanged', { detail: { key } }));
    return true;
  } catch {
    toast('Could not save. Browser storage may be full or disabled.', true);
    return false;
  }
}

export { readJSON, writeJSON };
