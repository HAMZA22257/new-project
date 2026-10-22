-- صورة الحساب (بدل أول حرف من الاسم) — للعميل والشركة والفني
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar text;
