# تقدّم الفحص الشامل

آخر تحديث: 2026-12-06.

| الجزء | الحالة | الأخطاء | أُصلح | ينتظر قرار المالك |
|---|---|---|---|---|
| ١ التشغيل والإعدادات | منتهٍ | ٢ منخفضة + ٥ ملاحظات | ٢ | ٠ |
| ٢ الدخول والجلسات | منتهٍ | ٢ متوسطة + ٩ ملاحظات | ٢ | ٤ |
| ٣ الرفع والملفات | منتهٍ | ٢ عالية + ٢ متوسطة + ٩ ملاحظات | ٤ | ٣ |
| ٤ حارس التواصل | منتهٍ | ٣ عالية + ٥ متوسطة + ١ منخفضة + ١٢ ملاحظة + ٣٢ تحايلاً معروفاً | ٩ | ٥ |
| ٥ طلبات الخدمة (١) | منتهٍ | ٢ عالية + ٤ متوسطة + ١١ ملاحظة | ٦ | ٤ |
| ٦ طلبات الخدمة (٢) | منتهٍ | ١ متوسطة + ١٤ ملاحظة | ١ | ٤ |
| ٧ الدفع والاسترداد | منتهٍ | ١ عالية + ٣ متوسطة + ١ منخفضة + ٧ ملاحظات | ٥ | ٩ |
| ٨ الاشتراكات والولاء | منتهٍ | ٦ متوسطة + ٢ منخفضة + ١٣ ملاحظة | ٨ | ٧ |
| ٩ لوحة الشركة | منتهٍ | ١٤ ملاحظة | ٠ | ٣ |
| ١٠ الهوية والسجل | منتهٍ | ٢ متوسطة + ١ منخفضة + ١٢ ملاحظة | ٣ | ٤ |
| ١١ السوق (١) | منتهٍ | ١ عالية + ٣ متوسطة + ١ منخفضة + ١٣ ملاحظة | ٥ | ٣ |
| ١٢ السوق (٢) | منتهٍ | ١ عالية + ١ متوسطة + ١ منخفضة + ١١ ملاحظة | ٣ | ٤ |
| ١٣ لوحة الأدمن | منتهٍ | ١ متوسطة + ١ منخفضة + ١٣ ملاحظة | ٢ | ٤ |
| ١٤ المساعد الذكي | منتهٍ | ٣ منخفضة + ١٠ ملاحظات | ٣ | ٣ |
| ١٥ الإشعارات | منتهٍ | ١ متوسطة + ١١ ملاحظة | ١ | ٢ |
| ١٦ المهام المجدولة | منتهٍ | ١ متوسطة + ١ منخفضة + ١٢ ملاحظة | ٢ | ٣ |
| ١٧ قاعدة البيانات | منتهٍ (الترحيلات عبر المخطط النهائي لا سطراً سطراً) | ١ متوسطة + ٩ ملاحظات | ١ | ١ |
| ١٨ الصفحات العامة | منتهٍ | ٢ منخفضة + ١٠ ملاحظات | ٢ | ٣ |
| ١٩ الواجهة (١) | منتهٍ (القراءة بمساعدين، والتحقق مني) | ٢ متوسطة + ٢ منخفضة + ١١ ملاحظة | ٤ | ٣ |
| ٢٠ الواجهة (٢) | منتهٍ (القراءة بمساعد، والتحقق مني) | ٣ متوسطة + ٦ منخفضة + ١٦ ملاحظة | ٩ | ٦ |
| المرحلة الختامية | منتهٍ: `STATE-MACHINES.md` و`SUMMARY.md` | ١ منخفضة (إعادة التفعيل، لم تُصلح) | ٠ | ١ |

## ملاحظات للاستكمال

- اختبار ملف واحد: من مجلد `server` بالأمر `node scripts/run-tests.js test/<الملف>`.
- اختبارات الفحص الجديدة في ملفات مستقلة: `server/test/audit-partNN.test.js`.
- جلسة أخرى تعدّل: `client/src/components/Assistant.jsx`، `client/src/pages/admin/AdminRoutes.jsx`، `server/src/routes/admin.js`، `server/src/services/assistant.js`، `server/test/assistant.test.js`، `server/test/round21.test.js`. أعد قراءتها قبل أي تعديل.
- مؤجَّل من الجزء ١: ردود مسارات `dedupe` التسعة (الأجزاء ٥ و٦ و١١)، `isDbDown` (الجزء ١٦)، ضجيج `request.aborted` في سجل الأخطاء (الجزء ١٣).

