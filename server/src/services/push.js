import crypto from 'node:crypto';
import webpush from 'web-push';
import { sql } from '../db/index.js';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// إشعارات الجوال حتى والموقع مقفول (Web Push) — بدون أي اشتراك أو حساب خارجي:
//   - مفتاح VAPID يُشتق ثابتًا من SECRET_KEY (أو من VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY إن وُجدت)
//   - المتصفح نفسه (كروم/سفاري/فايرفوكس) يوصل الإشعار عن طريق خدمة الإشعارات الخاصة فيه
//   - الرسالة مشفرة لجهاز المستخدم فقط (خدمة الإشعارات ما تقدر تقرأها)

let keys = null;
export function vapidKeys() {
  if (keys) return keys;
  const env = process.env;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
    return keys;
  }
  // مفتاح P-256 خاص = HMAC ثابت من المفتاح السري (نفس المفتاح بعد كل تشغيل، فما تضيع اشتراكات الأجهزة)
  const d = crypto.createHmac('sha256', config.secretKey || 'dev').update('fazaa:web-push:vapid:v1').digest();
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  keys = { publicKey: ecdh.getPublicKey().toString('base64url'), privateKey: d.toString('base64url') };
  return keys;
}

function subject() {
  if (process.env.VAPID_SUBJECT) return process.env.VAPID_SUBJECT;
  // خدمة إشعارات آبل ترفض روابط localhost — نستخدم بريد تواصل في التطوير
  return config.appUrl.startsWith('https://') ? config.appUrl : 'mailto:no-reply@fazaa.app';
}

// خدمات الإشعارات المعروفة فقط (حماية: الخادم ما يرسل لأي رابط يكتبه أحد)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^android\.googleapis\.com$/];

export function isAllowedEndpoint(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  // الاختبارات فقط: خادم إشعارات وهمي محلي
  if (config.isTest && url.protocol === 'http:' && url.hostname === '127.0.0.1') return true;
  return url.protocol === 'https:' && PUSH_HOSTS.some((re) => re.test(url.hostname));
}

export async function saveSubscription(userId, sub, userAgent) {
  await sql`
    INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    VALUES (${userId}, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${String(userAgent || '').slice(0, 300) || null})
    ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
      user_agent = EXCLUDED.user_agent, failures = 0`;
  // حد معقول للأجهزة لكل مستخدم: نشيل الأقدم
  await sql`
    DELETE FROM push_subscriptions WHERE user_id = ${userId} AND id NOT IN (
      SELECT id FROM push_subscriptions WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 10)`;
}

export async function removeSubscription(userId, endpoint) {
  await sql`DELETE FROM push_subscriptions WHERE user_id = ${userId} AND endpoint = ${endpoint}`;
}

export async function pushCount(userId) {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM push_subscriptions WHERE user_id = ${userId}`;
  return n;
}

/** يرسل إشعار لكل أجهزة المستخدم. payload = { title, body, url, tag } */
export async function sendPush(userId, payload) {
  const subs = await sql`SELECT * FROM push_subscriptions WHERE user_id = ${userId}`;
  if (!subs.length) return 0;
  const { publicKey, privateKey } = vapidKeys();
  const body = JSON.stringify({ title: 'فزعة', ...payload });
  let sent = 0;
  for (const s of subs) {
    if (!isAllowedEndpoint(s.endpoint)) continue;
    let status = 0;
    try {
      // التشفير وتوقيع VAPID من المكتبة، والإرسال بـ fetch (مهلة 10 ثواني)
      const details = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
        vapidDetails: { subject: subject(), publicKey, privateKey },
        TTL: 12 * 60 * 60,
        urgency: payload.urgent ? 'high' : 'normal',
      });
      const res = await fetch(details.endpoint, { method: details.method, headers: details.headers, body: details.body, signal: AbortSignal.timeout(10_000) });
      status = res.status;
    } catch (err) {
      log.warn('push failed', { message: String(err?.message || '').slice(0, 120) });
    }
    if (status >= 200 && status < 300) {
      sent++;
      await sql`UPDATE push_subscriptions SET last_used_at = now(), failures = 0 WHERE id = ${s.id}`;
    } else if (status === 404 || status === 410) {
      // الجهاز ألغى الاشتراك أو انتهى: نشيله
      await sql`DELETE FROM push_subscriptions WHERE id = ${s.id}`;
    } else {
      await sql`UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ${s.id}`;
      await sql`DELETE FROM push_subscriptions WHERE id = ${s.id} AND failures >= 10`;
      if (status) log.warn('push rejected', { status });
    }
  }
  return sent;
}
