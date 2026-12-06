# آلات الحالات

المصدر: قيود `CHECK` في المخطط النهائي + كل عبارة `UPDATE ... SET status` في `server/src` (بحث آلي على ١٦ جدولاً، ثم مطابقة كل سطر مع شرطه). السهم يعني «من ← إلى». المسارات نسبة إلى `server/src/`.

## ١. الطلب (`service_requests.status`)

القيم: `new`، `accepted`، `rejected`، `in_progress`، `completed`، `cancelled`.

| من | إلى | من يفعلها | الدليل |
|---|---|---|---|
| new | accepted / rejected | الشركة (المالك) | `routes/requests.js:59-64` جدول `TRANSITIONS`، التنفيذ `:883-893` تحت قفل الصف |
| accepted | in_progress / completed / cancelled | الشركة | نفس الجدول |
| in_progress | completed | الشركة | نفس الجدول |
| new / accepted | cancelled | العميل | `routes/requests.js:65-68` |
| accepted | in_progress | الفني (حساب موظف) | `routes/requests.js:71-74`، وبرمز الوصول `:1379` |
| in_progress | completed | الفني | `routes/requests.js:71-74` |
| new | accepted (المختار) + cancelled (الباقي) | العميل يختار من مجموعة عروض | `routes/requests.js:776` و`:781` (`chooseFromGroup` داخل معاملة) |
| new | rejected (مع نسخة جديدة لشريك) | الشركة تحوّل الطلب | `routes/requests.js:1357` |
| accepted | cancelled | النظام: العربون لم يُدفع في وقته | `services/requestPayments.js:433` (بشرط `pay_status = 'none'` ولا دفعة معلقة) |

لا انتقال يخرج من `completed` أو `rejected` أو `cancelled`. لا يوجد انتقال `in_progress ← cancelled` للشركة ولا للعميل (الخروج بنزاع الدفع أو الإدارة).

حالة المال للطلب (`pay_status`): `none ← held` (`services/requestPayments.js:248` عند نجاح الدفع)، `held ← released` (`:400`)، `held ← refunded` (`:354` بشرط `pay_status = 'held'`). لا رجوع من `released` أو `refunded`.

## ٢. العروض

**عروض الأشغال (`job_bids.status`):** `active`، `chosen`، `lost`، `withdrawn`.

| من | إلى | الدليل |
|---|---|---|
| active | chosen (واحد) + lost (الباقي) | `routes/jobs.js:229` في عبارة واحدة بـ `CASE`، بشرط `status = 'active'` |
| active | withdrawn | `routes/jobs.js:205` (الشركة صاحبة العرض) |
| active | lost | `routes/jobs.js:159` (العميل أغلق الشغل)، `services/accounts.js:57` (حذف حساب العميل) |

**الشغل (`open_jobs.status`):** `open ← chosen` (`routes/jobs.js:228`)، `open ← closed` (`routes/jobs.js:157` بشرط `status = 'open'`، و`services/accounts.js:58`). لا خروج من `chosen` أو `closed`.

**عروض الأسعار المتعددة:** ليست كياناً مستقلاً؛ كل عرض هو طلب `new` بنفس `quote_group`، والاختيار في البند ١.

## ٣. الدفعات

**دفعات الطلبات (`request_payments`)، النوع `charge`:** `pending`، `paid`، `failed`، `expired`، `cancelled`.

| من | إلى | الدليل |
|---|---|---|
| pending | paid | `services/requestPayments.js:244` |
| pending | failed / غيرها حسب ميسّر | `:294` بشرط `status = 'pending'`، و`:221` |
| pending | cancelled | `:144` (دفعة قديمة استُبدلت) |
| pending | expired | `:476` بعد ٤ أيام |

النوع `refund`: `pending ← succeeded` (`:351`)، `pending ← failed` (`:345` بشرط `status <> 'succeeded'`). القيد يمنع `succeeded` على غير الاسترداد.

**دفعات الاشتراك (`payments`):** `pending ← paid` (`services/billing.js:230`)، `pending ← failed` (`:190`، `:369` بشرط `pending`)، `pending ← cancelled` (`:354` تحويل بنكي يلغيه صاحبه)، `pending ← expired` (`:437` بعد ٣ أيام لغير التحويل البنكي)، وحسب ميسّر (`:276`). القيمة `refunded` موجودة في القيد ولا يكتبها أي كود (لا استرداد آلي للاشتراكات).

