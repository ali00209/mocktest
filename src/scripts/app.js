// MockTest: client-side quiz builder, exam runner and results.
// All data is stored in this browser's localStorage. No server is required.
// This entry point wires the modules in ./app together.
import { buildDialogs } from './app/dialogs.js';
import { initEvents } from './app/events.js';
import { markActiveNav, route } from './app/router.js';
import { initSync } from './app/sync.js';

buildDialogs({ onEditorClose: route, onCategoryClose: route });
initEvents();
// Read the shared backup file (if one is connected) before the first render.
initSync().finally(() => {
  markActiveNav();
  route();
});
