-- الشركات (الجولة 8):
--  13) قائمة أسعار وباقات: وش تشمل كل باقة، والعميل يطلبها على طول (تنحفظ الباقة وسعرها مع الطلب)
--  14) شارة "يرد خلال ساعة": متوسط سرعة الرد يتحسب تلقائيًا
--  15) وضع الإجازة: الطلبات توقف لين تاريخ معيّن
--  16) حسابات الموظفين (الفنيين): صاحب الشركة يضيفهم ويوزّع الطلبات عليهم
--  17) عرض سعر بالبنود والضريبة (يتطبع PDF بلوجو الشركة)
--  18) سجل العملاء: ملاحظات الشركة عن كل عميل
--  19) صور "قبل وبعد" في معرض الأعمال
--  20) QR للشركة: نعدّ الزيارات اللي جت منه

ALTER TABLE prices ADD COLUMN IF NOT EXISTS includes text CHECK (char_length(includes) <= 200);

ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS package_label  text CHECK (char_length(package_label) <= 200),
  ADD COLUMN IF NOT EXISTS package_amount numeric(12,2) CHECK (package_amount >= 0),
  ADD COLUMN IF NOT EXISTS quote_items    jsonb;

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS response_minutes   integer CHECK (response_minutes >= 0),
  ADD COLUMN IF NOT EXISTS response_sample    integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS vacation_until     date,
  ADD COLUMN IF NOT EXISTS vacation_note      text CHECK (char_length(vacation_note) <= 200),
  ADD COLUMN IF NOT EXISTS vat_number         text CHECK (vat_number ~ '^3[0-9]{13}3$');

-- حسابات الموظفين: دور جديد "staff" (فني تابع لشركة — يشوف الطلبات اللي انوزعت عليه بس)
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'users'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('customer', 'company', 'admin', 'staff'));

CREATE TABLE IF NOT EXISTS company_members (
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id    integer     NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  role       text        NOT NULL DEFAULT 'technician' CHECK (role IN ('technician')),
  title      text        CHECK (char_length(title) <= 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS company_customer_notes (
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  note        text        NOT NULL CHECK (char_length(note) <= 2000),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, customer_id)
);

-- "قبل وبعد": صورة "بعد" تشير لصورة "قبل" الخاصة فيها
ALTER TABLE portfolio_images ADD COLUMN IF NOT EXISTS pair_of integer REFERENCES portfolio_images (id) ON DELETE SET NULL;

-- زيارات صفحة الشركة من الـ QR المطبوع
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'company_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%type%'
  LOOP
    EXECUTE format('ALTER TABLE company_events DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE company_events ADD CONSTRAINT company_events_type_check
  CHECK (type IN ('view', 'call', 'whatsapp', 'website', 'email', 'save', 'qr', 'widget'));
