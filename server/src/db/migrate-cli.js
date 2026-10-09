// تطبيق ترحيلات قاعدة البيانات يدويًا: npm run migrate
import { runMigrations } from './migrate.js';
import { closeDb } from './index.js';

try {
  const applied = await runMigrations();
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
