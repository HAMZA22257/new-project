import { sql, one } from '../db/index.js';
import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { lookupCommercialRegistration, crNameMatches, wathqConfigured, isUnifiedNumber } from '../integrations/wathq.js';
import { recordError } from './errorLog.js';
import { companyCompleteness, transitionCompany, logVerification } from './companies.js';
import { notify } from './notifications.js';

/*
  التوثيق التلقائي بالسجل التجاري (طلب المالك: بدون مراجعة يدوية وبدون أي رسائل له):
    - رقم السجل + اسم المنشأة يُطابقان مع بيانات وزارة التجارة (واثق): السجل موجود، نشط، والاسم مطابق.
    - إذا تطابق والملف مكتمل → الشركة تظهر للعملاء فورًا.
    - بدون مفتاح واثق: الشركات المرسلة تنتظر، وأول ما يُضاف المفتاح تتحقق المهمة الدورية منها تلقائيًا.
*/

/*
  كل استعلام من واثق مدفوع. تسجيل شركة واحدة يسأل عن نفس الرقم أكثر من مرة (الفحص، الإنشاء، الإرسال،
  وتصحيح الاسم)، فالنتيجة تنحفظ يوم كامل وتنعاد مطابقة الاسم عليها مجانًا.
  الرقم غير الموجود ينحفظ ساعة بس: ممكن يكون سجل جديد لسه ما وصل واثق.
  والحد اليومي يحمي الرصيد: بعده الشركات تنتظر وتكمل المهمة الدورية في اليوم التالي.
*/
async function lookupOnce(crNumber) {
  if (!wathqConfigured() || !isUnifiedNumber(crNumber)) return lookupCommercialRegistration(crNumber);
  const saved = await one(sql`
    SELECT result FROM wathq_lookups
    WHERE cr_number = ${crNumber} AND checked_at > now() - CASE WHEN (result->>'found')::boolean THEN interval '24 hours' ELSE interval '1 hour' END`);
  if (saved) return saved.result;

  const [counted] = await sql`
    INSERT INTO wathq_usage (day, paid) VALUES (CURRENT_DATE, 1)
    ON CONFLICT (day) DO UPDATE SET paid = wathq_usage.paid + 1 WHERE wathq_usage.paid < ${config.wathq.dailyLimit}
    RETURNING paid`;
  if (!counted) {
    log.warn('wathq daily limit reached', { limit: config.wathq.dailyLimit });
    await recordError({ source: 'job', message: `واثق: وصلنا الحد اليومي (${config.wathq.dailyLimit} استعلام)، والشركات الجديدة تكمل بكرة لحالها`, path: 'job:wathq' });
    return { mode: 'error', reason: 'daily_limit' };
  }

  const cr = await lookupCommercialRegistration(crNumber);
  if (cr.mode === 'wathq') {
    await sql`
      INSERT INTO wathq_lookups (cr_number, result) VALUES (${crNumber}, ${sql.json(cr)})
      ON CONFLICT (cr_number) DO UPDATE SET result = EXCLUDED.result, checked_at = now()`;
  } else {
    // ما وصلنا جواب من واثق: هذي المحاولة ما تنحسب من الحد
    await sql`UPDATE wathq_usage SET paid = GREATEST(paid - 1, 0) WHERE day = CURRENT_DATE`;
  }
  return cr;
}

/** نتيجة المطابقة: { verified, reason?, cr } — reason: not_found | inactive | name_mismatch | needs_unified | unavailable */
export async function matchCommercialRegistration(crNumber, names) {
  const cr = await lookupOnce(crNumber);
  if (cr.mode !== 'wathq') return { verified: false, reason: 'unavailable', cr };
  if (!cr.found) return { verified: false, reason: cr.reason === 'needs_unified_number' ? 'needs_unified' : 'not_found', cr };
  if (!cr.active) return { verified: false, reason: 'inactive', cr };
  // بعض الردود لا تحمل الاسم: نكتفي حينها بأن السجل موجود ونشط
  const candidates = names.filter(Boolean);
  if (cr.legalName && candidates.length && !candidates.some((n) => crNameMatches(n, cr.legalName))) {
    return { verified: false, reason: 'name_mismatch', cr };
  }
  return { verified: true, cr };
}

