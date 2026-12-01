ALTER TABLE "projects" ADD COLUMN     "card_counter" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "cards" ADD COLUMN     "assignee_id" UUID,
ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "number" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "cards_assignee_id_idx" ON "cards"("assignee_id");

ALTER TABLE "cards" ADD CONSTRAINT "cards_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


UPDATE "cards" SET "number" = "numbered"."n"
FROM (
  SELECT c."id", row_number() OVER (PARTITION BY b."project_id" ORDER BY c."created_at", c."id") AS "n"
  FROM "cards" c
  JOIN "boards" b ON b."id" = c."board_id"
) AS "numbered"
WHERE "cards"."id" = "numbered"."id";

UPDATE "projects" SET "card_counter" = COALESCE((
  SELECT max(c."number")
  FROM "cards" c
  JOIN "boards" b ON b."id" = c."board_id"
  WHERE b."project_id" = "projects"."id"
), 0);

ALTER TABLE "cards" ADD CONSTRAINT "cards_labels_count" CHECK (cardinality("labels") <= 10);

CREATE FUNCTION "assign_card_number"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."number" = 0 THEN
    UPDATE "projects" SET "card_counter" = "card_counter" + 1
    WHERE "id" = (SELECT "project_id" FROM "boards" WHERE "id" = NEW."board_id")
    RETURNING "card_counter" INTO NEW."number";
    IF NEW."number" IS NULL THEN
      RAISE EXCEPTION 'board % does not exist', NEW."board_id"
        USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'cards_board_id_fkey';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "cards_assign_number" BEFORE INSERT ON "cards"
FOR EACH ROW EXECUTE FUNCTION "assign_card_number"();

ALTER TABLE "cards" ADD CONSTRAINT "cards_number_positive" CHECK ("number" >= 1);
