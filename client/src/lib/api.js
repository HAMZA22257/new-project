// عميل API: يرسل الكوكيز تلقائيًا ورمز CSRF مع كل طلب يغيّر البيانات

const CSRF_COOKIES = ['__Host-sallah_csrf', 'sallah_csrf'];

function readCookie(name) {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function csrfToken() {
  for (const name of CSRF_COOKIES) {
    const v = readCookie(name);
    if (v) return v;
  }
  return null;
}

async function refreshCsrf() {
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  // نقرأ الرد لآخره: الرد اللي ما ينقرأ يخلي الاتصال مفتوح (والصفحة ما "تهدا" أبدًا)
  await res.text().catch(() => {});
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

// تأكيد الهوية للعمليات الحساسة (Step-up): يسجّله مكوّن StepUpDialog — يعيد true لو أكّد المستخدم الرمز
let stepUpHandler = null;
export function setStepUpHandler(fn) {
  stepUpHandler = fn;
}

export async function api(path, { method = 'GET', body, form, signal, onStream } = {}) {
  const send = async () => {
    const headers = { Accept: onStream ? 'text/event-stream, application/json' : 'application/json' };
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

  if (res.status === 403) {
    const peek = await res.clone().json().catch(() => null);
    // انتهت صلاحية رمز CSRF: نجدده ونعيد المحاولة مرة واحدة
    if (peek?.error?.code === 'csrf_failed' && method !== 'GET') {
      await refreshCsrf();
      res = await send();
    }
    // عملية حساسة تحتاج تأكيد الهوية: نافذة الرمز تظهر، وبعد التأكيد نعيد نفس الطلب تلقائيًا
    else if (peek?.error?.code === 'reauth_required' && stepUpHandler && (await stepUpHandler())) {
      res = await send();
    }
  }

  if (res.status === 204) return null;
  if (onStream && res.ok && res.headers.get('content-type')?.includes('text/event-stream')) return readEvents(res, onStream);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.code || 'server_error', data?.error || {});
  return data;
}

/** تنزيل ملف من الخادم (مثل Excel) — ولو طلب الخادم تأكيد الهوية تظهر نافذة الرمز ثم يكمل التنزيل */
export async function downloadFile(path) {
  const send = () => fetch(`/api${path}`, { credentials: 'same-origin' });
  let res;
  try {
    res = await send();
  } catch {
    throw new ApiError(0, 'network_error');
  }
  if (res.status === 403) {
    const peek = await res.clone().json().catch(() => null);
    if (peek?.error?.code === 'reauth_required' && stepUpHandler && (await stepUpHandler())) res = await send();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error?.code || 'server_error', data?.error || {});
  }
  const disposition = res.headers.get('content-disposition') || '';
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = utf8 ? decodeURIComponent(utf8) : plain || `download.${blob.type.split('/')[1] || 'bin'}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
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

/** يقرا رد Server-Sent Events: كل delta يروح لـ onStream، ويرجّع بيانات حدث done */
async function readEvents(res, onStream) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const name = /^event: (.+)$/m.exec(chunk)?.[1];
      const data = JSON.parse(/^data: (.+)$/m.exec(chunk)?.[1] || 'null');
      if (name === 'delta') onStream(data);
      else if (name === 'done') result = data;
      else if (name === 'error') throw new ApiError(500, data?.code || 'server_error');
    }
  }
  if (!result) throw new ApiError(0, 'network_error');
  return result;
}
