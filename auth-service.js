const sessionKey = 'pulso-auth-session-v1';

const clone = value => JSON.parse(JSON.stringify(value));
const safeArray = value => Array.isArray(value) ? value : [];
const safeObject = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

export function normalizeDisplayName(value = '') {
  return String(value).trim().replace(/\s+/g, ' ').slice(0, 48);
}

export function mergeProgress(base, incoming) {
  const local = safeObject(base);
  const remote = safeObject(incoming);
  const attempts = [...safeArray(remote.attempts), ...safeArray(local.attempts)]
    .filter(item => item?.id && Number.isFinite(Number(item.total)))
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const uniqueAttempts = [...new Map(attempts.map(item => [String(item.id), item])).values()].slice(0, 50);
  const customModules = [...safeArray(remote.customModules), ...safeArray(local.customModules)]
    .filter(module => module?.id && module?.title);
  const uniqueModules = [...new Map(customModules.map(module => [module.fingerprint || module.id, module])).values()];
  const mistakes = {...safeObject(local.mistakes)};
  for (const [id, count] of Object.entries(safeObject(remote.mistakes))) {
    mistakes[id] = Math.max(Number(mistakes[id]) || 0, Number(count) || 0);
  }
  return {
    ...clone(local),
    ...clone(remote),
    attempts: uniqueAttempts,
    mistakes,
    moduleStats: {...safeObject(local.moduleStats), ...safeObject(remote.moduleStats)},
    cardProgress: {...safeObject(local.cardProgress), ...safeObject(remote.cardProgress)},
    seenQuestions: [...new Set([...safeArray(local.seenQuestions), ...safeArray(remote.seenQuestions)])],
    completedModules: [...new Set([...safeArray(local.completedModules), ...safeArray(remote.completedModules)])],
    customModules: uniqueModules,
    streak: Math.max(Number(local.streak) || 0, Number(remote.streak) || 0),
    settings: {...safeObject(local.settings), ...safeObject(remote.settings)}
  };
}

export function createAccountService(config, storage = window.localStorage, request = window.fetch.bind(window)) {
  const url = String(config?.supabaseUrl || '').replace(/\/$/, '');
  const key = String(config?.supabaseAnonKey || '');
  const redirectTo = String(config?.siteUrl || (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : ''));
  const enabled = Boolean(url.startsWith('https://') && key.length > 40);
  let session = null;

  const headers = (token, extra = {}) => ({
    apikey: key,
    Authorization: `Bearer ${token || key}`,
    'Content-Type': 'application/json',
    ...extra
  });

  async function api(path, options = {}) {
    if (!enabled) throw new Error('CLOUD_NOT_CONFIGURED');
    const response = await request(`${url}${path}`, {
      ...options,
      headers: headers(options.token, options.headers)
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) {
      const error = new Error(data?.msg || data?.message || data?.error_description || 'No se pudo completar la solicitud.');
      error.status = response.status;
      error.code = data?.error_code || data?.code;
      throw error;
    }
    return data;
  }

  function persist(next) {
    session = next || null;
    if (session) storage.setItem(sessionKey, JSON.stringify(session));
    else storage.removeItem(sessionKey);
    return session;
  }

  async function refresh(refreshToken) {
    const next = await api('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({refresh_token: refreshToken})
    });
    return persist(next);
  }

  async function sessionApi(path, options = {}) {
    if (!session?.access_token) throw new Error('SESSION_REQUIRED');
    try {
      return await api(path, {...options, token: session.access_token});
    } catch (error) {
      if (error.status !== 401 || !session?.refresh_token) throw error;
      await refresh(session.refresh_token);
      return api(path, {...options, token: session.access_token});
    }
  }

  async function restoreSession() {
    if (!enabled) return null;
    try {
      const cached = JSON.parse(storage.getItem(sessionKey) || 'null');
      if (!cached?.access_token) return null;
      const expiresAt = Number(cached.expires_at || 0) * 1000;
      if (expiresAt && expiresAt < Date.now() + 60_000 && cached.refresh_token) return await refresh(cached.refresh_token);
      const user = await api('/auth/v1/user', {token: cached.access_token});
      return persist({...cached, user});
    } catch {
      persist(null);
      return null;
    }
  }

  async function signUp({name, email, password}) {
    const displayName = normalizeDisplayName(name);
    const redirect = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
    const result = await api(`/auth/v1/signup${redirect}`, {
      method: 'POST',
      body: JSON.stringify({email: email.trim().toLowerCase(), password, data: {display_name: displayName}})
    });
    if (result?.access_token) persist(result);
    return result;
  }

  async function signIn({email, password}) {
    const result = await api('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({email: email.trim().toLowerCase(), password})
    });
    return persist(result);
  }

  async function signOut() {
    if (session?.access_token) {
      try { await api('/auth/v1/logout', {method: 'POST', token: session.access_token}); } catch {}
    }
    persist(null);
  }

  async function sendPasswordReset(email) {
    const redirect = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
    return api(`/auth/v1/recover${redirect}`, {
      method: 'POST',
      body: JSON.stringify({email: email.trim().toLowerCase()})
    });
  }

  async function updateName(name) {
    if (!session?.access_token) throw new Error('SESSION_REQUIRED');
    const displayName = normalizeDisplayName(name);
    const user = await sessionApi('/auth/v1/user', {
      method: 'PUT',
      body: JSON.stringify({data: {display_name: displayName}})
    });
    persist({...session, user});
    return user;
  }

  async function updatePassword(password) {
    if (!session?.access_token) throw new Error('SESSION_REQUIRED');
    const user = await sessionApi('/auth/v1/user', {
      method: 'PUT',
      body: JSON.stringify({password})
    });
    persist({...session, user});
    return user;
  }

  async function consumeUrlSession(hash = typeof window !== 'undefined' ? window.location.hash : '') {
    const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const accessToken = params.get('access_token');
    if (!accessToken) return null;
    persist({
      access_token: accessToken,
      refresh_token: params.get('refresh_token') || '',
      expires_at: Number(params.get('expires_at') || 0),
      expires_in: Number(params.get('expires_in') || 0),
      token_type: params.get('token_type') || 'bearer'
    });
    const user = await sessionApi('/auth/v1/user');
    persist({...session, user});
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`);
    }
    return {user, type: params.get('type') || 'signup'};
  }

  async function loadProgress() {
    if (!session?.access_token || !session?.user?.id) return null;
    const rows = await sessionApi(`/rest/v1/user_progress?user_id=eq.${encodeURIComponent(session.user.id)}&select=state,updated_at`);
    return rows?.[0]?.state || null;
  }

  async function saveProgress(state) {
    if (!session?.access_token || !session?.user?.id) return null;
    const rows = await sessionApi('/rest/v1/user_progress?on_conflict=user_id', {
      method: 'POST',
      headers: {Prefer: 'resolution=merge-duplicates,return=representation'},
      body: JSON.stringify({user_id: session.user.id, state, updated_at: new Date().toISOString()})
    });
    return rows?.[0] || null;
  }

  return {
    enabled,
    get session() { return session; },
    get user() { return session?.user || null; },
    restoreSession,
    signUp,
    signIn,
    signOut,
    sendPasswordReset,
    updateName,
    updatePassword,
    consumeUrlSession,
    loadProgress,
    saveProgress
  };
}
