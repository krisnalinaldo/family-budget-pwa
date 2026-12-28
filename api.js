// Google Identity Services token flow.
// Tokens stay in sessionStorage (cleared automatically when the app/tab closes)
// so quick refreshes within Google's ~1-hour window don't force another sign-in.
const SESSION_KEY = 'fb_session';
const OAUTH_SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/script.external_request';
let accessToken = '', expiresAt = 0, tokenClient;

function saveSession(token, exp) {
  accessToken = token;
  expiresAt = exp;
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ t: token, e: exp })); } catch (err) {}
}
function clearSession() {
  accessToken = '';
  expiresAt = 0;
  try { sessionStorage.removeItem(SESSION_KEY); } catch (err) {}
}
function restoreSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    if (s && s.t && Date.now() < Number(s.e)) {
      accessToken = s.t;
      expiresAt = Number(s.e);
      return true;
    }
    clearSession();
  } catch (err) {}
  return false;
}
function hasSession() {
  return !!accessToken && Date.now() < expiresAt;
}
function showAuth(message) {
  const el = document.getElementById('auth');
  if (el) el.style.display = 'flex';
  const msg = document.getElementById('authmsg');
  if (msg) msg.textContent = message || 'Sign in to continue.';
}
function signIn() {
  const msg = document.getElementById('authmsg');
  if (CONFIG.clientId.startsWith('PASTE') || CONFIG.deploymentId.startsWith('PASTE')) {
    msg.textContent = 'Configure config.js first.';
    return;
  }
  if (!window.google?.accounts?.oauth2) {
    msg.textContent = 'Google sign-in has not loaded. Check your connection and try again.';
    return;
  }
  if (!tokenClient) tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CONFIG.clientId,
    scope: OAUTH_SCOPES,
    callback: resp => {
      if (resp.error || !resp.access_token) {
        msg.textContent = 'Sign-in was not completed.';
        return;
      }
      const exp = Date.now() + Math.max(0, Number(resp.expires_in) - 60) * 1000;
      saveSession(resp.access_token, exp);
      document.getElementById('auth').style.display = 'none';
      if (typeof queue !== 'undefined' && queue.length) {
        stuck = ''; tries = 0; toast('Saving…'); pump();
      } else {
        call('getData');
      }
    },
    error_callback: () => {
      msg.textContent = 'Sign-in popup was closed or could not open. Try again.';
    }
  });
  tokenClient.requestAccessToken();
}
async function apiRun(fn, args) {
  if (!hasSession()) {
    clearSession();
    showAuth('Session expired. Sign in again.');
    throw new Error('Sign in again.');
  }
  const res = await fetch('https://script.googleapis.com/v1/scripts/' + encodeURIComponent(CONFIG.deploymentId) + ':run', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ function: fn, parameters: args, devMode: false })
  });
  if (res.status === 401) {
    clearSession();
    showAuth('Sign in again.');
    throw new Error('Session expired.');
  }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || 'Google API request failed.');
  if (body.error) throw new Error(body.error.details?.[0]?.errorMessage || body.error.message || 'Script failed.');
  if (!body.done || !body.response) throw new Error('No completed response from Google.');
  return body.response.result;
}
window.addEventListener('DOMContentLoaded', () => {
  if (restoreSession()) {
    const el = document.getElementById('auth');
    if (el) el.style.display = 'none';
    if (typeof call === 'function') call('getData');
  }
});