// سبب إرجاع الملف كما يظهر لصاحب الشركة
export const CR_REASON_TEXT = {
  name_mismatch: 'اسم المنشأة ما يطابق الاسم المسجّل في السجل التجاري. عدّل الاسم الرسمي أو رقم السجل وأرسل الملف مرة ثانية.',
  not_found: 'ما لقينا رقم السجل التجاري في بيانات وزارة التجارة. تأكد من الرقم وأرسل الملف مرة ثانية.',
  inactive: 'السجل التجاري مو نشط أو منتهي. جدّده ثم أرسل الملف مرة ثانية.',
  needs_unified: 'استخدم الرقم الوطني الموحد للمنشأة (10 أرقام تبدأ بـ 7) وأرسل الملف مرة ثانية.',
};

/** يحفظ نتيجة واثق على الشركة (داخل معاملة) */
export async function saveCrResult(tx, company, { verified, cr }) {
  // الرقم تغيّر والاستعلام شغّال = النتيجة لرقم ثاني، فما تنحفظ
  const saved = await tx`
    UPDATE companies SET
      cr_legal_name = CASE WHEN ${verified} THEN COALESCE(${cr.legalName ?? null}, cr_legal_name) ELSE cr_legal_name END, cr_status = ${cr.status ?? null},
      cr_expiry = ${cr.expiryDate ?? null}, cr_activities = ${tx.json(cr.activities || [])}, cr_checked_at = now(),
      cr_verified_at = CASE WHEN ${verified} THEN COALESCE(cr_verified_at, now()) WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verified_at END,
      cr_verify_method = CASE WHEN ${verified} THEN 'wathq' WHEN cr_verify_method = 'wathq' THEN NULL ELSE cr_verify_method END,
      updated_at = now()
    WHERE id = ${company.id} AND cr_number IS NOT DISTINCT FROM ${company.cr_number ?? null}`;
  if (!saved.count) return;
  await logVerification(tx, company.id, {
    action: verified ? 'cr_verified' : 'cr_check_failed',
    method: 'wathq',
    evidence: { status: cr.status ?? null, legalName: cr.legalName ?? null, expiryDate: cr.expiryDate ?? null },
  });
}

/**
 * ينشر الشركة إذا سجلها متحقق منه وملفها مكتمل (يُستدعى بعد "إرسال الملف").
 * يرجع true إذا صارت الشركة ظاهرة للعملاء.
 */
export async function autoPublish(tx, companyId) {
  const c = await one(tx`SELECT * FROM companies WHERE id = ${companyId} FOR UPDATE`);
  if (!c || !['submitted', 'under_review'].includes(c.status)) return false;
  // المنشأة: سجلها متحقق منه عبر واثق — الفني المستقل: جواله موثّق
  if (c.kind === 'individual' ? !c.phone_verified_at : !c.cr_verified_at) return false;
  if (!(await companyCompleteness(c, tx)).ready) return false;
  const { rule } = await transitionCompany(tx, c.id, 'auto_approve', { actorId: null });
  await notify(c.owner_id, rule.notice, { company: c.name }, '/company', { email: true }, tx);
  return true;
}

/** المهمة الدورية: تتحقق من الشركات المنتظرة (بعد إضافة مفتاح واثق أو إذا تعذر الاتصال وقت التسجيل) */
export async function runCrJobs({ limit = 25 } = {}) {
  if (!wathqConfigured()) return { skipped: 'no_wathq_key' };
  const waiting = await sql`
    SELECT * FROM companies
    WHERE status IN ('submitted', 'under_review') AND kind = 'business'
    ORDER BY submitted_at NULLS LAST, id
    LIMIT ${limit}`;
  let published = 0;
  let rejected = 0;
  for (const c of waiting) {
    try {
      if (!c.cr_verified_at) {
        const result = await matchCommercialRegistration(c.cr_number, [c.cr_legal_name, c.name]);
        if (result.reason === 'unavailable') continue; // واثق ما يرد الحين: نحاول في الدورة الجاية
        await sql.begin(async (tx) => {
          await saveCrResult(tx, c, result);
          if (!result.verified) {
            // ما تطابق: يرجع الملف للشركة مع السبب لتصحيح الرقم أو الاسم (بدون أي تدخل من الإدارة)
            const reason = CR_REASON_TEXT[result.reason] || CR_REASON_TEXT.not_found;
            const { rule } = await transitionCompany(tx, c.id, 'auto_reject', { actorId: null, reason });
            await notify(c.owner_id, rule.notice, { company: c.name, reason }, '/company', { email: true }, tx);
            rejected++;
          }
        });
      }
      if (await sql.begin((tx) => autoPublish(tx, c.id))) published++;
    } catch (err) {
      log.error('cr auto verification failed', { companyId: c.id, message: err.message });
    }
  }
  return { checked: waiting.length, published, rejected };
}
