-- "ما تستناش": لو الشركة ما ردت على الطلب خلال 3 ساعات، الطلب يروح لوحده لأحسن شركتين بعدها (لو العميل وافق وهو يطلب)
ALTER TABLE service_requests
  ADD COLUMN auto_forward   boolean NOT NULL DEFAULT false,
  ADD COLUMN forwarded_at   timestamptz,
  ADD COLUMN forwarded_from integer REFERENCES service_requests (id) ON DELETE SET NULL;
CREATE INDEX service_requests_forward_idx ON service_requests (created_at) WHERE status = 'new' AND auto_forward AND forwarded_at IS NULL;
