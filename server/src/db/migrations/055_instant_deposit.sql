-- عربون الحجز الفوري (لو الشركة فعّلته والدفع عن طريق فزعة شغّال): العميل يدفعه خلال ساعة وإلا الحجز ينلغي ويفضى الموعد
--   خلص الشغل ← العربون يتحول للشركة (والباقي يدفعه العميل للشركة مباشرة)
--   ألغى العميل قبل الموعد بـ 24 ساعة أو أكثر / الشركة ألغت ← يرجع للعميل
--   ألغى العميل متأخر ← العربون للشركة (تعويض الموعد)
ALTER TABLE companies ADD COLUMN instant_deposit_percent smallint NOT NULL DEFAULT 0 CHECK (instant_deposit_percent IN (0, 10, 20, 30, 50));
ALTER TABLE service_requests
  ADD COLUMN deposit_halalas bigint CHECK (deposit_halalas > 0),
  ADD COLUMN deposit_due_at  timestamptz;
CREATE INDEX service_requests_deposit_due_idx ON service_requests (deposit_due_at) WHERE deposit_halalas IS NOT NULL AND pay_status = 'none';
