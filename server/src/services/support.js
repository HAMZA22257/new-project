import { sql, one } from '../db/index.js';
import { HttpError, notFound } from '../lib/errors.js';
import { config } from '../config.js';
import { sendMail, emails } from '../integrations/email.js';
import { notify, notifyAdmins } from './notifications.js';

/*
  مركز المساعدة: كل رسالة "تواصل معنا" محادثة. الإدارة ترد من لوحتها ← يوصل العميل إشعار (لو عنده حساب) وإيميل دايمًا.
  العميل يشوف محادثاته في "الدعم" ويرد، والرد يرجّع الرسالة "جديدة" عند الإدارة.
*/
export const ticketView = (m) => ({
  id: m.id,
  subject: m.subject,
  message: m.message,
  category: m.category,
  requestRef: m.request_ref,
  status: m.status,
  name: m.name,
  email: m.email,
  phone: m.phone,
  replies: m.replies ?? undefined,
  lastReplyAt: m.last_reply_at ?? null,
  createdAt: m.created_at,
  updatedAt: m.updated_at,
});

export async function thread(messageId) {
  const rows = await sql`SELECT id, from_admin, body, created_at FROM support_replies WHERE message_id = ${messageId} ORDER BY id`;
  return rows.map((r) => ({ id: r.id, fromAdmin: r.from_admin, body: r.body, createdAt: r.created_at }));
}

export async function adminReply(adminId, messageId, body) {
  const m = await one(sql`SELECT * FROM contact_messages WHERE id = ${messageId}`);
  if (!m) throw notFound();
  await sql.begin(async (tx) => {
    await tx`INSERT INTO support_replies (message_id, sender_id, from_admin, body) VALUES (${m.id}, ${adminId}, true, ${body})`;
    await tx`UPDATE contact_messages SET status = 'answered', updated_at = now() WHERE id = ${m.id}`;
    if (m.user_id) await notify(m.user_id, 'support_reply', { subject: m.subject.slice(0, 80) }, `/account/support/${m.id}`, {}, tx);
  });
  sendMail({ to: m.email, ...emails.supportReply({ name: m.name, subject: m.subject, body, link: m.user_id ? `${config.appUrl}/account/support/${m.id}` : `${config.appUrl}/contact` }) }).catch(() => {});
}

export async function userReply(user, messageId, body) {
  const m = await one(sql`SELECT * FROM contact_messages WHERE id = ${messageId} AND user_id = ${user.id}`);
  if (!m) throw notFound();
  if (m.status === 'archived') throw new HttpError(409, 'support_closed');
  await sql.begin(async (tx) => {
    await tx`INSERT INTO support_replies (message_id, sender_id, from_admin, body) VALUES (${m.id}, ${user.id}, false, ${body})`;
    await tx`UPDATE contact_messages SET status = 'new', updated_at = now() WHERE id = ${m.id}`;
  });
  await notifyAdmins('contact_new', { subject: m.subject.slice(0, 80), name: user.name, reply: true }, '/admin/messages').catch(() => {});
}
