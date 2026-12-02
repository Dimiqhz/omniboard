ALTER TABLE "memberships" ADD COLUMN     "custom_role_id" UUID,
ADD COLUMN     "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TABLE "organization_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_normalized" TEXT NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "membership_role" NOT NULL,
    "custom_role_id" UUID,
    "token_hash" TEXT NOT NULL,
    "invited_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organization_roles_organization_id_name_normalized_key" ON "organization_roles"("organization_id", "name_normalized");

CREATE UNIQUE INDEX "organization_roles_organization_id_id_key" ON "organization_roles"("organization_id", "id");

CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

CREATE INDEX "invitations_expires_at_idx" ON "invitations"("expires_at");

CREATE UNIQUE INDEX "invitations_organization_id_email_key" ON "invitations"("organization_id", "email");

CREATE INDEX "memberships_organization_id_custom_role_id_idx" ON "memberships"("organization_id", "custom_role_id");

ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_custom_role_id_fkey" FOREIGN KEY ("organization_id", "custom_role_id") REFERENCES "organization_roles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "organization_roles" ADD CONSTRAINT "organization_roles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_custom_role_id_fkey" FOREIGN KEY ("organization_id", "custom_role_id") REFERENCES "organization_roles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "organization_roles"
    ADD CONSTRAINT "organization_roles_permissions_check" CHECK (
        "permissions" IS NOT NULL
        AND cardinality("permissions") <= 28
        AND "permissions" <@ ARRAY[
            'projects:view', 'projects:create', 'projects:update', 'projects:delete',
            'board:view', 'board:create', 'board:update', 'board:delete',
            'canvas:view', 'canvas:create', 'canvas:update', 'canvas:delete',
            'chat:view', 'chat:create', 'chat:update', 'chat:delete',
            'users:view', 'users:create', 'users:update', 'users:delete',
            'billing:view', 'billing:create', 'billing:update', 'billing:delete',
            'ci:view', 'ci:create', 'ci:update', 'ci:delete'
        ]::text[]
    ),
    ADD CONSTRAINT "organization_roles_name_check" CHECK (
        char_length("name") BETWEEN 1 AND 60 AND char_length("name_normalized") BETWEEN 1 AND 60
    );

ALTER TABLE "memberships"
    ADD CONSTRAINT "memberships_custom_role_check" CHECK (
        "custom_role_id" IS NULL OR "role" IN ('member', 'viewer')
    );

ALTER TABLE "invitations"
    ADD CONSTRAINT "invitations_role_check" CHECK (
        "role" IN ('admin', 'member', 'viewer')
        AND ("custom_role_id" IS NULL OR "role" IN ('member', 'viewer'))
    ),
    ADD CONSTRAINT "invitations_token_hash_check" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "invitations_email_check" CHECK (
        "email" = lower("email") AND char_length("email") BETWEEN 3 AND 254
    );
