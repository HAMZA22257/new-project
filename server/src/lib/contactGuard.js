// حماية التواصل داخل فزعة ماركت: كشف محاولات تبادل وسائل التواصل المباشر قبل اكتمال الصفقة
// (أرقام جوال وهاتف، بريد إلكتروني، روابط ومواقع، حسابات تواصل اجتماعي، أرقام حسابات بنكية).
// يعمل في الخادم على كل رسالة وكل نص يظهر للطرف الآخر — الواجهة لا تُعتمد للحماية أبدًا.

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
const HIDDEN = /[­​-‏‪-‮⁠-⁩﻿]/g;

// الأرقام المكتوبة بالحروف (عربي/إنجليزي) — تُستخدم أحيانًا للتحايل: "صفر خمسة خمسة ..."
const DIGIT_WORDS = new Map(
  Object.entries({
    صفر: 0, زيرو: 0, واحد: 1, وحده: 1, اثنين: 2, اثنان: 2, اتنين: 2, ثنين: 2, ثلاثه: 3, ثلاث: 3, تلاته: 3, اربعه: 4, اربع: 4,
    خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, سبع: 7, ثمانيه: 8, ثمان: 8, تمانيه: 8, تسعه: 9, تسع: 9,
    ثنتين: 2, ثنتان: 2, ون: 1, تو: 2, ثري: 3, تري: 3, فور: 4, فايف: 5, سكس: 6, سيكس: 6, سفن: 7, سيفن: 7, ايت: 8, ناين: 9,
    zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  })
);

// قنوات تواصل خارجية (بدون كلمات عامة قد تظهر في وصف المواد مثل "رقمي" = digital أو signal)
const CHANNELS =
  /(واتس|واتساب|وتساب|واتسب|whats\s*app|whatsapp|\bwa\.me\b|تلي?جرام|تيليجرام|telegram|\bt\.me\b|سناب|snap\s*chat|snapchat|انستا|انستغرام|انستقرام|instagram|\binsta\b|تويتر|twitter|فيسبوك|فيس بوك|facebook|تيك\s*توك|tiktok|سيجنال|ايمو|\bimo\b|لينكد\s*ان|linkedin|ايميلي|ايميل|إيميل|الايميل|بريدي|\be-?mail\b|جوالي|رقم جوالي|رقم تلفوني|رقم الجوال|اتصل بي|اتصل علي|كلمني|دق علي|call me|text me|dm me|تلقرام|تليقرام|ديسكورد|discord|skype|سكايب|botim|بوتيم|w(?:h)?[a4]ts[a4]p+|watsap|رقمك|رقم\s*(?:جوالك|تلفونك|هاتفك|واتسك)|(?:your|ur|my)\s+(?:number|phone|mobile|cell)|راسلني|(?:عال|ع ال|بال)خاص|(?:على|علي|في)\s+الخاص)/i;

const EMAIL = /[a-z0-9._%+-]+\s*(?:@|＠|\(at\)|\[at\]|\sat\s|\sآت\s)\s*[a-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\sdot\s|\sدوت\s)\s*[a-z0-9-]+)*\s*(?:\.|\(dot\)|\[dot\]|\sdot\s|\sدوت\s)\s*[a-z]{2,10}\b/i;
const EMAIL_PROVIDERS = /\b(gmail|hotmail|yahoo|icloud|protonmail)\b|\b(outlook|live)\s*(\.|dot|دوت)\s*(com|sa|net)\b/i;
const URL = /(https?:\/\/|www\s*\.|\b[a-z0-9][a-z0-9-]{1,62}\s*(\.|\(dot\)|\sdot\s)\s*(com|net|org|sa|me|io|co|info|biz|store|shop|online|app|link|ly|gl|xyz)\b)/i;
// نطاقات إضافية ونطاق بحرف واحد (x.com): لازم النقطة لاصقة — "the form. Click pay" مو رابط
const URL_TIGHT = /\b(?:[a-z0-9-]*[a-z][a-z0-9-]*\.(?:ae|eg|kw|qa|bh|om|site|page|dev|ee|tv|cc|pro|live|click|top|vip|tech|web)|[a-z]\.(?:com|net|org|sa|me|io|co))\b(?!\.)/i;
const HANDLE = /(?:^|[^a-z0-9])@[a-z][a-z0-9_.]{2,29}/i;
const IBAN = /\bSA\s*\d{2}(?:\s*[0-9A-Z]){18,22}\b/i;

