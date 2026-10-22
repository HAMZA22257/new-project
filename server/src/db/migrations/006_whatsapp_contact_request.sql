-- توثيق رقم الشركة برسالة واتساب ترسلها الشركة من رقمها إلى رقم واتساب فزعة (بدون أي مزود أو حساب مطوّر).
-- outbound = رمز أرسلناه نحن للشركة (SMS/واتساب API) وتكتبه هي، whatsapp_inbound = رمز ترسله الشركة لنا وتؤكده الإدارة.
ALTER TABLE phone_otps ADD COLUMN channel text NOT NULL DEFAULT 'outbound' CHECK (channel IN ('outbound', 'whatsapp_inbound'));
CREATE INDEX phone_otps_inbound_pending_idx ON phone_otps (company_id) WHERE channel = 'whatsapp_inbound' AND consumed_at IS NULL;
