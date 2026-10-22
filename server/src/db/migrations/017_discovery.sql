-- صفحات جوجل والانتشار (الجولة 8):
--   "أفضل شركات [خدمة] في [مدينة]": ترتيب ثابت لكل شهر (يتحدث تلقائيًا أول ما يبدأ شهر جديد)

CREATE TABLE IF NOT EXISTS best_lists (
  service_id  integer     NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  city_id     integer     NOT NULL REFERENCES cities (id) ON DELETE CASCADE,
  month       date        NOT NULL,
  company_ids integer[]   NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, city_id, month)
);
