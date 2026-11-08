-- تقييم الفني نفسه (نجمة جنب تقييم الشركة)
ALTER TABLE reviews ADD COLUMN tech_rating smallint CHECK (tech_rating BETWEEN 1 AND 5);

-- الشركة: توزيع الطلبات على الفنيين تلقائيًا، فيديو تعريفي، رسوم طوارئ وشغل الليل، أسئلة شائعة خاصة فيها
ALTER TABLE companies
  ADD COLUMN auto_assign boolean NOT NULL DEFAULT false,
  ADD COLUMN intro_video text,
  ADD COLUMN intro_video_mime text,
  ADD COLUMN urgent_fee numeric(8,2) CHECK (urgent_fee BETWEEN 0 AND 2000),
  ADD COLUMN night_fee numeric(8,2) CHECK (night_fee BETWEEN 0 AND 2000),
  ADD COLUMN faqs jsonb NOT NULL DEFAULT '[]';

-- قوالب عروض الأسعار الجاهزة
CREATE TABLE quote_templates (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name       text        NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  items      jsonb       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quote_templates_company_idx ON quote_templates (company_id);
