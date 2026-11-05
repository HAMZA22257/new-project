// انقطاع قاعدة البيانات لحظة ما يطلّع تنبيه لكل مهمة، والمهمة تنعاد. والفشل الحقيقي يبقى ينبّه من أول مرة.
import { test, before, after } from 'node:test';
import { setup, assert } from './helpers.js';

let ctx;
before(async () => {
  ctx = await setup();
});
after(async () => {
  await ctx?.close?.();
});

const logged = async (sql, name) => (await sql`SELECT count(*)::int AS n FROM error_logs WHERE message LIKE ${`${name}%`}`)[0].n;

test('a moment without the database raises no alert and the job runs again on the next round', async () => {
  const { runJob, isDbDown } = await import('../src/jobs.js');
  const { sql } = await import('../src/db/index.js');
  assert.equal(isDbDown(Object.assign(new Error('write CONNECT_TIMEOUT 127.0.0.1:54329'), { code: 'CONNECT_TIMEOUT' })), true);
  assert.equal(isDbDown(new Error('bad data in row 3')), false);

  let runs = 0;
  const job = {
    name: 'test-db-blip',
    key: 73219001,
    everyMs: 3_600_000,
    run: async () => {
      runs += 1;
      if (runs === 1) throw Object.assign(new Error('write CONNECT_TIMEOUT 127.0.0.1:54329'), { code: 'CONNECT_TIMEOUT' });
    },
  };
  await runJob(job);
  assert.equal(runs, 1);
  assert.equal(await logged(sql, 'test-db-blip'), 0);
  await runJob(job);
  assert.equal(runs, 2, 'runs again without waiting for its full hour');
  await runJob(job);
  assert.equal(runs, 2, 'back to its normal schedule after it succeeds');
});

test('a real failure inside a job is still recorded', async () => {
  const { runJob } = await import('../src/jobs.js');
  const { sql } = await import('../src/db/index.js');
  await runJob({ name: 'test-real-failure', key: 73219002, everyMs: 3_600_000, run: async () => { throw new Error('bad data in row 3'); } });
  // التسجيل يشتغل في الخلفية، وفتح اتصال جديد على ويندوز ياخذ وقت
  for (let i = 0; i < 50 && !(await logged(sql, 'test-real-failure')); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await logged(sql, 'test-real-failure'), 1);
});
