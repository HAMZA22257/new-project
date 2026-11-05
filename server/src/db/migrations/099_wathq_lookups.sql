-- كل استعلام من واثق مدفوع: نتيجة الرقم تنحفظ يوم كامل عشان نفس الرقم ما يندفع مرتين،
-- والاستعلامات تنعد باليوم عشان الحد اليومي يحمي الرصيد من أي استغلال
CREATE TABLE wathq_lookups (
  cr_number  text        PRIMARY KEY,
  result     jsonb       NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wathq_usage (
  day  date    PRIMARY KEY,
  paid integer NOT NULL DEFAULT 0
);
