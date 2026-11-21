import { sql } from '../db/index.js';
import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { sendMail, emails } from '../integrations/email.js';
import { notify } from './notifications.js';
import { companyCompleteness, isPro } from './companies.js';

/*
  مهام التفاعل التلقائية (بدون أي تدخل من الإدارة):
    - تذكير العميل يقيّم بعد يومين من اكتمال الطلب (مرة وحدة)
    - تقرير أسبوعي بالإيميل لكل شركة منشورة
    - تنبيهات فزعة ماركت للبحث المحفوظ ("نبّهني لما ينزل")
*/

const DAY = 24 * 60 * 60_000;

/** طلبات مكتملة من يومين أو أكثر وما انقيّمت ولا انرسل لها تذكير */
export async function runReviewReminders({ limit = 100 } = {}) {
  const rows = await sql`
    SELECT sr.id, sr.ref, sr.customer_id, c.name AS company
    FROM service_requests sr JOIN companies c ON c.id = sr.company_id
    WHERE sr.status = 'completed' AND sr.review_reminded_at IS NULL
      AND sr.completed_at <= now() - interval '2 days' AND sr.completed_at > now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM reviews rv WHERE rv.request_id = sr.id)
    ORDER BY sr.completed_at LIMIT ${limit}`;
  for (const r of rows) {
    await sql.begin(async (tx) => {
      // نحجز التذكير أول (لو اشتغلت نسختين من الخادم ما يوصل مرتين)
      const [claimed] = await tx`UPDATE service_requests SET review_reminded_at = now() WHERE id = ${r.id} AND review_reminded_at IS NULL RETURNING id`;
      if (claimed) await notify(r.customer_id, 'review_reminder', { ref: r.ref, company: r.company }, `/account/requests/${r.ref}`, { email: true }, tx);
    });
  }
  return { reminded: rows.length };
}

/** أول نصيحة تنطبق على الشركة (أهم شي ناقص يرفع ترتيبها) */
async function tipFor(company, stats) {
  const completeness = await companyCompleteness(company);
  const [{ photos }] = await sql`SELECT COUNT(*)::int AS photos FROM portfolio_images WHERE company_id = ${company.id}`;
  if (!completeness.ready) return 'كمّل الخطوات الناقصة في ملف شركتك — الملف الكامل يطلع أعلى في البحث.';
  if (!company.phone_verified_at) return 'وثّق رقم التواصل عشان تطلع لك شارة "تواصل موثّق" ويثق فيك العملاء أكثر.';
  if (photos < 4) return 'أضف 4 صور على الأقل من شغلك — العملاء يتصلون أكثر بالشركات اللي عندها صور.';
  if (stats.newRequests > 0 && stats.pending > 0) return `عندك ${stats.pending} طلب ينتظر ردك — الرد السريع يرفع تقييمك وترتيبك.`;
  if (!company.rating_count) return 'اطلب من عملائك بعد ما تخلص الشغل يقيّمونك من صفحة الطلب — أول تقييم يفرق كثير.';
  if (!isPro(company)) return 'جرّب فزعة Pro: تطلع في قسم الشركات المميزة وتضيف صور وروابط بلا حدود.';
  return 'حدّث أسعارك وأوقات دوامك أول بأول — العملاء يحبون المعلومات الواضحة.';
}

