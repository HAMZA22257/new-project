-- حساب الفنيين: صاحب الشركة يحدد نسبة من قيمة كل طلب و/أو مبلغ ثابت لكل طلب، والكشف الشهري يطلع لحاله
ALTER TABLE company_members
  ADD COLUMN pay_percent smallint      NOT NULL DEFAULT 0 CHECK (pay_percent BETWEEN 0 AND 100),
  ADD COLUMN pay_fixed   numeric(10,2) NOT NULL DEFAULT 0 CHECK (pay_fixed >= 0 AND pay_fixed <= 10000);
