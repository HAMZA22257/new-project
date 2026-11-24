-- التجربة المجانية مرة وحدة لكل سجل تجاري: حذف الحساب يمسح رقم السجل من الشركة، فنحفظ بصمته هنا
-- (عشان «احذف وسجّل من جديد» ما يعطي تجربة ثانية أو مكافأة دعوة ثانية)
CREATE TABLE IF NOT EXISTS trial_crs (
  cr_hash  text        PRIMARY KEY,
  used_at  timestamptz NOT NULL DEFAULT now()
);
