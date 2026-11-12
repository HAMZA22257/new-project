-- العنوان الوطني المختصر (سبل): 4 حروف + 4 أرقام مثل RRRD2929 — يسهّل على الفني يوصل
ALTER TABLE user_addresses ADD COLUMN IF NOT EXISTS short_address text CHECK (short_address ~ '^[A-Z]{4}[0-9]{4}$');
