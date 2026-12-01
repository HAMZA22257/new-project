-- فزعة — مخطط قاعدة البيانات (PostgreSQL 15+)
-- كل الأوقات timestamptz بتوقيت UTC. المبالغ المالية للاشتراكات بالهللة (integer).

-- البحث التقريبي في النصوص العربية (اختياري: إن لم تتوفر الإضافة يعمل البحث بدون الفهرس)
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_trgm not available: %', SQLERRM;
END $$;

-- ═════════════════════════ المستخدمون والمصادقة ═════════════════════════

CREATE TABLE users (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name                text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email               text        NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  phone               text,
  password_hash       text        NOT NULL,
  role                text        NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'company', 'admin')),
  status              text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  status_reason       text,
  email_verified_at   timestamptz,
  totp_secret_enc     text,
  totp_enabled        boolean     NOT NULL DEFAULT false,
  totp_last_step      bigint,
  recovery_codes      jsonb,
  failed_logins       integer     NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
  locked_until        timestamptz,
  last_login_at       timestamptz,
  password_changed_at timestamptz,
  locale              text        NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (email);
CREATE INDEX users_role_status_idx ON users (role, status);
CREATE INDEX users_created_idx ON users (created_at);

-- الجلسات: يُخزن بصمة SHA-256 للرمز فقط. prev_id يسمح بفترة سماح قصيرة أثناء تدوير الرمز.
CREATE TABLE sessions (
  id           text        PRIMARY KEY,
  prev_id      text,
  user_id      integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  remember     boolean     NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  rotated_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  ip           text,
  user_agent   text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
CREATE UNIQUE INDEX sessions_prev_key ON sessions (prev_id) WHERE prev_id IS NOT NULL;

CREATE TABLE mfa_challenges (
  id         text        PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  remember   boolean     NOT NULL DEFAULT false,
  attempts   integer     NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL
);
CREATE INDEX mfa_challenges_user_idx ON mfa_challenges (user_id);

-- روابط تأكيد البريد واستعادة كلمة المرور (تُخزن بصمتها فقط، لمرة واحدة)
CREATE TABLE auth_tokens (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose    text        NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  token_hash text        NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_user_idx ON auth_tokens (user_id, purpose);

-- رموز تأكيد البريد من 6 أرقام (بصمة HMAC فقط)
CREATE TABLE email_codes (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  email      text        NOT NULL,
  code_hash  text        NOT NULL,
  attempts   integer     NOT NULL DEFAULT 0,
  delivered  boolean     NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_codes_user_idx ON email_codes (user_id);

-- ═════════════════════════ التصنيفات والخدمات والمواقع ═════════════════════════

CREATE TABLE categories (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
  name_ar        text        NOT NULL,
  name_en        text        NOT NULL,
  description_ar text,
  description_en text,
  icon           text        NOT NULL DEFAULT 'wrench',
  sort_order     integer     NOT NULL DEFAULT 0,
  is_active      boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE services (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id integer     NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  slug        text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
  name_ar     text        NOT NULL,
  name_en     text        NOT NULL,
  keywords    text        NOT NULL DEFAULT '',
  search_text text        NOT NULL DEFAULT '',
  icon        text,
  sort_order  integer     NOT NULL DEFAULT 0,
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX services_category_idx ON services (category_id);

-- أنواع الخدمة (مثال: تكييف ← تنظيف، تركيب، تعبئة فريون)
CREATE TABLE service_types (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id integer NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  name_ar    text    NOT NULL,
  name_en    text    NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  UNIQUE (service_id, name_ar)
);

CREATE TABLE cities (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug       text    NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
  name_ar    text    NOT NULL,
  name_en    text    NOT NULL,
  region_ar  text,
  region_en  text,
  lat        double precision CHECK (lat BETWEEN 15 AND 33),
  lng        double precision CHECK (lng BETWEEN 34 AND 57),
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true
);

-- الأحياء داخل كل مدينة
CREATE TABLE areas (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  city_id    integer NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  slug       text    NOT NULL CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
  name_ar    text    NOT NULL,
  name_en    text    NOT NULL,
  lat        double precision CHECK (lat BETWEEN 15 AND 33),
  lng        double precision CHECK (lng BETWEEN 34 AND 57),
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  UNIQUE (city_id, slug)
);
CREATE INDEX areas_city_idx ON areas (city_id);

-- ═════════════════════════ الشركات ═════════════════════════

-- مسار التحقق: draft → submitted → under_review → verified | rejected ; verified → suspended → verified
CREATE TABLE companies (
  id                 integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id           integer     NOT NULL UNIQUE REFERENCES users (id) ON DELETE RESTRICT,
  slug               text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  name               text        NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  cr_number          text        NOT NULL UNIQUE CHECK (cr_number ~ '^[1-7][0-9]{9}$'),
  cr_legal_name      text,
  cr_status          text,
  cr_expiry          text,
  cr_activities      jsonb       NOT NULL DEFAULT '[]',
  cr_checked_at      timestamptz,
  cr_verified_at     timestamptz,
  cr_verify_method   text        CHECK (cr_verify_method IN ('wathq', 'manual')),
  description        text        NOT NULL DEFAULT '',
  logo               text,
  phone              text,
  phone_verified_at  timestamptz,
  whatsapp           text,
  email              text,
  website            text,
  socials            jsonb       NOT NULL DEFAULT '{}',
  city_id            integer     REFERENCES cities (id) ON DELETE RESTRICT,
  area_id            integer     REFERENCES areas (id) ON DELETE SET NULL,
  address            text,
  lat                double precision CHECK (lat BETWEEN 15 AND 33),
  lng                double precision CHECK (lng BETWEEN 34 AND 57),
  founded_year       integer     CHECK (founded_year BETWEEN 1900 AND 2100),
  payment_methods    jsonb       NOT NULL DEFAULT '[]',
  accepts_requests   boolean     NOT NULL DEFAULT true,
  status             text        NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'submitted', 'under_review', 'verified', 'rejected', 'suspended')),
  status_reason      text,
  submitted_at       timestamptz,
  review_started_at  timestamptz,
  verified_at        timestamptz,
  plan               text        NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  plan_expires_at    timestamptz,
  rating_avg         numeric(3,2) NOT NULL DEFAULT 0 CHECK (rating_avg BETWEEN 0 AND 5),
  rating_count       integer     NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  completed_count    integer     NOT NULL DEFAULT 0 CHECK (completed_count >= 0),
  min_price          numeric(12,2),
  search_text        text        NOT NULL DEFAULT '',
  last_active_at     timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK ((lat IS NULL) = (lng IS NULL))
);
CREATE INDEX companies_status_idx ON companies (status);
CREATE INDEX companies_city_idx ON companies (city_id);
CREATE INDEX companies_rating_idx ON companies (rating_avg DESC, rating_count DESC) WHERE status = 'verified';
CREATE INDEX companies_plan_idx ON companies (plan, plan_expires_at);
DO $$
BEGIN
  CREATE INDEX companies_search_trgm_idx ON companies USING gin (search_text gin_trgm_ops);
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'trigram index skipped: %', SQLERRM;
END $$;

-- سجل كامل لمسار التحقق (من غيّر الحالة، متى، ولماذا، وبأي طريقة)
CREATE TABLE company_verifications (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  action      text        NOT NULL,
  from_status text,
  to_status   text,
  method      text        CHECK (method IN ('manual', 'wathq', 'system', 'owner')),
  note        text,
  evidence    jsonb,
  actor_id    integer     REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX company_verifications_company_idx ON company_verifications (company_id, created_at);

-- وثائق السجل التجاري (ملفات خاصة لا تُعرض للعامة أبدًا)
CREATE TABLE commercial_documents (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id    integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  kind          text        NOT NULL DEFAULT 'cr' CHECK (kind IN ('cr', 'other')),
  storage_key   text        NOT NULL UNIQUE,
  mime          text        NOT NULL CHECK (mime IN ('application/pdf', 'image/webp')),
  original_name text,
  size_bytes    integer     NOT NULL CHECK (size_bytes > 0),
  sha256        text        NOT NULL,
  scan_status   text        NOT NULL DEFAULT 'not_scanned' CHECK (scan_status IN ('clean', 'not_scanned')),
  status        text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  review_note   text,
  reviewed_by   integer     REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX commercial_documents_company_idx ON commercial_documents (company_id);
CREATE INDEX commercial_documents_pending_idx ON commercial_documents (status) WHERE status = 'pending';

-- المناطق التي تخدمها الشركة: مدينة كاملة (area_id = NULL) أو أحياء محددة
CREATE TABLE company_service_areas (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  city_id    integer NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  area_id    integer REFERENCES areas (id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX company_service_areas_key ON company_service_areas (company_id, city_id, COALESCE(area_id, 0));
CREATE INDEX company_service_areas_city_idx ON company_service_areas (city_id, area_id);

-- ساعات العمل: day 0 = الأحد ... 6 = السبت، بتوقيت الرياض HH:MM
CREATE TABLE company_hours (
  company_id integer NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  day        integer NOT NULL CHECK (day BETWEEN 0 AND 6),
  opens      text    CHECK (opens ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  closes     text    CHECK (closes ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  is_closed  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (company_id, day),
  CHECK (is_closed OR (opens IS NOT NULL AND closes IS NOT NULL AND opens <> closes))
);

-- الخدمات التي تقدمها الشركة
CREATE TABLE company_services (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id      integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  service_id      integer     NOT NULL REFERENCES services (id) ON DELETE RESTRICT,
  service_type_id integer     REFERENCES service_types (id) ON DELETE SET NULL,
  title           text        NOT NULL CHECK (char_length(title) BETWEEN 2 AND 100),
  description     text        NOT NULL DEFAULT '',
  duration        text,
  sort_order      integer     NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX company_services_company_idx ON company_services (company_id);
CREATE INDEX company_services_service_idx ON company_services (service_id, company_id);

-- بنود الأسعار لكل خدمة (السعر النهائي قد يختلف حسب العمل — يُعرض ذلك دائمًا للعميل)
CREATE TABLE prices (
  id                 integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_service_id integer       NOT NULL REFERENCES company_services (id) ON DELETE CASCADE,
  label              text,
  price_type         text          NOT NULL CHECK (price_type IN ('fixed', 'from', 'range', 'quote')),
  amount_min         numeric(12,2) CHECK (amount_min >= 0),
  amount_max         numeric(12,2) CHECK (amount_max >= 0),
  unit               text,
  currency           text          NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  sort_order         integer       NOT NULL DEFAULT 0,
  CHECK (price_type = 'quote' OR amount_min IS NOT NULL),
  CHECK (price_type <> 'range' OR (amount_max IS NOT NULL AND amount_max >= amount_min))
);
CREATE INDEX prices_service_idx ON prices (company_service_id);

-- معرض الأعمال (صور عامة)
CREATE TABLE portfolio_images (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  storage_key text        NOT NULL UNIQUE,
  width       integer,
  height      integer,
  caption     text,
  kind        text        NOT NULL DEFAULT 'work' CHECK (kind IN ('work', 'before', 'after')),
  sort_order  integer     NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX portfolio_images_company_idx ON portfolio_images (company_id, sort_order);

-- رموز التحقق من جوال الشركة (بصمة فقط)
CREATE TABLE phone_otps (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  phone       text        NOT NULL,
  code_hash   text        NOT NULL,
  attempts    integer     NOT NULL DEFAULT 0,
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX phone_otps_company_idx ON phone_otps (company_id);

-- ═════════════════════════ الطلبات والتقييمات ═════════════════════════

CREATE TABLE service_requests (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref             text        NOT NULL UNIQUE,
  customer_id     integer     NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  company_id      integer     NOT NULL REFERENCES companies (id) ON DELETE RESTRICT,
  service_id      integer     NOT NULL REFERENCES services (id) ON DELETE RESTRICT,
  service_type_id integer     REFERENCES service_types (id) ON DELETE SET NULL,
  details         text        NOT NULL,
  city_id         integer     REFERENCES cities (id) ON DELETE RESTRICT,
  area_id         integer     REFERENCES areas (id) ON DELETE SET NULL,
  district        text,
  address         text,
  budget          numeric(12,2) CHECK (budget >= 0),
  preferred_date  date,
  preferred_time  text        NOT NULL DEFAULT 'any' CHECK (preferred_time IN ('morning', 'afternoon', 'evening', 'any')),
  contact_phone   text,
  status          text        NOT NULL DEFAULT 'new'
                  CHECK (status IN ('new', 'accepted', 'rejected', 'in_progress', 'completed', 'cancelled')),
  accepted_at     timestamptz,
  completed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_requests_customer_idx ON service_requests (customer_id, created_at DESC);
CREATE INDEX service_requests_company_idx ON service_requests (company_id, status, created_at DESC);
CREATE INDEX service_requests_status_idx ON service_requests (status, created_at DESC);

CREATE TABLE request_events (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id integer     NOT NULL REFERENCES service_requests (id) ON DELETE CASCADE,
  actor_id   integer     REFERENCES users (id) ON DELETE SET NULL,
  status     text        NOT NULL,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_events_request_idx ON request_events (request_id, id);

CREATE TABLE request_attachments (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  integer     NOT NULL REFERENCES service_requests (id) ON DELETE CASCADE,
  storage_key text        NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_attachments_request_idx ON request_attachments (request_id);

-- التقييم مرتبط بطلب مكتمل واحد فقط (تقييم موثّق) — UNIQUE يمنع التكرار
CREATE TABLE reviews (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id      integer      NOT NULL UNIQUE REFERENCES service_requests (id) ON DELETE CASCADE,
  company_id      integer      NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id     integer      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  quality         integer      NOT NULL CHECK (quality BETWEEN 1 AND 5),
  punctuality     integer      NOT NULL CHECK (punctuality BETWEEN 1 AND 5),
  conduct         integer      NOT NULL CHECK (conduct BETWEEN 1 AND 5),
  value           integer      NOT NULL CHECK (value BETWEEN 1 AND 5),
  rating          numeric(3,2) NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment         text,
  reply           text,
  replied_at      timestamptz,
  status          text         NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  moderation_note text,
  moderated_by    integer      REFERENCES users (id) ON DELETE SET NULL,
  moderated_at    timestamptz,
  created_at      timestamptz  NOT NULL DEFAULT now(),
  updated_at      timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX reviews_company_idx ON reviews (company_id, status, created_at DESC);
CREATE INDEX reviews_customer_idx ON reviews (customer_id);

CREATE TABLE favorites (
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
CREATE INDEX favorites_company_idx ON favorites (company_id);

CREATE TABLE notifications (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type       text        NOT NULL,
  data       jsonb       NOT NULL DEFAULT '{}',
  link       text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

-- البلاغات على الشركات أو التقييمات أو صور المعرض
CREATE TABLE reports (
  id                 integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id        integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target_type        text        NOT NULL DEFAULT 'company' CHECK (target_type IN ('company', 'review', 'photo')),
  company_id         integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  review_id          integer     REFERENCES reviews (id) ON DELETE SET NULL,
  portfolio_image_id integer     REFERENCES portfolio_images (id) ON DELETE SET NULL,
  reason             text        NOT NULL
                     CHECK (reason IN ('wrong_info', 'fake', 'misleading_price', 'abuse', 'inappropriate', 'service_issue', 'other')),
  details            text,
  status             text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  admin_note         text,
  handled_by         integer     REFERENCES users (id) ON DELETE SET NULL,
  handled_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reports_status_idx ON reports (status, created_at DESC);
CREATE INDEX reports_company_idx ON reports (company_id);
CREATE UNIQUE INDEX reports_open_once_key ON reports (reporter_id, company_id, target_type, COALESCE(review_id, 0), COALESCE(portfolio_image_id, 0))
  WHERE status IN ('open', 'in_review');

-- إحصائيات التفاعل: زائر فريد يوميًا لكل نوع (بصمة HMAC تتغير يوميًا — لا يُخزن IP)
CREATE TABLE company_events (
  company_id integer NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  day        date    NOT NULL,
  type       text    NOT NULL CHECK (type IN ('view', 'call', 'whatsapp', 'website', 'email', 'save')),
  visitor    text    NOT NULL,
  PRIMARY KEY (company_id, day, type, visitor)
);
CREATE INDEX company_events_day_idx ON company_events (day);

CREATE TABLE contact_messages (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer     REFERENCES users (id) ON DELETE SET NULL,
  name       text        NOT NULL,
  email      text        NOT NULL,
  phone      text,
  subject    text        NOT NULL,
  message    text        NOT NULL,
  status     text        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contact_messages_status_idx ON contact_messages (status, created_at DESC);

-- ═════════════════════════ الباقات والاشتراكات والمدفوعات ═════════════════════════

-- الباقات يديرها المالك من لوحة الإدارة. max_* = NULL تعني بلا حد (مع سقف حماية في الخادم)
CREATE TABLE plans (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code           text        NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9_]{2,40}$'),
  tier           text        NOT NULL CHECK (tier IN ('free', 'pro')),
  billing_period text        NOT NULL CHECK (billing_period IN ('none', 'monthly', 'yearly')),
  name_ar        text        NOT NULL,
  name_en        text        NOT NULL,
  description_ar text,
  description_en text,
  price_halalas  integer     NOT NULL DEFAULT 0 CHECK (price_halalas >= 0),
  currency       text        NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  duration_days  integer     CHECK (duration_days > 0),
  max_photos     integer     CHECK (max_photos >= 0),
  max_services   integer     CHECK (max_services >= 1),
  features       jsonb       NOT NULL DEFAULT '{}',
  is_active      boolean     NOT NULL DEFAULT true,
  sort_order     integer     NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((tier = 'free') = (billing_period = 'none')),
  CHECK (tier = 'free' OR (price_halalas > 0 AND duration_days IS NOT NULL))
);
CREATE UNIQUE INDEX plans_one_free_key ON plans (tier) WHERE tier = 'free';

CREATE TABLE subscriptions (
  id                   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id           integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  plan_id              integer     NOT NULL REFERENCES plans (id) ON DELETE RESTRICT,
  status               text        NOT NULL CHECK (status IN ('active', 'expired', 'cancelled')),
  current_period_start timestamptz NOT NULL,
  current_period_end   timestamptz NOT NULL,
  cancel_at_period_end boolean     NOT NULL DEFAULT false,
  cancelled_at         timestamptz,
  reminded_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (current_period_end > current_period_start)
);
-- اشتراك فعّال واحد فقط لكل شركة
CREATE UNIQUE INDEX subscriptions_one_active_key ON subscriptions (company_id) WHERE status = 'active';
CREATE INDEX subscriptions_period_end_idx ON subscriptions (status, current_period_end);

-- المدفوعات: لا تُخزن أي بيانات بطاقات — الدفع يتم في صفحة بوابة الدفع نفسها
CREATE TABLE payments (
  id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ref                 text        NOT NULL UNIQUE,
  company_id          integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id             integer     REFERENCES users (id) ON DELETE SET NULL,
  plan_id             integer     NOT NULL REFERENCES plans (id) ON DELETE RESTRICT,
  subscription_id     integer     REFERENCES subscriptions (id) ON DELETE SET NULL,
  amount_halalas      integer     NOT NULL CHECK (amount_halalas >= 0),
  currency            text        NOT NULL DEFAULT 'SAR',
  status              text        NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded')),
  provider            text        NOT NULL CHECK (provider IN ('moyasar', 'manual')),
  provider_id         text,
  provider_payment_id text,
  checkout_url        text,
  test_mode           boolean     NOT NULL DEFAULT false,
  failure_reason      text,
  note                text,
  period_start        timestamptz,
  period_end          timestamptz,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_company_idx ON payments (company_id, created_at DESC);
CREATE INDEX payments_status_idx ON payments (status, created_at DESC);
CREATE UNIQUE INDEX payments_provider_key ON payments (provider, provider_id) WHERE provider_id IS NOT NULL;

-- إشعارات بوابة الدفع (لمنع المعالجة المكررة وللتدقيق) — لا يُخزن secret_token أبدًا
CREATE TABLE webhook_events (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider     text        NOT NULL,
  event_id     text        NOT NULL,
  type         text,
  live         boolean,
  payload      jsonb       NOT NULL,
  result       text,
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, event_id)
);

-- ═════════════════════════ الإدارة والتشغيل ═════════════════════════

-- إعدادات المنصة (المظهر، المحتوى، الأقسام، المزايا) — لا تحتوي أي أسرار
CREATE TABLE platform_settings (
  key        text        PRIMARY KEY,
  value      jsonb       NOT NULL,
  updated_by integer     REFERENCES users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id    integer     REFERENCES users (id) ON DELETE SET NULL,
  action      text        NOT NULL,
  target_type text,
  target_id   integer,
  meta        jsonb,
  ip          text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id, created_at DESC);
CREATE INDEX audit_logs_target_idx ON audit_logs (target_type, target_id);
CREATE INDEX audit_logs_action_idx ON audit_logs (action text_pattern_ops);

-- عدّادات تحديد المعدل المشتركة بين كل نسخ الخادم (للعمليات الحساسة)
CREATE TABLE rate_limits (
  key      text        PRIMARY KEY,
  hits     integer     NOT NULL,
  reset_at timestamptz NOT NULL
);
CREATE INDEX rate_limits_reset_idx ON rate_limits (reset_at);

-- آخر تشغيل للمهام الدورية (يمنع تشغيل نفس المهمة من نسختين)
CREATE TABLE job_runs (
  name        text PRIMARY KEY,
  last_run_at timestamptz NOT NULL,
  last_result text
);
