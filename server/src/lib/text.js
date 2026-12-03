// أدوات معالجة النص العربي للبحث

const TASHKEEL = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;

export function normalizeArabic(input) {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(TASHKEEL, '')
    .replace(/ـ/g, '') // التطويل
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// كلمات شائعة لا تفيد في البحث (بعد التطبيع)
const STOP_WORDS = new Set([
  // «على» بعد التطبيع تصير «علي» — بدونها أي جملة فيها «على» تطابق «مساعدة على الطريق»
  'في', 'من', 'على', 'علي', 'عن', 'قولي', 'قلي', 'الي', 'او', 'و', 'مع', 'عند', 'عندي', 'انا', 'ابي', 'ابغي', 'ابغا', 'احتاج', 'محتاج',
  'عايز', 'عاوز', 'اريد', 'بدي', 'حد', 'احد', 'شخص', 'يجي', 'ييجي', 'اليوم', 'النهارده', 'بكره', 'لو', 'سمحت',
  'ممكن', 'مش', 'ما', 'لا', 'هل', 'كيف', 'ايش', 'وش', 'شركه', 'شركات', 'خدمه', 'خدمات', 'افضل', 'قريب', 'رخيص',
  'the', 'a', 'an', 'in', 'for', 'of', 'and', 'or', 'to', 'near', 'me', 'my', 'i', 'need', 'service', 'services', 'company',
]);

/** تجذير خفيف: إزالة "ال" وبعض اللواحق الشائعة حتى تتطابق المفرد والجمع تقريبًا */
export function lightStem(word) {
  let w = word;
  for (const p of ['وال', 'بال', 'فال', 'كال', 'لل', 'ال']) {
    if (w.startsWith(p) && w.length - p.length >= 3) {
      w = w.slice(p.length);
      break;
    }
  }
  for (const s of ['ات', 'ون', 'ين', 'يه', 'ه']) {
    if (w.endsWith(s) && w.length - s.length >= 3) {
      w = w.slice(0, -s.length);
      break;
    }
  }
  return w;
}

export function searchTokens(query, max = 6) {
  const words = normalizeArabic(query).split(' ').filter(Boolean);
  const out = [];
  for (const word of words) {
    if (STOP_WORDS.has(word)) continue;
    const stem = lightStem(word);
    if (stem.length < 2 || out.includes(stem)) continue;
    out.push(stem);
    if (out.length >= max) break;
  }
  return out;
}

export function buildSearchText(...parts) {
  return normalizeArabic(parts.flat().filter(Boolean).join(' '));
}

/** تهريب محارف LIKE الخاصة حتى لا يتحكم المستخدم بنمط البحث */
export function escapeLike(s) {
  return String(s).replace(/[\\%_]/g, (c) => '\\' + c);
}

/** تهريب النص داخل HTML/XML (البريد، وسوم الصفحات، خريطة الموقع، نصوص الصور) */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}
