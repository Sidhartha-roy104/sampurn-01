/** Supabase Auth: Google sign-in, session handling, and user profile sync. */
const Auth = (() => {
  const AUTH_TIMEOUT_MS = 8000;
  let _bootedUserId = null;
  let _enteringUserId = null;
  let _enterPromise = null;
  let _defaultGoogleBtnHtml = null;

  function _setAuthLoading(loading, message) {
    const body = document.getElementById('auth-body');
    const loader = document.getElementById('auth-loading');
    const txt = document.getElementById('auth-loading-text');
    if (body) body.classList.toggle('hidden', loading);
    if (loader) loader.classList.toggle('hidden', !loading);
    if (txt && message) txt.textContent = message;
  }

  function _setAuthScreen(signedIn) {
    const auth = document.getElementById('auth-screen');
    const app = document.getElementById('app-screen');
    if (auth) auth.style.display = signedIn ? 'none' : 'flex';
    if (app) app.classList.toggle('hidden', !signedIn);
    if (!signedIn) _restoreGoogleButton();
  }

  function _setError(message = '') {
    const el = document.getElementById('auth-err');
    if (el) el.textContent = message;
  }

  function _restoreGoogleButton() {
    const btn = document.getElementById('google-btn');
    if (!btn) return;
    if (_defaultGoogleBtnHtml === null) _defaultGoogleBtnHtml = btn.innerHTML;
    btn.disabled = false;
    btn.innerHTML = _defaultGoogleBtnHtml;
  }

  function _cleanOAuthUrl() {
    const hasOAuthQuery = /[?&](code|state|error|error_description)=/.test(window.location.search || '');
    const hasOAuthHash = /(access_token|refresh_token|error|error_description)=/.test(window.location.hash || '');
    if (hasOAuthQuery || hasOAuthHash) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }

  function _readOAuthErrorFromUrl() {
    const searchParams = new URLSearchParams(window.location.search || '');
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const raw =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error');
    return raw ? raw.replace(/\+/g, ' ') : '';
  }

  function _userFromSession(session) {
    if (!session?.user) return null;
    const u = session.user;
    const metadata = u.user_metadata || {};
    const name = metadata.full_name || metadata.name || metadata.user_name || (u.email || '').split('@')[0] || 'there';
    return { id: u.id, name, full_name: name, email: u.email || '', avatar_url: metadata.avatar_url || metadata.picture || '' };
  }

  async function _syncProfile(user) {
    if (!user) return null;
    const { data, error } = await supabaseClient
      .from('profiles')
      .upsert({ id: user.id, full_name: user.full_name, email: user.email, avatar_url: user.avatar_url }, { onConflict: 'id' })
      .select('*')
      .single();
    if (error) throw error;
    return { ...user, ...(data || {}), name: data?.full_name || user.name };
  }

  async function _enter(session) {
    const user = _userFromSession(session);
    if (!user) return;

    if (_bootedUserId === user.id) {
      _setAuthScreen(true);
      _cleanOAuthUrl();
      return;
    }

    if (_enterPromise && _enteringUserId === user.id) {
      return _enterPromise;
    }

    _enteringUserId = user.id;
    _enterPromise = (async () => {
      _bootedUserId = user.id;
      window.currentUser = user;
      _setError('');
      _setAuthScreen(true);
      _cleanOAuthUrl();

      // Boot the app immediately; data modules show their own inline loaders.
      App.boot(user);

      // Sync profile in the background without blocking first paint.
      try {
        const profile = await _syncProfile(user);
        if (profile && _bootedUserId === profile.id) {
          window.currentUser = profile;
          if (profile.name && profile.name !== user.name && typeof App.setGreeting === 'function') {
            App.setGreeting(profile.name);
          }
        }
      } catch (e) {
        console.warn('[Auth] background profile sync skipped', e);
      }
    })();

    try {
      await _enterPromise;
    } finally {
      _enteringUserId = null;
      _enterPromise = null;
    }
  }

  async function googleSignIn() {
    const btn = document.getElementById('google-btn');
    if (btn && _defaultGoogleBtnHtml === null) _defaultGoogleBtnHtml = btn.innerHTML;
    _setError('');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<div class="btn-spinner"></div><span>Redirecting to Google…</span>';
    }
    try {
      const { error } = await supabaseClient.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}${window.location.pathname}` }
      });
      if (error) throw error;
    } catch (e) {
      console.error('[Auth]', e);
      _setError(`Sign-in failed: ${e.message}`);
      _restoreGoogleButton();
    }
  }

  async function logout() {
    _bootedUserId = null;
    _enteringUserId = null;
    _enterPromise = null;
    try { await supabaseClient.auth.signOut(); } catch (e) { console.error('[Auth] logout', e); }
    window.currentUser = null;
    if (typeof Clock !== 'undefined') Clock.stop();
    _setAuthLoading(false);
    _setAuthScreen(false);
    _setError('');
  }

  async function init() {
    const btn = document.getElementById('google-btn');
    if (btn && _defaultGoogleBtnHtml === null) _defaultGoogleBtnHtml = btn.innerHTML;

    const urlError = _readOAuthErrorFromUrl();
    if (urlError) {
      _cleanOAuthUrl();
      _setAuthLoading(false);
      _setAuthScreen(false);
      _setError(`Sign-in failed: ${urlError}`);
    }

    supabaseClient.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        _bootedUserId = null;
        window.currentUser = null;
        _setAuthLoading(false);
        _setAuthScreen(false);
        return;
      }
      if (nextSession && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
        _enter(nextSession);
      }
    });

    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Connection timed out. Please try again.')), AUTH_TIMEOUT_MS)
      );
      const { data: { session }, error } = await Promise.race([
        supabaseClient.auth.getSession(),
        timeoutPromise
      ]);

      if (error) {
        console.error('[Auth] session', error);
        _setError(error.message);
      }

      if (session) {
        await _enter(session);
      } else if (!_bootedUserId) {
        _setAuthLoading(false);
        _setAuthScreen(false);
      }
    } catch (e) {
      console.error('[Auth] init timeout/error', e);
      if (!_bootedUserId) {
        _setAuthLoading(false);
        _setAuthScreen(false);
        _setError(e.message || 'Could not complete sign-in. Please try again.');
      }
    }
  }

  return { googleSignIn, logout, init };
})();
