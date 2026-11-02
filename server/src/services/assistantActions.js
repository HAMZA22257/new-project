/*
  أفعال المساعد اللي ينفذها بنفسه من المحادثة (بدل ما يقول "روح للإعدادات"):
  - العرض: يكبّر/يصغّر الخط، الوضع الليلي/النهاري، يحوّل اللغة — تنفذ على طول (سهل ترجعها).
  - الشركة: "أنا في إجازة لين الخميس" / "وقّف الطلبات" / "رجّعني أستقبل" — بزر تأكيد قبل التنفيذ.
  التنفيذ نفسه في المتصفح من نفس مسارات الموقع (PATCH /company) — هنا بس نفهم الطلب ونجهز التأكيد.
*/

const has = (words, list) => list.some((w) => words.includes(w));
const DAY_MS = 86_400_000;
const MAX_VACATION_DAYS = 180; // نفس حد صفحة الشركة
const riyadhToday = (now) => new Date(now + 3 * 3600_000);
const isoDay = (d) => d.toISOString().slice(0, 10);

const WEEKDAYS = [
  ['الاحد', 'احد', 'sunday'],
  ['الاثنين', 'اثنين', 'monday'],
  ['الثلاثاء', 'ثلاثاء', 'الثلاثا', 'ثلاثا', 'tuesday'],
  ['الاربعاء', 'اربعاء', 'الاربعا', 'اربعا', 'wednesday'],
  ['الخميس', 'خميس', 'thursday'],
  ['الجمعه', 'جمعه', 'friday'],
  ['السبت', 'سبت', 'saturday'],
];
const WORD_DAYS = { بكره: 1, بكرا: 1, باكر: 1, tomorrow: 1, يومين: 2, اسبوع: 7, week: 7, اسبوعين: 14, شهر: 30, month: 30 };
const NUMBER_WORDS = { ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, عشر: 10, عشره: 10 };

/** "لين الخميس" / "لين 5/11" / "3 أيام" / "أسبوع" ← آخر يوم إجازة (YYYY-MM-DD)، أو null لو ما ذكر وقت */
export function parseUntil(text, words, now = Date.now()) {
  const today = riyadhToday(now);
  const plus = (n) => isoDay(new Date(today.getTime() + n * DAY_MS));
  const raw = String(text).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  let out = null;
  const iso = raw.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  const dm = raw.match(/(?<!\d)(\d{1,2})\s*[/.-]\s*(\d{1,2})(?![\d/.-])/);
  const count = raw.match(/(\d{1,3})\s*(?:ايام|أيام|يوم|days?)/i);
  if (iso) out = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  else if (dm) {
    const [d, m] = [Number(dm[1]), Number(dm[2])];
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      let y = today.getUTCFullYear();
      const pad = (n) => String(n).padStart(2, '0');
      if (`${y}-${pad(m)}-${pad(d)}` < isoDay(today)) y += 1;
      out = `${y}-${pad(m)}-${pad(d)}`;
    }
  } else if (count) out = plus(Number(count[1]));
  else {
    const named = Object.entries(NUMBER_WORDS).find(([w]) => words.includes(w));
    const word = Object.entries(WORD_DAYS).find(([w]) => words.includes(w));
    const day = WEEKDAYS.findIndex((names) => has(words, names));
    if (named && has(words, ['ايام', 'days'])) out = plus(named[1]);
    else if (word) out = plus(word[1]);
    else if (day >= 0) out = plus(((day - today.getUTCDay() + 7) % 7) || 7);
  }
  if (!out || Number.isNaN(Date.parse(out))) return null;
  // ما نقبل تاريخ فات أو أبعد من حد الموقع
  if (out < isoDay(today) || out > plus(MAX_VACATION_DAYS)) return null;
  return out;
}

const FONT = ['الخط', 'خط', 'الكلام', 'النص', 'الحروف', 'الكتابه', 'font', 'text'];
const BIGGER = ['كبر', 'اكبر', 'كبرلي', 'كبره', 'وسع', 'bigger', 'larger', 'increase'];
const SMALLER = ['صغر', 'اصغر', 'صغرلي', 'صغره', 'smaller', 'decrease', 'reset'];
const MORE = ['اكثر', 'كمان', 'زياده', 'more'];
const MODE_WORDS = ['الوضع', 'وضع', 'الثيم', 'ثيم', 'مود', 'المود', 'الشاشه', 'mode', 'theme'];
const DARK = ['الليلي', 'ليلي', 'داكن', 'الداكن', 'المظلم', 'dark'];
const LIGHT = ['النهاري', 'نهاري', 'الفاتح', 'فاتح', 'light'];
const SWITCH = ['حول', 'حولي', 'غير', 'غيرلي', 'خلي', 'بدل', 'شغل', 'فعل', 'اللغه', 'لغه', 'switch', 'change', 'language'];
const ENGLISH = ['انجليزي', 'الانجليزي', 'للانجليزي', 'انقليزي', 'الانقليزي', 'للانقليزي', 'english'];
const ARABIC = ['عربي', 'العربي', 'للعربي', 'arabic'];

