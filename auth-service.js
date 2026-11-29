import {mergeStudyActivity} from './study-activity.js?v=20';

const sessionKey = 'pulso-auth-session-v1';

const clone = value => JSON.parse(JSON.stringify(value));
const safeArray = value => Array.isArray(value) ? value : [];
const safeObject = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

export function normalizeDisplayName(value = '') {
  return String(value).trim().replace(/\s+/g, ' ').slice(0, 48);
}

export function authErrorKind(error) {
  const code = String(error?.code || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();
  const status = Number(error?.status || 0);
  if (code === 'email_not_confirmed' || message === 'email not confirmed') return 'confirmation';
  if (code === 'email_address_not_authorized' || message.includes('email address not authorized')) return 'mail';
  if (code === 'otp_expired' || code === 'auth_link_invalid') return 'link';
  if (status === 429 || code.startsWith('over_') || message.includes('rate limit')) return 'rate';
  if (code === 'auth_service_unreachable' || status >= 500) return 'unavailable';
  if (code === 'invalid_credentials' || message.startsWith('invalid login')) return 'credentials';
  if (['user_already_exists', 'email_exists'].includes(code) || message.includes('already registered')) return 'existing';
  if (code === 'weak_password' || message.startsWith('password should be')) return 'password';
  if (code === 'email_address_invalid' || /^email address .+ is invalid$/.test(message)) return 'email';
  if (['signup_disabled', 'email_provider_disabled'].includes(code)) return 'signup';
  if (code === 'captcha_failed') return 'captcha';
  if (status === 401 || ['session_not_found','refresh_token_not_found','refresh_token_already_used','bad_jwt'].includes(code) || message === 'session_required') return 'session';
  if (message === 'cloud_not_configured') return 'config';
  return 'unknown';
}

export function describeAuthError(error) {
  return {
    confirmation: 'Tu correo todavía no está confirmado. Revisa tu bandeja o solicita un enlace nuevo.',
    mail: 'Pulso todavía no puede enviar correos a esta dirección. Vuelve a intentarlo cuando se habilite el correo público.',
    link: 'El enlace venció o ya se usó. Solicita uno nuevo desde este portal.',
    rate: 'Se alcanzó temporalmente el límite de solicitudes. Espera unos minutos antes de volver a intentarlo.',
    unavailable: 'El servicio de cuentas no está disponible en este momento. Inténtalo de nuevo en unos minutos.',
    credentials: 'El correo o la contraseña no coinciden.',
    existing: 'Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.',
    password: 'Usa una contraseña de al menos 8 caracteres que sea difícil de adivinar.',
    email: 'Usa una dirección de correo válida.',
    signup: 'El registro de cuentas está temporalmente desactivado.',
    captcha: 'Recarga la página para verificar el formulario e inténtalo de nuevo.',
    session: 'Tu sesión terminó. Inicia sesión nuevamente para continuar.',
    config: 'El servicio de cuentas todavía no está conectado.',
    unknown: 'No se pudo completar la solicitud. Inténtalo de nuevo.'
  }[authErrorKind(error)];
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
  const cardProgress = {...safeObject(local.cardProgress), ...safeObject(remote.cardProgress)};
  const reviewUpdatedAt = {};
  for (const id of new Set([...Object.keys(safeObject(local.reviewUpdatedAt)),...Object.keys(safeObject(remote.reviewUpdatedAt))])) {
    const localTime = Number(local.reviewUpdatedAt?.[id]) || 0;
    const remoteTime = Number(remote.reviewUpdatedAt?.[id]) || 0;
    const latest = localTime >= remoteTime ? local : remote;
    reviewUpdatedAt[id] = Math.max(localTime,remoteTime);
    if (latest.mistakes?.[id]) mistakes[id] = latest.mistakes[id];
    else delete mistakes[id];
    if (latest.cardProgress?.[id]) cardProgress[id] = latest.cardProgress[id];
  }
  return {
    ...clone(local),
    ...clone(remote),
    attempts: uniqueAttempts,
    mistakes,
    moduleStats: {...safeObject(local.moduleStats), ...safeObject(remote.moduleStats)},
    cardProgress,
    reviewUpdatedAt,
    studyActivity: mergeStudyActivity(local.studyActivity, remote.studyActivity),
    seenQuestions: [...new Set([...safeArray(local.seenQuestions), ...safeArray(remote.seenQuestions)])],
    completedModules: [...new Set([...safeArray(local.completedModules), ...safeArray(remote.completedModules)])],
    processedClassChallenges: [...new Set([...safeArray(local.processedClassChallenges), ...safeArray(remote.processedClassChallenges)])],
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
  let refreshRequest;

  const headers = (token, extra = {}) => ({
    apikey: key,
    ...(token ? {Authorization: `Bearer ${token}`} : {}),
    ...extra
  });

  async function api(path, {token, headers: extra, timeout = 12_000, ...options} = {}) {
    if (!enabled) throw new Error('CLOUD_NOT_CONFIGURED');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response, text;
    try {
      response = await request(`${url}${path}`, {
        ...options,
        signal: controller.signal,
        headers: headers(token, {...(options.body ? {'Content-Type': 'application/json'} : {}), ...extra})
      });
      text = await response.text();
    } catch (cause) {
      const error = new Error('AUTH_SERVICE_UNREACHABLE', {cause});
      error.code = 'AUTH_SERVICE_UNREACHABLE';
      throw error;
    } finally {
      clearTimeout(timer);
    }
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
    const active = session;
    if (refreshRequest?.active === active) return refreshRequest.pending;
    const pending = api('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({refresh_token: refreshToken})
    }).then(next => {
      if (session !== active) throw new Error('SESSION_REQUIRED');
      return persist(active?.recoveryPending ? {...next, recoveryPending:true} : next);
    });
    refreshRequest = {active,pending};
    try { return await pending; }
    finally { if (refreshRequest?.pending === pending) refreshRequest = null; }
  }

  async function sessionApi(path, options = {}) {
    if (!session?.access_token) throw new Error('SESSION_REQUIRED');
    const original = session;
    try {
      return await api(path, {...options, token: session.access_token});
    } catch (error) {
      if (error.status !== 401 || !session?.refresh_token) throw error;
      if (!session.user?.id || session.user.id !== original.user?.id) throw new Error('SESSION_REQUIRED');
      if (session.access_token === original.access_token) await refresh(session.refresh_token);
      return api(path, {...options, token: session.access_token});
    }
  }

  async function restoreSession() {
    if (!enabled) return null;
    let cached;
    try {
      cached = JSON.parse(storage.getItem(sessionKey) || 'null');
    } catch {
      return null;
    }
    if (!cached?.access_token) return null;
    try {
      const expiresAt = Number(cached.expires_at || 0) * 1000;
      if (expiresAt && expiresAt < Date.now() + 60_000 && cached.refresh_token) {
        session = cached;
        return await refresh(cached.refresh_token);
      }
      const user = await api('/auth/v1/user', {token: cached.access_token});
      return persist({...cached, user});
    } catch (error) {
      session = null;
      if (['session','credentials'].includes(authErrorKind(error))) return persist(null);
      throw error;
    }
  }

  async function checkHealth() {
    if (!enabled) return {ok: false, status: 'not_configured'};
    try {
      await api('/auth/v1/health', {method: 'GET', cache: 'no-store', timeout: 4500});
      return {ok: true, status: 'online'};
    } catch (error) {
      return {ok: false, status: error?.code === 'AUTH_SERVICE_UNREACHABLE' ? 'unreachable' : 'unhealthy', error};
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

  async function resendConfirmation(email) {
    const redirect = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
    return api(`/auth/v1/resend${redirect}`, {
      method: 'POST',
      body: JSON.stringify({type: 'signup', email: email.trim().toLowerCase()})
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
    persist({...session, user, recoveryPending: false});
    return user;
  }

  async function consumeUrlSession(hash = typeof window !== 'undefined' ? window.location.hash : '') {
    const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
    const accessToken = params.get('access_token');
    const clearFragment = () => {
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
      }
    };
    if (params.has('error') || params.has('error_code')) {
      clearFragment();
      throw Object.assign(new Error('AUTH_LINK_INVALID'), {code: 'auth_link_invalid'});
    }
    if (!accessToken) return null;
    const type = params.get('type') || 'signup';
    const candidate = {
      access_token: accessToken,
      refresh_token: params.get('refresh_token') || '',
      expires_at: Number(params.get('expires_at') || 0),
      expires_in: Number(params.get('expires_in') || 0),
      token_type: params.get('token_type') || 'bearer',
      recoveryPending: type === 'recovery'
    };
    let user;
    try {
      user = await api('/auth/v1/user', {token: accessToken});
    } catch (error) {
      if (authErrorKind(error) === 'session') {
        clearFragment();
        throw Object.assign(new Error('AUTH_LINK_INVALID'), {code: 'auth_link_invalid'});
      }
      throw error;
    }
    if (!user?.id) throw new Error('Respuesta de autenticación incompleta.');
    persist({...candidate, user});
    clearFragment();
    return {user, type};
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

  function classRpc(operation, args = {}) {
    if (!['list','create','join','snapshot','start','close','submit'].includes(operation)) {
      throw new Error('Operación de clase desconocida.');
    }
    if (session?.recoveryPending) throw new Error('SESSION_REQUIRED');
    return sessionApi(`/rest/v1/rpc/pulso_class_${operation}`, {
      method: 'POST',
      body: JSON.stringify(args)
    });
  }

  return {
    enabled,
    get session() { return session; },
    get user() { return session?.user || null; },
    restoreSession,
    checkHealth,
    signUp,
    signIn,
    signOut,
    sendPasswordReset,
    resendConfirmation,
    updateName,
    updatePassword,
    consumeUrlSession,
    loadProgress,
    saveProgress,
    classRpc
  };
}
