import { sql } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { randomRef } from '../lib/crypto.js';
import { DAY } from '../lib/time.js';
import { log } from '../lib/logger.js';
import { config } from '../config.js';
import * as gateway from '../integrations/moyasar.js';
import { sendMail, emails } from '../integrations/email.js';
import { notify } from './notifications.js';

/*
  بطاقات هدايا فزعة: العميل يشتري رصيد (20–2000 ريال) عن طريق ميسّر، ويوصل الكود للي يهديه (إيميل أو يرسله بنفسه).
  اللي يستلمه يدخل الكود ← رصيد في حسابه ينخصم من أي دفعة عن طريق فزعة (البطاقة صالحة سنة).
*/
export const GIFT_AMOUNTS = [50, 100, 200, 500];

export async function walletBalance(userId, q = sql) {
  const [{ b }] = await q`SELECT COALESCE(SUM(amount_halalas), 0)::bigint AS b FROM wallet_ledger WHERE user_id = ${userId}`;
  return Number(b);
}

/** الرصيد اللي انخصم من دفعة ما كملت أو انردت: يرجع مرة وحدة */
export async function returnWallet(payment, q = sql) {
  const used = Number(payment?.wallet_used_halalas || 0);
  if (!used) return;
  await q`
    INSERT INTO wallet_ledger (user_id, amount_halalas, reason, payment_id) VALUES (${payment.user_id}, ${used}, 'refund', ${payment.id})
    ON CONFLICT DO NOTHING`;
}

export const giftView = (g, { withCode = false } = {}) => ({
  ref: g.ref,
  amount: Number(g.amount_halalas) / 100,
  recipientName: g.recipient_name,
  recipientEmail: g.recipient_email,
  message: g.message,
  status: g.status === 'paid' && new Date(g.expires_at) < new Date() ? 'expired' : g.status,
  code: withCode && g.status === 'paid' ? g.code : null,
  paidAt: g.paid_at,
  expiresAt: g.expires_at,
  createdAt: g.created_at,
});

export async function createGiftCheckout(user, { amount, recipientName, recipientEmail, message }) {
  if (!gateway.moyasarConfigured()) throw new HttpError(503, 'payments_not_configured');
  const [g] = await sql`
    INSERT INTO gift_cards (ref, code, buyer_id, amount_halalas, recipient_name, recipient_email, message, test_mode)
    VALUES (${`GF-${randomRef(10)}`}, ${`FZ${randomRef(12)}`}, ${user.id}, ${Math.round(amount * 100)}, ${recipientName}, ${recipientEmail ?? null}, ${message ?? null}, ${!!gateway.moyasarStatus().testMode})
    RETURNING *`;
  try {
    const inv = await gateway.createInvoice({
      amount: Number(g.amount_halalas),
      currency: 'SAR',
      description: 'Fazaa gift card',
      callbackUrl: `${config.apiPublicUrl}/api/payments/moyasar/callback`,
      successUrl: `${config.appUrl}/account/wallet?gift=${g.ref}`,
      backUrl: `${config.appUrl}/gift`,
      expiresAt: new Date(Date.now() + DAY),
      metadata: { payment_ref: g.ref, kind: 'gift' },
    });
    await sql`UPDATE gift_cards SET provider_id = ${inv.id}, checkout_url = ${inv.url} WHERE id = ${g.id}`;
    return { ref: g.ref, url: inv.url };
  } catch (err) {
    await sql`UPDATE gift_cards SET status = 'failed' WHERE id = ${g.id}`;
    if (err instanceof gateway.GatewayError) throw new HttpError(502, 'payment_gateway_error');
    throw err;
  }
}

