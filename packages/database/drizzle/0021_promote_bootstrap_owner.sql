UPDATE "users" AS u
SET "role" = 'OWNER', "updated_at" = NOW()
FROM "instance_state" AS s
WHERE s."id" = 1
  AND s."initialized_by_user_id" = u."id"
  AND u."role" = 'ADMIN';
