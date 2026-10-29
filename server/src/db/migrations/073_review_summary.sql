-- "وش يقول العملاء": ملخص قصير للتقييمات (مميزات وملاحظات) بالذكاء الاصطناعي — يتحدث لحاله لما تزيد التقييمات
ALTER TABLE companies ADD COLUMN reviews_summary jsonb;
