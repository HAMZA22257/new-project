import { normalizeArabic, lightStem } from '../lib/text.js';

/*
  فهم السؤال بأي صيغة: نوحّد اللهجات (عايز/ابغى/ودي = ابي، ازاي/شلون = كيف، فين = وين...)،
  نشيل كلمات السؤال العامة، ونقارن بالكلمات (تطابق + بداية كلمة) وبمقاطع الحروف (يتحمل الأخطاء الإملائية).
  النتيجة: أقرب موضوع ودرجة الثقة (0–1)، والمواضيع القريبة لو ما كنا متأكدين.
*/
const DIALECT = new Map(
  Object.entries({
    عايز: 'ابي', عاوز: 'ابي', عايزه: 'ابي', عاوزه: 'ابي', ابغي: 'ابي', ابغا: 'ابي', ابا: 'ابي', ودي: 'ابي', اريد: 'ابي', بدي: 'ابي', حابب: 'ابي', محتاج: 'ابي', احتاج: 'ابي',
    ازاي: 'كيف', شلون: 'كيف', كيفيه: 'كيف', طريقه: 'كيف',
    اعمل: 'اسوي', نعمل: 'اسوي', يعمل: 'اسوي', اسويه: 'اسوي', افتح: 'اسوي',
    ايه: 'وش', ايش: 'وش', شو: 'وش', ماذا: 'وش', شنو: 'وش', اشو: 'وش', ماهو: 'وش', ماهي: 'وش',
    فين: 'وين', اين: 'وين', وينه: 'وين',
    امتي: 'متي', امتى: 'متي',
    ليه: 'ليش', لماذا: 'ليش', ليشش: 'ليش',
    فلوسي: 'فلوس', الفلوس: 'فلوس', مبلغي: 'فلوس', فلوسنا: 'فلوس',
    كنسل: 'الغي', اكنسل: 'الغي', كنسلت: 'الغي', الغاء: 'الغي', الغيت: 'الغي', الغاءه: 'الغي', يلغي: 'الغي', نلغي: 'الغي',
    مجاش: 'ماجا', ماجاش: 'ماجا', مجا: 'ماجا', ماوصل: 'ماجا', ماحضر: 'ماجا', ماجاء: 'ماجا',
    محدش: 'محد', ماحد: 'محد',
    موبايل: 'جوال', تلفون: 'جوال', تليفون: 'جوال', رقمي: 'جوال', نمرتي: 'جوال',
    باسورد: 'المرور', الباسورد: 'المرور',
    فني: 'فني', صنايعي: 'فني', عامل: 'فني', الصنايعي: 'فني',
    فاتوره: 'فاتوره', الفاتوره: 'فاتوره',
    ابليكيشن: 'تطبيق', ابلكيشن: 'تطبيق',
    بقشيش: 'اكراميه', تبس: 'اكراميه',
    كوبون: 'كوبون', كود: 'كود',
    هديه: 'هديه', هدايا: 'هديه',
    غالي: 'غاليه', غاليه: 'غاليه', مكلف: 'غاليه',
  })
);
// كلمات السؤال العامة (ما تفرّق بين المواضيع)
const GENERIC = new Set([
  'ابي', 'كيف', 'وش', 'وين', 'متي', 'ليش', 'هل', 'ممكن', 'اقدر', 'نقدر', 'يقدر', 'ابغي', 'لو', 'سمحت', 'طيب', 'يعني', 'بس', 'الحين', 'دلوقتي', 'هو', 'هي', 'هذا', 'هذي', 'ده', 'دي',
  'في', 'من', 'على', 'عن', 'الي', 'او', 'و', 'مع', 'عند', 'عندي', 'انا', 'احنا', 'انت', 'انتم', 'ما', 'لا', 'مش', 'اللي', 'يا', 'ياخي', 'اخوي', 'لي', 'ليا', 'علي', 'عليا', 'كل', 'شي', 'حاجه',
  'اعرف', 'ابغا', 'سوال', 'سؤال', 'استفسار', 'تساعدني', 'ساعدني', 'افهم', 'فيه', 'وقت', 'الوقت', 'حين', 'للحين', 'عدي', 'لسه', 'لسا', 'كذا', 'عشان', 'علشان', 'بعد',
  'how', 'what', 'where', 'when', 'why', 'is', 'are', 'do', 'does', 'i', 'my', 'me', 'the', 'a', 'an', 'to', 'can', 'in', 'of', 'for', 'and', 'it', 'you', 'your', 'please', 'there',
]);

