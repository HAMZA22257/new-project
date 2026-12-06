# الجزء ١٧: قاعدة البيانات (`db/*.js` + ١٤٠ ترحيل)

## ما أُصلح

| # | الخطورة | الملف والسطر | النوع | الوصف | السيناريو | الإصلاح | الاختبار |
|---|---|---|---|---|---|---|---|
| ١٧-١ | متوسطة | `routes/admin.js` (دخل الشهر ~:130، قائمة المدفوعات ~:884، تقرير `/revenue`)، `routes/adminMarket.js` (`/commissions`)، `routes/jobs.js:29` (`bidsThisMonth`) | منطق / وقت | جلسة القاعدة على UTC (`db/index.js:28`)، و`date_trunc('month', now())` يقطع الشهر عند ٣:٠٠ فجراً بتوقيت الرياض بدل منتصف الليل. | دفعة تمت ١ الشهر الساعة ٠٠:٣٠ بتوقيت الرياض تُحسب في الشهر السابق: «دخل هذا الشهر» يظهر صفراً، وتقرير الإيرادات الشهري وعمولات الماركت تضع المبلغ في شهر غلط (يخالف دفاتر المحاسب). ونفس الفرق في حد عروض الأشغال الشهري. | حدود الشهر تُحسب بـ `AT TIME ZONE 'Asia/Riyadh'` في الخمسة مواضع. | `server/test/audit-part17.test.js` (أحمر قبل: ٠، أخضر بعد: ٧٧) |

## ملاحظات (لم تُعدَّل)

| # | الخطورة | الملف والسطر | الوصف |
|---|---|---|---|
| ١٧-٢ | منخفضة | `routes/requests.js:1330`، `services/autoForward.js:29`، `services/jobAlerts.js:14` | `vacation_until < current_date` بتوقيت UTC: الشركة تبقى «في إجازة» ٣ ساعات بعد منتصف ليل الرياض (لا تستقبل طلبات محوّلة ولا تنبيهات أشغال في هذه الساعات). أثر صغير، ولم أكتب له اختباراً أحمر فلم أعدّله. |
| ١٧-٣ | منخفضة | `wathq_usage` و`ai_usage` (مفتاح اليوم)، `company_events.day`، `services/performance.js`، `identity_checks.expires_on >= current_date`، `crAuto.js:30`، `marketSeller.js:47`، `market.js:297`، رسوم الأدمن `now()::date`، `adminReports.js:9` | كل «يوم» في هذه المواضع يبدأ ٣:٠٠ فجراً بتوقيت الرياض. الحدود اليومية (واثق، الذكاء) تتصفّر ٣:٠٠ بدل ١٢:٠٠، والرسوم البيانية تزحزح نشاط أول ٣ ساعات لليوم السابق. لا خسارة مال. |
| ١٧-٤ | ملاحظة | المخطط النهائي | مبالغ بالريال كـ `numeric` لا بالهللات: `quote_amount`، `package_amount`، `job_bids.amount`، `invoices.total/subtotal/vat_amount`، الأسعار والميزانيات. أعمدة الدفع الفعلية كلها هللات `integer` مع `CHECK`. التحويل ريال←هللة فُحص في الأجزاء ٧ و١٢. |
| ١٧-٥ | ملاحظة | المخطط النهائي | أعمدة حالة نصية بلا `CHECK`: `notifications.type`، `request_events.status`، `webhook_events.type`. القيم تأتي من الكود فقط. |
| ١٧-٦ | ملاحظة | المخطط النهائي | مفاتيح أجنبية بلا فهرس: `market_payments.parent_payment_id`، `payments.subscription_id/plan_id/coupon_id/reviewed_by`، `request_payments.coupon_id`، `request_payouts.processed_by`، `service_requests.area_id/service_type_id`. أثرها بطء عند حذف الصف الأب فقط، والحذف الفعلي نادر. |
| ١٧-٧ | ملاحظة | `db/migrate.js` | رقم الترحيل يؤخذ بـ `Number.parseInt(file)`. لو أُضيف لاحقاً ملف برقم مطبَّق سابقاً يُتخطى بصمت. حالياً لا تكرار (٠٠١ إلى ١٤٠). |
| ١٧-٨ | ملاحظة | `migrations/102` وترحيلات الثيم | ترحيل ١٠٢ كتب `market.settings.commissionPercent = 7` مرة واحدة، وترحيلات الثيم كتبت الألوان مرة واحدة. لا تتكرر (كل ترحيل يعمل مرة). لا يوجد `DROP TABLE` ولا `DROP COLUMN` ولا `DELETE` ولا `TRUNCATE` في أي ترحيل. |
| ١٧-٩ | ملاحظة | `db/articlesSeed.js:52` | مقال جاهز ينصح العميل باختيار شركة عندها «رقم تواصل موثّق يرد عليك فعلًا». النص عام لكنه يخالف روح قاعدة «لا أرقام قبل الدفع». قرار صياغة للمالك. |
| ١٧-١٠ | ملاحظة | `routes/company.js:1591` | `effectivePlan(c)` بلا `tx` داخل معاملة مقفلة: مسجّل سابقاً برقم ٩-٥. البحث الآلي في ١٤٩ جسم `sql.begin` لم يجد استعلاماً عاماً مباشراً آخر (`await sql\`` / `one(sql\``) داخل معاملة. حدّ البحث: لا يتتبع دالة مساعدة تستعمل الاتصال العام من داخلها دون وسيط. |