**بلس (`plus_payments`) والهدايا (`gift_cards`):** `pending/failed ← paid` (`services/plus.js:95`، `services/gifts.js:84`): دفعة سُجلت «فاشلة» ثم أكدها ميسّر تُفعَّل. `paid ← redeemed` (`services/gifts.js:129`).

**مستحقات الشركات (`request_payouts`):** `on_hold ⇄ pending` (`routes/adminMarket.js:500`، `:504`، وآلياً `services/requestPayments.js:460` عند توثيق حساب التحويل)، `pending ← paid` (`routes/adminMarket.js:496`، والقيد يشترط مرجعاً وتاريخاً).

## ٤. طلب السوق (`market_orders.status`)

القيم: `inquiry`، `order_created`، `payment_pending`، `paid`، `processing`، `ready`، `delivered`، `completed`، `paid_out`، `cancelled`، `refunded`، `disputed`.

كل إجراء من طرف يمر على `allowedActions` (`services/marketOrders.js:36-51`) ثم `:320`، تحت قفل الصف (`:318`).

| من | إلى | من | الدليل |
|---|---|---|---|
| inquiry | order_created | البائع يؤكد | `services/marketOrders.js:372` |
| inquiry | cancelled | البائع يرفض / انتهاء المهلة | `:398`، `:894` |
| order_created / payment_pending | payment_pending | المشتري يبدأ الدفع | `:535`، `:557` |
| order_created / payment_pending | paid | ميسّر أو تحويل بنكي مؤكد | `:610`، `:696` |
| inquiry / order_created / payment_pending | cancelled | المشتري، البائع، الإدارة، النظام | `:410`، `:872`، `routes/adminMarket.js:309-314` |
| paid | processing | البائع | `:432` |
| paid / processing | ready | البائع | `:438` |
| ready | delivered | البائع | `:445` |
| paid / processing | refunded | البائع يلغي بعد الدفع (استرداد كامل) | `:466-469` |
| ready / delivered | completed | المشتري يؤكد، أو آلياً، أو الإدارة | `:494`، `routes/adminMarket.js:302-305` |
| paid / processing / ready / delivered | refunded | الإدارة | `routes/adminMarket.js:335-340` |
| paid / processing / ready / delivered | disputed | أحد الطرفين | `services/marketDisputes.js:89` (يحفظ `status_before_dispute`) |
| disputed | الحالة السابقة | سحب النزاع أو حله بلا استرداد كامل | `services/marketDisputes.js:146` |
| disputed | refunded | حل النزاع باسترداد كامل | `services/marketDisputes.js:229-236` |
| completed | paid_out | الإدارة تسجل التحويل للبائع | `services/marketOrders.js:825-831` |

لا خروج من `cancelled` أو `refunded` أو `paid_out`.

## ٥. النزاع (`market_disputes.status`)

القيم: `open`، `under_review`، `awaiting_evidence`، `resolved`، `closed`.

| من | إلى | الدليل |
|---|---|---|
| open / awaiting_evidence | under_review | `services/marketDisputes.js:119` (رد الطرف الآخر)، `:170` (الإدارة) |
| open / under_review | awaiting_evidence | `:173` (الإدارة تطلب دليلاً) |
| أي حالة مفتوحة | closed (`withdrawn`) | `:137` صاحب النزاع يسحبه |
| أي حالة مفتوحة | resolved | `:193` الإدارة، بعد التأكد أن الطلب `disputed` (`:187`، `:207`) |

بلاغ مشكلة الدفع في الطلبات (`payment_issues`): `open ← company_fixed` (`routes/requests.js:1881`)، `open/company_fixed ← escalated` (`:1885`)، `أي مفتوح ← released` (`services/requestPayments.js:379`، وآلياً بعد المهلة `:456`)، `أي مفتوح ← refunded` (`:451`، `:486`).

## ٦. الاشتراك (`subscriptions.status`)

القيم: `active`، `expired`، `cancelled`.