/** العرض: الخط/الوضع الليلي/اللغة — ينفذ على طول في المتصفح (act) */
export function displayAction(words, t) {
  if (has(words, FONT) && has(words, BIGGER)) {
    const size = has(words, MORE) ? 'xlarge' : 'large';
    return {
      text: t('تم ✅ كبّرت لك الخط. تبيه أكبر؟ قول «كبّر الخط أكثر» — وترجّعه بـ«صغّر الخط».', 'Done ✅ I made the text bigger. Want it even bigger? Say “make the text bigger more” — or “smaller text” to undo.'),
      act: { textSize: size },
    };
  }
  if (has(words, FONT) && has(words, SMALLER)) return { text: t('تم ✅ رجّعت الخط لحجمه العادي.', 'Done ✅ Text is back to normal size.'), act: { textSize: 'normal' } };
  const modeAsk = has(words, MODE_WORDS) || has(words, SWITCH);
  if (modeAsk && has(words, DARK)) return { text: t('تم ✅ شغّلت الوضع الليلي 🌙', 'Done ✅ Dark mode is on 🌙'), act: { theme: 'dark' } };
  if (modeAsk && has(words, LIGHT)) return { text: t('تم ✅ رجّعت الوضع النهاري ☀️', 'Done ✅ Light mode is on ☀️'), act: { theme: 'light' } };
  if (has(words, SWITCH) && has(words, ENGLISH)) return { text: 'Done ✅ The site is now in English.', act: { locale: 'en' } };
  if (has(words, SWITCH) && has(words, ARABIC)) return { text: 'تم ✅ رجّعت الموقع للعربي.', act: { locale: 'ar' } };
  return null;
}

const REQS = ['الطلبات', 'طلبات', 'استقبال', 'الاستقبال', 'requests', 'bookings'];
const VACATION = ['اجازه', 'الاجازه', 'مسافر', 'مسافرين', 'سفر', 'vacation', 'holiday', 'away'];
const PAUSE = ['وقف', 'اوقف', 'وقفلي', 'سكر', 'اقفل', 'طفي', 'pause', 'stop'];
const RESUME = ['رجع', 'رجعني', 'ارجع', 'رجعلي', 'شغل', 'افتح', 'فعل', 'resume', 'reopen'];
const BACK = ['رجعت', 'خلصت', 'انتهت', 'back'];

/** صاحب الشركة: إجازة / إيقاف / رجوع لاستقبال الطلبات — يرجع رد فيه زر تأكيد (confirm) */
export function availabilityAction({ words, text, t, company, now = Date.now() }) {
  const resume = (has(words, RESUME) && has(words, REQS)) || (has(words, BACK) && has(words, ['اجازتي', 'الاجازه', 'اجازه', 'السفر', 'vacation']));
  const vacation = has(words, VACATION) && !resume;
  const pause = has(words, PAUSE) && has(words, REQS);
  if (resume) {
    const off = !company.accepts_requests || (company.vacation_until && isoDay(new Date(company.vacation_until)) >= isoDay(riyadhToday(now)));
    if (!off) return { text: t('أنت تستقبل طلبات الحين ✅ ما فيه شي أغيّره.', 'You’re already taking requests ✅ Nothing to change.') };
    return {
      text: t('أرجّعك تستقبل طلبات جديدة وتظهر للعملاء على طول؟', 'Turn new requests back on and show you to customers right away?'),
      confirm: { kind: 'resume', label: t('✅ أيوه رجّعني', '✅ Yes, turn it on'), doneText: t('رجعت تستقبل طلبات 🎉', 'You’re taking requests again 🎉') },
    };
  }
  if (!vacation && !pause) return null;
  const until = parseUntil(text, words, now);
  if (until) {
    return {
      text: t(
        `أوقف استقبال الطلبات الجديدة لين **${until}**؟ ما تطلع للعملاء كمتاح، وترجع بعده لحالك. الطلبات اللي قبلتها تبقى زي ما هي.`,
        `Stop new requests until **${until}**? You won’t show as available, and you’re back automatically after it. Accepted jobs stay as they are.`
      ),
      confirm: { kind: 'vacation', until, label: t('✅ أيوه أوقفها', '✅ Yes, pause'), doneText: t(`تم — إجازتك لين ${until} 🌴`, `Done — on leave until ${until} 🌴`) },
    };
  }
  const chips = [
    { label: t('لين بكرة', 'Until tomorrow'), send: t('إجازة لين بكرة', 'vacation until tomorrow') },
    { label: t('3 أيام', '3 days'), send: t('إجازة 3 أيام', 'vacation 3 days') },
    { label: t('أسبوع', 'A week'), send: t('إجازة أسبوع', 'vacation a week') },
  ];
  if (pause && !vacation) {
    return {
      text: t('أوقف استقبال الطلبات الجديدة لين ترجّعها أنت؟ أو اختر مدة 👇', 'Stop new requests until you turn them back on? Or pick a period 👇'),
      confirm: { kind: 'pause', label: t('✅ أوقفها لين أرجّعها', '✅ Pause until I resume'), doneText: t('وقّفت الطلبات الجديدة — قول «رجّعني أستقبل طلبات» لما تبي.', 'New requests are paused — say “resume requests” when ready.') },
      chips,
    };
  }
  return { text: t('تمام 🌴 لين متى؟ اكتب اليوم (مثل «لين الخميس» أو «لين 5/11») أو اختر 👇', 'Sure 🌴 Until when? Type the day (e.g. “until Thursday”) or pick 👇'), chips };
}
