// أدوات مشتركة للاختبارات: قاعدة بيانات نظيفة لكل ملف اختبار، خادم حقيقي على منفذ عشوائي،
// وعميل HTTP يحفظ الكوكيز ويرسل رمز CSRF مثل المتصفح تمامًا.
import assert from 'node:assert/strict';
import { once } from 'node:events';

export { assert };

export async function setup(env = {}) {
  Object.assign(process.env, env);
  const { sql } = await import('../src/db/index.js');
  const [{ db }] = await sql`SELECT current_database() AS db`;
  if (!/test/.test(db)) throw new Error(`Refusing to run tests against non-test database "${db}"`);
  await sql.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public;').simple();
  const { runMigrations } = await import('../src/db/migrate.js');
  await runMigrations();
  const { createApp } = await import('../src/app.js');
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = {
    base,
    sql,
    server,
    client: () => new Client(base),
    async close() {
      server.close();
      await sql.end({ timeout: 2 });
    },
  };
  return ctx;
}

export class Client {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
  }
  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  store(res) {
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      const expired = attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a)) || value === '';
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  async request(method, url, { body, form, headers = {}, csrf = true, origin = 'http://localhost:5173' } = {}) {
    if (method !== 'GET' && !this.cookies.has('fazaa_csrf')) await this.request('GET', '/api/auth/csrf');
    const h = { ...headers, cookie: this.cookieHeader() };
    if (origin && method !== 'GET') h.origin = origin;
    if (csrf && method !== 'GET' && this.cookies.get('fazaa_csrf')) h['x-csrf-token'] = this.cookies.get('fazaa_csrf');
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      h['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(this.base + url, { method, headers: h, body: payload, redirect: 'manual' });
    this.store(res);
    const type = res.headers.get('content-type') || '';
    let json = null;
    let buffer = null;
    if (type.includes('application/json')) json = await res.json().catch(() => null);
    else buffer = Buffer.from(await res.arrayBuffer());
    return { status: res.status, body: json, buffer, headers: res.headers };
  }
  get(url, o) {
    return this.request('GET', url, o);
  }
  post(url, body, o = {}) {
    return this.request('POST', url, { ...o, body });
  }
  patch(url, body, o = {}) {
    return this.request('PATCH', url, { ...o, body });
  }
  put(url, body, o = {}) {
    return this.request('PUT', url, { ...o, body });
  }
  del(url, body, o = {}) {
    return this.request('DELETE', url, { ...o, body });
  }
  upload(url, field, files, fields = {}) {
    const form = new FormData();
    for (const f of [].concat(files)) form.append(field, new Blob([f.buffer], { type: f.type }), f.name || 'file');
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
    return this.request('POST', url, { form });
  }
}

let counter = 0;
export function uniqueEmail(prefix = 'user') {
  counter += 1;
  return `${prefix}.${Date.now().toString(36)}${counter}@gmail.com`;
}

export async function outbox() {
  return (await import('../src/integrations/email.js')).testOutbox;
}

export async function lastToken(email, pathPart) {
  const box = await outbox();
  const mail = [...box].reverse().find((m) => m.to === email && m.text.includes(pathPart));
  assert.ok(mail, `no email to ${email} containing ${pathPart}`);
  return new URL(mail.text.match(/https?:\/\/\S+/)[0]).searchParams.get('token');
}

export async function registerVerified(ctx, { email = uniqueEmail(), accountType = 'customer', name = 'مستخدم اختبار' } = {}) {
  const c = ctx.client();
  const res = await c.post('/api/auth/register', { name, email, password: 'Strong#Pass2026', accountType, acceptTerms: true });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  // التسجيل ما يدخّل الحساب: الرمز اللي وصل البريد يأكده ويدخّله
  const mail = [...(await outbox())].reverse().find((m) => m.to === email && /^[0-9]{6} /.test(m.subject));
  assert.ok(mail, 'no confirmation code for ' + email);
  const ok = await c.post('/api/auth/verify-email-code', { email, code: mail.subject.slice(0, 6) });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  c.email = email;
  return c;
}

