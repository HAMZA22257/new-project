// الدخول بحساب جوجل (OpenID Connect + PKCE). نقطة استبدال الرمز في جوجل تُحاكى بخادم HTTP محلي (للاختبار فقط).
import http from 'node:http';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, uniqueEmail } from './helpers.js';

const CLIENT_ID = '1234567890-test.apps.googleusercontent.com';
const CLIENT_SECRET = 'GOCSPX-test-secret-only-for-tests';
let google;
let nextClaims = null; // ما يرجعه "جوجل" في الطلب القادم
let lastExchange = null;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

before(async () => {
  google = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    lastExchange = Object.fromEntries(new URLSearchParams(body));
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'POST' || lastExchange.client_secret !== CLIENT_SECRET || !lastExchange.code_verifier || !nextClaims) {
      res.writeHead(400);
      return res.end(JSON.stringify({ error: 'invalid_grant' }));
    }
    res.end(JSON.stringify({ access_token: 'x', id_token: `${b64({ alg: 'RS256' })}.${b64(nextClaims)}.sig` }));
  });
  google.listen(0, '127.0.0.1');
  await once(google, 'listening');
  ctx = await setup({ GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET, GOOGLE_TOKEN_URL: `http://127.0.0.1:${google.address().port}/token` });
});
let ctx;
after(async () => {
  google.close();
  await ctx.close();
});

/** يبدأ الدخول بجوجل ويعيد (العميل، state، nonce، رابط جوجل) */
async function start(query = '') {
  const c = ctx.client();
  const res = await c.get(`/api/auth/google/start${query}`);
  assert.equal(res.status, 302);
  const url = new URL(res.headers.get('location'));
  return { c, url, state: url.searchParams.get('state'), nonce: url.searchParams.get('nonce') };
}

function claims(nonce, over = {}) {
  return {
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce,
    sub: `g-${crypto.randomUUID()}`,
    email: uniqueEmail('google'),
    email_verified: true,
    name: 'مستخدم جوجل',
    ...over,
  };
}

async function finish(flow, claimSet) {
  nextClaims = claimSet;
  const res = await flow.c.get(`/api/auth/google/callback?state=${encodeURIComponent(flow.state)}&code=auth-code-1`);
  nextClaims = null;
  return { status: res.status, location: res.headers.get('location'), me: (await flow.c.get('/api/auth/me')).body.user };
}

test('public settings expose that Google sign-in is available (no secrets)', async () => {
  const s = (await ctx.client().get('/api/settings')).body;
  assert.equal(s.auth.google, true);
  assert.ok(!JSON.stringify(s).includes(CLIENT_SECRET));
});

test('start: redirects to Google with state, nonce and PKCE (S256) and an encrypted, short-lived cookie', async () => {
  const { c, url, state, nonce } = await start('?next=/services');
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:5173/api/auth/google/callback');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(state && nonce && url.searchParams.get('code_challenge'));
  const cookie = c.cookies.get('sallah_oauth');
  assert.ok(cookie && !cookie.includes(state), 'state is stored encrypted');
});

test('new customer: account is created verified, signed in, and sent to the requested page', async () => {
  const flow = await start('?next=/services');
  const cl = claims(flow.nonce);
  const r = await finish(flow, cl);
  assert.equal(r.status, 302);
  assert.equal(r.location, '/services');
  assert.equal(r.me.email, cl.email);
  assert.equal(r.me.role, 'customer');
  assert.equal(r.me.emailVerified, true);
  assert.equal(lastExchange.redirect_uri, 'http://localhost:5173/api/auth/google/callback');
  const [row] = await ctx.sql`SELECT google_sub FROM users WHERE email = ${cl.email}`;
  assert.equal(row.google_sub, cl.sub);
  // نفس حساب جوجل مرة أخرى ← نفس المستخدم (بدون حساب مكرر)
  const again = await start();
  const r2 = await finish(again, { ...claims(again.nonce), sub: cl.sub, email: cl.email });
  assert.equal(r2.me.id, r.me.id);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM users WHERE email = ${cl.email}`;
  assert.equal(n, 1);
});

test('new business account goes to company onboarding', async () => {
  const flow = await start('?type=company');
  const r = await finish(flow, claims(flow.nonce));
  assert.equal(r.location, '/company/onboarding');
  assert.equal(r.me.role, 'company');
});

test('sign-up is Google-only once Google is set up: creating an account with email and password is refused', async () => {
  const email = uniqueEmail('pw');
  const res = await ctx.client().post('/api/auth/register', { name: 'علي', email, password: 'Strong#Pass2026', accountType: 'customer', acceptTerms: true });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'google_only');
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM users WHERE email = ${email}`;
  assert.equal(n, 0);
});

