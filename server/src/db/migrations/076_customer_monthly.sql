-- تقرير العميل الشهري (إيميل): صرفت كم، وفّرت كم، نقاطك، وصيانات قادمة — يقدر يوقفه من ملفه
ALTER TABLE users
  ADD COLUMN monthly_report       boolean NOT NULL DEFAULT true,
  ADD COLUMN monthly_report_month text CHECK (monthly_report_month ~ '^\d{4}-\d{2}$');
