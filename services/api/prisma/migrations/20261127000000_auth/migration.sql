CREATE TYPE "login_outcome" AS ENUM ('success', 'invalid_credentials', 'rate_limited');

ALTER TABLE "users" ADD COLUMN     "password_hash" TEXT;

CREATE TABLE "login_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "outcome" "login_outcome" NOT NULL,
    "ip" TEXT NOT NULL,
    "user_agent" VARCHAR(256) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "login_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "login_events_occurred_at_idx" ON "login_events"("occurred_at");

CREATE INDEX "login_events_user_id_idx" ON "login_events"("user_id");

ALTER TABLE "login_events" ADD CONSTRAINT "login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