- مؤجَّل من الجزء ٢: مستحقات الشركة عند حذف الحساب (٧)، تغطية صلاحيات مساعدي الأدمن (١٣)، فحص حالة الشركة والعميل عند قبول العرض والمزايدة وإغلاق أشغال الحساب الموقوف (٥ و١٦)، بقاء الفني منشوراً بعد تغيير جواله (١٠).
- مؤجَّل من الجزء ٣: صلاحية كل مسار ملفات خاصة (`sendPrivateFile`/`sendPrivateVideo`) تُفحص في جزء ملفه: requests (٦)، company (٩)، market (١١ و١٢)، admin (١٣).
- كل فك صورة من مستخدم يمر من `oneAtATime` في `services/media.js`. أي موضع `sharp(` جديد على ملف مرفوع لازم يستخدمها.
- مؤجَّل من الجزء ٤: سباق فحص الرقم المقسوم مع حفظ الرسالة (مسار رسائل الطلب في الجزء ٦، `marketMessages.js:146-170` في الجزء ١١)، جوال العميل في الصفقات الجماعية يصل للشركة «بعد اكتمال العدد»: هل هو قبل الدفع؟ (٨)، حقل عنوان الصفقة بلا خطأ تحت الحقل (١٩)، طبقة المراجعة بالذكاء الاصطناعي (١٤).
- أي حقل نصي جديد يراه الطرف الآخر لازم يمر على الحارس: في كل جزء لاحق يُسأل عن كل حقل «من يقرؤه ومتى».
- مؤجَّل من الجزء ٥: تغطية كل حقل نصي في باقي `requests.js`، تخمين رمز الوصول (٤ أرقام)، حد كمية بنود العرض مقابل مخزون القطع، ذيل مسار `/assign`، ردود `dedupe` الباقية (كلها في ٦)؛ جوال الشركة في الفاتورة `services/invoices.js:57`، دورة «دفع ← ظهور الأرقام ← إلغاء ← استرداد كامل» ومن يتحمل رسوم البوابة، الدفع يرفض الشركة الموقوفة فقط لا المرفوضة والمحذوفة (٧)؛ قراءة `services/offers.js` كاملاً (٨)؛ هل قوائم طلبات الشركة تعرض سبب الإلغاء `deal_outside`، و`autoAssign` (٩)؛ إيقاف العميل مع طلباته المفتوحة `admin.js:1602` (١٣)؛ إرسال بريد من داخل المعاملة `notify(..., { email: true }, tx)` (١٥)؛ منطقة الجلسة الزمنية مقابل `current_date` (١٧)؛ استخدام الواجهة لحقل `id` في رد الإنشاء (١٩).
- مؤجَّل من الجزء ٦: هل يشترط الدفع موافقة العميل على المبلغ الحالي بعد تغيير العرض، استرداد الشركة من «مشكلة الدفع» بعد ظهور الأرقام، مشكلة دفع قبل إنجاز العمل ثم ٧ أيام صمت، `/pay/sync` بلا محدِّد (٧)؛ سباق الرقم المقسوم في رسائل السوق يُصلح بنفس قفل المرسل و`detectSplitInChat` (١١)؛ عرض مشاكل الدفع للأدمن (١٢)؛ نص المحادثة في الترجمة (١٤)؛ أزرار الضمان في واجهة الفني (٢٠).
- مؤجَّل من الجزء ٧: نقاط الموعد الفائت مع شركة متواطئة وقراءة `loyalty.js` و`gifts.js` و`customerCoupons.js` كاملة (٨)؛ رد الاسترداد الضائع في `marketOrders.js:742` و`:793` وتجويع الدفعات المعلقة `:844` وتمييز دفعات `test_mode` في المستحقات (١٢)؛ شاشة الأدمن لمشاكل الدفع والمستحقات المحجوزة، وترك الاسترداد «قيد التنفيذ» عند مهلة ميسّر (١٣)؛ إشعارات البريد داخل معاملات الدفع `requestPayments.js:252-253` (١٥).
- مؤجَّل من الجزء ٨: `companyCard` في عروض الحي العامة و`effectivePlan` داخل معاملة الفريق (`company.js:1587-1591`) وظهور `deal_outside` في قوائم الشركة (٩)؛ نمط «فاتورة متروكة تحجز خصماً» في الماركت (١٢)؛ صلاحيات الأدمن على مسارات الكوبونات و`savePlusSettings` وسجل تدقيق كوبونات العملاء (١٣)؛ هروب النص في `emails.giftCard` و`deliverCampaign` داخل الطلب (١٥)؛ بحث منظّم عن استعلامات الاتصال العام داخل معاملات مقفلة عبر الدوال المساعدة (١٧)؛ نص `Deals.jsx:205-206` (١٩).
- قاعدة الاتصالات (من الجزء ٨): داخل معاملة تمسك قفلاً (صف أو قفل استشاري) كل استعلام يمر على `tx`، والدوال المساعدة تأخذ `q`. قراءة الإعدادات (`getSetting`) والإشعارات خارج المعاملة. استعلام واحد على الاتصال العام يجمّد القاعدة ١٥ ثانية تحت ١٠ طلبات متطابقة.
- حدود «عدد لكل شركة» (عروض، عروض حي، حملات، كوبونات، فريق): قفل صف الشركة `FOR NO KEY UPDATE` ثم العدّ والإدخال في نفس المعاملة.
- أرقام الأسطر في كل تقرير كما كانت وقت كتابته. ملف عُدّل في جزء لاحق تزيد أسطره (حُدّثت أرقام `PART-06.md` و`PART-07.md` بعد تعديلاتها اللاحقة).
- مؤجَّل من الجزء ٩: `recheck-cr` لفني مستقل وتغيير الجوال بعد التوثيق (١٠)؛ حساب فني موقوف ببريد شخص آخر (١٣)؛ `companyAiWrite` (١٤)؛ بريد الزيارات الدورية داخل المعاملة (١٥)؛ ملف Excel للمحاسب (١٦)؛ `current_date` في `performance.js` (١٧)؛ مسار مقاييس السرعة (١٨).
- مؤجَّل من الجزء ١٠: إعادة فحص السجل من الإدارة بلا مطابقة اسم ولا فحص تغيّر الرقم (`admin.js:574-596`) و`cr_verify_method` بعد تعديل الرقم (`admin.js:636-640`) وتكرار `recordError` عند بلوغ حد واثق (١٣)؛ مهلة `askClaudeJson` واسم الشركة في نص `reviewSummary.js:52` (١٤)؛ إشعار ببريد داخل معاملة في `crAuto.js:101` و`:126` (١٥)؛ `CURRENT_DATE` في `crAuto.js:30` (١٧)؛ نص `name_mismatch` في `AdminOps.jsx:186` (٢٠).
- مؤجَّل من الجزء ١١: صرف مستحق أثناء تغيير حساب التحويل (`marketSeller.js:577-594`) وخصم الكمية عند تأكيد الطلب مقابل تعديل البائع (١٢)؛ تسجيل فتح الإدارة لمحادثات الماركت (١٣)؛ «اليوم» بتوقيت UTC في `marketSeller.js:47` و`current_date` في `market.js:297` (١٧)؛ نص القواعد الافتراضي ورسالة `invalid_status` في صفحة تعديل الإعلان (١٩/٢٠).
- مؤجَّل من الجزء ١٢: نمط «اعتماد ما تغيّر بعد عرضه» في موافقات الإدارة الأخرى (الجزء ١٣)، مهمة تسوية للاستردادات العالقة «قيد التنفيذ» `marketOrders.js:722-742` (الجزء ١٦)، رسالة ٤٠٩ عند اعتماد حساب التحويل في `AdminMarket.jsx:619` (الجزء ٢٠).
- مؤجَّل من الجزء ١٣: البث الجماعي بالإيميل `admin.js:2020-2041` (الجزء ١٥)، قفل المهام وخلايا تصدير Excel (الجزء ١٦)، الاستعلام العام داخل معاملة بقفل `admin.js:646-651` (الجزء ١٧)، استقبال أخطاء المتصفح (الجزء ١٨)، عرض `name_mismatch` بعد «إعادة الفحص» (الجزء ٢٠).
- مؤجَّل من الجزء ١٤: `handleIncomingWhatsapp` و`whatsappLink.js` (الجزء ١٥)، صفحة `/now` ونص «تتصل فيهم» (الجزء ١٨)، بث رد المساعد قبل الفلتر في الواجهة (الجزء ١٩).
- أقفال استشارية مستعملة: `73215600` مرسل رسائل الطلب، `73215700` مرسل رسائل الماركت، `73215701` «مطلوب» لكل مستخدم، `73215702` عروض «مطلوب» لكل شركة.
- قائمة الشركة الممنوعة واحدة: موقوفة، مرفوضة، محذوفة (`BLOCKED_COMPANY` في `requests.js` و`requestPayments.js`). أي فحص جديد لحالة الشركة يستخدم الثلاث.
- بعد إصلاح ٥-١: جوال الشركة وواتسابها لا يصلان للعميل إلا بعد الدفع داخل فزعة أو لو فعّل المالك `publicContacts`. أي رد جديد فيه بيانات الشركة يتبع نفس القاعدة (`paidInApp` في `requests.js:127`).
- الأدوات تحوّل `\uXXXX` في النص المكتوب إلى الحرف نفسه: في الكود تُكتب `\u{34f}`.

