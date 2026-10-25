-- رسايل صوتية (بصمة) في محادثة الطلب + موقع الفني المباشر وهو في الطريق للعميل
ALTER TABLE request_messages
  ADD COLUMN voice_key text UNIQUE,
  ADD COLUMN voice_mime text CHECK (voice_mime IN ('audio/webm', 'audio/ogg', 'audio/mp4')),
  ADD COLUMN voice_seconds smallint CHECK (voice_seconds BETWEEN 1 AND 120);

-- آخر موقع للفني (يتمسح تلقائيًا بعد يوم) — يشوفه العميل بس، وبس وهو "في الطريق"
ALTER TABLE service_requests
  ADD COLUMN tech_lat double precision CHECK (tech_lat BETWEEN 15 AND 33),
  ADD COLUMN tech_lng double precision CHECK (tech_lng BETWEEN 34 AND 57),
  ADD COLUMN tech_loc_at timestamptz;
