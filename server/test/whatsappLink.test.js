// التوثيق التلقائي عبر رقم واتساب المالك المربوط بالموقع (جهاز مرتبط):
// الشركة ترسل رسالة فيها رمز من رقمها ← الموقع يطابق رقم المرسل (من واتساب نفسه) والرمز ← شارة "تواصل موثّق" بدون أي تدخل.
// الاتصال الحقيقي بواتساب لا يعمل في الاختبارات؛ نحاكي حالة "مربوط" ونمرر الرسائل الواردة لنفس الدالة التي يستدعيها الاتصال.
import { test, before, after } from 'node:test';
import { setup, assert, registerVerified, createAdmin, uniqueCr } from './helpers.js';

let ctx;
let admin;
let link;
let inbox;
let phoneSeq = 0;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  link = await import('../src/integrations/whatsappLink.js');
  inbox = await import('../src/services/phoneCode.js');
});
after(async () => {
  link.__setWhatsappLinkForTests({ status: 'off', number: null });
  await ctx.close();
});

const LINKED = '+966500001234';

async function company(name = 'شركة التوثيق التلقائي') {
  phoneSeq += 1;
  const local = `057${String(Date.now() % 1e6).padStart(6, '0')}${phoneSeq % 10}`;
  const owner = await registerVerified(ctx, { accountType: 'company' });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  const res = await owner.post('/api/company', { crNumber: uniqueCr(), name, cityId: riyadh.id, phone: local });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { owner, id: res.body.company.id, phone: res.body.company.phone };
}

const messageFrom = (url) => decodeURIComponent(url.split('?text=')[1]);

test('extracts the code only from verification messages (customer chats are ignored)', () => {
  assert.equal(inbox.extractVerificationCode('توثيق رقم شركة "س" في فزعة\nرمز التوثيق: 123456'), '123456');
  assert.equal(inbox.extractVerificationCode('رمز التوثيق: ١٢٣٤٥٦'), '123456', 'Arabic-Indic digits');
  assert.equal(inbox.extractVerificationCode(' 654321 '), '654321', 'just the code');
  assert.equal(inbox.extractVerificationCode('السلام عليكم، عندي استفسار عن طلب 123456'), null);
  assert.equal(inbox.extractVerificationCode('رمز التوثيق: 1234567'), null, 'seven digits is not a code');
});

test('linked number: the company sends the ready message and is verified automatically, then gets a reply', async () => {
  link.__setWhatsappLinkForTests({ status: 'connected', number: LINKED });
  const { owner, id, phone } = await company();
  const before = (await owner.get('/api/company')).body.integrations;
  assert.equal(before.whatsappAuto, true);
  assert.equal(before.whatsappInbound, true);

  const req = await owner.post('/api/company/phone/whatsapp-request');
  assert.equal(req.status, 200, JSON.stringify(req.body));
  assert.equal(req.body.auto, true);
  assert.ok(req.body.whatsappUrl.startsWith(`https://wa.me/${LINKED.slice(1)}?text=`), 'message goes to the linked number');
  assert.equal((await owner.get('/api/company')).body.company.contactRequest.auto, true);
  // التوثيق التلقائي لا يرسل إشعارًا للإدارة
  const [adminNote] = await ctx.sql`SELECT 1 FROM notifications WHERE type = 'contact_whatsapp_request' AND data->>'company' = 'شركة التوثيق التلقائي'`;
  assert.equal(adminNote, undefined);

  // رسالة من رقم آخر بنفس الرمز لا توثّق شيئًا
  const stranger = await inbox.handleIncomingWhatsapp({ phone: '+966599999999', text: messageFrom(req.body.whatsappUrl), senderKey: 'x1@lid' });
  assert.equal(stranger.result, 'no_request');
  assert.match(stranger.reply, /نفس رقم الجوال المسجّل/, 'explains that the message must come from the registered number');
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, false);

  const done = await inbox.handleIncomingWhatsapp({ phone, text: messageFrom(req.body.whatsappUrl), senderKey: 'x2@s.whatsapp.net' });
  assert.equal(done.result, 'verified');
  assert.match(done.reply, /توثّق رقم شركة "شركة التوثيق التلقائي"/);
  const me = (await owner.get('/api/company')).body.company;
  assert.equal(me.contactVerified, true);
  assert.equal(me.contactRequest, null);
  const [history] = await ctx.sql`SELECT method, note FROM company_verifications WHERE company_id = ${id} AND action = 'contact_verified'`;
  assert.deepEqual({ ...history }, { method: 'system', note: 'whatsapp_auto' });
  const [ownerNote] = await ctx.sql`SELECT 1 FROM notifications n JOIN companies c ON c.owner_id = n.user_id WHERE c.id = ${id} AND n.type = 'contact_verified'`;
  assert.ok(ownerNote, 'owner is notified');

  // نفس الرسالة مرة ثانية: لا شيء مفتوح
  const again = await inbox.handleIncomingWhatsapp({ phone, text: messageFrom(req.body.whatsappUrl), senderKey: 'x3@s.whatsapp.net' });
  assert.equal(again.result, 'no_request');
});