/** تقرير أسبوعي: زيارات، اتصالات، طلبات جديدة ومكتملة، ونصيحة وحدة */
export async function runWeeklyReports({ limit = 50 } = {}) {
  const due = await sql`
    SELECT c.*, u.email AS owner_email, u.name AS owner_name, u.status AS owner_status
    FROM companies c JOIN users u ON u.id = c.owner_id
    WHERE c.status = 'verified' AND c.weekly_report AND u.status = 'active'
      AND coalesce(c.weekly_report_at, c.verified_at, c.created_at) <= now() - interval '7 days'
    ORDER BY c.weekly_report_at NULLS FIRST LIMIT ${limit}`;
  let sent = 0;
  for (const c of due) {
    try {
      const [claimed] = await sql`
        UPDATE companies SET weekly_report_at = now()
        WHERE id = ${c.id} AND coalesce(weekly_report_at, verified_at, created_at) <= now() - interval '7 days' RETURNING id`;
      if (!claimed) continue;
      const [events] = await sql`
        SELECT COUNT(*) FILTER (WHERE type = 'view')::int AS views,
               COUNT(*) FILTER (WHERE type IN ('call', 'whatsapp'))::int AS contacts,
               COUNT(*) FILTER (WHERE type = 'save')::int AS saves
        FROM company_events WHERE company_id = ${c.id} AND day > current_date - 7`;
      const [reqs] = await sql`
        SELECT COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS "newRequests",
               COUNT(*) FILTER (WHERE completed_at > now() - interval '7 days')::int AS completed,
               COUNT(*) FILTER (WHERE status = 'new')::int AS pending
        FROM service_requests WHERE company_id = ${c.id}`;
      const stats = { ...events, ...reqs, rating: c.rating_count ? Number(c.rating_avg).toFixed(1) : null };
      const tip = await tipFor(c, stats);
      await sendMail({ to: c.owner_email, ...emails.weeklyReport(c.owner_name, c.name, stats, tip, `${config.appUrl}/company`) });
      sent++;
    } catch (err) {
      log.error('weekly report failed', { companyId: c.id, message: err.message });
    }
  }
  return { sent };
}

