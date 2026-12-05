// رموز التحقق من جوال الشركة عبر واتساب (WhatsApp Business Platform — Cloud API).
// واجهة Meta تُحاكى بخادم HTTP محلي (للاختبار فقط) يتحقق من شكل الطلب الحقيقي.
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, createAdmin, uniqueCr } from './helpers.js';

const TOKEN = 'EAAtestTokenOnlyForAutomatedTests0123456789abcdefghijkl';
const PHONE_ID = '109876543210987';
const requests = [];
let reject = false;
let meta;
let ctx;
let admin;

before(async () => {
  meta = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body || '{}') });
    res.setHeader('content-type', 'application/json');
    if (reject || req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(400);
      return res.end(JSON.stringify({ error: { message: '(#132001) Template name does not exist in the translation', code: 132001 } }));
    }
    res.end(JSON.stringify({ messaging_product: 'whatsapp', contacts: [{ wa_id: body.to }], messages: [{ id: `wamid.${Date.now()}` }] }));
  });
  meta.listen(0, '127.0.0.1');
  await once(meta, 'listening');
  ctx = await setup({ WHATSAPP_TOKEN: TOKEN, WHATSAPP_PHONE_NUMBER_ID: PHONE_ID, WHATSAPP_API_BASE: `http://127.0.0.1:${meta.address().port}` });
  admin = await createAdmin(ctx);
});
after(async () => {
  meta.close();
  await ctx.close();
});

async function companyOwner() {
  const owner = await registerVerified(ctx, { accountType: 'company' });
  const catalog = (await owner.get('/api/catalog')).body;
  const riyadh = catalog.cities.find((c) => c.slug === 'riyadh');
  const res = await owner.post('/api/company', { crNumber: uniqueCr(), name: 'شركة الرسائل', cityId: riyadh.id, phone: '0551239876' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return owner;
}

test('company phone code goes out on WhatsApp as an approved authentication template, and verifies the number', async () => {
  const owner = await companyOwner();
  const me = (await owner.get('/api/company')).body;
  assert.equal(me.integrations.phoneChannel, 'whatsapp');

  const sent = await owner.post('/api/company/phone/send-code');
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.delivery, 'whatsapp');

  const last = requests.at(-1);
  assert.equal(last.url, `/${PHONE_ID}/messages`);
  assert.equal(last.auth, `Bearer ${TOKEN}`);
  assert.equal(last.body.messaging_product, 'whatsapp');
  assert.equal(last.body.to, '966551239876', 'international format without +');
  assert.equal(last.body.type, 'template');
  assert.equal(last.body.template.name, 'fazaa_code');
  assert.equal(last.body.template.language.code, 'ar');
  const bodyParam = last.body.template.components.find((c) => c.type === 'body').parameters[0].text;
  const buttonParam = last.body.template.components.find((c) => c.type === 'button').parameters[0].text;
  assert.match(bodyParam, /^\d{6}$/);
  assert.equal(buttonParam, bodyParam, 'copy-code button carries the same code');
  assert.equal(bodyParam, sent.body.devCode);

  assert.equal((await owner.post('/api/company/phone/verify', { code: bodyParam })).status, 200);
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, true);
});

test('if Meta rejects the message, nothing is stored and the company sees an honest error', async () => {
  const owner = await companyOwner();
  reject = true;
  const sent = await owner.post('/api/company/phone/send-code');
  reject = false;
  assert.equal(sent.status, 502);
  assert.equal(sent.body.error.code, 'whatsapp_send_failed');
  const [{ n }] = await ctx.sql`SELECT COUNT(*)::int AS n FROM phone_otps po JOIN companies c ON c.id = po.company_id WHERE c.name = 'شركة واتساب' AND po.consumed_at IS NULL`;
  assert.equal(n, 0);
});

test('admin: WhatsApp status is shown without secrets, and a test code can be sent to any number', async () => {
  const integrations = (await admin.get('/api/admin/integrations')).body.integrations;
  assert.equal(integrations.whatsapp.configured, true);
  assert.ok(!JSON.stringify(integrations).includes(TOKEN), 'token never leaves the server');
  const ok = await admin.post('/api/admin/integrations/whatsapp/test', { phone: '+201000000000' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(requests.at(-1).body.to, '201000000000');
  reject = true;
  const bad = await admin.post('/api/admin/integrations/whatsapp/test', { phone: '+201000000000' });
  reject = false;
  assert.equal(bad.status, 502);
  assert.match(bad.body.error.detail, /Template name does not exist/);
  // العملاء والشركات لا يصلون لاختبار الإدارة
  const owner = await companyOwner();
  assert.equal((await owner.post('/api/admin/integrations/whatsapp/test', { phone: '+201000000000' })).status, 403);
});
