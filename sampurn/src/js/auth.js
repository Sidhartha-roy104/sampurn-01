/** Supabase Auth: Google sign-in, session handling, and user profile sync. */
const Auth = (() => {
  let _bootedUserId = null;

  function _setAuthScreen(signedIn) {
    const auth = document.getElementById('auth-screen');
    const app = document.getElementById('app-screen');
    if (auth) auth.style.display = signedIn ? 'none' : 'flex';
    if (app) app.classList.toggle('hidden', !signedIn);
  }

  function _setError(message = '') {
    const el = document.getElementById('auth-err');
    if (el) el.textContent = message;
  }

  function _restoreGoogleButton() {
    const btn = document.getElementById('google-btn');
    if (!btn) return;
    btn.disabled = false;
    btn.innerHTML = 'Continue with Google';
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
    return { ...user, ...(data || {}) , name: data?.full_name || user.name };
  }

  async function _enter(session) {
    const user = _userFromSession(session);
    if (!user) return;
    try {
      const profile = await _syncProfile(user);
      window.currentUser = profile;
      if (_bootedUserId !== profile.id) {
        _bootedUserId = profile.id;
        await App.boot(profile);
      }
      _setAuthScreen(true);
    } catch (e) {
      console.error('[Auth] profile sync failed', e);
      _setError(`Could not load your profile: ${e.message}`);
      _setAuthScreen(false);
      _restoreGoogleButton();
    }
  }

  async function googleSignIn() {
    const btn = document.getElementById('google-btn');
    _setError('');
    if (btn) { btn.disabled = true; btn.innerHTML = '<div class="btn-spinner"></div> Signing in…'; }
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
    try { await supabaseClient.auth.signOut(); } catch (e) { console.error('[Auth] logout', e); }
    window.currentUser = null;
    if (typeof Clock !== 'undefined') Clock.stop();
    _setAuthScreen(false);
    _setError('');
    _restoreGoogleButton();
  }

  async function init() {
    _setAuthScreen(false);
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) { console.error('[Auth] session', error); _setError(error.message); }
    if (session) await _enter(session);

    supabaseClient.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        _bootedUserId = null;
        window.currentUser = null;
        _setAuthScreen(false);
        _restoreGoogleButton();
        return;
      }
      if (nextSession) setTimeout(() => _enter(nextSession), 0);
    });
  }

  return { googleSignIn, logout, init };
})();
