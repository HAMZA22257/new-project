-- صاحب الموقع رجّع الشكل القديم (قبل «د» و«فخامة»): نرجّع نصوص الواجهة القديمة (اللي ما اتعدّلت بعدها بس)،
-- وأي ثيم محفوظ على «فخامة» يرجع للنعناعي الافتراضي
UPDATE platform_settings
SET value = value || '{"preset":"fazaa","brand":"#12b76a","pop":"#ff5a3c","sun":"#ffc53d","canvas":"#f5fbf8","font":"rubik","latinFont":"rubik"}'::jsonb
WHERE key = 'theme' AND value->>'preset' = 'fakhama';

UPDATE platform_settings SET value = value
  || CASE WHEN value->>'heroBadgeAr' = 'كل شركة متحقق من سجلها التجاري' THEN jsonb_build_object('heroBadgeAr', 'شركات موثّقة بسجل تجاري', 'heroBadgeEn', 'Every business verified by commercial registration') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroTitleAr' IN ('خرب شي؟', 'خدمات بيتك،') THEN jsonb_build_object('heroTitleAr', 'محتاج خدمة؟', 'heroTitleEn', 'Need something done?') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroHighlightAr' IN ('نفزع لك الحين.', 'بأيدي ناس تثق فيهم.') THEN jsonb_build_object('heroHighlightAr', 'خلّ البحث على فزعة.', 'heroHighlightEn', 'Fazaa has you covered.') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroSubtitleAr' IN ('اكتب المشكلة بكلامك ويوصل طلبك لأفضل الشركات الموثّقة في حيّك. توصلك أسعارهم، توافق بضغطة، ويجيك الفني في موعدك.', 'قارن الشركات الموثّقة في حيّك بتقييمات حقيقية وأسعار واضحة، واطلب عرض سعر من أكثر من شركة بطلب واحد.') THEN jsonb_build_object('heroSubtitleAr', 'دوّر على الشركات ومقدمي الخدمات في مدينتك وحيّك، قارن الأسعار والتقييمات وشارات التوثيق، واختر اللي يناسبك.', 'heroSubtitleEn', 'Find trusted, verified service companies in your city. Compare prices, reviews and credentials — then choose the one that’s right for you.') ELSE '{}'::jsonb END
WHERE key = 'content';
