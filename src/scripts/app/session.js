import { SESSION_KEY } from './config.js';
import { state } from './state.js';

// The attempt is kept in sessionStorage (this tab only) so a reload or Back
// does not lose answers. The start time is stored too, so the timer carries on.
export function saveSession() {
  if (!state.session) return;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(state.session)); } catch { /* storage unavailable: attempt still works in memory */ }
}

export function loadSession(quizId) {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY));
    return s && s.quiz && s.quiz.id === quizId ? s : null;
  } catch { return null; }
}

export function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}
