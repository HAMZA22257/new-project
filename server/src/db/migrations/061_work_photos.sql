-- صور قبل وبعد الشغل: الشركة أو الفني يرفعونها على الطلب (خاصة لطرفي الطلب)، والشركة تنشر زوج منها في معرضها بس إذا العميل وافق
CREATE TABLE request_work_photos (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  integer     NOT NULL REFERENCES service_requests (id) ON DELETE CASCADE,
  uploaded_by integer     REFERENCES users (id) ON DELETE SET NULL,
  kind        text        NOT NULL CHECK (kind IN ('before', 'after')),
  storage_key text        NOT NULL UNIQUE,
  width       integer,
  height      integer,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_work_photos_request_idx ON request_work_photos (request_id, id);

ALTER TABLE service_requests
  ADD COLUMN work_photos_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN work_photos_published_at timestamptz;
