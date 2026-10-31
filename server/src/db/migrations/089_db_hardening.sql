-- تقوية قاعدة البيانات (مراجعة شاملة للسكيما):
-- 1) فهارس ناقصة: البحث بالأسعار، صفحات الشركة، والحذف (حذف شركة أو إعلان أو تقييم كان يفحص جداول كاملة صف صف)
-- 2) قيود على المبالغ اللي كانت بدون حماية + الفاتورة لازم تطابق (قبل الضريبة + الضريبة = الإجمالي)
-- 3) سجل المحفظة والنقاط: الإشارة صح، بطاقة الهدية تنضاف مرة وحدة، الرصيد ما ينزل تحت الصفر، والسجل ما يتعدّل
-- كل قيد جديد قبله تنظيف للبيانات القديمة اللي ممكن تخالفه (لو موجودة)

-- ——— 1) فهارس ———

-- دليل الأسعار وصفحات "خدمة + مدينة + حي" (عامة ومحركات البحث تزورها كثير)
CREATE INDEX IF NOT EXISTS service_requests_quotes_idx ON service_requests (service_id, city_id, quoted_at) WHERE quote_amount IS NOT NULL;
-- إحصائيات الطلب حسب الخدمة والمدينة (لوحة الإدارة والحملات) + حماية حذف خدمة مستخدمة
CREATE INDEX IF NOT EXISTS service_requests_service_city_idx ON service_requests (service_id, city_id, created_at DESC);

