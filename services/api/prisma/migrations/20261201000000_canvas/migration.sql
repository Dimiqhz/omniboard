CREATE TABLE "canvases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "document" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "canvases_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "canvas_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "canvas_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "document" JSONB NOT NULL,
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "canvas_versions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "canvases_project_id_idx" ON "canvases"("project_id");

CREATE INDEX "canvas_versions_created_by_idx" ON "canvas_versions"("created_by");

CREATE UNIQUE INDEX "canvas_versions_canvas_id_number_key" ON "canvas_versions"("canvas_id", "number");

ALTER TABLE "canvases" ADD CONSTRAINT "canvases_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "canvas_versions" ADD CONSTRAINT "canvas_versions_canvas_id_fkey" FOREIGN KEY ("canvas_id") REFERENCES "canvases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "canvas_versions" ADD CONSTRAINT "canvas_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "canvases" ADD CONSTRAINT "canvases_revision_non_negative" CHECK ("revision" >= 0);
ALTER TABLE "canvas_versions" ADD CONSTRAINT "canvas_versions_number_and_revision_range" CHECK ("number" >= 1 AND "revision" >= 0);
