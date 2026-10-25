-- الشعارات تنضبط تلقائيًا (قص الحواف + توسيط في مربع) — القديمة تنضبط بالتدريج
ALTER TABLE companies ADD COLUMN logo_fitted boolean NOT NULL DEFAULT false;
