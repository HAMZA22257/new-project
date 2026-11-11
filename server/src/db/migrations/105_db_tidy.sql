-- مراجعة العلاقات والقيود (2026-11-10): القاعدة سليمة، وهذي الفروقات الصغيرة اللي طلعت

-- 1) فني انشال من الفريق: نسبته ومبلغه كانوا بدون حدود (جدول الفريق نفسه عليه نفس الحدود من 066)
UPDATE company_ex_members SET pay_percent = LEAST(GREATEST(pay_percent, 0), 100), pay_fixed = LEAST(GREATEST(pay_fixed, 0), 10000)
WHERE pay_percent NOT BETWEEN 0 AND 100 OR pay_fixed NOT BETWEEN 0 AND 10000;
ALTER TABLE company_ex_members
  ADD CONSTRAINT company_ex_members_pay_percent_check CHECK (pay_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT company_ex_members_pay_fixed_check CHECK (pay_fixed >= 0 AND pay_fixed <= 10000);
-- كشف الفني وحذف حسابه: المفتاح يبدأ بالشركة، فالبحث بالفني كان يمشي على الجدول كله
CREATE INDEX IF NOT EXISTS company_ex_members_user_idx ON company_ex_members (user_id);

-- 2) عدّاد استعلامات واثق المدفوعة ما ينزل تحت الصفر
UPDATE wathq_usage SET paid = 0 WHERE paid < 0;
ALTER TABLE wathq_usage ADD CONSTRAINT wathq_usage_paid_check CHECK (paid >= 0);

-- 3) ملف 101 حاول يعمل فهرس باسم موجود من 085 (على الكود + العميل) فما انعمل شي: فهرس العميل لحاله باسم جديد
CREATE INDEX IF NOT EXISTS customer_coupon_uses_by_user_idx ON customer_coupon_uses (user_id);

-- 4) فهرس مكرر: (city_id) مغطّى بالفهرس الفريد (city_id, slug)
DROP INDEX IF EXISTS areas_city_idx;