export function words(text) {
  const out = [];
  for (const raw of normalizeArabic(text).split(' ')) {
    if (!raw) continue;
    const w = DIALECT.get(raw) || raw;
    if (GENERIC.has(w)) continue;
    const s = lightStem(w);
    if (s.length >= 2 && !GENERIC.has(s) && !out.includes(s)) out.push(s);
  }
  return out;
}

function trigrams(s) {
  const t = ` ${s} `;
  const set = new Set();
  for (let i = 0; i < t.length - 2; i++) set.add(t.slice(i, i + 3));
  return set;
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
}
const near = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** نجهّز المواضيع مرة وحدة (كلماتها ومقاطعها) */
export function prepare(topics) {
  return topics.map((t) => {
    const phrasings = [...t.q, ...(t.qEn || [])].map((p) => {
      const w = words(p);
      return { w, tri: trigrams(w.join(' ')) };
    });
    const keys = t.keys.map((k) => words(k)).filter((k) => k.length);
    return { topic: t, phrasings, keys };
  });
}

/** درجة الموضوع للسؤال (0–1) */
function scoreTopic(p, msg, msgTri) {
  if (!msg.length) return { score: 0, keyHits: 0 };
  let keyHits = 0;
  for (const k of p.keys) if (k.every((kw) => msg.some((m) => near(m, kw)))) keyHits++;
  let best = 0;
  for (const ph of p.phrasings) {
    if (!ph.w.length) continue;
    const overlap = ph.w.filter((x) => msg.some((m) => near(m, x))).length;
    const cos = overlap / Math.sqrt(ph.w.length * msg.length);
    const tri = msgTri.size >= 4 && ph.tri.size >= 4 ? jaccard(msgTri, ph.tri) : 0;
    best = Math.max(best, cos, tri * 0.9);
  }
  return { score: best + 0.22 * Math.min(keyHits, 2), keyHits };
}

/**
 * أقرب موضوع للسؤال.
 * role: نرفع شوي مواضيع الشركات لحساب الشركة، ومواضيع العملاء للعميل.
 * يرجّع { best, ranked } — best = { topic, score, keyHits } أو null.
 */
export function matchTopic(prepared, text, { role = null } = {}) {
  const msg = words(text);
  if (!msg.length) return { best: null, ranked: [], tokens: msg };
  const msgTri = trigrams(msg.join(' '));
  const ranked = prepared
    // العميل والزائر ما يطلع لهم شي يخص الشركات والفنيين (التسجيل، العمولة، الباقات، المستحقات…)
    .filter((p) => ['company', 'staff', 'admin'].includes(role) || (p.topic.cat !== 'business' && p.topic.aud !== 'company' && p.topic.aud !== 'staff'))
    .map((p) => {
      const s = scoreTopic(p, msg, msgTri);
      const aud = p.topic.aud;
      const bonus = role === 'company' && aud === 'company' ? 0.08 : role === 'staff' && aud === 'staff' ? 0.08 : role === 'customer' && aud === 'customer' ? 0.03 : 0;
      return { topic: p.topic, score: s.score > 0 ? s.score + bonus : 0, keyHits: s.keyHits };
    })
    .filter((r) => r.score > 0.12)
    .sort((a, b) => b.score - a.score);
  return { best: ranked[0] || null, ranked, tokens: msg };
}

export const CONFIDENT = 0.55;
export const MAYBE = 0.32;
