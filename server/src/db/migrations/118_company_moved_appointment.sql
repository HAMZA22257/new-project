-- الحجز الفوري: لو الشركة غيّرت الموعد، إلغاء العميل بعدها ما يُحسب «إلغاء متأخر» (العربون يرجع له)
ALTER TABLE service_requests ADD COLUMN IF NOT EXISTS company_moved_at timestamptz;