/** نتأكد من ميسّر مباشرة: الدفعة المؤكدة تفعّل البطاقة وتوصل الكود */
export async function verifyGift(g) {
  // «failed» مو نهائي: العميل ممكن يرجع لنفس صفحة الدفع ويدفع بعد بطاقة مرفوضة
  if (!['pending', 'failed'].includes(g.status) || !g.provider_id) return { status: g.status };
  let inv;
  try {
    inv = await gateway.getInvoice(g.provider_id);
  } catch {
    return { status: g.status };
  }
  const matches = inv?.id === g.provider_id && Number(inv.amount) === Number(g.amount_halalas) && String(inv.currency || '').toUpperCase() === 'SAR';
  if (inv?.status === 'paid' && matches) {
    const attempt = Array.isArray(inv.payments) ? inv.payments.find((x) => x.status === 'paid' || x.status === 'captured') : null;
    const [paid] = await sql`
      UPDATE gift_cards SET status = 'paid', paid_at = now(), provider_payment_id = ${attempt?.id ?? null} WHERE id = ${g.id} AND status IN ('pending', 'failed')
      RETURNING *, (SELECT name FROM users WHERE id = gift_cards.buyer_id) AS buyer_name`;
    if (paid) {
      await notify(paid.buyer_id, 'gift_paid', { name: paid.recipient_name, amount: Number(paid.amount_halalas) / 100, code: paid.code }, '/account/wallet', {}).catch(() => {});
      if (paid.recipient_email) {
        sendMail({ to: paid.recipient_email, ...emails.giftCard({ from: paid.buyer_name, to: paid.recipient_name, amount: Number(paid.amount_halalas) / 100, code: paid.code, message: paid.message, link: `${config.appUrl}/account/wallet?code=${paid.code}` }) }).catch(() => {});
      }
    }
    return { status: 'paid' };
  }
  if (inv?.status === 'paid' && !matches) {
    log.error('SECURITY: paid gift invoice does not match', { ref: g.ref });
    return { status: g.status, error: 'payment_mismatch' };
  }
  const next = { expired: 'expired', canceled: 'cancelled', voided: 'cancelled', failed: 'failed' }[inv?.status];
  if (next) await sql`UPDATE gift_cards SET status = ${next} WHERE id = ${g.id} AND status = 'pending'`;
  return { status: next || 'pending' };
}

export async function handleGiftGatewayNotification(invoiceIds) {
  if (!invoiceIds.length) return { status: 'ignored' };
  const rows = await sql`SELECT * FROM gift_cards WHERE provider_id IN ${sql(invoiceIds)}`;
  if (!rows.length) return { status: 'ignored' };
  let last = null;
  for (const g of rows) last = await verifyGift(g);
  return { status: last?.status || 'processed' };
}

export async function syncGifts(userId) {
  const rows = await sql`
    SELECT * FROM gift_cards WHERE buyer_id = ${userId} AND provider_id IS NOT NULL
      AND (status = 'pending' OR (status = 'failed' AND created_at > now() - interval '1 day')) ORDER BY id DESC LIMIT 3`;
  for (const g of rows) await verifyGift(g);
}

/** إدخال الكود: الرصيد ينضاف لحساب اللي أدخله (مرة وحدة) */
export async function redeemGift(userId, rawCode) {
  const code = String(rawCode || '').toUpperCase().replace(/[\s-]/g, '');
  return sql.begin(async (tx) => {
    const [g] = await tx`SELECT * FROM gift_cards WHERE code = ${code} FOR UPDATE`;
    if (!g || !['paid', 'redeemed'].includes(g.status)) throw new HttpError(404, 'gift_not_found');
    if (g.status === 'redeemed') throw new HttpError(409, 'gift_used');
    if (new Date(g.expires_at) < new Date()) throw new HttpError(409, 'gift_expired');
    // بطاقة انشرت بمفتاح ميسّر التجريبي (بطاقة اختبار، بدون فلوس حقيقية) ما تصير رصيد بعد ما يشتغل الدفع الحقيقي
    if (g.test_mode && !gateway.moyasarStatus().testMode) throw new HttpError(404, 'gift_not_found');
    await tx`UPDATE gift_cards SET status = 'redeemed', redeemed_by = ${userId}, redeemed_at = now() WHERE id = ${g.id}`;
    await tx`INSERT INTO wallet_ledger (user_id, amount_halalas, reason, gift_card_id) VALUES (${userId}, ${g.amount_halalas}, 'gift', ${g.id})`;
    if (g.buyer_id !== userId) await notify(g.buyer_id, 'gift_redeemed', { name: g.recipient_name }, '/account/wallet', {}, tx).catch(() => {});
    return { amount: Number(g.amount_halalas) / 100, balance: (await walletBalance(userId, tx)) / 100 };
  });
}

export async function walletSummary(userId) {
  const ledger = await sql`SELECT * FROM wallet_ledger WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 50`;
  const gifts = await sql`SELECT * FROM gift_cards WHERE buyer_id = ${userId} AND status <> 'failed' ORDER BY created_at DESC LIMIT 20`;
  return {
    balance: (await walletBalance(userId)) / 100,
    ledger: ledger.map((x) => ({ id: Number(x.id), amount: Number(x.amount_halalas) / 100, reason: x.reason, createdAt: x.created_at })),
    gifts: gifts.map((g) => giftView(g, { withCode: true })),
    amounts: GIFT_AMOUNTS,
    available: gateway.moyasarConfigured(),
  };
}

