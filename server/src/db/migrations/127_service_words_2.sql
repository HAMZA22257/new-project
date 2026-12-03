-- كلمات ناقصة طلّعها اختبار المساعد (scripts/assistant-eval.mjs): «kitchen sink» كانت تروح لمعدات المطابخ، «خزان المويه وسخ» للسباكة، «ادهن» ما تنفهم
UPDATE services SET keywords = keywords || ' sink clogged clog drain blocked toilet pipe leak leaking faucet tap مغسله مسدود مسدوده انسداد سيفون شطاف بلاعه',
  search_text = search_text || ' sink clogged clog drain blocked toilet pipe leak leaking faucet tap مغسله مسدود مسدوده انسداد سيفون شطاف بلاعه'
WHERE slug = 'plumbing' AND keywords NOT LIKE '%sink%';
UPDATE services SET keywords = keywords || ' تانكي ينظفه ينظفها تنظيفه',
  search_text = search_text || ' تانكي ينظفه ينظفها تنظيفه'
WHERE slug = 'tank-cleaning' AND keywords NOT LIKE '%تانكي%';
UPDATE services SET keywords = keywords || ' ادهن ادهنها دهن اصبغ صبغ',
  search_text = search_text || ' ادهن ادهنها دهن اصبغ صبغ'
WHERE slug = 'painting' AND keywords NOT LIKE '%ادهن%';
