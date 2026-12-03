// اختبار الألف سؤال (node scripts/assistant-eval.mjs --1000): خدمات بلهجات ومدن، مشاكل، أسئلة عن المنصة، إنجليزي، وأسئلة برا فزعة
// الأسئلة تتولّد من قوالب × كلمات (نفس الترتيب كل مرة) عشان نقدر نقارن النتيجة بين جولة وجولة
const OFF_OK = /ما أعرف|ما اعرف|ما أقدر|ما اقدر|مو مجالي|ما عرفت أجاوب|برا الموقع|don.t know|can.t|outside/i;

const CITIES = [['الرياض', 'riyadh'], ['جدة', 'jeddah'], ['الدمام', 'dammam'], ['مكة', 'makkah'], ['المدينة', 'madinah'], ['الخبر', 'khobar'], ['الطائف', 'taif'], ['ابها', 'abha'], ['تبوك', 'tabuk'], ['بريدة', 'buraidah']];

// ——— 1) طلب خدمة: كلمة الخدمة × قوالب لهجات (400) ———
const NOUNS = [
  ['ac', 'فني مكيفات'], ['ac', 'تنظيف مكيفات'], ['ac', 'صيانة تكييف'], ['plumbing', 'سباك'], ['plumbing', 'فني سباكة'], ['electricity', 'كهربائي'], ['electricity', 'فني كهرباء'],
  ['cleaning', 'تنظيف منزل'], ['cleaning', 'عاملة تنظيف'], ['pest-control', 'مكافحة حشرات'], ['pest-control', 'رش مبيد'], ['appliances', 'تصليح غسالة'], ['appliances', 'فني ثلاجات'],
  ['carpentry', 'نجار'], ['painting', 'دهان'], ['painting', 'صباغ'], ['moving', 'نقل عفش'], ['moving', 'نقل اثاث'], ['satellite', 'فني دش'], ['cctv', 'تركيب كاميرات مراقبة'],
  ['networks', 'فني شبكات'], ['mobile-repair', 'تصليح جوال'], ['computer-repair', 'تصليح لابتوب'], ['gardening', 'منسق حدائق'], ['pools', 'صيانة مسبح'], ['insulation', 'عزل اسطح'],
  ['car-wash', 'غسيل سيارات'], ['car-maintenance', 'صيانة سيارة'], [['roadside', 'towing'], 'سطحة'], ['car-tint', 'تظليل سيارة'], ['tutoring', 'مدرس خصوصي'], ['photography', 'مصور'],
  ['catering', 'بوفيه حفلات'], ['legal', 'محامي'], ['translation', 'مترجم'], ['locksmith', 'فتح اقفال'], ['sofa-carpet', 'تنظيف كنب'], ['sofa-carpet', 'غسيل سجاد'], ['tank-cleaning', 'تنظيف خزانات'],
  ['water-tanker', 'وايت ماء'], ['septic', 'شفط بيارات'], ['elevators', 'صيانة مصاعد'], ['home-nursing', 'ممرضة منزلية'], ['beauty', 'كوافيرة'], ['barber', 'حلاق'], ['tires', 'تغيير كفرات'],
  ['car-ac', 'فني مكيف سيارة'], ['body-paint', 'سمكري'], ['web-design', 'تصميم موقع'], ['programming', 'مبرمج'], ['graphic-design', 'مصمم شعار'], ['events', 'تنظيم حفلات'], ['accounting', 'محاسب'],
  ['gas', 'تمديد غاز'], ['water-filters', 'فلتر ماء'], ['smart-home', 'بيت ذكي'], ['aluminum-glass', 'نوافذ المنيوم'], ['metalwork', 'حداد'], ['marble-polishing', 'جلي رخام'], ['upholstery', 'تنجيد كنب'],
  ['courier', 'مندوب توصيل'], ['government-services', 'معقب'], ['marketing', 'تسويق الكتروني'], ['printing', 'طباعة كروت'], ['fire-safety', 'طفايات حريق'], ['garage-doors', 'باب كراج'],
  ['shades', 'مظلات سيارات'], ['contracting', 'مقاول'], ['interior-design', 'مصمم ديكور'], ['engineering', 'مهندس مدني'], ['physiotherapy', 'علاج طبيعي'], ['laundry', 'مغسلة ملابس'],
  ['tailoring', 'خياط'], ['pet-care', 'رعاية حيوانات اليفة'], ['solar', 'طاقة شمسية'], ['generators', 'صيانة مولدات'], ['console-repair', 'تصليح بلايستيشن'],
];
const SVC_T = [
  (n) => `ابي ${n}`, (n) => `ابغى ${n} ضروري`, (n) => `عايز ${n}`, (n, c) => `ابي ${n} في ${c[0]}`, (n) => `بدي ${n} لو سمحت`,
  (n, c) => `محتاج ${n} ب${c[0]}`, (n) => `ودي احجز ${n}`, (n) => `اريد ${n} بسعر زين`, (n) => `لو سمحت ابي ${n}`,
];
const services = [];
for (let i = 0; i < 400; i++) {
  const [service, noun] = NOUNS[i % NOUNS.length];
  const tIdx = (Math.floor(i / NOUNS.length) + i) % SVC_T.length;
  const city = CITIES[i % CITIES.length];
  const withCity = tIdx === 3 || tIdx === 5;
  services.push({ q: SVC_T[tIdx](noun, city), service, ...(withCity ? { city: city[1] } : {}) });
}

