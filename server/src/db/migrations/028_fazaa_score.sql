-- "درجة فزعة": رقم من 100 لكل شركة/فني يتحسب كل ساعة (التقييم، الالتزام، سرعة الرد، التوثيق، الخبرة، اكتمال الملف)
ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS fazaa_score smallint CHECK (fazaa_score BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS fazaa_score_parts jsonb,
  ADD COLUMN IF NOT EXISTS fazaa_score_at timestamptz;
CREATE INDEX IF NOT EXISTS companies_fazaa_score_idx ON companies (fazaa_score DESC) WHERE status = 'verified';
