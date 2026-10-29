-- "الطلب لشخص ثاني": العميل يطلب لأهله في عنوان ثاني — اسم وجوال الشخص اللي في الموقع (يطلعون للشركة بعد القبول مثل جوال العميل)
ALTER TABLE service_requests
  ADD COLUMN on_site_name  text CHECK (char_length(on_site_name) BETWEEN 2 AND 60),
  ADD COLUMN on_site_phone text;
