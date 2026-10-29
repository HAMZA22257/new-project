-- الإكرامية: المبلغ المدفوع ممكن يزيد على سعر الطلب بقيمة الإكرامية
ALTER TABLE request_payments DROP CONSTRAINT IF EXISTS request_payments_gross_halalas_check;
ALTER TABLE request_payments ADD CONSTRAINT request_payments_gross_halalas_check CHECK (gross_halalas + tip_halalas >= amount_halalas);
