-- "رمز الوصول": العميل عنده رمز من 4 أرقام، والفني يدخله لما يوصل — يثبت إنه وصل فعلًا ويبدأ الشغل
ALTER TABLE service_requests
  ADD COLUMN arrival_code     text CHECK (arrival_code ~ '^\d{4}$'),
  ADD COLUMN arrived_at       timestamptz,
  ADD COLUMN arrival_attempts smallint NOT NULL DEFAULT 0;