test('wrong codes count as attempts (max 5), hidden numbers and normal chats get no verification', async () => {
  link.__setWhatsappLinkForTests({ status: 'connected', number: LINKED });
  const { owner, phone } = await company('شركة المحاولات');
  const req = await owner.post('/api/company/phone/whatsapp-request');
  assert.equal(req.status, 200);
  const wrongCode = req.body.code === '000000' ? '111111' : '000000';

  const wrong = await inbox.handleIncomingWhatsapp({ phone, text: `رمز التوثيق: ${wrongCode}`, senderKey: 'w1@s.whatsapp.net' });
  assert.equal(wrong.result, 'wrong_code');
  assert.ok(wrong.reply);
  const wrongAgain = await inbox.handleIncomingWhatsapp({ phone, text: `رمز التوثيق: ${wrongCode}`, senderKey: 'w1@s.whatsapp.net' });
  assert.equal(wrongAgain.reply, null, 'at most one failure reply per minute per sender');
  const [{ attempts }] = await ctx.sql`SELECT attempts FROM phone_otps WHERE phone = ${phone} AND channel = 'whatsapp_inbound' AND consumed_at IS NULL`;
  assert.equal(attempts, 2);

  const chat = await inbox.handleIncomingWhatsapp({ phone, text: 'السلام عليكم، متى يتم التوثيق؟', senderKey: 'w1@s.whatsapp.net' });
  assert.deepEqual(chat, { result: 'ignored', reply: null });
  const hidden = await inbox.handleIncomingWhatsapp({ phone: null, text: messageFrom(req.body.whatsappUrl), senderKey: 'h1@lid' });
  assert.equal(hidden.result, 'hidden_number');
  assert.ok(hidden.reply);

  // المالك جرّب من نفس الجوال المربوط (محادثة "أنت"): لا توثيق، ورد يشرح السبب
  const self = await inbox.handleIncomingWhatsapp({ phone: null, text: messageFrom(req.body.whatsappUrl), senderKey: 'me@s.whatsapp.net', self: true });
  assert.equal(self.result, 'self_chat');
  assert.match(self.reply, /نفس الرقم المربوط/);
  const selfChat = await inbox.handleIncomingWhatsapp({ phone: null, text: 'ملاحظة لنفسي', senderKey: 'me@s.whatsapp.net', self: true });
  assert.equal(selfChat.result, 'ignored', 'normal notes to self are left alone');
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, false);

  // بعد 5 محاولات خاطئة حتى الرمز الصحيح لا يُقبل
  await ctx.sql`UPDATE phone_otps SET attempts = 5 WHERE phone = ${phone} AND channel = 'whatsapp_inbound'`;
  const locked = await inbox.handleIncomingWhatsapp({ phone, text: messageFrom(req.body.whatsappUrl), senderKey: 'w2@s.whatsapp.net' });
  assert.equal(locked.result, 'no_request');
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, false);
});

test('a company number from another country (Egypt, with its code) is verified the same way', async () => {
  link.__setWhatsappLinkForTests({ status: 'connected', number: LINKED });
  const owner = await registerVerified(ctx, { accountType: 'company' });
  const riyadh = (await owner.get('/api/catalog')).body.cities.find((c) => c.slug === 'riyadh');
  const egyptian = `+2010${String(Date.now() % 1e8).padStart(8, '0')}`;
  const noCode = await owner.post('/api/company', { crNumber: uniqueCr(), name: 'شركة دولية', cityId: riyadh.id, phone: `0${egyptian.slice(3)}` });
  assert.equal(noCode.status, 422, 'without a country code the number is read as Saudi and rejected');
  const res = await owner.post('/api/company', { crNumber: uniqueCr(), name: 'شركة دولية', cityId: riyadh.id, phone: egyptian });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.company.phone, egyptian);
  assert.equal(res.body.company.phoneIsMobile, true);

  const req = await owner.post('/api/company/phone/whatsapp-request');
  assert.equal(req.status, 200, JSON.stringify(req.body));
  const done = await inbox.handleIncomingWhatsapp({ phone: egyptian, text: messageFrom(req.body.whatsappUrl), senderKey: 'eg@s.whatsapp.net' });
  assert.equal(done.result, 'verified');
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, true);
});

