-- أسبوع الترحيب للشركات الجديدة (نصيحة يوم 1 و 3 و 7) — الشركات الموجودة ما يوصلها شي
ALTER TABLE companies ADD COLUMN welcome_step smallint NOT NULL DEFAULT 0;
UPDATE companies SET welcome_step = 3;
