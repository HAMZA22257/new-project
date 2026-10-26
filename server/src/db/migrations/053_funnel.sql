-- "فين الناس بتقف": عدّاد يومي لكل خطوة (زيارة ← بحث ← صفحة شركة ← فتح نموذج الطلب ← إرسال) — أرقام بس، بدون أي بيانات شخصية
CREATE TABLE funnel_daily (
  day   date    NOT NULL,
  step  text    NOT NULL CHECK (step IN ('visit', 'search', 'company_view', 'request_form', 'request_sent')),
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day, step)
);
