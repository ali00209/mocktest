import { root } from './dom.js';
import { hasSyncFile, syncStatusText, syncSupported } from './sync.js';
import { esc } from './utils.js';

function renderSettings() {
  root.innerHTML = `
    <div class="page-head">
      <h1>Settings</h1>
    </div>
    <section class="card">
      <h2>Sync across devices</h2>
      <p class="meta">Keep this browser and another device in step with one backup file. Choose a file inside a folder your cloud drive already syncs (Dropbox, Google Drive, iCloud, Syncthing…). The app only writes to that file; your cloud drive does the copying.</p>
      <div class="row wrap">
        <button class="btn ghost" data-action="backup-download">Download backup</button>
        <label class="btn ghost file-btn">Restore backup<input type="file" accept="application/json,.json" data-role="restore-backup" class="sr-only" /></label>
        ${syncSupported() ? `<button class="btn ghost" data-action="sync-choose">${hasSyncFile() ? 'Change sync file…' : 'Choose sync file…'}</button>` : ''}
        ${hasSyncFile() ? '<button class="btn ghost" data-action="sync-now">Sync now</button>' : ''}
      </div>
      <p class="meta" id="sync-status">${esc(syncStatusText())}</p>
    </section>`;
}

export { renderSettings };
