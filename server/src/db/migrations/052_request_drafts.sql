-- مسودة الطلب: اللي كتبه العميل في نموذج الطلب ينحفظ (بدون الجوال والعنوان) — يرجع لو سكّر وفتح، ونذكّره مرة لو ما أرسل
CREATE TABLE request_drafts (
  user_id     integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  data        jsonb       NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  reminded_at timestamptz,
  PRIMARY KEY (user_id, company_id)
);
CREATE INDEX request_drafts_remind_idx ON request_drafts (updated_at) WHERE reminded_at IS NULL;
