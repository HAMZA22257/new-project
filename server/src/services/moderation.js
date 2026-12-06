import { sql, one } from '../db/index.js';

/*
  الإشراف التلقائي (بدون ما يوصل الإدارة أي رسالة):
    - الكلام المسيء: يتنجم (***) في الرسايل، والتقييم المسيء ينخفى لين تراجعه الإدارة من صفحة التقييمات
    - التقييمات الوهمية: تقييم من نفس جهاز/شبكة صاحب الشركة، أو طلب "خلص" بعد دقايق من حساب جديد،
      أو موجة تقييمات من حسابات جديدة على نفس الشركة — ينوقف قبل ما ينتشر
  القائمة مقصودة تكون محافظة: شتايم صريحة، أو إهانة موجّهة ("يا حمار")، عشان ما ننجّم كلام عادي
  (مثل "الكلب" في خدمات الحيوانات الأليفة، أو "وسخ" في وصف مكيف).
*/

// تطبيع عربي: بدون تشكيل وتطويل، وتوحيد الألف والياء والتاء المربوطة، وتقليص التكرار (حماااار ← حمار)
export function normalizeForModeration(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '') // حرف مخفي وسط الكلمة ما يعدّيها
    .replace(/[ً-ْـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/(.)\1{2,}/gu, '$1');
}

// شتايم صريحة (أي سياق)
const VULGAR = ['منيوك', 'منيوكه', 'شرموط', 'شرموطه', 'شراميط', 'قحبه', 'قحاب', 'عرص', 'معرص', 'خول', 'طيزك', 'كسمك', 'كس امك', 'كس اختك', 'زبي', 'نيك', 'انيكك', 'fuck', 'fucking', 'motherfucker', 'bitch', 'asshole', 'bastard', 'cunt', 'dickhead'];
// إهانة موجّهة لشخص
const DIRECTED = ['حمار', 'حيوان', 'كلب', 'خنزير', 'غبي', 'غبيه', 'تافه', 'حقير', 'حقيره', 'وسخ', 'زباله', 'قذر', 'جحش', 'بقره', 'حرامي', 'نصاب', 'كذاب', 'idiot', 'stupid', 'moron'];
const CURSES = ['الله يلعنك', 'الله يلعنكم', 'يلعن ابوك', 'يلعن امك', 'يلعن شكلك', 'يلعن دينك', 'ابن الكلب', 'بنت الكلب', 'ولد الكلب', 'ابن الحرام', 'ولد الحرام', 'انقلع', 'تبن عليك'];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (w) => `(?<![\\p{L}\\p{N}])${escapeRe(w)}(?![\\p{L}\\p{N}])`;
const PATTERNS = [
  ...VULGAR.map((w) => new RegExp(word(w), 'giu')),
  // "يا حمار" / "يا كلب" / "انت غبي" / "you idiot"
  // "ياحمار" ملزوقة شائعة في الكتابة
  new RegExp(`(?<![\\p{L}])(?:يا\\s*|(?:انت|انتا|انتي|انتم|انتو|you)\\s+)(?:${DIRECTED.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'giu'),
  ...CURSES.map((w) => new RegExp(word(w), 'giu')),
];

/** هل النص فيه كلام مسيء؟ ويرجع المواضع (على النص بعد التطبيع) */
export function findAbuse(text) {
  const n = normalizeForModeration(text);
  const hits = [];
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(n))) hits.push(m[0]);
  }
  return hits;
}

/**
 * يخفي الكلام المسيء بنجوم (للرسايل): نشتغل على النص الأصلي بنفس التطبيع حرف بحرف لما يكون ممكن،
 * وإذا التطبيع غيّر الطول (حروف مكررة/تشكيل) نرجع النص المطبّع منجّم.
 */
export function maskAbuse(text) {
  const original = String(text || '');
  if (!findAbuse(original).length) return { text: original, masked: false };
  const n = normalizeForModeration(original);
  const sameLength = n.length === original.length;
  let out = sameLength ? original.split('') : n.split('');
  const src = sameLength ? n : n;
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) {
      for (let i = m.index; i < m.index + m[0].length; i++) if (!/\s/.test(src[i])) out[i] = '*';
    }
  }
  return { text: out.join(''), masked: true };
}

// ——— التقييمات الوهمية ———
const LOCAL_IP = /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:127\.|fc|fd|localhost)/i;
const meaningfulIp = (ip) => !!ip && !LOCAL_IP.test(String(ip));

/**
 * إشارات الاشتباه في تقييم جديد. ip = عنوان العميل الحين.
 * يرجع { suspicious, signals } — signals للإدارة (ليش انوقف).
 */
export async function reviewSignals({ companyId, customerId, request, ip, comment = null }, q = sql) {
  const signals = {};
  // 0) نص منسوخ من تقييم ثاني (نفس الكلام حرفيًا بعد التطبيع)
  const norm = normalizeForModeration(comment || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (norm.length >= 25) {
    const copy = await one(q`
      SELECT 1 FROM reviews WHERE customer_id <> ${customerId} AND comment IS NOT NULL AND char_length(comment) BETWEEN ${norm.length - 10} AND ${norm.length + 40}
        AND regexp_replace(translate(lower(comment), 'أإآٱىة', 'اااايه'), '[^[:alnum:]]+', ' ', 'g') LIKE ${'%' + norm + '%'} LIMIT 1`);
    if (copy) signals.copiedText = true;
  }
  const owner = await one(q`SELECT owner_id FROM companies WHERE id = ${companyId}`);
  // 1) نفس شبكة/جهاز صاحب الشركة (آخر 30 يوم)
  if (meaningfulIp(ip) && owner) {
    const same = await one(q`
      SELECT 1 FROM sessions WHERE user_id = ${owner.owner_id} AND ip = ${ip} AND last_seen_at > now() - interval '30 days' LIMIT 1`);
    const sameAudit = same ? null : await one(q`
      SELECT 1 FROM audit_logs WHERE actor_id = ${owner.owner_id} AND ip = ${ip} AND created_at > now() - interval '30 days' LIMIT 1`);
    if (same || sameAudit) signals.sameNetworkAsOwner = true;
  }
  // 2) حساب جديد + طلب "خلص" بعد دقايق من إنشائه
  const customer = await one(q`SELECT created_at FROM users WHERE id = ${customerId}`);
  const accountAgeH = customer ? (Date.now() - customer.created_at.getTime()) / 3_600_000 : 999;
  const created = new Date(request.created_at).getTime();
  const completed = new Date(request.completed_at || request.updated_at).getTime();
  const jobMinutes = (completed - created) / 60_000;
  if (accountAgeH < 48 && jobMinutes < 20) signals.instantJobNewAccount = { accountAgeHours: Math.round(accountAgeH), jobMinutes: Math.round(jobMinutes) };
  // 3) موجة تقييمات من حسابات جديدة على نفس الشركة خلال 24 ساعة
  const [{ n }] = await q`
    SELECT COUNT(*)::int AS n FROM reviews rv JOIN users u ON u.id = rv.customer_id
    WHERE rv.company_id = ${companyId} AND rv.created_at > now() - interval '24 hours' AND u.created_at > now() - interval '7 days'`;
  if (accountAgeH < 24 * 7 && n >= 2) signals.burstFromNewAccounts = n + 1;
  return { suspicious: Object.keys(signals).length > 0, signals };
}
