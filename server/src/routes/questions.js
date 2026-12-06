import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, zOptText, optional, zId, zPage } from '../lib/validation.js';
import { audit } from '../lib/audit.js';
import { detectContactInfo } from '../lib/contactGuard.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/auth.js';
import { adminCan } from '../middleware/adminScopes.js';
import { limits } from '../middleware/security.js';
import { maskAbuse } from '../services/moderation.js';
import { companyCard } from '../services/companies.js';
import { notify } from '../services/notifications.js';

/*
  "اسأل فني": أي أحد مسجّل يسأل سؤال عام عن خدمة ("ليش المكيف يقطّر ماي؟")، والشركات الموثّقة اللي تقدم الخدمة تجاوب.
  الصفحات عامة (تنفع الناس وتطلع في قوقل)، والجواب الزين يعرّف العميل على الشركة. بدون أرقام أو روابط في السؤال والجواب.
*/
const r = Router();
const PAGE_SIZE = 20;
const DAILY_QUESTIONS = 3;
const NOTIFY_LIMIT = 25;

function noContacts(text, field) {
  if (text && detectContactInfo(text).found) throw new HttpError(422, 'contact_info_blocked', { fields: { [field]: 'contact_info' } });
}
const questionView = (q) => ({ id: q.id, serviceId: q.service_id, title: q.title, body: q.body, answers: q.answers_count, views: q.views, createdAt: q.created_at, answeredAt: q.answered_at });