// محددات الإيموجي: "5️⃣" = الرقم 5 + علامتين مخفيتين — نشيلها عشان يرجع رقم عادي
const KEYCAP = /[︎️⃣]/g;

function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(HIDDEN, '')
    .replace(KEYCAP, '')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[❶-➓]/g, (c) => String((((c.charCodeAt(0) - 0x2776) % 10) + 1) % 10))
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

// العشرات والمئات بالحروف: الناس تنطق الرقم "خمسة وخمسين، مية وثلاثة وعشرين…" — تنحسب كلمات رقمية
const TENS_WORDS = new Set(
  'عشره عشر عشرين ثلاثين تلاتين اربعين خمسين ستين سبعين ثمانين تمانين تسعين ميه مئه مايه ميتين ميتين ثلاثميه اربعميه خمسميه ستميه سبعميه ثمانميه تسعميه ten twenty thirty forty fifty sixty seventy eighty ninety hundred'.split(' ')
);
// كلمات وصل بين أجزاء الرقم ("0551234 ثم 567") — ما تقطع السلسلة
const FILLERS = new Set('ثم بعدين وبعدين بعدها وبعدها بعده وبعده then dash شرطه داش فاصله مسافه'.split(' '));
// رقم طويل بعد هذي الكلمات = رقم موديل/فاتورة/سجل، مو وسيلة تواصل (لو طلع جوال سعودي بالضبط ينحجب برضو)
const LABELS = /^(?:ال)?(?:موديل|سيريال|شحنه|فاتوره|سجل|تجاري|ضريبي|تتبع|باركود|model|serial|sn|tracking|invoice|barcode|sku|vat|cr)$/;
const SEPARATORS = /[\s\-–—_.,،/\\|()[\]{}+*#:;"'`~]+/;

/** يحوّل تسلسل الأرقام (مع الفواصل والأرقام المكتوبة بالحروف) إلى سلاسل أرقام متصلة */
function digitRuns(text) {
  const tokens = text.replace(/(\d)(?=\p{L})|(\p{L})(?=\d)/gu, '$1$2 ').split(SEPARATORS).filter(Boolean);
  const runs = [];
  let current = '';
  let words = 0;
  let parts = 0;
  let longest = 0;
  let prev = '';
  let labelled = false;
  let nums = 0;
  const flush = () => {
    if (current) runs.push({ digits: current, words, parts, longest, labelled, nums });
    nums = 0;
    current = '';
    words = 0;
    parts = 0;
    longest = 0;
  };
  for (const raw of tokens) {
    if (/^\d+$/.test(raw)) {
      if (!current) labelled = LABELS.test(prev);
      nums += 1;
      current += raw;
      parts += 1;
      longest = Math.max(longest, raw.length);
      continue;
    }
    const value = digitWordValue(raw);
    if (value !== undefined) {
      current += String(value);
      words += 1;
      parts += 1;
      continue;
    }
    const key = arabicWordKey(raw).replace(/^و(?=.{3})/, '');
    if (TENS_WORDS.has(key) || TENS_WORDS.has(arabicWordKey(raw))) {
      current += '0';
      words += 2; // كلمة عشرات/مئات وسط سلسلة أرقام = نطق رقم جوال، مو كمية
      parts += 1;
      continue;
    }
    if (current && FILLERS.has(arabicWordKey(raw))) continue;
    flush();
    const k = arabicWordKey(raw);
    prev = /^(?:رقم|no|number)$/.test(k) && LABELS.test(prev) ? prev : k;
  }
  flush();
  return runs;
}

const PREFIXED_MOBILE = /^(?:00966|966|0)5\d{8}$/;

function looksLikePhone(d, { single, longest = 0, labelled = false }) {
  return (
    /^(?:00966|966|0)?5\d{8}$/.test(d) || // جوال سعودي
    /^(?:00966|966|0)1[1-7]\d{7}$/.test(d) || // هاتف أرضي
    (single && /^1[1-7]\d{7}$/.test(d)) || // أرضي بدون صفر: بس لو مكتوب متصل ("12345-6789" رمز بريدي)
    /^(?:920|800)\d{6,7}$/.test(d) || // الرقم الموحد / المجاني
    /^00\d{9,14}$/.test(d) || // دولي
    // رقم أجنبي مقسوم يبدأ بصفر ("010 1234 5678") — المقاسات ما تبدأ بصفر ولا فيها مجموعة 3 خانات كذا
    (!single && longest >= 3 && /^0\d{9,12}$/.test(d)) ||
    // سلسلة أرقام طويلة متصلة (حسابات، أرقام دولية) — المجموعات المفصولة (مثل مقاسات 12 14 16) لا تُحسب
    (single && d.length >= 10 && !labelled) ||
    // مجموعات طويلة مع بعض (آيبان بدون SA: "03 8000 0000 6080 1016 7519")
    (!single && longest >= 4 && d.length >= 18)
  );
}

/** الحرف o بدل الصفر والحرف l بدل الواحد وسط الأرقام ("o55123456o") */
const lookalikes = (text) => text.replace(/(?<=\d)o|o(?=\d)/g, '0').replace(/(?<=\d)[il](?=\d)/g, '1').replace(/(?<=\d)[szagb](?=\d)/g, (c) => ({ s: 5, z: 2, a: 4, g: 6, b: 8 })[c]);

/** كل أرقام النص بالترتيب (أرقام + أرقام بالحروف) كسلسلة وحدة — نتجاهل الكلام اللي بينها */
function digitStream(text) {
  return digitRuns(lookalikes(normalize(text)))
    .map((r) => r.digits)
    .join('');
}

/** أرقام محشورة بحروف أو إيموجي: "0a5b5c1…" أو "0😀5😀5…" أو "055x123x4567" */
function obfuscatedPhone(text) {
  const tight = text.replace(/\s+/g, '');
  for (const m of tight.matchAll(/\d(?:[^\d]{0,2}?\d){6,}/gu)) {
    const seps = m[0].replace(/\d/g, '');
    if (/^[-–—_.,،/\\|()[\]{}+*#:;"'`~]*$/.test(seps)) continue; // فواصل عادية: يغطيها digitRuns
    const groups = m[0].split(/\D+/u).filter(Boolean);
    const digits = groups.join('');
    if (groups.filter((g) => g.length === 1).length >= 7 && digits.length >= 8) return true;
    if (PREFIXED_MOBILE.test(digits)) return true;
  }
  return false;
}

/** حروف متفرقة تتجمع كلمة: "و ا ت س ا ب" أو "w.h.a.t.s.a.p.p" → نجمعها ونفحصها */
function joinSpelled(text) {
  const out = [];
  let acc = '';
  for (const tok of text.split(/[\s.\-_*،,/|]+/).filter(Boolean)) {
    if ([...tok].length === 1 && /\p{L}/u.test(tok)) {
      acc += tok;
      continue;
    }
    if ([...acc].length >= 3) out.push(acc);
    acc = '';
  }
  if ([...acc].length >= 3) out.push(acc);
  return out.join(' ');
}

// قنوات مكتوبة بتحايل (بعد توحيد الحروف وشيل التكرار): طرق توصل للشخص برا فزعة بدون رقم
const FIND_ME =
  /(?:قوقل|جوجل|google)\s*(?:ماب|مابس|maps?)|خرا[يئ]ط\s*(?:قوقل|جوجل)|(?:ابحث|دور|دورني|سيرش|search)\s+(?:عني|عن اسمي|عن اسم|باسم|باسمي|for me|my name)|اكتب\s+اسم(?:ي|\s+(?:المحل|الشركه|المؤسسه))|نتواصل\s+(?:برا|بره|خارج)|رقمي\s+(?:هو|نفس|:)|رن\s+علي|(?:^|\s)(?:وتس|وتس اب|تيلي|الفيس|snap|ig|fb|qr)(?=[\s:]|$)|(?:جيميل|جي ميل|g\s*-?\s*mail|gmai1|ياهو|هوتميل|اوتلوك|\boutlook\b)|\[\s*[@.]\s*\]|(?:^|\s)(?:يوزري|اليوزر|يوزر|يوزرنيم|username|user\s*name|ضيفني|ضفني|اضفني|ضيفيني|تابعني|فولو|add me|follow me)(?:\s|$)|(?:d[o0]t|دوت|نقطه)\s*(?:c[o0]m|net|org|sa|كوم|نت)(?![a-z؀-ۿ])|[a-z][a-z0-9-]{1,62}\s+(?:دوت\s+)?كوم(?:\s|$)/i;
const BANK_WORDS =
  /(?:رقم\s+(?:ال)?حساب|حسابي|الحساب\s+البنكي|ايبان|الايبان|iban|account\s*(?:no|number|#)|الراجحي|الاهلي|الانماء|بنك\s+(?:الرياض|البلاد|الجزيره)|ساب|stc\s*pay|urpay|بنك|bank)/i;
// آيبان أي دولة قريبة (مو السعودية بس)
const IBAN_ANY = /\b(?:sa|ae|eg|kw|bh|qa|om|jo|tr|gb|pk|in|lb|iq|ye|sd|ma|tn|dz)\s*\d{2}(?:\s*[0-9a-z]){11,30}\b/i;

/**
 * يعيد { found, kinds } — kinds: phone | email | url | handle | external_channel | bank_account
 * الأرقام العادية (كميات، أسعار، مقاسات مثل 12mm أو 2,500 كجم) لا تُعتبر وسائل تواصل.
 */
export function detectContactInfo(input) {
  const text = normalize(input);
  const kinds = new Set();
  // صيغة موحّدة للكلمات: همزات/تاء مربوطة + بدون تشكيل وتطويل + الحرف المكرر 3 مرات يصير واحد ("واااتس")
  const plain = arabicWordKey(text).replace(/[ًٌٍَُِّْـ]/g, '').replace(/(\p{L})\1{2,}/gu, '$1');
  const spelled = joinSpelled(plain);
  const tight = text.replace(/(?<=^|\s)(\S)\s+(?=\S(?:\s|$))/g, '$1');
  const iban = text.match(IBAN_ANY);
  if (IBAN.test(text) || (iban && iban[0].replace(/\D/g, '').length >= 12)) kinds.add('bank_account');
  if (EMAIL.test(text) || EMAIL_PROVIDERS.test(text) || EMAIL.test(tight)) kinds.add('email');
  if (URL.test(text) || URL.test(tight) || URL_TIGHT.test(text)) kinds.add('url');
  if (HANDLE.test(text)) kinds.add('handle');
  if (CHANNELS.test(text) || CHANNELS.test(plain) || (spelled && CHANNELS.test(spelled)) || FIND_ME.test(plain)) kinds.add('external_channel');
  const digitsText = lookalikes(text);
  const runs = digitRuns(digitsText);
  for (const run of runs) {
    // الأرقام المكتوبة بالكلمات: 7 كلمات رقمية متتالية أو أكثر تكفي للشك
    // خليط أرقام وكلمات رقمية ("055 مية وعشرين 4567") = نطق رقم، مو كمية
    const mixed = run.nums >= 2 && run.words >= 2 && run.digits.length >= 8;
    if (looksLikePhone(run.digits, { single: run.parts === 1, longest: run.longest, labelled: run.labelled }) || (run.words >= 7 && run.digits.length >= 8) || mixed) {
      kinds.add(run.digits.length >= 15 ? 'bank_account' : 'phone');
    }
  }
  // "+20 10 1234 5678": علامة + قدام 8 أرقام أو أكثر = رقم دولي
  if (/\+\s*\d(?:[\s\-.()]{0,2}\d){7,14}/.test(digitsText)) kinds.add('phone');
  // كل أرقام الرسالة مع بعض = رقم جوال بالضبط ("0551 تفاح 234567")
  if (PREFIXED_MOBILE.test(runs.map((r) => r.digits).join(''))) kinds.add('phone');
  if (obfuscatedPhone(text) || obfuscatedPhone(digitsText)) kinds.add('phone');
  // ذكر حساب/بنك مع 8 أرقام أو أكثر في نفس النص = رقم حساب
  if (BANK_WORDS.test(plain) && runs.some((r) => r.digits.length >= 8)) kinds.add('bank_account');
  return { found: kinds.size > 0, kinds: [...kinds] };
}

/**
 * رقم مقسوم على كذا رسالة: previous = آخر رسايل نفس المرسل (الأقدم أولًا)، current = الرسالة الجديدة.
 * نجمع أرقام الرسايل من أي نقطة بداية لين الرسالة الحالية — لو طلعت رقم جوال بالضبط (أو سلسلة طويلة من رسايل كلها أرقام) = تحايل.
 * الرسايل اللي ما فيها أرقام ("كمل"، "ثم") ما تقطع السلسلة.
 */
export function detectSplitContact(previous, current) {
  const now = digitStream(current);
  if (!now) return { found: false, kinds: [] };
  const onlyDigits = (t) => !/\p{L}/u.test(normalize(t).replace(/\p{L}+/gu, (w) => (digitWordValue(w) !== undefined || FILLERS.has(arabicWordKey(w)) ? '' : w)));
  let acc = now;
  let pure = onlyDigits(current);
  for (const body of [...previous].reverse()) {
    const d = digitStream(body);
    if (!d) continue;
    acc = d + acc;
    pure = pure && onlyDigits(body);
    if (PREFIXED_MOBILE.test(acc) || /^00\d{9,14}$/.test(acc) || (pure && (/^5\d{8}$/.test(acc) || acc.length >= 15))) {
      return { found: true, kinds: [acc.length >= 15 ? 'bank_account' : 'phone'] };
    }
  }
  return { found: false, kinds: [] };
}

// ——— كشف رسائل النصب (تعمل حتى لو الذكاء الاصطناعي مو متاح) ———
// credentials: طلب أو إرسال كود تحقق / بيانات بطاقة / كلمة مرور / موافقة نفاذ — ما له أي سبب مشروع في المحادثة → تنحجب.
// pay_outside: دفع أو تحويل برا فزعة (عربون بتحويل، STC Pay، بطاقات شحن…) → تنبيه للطرفين، بدون حجب (ممكن يكون كلام عادي).
const ASK = '(?:ارسل|ارسلي|ابعت|ابعث|عطني|اعطني|عطيني|ابغي|ابي|ابا|ابيك|حط|اكتب|قول|قل|وش|ايش|كم|شنو|زودني|send|give|tell)';
// «كود/رمز» وحدها ما تكفي (رمز الوصول، كود الخصم، كود العطل، كود التتبع كلها عادية) — لازم وصف يدل على كود سري
const SECRET = '(?:otp|cvv|cvc|الرقم السري|رقمك السري|كلمه المرور|كلمه السر|الباسورد|باسورد|password|رقم البطاقه|رقم بطاقتك|بيانات البطاقه|بيانات بطاقتك|تاريخ الانتهاء|(?:ال)?(?:كود|رمز)\\s+(?:ال)?(?:تحقق|تفعيل|تاكيد|البنك|السري))';
const CREDENTIALS = [
  new RegExp(String.raw`(?:^|\s)${ASK}\s+(?:لي\s+|me\s+)?(?:\S+\s+){0,3}${SECRET}`, 'i'),
  /\b(?:otp|cvv|cvc)\b/i,
  /(?:^|\s)(?:ال)?(?:كود|رمز)\s+(?:(?:ال)?(?:تحقق|تفعيل|تاكيد)\s+)?(?:اللي|الي)\s+(?:وصلك|جاك|يوصلك|بيوصلك|راح يوصلك|وصل لك|بيجيك)/,
  /(?:وافق|اقبل|اضغط|افتح)\s+(?:علي\s+)?(?:طلب\s+)?(?:في\s+)?نفاذ|نفاذ\s+(?:الوطني\s+)?(?:وافق|اقبل|اضغط)|رقم\s+نفاذ/,
];
const PAY_OUTSIDE = [
  /(?:حول|حولي|تحويل|ارسل|ادفع)\s+(?:لي\s+)?(?:\S+\s+){0,3}(?:علي|ل)\s*(?:حسابي|حساب|الحساب|رقم الحساب|الايبان|ايبان|stc|اس تي سي|urpay|يور ?باي)/i,
  /\b(?:stc\s*pay|urpay|western\s*union|ويسترن)\b|اس تي سي باي|يور ?باي/i,
  /(?:عربون|دفعه مقدمه|مقدم|نص المبلغ)\s+(?:\S+\s+){0,3}(?:تحويل|حول|حساب|برا|خارج|كاش)/,
  /(?:برا|بره|خارج|بدون)\s+(?:التطبيق|المنصه|الموقع|فزعه)/,
  /(?:الغ|الغي|كنسل|cancel)\s+(?:ال)?(?:طلب|اوردر|order|the order)\s+(?:و|and\s)/i,
  /(?:حول|حولي|ارسل|ابعت)\s+لي\s+(?:ال)?(?:عربون|مبلغ|فلوس)/,
  /pay\s+me\s+direct|(?:to|on|into)\s+my\s+(?:bank\s+)?account/i,
  /(?:دفعت|تدفع|ادفع|ندفع|الدفع|نكمل|نتفق|نتفاهم|نخلص)\s+(?:لي\s+)?(?:برا|بره|خارج)(?:\s|$)/,
  /(?:بطاقه|بطاقات|كرت)\s+(?:شحن|سوا|ايتونز|itunes|قوقل بلاي|google play|ستيم|steam)|gift\s*card/i,
];

/** يعيد { found, kinds } — kinds: credentials | pay_outside */
export function detectScam(input) {
  const text = arabicWordKey(normalize(input)).replace(/[ًٌٍَُِّْـ]/g, '');
  const kinds = [];
  if (CREDENTIALS.some((re) => re.test(text))) kinds.push('credentials');
  if (PAY_OUTSIDE.some((re) => re.test(text))) kinds.push('pay_outside');
  return { found: kinds.length > 0, kinds };
}