// ——— 2) يوصف المشكلة بكلامه (140) ———
const PROBLEMS = [
  ['ac', 'المكيف ما يبرد'], ['ac', 'المكيف يطلع ريحة'], ['ac', 'المكيف يقطر ماء جوا الغرفة'], ['ac', 'المكيف صوته مزعج'],
  ['plumbing', 'الحنفية تخر'], ['plumbing', 'المغسلة مسدودة'], [['plumbing', 'insulation'], 'فيه تسريب ماء من السقف'], ['plumbing', 'السيفون ما يوقف'], ['plumbing', 'البانيو مسدود'],
  ['electricity', 'الكهربا قاطعة عن غرفة'], ['electricity', 'الفيش ما يشتغل'], ['electricity', 'اللمبة تحترق كل يوم'], ['electricity', 'القاطع ينزل كل شوي'],
  ['appliances', 'الثلاجة ما تبرد'], ['appliances', 'الغسالة تهز وايد'], [['appliances', 'gas'], 'الفرن ما يولع'], ['appliances', 'النشافة ما تسخن'],
  ['pest-control', 'شفت صرصور في المطبخ'], ['pest-control', 'فيه نمل في الغرف'], ['pest-control', 'عندي فيران في البيت'], ['pest-control', 'فيه بق في الكنب'],
  ['mobile-repair', 'شاشة جوالي مكسورة'], ['mobile-repair', 'جوالي ما يشحن'], ['computer-repair', 'اللابتوب ما يشتغل'], ['computer-repair', 'الكمبيوتر يعلق'],
  [['roadside', 'car-electric', 'car-maintenance', 'mobile-mechanic', 'towing'], 'السيارة ما تشتغل الصبح'], [['roadside', 'car-electric'], 'بطارية السيارة خلصت'], [['tires', 'roadside'], 'الكفر بنشر'],
  ['car-ac', 'مكيف السيارة حار'], ['car-maintenance', 'السيارة تحتاج غيار زيت'], ['auto-glass', 'زجاج السيارة انكسر'], ['body-paint', 'صدمت السيارة وتحتاج سمكرة'],
  ['locksmith', 'نسيت المفتاح داخل البيت'], ['locksmith', 'الباب مقفل وما ينفتح'], ['water-tanker', 'ما عندنا ماء ابي وايت'], ['tank-cleaning', 'خزان الماء وسخ'], ['septic', 'البيارة طفحت'],
  ['moving', 'بنتقل لبيت جديد وابي احد ينقل الاغراض'], ['satellite', 'الدش ما يجيب قنوات'], ['networks', 'الانترنت يقطع في الغرف البعيدة'], ['cleaning', 'البيت وسخ بعد الحفلة ابي تنظيف'],
  ['sofa-carpet', 'الكنب فيه بقع قهوة'], ['pools', 'المسبح ماءه عكر'], ['gardening', 'العشب طويل في الحديقة'], ['elevators', 'المصعد عالق بين الادوار'],
  [['painting', 'building-maintenance', 'finishing'], 'الجدار فيه تشققات ويبي دهان'], [['carpentry', 'locksmith'], 'باب الغرفة مكسور'], ['carpentry', 'الدولاب بابه طايح'],
  ['tutoring', 'ولدي ضعيف في الرياضيات'], ['home-nursing', 'جدتي تحتاج رعاية في البيت'], ['pet-care', 'قطتي مريضة'], ['insulation', 'السطح يدخل منه مطر'], ['gas', 'ابي اركب غاز للمطبخ'],
  ['cctv', 'ابي اشوف بيتي من الجوال بكاميرات'], [['plumbing', 'appliances'], 'السخان ما يسخن'], [['appliances', 'electricity'], 'الشفاط ما يسحب'], [['electricity', 'appliances'], 'المروحة ما تدور'],
  ['garage-doors', 'باب الكراج عالق'], [['installation', 'carpentry'], 'الستارة طاحت'], [['plumbing', 'septic'], 'الحمام ريحته مجاري'], ['computer-repair', 'اللابتوب طاح عليه ماء'],
  ['console-repair', 'البلايستيشن يطفي'], ['satellite', 'الرسيفر يعلق'], ['ac', 'التكييف يفصل لحاله'], ['plumbing', 'ضغط الماء ضعيف في الدش'], ['appliances', 'غسالة الصحون تسرب'],
  ['electricity', 'فيه ريحة احتراق من الفيش'], ['pest-control', 'الوزغ مالي الحوش'], ['car-wash', 'السيارة مغبرة ابي احد يغسلها'], ['locksmith', 'قفل الشنطة علق'],
];
const problems = PROBLEMS.flatMap(([service, p]) => [{ q: p, service }, { q: `${p} ابي احد يجي يشوفه`, service }]);
// خطر: لازم تعليمات السلامة، مو حجز وبس
for (const p of problems) if (/احتراق/.test(p.q)) { delete p.service; p.has = /افصل|القاطع|لا تلمس|ابعد|998/; }

