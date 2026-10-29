/** مشاركة رابط: قائمة المشاركة في الجوال (واتساب، سناب...)، وإلا ننسخ الرابط. ترجع 'shared' أو 'copied' أو null */
export async function shareLink({ title, text, url }) {
  const full = new URL(url, window.location.origin).href;
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url: full });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return null;
    }
  }
  try {
    await navigator.clipboard.writeText(text ? `${text}\n${full}` : full);
    return 'copied';
  } catch {
    return null;
  }
}

// ——— "شفتها مؤخرًا": آخر الشركات اللي فتحها الزائر (في جهازه بس) ———
const RECENT_KEY = 'fazaa-recent-companies';
const RECENT_MAX = 8;

export function rememberCompany(c) {
  try {
    const list = recentCompanies().filter((x) => x.slug !== c.slug);
    list.unshift({ slug: c.slug, name: c.name, logo: c.logo || null, rating: c.rating || 0, ratingCount: c.ratingCount || 0 });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
  } catch {
    // التخزين مقفول
  }
}

export function recentCompanies() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.slug === 'string' && typeof x.name === 'string') : [];
  } catch {
    return [];
  }
}
