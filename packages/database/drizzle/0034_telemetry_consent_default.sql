ALTER TABLE "instance_state" ALTER COLUMN "telemetry_enabled" SET DEFAULT false;
UPDATE "instance_state" SET "telemetry_enabled" = false WHERE "id" = 1;
