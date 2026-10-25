-- تنبيه نزول "درجة فزعة": نقطة مقارنة أسبوعية { score, parts, at, alerted }
ALTER TABLE companies ADD COLUMN IF NOT EXISTS fazaa_score_baseline jsonb;
