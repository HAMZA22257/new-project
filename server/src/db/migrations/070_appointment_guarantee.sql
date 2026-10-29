-- "ضمان الموعد": لو الشركة ما وصلت ولا بلّغت إنها في الطريق لين آخر فترة الموعد بساعة، العميل يتعوّض بنقاط تلقائيًا
-- (وتنحسب على الشركة في درجة فزعة). + نقاط ترحيب لعميل جا عن طريق رابط شركة ("جيب عملاءك")
ALTER TABLE service_requests ADD COLUMN missed_at timestamptz;

ALTER TABLE loyalty_ledger DROP CONSTRAINT IF EXISTS loyalty_ledger_reason_check;
ALTER TABLE loyalty_ledger ADD CONSTRAINT loyalty_ledger_reason_check
  CHECK (reason IN ('request_completed', 'review', 'referral_inviter', 'referral_invitee', 'redeem', 'redeem_refund', 'missed_appointment', 'company_invite'));
DROP INDEX IF EXISTS loyalty_ledger_once_key;
CREATE UNIQUE INDEX loyalty_ledger_once_key ON loyalty_ledger (user_id, reason, request_id)
  WHERE request_id IS NOT NULL AND reason IN ('request_completed', 'review', 'referral_inviter', 'referral_invitee', 'missed_appointment');
