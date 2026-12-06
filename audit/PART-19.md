# الجزء ١٩: الواجهة (١): `lib/`، `components/`، `App.jsx`، الصفحات العليا، `pages/account/`

**طريقة هذا الجزء (بصراحة):** الملفات قرأها سطراً سطراً مساعدان (subagents) بتعليمات مكتوبة، لا أنا. أنا تحققت من كل نتيجة في الكود (والخادم حين لزم) قبل قبولها أو رفضها، وشغّلت بحثاً على كل الواجهة عن الأنماط الخطرة. النتائج التي لم أتحقق منها بنفسي معلَّمة.

## ما أُصلح

| # | الخطورة | الملف والسطر | النوع | الوصف | السيناريو | الإصلاح | الاختبار |
|---|---|---|---|---|---|---|---|
| ١٩-١ | متوسطة | `client/src/components/RequestExtras.jsx:301-303` (`quoteTotals`) مقابل `RequestDetail.jsx:112` | مال / منطق | معاينة إجمالي عرض السعر عند الشركة تحسب كل الصفوف والكمية الفاضية = ٠، والمُرسَل للخادم يحذف الصف بلا اسم ويجعل الكمية الفاضية = ١. | الشركة تكتب بنداً بسعر ١٠٠ وتترك الكمية فاضية مع بند آخر جاهز: المعاينة تعرض إجمالياً أقل، والخادم يخزّن ويحاسب العميل على ١٠٠ زيادة. أو صف بسعر بلا اسم: يظهر في المعاينة ويختفي من العرض المرسل. | المعاينة تحسب نفس ما يُرسل (بلا الصفوف غير المسماة، والكمية الفاضية = ١). | بلا اختبار جديد (تغيير سطر في دالة عرض)؛ اختبارات الواجهة الكاملة في المرحلة الختامية |
| ١٩-٢ | منخفضة | `client/src/components/ui.jsx:562-566` (`useForm.submit`) | إرسال مزدوج | `submit` لا يرفض نداءً ثانياً والأول لم ينتهِ. | Enter مرتين بسرعة في أي نموذج قبل أن يُقفل الزر: طلبان للخادم (إنشاء طلب، عرض سعر...). الخادم يحمي المسارات المالية بأقفال، لكن النماذج العادية تتكرر. | حارس `useRef` يرجع فوراً لو إرسال جارٍ. | بلا اختبار جديد |
| ١٩-٣ | متوسطة (قاعدة المالك) | `client/src/pages/Static.jsx:89` (صفحة «عن فزعة») | تسريب قسم الأعمال | البطاقة «عندك شركة؟ سجّلها مجانًا» كانت تختفي للعميل فقط (`useIsCustomer`) وتظهر للزائر. | زائر بلا حساب يفتح `/about` ويرى دعوة تسجيل الشركات ورابط `/business`، عكس قاعدة ٢٨-١١ («الزائر والعميل ما يشوفون أي شي يخص الشركات»، `lib/auth.jsx:99-105`). | `useHideBusiness()` مثل باقي الصفحات (`Static.jsx:40`، `:187`). | بلا اختبار جديد |
| ١٩-٤ | منخفضة | `client/src/pages/account/AccountRoutes.jsx:408-410` (الإشعارات) | انهيار | بعد التحميل يُقرأ `data.notifications` بلا فحص فشل الطلب. | انقطاع الشبكة أو خطأ خادم عند فتح «الإشعارات»: الصفحة ترمي `TypeError` وتظهر شاشة الخطأ العامة. | `if (!data) return <ErrorAlert error={error} />`. | بلا اختبار جديد |

## ملاحظات مؤكَّدة (لم تُعدَّل)

