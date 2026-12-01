import { sql } from '../db/index.js';
import { notify } from './notifications.js';

const WEEK = 7 * 24 * 60 * 60_000;
export const DROP_ALERT = 5;

/*
  "درجة فزعة": رقم واحد من 100 يلخص جودة الشركة أو الفني — والترتيب في البحث يمشي عليه.
  تتحسب كل ساعة (مهمة company-stats) من بيانات حقيقية بس:
    التقييمات 35 · الالتزام 20 · سرعة الرد 15 · التوثيق 15 · الخبرة على فزعة 10 · اكتمال الملف 5
  الشركة الجديدة (بيانات قليلة) تاخذ قيم وسط، فما تنظلم ولا تتقدم على اللي أثبتوا نفسهم.
*/

const clamp = (v, max) => Math.max(0, Math.min(max, v));

/** الأجزاء والمجموع لصف واحد (الدالة نفسها تنختبر لحالها) */
export function scoreParts(c) {
  // التقييمات: متوسط بايزي (5 تقييمات افتراضية بـ 3.5) — يمنع إن تقييم واحد 5 نجوم يرفع الشركة فوق الكل
  const count = Number(c.rating_count) || 0;
  const bayes = (count * (Number(c.rating_avg) || 0) + 5 * 3.5) / (count + 5);
  const rating = clamp(((bayes - 1) / 4) * 35, 35);

  // الالتزام: الطلبات اللي خلصت مقابل اللي لغاها مقدم الخدمة بعد ما قبلها أو تجاهل ضمانها (آخر 6 شهور) — بداية افتراضية 80%
  const done = Number(c.done) || 0;
  const dropped = (Number(c.dropped) || 0) + (Number(c.warranty_ignored) || 0) + 0.5 * (Number(c.ignored) || 0) + (Number(c.missed) || 0);
  const reliability = clamp(((done + 4) / (done + dropped + 5)) * 20, 20);

  // سرعة الرد (الوسيط من شارة "يرد خلال ساعة")
  const m = c.response_minutes == null ? null : Number(c.response_minutes);
  const speed = m == null ? 7 : m <= 30 ? 15 : m <= 60 ? 12 : m <= 180 ? 9 : m <= 720 ? 5 : 2;

  // التوثيق: السجل التجاري (للمنشأة) أو الجوال (للفني المستقل ياخذ وزن السجل)
  const verification =
    c.kind === 'individual'
      ? (c.phone_verified_at ? 12 : 0) + (c.freelance_doc ? 3 : 0)
      : (c.cr_verified_at ? 10 : 0) + (c.phone_verified_at ? 5 : 0);

  // الخبرة: عدد الطلبات المنجزة (يزيد بسرعة أول ثم يهدى)
  const experience = clamp(2.5 * Math.log2(1 + (Number(c.completed_count) || 0)), 10);

  // اكتمال الملف: صور أعمال، وصف واضح، شعار
  const profile = (Number(c.photos) >= 3 ? 2 : Number(c.photos) > 0 ? 1 : 0) + (String(c.description || '').length >= 80 ? 2 : 0) + (c.logo ? 1 : 0);

  // سلوك المحادثة: كل مخالفة متوسطة/خطيرة (أرقام، تواصل أو دفع برا فزعة) = -3، بحد أقصى -15
  const conduct = -Math.min(15, 3 * (Number(c.violations) || 0));

  const parts = {
    rating: Math.round(rating),
    reliability: Math.round(reliability),
    speed,
    verification: clamp(verification, 15),
    experience: Math.round(experience),
    profile: clamp(profile, 5),
    ...(conduct ? { conduct } : {}),
  };
  return { parts, score: clamp(Object.values(parts).reduce((a, b) => a + b, 0), 100) };
}

/** المهمة: يحدّث درجة كل الشركات الظاهرة */
export async function refreshFazaaScores() {
  const rows = await sql`
    SELECT c.id, c.owner_id, c.fazaa_score_baseline, c.kind, c.rating_avg, c.rating_count, c.response_minutes, c.cr_verified_at, c.phone_verified_at, c.freelance_doc,
           c.completed_count, c.logo, c.description,
           (SELECT COUNT(*) FROM portfolio_images p WHERE p.company_id = c.id)::int AS photos,
           (SELECT COUNT(*) FROM service_requests sr WHERE sr.company_id = c.id AND sr.status = 'completed' AND sr.completed_at > now() - interval '180 days')::int AS done,
           (SELECT COUNT(*) FROM service_requests sr
             WHERE sr.company_id = c.id AND sr.status = 'cancelled' AND sr.cancel_reason IS NULL AND sr.updated_at > now() - interval '180 days'
               AND EXISTS (SELECT 1 FROM request_events e WHERE e.request_id = sr.id AND e.status = 'accepted')
               AND EXISTS (SELECT 1 FROM request_events e WHERE e.request_id = sr.id AND e.status = 'cancelled' AND e.actor_id IS DISTINCT FROM sr.customer_id))::int AS dropped,
           (SELECT COUNT(*) FROM warranty_claims w JOIN service_requests sr ON sr.id = w.request_id
             WHERE sr.company_id = c.id AND w.status = 'ignored' AND w.updated_at > now() - interval '180 days')::int AS warranty_ignored,
           (SELECT COUNT(*) FROM service_requests sr WHERE sr.company_id = c.id AND sr.forwarded_at > now() - interval '180 days' AND sr.accepted_at IS NULL)::int AS ignored,
           (SELECT COUNT(*) FROM service_requests sr WHERE sr.company_id = c.id AND sr.missed_at > now() - interval '180 days')::int AS missed,
           (SELECT COUNT(*) FROM chat_flags f WHERE f.user_id = c.owner_id AND f.kind IN ('contact_attempt', 'off_platform') AND f.severity IN ('medium', 'high') AND f.created_at > now() - interval '90 days')::int AS violations
    FROM companies c WHERE c.status = 'verified'`;
  let alerted = 0;
  for (const c of rows) {
    const { parts, score } = scoreParts(c);
    // نقطة مقارنة أسبوعية: لو الدرجة نزلت ${DROP_ALERT}+ عنها ← تنبيه واحد للشركة فيه السبب الأكبر
    const base = c.fazaa_score_baseline;
    let next = base;
    if (!base || Date.now() - new Date(base.at).getTime() > WEEK) {
      next = { score, parts, at: new Date().toISOString(), alerted: false };
    } else if (!base.alerted && score <= base.score - DROP_ALERT) {
      const reason = Object.keys(parts).sort((x, y) => (base.parts?.[y] ?? 0) - parts[y] - ((base.parts?.[x] ?? 0) - parts[x]))[0];
      await notify(c.owner_id, 'score_dropped', { from: base.score, to: score, reason }, '/company').catch(() => {});
      next = { ...base, alerted: true };
      alerted++;
    }
    await sql`
      UPDATE companies SET fazaa_score = ${score}, fazaa_score_parts = ${sql.json(parts)}, fazaa_score_at = now(), fazaa_score_baseline = ${sql.json(next)}
      WHERE id = ${c.id}`;
  }
  return { scored: rows.length, alerted };
}
