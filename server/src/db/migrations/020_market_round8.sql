-- فزعة ماركت (الجولة 8):
--  25) صور داخل محادثة الماركت (ملف خاص لطرفي المحادثة)
--  28) تنبيه للمشتري لما سعر إعلان حافظه ينزل: نحفظ السعر وقت الحفظ

ALTER TABLE market_messages ADD COLUMN IF NOT EXISTS image_key text UNIQUE;
ALTER TABLE market_messages DROP CONSTRAINT IF EXISTS market_messages_body_check;
ALTER TABLE market_messages ADD CONSTRAINT market_messages_body_check
  CHECK (char_length(body) <= 2000 AND (char_length(body) >= 1 OR image_key IS NOT NULL));

ALTER TABLE market_favorites
  ADD COLUMN IF NOT EXISTS saved_price_halalas bigint CHECK (saved_price_halalas > 0),
  ADD COLUMN IF NOT EXISTS price_alerted_at   timestamptz;
UPDATE market_favorites f SET saved_price_halalas = l.unit_price_halalas
FROM market_listings l WHERE l.id = f.listing_id AND f.saved_price_halalas IS NULL;