// ——— القائمة (عامة) ———
r.get(
  '/',
  validate({ query: z.object({ service: optional(zId), q: zOptText(80), unanswered: optional(z.enum(['1'])), page: zPage }) }),
  async (req, res) => {
    const { service, q, unanswered, page } = req.v.query;
    const term = q ? `%${q.replace(/[%_\\]/g, '\\$&')}%` : null;
    const where = sql`
      q.status = 'visible'
      ${service ? sql`AND q.service_id = ${service}` : sql``}
      ${term ? sql`AND (q.title ILIKE ${term} OR q.body ILIKE ${term})` : sql``}
      ${unanswered ? sql`AND q.answers_count = 0` : sql``}`;
    const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM questions q WHERE ${where}`;
    const rows = await sql`
      SELECT q.* FROM questions q WHERE ${where}
      ORDER BY ${unanswered ? sql`q.created_at DESC` : sql`(q.answers_count > 0) DESC, COALESCE(q.answered_at, q.created_at) DESC`}
      LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`;
    res.json({ results: rows.map(questionView), total: n, page, pageSize: PAGE_SIZE });
  }
);

// زيارة واحدة لكل عنوان لكل سؤال في الساعة — حتى ما ينفخ سكربت العداد ويكتب على القاعدة كل طلب
// shortcut: في ذاكرة الخادم (يضيع مع إعادة التشغيل، ولكل نسخة لحالها) — يكفي لين يصير فيه أكثر من نسخة
const viewSeen = new Set();
setInterval(() => viewSeen.clear(), 60 * 60 * 1000).unref();

// ——— سؤال واحد بأجوبته (عام) ———
r.get('/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const viewKey = `${req.ip}:${req.v.params.id}`;
  const fresh = !viewSeen.has(viewKey) && viewSeen.size < 100_000;
  if (fresh) viewSeen.add(viewKey);
  const q = await one(sql`UPDATE questions SET views = views + ${fresh ? 1 : 0} WHERE id = ${req.v.params.id} AND status = 'visible' RETURNING *`);
  if (!q) throw notFound();
  const answers = await sql`
    SELECT a.*, row_to_json(c) AS company FROM question_answers a JOIN companies c ON c.id = a.company_id AND c.status = 'verified'
    WHERE a.question_id = ${q.id} AND a.status = 'visible' ORDER BY a.helpful_count DESC, a.created_at`;
  const voted = req.user
    ? new Set((await sql`SELECT answer_id FROM answer_votes WHERE user_id = ${req.user.id} AND answer_id IN ${sql(answers.length ? answers.map((a) => a.id) : [0])}`).map((v) => v.answer_id))
    : new Set();
  let canAnswer = false;
  if (req.user?.role === 'company') {
    const c = await one(sql`SELECT id, status FROM companies WHERE owner_id = ${req.user.id}`);
    canAnswer = c?.status === 'verified' && !answers.some((a) => a.company_id === c.id);
  }
  const similar = await sql`
    SELECT * FROM questions WHERE status = 'visible' AND id <> ${q.id} AND answers_count > 0
      AND ${q.service_id ? sql`service_id = ${q.service_id}` : sql`TRUE`}
    ORDER BY answered_at DESC LIMIT 5`;
  res.json({
    question: { ...questionView(q), mine: !!req.user && req.user.id === q.user_id },
    answers: answers.map((a) => {
      const c = companyCard(a.company);
      return { id: a.id, body: a.body, helpful: a.helpful_count, voted: voted.has(a.id), createdAt: a.created_at, company: { slug: c.slug, name: c.name, logo: c.logo, rating: c.rating, ratingCount: c.ratingCount, pro: c.pro, fazaaScore: c.fazaaScore } };
    }),
    canAnswer,
    similar: similar.map(questionView),
  });
});

// ——— اسأل ———
r.post(
  '/',
  requireAuth,
  requireVerifiedEmail,
  limits.write,
  validate({ body: z.object({ serviceId: optional(zId), title: zText(10, 140), body: zOptText(1000) }) }),
  async (req, res) => {
    const b = req.v.body;
    noContacts(b.title, 'title');
    noContacts(b.body, 'body');
    if (b.serviceId && !(await one(sql`SELECT 1 FROM services WHERE id = ${b.serviceId} AND is_active`))) throw new HttpError(422, 'validation_failed', { fields: { serviceId: 'invalid' } });
    const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM questions WHERE user_id = ${req.user.id} AND created_at > now() - interval '1 day'`;
    if (n >= DAILY_QUESTIONS) throw new HttpError(429, 'too_many_questions');
    const [q] = await sql`
      INSERT INTO questions (user_id, service_id, title, body)
      VALUES (${req.user.id}, ${b.serviceId}, ${maskAbuse(b.title).text}, ${b.body ? maskAbuse(b.body).text : null}) RETURNING *`;
    // نبلّغ أعلى الشركات درجة في هالخدمة
    if (q.service_id) {
      const owners = await sql`
        SELECT c.owner_id FROM companies c
        WHERE c.status = 'verified' AND c.owner_id <> ${req.user.id}
          AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id AND cs.service_id = ${q.service_id})
        ORDER BY c.fazaa_score DESC NULLS LAST LIMIT ${NOTIFY_LIMIT}`;
      for (const o of owners) await notify(o.owner_id, 'question_new', { id: q.id }, `/ask/${q.id}`).catch(() => {});
    }
    await audit(req, 'question.asked', { targetType: 'question', targetId: q.id });
    res.status(201).json({ question: questionView(q) });
  }
);