/** حساب مدير مع تحقق بخطوتين مفعّل (كما يتطلب الإنتاج) */
export async function createAdmin(ctx, email = uniqueEmail('owner')) {
  const { hashPassword } = await import('../src/lib/password.js');
  const { encrypt } = await import('../src/lib/crypto.js');
  const { generateTotpSecret, totpCode, currentStep } = await import('../src/lib/totp.js');
  const secret = generateTotpSecret();
  await ctx.sql`
    INSERT INTO users (name, email, password_hash, role, email_verified_at, totp_enabled, totp_secret_enc)
    VALUES ('مالك المنصة', ${email}, ${await hashPassword('Owner#Pass2026!')}, 'admin', now(), true, ${encrypt(secret)})`;
  const c = ctx.client();
  const login = await c.post('/api/auth/login', { email, password: 'Owner#Pass2026!' });
  assert.equal(login.status, 200);
  assert.equal(login.body.mfaRequired, true);
  const mfa = await c.post('/api/auth/login/mfa', { code: totpCode(secret, currentStep()) });
  assert.equal(mfa.status, 200, JSON.stringify(mfa.body));
  c.email = email;
  c.totpSecret = secret;
  return c;
}

export async function makeImage(width = 64, height = 64, format = 'png') {
  const sharp = (await import('sharp')).default;
  const buffer = await sharp({ create: { width, height, channels: 3, background: { r: 30, g: 140, b: 120 } } })
    [format]()
    .toBuffer();
  return { buffer, type: `image/${format === 'jpeg' ? 'jpeg' : format}`, name: `photo.${format}` };
}

export function makePdf(extra = '') {
  const text = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R ${extra} >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`;
  return { buffer: Buffer.from(text, 'latin1'), type: 'application/pdf', name: 'cr.pdf' };
}

let crCounter = 0;
export function uniqueCr() {
  crCounter += 1;
  return `70${String(Date.now() % 1e7).padStart(7, '0')}${crCounter % 10}`;
}

/** الكتالوج مع أحياء الرياض وجدة (الكتالوج العام بدون أحياء) */
export async function fullCatalog(client) {
  const body = (await client.get('/api/catalog')).body;
  for (const c of body.cities.filter((x) => ['riyadh', 'jeddah'].includes(x.slug))) c.areas = (await client.get('/api/cities/' + c.slug + '/areas')).body.areas;
  return body;
}

/** شركة كاملة وموثقة (تسجيل ← ملف كامل ← وثيقة ← إرسال ← قبول الإدارة) */
export async function verifiedCompany(ctx, admin, { name = 'شركة الاختبار للتكييف', cityId, serviceSlug = 'ac', price = 150, lat = null, lng = null } = {}) {
  const owner = await registerVerified(ctx, { accountType: 'company', name: 'مالك شركة' });
  const cities = (await fullCatalog(owner)).cities;
  const city = cityId ? cities.find((c) => c.id === cityId) : cities.find((c) => c.slug === 'riyadh');
  const created = await owner.post('/api/company', { crNumber: uniqueCr(), name, cityId: city.id, phone: '0551234567' });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const companyId = created.body.company.id;
  await owner.patch('/api/company', {
    description: 'نقدم خدمات صيانة وتركيب وتنظيف المكيفات بجميع أنواعها بخبرة طويلة وضمان على العمل.',
    ...(lat != null ? { lat, lng } : {}),
    foundedYear: 2012,
  });
  assert.equal((await owner.upload('/api/company/logo', 'logo', await makeImage())).status, 200);
  assert.equal((await owner.upload('/api/company/documents', 'file', makePdf())).status, 201);
  const catalog = (await owner.get('/api/catalog')).body;
  const service = catalog.categories.flatMap((c) => c.services).find((s) => s.slug === serviceSlug);
  const off = await owner.post('/api/company/offerings', {
    serviceId: service.id,
    title: 'تنظيف مكيف سبليت',
    prices: [{ priceType: 'from', min: price }],
  });
  assert.equal(off.status, 201, JSON.stringify(off.body));
  const submitted = await owner.post('/api/company/submit');
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  const docs = (await admin.get(`/api/admin/companies/${companyId}`)).body.documents;
  assert.equal((await admin.post(`/api/admin/companies/${companyId}/documents/${docs[0].id}`, { action: 'accept' })).status, 200);
  const approved = await admin.post(`/api/admin/companies/${companyId}/status`, { action: 'approve' });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const slug = (await owner.get('/api/company')).body.company.slug;
  return { owner, companyId, slug, service, city };
}