## ملفات عدّلها الفحص

- `server/src/middleware/security.js`
- `server/src/lib/logger.js`
- `server/test/audit-part01.test.js` (جديد)
- `server/src/routes/auth.js`
- `server/src/services/accounts.js`
- `server/test/audit-run2.test.js` (سطر واحد)
- `server/test/audit-part02.test.js` (جديد)
- `server/src/services/media.js`
- `server/src/services/chatGuard.js` (سطران + استيراد)
- `server/src/services/identity.js` (سطر + استيراد)
- `server/src/services/assistant.js` (سطر + استيراد؛ ملف تعدّله جلسة أخرى)
- `server/src/routes/public.js` (سطران)
- `server/test/audit-part03.test.js` (جديد)
- `server/src/lib/contactGuard.js`
- `server/src/lib/reservedNames.js`
- `server/src/services/moderation.js` (سطران)
- `server/src/routes/requests.js` (السطر 53، السطر 449، وأربعة نداءات)
- `server/src/routes/jobs.js` (سطر)
- `server/src/routes/deals.js` (سطر)
- `server/src/routes/company.js` (سطران)
- `server/test/audit-part04.test.js` (جديد)
- `server/src/routes/requests.js` (الجزء ٥: عرض جوال الشركة، العرض مع الباقة، حساب العرض داخل المعاملة، قفل الحجز الفوري، اختيار عرض شركة موقوفة)
- `server/src/services/chatGuard.js` (الجزء ٥: سطر عدّ الكتم)
- `server/test/audit-part05.test.js` (جديد)
- `server/src/services/chatGuard.js` (الجزء ٦: `detectSplitInChat` و`rejectContactMessage`)
- `server/src/routes/requests.js` (الجزء ٦: الاستيراد ومعاملة حفظ الرسالة بقفل المرسل)
- `server/test/audit-part06.test.js` (جديد)
- `server/src/services/requestPayments.js` (الجزء ٧: `BLOCKED_COMPANY`، التحقق من ميسّر عند فشل الاسترداد، ترتيب فحص الدفعات المعلقة)
- `server/src/routes/requests.js` (الجزء ٧: السطر 900 ومسار الفاتورة)
- `server/src/services/accounts.js` (الجزء ٧: مانع حذف الحساب)
- `client/src/lib/messages.js` (الجزء ٧: نص `has_pending_payouts`)
- `server/test/audit-part07.test.js` (جديد)
- `server/src/services/requestPayments.js` (الجزء ٨: نسب العمولة وإعدادات «بلس» قبل المعاملة، استبدال الفاتورة المتروكة، المعاينة بالتراجع)
- `server/src/services/customerCoupons.js` (الجزء ٨: `createCustomerCoupon` يقبل `q`)
- `server/src/services/campaigns.js` (الجزء ٨: `saveCampaign` و`deliverCampaign` بدل `sendCampaign`)
- `server/src/routes/company.js` (الجزء ٨: مسارات الكوبونات والحملات والعروض)
- `server/src/routes/deals.js` (الجزء ٨: إنشاء عرض الحي تحت قفل الشركة)
- `server/test/audit-part07.test.js` (الجزء ٨: +٣ اختبارات)
- `server/test/audit-part08.test.js` (جديد)

