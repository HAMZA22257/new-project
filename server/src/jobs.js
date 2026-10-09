import { sql } from './db/index.js';
import { log } from './lib/logger.js';
import { cleanupExpired } from './services/sessions.js';
import { runBillingJobs } from './services/billing.js';
import { runMarketJobs } from './services/marketOrders.js';

// المهام الدورية. كل مهمة تعمل من نسخة واحدة فقط في نفس الوقت (قفل PostgreSQL advisory)
// حتى عند تشغيل عدة نسخ من الخادم خلف موازن أحمال.
const JOBS = [
  { name: 'cleanup', key: 73215101, everyMs: 60 * 60_000, run: cleanupExpired },
  { name: 'billing', key: 73215102, everyMs: 15 * 60_000, run: runBillingJobs },
  // صلّح Market: مزامنة الدفعات، إلغاء غير المدفوع بعد المهلة، الإكمال التلقائي بعد مهلة تأكيد الاستلام
  { name: 'market', key: 73215103, everyMs: 10 * 60_000, run: runMarketJobs },
];

async function runJob(job) {
  try {
    // حجز التشغيل: نسخة واحدة فقط تأخذ المهمة في كل دورة
    const claimed = await sql.begin(async (tx) => {
      const [{ locked }] = await tx`SELECT pg_try_advisory_xact_lock(${job.key}) AS locked`;
      if (!locked) return false;
      const [last] = await tx`SELECT last_run_at FROM job_runs WHERE name = ${job.name}`;
      if (last && Date.now() - last.last_run_at.getTime() < job.everyMs * 0.9) return false;
      await tx`
        INSERT INTO job_runs (name, last_run_at, last_result) VALUES (${job.name}, now(), 'running')
        ON CONFLICT (name) DO UPDATE SET last_run_at = now(), last_result = 'running'`;
      return true;
    });
    if (!claimed) return;
    const result = await job.run();
    await sql`UPDATE job_runs SET last_result = ${JSON.stringify(result ?? 'ok').slice(0, 300)} WHERE name = ${job.name}`;
  } catch (err) {
    log.error(`job ${job.name} failed`, { err });
    await sql`UPDATE job_runs SET last_result = ${`error: ${err.message}`.slice(0, 300)} WHERE name = ${job.name}`.catch(() => {});
  }
}

export function startJobs() {
  for (const job of JOBS) {
    setTimeout(() => runJob(job), 5_000).unref();
    setInterval(() => runJob(job), Math.min(job.everyMs, 5 * 60_000)).unref();
  }
}

export { runJob, JOBS };
