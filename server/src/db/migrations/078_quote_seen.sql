-- الشركة تعرف إن العميل شاف عرض سعرها، والعميل يوصله تذكير قبل ما ينتهي العرض (لو حددت الشركة مدة)
ALTER TABLE service_requests
  ADD COLUMN quote_seen_at           timestamptz,
  ADD COLUMN quote_expiry_reminded_at timestamptz;
