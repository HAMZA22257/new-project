-- "فريق نسائي": الشركة عندها فنيات (أريح لبيوت فيها نساء بس) — شارة على البطاقة وفلتر في البحث
ALTER TABLE companies ADD COLUMN female_team boolean NOT NULL DEFAULT false;
