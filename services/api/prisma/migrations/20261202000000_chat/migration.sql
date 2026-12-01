CREATE TYPE "chat_channel_kind" AS ENUM ('project', 'direct');

CREATE TABLE "chat_channels" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "project_id" UUID,
    "kind" "chat_channel_kind" NOT NULL,
    "name" TEXT,
    "direct_key" TEXT,
    "last_seq" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_channels_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_channel_members" (
    "channel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,

    CONSTRAINT "chat_channel_members_pkey" PRIMARY KEY ("channel_id","user_id")
);

CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "channel_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "author_id" UUID NOT NULL,
    "client_message_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "card_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_message_mentions" (
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,

    CONSTRAINT "chat_message_mentions_pkey" PRIMARY KEY ("message_id","user_id")
);

CREATE TABLE "chat_read_cursors" (
    "channel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "last_read_seq" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_read_cursors_pkey" PRIMARY KEY ("channel_id","user_id")
);

CREATE UNIQUE INDEX "chat_channels_direct_key_key" ON "chat_channels"("direct_key");

CREATE INDEX "chat_channels_organization_id_idx" ON "chat_channels"("organization_id");

CREATE UNIQUE INDEX "chat_channels_project_id_name_key" ON "chat_channels"("project_id", "name");

CREATE INDEX "chat_channel_members_user_id_idx" ON "chat_channel_members"("user_id");

CREATE UNIQUE INDEX "chat_messages_channel_id_seq_key" ON "chat_messages"("channel_id", "seq");

CREATE UNIQUE INDEX "chat_messages_author_id_client_message_id_key" ON "chat_messages"("author_id", "client_message_id");

CREATE INDEX "chat_message_mentions_user_id_channel_id_seq_idx" ON "chat_message_mentions"("user_id", "channel_id", "seq");

CREATE INDEX "chat_read_cursors_user_id_idx" ON "chat_read_cursors"("user_id");

ALTER TABLE "chat_channels" ADD CONSTRAINT "chat_channels_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_channels" ADD CONSTRAINT "chat_channels_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_channel_members" ADD CONSTRAINT "chat_channel_members_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "chat_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_channel_members" ADD CONSTRAINT "chat_channel_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "chat_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_message_mentions" ADD CONSTRAINT "chat_message_mentions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_message_mentions" ADD CONSTRAINT "chat_message_mentions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_read_cursors" ADD CONSTRAINT "chat_read_cursors_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "chat_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chat_read_cursors" ADD CONSTRAINT "chat_read_cursors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "chat_channels" ADD CONSTRAINT "chat_channels_kind_shape" CHECK (
    ("kind" = 'project' AND "project_id" IS NOT NULL AND "name" IS NOT NULL AND "direct_key" IS NULL)
    OR ("kind" = 'direct' AND "project_id" IS NULL AND "name" IS NULL AND "direct_key" IS NOT NULL)
);
ALTER TABLE "chat_channels" ADD CONSTRAINT "chat_channels_last_seq_non_negative" CHECK ("last_seq" >= 0);
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_seq_positive" CHECK ("seq" >= 1);
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_body_length" CHECK (char_length("body") BETWEEN 1 AND 4000);
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_card_ids_max" CHECK (cardinality("card_ids") <= 10);
ALTER TABLE "chat_read_cursors" ADD CONSTRAINT "chat_read_cursors_non_negative" CHECK ("last_read_seq" >= 0);