/** فزعة ماركت: لكل بحث محفوظ، الإعلانات الجديدة المطابقة من آخر تنبيه — إشعار واحد يجمعها */
export async function runMarketAlerts({ limit = 200 } = {}) {
  const saved = await sql`
    SELECT s.*, mc.slug AS category_slug, ci.slug AS city_slug
    FROM market_saved_searches s
    LEFT JOIN market_categories mc ON mc.id = s.category_id
    LEFT JOIN cities ci ON ci.id = s.city_id
    ORDER BY s.last_notified_at NULLS FIRST LIMIT ${limit}`;
  let notified = 0;
  for (const s of saved) {
    const since = s.last_notified_at || s.created_at;
    const cats = s.category_id
      ? (await sql`SELECT id FROM market_categories WHERE id = ${s.category_id} OR parent_id = ${s.category_id}`).map((x) => x.id)
      : null;
    const term = s.q ? `%${String(s.q).toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : null;
    const [{ n, title }] = await sql`
      SELECT COUNT(*)::int AS n, (array_agg(l.title ORDER BY l.published_at DESC))[1] AS title
      FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE l.status = 'published' AND co.status = 'verified' AND co.market_suspended_at IS NULL
        AND l.published_at > ${since}
        ${cats ? sql`AND l.category_id IN ${sql(cats)}` : sql``}
        ${s.city_id ? sql`AND l.city_id = ${s.city_id}` : sql``}
        ${s.max_price ? sql`AND l.unit_price_halalas <= ${Math.round(Number(s.max_price) * 100)}` : sql``}
        ${term ? sql`AND l.search_text LIKE ${term}` : sql``}`;
    if (!n) continue;
    const query = new URLSearchParams(
      Object.entries({ q: s.q, category: s.category_slug, city: s.city_slug, priceMax: s.max_price ? Number(s.max_price) : null, sort: 'newest' }).filter(([, v]) => v)
    ).toString();
    await sql.begin(async (tx) => {
      await tx`UPDATE market_saved_searches SET last_notified_at = now() WHERE id = ${s.id}`;
      await notify(s.user_id, 'market_alert', { count: n, title, q: s.q || null }, `/market/search?${query}`, { email: true }, tx);
    });
    notified++;
  }
  return { notified };
}

/** "نبّهني": شركات جديدة (توثّقت بعد آخر تنبيه) تقدم الخدمة في مدينة العميل — إشعار واحد يجمعها */
export async function runServiceAlerts({ limit = 300 } = {}) {
  const alerts = await sql`
    SELECT a.*, s.slug AS service_slug, s.name_ar AS service_ar, ci.slug AS city_slug, ci.name_ar AS city_ar
    FROM service_alerts a JOIN services s ON s.id = a.service_id LEFT JOIN cities ci ON ci.id = a.city_id
    ORDER BY a.last_notified_at NULLS FIRST LIMIT ${limit}`;
  let notified = 0;
  for (const a of alerts) {
    const since = a.last_notified_at || a.created_at;
    const [{ n }] = await sql`
      SELECT COUNT(*)::int AS n FROM companies c
      WHERE c.status = 'verified' AND c.verified_at > ${since}
        AND EXISTS (SELECT 1 FROM company_services cs WHERE cs.company_id = c.id AND cs.service_id = ${a.service_id})
        ${a.city_id ? sql`AND (c.city_id = ${a.city_id} OR EXISTS (SELECT 1 FROM company_service_areas sa WHERE sa.company_id = c.id AND sa.city_id = ${a.city_id}))` : sql``}`;
    if (!n) continue;
    await sql.begin(async (tx) => {
      await tx`UPDATE service_alerts SET last_notified_at = now() WHERE id = ${a.id}`;
      await notify(a.user_id, 'service_alert', { count: n, service: a.service_ar, city: a.city_ar || null }, `/services/${a.service_slug}${a.city_slug ? `/${a.city_slug}` : ''}`, { email: true }, tx);
    });
    notified++;
  }
  return { serviceAlerts: notified };
}

/*
  أسبوع الترحيب للشركة الجديدة: 3 رسايل بس، كل وحدة حسب حالتها
    يوم 1: وش ناقص في ملفها (أو تهنئة + شارك رابط صفحتك)
    يوم 3: فعّل ضمان فزعة / الحجز الفوري
    يوم 7: ملخص أول أسبوع (زيارات وطلبات) + نصيحة
*/
const WELCOME_DAYS = [1, 3, 7];
async function welcomeText(company, step) {
  if (step === 1) {
    const done = await companyCompleteness(company);
    if (!done.ready) {
      const missing = done.missing.length;
      return [`أهلًا فيك في فزعة 👋 باقي ${missing} خطوات بس ويكتمل ملف شركتك — الملف الكامل يطلع أعلى في البحث.`, `Welcome to Fazaa 👋 ${missing} steps left to complete your profile — complete profiles rank higher.`];
    }
    return ['ملفك مكتمل 👏 شارك رابط صفحتك مع عملائك في الواتساب والسناب عشان يقيّمونك.', 'Your profile is complete 👏 Share your page link with your customers so they can review you.'];
  }
  if (step === 2) {
    if (!company.warranty_days) return ['🛡️ نصيحة: فعّل "ضمان فزعة" من صفحة الخدمات — العملاء يختارون اللي يضمن شغله أكثر.', '🛡️ Tip: turn on the Fazaa guarantee — customers prefer companies that guarantee their work.'];
    return ['⚡ نصيحة: فعّل الحجز الفوري على أسعارك الثابتة — العميل يحجز موعد متأكد بدون انتظار.', '⚡ Tip: turn on instant booking for your fixed prices — customers book confirmed visits instantly.'];
  }
  const [{ views }] = await sql`SELECT COUNT(*)::int AS views FROM company_events WHERE company_id = ${company.id} AND type = 'view' AND day > current_date - 7`;
  const [{ requests }] = await sql`SELECT COUNT(*)::int AS requests FROM service_requests WHERE company_id = ${company.id} AND created_at > now() - interval '7 days'`;
  const tip = await tipFor(company, { newRequests: requests, pending: 0 });
  return [`أول أسبوع لك في فزعة: ${views} زيارة لصفحتك و${requests} طلب. ${tip}`, `Your first week on Fazaa: ${views} page views and ${requests} requests.`];
}

export async function runWelcomeWeek({ limit = 100 } = {}) {
  const rows = await sql`
    SELECT * FROM companies
    WHERE welcome_step < 3 AND status NOT IN ('deleted', 'suspended', 'rejected')
      AND created_at <= now() - make_interval(days => (ARRAY[1, 3, 7])[welcome_step + 1])
    ORDER BY created_at LIMIT ${limit}`;
  let sent = 0;
  for (const c of rows) {
    const step = c.welcome_step + 1;
    // نحجز الخطوة أول (ما توصل مرتين لو اشتغلت المهمة من نسختين)
    const [mine] = await sql`UPDATE companies SET welcome_step = ${step} WHERE id = ${c.id} AND welcome_step = ${c.welcome_step} RETURNING id`;
    if (!mine) continue;
    const [ar, en] = await welcomeText(c, step);
    await notify(c.owner_id, 'welcome_tip', { step, text: ar, textEn: en }, step === 1 ? '/company/onboarding' : '/company', { email: step === 3 }).catch(() => {});
    sent++;
  }
  return { welcomeTips: sent, welcomeDays: WELCOME_DAYS.length };
}

/** طلب ما كمّله العميل: تذكير وحدة بعد 3 ساعات (المسودة محفوظة) */
export async function runDraftReminders({ limit = 100 } = {}) {
  await sql`DELETE FROM request_drafts WHERE updated_at < now() - interval '30 days'`;
  const rows = await sql`
    SELECT d.user_id, d.company_id, c.name, c.slug FROM request_drafts d
    JOIN companies c ON c.id = d.company_id AND c.status = 'verified'
    JOIN users u ON u.id = d.user_id AND u.status = 'active'
    WHERE d.reminded_at IS NULL AND d.updated_at < now() - interval '3 hours' AND d.updated_at > now() - interval '7 days'
      AND char_length(COALESCE(d.data->>'details', '')) >= 10
      AND NOT EXISTS (SELECT 1 FROM service_requests sr WHERE sr.customer_id = d.user_id AND sr.company_id = d.company_id AND sr.created_at > d.updated_at - interval '1 hour')
    LIMIT ${limit}`;
  let sent = 0;
  for (const d of rows) {
    const [mine] = await sql`UPDATE request_drafts SET reminded_at = now() WHERE user_id = ${d.user_id} AND company_id = ${d.company_id} AND reminded_at IS NULL RETURNING user_id`;
    if (!mine) continue;
    await notify(d.user_id, 'request_draft', { company: d.name }, `/companies/${d.slug}?resume=1`, {}).catch(() => {});
    sent++;
  }
  return { draftReminders: sent };
}

export async function runWinback({ limit = 100 } = {}) {
  const rows = await sql`
    SELECT u.id FROM users u
    WHERE u.role = 'customer' AND u.status = 'active'
      AND (u.winback_sent_at IS NULL OR u.winback_sent_at < now() - interval '180 days')
      AND EXISTS (SELECT 1 FROM service_requests sr WHERE sr.customer_id = u.id AND sr.status = 'completed')
      AND NOT EXISTS (SELECT 1 FROM service_requests sr WHERE sr.customer_id = u.id AND sr.created_at > now() - interval '90 days')
    LIMIT ${limit}`;
  for (const u of rows) {
    await sql`UPDATE users SET winback_sent_at = now() WHERE id = ${u.id}`;
    await notify(u.id, 'winback', {}, '/services', { email: true }).catch(() => {});
  }
  return { winback: rows.length };
}

export async function runEngagementJobs() {
  const [reviews, alerts, services, welcome, drafts] = [await runReviewReminders(), await runMarketAlerts(), await runServiceAlerts(), await runWelcomeWeek(), await runDraftReminders()];
  return { ...reviews, ...alerts, ...services, ...welcome, ...drafts, ...(await runWinback()) };
}

export { DAY };
