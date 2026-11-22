-- بداية نافذة محاولات الدخول الفاشلة: أكثر من 10 محاولات خلال 7 أيام تقفل الحساب
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_window_start timestamptz;