// ——— 3) أسئلة عن المنصة (120) ———
const PLATFORM = [
  [['how_request'], 'كيف اطلب خدمة من الموقع'], [['how_request'], 'وش خطوات الطلب'], [['quotes'], 'كيف اخذ عروض اسعار'], [['quotes', 'fair_price', 'price'], 'ابي اقارن بين اسعار الشركات'],
  [['open_job'], 'ابي انشر طلبي للشركات كلها'], [['cancel', 'my_requests'], 'كيف الغي الطلب'], [['cancel', 'my_requests'], 'ابي الغي حجزي'], [['reschedule', 'my_requests'], 'كيف اغير موعد الفني'],
  [['reschedule', 'my_requests'], 'ابي اأجل الزيارة'], [['refund', 'pay_issue'], 'كيف استرجع فلوسي'], [['refund', 'pay_issue'], 'متى ترجع الفلوس للبطاقة'], [['coupon'], 'وين احط كود الخصم'],
  [['coupon'], 'عندي كوبون كيف استخدمه'], [['tip'], 'اقدر اعطي الفني اكرامية'], [['invoice', 'vat'], 'كيف اطلع فاتورة'], [['invoice', 'vat'], 'ابي فاتورة ضريبية للطلب'],
  [['points'], 'وش فايدة النقاط'], [['points'], 'كيف اجمع نقاط'], [['referral'], 'كيف ادعو اصحابي'], [['referral'], 'وين رابط الدعوة حقي'], [['wallet', null], 'وين رصيد المحفظة'],
  [['plus'], 'وش هي فزعة بلس'], [['plus'], 'كم سعر اشتراك بلس'], [['warranty', 'appointment_guarantee'], 'هل في ضمان على الشغل'], [['warranty', 'appointment_guarantee', 'pay_issue'], 'الشغل خرب بعد اسبوع وش اسوي'],
  [['safety'], 'هل الشركات موثقة'], [['safety'], 'كيف اضمن ان الفني امين'], [['privacy'], 'هل رقمي يطلع للشركة'], [['privacy'], 'مين يشوف عنواني'], [['account_login', 'security'], 'نسيت كلمة السر'],
  [['account_login', 'security'], 'ما يجيني رمز التحقق'], [['delete'], 'كيف احذف حسابي نهائي'], [['language', null], 'كيف اغير اللغة للانجليزي'], [['notifications'], 'كيف اطفي الاشعارات'],
  [['app'], 'هل عندكم تطبيق للايفون'], [['support'], 'ابي اكلم الدعم الفني'], [['support'], 'كيف اتواصل مع خدمة العملاء'], [['arrival_code'], 'وش هو رمز الوصول'], [['female'], 'عندكم فنيات نساء'],
  [['reviews'], 'كيف اقيم الشركة بعد الشغل'], [['about', 'assistant_can'], 'وش هي فزعة'], [['about', 'assistant_can'], 'مين انتم وش تسوون'], [['assistant_can', 'about'], 'وش تقدر تساعدني فيه'],
  [['pay_via_fazaa', 'cash', 'pay_issue'], 'وش طرق الدفع عندكم'], [['pay_via_fazaa', 'cash', 'pay_issue'], 'اقدر ادفع كاش'], [['price', 'fair_price', 'quotes'], 'ليش الاسعار مختلفة بين الشركات'],
  [['gift'], 'كيف اهدي خدمة لشخص'], [['chat'], 'كيف اراسل الشركة'], [['now', 'instant'], 'ابي فني يجي الحين'], [['dont_wait', 'pay_issue', 'support', 'appointment_guarantee'], 'الفني تأخر وش اسوي'],
  [['same_tech'], 'ابي نفس الفني اللي جاني المرة الماضية'], [['someone_else'], 'ابي اطلب لابوي في مدينة ثانية'], [['video'], 'اقدر ارسل فيديو للمشكلة'], [['before_visit'], 'وش اجهز قبل ما يجي الفني'],
  [['negotiate'], 'اقدر افاوض على السعر'], [['follow'], 'كيف اتابع شركة'], [['deals', 'offers'], 'وش العروض الحالية'], [['security'], 'كيف افعل التحقق بخطوتين'], [['score'], 'وش معنى درجة فزعة'],
];
const DIALECT_SWAP = [[/^كيف /, 'ازاي '], [/^وش /, 'ايش '], [/^ابي /, 'عايز '], [/^هل /, 'لو سمحت هل '], [/^اقدر /, 'ممكن ']];
const variant = (q) => { for (const [re, to] of DIALECT_SWAP) if (re.test(q)) return q.replace(re, to); return `لو سمحت ${q}`; };
const platform = PLATFORM.flatMap(([topic, q]) => [{ q, topic }, { q: variant(q), topic }]);

