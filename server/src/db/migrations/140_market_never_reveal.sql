-- المالك (2026-12-05): ماركت ما يكشف بيانات التواصل أبدًا — حتى بعد اكتمال الصفقة
UPDATE platform_settings SET value = jsonb_set(value, '{contactReveal}', '"never"') WHERE key = 'market.settings' AND value ? 'contactReveal';
