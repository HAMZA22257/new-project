-- 1) أسعار فزعة Pro الجديدة (طلب المالك): الشهري 150 ريال بدل 100، والسنوي يبقى 700 ريال.
--    تُحدَّث فقط إن كان السعر ما زال الافتراضي القديم (لا نلغي سعرًا غيّره المالك من لوحة الإدارة).
UPDATE plans SET price_halalas = 15000, updated_at = now() WHERE code = 'pro_monthly' AND price_halalas = 10000;
UPDATE plans SET
  description_ar = 'كل مزايا Pro بدفعة واحدة في السنة — توفّر أكثر من نصف قيمة الاشتراك الشهري.',
  description_en = 'All Pro features with one payment a year — save more than half of the monthly price.',
  updated_at = now()
WHERE code = 'pro_yearly' AND description_ar = 'كل مزايا Pro بسعر مخفّض عند الدفع سنويًا.';

-- 2) التحويل البنكي كطريقة دفع لاشتراكات الشركات (تعمل حتى قبل ربط بوابة الدفع الإلكتروني):
--    الشركة تحوّل لحساب فزعة وتُدخل اسم المحوِّل ورقم العملية، والإدارة تؤكد بضغطة فيتفعّل الاشتراك تلقائيًا.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'payments'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%provider%'
  LOOP
    EXECUTE format('ALTER TABLE payments DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE payments ADD CONSTRAINT payments_provider_check CHECK (provider IN ('moyasar', 'manual', 'bank_transfer'));

ALTER TABLE payments
  ADD COLUMN payer_name      text,
  ADD COLUMN payer_reference text,
  ADD COLUMN reviewed_by     integer REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN reviewed_at     timestamptz;

-- تحويل واحد بانتظار التأكيد لكل شركة في نفس الوقت
CREATE UNIQUE INDEX payments_one_pending_transfer ON payments (company_id) WHERE provider = 'bank_transfer' AND status = 'pending';