| من | إلى | الدليل |
|---|---|---|
| (لا شيء) | active | `services/billing.js` عند تفعيل الدفعة، `services/growth.js:63-66` (تجربة أو مكافأة) |
| active | active (تمديد) | `services/billing.js:299`، `services/growth.js:60` |
| active | expired / cancelled عند نهاية المدة | `services/billing.js:414` (حسب `cancel_at_period_end`) |
| active | cancelled | `services/billing.js:393`، `services/accounts.js:129` (حذف الحساب) |

لا رجوع من `expired` أو `cancelled`؛ اشتراك جديد = صف جديد.

## ٧. تحقق الهوية (`identity_checks.status`)

القيم: `pending`، `verified`، `rejected`. صف واحد لكل مستخدم.

| من | إلى | الدليل |
|---|---|---|
| (لا شيء) / rejected / pending أقدم من ١٠ دقائق | pending | `routes/me.js:428-444` تحت قفل صف المستخدم |
| pending | verified / rejected | `services/identity.js:42-47` بشرط `status = 'pending'` (ذكاء اصطناعي أو إدارة) |
| verified | rejected (`name_changed`) | `routes/me.js:51` عند تغيير الاسم |

`verified ← pending` مرفوض (`routes/me.js:429`).

## ٨. الشركة والسجل التجاري (`companies.status`)

القيم: `draft`، `submitted`، `under_review`، `verified`، `rejected`، `suspended`، `deleted`.

كل انتقال من جدول واحد `COMPANY_TRANSITIONS` (`services/companies.js:173-183`) وينفَّذ في `transitionCompany` تحت `FOR UPDATE` (`:195-199`).

| من | إلى | من | 
|---|---|---|
| draft / rejected | submitted | المالك |
| submitted | under_review | الإدارة |
| submitted / under_review | verified | الإدارة أو التوثيق الآلي بالسجل |
| submitted / under_review | rejected | الإدارة أو الآلي (بسبب) |
| verified / submitted / under_review | suspended | الإدارة (بسبب) |
| suspended | verified | الإدارة |
| أي حالة | deleted | حذف الحساب (`services/accounts.js`) |

السجل التجاري ليس له عمود حالة مستقل للتحقق: `cr_verified_at` + `cr_verify_method` يُكتبان في `saveCrResult` (`services/crAuto.js`) ويُصفَّران عند تغيير رقم السجل (`routes/admin.js:645-646`، ومسار الشركة). الموافقة تشترط سجلاً متحققاً منه (`services/companies.js:191-193`).

## ما وُجد عند المطابقة

- كل عبارة تحديث حالة لها شرط على الحالة السابقة أو تعمل تحت قفل صف بعد فحصها، عدا ما سُجّل في تقارير الأجزاء: `gift_cards` إلى `failed` بلا شرط حالة (`services/gifts.js:64`، مغطّى بأن `paid` تُكتب لاحقاً من `pending/failed`)، و`request_payments` إلى `failed` (`:221`) و`cancelled` (`:144`) تحت قفل الطلب.
- **بند منخفض جديد:** «إعادة التفعيل» ترجع دائماً إلى `verified` (`services/companies.js:181`). شركة أُوقفت وهي `submitted` أو `under_review` (لم تُوثَّق قط): لو سجلها غير متحقق منه تبقى موقوفة للأبد (الخادم يرد `verification_incomplete`، `:204-213`، ولا يوجد طريق رجوع إلى `submitted`)؛ ولو سجلها متحقق منه تصير `verified` دون المرور بالمراجعة ودون تجربة Pro المجانية (لأن التجربة مربوطة بإجراء `approve` فقط، `:236`). لم أعدّله: يحتاج قرار «إلى أي حالة ترجع». 
- قيمة `payments.status = 'refunded'` و`market_payments`/`request_payments` = `expired` للاسترداد لا يكتبها أي كود.

حدود هذا الملف: الانتقالات استُخرجت بالبحث عن `UPDATE <جدول> SET status`. تحديث حالة مبني بنص ديناميكي (مثل `sql(fields)`) لا يلتقطه البحث؛ الموضع الوحيد المعروف من هذا النوع هو تعديل الإدارة لحقول الشركة (`routes/admin.js:651`) وحقوله لا تشمل `status`.
