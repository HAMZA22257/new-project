-- كم سؤال راح للذكاء الاصطناعي في اليوم (حد يومي) — في القاعدة عشان ما يرجع صفر لما يعيد تشغيل الخادم
CREATE TABLE ai_usage (
  day   date    PRIMARY KEY,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0)
);
