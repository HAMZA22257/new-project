// جولة ٢٦ (هجوم حي): كل دور (زائر، عميل، فني، شركة، مدير بصلاحية محدودة) يهاجم كل مسار في الموقع
// ببيانات عميل وشركة ثانيين. المطلوب: ولا خطأ 500، ولا بيانات الضحية تطلع في أي رد، وولا صف للضحية يتغيّر.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, createAdmin, verifiedCompany } from './helpers.js';

const ROUTES = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/routes');
const MOUNT = { 'auth.js': '/api/auth', 'me.js': '/api/me', 'requests.js': '/api/requests', 'orgs.js': '/api/orgs', 'jobs.js': '/api/jobs', 'questions.js': '/api/questions', 'deals.js': '/api/deals', 'company.js': '/api/company', 'staff.js': '/api/staff', 'reports.js': '/api/reports', 'marketSeller.js': '/api/market/seller', 'market.js': '/api/market', 'marketWanted.js': '/api/market/wanted', 'adminMarket.js': '/api/admin/market', 'admin.js': '/api/admin', 'public.js': '/api', 'files.js': '/uploads' };
// إجراءات تمس جلسة المهاجم نفسه أو حسابه (مو بيانات الضحية)
const SKIP = /^(POST \/api\/auth\/(logout|logout-all|2fa|login|register|step-up|google)|DELETE \/api\/(me|auth\/sessions|auth\/devices)(\/|$)|\w+ \/api\/admin\/backups)/;

function routes() {
  const out = [];
  for (const [file, base] of Object.entries(MOUNT)) {
    const src = fs.readFileSync(path.join(ROUTES, file), 'utf8');
    for (const m of src.matchAll(/^\s*(?:r|router)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/gm)) out.push({ method: m[1].toUpperCase(), path: base + (m[3] === '/' ? '' : m[3]) });
  }
  return out;
}

let ctx;
let victim;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

const CANARY_PHONE = '0551239876';
const CANARY_ADDRESS = 'شارع الكناري السري 77';
const CANARY_NOTE = 'رسالة كناري خاصة بين العميل والشركة';

async function seed() {
  const admin = await createAdmin(ctx);
  const a = await verifiedCompany(ctx, admin, { name: 'شركة الضحية للتكييف' });
  const b = await verifiedCompany(ctx, admin, { name: 'شركة المهاجم للتكييف' });
  const customer = await registerVerified(ctx, { name: 'عميل الضحية' });
  const city = a.city.id;
  const f = new FormData();
  for (const [k, v] of Object.entries({ companyId: a.companyId, serviceId: a.service.id, details: 'المكيف ما يبرد ويطلع صوت غريب من الوحدة الخارجية', cityId: city, contactPhone: CANARY_PHONE, address: CANARY_ADDRESS })) f.append(k, String(v));
  const made = await customer.request('POST', '/api/requests', { form: f });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const ref = made.body.ref;
  assert.equal((await a.owner.post(`/api/requests/${ref}/status`, { status: 'accepted' })).status, 200);
  assert.equal((await customer.post(`/api/requests/${ref}/messages`, { body: CANARY_NOTE })).status, 201);
  const addr = await customer.post('/api/me/addresses', { label: 'البيت', cityId: city, address: CANARY_ADDRESS });
  assert.equal(addr.status, 201, JSON.stringify(addr.body));

  const tech = async (co, name) => {
    const t = await registerVerified(ctx, { name });
    const [{ id }] = await ctx.sql`SELECT id FROM users WHERE email = ${t.email}`;
    await ctx.sql`UPDATE users SET role = 'staff' WHERE id = ${id}`;
    await ctx.sql`INSERT INTO company_members (company_id, user_id) VALUES (${co.companyId}, ${id})`;
    return { client: t, id };
  };
  const techA = await tech(a, 'فني الضحية');
  await ctx.sql`UPDATE service_requests SET assigned_to = ${techA.id} WHERE ref = ${ref}`;
  const techB = await tech(b, 'فني المهاجم');
  const content = await createAdmin(ctx);
  await ctx.sql`UPDATE users SET admin_scopes = '{content}' WHERE email = ${content.email}`;

  const [req] = await ctx.sql`SELECT id FROM service_requests WHERE ref = ${ref}`;
  const [msg] = await ctx.sql`SELECT id FROM request_messages WHERE request_id = ${req.id} ORDER BY id DESC LIMIT 1`;
  const [cust] = await ctx.sql`SELECT id, email FROM users WHERE email = ${customer.email}`;
  const [owner] = await ctx.sql`SELECT owner_id FROM companies WHERE id = ${a.companyId}`;
  victim = {
    ref,
    slug: a.slug,
    ids: [req.id, addr.body.addresses?.at(-1)?.id ?? req.id, msg.id, cust.id, a.companyId, techA.id],
    userIds: [cust.id, techA.id, owner.owner_id],
    companyId: a.companyId,
    requestId: req.id,
    canaries: [CANARY_PHONE, CANARY_PHONE.slice(1), CANARY_ADDRESS, CANARY_NOTE, cust.email],
  };
  return {
    visitor: ctx.client(),
    customer: await registerVerified(ctx, { name: 'عميل مهاجم' }),
    technician: techB.client,
    company: b.owner,
    scopedAdmin: content,
  };
}

