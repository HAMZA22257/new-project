import { config } from '../config.js';
import { log } from '../lib/logger.js';

/**
 * الرسائل النصية (التحقق من جوال الشركات). الإعدادات من متغيرات البيئة فقط:
 *   SMS_PROVIDER = taqnyat | unifonic | twilio
 *   SMS_TOKEN, SMS_SENDER, SMS_ACCOUNT_SID (Twilio فقط)
 */
const PROVIDERS = ['taqnyat', 'unifonic', 'twilio'];

export function smsStatus() {
  const s = config.sms;
  if (PROVIDERS.includes(s.provider) && s.token && s.sender && (s.provider !== 'twilio' || s.accountSid)) {
    return { configured: true, mode: s.provider, sender: s.sender };
  }
  if (config.isTest) return { configured: true, mode: 'test' };
  if (config.devSmsLog) return { configured: true, mode: 'dev-log' };
  return { configured: false, mode: 'none' };
}

export function smsConfigured() {
  return smsStatus().configured;
}

async function post(url, { headers = {}, json, form }) {
  return fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded' },
    body: json ? JSON.stringify(json) : new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(12_000),
  });
}

/** إرسال رسالة نصية فعلية. to بصيغة +9665XXXXXXXX. يعيد { delivered, error } */
export async function sendSms(to, body) {
  const status = smsStatus();
  if (status.mode === 'test') return { delivered: true, test: true };
  if (status.mode === 'dev-log') {
    log.info(`[dev-sms] to=${to}\n${body}\n`);
    return { delivered: true, dev: true };
  }
  if (!status.configured) return { delivered: false, error: 'sms_not_configured' };

  const { provider, token, sender, accountSid } = config.sms;
  const intl = to.replace(/^\+/, '');
  try {
    let res;
    let ok;
    if (provider === 'taqnyat') {
      res = await post('https://api.taqnyat.sa/v1/messages', {
        headers: { Authorization: `Bearer ${token}` },
        json: { recipients: [intl], body, sender },
      });
      ok = res.ok;
    } else if (provider === 'unifonic') {
      res = await post('https://el.cloud.unifonic.com/rest/SMS/messages', {
        form: { AppSid: token, SenderID: sender, Recipient: intl, Body: body },
      });
      const data = await res.json().catch(() => ({}));
      ok = res.ok && (data.success === true || data.success === 'true');
    } else {
      const auth = Buffer.from(`${accountSid}:${token}`).toString('base64');
      res = await post(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
        headers: { Authorization: `Basic ${auth}` },
        form: { To: to, From: sender, Body: body },
      });
      ok = res.ok;
    }
    if (!ok) {
      log.error('sms provider rejected the message', { provider, status: res.status });
      return { delivered: false, error: 'sms_send_failed', status: res.status };
    }
    return { delivered: true };
  } catch (err) {
    log.error('sms provider unreachable', { provider, message: err.message });
    return { delivered: false, error: 'sms_send_failed' };
  }
}
