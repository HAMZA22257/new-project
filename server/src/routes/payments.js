import { Router } from 'express';
import { sql } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { log } from '../lib/logger.js';
import { webhookSecretValid, moyasarConfigured } from '../integrations/moyasar.js';
import { handleGatewayNotification as handleBilling } from '../services/billing.js';
import { handleMarketGatewayNotification } from '../services/marketOrders.js';
import { handleRequestGatewayNotification } from '../services/requestPayments.js';
import { handlePlusGatewayNotification } from '../services/plus.js';
import { handleGiftGatewayNotification } from '../services/gifts.js';

/** الفاتورة إما لاشتراك (payments) أو لطلب في فزعة ماركت (market_payments) أو لطلب خدمة (request_payments) */
async function handleGatewayNotification(invoiceIds) {
  const result = await handleBilling(invoiceIds);
  if (result.status !== 'ignored') return result;
  const market = await handleMarketGatewayNotification(invoiceIds);
  if (market.status !== 'ignored') return market;
  const service = await handleRequestGatewayNotification(invoiceIds);
  if (service.status !== 'ignored') return service;
  const plus = await handlePlusGatewayNotification(invoiceIds);
  if (plus.status !== 'ignored') return plus;
  return handleGiftGatewayNotification(invoiceIds);
}

// إشعارات بوابة الدفع (من خادم ميسّر إلى خادمنا مباشرة — بدون كوكيز، لذلك خارج حماية CSRF).
// لا نثق بمحتوى الإشعار أبدًا: نستخرج رقم الفاتورة فقط ثم نتحقق من حالتها من ميسّر بمفتاحنا السري.
const r = Router();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invoiceIdsFrom(body) {
  const b = body && typeof body === 'object' ? body : {};
  return [...new Set([b.data?.invoice_id, b.invoice_id, b.id, b.data?.id].filter((v) => typeof v === 'string' && UUID.test(v)))];
}

/**
 * Webhook من لوحة ميسّر (Settings → Webhooks) — يجب ضبط Secret Token ووضعه في MOYASAR_WEBHOOK_SECRET.
 * الأحداث: payment_paid, payment_failed, payment_refunded, payment_voided ...
 */
r.post('/moyasar/webhook', async (req, res) => {
  if (!moyasarConfigured()) throw new HttpError(503, 'payments_not_configured');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!webhookSecretValid(body.secret_token)) {
    log.warn('moyasar webhook rejected: invalid secret token', { ip: req.ip });
    throw new HttpError(401, 'invalid_signature');
  }
  const eventId = typeof body.id === 'string' ? body.id.slice(0, 100) : null;
  if (!eventId) throw new HttpError(400, 'invalid_event');

  // حفظ الحدث مرة واحدة فقط (منع المعالجة المكررة) — بدون الرمز السري.
  // حدث انقطعت معالجته (processed_at فاضي) يتعالج لما ميسّر يعيد إرساله؛ تفعيل الدفعة نفسه ما ينحسب مرتين
  const { secret_token: _omit, ...safe } = body;
  const inserted = await sql`
    INSERT INTO webhook_events (provider, event_id, type, live, payload)
    VALUES ('moyasar', ${eventId}, ${String(body.type || '').slice(0, 60)}, ${typeof body.live === 'boolean' ? body.live : null}, ${sql.json(safe)})
    ON CONFLICT (provider, event_id) DO UPDATE SET type = EXCLUDED.type WHERE webhook_events.processed_at IS NULL
    RETURNING id`;
  if (!inserted.count) return res.json({ received: true, duplicate: true });

  const result = await handleGatewayNotification(invoiceIdsFrom(body.data ? { invoice_id: body.data.invoice_id } : body));
  await sql`UPDATE webhook_events SET processed_at = now(), result = ${result.status || 'ignored'} WHERE id = ${inserted[0].id}`;
  res.json({ received: true });
});

/** callback_url الخاص بكل فاتورة: نفس المبدأ — التحقق من ميسّر مباشرة */
r.post('/moyasar/callback', async (req, res) => {
  if (moyasarConfigured()) {
    await handleGatewayNotification(invoiceIdsFrom(req.body)).catch((err) => log.error('payment callback failed', { err }));
  }
  // نفس الرد دائمًا حتى لا يُستخدم المسار لاستكشاف أرقام الفواتير
  res.json({ received: true });
});

export default r;
