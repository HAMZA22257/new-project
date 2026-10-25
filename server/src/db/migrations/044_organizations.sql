-- حسابات المنشآت (B2B): أكثر من موظف يطلبون خدمات تحت منشأة وحدة، ولوحة للمصاريف والطلبات
CREATE TABLE organizations (
  id                    integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name                  text        NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  cr_number             text        CHECK (cr_number ~ '^[0-9]{10}$'),
  vat_number            text        CHECK (vat_number ~ '^3[0-9]{13}3$'),
  owner_id              integer     NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  join_token_hash       text        UNIQUE,
  join_token_expires_at timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE organization_members (
  org_id     integer     NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  user_id    integer     NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  role       text        NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

ALTER TABLE service_requests ADD COLUMN org_id integer REFERENCES organizations (id) ON DELETE SET NULL;
CREATE INDEX service_requests_org_idx ON service_requests (org_id, created_at DESC) WHERE org_id IS NOT NULL;

-- كل طلب جديد من موظف في منشأة ينحسب عليها تلقائيًا (أي طريقة انطلب فيها: عادي، حجز فوري، زيارة دورية)
CREATE FUNCTION service_requests_set_org() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.org_id IS NULL THEN
    SELECT m.org_id INTO NEW.org_id FROM organization_members m WHERE m.user_id = NEW.customer_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_requests_org BEFORE INSERT ON service_requests FOR EACH ROW EXECUTE FUNCTION service_requests_set_org();

-- الفاتورة الضريبية باسم المنشأة ورقمها الضريبي
ALTER TABLE invoices ADD COLUMN buyer_vat text;
