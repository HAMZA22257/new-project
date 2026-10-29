-- تقويم الشركة: رابط خاص (سري) تضيفه في تقويم الجوال (قوقل/آبل) وتطلع فيه كل المواعيد لحالها
ALTER TABLE users ADD COLUMN calendar_token text UNIQUE CHECK (calendar_token ~ '^[a-f0-9]{40}$');
