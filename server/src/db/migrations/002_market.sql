-- صلّح Market — سوق الفائض والمواد بين المنشآت (B2B)
-- يعيد استخدام users و companies (التحقق من المنشأة) و notifications و audit_logs و platform_settings الموجودة.
-- كل المبالغ بالهللة (bigint) — العمولة ومبلغ البائع تُحسب في الخادم فقط ويتحقق منها قيد في قاعدة البيانات.

-- ═════════════════════════ إيقاف المشاركة في السوق (بدون إيقاف الحساب كاملًا) ═════════════════════════
ALTER TABLE companies ADD COLUMN market_suspended_at timestamptz;
ALTER TABLE companies ADD COLUMN market_suspension_reason text;
ALTER TABLE users ADD COLUMN market_suspended_at timestamptz;
ALTER TABLE users ADD COLUMN market_suspension_reason text;

-- ═════════════════════════ التصنيفات والمواد الممنوعة ═════════════════════════

-- مستويان: تصنيف رئيسي (parent_id = NULL) ونوع مادة تحته (مثال: معادن ← حديد)
CREATE TABLE market_categories (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id      integer     REFERENCES market_categories (id) ON DELETE RESTRICT,
  slug           text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
  name_ar        text        NOT NULL CHECK (char_length(name_ar) BETWEEN 2 AND 60),
  name_en        text        NOT NULL CHECK (char_length(name_en) BETWEEN 2 AND 60),
  description_ar text,
  description_en text,
  icon           text        NOT NULL DEFAULT 'package',
  sort_order     integer     NOT NULL DEFAULT 0,
  is_active      boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX market_categories_parent_idx ON market_categories (parent_id, sort_order);

-- كلمات ممنوعة يديرها المالك: block = رفض فوري، review = يحتاج مراجعة الإدارة قبل النشر
CREATE TABLE market_prohibited_terms (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  term       text        NOT NULL CHECK (char_length(term) BETWEEN 2 AND 60),
  term_norm  text        NOT NULL UNIQUE,
  action     text        NOT NULL DEFAULT 'block' CHECK (action IN ('block', 'review')),
  reason_ar  text,
  reason_en  text,
  is_active  boolean     NOT NULL DEFAULT true,
  created_by integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ═════════════════════════ حساب استلام المستحقات (IBAN مشفّر) ═════════════════════════
CREATE TABLE market_payout_accounts (
  company_id       integer     PRIMARY KEY REFERENCES companies (id) ON DELETE CASCADE,
  beneficiary_name text        NOT NULL CHECK (char_length(beneficiary_name) BETWEEN 2 AND 150),
  bank_name        text        CHECK (char_length(bank_name) <= 80),
  iban_enc         text        NOT NULL,
  iban_last4       text        NOT NULL CHECK (iban_last4 ~ '^[0-9]{4}$'),
  status           text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  review_note      text,
  reviewed_by      integer     REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_payout_accounts_status_idx ON market_payout_accounts (status);

-- ═════════════════════════ الإعلانات ═════════════════════════

-- draft → pending_review → published | rejected ; published ⇄ paused ; published → sold_out (تلقائي) ; أي حالة → removed (الإدارة)
CREATE TABLE market_listings (
  id                 integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id         integer       NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  created_by         integer       REFERENCES users (id) ON DELETE SET NULL,
  category_id        integer       NOT NULL REFERENCES market_categories (id) ON DELETE RESTRICT,
  title              text          NOT NULL CHECK (char_length(title) BETWEEN 4 AND 120),
  material           text          CHECK (char_length(material) <= 80),
  description        text          NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  condition          text          NOT NULL CHECK (condition IN ('new', 'like_new', 'used', 'refurbished', 'scrap')),
  grade              text          CHECK (char_length(grade) <= 60),
  specs              jsonb         NOT NULL DEFAULT '[]',
  unit               text          NOT NULL CHECK (unit IN ('kg', 'ton', 'piece', 'meter', 'm2', 'm3', 'liter', 'roll', 'pallet', 'box', 'set', 'lot')),
  quantity_available numeric(14,3) NOT NULL CHECK (quantity_available >= 0),
  min_order_qty      numeric(14,3) NOT NULL CHECK (min_order_qty > 0),
  unit_price_halalas bigint        NOT NULL CHECK (unit_price_halalas > 0),
  price_negotiable   boolean       NOT NULL DEFAULT false,
  vat_included       boolean       NOT NULL DEFAULT true,
  city_id            integer       NOT NULL REFERENCES cities (id) ON DELETE RESTRICT,
  area_id            integer       REFERENCES areas (id) ON DELETE SET NULL,
  pickup_available   boolean       NOT NULL DEFAULT true,
  delivery_available boolean       NOT NULL DEFAULT false,
  delivery_notes     text          CHECK (char_length(delivery_notes) <= 500),
  pickup_address     text          CHECK (char_length(pickup_address) <= 300),
  available_from     date,
  available_until    date,
  status             text          NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'pending_review', 'published', 'rejected', 'paused', 'sold_out', 'removed')),
  status_reason      text,
  flagged_terms      jsonb,
  submitted_at       timestamptz,
  published_at       timestamptz,
  reviewed_by        integer       REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at        timestamptz,
  search_text        text          NOT NULL DEFAULT '',
  views              integer       NOT NULL DEFAULT 0 CHECK (views >= 0),
  created_at         timestamptz   NOT NULL DEFAULT now(),
  updated_at         timestamptz   NOT NULL DEFAULT now(),
  CHECK (pickup_available OR delivery_available),
  CHECK (available_until IS NULL OR available_from IS NULL OR available_until >= available_from),
  CHECK (jsonb_typeof(specs) = 'array')
);
CREATE INDEX market_listings_public_idx ON market_listings (published_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX market_listings_company_idx ON market_listings (company_id, status, updated_at DESC);
CREATE INDEX market_listings_category_idx ON market_listings (category_id) WHERE status = 'published';
CREATE INDEX market_listings_city_idx ON market_listings (city_id) WHERE status = 'published';
CREATE INDEX market_listings_price_idx ON market_listings (unit_price_halalas) WHERE status = 'published';
CREATE INDEX market_listings_review_idx ON market_listings (submitted_at) WHERE status = 'pending_review';
DO $$
BEGIN
  CREATE INDEX market_listings_search_trgm_idx ON market_listings USING gin (search_text gin_trgm_ops);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'trigram index skipped: %', SQLERRM;
END $$;

CREATE TABLE market_listing_images (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id  integer     NOT NULL REFERENCES market_listings (id) ON DELETE CASCADE,
  storage_key text        NOT NULL UNIQUE,
  width       integer,
  height      integer,
  sort_order  integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_listing_images_listing_idx ON market_listing_images (listing_id, sort_order, id);

-- شهادات ومواصفات (ملفات خاصة تُعرض للمستخدمين المسجلين فقط عبر الخادم)
CREATE TABLE market_listing_documents (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id  integer     NOT NULL REFERENCES market_listings (id) ON DELETE CASCADE,
  title       text        NOT NULL CHECK (char_length(title) BETWEEN 2 AND 80),
  storage_key text        NOT NULL UNIQUE,
  mime        text        NOT NULL CHECK (mime IN ('application/pdf', 'image/webp')),
  size_bytes  integer     NOT NULL CHECK (size_bytes > 0),
  sha256      text        NOT NULL,
  scan_status text        NOT NULL DEFAULT 'not_scanned' CHECK (scan_status IN ('clean', 'not_scanned')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_listing_documents_listing_idx ON market_listing_documents (listing_id);

CREATE TABLE market_favorites (
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  listing_id integer     NOT NULL REFERENCES market_listings (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX market_favorites_listing_idx ON market_favorites (listing_id);

-- ═════════════════════════ المحادثات الداخلية ═════════════════════════
-- محادثة واحدة لكل (مشترٍ، إعلان). لا تُكشف أرقام أو بريد الطرفين قبل اكتمال الصفقة.
CREATE TABLE market_threads (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id          integer     NOT NULL REFERENCES market_listings (id) ON DELETE CASCADE,
  company_id          integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  buyer_id            integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status              text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  last_message_at     timestamptz NOT NULL DEFAULT now(),
  buyer_last_read_at  timestamptz,
  seller_last_read_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, buyer_id)
);
CREATE INDEX market_threads_buyer_idx ON market_threads (buyer_id, last_message_at DESC);
CREATE INDEX market_threads_company_idx ON market_threads (company_id, last_message_at DESC);

-- ═════════════════════════ الطلبات (آلة الحالات في الخادم) ═════════════════════════
-- inquiry → order_created → payment_pending → paid → processing → ready → delivered → completed → paid_out
-- + cancelled | refunded | disputed
CREATE TABLE market_orders (
  id                          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                         text          NOT NULL UNIQUE CHECK (ref ~ '^MK-[23456789A-HJKMNP-Z]{8}$'),
  listing_id                  integer       NOT NULL REFERENCES market_listings (id) ON DELETE RESTRICT,
  company_id                  integer       NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  buyer_id                    integer       NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  buyer_company_id            integer       REFERENCES companies (id) ON DELETE SET NULL,
  thread_id                   integer       REFERENCES market_threads (id) ON DELETE SET NULL,
  status                      text          NOT NULL DEFAULT 'inquiry' CHECK (status IN (
                                'inquiry', 'order_created', 'payment_pending', 'paid', 'processing', 'ready', 'delivered',
                                'completed', 'paid_out', 'cancelled', 'refunded', 'disputed')),
  status_before_dispute       text,
  quantity                    numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit                        text          NOT NULL,
  proposed_unit_price_halalas bigint        CHECK (proposed_unit_price_halalas > 0),
  unit_price_halalas          bigint        NOT NULL CHECK (unit_price_halalas > 0),
  subtotal_halalas            bigint        NOT NULL CHECK (subtotal_halalas > 0),
  delivery_fee_halalas        bigint        NOT NULL DEFAULT 0 CHECK (delivery_fee_halalas >= 0),
  total_halalas               bigint        NOT NULL CHECK (total_halalas > 0),
  commission_rate_bp          integer       CHECK (commission_rate_bp BETWEEN 0 AND 5000),
  commission_halalas          bigint        CHECK (commission_halalas >= 0),
  processing_fee_halalas      bigint        CHECK (processing_fee_halalas >= 0),
  seller_amount_halalas       bigint        CHECK (seller_amount_halalas >= 0),
  refunded_halalas            bigint        NOT NULL DEFAULT 0 CHECK (refunded_halalas >= 0),
  currency                    text          NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  payment_status              text          NOT NULL DEFAULT 'unpaid'
                              CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'partially_refunded', 'refunded')),
  fulfillment                 text          NOT NULL CHECK (fulfillment IN ('pickup', 'delivery')),
  delivery_city_id            integer       REFERENCES cities (id) ON DELETE RESTRICT,
  delivery_area_id            integer       REFERENCES areas (id) ON DELETE SET NULL,
  delivery_address            text          CHECK (char_length(delivery_address) <= 300),
  buyer_note                  text          CHECK (char_length(buyer_note) <= 1000),
  seller_note                 text          CHECK (char_length(seller_note) <= 1000),
  quantity_reserved           boolean       NOT NULL DEFAULT false,
  payment_due_at              timestamptz,
  confirmed_at                timestamptz,
  paid_at                     timestamptz,
  processing_at               timestamptz,
  ready_at                    timestamptz,
  delivered_at                timestamptz,
  auto_complete_at            timestamptz,
  completed_at                timestamptz,
  paid_out_at                 timestamptz,
  cancelled_at                timestamptz,
  refunded_at                 timestamptz,
  cancelled_by                text          CHECK (cancelled_by IN ('buyer', 'seller', 'admin', 'system')),
  cancel_reason               text,
  created_at                  timestamptz   NOT NULL DEFAULT now(),
  updated_at                  timestamptz   NOT NULL DEFAULT now(),
  CHECK (total_halalas = subtotal_halalas + delivery_fee_halalas),
  CHECK (refunded_halalas <= total_halalas),
  -- العمولة ومبلغ البائع متسقان دائمًا مع المبلغ الإجمالي والمسترد (لا يمكن التلاعب بأحدهما منفردًا)
  CHECK ((commission_halalas IS NULL) = (seller_amount_halalas IS NULL)),
  CHECK (seller_amount_halalas IS NULL OR seller_amount_halalas = total_halalas - refunded_halalas - commission_halalas),
  CHECK (fulfillment = 'pickup' OR delivery_city_id IS NOT NULL),
  CHECK (status <> 'disputed' OR status_before_dispute IS NOT NULL)
);
CREATE INDEX market_orders_buyer_idx ON market_orders (buyer_id, created_at DESC);
CREATE INDEX market_orders_company_idx ON market_orders (company_id, status, created_at DESC);
CREATE INDEX market_orders_status_idx ON market_orders (status, created_at DESC);
CREATE INDEX market_orders_listing_idx ON market_orders (listing_id);
CREATE INDEX market_orders_due_idx ON market_orders (payment_due_at) WHERE status IN ('order_created', 'payment_pending');
CREATE INDEX market_orders_autocomplete_idx ON market_orders (auto_complete_at) WHERE status = 'delivered';

CREATE TABLE market_order_items (
  id                 integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id           integer       NOT NULL REFERENCES market_orders (id) ON DELETE CASCADE,
  listing_id         integer       NOT NULL REFERENCES market_listings (id) ON DELETE RESTRICT,
  title              text          NOT NULL,
  material           text,
  condition          text          NOT NULL,
  unit               text          NOT NULL,
  quantity           numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_price_halalas bigint        NOT NULL CHECK (unit_price_halalas > 0),
  line_total_halalas bigint        NOT NULL CHECK (line_total_halalas > 0),
  created_at         timestamptz   NOT NULL DEFAULT now(),
  updated_at         timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX market_order_items_order_idx ON market_order_items (order_id);

-- رسائل المحادثة (يمكن ربط الرسالة بطلب). الرسالة المخفية من الإدارة تبقى للتدقيق
CREATE TABLE market_messages (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thread_id   integer     NOT NULL REFERENCES market_threads (id) ON DELETE CASCADE,
  sender_id   integer     REFERENCES users (id) ON DELETE SET NULL,
  sender_side text        NOT NULL CHECK (sender_side IN ('buyer', 'seller', 'system')),
  body        text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  order_id    integer     REFERENCES market_orders (id) ON DELETE SET NULL,
  hidden_at   timestamptz,
  hidden_by   integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_messages_thread_idx ON market_messages (thread_id, id);
CREATE INDEX market_messages_sender_idx ON market_messages (sender_id, created_at DESC);

-- ═════════════════════════ المدفوعات والسجل المالي والمستحقات ═════════════════════════

-- charge = دفع المشتري (ميسّر أو تحويل بنكي تؤكده الإدارة) ، refund = استرداد للمشتري
CREATE TABLE market_payments (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                 text        NOT NULL UNIQUE CHECK (ref ~ '^MP-[23456789A-HJKMNP-Z]{10}$'),
  order_id            integer     NOT NULL REFERENCES market_orders (id) ON DELETE RESTRICT,
  user_id             integer     REFERENCES users (id) ON DELETE SET NULL,
  kind                text        NOT NULL CHECK (kind IN ('charge', 'refund')),
  amount_halalas      bigint      NOT NULL CHECK (amount_halalas > 0),
  currency            text        NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  status              text        NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled', 'succeeded')),
  provider            text        NOT NULL CHECK (provider IN ('moyasar', 'bank_transfer')),
  provider_id         text,
  provider_payment_id text,
  checkout_url        text,
  test_mode           boolean     NOT NULL DEFAULT false,
  fee_halalas         bigint      CHECK (fee_halalas >= 0),
  failure_reason      text,
  reference           text,
  note                text,
  recorded_by         integer     REFERENCES users (id) ON DELETE SET NULL,
  parent_payment_id   integer     REFERENCES market_payments (id) ON DELETE RESTRICT,
  -- true = الدفعة طُبقت على الطلب. الدفعة التي تصل بعد إلغاء الطلب أو مكررة تبقى false وتُسترد تلقائيًا
  applied             boolean     NOT NULL DEFAULT false,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'charge' OR status IN ('pending', 'succeeded', 'failed')),
  CHECK (kind = 'refund' OR status <> 'succeeded')
);
CREATE INDEX market_payments_order_idx ON market_payments (order_id, id);
CREATE INDEX market_payments_status_idx ON market_payments (kind, status, created_at DESC);
CREATE UNIQUE INDEX market_payments_provider_key ON market_payments (provider, provider_id) WHERE provider_id IS NOT NULL AND kind = 'charge';
-- استرداد واحد قيد التنفيذ لكل طلب في نفس الوقت (منع الاسترداد المكرر من طلبين متزامنين)
-- (الدفع المكرر لنفس الطلب يُكتشف في الخادم ويُسترد تلقائيًا ويُسجل كنشاط مشبوه)
CREATE UNIQUE INDEX market_payments_one_pending_refund_key ON market_payments (order_id) WHERE kind = 'refund' AND status = 'pending';

CREATE TABLE market_payouts (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id         integer     NOT NULL UNIQUE REFERENCES market_orders (id) ON DELETE RESTRICT,
  company_id       integer     NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  amount_halalas   bigint      NOT NULL CHECK (amount_halalas >= 0),
  status           text        NOT NULL DEFAULT 'pending' CHECK (status IN ('on_hold', 'pending', 'paid', 'cancelled')),
  hold_reason      text,
  method           text        NOT NULL DEFAULT 'bank_transfer' CHECK (method IN ('bank_transfer')),
  beneficiary_name text,
  iban_last4       text,
  reference        text,
  processed_by     integer     REFERENCES users (id) ON DELETE SET NULL,
  paid_at          timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'paid' OR (reference IS NOT NULL AND paid_at IS NOT NULL))
);
CREATE INDEX market_payouts_status_idx ON market_payouts (status, created_at);
CREATE INDEX market_payouts_company_idx ON market_payouts (company_id, created_at DESC);

-- السجل المالي لكل طلب (قيود غير قابلة للتعديل): دفع المشتري، الاسترداد، العمولة، رسوم البوابة، مستحق البائع
CREATE TABLE market_transactions (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id       integer     NOT NULL REFERENCES market_orders (id) ON DELETE RESTRICT,
  type           text        NOT NULL CHECK (type IN ('buyer_payment', 'refund', 'commission', 'processing_fee', 'seller_payout')),
  amount_halalas bigint      NOT NULL CHECK (amount_halalas >= 0),
  payment_id     integer     REFERENCES market_payments (id) ON DELETE RESTRICT,
  payout_id      integer     REFERENCES market_payouts (id) ON DELETE RESTRICT,
  note           text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_transactions_order_idx ON market_transactions (order_id, id);
CREATE INDEX market_transactions_type_idx ON market_transactions (type, created_at);
-- عمولة واحدة فقط لكل طلب
CREATE UNIQUE INDEX market_transactions_one_commission_key ON market_transactions (order_id) WHERE type = 'commission';

-- ═════════════════════════ النزاعات ═════════════════════════
CREATE TABLE market_disputes (
  id                       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                      text        NOT NULL UNIQUE CHECK (ref ~ '^MD-[23456789A-HJKMNP-Z]{8}$'),
  order_id                 integer     NOT NULL REFERENCES market_orders (id) ON DELETE RESTRICT,
  opened_by                integer     REFERENCES users (id) ON DELETE SET NULL,
  opened_side              text        NOT NULL CHECK (opened_side IN ('buyer', 'seller')),
  reason                   text        NOT NULL CHECK (reason IN (
                             'not_received', 'not_as_described', 'damaged', 'quantity_mismatch', 'quality_issue',
                             'seller_unresponsive', 'buyer_unresponsive', 'payment_issue', 'other')),
  description              text        NOT NULL CHECK (char_length(description) BETWEEN 20 AND 4000),
  requested_refund_halalas bigint      CHECK (requested_refund_halalas >= 0),
  status                   text        NOT NULL DEFAULT 'open'
                           CHECK (status IN ('open', 'under_review', 'awaiting_evidence', 'resolved', 'closed')),
  resolution               text        CHECK (resolution IN ('refund_full', 'refund_partial', 'release_to_seller', 'resume', 'withdrawn')),
  refund_halalas           bigint      CHECK (refund_halalas >= 0),
  resolution_note          text,
  resolved_by              integer     REFERENCES users (id) ON DELETE SET NULL,
  resolved_at              timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_disputes_status_idx ON market_disputes (status, created_at DESC);
CREATE UNIQUE INDEX market_disputes_one_active_key ON market_disputes (order_id) WHERE status IN ('open', 'under_review', 'awaiting_evidence');

-- ملاحظات وأدلة النزاع (الملفات خاصة ولا تُعرض إلا لطرفي الطلب والإدارة)
CREATE TABLE market_dispute_entries (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dispute_id  integer     NOT NULL REFERENCES market_disputes (id) ON DELETE CASCADE,
  author_id   integer     REFERENCES users (id) ON DELETE SET NULL,
  author_side text        NOT NULL CHECK (author_side IN ('buyer', 'seller', 'admin', 'system')),
  kind        text        NOT NULL CHECK (kind IN ('note', 'evidence', 'evidence_request', 'decision')),
  body        text        CHECK (char_length(body) <= 4000),
  storage_key text        UNIQUE,
  mime        text        CHECK (mime IN ('application/pdf', 'image/webp')),
  size_bytes  integer,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (body IS NOT NULL OR storage_key IS NOT NULL),
  CHECK ((storage_key IS NULL) = (mime IS NULL))
);
CREATE INDEX market_dispute_entries_dispute_idx ON market_dispute_entries (dispute_id, id);

-- ═════════════════════════ البلاغات والنشاط المشبوه والسجل ═════════════════════════
CREATE TABLE market_reports (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id      integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target_type      text        NOT NULL CHECK (target_type IN ('listing', 'message', 'order')),
  listing_id       integer     REFERENCES market_listings (id) ON DELETE CASCADE,
  message_id       bigint      REFERENCES market_messages (id) ON DELETE CASCADE,
  order_id         integer     REFERENCES market_orders (id) ON DELETE CASCADE,
  reported_user_id integer     REFERENCES users (id) ON DELETE SET NULL,
  company_id       integer     REFERENCES companies (id) ON DELETE SET NULL,
  reason           text        NOT NULL CHECK (reason IN (
                     'prohibited_item', 'fraud', 'misleading', 'counterfeit', 'contact_bypass', 'abuse', 'spam', 'other')),
  details          text        CHECK (char_length(details) <= 2000),
  status           text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  admin_note       text,
  handled_by       integer     REFERENCES users (id) ON DELETE SET NULL,
  handled_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (target_type = 'listing' AND listing_id IS NOT NULL) OR
    (target_type = 'message' AND message_id IS NOT NULL) OR
    (target_type = 'order' AND order_id IS NOT NULL))
);
CREATE INDEX market_reports_status_idx ON market_reports (status, created_at DESC);
CREATE UNIQUE INDEX market_reports_open_once_key
  ON market_reports (reporter_id, target_type, COALESCE(listing_id, 0), COALESCE(message_id, 0), COALESCE(order_id, 0))
  WHERE status IN ('open', 'in_review');

-- نشاط مشبوه يرصده الخادم تلقائيًا (محاولات تبادل أرقام، كلمات ممنوعة، إغراق رسائل، دفع بعد الإلغاء...)
CREATE TABLE market_flags (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     integer     REFERENCES users (id) ON DELETE CASCADE,
  company_id  integer     REFERENCES companies (id) ON DELETE CASCADE,
  kind        text        NOT NULL CHECK (kind IN (
                'contact_info_attempt', 'prohibited_term', 'duplicate_message', 'order_cancellations',
                'payment_mismatch', 'payment_after_cancel', 'refund_failed')),
  severity    text        NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high')),
  listing_id  integer     REFERENCES market_listings (id) ON DELETE SET NULL,
  order_id    integer     REFERENCES market_orders (id) ON DELETE SET NULL,
  thread_id   integer     REFERENCES market_threads (id) ON DELETE SET NULL,
  data        jsonb,
  reviewed_at timestamptz,
  reviewed_by integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_flags_open_idx ON market_flags (created_at DESC) WHERE reviewed_at IS NULL;
CREATE INDEX market_flags_user_idx ON market_flags (user_id, kind, created_at DESC);

-- سجل عمليات السوق (مسار كل طلب وإعلان ونزاع ومستحق) — يكمل audit_logs العام
CREATE TABLE market_audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type text        NOT NULL CHECK (entity_type IN ('listing', 'order', 'dispute', 'payout', 'payment', 'settings', 'category', 'account')),
  entity_id   integer,
  order_id    integer     REFERENCES market_orders (id) ON DELETE CASCADE,
  actor_id    integer     REFERENCES users (id) ON DELETE SET NULL,
  actor_role  text        NOT NULL CHECK (actor_role IN ('buyer', 'seller', 'admin', 'system')),
  action      text        NOT NULL,
  from_status text,
  to_status   text,
  note        text,
  data        jsonb,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_audit_logs_entity_idx ON market_audit_logs (entity_type, entity_id, id);
CREATE INDEX market_audit_logs_order_idx ON market_audit_logs (order_id, id) WHERE order_id IS NOT NULL;
CREATE INDEX market_audit_logs_created_idx ON market_audit_logs (created_at DESC);
