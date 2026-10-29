-- مركز المساعدة: رسائل "تواصل معنا" صارت محادثة — الإدارة ترد من داخل الموقع (وبالإيميل)، والعميل يشوف الرد في حسابه ويرد
ALTER TABLE contact_messages DROP CONSTRAINT IF EXISTS contact_messages_status_check;
ALTER TABLE contact_messages ADD CONSTRAINT contact_messages_status_check CHECK (status IN ('new', 'read', 'answered', 'archived'));
ALTER TABLE contact_messages
  ADD COLUMN category    text CHECK (category IN ('request', 'payment', 'account', 'company', 'other')),
  ADD COLUMN request_ref text CHECK (request_ref ~ '^SL-[A-Z0-9]{8}$'),
  ADD COLUMN updated_at  timestamptz NOT NULL DEFAULT now();

CREATE TABLE support_replies (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id integer     NOT NULL REFERENCES contact_messages (id) ON DELETE CASCADE,
  sender_id  integer     REFERENCES users (id) ON DELETE SET NULL,
  from_admin boolean     NOT NULL,
  body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 3000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_replies_message_idx ON support_replies (message_id, id);
