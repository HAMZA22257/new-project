-- حذف الحساب بالكامل لكل أنواع الحسابات (العميل، صاحب الشركة، الفني):
-- صفحة الشركة تنحذف (حالة deleted: ما تظهر في أي مكان ولا ترجع بـ"إعادة تفعيل")
ALTER TABLE companies DROP CONSTRAINT IF EXISTS companies_status_check;
ALTER TABLE companies ADD CONSTRAINT companies_status_check
  CHECK (status IN ('draft', 'submitted', 'under_review', 'verified', 'rejected', 'suspended', 'deleted'));
-- رقم السجل التجاري يتشال من الشركة المحذوفة (عشان نفس المنشأة تقدر تسجل من جديد)
ALTER TABLE companies ALTER COLUMN cr_number DROP NOT NULL;
