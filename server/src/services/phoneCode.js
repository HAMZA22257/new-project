import { sql, one } from '../db/index.js';
import { hmac, safeEqual } from '../lib/crypto.js';
import { audit } from '../lib/audit.js';
import { log } from '../lib/logger.js';
import { sendSms, smsStatus } from '../integrations/sms.js';
import { sendWhatsappCode, whatsappStatus } from '../integrations/whatsapp.js';
import { logVerification } from './companies.js';
import { notify } from './notifications.js';

/**
 * قناة إرسال رمز التحقق من جوال الشركة:
 *   whatsapp = واتساب (الأساسي إذا كان مضبوطًا)، sms = مزود رسائل نصية،
 *   console = لا قناة على هذا الجهاز (التطوير فقط: الرمز يُطبع في نافذة الخادم)، none = غير متاح.
 */
export function phoneCodeChannel() {
  if (whatsappStatus().configured) return 'whatsapp';
  const s = smsStatus();
  if (s.mode === 'dev-log') return 'console';
  if (s.configured) return 'sms';
  return 'none';
}

/** يرسل الرمز عبر القناة المتاحة. يعيد { delivered, channel, error? } */
export async function sendPhoneCode(phone, code) {
  const channel = phoneCodeChannel();
  if (channel === 'whatsapp') return { ...(await sendWhatsappCode(phone, code)), channel };
  if (channel === 'none') return { delivered: false, channel, error: 'sms_not_configured' };
  const result = await sendSms(phone, `رمز التحقق في فزعة: ${code}\nلا تعطي هذا الرمز لأي أحد.`);
  return { ...result, channel: result.dev ? 'console' : 'sms' };
}

/** طلب "التوثيق عبر واتساب" المعلّق: الشركة ترسل رسالة برمز لرقم فزعة (يوثّقها الموقع تلقائيًا أو تؤكدها الإدارة) */
export function pendingWhatsappRequest(companyId, q = sql) {
  return one(q`
    SELECT id, phone, code_hash, attempts, created_at, expires_at FROM phone_otps
    WHERE company_id = ${companyId} AND channel = 'whatsapp_inbound' AND consumed_at IS NULL AND expires_at > now()
    ORDER BY id DESC LIMIT 1`);
}

export const whatsappRequestHash = (companyId, phone, code) => hmac(`wa-in:${companyId}:${phone}:${code}`);

/** نص الرسالة الجاهزة التي ترسلها الشركة (الرمز فيها هو ما يربط الرسالة بالطلب) */
export const whatsappRequestText = (companyName, code) => `توثيق رقم شركة "${companyName}" في فزعة\nرمز التوثيق: ${code}`;

/**
 * يمنح شارة "تواصل موثّق" بعد مطابقة رسالة الواتساب (داخل معاملة): يستهلك الطلب ويُشعر المالك.
 * يعيد false إن كان الطلب استُهلك بالفعل (طلبان متزامنان).
 */
export async function completeWhatsappRequest(tx, { company, requestId, method, note, req = null, actorId = null, auditAction }) {
  const used = await tx`UPDATE phone_otps SET consumed_at = now() WHERE id = ${requestId} AND consumed_at IS NULL RETURNING id`;
  if (!used.count) return false;
  await tx`UPDATE companies SET phone_verified_at = now(), updated_at = now() WHERE id = ${company.id}`;
  await logVerification(tx, company.id, { action: 'contact_verified', method, note, actorId });
  await audit(req, auditAction, { targetType: 'company', targetId: company.id, actorId }, tx);
  await notify(company.owner_id, 'contact_verified', {}, '/company/verification', { email: true }, tx);
  // الفني المستقل: توثيق الجوال هو توثيقه — لو ملفه مكتمل ومرسل يظهر للعملاء على طول
  if (company.kind === 'individual') await (await import('./crAuto.js')).autoPublish(tx, company.id);
  return true;
}

// ——— الرسائل الواردة على رقم واتساب المربوط ———

const toLatinDigits = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

/** رسالة توثيق = فيها عبارة "رمز التوثيق" (الرسالة الجاهزة) أو 6 أرقام فقط. أي رسالة أخرى (استفسار عميل مثلًا) لا نرد عليها */
export function extractVerificationCode(text) {
  const t = toLatinDigits(text).trim();
  if (/^\d{6}$/.test(t)) return t;
  if (!/رمز التوثيق|verification code/i.test(t)) return null;
  return t.match(/(?:^|\D)(\d{6})(?!\d)/)?.[1] ?? null;
}

