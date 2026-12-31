-- 143: delegar a llaves y apps pasa a ser un permiso por operación. Los perfiles
-- personalizados que ya existen conservan lo que podían delegar; el permiso del
-- CRM sigue mandando, así que ninguna credencial gana acceso. Re-ejecutable.
INSERT INTO "permission_profile_grant" ("organization_id", "profile_id", "permission_key", "scope")
SELECT "p"."organization_id", "p"."id", "d"."permiso", 'todos'
FROM "permission_profile" "p"
CROSS JOIN (VALUES
  ('delegar.contacts.read'),
  ('delegar.contacts.create'),
  ('delegar.contacts.update'),
  ('delegar.conversations.read'),
  ('delegar.notes.create'),
  ('delegar.messages.send'),
  ('delegar.quick_replies.read'),
  ('delegar.quick_replies.write'),
  ('delegar.quick_replies.delete'),
  ('delegar.pipeline.read'),
  ('delegar.leads.update'),
  ('delegar.bookings.read'),
  ('delegar.bookings.create'),
  ('delegar.catalog.read'),
  ('delegar.stock.read'),
  ('delegar.stock_movements.read'),
  ('delegar.orders.read'),
  ('delegar.promotions.read'),
  ('delegar.agent.read'),
  ('delegar.agent.update'),
  ('delegar.agent.simulate'),
  ('delegar.knowledge.write'),
  ('delegar.knowledge.delete'),
  ('delegar.ai.read'),
  ('delegar.ai.update'),
  ('delegar.calendar.read'),
  ('delegar.calendar.update'),
  ('delegar.stages.write'),
  ('delegar.stages.delete')
) AS "d"("permiso")
ON CONFLICT ("profile_id", "permission_key") DO NOTHING;
