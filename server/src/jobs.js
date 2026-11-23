import { runSiteCheck } from './services/siteCheck.js';
import { runJobFreeAlerts } from './services/jobAlerts.js';
import { runChatNudges } from './services/chatGuard.js';
import { sql } from './db/index.js';
import { log } from './lib/logger.js';
import { cleanupExpired } from './services/sessions.js';
import { runBillingJobs } from './services/billing.js';
import { runMarketJobs } from './services/marketOrders.js';
import { runCrJobs } from './services/crAuto.js';
import { runEngagementJobs, runWeeklyReports } from './services/engagement.js';
import { runReminderJobs } from './services/reminders.js';
import { runAutoForward } from './services/autoForward.js';
import { runDealJobs } from './services/deals.js';
import { runMissedAppointments } from './services/guarantee.js';
import { refreshResponseTimes } from './services/companyStats.js';
import { refreshFazaaScores } from './services/fazaaScore.js';
import { runInstantTips } from './services/instant.js';
import { recordError, pruneErrorLogs } from './services/errorLog.js';
import { runDailyBackup, runBackupCheck } from './services/backup.js';
import { pruneOldChatPhotos } from './services/retention.js';
import { runWarrantyJobs } from './services/warranty.js';
import { prunePerformance } from './services/performance.js';
import { fitOldLogos } from './services/media.js';
import { runScheduleJobs } from './services/schedules.js';
import { runRequestPaymentJobs } from './services/requestPayments.js';
import { runLoyaltyJobs } from './services/loyalty.js';
import { runWantedJobs } from './routes/marketWanted.js';
import { runTranslationJobs } from './services/translate.js';
import { runReviewSummaries } from './services/reviewSummary.js';
import { runCustomerMonthlyReports } from './services/customerReport.js';
import { runAdminWeeklyReport } from './services/adminReport.js';
import { runAssetJobs } from './services/homeAssets.js';

// المهام الدورية. كل مهمة تعمل من نسخة واحدة فقط في نفس الوقت (قفل PostgreSQL advisory)
// حتى عند تشغيل عدة نسخ من الخادم خلف موازن أحمال.
const JOBS = [
  { name: 'site-check', key: 73215191, everyMs: 30 * 24 * 60 * 60_000, run: () => runSiteCheck() },
  { name: 'job-free-alerts', key: 73215190, everyMs: 5 * 60_000, run: () => runJobFreeAlerts() },
  { name: 'chat-nudges', key: 73215192, everyMs: 5 * 60_000, run: () => runChatNudges() },
  { name: 'cleanup', key: 73215101, everyMs: 60 * 60_000, run: async () => ({ ...((await cleanupExpired()) || {}), errorLogs: await pruneErrorLogs(), oldChatPhotos: await pruneOldChatPhotos(), assistantMisses: (await sql`DELETE FROM assistant_misses WHERE last_at < now() - interval '90 days'`).count, submissions: (await sql`DELETE FROM recent_submissions WHERE created_at < now() - interval '1 hour'`).count, performance: await prunePerformance(), logosFitted: await fitOldLogos(), techLocations: (await sql`UPDATE service_requests SET tech_lat = NULL, tech_lng = NULL, tech_loc_at = NULL WHERE tech_loc_at < now() - interval '1 day'`).count }) },
  // تقرير أسبوعي لصاحب الموقع على الإيميل (يتأكد كل ساعة، ويرسل كل 7 أيام)
  { name: 'admin-weekly', key: 73215112, everyMs: 60 * 60_000, run: () => runAdminWeeklyReport() },
  // نسخة احتياطية تلقائية كل يوم (آخر 14 نسخة) — services/backup.js
  { name: 'backup', key: 73215109, everyMs: 24 * 60 * 60_000, run: () => runDailyBackup() },
  // فحص أسبوعي: أحدث نسخة تتحمّل في جداول مؤقتة ونتأكد إنها تسترجع فعلًا (المشاكل تطلع في سجل الأخطاء)
  { name: 'backup-check', key: 73215110, everyMs: 7 * 24 * 60 * 60_000, run: () => runBackupCheck() },
  { name: 'billing', key: 73215102, everyMs: 15 * 60_000, run: runBillingJobs },
  // فزعة ماركت: مزامنة الدفعات، إلغاء غير المدفوع بعد المهلة، الإكمال التلقائي بعد مهلة تأكيد الاستلام
  { name: 'market', key: 73215103, everyMs: 10 * 60_000, run: async () => ({ ...((await runMarketJobs()) || {}), ...(await runWantedJobs()) }) },
  // الدفع عن طريق فزعة (طلبات الخدمات): الاسترداد والتحويل للشركات + نقاط الولاء
  { name: 'request-payments', key: 73215111, everyMs: 10 * 60_000, run: async () => ({ ...(await runRequestPaymentJobs()), ...(await runLoyaltyJobs()) }) },
  // التوثيق التلقائي بالسجل التجاري: الشركات المنتظرة تُطابق مع واثق وتُنشر أو ترجع لأصحابها بالسبب
  { name: 'cr-auto', key: 73215104, everyMs: 30 * 60_000, run: () => runCrJobs() },
  // تذكير التقييم بعد يومين + تنبيهات البحث المحفوظ في الماركت
  { name: 'engagement', key: 73215105, everyMs: 30 * 60_000, run: async () => ({ ...((await runEngagementJobs()) || {}), ...(await runTranslationJobs()), ...(await runReviewSummaries()) }) },
  // تقرير أسبوعي لكل شركة (كل شركة بعد 7 أيام من آخر تقرير)
  { name: 'weekly-reports', key: 73215106, everyMs: 60 * 60_000, run: async () => ({ ...((await runWeeklyReports()) || {}), ...(await runCustomerMonthlyReports()) }) },
  // تذكير المواعيد (قبلها بيوم وبساعتين) + الصيانة الدورية + الطلبات العاجلة المنتظرة لين تفتح الشركة + مهلة رد الضمان
  { name: 'reminders', key: 73215107, everyMs: 10 * 60_000, run: async () => ({ ...((await runReminderJobs()) || {}), ...(await runWarrantyJobs()), ...(await runScheduleJobs()), ...(await runAssetJobs()), ...(await runAutoForward()), ...(await runDealJobs()), ...(await runMissedAppointments()) }) },
  // سرعة رد كل شركة (شارة "يرد خلال ساعة")
  { name: 'company-stats', key: 73215108, everyMs: 60 * 60_000, run: async () => ({ responseTimes: await refreshResponseTimes(), ...(await refreshFazaaScores()), ...(await runInstantTips()) }) },
];

