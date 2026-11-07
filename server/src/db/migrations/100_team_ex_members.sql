-- فني انشال من الفريق: نحفظ نسبته عشان مستحقاته عن شغله قبل ما يطلع تبقى في كشف الشهر
CREATE TABLE IF NOT EXISTS company_ex_members (
  company_id  integer       NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  user_id     integer       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  pay_percent smallint      NOT NULL DEFAULT 0,
  pay_fixed   numeric(10,2) NOT NULL DEFAULT 0,
  removed_at  timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
