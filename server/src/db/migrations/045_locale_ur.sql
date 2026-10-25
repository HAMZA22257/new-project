-- لغة ثالثة للواجهة: الأردو (الإيميلات والإشعارات لها بالإنجليزي)
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_locale_check;
ALTER TABLE users ADD CONSTRAINT users_locale_check CHECK (locale IN ('ar', 'en', 'ur'));
