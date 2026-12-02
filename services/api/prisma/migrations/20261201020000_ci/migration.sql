CREATE TYPE "ci_provider" AS ENUM ('github', 'gitlab');

CREATE TABLE "ci_connections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "provider" "ci_provider" NOT NULL,
    "repository" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ci_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ci_connections_project_id_key" ON "ci_connections"("project_id");

ALTER TABLE "ci_connections" ADD CONSTRAINT "ci_connections_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ci_connections"
    ADD CONSTRAINT "ci_connections_repository_check" CHECK (
        "repository" !~ '\.\.'
        AND "repository" !~ '(^|/)\.(/|$)'
        AND (
            ("provider" = 'github'
                AND "repository" ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$')
            OR ("provider" = 'gitlab'
                AND "repository" ~ '^[A-Za-z0-9_.-]{1,100}(/[A-Za-z0-9_.-]{1,100}){1,5}$')
        )
    );
