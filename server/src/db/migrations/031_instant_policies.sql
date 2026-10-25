-- الحجز الفوري: أيام إجازة محددة، سياسة الإلغاء المتأخر، وتذكير الشركات تفعّله
-- أيام ما تستقبل فيها حجز فوري (عيد، مشغول...) — بدون ما تقفل الشركة كلها
ALTER TABLE companies ADD COLUMN IF NOT EXISTS instant_blocked_dates date[] NOT NULL DEFAULT '{}';
-- تذكير "فعّل الحجز الفوري" ينرسل مرة وحدة
ALTER TABLE companies ADD COLUMN IF NOT EXISTS instant_tip_at timestamptz;
-- العميل لغى حجز فوري قبل الموعد بأقل من 24 ساعة
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS late_cancelled boolean NOT NULL DEFAULT false;