// الرد على رسائل التوثيق فقط (رسائل العملاء العادية لا نرد عليها أبدًا)، ورد واحد على الأكثر كل دقيقة لكل مرسل عند الفشل.
// ملاحظة: اربط الرقم بنسخة واحدة فقط من الموقع، وإلا ردّت النسخة التي لا تعرف الطلب بـ"لا يوجد طلب".
const REPLIES = {
  verified: (name) => `✅ توثّق رقم شركة "${name}" في فزعة، وطلعت شارة "تواصل موثّق" في صفحتك. شكرًا لك!`,
  wrong_code: 'الرمز غلط أو انتهت صلاحيته. افتح صفحة التوثيق في فزعة واضغط "وثّق رقمك بالواتساب" وخذ رمز جديد، وأرسل الرسالة مثل ما هي.',
  no_request: 'ما لقينا طلب توثيق مفتوح للرقم اللي أرسلت منه. لازم ترسل الرسالة من نفس رقم الجوال المسجّل للشركة في فزعة (بكود دولته الصحيح)، وبعد ما تضغط "وثّق رقمك بالواتساب" في صفحة التوثيق.',
  hidden_number: 'ما قدرنا نعرف رقم جوالك من الواتساب (يمكن مخفي باسم مستخدم). أرسل الرسالة من رقم الشركة نفسه بدون ما تخفي الرقم.',
};
export const SELF_CHAT_REPLY =
  'ℹ️ هذي الرسالة انرسلت من نفس الرقم المربوط بموقع فزعة، فما بتوثّق شركة. للتجربة: سجّل الشركة برقم ثاني (عليه واتساب)، وأرسل رسالة التوثيق من هذاك الجوال.';

// رد واحد على الأكثر كل دقيقة لكل مرسل عند الفشل (حتى لا يتحول الرقم لمرسل رسائل كثيرة)
const failureReplies = new Map();
function throttledFailure(sender, text) {
  const now = Date.now();
  if (now - (failureReplies.get(sender) || 0) < 60_000) return null;
  failureReplies.set(sender, now);
  if (failureReplies.size > 5000) failureReplies.clear();
  return text;
}

/**
 * يعالج رسالة واردة على رقم واتساب فزعة المربوط.
 * phone = رقم المرسل الحقيقي بصيغة +966... كما أبلغ به واتساب (null إن كان مخفيًا)، senderKey = معرّف المحادثة.
 * يعيد { result, reply } — reply نص الرد (أو null بدون رد).
 */
export async function handleIncomingWhatsapp({ phone, text, senderKey, self = false }) {
  const code = extractVerificationCode(text);
  if (!code) return { result: 'ignored', reply: null };
  if (self) return { result: 'self_chat', reply: throttledFailure('self', SELF_CHAT_REPLY) };
  if (!phone) return { result: 'hidden_number', reply: throttledFailure(senderKey, REPLIES.hidden_number) };

  // الطلب يجب أن يكون لنفس الرقم المسجل للشركة الآن، ومن نفس الرقم الذي أرسل الرسالة فعلًا
  const candidates = await sql`
    SELECT po.id, po.company_id, po.code_hash, po.attempts FROM phone_otps po JOIN companies c ON c.id = po.company_id
    WHERE po.channel = 'whatsapp_inbound' AND po.consumed_at IS NULL AND po.expires_at > now() AND po.attempts < 5
      AND po.phone = ${phone} AND c.phone = ${phone} AND c.phone_verified_at IS NULL
    ORDER BY po.id DESC LIMIT 20`;
  if (!candidates.length) return { result: 'no_request', reply: throttledFailure(senderKey, REPLIES.no_request) };

  const match = candidates.find((r) => safeEqual(r.code_hash, whatsappRequestHash(r.company_id, phone, code)));
  if (!match) {
    await sql`UPDATE phone_otps SET attempts = attempts + 1 WHERE id IN ${sql(candidates.map((r) => r.id))}`;
    return { result: 'wrong_code', reply: throttledFailure(senderKey, REPLIES.wrong_code) };
  }

  let company = null;
  await sql.begin(async (tx) => {
    const c = await one(tx`SELECT id, name, phone, owner_id, phone_verified_at FROM companies WHERE id = ${match.company_id} FOR UPDATE`);
    if (!c || c.phone_verified_at || c.phone !== phone) return;
    const done = await completeWhatsappRequest(tx, {
      company: c, requestId: match.id, method: 'system', note: 'whatsapp_auto', auditAction: 'company.phone_verified_whatsapp',
    });
    if (done) company = c;
  });
  if (!company) return { result: 'no_request', reply: null };
  log.info('whatsapp: company number verified automatically', { companyId: company.id });
  return { result: 'verified', reply: REPLIES.verified(company.name), companyId: company.id };
}
