import { hasSyncFile, syncStatusText, syncSupported } from './sync.js';

// The page markup comes from SettingsView.astro. This shows the sync controls
// that apply on this device and fills in the status.
function renderSettings() {
  const choose = document.getElementById('sync-choose');
  if (!choose) return;
  choose.hidden = !syncSupported();
  choose.textContent = hasSyncFile() ? 'Change sync file…' : 'Choose sync file…';
  document.getElementById('sync-now').hidden = !hasSyncFile();
  document.getElementById('sync-status').textContent = syncStatusText();
  // Clear the file picker so the same file can be chosen again.
  document.querySelector('[data-role=restore-backup]').value = '';
}

export { renderSettings };
