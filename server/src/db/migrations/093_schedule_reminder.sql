-- طلب مقبول بدون موعد من يوم: نذكّر الشركة تحدد الموعد (مرة وحدة)
ALTER TABLE service_requests ADD COLUMN schedule_reminded_at timestamptz;
