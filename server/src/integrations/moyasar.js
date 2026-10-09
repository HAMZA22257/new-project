import { config } from '../config.js';
import { safeEqual } from '../lib/crypto.js';
import { log } from '../lib/logger.js';

/**
 * بوابة الدفع "ميسّر" (Moyasar) — بوابة سعودية تدعم مدى وفيزا وماستركارد وApple Pay وSTC Pay.
 * نستخدم الفواتير (Invoices): ننشئ الفاتورة من الخادم ويدفع العميل في صفحة ميسّر الآمنة،
 * ثم نتحقق من الحالة من ميسّر مباشرة بالمفتاح السري (لا نثق أبدًا بما يرسله المتصفح أو الإشعار).
 *
 * متغيرات البيئة: MOYASAR_SECRET_KEY (sk_test_... أو sk_live_...)، MOYASAR_WEBHOOK_SECRET
 * التوثيق: https://docs.moyasar.com/api/invoices/01-create-invoice
 */

export function moyasarStatus() {
  const key = config.moyasar.secretKey;
  if (!key) return { configured: false };
  return {
    configured: true,
    testMode: key.startsWith('sk_test_'),
    webhookSecret: !!config.moyasar.webhookSecret,
  };
}

export function moyasarConfigured() {
  return !!config.moyasar.secretKey;
}

export class GatewayError extends Error {
  constructor(code, status = null) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

async function call(method, path, body) {
  const key = config.moyasar.secretKey;
  if (!key) throw new GatewayError('payments_not_configured');
  let res;
  try {
    res = await fetch(`${config.moyasar.apiBase}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    log.error('moyasar unreachable', { message: err.message });
    throw new GatewayError('payment_gateway_error');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    log.error('moyasar rejected the secret key', { status: res.status });
    throw new GatewayError('payments_not_configured', res.status);
  }
  if (!res.ok) {
    log.error('moyasar request failed', { status: res.status, type: data?.type, message: data?.message });
    throw new GatewayError(res.status === 404 ? 'not_found' : 'payment_gateway_error', res.status);
  }
  return data;
}

/** إنشاء فاتورة. amount بالهللة (100 هللة = 1 ريال). يعيد { id, url, status } */
export async function createInvoice({ amount, currency = 'SAR', description, callbackUrl, successUrl, backUrl, expiresAt, metadata }) {
  const data = await call('POST', '/invoices', {
    amount,
    currency,
    description: String(description).slice(0, 250),
    // إشعار الخادم يحتاج عنوانًا عامًا بـ https (على localhost يُؤكد الدفع عند عودة المشتري للموقع بالتحقق من ميسّر مباشرة)
    callback_url: /^https:\/\//.test(callbackUrl || '') ? callbackUrl : undefined,
    success_url: successUrl,
    back_url: backUrl,
    expired_at: expiresAt?.toISOString(),
    metadata,
  });
  if (!data?.id || !/^https:\/\//.test(data?.url || '')) throw new GatewayError('payment_gateway_error');
  return { id: data.id, url: data.url, status: data.status };
}

export function getInvoice(id) {
  return call('GET', `/invoices/${encodeURIComponent(id)}`);
}

export function getPayment(id) {
  return call('GET', `/payments/${encodeURIComponent(id)}`);
}

/**
 * استرداد مبلغ (كامل أو جزئي) من عملية دفع مكتملة. amount بالهللة.
 * يعيد كائن العملية من ميسّر (refunded = إجمالي المسترد حتى الآن).
 * التوثيق: https://docs.moyasar.com/api/payments/05-refund-payment
 */
export async function refundPayment(id, amount) {
  const data = await call('POST', `/payments/${encodeURIComponent(id)}/refund`, { amount });
  if (!data?.id) throw new GatewayError('payment_gateway_error');
  return data;
}

/** فحص بسيط للمفتاح (يُستخدم من لوحة الإدارة لعرض حالة الاتصال) */
export async function pingGateway() {
  try {
    await call('GET', '/invoices?page=1');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.code };
  }
}

/** التحقق من الرمز السري في إشعار ميسّر (مقارنة ثابتة الزمن) */
export function webhookSecretValid(token) {
  const expected = config.moyasar.webhookSecret;
  if (!expected) return false;
  return safeEqual(String(token ?? ''), expected);
}
