-- الأسئلة الشائعة تلحق المنصة: الدفع المحجوز داخل فزعة، الفني المستقل بدون سجل، والنشر التلقائي بعد التوثيق.
-- نغيّر بس الأجوبة اللي لسا بالنص الافتراضي القديم — أي جواب عدّله المدير يبقى مثل ما هو.
WITH fixes(old_a, q_ar, a_ar, q_en, a_en) AS (VALUES
  ('نراجع السجل التجاري لكل شركة قبل ما ننشرها، والشارات في صفحتها توضح بالضبط وش تحققنا منه (السجل التجاري ورقم التواصل). والتقييمات ما يكتبها إلا عميل خلّص طلب حقيقي.',
   'كيف أعرف إن الشركة موثوقة؟',
   'نتحقق من السجل التجاري لكل شركة قبل ما تطلع. والفني المستقل (اللي يشتغل لحاله بدون سجل) يوثّق جواله وتطلع عليه شارة «فني مستقل»، ولو وثّق هويته تطلع له شارة زيادة. الشارات في كل صفحة توضح بالضبط وش تحققنا منه، والتقييمات ما يكتبها إلا عميل خلّص طلب حقيقي.',
   'How do I know a company is trustworthy?',
   'We verify every company’s commercial registration before it goes live. Independent technicians (working on their own, without a CR) verify their phone and carry an “Independent technician” badge, plus an extra badge once their ID is verified. The badges on each page show exactly what we verified, and only customers who completed a real job can leave a review.'),
  ('لا. في خدمات الشركات الاتفاق والدفع يكون على طول بينك وبين مقدم الخدمة. الدفع عن طريق المنصة بس في فزعة ماركت.',
   'كيف أدفع؟ وفلوسي مضمونة؟',
   'لما الشركة تحدد السعر تدفع عن طريق فزعة (مدى، فيزا، ماستركارد، أبل باي). المبلغ ينحفظ عندنا وما يوصل الشركة إلا بعد ما يخلص الشغل وتأكد أنت، أو تلقائيًا بعد أيام من انتهائه. ولو انلغى الطلب يرجع لك المبلغ كامل.',
   'How do I pay, and is my money safe?',
   'Once the company sets a price you pay through Fazaa (mada, Visa, Mastercard, Apple Pay). We hold the money and release it to the company only after the job is done and you confirm, or automatically a few days after it ends. If the request is cancelled you get a full refund.'),
  ('سوّ حساب شركة، وأدخل رقم السجل التجاري، وكمّل ملفك (الشعار والخدمات والأسعار ومناطق الخدمة)، وبعدين أرسله للمراجعة.',
   'كيف أسجّل شركتي؟',
   'سوّ حساب شركة وأدخل رقم السجل التجاري (نتحقق منه من وزارة التجارة)، وكمّل ملفك (الشعار والخدمات والأسعار ومناطق الخدمة) وأرسله. ما عندك سجل؟ سجّل كفني مستقل من صفحة «سجّل كفني» وتوثّق برقم جوالك.',
   'How do I list my company?',
   'Create a business account, enter your CR number (checked with the Ministry of Commerce), complete your profile (logo, services, prices and service areas) and submit it. No CR? Join as an independent technician and verify with your phone number.'),
  ('بعد ما يراجع فريقنا ملفك ويعتمده، ويوصلك إشعار وإيميل. الشركة تطلع بشرط إنها تقدم خدمة وحدة على الأقل.',
   'متى تطلع شركتي للعملاء؟',
   'بعد ما ترسل ملفك: أول ما يتوثّق سجلك التجاري (أو جوالك لو فني مستقل) ويكون ملفك مكتمل — فيه خدمة وحدة على الأقل — تطلع للعملاء تلقائيًا ويوصلك إشعار وإيميل.',
   'When will customers see my company?',
   'After you submit your profile: as soon as your CR (or your phone, for independent technicians) is verified and your profile is complete — with at least one service — you go live automatically and we notify you by email.')
)
UPDATE platform_settings
SET value = jsonb_set(value, '{items}', (
  SELECT jsonb_agg(
    CASE WHEN f.old_a IS NOT NULL
      THEN t.it || jsonb_build_object('qAr', f.q_ar, 'aAr', f.a_ar, 'qEn', f.q_en, 'aEn', f.a_en)
      ELSE t.it END ORDER BY t.ord)
  FROM jsonb_array_elements(value->'items') WITH ORDINALITY AS t(it, ord)
  LEFT JOIN fixes f ON f.old_a = t.it->>'aAr'))
WHERE key = 'site.faq' AND jsonb_typeof(value->'items') = 'array' AND jsonb_array_length(value->'items') > 0;

-- سؤال جديد للشركات: التسجيل بدون سجل تجاري (أكثر سؤال تكرر في تجربة المحاكاة)
UPDATE platform_settings
SET value = jsonb_set(value, '{items}', (value->'items') || jsonb_build_array(jsonb_build_object(
  'audience', 'companies',
  'qAr', 'أقدر أسجّل بدون سجل تجاري؟',
  'aAr', 'إيه، كفني مستقل: توثّق رقم جوالك برمز، ورقم وثيقة العمل الحر اختياري، وتوثيق هويتك يعطيك شارة زيادة. تستقبل الطلبات وتقدّم عروض أسعار مثل الشركات وتطلع بشارة «فني مستقل». البيع في فزعة ماركت للمنشآت اللي عندها سجل بس، والشراء متاح لك.',
  'qEn', 'Can I join without a commercial registration?',
  'aEn', 'Yes, as an independent technician: verify your phone with a code; a freelance document number is optional and verifying your ID adds a badge. You get requests and send quotes like companies, with an “Independent technician” badge. Selling on Fazaa Market is for businesses with a CR only — you can still buy.')))
WHERE key = 'site.faq' AND jsonb_typeof(value->'items') = 'array' AND jsonb_array_length(value->'items') > 0
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(value->'items') AS e(it) WHERE e.it->>'qAr' = 'أقدر أسجّل بدون سجل تجاري؟');
