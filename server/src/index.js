import { config, assertProductionConfig } from './config.js';

// يتوقف التشغيل فورًا في الإنتاج إن كانت الإعدادات الأمنية ناقصة
assertProductionConfig();

const { log } = await import('./lib/logger.js');
const { runMigrations } = await import('./db/migrate.js');
const { closeDb, sql } = await import('./db/index.js');

await runMigrations();
// عمود ناقص في القاعدة؟ تنبيه في لوحة الإدارة (ما يوقف التشغيل)
const { checkSchema } = await import('./db/schemaCheck.js');
await checkSchema().catch(() => {});

const { createApp } = await import('./app.js');
const { startJobs } = await import('./jobs.js');

const app = createApp();
const server = app.listen(config.port, config.host, () => {
  log.info(`Fazaa API listening on http://${config.host}:${config.port} (${config.env})`);
});

// حماية من الاتصالات البطيئة (Slowloris)
server.headersTimeout = 20_000;
server.requestTimeout = 60_000;
server.keepAliveTimeout = 5_000;

if (config.runJobs) startJobs();

// رقم واتساب المالك المربوط (إن وُجد): يستقبل رسائل توثيق الشركات ويوثّقها تلقائيًا
const { initWhatsappLink, stopWhatsappLink, onWhatsappMessage, onWhatsappLinkLost } = await import('./integrations/whatsappLink.js');
{
  // رموز توثيق الشركات أول، والباقي لمساعد فزعة (لو شغّله المالك من لوحة الإدارة)
  const { handleWhatsappMessage } = await import('./services/whatsappBot.js');
  const { notifyAdmins } = await import('./services/notifications.js');
  onWhatsappMessage(handleWhatsappMessage);
  onWhatsappLinkLost((reason) => notifyAdmins('whatsapp_link_lost', { reason }, '/admin/system').catch(() => {}));
  initWhatsappLink();
}

// تنبيهات التشغيل: ما الذي لم يُعد بعد (بصدق — لا شيء يُعرض كأنه يعمل وهو غير مُعد)
{
  const { emailStatus } = await import('./integrations/email.js');
  const { smsStatus } = await import('./integrations/sms.js');
  const { wathqConfigured } = await import('./integrations/wathq.js');
  const { moyasarStatus } = await import('./integrations/moyasar.js');
  const { antivirusStatus } = await import('./integrations/antivirus.js');
  const email = emailStatus();
  if (email.mode === 'dev-log') log.warn('Email: SMTP not configured — emails are printed to this console (development only).');
  else if (!email.configured) log.warn('Email: SMTP not configured — registration is disabled until SMTP_* is set.');
  const sms = smsStatus();
  if (sms.mode === 'dev-log') log.warn('SMS: provider not configured — codes are printed to this console (development only).');
  else if (!sms.configured) log.warn('SMS: provider not configured — company phone verification falls back to manual admin review.');
  if (!wathqConfigured()) log.warn('Wathq: WATHQ_API_KEY not set — commercial registrations are verified manually by an admin from uploaded documents.');
  const pay = moyasarStatus();
  if (!pay.configured) log.warn('Payments: MOYASAR_SECRET_KEY not set — subscriptions checkout is disabled (shown as "pending configuration").');
  else if (pay.testMode) log.warn('Payments: Moyasar is in TEST mode (sk_test_...). No real money is charged.');
  if (!antivirusStatus().configured) log.warn('Antivirus: CLAMAV_HOST not set — uploaded documents are stored as "not scanned".');
  log.info('Fazaa Market payouts: manual bank transfers recorded by an admin (automatic payouts are not connected — pending a payouts agreement).');
  const [{ n: admins }] = await sql`SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND status = 'active'`;
  if (!admins) log.warn('No owner/admin account yet. Create it with: npm run owner -- --email you@example.com');
}

function shutdown(signal) {
  log.info(`shutting down (${signal})`);
  stopWhatsappLink();
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => log.error('unhandled rejection', { err }));