test('changing the company phone invalidates the pending request', async () => {
  link.__setWhatsappLinkForTests({ status: 'connected', number: LINKED });
  const { owner, phone } = await company('شركة تغيير الرقم');
  const req = await owner.post('/api/company/phone/whatsapp-request');
  assert.equal((await owner.patch('/api/company', { phone: '0581234567' })).status, 200);
  const res = await inbox.handleIncomingWhatsapp({ phone, text: messageFrom(req.body.whatsappUrl), senderKey: 'p1@s.whatsapp.net' });
  assert.equal(res.result, 'no_request');
  assert.equal((await owner.get('/api/company')).body.company.contactVerified, false);
});

test('not linked: falls back to the manual flow through the site WhatsApp number', async () => {
  link.__setWhatsappLinkForTests({ status: 'unlinked', number: null });
  const { owner } = await company('شركة التأكيد اليدوي');
  const me = (await owner.get('/api/company')).body.integrations;
  assert.equal(me.whatsappAuto, false);
  assert.equal(me.whatsappInbound, false, 'no linked number and no site number yet');
  assert.equal((await owner.post('/api/company/phone/whatsapp-request')).status, 503);
});

test('session keys are stored encrypted in the database and restored exactly after a restart', async () => {
  const first = await link.__authStateForTests();
  const { B } = first;
  first.creds.me = { id: '966500001234:7@s.whatsapp.net', name: 'فزعة' };
  await first.saveCreds();
  const preKey = B.Curve.generateKeyPair();
  const session = new Uint8Array([1, 2, 3, 250]);
  await first.keys.set({ 'pre-key': { 11: preKey }, session: { 'abc.0': session } });

  const rows = await ctx.sql`SELECT key, value FROM whatsapp_link_state ORDER BY key`;
  assert.deepEqual(rows.map((r) => r.key), ['creds', 'pre-key:11', 'session:abc.0']);
  assert.ok(rows.every((r) => r.value.startsWith('v1.')), 'AES-GCM ciphertext');
  assert.ok(!rows.some((r) => r.value.includes('966500001234')), 'no plaintext in the database');

  // "إعادة تشغيل": مخزن جديد يقرأ من قاعدة البيانات
  const second = await link.__authStateForTests();
  assert.equal(second.creds.me.id, '966500001234:7@s.whatsapp.net');
  assert.deepEqual(Buffer.from(second.creds.noiseKey.private), Buffer.from(first.creds.noiseKey.private));
  const got = await second.keys.get('pre-key', ['11', '12']);
  assert.deepEqual(Buffer.from(got['11'].private), Buffer.from(preKey.private));
  assert.ok(got['12'] == null, 'missing keys come back empty');
  assert.deepEqual(Buffer.from((await second.keys.get('session', ['abc.0']))['abc.0']), Buffer.from(session));

  await second.keys.set({ session: { 'abc.0': null } });
  assert.equal((await ctx.sql`SELECT 1 FROM whatsapp_link_state WHERE key = 'session:abc.0'`).length, 0, 'deleting a key removes the row');
  await second.clear();
  assert.equal((await ctx.sql`SELECT 1 FROM whatsapp_link_state`).length, 0);
});

test('admin: link status is visible to admins only, and linking is refused when disabled', async () => {
  link.__setWhatsappLinkForTests({ status: 'off', number: null });
  const status = await admin.get('/api/admin/integrations/whatsapp-link');
  assert.equal(status.status, 200);
  assert.equal(status.body.link.status, 'off');
  assert.equal(status.body.link.available, false);
  assert.ok('whatsappLink' in (await admin.get('/api/admin/integrations')).body.integrations);
  const start = await admin.post('/api/admin/integrations/whatsapp-link', {});
  assert.equal(start.status, 503);
  assert.equal(start.body.error.code, 'whatsapp_link_disabled');
  assert.equal((await admin.post('/api/admin/integrations/whatsapp-link/test')).status, 409);
  const { owner } = await company('شركة بدون صلاحية');
  assert.equal((await owner.get('/api/admin/integrations/whatsapp-link')).status, 403);
  assert.equal((await owner.post('/api/admin/integrations/whatsapp-link', {})).status, 403);
});
