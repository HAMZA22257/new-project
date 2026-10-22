import { config } from '../config.js';
import { log } from '../lib/logger.js';

// رموز التحقق عبر واتساب: WhatsApp Business Platform (Cloud API) من Meta.
// الإرسال الآلي يحتاج قالب "مصادقة" (Authentication) معتمدًا — لا يمكن إرسال نص حر للمستخدم أولًا.
// الرسالة تظهر للمستلم باسم ونشاط حساب الأعمال (الاسم والصورة يُضبطان من WhatsApp Manager في Meta).

export function whatsappStatus() {
  const w = config.whatsapp;
  return { configured: !!(w.token && w.phoneNumberId), template: w.template, language: w.language };
}

/** يرسل رمز تحقق من 6 أرقام. to بصيغة دولية (+9665XXXXXXXX). يعيد { delivered, id } أو { delivered: false, error, detail } */
export async function sendWhatsappCode(to, code) {
  const w = config.whatsapp;
  if (!whatsappStatus().configured) return { delivered: false, error: 'whatsapp_not_configured' };
  try {
    const res = await fetch(`${w.apiBase}/${encodeURIComponent(w.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: String(to).replace(/^\+/, ''),
        type: 'template',
        template: {
          name: w.template,
          language: { code: w.language },
          // قوالب المصادقة: الرمز في نص الرسالة وفي زر "نسخ الرمز"
          components: [
            { type: 'body', parameters: [{ type: 'text', text: code }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
          ],
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const data = await res.json().catch(() => ({}));
    const id = data?.messages?.[0]?.id;
    if (!res.ok || !id) {
      const detail = String(data?.error?.message || '').slice(0, 200);
      log.error('whatsapp: message rejected', { status: res.status, code: data?.error?.code, detail });
      return { delivered: false, error: 'whatsapp_send_failed', status: res.status, detail };
    }
    return { delivered: true, id };
  } catch (err) {
    log.error('whatsapp: unreachable', { message: err.message });
    return { delivered: false, error: 'whatsapp_send_failed', detail: err.message };
  }
}