test('existing email+password account is linked to Google instead of duplicated', async () => {
  // حساب قديم بالبريد وكلمة المرور (من قبل تفعيل التسجيل بجوجل فقط)
  const { hashPassword } = await import('../src/lib/password.js');
  const existing = { email: uniqueEmail('old') };
  await ctx.sql`
    INSERT INTO users (name, email, password_hash, role, email_verified_at)
    VALUES ('عميل قديم', ${existing.email}, ${await hashPassword('Strong#Pass2026')}, 'customer', now())`;
  const login = await ctx.client().post('/api/auth/login', { email: existing.email, password: 'Strong#Pass2026' });
  assert.equal(login.status, 200, 'old accounts can still sign in with their password');
  const flow = await start();
  const r = await finish(flow, claims(flow.nonce, { email: existing.email }));
  assert.equal(r.status, 302);
  assert.equal(r.me.email, existing.email);
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM users WHERE email = ${existing.email}`;
  assert.equal(n, 1);
});

test('admins and accounts with two-step verification cannot bypass their second factor with Google', async () => {
  const admin = await createAdmin(ctx);
  const flow = await start();
  const r = await finish(flow, claims(flow.nonce, { email: admin.email }));
  assert.equal(r.location, '/login?google=admin');
  assert.equal(r.me, null);
});

test('a Google account with two-step verification must enter its code, and is not locked out', async () => {
  const { encrypt } = await import('../src/lib/crypto.js');
  const { generateTotpSecret, totpCode } = await import('../src/lib/totp.js');
  const sub = `g-${crypto.randomUUID()}`;
  const first = await start();
  const email = (await finish(first, claims(first.nonce, { sub }))).me.email;
  const secret = generateTotpSecret();
  await ctx.sql`UPDATE users SET totp_enabled = true, totp_secret_enc = ${encrypt(secret)} WHERE email = ${email}`;

  const flow = await start(`?next=${encodeURIComponent('/account/wallet')}`);
  const r = await finish(flow, claims(flow.nonce, { sub, email }));
  assert.ok(r.location.startsWith('/login?mfa=1'), r.location);
  assert.ok(r.location.includes('next=%2Faccount%2Fwallet'), r.location);
  assert.equal(r.me, null, 'no session before the code');
  const done = await flow.c.post('/api/auth/login/mfa', { code: totpCode(secret) });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal((await flow.c.get('/api/auth/me')).body.user.email, email);
});

test('rejected: forged state, missing cookie, wrong audience, wrong nonce, unverified email, cancelled', async () => {
  // state مزور
  const f1 = await start();
  nextClaims = claims(f1.nonce);
  const forged = await f1.c.get('/api/auth/google/callback?state=forged&code=x');
  assert.equal(forged.headers.get('location'), '/login?google=expired');
  // بدون كوكي (مثل طلب من موقع آخر)
  const noCookie = await ctx.client().get(`/api/auth/google/callback?state=${f1.state}&code=x`);
  assert.equal(noCookie.headers.get('location'), '/login?google=expired');
  nextClaims = null;
  // جمهور خاطئ
  const f2 = await start();
  assert.equal((await finish(f2, claims(f2.nonce, { aud: 'someone-else.apps.googleusercontent.com' }))).location, '/login?google=failed');
  // nonce خاطئ (إعادة استخدام رمز قديم)
  const f3 = await start();
  assert.equal((await finish(f3, claims('old-nonce'))).location, '/login?google=failed');
  // بريد غير مؤكد في جوجل
  const f4 = await start();
  const r4 = await finish(f4, claims(f4.nonce, { email_verified: false }));
  assert.equal(r4.location, '/login?google=email_unverified');
  assert.equal(r4.me, null);
  // المستخدم ألغى في صفحة جوجل
  const f5 = await start();
  const cancelled = await f5.c.get(`/api/auth/google/callback?state=${f5.state}&error=access_denied`);
  assert.equal(cancelled.headers.get('location'), '/login?google=cancelled');
});

test('open redirects are refused: only same-site paths are kept as the return page', async () => {
  for (const bad of ['//evil.example/x', '/\\evil.example', '/\t/evil.example', '/x\\y']) {
    const flow = await start(`?next=${encodeURIComponent(bad)}`);
    const r = await finish(flow, claims(flow.nonce));
    assert.equal(r.location, '/account', bad);
  }
});

test('someone who registered another person’s email first loses the account when the real owner signs in with Google', async () => {
  const { hashPassword } = await import('../src/lib/password.js');
  const email = uniqueEmail('squatted');
  await ctx.sql`
    INSERT INTO users (name, email, password_hash, role)
    VALUES ('منتحل', ${email}, ${await hashPassword('Strong#Pass2026')}, 'customer')`;
  const squatter = ctx.client();
  assert.equal((await squatter.post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 200);
  const flow = await start();
  const r = await finish(flow, claims(flow.nonce, { email }));
  assert.equal(r.me.email, email);
  assert.equal((await squatter.get('/api/auth/me')).body.user ?? null, null, 'the old session is gone');
  assert.equal((await ctx.client().post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 401, 'the old password is gone');
});

test('a company owner who set a technician’s password through the invite link loses it when the real email owner signs in with Google', async () => {
  const { hashPassword } = await import('../src/lib/password.js');
  const email = uniqueEmail('invited');
  // رابط الدعوة يأكد البريد، فالحساب يبان موثق وكلمة مروره عند صاحب الشركة
  await ctx.sql`
    INSERT INTO users (name, email, password_hash, role, email_verified_at)
    VALUES ('فني مدعو', ${email}, ${await hashPassword('Strong#Pass2026')}, 'staff', now())`;
  const owner = ctx.client();
  assert.equal((await owner.post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 200);
  const flow = await start();
  const r = await finish(flow, claims(flow.nonce, { email }));
  assert.equal(r.me.email, email);
  assert.equal((await owner.get('/api/auth/me')).body.user ?? null, null, 'the owner’s session is gone');
  assert.equal((await ctx.client().post('/api/auth/login', { email, password: 'Strong#Pass2026' })).status, 401, 'and their password');
});

test('an unused invite link stops working once the real email owner signs in with Google', async () => {
  const { hashPassword } = await import('../src/lib/password.js');
  const { sha256 } = await import('../src/lib/crypto.js');
  const email = uniqueEmail('invited-link');
  const [u] = await ctx.sql`
    INSERT INTO users (name, email, password_hash, role, email_verified_at)
    VALUES ('فني مدعو', ${email}, ${await hashPassword('Strong#Pass2026')}, 'staff', now())
    RETURNING id`;
  const raw = 'invite-link-only-test-0123456789abcdefg';
  await ctx.sql`INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (${u.id}, 'reset_password', ${sha256(raw)}, now() + interval '7 days')`;
  const flow = await start();
  assert.equal((await finish(flow, claims(flow.nonce, { email }))).me?.email, email);
  const reset = await ctx.client().post('/api/auth/reset-password', { token: raw, password: 'Another#Strong2026' });
  assert.ok(reset.status >= 400, `the old invite link must not work, got ${reset.status}`);
  assert.equal((await ctx.client().post('/api/auth/login', { email, password: 'Another#Strong2026' })).status, 401);
});

test('an unused invite link, and a two-step code the invite holder set up, die when the real email owner signs in with Google', async () => {
  const { hashPassword } = await import('../src/lib/password.js');
  const { sha256, encrypt } = await import('../src/lib/crypto.js');
  const { generateTotpSecret } = await import('../src/lib/totp.js');
  const email = uniqueEmail('invited-token');
  const [u] = await ctx.sql`
    INSERT INTO users (name, email, password_hash, role, email_verified_at, totp_enabled, totp_secret_enc)
    VALUES ('فني مدعو', ${email}, ${await hashPassword('Strong#Pass2026')}, 'staff', now(), true, ${encrypt(generateTotpSecret())})
    RETURNING id`;
  // رابط دعوة لسه ما استُعمل (يوصل صاحب الشركة)
  const raw = 'invite-token-for-test-0123456789abcdef';
  await ctx.sql`INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at) VALUES (${u.id}, 'reset_password', ${sha256(raw)}, now() + interval '7 days')`;

  const flow = await start();
  const r = await finish(flow, claims(flow.nonce, { email }));
  assert.equal(r.me?.email, email, 'Google sign-in logs the real owner straight in (no code from the invite holder’s TOTP)');
  const row = (await ctx.sql`SELECT totp_enabled, totp_secret_enc, google_sub FROM users WHERE id = ${u.id}`)[0];
  assert.equal(row.totp_enabled, false);
  assert.equal(row.totp_secret_enc, null);
  assert.ok(row.google_sub, 'google is now linked');
  const reset = await ctx.client().post('/api/auth/reset-password', { token: raw, password: 'Another#Strong2026' });
  assert.ok(reset.status >= 400, `the old invite link must not work, got ${reset.status}`);
  assert.equal((await ctx.client().post('/api/auth/login', { email, password: 'Another#Strong2026' })).status, 401);
});
