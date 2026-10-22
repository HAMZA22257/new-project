-- تقوية الأمان قبل تشغيل الفلوس الحقيقية

-- 1) تأكيد الهوية من جديد للعمليات الحساسة (Step-up): وقت آخر تحقق بخطوتين داخل هذه الجلسة،
--    ورمز تأكيد يُرسل للبريد لهذه الجلسة فقط (بصمته فقط — لا يُحفظ الرمز نفسه).
ALTER TABLE sessions
  ADD COLUMN mfa_at timestamptz,
  ADD COLUMN stepup_code_hash text,
  ADD COLUMN stepup_sent_at timestamptz,
  ADD COLUMN stepup_attempts integer NOT NULL DEFAULT 0;

-- 2) سجلات التدقيق للإضافة فقط: لا تعديل ولا حذف لأي سطر حتى من داخل قاعدة البيانات.
--    الاستثناء الوحيد: تصفير actor_id تلقائيًا عند حذف مستخدم (ON DELETE SET NULL) مع بقاء باقي السطر كما هو.
CREATE FUNCTION protect_audit_rows() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.actor_id IS NOT NULL AND NEW.actor_id IS NULL
     AND (to_jsonb(NEW) - 'actor_id') = (to_jsonb(OLD) - 'actor_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit logs are append-only (% blocked on %)', TG_OP, TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION protect_audit_rows();
CREATE TRIGGER market_audit_logs_append_only BEFORE UPDATE OR DELETE ON market_audit_logs
  FOR EACH ROW EXECUTE FUNCTION protect_audit_rows();
