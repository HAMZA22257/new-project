// الفحص الشامل، الجزء ٦: طلبات الخدمة (المحادثة، عرض السعر، التقييم، الضمان)
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, registerVerified } from './helpers.js';

let ctx;
let admin;
let a;
let catalog;

before(async () => {
  ctx = await setup();
  admin = await createAdmin(ctx);
  a = await verifiedCompany(ctx, admin, { name: 'مؤسسة الفحص السادس' });
  catalog = (await ctx.client().get('/api/catalog')).body;
});
after(() => ctx.close());

const form = (fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, String(x));
  return f;
};
const city = () => catalog.cities.find((c) => c.slug === 'riyadh') || catalog.cities[0];

test('two halves of a phone number sent at the same moment do not both stay in the chat', async () => {
  for (let round = 0; round < 3; round++) {
    const customer = await registerVerified(ctx, { name: `عميل الرسائل المتزامنة ${round + 1}` });
    const made = await customer.request('POST', '/api/requests', {
      form: form({ companyId: a.companyId, serviceId: a.service.id, cityId: city().id, details: 'أبي صيانة مكيف شباك في الصالة', contactPhone: '0553334445' }),
    });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const send = (body) => customer.post(`/api/requests/${made.body.ref}/messages`, { body });
    const sent = await Promise.all([send('0551'), send('234567')]);
    const kept = await ctx.sql`
      SELECT m.body FROM request_messages m JOIN service_requests sr ON sr.id = m.request_id
      WHERE sr.ref = ${made.body.ref} AND m.sender_side = 'customer' ORDER BY m.id`;
    assert.ok(kept.length <= 1, `round ${round + 1}: both halves stayed in the chat: ${kept.map((m) => m.body).join(' + ')}`);
    assert.ok(sent.filter((r) => r.status === 201).length <= 1, `round ${round + 1}: both halves were accepted`);
    for (const r of sent.filter((x) => x.status !== 201)) assert.equal(r.body.error.code, 'contact_info_blocked');
  }
});

test('a third message sent with the two halves does not hide them from the check', async () => {
  for (let round = 0; round < 4; round++) {
    const customer = await registerVerified(ctx, { name: `عميل الثلاث رسائل ${round + 1}` });
    const made = await customer.request('POST', '/api/requests', {
      form: form({ companyId: a.companyId, serviceId: a.service.id, cityId: city().id, details: 'أبي تركيب مكيف سبليت في المجلس', contactPhone: '0553334445' }),
    });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const send = (body) => customer.post(`/api/requests/${made.body.ref}/messages`, { body });
    // رسالة بلا أرقام تنحفظ آخر شي: ما لازم تغطي على النصين
    const sent = await Promise.all([send('0551'), send('234567'), send('السلام عليكم'), send('متى تقدرون تجون')]);
    const kept = (await ctx.sql`
      SELECT m.body FROM request_messages m JOIN service_requests sr ON sr.id = m.request_id
      WHERE sr.ref = ${made.body.ref} AND m.sender_side = 'customer' ORDER BY m.id`).map((m) => m.body);
    assert.ok(!(kept.includes('0551') && kept.includes('234567')), `round ${round + 1}: both halves stayed in the chat: ${kept.join(' + ')}`);
    assert.ok(kept.includes('السلام عليكم') && kept.includes('متى تقدرون تجون'), `round ${round + 1}: a normal message was dropped: ${JSON.stringify(sent.map((r) => r.body))}`);
  }
});