## يحتاج قرار المالك

- **ق١٧-١ — حذف الشركة نهائياً يمسح سجلاتها المالية.** `DELETE /api/admin/companies/:id` (`routes/admin.js:660-681`) يحذف صف الشركة. الجداول `payments` (دفعات الاشتراك) و`subscriptions` و`invoices` و`coupon_redemptions` و`customer_coupons` و`market_payout_accounts` مربوطة بـ `ON DELETE CASCADE`، فتُحذف معها، وينقص تقرير الإيرادات عن الأشهر الماضية. الشركة التي عندها دفعات طلبات داخل التطبيق أو طلبات ماركت لا تُحذف أصلاً (`RESTRICT`). السؤال: هل تُمنع حذف شركة دفعت اشتراكاً من قبل (ويُكتفى بالإيقاف)؟ امتداد لـ ق١٣-٣.

## حدود هذا الجزء (بصراحة)

- الـ١٤٠ ملف ترحيل **لم تُقرأ سطراً سطراً**. المفحوص: المخطط النهائي بعد تطبيقها كلها (استعلام `information_schema` و`pg_constraint` و`pg_indexes` من قاعدة اختبار): قواعد الحذف لكل مفتاح أجنبي، القيود `CHECK` و`UNIQUE`، أنواع أعمدة الوقت والمال، الفهارس؛ مع بحث نصي في الملفات عن العبارات الهدّامة وتكرار الأرقام وتحديثات البيانات. قُرئ من `001_init.sql` جدول `payments` فقط (٥٢٠–٥٤٢).
- ثوابت البيانات في `seed.js` (١–٣٩٥: الخدمات، المدن، الأحياء، الباقات، تصنيفات الماركت، الكلمات المحظورة) فُحصت بالبحث لا بالقراءة الكاملة. `articlesSeed.js` قُرئ لاحقاً في المرحلة الختامية.
- لا يوجد في `seed.js` إنشاء مستخدم أو كلمة مرور.

## ملفات قُرئت كاملة

- `server/src/db/index.js` ١–٧٦
- `server/src/db/migrate.js` ١–٧٠
- `server/src/db/migrate-cli.js` ١–١٣
- `server/src/db/schemaCheck.js` ١–٣٨
- `server/src/db/geoSeed.js` ١–٤٣
- `server/src/db/serviceDefaults.js` ١–٩٥
- `server/src/db/seed.js` ٣٩٦–٥٢٣ (المنطق كله؛ الثوابت ١–٣٩٥ بالبحث)
- `server/src/db/articlesSeed.js` ١–١٨٨ (قُرئ في المرحلة الختامية؛ أول ٤٠٠ حرف من كل سطر)

## ملفات معدّلة

- `server/src/routes/admin.js`، `server/src/routes/adminMarket.js`، `server/src/routes/jobs.js`
- `server/test/audit-part17.test.js` (جديد)
