// مقالات "نصائح فزعة" الأولى — تُضاف مرة واحدة لكل قاعدة بيانات، ويستطيع المالك تعديلها أو حذفها من لوحة الإدارة.
// صيغة النص: فقرات يفصلها سطر فارغ، "## " لعنوان فرعي، "- " لعنصر في قائمة.

export const STARTER_ARTICLES = [
  {
    slug: 'ac-maintenance-before-summer',
    service: 'ac',
    title_ar: 'صيانة المكيف قبل الصيف: 6 خطوات توفر عليك الكهرباء',
    title_en: 'AC maintenance before summer: 6 steps that cut your bill',
    excerpt_ar: 'مكيف نظيف يبرّد أسرع ويستهلك كهرباء أقل. هذه أهم الخطوات قبل أن يشتد الحر.',
    excerpt_en: 'A clean AC cools faster and uses less power. The key steps before the heat peaks.',
    body_ar: `المكيف أكثر جهاز يشتغل في بيوتنا، وأي إهمال بسيط فيه يظهر مباشرة في فاتورة الكهرباء وفي برودة الغرفة. الأفضل أن تبدأ الصيانة في الربيع قبل زحمة الفنيين.

## خطوات تقدر تسويها بنفسك
- نظّف الفلتر كل أسبوعين في الصيف بالماء والصابون، واتركه يجف تمامًا قبل تركيبه.
- تأكد أن الوحدة الخارجية بعيدة عن الغبار والأغراض، ولا يوجد شيء يسد الهواء حولها.
- اضبط الحرارة على 23 إلى 24 درجة، فكل درجة أقل ترفع الاستهلاك بشكل ملحوظ.

## متى تحتاج فني؟
- إذا صار التبريد ضعيفًا رغم نظافة الفلتر، فقد يكون الفريون ناقصًا أو فيه تسريب.
- إذا سمعت صوتًا غريبًا أو لاحظت تسريب ماء من الوحدة الداخلية.
- لغسيل المكيف بالكامل (الكويل والمروحة) مرة في السنة على الأقل.

## قبل ما تتفق مع الشركة
اسأل عن سعر الغسيل لكل وحدة، وهل تعبئة الفريون محسوبة بالكيلو، وهل فيه ضمان على الشغل. وفي فزعة تقدر تطلب عروض أسعار من أكثر من شركة وتقارن بينها.`,
    body_en: `Your AC runs more than any other appliance, and small neglect shows up quickly on the power bill. Start in spring, before technicians get busy.

## Things you can do yourself
- Wash the filter every two weeks in summer and let it dry fully.
- Keep the outdoor unit clear of dust and clutter.
- Set it to 23–24°C; every degree lower noticeably raises consumption.

## When to call a technician
- Weak cooling even with a clean filter (low or leaking refrigerant).
- Strange noises or water dripping from the indoor unit.
- A full deep clean (coil and fan) at least once a year.

## Before you agree on a price
Ask the price per unit, whether refrigerant is charged per kilo, and whether the work has a warranty. On Fazaa you can request quotes from several companies and compare.`,
  },
  {
    slug: 'choose-a-trusted-company',
    service: null,
    title_ar: 'كيف تختار شركة موثوقة؟ 7 علامات قبل ما تدفع ريال',
    title_en: 'How to choose a trustworthy company: 7 signs before you pay',
    excerpt_ar: 'السجل التجاري، التقييمات، وضوح السعر… علامات بسيطة تحميك من الشغل السيئ والمفاجآت.',
    excerpt_en: 'CR, reviews, clear pricing… simple signs that protect you from bad work and surprises.',
    body_ar: `أغلب المشاكل مع مقدمي الخدمات تبدأ قبل الشغل: اتفاق غير واضح، أو شركة بدون سجل، أو سعر يتغير بعد ما يبدأ العامل. هذه العلامات تساعدك تختار صح.

## العلامات السبع
- سجل تجاري موثّق: في فزعة تظهر شارة "سجل تجاري موثّق" للشركات التي تحققنا من سجلها.
- رقم تواصل موثّق يرد عليك فعلًا، وليس رقمًا يتغير كل مرة.
- تقييمات من عملاء أنجزوا طلبًا حقيقيًا، ويُفضّل أن تكون فيها صور للشغل.
- سعر واضح مكتوب قبل البدء، مع توضيح ما يشمله السعر وما لا يشمله.
- ضمان مكتوب على الشغل أو القطع، حتى لو كان لمدة قصيرة.
- رد الشركة على التقييمات السلبية بأدب واحترافية، فهذا يدل على اهتمامها.
- لا تدفع المبلغ كاملًا مقدمًا، والأفضل الدفع بعد الإنجاز أو على دفعات.

## نصيحة أخيرة
اطلب أكثر من عرض سعر وقارن، ولا تختر الأرخص دائمًا؛ اختر الأوضح والأفضل تقييمًا.`,
    body_en: `Most problems with service providers start before the job: an unclear deal, an unregistered company, or a price that changes mid-work.

## The seven signs
- A verified commercial registration (the "CR verified" badge on Fazaa).
- A verified phone number that actually answers.
- Reviews from customers who completed a real request, ideally with photos.
- A clear written price before work starts, including what it covers.
- A written warranty on work or parts, even a short one.
- Polite, professional replies to negative reviews.
- Never pay everything upfront; pay on completion or in stages.

## One last tip
Get more than one quote and compare. The cheapest is not always the best; choose the clearest and best rated.`,
  },
  {
    slug: 'water-leak-signs',
    service: 'plumbing',
    title_ar: 'علامات تسريب المياه في البيت وكيف تكتشفه بدري',
    title_en: 'Signs of a water leak at home and how to catch it early',
    excerpt_ar: 'فاتورة مرتفعة فجأة أو بقعة على الجدار؟ اكتشاف التسريب مبكرًا يوفر عليك تكسيرًا وتكاليف كبيرة.',
    excerpt_en: 'A sudden high bill or a stain on the wall? Catching a leak early saves big repairs.',
    body_ar: `تسريب المياه من المشاكل التي تكبر بصمت؛ يبدأ بقطرات بسيطة وينتهي برطوبة وتشققات وفاتورة عالية. كلما اكتشفته أبكر، كان الإصلاح أسهل وأرخص.

## علامات تنبهك
- ارتفاع غير طبيعي في فاتورة المياه بدون سبب واضح.
- بقع أو تقشر في الدهان، أو رطوبة في أسفل الجدران.
- صوت جريان ماء والحنفيات كلها مقفلة.
- رائحة عفن في الحمام أو المطبخ.
- عدّاد المياه يتحرك وكل الاستخدام متوقف.

## اختبار سريع بالعدّاد
اقفل كل الحنفيات وصمامات الخزانات، وصوّر رقم العدّاد، ثم انتظر ساعة بدون أي استخدام. إذا تغيّر الرقم فهناك تسريب في الغالب.

## ماذا تفعل بعدها؟
اطلب شركة كشف تسربات بأجهزة حديثة (بدون تكسير عشوائي)، واسأل عن تقرير مكتوب بمكان التسريب قبل الإصلاح.`,
    body_en: `Water leaks grow quietly: a few drops become damp walls, cracks and a high bill. The earlier you catch one, the cheaper the fix.

## Warning signs
- An unexplained jump in the water bill.
- Stains, peeling paint or damp at the bottom of walls.
- The sound of running water with all taps closed.
- A musty smell in the bathroom or kitchen.
- The water meter moving while nothing is in use.

## Quick meter test
Close every tap and tank valve, photograph the meter, and wait an hour without use. If the number changed, there is probably a leak.

## What next?
Hire a leak-detection company with modern equipment (no random breaking) and ask for a written report of the leak location before repairs.`,
  },
  {
    slug: 'car-check-before-road-trip',
    service: 'car-maintenance',
    title_ar: 'قبل السفر بالسيارة: قائمة فحص في 10 دقائق',
    title_en: 'Before a road trip: a 10-minute car checklist',
    excerpt_ar: 'الكفرات، الزيت، الماء، والإطار الاحتياطي… فحص بسيط قبل الطريق الطويل يجنبك وقفة في نص الطريق.',
    excerpt_en: 'Tyres, oil, coolant and the spare… a quick check before a long drive avoids a roadside stop.',
    body_ar: `الطرق الطويلة بين المدن في الصيف قاسية على السيارة. عشر دقائق من الفحص قبل الانطلاق ممكن توفر عليك سطحة ويومًا ضائعًا.

## افحص قبل ما تمشي
- ضغط الكفرات (وهي باردة) حسب الملصق على باب السائق، وشوف إذا فيها تشققات.
- الإطار الاحتياطي والعدة: موجودة وصالحة؟
- مستوى الزيت وماء الرديتر، ولا تفتح غطاء الرديتر والمحرك حار.
- الأنوار والمساحات وماء المساحات.
- البطارية: إذا كان التشغيل ثقيلًا فافحصها قبل السفر.

## خذ معك
- ماء للشرب يكفي الجميع، وشاحن جوال.
- رقم سطحة أو مساعدة على الطريق في مدينتك ومدينة وجهتك.

## إذا تعطلت في الطريق
ابتعد عن المسار وشغّل الإشارات التحذيرية وضع المثلث خلف السيارة. ومن صفحة "فزعة الآن" تقدر تلاقي سطحة أو مساعدة على الطريق قريبة منك وتتصل مباشرة.`,
    body_en: `Long summer drives between cities are hard on a car. Ten minutes of checks can save you a tow and a lost day.

## Check before you leave
- Tyre pressure (cold) per the sticker on the driver's door, and look for cracks.
- The spare tyre and tools: present and usable?
- Engine oil and coolant; never open the radiator cap when hot.
- Lights, wipers and washer fluid.
- Battery: if starting feels slow, test it before the trip.

## Take with you
- Enough drinking water for everyone, and a phone charger.
- A towing or roadside-assistance number for your city and destination.

## If you break down
Pull away from the lane, switch on hazard lights and place the warning triangle. The "Fazaa now" page shows towing and roadside help near you.`,
  },
  {
    slug: 'water-tank-cleaning',
    service: 'tank-cleaning',
    title_ar: 'تنظيف خزان المياه: كل كم مرة ولماذا هو مهم؟',
    title_en: 'Water tank cleaning: how often and why it matters',
    excerpt_ar: 'الخزان الذي لا يُنظف يتجمع فيه الطين والبكتيريا. متى تنظفه، وكيف تعرف أن الشركة سوّت الشغل صح؟',
    excerpt_en: 'An uncleaned tank collects sediment and bacteria. When to clean it and how to check the job.',
    body_ar: `خزان المياه هو مصدر كل الماء في البيت: للشرب والطبخ والاستحمام. ومع الوقت تترسب فيه الأتربة والطين، وقد تنمو فيه البكتيريا والطحالب خصوصًا في الحر.

## كل كم مرة؟
- التنظيف والتعقيم مرة كل 6 أشهر على الأقل.
- فورًا إذا لاحظت تغيرًا في لون الماء أو طعمه أو رائحته.
- بعد أي أعمال صيانة أو انقطاع طويل للمياه.

## كيف تعرف أن الشغل تمام؟
- تفريغ الخزان بالكامل وإزالة الرواسب، وليس رش ماء فقط.
- استخدام مواد تعقيم آمنة ومعتمدة للمياه.
- فحص الغطاء وإحكامه حتى لا يدخل غبار أو حشرات.
- صور قبل وبعد التنظيف، فالشركة المحترفة ترسلها لك من نفسها.

## نصيحة
إذا كان الخزان فيه تشققات أو تسريب، اطلب عزله مع التنظيف، فهذا يحمي الماء ويحمي المبنى.`,
    body_en: `Your water tank supplies all the water at home: drinking, cooking and bathing. Over time sediment settles, and bacteria and algae can grow, especially in the heat.

## How often?
- Clean and disinfect at least every 6 months.
- Immediately if the water's colour, taste or smell changes.
- After maintenance work or a long water cut.

## How to know the job was done right
- The tank is fully drained and sediment removed, not just rinsed.
- Safe, water-approved disinfectants are used.
- The lid is checked and sealed against dust and insects.
- Before-and-after photos; a professional company sends them unasked.

## Tip
If the tank has cracks or leaks, ask for waterproofing with the cleaning; it protects both the water and the building.`,
  },
];
