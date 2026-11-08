import { config } from '../config.js';
import { sitemapXml } from './seo.js';
import { notifyAdmins } from './notifications.js';

const MAX_URLS = 300;
const SLOW_MS = 2000;

/*
  فحص شهري للموقع: يفتح كل روابط خريطة الموقع من الخادم نفسه، ويبلّغ الإدارة بالصفحات
  المكسورة (4xx/5xx) والبطيئة (أكثر من ثانيتين). روابط برا الموقع ما تنفحص.
*/
export async function runSiteCheck({ base = `http://127.0.0.1:${config.port}` } = {}) {
  const xml = await sitemapXml();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname).slice(0, MAX_URLS);
  const broken = [];
  const slow = [];
  for (const path of paths) {
    const started = Date.now();
    try {
      const res = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
      await res.arrayBuffer();
      const ms = Date.now() - started;
      if (res.status >= 400) broken.push({ path, status: res.status });
      else if (ms > SLOW_MS) slow.push({ path, ms });
    } catch {
      broken.push({ path, status: 0 });
    }
  }
  if (broken.length || slow.length) {
    await notifyAdmins('site_check', { checked: paths.length, broken: broken.length, slow: slow.length, sample: [...broken, ...slow].slice(0, 5).map((x) => x.path).join('، ') }, '/admin/errors');
  }
  return { siteChecked: paths.length, broken: broken.length, slow: slow.length, details: { broken, slow } };
}