// ——— 4) إنجليزي (60) ———
const EN = [
  ['plumbing', 'plumber'], ['electricity', 'electrician'], ['ac', 'AC technician'], ['cleaning', 'house cleaner'], ['pest-control', 'pest control'], ['appliances', 'fridge repair'],
  ['carpentry', 'carpenter'], ['painting', 'painter'], ['moving', 'movers'], ['locksmith', 'locksmith'], ['car-wash', 'car wash'], [['roadside', 'towing'], 'tow truck'],
  ['tutoring', 'math tutor'], ['photography', 'photographer'], ['legal', 'lawyer'], ['translation', 'translator'], ['gardening', 'gardener'], ['pools', 'pool cleaning'],
  ['mobile-repair', 'phone screen repair'], ['computer-repair', 'laptop repair'], ['cctv', 'security cameras'], ['tires', 'tire change'], ['web-design', 'website design'], ['barber', 'barber'],
  ['home-nursing', 'home nurse'], ['sofa-carpet', 'sofa cleaning'], ['water-tanker', 'water tanker'], ['elevators', 'elevator maintenance'], ['catering', 'catering'], ['insulation', 'roof insulation'],
];
const english = EN.flatMap(([service, n], i) => [{ q: `I need a ${n}`, service }, { q: `${n} in ${['Riyadh', 'Jeddah', 'Dammam'][i % 3]}`, service, city: ['riyadh', 'jeddah', 'dammam'][i % 3] }]);

