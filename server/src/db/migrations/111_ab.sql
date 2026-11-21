-- تجربة نسختين (A/B): كم زائر شاف كل نسخة وكم ضغط — بالأيام، بدون أي بيانات شخصية
CREATE TABLE IF NOT EXISTS ab_daily (
  experiment text    NOT NULL CHECK (experiment ~ '^[a-z_]{2,40}$'),
  variant    text    NOT NULL CHECK (variant IN ('a', 'b')),
  day        date    NOT NULL DEFAULT CURRENT_DATE,
  views      integer NOT NULL DEFAULT 0,
  converts   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (experiment, variant, day)
);