const fill = (p, id) =>
  p
    .replace(/:ref\b/g, victim.ref)
    .replace(/:(slug|service|city)\b/g, victim.slug)
    .replace(/:(token|group|file)\b/g, 'AAAAAAAAAAAAAAAAAAAAAAAA')
    .replace(/:folder\b/g, 'logos')
    .replace(/:section\b/g, 'seo')
    .replace(/:(userId|companyId)\b/g, String(id))
    .replace(/:\w+/g, String(id));

async function snapshot() {
  const [row] = await ctx.sql`
    SELECT (SELECT row_to_json(x) FROM (SELECT status, company_id, customer_id, assigned_to, quote_amount, appointment_date, contact_phone, address, paid_halalas FROM service_requests WHERE id = ${victim.requestId}) x) AS request,
           (SELECT row_to_json(x) FROM (SELECT name, status, plan, owner_id, slug, description, phone, whatsapp, website FROM companies WHERE id = ${victim.companyId}) x) AS company,
           (SELECT json_agg(x ORDER BY x.id) FROM (SELECT id, role, email, status, password_hash, admin_scopes, totp_enabled FROM users WHERE id IN ${ctx.sql(victim.userIds)}) x) AS users,
           (SELECT json_agg(x ORDER BY x.id) FROM (SELECT id, address FROM user_addresses WHERE user_id = ${victim.userIds[0]}) x) AS addresses,
           (SELECT COUNT(*) FROM request_messages WHERE request_id = ${victim.requestId}) AS messages,
           (SELECT COUNT(*) FROM company_services WHERE company_id = ${victim.companyId}) AS services,
           (SELECT COUNT(*) FROM company_members WHERE company_id = ${victim.companyId}) AS members`;
  return JSON.stringify(row);
}

test('every role attacks every route with another account’s data: no leak, no change, no server error', { timeout: 20 * 60_000 }, async () => {
  const roles = await seed();
  const all = routes();
  assert.ok(all.length > 350, `only ${all.length} routes found`);
  const problems = [];
  let sent = 0;
  const leaks = (text) => victim.canaries.filter((c) => text.includes(c));
  const hit = async (role, client, method, url) => {
    const res = await client.request(method, url, method === 'GET' ? {} : { body: {} });
    sent++;
    const text = res.body ? JSON.stringify(res.body) : res.buffer?.toString('utf8') || '';
    if (res.status >= 500) problems.push(`${role} ${method} ${url} → ${res.status}`);
    const found = leaks(text);
    if (found.length && res.status < 400) problems.push(`${role} ${method} ${url} leaked ${found.join(' | ')}`);
  };

  // القراءة
  const gets = all.filter((r) => r.method === 'GET');
  for (const [role, client] of Object.entries(roles)) {
    for (const r of gets) {
      const urls = /:\w+/.test(r.path) ? [...new Set(victim.ids.map((id) => fill(r.path, id)))] : [r.path];
      for (const url of urls) await hit(role, client, 'GET', url);
    }
  }

  // الكتابة على موارد الضحية (كل مسار فيه رقم أو مرجع) + محاولات رفع الصلاحية
  const before = await snapshot();
  const writes = all.filter((r) => r.method !== 'GET' && /:\w+/.test(r.path) && !SKIP.test(`${r.method} ${r.path}`));
  for (const [role, client] of Object.entries(roles)) {
    for (const r of writes) for (const id of victim.ids) await hit(role, client, r.method, fill(r.path, id));
    await client.request('PATCH', '/api/me', { body: { role: 'admin', adminScopes: null, emailVerified: true, status: 'active' } });
    await client.request('PATCH', '/api/company', { body: { status: 'verified', plan: 'pro', ownerId: victim.userIds[0], id: victim.companyId } });
  }
  assert.equal(await snapshot(), before, 'an intruder changed the victim’s data');
  assert.ok(sent > 3000, `only ${sent} attack requests`);
  // المهاجمين كانوا داخلين فعلًا طول الهجوم (مو مرفوضين لأن جلستهم طاحت)
  for (const [role, client] of Object.entries(roles)) if (role !== 'visitor') assert.ok((await client.get('/api/auth/me')).body.user, role + ' session still alive');

  const [esc] = await ctx.sql`SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND admin_scopes IS NULL`;
  assert.equal(esc.n, 1, 'nobody became a full admin');
  const [{ plan }] = await ctx.sql`SELECT c.plan FROM companies c JOIN users u ON u.id = c.owner_id WHERE c.name = 'شركة المهاجم للتكييف'`;
  assert.notEqual(plan, 'pro', 'a company cannot give itself Pro');

  // جلسة مزوّرة أو معدّلة ما تفتح شي
  const forged = ctx.client();
  forged.cookies.set('sallah_sid', 'A'.repeat(43));
  assert.equal((await forged.get('/api/me/addresses')).status, 401);
  assert.equal((await forged.get('/api/admin/stats')).status, 401);

  assert.deepEqual(problems, [], problems.slice(0, 40).join('\n'));
});
