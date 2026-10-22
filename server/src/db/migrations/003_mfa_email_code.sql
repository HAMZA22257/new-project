-- رمز الدخول عبر البريد كبديل لتطبيق المصادقة في خطوة التحقق الثانية.
-- يُخزن بصمة HMAC للرمز فقط (لا يُخزن الرمز نفسه)، ومرتبط بمحاولة الدخول نفسها، وصالح 10 دقائق.
ALTER TABLE mfa_challenges ADD COLUMN email_code_hash text;
ALTER TABLE mfa_challenges ADD COLUMN email_code_sent_at timestamptz;
ALTER TABLE mfa_challenges ADD COLUMN email_code_expires_at timestamptz;