-- حذف طلبات (مع حذف شركة من الإدارة): كل طلب ينحذف كان يفحص هذي الجداول كاملة
CREATE INDEX IF NOT EXISTS service_requests_forwarded_from_idx ON service_requests (forwarded_from) WHERE forwarded_from IS NOT NULL;
CREATE INDEX IF NOT EXISTS open_jobs_request_idx ON open_jobs (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS group_deal_members_request_idx ON group_deal_members (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS loyalty_ledger_request_idx ON loyalty_ledger (request_id) WHERE request_id IS NOT NULL;

-- صفحات الشركة (العروض، المستحقات، الزيارات الدورية...) + حذف شركة
CREATE INDEX IF NOT EXISTS company_offers_company_idx ON company_offers (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS request_payouts_company_idx ON request_payouts (company_id, status);
CREATE INDEX IF NOT EXISTS request_schedules_company_idx ON request_schedules (company_id);
CREATE INDEX IF NOT EXISTS request_schedules_customer_idx ON request_schedules (customer_id);
CREATE INDEX IF NOT EXISTS request_drafts_company_idx ON request_drafts (company_id);
CREATE INDEX IF NOT EXISTS customer_ratings_company_idx ON customer_ratings (company_id);
CREATE INDEX IF NOT EXISTS group_deals_company_idx ON group_deals (company_id);
CREATE INDEX IF NOT EXISTS question_answers_company_idx ON question_answers (company_id);
CREATE INDEX IF NOT EXISTS coupon_redemptions_company_idx ON coupon_redemptions (company_id);
CREATE INDEX IF NOT EXISTS market_flags_company_idx ON market_flags (company_id);
CREATE INDEX IF NOT EXISTS market_orders_buyer_company_idx ON market_orders (buyer_company_id, created_at DESC) WHERE buyer_company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS market_reports_company_idx ON market_reports (company_id) WHERE company_id IS NOT NULL;

-- حذف إعلان من السوق
CREATE INDEX IF NOT EXISTS market_order_items_listing_idx ON market_order_items (listing_id);
CREATE INDEX IF NOT EXISTS market_wanted_offers_listing_idx ON market_wanted_offers (listing_id);
CREATE INDEX IF NOT EXISTS market_reports_listing_idx ON market_reports (listing_id) WHERE listing_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS market_flags_listing_idx ON market_flags (listing_id) WHERE listing_id IS NOT NULL;

-- حذف تقييم أو صورة أعمال
CREATE INDEX IF NOT EXISTS reports_review_idx ON reports (review_id) WHERE review_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reports_portfolio_image_idx ON reports (portfolio_image_id) WHERE portfolio_image_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS portfolio_images_pair_idx ON portfolio_images (pair_of) WHERE pair_of IS NOT NULL;

-- رسائل المستخدم (حذف الحساب، تنزيل بياناتي، حد الرسائل)
CREATE INDEX IF NOT EXISTS request_messages_sender_idx ON request_messages (sender_id, created_at DESC);

-- ——— 2) المبالغ ———

-- أقل سعر للشركة (محسوب من أسعارها) ما يكون بالسالب
UPDATE companies SET min_price = NULL WHERE min_price < 0;
ALTER TABLE companies ADD CONSTRAINT companies_min_price_check CHECK (min_price >= 0);

-- المبلغ اللي وقّع عليه العميل نسخة من عرض السعر
UPDATE service_requests SET quote_signed_amount = quote_amount WHERE quote_signed_amount < 0;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_quote_signed_amount_check CHECK (quote_signed_amount >= 0);

-- خصم الكوبون ما يكون بالسالب، والجدول ياخذ مفتاح أساسي (الدفعة نفسها — كوبون واحد لكل دفعة)
UPDATE customer_coupon_uses SET discount = 0 WHERE discount < 0;
ALTER TABLE customer_coupon_uses ADD CONSTRAINT customer_coupon_uses_discount_check CHECK (discount >= 0);
ALTER TABLE customer_coupon_uses DROP CONSTRAINT customer_coupon_uses_payment_id_key;
ALTER TABLE customer_coupon_uses ADD CONSTRAINT customer_coupon_uses_pkey PRIMARY KEY (payment_id);

-- الفاتورة الضريبية: قبل الضريبة + الضريبة = الإجمالي (الإجمالي والضريبة هم اللي في رمز QR، فنصحح "قبل الضريبة" لو اختلف)
UPDATE invoices SET subtotal = total - vat_amount WHERE subtotal + vat_amount <> total AND total >= vat_amount;
ALTER TABLE invoices ADD CONSTRAINT invoices_total_matches_check CHECK (subtotal + vat_amount = total);

-- ——— 3) المحفظة والنقاط ———

-- الإشارة: الدفع ينقص الرصيد، والهدية والاسترجاع يزيدونه
ALTER TABLE wallet_ledger ADD CONSTRAINT wallet_ledger_sign_check CHECK ((reason = 'payment') = (amount_halalas < 0));
ALTER TABLE loyalty_ledger ADD CONSTRAINT loyalty_ledger_sign_check CHECK ((reason = 'redeem') = (points < 0));

-- بطاقة الهدية تنضاف للرصيد مرة وحدة بس
CREATE UNIQUE INDEX IF NOT EXISTS wallet_ledger_gift_once ON wallet_ledger (gift_card_id) WHERE reason = 'gift' AND gift_card_id IS NOT NULL;

-- الرصيد ما ينزل تحت الصفر — حتى لو دفعتين بنفس اللحظة (نفس القفل اللي يستخدمه كود الدفع لكل عميل)
CREATE OR REPLACE FUNCTION wallet_ledger_no_overdraft() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bal bigint;
BEGIN
  IF NEW.amount_halalas < 0 THEN
    PERFORM pg_advisory_xact_lock(73215401, NEW.user_id);
    SELECT COALESCE(SUM(amount_halalas), 0) INTO bal FROM wallet_ledger WHERE user_id = NEW.user_id;
    IF bal + NEW.amount_halalas < 0 THEN
      RAISE EXCEPTION 'wallet balance cannot go below zero (user %)', NEW.user_id USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER wallet_ledger_no_overdraft BEFORE INSERT ON wallet_ledger FOR EACH ROW EXECUTE FUNCTION wallet_ledger_no_overdraft();

CREATE OR REPLACE FUNCTION loyalty_ledger_no_overdraft() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bal bigint;
BEGIN
  IF NEW.points < 0 THEN
    PERFORM pg_advisory_xact_lock(73215400, NEW.user_id);
    SELECT COALESCE(SUM(points), 0) INTO bal FROM loyalty_ledger WHERE user_id = NEW.user_id;
    IF bal + NEW.points < 0 THEN
      RAISE EXCEPTION 'points balance cannot go below zero (user %)', NEW.user_id USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER loyalty_ledger_no_overdraft BEFORE INSERT ON loyalty_ledger FOR EACH ROW EXECUTE FUNCTION loyalty_ledger_no_overdraft();

-- السجل المالي ما يتعدّل: المبلغ وصاحبه والسبب والتاريخ ثابتين
-- (فك الربط بدفعة أو طلب انحذف مسموح — هذا شغل المفاتيح الأجنبية نفسها)
CREATE OR REPLACE FUNCTION ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  links text[] := ARRAY['payment_id', 'gift_card_id', 'request_id'];
  k text;
BEGIN
  IF to_jsonb(NEW) - links IS DISTINCT FROM to_jsonb(OLD) - links THEN
    RAISE EXCEPTION '% rows cannot be edited', TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  FOREACH k IN ARRAY links LOOP
    IF to_jsonb(NEW) ->> k IS NOT NULL AND to_jsonb(NEW) ->> k IS DISTINCT FROM to_jsonb(OLD) ->> k THEN
      RAISE EXCEPTION '% links can only be cleared', TG_TABLE_NAME USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
CREATE TRIGGER wallet_ledger_immutable BEFORE UPDATE ON wallet_ledger FOR EACH ROW EXECUTE FUNCTION ledger_immutable();
CREATE TRIGGER loyalty_ledger_immutable BEFORE UPDATE ON loyalty_ledger FOR EACH ROW EXECUTE FUNCTION ledger_immutable();
