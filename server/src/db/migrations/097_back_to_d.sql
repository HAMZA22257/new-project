-- صاحب الموقع رجع للشكل «د» (نعناعي + أصفر + Rubik) بعد ما جرّب «فخامة»: نرجّع الإعدادات اللي نقلتها 095 و 096 (اللي ما اتعدّل بعدها بس)
UPDATE platform_settings
SET value = value || '{"preset":"fazaa","brand":"#12b76a","pop":"#ff5a3c","sun":"#ffc53d","canvas":"#f5fbf8","font":"rubik","latinFont":"rubik"}'::jsonb
WHERE key = 'theme' AND value->>'preset' = 'fakhama' AND lower(coalesce(value->>'brand', '')) = '#15171a';

UPDATE platform_settings SET value = value
  || CASE WHEN value->>'heroBadgeAr' = 'كل شركة متحقق من سجلها التجاري' THEN jsonb_build_object('heroBadgeAr', 'شركات موثّقة بسجل تجاري', 'heroBadgeEn', 'Every business verified by commercial registration') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroTitleAr' = 'خدمات بيتك،' THEN jsonb_build_object('heroTitleAr', 'خرب شي؟', 'heroTitleEn', 'Something broke?') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroHighlightAr' = 'بأيدي ناس تثق فيهم.' THEN jsonb_build_object('heroHighlightAr', 'نفزع لك الحين.', 'heroHighlightEn', 'Help is on the way.') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroSubtitleAr' = 'قارن الشركات الموثّقة في حيّك بتقييمات حقيقية وأسعار واضحة، واطلب عرض سعر من أكثر من شركة بطلب واحد.' THEN jsonb_build_object('heroSubtitleAr', 'اكتب المشكلة بكلامك ويوصل طلبك لأفضل الشركات الموثّقة في حيّك. توصلك أسعارهم، توافق بضغطة، ويجيك الفني في موعدك.', 'heroSubtitleEn', 'Describe the problem in your own words and it reaches the best verified companies near you. Get their prices, approve with one tap, and the technician comes on time.') ELSE '{}'::jsonb END
WHERE key = 'content';
