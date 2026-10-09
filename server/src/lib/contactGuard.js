// حماية التواصل داخل صلّح Market: كشف محاولات تبادل وسائل التواصل المباشر قبل اكتمال الصفقة
// (أرقام جوال وهاتف، بريد إلكتروني، روابط ومواقع، حسابات تواصل اجتماعي، أرقام حسابات بنكية).
// يعمل في الخادم على كل رسالة وكل نص يظهر للطرف الآخر — الواجهة لا تُعتمد للحماية أبدًا.

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
const HIDDEN = /[­​-‏‪-‮⁠-⁩﻿]/g;

// الأرقام المكتوبة بالحروف (عربي/إنجليزي) — تُستخدم أحيانًا للتحايل: "صفر خمسة خمسة ..."
const DIGIT_WORDS = new Map(
  Object.entries({
    صفر: 0, زيرو: 0, واحد: 1, وحده: 1, اثنين: 2, اثنان: 2, اتنين: 2, ثنين: 2, ثلاثه: 3, ثلاث: 3, تلاته: 3, اربعه: 4, اربع: 4,
    خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, سبع: 7, ثمانيه: 8, ثمان: 8, تمانيه: 8, تسعه: 9, تسع: 9,
    zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  })
);

// قنوات تواصل خارجية (بدون كلمات عامة قد تظهر في وصف المواد مثل "رقمي" = digital أو signal)
const CHANNELS =
  /(واتس|واتساب|وتساب|واتسب|whats\s*app|whatsapp|\bwa\.me\b|تلي?جرام|تيليجرام|telegram|\bt\.me\b|سناب|snap\s*chat|snapchat|انستا|انستغرام|انستقرام|instagram|\binsta\b|تويتر|twitter|فيسبوك|فيس بوك|facebook|تيك\s*توك|tiktok|سيجنال|ايمو|\bimo\b|لينكد\s*ان|linkedin|ايميلي|ايميل|إيميل|الايميل|بريدي|\be-?mail\b|جوالي|رقم جوالي|رقم تلفوني|رقم الجوال|اتصل بي|اتصل علي|كلمني|دق علي|call me|text me|dm me)/i;

const EMAIL = /[a-z0-9._%+-]+\s*(?:@|＠|\(at\)|\[at\]|\sat\s|\sآت\s)\s*[a-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\sdot\s|\sدوت\s)\s*[a-z0-9-]+)*\s*(?:\.|\(dot\)|\[dot\]|\sdot\s|\sدوت\s)\s*[a-z]{2,10}\b/i;
const EMAIL_PROVIDERS = /\b(gmail|hotmail|yahoo|icloud|protonmail)\b|\b(outlook|live)\s*(\.|dot|دوت)\s*(com|sa|net)\b/i;
const URL = /(https?:\/\/|www\s*\.|\b[a-z0-9][a-z0-9-]{1,62}\s*(\.|\(dot\)|\sdot\s)\s*(com|net|org|sa|me|io|co|info|biz|store|shop|online|app|link|ly|gl|xyz)\b)/i;
const HANDLE = /(^|[\s(])@[a-z0-9_.]{3,30}\b/i;
const IBAN = /\bSA\s*\d{2}(?:\s*[0-9A-Z]){18,22}\b/i;

function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(HIDDEN, '')
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - (d >= '۰' ? 0x6f0 : 0x660)))
    .toLowerCase();
}

function arabicWordKey(w) {
  return w.replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
}

/** قيمة الكلمة الرقمية (مع واو العطف: "وخمسة") أو undefined */
function digitWordValue(raw) {
  const key = arabicWordKey(raw);
  if (DIGIT_WORDS.has(key)) return DIGIT_WORDS.get(key);
  if (key.startsWith('و') && DIGIT_WORDS.has(key.slice(1))) return DIGIT_WORDS.get(key.slice(1));
  return undefined;
}

/** يحوّل تسلسل الأرقام (مع الفواصل والأرقام المكتوبة بالحروف) إلى سلاسل أرقام متصلة */
function digitRuns(text) {
  const tokens = text.split(/[\s\-–—_.,،/\\|()[\]{}+*#:;"'`~]+/).filter(Boolean);
  const runs = [];
  let current = '';
  let words = 0;
  let parts = 0;
  const flush = () => {
    if (current) runs.push({ digits: current, words, parts });
    current = '';
    words = 0;
    parts = 0;
  };
  for (const raw of tokens) {
    if (/^\d+$/.test(raw)) {
      current += raw;
      parts += 1;
      continue;
    }
    const value = digitWordValue(raw);
    if (value !== undefined) {
      current += String(value);
      words += 1;
      parts += 1;
      continue;
    }
    flush();
  }
  flush();
  return runs;
}

function looksLikePhone(d, { single }) {
  return (
    /^(?:00966|966|0)?5\d{8}$/.test(d) || // جوال سعودي
    /^(?:00966|966|0)?1[1-7]\d{7}$/.test(d) || // هاتف أرضي
    /^(?:920|800)\d{6,7}$/.test(d) || // الرقم الموحد / المجاني
    /^00\d{9,14}$/.test(d) || // دولي
    // سلسلة أرقام طويلة متصلة (حسابات، أرقام دولية) — المجموعات المفصولة (مثل مقاسات 12 14 16) لا تُحسب
    (single && d.length >= 10)
  );
}

/**
 * يعيد { found, kinds } — kinds: phone | email | url | handle | external_channel | bank_account
 * الأرقام العادية (كميات، أسعار، مقاسات مثل 12mm أو 2,500 كجم) لا تُعتبر وسائل تواصل.
 */
export function detectContactInfo(input) {
  const text = normalize(input);
  const kinds = new Set();
  if (IBAN.test(text)) kinds.add('bank_account');
  if (EMAIL.test(text) || EMAIL_PROVIDERS.test(text)) kinds.add('email');
  if (URL.test(text)) kinds.add('url');
  if (HANDLE.test(text)) kinds.add('handle');
  if (CHANNELS.test(text)) kinds.add('external_channel');
  for (const run of digitRuns(text)) {
    // الأرقام المكتوبة بالكلمات: 7 كلمات رقمية متتالية أو أكثر تكفي للشك
    if (looksLikePhone(run.digits, { single: run.parts === 1 }) || (run.words >= 7 && run.digits.length >= 8)) {
      kinds.add(run.digits.length >= 15 ? 'bank_account' : 'phone');
    }
  }
  return { found: kinds.size > 0, kinds: [...kinds] };
}