ملفات معدّلة في المجلد وليست من هذا الفحص (جلسة أخرى أو تعديل سابق غير مودَع، حسب git status): .claude/launch.json، client/src/components/Assistant.jsx، client/src/pages/admin/AdminRoutes.jsx، server/src/routes/admin.js، server/test/assistant.test.js، server/test/round21.test.js. لم ألمسها.
- `server/src/routes/me.js` (الجزء ١٠: تغيير الاسم والطلب المنتظر، رفع الهوية تحت قفل صف المستخدم)
- `server/src/services/identity.js` (الجزء ١٠: `ai_pass` مشروطة بثبات الاسم)
- `server/src/services/crAuto.js` (الجزء ١٠: `saveCrResult` يتأكد من رقم السجل)
- `server/test/audit-part10.test.js` (جديد)
- `server/src/services/marketMessages.js` (الجزء ١١: قفل المرسل وإعادة فحص الرقم المقسوم)
- `server/src/routes/marketSeller.js` (الجزء ١١: شرط الحالة في التعديل ورفع الشهادة، حذف تحديث نص البحث من التعديل الجماعي)
- `server/src/routes/marketWanted.js` (الجزء ١١: حدود «مطلوب» تحت قفل)
- `server/test/audit-part11.test.js` (جديد)
- `server/src/services/marketOrders.js` (الجزء ١٢: التحقق من ميسّر عند فشل الاسترداد، ترتيب فحص الدفعات المعلقة)
- `server/src/routes/adminMarket.js` (الجزء ١٢: اعتماد حساب التحويل يطابق ما عُرض)
- `client/src/pages/admin/AdminMarket.jsx` (الجزء ١٢: إرسال `seen` مع «اعتماد»)
- `server/test/audit-part12.test.js` (جديد)
- `server/src/routes/admin.js` (الجزء ١٣: شرط الاسم في إعادة فحص السجل، حجب دخل الشهر عن غير المالية)
- `client/src/pages/admin/AdminRoutes.jsx` (الجزء ١٣: سطر دخل الشهر)
- `server/test/audit-part13.test.js` (جديد)
- `server/src/services/assistant.js` (الجزء ١٤: فلتر رد الصورة، الذاكرة المؤقتة المنتهية)
- `server/src/services/assistantKnowledge.js` (الجزء ١٤: نص ظهور جوال الشركة)
- `server/test/audit-part14.test.js` (جديد)
- مؤجَّل من الجزء ١٥: قفل المهام يغلق ازدواج تنبيهات الماركت و«وحشتنا» (الجزء ١٦)، إلغاء اشتراك الجوال عند الخروج العادي (الجزء ١٩).
- `server/src/integrations/email.js` (الجزء ١٥: ناقل SMTP بـ pool)
- `server/test/audit-part15.test.js` (جديد)
- مؤجَّل من الجزء ١٦: `date_trunc('month', now())` بتوقيت الجلسة (الجزء ١٧)، حد المعدّل على تصدير البيانات (الجزء ١٨)، إرسال `amount` عند اختيار العرض (الجزء ١٩). مخاطرة مفتوحة: لا مهمة تسوية للاستردادات العالقة (١٢-٤).
- قفل استشاري جديد: `73215703` نشر الأشغال لكل عميل.
- `server/src/routes/jobs.js` (الجزء ١٦: قفل النشر، قفل العروض)
- `server/test/audit-part16.test.js` (جديد)
- مؤجَّل من الجزء ١٧: لا شيء جديد. ملفات الجزء ١٧: `server/src/routes/admin.js`، `server/src/routes/adminMarket.js`، `server/src/routes/jobs.js` (حدود الشهر بتوقيت الرياض)، `server/test/audit-part17.test.js` (جديد).
- `server/src/routes/questions.js` (الجزء ١٨: عدّاد الأجوبة عند الحذف المتزامن)
- `server/src/services/discovery.js` (الجزء ١٨: قائمة «أفضل الشركات» الناقصة لا تُحفظ)
- `server/test/audit-part18.test.js` (جديد)
- `client/src/components/RequestExtras.jsx`، `client/src/components/ui.jsx`، `client/src/pages/Static.jsx`، `client/src/pages/account/AccountRoutes.jsx` (الجزء ١٩)
- `client/src/pages/admin/AdminLists.jsx`، `AdminMarket.jsx`، `AdminBilling.jsx`، `AdminOps.jsx`، `client/src/pages/company/CompanyBilling.jsx`، `client/src/pages/market/BulkListings.jsx`، `MarketWanted.jsx`، `SellerRoutes.jsx`، `client/src/test/round8.test.jsx` (الجزء ٢٠)
- `server/test/audit-batch2.test.js` (المرحلة الختامية: تحديث اختبار قديم ليوافق إصلاح الجزء ١٠)