/*
  قاعدة البيانات ما ردت لحظة (الجهاز صحي من النوم، أو مشغول): العيب مو في المهمة نفسها.
  ما نرسل تنبيه لكل مهمة، وتنعاد في الدورة الجاية. ولو طال الانقطاع نرسل تنبيه واحد لما ترجع.
*/
const DB_DOWN = /CONNECT_TIMEOUT|CONNECTION_(CLOSED|ENDED|DESTROYED)|ECONNREFUSED|ECONNRESET|EPIPE|ETIMEDOUT|57P01|57P03/;
const DB_ALERT_MINUTES = 15;
const retryNext = new Set();
let dbDownSince = 0;

export const isDbDown = (err) => DB_DOWN.test(`${err?.code || ''} ${err?.message || ''}`);

function noteDbBack() {
  if (!dbDownSince) return;
  const minutes = Math.round((Date.now() - dbDownSince) / 60_000);
  dbDownSince = 0;
  if (minutes >= DB_ALERT_MINUTES) recordError({ source: 'job', message: `قاعدة البيانات ما كانت ترد لمدة ${minutes} دقيقة، ورجعت`, path: 'job:database' });
}

async function runJob(job) {
  try {
    // حجز التشغيل: نسخة واحدة فقط تأخذ المهمة في كل دورة
    const claimed = await sql.begin(async (tx) => {
      const [{ locked }] = await tx`SELECT pg_try_advisory_xact_lock(${job.key}) AS locked`;
      if (!locked) return false;
      const [last] = await tx`SELECT last_run_at FROM job_runs WHERE name = ${job.name}`;
      if (!retryNext.has(job.name) && last && Date.now() - last.last_run_at.getTime() < job.everyMs * 0.9) return false;
      await tx`
        INSERT INTO job_runs (name, last_run_at, last_result) VALUES (${job.name}, now(), 'running')
        ON CONFLICT (name) DO UPDATE SET last_run_at = now(), last_result = 'running'`;
      return true;
    });
    noteDbBack();
    if (!claimed) return;
    retryNext.delete(job.name);
    const result = await job.run();
    await sql`UPDATE job_runs SET last_result = ${JSON.stringify(result ?? 'ok').slice(0, 300)} WHERE name = ${job.name}`;
    // المهمة نجحت: خطأها القديم (لو فيه) ينقفل لحاله — بدل ما يبقى تنبيه قديم «مفتوح» في لوحة الإدارة للأبد
    await sql`UPDATE error_logs SET resolved_at = now() WHERE path = ${`job:${job.name}`} AND resolved_at IS NULL`;
  } catch (err) {
    if (isDbDown(err)) {
      dbDownSince ||= Date.now();
      retryNext.add(job.name);
      log.warn(`job ${job.name} waiting for the database`, { err });
      return;
    }
    log.error(`job ${job.name} failed`, { err });
    recordError({ source: 'job', message: `${job.name}: ${err?.message}`, stack: err?.stack, path: `job:${job.name}` });
    await sql`UPDATE job_runs SET last_result = ${`error: ${err.message}`.slice(0, 300)} WHERE name = ${job.name}`.catch(() => {});
  }
}

export function startJobs() {
  // المهام تبدأ وحدة ورا وحدة، مو كلها في نفس اللحظة: أخف على قاعدة البيانات وعلى الجهاز
  JOBS.forEach((job, i) => {
    setTimeout(() => {
      runJob(job);
      setInterval(() => runJob(job), Math.min(job.everyMs, 5 * 60_000)).unref();
    }, 5_000 + i * 2_000).unref();
  });
}

export { runJob, JOBS };
