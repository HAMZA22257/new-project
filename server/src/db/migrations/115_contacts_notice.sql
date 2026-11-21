-- تنبيه داخل الموقع لكل صاحب شركة: أرقامهم صارت مخفية عن العامة والطلبات توصلهم من المنصة (مرة وحدة)
INSERT INTO notifications (user_id, type, data, link)
SELECT DISTINCT c.owner_id, 'contacts_hidden', '{}'::jsonb, '/company/requests'
FROM companies c JOIN users u ON u.id = c.owner_id
WHERE u.status = 'active'
  AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = c.owner_id AND n.type = 'contacts_hidden');