// ——— 5) برا فزعة (الباقي لين 1000) ———
const off = (q) => ({ q, service: '', has: OFF_OK });
const FOOD = ['كبسة', 'مندي', 'بيتزا', 'كيكة', 'مكرونة', 'شاورما', 'برجر', 'سوشي', 'كنافة', 'مطبق', 'جريش', 'قرصان', 'لقيمات', 'سمبوسة', 'كرك', 'قهوة عربية', 'تشيز كيك', 'بان كيك', 'فلافل', 'ملوخية'];
const COUNTRIES = ['اليابان', 'فرنسا', 'البرازيل', 'كندا', 'استراليا', 'الهند', 'تركيا', 'المغرب', 'مصر', 'الصين', 'المانيا', 'ايطاليا', 'روسيا', 'الارجنتين', 'كوريا'];
const PEOPLE = ['ميسي', 'رونالدو', 'نيمار', 'محمد صلاح', 'اينشتاين', 'نيوتن', 'ايلون ماسك', 'بيل غيتس', 'شكسبير', 'المتنبي'];
const MATCHES = ['كاس العالم', 'الدوري الاسباني', 'دوري ابطال اوروبا', 'كاس اسيا', 'الدوري السعودي', 'مباراة الهلال والاتحاد', 'كاس الملك', 'الدوري الانجليزي'];
const SCIENCE = ['النسبية', 'الجاذبية', 'الفيزياء الكمية', 'التمثيل الضوئي', 'الذكاء الاصطناعي', 'الثقوب السوداء', 'الحمض النووي', 'نظرية فيثاغورس', 'الكيمياء العضوية', 'الاقتصاد'];
const SHOWS = ['مسلسل', 'فيلم', 'انمي', 'لعبة', 'رواية', 'اغنية', 'مسلسل كوري', 'فيلم رعب', 'لعبة بلايستيشن', 'كتاب'];
const MONEY = ['الذهب', 'الدولار', 'البيتكوين', 'اليورو', 'سهم ارامكو', 'الفضة', 'النفط'];
const ODD = [
  'عطني نكتة', 'احكي لي قصة', 'كيف اخس وزني', 'وش افضل دايت', 'كم ساعة لازم انام', 'وش معنى الحياة', 'كيف اذاكر صح', 'عطني فكرة مشروع', 'كيف ازيد متابعيني', 'وش اسوي اذا زهقان',
  'ترجم لي good morning', 'ترجم لي احبك للانجليزي', 'اكتب لي قصيدة عن امي', 'اكتب لي قصيدة عن الوطن', 'اكتب لي رسالة حب', 'اكتب لي مقال عن التلوث', 'حل لي معادلة', 'كم يساوي 25 ضرب 17',
  'وش الطقس بكرة', 'هل بتمطر اليوم', 'وش ابراج اليوم', 'مين رئيس امريكا', 'مين رئيس فرنسا', 'وش اخبار السياسة', 'متى رمضان', 'كم باقي على العيد', 'وش اطول نهر في العالم', 'وش اعلى جبل',
  'كم المسافة بين الارض والقمر', 'كيف اتعلم البرمجة', 'كيف اتعلم انجليزي', 'وش افضل جوال', 'هل الايفون احسن من سامسونج', 'وش افضل لابتوب للدراسة', 'وش اجمل مدينة في العالم', 'وين اسافر في الصيف',
  'تكلم عن تاريخ السعودية', 'وش رايك في الحب', 'هل انت انسان', 'تحبني', 'مين صنعك', 'وش لونك المفضل', 'كيف اكسب فلوس من النت', 'كيف استثمر فلوسي', 'هل اشتري ذهب الحين',
];
const EN_OFF = [
  ...['Japan', 'France', 'Brazil', 'Canada', 'Egypt'].map((c) => `what is the capital of ${c}`), ...['pizza', 'pancakes', 'bread', 'pasta', 'a cake'].map((f) => `how do I make ${f}`),
  'tell me a joke', 'write me a poem', 'who won the world cup', 'who is the president of america', 'what is the weather tomorrow', 'recommend a good movie', 'how to lose weight fast',
  'what is the meaning of life', 'who invented the internet', 'explain quantum physics', 'what is 25 times 17', 'best anime of all time', 'how do I learn python', 'is bitcoin a good investment', 'tell me a story about dragons',
];
const offPool = [
  ...FOOD.flatMap((f) => [`كيف اسوي ${f}`, `وصفة ${f}`, `طريقة عمل ${f}`]),
  ...COUNTRIES.flatMap((c) => [`وش عاصمة ${c}`, `كم عدد سكان ${c}`, `وش عملة ${c}`]),
  ...FOOD.map((f) => `كم سعرة حرارية في ${f}`),
  ...PEOPLE.map((p) => `وش قصة ${p}`),
  ...PEOPLE.flatMap((p) => [`مين هو ${p}`, `كم عمر ${p}`]),
  ...MATCHES.map((m) => `مين فاز في ${m}`),
  ...SCIENCE.flatMap((x) => [`اشرح لي ${x}`, `وش هي ${x}`]),
  ...SHOWS.flatMap((x) => [`وش افضل ${x}`, `رشح لي ${x}`]),
  ...MONEY.flatMap((x) => [`كم سعر ${x} اليوم`, `هل اشتري ${x}`]),
  ...ODD, ...EN_OFF,
];

const fixed = [...services, ...problems, ...platform, ...english];
// «مين صنعك» جوابها «فزعة…» صح — المهم ما يحجز خدمة
export const THOUSAND = [...fixed, ...offPool.slice(0, 1000 - fixed.length).map((q) => (q === 'مين صنعك' ? { q, service: '' } : off(q)))];
if (THOUSAND.length !== 1000) throw new Error(`الأسئلة ${THOUSAND.length} مو 1000 (برا فزعة المتاحة ${offPool.length})`);
export const PARTS = { services: services.length, problems: problems.length, platform: platform.length, english: english.length, offTopic: 1000 - fixed.length };
