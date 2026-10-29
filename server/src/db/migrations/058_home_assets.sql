-- "بيتي": العميل يسجّل أجهزته (مكيفات، سخانات، سيارته...) وآخر صيانة، والموقع يذكّره لحاله قبل موعدها
CREATE TABLE home_assets (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id         integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind            text        NOT NULL CHECK (kind IN ('ac', 'water_heater', 'car', 'appliance', 'water_tank', 'water_filter', 'pool', 'pest', 'generator', 'elevator', 'fire_safety', 'other')),
  label           text        NOT NULL CHECK (char_length(label) BETWEEN 2 AND 60),
  brand           text        CHECK (char_length(brand) <= 60),
  every_months    smallint    NOT NULL CHECK (every_months BETWEEN 1 AND 36),
  last_service_on date,
  reminded_for    date,
  notes           text        CHECK (char_length(notes) <= 300),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX home_assets_user_idx ON home_assets (user_id);