| # | الخطورة | الملف والسطر | الوصف |
|---|---|---|---|
| ١٩-٥ | منخفضة | `components/CompanyModals.jsx:282-286` | نموذج الطلب يسمح بإرفاق فيديو ويرفعه إلى `/requests/:ref/messages`، والخادم يرفض الفيديو دائماً (`routes/requests.js:1474`، `video_not_allowed`). النتيجة: العميل يرى «الطلب انرسل، بس الفيديو ما ارتفع، ارفعه من محادثة الطلب»، والمحادثة لا تقبل فيديو. زر لا يعمل أبداً. قرار: حذف خيار الفيديو من النموذج أو السماح به (ق١٩-٣). |
| ١٩-٦ | منخفضة | `components/Assistant.jsx:294` | نص المساعد يظهر حرفاً حرفاً قبل أن يستبدله الرد النهائي المفلتر. مسجّل في ١٤-٤. |
| ١٩-٧ | منخفضة | `lib/push.js:80-86`، `lib/auth.jsx` (`logout`) | عند الخروج العادي يُحذف اشتراك الإشعارات من الخادم (`DELETE /me/push`). عند انتهاء الجلسة أو 401 لا يُحذف: الجهاز يبقى يستقبل إشعارات الحساب السابق حتى يدخل غيره أو تُدمَّر الجلسات. (كان مؤجلاً من ١٥.) |
| ١٩-٨ | منخفضة | `components/RequestChat.jsx:161-177` | الإرسال السريع للنص لا يفحص «جارٍ الإرسال»: Enter مرتين قد يرسل الرسالة مرتين. لم أتحقق من أثر حماية التكرار في الخادم على هذا المسار. |
| ١٩-٩ | منخفضة | `components/SearchBox.jsx:114` و`:205` | الضغط على «بحث سابق» لمدينة أخرى يرسل حي المدينة السابقة مع المدينة الجديدة (`areaRef` لم يتحدث بعد): نتائج فاضية. |
| ١٩-١٠ | منخفضة | `pages/Company.jsx:428`، `lib/format.js` | «اليوم» في جدول الدوام والتواريخ بتوقيت المتصفح لا الرياض: يختلف لمن هو خارج السعودية. |
| ١٩-١١ | ملاحظة | `components/PhotoPicker.jsx:12,33` | يقبل أي `image/*` (GIF، SVG، HEIC) وبلا فحص حجم: الرفض يأتي من الخادم بعد تعبئة النموذج. |
| ١٩-١٢ | ملاحظة | `components/AddressBook.jsx:132-136`، `components/SavedReplies.jsx:51,55` | فشل الحذف أو الحفظ بلا رسالة للمستخدم. |
| ١٩-١٣ | ملاحظة | `components/Assistant.jsx:440-446` | روابط رد المساعد تُعرض بلا `safeHref`. الروابط الخارجية يبنيها الخادم من إعدادات الموقع لا من نص الذكاء (`services/assistant.js:1816`)، فلا استغلال حالياً. |
| ١٩-١٤ | ملاحظة | `pages/account/Jobs.jsx:163` | اختيار عرض شغل يرسل `amount`؛ الخادم يستعمله للمطابقة فقط ويرد `bid_changed` لو اختلف (`routes/jobs.js:210-219`). سليم. (كان مؤجلاً من ١٦.) |
| ١٩-١٥ | ملاحظة | `lib/offline.js:8,33,51-53` | نسخة «أنا» والطلبات في `localStorage` (`fazaa-offline-v1`) تُمسح عند الخروج الصريح (`auth.jsx:74`) وعند أول مرة يرجع فيها `me` بلا مستخدم (`:33`). بين انتهاء الجلسة وأول طلب ناجح تبقى على الجهاز. |

## فُحص ووُجد سليماً

- لا `dangerouslySetInnerHTML` ولا `innerHTML` ولا `eval` في كل `client/src` (بحثي).
- التخزين المحلي: مفاتيح واجهة فقط (`fazaa_2fa_nudge`، `fazaa-intro`، `fazaa-chunk-reload`...)، بلا رموز دخول.
- أزرار الاتصال والواتساب (`CompanyCard.jsx:247-263`، `RequestDetail.jsx:574-616`) تظهر فقط إذا أرسل الخادم الرقم، والخادم يحجبه: جوال العميل للشركة بعد الدفع داخل فزعة (`routes/requests.js:133` و`:173`)، وجوال الشركة في البطاقات حسب خيار «أرقام الشركات للعامة» (`services/companies.js:125-126`).
- `next` بعد الدخول يمر على `safeNext`؛ روابط موقع الشركة وحساباتها على `safeHref`.
- Service Worker (`client/public/sw.js` ١–١٢١، قرأته): لا يخزّن `/api` ولا `/uploads` ولا `/files`؛ يخزّن الهيكل والملفات الثابتة فقط، وضغطة الإشعار تفتح روابط نفس الموقع فقط.
- `client/src/main.jsx` (قرأته): تهيئة فقط.
- الدفع: المبلغ من معاينة الخادم والتحويل لرابط يرسله الخادم، ولا بيانات بطاقة في الواجهة.

## يحتاج قرار المالك

- **ق١٩-١ — الزائر يفتح `/business` و`/market` بالرابط المباشر.** الحارس `NotForCustomers` يمنع العميل فقط، وتعليقه يقول «الزائر يشوفها عادي» (`components/Guards.jsx`، `App.jsx:142,161`). قاعدة ٢٨-١١ تقول الزائر لا يرى شيئاً يخص الشركات، لكن صفحة `/business` قد تكون مقصودة كباب تسجيل الشركات. أيهما؟
- **ق١٩-٢ — نصوص في الواجهة تعد بالتواصل المباشر أو بوصول الجوال قبل الدفع** (تكملة ق١٨-١). الخادم يحجب الأرقام فعلاً، فالنص هو الخطأ:
  - `pages/Static.jsx:52` «اتصل أو راسلهم واتساب على طول»، `:65` «تجيك الاتصالات ورسائل الواتساب»، `:124` «الاتفاق والتنفيذ يكون على طول بينك وبين مقدم الخدمة».
  - `pages/Home.jsx` (الخطوة ٣)، `pages/Now.jsx:123`، `pages/ServiceLanding.jsx:80`: «وكلّمهم على طول».
  - `pages/Business.jsx`: «تواصل مباشر بدون عمولة».
  - `pages/account/Jobs.jsx:218`: «جوالك وعنوانك يوصلون لهذي الشركة بس»، و`QuoteCompare.jsx:152`: «وتطلع لها بيانات التواصل والعنوان».
  - `pages/Deals.jsx:205`: «جوالك (يوصل للشركة بعد ما يكتمل العدد)»، و`:180`: «ما تدفع شي الحين، الدفع بعد الخدمة».
  - `components/RequestDetail.jsx:595`: «الجوال والعنوان يظهرون بعد القبول».
