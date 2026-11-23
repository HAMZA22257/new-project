import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { features } from './settings.js';
import { assistantReply, assistantVoiceReply, assistantPhotoReply } from './assistant.js';
import { handleIncomingWhatsapp } from './phoneCode.js';

/*
  مساعد فزعة على الرقم المربوط (طريقة «الجهاز المرتبط»، بدون Meta):
  - رسالة فيها رمز توثيق شركة ← نفس التوثيق القديم.
  - غيرها (نص، بصمة، صورة) ← مساعد فزعة يرد، لو المالك شغّل «مساعد واتساب» من لوحة الإدارة (مقفول افتراضيًا:
    لو الرقم شخصي، ما يرد على أهلك وأصحابك).
  - نرد بس على اللي راسلنا، وحد للرسايل لكل رقم، عشان واتساب ما يقيّد الرقم.
  - المحادثة (آخر 10 رسايل) تنحفظ في الذاكرة ساعتين؛ ولو الرقم لعميل مسجّل، المساعد يعرف طلباته وذاكرته.
*/
const chats = new Map();
const TTL = 2 * 60 * 60_000;
const LIMIT = 20; // رسايل لكل رقم كل 10 دقايق
const WINDOW = 10 * 60_000;

function chatFor(key) {
  const now = Date.now();
  let c = chats.get(key);
  if (!c || now - c.at > TTL) c = { history: [], context: {}, hits: [] };
  c.at = now;
  c.hits = c.hits.filter((t) => now - t < WINDOW);
  chats.set(key, c);
  if (chats.size > 2000) chats.delete(chats.keys().next().value);
  return c;
}

/** رد المساعد ← نص واتساب: الروابط كاملة، الشركات بأسطر، وعريض واتساب بنجمة وحدة */
export function toWhatsappText(r) {
  const site = config.appUrl.replace(/\/+$/, '');
  const abs = (to) => (/^https?:/.test(to) ? to : `${site}${to}`);
  const lines = [String(r.text || '').replace(/\*\*(.+?)\*\*/g, '*$1*')];
  for (const c of (r.companies || []).slice(0, 3)) {
    lines.push(`• *${c.name}*${c.rating ? ` ⭐ ${c.rating}` : ''}\n${abs(`/companies/${c.slug}`)}`);
  }
  for (const l of (r.links || []).slice(0, 3)) if (l.to || l.href) lines.push(`🔗 ${l.label}: ${abs(l.to || l.href)}`);
  const chips = (r.chips || []).slice(0, 3).map((c) => c.send || c.label).filter(Boolean);
  if (chips.length) lines.push(`💬 تقدر تكتب: ${chips.map((c) => `«${c}»`).join(' أو ')}`);
  return lines.filter(Boolean).join('\n\n').slice(0, 3500);
}

// المرسل على واتساب يُعامل كزائر: رقم الجوال في الحساب ما يُثبت بكود، فأي أحد يقدر يكتب رقم غيره في حسابه
// ويستلم محادثاته (ملاحظات المساعد وبلاغات «أبي موظف»)، والإداري كان يطلع له أرقام المالية بدون صلاحية.
// shortcut: بدون ربط بالحساب — الربط يرجع لما يصير فيه إثبات للرقم (كود يرسله صاحب الحساب للبوت من حسابه)
async function customerByPhone() {
  return null;
}

/** ({ phone, text, senderKey, self, media }) → { result, reply } */
export async function handleWhatsappMessage(msg) {
  if (msg.text) {
    const verify = await handleIncomingWhatsapp(msg);
    if (verify.result !== 'ignored') return verify;
  }
  if (!(await features()).whatsappBot) return { result: 'ignored', reply: null };
  const chat = chatFor(msg.senderKey);
  if (chat.hits.length >= LIMIT) return { result: 'rate_limited', reply: null };
  chat.hits.push(Date.now());
  try {
    const user = msg.self ? null : await customerByPhone(msg.phone);
    const history = chat.history.slice(-10);
    let r;
    let said = msg.text || '';
    if (msg.media?.kind === 'voice') {
      const v = await assistantVoiceReply({ buffer: msg.media.buffer, lang: 'ar', context: chat.context, history, user });
      said = v.said ? `🎤 ${v.said}` : '';
      r = v.reply;
    } else if (msg.media?.kind === 'photo') {
      r = await assistantPhotoReply({ buffer: msg.media.buffer, message: msg.text || '', lang: 'ar', history, user });
      said = `📷 ${msg.text || 'صورة'}`;
    } else {
      r = await assistantReply({ message: msg.text, context: chat.context, history, user });
    }
    if (said) chat.history.push({ role: 'user', text: said.slice(0, 500) });
    chat.history.push({ role: 'assistant', text: String(r.text || '').slice(0, 1000) });
    chat.history = chat.history.slice(-10);
    chat.context = r.context || {};
    return { result: 'assistant', reply: toWhatsappText(r) };
  } catch (err) {
    log.warn('whatsapp bot: reply failed', { err: err?.message });
    return { result: 'assistant_error', reply: 'صار عندي خلل بسيط 🙏 جرّب مرة ثانية بعد شوي، أو كمّل من موقع فزعة.' };
  }
}

export const __chatsForTests = chats;
