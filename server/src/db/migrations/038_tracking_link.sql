-- رابط متابعة الطلب: العميل يشاركه مع أهله (حالة الطلب والموعد بس — بدون عنوان ولا جوال)
ALTER TABLE service_requests ADD COLUMN share_token text UNIQUE CHECK (share_token ~ '^[A-Za-z0-9_-]{20,40}$');
