// عميل API: يرسل الكوكيز تلقائيًا ورمز CSRF مع كل طلب يغيّر البيانات

const CSRF_COOKIES = ['__Host-sallah_csrf', 'sallah_csrf'];

function readCookie(name) {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function csrfToken() {
  for (const name of CSRF_COOKIES) {
    const v = readCookie(name);
    if (v) return v;
  }
  return null;
}

async function refreshCsrf() {
  await fetch('/api/auth/csrf', { credentials: 'same-origin' });
}

export class ApiError extends Error {
  constructor(status, code, data = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.fields = data.fields || {};
    this.data = data;
  }
}

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const send = async () => {
    const headers = { Accept: 'application/json' };
    let payload;
    if (method !== 'GET') {
      if (!csrfToken()) await refreshCsrf();
      headers['X-CSRF-Token'] = csrfToken() || '';
    }
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    return fetch(`/api${path}`, { method, headers, body: payload, credentials: 'same-origin', signal });
  };

  let res;
  try {
    res = await send();
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, 'network_error');
  }

  // انتهت صلاحية رمز CSRF: نجدده ونعيد المحاولة مرة واحدة
  if (res.status === 403 && method !== 'GET') {
    const peek = await res.clone().json().catch(() => null);
    if (peek?.error?.code === 'csrf_failed') {
      await refreshCsrf();
      res = await send();
    }
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.code || 'server_error', data?.error || {});
  return data;
}

export const get = (path, opts) => api(path, opts);
export const post = (path, body) => api(path, { method: 'POST', body });
export const patch = (path, body) => api(path, { method: 'PATCH', body });
export const put = (path, body) => api(path, { method: 'PUT', body });
export const del = (path, body) => api(path, { method: 'DELETE', body });
export const upload = (path, form, method = 'POST') => api(path, { method, form });

export function toQuery(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    q.set(k, v === true ? '1' : String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}
