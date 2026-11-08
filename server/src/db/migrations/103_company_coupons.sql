-- أكواد خصم الشركة لعملائها (من مزايا Pro): الكود يخص الشركة، والخصم ينقص من مبلغها
ALTER TABLE customer_coupons ADD COLUMN company_id integer REFERENCES companies (id) ON DELETE CASCADE;
CREATE INDEX customer_coupons_company_idx ON customer_coupons (company_id) WHERE company_id IS NOT NULL;
ALTER TABLE service_requests ADD COLUMN pay_own_discount_halalas bigint NOT NULL DEFAULT 0 CHECK (pay_own_discount_halalas >= 0);

UPDATE plans SET
  description_ar = replace(description_ar, 'وسجل عملائك، والرد التلقائي، وExcel للمحاسب،', 'وسجل عملائك، والرد التلقائي، وأكواد خصم خاصة لعملائك، وExcel للمحاسب،'),
  description_en = replace(description_en, 'auto-reply, accountant Excel,', 'auto-reply, your own discount codes for customers, accountant Excel,'),
  updated_at = now()
WHERE code = 'pro_monthly';
