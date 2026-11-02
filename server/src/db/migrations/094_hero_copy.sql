-- الواجهة الجديدة (الشكل «د»): عنوان «خرب شي؟ نفزع لك الحين.» — نبدّل النص القديم بس لو صاحب الموقع ما غيّره
UPDATE platform_settings SET value = value
  || CASE WHEN value->>'heroTitleAr' = 'محتاج خدمة؟' THEN jsonb_build_object('heroTitleAr', 'خرب شي؟', 'heroTitleEn', 'Something broke?') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroHighlightAr' = 'خلّ البحث على فزعة.' THEN jsonb_build_object('heroHighlightAr', 'نفزع لك الحين.', 'heroHighlightEn', 'Help is on the way.') ELSE '{}'::jsonb END
  || CASE WHEN value->>'heroSubtitleAr' = 'دوّر على الشركات ومقدمي الخدمات في مدينتك وحيّك، قارن الأسعار والتقييمات وشارات التوثيق، واختر اللي يناسبك.' THEN jsonb_build_object('heroSubtitleAr', 'اكتب المشكلة بكلامك ويوصل طلبك لأفضل الشركات الموثّقة في حيّك. توصلك أسعارهم، توافق بضغطة، ويجيك الفني في موعدك.', 'heroSubtitleEn', 'Describe the problem in your own words and it reaches the best verified companies near you. Get their prices, approve with one tap, and the technician comes on time.') ELSE '{}'::jsonb END
WHERE key = 'content';
