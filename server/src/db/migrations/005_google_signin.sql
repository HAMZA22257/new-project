-- الدخول بحساب جوجل: معرّف جوجل الثابت للمستخدم (sub). البريد قد يتغير في جوجل، المعرّف لا يتغير.
ALTER TABLE users ADD COLUMN google_sub text;
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub) WHERE google_sub IS NOT NULL;
