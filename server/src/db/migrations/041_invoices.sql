-- الفواتير الضريبية المبسطة (ZATCA — المرحلة الأولى): رقم تسلسلي لكل شركة، والبيانات تنحفظ وقت الإصدار
CREATE TABLE invoices (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  integer       NOT NULL UNIQUE REFERENCES service_requests (id) ON DELETE CASCADE,
  company_id  integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  number      integer       NOT NULL CHECK (number > 0),
  issued_at   timestamptz   NOT NULL DEFAULT now(),
  seller_name text          NOT NULL,
  vat_number  text          NOT NULL,
  seller_cr   text,
  buyer_name  text,
  vat_mode    text          NOT NULL CHECK (vat_mode IN ('included', 'added')),
  items       jsonb         NOT NULL,
  subtotal    numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  vat_amount  numeric(12,2) NOT NULL CHECK (vat_amount >= 0),
  total       numeric(12,2) NOT NULL CHECK (total >= 0),
  UNIQUE (company_id, number)
);
