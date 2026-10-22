-- ربط رقم واتساب المالك بالموقع كجهاز مرتبط (زي واتساب ويب): الموقع يستقبل رسائل توثيق الشركات ويوثّقها تلقائيًا.
-- مفاتيح الجلسة تُحفظ مشفرة (AES-256-GCM بمفتاح مشتق من SECRET_KEY) — من يملكها يقرأ ويرسل من الرقم المربوط.
CREATE TABLE whatsapp_link_state (
  key        text PRIMARY KEY,
  value      text        NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