// ——— الشركة تجاوب (أو تعدّل جوابها) ———
r.post(
  '/:id/answers',
  requireAuth,
  limits.write,
  validate({ params: z.object({ id: zId }), body: z.object({ body: zText(20, 2000) }) }),
  async (req, res) => {
    if (req.user.role !== 'company') throw forbidden();
    const c = await one(sql`SELECT id, name, status FROM companies WHERE owner_id = ${req.user.id}`);
    if (!c || c.status !== 'verified') throw new HttpError(403, 'answer_company_unverified');
    noContacts(req.v.body.body, 'body');
    const q = await one(sql`SELECT * FROM questions WHERE id = ${req.v.params.id} AND status = 'visible'`);
    if (!q) throw notFound();
    const text = maskAbuse(req.v.body.body).text;
    const result = await sql.begin(async (tx) => {
      const [a] = await tx`
        INSERT INTO question_answers (question_id, company_id, author_id, body) VALUES (${q.id}, ${c.id}, ${req.user.id}, ${text})
        ON CONFLICT (question_id, company_id) DO UPDATE SET body = EXCLUDED.body, updated_at = now()
        RETURNING id, (xmax = 0) AS inserted`;
      if (a.inserted) await tx`UPDATE questions SET answers_count = answers_count + 1, answered_at = COALESCE(answered_at, now()) WHERE id = ${q.id}`;
      return a;
    });
    if (result.inserted && q.user_id && q.user_id !== req.user.id) await notify(q.user_id, 'question_answered', { company: c.name, id: q.id }, `/ask/${q.id}`, { email: true }).catch(() => {});
    res.status(result.inserted ? 201 : 200).json({ ok: true, id: result.id });
  }
);

// ——— "جواب مفيد" (مرة وحدة لكل شخص، ويتشال بضغطة ثانية) ———
r.post('/answers/:id/helpful', requireAuth, limits.write, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const a = await one(sql`SELECT a.id, a.author_id FROM question_answers a WHERE a.id = ${req.v.params.id} AND a.status = 'visible'`);
  if (!a) throw notFound();
  if (a.author_id === req.user.id) throw forbidden();
  const voted = await sql.begin(async (tx) => {
    const del = await tx`DELETE FROM answer_votes WHERE answer_id = ${a.id} AND user_id = ${req.user.id} RETURNING 1`;
    if (del.length) {
      await tx`UPDATE question_answers SET helpful_count = GREATEST(helpful_count - 1, 0) WHERE id = ${a.id}`;
      return false;
    }
    await tx`INSERT INTO answer_votes (answer_id, user_id) VALUES (${a.id}, ${req.user.id})`;
    await tx`UPDATE question_answers SET helpful_count = helpful_count + 1 WHERE id = ${a.id}`;
    return true;
  });
  res.json({ voted });
});

// ——— صاحب السؤال يحذفه، والإدارة تخفي سؤال أو جواب ———
r.delete('/:id', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const q = await one(sql`SELECT id, user_id FROM questions WHERE id = ${req.v.params.id} AND status = 'visible'`);
  if (!q) throw notFound();
  if (q.user_id !== req.user.id && !adminCan(req.user, 'moderation')) throw forbidden();
  await sql`UPDATE questions SET status = 'hidden' WHERE id = ${q.id}`;
  await audit(req, 'question.hidden', { targetType: 'question', targetId: q.id });
  res.json({ ok: true });
});
r.delete('/answers/:id', requireAuth, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const a = await one(sql`SELECT id, question_id, author_id FROM question_answers WHERE id = ${req.v.params.id} AND status = 'visible'`);
  if (!a) throw notFound();
  if (a.author_id !== req.user.id && !adminCan(req.user, 'moderation')) throw forbidden();
  await sql.begin(async (tx) => {
    // صاحب الجواب يحذفه نهائي (عشان يقدر يجاوب من جديد)، والإدارة تخفيه وما يرجع
    // العدّاد ينقص بس لو هذا الطلب هو اللي شال الجواب فعلًا (ضغطتان بنفس اللحظة كانتا تنقصانه مرتين)
    const gone =
      a.author_id === req.user.id
        ? await tx`DELETE FROM question_answers WHERE id = ${a.id} AND status = 'visible' RETURNING id`
        : await tx`UPDATE question_answers SET status = 'hidden' WHERE id = ${a.id} AND status = 'visible' RETURNING id`;
    if (gone.length) await tx`UPDATE questions SET answers_count = GREATEST(answers_count - 1, 0) WHERE id = ${a.question_id}`;
  });
  await audit(req, 'answer.hidden', { targetType: 'question_answer', targetId: a.id });
  res.json({ ok: true });
});

export default r;
