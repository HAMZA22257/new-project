-- إصلاح: قاعدة صاحب الموقع فقدت عمود "الفني المسؤول" (من 016) — تذكير المواعيد وصفحات الفنيين كانت تطيح.
-- ما يسوي شي لو العمود موجود
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS assigned_to integer REFERENCES users (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS service_requests_assigned_idx ON service_requests (assigned_to, status) WHERE assigned_to IS NOT NULL;
