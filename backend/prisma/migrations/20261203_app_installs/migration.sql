CREATE TABLE IF NOT EXISTS "app_installs" (
  "id" TEXT NOT NULL,
  "device_id" TEXT NOT NULL,
  "platform" TEXT NOT NULL DEFAULT 'android',
  "app_version" TEXT NOT NULL DEFAULT '1.0.0',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "app_installs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "app_installs_device_id_key" ON "app_installs"("device_id");
