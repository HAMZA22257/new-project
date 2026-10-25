-- مراقبة السرعة (services/performance.js): الطلبات البطيئة على الخادم + سرعة الموقع عند الزوار
CREATE TABLE slow_routes (
  day       date    NOT NULL,
  route     text    NOT NULL CHECK (char_length(route) <= 160),
  hits      integer NOT NULL DEFAULT 0,
  total_ms  bigint  NOT NULL DEFAULT 0,
  max_ms    integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, route)
);

CREATE TABLE web_vitals (
  id     bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day    date    NOT NULL DEFAULT current_date,
  name   text    NOT NULL CHECK (name IN ('LCP', 'INP', 'CLS', 'TTFB', 'FCP')),
  value  integer NOT NULL CHECK (value BETWEEN 0 AND 120000),
  page   text    NOT NULL CHECK (char_length(page) <= 60),
  mobile boolean NOT NULL,
  net    text    CHECK (net IN ('slow-2g', '2g', '3g', '4g'))
);
CREATE INDEX web_vitals_day_idx ON web_vitals (day);