- **ق١٩-٣ — فيديو نموذج الطلب** (١٩-٥): يُحذف الخيار، أم يُسمح بالفيديو في المحادثة؟ (الفيديو لا يُفحص آلياً، وهذا سبب منعه.)

## ملفات قُرئت كاملة (بالمساعدين)

- `client/src/App.jsx` ١–١٧٣
- `client/src/lib/`: ab 40، api 155، assistant 2، auditLabels 125، auth 115، autoUpdate 46، boot 13، catalog 104، compare 48، countries 93، errorReport 32، fonts 28، format 168، funnel 13، geo 37، i18n 79، images 13، install 60، intro 46، lastCity 19، lazyPage 83، maps 29، market 191، messages 332، motion 15، offline 73، prepTips 25، push 89، referral 61، reveal 55، safeHref 2، share 65، site 125، spotlight 28، swipe 69، textSize 26، theme 51، toast 51، useMedia 14، useOffscreenPause 12، usePageTitle 12، video 29، vitals 48، voice 87.
- `client/src/pages/` (العليا): Deals 214، Auth 859، Company 919، Home 614، Search 539، Business 344، Ask 230، Now 191، Track 57، QuotePrint 140، InvoicePrint 107، PriceCalculator 81، CampaignPage 83، ServiceLanding 265، CityPage 161، BestPage 74، AreaPrices 74، Compare 145، Services 121، Static 348، Tips 198، Faq 98، Help 117، Trust 74، ScoreInfo 49، MiniSite 26، NotFound 51.
- `client/src/pages/account/`: AccountRoutes 582، Jobs 227، QuoteCompare 159، Wallet 136، Plus 79، Security 377، History 138، MyHome 126، Organization 258، Support 132، YearReview 90.
- `client/src/components/` (٨٢ ملفاً، كلها): Assistant 591، AssistantActions 300، AssistantBooking 83، AssistantLauncher 68، AssistantMemory 39، AssistantRequests 214، RequestChat 580، ChatSafetyTips 79، VoiceNote 141، RequestDetail 773، RequestExtras 546، CompanyModals 455، PayBox 282، ui 581، Picker 294، Dashboard 395، Header 565، Layout 228، CompanyCard 273، CompanyExtras 271، MaintenancePlans 272، Warranty 257، TeamPay 174، WorkPhotos 106، InstantBook 154، UrgentRequest 148، QuoteRequest 168، Offers 164، DealsEditor 93، CouponManager 116، SignaturePad 113، Negotiation 66، PriceGuide 151، SavedReplies 114، AiWrite 29، NpsCard 61، WhatsAppFab 33، Footer 185، Guards 47، AddressBook 241، AppBar 83، StepUpDialog 116، Turnstile 74، PhotoViewer 169، CustomerRating 82، PushCard 170، DeleteAccount 118، PhoneField 75، MapPicker 109، market/MarketUI 322، market/MarketAlerts 92، SearchBox 290، ServiceQuestions 83، ProfileCard 139، Loyalty 95، FazaaScore 110، ServiceAlerts 86، Identity 64، CompaniesMap 86، RouteMap 90، LocationMap 34، InstallPrompt 101، InstallApp 47، PullToRefresh 58، BottomNav 77، LiveCelebration 70، PhotoPicker 40، CalendarFeedButton 25، BeforeAfter 61، ErrorBoundary 51، FaqItem 14، HomeProof 60، Icon 43، Logo 41، Motion 44، PageHero 24، PaymentMethods 42، PlanFeatures 41، ReviewPhotos 24، ServiceFaq 38، ServiceTile 28، WarrantyBadge 17، logoArt 2.

## لم يُقرأ

- `client/src/lib/ur.js` (٢٥٣٠ سطراً): قاموس ترجمة أردو بلا منطق، مُسح شكلياً فقط.
- `client/src/index.css`: تنسيقات، لم يُقرأ.
- بنود قائمة الجزء التي لم تُفحص: الوصولية (تباين، `aria`، `alt`)، وRTL في الأرقام المختلطة. المساعدان وُجِّها للأخطاء المؤكدة فقط.

## ملفات معدّلة

- `client/src/components/RequestExtras.jsx`، `client/src/components/ui.jsx`، `client/src/pages/Static.jsx`، `client/src/pages/account/AccountRoutes.jsx`
