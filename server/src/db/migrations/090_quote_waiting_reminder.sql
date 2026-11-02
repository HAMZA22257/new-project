-- عرض سعر ينتظر رد العميل من يومين: نذكّره مرة وحدة («وافق بضغطة أو اقترح سعر ثاني»)
ALTER TABLE service_requests ADD COLUMN quote_wait_reminded_at timestamptz;
