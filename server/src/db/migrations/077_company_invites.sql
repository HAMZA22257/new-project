-- "جيب عملاءك": الشركة تعطي عملاءها رابط — اللي يسجّل عن طريقه ياخذ نقاط ترحيب ويتابع الشركة تلقائيًا
ALTER TABLE users ADD COLUMN invited_by_company integer REFERENCES companies (id) ON DELETE SET NULL;
CREATE INDEX users_invited_by_company_idx ON users (invited_by_company) WHERE invited_by_company IS NOT NULL;
