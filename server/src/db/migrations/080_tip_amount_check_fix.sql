-- الشرط القديم (المبلغ ما يزيد على سعر الطلب) اسمه مختلف عن اللي حذفناه — نحذفه بشكله، ويبقى الجديد اللي يسمح بالإكرامية
DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'request_payments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%(gross_halalas >= amount_halalas)%'
  LOOP
    EXECUTE format('ALTER TABLE request_payments DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
