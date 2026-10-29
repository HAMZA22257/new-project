-- "اسأل فني": العميل يسأل سؤال عام (بدون بياناته)، والشركات الموثّقة تجاوب — صفحات عامة تنفع الناس وتجيب زوار من قوقل
CREATE TABLE questions (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       integer     REFERENCES users (id) ON DELETE SET NULL,
  service_id    integer     REFERENCES services (id) ON DELETE SET NULL,
  title         text        NOT NULL CHECK (char_length(title) BETWEEN 10 AND 140),
  body          text        CHECK (char_length(body) <= 1000),
  status        text        NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  answers_count integer     NOT NULL DEFAULT 0,
  views         integer     NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  answered_at   timestamptz
);
CREATE INDEX questions_list_idx ON questions (status, created_at DESC);
CREATE INDEX questions_service_idx ON questions (service_id, created_at DESC);

CREATE TABLE question_answers (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id   integer     NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  company_id    integer     NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  author_id     integer     REFERENCES users (id) ON DELETE SET NULL,
  body          text        NOT NULL CHECK (char_length(body) BETWEEN 20 AND 2000),
  helpful_count integer     NOT NULL DEFAULT 0,
  status        text        NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, company_id)
);

CREATE TABLE answer_votes (
  answer_id  integer     NOT NULL REFERENCES question_answers (id) ON DELETE CASCADE,
  user_id    integer     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (answer_id, user_id)
);
