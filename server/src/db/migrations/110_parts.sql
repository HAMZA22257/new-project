-- مخزون قطع الغيار للشركة: الاسم، الكمية، سعر البيع، وحد التنبيه — وتنقص الكمية لما يكتمل طلب فيه القطعة كبند في عرض السعر
CREATE TABLE IF NOT EXISTS company_parts (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id  integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name        text          NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  qty         integer       NOT NULL DEFAULT 0 CHECK (qty BETWEEN -100000 AND 1000000),
  price       numeric(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  low_at      integer       NOT NULL DEFAULT 2 CHECK (low_at >= 0),
  created_at  timestamptz   NOT NULL DEFAULT now(),
  updated_at  timestamptz   NOT NULL DEFAULT now(),
  UNIQUE (company_id, name)
);
