-- الواجهة «فخامة»: «خدمات بيتك، بأيدي ناس تثق فيهم.» — يبدّل النص الافتراضي القديم أو نص الشكل «د» بس (اللي كتبه صاحب الموقع بنفسه يبقى)
UPDATE platform_settings SET value = value
  || CASE WHEN value->>'heroBadgeAr' IN ('شركات موثّقة بسجل تجاري') THEN jsonb_build_object('heroBadgeAr', 'كل شركة متحقق من سجلها التجاري', 'heroBadgeEn', 'Every company is checked against its commercial registration') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroTitleAr' IN ('خرب شي؟', 'محتاج خدمة؟') THEN jsonb_build_object('heroTitleAr', 'خدمات بيتك،', 'heroTitleEn', 'Home services,') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroHighlightAr' IN ('نفزع لك الحين.', 'خلّ البحث على فزعة.') THEN jsonb_build_object('heroHighlightAr', 'بأيدي ناس تثق فيهم.', 'heroHighlightEn', 'by people you can trust.') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroSubtitleAr' IN ('اكتب المشكلة بكلامك ويوصل طلبك لأفضل الشركات الموثّقة في حيّك. توصلك أسعارهم، توافق بضغطة، ويجيك الفني في موعدك.') THEN jsonb_build_object('heroSubtitleAr', 'قارن الشركات الموثّقة في حيّك بتقييمات حقيقية وأسعار واضحة، واطلب عرض سعر من أكثر من شركة بطلب واحد.', 'heroSubtitleEn', 'Compare verified companies near you with genuine reviews and clear prices, and get quotes from several of them with one request.') ELSE '{}'::jsonb END
WHERE key = 'content';
