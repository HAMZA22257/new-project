-- الحجز الفوري: الشركة تختار أسعار ثابتة "تنحجز فوري"، والعميل يختار يوم وفترة فاضية والطلب يتأكد على طول بدون انتظار
ALTER TABLE prices ADD COLUMN IF NOT EXISTS instant boolean NOT NULL DEFAULT false;
-- كم حجز فوري تستقبل الشركة في نفس الفترة (صباح/عصر/مساء) — حسب عدد فنيينها
ALTER TABLE companies ADD COLUMN IF NOT EXISTS instant_capacity smallint NOT NULL DEFAULT 1 CHECK (instant_capacity BETWEEN 1 AND 20);
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS instant boolean NOT NULL DEFAULT false;
