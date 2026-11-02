/** ينسخ نص: بطريقة المتصفح الحديثة، وإذا ما سُمح لها (رابط http على الجوال مثلًا) بالطريقة القديمة. يرمي خطأ لو فشل الاثنين */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // نكمّل للطريقة القديمة
  }
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', '');
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  if (!ok) throw new Error('copy_failed');
}

/** مشاركة رابط: قائمة المشاركة في الجوال (واتساب، سناب...)، وإلا ننسخ الرابط. ترجع 'shared' أو 'copied' أو 'failed' (ما قدرنا) أو null (المستخدم سكّر القائمة) */
export async function shareLink({ title, text, url }) {
  let full;
  try {
    full = new URL(url, window.location.origin).href;
  } catch {
    full = String(url || window.location.href);
  }
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url: full });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return null;
    }
  }
  try {
    await copyText(text ? `${text}\n${full}` : full);
    return 'copied';
  } catch {
    return 'failed';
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
